// 专注时走神拉回（2026-10-14）。

// 判据：番茄钟在「专注中」＋电脑 8 分钟没有键鼠＋手机 8 分钟没有做题事件同步过来 → 屏幕中间弹窗叫回来；
// 还没回来每 5 分钟再叫一次，最多 4 次。用户在纸上写／看视频时电脑和手机都没动静：专注页点「我在纸上学」，30 分钟内不查。
const PHONE = 'anchor:phoneLastAt', NAG = 'anchor:guardNag', NAGN = 'anchor:guardNagN', OFFLINE = 'anchor:guardOffline', GOAL = 'anchor:focusGoal';
export const IDLE_MS = 8 * 60_000, AGAIN_MS = 5 * 60_000, MAX_NAG = 4, OFFLINE_MS = 30 * 60_000;

const num = (k: string) => { try { return Number(localStorage.getItem(k) || 0); } catch { return 0; } };
const put = (k: string, v: number | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, String(v)); } catch { /* ignore */ } };

// 手机做题事件回放时记最新一条的时间（mobileReplay 调）
export function notePhone(t: number): void { if (t > num(PHONE)) put(PHONE, t); }
export const phoneAgoMs = (now: number) => { const t = num(PHONE); return t ? now - t : Infinity; };
// 「我在纸上学／看视频」：30 分钟内不查
export function guardOffline(now: number): void { put(OFFLINE, now + OFFLINE_MS); put(NAG, null); put(NAGN, null); }
export const offlineUntil = () => num(OFFLINE);

export type GuardMsg = { title: string; body: string };
// 每个心跳调一次。working＝番茄钟正在「专注中」；pcIdle＝电脑多久没键鼠
export function guardTick(now: number, working: boolean, pcIdle: number): GuardMsg | null {
  const away = working && now >= num(OFFLINE) && pcIdle >= IDLE_MS && phoneAgoMs(now) >= IDLE_MS;
  if (!away) { put(NAG, null); put(NAGN, null); return null; }   // 回来了（或不在专注）：下次重新计
  const n = num(NAGN);
  if (n >= MAX_NAG || now - num(NAG) < AGAIN_MS) return null;
  put(NAG, now); put(NAGN, n + 1);
  const mins = Math.round(Math.min(pcIdle, phoneAgoMs(now)) / 60_000);
  let goal = ''; try { goal = (localStorage.getItem(GOAL) || '').trim(); } catch { /* 没写目标 */ }
  const task = goal ? `这一段说好要做「${goal}」。` : '';
  return n === 0
    ? { title: '专注 · 还在吗', body: `电脑和手机都 ${mins} 分钟没动静了。${task}回来做 1 题就行。在纸上写或看视频的话，去专注页点「我在纸上学」。` }
    : { title: '专注 · 回来吧', body: `已经 ${mins} 分钟了。${task}不想做就点「现在休息」，给休息一个结束时间，别让它一直拖。` };
}
