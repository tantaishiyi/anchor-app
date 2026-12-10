mod activity;
mod ai;
mod health;
mod paths;
mod speech;
mod timer;
mod tray;
// 公开样例：phone / novel / teach / video / commands 等私有模块未收录，所以本 crate 不能单独编译。

use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_sql::{Migration, MigrationKind};

// 迁移：公开样例只收录纯 DDL 的几份（版本号保持原样，所以中间有空号）。迁移只增不改：已发布的编号永远不重写。
const SYNC_KV_SQL: &str = include_str!("../migrations/0092_sync_kv.sql");
const EXAMIMG_SQL: &str = include_str!("../migrations/0010_exam_image.sql");
const ACTIVITY_SQL: &str = include_str!("../migrations/0022_activity.sql");
const SRS_SQL: &str = include_str!("../migrations/0032_srs.sql");
const STUDYTASKS_SQL: &str = include_str!("../migrations/0033_study_tasks.sql");
const PHRASINGS_SQL: &str = include_str!("../migrations/0034_phrasings.sql");
const CARDRATING_SQL: &str = include_str!("../migrations/0035_card_rating.sql");
const SENTENCE_SQL: &str = include_str!("../migrations/0037_sentence.sql");
const AUTOMATION_EVENTS_SQL: &str = include_str!("../migrations/0061_automation_events.sql");
const CHAT_MESSAGES_SQL: &str = include_str!("../migrations/0066_chat_messages.sql");
const CARD_AUDIO_SQL: &str = include_str!("../migrations/0087_card_audio_sources.sql");
const CARD_BOOK_SOURCES_SQL: &str = include_str!("../migrations/0090_card_book_sources.sql");

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 10,
            description: "content_bank.image for original-scan exam questions + Q37 sample",
            sql: EXAMIMG_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 22,
            description: "activity_spans: passive foreground-window tracking",
            sql: ACTIVITY_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 32,
            description: "content_bank SRS (Leitner) cols: box/due_at/last_reviewed_at/priority (DDL only)",
            sql: SRS_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 33,
            description: "study_tasks: atomic study-task dispatch pool (DDL only)",
            sql: STUDYTASKS_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 34,
            description: "notification_phrasings: phrasing pool for varied notification wrappers (DDL only)",
            sql: PHRASINGS_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 35,
            description: "content_bank.last_rating: card mark drives push frequency",
            sql: CARDRATING_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 37,
            description: "content_bank.sentence/sentence_cn: furigana example sentence per card for sentence-based push",
            sql: SENTENCE_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 61,
            description: "automation events: visible push, nightly, cache and fallback outcomes",
            sql: AUTOMATION_EVENTS_SQL,
            kind: MigrationKind::Up,
        },
        Migration {
            version: 66,
            description: "chat_messages: persist chat per mode (chat/teach/listen threads)",
            sql: CHAT_MESSAGES_SQL,
            kind: MigrationKind::Up,
        },
        Migration { version: 87, description: "词卡原声来源附件", sql: CARD_AUDIO_SQL, kind: MigrationKind::Up },
        Migration { version: 90, description: "教材原页来源", sql: CARD_BOOK_SOURCES_SQL, kind: MigrationKind::Up },
        Migration { version: 92, description: "主线状态同步表（打算/碰到了/周表，电脑手机共用）", sql: SYNC_KV_SQL, kind: MigrationKind::Up },
    
    ];

    tauri::Builder::default()
        // 单实例锁：必须第一个注册。再次启动（双击图标/自启重复）时不开新实例，
        // 只把已有主窗口唤到前面——根治"开几次出来几个 + 双倍推送"。
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:anchor.db", migrations)
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .invoke_handler(tauri::generate_handler![
            health::read_health_report,
            health::run_health_check,
            timer::timer_place,
            timer::chime,
            timer::focus_open,
            timer::guide_open,
            activity::sample_activity,
            ai::set_ai_key,
            ai::has_ai_key,
            ai::ai_chat,
            ai::ai_complete,
            ai::claude_complete,
            ai::ai_last_error,
            ai::ai_key_diag,
            speech::japanese_audio,
            write_diag,
        ])
        .setup(|app| {
            // 启动自愈：库若损坏（quick_check 不过），先从最近一个健康备份自动恢复（在前端打开库之前）
            #[cfg(desktop)]
            heal_db_on_startup(app.handle());

            // 启动即备份数据库（在前端触发迁移/写入之前）
            #[cfg(desktop)]
            backup_db_on_startup(app.handle());

            // 系统托盘
            tray::create_tray(app.handle())?;

            // 【2026-08-23 订正】原注释写"窗口仍存在，托盘「显示侧栏」可手动唤出"——两句都是假的：
            // tauri.conf.json 里早就没有 sidebar 窗口，tray.rs 的菜单里也从来没有「显示侧栏」这一项
            // （只有 打开主窗口 / 快速 check-in / 三档暂停 / 立刻恢复 / 退出）。侧栏是**彻底**停用的，
            // 相关停靠代码已删。别再按这句去找入口。

            // 首次启动默认开启开机自启；之后尊重用户在设置里的选择
            #[cfg(desktop)]
            first_run_autostart(app.handle());

            // 提醒引擎心跳：Rust tokio 定时器，每 30 秒发一次 tick（SPEC 3.4）。
            // 数据扫描与通知在前端通过 SQL 插件完成，保证数据库单一所有者。
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut ticker = tokio::time::interval(std::time::Duration::from_secs(30));
                loop {
                    ticker.tick().await;
                    let now = chrono::Local::now().format("%H:%M").to_string();
                    let _ = handle.emit("reminder-tick", now);
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            // 关闭主窗口/快速窗 = 隐藏到托盘，不退出（公理三：app 永远可用）
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

// 首次运行时启用开机自启，并写入标记文件，避免覆盖用户后续的关闭操作
#[cfg(desktop)]
fn first_run_autostart(app: &tauri::AppHandle) {
    use tauri_plugin_autostart::ManagerExt;
    if let Ok(dir) = app.path().app_config_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let marker = dir.join("first_run_done");
        if !marker.exists() {
            let _ = app.autolaunch().enable();
            let _ = std::fs::write(&marker, "1");
        }
    }
}

// 日志追加（2026-08-23 加）：heal.log / diag.log 都是只追加、从不收尾的，旁边的备份目录早有轮转，
// 日志却能长到几百 MB 才被发现。超过 1MB 就砍掉前半段（按字节找换行切，不会切碎中文），
// 出事时要翻的是最近这几十行，不是三个月前的。**别在这里加"归档旧日志"之类的复杂度**——
// 日志不是资产，丢了不心疼；无上限增长才是真问题。
pub(crate) fn append_capped_log(path: &std::path::Path, line: &str) {
    use std::io::Write;
    const MAX_BYTES: u64 = 1024 * 1024;
    if std::fs::metadata(path).map(|m| m.len() > MAX_BYTES).unwrap_or(false) {
        if let Ok(b) = std::fs::read(path) {
            let half = b.len() / 2;
            // 从中点往后找第一个换行，从它之后开始留——保证不留半行、也不切在多字节字符中间
            let start = b[half..]
                .iter()
                .position(|c| *c == b'\n')
                .map(|i| half + i + 1)
                .unwrap_or(half);
            let _ = std::fs::write(path, &b[start..]);
        }
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(f, "{line}");
    }
}

// 启动自动备份：把 anchor.db(+wal/shm) 整组拷进 backups/<时间戳>/，保留最近 30 份或近 14 天（谁更多保谁）。
// 在迁移与任何写入之前跑，确保"坏迁移/误操作"前总有一份干净快照。
#[cfg(desktop)]
fn backup_db_on_startup(app: &tauri::AppHandle) {
    use std::fs;
    let dir = match app.path().app_config_dir() {
        Ok(d) => d,
        Err(_) => return,
    };
    if !dir.join("anchor.db").exists() {
        return; // 首次运行、库还没建，无需备份
    }
    let backups = dir.join("backups");
    let _ = fs::create_dir_all(&backups);
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let dest = backups.join(&stamp);
    if fs::create_dir_all(&dest).is_err() {
        return;
    }
    for f in ["anchor.db", "anchor.db-wal", "anchor.db-shm"] {
        let src = dir.join(f);
        if src.exists() {
            let _ = fs::copy(&src, dest.join(f));
        }
    }
    // 去重（2026-08-06 审计）：一次开发会话重启 30 次，就能把 30 份备份全填成同一秒的快照、
    // 把历史深度压到几小时。库没变过就把这份新目录删掉，别占坑。
    if let (Ok(a), Ok(b)) = (fs::metadata(dir.join("anchor.db")), fs::metadata(dest.join("anchor.db"))) {
        let prev = fs::read_dir(&backups).ok().map(|rd| {
            let mut v: Vec<std::path::PathBuf> = rd.flatten().map(|e| e.path())
                .filter(|p| p.is_dir() && is_stamp_dir(p) && p != &dest).collect();
            v.sort();
            v.last().cloned()
        }).flatten();
        if let Some(p) = prev {
            if let Ok(m) = fs::metadata(p.join("anchor.db")) {
                let same_size = m.len() == a.len() && a.len() == b.len();
                let same_time = match (m.modified(), a.modified()) { (Ok(x), Ok(y)) => x == y, _ => false };
                if same_size && same_time {
                    let _ = fs::remove_dir_all(&dest);
                    return; // 库一模一样，这份没意义
                }
            }
        }
    }
    // 轮换（2026-08-06 修）：**只轮换严格时间戳命名的目录**，其余（手动/标记过的）一律不碰。
    // 旧代码按字母序排全部目录 → `manual-*` 永远排在末尾被保住，反而把真备份删掉。
    // 保 30 份（原 10 份太少）；永久留存靠 archive/ 里的每日 JSON（那边一份都不删）。
    if let Ok(entries) = fs::read_dir(&backups) {
        let mut dirs: Vec<_> = entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_dir() && is_stamp_dir(p))
            .collect();
        dirs.sort(); // 定长时间戳，字母序即时间序
        // 轮换判据（2026-08-06 审计修）：**份数 ∪ 天数**，两条件谁保得多算谁。
        // 只按份数会出事——审计实测 14 份只覆盖 29 小时，隔一夜才发现的问题（8/6 就是）已经轮空了。
        let keep_n = 30usize;
        let cutoff = chrono::Local::now() - chrono::Duration::days(14);
        let cutoff_name = cutoff.format("%Y%m%d-%H%M%S").to_string();
        let n = dirs.len();
        for (i, d) in dirs.iter().enumerate() {
            let recent_by_count = i + keep_n >= n;
            let recent_by_time = d.file_name().and_then(|x| x.to_str())
                .map(|x| x >= cutoff_name.as_str()).unwrap_or(true);
            if !recent_by_count && !recent_by_time {
                let _ = fs::remove_dir_all(d);
            }
        }
    }
}

// 备份目录名必须严格是 YYYYMMDD-HHMMSS，别的名字（manual-…、-BAD-… 等）既不参与轮换也不参与自愈候选。
// 【血的教训 2026-08-06】原来按字母序取"最新"备份，`manual-fix-…-20260704` 里的 m 排在 2026 之后，
// 倒序后它成了第一候选 → 自愈把 7 月 4 日的库盖回主库，一个月的账本/记录/词库瞬间"消失"。
#[cfg(desktop)]
fn is_stamp_dir(p: &std::path::Path) -> bool {
    p.file_name()
        .and_then(|n| n.to_str())
        .map(|n| {
            // 只有两条：长度恰好 15 字节，且第 9 个字节是 '-'、其余全是 ASCII 数字。
            // （曾经在中间多写一句 `n.as_bytes()[8] == b'-'`，被下一行的 all() 完全覆盖 —— 不是 bug，
            //   但会让人以为它在防某种特殊情况，删掉。）
            n.len() == 15
                && n.bytes().enumerate().all(|(i, c)| if i == 8 { c == b'-' } else { c.is_ascii_digit() })
        })
        .unwrap_or(false)
}

// 启动自愈：库坏了（quick_check 不过）就从最近一个健康备份自动恢复。
// SQLite 罕见但会被外部因素（杀毒实时扫描碰 db/-wal、异常断电）搞坏；没有自愈，app 会一直用坏库、悄悄丢数据（实际踩过）。
// 【2026-08-06 修】原来用 READ_ONLY 打开：deploy/任务管理器强杀 anchor 后 -wal 是"热"的，
// 只读模式无法回放 wal → 打开失败 → 被误判成"库损坏" → 触发自愈 → 盖库。
// 改成读写打开，让 SQLite 正常回放 wal；**只有 quick_check 真的不过才算损坏**，
// 打不开（被占用等）一律不当损坏处理——宁可不自愈，也不能误判后拿旧库覆盖。
#[cfg(desktop)]
enum DbState {
    Ok,
    Corrupt,
    Unknown,
}

// 【2026-08-23 补盲区一】原来只有 `Ok(非"ok"字符串) => Corrupt`，`Err(_) => Unknown`。
// 但 SQLite 最常见的一类真损坏——文件头被破坏 / 被别的程序覆写——**根本走不到 quick_check 的结果集**：
// 打开是懒的，第一次查询时才读文件头，直接返回 `Err(SqliteFailure(NotADatabase))`。
// 于是这类真损坏一路被归进 Unknown，而 Unknown 是"绝不动库"，自愈**永远不会触发**。
//
// 分法：只有 SQLITE_NOTADB / SQLITE_CORRUPT 这两个"文件本身不是/不再是合法数据库"的码算 Corrupt。
// SQLITE_BUSY / SQLITE_CANTOPEN / 权限类 / 任何别的码 —— **一律 Unknown**。
// 这个不对称是刻意的，也是 08-06 事故（误判损坏→拿一个月前的备份盖回主库→7 月数据全没）留下的规矩：
//   漏判 = 不自愈 = 用户开着一个坏库，能被发现、能人工救；
//   误判 = 拿旧库覆盖新库 = 不可逆。
// **拿不准的错误码往 Unknown 放**，别往 Corrupt 放。加新码之前先想清楚"它可能只是暂时打不开吗"。
//
// 【仍未覆盖，写在这里免得下一个人以为已经全包了】被截断成 **0 字节**的 anchor.db，
// 在 SQLite 眼里是一个合法的空数据库，quick_check 老老实实返回 "ok" → 判为 DbState::Ok，
// 自愈同样不会触发（随后迁移会在空文件上重建 schema）。要治它得靠"行数/大小骤降"这类启发式，
// 那是另一种误判风险，没有在这一轮动 —— 现有的兜底是 archive_now 里的骤降闸。
#[cfg(desktop)]
fn classify_sqlite_err(e: &rusqlite::Error) -> DbState {
    use rusqlite::ErrorCode;
    match e {
        rusqlite::Error::SqliteFailure(err, _) => match err.code {
            ErrorCode::NotADatabase | ErrorCode::DatabaseCorrupt => DbState::Corrupt,
            _ => DbState::Unknown,
        },
        _ => DbState::Unknown,
    }
}

#[cfg(desktop)]
fn db_state_with(path: &std::path::Path, flags: rusqlite::OpenFlags) -> DbState {
    match rusqlite::Connection::open_with_flags(path, flags) {
        Ok(conn) => {
            let r = conn.query_row("PRAGMA quick_check", [], |x| x.get::<_, String>(0));
            let _ = conn.close();
            match r {
                Ok(s) if s == "ok" => DbState::Ok,
                Ok(_) => DbState::Corrupt,
                Err(e) => classify_sqlite_err(&e),
            }
        }
        // open 本身失败（极少，通常是路径/权限）：同样按错误码分，拿不准就 Unknown
        Err(e) => classify_sqlite_err(&e),
    }
}

// 主库：**必须读写打开**。理由见上面 heal_db_on_startup 前那段注释——只读打不开热 wal，
// 会把"刚被强杀留下的 wal"误判成损坏，那正是 08-06 事故的根因之一。别改这里。
#[cfg(desktop)]
fn db_state(path: &std::path::Path) -> DbState {
    db_state_with(path, rusqlite::OpenFlags::default())
}

// 【2026-08-23 补盲区二】候选备份：**只读**打开。
// 原来这里复用 db_state（读写），而备份目录里连 anchor.db-wal 一起拷了 —— 于是"检测一份备份"
// 这个纯读动作会触发 wal 回放并 checkpoint，**把那份备份自己改掉**。备份的全部价值就是不变，
// 一边找救命稻草一边把稻草改写了，是最不该发生的事。
// 主库不能这么开、备份可以：备份文件不是刚被强杀的进程锁着的那个文件。
// 代价说清楚：若某份备份的 wal 需要回放而只读模式打不开，它会被判成 Unknown → db_healthy=false
// → 这份被跳过，继续找更旧的。方向是安全的（跳过 = 不恢复），但确实可能少用一份可用备份。
#[cfg(desktop)]
fn db_healthy(path: &std::path::Path) -> bool {
    let flags = rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY | rusqlite::OpenFlags::SQLITE_OPEN_NO_MUTEX;
    matches!(db_state_with(path, flags), DbState::Ok)
}

#[cfg(desktop)]
fn heal_db_on_startup(app: &tauri::AppHandle) {
    use std::fs;
    let dir = match app.path().app_config_dir() {
        Ok(d) => d,
        Err(_) => return,
    };
    let db = dir.join("anchor.db");
    let stamp = chrono::Local::now().format("%Y%m%d-%H%M%S").to_string();
    let log = |line: String| append_capped_log(&dir.join("heal.log"), &line);
    if !db.exists() {
        return; // 首次运行
    }
    match db_state(&db) {
        DbState::Ok => return,                    // 健康 → 不动
        DbState::Unknown => {                     // 打不开≠损坏（被占用/权限）：记一笔就走，绝不覆盖
            log(format!("{}: 库暂时打不开（不判定为损坏，不做任何恢复）", stamp));
            return;
        }
        DbState::Corrupt => {}
    }
    // 真损坏：只在**严格时间戳命名**的备份里找最新的健康份
    let backups = dir.join("backups");
    let mut cands: Vec<std::path::PathBuf> = match fs::read_dir(&backups) {
        Ok(e) => e
            .flatten()
            .map(|x| x.path())
            .filter(|p| p.is_dir() && is_stamp_dir(p))
            .collect(),
        Err(_) => return,
    };
    cands.sort();
    cands.reverse(); // 定长时间戳：字母倒序＝时间新→旧
    // 安全闸（2026-08-06）：备份比坏库自身还老 3 天以上 → 拒绝自动恢复。
    // 静默把用户回滚一个月，比留着坏库让人发现严重得多——宁可停在这里报警。
    let db_age = fs::metadata(&db).and_then(|m| m.modified()).ok();
    for c in cands {
        let cand_db = c.join("anchor.db");
        if !cand_db.exists() || !db_healthy(&cand_db) {
            continue;
        }
        let name = c.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
        if let (Some(dbt), Ok(bt)) = (db_age, fs::metadata(&cand_db).and_then(|m| m.modified())) {
            if let Ok(gap) = dbt.duration_since(bt) {
                if gap.as_secs() > 3 * 86_400 {
                    log(format!("{}: 库损坏，但最新健康备份 {} 比它旧 {} 天——已停手不恢复，请人工处理", stamp, name, gap.as_secs() / 86_400));
                    return;
                }
            }
        }
        // 封存而非销毁（2026-08-06 审计）：WAL 里可能装着还没 checkpoint 进主库的已提交事务。
        // 若 quick_check 正是因 checkpoint 路径坏了才不过，WAL 就是最新数据的唯一副本。
        //
        // 【2026-08-13 修 · 封存失败仍然覆盖】原来这里是 `let _ = fs::rename(...)` —— 错误被吞掉，
        // 紧接着 `let _ = fs::copy(...)` 无条件覆盖。08-12 10:02:52 真的踩中了：heal.log 白纸黑字写着
        // "坏库存为 anchor.db.corrupt-20260812-100252"，而那个文件**全盘不存在**——rename 失败
        // （刚被强杀的进程还锁着文件），copy 照跑，坏库连同 WAL 里唯一那份新数据被冲掉，
        // 事后想人工抢救都没得救，日志还显示"已封存"。
        //
        // 现在：封存不成功就**中止恢复**。留着坏库让人处理，永远好过"既丢数据又丢证据"。
        // 自愈的底线不是"一定要把 app 救活"，是"绝不让一次误判变成不可逆的损失"。
        let quarantine = dir.join(format!("anchor.db.corrupt-{}", stamp));
        if let Err(e) = fs::rename(&db, &quarantine) {
            log(format!(
                "{}: 库损坏，但**封存坏库失败**（{}）——已中止恢复，主库原样保留未被覆盖。\
                 多半是文件仍被占用：请先完全退出 anchor（托盘右键退出），再重开一次。",
                stamp, e
            ));
            return;
        }
        // 主库已经挪走，wal/shm 再尽力搬（它们搬不动不影响"证据已保住"这件事）
        for f in ["anchor.db-wal", "anchor.db-shm"] {
            let src = dir.join(f);
            if src.exists() {
                let suffix = f.trim_start_matches("anchor.db-");
                let _ = fs::rename(&src, dir.join(format!("anchor.db.corrupt-{}-{}", stamp, suffix)));
            }
        }
        // 复制也要判错：失败的话主库现在是**空缺**状态，必须让人知道，不能静默
        if let Err(e) = fs::copy(&cand_db, &db) {
            log(format!(
                "{}: 坏库已封存为 anchor.db.corrupt-{}，但从备份 {} 复制失败（{}）——\
                 主库当前缺失，请手工把该备份的 anchor.db 拷回来。",
                stamp, stamp, name, e
            ));
            return;
        }
        log(format!("{}: 库损坏，已从备份 {} 恢复（坏库存为 anchor.db.corrupt-{}，**别删，里面可能有最新数据**）", stamp, name, stamp));
        // 10-15 审计：原来只写 heal.log，界面上什么都不说，用户不知道回到了哪一天。留一条给前端（HealNotice.tsx 显示红条）
        if let Err(e) = write_heal_notice(&db, &stamp, &name) {
            log(format!("{}: 恢复提示没写进库（{}）——界面上不会出红条，看这份 heal.log", stamp, e));
        }
        return;
    }
    log(format!("{}: 库损坏但没找到可用的健康备份", stamp));
}

// 自愈恢复成功后：在**恢复好的主库**里写 sync_kv「anchor:healNotice」＝{when, backup, lostSince, corrupt}。
// 前端启动后直接查这一行（不进 syncKv 的同步白名单，手机也不带），用户点「知道了」后前端写 dismissed。
// 只动刚拷过来的那份主库，备份和坏库都不碰；建表语句就是 0092 迁移本身（IF NOT EXISTS，迁移再跑也不冲突）。
#[cfg(desktop)]
fn write_heal_notice(db: &std::path::Path, stamp: &str, backup: &str) -> Result<(), String> {
    // 20261015-093012 → 2026-10-15 09:30（两个名字都是严格时间戳，ASCII）
    let fmt = |s: &str| if s.len() == 15 { format!("{}-{}-{} {}:{}", &s[0..4], &s[4..6], &s[6..8], &s[9..11], &s[11..13]) } else { s.to_string() };
    let v = serde_json::json!({
        "when": fmt(stamp), "backup": backup, "lostSince": fmt(backup),
        "corrupt": format!("anchor.db.corrupt-{}", stamp),
    }).to_string();
    let conn = rusqlite::Connection::open(db).map_err(|e| e.to_string())?;
    conn.execute_batch(SYNC_KV_SQL).map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO sync_kv (k, v, ts) VALUES ('anchor:healNotice', ?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts",
        rusqlite::params![v, chrono::Local::now().timestamp_millis()],
    ).map_err(|e| e.to_string())?;
    conn.close().map_err(|(_, e)| e.to_string())
}

// 【2026-08-23 删 · dock_sidebar】它是 commands.rs 里 dock_and_show_sidebar 逐行重复的第二份拷贝
// （少一句 set_focus 和一次 emit），两份都 #[allow(dead_code)]、都对着一个**已不存在**的
// "sidebar" 窗口空转。同一段代码存在两份是它们双双活到今天的原因：删任何一份都"还剩一份"，
// 看起来就不像死代码。整体删除，理由见 commands.rs 对应位置。

// 诊断日志：把一行信息**追加**到 app_config_dir/diag.log（排查迁移/连接失败用）。
// 原来是覆盖写，日志里永远只剩最后一行；改成追加后走 append_capped_log 限长，别再造第二个无限长的日志。
#[tauri::command]
fn write_diag(app: tauri::AppHandle, msg: String) {
    if let Ok(dir) = app.path().app_config_dir() {
        let _ = std::fs::create_dir_all(&dir);
        let stamp = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
        append_capped_log(&dir.join("diag.log"), &format!("[{stamp}] {msg}"));
    }
}
