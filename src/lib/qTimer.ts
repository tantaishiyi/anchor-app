// 做题倒计时（2026-10-14）：每种题给倒计时，读解按篇。
// 限时按 N2「言語知識・読解」105 分钟倒推：下面全卷约 87 分钟，留 18 分钟检查和涂卡。N3 的题型已映射成同一套 mondai 号，照用。
// 节奏三档：学习（×1.5，现在先把题做对）／考试（×1）／冲刺（×0.85，考前练压力）。超时不锁题，只变红、接着计。
// 用时记进 anchor:qTime（按題型累计），做完一组给「超时几题／平均用时」，以后看节奏有没有提上来。
import { kvChanged } from './mainline';

// 秒：1–9 是每题；10–14 读解是每篇
export const LIMIT: Record<number, number> = {
  1: 20, 2: 20, 3: 20, 4: 30, 5: 30, 6: 60,   // 文字語彙：读音/写法/构词 20 秒，选词/近义 30 秒，用法 1 分钟
  7: 40, 8: 60, 9: 60,                        // 文法：形式 40 秒，排序 1 分钟，文章の文法每题 1 分钟
  10: 150, 11: 360, 12: 360, 13: 600, 14: 360, // 读解：短文 2.5 分，中文 6 分，统合 6 分，长文 10 分，信息检索 6 分
};
export type Pace = 'learn' | 'exam' | 'rush';
export const PACE: Record<Pace, [string, number]> = { learn: ['学习', 1.5], exam: ['考试', 1], rush: ['冲刺', 0.85] };
const PK = 'anchor:qPace', TK = 'anchor:qTime';
export function pace(): Pace { try { const p = localStorage.getItem(PK); return p === 'exam' || p === 'rush' ? p : 'learn'; } catch { return 'learn'; } }
export function setPace(p: Pace): void { try { localStorage.setItem(PK, p); kvChanged(PK); } catch { /* ignore */ } }
export const limitOf = (mondai: number, p: Pace = pace()) => Math.round((LIMIT[mondai] ?? 60) * PACE[p][1]);

// 題型 → [做了几题, 总用时秒, 超时几题]（按「考试」档的限时算超时，不同档之间可比）
type Stat = Record<string, [number, number, number]>;
export function logTime(mondai: number, sec: number): void {
  try {
    const s: Stat = JSON.parse(localStorage.getItem(TK) || '{}'), [n = 0, t = 0, o = 0] = s[mondai] || [];
    s[mondai] = [n + 1, t + sec, o + (sec > (LIMIT[mondai] ?? 60) ? 1 : 0)];
    localStorage.setItem(TK, JSON.stringify(s)); kvChanged(TK);
  } catch { /* 记不上不影响做题 */ }
}
export const fmt = (s: number) => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} 秒`;
