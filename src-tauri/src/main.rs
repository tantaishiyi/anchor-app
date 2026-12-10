// 始终不弹控制台黑窗（debug 版也藏；日志走 diag.log，不靠 stdout）
#![windows_subsystem = "windows"]

fn main() {
    anchor_lib::run()
}
