-- 0034: 通知文案池（Prompt C，纯 DDL）。只变"外壳引导语"，卡片内容/学习材料绝不动。
-- DeepSeek 提前批量生成入池；发通知时 0 秒本地抽（least-used）；池空/离线 → 退回写死模板。
CREATE TABLE notification_phrasings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  context_type TEXT NOT NULL,   -- card_intro / task_dispatch / eye_break / drift_nudge
  text TEXT NOT NULL,
  used_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX idx_phrasing_pick ON notification_phrasings (context_type, used_count);
