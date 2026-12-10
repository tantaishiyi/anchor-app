// 由 db.ts 拆分而来（2026-08-27）。**这一份是「开库单例。所有别的模块都从这里拿 getDb」。**
// 拆分方式：节体逐字节搬运，没有任何逻辑改动；调用方一律 `from './db'`（走 index 再导出），
// 所以拆分本身对调用点是透明的。要加新函数，放进主题最贴近的那一份，别再堆回一个大文件。
import Database from '@tauri-apps/plugin-sql';
import { invoke } from '@tauri-apps/api/core';


// 单例数据库连接（迁移在首次 load 时由插件执行）
// 【2026-08-23 修 · 这不是"单例"，并发时会加载好几次】原来只缓存**结果**、不缓存"正在加载中"这件事：
// getDb 是 async，第一次 await 让出线程之后，后到的并发调用看到的 _db 仍然是 null，于是各自也去
// Database.load 一次。以前看不出来，因为 diag.log 是覆盖写、只留得下最后一行；把它改成追加之后，
// 部署当次就露馅了——07:27:35 同一毫秒里 4 行 getDb OK，也就是真的重复加载了 4 次。
// 改成缓存 in-flight promise，并发调用共享同一次加载；失败时清掉，让下次还能重试。
let _db: Database | null = null;
let _loading: Promise<Database> | null = null;
export async function getDb(): Promise<Database> {
  if (_db) return _db;
  if (_loading) return _loading;
  _loading = (async () => {
    try {
      const db = await Database.load('sqlite:anchor.db');
      _db = db;
      // 这行留着：它区分的是"开库成功"和"根本没走到这里"（比如卡在更早的地方）。
      // 每个窗口各有自己的 JS 上下文，所以一次启动仍会有几行，那是对的；同一毫秒好几行就不对。
      void invoke('write_diag', { msg: 'getDb OK @' + new Date().toISOString() });
      return db;
    } catch (e) {
      void invoke('write_diag', { msg: 'getDb FAILED @' + new Date().toISOString() + ': ' + String(e) });
      throw e;
    } finally {
      _loading = null;
    }
  })();
  return _loading;
}
