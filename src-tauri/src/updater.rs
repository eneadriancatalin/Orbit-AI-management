//! In-app updates from the public GitHub releases of ORBIT.
//!
//! Every update is signed with the project's private key (minisign); the
//! public key is pinned in tauri.conf.json, so an unsigned or tampered
//! installer is rejected. The webview gets no updater plugin permissions:
//! it can only ask these two commands to check and to install.

use crate::error::{AppError, AppResult};
use crate::state::AppState;
use serde::Serialize;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct PendingUpdate(pub Mutex<Option<Update>>);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub current_version: String,
    pub notes: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

/// Looks for a newer signed release. `None` when ORBIT is up to date.
#[tauri::command]
pub async fn update_check(app: AppHandle, pending: State<'_, PendingUpdate>) -> AppResult<Option<UpdateInfo>> {
    let updater = app.updater().map_err(|e| AppError::Other(e.to_string()))?;
    let update = updater.check().await.map_err(|e| AppError::Other(format!("Update check failed: {e}")))?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone(),
    });
    *pending.0.lock().unwrap() = update;
    Ok(info)
}

/// Downloads, verifies and installs the update found by `update_check`,
/// then restarts ORBIT. Running agents are stopped first (they can be
/// resumed after the restart).
#[tauri::command]
pub async fn update_install(app: AppHandle, pending: State<'_, PendingUpdate>) -> AppResult<()> {
    let update = pending
        .0
        .lock()
        .unwrap()
        .take()
        .ok_or_else(|| AppError::Other("No update is pending. Check for updates first.".into()))?;
    let mut downloaded: u64 = 0;
    let progress_app = app.clone();
    let bytes = update
        .download(
            move |chunk, total| {
                downloaded += chunk as u64;
                let _ = progress_app.emit("update-progress", Progress { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|e| AppError::Other(format!("Download failed: {e}")))?;
    if let Some(state) = app.try_state::<AppState>() {
        state.pm.shutdown();
    }
    // On Windows this starts the installer and exits ORBIT; the installer
    // starts the new version when it is done.
    update.install(bytes).map_err(|e| AppError::Other(format!("Install failed: {e}")))?;
    app.restart();
}
