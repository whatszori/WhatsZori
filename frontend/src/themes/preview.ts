// The colours of a theme for its thumbnail in Settings → Themes, worked out from its CSS without
// applying it: the custom properties it sets for the light/dark mode, over the app's own defaults
// (tokens.css), with var() and color-mix(in srgb, …) resolved here.

import { hexToRgb, rgbToHex } from './editor/color';
import { cssColorToHex } from '../theme/theme-manager';
import tokensCss from '../theme/tokens.css?raw';

export interface PreviewPalette {
  bgApp: string;
  bgPrimary: string;
  bgConversation: string;
  bubbleIn: string;
  bubbleOut: string;
  accent: string;
  text: string;
  muted: string;
  // gradients, as CSS, when the theme has them
  chatFill?: string;
  sidebarFill?: string;
  bubbleOutFill?: string;
}

const WANT: Record<keyof PreviewPalette, string> = {
  bgApp: '--wz-bg-app',
  bgPrimary: '--wz-bg-primary',
  bgConversation: '--wz-bg-conversation',
  bubbleIn: '--wz-bubble-in',
  bubbleOut: '--wz-bubble-out',
  accent: '--wz-accent',
  text: '--wz-text-primary',
  muted: '--wz-text-muted',
  chatFill: '--wz-chat-fill',
  sidebarFill: '--wz-sidebar-fill',
  bubbleOutFill: '--wz-bubble-out-fill',
};

// custom properties declared in rules that apply in this mode (a rule naming the other mode is
// skipped; later wins)
export function declarations(css: string, mode: 'light' | 'dark'): Map<string, string> {
  const out = new Map<string, string>();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  const other = mode === 'dark' ? 'light' : 'dark';
  for (let m = rule.exec(text); m; m = rule.exec(text)) {
    const selector = m[1].trim();
    if (selector.startsWith('@')) continue;
    if (new RegExp(`\\b${other}\\b`).test(selector) && !new RegExp(`\\b${mode}\\b`).test(selector))
      continue;
    // only rules on the root: :root, html, [data-theme…]
    if (!/(:root|^html|\[data-theme)/.test(selector)) continue;
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i < 0) continue;
      const k = d.slice(0, i).trim();
      if (k.startsWith('--'))
        out.set(
          k,
          d
            .slice(i + 1)
            .replace(/!important/, '')
            .trim(),
        );
    }
  }
  return out;
}

function splitTop(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts;
}

// a colour value to #rrggbb, following var() through vars (and then fallback) and mixing
export function resolveColor(
  value: string,
  vars: Map<string, string>,
  fallback: (name: string) => string | null,
  depth = 0,
): string | null {
  const v = value.trim();
  if (depth > 12) return null;
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(v);
  if (ref) {
    const own = vars.get(ref[1]);
    if (own !== undefined) return resolveColor(own, vars, fallback, depth + 1);
    if (ref[2]) return resolveColor(ref[2], vars, fallback, depth + 1);
    return fallback(ref[1]);
  }
  const mix = /^color-mix\(\s*in\s+srgb\s*,(.+)\)$/i.exec(v);
  if (mix) {
    const [a, b] = splitTop(mix[1]);
    if (!a || !b) return null;
    const pa = /\s(\d+(?:\.\d+)?)%\s*$/.exec(a);
    const pb = /\s(\d+(?:\.\d+)?)%\s*$/.exec(b);
    const ca = resolveColor(pa ? a.slice(0, pa.index) : a, vars, fallback, depth + 1);
    const cb = resolveColor(pb ? b.slice(0, pb.index) : b, vars, fallback, depth + 1);
    if (!ca || !cb) return null;
    let wa = pa ? Number(pa[1]) / 100 : pb ? 1 - Number(pb[1]) / 100 : 0.5;
    if (b.trim().toLowerCase() === 'transparent') wa = 1;
    const ra = hexToRgb(ca)!;
    const rb = hexToRgb(cb)!;
    return rgbToHex(
      [0, 1, 2].map((i) => ra[i] * wa + rb[i] * (1 - wa)) as [number, number, number],
    );
  }
  if (v.toLowerCase() === 'transparent') return null;
  if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v)) return rgbToHex(hexToRgb(v)!);
  if (v === 'white') return '#ffffff';
  if (v === 'black') return '#000000';
  // rgb() with or without alpha: for a thumbnail the colour without its transparency will do
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
  if (rgb) return rgbToHex([Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255]);
  return /^hsla?\(/i.test(v) ? cssColorToHex(v) : null;
}

// a gradient or other background, with its var()s and mixes worked out
function resolveFill(
  value: string,
  vars: Map<string, string>,
  fallback: (n: string) => string | null,
) {
  return value.replace(
    /var\([^()]*\)|color-mix\((?:[^()]|\([^()]*\))*\)/g,
    (m) => resolveColor(m, vars, fallback) ?? m,
  );
}

export function previewPalette(
  css: string,
  mode: 'light' | 'dark',
  current: (name: string) => string | null = () => null,
): PreviewPalette {
  // the app's own defaults for this mode, then the theme on top
  const vars = new Map([...declarations(tokensCss, mode), ...declarations(css, mode)]);
  const get = (name: string) => {
    const own = vars.get(name);
    return (
      (own !== undefined ? resolveColor(own, vars, current) : null) ?? current(name) ?? '#888888'
    );
  };
  const p = {} as PreviewPalette;
  for (const [k, name] of Object.entries(WANT) as [keyof PreviewPalette, string][]) {
    if (k === 'chatFill' || k === 'sidebarFill' || k === 'bubbleOutFill') {
      const own = vars.get(name);
      if (own && /gradient|url\(/.test(own)) p[k] = resolveFill(own, vars, current);
    } else p[k] = get(name);
  }
  return p;
}

// what's on screen now, for the variables a theme leaves alone
export function screenColor(name: string): string | null {
  return cssColorToHex(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
}
