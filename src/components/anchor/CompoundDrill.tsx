import { useMemo, useState } from 'react';
import { breakdown, cvFinish, cvGroup, cvQuestion, cvStats, cvSteps, partCore, partTitle, type CStep, type CvQ } from '../../lib/compoundDrill';
import { JapaneseSpeechButton } from '../JapaneseSpeech';
import { sayAfter, useSayReady } from '../../lib/sayLine';
import { toCore } from '../../lib/drillScroll';

// 专项：复合动词（10-22）。一家一张卡（后项／前项的核心意思＋每个词「前项＋后项→整体」）→ 每个词一道题（挖空／意思／真题原题）。
// 错了：看这个词的小卡，过几题再考；一个词今天的题都对了才记进度。逻辑和数据见 lib/compoundDrill.ts。
type Item = CStep & { salt: number };

function WordLine({ w }: { w: CvQ['k'] }) {
  const { pre, second } = breakdown(w);
  return <div className="kd-read cv-w">
    <span className="kd-words" lang="ja"><span className="kd-w"><b>{w.w}</b><span className="hb-dim">（{w.r}）</span><JapaneseSpeechButton text={w.w} /></span></span>
    <p className="kd-why"><span lang="ja">{pre}</span>＝<span lang="ja">{w.f}</span>（{w.fm}）＋<span lang="ja">{second}</span> → <b>{w.m}</b>
      <br /><span lang="ja">{w.ja}</span><span className="hb-dim">　{w.zh}</span>
      {w.pq.length > 0 && <><br /><span className="tag warn">真题考过</span> {w.pq.map(p => `${p.exam} 問題${p.m}`).join('、')}</>}</p>
  </div>;
}

export default function CompoundDrill({ other, reviewOnly = false, onChange }: { other?: string; reviewOnly?: boolean; onChange?: () => void }) {
  const [queue, setQueue] = useState<Item[]>(() => cvSteps(undefined, reviewOnly).map(s => ({ ...s, salt: 0 })));
  const [wrong, setWrong] = useState<Record<string, true>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [st, setSt] = useState(cvStats());
  const it = queue[0];
  const q = useMemo(() => it && it.step === 'quiz' ? cvQuestion(it.w, it.kind) : null, [it]);
  const say = q ? `${q.k.r}。${q.k.ja}` : '';   // 11-08：答完读词、再读例句（lib/sayLine.ts）
  useSayReady(say);

  const advance = () => {
    if (!it) return;
    let rest = queue.slice(1);
    const w = { ...wrong };
    if (it.step === 'quiz' && q) {
      if (picked !== q.answer) {   // 错了换一种题再考
        w[it.w] = true;
        rest = [...rest, { ...it, kind: it.kind === 'cloze' ? 'mean' : it.kind === 'mean' ? (q.k.q ? 'cloze' : 'mean') : 'mean', salt: it.salt + 1 }];
      }
      if (!rest.some(x => x.step === 'quiz' && x.w === it.w)) { cvFinish(it.w, !!w[it.w]); setSt(cvStats()); onChange?.(); }
    }
    setWrong(w); setQueue(rest); setPicked(null);
    toCore();
  };

  const head = <p className="phase-kicker" title={`已练 ${st.learned}/${st.all} 个${other ? `；明天换${other}` : ''}`}>
    复合动词{reviewOnly ? ' · 复习' : ` · 今天 ${st.newDone}/${st.newTotal}`}{st.revLeft ? ` · 复习还有 ${st.revLeft}` : ''}</p>;
  if (!st.all) return null;
  if (!it) return <section className="phase-panel kd-panel">{head}
    <h2 style={{ margin: '4px 0' }}>{st.newTotal ? `今天的 ${st.newTotal} 个词都过了 ✓` : '全部练过了 ✓'}</h2></section>;

  if (it.step === 'card') {
    const g = cvGroup(it.g)!, p = g.parts[it.part];
    return <section className="phase-panel kd-panel">{head}
      <p className="quiz-q" style={{ fontSize: 30, margin: '6px 0 4px' }}>{partTitle(p)}</p>
      <p className="hb-line" style={{ fontSize: 16 }}>{partCore(p)}</p>
      <p className="phase-hint" style={{ margin: '4px 0 0' }}>每个词：前项是什么动作 ＋ 后项的意思 → 合起来。出声读一遍例句。</p>
      {p.ws.map(x => <WordLine key={x.w} w={x} />)}
      <div className="phase-actions drill-next"><button className="phase-primary" onClick={advance}>看完了，开始考</button></div>
      <p className="phase-hint" style={{ fontSize: 11 }}>后项核心意思参考：姫野昌子『複合動詞の構造と意味用法』（ひつじ書房，1999）；例句由 DeepSeek 写、程序核对过；挖空题经过盲做验证。</p>
    </section>;
  }
  if (!q) return <section className="phase-panel kd-panel">{head}<p className="phase-hint">这一题出不来（词条缺了）。</p>
    <div className="phase-actions"><button className="phase-primary" onClick={advance}>下一个</button></div></section>;
  const long = q.options.some(o => o.length > 14);
  const label = q.kind === 'paper' ? `真题原题 · ${q.paper!.exam} 問題${q.paper!.m} 第 ${q.paper!.no} 题` : q.kind === 'cloze' ? '选词填空（問題4 文脈規定）' : '这个词是什么意思';
  return <section className="phase-panel kd-panel">{head}
    <p className="phase-kicker" style={{ marginTop: 6 }}>{label}</p>
    <p className="quiz-q" lang="ja" style={q.kind === 'mean' ? { fontSize: 40, margin: '10px 0 18px' } : undefined}>
      {q.prompt.split(/(【[^】]*】)/).map((s, i) => s.startsWith('【') ? <u key={i}>{s.slice(1, -1)}</u> : s)}</p>
    <div style={{ display: 'grid', gridTemplateColumns: long ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
      {q.options.map((o, i) => {
        const isAns = o === q.answer, chosen = o === picked;
        const state = (chosen ? ' chosen' : '') + (!picked ? '' : isAns ? ' right' : chosen ? ' wrong' : ' dim');
        return <button key={o} lang={q.kind === 'mean' ? 'zh-CN' : 'ja'} className={'quiz-opt' + state} disabled={!!picked} onClick={() => { setPicked(o); sayAfter(say); }} style={{ fontSize: long ? 17 : 20 }}>
          <span className="mk">{i + 1}</span><span>{o}</span></button>;
      })}
    </div>
    {picked && <>
      <p className="quiz-verdict">{picked === q.answer ? <><b>○</b>正解</> : <><b>×</b>不正解 · 正确是「<span lang="ja">{q.answer}</span>」<span className="hb-again">过几题再考一次</span></>}</p>
      <WordLine w={q.k} />
      <div className="phase-actions drill-next"><button className="phase-primary" onClick={advance}>下一个</button></div>
    </>}
  </section>;
}
