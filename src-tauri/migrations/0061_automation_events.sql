-- 0061: 自动化可观测性。推送/夜间任务/缓存不再只留在内存或静默 catch 中。
CREATE TABLE automation_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  system TEXT NOT NULL,
  event TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('attempted','success','shown','failed','degraded','suppressed')),
  priority INTEGER NOT NULL DEFAULT 1,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX idx_automation_events_recent ON automation_events(created_at DESC, id DESC);
CREATE INDEX idx_automation_events_system ON automation_events(system, created_at DESC, id DESC);
