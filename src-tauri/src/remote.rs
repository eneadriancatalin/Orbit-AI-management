//! Phone access: a small web server inside ORBIT, reached over Tailscale.
//!
//! * Off by default; turned on in Settings → Phone.
//! * Answers only peers on the Tailscale network (100.64.0.0/10, fd7a:115c:a1e0::/48)
//!   or this PC, and every API call needs the pairing key (shown as a QR code).
//! * Serves one mobile page (`remote/index.html`) plus a JSON API: the state
//!   (projects, groups, sessions with status and detail), a session's output
//!   (polled by seq), typing a message and pressing keys in a live session.
//! * Push notifications to the phone go through ntfy (a topic only you know).

use crate::db;
use crate::error::{AppError, AppResult};
use crate::process;
use crate::state::AppState;
use serde::Serialize;
use serde_json::{json, Value};
use std::io::Read;
use std::net::{IpAddr, UdpSocket};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};

pub const PORT: u16 = 7717;
const OUTPUT_MAX: usize = 512 * 1024;

const PAGE: &str = include_str!("../remote/index.html");
const XTERM_JS: &str = include_str!("../../node_modules/@xterm/xterm/lib/xterm.js");
const XTERM_CSS: &str = include_str!("../../node_modules/@xterm/xterm/css/xterm.css");
const ICON: &[u8] = include_bytes!("../icons/128x128@2x.png");

static SERVER: Mutex<Option<Arc<tiny_http::Server>>> = Mutex::new(None);
static LAST_ERROR: Mutex<Option<String>> = Mutex::new(None);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteInfo {
    enabled: bool,
    running: bool,
    port: u16,
    /// This PC's address on the Tailscale network, if Tailscale is up.
    tailscale_ip: Option<String>,
    /// Address to open on the phone, with the pairing key (for the QR code).
    pair_url: Option<String>,
    /// The QR code of `pair_url`, as SVG.
    qr: Option<String>,
    ntfy_topic: String,
    error: Option<String>,
}

fn setting_str(app: &AppHandle, key: &str) -> Option<String> {
    let state = app.state::<AppState>();
    let db = state.db.lock().unwrap();
    db::get_setting(&db, key).ok().flatten().and_then(|v| v.as_str().map(str::to_string)).filter(|s| !s.is_empty())
}

fn set_setting(app: &AppHandle, key: &str, v: Value) -> AppResult<()> {
    let state = app.state::<AppState>();
    let db = state.db.lock().unwrap();
    db::set_setting(&db, key, &v)
}

fn enabled(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let db = state.db.lock().unwrap();
    db::get_setting(&db, "remote.enabled").ok().flatten().and_then(|v| v.as_bool()).unwrap_or(false)
}

fn random_key() -> String {
    format!("{}{}", uuid::Uuid::new_v4().simple(), uuid::Uuid::new_v4().simple())
}

fn token(app: &AppHandle) -> String {
    if let Some(t) = setting_str(app, "remote.token") {
        return t;
    }
    let t = random_key();
    let _ = set_setting(app, "remote.token", json!(t));
    t
}

/// This PC's Tailscale address: the source address the system picks for
/// Tailscale's own DNS address (no packet is sent).
pub fn tailscale_ip() -> Option<IpAddr> {
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("100.100.100.100:53").ok()?;
    let ip = s.local_addr().ok()?.ip();
    is_tailnet(&ip).then_some(ip)
}

fn is_tailnet(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let o = v4.octets();
            o[0] == 100 && (o[1] & 0xC0) == 64
        }
        IpAddr::V6(v6) => {
            if let Some(v4) = v6.to_ipv4_mapped() {
                return is_tailnet(&IpAddr::V4(v4));
            }
            let s = v6.segments();
            s[0] == 0xfd7a && s[1] == 0x115c && s[2] == 0xa1e0
        }
    }
}

fn allowed_peer(ip: &IpAddr) -> bool {
    ip.is_loopback() || is_tailnet(ip) || matches!(ip, IpAddr::V6(v6) if v6.to_ipv4_mapped().map(|v| v.is_loopback()).unwrap_or(false))
}

fn base_url() -> Option<String> {
    let running = SERVER.lock().unwrap().is_some();
    if !running {
        return None;
    }
    tailscale_ip().map(|ip| format!("http://{ip}:{PORT}/"))
}

pub fn info(app: &AppHandle) -> RemoteInfo {
    let running = SERVER.lock().unwrap().is_some();
    let ts = tailscale_ip();
    let pair_url = match (running, ts) {
        (true, Some(ip)) => Some(format!("http://{ip}:{PORT}/#k={}", token(app))),
        _ => None,
    };
    let qr = pair_url.as_ref().and_then(|u| {
        qrcode::QrCode::new(u.as_bytes())
            .ok()
            .map(|c| c.render::<qrcode::render::svg::Color>().min_dimensions(220, 220).quiet_zone(true).build())
    });
    RemoteInfo {
        enabled: enabled(app),
        running,
        port: PORT,
        tailscale_ip: ts.map(|i| i.to_string()),
        pair_url,
        qr,
        ntfy_topic: setting_str(app, "remote.ntfyTopic").unwrap_or_default(),
        error: LAST_ERROR.lock().unwrap().clone(),
    }
}

/// Starts the server when phone access is on (called at startup).
pub fn start_if_enabled(app: &AppHandle) {
    if enabled(app) {
        start(app);
    }
}

fn start(app: &AppHandle) {
    let mut slot = SERVER.lock().unwrap();
    if slot.is_some() {
        return;
    }
    match tiny_http::Server::http(("0.0.0.0", PORT)) {
        Ok(server) => {
            *LAST_ERROR.lock().unwrap() = None;
            let server = Arc::new(server);
            *slot = Some(server.clone());
            let app = app.clone();
            std::thread::Builder::new()
                .name("orbit-remote".into())
                .spawn(move || {
                    for req in server.incoming_requests() {
                        let app = app.clone();
                        std::thread::spawn(move || handle(&app, req));
                    }
                })
                .ok();
        }
        Err(e) => *LAST_ERROR.lock().unwrap() = Some(format!("Port {PORT}: {e}")),
    }
}

fn stop() {
    if let Some(s) = SERVER.lock().unwrap().take() {
        s.unblock();
    }
}

/* -------------------------------------------------------------- HTTP */

type Resp = tiny_http::Response<std::io::Cursor<Vec<u8>>>;

fn header(k: &str, v: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()).unwrap()
}

fn bytes(status: u16, ctype: &str, body: Vec<u8>) -> Resp {
    tiny_http::Response::from_data(body)
        .with_status_code(status)
        .with_header(header("Content-Type", ctype))
        .with_header(header("Cache-Control", "no-store"))
}

fn json_resp(status: u16, v: &Value) -> Resp {
    bytes(status, "application/json; charset=utf-8", v.to_string().into_bytes())
}

fn handle(app: &AppHandle, mut req: tiny_http::Request) {
    let peer_ok = req.remote_addr().map(|a| allowed_peer(&a.ip())).unwrap_or(false);
    if !peer_ok {
        let _ = req.respond(bytes(403, "text/plain", b"ORBIT: only reachable over Tailscale".to_vec()));
        return;
    }
    let url = req.url().to_string();
    let (path, query) = url.split_once('?').unwrap_or((&url, ""));
    let path = path.to_string();
    let method = req.method().as_str().to_string();
    let resp = match (method.as_str(), path.as_str()) {
        ("GET", "/") | ("GET", "/index.html") => bytes(200, "text/html; charset=utf-8", PAGE.as_bytes().to_vec()),
        ("GET", "/xterm.js") => bytes(200, "text/javascript; charset=utf-8", XTERM_JS.as_bytes().to_vec()),
        ("GET", "/xterm.css") => bytes(200, "text/css; charset=utf-8", XTERM_CSS.as_bytes().to_vec()),
        ("GET", "/icon.png") => bytes(200, "image/png", ICON.to_vec()),
        ("GET", "/manifest.json") => json_resp(
            200,
            &json!({
                "name": "ORBIT", "short_name": "ORBIT", "start_url": "/", "display": "standalone",
                "background_color": "#0a0a0a", "theme_color": "#0a0a0a",
                "icons": [{ "src": "/icon.png", "sizes": "256x256", "type": "image/png" }]
            }),
        ),
        (m, p) if p.starts_with("/api/") => {
            let auth = req
                .headers()
                .iter()
                .find(|h| h.field.equiv("Authorization"))
                .map(|h| h.value.as_str().trim_start_matches("Bearer ").to_string());
            if auth.as_deref() != Some(token(app).as_str()) {
                json_resp(401, &json!({ "error": "unpaired" }))
            } else {
                let mut body = String::new();
                let _ = req.as_reader().take(256 * 1024).read_to_string(&mut body);
                match api(app, m, p, query, &body) {
                    Ok(v) => json_resp(200, &v),
                    Err(e) => json_resp(400, &json!({ "error": e.to_string() })),
                }
            }
        }
        _ => bytes(404, "text/plain", b"not found".to_vec()),
    };
    let _ = req.respond(resp);
}

fn query_param<'a>(q: &'a str, key: &str) -> Option<&'a str> {
    q.split('&').find_map(|kv| kv.split_once('=').filter(|(k, _)| *k == key).map(|(_, v)| v))
}

fn api(app: &AppHandle, method: &str, path: &str, query: &str, body: &str) -> AppResult<Value> {
    let state = app.state::<AppState>();
    let parts: Vec<&str> = path.trim_start_matches("/api/").split('/').collect();
    match (method, parts.as_slice()) {
        ("GET", ["state"]) => {
            let (projects, groups, sessions) = {
                let db = state.db.lock().unwrap();
                (db::list_projects(&db)?, db::list_groups(&db)?, db::list_sessions(&db)?)
            };
            let day_ago = (chrono::Utc::now() - chrono::Duration::hours(24)).to_rfc3339();
            let mut list: Vec<_> = sessions
                .into_iter()
                .filter(|s| state.pm.is_live(&s.id) || s.last_activity_at > day_ago)
                .map(|s| state.session_dto(s))
                .collect();
            list.truncate(60);
            Ok(json!({
                "projects": projects.iter().map(|p| json!({ "id": p.id, "name": p.name, "groupId": p.group_id })).collect::<Vec<_>>(),
                "groups": groups.iter().map(|g| json!({ "id": g.id, "name": g.name, "parentId": g.parent_id })).collect::<Vec<_>>(),
                "sessions": list,
            }))
        }
        ("GET", ["sessions", id, "output"]) => {
            let since: u64 = query_param(query, "since").and_then(|s| s.parse().ok()).unwrap_or(0);
            if let Some(live) = state.pm.get(id) {
                let (cols, rows) = live.size();
                if let Some((data, seq)) = live.output_since(since) {
                    return Ok(json!({ "reset": false, "data": data, "seq": seq, "cols": cols, "rows": rows, "live": true }));
                }
                let (tail, seq) = state.pm.snapshot(id).unwrap_or_default();
                Ok(json!({ "reset": true, "data": clip_start(&tail, OUTPUT_MAX), "seq": seq, "cols": cols, "rows": rows, "live": true }))
            } else {
                let tail = db::output_tail(&state.db.lock().unwrap(), id, OUTPUT_MAX)?;
                Ok(json!({ "reset": true, "data": tail, "seq": 0, "live": false }))
            }
        }
        ("POST", ["sessions", id, "message"]) => {
            let v: Value = serde_json::from_str(body).unwrap_or(Value::Null);
            let text = v["text"].as_str().unwrap_or("");
            if text.trim().is_empty() {
                return Ok(json!({ "ok": true }));
            }
            let live = state.pm.get(id).ok_or_else(|| AppError::Process("Session is not running.".into()))?;
            process::type_text(&live, text)?;
            Ok(json!({ "ok": true }))
        }
        ("POST", ["sessions", id, "keys"]) => {
            let v: Value = serde_json::from_str(body).unwrap_or(Value::Null);
            let seq = match v["key"].as_str().unwrap_or("") {
                "up" => "\x1b[A",
                "down" => "\x1b[B",
                "left" => "\x1b[D",
                "right" => "\x1b[C",
                "enter" => "\r",
                "esc" => "\x1b",
                "tab" => "\t",
                "shift-tab" => "\x1b[Z",
                "ctrl-c" => "\x03",
                k if k.len() == 1 && k.chars().all(|c| c.is_ascii_alphanumeric()) => k,
                other => return Err(AppError::Invalid(format!("Unknown key {other}"))),
            };
            let live = state.pm.get(id).ok_or_else(|| AppError::Process("Session is not running.".into()))?;
            live.write(seq.as_bytes())?;
            Ok(json!({ "ok": true }))
        }
        _ => Err(AppError::Invalid("Unknown request".into())),
    }
}

fn clip_start(s: &str, max: usize) -> &str {
    if s.len() <= max {
        return s;
    }
    let mut cut = s.len() - max;
    while !s.is_char_boundary(cut) {
        cut += 1;
    }
    &s[cut..]
}

/* -------------------------------------------------------------- ntfy */

async fn ntfy_send(app: &AppHandle, title: &str, message: &str, session_id: Option<&str>) -> AppResult<()> {
    let Some(topic) = setting_str(app, "remote.ntfyTopic") else { return Ok(()) };
    let mut body = json!({ "topic": topic, "title": title, "message": message, "tags": ["robot"] });
    if let Some(base) = base_url() {
        body["click"] = json!(match session_id {
            Some(id) => format!("{base}#s={id}"),
            None => base,
        });
    }
    let r = reqwest::Client::new()
        .post("https://ntfy.sh/")
        .json(&body)
        .timeout(std::time::Duration::from_secs(10))
        .send()
        .await
        .map_err(|e| AppError::Process(format!("ntfy: {e}")))?;
    if !r.status().is_success() {
        return Err(AppError::Process(format!("ntfy: HTTP {}", r.status())));
    }
    Ok(())
}

/* -------------------------------------------------------------- commands */

#[tauri::command]
pub async fn remote_info(app: AppHandle) -> AppResult<RemoteInfo> {
    Ok(info(&app))
}

#[tauri::command]
pub async fn remote_set_enabled(app: AppHandle, enabled: bool) -> AppResult<RemoteInfo> {
    set_setting(&app, "remote.enabled", json!(enabled))?;
    if enabled {
        start(&app);
    } else {
        stop();
    }
    Ok(info(&app))
}

/// A new pairing key: phones paired before must scan the new QR code.
#[tauri::command]
pub async fn remote_reset_key(app: AppHandle) -> AppResult<RemoteInfo> {
    set_setting(&app, "remote.token", json!(random_key()))?;
    Ok(info(&app))
}

/// Turns phone notifications on (a fresh secret topic) or off (empty).
#[tauri::command]
pub async fn remote_set_ntfy(app: AppHandle, on: bool) -> AppResult<RemoteInfo> {
    let topic = if on { format!("orbit-{}", &uuid::Uuid::new_v4().simple().to_string()[..20]) } else { String::new() };
    set_setting(&app, "remote.ntfyTopic", json!(topic))?;
    Ok(info(&app))
}

/// Sends a phone notification (no-op when ntfy is off).
#[tauri::command]
pub async fn remote_notify(app: AppHandle, title: String, message: String, session_id: Option<String>) -> AppResult<()> {
    ntfy_send(&app, &title, &message, session_id.as_deref()).await
}
