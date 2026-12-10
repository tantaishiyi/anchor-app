// 由 db.ts 拆分而来（2026-08-27）。**这一份是「被动采集到的痕迹」**：
// 活动段（开着什么 app）、手机使用事件、感知层采样。
//
// 【为什么单开一份】拆分前这几个函数散在「通知文案池」那一节的尾巴上 ——
// 一个叫 srs.ts 的文件里躺着 spansForDate，谁也不会去那儿找它。
// 大文件把这种飘移藏起来了，拆开才露出来。分界线是：
//   life.ts     = **用户主动记的**（本样例未收录）
//   telemetry.ts= **系统被动采的**（活动段 / 手机事件 / 感知快照）
// 加新函数时按这条线放，别再按"写代码时手边是哪个文件"放。
import { getDb } from './core';
import type { ActivitySpan } from '../types';

// ---------- 活动段 activity_spans（v1.5 被动信号）----------
export async function insertSpan(s: {
  date: string; app: string; title: string | null;
  start_ts: string; end_ts: string; secs: number; kind: string;
}): Promise<number> {
  const db = await getDb();
  const res = await db.execute(
    `INSERT INTO activity_spans (date, app, title, start_ts, end_ts, secs, kind)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [s.date, s.app, s.title, s.start_ts, s.end_ts, s.secs, s.kind],
  );
  return Number(res.lastInsertId ?? 0);
}

export async function spansForDate(date: string): Promise<ActivitySpan[]> {
  const db = await getDb();
  return db.select<ActivitySpan[]>(
    'SELECT * FROM activity_spans WHERE date = $1 ORDER BY start_ts', [date],
  );
}

export async function spansFrom(cutoffDate: string): Promise<ActivitySpan[]> {
  const db = await getDb();
  return db.select<ActivitySpan[]>(
    'SELECT * FROM activity_spans WHERE date >= $1 ORDER BY id', [cutoffDate],
  );
}

// v1.6 手机使用事件：iPhone 经 iCloud 收件夹送来的「打开某 app」时间戳
export async function insertPhoneEvent(date: string, hhmm: string, app: string, raw: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    'INSERT INTO phone_events (date, hhmm, app, raw) VALUES ($1, $2, $3, $4)', [date, hhmm, app, raw],
  );
}
