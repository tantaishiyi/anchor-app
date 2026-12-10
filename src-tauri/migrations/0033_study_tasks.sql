-- 0033: 学习任务派发池（Prompt B，纯 DDL）。原子任务："现在5分钟做哪篇"，带可选 url 一点直接打开。
-- 来源=app 数据目录 study_tasks.json 种子(启动按 seed_key 去重导入) + 主窗手动加。空池就不派。
CREATE TABLE study_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT,                              -- reading / listening / grammar / ...
  label TEXT NOT NULL,                    -- 如 "2013 短文 第1篇"
  est_minutes INTEGER,
  url TEXT,                               -- 可选；有则通知带"打开"动作（系统默认浏览器）
  status TEXT NOT NULL DEFAULT 'pending', -- pending / done / skipped
  priority INTEGER NOT NULL DEFAULT 0,
  seed_key TEXT,                          -- 种子稳定去重键（json 导入用，避免重复插入）
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  dispatched_at TEXT,
  completed_at TEXT
);
CREATE INDEX idx_stask_pick ON study_tasks (status, priority);
