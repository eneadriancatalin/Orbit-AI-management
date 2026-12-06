//! Serializable DTOs shared between the database layer and the frontend.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectRow {
    pub id: String,
    pub name: String,
    pub path: String,
    pub pinned: bool,
    pub created_at: String,
    pub updated_at: String,
    pub group_id: Option<String>,
    /// Position among its siblings in the sidebar (manual order).
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupRow {
    pub id: String,
    pub name: String,
    pub created_at: String,
    /// The group this one is nested in, if any.
    pub parent_id: Option<String>,
    /// Position among its sibling groups in the sidebar (manual order).
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GitSummary {
    pub is_repo: bool,
    pub branch: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    pub modified: u32,
    pub untracked: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDto {
    #[serde(flatten)]
    pub row: ProjectRow,
    pub git: GitSummary,
    pub exists: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConfigRow {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub executable_path: Option<String>,
    pub version: Option<String>,
    /// JSON: { "customPath"?: string, "extraArgs"?: string[], "defaultModel"?: string }
    pub configuration: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AgentConfiguration {
    #[serde(default)]
    pub custom_path: Option<String>,
    #[serde(default)]
    pub extra_args: Vec<String>,
    #[serde(default)]
    pub default_model: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Capabilities {
    pub headless: bool,
    pub structured_output: bool,
    /// Can resume a specific prior conversation by id.
    pub resume: bool,
    /// Can continue the most recent conversation in a directory.
    pub continue_last: bool,
    pub interactive: bool,
    pub model_selection: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentDto {
    pub id: String,
    pub provider: String,
    pub name: String,
    pub executable_path: Option<String>,
    pub version: Option<String>,
    pub install_state: String,
    pub capabilities: Capabilities,
    pub install_hint: String,
    pub docs_url: String,
    pub configuration: AgentConfiguration,
    pub builtin: bool,
    pub detection_error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionRow {
    pub id: String,
    pub project_id: String,
    pub agent_id: String,
    pub title: String,
    pub status: String,
    pub working_directory: String,
    pub process_id: Option<u32>,
    pub git_branch: Option<String>,
    pub base_branch: Option<String>,
    pub worktree_path: Option<String>,
    pub model: Option<String>,
    pub initial_prompt: Option<String>,
    pub agent_session_id: Option<String>,
    pub exit_code: Option<i64>,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub last_activity_at: String,
    /// Set for a group session: the agent sees every project in the group.
    pub group_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionDto {
    #[serde(flatten)]
    pub row: SessionRow,
    /// Whether ORBIT currently owns a live PTY for this session.
    pub attached: bool,
    /// True when the agent supports resuming this exact conversation.
    pub resumable: bool,
    /// What a live agent is doing or asking right now, when it reports it.
    pub detail: Option<SessionDetail>,
}

/// "tool": what it is doing (e.g. "Bash: npm run build"); "permission": the
/// tool it wants to run; "question": what it asks you.
#[derive(Debug, Clone, Serialize)]
pub struct SessionDetail {
    pub kind: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EventRow {
    pub id: String,
    pub session_id: String,
    #[serde(rename = "type")]
    pub event_type: String,
    pub content: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorktreeRow {
    pub id: String,
    pub project_id: String,
    pub session_id: Option<String>,
    pub path: String,
    pub branch: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangedFile {
    pub path: String,
    pub status: String,
    pub additions: u32,
    pub deletions: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub path: String,
    pub diff: String,
    pub binary: bool,
    pub truncated: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartSessionInput {
    pub project_id: String,
    /// Start a group session instead: `project_id` is then ignored and the
    /// group's first project is used as the working directory.
    #[serde(default)]
    pub group_id: Option<String>,
    /// Open the agent's list of earlier conversations in this folder instead
    /// of starting a new one (Claude Code only).
    #[serde(default)]
    pub pick_conversation: bool,
    pub agent_id: String,
    pub title: String,
    pub prompt: Option<String>,
    pub model: Option<String>,
    pub use_worktree: bool,
    pub branch: Option<String>,
    pub base_branch: Option<String>,
    pub cols: u16,
    pub rows: u16,
}
