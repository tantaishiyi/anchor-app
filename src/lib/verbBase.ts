// 文法地基 · 动词和词性（2026-10-12）：先学知识本身：词性 → 动词三类 → 12 种变形 → 接续 → 语法，学一遍再做题。
// 变形一律由这里的规则算出来，不靠 AI，答案不会错。动词的类别在表里写死（帰る・入る・知る 这类「长得像二类的一类」不靠猜）。
// 词表只放常用词；例外（ある→ない、いらっしゃる 等敬语动词）先不收，免得规则讲不清。

export type VClass = 'u' | 'ru' | 'suru' | 'kuru';
export type Verb = { k: string; r: string; c: VClass; m: string; trap?: string };
export const CLASS_NAME: Record<VClass, string> = { u: '一类（五段）', ru: '二类（一段）', suru: '三类（する）', kuru: '三类（来る）' };

export const VERBS: Verb[] = [
  // 一类：按词尾各取几个
  { k: '書く', r: 'かく', c: 'u', m: '写' }, { k: '聞く', r: 'きく', c: 'u', m: '听' }, { k: '働く', r: 'はたらく', c: 'u', m: '工作' }, { k: '置く', r: 'おく', c: 'u', m: '放' },
  { k: '行く', r: 'いく', c: 'u', m: '去', trap: 'て形、た形是例外：行って、行った（不是行いて）' },
  { k: '泳ぐ', r: 'およぐ', c: 'u', m: '游泳' }, { k: '急ぐ', r: 'いそぐ', c: 'u', m: '赶紧' },
  { k: '話す', r: 'はなす', c: 'u', m: '说话' }, { k: '貸す', r: 'かす', c: 'u', m: '借出' }, { k: '押す', r: 'おす', c: 'u', m: '按' }, { k: '出す', r: 'だす', c: 'u', m: '交出' },
  { k: '待つ', r: 'まつ', c: 'u', m: '等' }, { k: '持つ', r: 'もつ', c: 'u', m: '拿' }, { k: '立つ', r: 'たつ', c: 'u', m: '站' },
  { k: '死ぬ', r: 'しぬ', c: 'u', m: '死' },
  { k: '遊ぶ', r: 'あそぶ', c: 'u', m: '玩' }, { k: '呼ぶ', r: 'よぶ', c: 'u', m: '叫' }, { k: '選ぶ', r: 'えらぶ', c: 'u', m: '选' },
  { k: '飲む', r: 'のむ', c: 'u', m: '喝' }, { k: '読む', r: 'よむ', c: 'u', m: '读' }, { k: '休む', r: 'やすむ', c: 'u', m: '休息' }, { k: '住む', r: 'すむ', c: 'u', m: '住' }, { k: '頼む', r: 'たのむ', c: 'u', m: '拜托' },
  { k: '買う', r: 'かう', c: 'u', m: '买' }, { k: '会う', r: 'あう', c: 'u', m: '见面' }, { k: '使う', r: 'つかう', c: 'u', m: '用' }, { k: '思う', r: 'おもう', c: 'u', m: '想' }, { k: '習う', r: 'ならう', c: 'u', m: '学' }, { k: '払う', r: 'はらう', c: 'u', m: '付钱' },
  { k: '作る', r: 'つくる', c: 'u', m: '做' }, { k: '取る', r: 'とる', c: 'u', m: '拿' }, { k: '乗る', r: 'のる', c: 'u', m: '乘坐' }, { k: '分かる', r: 'わかる', c: 'u', m: '明白' },
  { k: '困る', r: 'こまる', c: 'u', m: '为难' }, { k: '終わる', r: 'おわる', c: 'u', m: '结束' }, { k: '守る', r: 'まもる', c: 'u', m: '遵守' },
  // 一类里「长得像二类」的：る 前面是 い段／え段，但它是一类
  { k: '帰る', r: 'かえる', c: 'u', m: '回去', trap: '长得像二类，其实是一类：帰らない、帰ります' },
  { k: '入る', r: 'はいる', c: 'u', m: '进入', trap: '长得像二类，其实是一类：入らない、入ります' },
  { k: '走る', r: 'はしる', c: 'u', m: '跑', trap: '长得像二类，其实是一类：走らない' },
  { k: '知る', r: 'しる', c: 'u', m: '知道', trap: '长得像二类，其实是一类：知らない、知っている' },
  { k: '切る', r: 'きる', c: 'u', m: '切', trap: '一类（读音和二类的「着る」一样）：切らない／着ない' },
  { k: '要る', r: 'いる', c: 'u', m: '需要', trap: '一类（读音和二类的「いる（在）」一样）：要らない' },
  { k: '減る', r: 'へる', c: 'u', m: '减少', trap: '长得像二类，其实是一类：減らない' },
  { k: '喋る', r: 'しゃべる', c: 'u', m: '聊天', trap: '长得像二类，其实是一类：喋らない' },
  // 二类
  { k: '食べる', r: 'たべる', c: 'ru', m: '吃' }, { k: '見る', r: 'みる', c: 'ru', m: '看' }, { k: '起きる', r: 'おきる', c: 'ru', m: '起床' }, { k: '寝る', r: 'ねる', c: 'ru', m: '睡' },
  { k: '教える', r: 'おしえる', c: 'ru', m: '教' }, { k: '忘れる', r: 'わすれる', c: 'ru', m: '忘记' }, { k: '借りる', r: 'かりる', c: 'ru', m: '借入' }, { k: '出る', r: 'でる', c: 'ru', m: '出去' },
  { k: '決める', r: 'きめる', c: 'ru', m: '决定' }, { k: '調べる', r: 'しらべる', c: 'ru', m: '调查' }, { k: '考える', r: 'かんがえる', c: 'ru', m: '思考' }, { k: '答える', r: 'こたえる', c: 'ru', m: '回答' },
  { k: '疲れる', r: 'つかれる', c: 'ru', m: '累' }, { k: '降りる', r: 'おりる', c: 'ru', m: '下车' }, { k: '信じる', r: 'しんじる', c: 'ru', m: '相信' }, { k: '続ける', r: 'つづける', c: 'ru', m: '继续' },
  { k: '着る', r: 'きる', c: 'ru', m: '穿', trap: '二类（读音和一类的「切る」一样）：着ない／切らない' },
  { k: '変える', r: 'かえる', c: 'ru', m: '改变', trap: '二类（读音和一类的「帰る」一样）：変えない／帰らない' },
  // 三类
  { k: 'する', r: 'する', c: 'suru', m: '做' }, { k: '勉強する', r: 'べんきょうする', c: 'suru', m: '学习' }, { k: '説明する', r: 'せつめいする', c: 'suru', m: '说明' }, { k: '心配する', r: 'しんぱいする', c: 'suru', m: '担心' },
  { k: '来る', r: 'くる', c: 'kuru', m: '来', trap: '读音整个变：来ない（こない）、来ます（きます）、来れば（くれば）' },
];

export type Form = 'dict' | 'masu' | 'nai' | 'ta' | 'te' | 'ba' | 'vol' | 'imp' | 'pot' | 'pass' | 'caus' | 'cpass';
export const FORMS: [Form, string, string][] = [   // 键、名字、作用
  ['dict', '辞书形', '原形'], ['masu', 'ます形', '礼貌'], ['nai', 'ない形', '否定'], ['ta', 'た形', '过去、完成'], ['te', 'て形', '连接、请求'],
  ['ba', 'ば形', '条件'], ['vol', '意向形', '意志、提议'], ['imp', '命令形', '命令'], ['pot', '可能形', '能够'], ['pass', '被动形', '被……'],
  ['caus', '使役形', '让、使'], ['cpass', '使役被动形', '被迫'],
];
export const FORM_NAME = Object.fromEntries(FORMS.map(([k, n]) => [k, n])) as Record<Form, string>;

const ROW: Record<string, string> = { う: 'わいうえお', く: 'かきくけこ', ぐ: 'がぎぐげご', す: 'さしすせそ', つ: 'たちつてと', ぬ: 'なにぬねの', ぶ: 'ばびぶべぼ', む: 'まみむめも', る: 'らりるれろ' };
const TE: Record<string, string> = { う: 'って', つ: 'って', る: 'って', ぬ: 'んで', ぶ: 'んで', む: 'んで', く: 'いて', ぐ: 'いで', す: 'して' };
const SURU: Record<Form, string> = { dict: 'する', masu: 'します', nai: 'しない', ta: 'した', te: 'して', ba: 'すれば', vol: 'しよう', imp: 'しろ', pot: 'できる', pass: 'される', caus: 'させる', cpass: 'させられる' };
const KURU: Record<Form, string> = { dict: 'くる', masu: 'きます', nai: 'こない', ta: 'きた', te: 'きて', ba: 'くれば', vol: 'こよう', imp: 'こい', pot: 'こられる', pass: 'こられる', caus: 'こさせる', cpass: 'こさせられる' };
const RU: Record<Form, string> = { dict: 'る', masu: 'ます', nai: 'ない', ta: 'た', te: 'て', ba: 'れば', vol: 'よう', imp: 'ろ', pot: 'られる', pass: 'られる', caus: 'させる', cpass: 'させられる' };

// 一类：把最后一个假名换掉（汉字写法和读音都只变最后一个假名）
function godan(w: string, f: Form, iku = false): string {
  const e = w.slice(-1), base = w.slice(0, -1), row = ROW[e];
  const te = iku ? 'って' : TE[e];
  switch (f) {
    case 'dict': return w;
    case 'masu': return base + row[1] + 'ます';
    case 'nai': return base + row[0] + 'ない';
    case 'te': return base + te;
    case 'ta': return base + te.replace(/て$/, 'た').replace(/で$/, 'だ');
    case 'ba': return base + row[3] + 'ば';
    case 'vol': return base + row[4] + 'う';
    case 'imp': return base + row[3];
    case 'pot': return base + row[3] + 'る';
    case 'pass': return base + row[0] + 'れる';
    case 'caus': return base + row[0] + 'せる';
    case 'cpass': return base + row[0] + 'せられる';
  }
}
// 返回 [汉字写法, 读音]
export function conj(v: Verb, f: Form): [string, string] {
  if (v.c === 'u') return [godan(v.k, f, v.k === '行く'), godan(v.r, f, v.k === '行く')];
  if (v.c === 'ru') return [v.k.slice(0, -1) + RU[f], v.r.slice(0, -1) + RU[f]];
  if (v.c === 'suru') return [v.k.slice(0, -2) + SURU[f], v.r.slice(0, -2) + SURU[f]];
  const r = KURU[f];
  return ['来' + r.slice(1), r];
}
export const show = ([k, r]: [string, string]) => k === r ? k : `${k}（${r}）`;
// 选项里显示的写法：来る只看汉字分不出读音（来ない＝こない、来ます＝きます），一律用假名
export const disp = (v: Verb, f: Form) => conj(v, f)[v.c === 'kuru' ? 1 : 0];

// 一类的使役被动还有短的说法（書かされる）；す 结尾的不缩（話させられる）
export const cpassShort = (v: Verb): string | null => v.c === 'u' && !v.k.endsWith('す') ? v.k.slice(0, -1) + ROW[v.k.slice(-1)][0] + 'される' : null;

// 规则一句话（答完显示）
export function ruleOf(v: Verb, f: Form): string {
  const n = FORM_NAME[f];
  if (f === 'dict') return '辞书形就是原形（字典里查到的样子）';
  if (v.c === 'suru') return `三类 する：${n}＝${SURU[f]}（整个背）`;
  if (v.c === 'kuru') return `三类 来る：${n}＝${KURU[f]}（读音整个变，整个背）`;
  if (v.c === 'ru') return `二类：去掉る＋${RU[f]}`;
  const e = v.k.slice(-1), row = ROW[e];
  const how: Record<Form, string> = {
    dict: '原形', masu: `${e}→${row[1]}（い段）＋ます`, nai: `${e}→${row[0]}（あ段）＋ない${e === 'う' ? '（う→わ）' : ''}`,
    te: v.k === '行く' ? '行く是例外：行って' : `${e}→${TE[e]}（音便：う・つ・る→って，ぬ・ぶ・む→んで，く→いて，ぐ→いで，す→して）`,
    ta: v.k === '行く' ? '行く是例外：行った' : '和て形一样变，て→た、で→だ',
    ba: `${e}→${row[3]}（え段）＋ば`, vol: `${e}→${row[4]}（お段）＋う`, imp: `${e}→${row[3]}（え段）`,
    pot: `${e}→${row[3]}（え段）＋る`, pass: `${e}→${row[0]}（あ段）＋れる`, caus: `${e}→${row[0]}（あ段）＋せる`, cpass: `${e}→${row[0]}（あ段）＋せられる（口语常缩成＋される）`,
  };
  return `一类：${how[f]}`;
}

// 干扰项：常见错法——按错的类别变、音便搞错、段搞错、同一个动词的别的形（可能／被动／使役最容易混）
const MIX: Partial<Record<Form, Form[]>> = { pot: ['pass', 'caus'], pass: ['pot', 'cpass'], caus: ['pass', 'cpass'], cpass: ['caus', 'pass'], te: ['ta'], ta: ['te'], ba: ['vol', 'imp'], vol: ['ba', 'imp'], imp: ['vol', 'ba'], nai: ['masu'], masu: ['nai'], dict: ['masu'] };
export function options(v: Verb, f: Form, rnd = Math.random): string[] {
  const right = disp(v, f), cand: string[] = [];
  if (v.c === 'ru') cand.push(godan(v.k, f));                                           // 二类当一类变：食べらない
  if (v.c === 'u' && v.k.endsWith('る')) cand.push(v.k.slice(0, -1) + RU[f]);            // 一类当二类变：帰ない
  if (v.c === 'u' && (f === 'te' || f === 'ta')) for (const t of ['って', 'んで', 'いて', 'して']) cand.push(v.k.slice(0, -1) + (f === 'ta' ? t.replace(/て$/, 'た').replace(/で$/, 'だ') : t));
  if (v.c === 'u' && f === 'nai') cand.push(v.k.slice(0, -1) + ROW[v.k.slice(-1)][1] + 'ない');   // 段错：書きない
  if (v.c === 'u' && f === 'masu') cand.push(v.k.slice(0, -1) + ROW[v.k.slice(-1)][0] + 'ます');
  if (v.c === 'suru') cand.push(v.k.slice(0, -2) + ({ nai: 'さない', pot: 'される', ba: 'しれば', vol: 'そう', imp: 'せ', masu: 'すます' } as Partial<Record<Form, string>>)[f]!);
  if (v.c === 'kuru') cand.push(...(({ nai: ['きない', 'くない'], masu: ['こます', 'くります'], ba: ['これば', 'きれば'], vol: ['きよう', 'くよう'], imp: ['きろ', 'くれ'], te: ['こて', 'くって'], ta: ['こた', 'くった'], pot: ['きられる'], pass: ['きられる'], caus: ['きさせる'], cpass: ['きさせられる'], dict: ['こる'] } as Record<Form, string[]>)[f]));
  for (const g of MIX[f] ?? []) cand.push(disp(v, g));
  for (const [g] of FORMS) cand.push(disp(v, g));
  const wrong = [...new Set(cand.filter(x => x && !x.includes('undefined') && x !== right && x !== cpassShort(v)))];
  const pick = wrong.slice(0, 3);   // 前面放的是最典型的错法
  return [right, ...pick].map(x => [x, rnd()] as const).sort((a, b) => a[1] - b[1]).map(([x]) => x);
}

// ---- 词性 ----
export type Pos = 'noun' | 'i' | 'na' | 'verb';
export const POS_NAME: Record<Pos, string> = { noun: '名词', i: 'い形容词', na: 'な形容词', verb: '动词' };
export const WORDS: { w: string; r: string; p: Pos; m: string; trap?: string }[] = [
  { w: '高い', r: 'たかい', p: 'i', m: '高、贵' }, { w: '新しい', r: 'あたらしい', p: 'i', m: '新' }, { w: '忙しい', r: 'いそがしい', p: 'i', m: '忙' }, { w: '難しい', r: 'むずかしい', p: 'i', m: '难' },
  { w: '大きい', r: 'おおきい', p: 'i', m: '大', trap: 'い形容词（另有「大きな」这种连体词，但大きい本身是い形）' }, { w: '優しい', r: 'やさしい', p: 'i', m: '温柔' },
  { w: '静か', r: 'しずか', p: 'na', m: '安静' }, { w: '便利', r: 'べんり', p: 'na', m: '方便' }, { w: '大切', r: 'たいせつ', p: 'na', m: '重要' }, { w: '簡単', r: 'かんたん', p: 'na', m: '简单' },
  { w: 'きれい', r: 'きれい', p: 'na', m: '漂亮、干净', trap: '以い结尾但是な形容词：きれいな部屋、きれいじゃない' },
  { w: '嫌い', r: 'きらい', p: 'na', m: '讨厌', trap: '以い结尾但是な形容词：嫌いな食べ物' },
  { w: '有名', r: 'ゆうめい', p: 'na', m: '有名' }, { w: '丁寧', r: 'ていねい', p: 'na', m: '礼貌、仔细' },
  { w: '学生', r: 'がくせい', p: 'noun', m: '学生' }, { w: '会議', r: 'かいぎ', p: 'noun', m: '会议' }, { w: '経験', r: 'けいけん', p: 'noun', m: '经验', trap: '名词（加する变动词：経験する）' },
  { w: '天気', r: 'てんき', p: 'noun', m: '天气' }, { w: '気持ち', r: 'きもち', p: 'noun', m: '心情' },
  { w: '違う', r: 'ちがう', p: 'verb', m: '不同', trap: '意思像形容词，其实是动词：違わない、違った' },
  { w: '書く', r: 'かく', p: 'verb', m: '写' }, { w: '食べる', r: 'たべる', p: 'verb', m: '吃' },
];
export const POS_RULE = 'い形容词：以い结尾，否定是「〜くない」（高くない）。な形容词：修饰名词要加な（静かな部屋），否定是「〜じゃない」。'
  + '名词：后面接の或だ（学生の本、学生だ）。动词：词尾是う段（う・く・ぐ・す・つ・ぬ・ぶ・む・る）。';
export const CLASS_RULE = '三类只有两个：する（含「名词＋する」）和来る。二类：以る结尾、る前面是い段或え段（食べる、見る）。其余都是一类。'
  + '但有一批「长得像二类的一类」要单独记：帰る、入る、走る、知る、切る、要る、減る、喋る……';
