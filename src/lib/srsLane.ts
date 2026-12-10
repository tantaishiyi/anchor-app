// SRS 排期的真相源（2026-08-23 从四份抄本里抽出来）。
// 【为什么抽】同一个 Leitner 间隔数组在 compose / ielts / shadow / study 里各抄了一份。
// 抄本之间不会互相报错：改了一处、另外三处照旧，症状是用户在错误的时间见到题——
// 而"错误的时间"在这个 app 里没有任何显示面，它不像崩溃，不会告诉你它坏了。
//
// 【只抽真正同构的部分】四条 lane 长得像，但不是一回事。硬塞进一个抽象比抄四遍更糟：
// 重复看得见，错误的抽象看不见。所以这里只收两样东西——间隔数组、以及"这次答完落到哪一格"。
//   · shadow：评分档是 跟得上/模糊/还跟不上，且有一条铁律「跳过不写库、不记欠账」；
//     它的取句逻辑里压着 08-13 / 08-14 / 08-17 三次回归修复（pushed_at 分层排序、
//     推送与页面两种排序不能共用），依赖 pushed_at/reps/role/exam 这些别家没有的列。
//     它只共用算术，不共用任何一句查询。
//   · study：只有两档（ok / not_enough，**没有"保持"这一档**），间隔也是另一套。
//   · compose / ielts：才是真正逐句对应的一对，到期取题 / 历史 / 重做三处共用。
// 四家的 stats 和 rate 的 UPDATE 列表都不一样（last_rec / last_band / rating / verdict、
// times 与 reps、last_at 与 done_at、各自的截断长度…），那些留在各自文件里。
// 它们不是重复，是四件不同的事长得像。
import { getDb } from './db';

// 句子三档间隔（造句 / 雅思 / 跟读共用）：10 分钟 / 8 小时 / 2 天 / 5 天 / 12 天 / 30 天。
// 写错的立刻回来，写对的越推越远。
// 【订正一句错注释，2026-08-23 核对】原来四个文件都写着"和词库同一套 Leitner 间隔"——四处都错。
// 截至 2026-08-23，词库（content_bank）走的是 db.ts 的 IVL_SEC ＝ 10分/1时/1天/2天/4天/7天/14天，
// 七格、封顶 14 天，跟这里不是一套。照那句话去"对齐词库"会把用户三条 lane 的排期整体改掉，所以错话不往下传。
export const STEP_SENTENCE = [10 * 60, 8 * 3600, 2 * 86400, 5 * 86400, 12 * 86400, 30 * 86400];

// 课表间隔：2 天 / 5 天 / 12 天 / 30 天 / 90 天。
// 【为什么另一套】它就是句子档砍掉 10 分钟 / 8 小时 两个短格、末尾接一个 90 天：
// 一个概念题十分钟后再问一遍毫无意义（用户还记着刚才自己说的话），
// 而讲清楚了的东西要能推到一个学期以外去，30 天封顶不够。
export const STEP_STUDY = [2 * 86400, 5 * 86400, 12 * 86400, 30 * 86400, 90 * 86400];

// 一次作答把用户推向哪：up＝答对，往后推一格（到顶就停在最长间隔）；
// hold＝半对，留在原格（间隔不变，但重新计时）；reset＝没答上来，回 box0 立刻重排。
// 【hold 分支不要加钳制】它刻意直接返回 cur、不做 Math.min：box 列只由这个函数写，
// 现实里不可能越界；加一层"保险"只会改变将来越界数据的落点，等于偷偷改用户的排期。
export type SrsMove = 'up' | 'hold' | 'reset';

export function nextBox(cur: number, move: SrsMove, steps: number[]): number {
  return move === 'up' ? Math.min(cur + 1, steps.length - 1) : move === 'hold' ? cur : 0;
}

// 这一格对应的到期时刻（秒）。四条 lane 一致：**从现在起算**，不是从上次的到期时刻起算——
// 迟了三天才回来复习的题，下一次也从今天开始数，不补罚。
export function dueAfter(box: number, steps: number[]): number {
  return Math.floor(Date.now() / 1000) + steps[box];
}

// ---- compose / ielts 共用的三段查询 ----
// 【为什么只给这两家】下面几句 SQL 依赖 times / last_rating / last_at / due_at 四个列同时存在。
// shadow_lines 用的是 reps / rating，study_items 连计数列都没有——
// 给它们发一个 lane 对象，等于在手边挂两个一调就炸的方法。宁可让它们各留两行。
// 【表名怎么进 SQL】table 由调用方在源码里写死（'compose_items' / 'ielts_items'），
// 从不来自输入，所以直接拼；**参数值一律走占位符**，这条不许破例。
export interface SrsLane<T> {
  steps: number[];
  boxOf(id: number): Promise<number>;
  dueItem(): Promise<T | null>;
  history(only?: 'all' | 'wrong', limit?: number): Promise<T[]>;
  redo(id: number): Promise<void>;
}

export function srsLane<T>(table: string, steps: number[] = STEP_SENTENCE): SrsLane<T> {
  return {
    steps,

    // 读当前格。读不到（表还没建 / 这条没了）一律当 box0，别让一次读失败把排期算成 NaN。
    async boxOf(id: number): Promise<number> {
      const db = await getDb();
      const rows = await db.select<{ box: number }[]>(
        `SELECT box FROM ${table} WHERE id = $1`, [id]).catch(() => []);
      return rows[0]?.box ?? 0;
    },

    // 到期复习优先。times > 0 是在排掉"没做过的"——那是新题，归各家自己那支管
    // （compose 按 level 随机、ielts 要先走完诊断），差别就在那里，所以这里只管到期这一支。
    async dueItem(): Promise<T | null> {
      const db = await getDb();
      const now = Math.floor(Date.now() / 1000);
      const rows = await db.select<T[]>(
        `SELECT * FROM ${table} WHERE times > 0 AND due_at IS NOT NULL AND due_at <= $1
         ORDER BY due_at LIMIT 1`, [now]).catch(() => []);
      return rows[0] ?? null;
    },

    // 历史：练过的题按时间倒序。'wrong' 只看没写对的——复习该从这里开始。
    async history(only: 'all' | 'wrong' = 'all', limit = 100): Promise<T[]> {
      const db = await getDb();
      const w = only === 'wrong' ? ` AND last_rating <> 'ok'` : '';
      return db.select<T[]>(
        `SELECT * FROM ${table} WHERE times > 0${w} ORDER BY last_at DESC LIMIT $1`, [limit]).catch(() => []);
    },

    // 重做某一题：把它的到期时间拨到现在（-1 是为了稳稳落在 <= now 那一侧），下一题就是它。
    async redo(id: number): Promise<void> {
      const db = await getDb();
      await db.execute(`UPDATE ${table} SET due_at = $1 WHERE id = $2`,
        [Math.floor(Date.now() / 1000) - 1, id]).catch(() => {});
    },
  };
}
