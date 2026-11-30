import { describe, expect, it } from 'vitest';
import { familyFromUrl, fontStack, fontUrl } from './fonts';

describe('fonts', () => {
  it('reads the family from a link', () => {
    expect(
      familyFromUrl('https://fonts.googleapis.com/css2?family=Inter:wght@400;600&display=swap'),
    ).toBe('Inter');
    expect(familyFromUrl('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans')).toBe(
      'IBM Plex Sans',
    );
    expect(familyFromUrl('https://example.com/fonts/Golos-Text.woff2')).toBe('Golos Text');
    expect(familyFromUrl('http://example.com/a.woff2')).toBeNull();
  });

  it('only https links', () => {
    expect(fontUrl('https://x.org/a.ttf')).not.toBeNull();
    expect(fontUrl('http://x.org/a.ttf')).toBeNull();
    expect(fontUrl('javascript:alert(1)')).toBeNull();
  });

  it('builds a stack with a fallback, or leaves the theme alone', () => {
    expect(fontStack(undefined)).toBeNull();
    expect(fontStack({ kind: 'theme' })).toBeNull();
    expect(fontStack({ kind: 'installed', name: "Segoe UI Variable'; }" })).toMatch(
      /^'Segoe UI Variable; \}', system-ui/,
    );
    expect(
      fontStack({ kind: 'url', url: 'https://fonts.googleapis.com/css2?family=Inter' }),
    ).toMatch(/^'Inter', /);
    expect(fontStack({ kind: 'url', url: 'http://bad' })).toBeNull();
    expect(fontStack({ kind: 'serif' })).toContain('serif');
  });
});
