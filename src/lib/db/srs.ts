// 由 db.ts 拆分而来（2026-08-27）。**这一份是「内容卡 SRS（Leitner）+ 通知文案池」。**
// 拆分方式：节体逐字节搬运，没有任何逻辑改动；调用方一律 `from './db'`（走 index 再导出），
// 所以拆分本身对调用点是透明的。要加新函数，放进主题最贴近的那一份，别再堆回一个大文件。

import { getPushCats, clearPushBacklog } from '../date';
import type { ContentItem } from '../types';
import { getDb } from './core';
import { ACTIVE_CARD_SQL, WEAK_CARD_SQL, REVIEW_CARD_SQL } from '../cardProgress';


// ---------- 内容卡 SRS（Leitner 盒子，Prompt A）：纯本地、不调 AI ----------
const IVL_SEC = [600, 3600, 86400, 172800, 345600, 604800, 1209600]; // box0..6: 10m / 1h / 1d / 2d / 4d / 7d / 14d(封顶)
const IVL_LAST = IVL_SEC.length - 1;

// 出一张到期卡：到期(due_at NULL 或 ≤now) + 类别在池内；priority 高 / n2 先于 n3 / due 早 / 少露脸 优先。露脸即 +1（轮换，避免同一张刷屏）。
export async function pickDueCard(categories: string): Promise<ContentItem | null> {
  const db = await getDb();
  const cats = categories.split(',').map((s) => s.trim()).filter(Boolean);
  if (!cats.length) return null;
  const ph = cats.map((_, i) => `$${i + 1}`).join(',');
  const now = Math.floor(Date.now() / 1000);
  const rows = await db.select<ContentItem[]>(
    `SELECT * FROM content_bank WHERE ${ACTIVE_CARD_SQL} AND category IN (${ph}) AND (due_at IS NULL OR due_at <= ${now})
     ORDER BY priority DESC, (category LIKE 'n3_%') ASC, COALESCE(due_at, 0) ASC, times_shown ASC, (last_shown IS NULL) DESC LIMIT 1`,
    cats,
  );
  if (!rows.length) return null;
  const item = rows[0];
  await db.execute("UPDATE content_bank SET times_shown = times_shown + 1, last_shown = datetime('now','localtime') WHERE id = $1", [item.id]);
  return item;
}

// 出几张到期候选（不 bump，给 LLM 挑）：同 pickDueCard 排序，取前 N。
export async function peekDueCards(categories: string, limit = 4, reviewedOnly = false): Promise<ContentItem[]> {
  const db = await getDb();
  const cats = categories.split(',').map((s) => s.trim()).filter(Boolean);
  if (!cats.length) return [];
  const ph = cats.map((_, i) => `$${i + 1}`).join(',');
  const now = Math.floor(Date.now() / 1000);
  const n = Math.max(1, Math.min(4000, limit)); // 上限放宽：推送侧要全量到期卡跨类型挑（避免"老是片假名"——某大类会霸占队首）
  return db.select<ContentItem[]>(
    `SELECT * FROM content_bank WHERE ${ACTIVE_CARD_SQL} AND (category IN (${ph}) OR ${REVIEW_CARD_SQL}) AND (${reviewedOnly ? REVIEW_CARD_SQL : '1=1'}) AND (due_at IS NULL OR due_at <= ${now})
     ORDER BY CASE WHEN ${WEAK_CARD_SQL} THEN 0 ELSE 1 END, priority DESC, (category LIKE 'n3_%') ASC, COALESCE(due_at, 0) ASC, times_shown ASC, (last_shown IS NULL) DESC LIMIT ${n}`,
    cats,
  );
}

// 词库浏览：取全部知识卡（含熟悉度/盒子/露脸），前端分组/搜索/上色。
export async function listContentBank(): Promise<{ id: number; category: string; content: string; detail: string | null; familiarity: number; box: number; times_shown: number; last_shown: string | null; last_rating: string | null }[]> {
  const db = await getDb();
  return db.select<{ id: number; category: string; content: string; detail: string | null; familiarity: number; box: number; times_shown: number; last_shown: string | null; last_rating: string | null }[]>(
    `SELECT id, category, content, detail, COALESCE(familiarity,0) AS familiarity, COALESCE(box,0) AS box, COALESCE(times_shown,0) AS times_shown, last_shown, last_rating FROM content_bank
     WHERE category NOT IN ('lucid_dream','stoic','n2_exam_reading','exam_grammar','n2_exam_grammar','exam_vocab','n2_exam_vocab') ORDER BY category, id`,
  );
}

// 一键刷最弱（备考冲刺）：跨类挑最该补的 n 张——不会/模糊优先，再按熟练度低、久未见。给 DrillSession 用。
// 集中刷 = "今日优先推送的浓缩版"：和推送同一份范围(getPushCats)+同一套优先级——不会×最前、其次今日新弱点(fresh)。
// 之前它无视推送范围、按 familiarity 排 → 和推送选出的卡不一致(用户实测: 推送冲黄色弱点、集中刷却给「やがて」)。
export async function pickWeakDrillCards(n = 20): Promise<{ id: number; content: string; detail: string | null; box: number }[]> {
  const db = await getDb();
  const cats = getPushCats().split(',').map((s) => s.trim()).filter(Boolean);
  if (!cats.length) return [];
  const ph = cats.map((_, i) => `$${i + 2}`).join(',');
  return db.select<{ id: number; content: string; detail: string | null; box: number }[]>(
    `SELECT id, content, detail, COALESCE(box,0) AS box FROM content_bank
     WHERE ${ACTIVE_CARD_SQL} AND category IN (${ph})
     ORDER BY
       CASE WHEN last_rating IN ('again','no') THEN 0 WHEN last_rating IN ('hard','fuzzy') THEN 1 ELSE 2 END,
       (last_shown IS NULL) DESC,
       COALESCE(familiarity,0) ASC, last_shown ASC
     LIMIT $1`,
    [n, ...cats],
  );
}

// SRS 4 档（仿 Anki）：again 不认识 / hard 模糊 / good 想起 / easy 秒会。
// 每档 → 新盒子 + 下次间隔（盒子越高、间隔越长）。UI 据此在按钮上显示「下次什么时候再考」，让用户按熟悉度选时间。
export type Rating = 'again' | 'hard' | 'good' | 'easy';
export function srsOptions(box: number): { rating: Rating; sec: number; newBox: number }[] {
  const b = Math.max(0, Math.min(IVL_LAST, box));
  return [
    { rating: 'again', newBox: 0, sec: IVL_SEC[0] },                                                  // 重来：10 分钟后
    { rating: 'hard', newBox: b, sec: b <= 0 ? 1800 : IVL_SEC[b] },                                     // 模糊：盒子不长，间隔短（box0→30分留在原盒，否则维持当前档）
    { rating: 'good', newBox: Math.min(b + 1, IVL_LAST), sec: IVL_SEC[Math.min(b + 1, IVL_LAST)] },    // 想起：盒子+1
    { rating: 'easy', newBox: Math.min(b + 3, IVL_LAST), sec: IVL_SEC[Math.min(b + 3, IVL_LAST)] },    // 秒会：盒子+3，跳远
  ];
}
export function fmtIvl(sec: number): string {
  if (sec < 3600) return `${Math.round(sec / 60)}分钟`;
  if (sec < 86400) return `${Math.round(sec / 3600)}小时`;
  return `${Math.round(sec / 86400)}天`;
}

// 评分：4 档 + 兼容旧调用（布尔 true/false、旧 know/fuzzy/no）。盒子/间隔走 srsOptions；熟悉度同步（词库上色据此）；last_rating 存 4 档供推送分轨。
export async function reviewCard(id: number, rating: Rating | 'know' | 'fuzzy' | 'no' | boolean): Promise<void> {
  const db = await getDb();
  const now = Math.floor(Date.now() / 1000);
  const r: Rating = rating === true ? 'easy' : rating === false ? 'again'
    : rating === 'know' ? 'easy' : rating === 'fuzzy' ? 'hard' : rating === 'no' ? 'again'
      : rating;
  const row = await db.select<{ box: number; familiarity: number }[]>('SELECT box, COALESCE(familiarity,0) AS familiarity FROM content_bank WHERE id = $1', [id]);
  const curBox = row[0]?.box ?? 0;
  const curFam = row[0]?.familiarity ?? 0;
  const opt = srsOptions(curBox).find((o) => o.rating === r) ?? srsOptions(curBox)[2];
  const dFam = r === 'easy' ? 2 : r === 'good' ? 1 : r === 'hard' ? 0 : -1;
  const fam = Math.max(-3, Math.min(3, curFam + dFam));
  // 评分和归档一次写入：已掌握退出待背/推送，旧专题由前缀保留。
  const result = await db.execute(`UPDATE content_bank SET box = $1, due_at = $2, last_reviewed_at = $3, familiarity = $4, last_rating = $5,
    category = CASE WHEN $5 = 'easy' AND category NOT LIKE 'archived:%' THEN 'archived:' || category
      WHEN $5 <> 'easy' AND last_rating IN ('easy','know') AND category LIKE 'archived:%' THEN substr(category,10) ELSE category END WHERE id = $6`,
    [opt.newBox, now + opt.sec, now, fam, r, id]);
  if (!result.rowsAffected) throw new Error('词卡已不存在，评分未保存');
  clearPushBacklog(); // 用户真接住了一张（推送窗/集中刷/真题条 任一处评分）→ 背压勾销、环境推送开闸
}

// 暂存不是删除：给 category 加内部前缀即可退出所有按专题取卡的推送，原专题和 SRS 记录都保留。
export async function archiveCard(id: number): Promise<void> {
  const db = await getDb();
  await db.execute(
    "UPDATE content_bank SET category = 'archived:' || category WHERE id = $1 AND category NOT LIKE 'archived:%'", [id],
  );
}

export async function restoreCard(id: number): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE content_bank SET
      category = CASE WHEN category LIKE 'archived:%' THEN substr(category,10) ELSE category END,
      box = CASE WHEN last_rating IN ('easy','know') THEN 0 ELSE box END,
      due_at = CASE WHEN last_rating IN ('easy','know') THEN $2 ELSE due_at END,
      familiarity = CASE WHEN last_rating IN ('easy','know') THEN 0 ELSE familiarity END,
      last_rating = CASE WHEN last_rating IN ('easy','know') THEN 'hard' ELSE last_rating END
     WHERE id = $1`, [id, Math.floor(Date.now()/1000)],
  );
}

// 词库删除一张卡（边学边精简）
export async function deleteCard(id: number): Promise<void> {
  const db = await getDb();
  await db.execute('DELETE FROM content_bank WHERE id = $1', [id]);
}

// 7 个高频功能表达置顶（priority=1）：按 content 查重——有则升 priority，无则插入（category n2_grammar）。一次性（localStorage 门）。
const HIFREQ: { c: string; d: string }[] = [
  { c: 'とはいえ', d: '意思：虽说…（但）、话虽如此\n例：春とはいえ、まだ寒い。' },
  { c: 'ようとする', d: '意思：正要…、试图…\n例：出かけようとした時、電話が鳴った。' },
  { c: 'とは限らない', d: '意思：未必…、不一定…\n例：高いものが必ずいいとは限らない。' },
  { c: 'ないわけでもない', d: '意思：也并非不…、还是会…（双重否定的弱肯定）\n例：お酒を飲まないわけでもない。' },
  { c: 'せずに', d: '意思：不…（而）、没…就…（する 的否定て形）\n例：勉強せずに試験を受けた。' },
  { c: 'てまで', d: '意思：甚至不惜…、连…都要\n例：借金してまで車を買いたくない。' },
  { c: 'どころか', d: '意思：别说…就连…、岂止（反而）\n例：漢字どころか、ひらがなも読めない。' },
];
export async function seedHighFreq(): Promise<void> {
  if (localStorage.getItem('anchor:hifreqSeeded') === '1') return;
  const db = await getDb();
  for (const e of HIFREQ) {
    const ex = await db.select<{ id: number }[]>('SELECT id FROM content_bank WHERE content = $1 LIMIT 1', [e.c]);
    if (ex.length) await db.execute('UPDATE content_bank SET priority = 1 WHERE id = $1', [ex[0].id]);
    else await db.execute("INSERT INTO content_bank (category, content, detail, priority) VALUES ('n2_grammar', $1, $2, 1)", [e.c, e.d]);
  }
  localStorage.setItem('anchor:hifreqSeeded', '1');
}

// 待巩固池（讲义/笔记投喂）：把抽出的卡入 content_bank（复用现有 SRS/推送）。按 content 去重，返回新增数。
// category: consolidate_vocab（标假名词）| consolidate_grammar（笔记语法点）；priority: 来源即优先级（默认 1=高）。
export async function addConsolidateCards(
  cards: { category: string; content: string; detail: string; priority?: number }[],
): Promise<number> {
  const db = await getDb();
  let added = 0;
  for (const c of cards) {
    const content = (c.content || '').trim();
    if (!content) continue;
    const ex = await db.select<{ id: number }[]>('SELECT id FROM content_bank WHERE content = $1 LIMIT 1', [content]);
    if (ex.length) continue; // 同词已在池，不重复
    await db.execute(
      'INSERT INTO content_bank (category, content, detail, priority) VALUES ($1, $2, $3, $4)',
      [c.category, content, c.detail || '', c.priority ?? 1],
    );
    added++;
  }
  return added;
}

// ---------- 学习任务派发池（Prompt B）：2026-08-23 整块清掉 ----------
// 【为什么删】派发 lane 早就在 reminders.ts 的 runTick 里停了，同日又停掉了写入端 loadStudySeed，
// 于是 StudyTask / loadStudySeed / pickPendingTask / markStudyTask / addStudyTask / listStudyTasks
// 六个导出全仓零引用——一张只进不出的表，外加每次启动读一遍 study_tasks.json、跑一串 SQL。
// 【留下什么】study_tasks 表和里面的行一律不动（用户的数据）；Rust 侧的 read_study_seed 命令现在没有前端调用者，
// 是否一并退役交给主会话判断，别在这里顺手删 Rust。
// 【要恢复的话】它的设计判断是：pending 先于 skipped、priority 高的先派、最久没派的先派，
// "跳过"不是丢弃而是排到队尾（pending 出完还会再轮到）——这三条是重写时最容易丢的部分。

// ---------- 通知文案池（Prompt C）：外壳引导语变化，0 秒本地抽，学习内容不变 ----------
export async function phrasingCount(context: string): Promise<number> {
  const db = await getDb();
  const r = await db.select<{ n: number }[]>('SELECT COUNT(*) AS n FROM notification_phrasings WHERE context_type = $1', [context]);
  return r[0]?.n ?? 0;
}
export async function insertPhrasings(context: string, texts: string[]): Promise<void> {
  const db = await getDb();
  for (const t of texts) {
    const x = t.trim();
    if (x) await db.execute('INSERT INTO notification_phrasings (context_type, text) VALUES ($1, $2)', [context, x]);
  }
}
// 抽一条引导语：least-used 优先（随机破平），抽中 +1。池空/出错 → fallback（写死模板）。全程本地、0 秒、不等网。
export async function pickPhrasing(context: string, fallback: string): Promise<string> {
  try {
    const db = await getDb();
    const rows = await db.select<{ id: number; text: string }[]>(
      'SELECT id, text FROM notification_phrasings WHERE context_type = $1 ORDER BY used_count ASC, RANDOM() LIMIT 1', [context]);
    if (!rows.length) return fallback;
    await db.execute('UPDATE notification_phrasings SET used_count = used_count + 1 WHERE id = $1', [rows[0].id]);
    return rows[0].text || fallback;
  } catch { return fallback; }
}

// 活动段 / 手机事件已挪去 telemetry.ts（2026-08-27）：它们是被动采集的痕迹，
// 跟卡片复习没关系，当初只是被顺手写在了这一节尾巴上。

// 今天质子推给用户的卡数（真实量）：按 last_shown 落在今天算——slack/知识/造句所有推送都更新 last_shown，不漏。
export async function cardsShownToday(): Promise<number> {
  const db = await getDb();
  const r = await db.select<{ n: number }[]>(
    "SELECT COUNT(*) AS n FROM content_bank WHERE date(last_shown,'-4 hours') = date('now','localtime','-4 hours')",
  );
  return r[0]?.n ?? 0;
}

// 今天用户真正复习（评过分）的卡数：last_reviewed_at 只在 reviewCard（用户主动评分）时写，
// 系统自动推送（bumpCardShown 只动 last_shown）不算——所以这是"用户真复习了几张"，不是"推了几张"。
export async function cardsReviewedToday(): Promise<number> {
  const db = await getDb();
  const r = await db.select<{ n: number }[]>(
    "SELECT COUNT(*) AS n FROM content_bank WHERE last_reviewed_at IS NOT NULL AND date(last_reviewed_at,'unixepoch','localtime','-4 hours') = date('now','localtime','-4 hours')",
  );
  return r[0]?.n ?? 0;
}

// 认识率：已评过的卡里「认识」占比（0-100）——进度页看背卡掌握度
export async function recognitionRate(): Promise<{ rate: number; rated: number }> {
  const db = await getDb();
  const r = await db.select<{ know: number; rated: number }[]>(
    "SELECT SUM(CASE WHEN last_rating IN ('easy','good','know') THEN 1 ELSE 0 END) AS know, SUM(CASE WHEN last_rating IN ('again','hard','good','easy','no','fuzzy','know') THEN 1 ELSE 0 END) AS rated FROM content_bank",
  );
  const know = r[0]?.know ?? 0; const rated = r[0]?.rated ?? 0;
  return { rate: rated ? Math.round((know / rated) * 100) : 0, rated };
}

