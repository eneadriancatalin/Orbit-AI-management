use crate::agents;
use crate::models::{AgentDto, SessionDto, SessionRow};
use crate::process::ProcessManager;
use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct AppState {
    pub db: Mutex<Connection>,
    pub pm: ProcessManager,
    pub data_dir: PathBuf,
    /// Last agent detection result (detection spawns processes; cache it).
    pub agents: Mutex<Vec<AgentDto>>,
    /// Folder opened from Explorer before the UI was ready to receive it.
    pub pending_open: Mutex<Option<crate::shell::OpenRequest>>,
}

impl AppState {
    pub fn session_dto(&self, row: SessionRow) -> SessionDto {
        let attached = self.pm.is_live(&row.id);
        let resumable = row.agent_session_id.is_some()
            && agents::adapter_for(&row.agent_id).map(|a| a.capabilities().resume && a.assigns_session_id()).unwrap_or(false);
        let detail = self.pm.get(&row.id).and_then(|l| l.detail.lock().unwrap().clone());
        SessionDto { row, attached, resumable, detail }
    }
}
