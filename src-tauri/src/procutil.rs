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
