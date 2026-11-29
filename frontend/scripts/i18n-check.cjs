// Checks a translation: node scripts/i18n-check.cjs ru
// Every key in keys.json and plurals.json is there, placeholders ({0}, {n}, {name}) are kept, and
// plurals have the right number of forms. Exits 1 with a list of problems.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'src', 'i18n');
const code = process.argv[2];
if (!code) {
  console.error('usage: node scripts/i18n-check.cjs <language code>');
  process.exit(2);
}
const keys = JSON.parse(fs.readFileSync(path.join(dir, 'keys.json'), 'utf8'));
const plurals = JSON.parse(fs.readFileSync(path.join(dir, 'plurals.json'), 'utf8'));
let dict;
try {
  dict = JSON.parse(fs.readFileSync(path.join(dir, 'locales', code + '.json'), 'utf8'));
} catch (e) {
  console.error('not valid JSON:', e.message);
  process.exit(1);
}
const forms = ['ru', 'uk'].includes(code) ? 3 : 2;
const holes = (s) => (s.match(/\{\w+\}/g) || []).sort().join(',');
const problems = [];
for (const k of keys) {
  const v = dict[k];
  if (typeof v !== 'string' || !v.trim()) problems.push(`missing: ${JSON.stringify(k)}`);
  else if (holes(k) !== holes(v)) problems.push(`placeholders differ: ${JSON.stringify(k)} -> ${JSON.stringify(v)}`);
}
for (const k of plurals) {
  const v = dict[k];
  if (typeof v !== 'string') {
    problems.push(`missing plural: ${JSON.stringify(k)}`);
    continue;
  }
  const parts = v.split('|');
  if (parts.length !== forms) problems.push(`plural needs ${forms} forms separated by "|": ${JSON.stringify(k)}`);
  if (parts.some((p) => !p.includes('{n}'))) problems.push(`every plural form needs {n}: ${JSON.stringify(k)}`);
}
const known = new Set([...keys, ...plurals]);
const extra = Object.keys(dict).filter((k) => !known.has(k));
if (extra.length) problems.push(`${extra.length} keys that aren't in keys.json (remove them): ${extra.slice(0, 5).map((k) => JSON.stringify(k)).join(', ')}`);
if (problems.length) {
  console.log(problems.slice(0, 60).join('\n'));
  console.log(`${problems.length} problems`);
  process.exit(1);
}
console.log(`${code}: ${keys.length} strings and ${plurals.length} plurals OK`);
