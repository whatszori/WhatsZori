import { describe, expect, it } from 'vitest';
import keys from './keys.json';
import plurals from './plurals.json';
import ru from './locales/ru.json';
import uk from './locales/uk.json';
import kk from './locales/kk.json';
import uz from './locales/uz.json';
import tr from './locales/tr.json';
import de from './locales/de.json';
import es from './locales/es.json';
import itDict from './locales/it.json';

const DICTS: Record<string, Record<string, string>> = { ru, uk, kk, uz, tr, de, es, it: itDict };
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

// keys.json is refreshed by scripts/i18n-extract.cjs --keys; a new string needs a translation
describe('dictionaries', () => {
  for (const [code, d] of Object.entries(DICTS)) {
    it(`${code} has every string with the same placeholders`, () => {
      const missing = (keys as string[]).filter((k) => !d[k] || holes(k) !== holes(d[k]));
      expect(missing).toEqual([]);
      const forms = code === 'ru' || code === 'uk' ? 3 : 2;
      for (const k of plurals as string[]) expect(d[k]?.split('|').length, k).toBe(forms);
    });
  }
});

// one English word, two meanings: the context after "@@" picks the translation, English never shows it
describe('context keys', () => {
  it('English drops the context', async () => {
    const { t } = await import('./index');
    expect(t('About@@profile')).toBe('About');
  });
  it('each language tells them apart', () => {
    expect(ru['About@@profile']).not.toBe(ru['About']);
  });
});
