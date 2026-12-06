//! Claude Code hooks: the agent tells ORBIT what it is doing.
//!
//! Each Claude Code session gets a settings file (passed with `--settings`)
//! whose hooks run `orbit --orbit-hook <events file> <kind>`. That short-lived
//! process appends the hook's JSON input to the session's events file and
//! exits at once, without starting the app. The monitor thread reads the new
//! lines and updates the live session: a question or permission prompt means
//! "waiting", a finished turn "idle" (ready), a prompt or a tool run "running";
//! the tool about to run becomes the session's "what it is doing" detail.

use crate::models::SessionDetail;
use crate::process::{set_status, LiveSession};
use serde_json::Value;
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::AppHandle;

pub const ARG: &str = "--orbit-hook";

fn dir(data_dir: &Path) -> PathBuf {
    data_dir.join("hooks")
}

fn settings_file(data_dir: &Path, session_id: &str) -> PathBuf {
    dir(data_dir).join(format!("{session_id}.json"))
}

fn events_file(data_dir: &Path, session_id: &str) -> PathBuf {
    dir(data_dir).join(format!("{session_id}.events"))
}

/// Writes the session's hooks settings; returns the file to pass with `--settings`.
pub fn write_settings(data_dir: &Path, session_id: &str) -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let events = events_file(data_dir, session_id);
    let cmd = |kind: &str| {
        serde_json::json!({
            "type": "command",
            "command": exe.to_string_lossy(),
            "args": [ARG, events.to_string_lossy(), kind],
            "async": true,
            "timeout": 10
        })
    };
    let settings = serde_json::json!({
        "hooks": {
            "UserPromptSubmit": [{ "hooks": [cmd("prompt")] }],
            "Stop": [{ "hooks": [cmd("stop")] }],
            "Notification": [{ "matcher": "permission_prompt|elicitation_dialog", "hooks": [cmd("permission")] }],
            "PreToolUse": [{ "hooks": [cmd("pretool")] }],
            "PostToolUse": [{ "hooks": [cmd("tool")] }]
        }
    });
    std::fs::create_dir_all(dir(data_dir)).ok()?;
    let path = settings_file(data_dir, session_id);
    std::fs::write(&path, serde_json::to_vec_pretty(&settings).ok()?).ok()?;
    let _ = std::fs::remove_file(&events);
    Some(path)
}

/// Removes a session's hooks files once its agent has exited.
pub fn remove(data_dir: &Path, session_id: &str) {
    let _ = std::fs::remove_file(settings_file(data_dir, session_id));
    let _ = std::fs::remove_file(events_file(data_dir, session_id));
}

/// At startup no agent runs, so every hooks file is stale.
pub fn clear(data_dir: &Path) {
    let _ = std::fs::remove_dir_all(dir(data_dir));
}

/// Entry point of the short-lived hook process: `orbit --orbit-hook <file> <kind>`.
/// Returns true when this process was such a hook (and has done its job).
pub fn run_if_hook() -> bool {
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).map(String::as_str) != Some(ARG) {
        return false;
    }
    let (Some(file), Some(kind)) = (args.get(2), args.get(3)) else { return true };
    let mut input = String::new();
    let _ = std::io::stdin().take(256 * 1024).read_to_string(&mut input);
    let input: Value = serde_json::from_str(&input).unwrap_or(Value::Null);
    let line = serde_json::json!({ "kind": kind, "input": input }).to_string() + "\n";
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(file) {
        let _ = f.write_all(line.as_bytes());
    }
    true
}

/// Reads the session's new hook events and applies them.
pub fn poll(app: &AppHandle, data_dir: &Path, live: &Arc<LiveSession>) {
    let path = events_file(data_dir, &live.id);
    let Ok(mut f) = std::fs::File::open(&path) else { return };
    let mut offset = live.hook_offset.lock().unwrap();
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    if len <= *offset || f.seek(SeekFrom::Start(*offset)).is_err() {
        return;
    }
    let mut buf = String::new();
    if f.read_to_string(&mut buf).is_err() {
        return;
    }
    // Only whole lines; a line still being written is read next time.
    let Some(end) = buf.rfind('\n') else { return };
    *offset += (end + 1) as u64;
    drop(offset);
    for line in buf[..end].lines() {
        if let Ok(v) = serde_json::from_str::<Value>(line) {
            apply(app, live, v["kind"].as_str().unwrap_or(""), &v["input"]);
        }
    }
}

fn apply(app: &AppHandle, live: &Arc<LiveSession>, kind: &str, input: &Value) {
    live.hooked.store(true, Ordering::SeqCst);
    let status = live.status.lock().unwrap().clone();
    let set_detail = |d: Option<SessionDetail>| *live.detail.lock().unwrap() = d;
    match kind {
        "prompt" => {
            set_detail(None);
            set_status(app, live, "running", Some(("session.working", "Agent is working")));
        }
        "pretool" => {
            let tool = input["tool_name"].as_str().unwrap_or("");
            if tool == "AskUserQuestion" {
                let q = input["tool_input"]["questions"][0]["question"].as_str().unwrap_or("").to_string();
                set_detail(Some(SessionDetail { kind: "question".into(), text: clip(&q, 200) }));
                set_status(app, live, "waiting", Some(("session.waiting", "Agent asks you a question")));
            } else if let Some(text) = describe(tool, &input["tool_input"], &live.cwd) {
                set_detail(Some(SessionDetail { kind: "tool".into(), text }));
                crate::process::emit_session(app, &live.id);
            }
        }
        // A tool ran: the question or permission it waited on was answered.
        "tool" if status == "waiting" => {
            // The question or permission is settled; don't keep showing it.
            let settled = live.detail.lock().unwrap().as_ref().map(|d| d.kind != "tool").unwrap_or(false);
            if settled {
                set_detail(None);
            }
            set_status(app, live, "running", Some(("session.working", "Agent is working again")));
        }
        "permission" => {
            // Claude Code also sends this while its own question waits: keep the question.
            if live.detail.lock().unwrap().as_ref().map(|d| d.kind == "question").unwrap_or(false) {
                return;
            }
            // The permission is for the tool announced just before (PreToolUse).
            let tool = live.detail.lock().unwrap().as_ref().filter(|d| d.kind == "tool").map(|d| d.text.clone());
            let text = tool.unwrap_or_else(|| clip(input["message"].as_str().unwrap_or(""), 200));
            set_detail(Some(SessionDetail { kind: "permission".into(), text }));
            set_status(app, live, "waiting", Some(("session.waiting", "Agent needs your permission")));
        }
        "stop" => {
            set_detail(None);
            set_status(app, live, "idle", Some(("session.idle", "Agent finished and is ready for your next message")));
        }
        _ => {}
    }
}

fn clip(s: &str, max: usize) -> String {
    let s = s.trim();
    let first = s.lines().next().unwrap_or("");
    let mut out: String = first.chars().take(max).collect();
    if out.len() < s.len() {
        out.push('…');
    }
    out
}

/// A short "what it is doing" line for a tool call, e.g. "Bash: npm run build".
fn describe(tool: &str, input: &Value, cwd: &Path) -> Option<String> {
    let s = |k: &str| input[k].as_str().unwrap_or("").to_string();
    let path = |k: &str| {
        let p = s(k);
        let rel = Path::new(&p).strip_prefix(cwd).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or(p.clone());
        if rel.is_empty() { p } else { rel }
    };
    let arg = match tool {
        "Bash" | "PowerShell" => s("command"),
        "Edit" | "MultiEdit" | "Write" | "Read" | "NotebookEdit" => path(if tool == "NotebookEdit" { "notebook_path" } else { "file_path" }),
        "Grep" | "Glob" => s("pattern"),
        "WebFetch" => s("url"),
        "WebSearch" => s("query"),
        "Task" | "Agent" => s("description"),
        "TodoWrite" | "AskUserQuestion" => return None,
        _ => String::new(),
    };
    let tool = tool.strip_prefix("mcp__").map(|t| t.rsplit("__").next().unwrap_or(t)).unwrap_or(tool);
    Some(if arg.is_empty() { tool.to_string() } else { format!("{tool}: {}", clip(&arg, 120)) })
}
