// Matching what people type against names: case, accents and ё/е don't matter, a query typed in
// the wrong keyboard layout ("fyyf" for "анна") still finds, and a phone number finds the chat.

// lower case, no accents, ё -> е (and й stays й: it's a letter of its own)
export function fold(s: string): string {
  return s
    .toLocaleLowerCase()
    .replace(/й/g, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(//g, 'й')
    .replace(/ё/g, 'е');
}

const EN = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const RU = 'ёйцукенгшщзхъфывапролджэячсмитьбю';
const toRu = new Map([...EN].map((c, i) => [c, RU[i]]));
const toEn = new Map([...RU].map((c, i) => [c, EN[i]]));

// the same keys pressed in the other layout (Latin <-> Cyrillic), or null when that's no different
export function otherLayout(s: string): string | null {
  const lower = s.toLocaleLowerCase();
  let out = '';
  let changed = false;
  for (const c of lower) {
    const r = toRu.get(c) ?? toEn.get(c);
    if (r) changed = true;
    out += r ?? c;
  }
  return changed ? out : null;
}

const digits = (s: string) => s.replace(/\D/g, '');

// How well a name (and the chat's number) matches a query: 0 none, higher is better.
//   the whole name starts with it 4, a word starts with it 3, it's inside the name 2,
//   the number contains it 2 (3+ digits); the other layout scores one less.
export function matchScore(name: string, jid: string, query: string): number {
  const q = query.trim();
  if (!q) return 1;
  const direct = nameScore(name, q);
  const alt = otherLayout(q);
  const viaLayout = alt ? Math.max(0, nameScore(name, alt) - 1) : 0;
  let phone = 0;
  const d = digits(q);
  // a number: only the digits count, and only when the query is mostly digits
  if (d.length >= 3 && d.length >= q.replace(/[\s+()-]/g, '').length - 1) {
    const user = jid.split('@')[0];
    if (/^\d+$/.test(user) && user.includes(d)) phone = user.startsWith(d) ? 3 : 2;
  }
  return Math.max(direct, viaLayout, phone);
}

function nameScore(name: string, q: string): number {
  const n = fold(name);
  const f = fold(q);
  if (!f) return 0;
  if (n.startsWith(f)) return 4;
  // a word of the name starts with it ("pet" finds "Anna Petrova")
  if (n.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(f))) return 3;
  return n.includes(f) ? 2 : 0;
}
