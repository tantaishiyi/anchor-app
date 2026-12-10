-- 推送改例句：给每张卡存一个自然例句（含 furigana 注音，复杂汉字用《》标读音）+ 中文翻译。
-- 推送时一句一句读（词库页不用这两列，保持不变）。NULL = 还没生成。
ALTER TABLE content_bank ADD COLUMN sentence TEXT;
ALTER TABLE content_bank ADD COLUMN sentence_cn TEXT;
