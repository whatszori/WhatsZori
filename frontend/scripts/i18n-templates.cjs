// Second pass: `Send ${n} photos` -> t('Send {0} photos', { 0: n }), so a translation can move
// the value around. Only templates that read as interface text.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '..', 'src');
const SKIP = [/[\\/]api[\\/]/, /\.test\./, /[\\/]dev[\\/]/, /[\\/]i18n[\\/]/, /[\\/]plugin-core[\\/]demo/, /[\\/]theme[\\/]/, /[\\/]themes[\\/]/];
const NO_ATTR = new Set(['className', 'key', 'href', 'src', 'id', 'style', 'to', 'htmlFor']);

function files(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (/\.(tsx|ts)$/.test(e.name) && !e.name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

function inside(n, test) {
  for (let p = n.parent; p; p = p.parent) if (test(p)) return true;
  return false;
}

let total = 0;
for (const file of files(SRC)) {
  if (SKIP.some((r) => r.test(file))) continue;
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const visit = (n) => {
    if (ts.isTemplateExpression(n) && !ts.isTaggedTemplateExpression(n.parent)) {
      const parts = [n.head.text, ...n.templateSpans.map((s) => s.literal.text)];
      let key = n.head.text;
      n.templateSpans.forEach((s, i) => (key += `{${i}}` + s.literal.text));
      const words = parts.join(' ');
      const skip =
        !/^[A-Z“]/.test(key.trim()) ||
        !/[A-Za-z]{2,}[^{}]* [^{}]*[A-Za-z]{2,}|[A-Za-z]{3,} \{|\} [A-Za-z]{3,}/.test(key) ||
        /[<>=/\\]|https?:|wz-|--/.test(words) ||
        inside(n, (p) => ts.isJsxAttribute(p) && NO_ATTR.has(p.name.getText(sf))) ||
        inside(n, (p) => ts.isNewExpression(p) || (ts.isCallExpression(p) && /^(console\.|t$|log|warn|Error)/.test(p.expression.getText(sf)))) ||
        inside(n, (p) => ts.isTemplateExpression(p));
      if (!skip) {
        const vars = n.templateSpans.map((s, i) => `${i}: ${s.expression.getText(sf)}`).join(', ');
        edits.push({ start: n.getStart(sf), end: n.getEnd(), text: `t(${JSON.stringify(key)}, { ${vars} })` });
        return;
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  total += edits.length;
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (!/import \{ t \} from '[./]*i18n'/.test(out)) {
    const rel = path.relative(path.dirname(file), path.join(SRC, 'i18n')).replace(/\\/g, '/');
    const imports = [...out.matchAll(/^import [^;]*;\s*$/gm)];
    const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length : 0;
    out = out.slice(0, at) + `\nimport { t } from '${rel.startsWith('.') ? rel : './' + rel}';` + out.slice(at);
  }
  fs.writeFileSync(file, out);
  console.log(path.relative(SRC, file), edits.length);
}
console.log(total, 'templates');
