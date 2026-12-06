//! SQLite persistence: connection, versioned migrations and typed queries.
//!
//! Terminal output is stored in bounded chunks (`session_output`) with a
//! per-session retention cap, so long-running agents can't grow the database
//! without limit.

use crate::error::{AppError, AppResult};
use crate::models::*;
use rusqlite::{params, Connection, OptionalExtension, Row};
use std::path::Path;

/// Max bytes of terminal output retained per session.
pub const OUTPUT_RETENTION_BYTES: i64 = 4 * 1024 * 1024;

const MIGRATIONS: &[&str] = &[
    // 1 — initial schema
    r#"
    CREATE TABLE project (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        path        TEXT NOT NULL UNIQUE,
        pinned      INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL,
        updated_at  TEXT NOT NULL
    );
    CREATE TABLE agent (
        id              TEXT PRIMARY KEY,
        provider        TEXT NOT NULL,
        name            TEXT NOT NULL,
        executable_path TEXT,
        version         TEXT,
        configuration   TEXT NOT NULL DEFAULT '{}'
    );
    CREATE TABLE session (
        id                TEXT PRIMARY KEY,
        project_id        TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
        agent_id          TEXT NOT NULL,
        title             TEXT NOT NULL,
        status            TEXT NOT NULL,
        working_directory TEXT NOT NULL,
        process_id        INTEGER,
        git_branch        TEXT,
        base_branch       TEXT,
        worktree_path     TEXT,
        model             TEXT,
        initial_prompt    TEXT,
        agent_session_id  TEXT,
        exit_code         INTEGER,
        started_at        TEXT NOT NULL,
        ended_at          TEXT,
        last_activity_at  TEXT NOT NULL
    );
    CREATE INDEX idx_session_project ON session(project_id);
    CREATE TABLE session_event (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id  TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
        event_type  TEXT NOT NULL,
        content     TEXT NOT NULL,
        timestamp   TEXT NOT NULL
    );
    CREATE INDEX idx_event_session ON session_event(session_id);
    CREATE INDEX idx_event_time ON session_event(timestamp);
    CREATE TABLE session_output (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id  TEXT NOT NULL REFERENCES session(id) ON DELETE CASCADE,
        stream_type TEXT NOT NULL,
        content     TEXT NOT NULL,
        timestamp   TEXT NOT NULL
    );
    CREATE INDEX idx_output_session ON session_output(session_id, id);
    CREATE TABLE worktree (
        id          TEXT PRIMARY KEY,
        project_id  TEXT NOT NULL REFERENCES project(id) ON DELETE CASCADE,
        session_id  TEXT,
        path        TEXT NOT NULL,
        branch      TEXT NOT NULL,
        created_at  TEXT NOT NULL
    );
    CREATE TABLE setting (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );
    "#,
    // 2 — project groups: projects can belong to one group; a group session
    // runs one agent with access to every project folder in the group.
    r#"
    CREATE TABLE project_group (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        created_at  TEXT NOT NULL
    );
    ALTER TABLE project ADD COLUMN group_id TEXT REFERENCES project_group(id) ON DELETE SET NULL;
    ALTER TABLE session ADD COLUMN group_id TEXT REFERENCES project_group(id) ON DELETE SET NULL;
    "#,
    // 3 — nested groups: a group can sit inside another group; a group agent
    // sees the projects of the group and of every group nested in it.
    r#"
    ALTER TABLE project_group ADD COLUMN parent_id TEXT REFERENCES project_group(id) ON DELETE SET NULL;
    "#,
    // 4 — manual order of projects and groups in the sidebar (drag to reorder).
    r#"
    ALTER TABLE project ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE project_group ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;
    "#,
];

pub fn open(path: &Path) -> AppResult<Connection> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut conn = Connection::open(path)?;
    conn.execute_batch(
        "PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;",
    )?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn migrate(conn: &mut Connection) -> AppResult<()> {
    let current: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    for (i, sql) in MIGRATIONS.iter().enumerate() {
        let version = (i + 1) as i64;
        if version > current {
            let tx = conn.transaction()?;
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", version)?;
            tx.commit()?;
        }
    }
    Ok(())
}

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

/* ------------------------------ projects ------------------------------ */

fn row_project(r: &Row) -> rusqlite::Result<ProjectRow> {
    Ok(ProjectRow {
        id: r.get("id")?,
        name: r.get("name")?,
        path: r.get("path")?,
        pinned: r.get::<_, i64>("pinned")? != 0,
        group_id: r.get("group_id")?,
        sort_order: r.get("sort_order")?,
        created_at: r.get("created_at")?,
        updated_at: r.get("updated_at")?,
    })
}

pub fn list_projects(c: &Connection) -> AppResult<Vec<ProjectRow>> {
    let mut st = c.prepare("SELECT * FROM project ORDER BY pinned DESC, sort_order, name COLLATE NOCASE")?;
    let rows = st.query_map([], row_project)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get_project(c: &Connection, id: &str) -> AppResult<ProjectRow> {
    c.query_row("SELECT * FROM project WHERE id = ?1", [id], row_project)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("project {id}")))
}

pub fn insert_project(c: &Connection, name: &str, path: &str) -> AppResult<ProjectRow> {
    let exists: Option<String> = c
        .query_row("SELECT id FROM project WHERE path = ?1", [path], |r| r.get(0))
        .optional()?;
    if exists.is_some() {
        return Err(AppError::Invalid("This folder is already registered in ORBIT.".into()));
    }
    let id = new_id();
    let ts = now();
    c.execute(
        "INSERT INTO project (id, name, path, pinned, created_at, updated_at) VALUES (?1, ?2, ?3, 0, ?4, ?4)",
        params![id, name, path, ts],
    )?;
    get_project(c, &id)
}

pub fn update_project(c: &Connection, id: &str, name: Option<&str>, pinned: Option<bool>) -> AppResult<ProjectRow> {
    if let Some(n) = name {
        c.execute("UPDATE project SET name = ?2, updated_at = ?3 WHERE id = ?1", params![id, n, now()])?;
    }
    if let Some(p) = pinned {
        c.execute("UPDATE project SET pinned = ?2, updated_at = ?3 WHERE id = ?1", params![id, p as i64, now()])?;
    }
    get_project(c, id)
}

pub fn delete_project(c: &Connection, id: &str) -> AppResult<()> {
    c.execute("DELETE FROM project WHERE id = ?1", [id])?;
    Ok(())
}

/* ------------------------------ groups ------------------------------ */

fn row_group(r: &Row) -> rusqlite::Result<GroupRow> {
    Ok(GroupRow { id: r.get(0)?, name: r.get(1)?, created_at: r.get(2)?, parent_id: r.get(3)?, sort_order: r.get(4)? })
}

pub fn list_groups(c: &Connection) -> AppResult<Vec<GroupRow>> {
    let mut st = c.prepare("SELECT id, name, created_at, parent_id, sort_order FROM project_group ORDER BY sort_order, name COLLATE NOCASE")?;
    let rows = st.query_map([], row_group)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get_group(c: &Connection, id: &str) -> AppResult<GroupRow> {
    c.query_row("SELECT id, name, created_at, parent_id, sort_order FROM project_group WHERE id = ?1", [id], row_group)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("group {id}")))
}

pub fn insert_group(c: &Connection, name: &str, parent_id: Option<&str>) -> AppResult<GroupRow> {
    let id = new_id();
    c.execute("INSERT INTO project_group (id, name, created_at, parent_id) VALUES (?1, ?2, ?3, ?4)", params![id, name, now(), parent_id])?;
    get_group(c, &id)
}

pub fn rename_group(c: &Connection, id: &str, name: &str) -> AppResult<GroupRow> {
    c.execute("UPDATE project_group SET name = ?2 WHERE id = ?1", params![id, name])?;
    get_group(c, id)
}

/// Saves the sidebar order of sibling projects or groups: `ids` top to bottom.
pub fn reorder(c: &mut Connection, table: &str, ids: &[String]) -> AppResult<()> {
    let table = if table == "group" { "project_group" } else { "project" };
    let tx = c.transaction()?;
    for (i, id) in ids.iter().enumerate() {
        tx.execute(&format!("UPDATE {table} SET sort_order = ?2 WHERE id = ?1"), params![id, i as i64])?;
    }
    tx.commit()?;
    Ok(())
}

/// The group and every group nested in it, at any depth.
pub fn group_subtree(c: &Connection, id: &str) -> AppResult<Vec<String>> {
    let mut st = c.prepare(
        "WITH RECURSIVE tree(id) AS (SELECT ?1 UNION SELECT g.id FROM project_group g JOIN tree t ON g.parent_id = t.id) SELECT id FROM tree",
    )?;
    let rows = st.query_map([id], |r| r.get(0))?.collect::<Result<Vec<String>, _>>()?;
    Ok(rows)
}

/// Puts a group inside another one (or at the top level). Refuses cycles.
pub fn set_group_parent(c: &Connection, id: &str, parent_id: Option<&str>) -> AppResult<GroupRow> {
    if let Some(pid) = parent_id {
        get_group(c, pid)?;
        if group_subtree(c, id)?.iter().any(|g| g == pid) {
            return Err(AppError::Invalid("A group can't go inside itself or one of its own subgroups.".into()));
        }
    }
    c.execute("UPDATE project_group SET parent_id = ?2 WHERE id = ?1", params![id, parent_id])?;
    get_group(c, id)
}

/// Deletes the group only: its projects and subgroups move up to its parent
/// group (or become ungrouped); its sessions stay in history under their
/// first project.
pub fn delete_group(c: &Connection, id: &str) -> AppResult<()> {
    let parent = get_group(c, id)?.parent_id;
    c.execute("UPDATE project SET group_id = ?2 WHERE group_id = ?1", params![id, parent])?;
    c.execute("UPDATE project_group SET parent_id = ?2 WHERE parent_id = ?1", params![id, parent])?;
    c.execute("UPDATE session SET group_id = NULL WHERE group_id = ?1", [id])?;
    c.execute("DELETE FROM project_group WHERE id = ?1", [id])?;
    Ok(())
}

pub fn set_project_group(c: &Connection, project_id: &str, group_id: Option<&str>) -> AppResult<ProjectRow> {
    c.execute("UPDATE project SET group_id = ?2, updated_at = ?3 WHERE id = ?1", params![project_id, group_id, now()])?;
    get_project(c, project_id)
}

/// Projects in a group or in any group nested in it, by name (the first one
/// anchors group sessions).
pub fn group_members(c: &Connection, group_id: &str) -> AppResult<Vec<ProjectRow>> {
    let mut st = c.prepare(
        "WITH RECURSIVE tree(id) AS (SELECT ?1 UNION SELECT g.id FROM project_group g JOIN tree t ON g.parent_id = t.id)
         SELECT * FROM project WHERE group_id IN (SELECT id FROM tree) ORDER BY name COLLATE NOCASE",
    )?;
    let rows = st.query_map([group_id], row_project)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/* ------------------------------ agents ------------------------------ */

pub fn get_agent_config(c: &Connection, id: &str) -> AppResult<Option<AgentConfigRow>> {
    Ok(c.query_row(
        "SELECT id, provider, name, executable_path, version, configuration FROM agent WHERE id = ?1",
        [id],
        |r| {
            Ok(AgentConfigRow {
                id: r.get(0)?,
                provider: r.get(1)?,
                name: r.get(2)?,
                executable_path: r.get(3)?,
                version: r.get(4)?,
                configuration: r.get(5)?,
            })
        },
    )
    .optional()?)
}

pub fn list_agent_configs(c: &Connection) -> AppResult<Vec<AgentConfigRow>> {
    let mut st = c.prepare("SELECT id, provider, name, executable_path, version, configuration FROM agent ORDER BY rowid")?;
    let rows = st
        .query_map([], |r| {
            Ok(AgentConfigRow {
                id: r.get(0)?,
                provider: r.get(1)?,
                name: r.get(2)?,
                executable_path: r.get(3)?,
                version: r.get(4)?,
                configuration: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn upsert_agent_config(c: &Connection, a: &AgentConfigRow) -> AppResult<()> {
    c.execute(
        "INSERT INTO agent (id, provider, name, executable_path, version, configuration) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
         ON CONFLICT(id) DO UPDATE SET provider = ?2, name = ?3, executable_path = ?4, version = ?5, configuration = ?6",
        params![a.id, a.provider, a.name, a.executable_path, a.version, a.configuration],
    )?;
    Ok(())
}

pub fn delete_agent_config(c: &Connection, id: &str) -> AppResult<()> {
    c.execute("DELETE FROM agent WHERE id = ?1", [id])?;
    Ok(())
}

/* ------------------------------ sessions ------------------------------ */

fn row_session(r: &Row) -> rusqlite::Result<SessionRow> {
    Ok(SessionRow {
        id: r.get("id")?,
        project_id: r.get("project_id")?,
        agent_id: r.get("agent_id")?,
        title: r.get("title")?,
        status: r.get("status")?,
        working_directory: r.get("working_directory")?,
        process_id: r.get("process_id")?,
        git_branch: r.get("git_branch")?,
        base_branch: r.get("base_branch")?,
        worktree_path: r.get("worktree_path")?,
        model: r.get("model")?,
        initial_prompt: r.get("initial_prompt")?,
        agent_session_id: r.get("agent_session_id")?,
        exit_code: r.get("exit_code")?,
        started_at: r.get("started_at")?,
        ended_at: r.get("ended_at")?,
        last_activity_at: r.get("last_activity_at")?,
        group_id: r.get("group_id")?,
    })
}

pub fn list_sessions(c: &Connection) -> AppResult<Vec<SessionRow>> {
    let mut st = c.prepare("SELECT * FROM session ORDER BY last_activity_at DESC")?;
    let rows = st.query_map([], row_session)?.collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get_session(c: &Connection, id: &str) -> AppResult<SessionRow> {
    c.query_row("SELECT * FROM session WHERE id = ?1", [id], row_session)
        .optional()?
        .ok_or_else(|| AppError::NotFound(format!("session {id}")))
}

pub fn insert_session(c: &Connection, s: &SessionRow) -> AppResult<()> {
    c.execute(
        "INSERT INTO session (id, project_id, agent_id, title, status, working_directory, process_id, git_branch,
            base_branch, worktree_path, model, initial_prompt, agent_session_id, exit_code, started_at, ended_at, last_activity_at, group_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
        params![
            s.id, s.project_id, s.agent_id, s.title, s.status, s.working_directory, s.process_id, s.git_branch,
            s.base_branch, s.worktree_path, s.model, s.initial_prompt, s.agent_session_id, s.exit_code,
            s.started_at, s.ended_at, s.last_activity_at, s.group_id
        ],
    )?;
    Ok(())
}

pub fn set_session_status(c: &Connection, id: &str, status: &str) -> AppResult<()> {
    c.execute(
        "UPDATE session SET status = ?2, last_activity_at = ?3 WHERE id = ?1",
        params![id, status, now()],
    )?;
    Ok(())
}

pub fn set_session_process(c: &Connection, id: &str, pid: Option<u32>, status: &str) -> AppResult<()> {
    c.execute(
        "UPDATE session SET process_id = ?2, status = ?3, ended_at = NULL, exit_code = NULL, last_activity_at = ?4 WHERE id = ?1",
        params![id, pid, status, now()],
    )?;
    Ok(())
}

pub fn finish_session(c: &Connection, id: &str, status: &str, exit_code: Option<i64>) -> AppResult<()> {
    let ts = now();
    c.execute(
        "UPDATE session SET status = ?2, exit_code = ?3, process_id = NULL, ended_at = ?4, last_activity_at = ?4 WHERE id = ?1",
        params![id, status, exit_code, ts],
    )?;
    Ok(())
}

pub fn touch_session(c: &Connection, id: &str) -> AppResult<()> {
    c.execute("UPDATE session SET last_activity_at = ?2 WHERE id = ?1", params![id, now()])?;
    Ok(())
}

pub fn rename_session(c: &Connection, id: &str, title: &str) -> AppResult<()> {
    c.execute("UPDATE session SET title = ?2 WHERE id = ?1", params![id, title])?;
    Ok(())
}

pub fn clear_session_worktree(c: &Connection, id: &str) -> AppResult<()> {
    c.execute("UPDATE session SET worktree_path = NULL WHERE id = ?1", [id])?;
    Ok(())
}

pub fn delete_session(c: &Connection, id: &str) -> AppResult<()> {
    c.execute("DELETE FROM session WHERE id = ?1", [id])?;
    Ok(())
}

/// Sessions marked live in the DB whose process could not survive an ORBIT
/// restart (ORBIT owns the PTY). Returns their ids.
pub fn reconcile_orphans(c: &Connection) -> AppResult<Vec<String>> {
    let mut st = c.prepare("SELECT id, last_activity_at FROM session WHERE status IN ('running', 'waiting', 'idle', 'starting')")?;
    let rows = st
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    for (id, last) in &rows {
        finish_session(c, id, "stopped", None)?;
        // Dated at the session's last activity (≈ when ORBIT closed), not now,
        // so the time ORBIT was closed is not counted as agent time.
        c.execute("UPDATE session SET ended_at = ?2 WHERE id = ?1", params![id, last])?;
        c.execute(
            "INSERT INTO session_event (session_id, event_type, content, timestamp) VALUES (?1, 'session.stopped', ?2, ?3)",
            params![id, "ORBIT was closed; the process ended with it. Resume or restart the session.", last],
        )?;
    }
    Ok(rows.into_iter().map(|(id, _)| id).collect())
}

/// Status changes of every session, oldest first, for time accounting.
pub fn status_timeline(c: &Connection) -> AppResult<Vec<(String, String, String)>> {
    let mut st = c.prepare(
        "SELECT session_id, event_type, timestamp FROM session_event
         WHERE event_type IN ('session.started', 'session.working', 'session.waiting', 'session.stopped', 'session.completed', 'session.error')
         ORDER BY session_id, timestamp, id",
    )?;
    let rows = st
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/* ------------------------------ events ------------------------------ */

pub fn insert_event(c: &Connection, session_id: &str, event_type: &str, content: &str) -> AppResult<EventRow> {
    let ts = now();
    c.execute(
        "INSERT INTO session_event (session_id, event_type, content, timestamp) VALUES (?1, ?2, ?3, ?4)",
        params![session_id, event_type, content, ts],
    )?;
    Ok(EventRow {
        id: c.last_insert_rowid().to_string(),
        session_id: session_id.into(),
        event_type: event_type.into(),
        content: content.into(),
        timestamp: ts,
    })
}

pub fn list_events(c: &Connection, limit: i64) -> AppResult<Vec<EventRow>> {
    let mut st = c.prepare(
        "SELECT id, session_id, event_type, content, timestamp FROM session_event ORDER BY id DESC LIMIT ?1",
    )?;
    let rows = st
        .query_map([limit], |r| {
            Ok(EventRow {
                id: r.get::<_, i64>(0)?.to_string(),
                session_id: r.get(1)?,
                event_type: r.get(2)?,
                content: r.get(3)?,
                timestamp: r.get(4)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

/* ------------------------------ output ------------------------------ */

pub fn append_output(c: &Connection, session_id: &str, content: &str) -> AppResult<()> {
    c.execute(
        "INSERT INTO session_output (session_id, stream_type, content, timestamp) VALUES (?1, 'pty', ?2, ?3)",
        params![session_id, content, now()],
    )?;
    Ok(())
}

/// Drop the oldest chunks once a session exceeds the retention cap.
pub fn enforce_output_retention(c: &Connection, session_id: &str) -> AppResult<()> {
    let total: i64 = c.query_row(
        "SELECT COALESCE(SUM(LENGTH(content)), 0) FROM session_output WHERE session_id = ?1",
        [session_id],
        |r| r.get(0),
    )?;
    if total <= OUTPUT_RETENTION_BYTES {
        return Ok(());
    }
    let mut excess = total - OUTPUT_RETENTION_BYTES;
    let mut st = c.prepare("SELECT id, LENGTH(content) FROM session_output WHERE session_id = ?1 ORDER BY id")?;
    let mut cutoff: Option<i64> = None;
    let mut rows = st.query([session_id])?;
    while let Some(r) = rows.next()? {
        let id: i64 = r.get(0)?;
        let len: i64 = r.get(1)?;
        cutoff = Some(id);
        excess -= len;
        if excess <= 0 {
            break;
        }
    }
    drop(rows);
    if let Some(id) = cutoff {
        c.execute("DELETE FROM session_output WHERE session_id = ?1 AND id <= ?2", params![session_id, id])?;
    }
    Ok(())
}

/// Most recent output, oldest first, capped at `max_bytes`.
pub fn output_tail(c: &Connection, session_id: &str, max_bytes: usize) -> AppResult<String> {
    let mut st = c.prepare("SELECT content FROM session_output WHERE session_id = ?1 ORDER BY id DESC")?;
    let mut rows = st.query([session_id])?;
    let mut chunks: Vec<String> = Vec::new();
    let mut size = 0usize;
    while let Some(r) = rows.next()? {
        let s: String = r.get(0)?;
        size += s.len();
        chunks.push(s);
        if size >= max_bytes {
            break;
        }
    }
    chunks.reverse();
    Ok(chunks.concat())
}

/* ------------------------------ worktrees ------------------------------ */

pub fn insert_worktree(c: &Connection, project_id: &str, session_id: Option<&str>, path: &str, branch: &str) -> AppResult<()> {
    c.execute(
        "INSERT INTO worktree (id, project_id, session_id, path, branch, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![new_id(), project_id, session_id, path, branch, now()],
    )?;
    Ok(())
}

pub fn list_worktrees(c: &Connection) -> AppResult<Vec<WorktreeRow>> {
    let mut st = c.prepare("SELECT id, project_id, session_id, path, branch, created_at FROM worktree ORDER BY created_at DESC")?;
    let rows = st
        .query_map([], |r| {
            Ok(WorktreeRow {
                id: r.get(0)?,
                project_id: r.get(1)?,
                session_id: r.get(2)?,
                path: r.get(3)?,
                branch: r.get(4)?,
                created_at: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn delete_worktree_by_path(c: &Connection, path: &str) -> AppResult<()> {
    c.execute("DELETE FROM worktree WHERE path = ?1", [path])?;
    Ok(())
}

/* ------------------------------ settings ------------------------------ */

pub fn get_settings(c: &Connection) -> AppResult<serde_json::Map<String, serde_json::Value>> {
    let mut st = c.prepare("SELECT key, value FROM setting")?;
    let mut map = serde_json::Map::new();
    let mut rows = st.query([])?;
    while let Some(r) = rows.next()? {
        let k: String = r.get(0)?;
        let v: String = r.get(1)?;
        map.insert(k, serde_json::from_str(&v).unwrap_or(serde_json::Value::Null));
    }
    Ok(map)
}

pub fn get_setting(c: &Connection, key: &str) -> AppResult<Option<serde_json::Value>> {
    let v: Option<String> = c.query_row("SELECT value FROM setting WHERE key = ?1", [key], |r| r.get(0)).optional()?;
    Ok(v.and_then(|s| serde_json::from_str(&s).ok()))
}

pub fn set_setting(c: &Connection, key: &str, value: &serde_json::Value) -> AppResult<()> {
    c.execute(
        "INSERT INTO setting (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2",
        params![key, value.to_string()],
    )?;
    Ok(())
}
