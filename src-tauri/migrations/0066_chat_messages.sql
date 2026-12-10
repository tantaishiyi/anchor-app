-- 对话存库（2026-08-05）：ChatView 原来只存在 useState 里，切个 tab 就全没了。
-- 按 mode 分线程：对话/老师/倾听各是一个独立的"房间"，切模式＝换人换房间，历史互不干扰。
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  mode TEXT NOT NULL DEFAULT 'chat',
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_mode ON chat_messages(mode, id);
