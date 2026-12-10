-- 0032: 内容卡 SRS（Leitner 盒子）字段（纯 ALTER ADD COLUMN, DDL only；参照 0004/0026 多列 ALTER 安全，绝不混 UPDATE）。
-- 存量卡：box=0、due_at=NULL(=立即到期)、priority=0。盒子→间隔映射在前端 db.ts（box0=10min…box5=14d）。
ALTER TABLE content_bank ADD COLUMN box INTEGER NOT NULL DEFAULT 0;
ALTER TABLE content_bank ADD COLUMN due_at INTEGER;            -- unix 秒；NULL = 立即到期（存量卡都先到期）
ALTER TABLE content_bank ADD COLUMN last_reviewed_at INTEGER;
ALTER TABLE content_bank ADD COLUMN priority INTEGER NOT NULL DEFAULT 0;
