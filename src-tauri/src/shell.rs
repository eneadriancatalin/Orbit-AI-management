//! Windows Explorer integration: "Open in ORBIT" on folders.
//!
//! * Registration is per-user (HKCU\Software\Classes), so no admin rights are
//!   needed, and it only ever points at ORBIT's own executable with a single
//!   `--open "<folder>"` argument. It is opt-in from Settings.
//! * A launch with `--open <path>` (first instance or forwarded by the
//!   single-instance plugin) registers the folder as a project if needed and
//!   tells the UI to show it. Paths are validated: absolute, existing folder.

use crate::db;
use crate::error::{AppError, AppResult};
use crate::state::AppState;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};

const VERB_KEY: &str = "ORBIT";
const LABEL: &str = "Open in ORBIT";
/// Folder itself, and the empty area inside an open folder.
const PARENTS: [&str; 2] = [r"Software\Classes\Directory\shell", r"Software\Classes\Directory\Background\shell"];

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OpenRequest {
    pub project_id: String,
    pub created: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellIntegration {
    pub supported: bool,
    pub enabled: bool,
    /// The registered command points at a different executable (e.g. a dev
    /// build or an older install location).
    pub stale: bool,
    pub executable: String,
}

/// Extract the folder from argv: `--open <path>` or `--open=<path>`.
pub fn open_arg(args: &[String]) -> Option<String> {
    let mut it = args.iter().skip(1);
    while let Some(a) = it.next() {
        if a == "--open" {
            return it.next().cloned();
        }
        if let Some(v) = a.strip_prefix("--open=") {
            return Some(v.to_string());
        }
    }
    None
}

/// Strip the `\\?\` prefix Windows adds when canonicalizing.
pub fn clean_canonical(p: &Path) -> PathBuf {
    let c = std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let s = c.to_string_lossy();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        if !stripped.starts_with("UNC") {
            return PathBuf::from(stripped);
        }
    }
    c
}

/// Find or register the folder as a project.
pub fn resolve_project(state: &AppState, raw: &str) -> AppResult<OpenRequest> {
    let trimmed = raw.trim().trim_matches('"');
    let p = PathBuf::from(trimmed);
    if !p.is_absolute() || !p.is_dir() {
        return Err(AppError::Invalid(format!("Not an existing folder: {trimmed}")));
    }
    let canonical = clean_canonical(&p);
    let path = canonical.to_string_lossy().to_string();
    let db = state.db.lock().unwrap();
    if let Some(existing) = db::list_projects(&db)?.into_iter().find(|r| r.path.eq_ignore_ascii_case(&path)) {
        return Ok(OpenRequest { project_id: existing.id, created: false });
    }
    let name = canonical.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| path.clone());
    let row = db::insert_project(&db, &name, &path)?;
    Ok(OpenRequest { project_id: row.id, created: true })
}

/// Handle an `--open` request: resolve, then either deliver it to the UI or
/// park it until the UI asks (`take_pending_open`) right after it loads.
pub fn handle_open(app: &AppHandle, raw: &str) {
    let state = app.state::<AppState>();
    let result = resolve_project(&state, raw);
    match result {
        Ok(req) => {
            *state.pending_open.lock().unwrap() = Some(req.clone());
            let _ = app.emit("open-project", req);
        }
        Err(e) => {
            let _ = app.emit("open-project-error", e.to_string());
        }
    }
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

fn exe_path() -> String {
    std::env::current_exe().map(|p| clean_canonical(&p).to_string_lossy().to_string()).unwrap_or_default()
}

fn command_line(exe: &str) -> String {
    // %V = the folder (or the background folder). Quoted to survive spaces.
    format!("\"{exe}\" --open \"%V\"")
}

#[cfg(windows)]
pub fn status() -> ShellIntegration {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let exe = exe_path();
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let mut enabled = true;
    let mut stale = false;
    for parent in PARENTS {
        match hkcu.open_subkey(format!(r"{parent}\{VERB_KEY}\command")).and_then(|k| k.get_value::<String, _>("")) {
            Ok(cmd) => stale |= !cmd.eq_ignore_ascii_case(&command_line(&exe)),
            Err(_) => enabled = false,
        }
    }
    ShellIntegration { supported: true, enabled, stale: enabled && stale, executable: exe }
}

#[cfg(windows)]
pub fn set(enabled: bool) -> AppResult<ShellIntegration> {
    use winreg::enums::HKEY_CURRENT_USER;
    use winreg::RegKey;
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let exe = exe_path();
    if exe.is_empty() {
        return Err(AppError::Other("Could not determine ORBIT's executable path.".into()));
    }
    for parent in PARENTS {
        let key_path = format!(r"{parent}\{VERB_KEY}");
        if enabled {
            let (verb, _) = hkcu.create_subkey(&key_path).map_err(|e| AppError::Other(e.to_string()))?;
            verb.set_value("", &LABEL).map_err(|e| AppError::Other(e.to_string()))?;
            verb.set_value("Icon", &format!("\"{exe}\",0")).map_err(|e| AppError::Other(e.to_string()))?;
            let (cmd, _) = verb.create_subkey("command").map_err(|e| AppError::Other(e.to_string()))?;
            cmd.set_value("", &command_line(&exe)).map_err(|e| AppError::Other(e.to_string()))?;
        } else {
            match hkcu.delete_subkey_all(&key_path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(e) => return Err(AppError::Other(e.to_string())),
            }
        }
    }
    Ok(status())
}

#[cfg(not(windows))]
pub fn status() -> ShellIntegration {
    ShellIntegration { supported: false, enabled: false, stale: false, executable: exe_path() }
}

#[cfg(not(windows))]
pub fn set(_enabled: bool) -> AppResult<ShellIntegration> {
    Err(AppError::Other("Explorer integration is only available on Windows.".into()))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn v(a: &[&str]) -> Vec<String> {
        a.iter().map(|s| s.to_string()).collect()
    }
    #[test]
    fn parses_open_arg() {
        assert_eq!(open_arg(&v(&["orbit.exe", "--open", r"C:\x y"])), Some(r"C:\x y".into()));
        assert_eq!(open_arg(&v(&["orbit.exe", r"--open=D:\p"])), Some(r"D:\p".into()));
        assert_eq!(open_arg(&v(&["orbit.exe"])), None);
        assert_eq!(open_arg(&v(&["orbit.exe", "--open"])), None);
    }
    #[test]
    fn command_is_quoted() {
        assert_eq!(command_line(r"C:\A B\orbit.exe"), r#""C:\A B\orbit.exe" --open "%V""#);
    }
}
