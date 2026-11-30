import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { declarations, previewPalette, resolveColor } from './preview';

// vitest hands CSS ?raw imports over empty, so the built-in themes are read from disk here
const dir = join(__dirname);
const themeCss = (id: string) =>
  readdirSync(join(dir, id))
    .filter((f) => f.endsWith('.css'))
    .map((f) => readFileSync(join(dir, id, f), 'utf8'))
    .join('\n');
const tokens = readFileSync(join(dir, '..', 'theme', 'tokens.css'), 'utf8');

describe('theme thumbnails', () => {
  it('resolves var() and color-mix', () => {
    const vars = new Map([
      ['--a', '#ff0000'],
      ['--b', 'var(--a)'],
    ]);
    expect(resolveColor('var(--b)', vars, () => null)).toBe('#ff0000');
    expect(resolveColor('color-mix(in srgb, var(--a) 50%, #0000ff)', vars, () => null)).toBe(
      '#800080',
    );
    expect(resolveColor('var(--nope, #00ff00)', vars, () => null)).toBe('#00ff00');
  });

  it('takes the rules for the right mode', () => {
    const css = ":root { --wz-accent: #111111; } [data-theme='dark'] { --wz-accent: #eeeeee; }";
    expect(declarations(css, 'light').get('--wz-accent')).toBe('#111111');
    expect(declarations(css, 'dark').get('--wz-accent')).toBe('#eeeeee');
  });

  it('every built-in theme gives real colours in both modes', () => {
    // tokens.css comes in empty here too, so it's put in front by hand
    for (const id of ['adwaita', 'classic-green', 'winui'])
      for (const mode of ['light', 'dark'] as const) {
        const p = previewPalette(tokens + '\n' + themeCss(id), mode);
        for (const k of ['bgPrimary', 'bubbleIn', 'bubbleOut', 'accent', 'text'] as const)
          expect(p[k], `${id} ${mode} ${k}`).not.toBe('#888888');
      }
    expect(previewPalette(themeCss('classic-green'), 'light').bubbleOut).toBe('#d9fdd3');
    expect(previewPalette(themeCss('classic-green'), 'dark').bubbleOut).toBe('#144d37');
  });
});
