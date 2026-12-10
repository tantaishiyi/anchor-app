import { useEffect, useState } from 'react';
import { JAPANESE_VOICES, japaneseVoice, speak, stopSpeaking } from '../lib/speak';

export function JapaneseVoiceSelect() {
  const [voice, setVoice] = useState(japaneseVoice);
  useEffect(() => {
    const sync = () => setVoice(japaneseVoice());
    window.addEventListener('anchor:japaneseVoice', sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener('anchor:japaneseVoice', sync); window.removeEventListener('storage', sync); };
  }, []);
  return <label>日语配音 <select aria-label="日语配音" value={voice} onChange={e => {
    stopSpeaking(); localStorage.setItem('anchor:japaneseVoice', e.target.value); setVoice(japaneseVoice()); window.dispatchEvent(new Event('anchor:japaneseVoice'));
  }}>{Object.entries(JAPANESE_VOICES).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select>
    <small style={{ color: 'var(--ink-3, #858779)', marginLeft: 6 }}>自然语音首次需联网，听过后可离线</small>
  </label>;
}
export function JapaneseSpeechButton({ text }: { text: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <span onClick={e => e.stopPropagation()} style={{ fontSize: 12 }}>
    <button disabled={busy} title="朗读日语" onClick={async () => {
      setBusy(true); setError('');
      try { await speak(text); }
      catch (e) { setError(`朗读失败：${String(e).slice(0, 150)}。可重试，或在词库切换系统离线语音。`); }
      finally { setBusy(false); }
    }} style={{ border: 0, borderRadius: 8, background: 'var(--brand-soft, #e7f1de)', color: 'var(--ink)', padding: '5px 9px', cursor: 'pointer' }}>{busy ? '准备语音…' : '🔊 听'}</button>
    {error && <span role="alert" style={{ display: 'block', maxWidth: 260, color: 'var(--bad, #a13b31)', whiteSpace: 'normal' }}>{error}</span>}
  </span>;
}
