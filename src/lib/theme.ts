// 黑夜模式（2026-10-15）。三档：跟随系统／浅色／深色，存 localStorage（每台设备自己的偏好，不进同步）。
// 生效方式：<html data-theme="dark"> ＋ class="dark"（tailwind 的 darkMode:'class'）；颜色在 dark.css 里按 data-theme 换一套 token。
// 所有窗口（主窗、番茄钟、专注、推送、check-in）都在 App.tsx 一开始调 initTheme()；别的窗口改了设置，靠 storage 事件跟着变。
export type ThemePref = 'system' | 'light' | 'dark';
const KEY = 'anchor:theme';
export const THEME_LABEL: Record<ThemePref, string> = { system: '跟随系统', light: '浅色', dark: '深色' };

export function themePref(): ThemePref {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; }
}
const media = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null);
export const isDark = (p = themePref()) => p === 'dark' || (p === 'system' && !!media()?.matches);

export function applyTheme(): void {
  const el = document.documentElement, dark = isDark();
  el.dataset.theme = dark ? 'dark' : 'light';
  el.classList.toggle('dark', dark);
  el.style.colorScheme = dark ? 'dark' : 'light';
  // 手机版状态栏颜色（mobile.html 的 theme-color）跟着换
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121715' : '#2f5d45');
}
export function setThemePref(p: ThemePref): void {
  try { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch { /* 存不下就只改这一次 */ }
  applyTheme();
  window.dispatchEvent(new CustomEvent('anchor:theme'));
}
let started = false;
export function initTheme(): void {
  applyTheme();
  if (started) return;
  started = true;
  media()?.addEventListener?.('change', applyTheme);                         // 系统切深浅色时跟着变
  window.addEventListener('storage', e => { if (e.key === KEY) applyTheme(); });   // 别的窗口改了设置
}
