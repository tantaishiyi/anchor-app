-- 0010: 真题改用「原题截图」——content_bank 加 image 列（有则卡面显示扫描原图）。
-- 只做 ALTER，不混 UPDATE：tauri-plugin-sql 的迁移执行器会"吞掉"ALTER 之后的 UPDATE，
-- 且半执行的 UPDATE 会写坏 content_bank 的 B-tree（曾导致整库 malformed）。
-- 样张/全量的图片数据后续走纯 INSERT 迁移或运行时写入，绝不在迁移里 ALTER+UPDATE 混用。
ALTER TABLE content_bank ADD COLUMN image TEXT;
