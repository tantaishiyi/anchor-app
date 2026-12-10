-- 原声是词卡的来源附件。同一词可保留多个出处，不复制学习记录。
CREATE TABLE IF NOT EXISTS card_audio_sources (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 card_id INTEGER NOT NULL REFERENCES content_bank(id) ON DELETE CASCADE,
 episode_id TEXT NOT NULL,
 cue_id INTEGER NOT NULL,
 source_title TEXT NOT NULL,
 source_text TEXT NOT NULL,
 source_zh TEXT NOT NULL DEFAULT '',
 start_ms INTEGER NOT NULL,
 end_ms INTEGER NOT NULL,
 clip_path TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
 UNIQUE(card_id, episode_id, cue_id),
 CHECK(start_ms >= 0 AND end_ms > start_ms)
);
CREATE INDEX IF NOT EXISTS idx_card_audio_card ON card_audio_sources(card_id);
