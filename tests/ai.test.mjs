// Run: node --test tests/ai.test.mjs. No real invoke, network, CLI, or database.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/ai.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
}).outputText;

function setup(handler, hasKey = true) {
  const calls = [], logs = [];
  const exports = {};
  const invoke = async (command, args) => {
    calls.push({ command, args });
    assert.notEqual(command, 'ai_last_error', 'must never query global native error');
    if (command === 'has_ai_key') return typeof hasKey === 'function' ? hasKey() : hasKey;
    return handler(command, args);
  };
  vm.runInNewContext(compiled, { exports, require(name) {
    if (name === '@tauri-apps/api/core') return { invoke };
    assert.equal(name, './db');
    return { getDb: async () => ({ execute: async (_sql, args) => logs.push(args) }) };
  }});
  return { ai: exports, calls, logs, requests: () => calls.filter(c => c.command !== 'has_ai_key') };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

for (const code of ['http401', 'http402']) {
  test(`${code} stops JSON retry with structured and legacy detailed errors`, async () => {
    for (const error of [{ code, message: '[key..1234]:detail' }, `${code}[key..1234]:detail`]) {
      const s = setup(() => { throw error; });
      assert.equal(await s.ai.aiJson('sys', 'user', { retries: 4, reasoningEffort: 'high' }), null);
      assert.equal(s.requests().length, 1);
      await flush();
      assert.match(s.logs[0][4], new RegExp(`^a0:${code}:`));
    }
  });
}

test('transient failures retry without changing budget or model options', async () => {
  let n = 0;
  const s = setup(() => { if (n++ === 0) throw { code: 'http429', message: 'later' }; return '{"ok":true}'; });
  assert.equal((await s.ai.aiJson('JSON', 'user', { maxTokens: 3000, model: 'test-model', reasoningEffort: 'high' })).ok, true);
  assert.deepEqual(s.requests().map(c => c.args.maxTokens), [3000, 3000]);
  for (const { args } of s.requests()) {
    assert.equal(args.model, 'test-model');
    assert.equal(args.reasoningEffort, 'high');
    assert.equal(args.jsonObject, true);
    assert.match(args.system, /json/);
  }
  await flush();
  assert.ok(s.logs.every(log => log[1] === 'test-model'));
});

test('parse failure increases budget by 1.5 up to 8000 and does not reduce larger input', async () => {
  for (const [initial, budgets] of [[3000, [3000, 4500, 6750]], [6000, [6000, 8000, 8000]], [9000, [9000, 9000, 9000]]]) {
    const s = setup(() => 'not json');
    assert.equal(await s.ai.aiJson('sys', 'user', { maxTokens: initial }), null);
    assert.deepEqual(s.requests().map(c => c.args.maxTokens), budgets);
  }
});

test('concurrent errors stay attached to their own purposes and retry decisions', async () => {
  const pending = new Map();
  const s = setup((_cmd, args) => new Promise((resolve, reject) => pending.set(args.user, { resolve, reject })));
  const a = s.ai.aiJson('sys', 'A', { purpose: 'A', retries: 3 });
  const b = s.ai.aiComplete('sys', 'B', 200, 'B');
  const c = s.ai.aiComplete('sys', 'C', 200, 'C');
  await flush();
  pending.get('A').reject({ code: 'http401', message: 'A-only' });
  pending.get('B').reject({ code: 'network', message: 'B-only' });
  pending.get('C').resolve(' C-success ');
  assert.deepEqual(await Promise.all([a, b, c]), [null, null, 'C-success']);
  await flush();
  assert.equal(s.requests().length, 3);
  const errors = Object.fromEntries(s.logs.map(log => [log[0], log[4]]));
  assert.equal(errors.A, 'a0:http401:A-only');
  assert.equal(errors.B, 'network:B-only');
  assert.equal(errors.C, null);
});

test('aiComplete passes optional model/reasoningEffort through and logs that model', async () => {
  const s = setup(() => 'ok');
  assert.equal(await s.ai.aiComplete('sys', 'user', 4000, 'quiz_ask', 45_000, 0.3, false, 'deepseek-v4-flash', 'high'), 'ok');
  assert.equal(await s.ai.aiComplete('sys', 'user'), 'ok');
  const [think, plain] = s.requests().map(c => c.args);
  assert.equal(think.model, 'deepseek-v4-flash');
  assert.equal(think.reasoningEffort, 'high');
  assert.equal(plain.model, undefined);
  assert.equal(plain.reasoningEffort, undefined);
  await flush();
  assert.deepEqual(s.logs.map(log => log[1]), ['deepseek-v4-flash', 'deepseek-chat']);
});

test('wrappers preserve nullable fallback and log each native error', async () => {
  const s = setup(command => { throw { code: command === 'claude_complete' ? 'claude:timeout' : 'timeout', message: command }; });
  assert.equal(await s.ai.aiClaude('sys', 'user'), null);
  assert.equal(await s.ai.aiChat('sys', []), null);
  assert.equal(await s.ai.aiComplete('sys', 'user'), null);
  await flush();
  assert.deepEqual(s.logs.map(log => log[4]), ['claude:timeout:claude_complete', 'timeout:ai_chat', 'timeout:ai_complete']);
});

test('empty or legacy null replies fail locally without a global error lookup', async () => {
  for (const response of [null, '', '   ']) {
    const s = setup(() => response);
    assert.equal(await s.ai.aiComplete('sys', 'user'), null);
    assert.equal(await s.ai.aiJson('sys', 'user', { retries: 0 }), null);
    assert.match(await s.ai.testAiKey(), /empty-content/);
  }
});

test('successful string replies and JSON recovery retain existing behavior', async () => {
  const s = setup(() => ' hello ');
  assert.equal(await s.ai.aiComplete('sys', 'user'), 'hello');
  assert.equal(await s.ai.aiChat('sys', []), 'hello');
  assert.equal(await s.ai.aiClaude('sys', 'user'), 'hello');
  assert.match(await s.ai.testAiKey(), /^✓/);
  for (const response of ['```json\n{"ok":true}\n```', 'prefix {"ok":true} suffix']) {
    assert.equal((await setup(() => response).ai.aiJson('sys', 'user')).ok, true);
  }
});

test('key save errors reject and never create cached success; subsequent saves refresh persisted state', async () => {
  let persisted = false, fail = true;
  const s = setup((command, args) => {
    assert.equal(command, 'set_ai_key');
    if (fail) throw { code: 'key-write', message: 'disk full' };
    persisted = args.key.length > 0;
  }, () => persisted);
  await assert.rejects(s.ai.setAiKey(' fake '), e => e.code === 'key-write' && e.message === 'disk full' && String(e).includes('disk full'));
  assert.equal(await s.ai.hasAi(), false);
  fail = false;
  await s.ai.setAiKey(' fake ');
  assert.equal(await s.ai.hasAi(), true);
  assert.equal(s.requests().at(-1).args.key, 'fake');
  fail = true;
  await assert.rejects(s.ai.setAiKey(''), e => e.code === 'key-write');
  assert.equal(await s.ai.hasAi(), true);
  fail = false;
  await s.ai.setAiKey('');
  assert.equal(await s.ai.hasAi(), false);
});

test('no key avoids requests and key test reports the request-local error', async () => {
  const s = setup(() => { throw { code: 'http402', message: 'balance' }; }, false);
  assert.equal(await s.ai.aiJson('sys', 'user'), null);
  assert.equal(await s.ai.aiComplete('sys', 'user'), null);
  assert.equal(await s.ai.aiChat('sys', []), null);
  assert.equal(s.requests().length, 0);
  assert.match(await s.ai.testAiKey(), /http402:balance/);
});
