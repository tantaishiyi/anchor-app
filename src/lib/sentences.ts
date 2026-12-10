import { aiComplete, hasAi } from './ai';
import { getDb } from './db';

// 日语造句推送（独立 lane）：AI 预生成日常实用日语例句存本地库，摸鱼窗按 5/天 推送。
// 复用 knowledge_cards 表(topic='日语造句', kind='sentence') + reminders 的 pushContent 通道；
// 与「主题知识推送」分开走（独立每日额度、独立循环复用、独立生成格式），不抢 N2、不进 concept/decision 卡池。

export const SENTENCE_TOPIC = '日语造句';

const POOL_TARGET = 60;                    // 造句池目标量：建到此数后循环复用（间隔强化），不再无限生成
const SENT_BATCH = 20;                     // 每次补多少
const REPLENISH_GAP_MS = 6 * 3_600_000;    // 补货节流
let lastReplenishSent = 0;

const SENTENCE_SYSTEM =
  '你为一个在日本工作/生活的中国人生成日常实用日语造句卡，具体身份与场景见下方用户指令。' +
  '每张卡=一个具体场景下的一句实用日语：自然地道、礼貌得体——按场景与对象选敬体/丁寧/謙譲；对学生/下级用清楚礼貌的です・ます体（老师对学生，不必过度自谦）。可直接照用，覆盖多样场景，不要重复。' +
  '只输出 JSON 数组，每项：{"scene":"场景≤8字(贴合用户身份)","jp":"日语句子","kana":"整句假名读法","zh":"中文意思"}。' +
  '不要 markdown、不要前言、不要解释。';

interface GenSentence { scene?: string; jp?: string; kana?: string; zh?: string }

// 补货：池子不足 POOL_TARGET 时批量生成（启动 + 约每 6h）。无 key/断线/解析失败静默跳过。
export async function replenishSentences(): Promise<void> {
  if (Date.now() - lastReplenishSent < REPLENISH_GAP_MS) return;
  if (!(await hasAi())) return; // 无 key：不动节流，下次再试
  lastReplenishSent = Date.now();
  const db = await getDb();
  const rows = await db.select<{ id: number; prompt: string }[]>(
    "SELECT id, prompt FROM knowledge_topics WHERE name = $1 AND enabled = 1 AND prompt != ''", [SENTENCE_TOPIC],
  );
  if (!rows.length) return; // 主题被禁用 / prompt 被清空
  const topic = rows[0];
  const cnt = await db.select<{ n: number }[]>('SELECT COUNT(*) AS n FROM knowledge_cards WHERE topic_id = $1', [topic.id]);
  if ((cnt[0]?.n ?? 0) >= POOL_TARGET) return; // 池子够了，循环复用即可
  // 45 秒：3000 maxTokens 的批量生成配 12 秒默认超时必然超时（同 knowledge.ts）
  const out = await aiComplete(SENTENCE_SYSTEM, `${topic.prompt}\n\n生成 ${SENT_BATCH} 张。`, 3000, 'sentence', 45_000);
  if (!out) return;
  try {
    const m = out.match(/\[[\s\S]*\]/);
    const arr = JSON.parse(m ? m[0] : out) as GenSentence[];
    if (!Array.isArray(arr)) return;
    for (const s of arr) {
      if (!s || typeof s.jp !== 'string' || !s.jp.trim()) continue;
      const scene = (typeof s.scene === 'string' ? s.scene : '').slice(0, 16);
      const zh = typeof s.zh === 'string' ? s.zh.trim() : '';
      const body = `${s.jp.trim()}${zh ? `\n${zh}` : ''}`;
      const kana = typeof s.kana === 'string' && s.kana.trim() ? s.kana.trim() : null;
      await db.execute(
        "INSERT INTO knowledge_cards (topic_id, kind, title, body, extra) VALUES ($1, 'sentence', $2, $3, $4)",
        [topic.id, scene, body, kana],
      );
    }
  } catch { /* 解析失败：跳过，已有池子继续推 */ }
}


export interface PickedSentence { scene: string; body: string; kana: string | null }

// 取下一句：未推过的优先，其余按最久没推循环复用（间隔强化）。推后更新 pushed_at。
export async function pickNextSentence(): Promise<PickedSentence | null> {
  const db = await getDb();
  const rows = await db.select<{ id: number; title: string; body: string; extra: string | null }[]>(
    `SELECT c.id, c.title, c.body, c.extra
       FROM knowledge_cards c JOIN knowledge_topics t ON c.topic_id = t.id
      WHERE t.name = $1 AND t.enabled = 1 AND c.status != 'dismissed'
      ORDER BY (c.pushed_at IS NULL) DESC, c.pushed_at ASC, c.id ASC
      LIMIT 1`,
    [SENTENCE_TOPIC],
  );
  if (!rows.length) return null;
  const c = rows[0];
  await db.execute("UPDATE knowledge_cards SET pushed_at = datetime('now','localtime') WHERE id = $1", [c.id]);
  return { scene: c.title, body: c.body, kana: c.extra };
}
