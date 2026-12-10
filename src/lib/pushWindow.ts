// 事务单推送的时间窗（2026-10-21 扫描）：
// 原来带时间的条目只在到点前 5 分钟到过点 10 分钟推，正好落在上课、全屏里就被拦下、不补发，也不进早上汇总 → 无声消失；
// 截止提醒只在截止前 2 小时推，晚上截止的（23:59、00:00）落在 19:30 收工后，永远推不出来。
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));

// 带时间的：到点前 5 分钟起推；被拦下就一直补到 3 小时后（推出去才算，推出去一次就不再推）
export const atWindow = (hm: string): [number, number] => { const s = toMin(hm); return [s - 5, s + 180]; };
// 截止的：截止前 2 小时；晚上截止的（19:00 及以后，00:00 当成当天 24:00）提前到白天 17:00–19:30
export function dueWindow(hm: string): [number, number] {
  let s = toMin(hm);
  if (s === 0) s = 24 * 60;
  return s >= 19 * 60 ? [17 * 60, 19 * 60 + 30] : [s - 120, s];
}
export const inWindow = (m: number, [a, b]: [number, number]) => m >= a && m < b;
// 截止提醒在哪一天推：00:00 截止＝前一天 24:00，前一天推（10-25 扫描：原来只在截止日期那天检查，
// 「2026-11-05 00:00」订阅续费的提醒要到 11-05 17:00 才推，已经扣费 17 小时了）
export function dueDay(due: string): string {
  const d = due.slice(0, 10);
  if (due.slice(11) !== '00:00') return d;
  const x = new Date(d + 'T00:00:00'); x.setDate(x.getDate() - 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export const dueText = (due: string) => due.slice(11) === '00:00' ? '今晚 24:00（明天 00:00）截止' : `${due.slice(11)} 截止`;
