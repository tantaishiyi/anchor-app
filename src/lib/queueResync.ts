// 问题（2026-11-08）：手机作答已同步回电脑并回放，当天记录也对，但刷词页只在打开那一刻排一次队，之后同步进来的不重排。

// 收到同步（anchor:kv）时用这里把正在做的队列和重算的队列对一下：
//   ①顺序照旧（不重新洗牌、不换掉眼前这题）②另一边已经做掉的拿掉 ③另一边新加的（加餐）接在后面
//   ④本页答错插回去的词重算里没有（今天已复习过），照样留着 ⑤眼前这题答完正看解析的，留着
export function resyncQueue(queue: string[], fresh: string[], keep: ReadonlySet<string>, holdHead: boolean): string[] {
  const want = new Set(fresh);
  const kept = queue.filter((id, i) => want.has(id) || keep.has(id) || (i === 0 && holdHead));
  const have = new Set(kept);
  return [...kept, ...fresh.filter(id => !have.has(id))];
}
export const sameQueue = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
