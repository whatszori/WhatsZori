// The interface's languages. English is written in the code and is the key: t('Settings') looks
// the text up in the chosen language's dictionary and falls back to the English. The language is
// known before anything renders (it's kept in localStorage as well as in the settings), because
// some labels are built when their module loads; changing it reloads the page.
import ru from './locales/ru.json';
import uk from './locales/uk.json';
import kk from './locales/kk.json';
import uz from './locales/uz.json';
import tr from './locales/tr.json';
import de from './locales/de.json';
import es from './locales/es.json';
import itDict from './locales/it.json';

export interface Language {
  code: string;
  // in the language itself
  name: string;
}

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English' },
  { code: 'ru', name: 'Русский' },
  { code: 'uk', name: 'Українська' },
  { code: 'kk', name: 'Қазақша' },
  { code: 'uz', name: 'Oʻzbekcha' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' },
  { code: 'it', name: 'Italiano' },
];

const DICTS: Record<string, Record<string, string>> = { ru, uk, kk, uz, tr, de, es, it: itDict };

export const LANG_KEY = 'wz-lang';

// 'auto' (or nothing) follows the system
function detect(): string {
  let pref: string | null = null;
  try {
    pref = localStorage.getItem(LANG_KEY);
  } catch {
    // no storage: the system's language
  }
  if (pref && pref !== 'auto' && LANGUAGES.some((l) => l.code === pref)) return pref;
  const sys = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : [];
  for (const l of sys) {
    const base = (l || '').toLowerCase().split('-')[0];
    if (LANGUAGES.some((x) => x.code === base)) return base;
  }
  return 'en';
}

export const lang: string = detect();
const dict: Record<string, string> = DICTS[lang] ?? {};

if (typeof document !== 'undefined') document.documentElement.lang = lang;

// t('Hello {name}', { name }) — the placeholders stay the same in every language.
// The same English word can mean two things ("About" the app, "About" in a profile): such keys
// carry a context after "@@" ('About@@profile'), which English never shows.
export function t(
  text: string,
  vars?: Record<string, string | number | boolean | null | undefined>,
): string {
  const out = dict[text] || text.replace(/@@[\w-]+$/, '');
  if (!vars) return out;
  return out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

// the stored choice: a language code or 'auto'
export function chosenLanguage(): string {
  try {
    return localStorage.getItem(LANG_KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

// keeps the choice for the next load; true when it changes what's shown (reload then)
export function rememberLanguage(code: string): boolean {
  try {
    localStorage.setItem(LANG_KEY, code || 'auto');
  } catch {
    return false;
  }
  return detect() !== lang;
}

// plural forms each language's dictionary gives, in this order, separated by "|"
const PLURAL_FORMS: Record<string, string[]> = {
  ru: ['one', 'few', 'many'],
  uk: ['one', 'few', 'many'],
};

// "3 members": the key is "{n} member|{n} members"; a dictionary answers with its own forms
export function plural(n: number, one: string, many: string): string {
  const v = dict[`${one}|${many}`];
  if (!v) return (n === 1 ? one : many).replace('{n}', String(n));
  const forms = v.split('|');
  const order = PLURAL_FORMS[lang] ?? ['one', 'other'];
  let cat: string;
  try {
    cat = new Intl.PluralRules(lang).select(n);
  } catch {
    cat = n === 1 ? 'one' : 'other';
  }
  const i = order.indexOf(cat);
  return (forms[i >= 0 ? i : forms.length - 1] ?? forms[forms.length - 1]).replace(
    '{n}',
    String(n),
  );
}
