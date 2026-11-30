import { useState, type ReactNode } from 'react';
import { backend, type MediaInfo, type MessagePK } from '../../api';
import { t } from '../../i18n';
import { voiceToWav } from '../../lib/wav';
import { toastError } from '../../stores/toasts';
import { VoiceSetupDialog } from './VoiceSetup';

// Voice and video notes to text, on this computer. The window decodes the sound (Opus or the
// note's AAC) to WAV, Go runs whisper. The first time, it asks to download the engine.
export function useTranscript(
  pk: MessagePK,
  media: MediaInfo,
): { text: string; busy: boolean; start: () => void; dialog: ReactNode } {
  const url = backend.media.url(pk);
  const [text, setText] = useState(media.transcript ?? '');
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);

  const run = async () => {
    if (!url || busy) return;
    try {
      const st = await backend.voice.state();
      if (!st.ready) {
        setSetup(true);
        return;
      }
      setBusy(true);
      setText(await backend.voice.transcribe(pk, await voiceToWav(url), 'auto'));
    } catch (e) {
      toastError(e, t('Couldn’t transcribe'));
    } finally {
      setBusy(false);
    }
  };

  const dialog = setup ? (
    <VoiceSetupDialog
      onClose={() => setSetup(false)}
      onReady={() => {
        setSetup(false);
        void run();
      }}
    />
  ) : null;

  return { text, busy, start: () => void run(), dialog };
}

// where a pointer is along an element, 0..1
export function fraction(x: number, rect: DOMRect): number {
  return rect.width > 0 ? Math.min(1, Math.max(0, (x - rect.left) / rect.width)) : 0;
}

// moves a media element to frac of its length, loading its length first if it hasn't yet
export function seekMedia(el: HTMLMediaElement, frac: number, fallback?: number) {
  const go = () => {
    const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (fallback ?? 0);
    if (d > 0) el.currentTime = Math.min(d, Math.max(0, frac * d));
  };
  if (el.readyState >= 1) go();
  else {
    el.addEventListener('loadedmetadata', go, { once: true });
    el.preload = 'metadata';
    el.load();
  }
}
