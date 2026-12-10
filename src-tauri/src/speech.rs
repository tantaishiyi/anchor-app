// 日语自然朗读：复用有超时的 Python 入口和现有 /audio 服务。
#[tauri::command]
pub async fn japanese_audio(text: String, voice: String) -> Result<String, String> {
    if text.trim().is_empty() || text.chars().count() > 2000 {
        return Err("朗读文本为空或超过2000字".into());
    }
    if !["ja-JP-NanamiNeural", "ja-JP-KeitaNeural"].contains(&voice.as_str()) {
        return Err("不支持的日语音色".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let request = serde_json::json!({"text": text, "voice": voice}).to_string();
        let script = crate::paths::sidecar("japanese_tts.py");
        crate::commands::py_run(&script.to_string_lossy(), &[], None, Some(request.as_bytes()),
            Some(std::time::Duration::from_secs(35)))
    }).await.map_err(|e| e.to_string())?
}
