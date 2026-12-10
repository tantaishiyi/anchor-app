import { useMemo, useState } from 'react';
import { GROUPS_PER_DAY, PAT_NOTE, kaFinish, kaQuestion, kaStats, kaSteps, kgroup, lessonSeen, markLesson, type KGroup, type KStep } from '../../lib/kanaDrill';
import { JapaneseSpeechButton } from '../JapaneseSpeech';
import { sayAfter, useSayReady } from '../../lib/sayLine';
import { nextStep } from '../../lib/drillScroll';

// 专项：全假名／拟声词（10-19）。第一次先上 3 分钟形状小课；之后每天 4 个意思组：组卡 → 组内辨析（场景句选词，选项都是同组的词）。
type Item = KStep & { salt: number };

function Lesson({ onDone }: { onDone: () => void }) {
  const rows: [string, string, string][] = [
    ['ABAB', PAT_NOTE.ABAB, 'ころころ（滚个不停）・くよくよ（老想不开）・じめじめ（一直潮）'],
    ['AっBり', PAT_NOTE['AっBり'], 'がっかり（一下泄了气）・すっきり（一下清爽）・ぐっすり（睡得沉）・ぴったり（正好）'],
    ['AんBり', PAT_NOTE['AんBり'], 'のんびり（悠闲）・ぼんやり（发呆、模糊）'],
    ['〜っと', PAT_NOTE['〜っと'], 'ほっと（松一口气）・そっと（轻轻地）・ずっと（一直）'],
  ];
  return <>
    <h2 style={{ margin: '4px 0 6px' }}>先看形状，再记意思</h2>
    <p className="phase-hint" style={{ marginTop: 0 }}>拟声拟态词的形状大多带着意思。看到一个不认识的词，先认形状，至少能猜个方向；也有例外（うんざり 是 AんBり，却是「厌烦」），所以最后还是要记词本身。</p>
    {rows.map(([p, note, ex]) => <div key={p} className="kd-read"><span className="tag">{p}</span>
      <span style={{ flex: 1 }}><b>{note}</b><br /><span lang="ja" className="hb-dim">{ex}</span></span></div>)}
    <div className="kd-read"><span className="tag mute">清 / 浊</span>
      <span style={{ flex: 1 }}><b>清音轻、小、干净；浊音重、大、不舒服</b><br />
        <span lang="ja" className="hb-dim">ころころ（小东西滚）↔ ごろごろ（大东西滚、闲躺着）・きらきら（好看地闪）↔ ぎらぎら（刺眼）・さらさら（干爽）↔ ざらざら（粗糙）</span></span></div>
    <div className="kd-read"><span className="tag mute">普通假名词</span>
      <span style={{ flex: 1 }}><b>不是拟声词、只是平时写假名的词：配上汉字写法当钩子</b><br />
        <span lang="ja" className="hb-dim">ゆずる＝譲る（让）・こしらえる＝拵える（做出来）・いびき＝鼾</span></span></div>
    <div className="phase-actions"><button className="phase-primary" onClick={onDone}>记住了，开始练</button></div>
  </>;
}

function Card({ g, onDone }: { g: KGroup; onDone: () => void }) {
  return <>
    <h2 style={{ margin: '4px 0 2px' }}>{g.t}</h2>
    <p className="phase-hint" style={{ marginTop: 0 }}>{g.ws.length > 1 ? `这 ${g.ws.length} 个容易混，看区别点，读一遍例句。` : '读一遍例句，记住它用在什么场景。'}</p>
    {g.ws.map(x => <div key={x.w} className="ka-word">
      <p className="ka-head"><b lang="ja" className="ka-w">{x.w}</b>{x.k && <span lang="ja" className="tag mute">{x.k}</span>}
        {/* 只标形状：规律是「大多数」，うんざり 也是 AんBり 却不是「慢悠悠」，写上意思会误导 */}
        {x.pat && <span className="tag" title={`这个形状大多是：${PAT_NOTE[x.pat]}`}>{x.pat}</span>}<span className="ka-m">{x.m}</span></p>
      <p className="hb-line">{x.d}</p>
      <p className="hb-line" lang="ja">{x.ja} <JapaneseSpeechButton text={x.ja} /><br /><span className="hb-dim">{x.zh}</span></p>
    </div>)}
    <div className="phase-actions drill-next"><button className="phase-primary" onClick={onDone}>看完了</button></div>
  </>;
}

// reviewOnly：不是轮到它的那天只出到期复习；onChange：做完一组告诉外面（刷词页顶上的进度）
export default function KanaDrill({ other, reviewOnly = false, onChange }: { other?: string; reviewOnly?: boolean; onChange?: () => void } = {}) {
  const [lesson, setLesson] = useState(!lessonSeen() && !reviewOnly);
  const [queue, setQueue] = useState<Item[]>(() => kaSteps(undefined, reviewOnly).map(s => ({ ...s, salt: 0 })));
  const [wrong, setWrong] = useState<Record<string, true>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [st, setSt] = useState(kaStats());
  const it = queue[0];
  const q = useMemo(() => it?.step === 'quiz' && it.w ? kaQuestion(it.g, it.w) : null, [it]);
  const g = it ? kgroup(it.g) : undefined;
  useSayReady(q?.word.ja);   // 11-08：答完读一遍这个场景句（lib/sayLine.ts）

  const advance = (ok: boolean) => {
    if (!it) return;
    let rest = queue.slice(1);
    const w = { ...wrong };
    if (!ok) { w[it.g] = true; rest = [...rest, { ...it, salt: it.salt + 1 }]; }
    else if (!rest.some(x => x.g === it.g)) { kaFinish(it.g, !!w[it.g]); setSt(kaStats()); onChange?.(); }
    setWrong(w); setQueue(rest); setPicked(null);
    nextStep();   // 11-08／11-09：停掉上一题的声音；手机上下一题滚到屏幕最上面
  };

  if (!st.all) return null;
  // 10-21：标题行只留名称和今天进度，其余放悬停提示（手机上原来折成三行）
  const head = <p className="phase-kicker" title={`已练 ${st.learned}/${st.all} 组${other ? `；明天换${other}` : ''}`}>
    全假名／拟声词{reviewOnly ? ' · 复习' : ` · 今天 ${st.newDone}/${st.newTotal || GROUPS_PER_DAY} 组`}{st.revLeft ? ` · 复习还有 ${st.revLeft} 组` : ''}</p>;
  if (lesson) return <section className="phase-panel kd-panel">{head}<Lesson onDone={() => { markLesson(); setLesson(false); }} /></section>;
  if (!it || !g) return <section className="phase-panel kd-panel">{head}
    <h2 style={{ margin: '4px 0' }}>{st.newTotal ? `今天的 ${st.newTotal} 组都过了 ✓` : '全部练过了 ✓'}</h2></section>;

  return <section className="phase-panel kd-panel">{head}
    {it.step === 'card' || !q ? <Card g={g} onDone={() => advance(true)} /> : <>
      <p className="phase-kicker" style={{ marginTop: 6 }}><span className="tag">{g.t}</span> 选最合适填进（　）的词</p>
      <p className="quiz-q" lang="ja">{q.prompt}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {q.options.map((o, i) => {
          const isAns = o === q.answer, chosen = o === picked;
          const state = (chosen ? ' chosen' : '') + (!picked ? '' : isAns ? ' right' : chosen ? ' wrong' : ' dim');
          return <button key={o} lang="ja" className={'quiz-opt' + state} disabled={!!picked} onClick={() => { setPicked(o); sayAfter(q.word.ja); }} style={{ fontSize: 21 }}>
            <span className="mk">{i + 1}</span><span>{o}</span></button>;
        })}
      </div>
      {picked && <>
        <p className="quiz-verdict">{picked === q.answer ? <><b>○</b>正解</> : <><b>×</b>不正解 · 正确是「<span lang="ja">{q.answer}</span>」<span className="hb-again">过几题再考一次</span></>}</p>
        <p className="hb-line">{q.word.zh}</p>
        {q.g.ws.map(x => <p key={x.w} className="hb-line"><b lang="ja">{x.w}</b>{x.k && <span lang="ja" className="hb-dim">（{x.k}）</span>}：{x.m}。{x.d}</p>)}
        <div className="phase-actions drill-next"><button className="phase-primary" onClick={() => advance(picked === q.answer)}>下一个</button></div>
      </>}
    </>}
  </section>;
}
