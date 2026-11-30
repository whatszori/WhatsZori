// A theme as the editor sees it: a few colours, optional gradients, the bubble corners and the
// author's own CSS. It's saved as an ordinary theme file (variables in :root) with the editor's
// settings in a comment, so the file works without the editor and the editor can open it again.

import { cssColorToHex } from '../../theme/theme-manager';
import { contrast } from './color';

export const COLOR_KEYS = [
  'accent',
  'accentFg',
  'bgApp',
  'bgPrimary',
  'bgSecondary',
  'bgElevated',
  'bgInput',
  'bgConversation',
  'textPrimary',
  'textSecondary',
  'textMuted',
  'bubbleIn',
  'bubbleInText',
  'bubbleOut',
  'bubbleOutText',
] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];

export const TOKEN: Record<ColorKey, string> = {
  accent: '--wz-accent',
  accentFg: '--wz-accent-fg',
  bgApp: '--wz-bg-app',
  bgPrimary: '--wz-bg-primary',
  bgSecondary: '--wz-bg-secondary',
  bgElevated: '--wz-bg-elevated',
  bgInput: '--wz-bg-input',
  bgConversation: '--wz-bg-conversation',
  textPrimary: '--wz-text-primary',
  textSecondary: '--wz-text-secondary',
  textMuted: '--wz-text-muted',
  bubbleIn: '--wz-bubble-in',
  bubbleInText: '--wz-bubble-in-text',
  bubbleOut: '--wz-bubble-out',
  bubbleOutText: '--wz-bubble-out-text',
};

export const FILL_KEYS = ['chat', 'sidebar', 'bubbleOut', 'bubbleIn', 'accent'] as const;
export type FillKey = (typeof FILL_KEYS)[number];

export const FILL_TOKEN: Record<FillKey, string> = {
  chat: '--wz-chat-fill',
  sidebar: '--wz-sidebar-fill',
  bubbleOut: '--wz-bubble-out-fill',
  bubbleIn: '--wz-bubble-in-fill',
  accent: '--wz-accent-fill',
};

export interface Gradient {
  type: 'linear' | 'radial';
  // linear: degrees; radial: where the centre is, 0..100 % across
  angle: number;
  stops: string[];
}

export interface ThemeDraft {
  name: string;
  author: string;
  mode: 'light' | 'dark';
  colors: Record<ColorKey, string>;
  fills: Partial<Record<FillKey, Gradient>>;
  // px
  bubbleRadius: number;
  // the author's own CSS, kept as written
  css: string;
}

export function gradientCss(g: Gradient): string {
  const stops = g.stops.join(', ');
  if (g.type === 'radial') return `radial-gradient(circle at ${g.angle}% 0%, ${stops})`;
  return `linear-gradient(${Math.round(g.angle)}deg, ${stops})`;
}

const MARK = 'wz-theme-editor';
const OWN = '/* ↓ your own CSS ↓ */';

// The theme file. preview: the version applied while editing, which has to win over the theme
// that's on, the accent picked in Appearance (an inline style) and the system accent.
export function toCss(d: ThemeDraft, opts: { preview?: boolean } = {}): string {
  const imp = opts.preview ? ' !important' : '';
  const c = d.colors;
  const decl: [string, string][] = COLOR_KEYS.map((k) => [TOKEN[k], c[k]]);
  // what follows from the colours
  decl.push(
    ['--wz-text-on-accent', c.accentFg],
    ['--wz-bubble-in-meta', `color-mix(in srgb, ${c.bubbleInText} 55%, ${c.bubbleIn})`],
    ['--wz-bubble-out-meta', `color-mix(in srgb, ${c.bubbleOutText} 60%, ${c.bubbleOut})`],
    ['--wz-border', `color-mix(in srgb, ${c.textPrimary} 10%, transparent)`],
    ['--wz-border-strong', `color-mix(in srgb, ${c.textPrimary} 18%, transparent)`],
    ['--wz-bg-hover', `color-mix(in srgb, ${c.textPrimary} 6%, transparent)`],
    ['--wz-bubble-border', `color-mix(in srgb, ${c.textPrimary} 6%, transparent)`],
    ['--wz-tick-read', c.accent],
    ['--wz-logo-bubble', c.accent],
    ['--wz-logo-accent', c.accent],
    ['--wz-radius-bubble', `${Math.round(d.bubbleRadius)}px`],
  );
  for (const k of FILL_KEYS) {
    const g = d.fills[k];
    if (g && g.stops.length >= 2) decl.push([FILL_TOKEN[k], gradientCss(g)]);
  }
  const settings = { v: 1, ...d, css: undefined };
  const lines = [
    '/*',
    ` * @name ${oneLine(d.name) || 'My theme'}`,
    ...(d.author ? [` * @author ${oneLine(d.author)}`] : []),
    ' * @version 1.0.0',
    ` * @mode ${d.mode}`,
    ' * @description Made in the WhatsZori theme editor',
    ' */',
    `/* ${MARK} ${JSON.stringify(settings).replace(/\*\//g, '*\\/')} */`,
    '',
    `:root[data-theme] {`,
    `  color-scheme: ${d.mode}${imp};`,
    ...decl.map(([k, v]) => `  ${k}: ${v}${imp};`),
    '}',
    '',
    OWN,
    d.css.trim(),
    '',
  ];
  return lines.join('\n');
}

const oneLine = (s: string) => s.replace(/[\r\n*/]+/g, ' ').trim();

// Reads a theme back; null when the file wasn't made in the editor (then only its CSS can be
// edited, as text).
export function fromCss(css: string): ThemeDraft | null {
  const m = new RegExp(`/\\* ${MARK} (\\{.*\\}) \\*/`).exec(css);
  if (!m) return null;
  try {
    const raw = JSON.parse(m[1].replace(/\*\\\//g, '*/')) as Partial<ThemeDraft>;
    const base = defaultDraft();
    const own = css.indexOf(OWN);
    return {
      name: typeof raw.name === 'string' ? raw.name : base.name,
      author: typeof raw.author === 'string' ? raw.author : '',
      mode: raw.mode === 'dark' ? 'dark' : 'light',
      colors: { ...base.colors, ...validColors(raw.colors) },
      fills: validFills(raw.fills),
      bubbleRadius: clampRadius(raw.bubbleRadius),
      css: own >= 0 ? css.slice(own + OWN.length).trim() : '',
    };
  } catch {
    return null;
  }
}

const HEX = /^#[0-9a-f]{6}$/i;

function validColors(v: unknown): Partial<Record<ColorKey, string>> {
  const out: Partial<Record<ColorKey, string>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const k of COLOR_KEYS) {
    const c = (v as Record<string, unknown>)[k];
    if (typeof c === 'string' && HEX.test(c)) out[k] = c;
  }
  return out;
}

function validFills(v: unknown): Partial<Record<FillKey, Gradient>> {
  const out: Partial<Record<FillKey, Gradient>> = {};
  if (!v || typeof v !== 'object') return out;
  for (const k of FILL_KEYS) {
    const g = (v as Record<string, Gradient | undefined>)[k];
    if (!g || !Array.isArray(g.stops)) continue;
    const stops = g.stops.filter((s) => typeof s === 'string' && HEX.test(s)).slice(0, 3);
    if (stops.length < 2) continue;
    out[k] = {
      type: g.type === 'radial' ? 'radial' : 'linear',
      angle: Number.isFinite(g.angle) ? Math.min(360, Math.max(0, g.angle)) : 135,
      stops,
    };
  }
  return out;
}

function clampRadius(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(24, Math.max(0, v)) : 10;
}

// The light look WhatsZori ships with; the editor normally starts from what's on screen instead.
export function defaultDraft(): ThemeDraft {
  return {
    name: 'My theme',
    author: '',
    mode: 'light',
    colors: {
      accent: '#3d6fb4',
      accentFg: '#ffffff',
      bgApp: '#e9e9eb',
      bgPrimary: '#ffffff',
      bgSecondary: '#f5f5f6',
      bgElevated: '#ffffff',
      bgInput: '#f0f0f2',
      bgConversation: '#f3f3f4',
      textPrimary: '#1b1b1f',
      textSecondary: '#4a4a52',
      textMuted: '#6b6b74',
      bubbleIn: '#ffffff',
      bubbleInText: '#1b1b1f',
      bubbleOut: '#dfe7f2',
      bubbleOutText: '#1b1b1f',
    },
    fills: {},
    bubbleRadius: 10,
    css: '',
  };
}

// a draft of what's on screen now, as the starting point for a new theme
export function draftFromScreen(doc = document): ThemeDraft {
  const d = defaultDraft();
  const style = getComputedStyle(doc.documentElement);
  for (const k of COLOR_KEYS) {
    const hex = cssColorToHex(style.getPropertyValue(TOKEN[k]).trim());
    if (hex) d.colors[k] = hex;
  }
  d.mode = doc.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const r = parseFloat(style.getPropertyValue('--wz-radius-bubble'));
  if (Number.isFinite(r)) d.bubbleRadius = r;
  return d;
}

// pairs that must stay readable, for the editor's warnings
export const READABLE: { text: ColorKey; on: ColorKey; min: number }[] = [
  { text: 'textPrimary', on: 'bgPrimary', min: 4.5 },
  { text: 'textSecondary', on: 'bgPrimary', min: 4.5 },
  { text: 'textMuted', on: 'bgPrimary', min: 3 },
  { text: 'accentFg', on: 'accent', min: 4.5 },
  { text: 'bubbleInText', on: 'bubbleIn', min: 4.5 },
  { text: 'bubbleOutText', on: 'bubbleOut', min: 4.5 },
  { text: 'textPrimary', on: 'bgConversation', min: 4.5 },
];

export function lowContrast(d: ThemeDraft): Set<ColorKey> {
  const out = new Set<ColorKey>();
  for (const r of READABLE)
    if (contrast(d.colors[r.text], d.colors[r.on]) < r.min) {
      out.add(r.text);
      out.add(r.on);
    }
  return out;
}

// a file name for a new theme: the name made safe, not taken yet
export function themeFileName(name: string, taken: string[]): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 40) || 'theme';
  const used = new Set(taken.map((f) => f.toLowerCase()));
  let file = `${base}.css`;
  for (let i = 2; used.has(file); i++) file = `${base}-${i}.css`;
  return file;
}

// what the theme editor opens on
export interface EditorTarget {
  // the theme file being edited; null for a new one
  file: string | null;
  // what to start from (a new theme: what's on screen, or a surprise)
  draft?: ThemeDraft;
}
