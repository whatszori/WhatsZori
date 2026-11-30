import { useEffect, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { backend } from '../../../api';
import { previewPalette, screenColor, type PreviewPalette } from '../../../themes/preview';

// Settings → Themes as a gallery: every theme is a card with a small drawing of the window in its
// colours (sidebar, a chat, a message each way, the accent).

export function ThemeThumb({ p }: { p: PreviewPalette | null }) {
  if (!p) return <div className="wz-theme-thumb wz-theme-thumb--loading" aria-hidden="true" />;
  return (
    <div className="wz-theme-thumb" style={{ background: p.bgApp }} aria-hidden="true">
      <div className="wz-theme-thumb__side" style={{ background: p.sidebarFill ?? p.bgPrimary }}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="wz-theme-thumb__row">
            <span style={{ background: i === 0 ? p.accent : p.muted }} />
            <i style={{ background: p.text }} />
          </div>
        ))}
      </div>
      <div className="wz-theme-thumb__chat" style={{ background: p.chatFill ?? p.bgConversation }}>
        <div className="wz-theme-thumb__in" style={{ background: p.bubbleIn }}>
          <i style={{ background: p.text }} />
        </div>
        <div className="wz-theme-thumb__out" style={{ background: p.bubbleOutFill ?? p.bubbleOut }}>
          <i style={{ background: p.text }} />
        </div>
        <div className="wz-theme-thumb__bar" style={{ background: p.bgPrimary }}>
          <span style={{ background: p.accent }} />
        </div>
      </div>
    </div>
  );
}

export function ThemeCard({
  name,
  meta,
  palette,
  on,
  onToggle,
  actions,
}: {
  name: string;
  meta?: string;
  palette: PreviewPalette | null;
  on: boolean;
  onToggle: () => void;
  actions?: ReactNode;
}) {
  return (
    <div className={`wz-theme-card${on ? ' wz-theme-card--on' : ''}`}>
      <button type="button" className="wz-theme-card__main" aria-pressed={on} onClick={onToggle}>
        <ThemeThumb p={palette} />
        <span className="wz-theme-card__text">
          <span className="wz-theme-card__name">{name}</span>
          {meta && <span className="wz-theme-card__meta">{meta}</span>}
        </span>
        {on && (
          <span className="wz-theme-card__check" aria-hidden="true">
            <Check size={13} strokeWidth={3} />
          </span>
        )}
      </button>
      {actions && <div className="wz-theme-card__actions">{actions}</div>}
    </div>
  );
}

export function currentMode(): 'light' | 'dark' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

// a theme file's thumbnail colours; the text is read once per version of the file
const cache = new Map<string, PreviewPalette>();

export function useFilePalette(file: string, hash: string, mode: 'light' | 'dark') {
  const key = `${file}#${hash}#${mode}`;
  const [palette, setPalette] = useState<PreviewPalette | null>(cache.get(key) ?? null);
  useEffect(() => {
    if (cache.has(key)) return;
    let alive = true;
    backend.userThemes
      .read(file)
      .then((css) => {
        const p = previewPalette(css, mode, screenColor);
        cache.set(key, p);
        if (alive) setPalette(p);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [key, file, mode]);
  return cache.get(key) ?? palette;
}
