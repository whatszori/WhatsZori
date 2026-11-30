import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Captions, Pause, Play, VolumeX } from 'lucide-react';
import { backend, type MediaInfo, type MessagePK } from '../../api';
import { formatDuration } from '../../lib/format';
import { Spinner } from '../../ui';
import { seekMedia, useTranscript } from '../voice/useTranscript';
import './RoundVideo.css';

import { t } from '../../i18n';
const SIZE = 240;
// a bit bigger while it plays, easier to watch
const BIG = 288;
// the ring, in viewBox units (the svg scales with the circle)
const VIEW = 240;
const RING = 4;
// how far in from the edge a press counts as "on the ring" (px)
const GRAB = 26;

// only one video note talks at a time; starting another one sends the previous back to preview
let current: HTMLVideoElement | null = null;
const SILENCE = 'wz-silence';

type Mode = 'preview' | 'playing' | 'paused';

// 0..1 around the circle, clockwise from the top
function angleAt(e: PointerEvent, rect: DOMRect): number {
  const dx = e.clientX - (rect.left + rect.width / 2);
  const dy = e.clientY - (rect.top + rect.height / 2);
  const a = Math.atan2(dx, -dy);
  return (a < 0 ? a + 2 * Math.PI : a) / (2 * Math.PI);
}

function onRing(e: PointerEvent, rect: DOMRect): boolean {
  const r = rect.width / 2;
  const d = Math.hypot(e.clientX - (rect.left + r), e.clientY - (rect.top + r));
  return d > r - GRAB && d <= r + 4;
}

// A video note ("кружок"): loops silently while it's on screen, like on the phone. A click plays it
// from the start with sound, a little bigger, with a progress ring; dragging along the ring seeks,
// another click pauses.
export function RoundVideo({ pk, media }: { pk: MessagePK; media: MediaInfo }) {
  const url = backend.media.url(pk);
  const thumb = backend.media.url(pk, true);
  const box = useRef<HTMLButtonElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>('preview');
  const [progress, setProgress] = useState(0);
  const [left, setLeft] = useState(media.duration ?? 0);
  // the real length once the video says it (the message's own figure is rounded)
  const [length, setLength] = useState(media.duration ?? 0);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  // while dragging the ring: where the pointer is (0..1)
  const [drag, setDrag] = useState<number | null>(null);
  const dragged = useRef(false);
  const usable = url !== '' && !failed;
  const { text, busy, start: transcribe, dialog } = useTranscript(pk, media);

  // the silent preview only runs while the circle is on screen
  useEffect(() => {
    const el = box.current;
    if (!el || !url) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, [url]);

  useEffect(() => {
    const v = video.current;
    if (!v || mode !== 'preview') return;
    v.muted = true;
    v.loop = true;
    if (visible) void v.play().catch(() => {});
    else v.pause();
  }, [visible, mode]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const silence = () => {
      v.muted = true;
      v.currentTime = 0;
      setMode('preview');
      setProgress(0);
      setLeft(media.duration ?? 0);
    };
    v.addEventListener(SILENCE, silence);
    return () => {
      v.removeEventListener(SILENCE, silence);
      if (current === v) current = null;
    };
  }, [media.duration]);

  const click = () => {
    // the end of a drag along the ring isn't a click
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    const v = video.current;
    if (!v || !usable) return;
    if (mode === 'playing') {
      v.pause();
      setMode('paused');
      return;
    }
    if (current && current !== v) current.dispatchEvent(new Event(SILENCE));
    current = v;
    if (mode === 'preview') v.currentTime = 0;
    v.loop = false;
    v.muted = false;
    setMode('playing');
    void backend.messages.played(pk).catch(() => {});
    void v.play().catch(() => setMode('paused'));
  };

  const seekable = usable && mode !== 'preview';
  const seek = (frac: number) => {
    const v = video.current;
    if (!v) return;
    setProgress(frac);
    if (v.duration > 0) setLeft(v.duration * (1 - frac));
    seekMedia(v, frac, media.duration);
  };

  const big = mode !== 'preview';
  const size = big ? BIG : SIZE;
  const shown = drag ?? progress;
  const r = VIEW / 2 - RING / 2 - 1;
  const circ = 2 * Math.PI * r;
  // the knob, in the svg's (rotated, starting at 3 o'clock) coordinates
  const kx = VIEW / 2 + r * Math.cos(2 * Math.PI * shown);
  const ky = VIEW / 2 + r * Math.sin(2 * Math.PI * shown);

  return (
    <div className="wz-round-wrap" style={{ width: size }}>
      <div className="wz-round-holder" style={{ width: size }}>
        <button
          ref={box}
          type="button"
          className={`wz-round wz-round--${mode}${drag !== null ? ' wz-round--dragging' : ''}`}
          style={{ backgroundImage: url ? `url("${thumb}")` : undefined }}
          onClick={click}
          onPointerDown={(e) => {
            if (!seekable || e.button !== 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (!onRing(e, rect)) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragged.current = true;
            setDrag(angleAt(e, rect));
          }}
          onPointerMove={(e) => {
            if (drag === null) return;
            setDrag(angleAt(e, e.currentTarget.getBoundingClientRect()));
          }}
          onPointerUp={(e) => {
            if (drag === null) return;
            seek(angleAt(e, e.currentTarget.getBoundingClientRect()));
            setDrag(null);
          }}
          onPointerCancel={() => {
            setDrag(null);
            dragged.current = false;
          }}
          onKeyDown={(e) => {
            const d = length;
            if (!seekable || !d || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
            e.preventDefault();
            seek(Math.min(1, Math.max(0, progress + (e.key === 'ArrowLeft' ? -5 : 5) / d)));
          }}
          aria-label={
            mode === 'playing'
              ? t('Pause video message')
              : t('Play video message, {0}', { 0: formatDuration(media.duration ?? 0) })
          }
        >
          {usable && (
            <video
              ref={video}
              className="wz-round__video"
              src={url}
              muted
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (Number.isFinite(d) && d > 0) setLength(d);
              }}
              onTimeUpdate={(e) => {
                if (mode === 'preview') return;
                const v = e.currentTarget;
                if (v.duration > 0) {
                  setProgress(v.currentTime / v.duration);
                  setLeft(v.duration - v.currentTime);
                }
              }}
              onEnded={(e) => e.currentTarget.dispatchEvent(new Event(SILENCE))}
              onError={() => setFailed(true)}
            />
          )}
          {big && (
            <svg className="wz-round__ring" viewBox={`0 0 ${VIEW} ${VIEW}`} aria-hidden="true">
              <circle className="wz-round__ring-bg" cx={VIEW / 2} cy={VIEW / 2} r={r} />
              <circle
                className="wz-round__ring-fg"
                cx={VIEW / 2}
                cy={VIEW / 2}
                r={r}
                strokeDasharray={circ}
                strokeDashoffset={circ * (1 - shown)}
              />
              <circle className="wz-round__knob" cx={kx} cy={ky} r={RING + 2} />
            </svg>
          )}
          {(mode === 'paused' || !usable) && (
            <span className="wz-round__center" aria-hidden="true">
              <Play size={22} fill="currentColor" />
            </span>
          )}
          <span className="wz-round__badge">
            {mode === 'preview' && usable && <VolumeX size={12} />}
            {mode === 'playing' && <Pause size={11} fill="currentColor" />}
            {formatDuration(
              Math.max(
                0,
                Math.round(drag !== null ? length * (1 - drag) : left),
              ),
            )}
          </span>
        </button>
        {usable && !text && (
          <button
            type="button"
            className="wz-round__transcribe"
            title={t('Transcribe')}
            aria-label={t('Transcribe video message')}
            disabled={busy}
            onClick={transcribe}
          >
            {busy ? <Spinner size={12} /> : <Captions size={15} />}
          </button>
        )}
      </div>
      {text && <p className="wz-round__text">{text}</p>}
      {dialog}
    </div>
  );
}
