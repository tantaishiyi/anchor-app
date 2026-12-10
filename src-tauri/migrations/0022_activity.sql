-- v1.5 被动信号：前台窗口活动段。只存中性事实（app/标题/时长），不评判。
-- kind：自动归类，仅锚自己=study，其余一律 unknown（绝不自动判摸鱼）。
-- tag：用户一键标注的真实含义（study/relax/…），NULL=未标，永不替用户填。
-- 纯 DDL，避免 ALTER+UPDATE 混用（踩过坏 B-tree 的坑）。
CREATE TABLE IF NOT EXISTS activity_spans (
  id       INTEGER PRIMARY KEY,
  date     TEXT NOT NULL,                      -- 4 点日界后的归属日 YYYY-MM-DD
  app      TEXT NOT NULL,                      -- 规范化进程名（chrome / anchor …）
  title    TEXT,                               -- 窗口标题（仅本机）
  start_ts TEXT NOT NULL,                      -- 开始 YYYY-MM-DD HH:MM:SS（localtime）
  end_ts   TEXT NOT NULL,                      -- 结束
  secs     INTEGER NOT NULL,                   -- 时长（秒）
  kind     TEXT NOT NULL DEFAULT 'unknown',    -- study / unknown
  tag      TEXT                                -- 用户一键标注，NULL=未标
);
CREATE INDEX IF NOT EXISTS idx_spans_date ON activity_spans(date);
