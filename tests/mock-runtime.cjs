const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const plain = (value) => JSON.parse(JSON.stringify(value));
function storage() {
  const values = new Map();
  return { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)) };
}
function load(file, deps, localStorage = storage()) {
  const output = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, { exports, localStorage, URL, console,
    require(id) { if (Object.hasOwn(deps, id)) return deps[id]; throw new Error('Unmocked dependency: ' + id); },
  }, { filename: file });
  return exports;
}
const migrations = ['0092_sync_kv.sql']
  .map((f) => fs.readFileSync(path.join(root, 'src-tauri/migrations', f), 'utf8')).join('\n');
// 全部 SQL 在单次 Python 进程的 :memory: 中执行；不加载 Tauri，不读取真库。
function sqlite(operations) {
  const program = [
    'import json, sqlite3, sys',
    'data=json.load(sys.stdin)',
    'db=sqlite3.connect(":memory:")',
    'db.row_factory=sqlite3.Row',
    'db.executescript(data["schema"])',
    'results=[]',
    'for sql, params in data["operations"]:',
    '    cur=db.execute(sql,params)',
    '    results.append([dict(r) for r in cur.fetchall()] if cur.description else [])',
    'print(json.dumps(results, ensure_ascii=True))',
  ].join('\n');
  const result = spawnSync(process.env.PYTHON || 'python', ['-c', program], {
    input: JSON.stringify({ schema: migrations, operations }), encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}
const flush = () => new Promise(setImmediate);
function component(file, mechanisms) {
  const values = [], effects = [];
  let index = 0, mounted = false;
  const hooks = {
    useState(initial) {
      const i = index++;
      if (i >= values.length) values.push(initial);
      return [values[i], (v) => { values[i] = typeof v === 'function' ? v(values[i]) : v; }];
    },
    useEffect(effect) { if (!mounted) effects.push(effect); },
  };
  const View = load(file, { react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    '../../lib/mechanisms': mechanisms }).default;
  const render = () => { index = 0; return View(); };
  render(); mounted = true;
  effects.forEach((effect) => effect());
  return { render };
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return [];
  return [tree, ...[tree.props?.children].flat(Infinity).flatMap(nodes)];
}
function text(tree) {
  if (tree == null || typeof tree === 'boolean') return '';
  if (typeof tree !== 'object') return String(tree);
  return [tree.props?.children].flat(Infinity).map(text).join('');
}
module.exports = { load, storage, sqlite, plain, flush, component, nodes, text };
