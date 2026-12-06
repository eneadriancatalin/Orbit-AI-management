//! Images an agent works with: files it mentions in its output (screenshots,
//! assets it reads or writes) and images created in its folder since it
//! started. Read-only; only image files can be read or opened.

use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::AppState;
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use tauri::State;

const EXTS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "ico"];
const MAX_IMAGE_BYTES: u64 = 20 * 1024 * 1024;
const SKIP_DIRS: &[&str] = &["node_modules", ".git", ".next", "dist", "build", "vendor", ".cache", "target", ".turbo", ".vercel", "coverage"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageRef {
    pub path: String,
    pub name: String,
    /// Milliseconds since the Unix epoch.
    pub modified: u64,
    pub bytes: u64,
    /// "mentioned" (in the agent's output) or "created" (new in the folder).
    pub source: &'static str,
}

fn is_image(p: &Path) -> bool {
    p.extension().and_then(|e| e.to_str()).map(|e| EXTS.contains(&e.to_ascii_lowercase().as_str())).unwrap_or(false)
}

fn millis(t: SystemTime) -> u64 {
    t.duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Remove ANSI escape sequences (colours, cursor moves) from terminal output.
pub fn strip_ansi(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        if c == '\u{1b}' {
            match it.peek() {
                Some('[') => {
                    it.next();
                    while let Some(&n) = it.peek() {
                        it.next();
                        if ('@'..='~').contains(&n) {
                            break;
                        }
                    }
                }
                Some(']') => {
                    // OSC … BEL or ST
                    it.next();
                    while let Some(n) = it.next() {
                        if n == '\u{7}' || (n == '\u{1b}' && it.peek() == Some(&'\\')) {
                            break;
                        }
                    }
                }
                _ => {
                    it.next();
                }
            }
            out.push(' ');
        } else if c == '\r' {
            out.push('\n');
        } else {
            out.push(c);
        }
    }
    out
}

/// Candidate image paths in text: for every "….png" (etc.), the absolute path
/// that ends there (Windows paths may contain spaces) or the token before it.
pub fn candidates(text: &str) -> Vec<String> {
    let lower = text.to_ascii_lowercase();
    let mut out: Vec<String> = Vec::new();
    for ext in EXTS {
        let needle = format!(".{ext}");
        let mut from = 0;
        while let Some(i) = lower[from..].find(&needle) {
            let end = from + i + needle.len();
            from = end;
            // must end the word
            if lower[end..].chars().next().map(|c| c.is_ascii_alphanumeric()).unwrap_or(false) {
                continue;
            }
            let line_start = text[..end].rfind('\n').map(|p| p + 1).unwrap_or(0);
            let line = &text[line_start..end];
            // absolute Windows path (X:\ or X:/), possibly with spaces
            let bytes = line.as_bytes();
            let mut abs = None;
            for k in 0..line.len().saturating_sub(2) {
                if bytes[k].is_ascii_alphabetic() && bytes[k + 1] == b':' && (bytes[k + 2] == b'\\' || bytes[k + 2] == b'/') && (k == 0 || !bytes[k - 1].is_ascii_alphanumeric()) {
                    abs = Some(k);
                }
            }
            let token_start = line.rfind(|c: char| c.is_whitespace() || "\"'`()[]<>|,".contains(c)).map(|p| p + 1).unwrap_or(0);
            if let Some(k) = abs {
                let p = line[k..].trim();
                if !p.contains(['"', '<', '>', '|', '?', '*']) {
                    out.push(p.to_string());
                }
            }
            let tok = line[token_start..].trim_start_matches(['.', '/']).to_string();
            let tok = if line[token_start..].starts_with("./") || line[token_start..].starts_with(".\\") { line[token_start + 2..].to_string() } else { tok };
            if !tok.is_empty() {
                out.push(line[token_start..].to_string());
                out.push(tok);
            }
        }
    }
    out.dedup();
    out
}

fn resolve(cwd: &Path, p: &str) -> Option<PathBuf> {
    let p = p.trim().trim_matches(['"', '\'', '`']);
    if p.is_empty() {
        return None;
    }
    let path = if Path::new(p).is_absolute() { PathBuf::from(p) } else { cwd.join(p) };
    let path = path.canonicalize().ok()?;
    (path.is_file() && is_image(&path)).then_some(path)
}

fn clean(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    s.strip_prefix(r"\\?\").map(str::to_string).unwrap_or(s)
}

/// New images in the folder since `since`, a few levels deep, skipping build and dependency folders.
fn created_since(root: &Path, since: SystemTime, out: &mut Vec<PathBuf>) {
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    let mut seen = 0usize;
    while let Some((dir, depth)) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&dir) else { continue };
        for e in rd.flatten() {
            seen += 1;
            if seen > 20_000 || out.len() > 200 {
                return;
            }
            let p = e.path();
            let Ok(ft) = e.file_type() else { continue };
            if ft.is_dir() {
                let name = e.file_name().to_string_lossy().to_string();
                if depth < 4 && !SKIP_DIRS.contains(&name.as_str()) {
                    stack.push((p, depth + 1));
                }
            } else if ft.is_file() && is_image(&p) {
                if let Ok(m) = e.metadata().and_then(|m| m.modified()) {
                    if m >= since {
                        out.push(p);
                    }
                }
            }
        }
    }
}

#[tauri::command]
pub async fn session_images(state: State<'_, AppState>, session_id: String) -> AppResult<Vec<ImageRef>> {
    let row = { db::get_session(&state.db.lock().unwrap(), &session_id)? };
    let cwd = PathBuf::from(&row.working_directory);
    let text = match state.pm.snapshot(&session_id) {
        Some((t, _)) => t,
        None => db::output_tail(&state.db.lock().unwrap(), &session_id, 1024 * 1024)?,
    };
    let mut found: Vec<(PathBuf, &'static str)> = Vec::new();
    for c in candidates(&strip_ansi(&text)) {
        if let Some(p) = resolve(&cwd, &c) {
            if !found.iter().any(|(f, _)| f == &p) {
                found.push((p, "mentioned"));
            }
        }
    }
    let started = chrono::DateTime::parse_from_rfc3339(&row.started_at).ok().map(|d| SystemTime::UNIX_EPOCH + std::time::Duration::from_millis(d.timestamp_millis().max(0) as u64));
    if let Some(since) = started {
        let mut created = Vec::new();
        created_since(&cwd, since, &mut created);
        for p in created {
            let p = p.canonicalize().unwrap_or(p);
            if !found.iter().any(|(f, _)| f == &p) {
                found.push((p, "created"));
            }
        }
    }
    let mut out: Vec<ImageRef> = found
        .into_iter()
        .filter_map(|(p, source)| {
            let m = std::fs::metadata(&p).ok()?;
            Some(ImageRef {
                name: p.file_name()?.to_string_lossy().to_string(),
                path: clean(&p),
                modified: m.modified().map(millis).unwrap_or(0),
                bytes: m.len(),
                source,
            })
        })
        .collect();
    out.sort_by(|a, b| b.modified.cmp(&a.modified));
    out.truncate(100);
    Ok(out)
}

fn checked_image(session_cwd: &str, path: &str) -> AppResult<PathBuf> {
    let p = resolve(Path::new(session_cwd), path).ok_or_else(|| AppError::Invalid("Not an image file, or it no longer exists.".into()))?;
    let len = std::fs::metadata(&p)?.len();
    if len > MAX_IMAGE_BYTES {
        return Err(AppError::Invalid("The image is larger than 20 MB.".into()));
    }
    Ok(p)
}

/// The image as a data: URL for the viewer.
#[tauri::command]
pub async fn image_data(state: State<'_, AppState>, session_id: String, path: String) -> AppResult<String> {
    use base64::Engine;
    let cwd = { db::get_session(&state.db.lock().unwrap(), &session_id)?.working_directory };
    let p = checked_image(&cwd, &path)?;
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        e => return Ok(format!("data:image/{e};base64,{}", base64::engine::general_purpose::STANDARD.encode(std::fs::read(&p)?))),
    };
    Ok(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(std::fs::read(&p)?)))
}

/// Open the image in the default image viewer.
#[tauri::command]
pub async fn image_open(state: State<'_, AppState>, session_id: String, path: String) -> AppResult<()> {
    let cwd = { db::get_session(&state.db.lock().unwrap(), &session_id)?.working_directory };
    let p = checked_image(&cwd, &path)?;
    crate::procutil::open_folder(&p).map_err(AppError::from)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn finds_paths() {
        let t = strip_ansi("\u{1b}[32m●\u{1b}[0m Saved screenshot to D:\\WEBSITEURI ARC\\ARC - multimetre.ro\\shots\\home page.png\nRead(public/logo.svg)\nsee ./img/a.webp, done");
        let c = candidates(&t);
        assert!(c.iter().any(|x| x == "D:\\WEBSITEURI ARC\\ARC - multimetre.ro\\shots\\home page.png"), "{c:?}");
        assert!(c.iter().any(|x| x == "public/logo.svg"), "{c:?}");
        assert!(c.iter().any(|x| x == "img/a.webp"), "{c:?}");
        assert!(candidates("file.pngx and package.json").is_empty());
    }
}

/// Saves an image pasted into ORBIT (clipboard) as a file the agent can
/// read; returns its path. Pasted images older than a week are removed.
#[tauri::command]
pub async fn image_paste_save(state: State<'_, AppState>, data: String, ext: String) -> AppResult<String> {
    use base64::Engine;
    let ext = match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => "jpg",
        "gif" => "gif",
        "webp" => "webp",
        "bmp" => "bmp",
        _ => "png",
    };
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.split_once(',').map(|(_, b)| b).unwrap_or(&data))
        .map_err(|e| crate::error::AppError::Invalid(format!("Not an image: {e}")))?;
    let dir = state.data_dir.join("pasted");
    std::fs::create_dir_all(&dir)?;
    if let Ok(list) = std::fs::read_dir(&dir) {
        let week = std::time::Duration::from_secs(7 * 24 * 3600);
        for f in list.flatten() {
            if f.metadata().and_then(|m| m.modified()).ok().and_then(|t| t.elapsed().ok()).map(|a| a > week).unwrap_or(false) {
                let _ = std::fs::remove_file(f.path());
            }
        }
    }
    let name = format!("paste-{}.{ext}", chrono::Local::now().format("%Y%m%d-%H%M%S-%3f"));
    let path = dir.join(name);
    std::fs::write(&path, bytes)?;
    Ok(path.to_string_lossy().into_owned())
}
