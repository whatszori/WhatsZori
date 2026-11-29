// Third pass: shown strings the first two passes can't see.
//   {busy ? 'Saving…' : 'Save'}  placeholder={rail ? 'Search or start a new chat' : 'Search'}
//   const LABELS = { chats: 'Chats', ... }   return 'online'   ...
// A string is wrapped when it reads as text and ends up in a JSX child or attribute (through
// ternaries, ||, ??), in a shown property, a toast or setter call, a return, or as a value in an
// UPPER_CASE constant table.
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const SRC = path.join(__dirname, '..', 'src');
const SKIP = [/[\\/]api[\\/]/, /\.test\./, /[\\/]dev[\\/]/, /[\\/]i18n[\\/]/, /[\\/]plugin-core[\\/]demo/, /[\\/]theme[\\/]/, /[\\/]themes[\\/]/, /[\\/]lib[\\/](search|markdown|linkify|highlight|geo|phone|copy-messages|hotkeys|wav|rng)\.ts$/];
const NO_ATTR = new Set(['className', 'key', 'href', 'src', 'id', 'style', 'to', 'htmlFor', 'type', 'role', 'name', 'value', 'defaultValue', 'variant', 'size', 'placement', 'kind', 'icon', 'autoComplete', 'accept', 'lang', 'dir', 'method', 'target', 'rel', 'inputMode', 'download', 'tooltipPlacement', 'aria-haspopup', 'aria-live', 'aria-current', 'aria-controls', 'aria-describedby', 'aria-labelledby', 'data-testid']);
const PROPS = new Set(['label', 'title', 'description', 'hint', 'lead', 'text', 'ok', 'placeholder', 'alt', 'heading', 'subtitle', 'help', 'confirm', 'empty', 'tooltip', 'body', 'message', 'name', 'caption', 'sub', 'status', 'detail', 'note']);
const CALLS = new Set(['toastError', 'toastInfo', 'setError', 'confirm', 'setStatus', 'setMessage', 'setNote', 'done', 'fail']);

function looksLikeText(v) {
  v = v.trim();
  if (v.length < 2 || !/[A-Za-z]{2}/.test(v)) return false;
  if (/^[a-z0-9_.:/#@?=&%*-]+$/.test(v) && !/^(online|typing…|typing\.\.\.|recording…|you|edited|online|yesterday|today)$/.test(v)) return false;
  if (/^(https?:|mailto:|data:|\/|\.|#)/.test(v)) return false;
  if (/^wz-|^--|var\(|px$|^\d/.test(v)) return false;
  if (/^[A-Z][a-zA-Z]+$/.test(v) && /[a-z][A-Z]/.test(v)) return false;
  if (/^(Ctrl|Alt|Shift|Esc|Enter|Tab|Arrow)[\s+A-Za-z0-9,↑↓/]*$/.test(v)) return false;
  if (/^(WhatsZori|WhatsApp|GitHub|SDK|CSS|HTML|JSON|TXT|PNG|JPEG|WebP|MP4|vCard|OK)$/.test(v)) return false;
  if (/^[a-z]+(-[a-z]+)+$/.test(v)) return false; // kebab ids
  if (/^[a-z]+([A-Z][a-z]+)+$/.test(v)) return false; // camel ids
  if (/\{[a-z]+\}/.test(v)) return false; // already a template for t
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

// where a string ends up, looking through ternary branches, ||, ?? and parentheses
function destination(n) {
  let cur = n;
  for (;;) {
    const p = cur.parent;
    if (!p) return null;
    if (ts.isParenthesizedExpression(p)) cur = p;
    else if (ts.isConditionalExpression(p) && p.condition !== cur) cur = p;
    else if (ts.isBinaryExpression(p) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(p.operatorToken.kind) && p.right === cur) cur = p;
    else if (ts.isAsExpression(p) || ts.isSatisfiesExpression?.(p)) cur = p;
    else return { node: p, child: cur };
  }
}

let total = 0;
for (const file of files(SRC)) {
  if (SKIP.some((r) => r.test(file))) continue;
  const text = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const wrap = (lit, inJsxAttr) => {
    edits.push({ start: lit.getStart(sf), end: lit.getEnd(), text: inJsxAttr ? `{t(${JSON.stringify(lit.text)})}` : `t(${JSON.stringify(lit.text)})` });
  };
  const visit = (n) => {
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && looksLikeText(n.text)) {
      // already t('...')
      if (ts.isCallExpression(n.parent) && n.parent.expression.getText(sf).match(/^(t|plural)$/)) return;
      if (ts.isImportDeclaration(n.parent) || ts.isExportDeclaration(n.parent)) return;
      const d = destination(n);
      if (d) {
        const { node: p, child } = d;
        let ok = false;
        // {cond ? 'A' : 'B'} as a child or an attribute value
        if (ts.isJsxExpression(p)) {
          const attr = p.parent && ts.isJsxAttribute(p.parent) ? p.parent.name.getText(sf) : null;
          ok = attr === null || !NO_ATTR.has(attr);
          // a plain attr="..." string was handled by the first pass
        } else if (ts.isPropertyAssignment(p) && p.initializer === child) {
          const name = p.name.getText(sf).replace(/['"]/g, '');
          if (PROPS.has(name)) ok = true;
          // values of an UPPER_CASE table: const LABELS = { chats: 'Chats' }
          let o = p.parent;
          const decl = o && o.parent && ts.isVariableDeclaration(o.parent) ? o.parent : o && o.parent && (ts.isAsExpression(o.parent) || ts.isSatisfiesExpression?.(o.parent)) && ts.isVariableDeclaration(o.parent.parent) ? o.parent.parent : null;
          if (decl && /^[A-Z][A-Z0-9_]+$/.test(decl.name.getText(sf)) && /^[A-Z“(]/.test(n.text) && / |[a-z]{3}/.test(n.text)) ok = true;
        } else if (ts.isCallExpression(p) && p.arguments.includes(child) && CALLS.has(p.expression.getText(sf))) {
          ok = true;
        } else if (ts.isReturnStatement(p) && /^[A-Z]/.test(n.text.trim()) && / /.test(n.text)) {
          ok = true;
        } else if (ts.isReturnStatement(p) && /^(online|typing…|recording…|Yesterday|Today)$/.test(n.text)) {
          ok = true;
        }
        if (ok) {
          wrap(n, false);
          return;
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  total += edits.length;
  let out = text;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (!/import \{[^}]*\bt\b[^}]*\} from '[./]*i18n'/.test(out)) {
    const rel = path.relative(path.dirname(file), path.join(SRC, 'i18n')).replace(/\\/g, '/');
    const imports = [...out.matchAll(/^import [^;]*;\s*$/gm)];
    const at = imports.length ? imports[imports.length - 1].index + imports[imports.length - 1][0].length : 0;
    out = out.slice(0, at) + `\nimport { t } from '${rel.startsWith('.') ? rel : './' + rel}';` + out.slice(at);
  }
  if (process.argv.includes('--write')) fs.writeFileSync(file, out);
  console.log(path.relative(SRC, file), edits.length, edits.slice(0, 4).map((e) => e.text).join(' | '));
}
console.log(total, 'strings');
