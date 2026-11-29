// Wraps the interface's English strings in t() and lists them (src/i18n/keys.json).
//   node scripts/i18n-extract.cjs          lists what it would wrap
//   node scripts/i18n-extract.cjs --write  wraps them in place
//   node scripts/i18n-extract.cjs --keys   only refreshes keys.json from the t() calls
// English is the key: a missing translation shows the English text.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '..', 'src');
const WRITE = process.argv.includes('--write');
const KEYS_ONLY = process.argv.includes('--keys');

// folders and files whose strings aren't the interface's
const SKIP = [/[\\/]api[\\/]/, /\.test\./, /[\\/]dev[\\/]/, /[\\/]i18n[\\/]/, /[\\/]plugin-core[\\/]demo/, /[\\/]theme[\\/]/, /[\\/]themes[\\/]/];

const ATTRS = new Set(['label', 'title', 'placeholder', 'aria-label', 'description', 'hint', 'lead', 'alt', 'text', 'tooltip', 'emptyText', 'confirmLabel', 'cancelLabel', 'heading', 'subtitle', 'caption', 'aria-description', 'aria-roledescription']);
const PROPS = new Set(['label', 'title', 'description', 'hint', 'lead', 'text', 'ok', 'placeholder', 'alt', 'heading', 'subtitle', 'help', 'confirm', 'empty', 'tooltip']);
// calls whose string arguments are shown
const CALLS = new Set(['toastError', 'toastInfo', 'setError', 'confirm']);

function looksLikeText(s) {
  const v = s.trim();
  if (v.length < 2) return false;
  if (!/[A-Za-z]/.test(v)) return false;
  if (/^[a-z0-9_.:/#@?=&%-]+$/.test(v)) return false; // ids, keys, paths, css
  if (/^(https?:|mailto:|data:|\/)/.test(v)) return false;
  if (/^wz-/.test(v)) return false;
  if (/^[A-Z][a-zA-Z]+$/.test(v) && /[a-z][A-Z]/.test(v)) return false; // CamelCase ids
  if (/^(Ctrl|Alt|Shift|Esc|Enter|Tab)[\s+A-Z0-9,↑↓/]*$/.test(v)) return false; // shortcuts
  if (/^[A-Z0-9_]+$/.test(v) && v.length <= 4) return false; // "OK" stays text though
  if (/^(WhatsZori|WhatsApp|GitHub|SDK|CSS|HTML|JSON|TXT)$/.test(v)) return false;
  return true;
}

function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (/\.(tsx|ts)$/.test(e.name) && !e.name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

const keys = new Set();

function collectT(sf) {
  const visit = (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 't' && n.arguments[0] && ts.isStringLiteral(n.arguments[0])) {
      keys.add(n.arguments[0].text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

let total = 0;
for (const file of files(SRC)) {
  if (SKIP.some((r) => r.test(file))) continue;
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  if (KEYS_ONLY) {
    collectT(sf);
    continue;
  }
  const edits = [];
  const q = (s) => JSON.stringify(s);
  const visit = (n) => {
    // <p>Some text</p>
    if (ts.isJsxText(n)) {
      const raw = n.getText(sf);
      if (!raw.trim()) return;
      // JSX joins lines with one space and trims each line
      const lines = raw.split(/\r?\n/);
      const cooked = lines
        .map((l, i) => (i === 0 ? l.replace(/^\s+/, lines.length > 1 ? '' : l.match(/^\s*/)[0]) : l.trimStart()))
        .map((l, i, a) => (i === a.length - 1 ? l : l.trimEnd()))
        .filter((l, i, a) => l !== '' || (i !== 0 && i !== a.length - 1))
        .join(' ');
      const core = cooked.trim();
      if (!looksLikeText(core)) return;
      const lead = /^\s/.test(raw) && !/^\s*\n/.test(raw) ? ' ' : '';
      const trail = /\s$/.test(raw) && !/\n\s*$/.test(raw) ? ' ' : '';
      // a space kept next to an expression on the same line
      const keepLead = lead ? "{' '}" : '';
      const keepTrail = trail ? "{' '}" : '';
      edits.push({ start: n.getStart(sf), end: n.getEnd(), text: `${keepLead}{t(${q(core)})}${keepTrail}`, key: core });
      return;
    }
    // label="Some text"
    if (ts.isJsxAttribute(n) && n.initializer && ts.isStringLiteral(n.initializer)) {
      const name = n.name.getText(sf);
      if (ATTRS.has(name) && looksLikeText(n.initializer.text)) {
        edits.push({ start: n.initializer.getStart(sf), end: n.initializer.getEnd(), text: `{t(${q(n.initializer.text)})}`, key: n.initializer.text });
      }
      return;
    }
    // { label: 'Some text' }
    if (ts.isPropertyAssignment(n) && (ts.isStringLiteral(n.initializer) || ts.isNoSubstitutionTemplateLiteral(n.initializer))) {
      const name = n.name.getText(sf).replace(/['"]/g, '');
      if (PROPS.has(name) && looksLikeText(n.initializer.text)) {
        edits.push({ start: n.initializer.getStart(sf), end: n.initializer.getEnd(), text: `t(${q(n.initializer.text)})`, key: n.initializer.text });
      }
    }
    // toastError(err, 'Some text')
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && CALLS.has(n.expression.text)) {
      for (const a of n.arguments) {
        if (ts.isStringLiteral(a) && looksLikeText(a.text)) {
          edits.push({ start: a.getStart(sf), end: a.getEnd(), text: `t(${q(a.text)})`, key: a.text });
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  collectT(sf);
  if (edits.length === 0) continue;
  total += edits.length;
  for (const e of edits) keys.add(e.key);
  if (!WRITE) {
    console.log(path.relative(SRC, file), edits.length);
    continue;
  }
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (!/from '[./]*i18n'/.test(out)) {
    const rel = path.relative(path.dirname(file), path.join(SRC, 'i18n')).replace(/\\/g, '/');
    const spec = rel.startsWith('.') ? rel : './' + rel;
    // after the last import
    const imports = [...out.matchAll(/^import [^;]*;\s*$/gm)];
    const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length : 0;
    out = out.slice(0, at) + `\nimport { t } from '${spec}';` + out.slice(at);
  }
  fs.writeFileSync(file, out);
}
fs.writeFileSync(path.join(SRC, 'i18n', 'keys.json'), JSON.stringify([...keys].sort(), null, 2) + '\n');
console.log(KEYS_ONLY ? '' : `${total} strings`, `${keys.size} keys`);
