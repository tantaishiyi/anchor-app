-- 主线模式的轻量状态搬进库（2026-10-03）：今天的打算 / 碰到了 / 周表 / 主线起点。
-- 原来只在 WebView 的 localStorage：不进 anchor.db 的滚动备份、手机也看不到。
-- 前端仍以 localStorage 为同步读的缓存，写时同步写这里；手机桥直接读写这里；双方按 ts（毫秒）后写者胜。
-- v 为 NULL = 已删除（墓碑，让删除也能同步过去）。
CREATE TABLE IF NOT EXISTS sync_kv (
  k  TEXT PRIMARY KEY,
  v  TEXT,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sync_kv_ts ON sync_kv(ts);
