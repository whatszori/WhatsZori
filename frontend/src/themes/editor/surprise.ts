// "Surprise me": a random theme that still looks designed.
//
// The trick is to pick few things at random and derive the rest. In OKLCH (perceptual: the same
// lightness looks equally light whatever the hue) it goes:
//  1. a base hue, light or dark, and a colour scheme that gives a second hue (next door,
//     opposite, split, a third of the wheel, or the same);
//  2. backgrounds: nearly grey, tinted with the base hue by a small random amount, on a fixed
//     lightness ladder (app < secondary < primary for light, the other way for dark), so surfaces
//     stay calm whatever the hue;
//  3. the accent: the one saturated colour, at a lightness that suits the mode;
//  4. bubbles: theirs like a surface, ours a soft wash of the accent;
//  5. text: a tinted near-black or near-white, then every text/background pair is pushed apart
//     until it passes WCAG contrast (4.5:1, 3:1 for muted), so nothing is ever unreadable;
//  6. sometimes gradients: the chat background drifting to the second hue, our bubbles turning
//     a little along the wheel, the buttons glowing; each kept as light/dark as the colour it
//     replaces, so contrast still holds.

import { contrast, ensureContrast, oklchToHex, textOn } from './color';
import type { Gradient, ThemeDraft } from './draft';

export type Rng = () => number;

// a small seeded generator, so a seed always gives the same theme (tests)
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SCHEMES: { name: string; offset: number }[] = [
  { name: 'analogous', offset: 35 },
  { name: 'complementary', offset: 180 },
  { name: 'split', offset: 150 },
  { name: 'triadic', offset: 120 },
  { name: 'mono', offset: 0 },
];

const ADJECTIVES = [
  'Quiet',
  'Velvet',
  'Morning',
  'Northern',
  'Amber',
  'Misty',
  'Silent',
  'Golden',
  'Deep',
  'Soft',
  'Wild',
  'Paper',
  'Coral',
  'Cosmic',
  'Salt',
  'Rainy',
  'Autumn',
  'Midnight',
  'Lunar',
  'Copper',
  'Frosted',
  'Sunlit',
  'Hidden',
  'Gentle',
];
const NOUNS = [
  'Harbor',
  'Orchard',
  'Dune',
  'Lagoon',
  'Meadow',
  'Ember',
  'Fjord',
  'Garden',
  'Canyon',
  'Tide',
  'Lantern',
  'Forest',
  'Atlas',
  'Bloom',
  'Glacier',
  'Nebula',
  'Reef',
  'Valley',
  'Cinder',
  'Prairie',
  'Comet',
  'Grove',
  'Shore',
  'Aurora',
];

const pick = <T>(rng: Rng, list: T[]): T => list[Math.floor(rng() * list.length)];
const between = (rng: Rng, lo: number, hi: number) => lo + rng() * (hi - lo);
const wrap = (h: number) => ((h % 360) + 360) % 360;

export function surpriseTheme(rng: Rng = Math.random, mode?: 'light' | 'dark'): ThemeDraft {
  const dark = mode ? mode === 'dark' : rng() < 0.5;
  const h = rng() * 360;
  const scheme = pick(rng, SCHEMES);
  const h2 = wrap(h + scheme.offset * (rng() < 0.5 ? -1 : 1));
  // how tinted the surfaces are: mostly a whisper, sometimes clearly coloured
  const tint = rng() < 0.75 ? between(rng, 0.006, 0.022) : between(rng, 0.025, 0.045);
  const bg = (l: number, c = tint, hue = h) => oklchToHex({ l, c, h: hue });

  // 2. surfaces on a lightness ladder
  const top = dark ? between(rng, 0.19, 0.25) : between(rng, 0.975, 0.995);
  const step = dark ? 0.025 : -0.022;
  const bgPrimary = bg(top);
  const bgSecondary = bg(top + step * 0.7);
  const bgApp = bg(top + step * 2);
  const bgElevated = dark ? bg(top + 0.045) : bg(Math.min(1, top + 0.01));
  const bgInput = dark ? bg(top + 0.045) : bg(top + step * 1.4);
  // a far-off second hue only whispers on a surface this big
  const far2 = scheme.offset >= 120;
  const bgConversation = bg(top + step * 1.1, far2 ? Math.min(tint, 0.012) : tint * 1.3, h2);

  // 3. the accent
  const accent0 = oklchToHex({
    l: dark ? between(rng, 0.7, 0.8) : between(rng, 0.5, 0.6),
    c: between(rng, 0.11, 0.18),
    h,
  });
  // darkened or lightened until its text (white or near-black) reads on it
  const accent = ensureContrast(accent0, textOn(accent0), 4.5);
  const accentFg = textOn(accent);

  // 4. bubbles
  const bubbleIn = dark ? bg(top + 0.04) : bg(Math.min(1, top + 0.01));
  const bubbleOut = oklchToHex({
    l: dark ? between(rng, 0.3, 0.36) : between(rng, 0.92, 0.95),
    c: between(rng, 0.035, 0.07),
    h,
  });

  // 5. text, then contrast
  const ink = (l: number, c = 0.012) => oklchToHex({ l, c, h });
  let textPrimary = dark ? ink(0.94) : ink(0.22);
  let textSecondary = dark ? ink(0.8, 0.018) : ink(0.4, 0.018);
  let textMuted = dark ? ink(0.68, 0.02) : ink(0.52, 0.02);
  for (const surface of [bgPrimary, bgSecondary, bgConversation, bgApp]) {
    textPrimary = ensureContrast(textPrimary, surface, 7);
    textSecondary = ensureContrast(textSecondary, surface, 4.5);
    textMuted = ensureContrast(textMuted, surface, 3);
  }
  const bubbleInText = ensureContrast(textPrimary, bubbleIn, 7);
  const bubbleOutText = ensureContrast(textPrimary, bubbleOut, 7);

  // 6. gradients, sometimes
  const fills: ThemeDraft['fills'] = {};
  if (rng() < 0.55) {
    const radial = rng() < 0.3;
    const far = bg(top + step * 1.1 + (dark ? 0.04 : -0.03), tint * 1.8 + 0.02, h);
    const stops =
      rng() < 0.4
        ? [bgConversation, far, bg(top + step * 1.1, far2 ? Math.min(tint, 0.012) : tint, h2)]
        : [bgConversation, far];
    fills.chat = {
      type: radial ? 'radial' : 'linear',
      angle: radial ? Math.round(between(rng, 10, 90)) : Math.round(between(rng, 120, 220)),
      stops,
    } satisfies Gradient;
  }
  if (rng() < 0.4) {
    // ours turns a little along the wheel, at the same lightness and chroma
    const o = between(rng, 25, 50) * (rng() < 0.5 ? -1 : 1);
    const end = oklchToHex({
      l: dark ? between(rng, 0.3, 0.36) : between(rng, 0.9, 0.94),
      c: between(rng, 0.04, 0.075),
      h: wrap(h + o),
    });
    if (contrast(bubbleOutText, end) >= 4.5)
      fills.bubbleOut = {
        type: 'linear',
        angle: Math.round(between(rng, 100, 160)),
        stops: [bubbleOut, end],
      };
  }
  if (rng() < 0.4) {
    const end = oklchToHex({
      l: dark ? between(rng, 0.68, 0.78) : between(rng, 0.5, 0.58),
      c: between(rng, 0.12, 0.18),
      h: wrap(h2 === h ? h + 30 : h + (h2 - h) / 3),
    });
    if (contrast(accentFg, end) >= 4.5)
      fills.accent = { type: 'linear', angle: 135, stops: [accent, end] };
  }
  if (rng() < 0.25) {
    fills.sidebar = {
      type: 'linear',
      angle: 180,
      stops: [bgPrimary, bg(top + step * 0.8, tint * 1.8 + 0.008, h2)],
    };
  }

  return {
    name: `${pick(rng, ADJECTIVES)} ${pick(rng, NOUNS)}`,
    author: '',
    mode: dark ? 'dark' : 'light',
    colors: {
      accent,
      accentFg,
      bgApp,
      bgPrimary,
      bgSecondary,
      bgElevated,
      bgInput,
      bgConversation,
      textPrimary,
      textSecondary,
      textMuted,
      bubbleIn,
      bubbleInText,
      bubbleOut,
      bubbleOutText,
    },
    fills,
    bubbleRadius: pick(rng, [8, 10, 12, 14, 16, 18]),
    css: '',
  };
}
