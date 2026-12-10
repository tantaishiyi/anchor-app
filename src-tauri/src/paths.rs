// 项目根目录（sidecar/、media/ 所在的文件夹）在运行时找。
// 10-11：原来 6 处直接用 env!("CARGO_MANIFEST_DIR")，那是**编译时**的路径——在临时 worktree 里编译、部署后删掉 worktree，
// 朗读、体检、教材原页、视频片段、现场取材、手机音频就全找不到文件（朗读报 can't open file …\_tmp\wt-deploy\…）。
// 现在：从 exe 往上找第一个有 sidecar/ 的文件夹（bin\Anchor.exe → 仓库根；开发时 src-tauri\target\debug\anchor.exe → 仓库根）；
// exe 不在仓库里（Packages 那份副本）时，先试编译时路径，再试 %USERPROFILE%\anchor。
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

fn has_sidecar(d: &Path) -> bool { d.join("sidecar").is_dir() }

pub fn root() -> &'static Path {
    static ROOT: OnceLock<PathBuf> = OnceLock::new();
    ROOT.get_or_init(|| {
        let built = Path::new(env!("CARGO_MANIFEST_DIR")).join("..");
        std::env::current_exe().ok()
            .and_then(|exe| exe.ancestors().skip(1).find(|d| has_sidecar(d)).map(Path::to_path_buf))
            .or_else(|| Some(built.clone()).filter(|d| has_sidecar(d)))
            .or_else(|| std::env::var_os("USERPROFILE").map(|h| PathBuf::from(h).join("anchor")).filter(|d| has_sidecar(d)))
            .unwrap_or(built)
    })
}
pub fn sidecar(name: &str) -> PathBuf { root().join("sidecar").join(name) }
pub fn media(rel: &str) -> PathBuf { root().join("media").join(rel) }
