use tauri::Manager;

fn read_report(app: &tauri::AppHandle) -> Result<Option<serde_json::Value>, String> {
    let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join("archive/health.json");
    if !path.exists() { return Ok(None); }
    let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > 256_000 { return Err("体检报告过大，请重新运行体检".into()); }
    let text = std::fs::read_to_string(path).map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map(Some).map_err(|e| format!("体检报告无法解析：{e}"))
}
#[tauri::command]
pub fn read_health_report(app: tauri::AppHandle) -> Result<Option<serde_json::Value>, String> { read_report(&app) }

#[tauri::command]
pub async fn run_health_check(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = app.path().app_data_dir().map_err(|e| e.to_string())?.join("archive/health.json");
        let previous = std::fs::metadata(&path).and_then(|m| m.modified()).ok();
        let script = crate::paths::sidecar("health_check.py");
        let result = crate::commands::py_run(&script.to_string_lossy(), &[], None, None, Some(std::time::Duration::from_secs(60)));
        let current = std::fs::metadata(&path).and_then(|m| m.modified()).ok();
        // 非零退出可能表示发现故障。只有本次确实写了报告才呈现，不能拿旧结果冒充。
        if current.is_some() && current != previous {
            return read_report(&app)?.ok_or_else(|| "体检没有生成报告".into());
        }
        Err(result.err().unwrap_or_else(|| "体检未更新报告，请检查运行环境".into()))
    }).await.map_err(|e| e.to_string())?
}
