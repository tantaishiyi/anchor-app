import { invoke } from '@tauri-apps/api/core';

export const JAPANESE_VOICES = { 'ja-JP-NanamiNeural': '自然女声 · Nanami', 'ja-JP-KeitaNeural': '自然男声 · Keita', system: '系统日语 · 离线' };
export type JapaneseVoice = keyof typeof JAPANESE_VOICES;
export function japaneseVoice(): JapaneseVoice {
  const v = localStorage.getItem('anchor:japaneseVoice');
  return v && Object.prototype.hasOwnProperty.call(JAPANESE_VOICES, v) ? v as JapaneseVoice : 'ja-JP-NanamiNeural';
}
let serial = 0;
let playing: HTMLAudioElement | null = null;
export function stopSpeaking(): void {
  serial++;
  if (playing) { playing.pause(); playing.removeAttribute('src'); playing.load(); playing = null; }
  window.speechSynthesis?.cancel();
}
export function pronunciation(text: string): string {
  // 单词明确标了假名时尊重该读音（何時(いつ)不能又让TTS猜成なんじ）。
  const reading = text.trim().match(/^[^()（）]+[（(]([ぁ-ゖァ-ヺー・／\s]+)[）)]$/)?.[1];
  return (reading || text).replace(/《[^》]*》/g, '').replace(/[（(][^）)]*[）)]/g, '').replace(/[〜～]/g, '').trim();
}
// quick（11-09）：答完自动读的用它——自然语音不到 QUICK_MS 还没好（这句没合成过），
// 先用系统日语语音马上读，自然语音在后台照样合成完，下回就是快路。手点「🔊 听」不加，照旧等自然语音
const QUICK_MS = 900;
export async function speak(text: string, opts: { quick?: boolean } = {}): Promise<void> {
  stopSpeaking();
  if (window.dispatchEvent) window.dispatchEvent(new Event('anchor:speech-start'));
  const request = serial;
  const clean = pronunciation(text);
  if (!clean) throw new Error('没有可朗读的日语');
  const voice = japaneseVoice();
  if (voice === 'system') return systemSpeak(clean);
  // 10-15：在线合成（edge）偶尔连不上（wss 失败），原来直接抛错、自动朗读那里吞掉错误 → 一片安静。
  // 现在自然语音任何一步失败，都改用系统日语语音（离线）读出来
  try { await naturalSpeak(clean, voice, request, !!opts.quick); }
  catch (e) { if (request !== serial) return; try { await systemSpeak(clean); } catch { throw e; } }
}
function systemSpeak(clean: string): Promise<void> {
  const synth = window.speechSynthesis;
  const all = synth?.getVoices().filter(v => v.lang.toLowerCase().startsWith('ja')) ?? [];
  // 本机装的（Haruka／Ayumi／Sayaka）马上出声，排前面；在线的要联网
  const ja = all.find(v => v.localService) ?? all[0];
  if (!ja) return Promise.reject(new Error('未找到系统日语语音，请选择自然语音'));
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = 'ja-JP'; u.voice = ja; u.rate = 0.95;
  return new Promise<void>((resolve, reject) => { u.onend = () => resolve(); u.onerror = e => e.error === 'canceled' || e.error === 'interrupted' ? resolve() : reject(new Error('系统语音播放失败')); synth.speak(u); });
}
async function naturalSpeak(clean: string, voice: JapaneseVoice, request: number, quick: boolean): Promise<void> {
  // 10-09：「准备语音…」太慢。原来每次都要启动一个 Python 去查缓存/合成（光启动就一两秒）。
  // 现在先按 japanese_tts.py 的同一规则算出缓存文件名，直接让本地音频服务播；没缓存（404）才走 Python 合成。
  type Srv = { running: boolean; port: number; token: string };
  const url = (srv: Srv, p: string) => `http://127.0.0.1:${srv.port}/audio?p=${encodeURIComponent(p)}&k=${srv.token}`;
  const dir = localStorage.getItem(TTS_DIR);
  if (dir) {   // 快路：知道缓存目录才走；第一次还是走下面原来的顺序（合成→取服务→播放）
    const srv = await invoke<Srv>('phone_server_info');
    if (request !== serial) return;
    if (srv.running) {
      const a = new Audio(url(srv, `${dir}\\${await ttsKey(voice, clean)}.mp3`));
      playing = a;
      try { await a.play(); return; } catch { if (request !== serial) return; /* 没缓存：下面合成 */ }
    }
  }
  // 没缓存：后台已经在合成这句（题一出来就预合成了）就等那一份，不再另起一个 Python 重复合成
  const pending = synth(clean, voice);
  let path: string | null;
  if (quick) {
    path = await Promise.race([pending, new Promise<null>(r => setTimeout(() => r(null), QUICK_MS))]);
    if (request !== serial) return;
    if (!path) {
      pending.catch(() => undefined);   // 合成照样做完，下回走快路
      try { return await systemSpeak(clean); } catch { path = await pending; }   // 没有系统日语语音：只好等自然语音
    }
  } else path = await pending;
  if (request !== serial) return;
  const srv = await invoke<Srv>('phone_server_info');
  if (request !== serial) return;
  if (!srv.running) throw new Error('本地音频服务未启动，请重启 Anchor');
  const a = new Audio(url(srv, path));
  playing = a;
  await a.play();
}
const TTS_DIR = 'anchor:ttsDir';
// 10-16：没缓存过的词要现合成（在线自然语音，启动 Python＋联网要 1–3 秒）。
// 刷词时把队里后面几个词先合成好（一个一个来、在后台），轮到时走上面的快路直接播。失败的不记，下次再试
// 11-09：实测一个没合成过的词 1.8–2.5 秒（Python 启动约 0.3 秒＋联网）。原来一条一条排队合成，答得快就赶不上；
// 现在同一句只合成一次（读和预合成共用 inflight 里那一份），预合成同时跑两路
const warmed = new Set<string>();
const inflight = new Map<string, Promise<string>>();
function synth(clean: string, voice: JapaneseVoice): Promise<string> {
  const k = voice + '|' + clean;
  let p = inflight.get(k);
  if (!p) {
    p = invoke<string>('japanese_audio', { text: clean, voice }).then(path => {
      try { if (typeof path === 'string' && path.includes('\\')) localStorage.setItem(TTS_DIR, path.slice(0, path.lastIndexOf('\\'))); } catch { /* ignore */ }
      return path;
    }).finally(() => inflight.delete(k));
    inflight.set(k, p);
  }
  return p;
}
const WARM_LANES = 2;
const waiting: [string, JapaneseVoice][] = [];
let lanes = 0;
function pump(): void {
  while (lanes < WARM_LANES && waiting.length) {
    const [clean, voice] = waiting.shift()!;
    lanes++;
    synth(clean, voice).catch(() => { warmed.delete(voice + '|' + clean); }).finally(() => { lanes--; pump(); });
  }
}
export function prefetchSpeech(texts: string[]): void {
  const voice = japaneseVoice();
  if (voice === 'system') return;   // 系统语音本来就不用合成
  for (const t of texts) {
    const clean = pronunciation(t), k = voice + '|' + clean;
    if (!clean || warmed.has(k)) continue;
    warmed.add(k);
    waiting.push([clean, voice]);
  }
  pump();
}
// 和 sidecar/japanese_tts.py 一致：sha256(json.dumps([voice, RATE, text], ensure_ascii=False))，Python 默认分隔符是 ", "
async function ttsKey(voice: string, text: string): Promise<string> {
  const s = `[${JSON.stringify(voice)}, ${JSON.stringify('-5%')}, ${JSON.stringify(text)}]`;
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
