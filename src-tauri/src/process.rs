//! Process manager: owns every agent PTY.
//!
//! * Output is decoded incrementally (UTF-8 safe across chunk boundaries),
//!   kept in an in-memory tail for instant reattach, streamed to the UI as
//!   `pty-output` events with a monotonically increasing `seq`, and persisted
//!   in bounded chunks to SQLite.
//! * Status: `running` while the agent produces output; after a quiet period
//!   it becomes `waiting` ("needs input"). This is a heuristic based on output
//!   inactivity — interactive agent TUIs animate while working and go quiet
//!   when they wait for the user.
//! * Stop is graceful first (Ctrl+C), then the whole process tree is killed.

use crate::db;
use crate::error::{AppError, AppResult};
use crate::git;
use crate::procutil::kill_tree;
use crate::state::AppState;
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

const TAIL_CAP: usize = 1024 * 1024;
const PERSIST_EVERY: Duration = Duration::from_millis(750);
const PERSIST_BYTES: usize = 32 * 1024;
/// Silence after which a live agent is considered to be waiting for input.
pub const QUIET_FOR_WAITING: Duration = Duration::from_secs(6);
/// Silence after which a hooked agent that is still "running" is taken as done.
const QUIET_FOR_IDLE: Duration = Duration::from_secs(15);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OutputPayload {
    session_id: String,
    seq: u64,
    data: String,
}

pub struct LiveSession {
    pub id: String,
    pub pid: Option<u32>,
    pub cwd: PathBuf,
    writer: Mutex<Box<dyn Write + Send>>,
    master: Mutex<Box<dyn MasterPty + Send>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    tail: Mutex<String>,
    seq: AtomicU64,
    started: Instant,
    last_output: Mutex<Option<Instant>>,
    last_input: Mutex<Option<Instant>>,
    pub status: Mutex<String>,
    /// Set once the agent reports its state through ORBIT's hooks (Claude
    /// Code): from then on the hooks, not output silence, drive the status.
    hooked: AtomicBool,
    stop_requested: AtomicBool,
    /// Prompt to type once the agent's UI is ready (when not passed as an arg).
    pending_prompt: Mutex<Option<String>>,
    git_fingerprint: Mutex<Option<String>>,
}

impl LiveSession {
    pub fn write(&self, data: &[u8]) -> AppResult<()> {
        *self.last_input.lock().unwrap() = Some(Instant::now());
        let mut w = self.writer.lock().unwrap();
        w.write_all(data).map_err(|e| AppError::Process(format!("write failed: {e}")))?;
        w.flush().ok();
        Ok(())
    }
}

#[derive(Default)]
pub struct ProcessManager {
    sessions: Mutex<HashMap<String, Arc<LiveSession>>>,
    /// Last output seq per session, kept across relaunches so a resumed
    /// process continues the numbering. Otherwise an attached terminal would
    /// drop the new run's first bytes as "already seen" (including terminal
    /// queries like ESC[6n that the agent blocks on).
    last_seq: Mutex<HashMap<String, u64>>,
}

pub struct SpawnSpec {
    pub session_id: String,
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub cols: u16,
    pub rows: u16,
    pub pending_prompt: Option<String>,
}

impl ProcessManager {
    pub fn is_live(&self, id: &str) -> bool {
        self.sessions.lock().unwrap().contains_key(id)
    }

    pub fn get(&self, id: &str) -> Option<Arc<LiveSession>> {
        self.sessions.lock().unwrap().get(id).cloned()
    }

    pub fn live(&self) -> Vec<Arc<LiveSession>> {
        self.sessions.lock().unwrap().values().cloned().collect()
    }

    fn remove(&self, id: &str) -> Option<Arc<LiveSession>> {
        let removed = self.sessions.lock().unwrap().remove(id);
        if let Some(live) = &removed {
            self.last_seq.lock().unwrap().insert(id.to_string(), live.seq.load(Ordering::SeqCst));
        }
        removed
    }

    pub fn spawn(&self, app: &AppHandle, spec: SpawnSpec) -> AppResult<Option<u32>> {
        if self.is_live(&spec.session_id) {
            return Err(AppError::Process("Session is already running.".into()));
        }
        let pty = native_pty_system();
        let pair = pty
            .openpty(PtySize { rows: spec.rows.max(5), cols: spec.cols.max(20), pixel_width: 0, pixel_height: 0 })
            .map_err(|e| AppError::Process(format!("could not open a terminal: {e}")))?;

        let mut cmd = CommandBuilder::new(&spec.program);
        cmd.args(&spec.args);
        cmd.cwd(&spec.cwd);
        // Agents must start as top-level sessions even when ORBIT itself was
        // launched from inside another agent (e.g. a Claude Code terminal):
        // drop that host session's markers and tokens. User configuration
        // variables (API keys, provider switches) are kept.
        for (key, _) in std::env::vars_os() {
            if let Some(k) = key.to_str() {
                if is_host_session_var(k) {
                    cmd.env_remove(k);
                }
            }
        }
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("ORBIT_SESSION_ID", &spec.session_id);

        let mut child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| AppError::Process(format!("could not start {}: {e}", spec.program.display())))?;
        drop(pair.slave);

        let pid = child.process_id();
        let reader = pair.master.try_clone_reader().map_err(|e| AppError::Process(e.to_string()))?;
        let writer = pair.master.take_writer().map_err(|e| AppError::Process(e.to_string()))?;
        let live = Arc::new(LiveSession {
            id: spec.session_id.clone(),
            pid,
            cwd: spec.cwd.clone(),
            writer: Mutex::new(writer),
            master: Mutex::new(pair.master),
            killer: Mutex::new(child.clone_killer()),
            tail: Mutex::new(String::new()),
            seq: AtomicU64::new(self.last_seq.lock().unwrap().get(&spec.session_id).copied().unwrap_or(0)),
            started: Instant::now(),
            last_output: Mutex::new(None),
            last_input: Mutex::new(None),
            status: Mutex::new("running".into()),
            hooked: AtomicBool::new(false),
            stop_requested: AtomicBool::new(false),
            pending_prompt: Mutex::new(spec.pending_prompt.filter(|p| !p.trim().is_empty())),
            git_fingerprint: Mutex::new(git::status_fingerprint(&spec.cwd).map(|f| f.0)),
        });
        self.sessions.lock().unwrap().insert(spec.session_id.clone(), live.clone());

        // Reader thread: decode, stream, buffer, persist.
        {
            let app = app.clone();
            let live = live.clone();
            std::thread::Builder::new()
                .name(format!("pty-read-{}", &spec.session_id[..8.min(spec.session_id.len())]))
                .spawn(move || read_loop(app, live, reader))
                .ok();
        }
        // Waiter thread: exit status → final session state.
        {
            let app = app.clone();
            let live = live.clone();
            std::thread::spawn(move || {
                let status = child.wait();
                let code = status.as_ref().ok().map(|s| s.exit_code() as i64);
                let ok = status.as_ref().map(|s| s.success()).unwrap_or(false);
                on_exit(&app, &live, code, ok);
            });
        }
        Ok(pid)
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> AppResult<()> {
        if let Some(s) = self.get(id) {
            s.master
                .lock()
                .unwrap()
                .resize(PtySize { rows: rows.max(5), cols: cols.max(20), pixel_width: 0, pixel_height: 0 })
                .map_err(|e| AppError::Process(e.to_string()))?;
        }
        Ok(())
    }

    /// Graceful stop: Ctrl+C twice, then kill the process tree after a grace period.
    pub fn stop(&self, id: &str) -> AppResult<()> {
        let s = self.get(id).ok_or_else(|| AppError::Process("Session is not running.".into()))?;
        s.stop_requested.store(true, Ordering::SeqCst);
        let _ = s.write(b"\x03");
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(400));
            let _ = s.write(b"\x03");
            std::thread::sleep(Duration::from_millis(1600));
            if let Some(pid) = s.pid {
                kill_tree(pid);
            }
            let _ = s.killer.lock().unwrap().kill();
        });
        Ok(())
    }

    /// Kill everything immediately (application shutdown).
    pub fn shutdown(&self) {
        for s in self.live() {
            s.stop_requested.store(true, Ordering::SeqCst);
            if let Some(pid) = s.pid {
                kill_tree(pid);
            }
            let _ = s.killer.lock().unwrap().kill();
        }
    }

    /// Current tail and the seq it corresponds to (for terminal attach).
    pub fn snapshot(&self, id: &str) -> Option<(String, u64)> {
        self.get(id).map(|s| {
            let tail = s.tail.lock().unwrap();
            (tail.clone(), s.seq.load(Ordering::SeqCst))
        })
    }
}

fn decode_utf8(pending: &mut Vec<u8>) -> String {
    match std::str::from_utf8(pending) {
        Ok(s) => {
            let out = s.to_string();
            pending.clear();
            out
        }
        Err(e) => {
            let valid = e.valid_up_to();
            if e.error_len().is_none() {
                // Incomplete multi-byte sequence at the end: keep it for later.
                let out = String::from_utf8_lossy(&pending[..valid]).into_owned();
                pending.drain(..valid);
                out
            } else {
                let out = String::from_utf8_lossy(pending).into_owned();
                pending.clear();
                out
            }
        }
    }
}

fn read_loop(app: AppHandle, live: Arc<LiveSession>, mut reader: Box<dyn Read + Send>) {
    let mut buf = [0u8; 16 * 1024];
    let mut pending_bytes: Vec<u8> = Vec::new();
    let mut persist_buf = String::new();
    let mut last_persist = Instant::now();
    loop {
        let n = match reader.read(&mut buf) {
            Ok(0) | Err(_) => break,
            Ok(n) => n,
        };
        pending_bytes.extend_from_slice(&buf[..n]);
        let text = decode_utf8(&mut pending_bytes);
        if text.is_empty() {
            continue;
        }
        *live.last_output.lock().unwrap() = Some(Instant::now());
        {
            let mut tail = live.tail.lock().unwrap();
            tail.push_str(&text);
            if tail.len() > TAIL_CAP {
                let mut cut = tail.len() - TAIL_CAP;
                while !tail.is_char_boundary(cut) {
                    cut += 1;
                }
                tail.drain(..cut);
            }
        }
        let seq = live.seq.fetch_add(1, Ordering::SeqCst) + 1;
        let _ = app.emit("pty-output", OutputPayload { session_id: live.id.clone(), seq, data: text.clone() });

        persist_buf.push_str(&text);
        if persist_buf.len() >= PERSIST_BYTES || last_persist.elapsed() >= PERSIST_EVERY {
            persist(&app, &live.id, &mut persist_buf);
            last_persist = Instant::now();
        }
        // Agent became active again after a quiet period.
        let was_waiting = *live.status.lock().unwrap() == "waiting" && !live.hooked.load(Ordering::SeqCst);
        let typed_recently = live.last_input.lock().unwrap().map(|t| t.elapsed() < Duration::from_millis(600)).unwrap_or(false);
        if was_waiting && !typed_recently {
            set_status(&app, &live, "running", Some(("session.working", "Agent is working again")));
        }
    }
    if !pending_bytes.is_empty() {
        persist_buf.push_str(&String::from_utf8_lossy(&pending_bytes));
    }
    persist(&app, &live.id, &mut persist_buf);
}

fn persist(app: &AppHandle, id: &str, buf: &mut String) {
    if buf.is_empty() {
        return;
    }
    let state = app.state::<AppState>();
    let db = state.db.lock().unwrap();
    let _ = db::append_output(&db, id, buf);
    let _ = db::touch_session(&db, id);
    let _ = db::enforce_output_retention(&db, id);
    buf.clear();
}

fn on_exit(app: &AppHandle, live: &Arc<LiveSession>, code: Option<i64>, ok: bool) {
    let state = app.state::<AppState>();
    // Give the reader a moment to drain the final output before we drop the PTY.
    std::thread::sleep(Duration::from_millis(250));
    state.pm.remove(&live.id);
    remove_hooks_settings(app, &live.id);
    let stopped = live.stop_requested.load(Ordering::SeqCst);
    let (status, ev_type, msg) = if stopped {
        ("stopped", "session.stopped", "Session stopped".to_string())
    } else if ok {
        ("completed", "session.completed", format!("Process exited normally after {}", fmt_elapsed(live.started.elapsed())))
    } else {
        ("error", "session.error", format!("Process exited with code {}", code.map(|c| c.to_string()).unwrap_or("?".into())))
    };
    {
        let db = state.db.lock().unwrap();
        let _ = db::finish_session(&db, &live.id, status, code);
    }
    emit_event(app, &live.id, ev_type, &msg);
    emit_session(app, &live.id);
}

fn fmt_elapsed(d: Duration) -> String {
    let s = d.as_secs();
    if s >= 3600 { format!("{}h {:02}m", s / 3600, (s % 3600) / 60) } else if s >= 60 { format!("{}m {:02}s", s / 60, s % 60) } else { format!("{s}s") }
}

pub fn emit_event(app: &AppHandle, session_id: &str, ev_type: &str, content: &str) {
    let state = app.state::<AppState>();
    let row = {
        let db = state.db.lock().unwrap();
        db::insert_event(&db, session_id, ev_type, content)
    };
    if let Ok(r) = row {
        let _ = app.emit("event-created", r);
    }
}

pub fn emit_session(app: &AppHandle, session_id: &str) {
    let state = app.state::<AppState>();
    let row = {
        let db = state.db.lock().unwrap();
        db::get_session(&db, session_id)
    };
    if let Ok(r) = row {
        let _ = app.emit("session-updated", state.session_dto(r));
    }
}

fn set_status(app: &AppHandle, live: &Arc<LiveSession>, status: &str, event: Option<(&str, &str)>) {
    {
        let mut s = live.status.lock().unwrap();
        if *s == status {
            return;
        }
        *s = status.to_string();
    }
    {
        let state = app.state::<AppState>();
        let db = state.db.lock().unwrap();
        let _ = db::set_session_status(&db, &live.id, status);
    }
    if let Some((t, c)) = event {
        emit_event(app, &live.id, t, c);
    }
    emit_session(app, &live.id);
}

/// A state report from an agent's hook (see `hooks_settings`), forwarded by a
/// second ORBIT process started as `orbit --orbit-hook <session> <kind>`.
pub fn on_hook(app: &AppHandle, session_id: &str, kind: &str) {
    let state = app.state::<AppState>();
    let Some(live) = state.pm.get(session_id) else { return };
    live.hooked.store(true, Ordering::SeqCst);
    let status = live.status.lock().unwrap().clone();
    match kind {
        "prompt" => set_status(app, &live, "running", Some(("session.working", "Agent is working"))),
        // A tool ran: the question or permission it waited on was answered.
        "tool" if status == "waiting" => set_status(app, &live, "running", Some(("session.working", "Agent is working again"))),
        "permission" | "ask" => set_status(app, &live, "waiting", Some(("session.waiting", "Agent is waiting for your answer"))),
        "stop" => set_status(app, &live, "idle", Some(("session.idle", "Agent finished and is ready for your next message"))),
        _ => {}
    }
}

/// Claude Code settings that report the agent's state to ORBIT through hooks:
/// a question or permission prompt, a finished turn, a new prompt, a tool run.
/// Written per session; returns the file to pass with `--settings`.
pub fn hooks_settings(data_dir: &std::path::Path, session_id: &str) -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let cmd = |kind: &str| {
        serde_json::json!({
            "type": "command",
            "command": exe.to_string_lossy(),
            "args": ["--orbit-hook", session_id, kind],
            "async": true,
            "timeout": 10
        })
    };
    let settings = serde_json::json!({
        "hooks": {
            "SessionStart": [{ "hooks": [cmd("start")] }],
            "UserPromptSubmit": [{ "hooks": [cmd("prompt")] }],
            "Stop": [{ "hooks": [cmd("stop")] }],
            "Notification": [{ "matcher": "permission_prompt|elicitation_dialog", "hooks": [cmd("permission")] }],
            "PreToolUse": [{ "matcher": "AskUserQuestion", "hooks": [cmd("ask")] }],
            "PostToolUse": [{ "hooks": [cmd("tool")] }]
        }
    });
    let dir = hooks_dir(data_dir);
    std::fs::create_dir_all(&dir).ok()?;
    let path = dir.join(format!("{session_id}.json"));
    std::fs::write(&path, serde_json::to_vec_pretty(&settings).ok()?).ok()?;
    Some(path)
}

fn hooks_dir(data_dir: &std::path::Path) -> PathBuf {
    data_dir.join("hooks")
}

/// Removes a session's hooks settings once its agent has exited.
fn remove_hooks_settings(app: &AppHandle, session_id: &str) {
    let dir = hooks_dir(&app.state::<AppState>().data_dir);
    let _ = std::fs::remove_file(dir.join(format!("{session_id}.json")));
}

/// At startup no agent runs, so every hooks settings file is stale.
pub fn clear_hooks_settings(data_dir: &std::path::Path) {
    let _ = std::fs::remove_dir_all(hooks_dir(data_dir));
}

/// Background monitor: waiting detection, deferred prompts, file-change events.
pub fn start_monitor(app: AppHandle) {
    std::thread::Builder::new()
        .name("orbit-monitor".into())
        .spawn(move || {
            let mut tick: u64 = 0;
            loop {
                std::thread::sleep(Duration::from_secs(1));
                tick += 1;
                let state = app.state::<AppState>();
                for live in state.pm.live() {
                    if live.stop_requested.load(Ordering::SeqCst) {
                        continue;
                    }
                    let last_out = *live.last_output.lock().unwrap();
                    // Deferred prompt: type it once the UI has rendered and settled.
                    let quiet_for = last_out.map(|t| t.elapsed());
                    let ready = matches!(quiet_for, Some(q) if q > Duration::from_millis(1500))
                        || live.started.elapsed() > Duration::from_secs(15);
                    if ready {
                        if let Some(p) = live.pending_prompt.lock().unwrap().take() {
                            let _ = type_text(&live, &p);
                            continue;
                        }
                    }
                    let status = live.status.lock().unwrap().clone();
                    if live.hooked.load(Ordering::SeqCst) {
                        // Hooks report questions and finished turns. Long silence
                        // while "running" means a turn ended without a Stop hook
                        // (e.g. interrupted with Esc) or the agent never got a prompt.
                        if status == "running" && quiet_for.map(|q| q > QUIET_FOR_IDLE).unwrap_or(live.started.elapsed() > QUIET_FOR_IDLE) {
                            set_status(&app, &live, "idle", Some(("session.idle", "Agent is ready for your next message")));
                        }
                    } else if status == "running" && quiet_for.map(|q| q > QUIET_FOR_WAITING).unwrap_or(live.started.elapsed() > QUIET_FOR_WAITING) {
                        set_status(&app, &live, "waiting", Some(("session.waiting", "Agent is idle — likely waiting for your input")));
                    }
                    if tick % 5 == 0 {
                        check_files(&app, &live);
                    }
                }
            }
        })
        .ok();
}

fn check_files(app: &AppHandle, live: &Arc<LiveSession>) {
    let Some((fp, count)) = git::status_fingerprint(&live.cwd) else { return };
    let mut prev = live.git_fingerprint.lock().unwrap();
    if prev.as_deref() != Some(fp.as_str()) {
        let first = prev.is_none();
        *prev = Some(fp);
        drop(prev);
        if !first {
            let msg = if count == 1 { "1 file changed in the working tree".to_string() } else { format!("{count} files changed in the working tree") };
            emit_event(app, &live.id, "files.modified", &msg);
            emit_session(app, &live.id);
        }
    }
}

/// Type text into an agent as a bracketed paste followed by Enter, so
/// multi-line prompts are not submitted line by line.
pub fn type_text(live: &LiveSession, text: &str) -> AppResult<()> {
    let clean = text.replace("\r\n", "\n");
    if clean.contains('\n') {
        live.write(format!("\x1b[200~{clean}\x1b[201~").as_bytes())?;
    } else {
        live.write(clean.as_bytes())?;
    }
    std::thread::sleep(Duration::from_millis(120));
    live.write(b"\r")
}

pub fn validate_cwd(p: &Path) -> AppResult<()> {
    if !p.is_dir() {
        return Err(AppError::Invalid(format!("Working directory does not exist: {}", p.display())));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::decode_utf8;
    #[test]
    fn utf8_split() {
        let bytes = "ăîș".as_bytes();
        let mut p = bytes[..3].to_vec();
        let a = decode_utf8(&mut p);
        assert_eq!(a, "ă");
        p.extend_from_slice(&bytes[3..]);
        assert_eq!(decode_utf8(&mut p), "îș");
    }
}

/// Environment variables that describe a *parent* agent session rather than
/// user configuration. Inheriting them makes e.g. Claude Code believe it is a
/// child session (transcripts off, so resume breaks) and leaks host tokens.
pub fn is_host_session_var(name: &str) -> bool {
    const EXACT: &[&str] = &["CLAUDECODE", "CLAUDE_PID", "CLAUDE_EFFORT", "CLAUDE_AGENT_SDK_VERSION", "AI_AGENT", "MCP_CONNECTION_NONBLOCKING"];
    const PREFIXES: &[&str] = &[
        "CLAUDE_CODE_CHILD_",
        "CLAUDE_CODE_SESSION_",
        "CLAUDE_CODE_ENTRYPOINT",
        "CLAUDE_CODE_EXECPATH",
        "CLAUDE_CODE_MESSAGING_",
        "CLAUDE_CODE_SSE_PORT",
        "CLAUDE_CODE_EMIT_STARTUP_TIMING",
        "CLAUDE_CODE_STARTUP_FAILURE_RESULTS",
        "CLAUDE_CODE_STARTER_",
        "CLAUDE_CODE_HOST_",
        "CLAUDE_CODE_QUESTION_PREVIEW_FORMAT",
        "CLAUDE_CODE_ENABLE_SDK_FILE_CHECKPOINTING",
        "CLAUDE_CODE_ENABLE_TASKS",
    ];
    let upper = name.to_ascii_uppercase();
    EXACT.contains(&upper.as_str()) || PREFIXES.iter().any(|p| upper.starts_with(p))
}

#[cfg(test)]
mod env_tests {
    use super::is_host_session_var;
    #[test]
    fn strips_host_markers_keeps_user_config() {
        for v in ["CLAUDECODE", "CLAUDE_CODE_CHILD_SESSION", "CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_MESSAGING_TOKEN", "CLAUDE_CODE_ENTRYPOINT", "AI_AGENT"] {
            assert!(is_host_session_var(v), "{v}");
        }
        for v in ["ANTHROPIC_API_KEY", "CLAUDE_CODE_USE_BEDROCK", "CLAUDE_CODE_GIT_BASH_PATH", "CLAUDE_CODE_MAX_OUTPUT_TOKENS", "PATH", "ORBIT_SESSION_ID"] {
            assert!(!is_host_session_var(v), "{v}");
        }
    }
}
