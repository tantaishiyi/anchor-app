// 模板降级库 —— app 的兜底人格（断网 / 无 AI 时立即响应，<1 秒）
// 语气：不说教、不喊口号；每条给一个 ≤5 分钟的具体最小行动；偶尔允许"那就休息，这是对的"。
// 4 类对应快速 check-in 小窗的四个按钮：想刷手机 / 累了 / 卡住了 / 完成了一件事。

export type TemplateCategory = 'phone' | 'tired' | 'stuck' | 'done';

export const CATEGORY_LABEL: Record<TemplateCategory, string> = {
  phone: '想刷手机',
  tired: '累了',
  stuck: '卡住了',
  done: '完成了一件事',
};

export const TEMPLATES: Record<TemplateCategory, string[]> = {
  // —— 想刷手机：拦截要快过冲动，给一个物理/最小动作替代 ——
  phone: [
    '手机拿到另一个房间，回来坐 2 分钟。就 2 分钟，之后还想刷再刷。',
    '你不是真想刷——是想换个状态。站起来喝口水，看窗外 30 秒。',
    '把手头的事拆到"小得可笑"：只打开文档，写一行。一行就够。',
    '设 5 分钟计时器做正事。响了如果还想刷，那就刷，不怪你。',
    '现在几点？先记一下此刻的精力值再决定。多半记完就不想刷了。',
    '想刷，是大脑在喊累。那就光明正大休息 10 分钟，别用刷来假装休息。',
    '把手机倒扣或调成灰度。制造一点物理摩擦，给自己买 3 秒清醒。',
  ],

  // —— 累了：允许休息，区分身体累还是脑子累 ——
  tired: [
    '那就休息，这是对的。设 15 分钟闹钟，躺平或闭眼，别有负罪感。',
    '累分两种：身体累就躺，脑子累就动身体。你现在是哪一种？',
    '喝水 + 拉开窗帘晒 1 分钟太阳。最便宜的提神方式。',
    '别硬扛深度任务。从今日列表里挑一个"轻量"标签的来做，省力。',
    '起身走 50 步，给颈椎和眼睛放个假，再回来。',
    '今天睡不足 6 小时的话，降低预期是明智，不是偷懒。完成一件就够。',
    '闭眼做 10 次慢呼吸，吸 4 秒、吐 6 秒。比刷手机回血更快。',
  ],

  // —— 卡住了：降低粒度，换输入，正当地暂离 ——
  stuck: [
    '用一句话写下卡点："我卡在＿＿"。写清楚，常常就解开一半。',
    '别想"做完"，只想"下一个最小动作是什么"。然后做那一个。',
    '卡住多半是任务太大。砍成一块 15 分钟能搞定的，先做那块。',
    '换个输入：去查一个具体小问题，或重读你上一段写的东西。',
    '离开座位 3 分钟。卡壳常常在你不盯着它的时候松开。',
    '把问题大声说出来（对空气，或对我）。一表述，思路会自己接上。',
    '卡了超过 25 分钟？正当地跳去另一个任务，回头再来，不算逃。',
  ],

  // —— 完成了一件事：承认、留白、为下一步铺路 ——
  done: [
    '停 5 秒，承认这件事完成了。给它打个勾，看着那个勾。',
    '别马上冲下一件。喝口水，记一句"刚才做完了＿＿"。',
    '一件接一件，但中间留 2 分钟空白。让大脑知道：努力是有节奏的。',
    '顺手把明天的第一件事写下来吧？给未来的你铺一条路。',
    '干得好。现在你可以选：再来一件，或心安理得地停一会。都对。',
    '记一下这件花了多久、感觉如何。数据多了，你会更懂自己的节奏。',
    '完成的不只是任务，是一次"说到做到"。这种感觉，记住它。',
  ],
};

// 自由文本匹配到分类的关键词表（无匹配则用 generic 兜底）。
const KEYWORDS: Record<TemplateCategory, string[]> = {
  phone: ['手机', '刷', '抖音', '短视频', 'b站', 'bilibili', 'youtube', '视频', '摸鱼', '小红书', '推特', 'twitter', '游戏', '无聊', '微博'],
  tired: ['累', '困', '疲', '乏', '没劲', '没力', '倦', '想睡', '撑不住', '头疼', '头痛', '累死'],
  stuck: ['卡', '不会', '难', '写不出', '想不出', '堵', '没思路', '不知道怎么', '烦', '焦虑', '懵'],
  done: ['完成', '做完', '搞定', '写完', '结束', '交了', 'done', '弄好', '终于', '提交'],
};

// 自由文本没命中任何关键词时的中性兜底（把人拉回当下、给最小动作）。
const GENERIC: string[] = [
  '先深呼吸三次。然后告诉我：此刻你最想逃开的是什么？',
  '现在只需要一个最小动作。说出它，我们就从那里开始。',
  '记下当下的精力值和心情——光是记录，就已经把你拉回来一点。',
  '不用想一整天。只问：接下来 10 分钟，做哪一件具体的事？',
];

function randomOf(list: string[]): string {
  return list[Math.floor(Math.random() * list.length)];
}

/** 从指定分类随机取一条模板。 */
export function pickTemplate(category: TemplateCategory): string {
  return randomOf(TEMPLATES[category]);
}

/** 自由文本 → 分类（命中关键词最多者优先）；都不命中返回 null。 */
export function categoryFromText(text: string): TemplateCategory | null {
  const t = text.toLowerCase();
  let best: TemplateCategory | null = null;
  let bestHits = 0;
  (Object.keys(KEYWORDS) as TemplateCategory[]).forEach((cat) => {
    const hits = KEYWORDS[cat].filter((k) => t.includes(k.toLowerCase())).length;
    if (hits > bestHits) {
      bestHits = hits;
      best = cat;
    }
  });
  return best;
}

export interface TemplateResponse {
  text: string;
  category: TemplateCategory | 'generic';
}

/**
 * check-in 小窗的统一入口：
 * 优先用按钮点的分类；否则从自由文本推断；都没有则用中性兜底。
 * 返回值永远可用——这是公理三"app 永远可用"的最后一道防线。
 */
export function respondToCheckin(input: { category?: TemplateCategory; text?: string }): TemplateResponse {
  const cat = input.category ?? (input.text ? categoryFromText(input.text) : null);
  if (cat) {
    return { text: pickTemplate(cat), category: cat };
  }
  return { text: randomOf(GENERIC), category: 'generic' };
}
