// 前台窗口 + 键鼠空闲采样（v1.5 被动信号）。
// 只读中性事实：当前前台进程名、窗口标题、距上次键鼠输入的秒数。
// 不评判、不归类——归类与一键标注由前端按「记录不评判」的治理规矩做。仅 Windows 实现。

#[derive(serde::Serialize, Default)]
pub struct ActivitySample {
    pub process: String, // 规范化进程名（小写、去 .exe），如 "chrome" / "anchor"
    pub title: String,   // 前台窗口标题（可能为空；仅本机，喂 AI 前由前端聚合）
    pub idle_secs: u64,  // 距上次键鼠输入的秒数（空闲检测，用于修漂移误判）
}

#[cfg(windows)]
#[tauri::command]
pub fn sample_activity() -> ActivitySample {
    use windows_sys::Win32::Foundation::{CloseHandle, MAX_PATH};
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowTextW, GetWindowThreadProcessId,
    };

    let mut out = ActivitySample::default();
    unsafe {
        let hwnd = GetForegroundWindow();
        if !hwnd.is_null() {
            // 窗口标题
            let mut buf = [0u16; 512];
            let n = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
            if n > 0 {
                out.title = String::from_utf16_lossy(&buf[..n as usize]);
            }
            // 进程名：HWND → PID → 可执行文件全路径 → 文件名去扩展名小写
            let mut pid: u32 = 0;
            GetWindowThreadProcessId(hwnd, &mut pid);
            if pid != 0 {
                let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
                if !h.is_null() {
                    let mut name = [0u16; MAX_PATH as usize];
                    let mut len = name.len() as u32;
                    if QueryFullProcessImageNameW(h, 0, name.as_mut_ptr(), &mut len) != 0 {
                        let full = String::from_utf16_lossy(&name[..len as usize]);
                        let base = full
                            .rsplit(|c| c == '\\' || c == '/')
                            .next()
                            .unwrap_or(&full);
                        let stem = base.strip_suffix(".exe").unwrap_or(base);
                        let stem = stem.strip_suffix(".EXE").unwrap_or(stem);
                        out.process = stem.to_lowercase();
                    }
                    CloseHandle(h);
                }
            }
        }
        // 键鼠空闲秒数：GetTickCount 现在 - 最后输入时刻
        let mut lii = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut lii) != 0 {
            out.idle_secs = (GetTickCount().wrapping_sub(lii.dwTime) / 1000) as u64;
        }
    }
    out
}

// 非 Windows 占位：本 app 只在 Windows 运行，仅为跨平台 cargo check 不报错。
#[cfg(not(windows))]
#[tauri::command]
pub fn sample_activity() -> ActivitySample {
    ActivitySample::default()
}
