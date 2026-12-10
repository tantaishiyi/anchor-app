// 公开样例：reminders / chat / life 三份子模块（涉及个人记录）未收录，对应的 re-export 已去掉。
// db 层的门面（2026-08-27 由 1012 行的 db.ts 拆开）。
// **调用方一律 `from '../lib/db'`，不要直接 import 子模块**——这样以后再挪动分组不会波及调用点。
// 各份职责见下；私有帮手留在各自那一份里，只有真被跨份用到的才 export。

export * from './core';
export * from './tasks';
export * from './srs';
export * from './telemetry';
