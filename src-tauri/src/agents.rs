//! Agent adapters.
//!
//! Each CLI agent has different, documented capabilities. ORBIT never assumes
//! parity: every adapter declares what its CLI supports and builds its own
//! argument list. Sources (checked 2026-12):
//!   Claude Code — `claude --help`: [prompt], --model, --session-id <uuid>, --resume <id>, -c
//!   Codex CLI   — developer docs: [PROMPT], -m, `codex resume --last` (cwd-scoped)
//!   Gemini CLI  — geminicli.com/docs/cli: -i <prompt>, -m, -v, --resume latest
//!   OpenCode    — opencode.ai/v1/docs/cli: --prompt, -m provider/model, -c

use crate::error::{AppError, AppResult};
use crate::models::{AgentConfiguration, Capabilities};
use crate::procutil::hidden_command;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// How a session should be launched.
#[derive(Debug, Clone)]
pub enum LaunchMode {
    New,
    /// Resume an exact prior conversation (adapter must support `resume`).
    Resume(String),
    /// Continue the most recent conversation in the working directory.
    ContinueLast,
    /// Let the user pick an earlier conversation of this folder in the agent's
    /// own list (e.g. ones started in VS Code or a terminal).
    Pick,
}

#[derive(Debug, Clone)]
pub struct LaunchOptions {
    pub mode: LaunchMode,
    pub prompt: Option<String>,
    pub model: Option<String>,
    /// Conversation id ORBIT assigns up front (only for adapters that accept one).
    pub agent_session_id: Option<String>,
    /// False when the program is reached through cmd.exe; free text then
    /// must never be put on the command line.
    pub allow_text_args: bool,
}

pub struct BuiltArgs {
    pub args: Vec<String>,
    /// True when the initial prompt was passed as an argument; otherwise the
    /// process manager types it into the PTY once the agent is ready.
    pub prompt_in_args: bool,
}

pub trait AgentAdapter: Send + Sync {
    fn id(&self) -> &'static str;
    fn provider(&self) -> &'static str;
    fn name(&self) -> &'static str;
    fn binaries(&self) -> &'static [&'static str];
    fn capabilities(&self) -> Capabilities;
    fn install_hint(&self) -> &'static str;
    fn docs_url(&self) -> &'static str;
    fn version_args(&self) -> &'static [&'static str] {
        &["--version"]
    }
    /// Whether ORBIT can choose the agent's conversation id at launch.
    fn assigns_session_id(&self) -> bool {
        false
    }
    fn build_args(&self, o: &LaunchOptions) -> BuiltArgs;
    /// Arguments that give the agent access to one more folder (group
    /// sessions). `None` when the agent has no such option.
    fn extra_dir_args(&self, _dir: &str) -> Option<Vec<String>> {
        None
    }
}

fn model_args(flag: &str, model: &Option<String>) -> Vec<String> {
    match model {
        Some(m) if is_safe_token(m) => vec![flag.into(), m.clone()],
        _ => vec![],
    }
}

/// Model names, ids and branch-like tokens: no spaces or shell metacharacters.
pub fn is_safe_token(s: &str) -> bool {
    !s.is_empty() && s.len() <= 128 && s.chars().all(|c| c.is_ascii_alphanumeric() || "._:/-@+=".contains(c))
}

/* ------------------------------ Claude Code ------------------------------ */

pub struct ClaudeCode;
impl AgentAdapter for ClaudeCode {
    fn id(&self) -> &'static str { "claude-code" }
    fn provider(&self) -> &'static str { "claude-code" }
    fn name(&self) -> &'static str { "Claude Code" }
    fn binaries(&self) -> &'static [&'static str] { &["claude"] }
    fn capabilities(&self) -> Capabilities {
        Capabilities { headless: true, structured_output: true, resume: true, continue_last: true, interactive: true, model_selection: true }
    }
    fn install_hint(&self) -> &'static str { "npm install -g @anthropic-ai/claude-code" }
    fn docs_url(&self) -> &'static str { "https://docs.claude.com/en/docs/claude-code" }
    fn assigns_session_id(&self) -> bool { true }
    // `--add-dir=<dir>` (not two args): the option is variadic and would
    // otherwise swallow the prompt that follows.
    fn extra_dir_args(&self, dir: &str) -> Option<Vec<String>> { Some(vec![format!("--add-dir={dir}")]) }
    fn build_args(&self, o: &LaunchOptions) -> BuiltArgs {
        let mut args = model_args("--model", &o.model);
        match &o.mode {
            LaunchMode::New => {
                if let Some(id) = &o.agent_session_id {
                    args.extend(["--session-id".into(), id.clone()]);
                }
            }
            LaunchMode::Resume(id) => args.extend(["--resume".into(), id.clone()]),
            LaunchMode::ContinueLast => args.push("--continue".into()),
            LaunchMode::Pick => args.push("--resume".into()),
        }
        let mut prompt_in_args = false;
        if let (Some(p), true) = (&o.prompt, o.allow_text_args) {
            args.push(p.clone());
            prompt_in_args = true;
        }
        BuiltArgs { args, prompt_in_args }
    }
}

/* ------------------------------ Codex CLI ------------------------------ */

pub struct Codex;
impl AgentAdapter for Codex {
    fn id(&self) -> &'static str { "codex" }
    fn provider(&self) -> &'static str { "codex" }
    fn name(&self) -> &'static str { "Codex" }
    fn binaries(&self) -> &'static [&'static str] { &["codex"] }
    fn capabilities(&self) -> Capabilities {
        // `codex resume <id>` exists, but the id can't be chosen or reliably
        // captured from the TUI, so exact resume is reported as unsupported.
        Capabilities { headless: true, structured_output: true, resume: false, continue_last: true, interactive: true, model_selection: true }
    }
    fn install_hint(&self) -> &'static str { "npm install -g @openai/codex" }
    fn docs_url(&self) -> &'static str { "https://github.com/openai/codex" }
    fn extra_dir_args(&self, dir: &str) -> Option<Vec<String>> { Some(vec![format!("--add-dir={dir}")]) }
    fn build_args(&self, o: &LaunchOptions) -> BuiltArgs {
        let mut args: Vec<String> = Vec::new();
        if matches!(o.mode, LaunchMode::ContinueLast) {
            args.extend(["resume".into(), "--last".into()]);
        }
        args.extend(model_args("-m", &o.model));
        let mut prompt_in_args = false;
        if let (Some(p), true, LaunchMode::New) = (&o.prompt, o.allow_text_args, &o.mode) {
            args.push(p.clone());
            prompt_in_args = true;
        }
        BuiltArgs { args, prompt_in_args }
    }
}

/* ------------------------------ Gemini CLI ------------------------------ */

pub struct Gemini;
impl AgentAdapter for Gemini {
    fn id(&self) -> &'static str { "gemini" }
    fn provider(&self) -> &'static str { "gemini" }
    fn name(&self) -> &'static str { "Gemini CLI" }
    fn binaries(&self) -> &'static [&'static str] { &["gemini"] }
    fn capabilities(&self) -> Capabilities {
        Capabilities { headless: true, structured_output: true, resume: false, continue_last: true, interactive: true, model_selection: true }
    }
    fn install_hint(&self) -> &'static str { "npm install -g @google/gemini-cli" }
    fn docs_url(&self) -> &'static str { "https://geminicli.com/docs/cli/cli-reference/" }
    fn extra_dir_args(&self, dir: &str) -> Option<Vec<String>> { Some(vec![format!("--include-directories={dir}")]) }
    fn build_args(&self, o: &LaunchOptions) -> BuiltArgs {
        let mut args = model_args("-m", &o.model);
        if matches!(o.mode, LaunchMode::ContinueLast) {
            args.extend(["--resume".into(), "latest".into()]);
        }
        let mut prompt_in_args = false;
        if let (Some(p), true, LaunchMode::New) = (&o.prompt, o.allow_text_args, &o.mode) {
            args.extend(["-i".into(), p.clone()]);
            prompt_in_args = true;
        }
        BuiltArgs { args, prompt_in_args }
    }
}

/* ------------------------------ OpenCode ------------------------------ */

pub struct OpenCode;
impl AgentAdapter for OpenCode {
    fn id(&self) -> &'static str { "opencode" }
    fn provider(&self) -> &'static str { "opencode" }
    fn name(&self) -> &'static str { "OpenCode" }
    fn binaries(&self) -> &'static [&'static str] { &["opencode"] }
    fn capabilities(&self) -> Capabilities {
        Capabilities { headless: true, structured_output: true, resume: false, continue_last: true, interactive: true, model_selection: true }
    }
    fn install_hint(&self) -> &'static str { "npm install -g opencode-ai" }
    fn docs_url(&self) -> &'static str { "https://opencode.ai/docs/cli/" }
    fn build_args(&self, o: &LaunchOptions) -> BuiltArgs {
        let mut args = model_args("-m", &o.model);
        if matches!(o.mode, LaunchMode::ContinueLast) {
            args.push("--continue".into());
        }
        // `--prompt` pre-fills the TUI but is not documented to submit it,
        // so ORBIT types the prompt into the PTY instead.
        BuiltArgs { args, prompt_in_args: false }
    }
}

pub fn builtin_adapters() -> Vec<Box<dyn AgentAdapter>> {
    vec![Box::new(ClaudeCode), Box::new(Codex), Box::new(Gemini), Box::new(OpenCode)]
}

pub fn adapter_for(id: &str) -> Option<Box<dyn AgentAdapter>> {
    builtin_adapters().into_iter().find(|a| a.id() == id)
}

/// Capabilities of user-registered custom agents: interactive only.
pub fn custom_capabilities() -> Capabilities {
    Capabilities { headless: false, structured_output: false, resume: false, continue_last: false, interactive: true, model_selection: false }
}

/* ------------------------------ detection ------------------------------ */

/// Extra install locations beyond PATH (npm global, native installers, bun).
fn extra_dirs() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Some(h) = dirs::home_dir() {
        v.push(h.join(".local").join("bin"));
        v.push(h.join(".claude").join("local"));
        v.push(h.join(".bun").join("bin"));
        v.push(h.join(".opencode").join("bin"));
        v.push(h.join("AppData").join("Roaming").join("npm"));
    }
    v
}

pub fn locate(binaries: &[&str]) -> Option<PathBuf> {
    for b in binaries {
        if let Ok(p) = which::which(b) {
            return Some(p);
        }
    }
    let exts: &[&str] = if cfg!(windows) { &["exe", "cmd", "bat"] } else { &[""] };
    for d in extra_dirs() {
        for b in binaries {
            for e in exts {
                let p = if e.is_empty() { d.join(b) } else { d.join(format!("{b}.{e}")) };
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }
    None
}

/// Validate a user-supplied executable path before ORBIT will ever run it.
pub fn validate_executable(path: &str) -> AppResult<PathBuf> {
    let p = PathBuf::from(path.trim());
    if !p.is_absolute() {
        return Err(AppError::Invalid("Executable path must be absolute.".into()));
    }
    if !p.is_file() {
        return Err(AppError::Invalid(format!("No file at {}", p.display())));
    }
    if cfg!(windows) {
        let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
        if !["exe", "cmd", "bat", "com"].contains(&ext.as_str()) {
            return Err(AppError::Invalid("On Windows the executable must be an .exe, .cmd, .bat or .com file.".into()));
        }
    }
    Ok(p)
}

/// Concrete program + leading args to run an installed agent.
#[derive(Debug, Clone)]
pub struct LaunchTarget {
    pub program: PathBuf,
    pub prefix_args: Vec<String>,
    /// Reached through cmd.exe: free-text arguments are not allowed.
    pub via_shell: bool,
}

/// Resolve npm-style `.cmd` shims to the real executable (or node + script),
/// so ORBIT never needs `cmd.exe` to start an agent. Falls back to
/// `cmd.exe /d /c <shim>` with text arguments disabled.
pub fn resolve_launch(path: &Path) -> LaunchTarget {
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if ext == "cmd" || ext == "bat" {
        if let Some(t) = parse_shim(path) {
            return t;
        }
        return LaunchTarget {
            program: PathBuf::from("cmd.exe"),
            prefix_args: vec!["/d".into(), "/c".into(), path.to_string_lossy().into()],
            via_shell: true,
        };
    }
    LaunchTarget { program: path.to_path_buf(), prefix_args: vec![], via_shell: false }
}

fn parse_shim(shim: &Path) -> Option<LaunchTarget> {
    let text = std::fs::read_to_string(shim).ok()?;
    let dir = shim.parent()?;
    let mut target: Option<PathBuf> = None;
    for seg in text.split('"').skip(1).step_by(2) {
        let lower = seg.to_ascii_lowercase();
        let rest = if let Some(r) = lower.find("%dp0%").map(|i| &seg[i + 5..]) {
            r
        } else if let Some(r) = lower.find("%~dp0").map(|i| &seg[i + 5..]) {
            r
        } else {
            continue;
        };
        let rel = rest.trim_start_matches(['\\', '/']);
        if rel.eq_ignore_ascii_case("node.exe") || rel.is_empty() {
            continue;
        }
        target = Some(dir.join(rel));
    }
    let t = target?;
    if !t.is_file() {
        return None;
    }
    let ext = t.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase();
    if ext == "exe" {
        return Some(LaunchTarget { program: t, prefix_args: vec![], via_shell: false });
    }
    // JavaScript entry (".js", ".cjs", ".mjs" or extension-less node script).
    let is_js = matches!(ext.as_str(), "js" | "cjs" | "mjs")
        || std::fs::read_to_string(&t).map(|s| s.starts_with("#!/usr/bin/env node")).unwrap_or(false);
    if !is_js {
        return None;
    }
    let local_node = dir.join("node.exe");
    let node = if local_node.is_file() { local_node } else { which::which("node").ok()? };
    Some(LaunchTarget { program: node, prefix_args: vec![t.to_string_lossy().into()], via_shell: false })
}

/// Run `<agent> --version` with a timeout and extract a version string.
/// A real Windows program starts with the "MZ" header. npm placeholders
/// (left behind when an install script was blocked or an update failed) are
/// tiny text files with an .exe name, which Windows refuses to run with a
/// cryptic "not compatible with this version" error.
pub fn check_binary(target: &LaunchTarget) -> Result<(), String> {
    let p = &target.program;
    let is_exe = p.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("exe")).unwrap_or(false);
    if !is_exe {
        return Ok(());
    }
    use std::io::Read;
    let mut head = [0u8; 2];
    let ok = std::fs::File::open(p).and_then(|mut f| f.read_exact(&mut head)).is_ok() && &head == b"MZ";
    if ok {
        return Ok(());
    }
    let size = std::fs::metadata(p).map(|m| m.len()).unwrap_or(0);
    Err(format!(
        "{} is not a working program ({size} bytes). The install looks incomplete, often because npm blocked its install script or an auto-update failed. Reinstall the CLI.",
        p.display()
    ))
}

pub fn probe_version(target: &LaunchTarget, args: &[&str]) -> Result<String, String> {
    check_binary(target)?;
    let mut cmd = hidden_command(&target.program);
    cmd.args(&target.prefix_args).args(args);
    cmd.stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if start.elapsed() > Duration::from_secs(10) => {
                let _ = child.kill();
                return Err("timed out".into());
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(50)),
            Err(e) => return Err(e.to_string()),
        }
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
    extract_version(&text).ok_or_else(|| text.lines().next().unwrap_or("no output").chars().take(120).collect())
}

fn extract_version(s: &str) -> Option<String> {
    for word in s.split(|c: char| c.is_whitespace() || c == ',' || c == '(' || c == ')') {
        let w = word.trim_start_matches('v');
        let parts: Vec<&str> = w.split('.').collect();
        if parts.len() >= 2 && parts.iter().take(2).all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_digit())) {
            return Some(w.trim_end_matches('.').to_string());
        }
    }
    None
}

pub fn parse_configuration(json: &str) -> AgentConfiguration {
    serde_json::from_str(json).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn versions() {
        assert_eq!(extract_version("2.1.316 (Claude Code)").as_deref(), Some("2.1.316"));
        assert_eq!(extract_version("codex-cli 0.174.0").as_deref(), Some("0.174.0"));
        assert_eq!(extract_version("v1.19.6\n").as_deref(), Some("1.19.6"));
        assert_eq!(extract_version("nope"), None);
    }
    #[test]
    fn tokens() {
        assert!(is_safe_token("claude-opus-5-5"));
        assert!(is_safe_token("anthropic/claude-sonnet-5-5"));
        assert!(!is_safe_token("a & calc"));
        assert!(!is_safe_token("x\"y"));
    }
    #[test]
    fn claude_args() {
        let o = LaunchOptions {
            mode: LaunchMode::New,
            prompt: Some("fix the bug".into()),
            model: Some("bad model; rm".into()),
            agent_session_id: Some("abc".into()),
            allow_text_args: true,
        };
        let b = ClaudeCode.build_args(&o);
        assert_eq!(b.args, vec!["--session-id", "abc", "fix the bug"]);
        assert!(b.prompt_in_args);
    }
}
