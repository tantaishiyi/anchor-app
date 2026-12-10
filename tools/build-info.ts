import { execFileSync } from 'node:child_process';
export function buildInfo() {
  let revision = 'unknown';
  try {
    revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
    if (execFileSync('git', ['diff', '--name-only', '--', 'src', 'src-tauri', 'vite.config.ts', 'vite.mobile.config.ts'], { encoding: 'utf8' }).trim()) revision += '-modified';
  } catch { /* 无 Git 的源码包也能构建；不能伪造版本。 */ }
  return { revision, builtAt: new Date().toISOString() };
}
