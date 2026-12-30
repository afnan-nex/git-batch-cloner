mod commands;

use app_core::db::Database;
use app_core::repositories;
use app_core::services::clone_service::CloneManager;
use app_core::services::scheduler_service::SchedulerService;
use app_platform::current_platform;
use commands::{
    clone_check_curl, clone_check_dir_exists, clone_check_git, clone_is_running, clone_overwrite,
    clone_run_now, github_verify_token, logs_clear, logs_get_all, logs_get_stats, repos_add,
    repos_delete, repos_get_all, repos_get_clone_history, repos_update, schedule_add,
    schedule_delete, schedule_get_all, settings_get_all, settings_get_start_with_windows,
    settings_set, show_main_window, start_scheduler_with_bridge, system_browse_path, system_info,
    system_open_folder, system_show_window, AppState, MainEvent,
};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WindowEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("info")),
        )
        .init();

    let db = match Database::open_default() {
        Ok(db) => db,
        Err(e) => {
            tracing::error!("Failed to initialize database: {e}");
            return;
        }
    };

    let clone_manager = CloneManager::new();
    let scheduler = SchedulerService::new();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main_window(app, None);
        }))
        .manage(AppState {
            db: db.clone(),
            clone_manager: clone_manager.clone(),
            scheduler: scheduler.clone(),
        })
        .invoke_handler(tauri::generate_handler![
            repos_get_all,
            repos_add,
            repos_update,
            repos_delete,
            repos_get_clone_history,
            clone_is_running,
            clone_run_now,
            clone_overwrite,
            clone_check_git,
            clone_check_curl,
            clone_check_dir_exists,
            settings_get_all,
            settings_set,
            settings_get_start_with_windows,
            github_verify_token,
            logs_get_all,
            logs_get_stats,
            logs_clear,
            schedule_add,
            schedule_get_all,
            schedule_delete,
            system_open_folder,
            system_browse_path,
            system_show_window,
            system_info,
        ])
        .setup(move |app| {
            let start_with_os = repositories::get_setting(&db, "start_with_windows")
                .ok()
                .flatten()
                .as_deref()
                != Some("0");
            let _ = current_platform().set_autostart(start_with_os);

            setup_tray(app.handle())?;

            start_scheduler_with_bridge(
                app.handle().clone(),
                db.clone(),
                clone_manager.clone(),
                scheduler.clone(),
            );

            let is_hidden = std::env::args().any(|a| a == "--hidden");
            if !is_hidden {
                show_main_window(app.handle(), None);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let minimize_to_tray = repositories::get_setting(&state.db, "minimize_to_tray")
                    .ok()
                    .flatten()
                    .as_deref()
                    != Some("0");
                if minimize_to_tray {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| tracing::error!("Tauri runtime error: {e}"));
}

fn setup_tray(app: &tauri::AppHandle) -> tauri::Result<()> {
    let open_dashboard = MenuItemBuilder::with_id("open_dashboard", "Open Dashboard").build(app)?;
    let clone_now = MenuItemBuilder::with_id("clone_now", "Clone Now").build(app)?;
    let edit_repos = MenuItemBuilder::with_id("edit_repos", "Edit Repositories").build(app)?;
    let scheduled_clones =
        MenuItemBuilder::with_id("scheduled_clones", "Scheduled Clones").build(app)?;
    let activity_logs = MenuItemBuilder::with_id("activity_logs", "Activity Logs").build(app)?;
    let settings = MenuItemBuilder::with_id("settings", "Settings").build(app)?;
    let exit_app = MenuItemBuilder::with_id("exit_app", "Exit App").build(app)?;

    let menu = MenuBuilder::new(app)
        .item(&open_dashboard)
        .separator()
        .item(&clone_now)
        .separator()
        .item(&edit_repos)
        .item(&scheduled_clones)
        .item(&activity_logs)
        .item(&settings)
        .separator()
        .item(&exit_app)
        .build()?;

    let mut tray_builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("Git Batch Cloner")
        .menu(&menu)
        .show_menu_on_left_click(false);

    if let Some(icon) = app.default_window_icon() {
        tray_builder = tray_builder.icon(icon.clone());
    }

    tray_builder
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open_dashboard" => show_main_window(app, Some("dashboard")),
            "edit_repos" => show_main_window(app, Some("repositories")),
            "activity_logs" => show_main_window(app, Some("logs")),
            "settings" => show_main_window(app, Some("settings")),
            "scheduled_clones" => {
                show_main_window(app, Some("schedule"));
                let _ = app.emit("openScheduleDialog", true);
            }
            "clone_now" => {
                let state = app.state::<AppState>();
                if state.clone_manager.is_running() {
                    let _ = app.emit(
                        "main:event",
                        MainEvent::Snackbar {
                            message: "Clone already running. Please wait.".into(),
                        },
                    );
                    return;
                }
                show_main_window(app, Some("dashboard"));
                let _ = app.emit("main:event", MainEvent::CloneStart);
                let app_handle = app.clone();
                let db = state.db.clone();
                let cm = state.clone_manager.clone();
                tauri::async_runtime::spawn(async move {
                    let app_prog = app_handle.clone();
                    match cm
                        .run_clone_job(&db, move |p| {
                            let _ =
                                app_prog.emit("main:event", MainEvent::CloneProgress { data: p });
                        })
                        .await
                    {
                        Ok(summary) => {
                            commands::notify_summary(&app_handle, &summary);
                            let _ = app_handle.emit("main:event", MainEvent::CloneDone);
                        }
                        Err(e) => {
                            let _ = app_handle.emit(
                                "main:event",
                                MainEvent::CloneError {
                                    error: e.to_string(),
                                },
                            );
                        }
                    }
                });
            }
            "exit_app" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle(), Some("dashboard"));
            }
        })
        .build(app)?;

    Ok(())
}
