import { Fragment, useMemo, useState } from 'react';
import { INTRO, INTRO_KEY, LAYER, RULE, kanjiWhy } from '../../lib/kanjiWhy';
import { PER_DAY, kdFinish, kdQuestion, kdStats, kdSteps, readLabel, type KChar, type Step } from '../../lib/kanjiDrill';
import { JapaneseSpeechButton } from '../JapaneseSpeech';
import { sayAfter, useSayReady } from '../../lib/sayLine';
import { nextStep } from '../../lib/drillScroll';

// 一字多读（刷词做完后每天另加 5 个字、约 5 分钟）。逻辑和数据见 lib/kanjiDrill.ts。
// 新字：字卡 → 选读音 → 找不同；到期的字每个一道。错的插回队尾再来，一个字今天的步骤都过了才记进度。
type Item = { c: string; step: Step; salt: number };

// 每种读法下面一行「为什么」：音读＝哪一层（吴音／汉音）、旧写法、和中文音的对应规则；训读＝日语原有的词
function Why({ c, r }: { c: string; r: KChar['reads'][number] }) {
  const w = kanjiWhy(c);
  if (!w) return null;
  if (r.k === 'kun') {
    const x = w.kun[r.r];
    return x ? <p className="kd-why">日语原有的词「<b lang="ja">{x.w}</b>」，借「{c}」的意思来写{x.alt.length ? <>；同一个词也写成 <b lang="ja">{x.alt.join('・')}</b></> : ''}</p> : null;
  }
  const x = w.on[r.r];
  if (!x) return null;
  const head = [x.lay.map(l => LAYER[l]).join('・'), x.old && `旧写法 ${x.old}`, w.py && `普通话 ${w.py}`, w.yue && x.rules.some(([id]) => /^r[ktp]$/.test(id)) && `粤语 ${w.yue}`].filter(Boolean);
  return <p className="kd-why">
    {head.length > 0 && <>{head.join(' · ')}<br /></>}
    {x.rules.map(([id, ex]) => <span key={id}>{RULE[id]}{ex.length ? <span className="hb-dim" lang="ja">（{ex.map(([c2, r2]) => c2 + ' ' + r2).join('、')}）</span> : ''}<br /></span>)}
  </p>;
}

// 两个音读分属吴音、汉音时，先一句话说清是两个年代借来的（生：しょう 吴音、せい 汉音）
function Layers({ k }: { k: KChar }) {
  const w = kanjiWhy(k.c);
  const ons = k.reads.filter(r => r.k === 'on').map(r => [r.r, w?.on[r.r]?.lay ?? []] as const);
  const go = ons.find(([, l]) => l.includes('go') && !l.includes('kan')), kan = ons.find(([, l]) => l.includes('kan') && !l.includes('go'));
  if (!go || !kan) return null;
  return <p className="kd-why" style={{ margin: '0 0 6px' }}><b lang="ja">{go[0]}</b> 和 <b lang="ja">{kan[0]}</b> 是两个年代借来的音：{go[0]} 是更早的吴音（5–6 世纪），{kan[0]} 是唐代长安的汉音（7–9 世纪）。</p>;
}

function Card({ k, onDone }: { k: KChar; onDone: () => void }) {
  const [seen] = useState(() => { try { const s = !!localStorage.getItem(INTRO_KEY); localStorage.setItem(INTRO_KEY, '1'); return s; } catch { return true; } });
  return <>
    <p className="quiz-q" lang="ja" style={{ fontSize: 56, margin: '6px 0 12px' }}>{k.c}</p>
    <details className="kd-intro" open={!seen}><summary>为什么一个字有好几种读法（第一次看一遍，3 分钟）</summary>
      <dl>{INTRO.map(([t, d]) => <Fragment key={t}><dt>{t}</dt><dd>{d}</dd></Fragment>)}</dl></details>
    <p className="phase-hint" style={{ marginTop: 0 }}>这个字有 {k.reads.length} 种读法（真题里出现 {k.n} 次）。每种读法看一两个词，出声读一遍；下面的小字是它为什么这么读。</p>
    <Layers k={k} />
    {k.reads.map(r => <div key={r.k + r.r} className="kd-read">
      <span className={'tag' + (r.k === 'kun' ? ' mute' : '')}>{readLabel(r)}</span>
      <span className="kd-words" lang="ja">{r.ws.slice(0, 3).map(w => <span key={w[0]} className="kd-w">
        {w[0]}<span className="hb-dim">（{w[1]}）</span><JapaneseSpeechButton text={w[0]} /></span>)}</span>
      <Why c={k.c} r={r} />
    </div>)}
    <div className="phase-actions drill-next"><button className="phase-primary" onClick={onDone}>看完了，开始考</button></div>
    {/* KANJIDIC2、维基词典是 CC BY-SA 4.0，要注明出处 */}
    <p className="phase-hint" style={{ fontSize: 11 }}>读法来源：KANJIDIC2（EDRDG，CC BY-SA 4.0）；吴音・汉音・旧写法：Wiktionary（CC BY-SA）；拼音・粤语：Unicode Unihan；例词来自真题和红宝书。</p>
  </>;
}

// onChange：做完一个字告诉外面（刷词页顶上的进度，10-21）
export default function KanjiDrill({ onChange }: { onChange?: () => void } = {}) {
  const [queue, setQueue] = useState<Item[]>(() => kdSteps().map(s => ({ ...s, salt: 0 })));
  const [wrong, setWrong] = useState<Record<string, true>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [st, setSt] = useState(kdStats());
  const it = queue[0];
  const q = useMemo(() => it ? kdQuestion(it.c, it.step, it.salt) : null, [it]);
  useSayReady(q?.say);   // 11-08：答完自动读假名读音（lib/sayLine.ts）

  const advance = (ok: boolean) => {
    if (!it) return;
    let rest = queue.slice(1);
    const w = { ...wrong };
    if (!ok) { w[it.c] = true; rest = [...rest, { ...it, salt: it.salt + 1 }]; }   // 错了换一个例词，插回队尾
    else if (!rest.some(x => x.c === it.c)) { kdFinish(it.c, !!w[it.c]); setSt(kdStats()); onChange?.(); }
    setWrong(w); setQueue(rest); setPicked(null);
    nextStep();   // 11-08／11-09：停掉上一题的声音；手机上下一题滚到屏幕最上面
  };

  if (!st.all) return null;
  if (!q) return <section className="phase-panel kd-panel">
    <p className="phase-kicker">一字多读 · 已练 {st.learned}/{st.all} 字</p>
    <h2 style={{ margin: '4px 0' }}>{st.newTotal ? `今天的 ${st.newTotal} 个字都过了 ✓` : '一字多读全部练过了 ✓'}</h2>
    {st.rev > 0 && <p className="phase-hint">复习了 {st.rev} 个字。</p>}
  </section>;

  return <section className="phase-panel kd-panel">
    <p className="phase-kicker">一字多读 · 今天新字 {st.newDone}/{st.newTotal || PER_DAY}{st.revLeft ? ` · 复习还有 ${st.revLeft} 个` : ''}</p>
    {q.step === 'card' ? <Card k={q.c} onDone={() => advance(true)} /> : <>
      <p className="quiz-q" lang="ja">{q.word ? <>「{[...q.word].map((ch, i) => ch === q.c.c ? <b key={i} className="kd-hit">{ch}</b> : ch)}」里的「{q.c.c}」读什么？</> : q.prompt}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {q.options.map((o, i) => {
          const isAns = o === q.answer, chosen = o === picked;
          const state = (chosen ? ' chosen' : '') + (!picked ? '' : isAns ? ' right' : chosen ? ' wrong' : ' dim');
          return <button key={o} lang="ja" className={'quiz-opt' + state} disabled={!!picked} onClick={() => { setPicked(o); sayAfter(q.say); }} style={{ fontSize: 21 }}>
            <span className="mk">{i + 1}</span><span>{o}</span></button>;
        })}
      </div>
      {picked && <>
        <p className="quiz-verdict">{picked === q.answer ? <><b>○</b>正解</> : <><b>×</b>不正解 · 正确是「<span lang="ja">{q.answer}</span>」<span className="hb-again">过几题再考一次</span></>}</p>
        <p className="hb-line" lang="ja">{q.why}</p>
        <div className="phase-actions drill-next"><button className="phase-primary" onClick={() => advance(picked === q.answer)}>下一个</button></div>
      </>}
    </>}
  </section>;
}
