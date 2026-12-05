//! Helpers for spawning application-managed helper processes (git, version
//! probes, taskkill). Never used to run user-supplied command strings.

use std::ffi::OsStr;
use std::path::Path;
use std::process::Command;

/// A `Command` that never flashes a console window on Windows.
pub fn hidden_command<S: AsRef<OsStr>>(program: S) -> Command {
    #[allow(unused_mut)]
    let mut cmd = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd
}

/// Terminate a process and all of its descendants.
pub fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        let _ = hidden_command("taskkill").args(["/PID", &pid.to_string(), "/T", "/F"]).output();
    }
    #[cfg(not(windows))]
    {
        let _ = hidden_command("kill").args(["-TERM", &format!("-{pid}")]).output();
        let _ = hidden_command("kill").args(["-TERM", &pid.to_string()]).output();
    }
}

/// Reveal a directory in the platform file manager.
pub fn open_folder(path: &Path) -> std::io::Result<()> {
    #[cfg(windows)]
    let program = "explorer";
    #[cfg(target_os = "macos")]
    let program = "open";
    #[cfg(all(unix, not(target_os = "macos")))]
    let program = "xdg-open";
    hidden_command(program).arg(path).spawn().map(|_| ())
}

/// Open an http(s) URL in the default browser.
pub fn open_url(url: &str) -> std::io::Result<()> {
    #[cfg(windows)]
    return hidden_command("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn().map(|_| ());
    #[cfg(target_os = "macos")]
    return hidden_command("open").arg(url).spawn().map(|_| ());
    #[cfg(all(unix, not(target_os = "macos")))]
    return hidden_command("xdg-open").arg(url).spawn().map(|_| ());
}

/// VS Code's own executable (Code.exe), found next to the `code` launcher on
/// PATH or in its default install folders. Launched directly, never via cmd.
pub fn vscode_exe() -> Option<std::path::PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(launcher) = which::which("code") {
        // …\Microsoft VS Code\bin\code(.cmd) → …\Microsoft VS Code\Code.exe
        if let Some(root) = launcher.parent().and_then(|p| p.parent()) {
            candidates.push(root.join("Code.exe"));
        }
    }
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        candidates.push(Path::new(&local).join("Programs").join("Microsoft VS Code").join("Code.exe"));
    }
    if let Some(pf) = std::env::var_os("ProgramFiles") {
        candidates.push(Path::new(&pf).join("Microsoft VS Code").join("Code.exe"));
    }
    candidates.into_iter().find(|p| p.is_file())
}
