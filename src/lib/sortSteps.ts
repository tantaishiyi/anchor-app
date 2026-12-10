// 並べ替え（問題8）解题步骤（2026-10-10）。
// 数据 src/data/sortSteps.json 由 sidecar/sort_steps.py 生成：AI 按四步讲，每条都拿已知正确顺序机检过
// （句尾那个必须真是最后一个、句首那个必须真是第一个、搭配必须真的相邻；做题前的提示不许露出选项原文）。
// 覆盖：语法辨析排序题（id＝gq#<k>#s）＋真题 問題8（id＝<exam>#8-<no>）。没有的题返回 null。
import data from '../data/sortSteps.json';

export type SortClue = { look: string; need: string; opt: string };   // look：看哪里；need：所以要放什么样的词；opt：就是哪个选项
export type SortPair = { a: string; b: string; why: string };          // a 后面必须紧接 b
export type SortSteps = { end: SortClue | null; start: SortClue | null; pairs: SortPair[] };

const STEPS = data as Record<string, SortSteps>;
export const sortSteps = (id: string): SortSteps | null => STEPS[id] ?? null;

// 通用方法（四步）：每道排序题都这么下手
export const SORT_METHOD = [
  '① 先看最后一个空后面：「。」前面放能结束句子的词（动词・だ・です）；助词前面放名词；「の」「こと」之类前面放修饰它的。',
  '② 再看第一个空前面：「を」后面接动词（或修饰动词的副词）；名词后面先找助词；修饰语后面接被修饰的名词。',
  '③ 找必须挨着的两个：修饰语→名词、副词→动词、「〜と」→言う/書く、固定语法的前后两半、「〜に」→着く/入る。',
  '④ 排出整句读一遍，通顺了再找 ★——别一上来就盯着 ★。',
];

// 做题前的提示：一条一条给，不直接说答案（句尾、句首只说要什么样的词；最后才给必须挨着的搭配）
export function sortHints(id: string): string[] {
  const s = sortSteps(id);
  if (!s) return [];
  return [
    s.end && `${s.end.look} → ${s.end.need}`,
    s.start && `${s.start.look} → ${s.start.need}`,
    ...s.pairs.map(p => `有两个必须挨着：「${p.a}」后面紧接「${p.b}」（${p.why}）`),
  ].filter((x): x is string => !!x);
}

// 答完以后的讲解：按四步走一遍，每步落到具体选项；第④步由调用方用整句（PaperQ.order）＋★ 位置补上
export function sortWalkthrough(id: string): string[] {
  const s = sortSteps(id);
  if (!s) return [];
  return [
    s.end && `① ${s.end.look} → ${s.end.need} → 最后一个＝「${s.end.opt}」`,
    s.start && `② ${s.start.look} → ${s.start.need} → 第一个＝「${s.start.opt}」`,
    ...s.pairs.map(p => `③ 「${p.a}」→「${p.b}」必须挨着：${p.why}`),
  ].filter((x): x is string => !!x);
}
