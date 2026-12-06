//! Tauri commands — the complete surface the webview can call.
//!
//! The frontend can only refer to registered projects, detected/configured
//! agents and ORBIT-owned sessions by id. It can never supply a program or a
//! command line; executables come from detection or from a validated,
//! user-approved custom agent path.

use crate::agents::{self, LaunchMode, LaunchOptions};
use crate::db;
use crate::error::{AppError, AppResult};
use crate::git;
use crate::models::*;
use crate::process::{self, SpawnSpec};
use crate::procutil;
use crate::state::AppState;
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};

/* ------------------------------ bootstrap ------------------------------ */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    version: &'static str,
    os: &'static str,
    arch: &'static str,
    debug: bool,
    data_dir: String,
    git_available: bool,
}

#[tauri::command]
pub fn app_info(state: State<AppState>) -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION"),
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        debug: cfg!(debug_assertions),
        data_dir: state.data_dir.to_string_lossy().into(),
        git_available: git::available(),
    }
}

/* ------------------------------ projects ------------------------------ */

fn project_dto(row: ProjectRow) -> ProjectDto {
    let p = Path::new(&row.path);
    let exists = p.is_dir();
    let git = if exists { git::summary(p) } else { GitSummary::default() };
    ProjectDto { row, git, exists }
}

#[tauri::command]
pub async fn projects_list(state: State<'_, AppState>) -> AppResult<Vec<ProjectDto>> {
    let rows = { db::list_projects(&state.db.lock().unwrap())? };
    Ok(rows.into_iter().map(project_dto).collect())
}

#[tauri::command]
pub async fn project_add(state: State<'_, AppState>, path: String) -> AppResult<ProjectDto> {
    let p = PathBuf::from(path.trim());
    if !p.is_absolute() || !p.is_dir() {
        return Err(AppError::Invalid("Choose an existing folder.".into()));
    }
    let canonical = dunce_canonical(&p);
    let name = canonical.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| canonical.to_string_lossy().into());
    let row = { db::insert_project(&state.db.lock().unwrap(), &name, &canonical.to_string_lossy())? };
    Ok(project_dto(row))
}

/// Canonicalize without the `\\?\` prefix Windows adds.
fn dunce_canonical(p: &Path) -> PathBuf {
    let c = std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
    let s = c.to_string_lossy();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        if !stripped.starts_with("UNC") {
            return PathBuf::from(stripped);
        }
    }
    c
}

#[tauri::command]
pub async fn project_update(state: State<'_, AppState>, id: String, name: Option<String>, pinned: Option<bool>) -> AppResult<ProjectDto> {
    if let Some(n) = &name {
        if n.trim().is_empty() {
            return Err(AppError::Invalid("Name cannot be empty.".into()));
        }
    }
    let row = { db::update_project(&state.db.lock().unwrap(), &id, name.as_deref().map(str::trim), pinned)? };
    Ok(project_dto(row))
}

/// Unregister a project. Files on disk are never touched. Refuses while it
/// has running sessions.
#[tauri::command]
pub async fn project_remove(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let db = state.db.lock().unwrap();
    let live = db::list_sessions(&db)?.into_iter().any(|s| s.project_id == id && state.pm.is_live(&s.id));
    if live {
        return Err(AppError::Invalid("Stop this project's running sessions first.".into()));
    }
    db::delete_project(&db, &id)
}

#[tauri::command]
pub async fn project_branches(state: State<'_, AppState>, id: String) -> AppResult<Vec<String>> {
    let p = { db::get_project(&state.db.lock().unwrap(), &id)? };
    git::branches(Path::new(&p.path))
}

/// Open a folder ORBIT knows about (project or session directory).
#[tauri::command]
pub async fn open_folder(state: State<'_, AppState>, project_id: Option<String>, session_id: Option<String>) -> AppResult<()> {
    let path = {
        let db = state.db.lock().unwrap();
        if let Some(s) = session_id {
            db::get_session(&db, &s)?.working_directory
        } else if let Some(p) = project_id {
            db::get_project(&db, &p)?.path
        } else {
            return Err(AppError::Invalid("Nothing to open.".into()));
        }
    };
    procutil::open_folder(Path::new(&path)).map_err(AppError::from)
}

/// Commit every change in a session's folder (project or worktree) with the
/// user's message. The UI asks for confirmation first; ORBIT never pushes.
#[tauri::command]
pub async fn git_commit(state: State<'_, AppState>, session_id: String, message: String) -> AppResult<String> {
    let msg = message.trim();
    if msg.is_empty() || msg.chars().count() > 5000 {
        return Err(AppError::Invalid("Write a commit message (up to 5000 characters).".into()));
    }
    let path = { db::get_session(&state.db.lock().unwrap(), &session_id)?.working_directory };
    let dir = Path::new(&path);
    if !git::is_repo(dir) {
        return Err(AppError::Invalid("This project is not a Git repository.".into()));
    }
    git::commit_all(dir, msg)
}

#[tauri::command]
pub async fn open_in_editor(state: State<'_, AppState>, project_id: String) -> AppResult<()> {
    let path = { db::get_project(&state.db.lock().unwrap(), &project_id)?.path };
    let exe = procutil::vscode_exe().ok_or_else(|| AppError::Invalid("VS Code was not found on this computer.".into()))?;
    procutil::hidden_command(exe).arg(&path).spawn().map(|_| ()).map_err(AppError::from)
}

/// Only plain http(s) addresses with a host, no spaces or quotes.
fn valid_url(url: &str) -> bool {
    let rest = url.strip_prefix("https://").or_else(|| url.strip_prefix("http://"));
    match rest {
        Some(r) => {
            let host = r.split(['/', ':', '?', '#']).next().unwrap_or("");
            !host.is_empty()
                && host.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
                && url.len() <= 2048
                && !url.chars().any(|c| c.is_whitespace() || c.is_control() || "\"'<>`^{}|\\".contains(c))
        }
        None => false,
    }
}

#[tauri::command]
pub async fn open_url(url: String) -> AppResult<()> {
    if !valid_url(&url) {
        return Err(AppError::Invalid("Only http(s) addresses can be opened.".into()));
    }
    procutil::open_url(&url).map_err(AppError::from)
}

#[derive(Serialize)]
pub struct SiteLink {
    pub label: String,
    pub url: String,
}

/// Addresses for "Open website": local dev servers the project's running
/// agents printed (localhost:PORT), and the domain in the project's name.
#[tauri::command]
pub async fn project_links(state: State<'_, AppState>, project_id: String) -> AppResult<Vec<SiteLink>> {
    let (project, sessions) = {
        let db = state.db.lock().unwrap();
        (db::get_project(&db, &project_id)?, db::list_sessions(&db)?)
    };
    let mut links: Vec<SiteLink> = Vec::new();
    for s in sessions.iter().filter(|s| s.project_id == project_id) {
        if let Some((tail, _)) = state.pm.snapshot(&s.id) {
            for url in local_urls(&tail) {
                if !links.iter().any(|l| l.url == url) {
                    links.push(SiteLink { label: url.trim_start_matches("http://").to_string(), url });
                }
            }
        }
    }
    if let Some(domain) = domain_in(&project.name) {
        links.push(SiteLink { label: domain.clone(), url: format!("https://{domain}") });
    }
    Ok(links)
}

fn local_urls(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    for host in ["http://localhost:", "http://127.0.0.1:"] {
        let mut from = 0;
        while let Some(i) = text[from..].find(host) {
            let start = from + i;
            let port: String = text[start + host.len()..].chars().take_while(|c| c.is_ascii_digit()).collect();
            if !port.is_empty() && port.len() <= 5 {
                let url = format!("http://localhost:{port}");
                if !out.contains(&url) {
                    out.push(url);
                }
            }
            from = start + host.len();
        }
    }
    out.into_iter().rev().take(3).collect()
}

/// "ARC - multimetre.ro" → "multimetre.ro"
fn domain_in(name: &str) -> Option<String> {
    name.split(|c: char| c.is_whitespace())
        .map(|w| w.trim_matches(|c: char| !c.is_ascii_alphanumeric()).to_ascii_lowercase())
        .find(|w| {
            let parts: Vec<&str> = w.split('.').collect();
            parts.len() >= 2 && parts.iter().all(|p| !p.is_empty() && p.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')) && parts.last().map(|t| t.len() >= 2 && t.chars().all(|c| c.is_ascii_alphabetic())).unwrap_or(false)
        })
}

#[cfg(test)]
mod link_tests {
    use super::*;
    #[test]
    fn links() {
        assert_eq!(domain_in("ARC - multimetre.ro").as_deref(), Some("multimetre.ro"));
        assert_eq!(domain_in("Orbit AI management"), None);
        assert_eq!(local_urls("ready on \x1b[1mhttp://localhost:3000\x1b[0m and http://localhost:3000/x"), vec!["http://localhost:3000"]);
        assert!(valid_url("https://multimetre.ro"));
        assert!(valid_url("http://localhost:3000/"));
        assert!(!valid_url("file:///c:/x"));
        assert!(!valid_url("https://a.ro\" & calc"));
    }
}

/* ------------------------------ agents ------------------------------ */

fn detect_all(state: &AppState) -> AppResult<Vec<AgentDto>> {
    let configs = { db::list_agent_configs(&state.db.lock().unwrap())? };
    let cfg_for = |id: &str| configs.iter().find(|c| c.id == id).cloned();

    // Built-ins detect in parallel: each probe starts a process.
    let handles: Vec<_> = agents::builtin_adapters()
        .into_iter()
        .map(|a| {
            let cfg = cfg_for(a.id()).map(|c| agents::parse_configuration(&c.configuration)).unwrap_or_default();
            std::thread::spawn(move || {
                let mut detection_error = None;
                let path = match &cfg.custom_path {
                    Some(p) if !p.trim().is_empty() => match agents::validate_executable(p) {
                        Ok(p) => Some(p),
                        Err(e) => {
                            detection_error = Some(e.to_string());
                            None
                        }
                    },
                    _ => agents::locate(a.binaries()),
                };
                let mut version = None;
                let mut broken = false;
                if let Some(p) = &path {
                    let target = agents::resolve_launch(p);
                    match agents::check_binary(&target) {
                        Err(e) => {
                            broken = true;
                            detection_error = Some(e);
                        }
                        Ok(()) => match agents::probe_version(&target, a.version_args()) {
                            Ok(v) => version = Some(v),
                            Err(e) => detection_error = Some(format!("Found, but `--version` failed: {e}")),
                        },
                    }
                }
                AgentDto {
                    id: a.id().into(),
                    provider: a.provider().into(),
                    name: a.name().into(),
                    install_state: if broken { "broken".into() } else if path.is_some() { "installed".into() } else { "missing".into() },
                    executable_path: path.map(|p| p.to_string_lossy().into()),
                    version,
                    capabilities: a.capabilities(),
                    install_hint: a.install_hint().into(),
                    docs_url: a.docs_url().into(),
                    configuration: cfg,
                    builtin: true,
                    detection_error,
                }
            })
        })
        .collect();
    let mut out: Vec<AgentDto> = handles.into_iter().filter_map(|h| h.join().ok()).collect();

    for c in configs.iter().filter(|c| c.provider == "custom") {
        let cfg = agents::parse_configuration(&c.configuration);
        let valid = c.executable_path.as_deref().map(agents::validate_executable);
        out.push(AgentDto {
            id: c.id.clone(),
            provider: "custom".into(),
            name: c.name.clone(),
            executable_path: c.executable_path.clone(),
            version: c.version.clone(),
            install_state: if matches!(valid, Some(Ok(_))) { "installed".into() } else { "missing".into() },
            capabilities: agents::custom_capabilities(),
            install_hint: "Set an absolute path to the agent executable.".into(),
            docs_url: String::new(),
            configuration: cfg,
            builtin: false,
            detection_error: match valid {
                Some(Err(e)) => Some(e.to_string()),
                _ => None,
            },
        });
    }

    // Persist what was detected (path + version) for the record.
    {
        let db = state.db.lock().unwrap();
        for a in out.iter().filter(|a| a.builtin) {
            let existing = cfg_for(&a.id);
            let _ = db::upsert_agent_config(&db, &AgentConfigRow {
                id: a.id.clone(),
                provider: a.provider.clone(),
                name: a.name.clone(),
                executable_path: a.executable_path.clone(),
                version: a.version.clone(),
                configuration: existing.map(|e| e.configuration).unwrap_or_else(|| "{}".into()),
            });
        }
    }
    *state.agents.lock().unwrap() = out.clone();
    Ok(out)
}

#[tauri::command]
pub async fn agents_list(state: State<'_, AppState>, refresh: bool) -> AppResult<Vec<AgentDto>> {
    let cached = state.agents.lock().unwrap().clone();
    if !refresh && !cached.is_empty() {
        return Ok(cached);
    }
    detect_all(&state)
}

#[tauri::command]
pub async fn agent_configure(state: State<'_, AppState>, id: String, configuration: AgentConfiguration) -> AppResult<Vec<AgentDto>> {
    if let Some(p) = configuration.custom_path.as_deref().filter(|p| !p.trim().is_empty()) {
        agents::validate_executable(p)?;
    }
    if let Some(m) = configuration.default_model.as_deref().filter(|m| !m.is_empty()) {
        if !agents::is_safe_token(m) {
            return Err(AppError::Invalid("Model names may only contain letters, digits and . _ : / - @ + =".into()));
        }
    }
    for a in &configuration.extra_args {
        if !agents::is_safe_token(a) {
            return Err(AppError::Invalid(format!("Argument not allowed: {a}")));
        }
    }
    {
        let db = state.db.lock().unwrap();
        let mut row = db::get_agent_config(&db, &id)?.ok_or_else(|| AppError::NotFound(format!("agent {id}")))?;
        row.configuration = serde_json::to_string(&configuration).unwrap_or_else(|_| "{}".into());
        if row.provider == "custom" {
            row.executable_path = configuration.custom_path.clone();
        }
        db::upsert_agent_config(&db, &row)?;
    }
    detect_all(&state)
}

#[tauri::command]
pub async fn agent_add_custom(state: State<'_, AppState>, name: String, path: String, extra_args: Vec<String>) -> AppResult<Vec<AgentDto>> {
    let name = name.trim();
    if name.is_empty() || name.len() > 60 {
        return Err(AppError::Invalid("Give the agent a name (max 60 characters).".into()));
    }
    let exe = agents::validate_executable(&path)?;
    for a in &extra_args {
        if !agents::is_safe_token(a) {
            return Err(AppError::Invalid(format!("Argument not allowed: {a}")));
        }
    }
    let cfg = AgentConfiguration { custom_path: Some(exe.to_string_lossy().into()), extra_args, default_model: None };
    {
        let db = state.db.lock().unwrap();
        db::upsert_agent_config(&db, &AgentConfigRow {
            id: format!("custom-{}", &db::new_id()[..8]),
            provider: "custom".into(),
            name: name.into(),
            executable_path: Some(exe.to_string_lossy().into()),
            version: None,
            configuration: serde_json::to_string(&cfg).unwrap_or_else(|_| "{}".into()),
        })?;
    }
    detect_all(&state)
}

#[tauri::command]
pub async fn agent_remove_custom(state: State<'_, AppState>, id: String) -> AppResult<Vec<AgentDto>> {
    if !id.starts_with("custom-") {
        return Err(AppError::Invalid("Built-in agents can't be removed.".into()));
    }
    {
        db::delete_agent_config(&state.db.lock().unwrap(), &id)?;
    }
    detect_all(&state)
}

/* ------------------------------ sessions ------------------------------ */

#[tauri::command]
pub async fn sessions_list(state: State<'_, AppState>) -> AppResult<Vec<SessionDto>> {
    let rows = { db::list_sessions(&state.db.lock().unwrap())? };
    Ok(rows.into_iter().map(|r| state.session_dto(r)).collect())
}

#[tauri::command]
pub async fn events_list(state: State<'_, AppState>, limit: Option<i64>) -> AppResult<Vec<EventRow>> {
    db::list_events(&state.db.lock().unwrap(), limit.unwrap_or(500).clamp(1, 5000))
}

fn slugify(s: &str) -> String {
    let mut out = String::new();
    for c in s.to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') && !out.is_empty() {
            out.push('-');
        }
    }
    let t = out.trim_end_matches('-').chars().take(40).collect::<String>();
    if t.is_empty() { "session".into() } else { t }
}

fn worktree_root(state: &AppState) -> PathBuf {
    let db = state.db.lock().unwrap();
    db::get_setting(&db, "git.worktreeDir")
        .ok()
        .flatten()
        .and_then(|v| v.as_str().map(PathBuf::from))
        .filter(|p| p.is_absolute())
        .unwrap_or_else(|| dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")).join(".orbit").join("worktrees"))
}

/// Resolve the agent to a concrete launch target from detection (never from the UI).
fn agent_target(state: &AppState, agent_id: &str) -> AppResult<(AgentDto, agents::LaunchTarget)> {
    let mut list = state.agents.lock().unwrap().clone();
    if list.is_empty() {
        list = detect_all(state)?;
    }
    let agent = list.into_iter().find(|a| a.id == agent_id).ok_or_else(|| AppError::NotFound(format!("agent {agent_id}")))?;
    let path = agent
        .executable_path
        .clone()
        .filter(|_| agent.install_state == "installed")
        .ok_or_else(|| AppError::Invalid(format!("{} is not installed. {}", agent.name, agent.install_hint)))?;
    let exe = agents::validate_executable(&path)?;
    let target = agents::resolve_launch(&exe);
    // Re-checked at launch: the install can break after detection (updates).
    agents::check_binary(&target).map_err(|e| AppError::Invalid(format!("{} can't start: {e} Then re-scan agents in Settings.", agent.name)))?;
    Ok((agent, target))
}

struct Launch {
    program: PathBuf,
    args: Vec<String>,
    pending_prompt: Option<String>,
}

#[allow(clippy::too_many_arguments)]
fn build_launch(state: &AppState, session_id: &str, agent: &AgentDto, target: &agents::LaunchTarget, mode: LaunchMode, prompt: Option<String>, model: Option<String>, agent_session_id: Option<String>, extra_dirs: &[String]) -> Launch {
    let mut args = target.prefix_args.clone();
    // Claude Code tells ORBIT through hooks when it asks something or is done.
    if agent.id == "claude-code" && !target.via_shell {
        if let Some(path) = crate::hooks::write_settings(&state.data_dir, session_id) {
            args.push("--settings".into());
            args.push(path.to_string_lossy().into());
        }
    }
    if let Some(adapter) = agents::adapter_for(&agent.id) {
        for d in extra_dirs {
            args.extend(adapter.extra_dir_args(d).unwrap_or_default());
        }
    }
    let (built_args, prompt_in_args) = match agents::adapter_for(&agent.id) {
        Some(adapter) => {
            let b = adapter.build_args(&LaunchOptions {
                mode,
                prompt: prompt.clone(),
                model: model.or_else(|| agent.configuration.default_model.clone()),
                agent_session_id,
                allow_text_args: !target.via_shell,
            });
            (b.args, b.prompt_in_args)
        }
        None => (vec![], false),
    };
    args.extend(agent.configuration.extra_args.iter().filter(|a| agents::is_safe_token(a)).cloned());
    args.extend(built_args);
    Launch { program: target.program.clone(), args, pending_prompt: if prompt_in_args { None } else { prompt } }
}

/// The anchor project (working directory) of a group and the other member
/// folders the agent is given access to.
fn group_dirs(state: &AppState, group_id: &str, agent: &AgentDto, target: &agents::LaunchTarget) -> AppResult<(ProjectRow, Vec<String>)> {
    let members: Vec<ProjectRow> = { db::group_members(&state.db.lock().unwrap(), group_id)? }
        .into_iter()
        .filter(|p| Path::new(&p.path).is_dir())
        .collect();
    let adapter = agents::adapter_for(&agent.id);
    if adapter.as_ref().and_then(|a| a.extra_dir_args("x")).is_none() || target.via_shell {
        return Err(AppError::Invalid(format!("{} can't work across several folders. Use Claude Code for group agents.", agent.name)));
    }
    let mut it = members.into_iter();
    let anchor = it.next().ok_or_else(|| AppError::Invalid("This group has no projects (or their folders are missing).".into()))?;
    Ok((anchor, it.map(|p| p.path).collect()))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityInterval {
    pub session_id: String,
    /// "working" (agent producing output) or "waiting" (agent idle, waiting for you)
    pub kind: &'static str,
    pub start: String,
    pub end: String,
}

/// Every working / waiting stretch of every session, built from the recorded
/// status changes. A live session's current stretch runs until now.
#[tauri::command]
pub async fn activity_intervals(state: State<'_, AppState>) -> AppResult<Vec<ActivityInterval>> {
    use chrono::{DateTime, Utc};
    let rows = { db::status_timeline(&state.db.lock().unwrap())? };
    let parse = |s: &str| DateTime::parse_from_rfc3339(s).ok().map(|d| d.with_timezone(&Utc));
    let quiet = chrono::Duration::from_std(process::QUIET_FOR_WAITING).unwrap_or_default();
    let now = Utc::now();
    let mut out = Vec::new();
    let mut i = 0;
    while i < rows.len() {
        let sid = rows[i].0.clone();
        let mut open: Option<(&'static str, DateTime<Utc>)> = None;
        let close = |open: &mut Option<(&'static str, DateTime<Utc>)>, at: DateTime<Utc>, out: &mut Vec<ActivityInterval>| {
            if let Some((kind, from)) = open.take() {
                // The agent went quiet QUIET_FOR_WAITING before it was flagged as waiting.
                let end = if kind == "working" { (at - quiet).max(from) } else { at };
                if end > from {
                    out.push(ActivityInterval { session_id: sid.clone(), kind, start: from.to_rfc3339(), end: end.to_rfc3339() });
                }
            }
        };
        while i < rows.len() && rows[i].0 == sid {
            let (_, ev, ts) = &rows[i];
            i += 1;
            let Some(at) = parse(ts) else { continue };
            match ev.as_str() {
                "session.started" | "session.working" => {
                    if !matches!(open, Some(("working", _))) {
                        close(&mut open, at, &mut out);
                        open = Some(("working", at));
                    }
                }
                "session.idle" => {
                    if !matches!(open, Some(("waiting", _))) {
                        close(&mut open, at, &mut out);
                        open = Some(("waiting", at));
                    }
                }
                "session.waiting" => {
                    if !matches!(open, Some(("waiting", _))) {
                        let was_working = matches!(open, Some(("working", _)));
                        close(&mut open, at, &mut out);
                        open = Some(("waiting", if was_working { at - quiet } else { at }));
                    }
                }
                _ => close(&mut open, at, &mut out),
            }
        }
        if let Some((kind, from)) = open {
            if state.pm.is_live(&sid) && now > from {
                out.push(ActivityInterval { session_id: sid.clone(), kind, start: from.to_rfc3339(), end: now.to_rfc3339() });
            }
        }
    }
    Ok(out)
}

#[tauri::command]
pub async fn groups_list(state: State<'_, AppState>) -> AppResult<Vec<GroupRow>> {
    db::list_groups(&state.db.lock().unwrap())
}

fn group_name(name: &str) -> AppResult<String> {
    let n = name.trim();
    if n.is_empty() || n.chars().count() > 60 {
        return Err(AppError::Invalid("Group names need 1–60 characters.".into()));
    }
    Ok(n.to_string())
}

#[tauri::command]
pub async fn group_create(
    state: State<'_, AppState>,
    name: String,
    project_ids: Vec<String>,
    child_group_ids: Option<Vec<String>>,
    parent_id: Option<String>,
) -> AppResult<GroupRow> {
    let name = group_name(&name)?;
    let c = state.db.lock().unwrap();
    let g = db::insert_group(&c, &name, parent_id.as_deref())?;
    for id in &project_ids {
        db::set_project_group(&c, id, Some(&g.id))?;
    }
    for id in child_group_ids.unwrap_or_default() {
        db::set_group_parent(&c, &id, Some(&g.id))?;
    }
    db::get_group(&c, &g.id)
}

/// Saves the sidebar order of sibling projects or groups (`kind`: "project" or "group").
#[tauri::command]
pub async fn sidebar_reorder(state: State<'_, AppState>, kind: String, ids: Vec<String>) -> AppResult<()> {
    db::reorder(&mut state.db.lock().unwrap(), &kind, &ids)
}

#[tauri::command]
pub async fn group_set_parent(state: State<'_, AppState>, id: String, parent_id: Option<String>) -> AppResult<GroupRow> {
    db::set_group_parent(&state.db.lock().unwrap(), &id, parent_id.as_deref())
}

#[tauri::command]
pub async fn group_rename(state: State<'_, AppState>, id: String, name: String) -> AppResult<GroupRow> {
    let name = group_name(&name)?;
    db::rename_group(&state.db.lock().unwrap(), &id, &name)
}

#[tauri::command]
pub async fn group_delete(state: State<'_, AppState>, id: String) -> AppResult<()> {
    let c = state.db.lock().unwrap();
    let live = db::list_sessions(&c)?.into_iter().any(|s| s.group_id.as_deref() == Some(id.as_str()) && state.pm.is_live(&s.id));
    if live {
        return Err(AppError::Invalid("Stop the group's running agents first.".into()));
    }
    db::delete_group(&c, &id)
}

#[tauri::command]
pub async fn project_set_group(state: State<'_, AppState>, id: String, group_id: Option<String>) -> AppResult<ProjectDto> {
    let c = state.db.lock().unwrap();
    if let Some(g) = &group_id {
        db::get_group(&c, g)?;
    }
    let row = db::set_project_group(&c, &id, group_id.as_deref())?;
    Ok(project_dto(row))
}

#[tauri::command]
pub async fn session_start(app: AppHandle, state: State<'_, AppState>, input: StartSessionInput) -> AppResult<SessionDto> {
    let title = input.title.trim();
    let title = if title.is_empty() {
        input.prompt.as_deref().map(|p| p.lines().next().unwrap_or("").chars().take(60).collect::<String>()).filter(|s| !s.is_empty()).unwrap_or_else(|| "New session".into())
    } else {
        title.chars().take(100).collect()
    };
    if let Some(m) = input.model.as_deref().filter(|m| !m.is_empty()) {
        if !agents::is_safe_token(m) {
            return Err(AppError::Invalid("Invalid model name.".into()));
        }
    }
    let (agent, target) = agent_target(&state, &input.agent_id)?;
    let (project, extra_dirs) = match input.group_id.as_deref() {
        Some(gid) => {
            if input.use_worktree {
                return Err(AppError::Invalid("Group agents run in the projects themselves, not in worktrees.".into()));
            }
            let dirs = group_dirs(&state, gid, &agent, &target)?;
            (dirs.0, dirs.1)
        }
        None => ({ db::get_project(&state.db.lock().unwrap(), &input.project_id)? }, Vec::new()),
    };
    let project_path = PathBuf::from(&project.path);
    process::validate_cwd(&project_path)?;

    let session_id = db::new_id();
    let is_repo = git::is_repo(&project_path);
    let mut cwd = project_path.clone();
    let mut branch = if is_repo { git::current_branch(&project_path) } else { None };
    let mut worktree_path: Option<String> = None;
    let mut base_branch: Option<String> = None;
    let mut deferred_events: Vec<(&str, String)> = Vec::new();

    if input.use_worktree {
        if !is_repo {
            return Err(AppError::Invalid("Worktrees need a Git repository.".into()));
        }
        let new_branch = input.branch.clone().filter(|b| !b.trim().is_empty()).unwrap_or_else(|| format!("orbit/{}", slugify(&title)));
        if !git::valid_branch_name(&project_path, &new_branch) {
            return Err(AppError::Invalid(format!("“{new_branch}” is not a valid branch name.")));
        }
        let existing = git::branches(&project_path)?;
        let base = input.base_branch.clone().filter(|b| !b.is_empty()).or_else(|| git::current_branch(&project_path));
        if let Some(b) = &base {
            if !existing.contains(b) {
                return Err(AppError::Invalid(format!("Base branch “{b}” does not exist.")));
            }
        }
        let create = !existing.contains(&new_branch);
        let dir = worktree_root(&state).join(format!("{}-{}-{}", slugify(&project.name), slugify(&title), &session_id[..6]));
        git::worktree_add(&project_path, &dir, &new_branch, base.as_deref(), create)?;
        {
            db::insert_worktree(&state.db.lock().unwrap(), &project.id, Some(&session_id), &dir.to_string_lossy(), &new_branch)?;
        }
        cwd = dir.clone();
        branch = Some(new_branch.clone());
        worktree_path = Some(dir.to_string_lossy().into());
        base_branch = base;
        if create {
            deferred_events.push(("git.branch_created", format!("Branch {new_branch} created")));
        }
        deferred_events.push(("git.worktree_created", format!("Worktree created on {new_branch}")));
    }

    let assigns = agents::adapter_for(&agent.id).map(|a| a.assigns_session_id()).unwrap_or(false);
    if input.pick_conversation && agent.id != "claude-code" {
        return Err(AppError::Invalid(format!("{} has no list of earlier conversations to pick from.", agent.name)));
    }
    let agent_session_id = if assigns && !input.pick_conversation { Some(db::new_id()) } else { None };
    let (mode, prompt) = if input.pick_conversation { (LaunchMode::Pick, None) } else { (LaunchMode::New, input.prompt.clone().filter(|p| !p.trim().is_empty())) };
    let launch = build_launch(&state, &session_id, &agent, &target, mode, prompt, input.model.clone().filter(|m| !m.is_empty()), agent_session_id.clone(), &extra_dirs);

    let ts = db::now();
    let row = SessionRow {
        id: session_id.clone(),
        project_id: project.id.clone(),
        agent_id: agent.id.clone(),
        title,
        status: "running".into(),
        working_directory: cwd.to_string_lossy().into(),
        process_id: None,
        git_branch: branch,
        base_branch,
        worktree_path,
        model: input.model.clone().filter(|m| !m.is_empty()).or(agent.configuration.default_model.clone()),
        initial_prompt: input.prompt.clone().filter(|p| !p.trim().is_empty()),
        agent_session_id,
        exit_code: None,
        started_at: ts.clone(),
        ended_at: None,
        last_activity_at: ts,
        group_id: input.group_id.clone(),
    };
    {
        db::insert_session(&state.db.lock().unwrap(), &row)?;
    }
    for (t, c) in &deferred_events {
        process::emit_event(&app, &session_id, t, c);
    }

    let spawned = state.pm.spawn(&app, SpawnSpec {
        session_id: session_id.clone(),
        program: launch.program,
        args: launch.args,
        cwd,
        cols: input.cols,
        rows: input.rows,
        pending_prompt: launch.pending_prompt,
    });
    match spawned {
        Ok(pid) => {
            {
                db::set_session_process(&state.db.lock().unwrap(), &session_id, pid, "running")?;
            }
            process::emit_event(&app, &session_id, "session.started", &format!("{} started", agent.name));
        }
        Err(e) => {
            {
                db::finish_session(&state.db.lock().unwrap(), &session_id, "error", None)?;
            }
            process::emit_event(&app, &session_id, "session.error", &e.to_string());
            process::emit_session(&app, &session_id);
            return Err(e);
        }
    }
    let row = { db::get_session(&state.db.lock().unwrap(), &session_id)? };
    let dto = state.session_dto(row);
    let _ = app.emit("session-updated", dto.clone());
    Ok(dto)
}

/// Relaunch a finished session in its directory. `mode`: "resume" (exact
/// conversation, when supported), "continue" (agent's continue-last), "new".
#[tauri::command]
pub async fn session_resume(app: AppHandle, state: State<'_, AppState>, id: String, mode: String, cols: u16, rows: u16) -> AppResult<SessionDto> {
    if state.pm.is_live(&id) {
        return Err(AppError::Invalid("Session is already running.".into()));
    }
    let row = { db::get_session(&state.db.lock().unwrap(), &id)? };
    let cwd = PathBuf::from(&row.working_directory);
    process::validate_cwd(&cwd)?;
    let (agent, target) = agent_target(&state, &row.agent_id)?;
    let caps = agents::adapter_for(&agent.id).map(|a| a.capabilities());
    let launch_mode = match mode.as_str() {
        "resume" => {
            let sid = row.agent_session_id.clone().ok_or_else(|| AppError::Invalid("This session has no resumable conversation id.".into()))?;
            if !caps.as_ref().map(|c| c.resume).unwrap_or(false) {
                return Err(AppError::Invalid(format!("{} does not support resuming a specific conversation.", agent.name)));
            }
            LaunchMode::Resume(sid)
        }
        "continue" => {
            if !caps.as_ref().map(|c| c.continue_last).unwrap_or(false) {
                return Err(AppError::Invalid(format!("{} has no continue-last mode.", agent.name)));
            }
            LaunchMode::ContinueLast
        }
        _ => LaunchMode::New,
    };
    let label = match &launch_mode {
        LaunchMode::Resume(_) => "Conversation resumed",
        LaunchMode::ContinueLast => "Continued most recent conversation in this directory",
        LaunchMode::New => "Agent restarted with a fresh conversation",
        LaunchMode::Pick => "Picking an earlier conversation",
    };
    let new_sid = if matches!(launch_mode, LaunchMode::New) && agents::adapter_for(&agent.id).map(|a| a.assigns_session_id()).unwrap_or(false) {
        Some(db::new_id())
    } else {
        None
    };
    let extra_dirs = match row.group_id.as_deref() {
        Some(gid) => group_dirs(&state, gid, &agent, &target)?.1,
        None => Vec::new(),
    };
    let launch = build_launch(&state, &id, &agent, &target, launch_mode, None, row.model.clone(), new_sid.clone(), &extra_dirs);
    if let Some(sid) = &new_sid {
        state.db.lock().unwrap().execute("UPDATE session SET agent_session_id = ?2 WHERE id = ?1", rusqlite::params![id, sid])?;
    }
    let pid = state.pm.spawn(&app, SpawnSpec { session_id: id.clone(), program: launch.program, args: launch.args, cwd, cols, rows, pending_prompt: None })?;
    {
        db::set_session_process(&state.db.lock().unwrap(), &id, pid, "running")?;
    }
    process::emit_event(&app, &id, "session.started", label);
    let row = { db::get_session(&state.db.lock().unwrap(), &id)? };
    let dto = state.session_dto(row);
    let _ = app.emit("session-updated", dto.clone());
    Ok(dto)
}

#[tauri::command]
pub async fn session_write(state: State<'_, AppState>, id: String, data: String) -> AppResult<()> {
    let s = state.pm.get(&id).ok_or_else(|| AppError::Process("Session is not running.".into()))?;
    s.write(data.as_bytes())
}

/// Send a chat message to an agent (typed + Enter).
#[tauri::command]
pub async fn session_send_message(state: State<'_, AppState>, id: String, text: String) -> AppResult<()> {
    if text.trim().is_empty() {
        return Ok(());
    }
    let s = state.pm.get(&id).ok_or_else(|| AppError::Process("Session is not running.".into()))?;
    process::type_text(&s, &text)
}

#[tauri::command]
pub async fn session_resize(state: State<'_, AppState>, id: String, cols: u16, rows: u16) -> AppResult<()> {
    state.pm.resize(&id, cols, rows)
}

#[tauri::command]
pub async fn session_stop(state: State<'_, AppState>, id: String) -> AppResult<()> {
    state.pm.stop(&id)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutputSnapshot {
    data: String,
    seq: u64,
    live: bool,
}

#[tauri::command]
pub async fn session_output(state: State<'_, AppState>, id: String) -> AppResult<OutputSnapshot> {
    if let Some((data, seq)) = state.pm.snapshot(&id) {
        return Ok(OutputSnapshot { data, seq, live: true });
    }
    let data = db::output_tail(&state.db.lock().unwrap(), &id, 512 * 1024)?;
    Ok(OutputSnapshot { data, seq: 0, live: false })
}

#[tauri::command]
pub async fn session_rename(app: AppHandle, state: State<'_, AppState>, id: String, title: String) -> AppResult<()> {
    let t = title.trim();
    if t.is_empty() {
        return Err(AppError::Invalid("Title cannot be empty.".into()));
    }
    {
        db::rename_session(&state.db.lock().unwrap(), &id, t)?;
    }
    process::emit_session(&app, &id);
    Ok(())
}

/// Delete a finished session's history. Its worktree (if any) is left on disk
/// unless removed separately with explicit confirmation.
#[tauri::command]
pub async fn session_delete(state: State<'_, AppState>, id: String) -> AppResult<()> {
    if state.pm.is_live(&id) {
        return Err(AppError::Invalid("Stop the session before deleting it.".into()));
    }
    db::delete_session(&state.db.lock().unwrap(), &id)
}

#[tauri::command]
pub async fn session_changes(state: State<'_, AppState>, id: String) -> AppResult<Vec<ChangedFile>> {
    let row = { db::get_session(&state.db.lock().unwrap(), &id)? };
    let dir = PathBuf::from(&row.working_directory);
    if !dir.is_dir() || !git::is_repo(&dir) {
        return Ok(vec![]);
    }
    git::changed_files(&dir, row.base_branch.as_deref().filter(|_| row.worktree_path.is_some()))
}

#[tauri::command]
pub async fn session_file_diff(state: State<'_, AppState>, id: String, path: String) -> AppResult<FileDiff> {
    let row = { db::get_session(&state.db.lock().unwrap(), &id)? };
    let dir = PathBuf::from(&row.working_directory);
    git::file_diff(&dir, &path, row.base_branch.as_deref().filter(|_| row.worktree_path.is_some()))
}

/* ------------------------------ worktrees ------------------------------ */

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeDto {
    #[serde(flatten)]
    row: WorktreeRow,
    exists: bool,
    dirty: bool,
}

#[tauri::command]
pub async fn worktrees_list(state: State<'_, AppState>) -> AppResult<Vec<WorktreeDto>> {
    let rows = { db::list_worktrees(&state.db.lock().unwrap())? };
    Ok(rows
        .into_iter()
        .map(|row| {
            let p = Path::new(&row.path);
            let exists = p.is_dir();
            WorktreeDto { dirty: exists && git::is_dirty(p), exists, row }
        })
        .collect())
}

/// Remove an ORBIT-created worktree. Never deletes the branch. Refuses dirty
/// trees unless `force` (the UI asks for explicit confirmation first).
#[tauri::command]
pub async fn worktree_remove(app: AppHandle, state: State<'_, AppState>, path: String, force: bool) -> AppResult<()> {
    let wt = {
        db::list_worktrees(&state.db.lock().unwrap())?.into_iter().find(|w| w.path == path).ok_or_else(|| AppError::NotFound("worktree".into()))?
    };
    if let Some(sid) = &wt.session_id {
        if state.pm.is_live(sid) {
            return Err(AppError::Invalid("Stop the session using this worktree first.".into()));
        }
    }
    let project = { db::get_project(&state.db.lock().unwrap(), &wt.project_id)? };
    git::worktree_remove(Path::new(&project.path), Path::new(&wt.path), force)?;
    {
        let db = state.db.lock().unwrap();
        db::delete_worktree_by_path(&db, &wt.path)?;
        if let Some(sid) = &wt.session_id {
            let _ = db::clear_session_worktree(&db, sid);
        }
    }
    if let Some(sid) = &wt.session_id {
        process::emit_event(&app, sid, "session.stopped", &format!("Worktree removed ({}); branch {} kept", wt.path, wt.branch));
        process::emit_session(&app, sid);
    }
    Ok(())
}

/* ------------------------------ settings ------------------------------ */

const ALLOWED_SETTINGS: &[&str] = &[
    "general.theme",
    "general.language",
    "general.freeProjectId",
    "general.startup",
    "general.defaultProjectDir",
    "terminal.fontFamily",
    "terminal.fontSize",
    "terminal.cursorStyle",
    "terminal.cursorBlink",
    "terminal.scrollback",
    "git.worktreeDir",
    "git.branchPrefix",
    "git.cleanup",
    "ui.lastRoute",
    "notify.desktop",
    "notify.sound",
    "prompts.saved",
];

#[tauri::command]
pub async fn settings_get(state: State<'_, AppState>) -> AppResult<serde_json::Map<String, serde_json::Value>> {
    db::get_settings(&state.db.lock().unwrap())
}

#[tauri::command]
pub async fn settings_set(state: State<'_, AppState>, key: String, value: serde_json::Value) -> AppResult<()> {
    if !ALLOWED_SETTINGS.contains(&key.as_str()) {
        return Err(AppError::Invalid(format!("Unknown setting {key}")));
    }
    if key == "git.worktreeDir" || key == "general.defaultProjectDir" {
        if let Some(s) = value.as_str() {
            if !s.is_empty() && !Path::new(s).is_absolute() {
                return Err(AppError::Invalid("Use an absolute path.".into()));
            }
        }
    }
    db::set_setting(&state.db.lock().unwrap(), &key, &value)
}

// ---- Explorer integration ----------------------------------------------------

/// A folder ORBIT was launched with (`--open`), not yet shown by the UI.
#[tauri::command]
pub async fn take_pending_open(state: State<'_, AppState>) -> AppResult<Option<crate::shell::OpenRequest>> {
    Ok(state.pending_open.lock().unwrap().take())
}

#[tauri::command]
pub async fn shell_integration_get() -> AppResult<crate::shell::ShellIntegration> {
    Ok(crate::shell::status())
}

/// Add/remove "Open in ORBIT" in Explorer's folder context menu (per-user).
#[tauri::command]
pub async fn shell_integration_set(enabled: bool) -> AppResult<crate::shell::ShellIntegration> {
    crate::shell::set(enabled)
}

// ---- Project icon (website favicon) -------------------------------------------

/// Where web projects usually keep their icon, best first. Checked at the
/// project root and in common app sub-folders (monorepos, `web/`).
const ICON_DIRS: &[&str] = &["", "web", "frontend", "client", "site", "www", "apps/web", "apps/site"];
const ICON_FILES: &[&str] = &[
    "src/app/icon.svg",
    "src/app/icon.png",
    "app/icon.svg",
    "app/icon.png",
    "public/favicon.svg",
    "public/icon.svg",
    "public/icon.png",
    "public/favicon.png",
    "public/apple-touch-icon.png",
    "static/favicon.svg",
    "static/favicon.png",
    "src/app/favicon.ico",
    "app/favicon.ico",
    "public/favicon.ico",
    "static/favicon.ico",
    "src/favicon.ico",
    "favicon.svg",
    "favicon.png",
    "favicon.ico",
];
const ICON_MAX_BYTES: u64 = 512 * 1024;

/// The project's favicon as a data URL, or None when it has none. Only reads
/// a fixed list of well-known paths inside the project folder.
#[tauri::command]
pub async fn project_icon(state: State<'_, AppState>, id: String) -> AppResult<Option<String>> {
    use base64::Engine;
    let root = { PathBuf::from(db::get_project(&state.db.lock().unwrap(), &id)?.path) };
    for dir in ICON_DIRS {
        for file in ICON_FILES {
            let p = if dir.is_empty() { root.join(file) } else { root.join(dir).join(file) };
            let Ok(meta) = std::fs::metadata(&p) else { continue };
            if !meta.is_file() || meta.len() == 0 || meta.len() > ICON_MAX_BYTES {
                continue;
            }
            let mime = match p.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()).as_deref() {
                Some("svg") => "image/svg+xml",
                Some("png") => "image/png",
                Some("ico") => "image/x-icon",
                _ => continue,
            };
            let Ok(bytes) = std::fs::read(&p) else { continue };
            return Ok(Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes))));
        }
    }
    Ok(None)
}
