//! ORBIT desktop backend.
//!
//! Modules:
//! * `db`       — SQLite schema, migrations, queries, output retention
//! * `agents`   — per-CLI adapters, detection, executable validation
//! * `process`  — PTY process manager, output streaming, status monitor
//! * `git`      — native git CLI integration (status, diff, worktrees)
//! * `commands` — the only API surface exposed to the webview
//!
//! The webview never receives a generic shell/exec capability.

mod agents;
mod commands;
mod db;
mod error;
mod git;
mod images;
mod models;
mod process;
mod procutil;
mod shell;
mod state;
mod updater;

use state::AppState;
use std::sync::Mutex;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Must be first: a second launch (e.g. "Open in ORBIT" from Explorer)
        // forwards its arguments here and exits.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // An agent hook reporting its state (see process::hooks_settings).
            if let Some(i) = argv.iter().position(|a| a == "--orbit-hook") {
                if let (Some(sid), Some(kind)) = (argv.get(i + 1), argv.get(i + 2)) {
                    process::on_hook(app, sid, kind);
                }
                return;
            }
            match shell::open_arg(&argv) {
                Some(path) => shell::handle_open(app, &path),
                None => {
                    if let Some(w) = app.get_webview_window("main") {
                        let _ = w.unminimize();
                        let _ = w.set_focus();
                    }
                }
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::PendingUpdate::default())
        .setup(|app| {
            // A hook report with no ORBIT running to receive it: nothing to do.
            if std::env::args().any(|a| a == "--orbit-hook") {
                std::process::exit(0);
            }
            let data_dir = app.path().app_data_dir().expect("no app data dir");
            let conn = db::open(&data_dir.join("orbit.db")).map_err(|e| e.to_string())?;
            // Sessions that were live when ORBIT last exited cannot be
            // reattached: ORBIT owned their PTY. Mark them stopped honestly.
            let _ = db::reconcile_orphans(&conn);
            process::clear_hooks_settings(&data_dir);
            app.manage(AppState {
                db: Mutex::new(conn),
                pm: process::ProcessManager::default(),
                data_dir,
                agents: Mutex::new(Vec::new()),
                pending_open: Mutex::new(None),
            });
            let argv: Vec<String> = std::env::args().collect();
            if let Some(path) = shell::open_arg(&argv) {
                shell::handle_open(app.handle(), &path);
            }
            process::start_monitor(app.handle().clone());
            // A click on one of ORBIT's notifications brings the window to the
            // front; the webview then opens the session the notification is about.
            {
                use tauri_plugin_notification::NotificationExt;
                let handle = app.handle().clone();
                let _ = app.notification().on_action(move |_| {
                    if let Some(w) = handle.get_webview_window("main") {
                        let _ = w.unminimize();
                        let _ = w.show();
                        let _ = w.set_focus();
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::projects_list,
            commands::project_add,
            commands::project_update,
            commands::project_remove,
            commands::project_branches,
            commands::open_folder,
            commands::agents_list,
            commands::agent_configure,
            commands::agent_add_custom,
            commands::agent_remove_custom,
            commands::sessions_list,
            commands::events_list,
            commands::session_start,
            commands::session_resume,
            commands::session_write,
            commands::session_send_message,
            commands::session_resize,
            commands::session_stop,
            commands::session_output,
            commands::session_rename,
            commands::session_delete,
            commands::session_changes,
            commands::session_file_diff,
            commands::worktrees_list,
            commands::worktree_remove,
            commands::settings_get,
            commands::settings_set,
            commands::take_pending_open,
            commands::project_icon,
            commands::activity_intervals,
            commands::git_commit,
            images::session_images,
            images::image_data,
            images::image_open,
            commands::open_in_editor,
            commands::open_url,
            commands::project_links,
            commands::groups_list,
            commands::group_create,
            commands::group_rename,
            commands::group_delete,
            commands::group_set_parent,
            commands::project_set_group,
            commands::shell_integration_get,
            commands::shell_integration_set,
            updater::update_check,
            updater::update_install,
        ])
        .build(tauri::generate_context!())
        .expect("error while building ORBIT")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app.try_state::<AppState>() {
                    state.pm.shutdown();
                }
            }
        });
}
