use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Debug, Serialize)]
pub struct AiError {
    pub code: String,
    pub message: String,
}

impl AiError {
    fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self { code: code.into(), message: message.into() }
    }

    fn stops_retry(&self) -> bool {
        matches!(self.code.as_str(), "http401" | "http402")
    }
}

const DEEPSEEK_URL: &str = "https://api.deepseek.com/chat/completions";

fn key_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join("deepseek.key"))
}

fn write_key(path: &std::path::Path, key: &str) -> Result<(), AiError> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| AiError::new("key-write", e.to_string()))?;
    }
    std::fs::write(path, key.trim()).map_err(|e| AiError::new("key-write", e.to_string()))
}

#[tauri::command]
pub fn set_ai_key(app: tauri::AppHandle, key: String) -> Result<(), AiError> {
    let path = key_path(&app).ok_or_else(|| AiError::new("key-path", "无法定位 AI 配置目录"))?;
    write_key(&path, &key)
}

#[tauri::command]
pub fn has_ai_key(app: tauri::AppHandle) -> bool {
    read_key(&app).is_some()
}

// 【2026-08-17】key 自检：进程实际读的**路径**和**尾4位**。
// 起因：DeepSeek 报 "your api key ****xxxx is invalid"，而磁盘上那份直测 200——
// 说明进程读到的不是我以为的那个文件。Windows MSIX 沙盒可能给进程一份镜像层，
// "进程读哪个 config 目录"必须由进程自己报，不能靠人在外面猜路径。
#[tauri::command]
pub fn ai_key_diag(app: tauri::AppHandle) -> serde_json::Value {
    let p = key_path(&app);
    let k = read_key(&app);
    serde_json::json!({
        "path": p.as_ref().map(|x| x.to_string_lossy().to_string()),
        "exists": p.as_ref().map(|x| x.exists()),
        "tail": k.as_ref().map(|s| s.chars().rev().take(4).collect::<String>().chars().rev().collect::<String>()),
        "len": k.as_ref().map(|s| s.len()),
    })
}

fn read_key(app: &tauri::AppHandle) -> Option<String> {
    key_path(app)
        .and_then(|p| std::fs::read_to_string(p).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Deserialize)]
struct DeepSeekResponse {
    choices: Option<Vec<DeepSeekChoice>>,
}

#[derive(Debug, Deserialize)]
struct DeepSeekChoice {
    message: Option<DeepSeekMessage>,
}

#[derive(Debug, Deserialize)]
struct DeepSeekMessage {
    content: Option<String>,
}

// 组装 DeepSeek 请求体。开思考(reasoning_effort=Some)时按官方文档：顶层加 reasoning_effort +
// thinking:{type:enabled}，且思考模式不支持 temperature/top_p/penalty —— 必须省略 temperature，否则 400。
fn build_body(
    model: &str,
    messages: &[ChatMessage],
    max_tokens: u32,
    temperature: f32,
    json_object: bool,
    reasoning_effort: Option<&str>,
) -> serde_json::Value {
    // 思考模式下 max_tokens 要同时覆盖思考+正文，放宽到 8000（普通调用本就传得小，不受影响）。
    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens.min(8000),
        "stream": false
    });
    match reasoning_effort {
        Some(eff) => {
            body["reasoning_effort"] = serde_json::json!(eff);
            body["thinking"] = serde_json::json!({ "type": "enabled" });
        }
        None => {
            body["temperature"] = serde_json::json!(temperature.clamp(0.0, 2.0));
        }
    }
    // 数据层地基：结构化调用强制 JSON 对象输出（前端 aiJson 才传 true；对话/散文调用一律 false）。
    if json_object {
        body["response_format"] = serde_json::json!({ "type": "json_object" });
    }
    body
}

// 保留 command 注册兼容；请求结果只经 Result 返回，不再维护进程级最后错误。
#[tauri::command]
pub fn ai_last_error() -> String {
    String::new()
}

fn network_error(error: reqwest::Error) -> AiError {
    AiError::new(if error.is_timeout() { "timeout" } else { "network" }, error.to_string())
}

fn decode_deepseek(status: u16, body: &[u8], key: &str) -> Result<String, AiError> {
    if !(200..300).contains(&status) {
        let tail: String = key.chars().rev().take(4).collect::<String>().chars().rev().collect();
        let detail: String = String::from_utf8_lossy(body).chars().take(200).collect();
        return Err(AiError::new(format!("http{status}"), format!("[key..{tail}]:{detail}")));
    }
    let data: DeepSeekResponse = serde_json::from_slice(body)
        .map_err(|e| AiError::new("bad-json", e.to_string()))?;
    data.choices
        .and_then(|c| c.into_iter().next())
        .and_then(|c| c.message)
        .and_then(|m| m.content)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AiError::new("empty-content", "模型未返回正文"))
}

async fn call_deepseek(
    app: tauri::AppHandle,
    model: &str,
    messages: Vec<ChatMessage>,
    max_tokens: u32,
    timeout_ms: u64,
    temperature: f32,
    json_object: bool,
    reasoning_effort: Option<&str>,
) -> Result<String, AiError> {
    let key = read_key(&app).ok_or_else(|| AiError::new("no-key", "未配置可读取的 AI key"))?;
    let timeout = std::time::Duration::from_millis(timeout_ms.clamp(1_000, 60_000));
    let client = reqwest::Client::builder().timeout(timeout).build().map_err(network_error)?;
    // 带思考失败时降级普通请求；401/402 立即返回，降级不能修复认证或余额。
    let plan = if reasoning_effort.is_some() { vec![reasoning_effort, None] } else { vec![None] };
    let mut last_error = AiError::new("empty-content", "模型未返回正文");
    for eff in plan {
        let body = build_body(model, &messages, max_tokens, temperature, json_object, eff);
        let result = async {
            let response = client.post(DEEPSEEK_URL).bearer_auth(&key).json(&body)
                .send().await.map_err(network_error)?;
            let status = response.status().as_u16();
            // 即使错误响应体读取失败，也保留 HTTP 状态，避免对 401/402 再发请求。
            if !(200..300).contains(&status) {
                let bytes = response.bytes().await.unwrap_or_default();
                return decode_deepseek(status, &bytes, &key);
            }
            let bytes = response.bytes().await.map_err(network_error)?;
            decode_deepseek(status, &bytes, &key)
        }.await;
        match result {
            Ok(text) => return Ok(text),
            Err(error) if error.stops_retry() => return Err(error),
            Err(error) => last_error = error,
        }
    }
    Err(last_error)
}

// Claude 深座位通道（2026-08-05）：本机 Claude Code CLI 无头模式(-p)，用本机 Claude 订阅（claude auth login）。
// flags 按官方文档 2026-08-05 现查钉死：--output-format json（正文在 .result）、--system-prompt 整体替换、
// --tools "" 禁全部工具、--max-turns 1 单轮、--model 支持别名。注意：不用 --bare——bare 不读订阅登录只认 API key。
// repo 老规矩照守：空目录当工作目录、禁工具、单轮；任何失败返回结构化错误 → 前端降级 DeepSeek。
// 默认走 PATH 里的 `claude`；可用环境变量 ANCHOR_CLAUDE_EXE 覆盖。
fn claude_exe() -> String { std::env::var("ANCHOR_CLAUDE_EXE").unwrap_or_else(|_| "claude".into()) }

fn decode_claude(stdout: &[u8], success: bool, exit_code: i32, stderr: &[u8]) -> Result<String, AiError> {
    let parsed = serde_json::from_slice::<serde_json::Value>(stdout);
    // CLI 可能用 success subtype 或非零退出码包着 API 错误；先提取准确状态。
    if let Ok(data) = &parsed {
        if data.get("is_error").and_then(|v| v.as_bool()).unwrap_or(false)
            || data.get("api_error_status").is_some_and(|v| !v.is_null())
        {
            let status = data.get("api_error_status").filter(|v| !v.is_null())
                .map(|v| v.as_str().map(str::to_string).unwrap_or_else(|| v.to_string()));
            let code = status.map(|s| format!("http{s}")).unwrap_or_else(|| "claude:api-error".into());
            let sub = data.get("subtype").and_then(|v| v.as_str()).unwrap_or("-");
            return Err(AiError::new(code, format!("Claude API 失败，subtype={sub}")));
        }
    }
    if !success {
        let err = String::from_utf8_lossy(stderr);
        let tail: String = err.trim().chars().rev().take(160).collect::<String>().chars().rev().collect();
        return Err(AiError::new(format!("claude:exit{exit_code}"), tail));
    }
    let data = parsed.map_err(|e| AiError::new("claude:bad-json", e.to_string()))?;
    data.get("result")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AiError::new("claude:empty-result", "Claude 未返回正文"))
}

#[tauri::command]
pub async fn claude_complete(
    app: tauri::AppHandle,
    system: String,
    prompt: String,
    model: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<String, AiError> {
    let workdir = app.path().app_config_dir()
        .map_err(|e| AiError::new("claude:workdir", e.to_string()))?.join("claude_work");
    std::fs::create_dir_all(&workdir).map_err(|e| AiError::new("claude:workdir", e.to_string()))?;
    let timeout = std::time::Duration::from_millis(timeout_ms.unwrap_or(60_000).clamp(5_000, 180_000));
    let model = model.unwrap_or_else(|| "sonnet".into());
    tauri::async_runtime::spawn_blocking(move || {
        use std::process::Stdio;
        let mut cmd = std::process::Command::new(claude_exe());
        cmd.args(["-p", &prompt, "--output-format", "json", "--system-prompt", &system, "--tools", "", "--max-turns", "1", "--model", &model])
            .current_dir(&workdir)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        }
        let mut child = cmd.spawn().map_err(|e| AiError::new("claude:spawn-fail", e.to_string()))?;
        let started = std::time::Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) => {
                    if started.elapsed() > timeout {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err(AiError::new("claude:timeout", "Claude 请求超时"));
                    }
                    std::thread::sleep(std::time::Duration::from_millis(200));
                }
                Err(e) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    return Err(AiError::new("claude:wait-fail", e.to_string()));
                }
            }
        }
        let out = child.wait_with_output().map_err(|e| AiError::new("claude:output-fail", e.to_string()))?;
        decode_claude(&out.stdout, out.status.success(), out.status.code().unwrap_or(-1), &out.stderr)
    })
    .await
    .map_err(|e| AiError::new("claude:join-fail", e.to_string()))?
}

#[tauri::command]
pub async fn ai_chat(
    app: tauri::AppHandle,
    system: String,
    messages: Vec<ChatMessage>,
    max_tokens: u32,
    timeout_ms: u64,
) -> Result<String, AiError> {
    let mut all = Vec::with_capacity(messages.len() + 1);
    all.push(ChatMessage {
        role: "system".into(),
        content: system,
    });
    all.extend(messages);
    call_deepseek(app, "deepseek-chat", all, max_tokens, timeout_ms, 0.6, false, None).await
}

#[tauri::command]
pub async fn ai_complete(
    app: tauri::AppHandle,
    system: String,
    user: String,
    max_tokens: u32,
    timeout_ms: u64,
    temperature: f32,
    json_object: Option<bool>,
    model: Option<String>,
    reasoning_effort: Option<String>,
) -> Result<String, AiError> {
    let model = model.unwrap_or_else(|| "deepseek-chat".into());
    call_deepseek(
        app,
        &model,
        vec![
            ChatMessage {
                role: "system".into(),
                content: system,
            },
            ChatMessage {
                role: "user".into(),
                content: user,
            },
        ],
        max_tokens,
        timeout_ms,
        temperature,
        json_object.unwrap_or(false),
        reasoning_effort.as_deref(),
    )
    .await
}

#[cfg(test)]
#[path = "../../tests/ai_backend.rs"]
mod tests;
