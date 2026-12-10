// 番茄钟小窗（2026-10-13）：右下角、带提示音。。
// 前端（label=timer 的窗口自己）每秒算状态，阶段变了才调这里摆位置：学习＝右下角小条，休息＝屏幕正中大一点，没在学＝藏起来。
// 跟推送小窗一样：show 但不 set_focus（不吃用户正在打的字）；藏起来前先摘置顶（不然全屏视频会被反复拉出独占模式）。
use tauri::{AppHandle, Manager};

#[tauri::command]
pub fn timer_place(app: AppHandle, mode: String) -> Result<(), String> {
    let w = app.get_webview_window("timer").ok_or("计时窗口不存在")?;
    if mode == "hide" {
        let _ = w.set_always_on_top(false);
        let _ = w.hide();
        return Ok(());
    }
    let (lw, lh) = if mode == "rest" { (420.0, 230.0) } else { (340.0, 124.0) };   // 10-14：小条容易忽略 → 放大
    let _ = w.set_size(tauri::LogicalSize::new(lw, lh));
    if let Ok(Some(mon)) = w.primary_monitor() {
        let ms = mon.size();
        let s = mon.scale_factor();
        let (ww, wh) = ((lw * s) as i32, (lh * s) as i32);
        let (x, y) = if mode == "rest" {
            ((ms.width as i32 - ww) / 2, (ms.height as i32 - wh) / 2)
        } else {
            let m = (12.0 * s) as i32;
            let taskbar = (52.0 * s) as i32;
            (ms.width as i32 - ww - m, ms.height as i32 - wh - m - taskbar)
        };
        let _ = w.set_position(tauri::PhysicalPosition::new(x.max(0), y.max(0)));
    }
    if !w.is_visible().unwrap_or(false) {
        w.show().map_err(|e| e.to_string())?;
    }
    let _ = w.set_always_on_top(false);
    let _ = w.set_always_on_top(true);
    Ok(())
}

// 专注页独立窗口（10-14）：从主窗口「在新窗口打开」叫出来，关掉只是隐藏
#[tauri::command]
pub fn focus_open(app: AppHandle) -> Result<(), String> {
    let w = app.get_webview_window("focus").ok_or("专注窗口不存在")?;
    let _ = w.unminimize();
    w.show().map_err(|e| e.to_string())?;
    let _ = w.set_focus();
    Ok(())
}

// 12-02 排序口诀独立窗口（做排序时要对着看，所以可单独拿出来）：窗口在 tauri.conf.json 预先建好、隐藏，这里显示
#[tauri::command]
pub fn guide_open(app: AppHandle) -> Result<(), String> {
    let w = app.get_webview_window("guide").ok_or("排序口诀窗口不存在")?;
    let _ = w.unminimize();
    w.show().map_err(|e| e.to_string())?;
    let _ = w.set_focus();
    Ok(())
}

// 提示音：系统「信息」提示音（音量跟着系统设置）。网页里放声音要先点过页面才放得出来，不可靠
// （windows-sys 里 MessageBeep 要另开 Win32_System_Diagnostics_Debug 特性，为一个函数不值得改依赖：直接声明 user32 的这一个函数）
#[cfg(windows)]
#[link(name = "user32")]
extern "system" {
    fn MessageBeep(utype: u32) -> i32;
}

#[tauri::command]
pub fn chime() {
    #[cfg(windows)]
    unsafe {
        MessageBeep(0x40); // MB_ICONASTERISK：系统「信息」提示音
    }
}
