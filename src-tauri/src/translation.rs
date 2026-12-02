// Mapline Copyright (C) 2026 Albane Minart
// SPDX-License-Identifier: GPL-3.0-or-later

//! Translation of a project's texts with DeepL, when the app switches between
//! French and English. The request goes from here rather than from the page:
//! the page may not reach the network (see the CSP), and the key stays out of it.
//!
//! The key is kept in the app's config folder, in `translation.json`.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// DeepL takes at most 50 texts per request.
const BATCH: usize = 50;

#[derive(Default, Serialize, Deserialize)]
struct Settings {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    deepl_key: Option<String>,
}

fn settings_path(config_dir: PathBuf) -> PathBuf {
    config_dir.join("translation.json")
}

fn read_settings(config_dir: PathBuf) -> Settings {
    std::fs::read_to_string(settings_path(config_dir))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

/// Whether a key has been given (the key itself never goes back to the page).
pub fn has_key(config_dir: PathBuf) -> bool {
    read_settings(config_dir).deepl_key.is_some()
}

/// Keeps the key, or forgets it when `key` is empty.
pub fn set_key(config_dir: PathBuf, key: &str) -> Result<(), String> {
    let key = key.trim();
    let settings = Settings { deepl_key: (!key.is_empty()).then(|| key.to_string()) };
    std::fs::create_dir_all(&config_dir).map_err(|e| e.to_string())?;
    let json = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    std::fs::write(settings_path(config_dir), json).map_err(|e| e.to_string())
}

/// Free API keys end with ":fx" and go to their own server.
fn endpoint(key: &str) -> &'static str {
    if key.ends_with(":fx") {
        "https://api-free.deepl.com/v2/translate"
    } else {
        "https://api.deepl.com/v2/translate"
    }
}

fn target_lang(to: &str) -> Result<&'static str, String> {
    match to {
        "fr" => Ok("FR"),
        "en" => Ok("EN-GB"),
        _ => Err(format!("unsupported language: {to}")),
    }
}

#[derive(Deserialize)]
struct Answer {
    translations: Vec<Translated>,
}

#[derive(Deserialize)]
struct Translated {
    text: String,
}

/// Errors the page shows in its own words.
fn error_code(status: u16) -> String {
    match status {
        401 | 403 => "key".into(),
        456 => "quota".into(),
        429 | 503 | 529 => "busy".into(),
        s => format!("http {s}"),
    }
}

/// Translates `texts` into `to` ("fr" or "en"), in order. The source language
/// is detected by DeepL, as a project may mix both.
pub fn translate(config_dir: PathBuf, texts: Vec<String>, to: &str) -> Result<Vec<String>, String> {
    let key = read_settings(config_dir).deepl_key.ok_or("nokey")?;
    let target = target_lang(to)?;
    let mut out = Vec::with_capacity(texts.len());
    for chunk in texts.chunks(BATCH) {
        let body = serde_json::json!({
            "text": chunk,
            "target_lang": target,
            "preserve_formatting": true,
        });
        let answer: Answer = match ureq::post(endpoint(&key))
            .set("Authorization", &format!("DeepL-Auth-Key {key}"))
            .send_json(body)
        {
            Ok(response) => response.into_json().map_err(|e| e.to_string())?,
            Err(ureq::Error::Status(status, _)) => return Err(error_code(status)),
            Err(_) => return Err("offline".into()),
        };
        if answer.translations.len() != chunk.len() {
            return Err("answer".into());
        }
        out.extend(answer.translations.into_iter().map(|t| t.text));
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn free_keys_use_the_free_server() {
        assert_eq!(endpoint("abc:fx"), "https://api-free.deepl.com/v2/translate");
        assert_eq!(endpoint("abc"), "https://api.deepl.com/v2/translate");
    }

    #[test]
    fn keeps_and_forgets_the_key() {
        let dir = std::env::temp_dir().join(format!("mapline-translation-{}", std::process::id()));
        assert!(!has_key(dir.clone()));
        set_key(dir.clone(), " k:fx ").unwrap();
        assert!(has_key(dir.clone()));
        assert_eq!(read_settings(dir.clone()).deepl_key.as_deref(), Some("k:fx"));
        set_key(dir.clone(), "").unwrap();
        assert!(!has_key(dir.clone()));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn needs_a_key() {
        let dir = std::env::temp_dir().join("mapline-translation-none");
        assert_eq!(translate(dir, vec!["Bonjour".into()], "en").unwrap_err(), "nokey");
    }
}
