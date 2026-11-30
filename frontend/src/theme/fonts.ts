// The interface font (Settings → Appearance): the theme's own, a few looks built from fonts most
// systems have, one installed on this computer by name, or one loaded from a link (a Google
// Fonts stylesheet or a .woff2/.woff/.ttf/.otf file). It's set on the root as an inline style,
// so it wins over whatever theme is on, like the accent colour.

export type FontKind = 'theme' | 'rounded' | 'serif' | 'mono' | 'installed' | 'url';

export interface FontChoice {
  kind: FontKind;
  // installed: the family name; url: an optional family name (else read from the link)
  name?: string;
  url?: string;
}

const SANS = "system-ui, -apple-system, 'Segoe UI', Cantarell, 'Noto Sans', sans-serif";

export const FONT_STACKS: Record<'rounded' | 'serif' | 'mono', string> = {
  rounded: `ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', 'Quicksand', ${SANS}`,
  serif:
    "'Iowan Old Style', 'Charter', 'Georgia', 'Noto Serif', 'PT Serif', 'Times New Roman', serif",
  mono: "ui-monospace, 'Cascadia Code', 'JetBrains Mono', 'SF Mono', Consolas, 'Liberation Mono', monospace",
};

const FILE = /\.(woff2?|ttf|otf)(\?.*)?$/i;

// a link we load from: https only
export function fontUrl(url: string | undefined): URL | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

// "https://fonts.googleapis.com/css2?family=Inter:wght@400;600" -> "Inter"
export function familyFromUrl(url: string): string | null {
  const u = fontUrl(url);
  if (!u) return null;
  const fam = u.searchParams.get('family');
  if (fam) return fam.split(':')[0].split('|')[0].replace(/\+/g, ' ').trim() || null;
  const file = FILE.exec(u.pathname) ? u.pathname.split('/').pop() : null;
  if (file) return decodeURIComponent(file.replace(FILE, '')).replace(/[-_]+/g, ' ').trim() || null;
  return null;
}

const quote = (name: string) => `'${name.replace(/['\\\n]/g, '')}'`;

// the font-family value for a choice; null: leave the theme's
export function fontStack(f: FontChoice | undefined): string | null {
  if (!f || f.kind === 'theme') return null;
  if (f.kind === 'installed') return f.name?.trim() ? `${quote(f.name.trim())}, ${SANS}` : null;
  if (f.kind === 'url') {
    const name = f.name?.trim() || (f.url ? familyFromUrl(f.url) : null);
    return fontUrl(f.url) && name ? `${quote(name)}, ${SANS}` : null;
  }
  return FONT_STACKS[f.kind];
}

const LINK = 'data-wz-user-font';

export function applyFont(
  f: FontChoice | undefined,
  lineHeight: number | undefined,
  doc = document,
) {
  const root = doc.documentElement;
  const stack = fontStack(f);
  if (stack) root.style.setProperty('--wz-font-ui', stack);
  else root.style.removeProperty('--wz-font-ui');
  if (lineHeight && lineHeight >= 1 && lineHeight <= 2)
    root.style.setProperty('--wz-line-height', String(lineHeight));
  else root.style.removeProperty('--wz-line-height');

  // the link: a stylesheet (Google Fonts) or an @font-face for a font file
  const url = f?.kind === 'url' ? fontUrl(f.url) : null;
  const old = doc.head.querySelector<HTMLElement>(`[${LINK}]`);
  const key = url ? `${url.href}|${f?.name ?? ''}` : '';
  if (old?.getAttribute(LINK) === key) return;
  old?.remove();
  if (!url) return;
  if (FILE.test(url.pathname)) {
    const name = f?.name?.trim() || familyFromUrl(url.href) || 'WhatsZori custom';
    const style = doc.createElement('style');
    style.setAttribute(LINK, key);
    style.textContent = `@font-face { font-family: ${quote(name)}; src: url("${url.href.replace(/"/g, '%22')}"); font-display: swap; }`;
    doc.head.appendChild(style);
  } else {
    const link = doc.createElement('link');
    link.rel = 'stylesheet';
    link.href = url.href;
    link.setAttribute(LINK, key);
    doc.head.appendChild(link);
  }
}
