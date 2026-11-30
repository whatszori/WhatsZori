import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Dices, Minus, Plus, Sparkles, X } from 'lucide-react';
import { backend } from '../../api';
import { t } from '../../i18n';
import { useSettings } from '../../stores/settings';
import { toastError, toastInfo } from '../../stores/toasts';
import { useUI } from '../../stores/ui';
import { useUserThemes } from '../../themes/user-themes';
import { reapplyAppearance } from '../../theme/theme-manager';
import { ensureContrast, hexToOklch, oklchToHex } from '../../themes/editor/color';
import {
  FILL_KEYS,
  fromCss,
  gradientCss,
  lowContrast,
  READABLE,
  themeFileName,
  toCss,
  type ColorKey,
  type EditorTarget,
  type FillKey,
  type Gradient,
  type ThemeDraft,
} from '../../themes/editor/draft';
import { surpriseTheme } from '../../themes/editor/surprise';
import { Button, IconButton, Input, Segmented, Spinner, Toggle } from '../../ui';
import './ThemeEditor.css';

// The theme editor: a panel over the right side of the window. Every change shows at once on the
// real interface behind it; Save writes a theme file into the themes folder and turns it on.

const GROUPS: { title: string; keys: [ColorKey, string][] }[] = [
  {
    title: t('Accent'),
    keys: [
      ['accent', t('Accent')],
      ['accentFg', t('Text on accent')],
    ],
  },
  {
    title: t('Surfaces'),
    keys: [
      ['bgApp', t('Window')],
      ['bgPrimary', t('Panels')],
      ['bgSecondary', t('Secondary panels')],
      ['bgElevated', t('Menus and dialogs')],
      ['bgInput', t('Input fields')],
      ['bgConversation', t('Chat background')],
    ],
  },
  {
    title: t('Text'),
    keys: [
      ['textPrimary', t('Text')],
      ['textSecondary', t('Secondary text')],
      ['textMuted', t('Muted text')],
    ],
  },
  {
    title: t('Messages'),
    keys: [
      ['bubbleIn', t('Their messages')],
      ['bubbleInText', t('Their text')],
      ['bubbleOut', t('Your messages')],
      ['bubbleOutText', t('Your text')],
    ],
  },
];

const FILL_LABEL: Record<FillKey, string> = {
  chat: t('Chat background'),
  sidebar: t('Sidebar'),
  bubbleOut: t('Your messages'),
  bubbleIn: t('Their messages'),
  accent: t('Buttons'),
};

// a colour along the wheel from c, same lightness: the second stop of a new gradient
function turn(hex: string, deg: number, dl = 0): string {
  const c = hexToOklch(hex);
  if (!c) return hex;
  return oklchToHex({ l: c.l + dl, c: Math.max(c.c, 0.03), h: (c.h + deg + 360) % 360 });
}

function newGradient(d: ThemeDraft, k: FillKey): Gradient {
  const c = d.colors;
  const dl = d.mode === 'dark' ? 0.04 : -0.04;
  switch (k) {
    case 'chat':
      return {
        type: 'linear',
        angle: 160,
        stops: [c.bgConversation, turn(c.bgConversation, 60, dl)],
      };
    case 'sidebar':
      return { type: 'linear', angle: 180, stops: [c.bgPrimary, turn(c.bgPrimary, 40, dl / 2)] };
    case 'bubbleOut':
      return { type: 'linear', angle: 135, stops: [c.bubbleOut, turn(c.bubbleOut, 40)] };
    case 'bubbleIn':
      return { type: 'linear', angle: 135, stops: [c.bubbleIn, c.bgSecondary] };
    case 'accent':
      return { type: 'linear', angle: 135, stops: [c.accent, turn(c.accent, 35)] };
  }
}

// the draft on screen while editing: a <style> after everything else, plus the light/dark switch
function usePreview(css: string, mode: 'light' | 'dark' | null) {
  useEffect(() => {
    const el = document.createElement('style');
    el.dataset.wzThemeDraft = '';
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
  useEffect(() => {
    const el = document.head.querySelector<HTMLStyleElement>('style[data-wz-theme-draft]');
    if (!el) return;
    el.textContent = css;
    // keep it last: themes and plugins append their own styles as they load
    if (document.head.lastElementChild !== el) document.head.appendChild(el);
  }, [css]);
  useEffect(() => {
    if (!mode) return;
    document.documentElement.dataset.theme = mode;
    // back to what the settings say (after a save, that's the theme's own mode)
    return () => reapplyAppearance();
  }, [mode]);
}

function ColorRow({
  label,
  value,
  warn,
  onChange,
}: {
  label: string;
  value: string;
  warn: boolean;
  onChange: (v: string) => void;
}) {
  const [text, setText] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    // changed from outside (Surprise me, fix readability)
    setPrev(value);
    setText(value);
  }
  return (
    <label className="wz-te-color">
      <input
        type="color"
        className="wz-te-color__swatch"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      />
      <span className="wz-te-color__label">
        {label}
        {warn && (
          <AlertTriangle size={13} className="wz-te-color__warn" aria-label={t('Hard to read')} />
        )}
      </span>
      <input
        className="wz-te-color__hex"
        value={text}
        spellCheck={false}
        maxLength={7}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.trim();
          if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toLowerCase());
        }}
        aria-label={t('{0}, hex', { 0: label })}
      />
    </label>
  );
}

function GradientEditor({
  k,
  value,
  onChange,
  make,
}: {
  k: FillKey;
  value: Gradient | undefined;
  onChange: (g: Gradient | undefined) => void;
  make: () => Gradient;
}) {
  return (
    <div className="wz-te-fill">
      <Toggle
        label={FILL_LABEL[k]}
        checked={!!value}
        onChange={(on) => onChange(on ? make() : undefined)}
      />
      {value && (
        <div className="wz-te-fill__body">
          <div className="wz-te-fill__preview" style={{ background: gradientCss(value) }} />
          <div className="wz-te-fill__row">
            <Segmented
              label={t('Kind')}
              size="sm"
              value={value.type}
              options={[
                { value: 'linear', label: t('Linear') },
                { value: 'radial', label: t('Radial') },
              ]}
              onChange={(type) => onChange({ ...value, type, angle: type === 'radial' ? 30 : 135 })}
            />
            <input
              type="range"
              className="wz-te-range"
              min={0}
              max={value.type === 'radial' ? 100 : 360}
              value={value.angle}
              aria-label={value.type === 'radial' ? t('Centre') : t('Angle')}
              onChange={(e) => onChange({ ...value, angle: Number(e.target.value) })}
            />
          </div>
          <div className="wz-te-fill__stops">
            {value.stops.map((s, i) => (
              <input
                key={i}
                type="color"
                className="wz-te-color__swatch"
                value={s}
                aria-label={t('Colour {0}', { 0: i + 1 })}
                onChange={(e) =>
                  onChange({
                    ...value,
                    stops: value.stops.map((x, j) => (j === i ? e.target.value : x)),
                  })
                }
              />
            ))}
            {value.stops.length < 3 ? (
              <IconButton
                size="sm"
                label={t('Add a colour')}
                icon={<Plus size={14} />}
                onClick={() =>
                  onChange({ ...value, stops: [...value.stops, turn(value.stops[1], 40)] })
                }
              />
            ) : (
              <IconButton
                size="sm"
                label={t('Remove the last colour')}
                icon={<Minus size={14} />}
                onClick={() => onChange({ ...value, stops: value.stops.slice(0, 2) })}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="wz-te-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

export function ThemeEditor({ target }: { target: EditorTarget }) {
  const [draft, setDraft] = useState<ThemeDraft | null>(target.draft ?? null);
  // a theme not made in the editor: only its CSS, as text
  const [raw, setRaw] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!target.file && !target.draft);
  const [tab, setTab] = useState<'colors' | 'gradients' | 'css'>('colors');
  const [saving, setSaving] = useState(false);
  const close = () => useUI.getState().closeThemeEditor();

  useEffect(() => {
    if (!target.file || target.draft) return;
    let alive = true;
    backend.userThemes
      .read(target.file)
      .then((css) => {
        if (!alive) return;
        const d = fromCss(css);
        if (d) setDraft(d);
        else {
          setRaw(css);
          setTab('css');
        }
      })
      .catch((err) => {
        toastError(err);
        close();
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [target]);

  const css = useMemo(() => (draft ? toCss(draft, { preview: true }) : (raw ?? '')), [draft, raw]);
  usePreview(css, draft?.mode ?? null);
  const warn = useMemo(() => (draft ? lowContrast(draft) : new Set<ColorKey>()), [draft]);

  const set = (patch: Partial<ThemeDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setColor = (k: ColorKey, v: string) =>
    setDraft((d) => (d ? { ...d, colors: { ...d.colors, [k]: v } } : d));
  const setFill = (k: FillKey, g: Gradient | undefined) =>
    setDraft((d) => {
      if (!d) return d;
      const fills = { ...d.fills };
      if (g) fills[k] = g;
      else delete fills[k];
      return { ...d, fills };
    });

  const fixContrast = () =>
    setDraft((d) => {
      if (!d) return d;
      const colors = { ...d.colors };
      for (const r of READABLE)
        colors[r.text] = ensureContrast(colors[r.text], colors[r.on], r.min);
      return { ...d, colors };
    });

  const surprise = () => {
    const s = surpriseTheme();
    // keep the name and own CSS of a theme being edited
    setDraft((d) => (d && target.file ? { ...s, name: d.name, author: d.author, css: d.css } : s));
  };

  const save = async () => {
    setSaving(true);
    try {
      const themes = useUserThemes.getState().themes;
      const file =
        target.file ??
        themeFileName(
          draft?.name ?? 'theme',
          themes.map((x) => x.file),
        );
      const text = draft ? toCss(draft) : (raw ?? '');
      await backend.userThemes.save(file, text);
      await useUserThemes.getState().load();
      // on, in the mode it was made for, without an accent from Appearance on top
      useSettings.getState().update((s) => ({
        ...s,
        userTheme: file,
        appearance: {
          ...s.appearance,
          theme: draft?.mode ?? s.appearance.theme,
          accent: draft ? null : s.appearance.accent,
          useSystemAccent: draft ? false : s.appearance.useSystemAccent,
        },
      }));
      toastInfo(t('Theme saved: {0}', { 0: file }));
      close();
    } catch (err) {
      toastError(err, t('Couldn’t save the theme'));
      setSaving(false);
    }
  };

  return (
    <aside className="wz-te" aria-label={t('Theme editor')}>
      <header className="wz-te__header">
        <Sparkles size={18} aria-hidden="true" />
        <h2>{target.file ? t('Edit theme') : t('New theme')}</h2>
        {draft && (
          <Button size="sm" onClick={surprise} title={t('A random theme that still looks good')}>
            <Dices size={15} /> {t('Surprise me')}
          </Button>
        )}
        <IconButton label={t('Close without saving')} icon={<X size={18} />} onClick={close} />
      </header>

      {loading ? (
        <div className="wz-te__loading">
          <Spinner size={18} />
        </div>
      ) : (
        <>
          <div className="wz-te__top">
            {draft && (
              <>
                <label className="wz-te-field">
                  <span>{t('Name')}</span>
                  <Input
                    value={draft.name}
                    maxLength={60}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                </label>
                <div className="wz-te__row">
                  <Segmented
                    label={t('Mode')}
                    size="sm"
                    value={draft.mode}
                    options={[
                      { value: 'light', label: t('Light') },
                      { value: 'dark', label: t('Dark') },
                    ]}
                    onChange={(mode) => set({ mode })}
                  />
                  <Segmented
                    label={t('Edit')}
                    size="sm"
                    value={tab}
                    options={[
                      { value: 'colors', label: t('Colours') },
                      { value: 'gradients', label: t('Gradients') },
                      { value: 'css', label: 'CSS' },
                    ]}
                    onChange={setTab}
                  />
                </div>
              </>
            )}
            {!draft && (
              <p className="wz-te__note">
                {t(
                  'This theme wasn’t made in the editor, so it opens as CSS. Changes show as you type.',
                )}
              </p>
            )}
          </div>

          <div className="wz-te__body">
            {draft && tab === 'colors' && (
              <>
                {warn.size > 0 && (
                  <div className="wz-te__warn">
                    <AlertTriangle size={15} aria-hidden="true" />
                    <span>{t('Some text is hard to read on its background.')}</span>
                    <Button size="sm" onClick={fixContrast}>
                      {t('Fix it')}
                    </Button>
                  </div>
                )}
                {GROUPS.map((g) => (
                  <Section key={g.title} title={g.title}>
                    {g.keys.map(([k, label]) => (
                      <ColorRow
                        key={k}
                        label={label}
                        value={draft.colors[k]}
                        warn={warn.has(k)}
                        onChange={(v) => setColor(k, v)}
                      />
                    ))}
                  </Section>
                ))}
                <Section title={t('Shape')}>
                  <label className="wz-te-slider">
                    <span>{t('Message corners')}</span>
                    <input
                      type="range"
                      className="wz-te-range"
                      min={0}
                      max={24}
                      value={draft.bubbleRadius}
                      onChange={(e) => set({ bubbleRadius: Number(e.target.value) })}
                    />
                    <span className="wz-te-slider__value">{draft.bubbleRadius}px</span>
                  </label>
                </Section>
              </>
            )}

            {draft && tab === 'gradients' && (
              <Section title={t('Gradients')}>
                <p className="wz-te__note">
                  {t(
                    'A gradient replaces the plain colour there. The colours tab still decides text and everything that mixes with it.',
                  )}
                </p>
                {FILL_KEYS.map((k) => (
                  <GradientEditor
                    key={k}
                    k={k}
                    value={draft.fills[k]}
                    onChange={(g) => setFill(k, g)}
                    make={() => newGradient(draft, k)}
                  />
                ))}
              </Section>
            )}

            {(tab === 'css' || !draft) && (
              <Section title={draft ? t('Your own CSS') : t('Theme CSS')}>
                {draft && (
                  <p className="wz-te__note">
                    {t(
                      'Added after the colours above. Any --wz-* variable or selector works; see the theming guide.',
                    )}
                  </p>
                )}
                <textarea
                  className="wz-te-code"
                  spellCheck={false}
                  value={draft ? draft.css : (raw ?? '')}
                  placeholder={'.wz-bubble {\n  letter-spacing: 0.01em;\n}'}
                  onChange={(e) => (draft ? set({ css: e.target.value }) : setRaw(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key !== 'Tab' || e.shiftKey) return;
                    e.preventDefault();
                    const el = e.currentTarget;
                    el.setRangeText('  ', el.selectionStart, el.selectionEnd, 'end');
                    const v = el.value;
                    if (draft) set({ css: v });
                    else setRaw(v);
                  }}
                />
                {draft && (
                  <details className="wz-te-generated">
                    <summary>{t('The CSS the editor writes')}</summary>
                    <pre className="wz-selectable">{toCss(draft)}</pre>
                  </details>
                )}
              </Section>
            )}
          </div>

          <footer className="wz-te__footer">
            <Button onClick={close}>{t('Cancel')}</Button>
            <Button
              variant="primary"
              disabled={saving || (!!draft && !draft.name.trim())}
              onClick={() => void save()}
            >
              {saving ? <Spinner size={14} /> : t('Save and use')}
            </Button>
          </footer>
        </>
      )}
    </aside>
  );
}
