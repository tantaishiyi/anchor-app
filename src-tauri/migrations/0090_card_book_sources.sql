-- 教材来源只追加，关联已有词卡时不改变原文、类别或复习状态。
CREATE TABLE IF NOT EXISTS card_book_sources (
 id INTEGER PRIMARY KEY,
 card_id INTEGER NOT NULL REFERENCES content_bank(id),
 book TEXT NOT NULL CHECK(book IN ('blue','red')),
 level TEXT NOT NULL CHECK(level IN ('N1','N2','N3','N4','N5')),
 entry_key TEXT NOT NULL,
 source_sha256 TEXT NOT NULL,
 page_start INTEGER NOT NULL CHECK(page_start>0),
 page_end INTEGER NOT NULL CHECK(page_end>=page_start),
 UNIQUE(book,level,entry_key)
);
CREATE INDEX IF NOT EXISTS card_book_sources_card ON card_book_sources(card_id);
