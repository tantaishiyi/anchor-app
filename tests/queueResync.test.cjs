const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const src = ts.transpileModule(fs.readFileSync('src/lib/queueResync.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const m = { exports: {} }; new Function('module', 'exports', src)(m, m.exports);
const { resyncQueue, sameQueue } = m.exports;
const arr = x => JSON.parse(JSON.stringify(x));

test('手机上做掉的拿掉，顺序不变，新加的接在后面', () => {
  // 电脑页开着时的队列 a b c d e；手机做掉了 b、d，又加餐 f g
  assert.deepEqual(arr(resyncQueue(['a', 'b', 'c', 'd', 'e'], ['e', 'a', 'c', 'f', 'g'], new Set(), false)), ['a', 'c', 'e', 'f', 'g']);
});
test('本页答错插回的词重算里没有也留着；眼前这题正看解析时也留着', () => {
  assert.deepEqual(arr(resyncQueue(['x', 'a', 'w', 'c'], ['a', 'c'], new Set(['w']), true)), ['x', 'a', 'w', 'c']);
  assert.deepEqual(arr(resyncQueue(['x', 'a'], ['a'], new Set(), false)), ['a']);
});
test('全做完了就是空队列；没变化时 sameQueue 为真', () => {
  assert.deepEqual(arr(resyncQueue(['a', 'b'], [], new Set(), false)), []);
  assert.equal(sameQueue(['a', 'b'], resyncQueue(['a', 'b'], ['b', 'a'], new Set(), false)), true);
  assert.equal(sameQueue(['a'], ['a', 'b']), false);
});
