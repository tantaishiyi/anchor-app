-- 记录每张卡最后一次的标记（认识/模糊/不认识），让词库与推送卡的评分直接驱动推送频率：
-- 不会的多推、模糊的中等、会的几乎不推。NULL = 还没评过。
ALTER TABLE content_bank ADD COLUMN last_rating TEXT;
