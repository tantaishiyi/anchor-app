// 专注时走神拉回（2026-10-14）：专注中＋电脑和手机都 8 分钟没动静才叫；5 分钟再叫，最多 4 次；回来就重置；纸上学 30 分钟不查。
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');

function load(saved = {}) {
  const values = new Map(Object.entries(saved));
  const localStorage = { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) };
  const exports = {};
  const src = ts.transpileModule(fs.readFileSync('src/lib/focusGuard.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(src, { exports, localStorage, Number, Math, Infinity });
  return exports;
}
const MIN = 60_000, T = 1_760_000_000_000;

test('电脑和手机都 8 分钟没动静才叫；不在专注中不叫', () => {
  const g = load();
  assert.equal(g.guardTick(T, true, 7 * MIN), null);
  assert.equal(g.guardTick(T, false, 30 * MIN), null);
  g.notePhone(T - 3 * MIN);
  assert.equal(g.guardTick(T, true, 30 * MIN), null);          // 手机 3 分钟前还在做题
  const m = g.guardTick(T + 6 * MIN, true, 30 * MIN);           // 手机 9 分钟没动了
  assert.match(m.title, /^专注 · 还在吗/);
  assert.match(m.body, /9 分钟/);
});

test('5 分钟后再叫、最多 4 次；回来就重新计', () => {
  const g = load({ 'anchor:focusGoal': '红宝书 30 词' });
  const tick = (t, idle) => g.guardTick(T + t * MIN, true, idle * MIN);
  assert.ok(tick(0, 8));
  assert.equal(tick(3, 11), null);
  const second = tick(5, 13);
  assert.match(second.title, /回来吧/); assert.match(second.body, /红宝书 30 词/);
  assert.ok(tick(10, 18)); assert.ok(tick(15, 23));
  assert.equal(tick(20, 28), null);                             // 第 5 次不叫了
  assert.equal(tick(21, 0), null);                              // 动了一下电脑：重置
  assert.ok(tick(30, 9));
});

test('点「我在纸上学」：30 分钟内不查', () => {
  const g = load();
  g.guardOffline(T);
  assert.equal(g.guardTick(T + 29 * MIN, true, 29 * MIN), null);
  assert.ok(g.guardTick(T + 30 * MIN, true, 30 * MIN));
});
