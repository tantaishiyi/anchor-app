import { useEffect, useRef, useState, type ReactNode } from 'react';

// 首页的折叠行：卡片照常渲染在里面，折起来只剩一行。
// 那一行默认读卡片自己的标题（如「授课事务 · 还剩 7 件」），所以件数不用另算；卡片没内容（返回 null）时整行不显示。
// 展开／收起记在本机（anchor:fold:<名字>），下次打开照旧。
export default function Fold({ name, label, children }: { name: string; label?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const key = 'anchor:fold:' + name;
  const [auto, setAuto] = useState('');
  const [empty, setEmpty] = useState(false);
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => { setEmpty(!el.firstElementChild); setAuto(el.querySelector('.phase-kicker, h2')?.textContent?.trim() || ''); };
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, []);
  return <details className="today-fold" hidden={empty} open={open}
    onToggle={e => { const o = (e.currentTarget as HTMLDetailsElement).open; setOpen(o); try { localStorage.setItem(key, o ? '1' : '0'); } catch { /* ignore */ } }}>
    <summary>{label ?? (auto || name)}</summary>
    <div ref={box} className="today-fold-body">{children}</div>
  </details>;
}
