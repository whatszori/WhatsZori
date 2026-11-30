import { describe, expect, it } from 'vitest';
import { contrast, ensureContrast, hexToOklch, oklchToHex } from './color';
import {
  defaultDraft,
  FILL_KEYS,
  fromCss,
  lowContrast,
  READABLE,
  themeFileName,
  toCss,
} from './draft';
import { mulberry32, surpriseTheme } from './surprise';

describe('colour maths', () => {
  it('OKLCH round-trips through hex', () => {
    for (const hex of ['#3d6fb4', '#ffffff', '#000000', '#b23b3b', '#2f7a4f', '#f5b860']) {
      const c = hexToOklch(hex)!;
      expect(oklchToHex(c)).toBe(hex);
    }
  });

  it('clips out-of-gamut colours instead of breaking them', () => {
    const hex = oklchToHex({ l: 0.6, c: 0.5, h: 140 });
    expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    expect(Math.abs(hexToOklch(hex)!.l - 0.6)).toBeLessThan(0.02);
  });

  it('WCAG contrast and pushing colours apart', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrast('#777777', '#777777')).toBe(1);
    expect(contrast(ensureContrast('#999999', '#ffffff', 4.5), '#ffffff')).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrast(ensureContrast('#555555', '#111111', 4.5), '#111111')).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});

describe('surprise me', () => {
  it('every random theme is readable', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const d = surpriseTheme(mulberry32(seed));
      for (const r of READABLE) {
        const ratio = contrast(d.colors[r.text], d.colors[r.on]);
        if (ratio < r.min)
          throw new Error(`seed ${seed}: ${r.text} on ${r.on} = ${ratio.toFixed(2)} (${d.mode})`);
      }
      expect(lowContrast(d).size).toBe(0);
      // a gradient behind text keeps it readable at every stop
      for (const s of d.fills.bubbleOut?.stops ?? [])
        expect(contrast(d.colors.bubbleOutText, s)).toBeGreaterThanOrEqual(4.5);
      for (const s of d.fills.accent?.stops ?? [])
        expect(contrast(d.colors.accentFg, s)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('a seed always gives the same theme, and seeds differ', () => {
    expect(surpriseTheme(mulberry32(7))).toEqual(surpriseTheme(mulberry32(7)));
    expect(surpriseTheme(mulberry32(7)).colors.accent).not.toBe(
      surpriseTheme(mulberry32(8)).colors.accent,
    );
  });

  it('light and dark both come up, and gradients sometimes', () => {
    const many = Array.from({ length: 100 }, (_, i) => surpriseTheme(mulberry32(i + 1)));
    expect(many.some((d) => d.mode === 'dark')).toBe(true);
    expect(many.some((d) => d.mode === 'light')).toBe(true);
    for (const k of FILL_KEYS.filter((k) => k !== 'bubbleIn'))
      expect(many.some((d) => d.fills[k])).toBe(true);
    expect(many.some((d) => Object.keys(d.fills).length === 0)).toBe(true);
  });
});

describe('theme files', () => {
  it('the editor reads back what it wrote, own CSS included', () => {
    const d = surpriseTheme(mulberry32(42));
    d.name = 'Night */ sea';
    d.css = '.wz-bubble { letter-spacing: 0.01em; }';
    const css = toCss(d);
    expect(css).toContain('@mode ' + d.mode);
    expect(css).toContain(':root[data-theme]');
    expect(css).toContain('--wz-accent: ' + d.colors.accent);
    const back = fromCss(css);
    expect(back).toEqual(d);
  });

  it('preview wins over the accent from Appearance', () => {
    expect(toCss(defaultDraft(), { preview: true })).toContain('--wz-accent: #3d6fb4 !important;');
    expect(toCss(defaultDraft())).not.toContain('!important');
  });

  it('a hand-written theme is not the editor’s', () => {
    expect(fromCss(':root { --wz-accent: red; }')).toBeNull();
  });

  it('file names', () => {
    expect(themeFileName('Night Sea', [])).toBe('night-sea.css');
    expect(themeFileName('Night Sea', ['night-sea.css'])).toBe('night-sea-2.css');
    expect(themeFileName('Ночь', [])).toBe('theme.css');
  });
});
