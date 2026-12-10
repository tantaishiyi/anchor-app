import { invoke } from '@tauri-apps/api/core';
import { getDb } from './db';

async function hasKey(): Promise<boolean> {
  try { return await invoke<boolean>('has_ai_key'); } catch { return false; }
}

export async function setAiKey(key: string): Promise<void> {
  // 只有持久化成功才算保存成功；不缓存 key，避免失败或并发保存留下假状态。
  try { await invoke('set_ai_key', { key: key.trim() }); } catch (e) {
    const error = nativeError(e);
    // 兼容设置页 String(e)，同时保留可供调用方判断的 code。
    throw Object.assign(new Error(error.message || error.code), { code: error.code });
  }
}

export async function hasAi(): Promise<boolean> {
  return hasKey();
}

// key 自检（2026-08-17）：进程**实际**读的路径与尾4位。
// 起因：DeepSeek 报 "your api key ****xxxx is invalid"，而磁盘上那份直测 200——
// 进程读到的根本不是我以为的文件。Windows MSIX 沙盒可能给进程一份镜像层，所以，路径必须由进程自己报。
export interface AiKeyDiag { path: string | null; exists: boolean | null; tail: string | null; len: number | null }
export async function aiKeyDiag(): Promise<AiKeyDiag | null> {
  try { return await invoke<AiKeyDiag>('ai_key_diag'); } catch { return null; }
}

// 换完 key 立刻打一发真实请求验证——不然只能等下一次功能失败才知道成没成。
export async function testAiKey(): Promise<string> {
  try {
    const out = await invokeText('ai_complete', {
      system: '只回一个字。', user: '好', maxTokens: 5, timeoutMs: 20000,
      temperature: 0.2, jsonObject: false, model: 'deepseek-chat', reasoningEffort: undefined,
    });
    return `✓ 通了：模型回了「${out.slice(0, 10)}」`;
  } catch (e) { return `✗ 还是不通：${errorText(nativeError(e))}`; }
}

export interface AiError { code: string; message: string }

// 新后端 reject {code,message}；兼容旧式字符串错误，但绝不另取全局最后错误。
function nativeError(error: unknown): AiError {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return { code: error.code, message: 'message' in error && typeof error.message === 'string' ? error.message : '' };
  }
  const message = error instanceof Error ? error.message : String(error ?? '未知原生错误');
  const code = message.match(/^(http\d{3})(?=\[|:|$)/)?.[1] ?? 'native';
  return { code, message };
}

function errorText(error: AiError): string {
  return error.message ? `${error.code}:${error.message}` : error.code;
}

async function invokeText(command: string, args: Record<string, unknown>): Promise<string> {
  const out = await invoke<string>(command, args);
  if (typeof out !== 'string' || !out.trim()) {
    throw { code: 'empty-content', message: '模型未返回正文' } satisfies AiError;
  }
  return out.trim();
}

async function logCall(purpose: string, durationMs: number, ok: boolean, error: string | null, model = 'deepseek-chat'): Promise<void> {
  try {
    const db = await getDb();
    await db.execute(
      'INSERT INTO ai_calls (purpose, model, duration_ms, ok, error) VALUES ($1, $2, $3, $4, $5)',
      [purpose, model, durationMs, ok ? 1 : 0, error],
    );
  } catch { /* ignore */ }
}

// Claude 深座位通道（2026-08-05）：本机 Claude Code CLI 无头模式，走本机 Claude 订阅额度（claude auth login 后生效）。
// 未登录/超时/失败 → null，调用侧自行降级 DeepSeek；绝不进任何高频路径（3分钟循环禁用）。
export async function aiClaude(
  system: string,
  user: string,
  opts: { model?: 'sonnet' | 'opus' | 'haiku'; timeoutMs?: number; purpose?: string } = {},
): Promise<string | null> {
  const { model = 'sonnet', timeoutMs = 60_000, purpose = 'claude' } = opts;
  const t0 = Date.now();
  try {
    const out = await invokeText('claude_complete', { system, prompt: user, model, timeoutMs });
    _lastErr = '';
    void logCall(purpose, Date.now() - t0, true, null, 'claude-' + model);
    return out;
  } catch (e) {
    const error = errorText(nativeError(e));
    _lastErr = error;
    void logCall(purpose, Date.now() - t0, false, error, 'claude-' + model);
    return null;
  }
}

// 仅供旧调用方诊断；本模块的日志、重试与返回值均不读取它。
let _lastErr = '';
export function lastAiError(): string { return _lastErr; }

export async function aiChat(
  system: string,
  messages: { role: 'user' | 'assistant'; content: string }[],
  maxTokens = 400,
  purpose = 'chat',
  timeoutMs = 20_000,
): Promise<string | null> {
  if (!(await hasKey())) { _lastErr = 'no-key'; void logCall(purpose, 0, false, 'no-key'); return null; }
  const t0 = Date.now();
  try {
    const out = await invokeText('ai_chat', { system, messages, maxTokens, timeoutMs });
    _lastErr = '';
    void logCall(purpose, Date.now() - t0, true, null);
    return out;
  } catch (e) {
    const error = errorText(nativeError(e));
    _lastErr = error;
    void logCall(purpose, Date.now() - t0, false, error);
    return null;
  }
}

export async function aiComplete(
  system: string,
  user: string,
  maxTokens = 200,
  purpose = 'misc',
  timeoutMs = 12_000,
  temperature = 0.4,
  json = false,
  // 同 aiJson：不传就是 deepseek-chat 不思考。开 reasoningEffort 时思考和答案共用 maxTokens，要给宽。
  model?: string,
  reasoningEffort?: 'low' | 'high' | 'max',
): Promise<string | null> {
  if (!(await hasKey())) { _lastErr = 'no-key'; void logCall(purpose, 0, false, 'no-key', model); return null; }
  const t0 = Date.now();
  try {
    const out = await invokeText('ai_complete', { system, user, maxTokens, timeoutMs, temperature, jsonObject: json, model, reasoningEffort });
    _lastErr = '';
    void logCall(purpose, Date.now() - t0, true, null, model);
    return out;
  } catch (e) {
    const error = errorText(nativeError(e));
    _lastErr = error;
    void logCall(purpose, Date.now() - t0, false, error, model);
    return null;
  }
}

// 从模型输出里稳健抠出 JSON 对象：先整体解析，失败再取首个 {...} 子串。
// 顶层必须是对象/数组（拒绝裸基元 42/true/"x"，它们违反 aiJson 的“顶层是对象”契约）；解析不出返回 undefined。
function extractJsonObject<T>(raw: string): T | undefined {
  const clean = raw.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  const asObj = (v: unknown): T | undefined => (typeof v === 'object' && v !== null) ? (v as T) : undefined;
  try { const o = asObj(JSON.parse(clean)); if (o !== undefined) return o; } catch { /* try substring */ }
  const s = clean.indexOf('{');
  const e = clean.lastIndexOf('}');
  if (s >= 0 && e > s) {
    try { const o = asObj(JSON.parse(clean.slice(s, e + 1))); if (o !== undefined) return o; } catch { /* give up */ }
  }
  return undefined;
}

// Rust 侧 build_body 对 max_tokens 做了 `.min(...)`（src-tauri/src/ai.rs）——前端抬得再高也在那里被砍掉。
// **改这个数必须同步改 ai.rs 的 max_tokens.min()，否则等于白抬。**
// 【2026-08-23】这里长期停在 4000，而 ai.rs 早已放宽到 8000：dayLog 那种 reasoningEffort:'high' + maxTokens 3000
// 的调用（思考 token 和答案共用预算），parse-fail 后第一次重试只能抬到 4000（+33%，不是设计的 ×1.5）就撞天花板，
// 后面两次重试原地打转。症状正是"能用但一半时间在空转烧钱"，不硬报错，所以拖了很久没人查。
const AI_MAX_TOKENS_CEIL = 8000;

// 结构化 JSON 调用（数据层地基 · STATUS §7 待议#1）：强制 DeepSeek response_format=json_object，
// 解析失败/空返回时最多重试 2 次，仍失败 → 写 ai_calls 错误日志并返回 null。
// 约束：顶层必须是 JSON 对象（json_object 模式的硬要求）；需要顶层数组的调用点仍走 aiComplete 自行解析。
export async function aiJson<T = unknown>(
  system: string,
  user: string,
  opts: { maxTokens?: number; purpose?: string; timeoutMs?: number; temperature?: number; retries?: number; model?: string; reasoningEffort?: 'low' | 'high' | 'max' } = {},
): Promise<T | null> {
  const { maxTokens = 800, purpose = 'json', timeoutMs = 30_000, temperature = 0.2, retries = 2, model, reasoningEffort } = opts;
  if (!(await hasKey())) { _lastErr = 'no-key'; void logCall(purpose, 0, false, 'no-key'); return null; }
  // DeepSeek json_object 模式要求提示里出现小写 "json"；调用点若只写了大写 JSON，补一句避免 400。
  const sys = /json/.test(system) ? system : `${system}\n只输出合法 json，不要多余文字。`;
  let curMax = maxTokens; // parse-fail 多半是话痨撞 max_tokens 被截断——重发同预算只会再次截断，故重试时抬高预算；瞬时错误保持原预算
  for (let attempt = 0; attempt <= retries; attempt++) {
    const t0 = Date.now();
    let out: string;
    try {
      // model/reasoningEffort 透传给 Rust(camelCase→snake_case)；undefined 时 Rust 收 None，行为不变。
      // 注：开思考(reasoningEffort)时 Rust 侧会忽略 temperature（思考模式不支持），这里照传无妨。
      out = await invokeText('ai_complete', { system: sys, user, maxTokens: curMax, timeoutMs, temperature, jsonObject: true, model, reasoningEffort });
    } catch (e) {
      const error = nativeError(e);
      const detail = errorText(error);
      _lastErr = detail;
      void logCall(purpose, Date.now() - t0, false, `a${attempt}:${detail}`, model);
      // 只判断本次错误的 code；诊断文本和并发请求都不能改变重试决策。
      if (error.code === 'http401' || error.code === 'http402') break;
      continue; // 瞬时错误：原预算重试
    }
    const parsed = extractJsonObject<T>(out);
    if (parsed !== undefined && parsed !== null) {
      _lastErr = '';
      void logCall(purpose, Date.now() - t0, true, null, model);
      return parsed;
    }
    _lastErr = 'parse-fail';
    void logCall(purpose, Date.now() - t0, false, `a${attempt}:parse-fail`, model);
    // 截断 → 抬预算再试，但不超过 Rust 侧上限。
    // 外面套 Math.max(curMax, …) 是因为单写 Math.min(上限, ×1.5) 会把初始预算本就高于上限的调用点**反向下调**——
    // 重试该做的是"抬到 1.5 倍、封顶在上限"，不是无条件夹到某个数。
    curMax = Math.max(curMax, Math.min(AI_MAX_TOKENS_CEIL, Math.ceil(curMax * 1.5)));
  }
  return null;
}
