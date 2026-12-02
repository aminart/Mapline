// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

use tauri::menu::{Menu, MenuItem, MenuItemKind};
use tauri::{AppHandle, Manager, Runtime};

mod color_sampler;
mod safe_save;
mod translation;

const QUIT_MENU_ID: &str = "quit";

/// On macOS, Cmd+Q terminates the app without asking the window first, so
/// unsaved projects would be lost silently. Replace the app menu's Quit item
/// with one that closes the windows instead: the page then gets a close
/// request and can ask for confirmation.
fn quit_through_windows<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.into_iter().next() {
        // The default app menu ends with the predefined Quit item.
        if let Some(quit) = app_menu.items()?.into_iter().last() {
            app_menu.remove(&quit)?;
        }
        let label = format!("Quit {}", app.package_info().name);
        app_menu.append(&MenuItem::with_id(app, QUIT_MENU_ID, label, true, Some("CmdOrCtrl+Q"))?)?;
    }
    app.set_menu(menu)?;
    app.on_menu_event(|app, event| {
        if event.id() == QUIT_MENU_ID {
            for window in app.webview_windows().values() {
                let _ = window.close();
            }
        }
    });
    Ok(())
}

/// Saves a project file safely: see `safe_save`.
#[tauri::command]
async fn save_project_file(path: String, contents: String) -> Result<(), String> {
    safe_save::save_atomic(std::path::Path::new(&path), contents.as_bytes()).map_err(|e| e.to_string())
}

/// The pipette on macOS: see `color_sampler`.
#[tauri::command]
async fn pick_screen_color<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, String> {
    color_sampler::pick(app).await
}

fn config_dir<R: Runtime>(app: &AppHandle<R>) -> Result<std::path::PathBuf, String> {
    app.path().app_config_dir().map_err(|e| e.to_string())
}

/// Whether a translation key has been given: see `translation`.
#[tauri::command]
fn translation_key_set<R: Runtime>(app: AppHandle<R>) -> Result<bool, String> {
    Ok(translation::has_key(config_dir(&app)?))
}

/// Keeps the translation key, or forgets it when empty.
#[tauri::command]
fn set_translation_key<R: Runtime>(app: AppHandle<R>, key: String) -> Result<(), String> {
    translation::set_key(config_dir(&app)?, &key)
}

/// Translates a project's texts into `to` ("fr" or "en"), in order.
#[tauri::command]
async fn translate_texts<R: Runtime>(app: AppHandle<R>, texts: Vec<String>, to: String) -> Result<Vec<String>, String> {
    let dir = config_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || translation::translate(dir, texts, &to))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            save_project_file,
            pick_screen_color,
            translation_key_set,
            set_translation_key,
            translate_texts
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            if cfg!(target_os = "macos") {
                quit_through_windows(app.handle())?;
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
