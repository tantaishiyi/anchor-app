use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};

// 创建系统托盘：打开主窗口 / 快速 check-in / 三档暂停 / 立刻恢复 / 退出
// 【2026-08-12】托盘右键需要「暂停 90 分钟 / 360 分钟」，因为用户可能在上课。
// 点滴学习那条推送会居中、必须手动关，逃生口就必须同样好按——否则上课时它会变成灾难。
// 90 分钟 = 一节课，360 分钟 = 半天。单位改成**分钟**（原来只能整小时，装不下 90）。
pub fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let open_i = MenuItem::with_id(app, "open", "打开主窗口", true, None::<&str>)?;
    let checkin_i = MenuItem::with_id(app, "checkin", "快速 check-in", true, None::<&str>)?;
    let pause60_i = MenuItem::with_id(app, "pause60", "暂停提醒 60 分钟", true, None::<&str>)?;
    let pause90_i = MenuItem::with_id(app, "pause90", "暂停提醒 90 分钟（一节课）", true, None::<&str>)?;
    let pause360_i = MenuItem::with_id(app, "pause360", "暂停提醒 360 分钟（半天）", true, None::<&str>)?;
    let resume_i = MenuItem::with_id(app, "resume", "立刻恢复提醒", true, None::<&str>)?;
    let quit_i = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&open_i, &checkin_i, &pause60_i, &pause90_i, &pause360_i, &resume_i, &quit_i],
    )?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("锚 Anchor")
        .menu(&menu)
        .show_menu_on_left_click(false);

    // 用应用图标作为托盘图标（dev 下可能为 None，缺省则不设）
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_window(app, "main"),
            "checkin" => show_window(app, "checkin"),
            // 暂停提醒：通知前端设置暂停（单位：**分钟**）
            "pause60" => {
                let _ = app.emit("pause-reminders-min", 60u32);
            }
            "pause90" => {
                let _ = app.emit("pause-reminders-min", 90u32);
            }
            "pause360" => {
                let _ = app.emit("pause-reminders-min", 360u32);
            }
            "resume" => {
                let _ = app.emit("pause-reminders-min", 0u32); // 0 = 立刻恢复
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            // 左键单击托盘图标 = 打开主窗口
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_window(tray.app_handle(), "main");
            }
        })
        .build(app)?;

    Ok(())
}

fn show_window(app: &AppHandle, label: &str) {
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
