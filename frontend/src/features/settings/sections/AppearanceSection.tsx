import { Pipette } from 'lucide-react';
import { backend, type AppSettings, type Message } from '../../../api';
import { systemScheme, useSettings } from '../../../stores/settings';
import { ACCENT_PRESETS, resolveTheme } from '../../../theme/theme-manager';
import { Input, Segmented, Toggle } from '../../../ui';
import { familyFromUrl, fontUrl, type FontChoice, type FontKind } from '../../../theme/fonts';
import { useState } from 'react';
import { Bubble } from '../../conversation/Bubble';
import '../../conversation/Bubble.css';
import { Group, Page, Row } from './common';
import { WallpaperRows } from './Wallpaper';
import { setTabHidden, useHiddenTabs } from '../../chat-list/SectionTabs';

import { LANGUAGES, chosenLanguage, rememberLanguage, t } from '../../../i18n';
type Appearance = AppSettings['appearance'];

const noop = () => undefined;
const now = Date.now();
const PREVIEW: Message[] = [
  {
    pk: 'p1',
    id: 'p1',
    chatJid: 'x',
    senderJid: 'a',
    senderName: 'Anna',
    fromMe: false,
    timestamp: now - 120_000,
    kind: 'text',
    text: t('Does the new accent work for you?'),
    reactions: [],
  },
  {
    pk: 'p2',
    id: 'p2',
    chatJid: 'x',
    senderJid: 'me',
    senderName: 'You',
    fromMe: true,
    timestamp: now - 60_000,
    kind: 'text',
    text: t('Calm enough. Keeping it.'),
    status: 'read',
    reactions: [],
  },
];

export function AppearanceSection() {
  const a = useSettings((s) => s.settings.appearance);
  const hidden = useHiddenTabs();
  const update = useSettings((s) => s.update);
  const set = (patch: Partial<Appearance>) =>
    update((s) => ({ ...s, appearance: { ...s.appearance, ...patch } }));
  const system = useSettings((s) => s.system);
  const theme = resolveTheme(a.theme, systemScheme(system));
  const systemAccentNote =
    backend.kind === 'wails'
      ? system?.accent
        ? t('Takes the accent from your OS ({0}) and follows it when it changes.', {
            0: system.accent,
          })
        : 'Your OS doesn’t report an accent color, so your pick below is used.'
      : 'Takes the accent from your OS. Browsers can’t read it, so a fixed color stands in.';
  const isCustom = !!a.accent && a.accent.startsWith('#');
  // with a theme on and no accent picked, the theme's own accent is in use, not a preset
  const themed = useSettings((s) => Object.values(s.settings.themes).some(Boolean));

  return (
    <Page title={t('Appearance')} lead={t('Changes apply right away.')}>
      <Group>
        <LanguageRow />
        <Row label={t('Theme')} description={t('System follows your OS light or dark setting.')}>
          <Segmented
            label={t('Theme')}
            value={a.theme}
            onChange={(theme) => set({ theme })}
            options={[
              { value: 'light', label: t('Light') },
              { value: 'dark', label: t('Dark') },
              { value: 'system', label: t('System') },
            ]}
          />
        </Row>
        <Row
          label={t('Accent color')}
          description={
            themed && !a.accent && !a.useSystemAccent
              ? t('Using the active theme’s accent. Pick one to override it.')
              : t('Used for selection, your messages and badges.')
          }
          id="wz-accent-label"
          stack
        >
          <div className="wz-swatches" role="radiogroup" aria-labelledby="wz-accent-label">
            {ACCENT_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={
                  !a.useSystemAccent &&
                  (a.accent === p.id || (!a.accent && !themed && p.id === 'slate'))
                }
                aria-label={p.name}
                title={p.name}
                disabled={a.useSystemAccent}
                className="wz-swatch"
                style={{ ['--wz-swatch' as string]: p[theme] }}
                onClick={() => set({ accent: p.id })}
              />
            ))}
            <label
              className="wz-swatch wz-swatch--custom"
              title={t('Custom color')}
              style={
                isCustom
                  ? { ['--wz-swatch' as string]: a.accent!, background: a.accent! }
                  : undefined
              }
            >
              {!isCustom && <Pipette size={14} strokeWidth={1.75} />}
              <input
                type="color"
                aria-label={t('Custom accent color')}
                disabled={a.useSystemAccent}
                value={isCustom ? a.accent! : '#3d6fb4'}
                onChange={(e) => set({ accent: e.target.value })}
              />
            </label>
          </div>
          <Toggle
            label={t('Use system accent color')}
            description={systemAccentNote}
            checked={a.useSystemAccent}
            onChange={(useSystemAccent) => set({ useSystemAccent })}
          />
        </Row>
      </Group>

      <Group title={t('Layout')}>
        <Row
          label={t('Window layout')}
          description={
            (a.layout ?? 'panels') === 'rail'
              ? t('Icon rail on the left, settings open inside the sidebar.')
              : t('Sidebar and content, settings open in the content area.')
          }
        >
          <Segmented
            label={t('Window layout')}
            value={a.layout ?? 'panels'}
            onChange={(layout) => set({ layout })}
            options={[
              { value: 'panels', label: t('Panels') },
              { value: 'rail', label: t('Rail') },
            ]}
          />
        </Row>
      </Group>

      <Group title={t('Chat list')}>
        <Row
          label={t('Tabs')}
          description={t(
            'Shown above the chat list when you have channels or communities. Right-click a tab to hide it.',
          )}
        >
          <div className="wz-settings-stack">
            <Toggle
              label={t('Channels')}
              checked={!hidden.includes('channels')}
              onChange={(on) => setTabHidden('channels', !on)}
            />
            <Toggle
              label={t('Communities')}
              checked={!hidden.includes('communities')}
              onChange={(on) => setTabHidden('communities', !on)}
            />
          </div>
        </Row>
      </Group>

      <Group title={t('Messages')}>
        <Row
          label={t('Density')}
          description={t('Compact fits more chats and messages on screen.')}
        >
          <Segmented
            label={t('Density')}
            value={a.density}
            onChange={(density) => set({ density })}
            options={[
              { value: 'comfortable', label: t('Comfortable') },
              { value: 'compact', label: t('Compact') },
            ]}
          />
        </Row>
        <Row label={t('Text size')}>
          <div className="wz-range">
            <input
              type="range"
              min={0.85}
              max={1.25}
              step={0.05}
              value={a.fontScale}
              aria-label={t('Text size')}
              aria-valuetext={`${Math.round(a.fontScale * 100)}%`}
              onChange={(e) => set({ fontScale: Number(e.target.value) })}
            />
            <output>{Math.round(a.fontScale * 100)}%</output>
          </div>
        </Row>
        <FontRows />
        <WallpaperRows />
        <div className="wz-preview" aria-hidden="true">
          {PREVIEW.map((m) => (
            <Bubble
              key={m.pk}
              message={m}
              showSender={false}
              groupStart
              groupEnd
              highlighted={false}
              onMenu={noop}
              onReact={noop}
              onJump={noop}
              onHistory={noop}
            />
          ))}
        </div>
      </Group>
    </Page>
  );
}

// the interface language; changing it reloads the window
function LanguageRow() {
  const update = useSettings((st) => st.update);
  return (
    <Row label={t('Language')} description={t('System uses the language of your computer.')}>
      <select
        className="wz-lang-select"
        aria-label={t('Language')}
        defaultValue={chosenLanguage()}
        onChange={(e) => {
          const code = e.target.value;
          // Go reads it too (the tray menu, notifications)
          update((cur) => ({ ...cur, appearance: { ...cur.appearance, language: code } }));
          if (rememberLanguage(code)) window.setTimeout(() => window.location.reload(), 300);
        }}
      >
        <option value="auto">{t('System')}</option>
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.name}
          </option>
        ))}
      </select>
    </Row>
  );
}

const FONT_OPTIONS: { value: FontKind; label: string }[] = [
  { value: 'theme', label: t('The theme’s') },
  { value: 'rounded', label: t('Rounded') },
  { value: 'serif', label: t('Serif') },
  { value: 'mono', label: t('Monospace') },
  { value: 'installed', label: t('Installed on this computer…') },
  { value: 'url', label: t('From a link…') },
];

// the font and line spacing, over whatever theme is on
function FontRows() {
  const a = useSettings((st) => st.settings.appearance);
  const update = useSettings((st) => st.update);
  const font: FontChoice = a.font ?? { kind: 'theme' };
  const [name, setName] = useState(font.name ?? '');
  const [url, setUrl] = useState(font.url ?? '');
  const setFont = (f: FontChoice) =>
    update((cur) => ({ ...cur, appearance: { ...cur.appearance, font: f } }));
  const badUrl = font.kind === 'url' && url.trim() !== '' && !fontUrl(url);
  const guessed = font.kind === 'url' && url ? familyFromUrl(url) : null;

  return (
    <>
      <Row
        label={t('Font')}
        description={
          font.kind === 'url'
            ? t(
                'Loaded from that site each time WhatsZori starts, so the site sees your address. A Google Fonts link or a .woff2, .woff, .ttf or .otf file.',
              )
            : t('Used across the app, whatever theme is on.')
        }
        stack={font.kind === 'installed' || font.kind === 'url'}
      >
        <div className="wz-font-pick">
          <select
            className="wz-lang-select"
            aria-label={t('Font')}
            value={font.kind}
            onChange={(e) => {
              const kind = e.target.value as FontKind;
              setFont({
                kind,
                name: kind === 'installed' || kind === 'url' ? name : undefined,
                url: kind === 'url' ? url : undefined,
              });
            }}
          >
            {FONT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {font.kind === 'installed' && (
            <Input
              value={name}
              placeholder={t('Font name, e.g. Segoe UI Variable')}
              aria-label={t('Font name')}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setFont({ kind: 'installed', name })}
              onKeyDown={(e) => e.key === 'Enter' && setFont({ kind: 'installed', name })}
            />
          )}
          {font.kind === 'url' && (
            <>
              <Input
                value={url}
                placeholder="https://fonts.googleapis.com/css2?family=Inter"
                aria-label={t('Link to the font')}
                onChange={(e) => setUrl(e.target.value)}
                onBlur={() => setFont({ kind: 'url', url, name })}
                onKeyDown={(e) => e.key === 'Enter' && setFont({ kind: 'url', url, name })}
              />
              <Input
                value={name}
                placeholder={
                  guessed ? t('Family: {0}', { 0: guessed }) : t('Family name (optional)')
                }
                aria-label={t('Family name')}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => setFont({ kind: 'url', url, name })}
                onKeyDown={(e) => e.key === 'Enter' && setFont({ kind: 'url', url, name })}
              />
              {badUrl && <p className="wz-settings-hint">{t('Only https:// links work.')}</p>}
            </>
          )}
        </div>
      </Row>
      <Row label={t('Line spacing')}>
        <div className="wz-range">
          <input
            type="range"
            min={1.2}
            max={1.8}
            step={0.05}
            value={a.lineHeight ?? 1.4}
            aria-label={t('Line spacing')}
            onChange={(e) =>
              update((cur) => ({
                ...cur,
                appearance: { ...cur.appearance, lineHeight: Number(e.target.value) },
              }))
            }
          />
          <output>{(a.lineHeight ?? 1.4).toFixed(2)}</output>
        </div>
      </Row>
    </>
  );
}
