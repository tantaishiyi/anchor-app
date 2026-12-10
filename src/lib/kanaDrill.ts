// 全假名／拟声词专项（2026-10-19；方案：形状小课→按意思组看组卡→组内辨析，错过的词所在的组先出）。
// 数据：sidecar/kana_drill.py → kanaDrill.json（真题高频全假名词＋红宝书＋考点词；DeepSeek 归类/分组/写组卡，程序校验；
// 考题句子经过「挖空后只给同组的词让 DeepSeek 盲选、选对」才用，q=true）。
// 每天 GROUPS_PER_DAY 组新的＋到期复习的组；一组＝组卡＋组里每个能考的词一道「场景句选词」。一组的题都对了才记进度。
// 进度 anchor:kaProgress（{组id: [档, 下次日期, 错过几次]}）、当天 anchor:kaDay:<日期>（{new, done, rev}）、小课看过 anchor:kaLesson，都进同步。
import data from '../data/kanaDrill.json';
import { addDays, todayStr } from './date';
import { kvChanged, markTouched } from './mainline';
import { progress as hbProgress, hbWord } from './hongbao';

export type KWord = { w: string; m: string; d: string; ja: string; zh: string; n: number; q: boolean; pat?: string; k?: string };
export type KGroup = { id: string; t: string; cat: string; ws: KWord[] };
export type KStep = { g: string; step: 'card' | 'quiz'; w?: string };
export type KaQ = { g: KGroup; word: KWord; prompt: string; answer: string; options: string[] };
type Prog = Record<string, [number, string, number]>;
type Day = { new: string[]; done: string[]; rev: string[] };

export const KG = (data as unknown as { groups: KGroup[] }).groups;
const byId = new Map(KG.map(g => [g.id, g]));
// 10-26：4 → 7，而且每天都出（lib/special.ts）。
// 11-06：叠词太多容易混淆 → 7 → 2；
// 同天确认这里不全是叠词（是全假名词）后调为 4
//（约 8–10 个词；值得学的 106 组 12/1 前后学完，再接着学其余的）
export const GROUPS_PER_DAY = 4;
const GAP = [1, 2, 4, 7, 15, 30];
const PK = 'anchor:kaProgress', DK = (d: string) => 'anchor:kaDay:' + d, LK = 'anchor:kaLesson';
const get = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const put = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); kvChanged(k); } catch { /* 这次页面里仍有效 */ } };
export const kaProgress = (): Prog => get<Prog>(PK, {});
export const kgroup = (id: string) => byId.get(id);
export const lessonSeen = () => !!get<number>(LK, 0);
export const markLesson = () => put(LK, 1);

// 形状规律（程序判的，见 kana_drill.py 的 shape()）
export const PAT_NOTE: Record<string, string> = {
  ABAB: '重叠：持续、反复的状态', 'AっBり': '一次性、彻底、干脆', 'AんBり': '慢悠悠、松松的、悄悄的', '〜っと': '一下子、瞬间',
};

// 11-06：这里收的是所有写成假名的词（406 个；真正的叠词 ABAB 只有 74 个），
// 大半是真题选项里只出现过 1 次的 → 值得学的先出：真题里出现过 2 次以上，或者是拟声拟态的形状（ABAB／AっBり／〜っと／AんBり），
// 共 106 组 237 个词；其余的排在后面接着学（不丢）
export const worthGroup = (g: KGroup) => g.ws.some(x => x.n >= 2 || !!x.pat);
// 用户在刷词里错过的全假名词所在的组先出（错得多的先），再是值得学的、多词的组，再按真题出现次数
function order(): string[] {
  const wrong = new Map<string, number>();
  for (const [id, [, , n]] of Object.entries(hbProgress())) if (n > 0) { const w = hbWord(id)?.w.split('／')[0]; if (w) wrong.set(w, (wrong.get(w) ?? 0) + n); }
  const score = (g: KGroup) => g.ws.reduce((s, x) => s + (wrong.get(x.w) ?? 0), 0);
  const freq = (g: KGroup) => Math.max(...g.ws.map(x => x.n));
  return [...KG].sort((a, b) => score(b) - score(a) || Number(worthGroup(b)) - Number(worthGroup(a)) || Number(b.ws.length > 1) - Number(a.ws.length > 1) || freq(b) - freq(a)).map(g => g.id);
}

export function kaToday(date = todayStr()): Day {
  const saved = get<Day | null>(DK(date), null);
  // 11-06 改成每天 2 组：今天以前按 7 组排好的单子，没做的撤掉（做过的留着；以前的日子不动）
  if (saved && date === todayStr() && saved.new.length > Math.max(GROUPS_PER_DAY, saved.done.length)) {
    const keep = [...saved.new.filter(id => saved.done.includes(id)), ...saved.new.filter(id => !saved.done.includes(id))].slice(0, Math.max(GROUPS_PER_DAY, saved.done.length));
    const day = { ...saved, new: keep };
    put(DK(date), day);
    return day;
  }
  if (saved) return saved;
  const p = kaProgress();
  const day: Day = { new: order().filter(id => !p[id]).slice(0, GROUPS_PER_DAY), done: [], rev: [] };
  put(DK(date), day);
  return day;
}
export function kaDue(date = todayStr()): string[] {
  const p = kaProgress(), d = kaToday(date);
  return Object.entries(p).filter(([id, [, due]]) => due <= date && byId.has(id) && !d.new.includes(id) && !d.rev.includes(id))
    .sort((a, b) => b[1][2] - a[1][2] || a[1][1].localeCompare(b[1][1])).slice(0, 20).map(([id]) => id);
}
const quizWords = (g: KGroup) => g.ws.filter(x => x.q).map(x => x.w);
// 今天的步骤：新组＝组卡＋每个能考的词一道；复习的组＝只考题（没有能考的词就再看一遍组卡）
// reviewOnly（10-21）：不是轮到它的那天只出到期复习（隔天轮换原来让「明天再来」变成后天）
export function kaSteps(date = todayStr(), reviewOnly = false): KStep[] {
  const d = kaToday(date);
  const steps: KStep[] = [];
  for (const id of reviewOnly ? [] : d.new.filter(id => !d.done.includes(id))) {
    const g = byId.get(id); if (!g) continue;
    steps.push({ g: id, step: 'card' }, ...quizWords(g).map(w => ({ g: id, step: 'quiz' as const, w })));
  }
  for (const id of kaDue(date)) {
    const g = byId.get(id); if (!g) continue;
    const qs = quizWords(g);
    steps.push(...(qs.length ? qs.map(w => ({ g: id, step: 'quiz' as const, w })) : [{ g: id, step: 'card' as const }]));
  }
  return steps;
}

const shuffle = <T,>(a: T[]): T[] => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
export function kaQuestion(gid: string, w: string): KaQ | null {
  const g = byId.get(gid), word = g?.ws.find(x => x.w === w);
  if (!g || !word) return null;
  return { g, word, prompt: word.ja.replace(word.w, '（　　）'), answer: word.w, options: shuffle(g.ws.map(x => x.w)) };
}

// 一组今天的步骤都过了：今天错过就明天再来，没错就升一档
export function kaFinish(gid: string, wrongToday: boolean, date = todayStr()): void {
  const p = kaProgress(), [box = -1, , wrong = 0] = p[gid] || [];
  const nb = wrongToday ? 0 : Math.min(box + 1, GAP.length - 1);
  p[gid] = [nb, addDays(date, wrongToday ? 1 : GAP[nb]), wrong + (wrongToday ? 1 : 0)];
  put(PK, p);
  const d = kaToday(date);
  put(DK(date), d.new.includes(gid) ? { ...d, done: [...new Set([...d.done, gid])] } : { ...d, rev: [...new Set([...d.rev, gid])] });
  markTouched('n2', true, date);
}
export function kaStats(date = todayStr()) {
  const d = kaToday(date);
  return { newDone: d.done.length, newTotal: d.new.length, rev: d.rev.length, revLeft: kaDue(date).length, learned: Object.keys(kaProgress()).length, all: KG.length };
}
