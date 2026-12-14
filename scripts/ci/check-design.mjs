import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';
import ts from 'typescript';

const read = path => readFileSync(path, 'utf8');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const errors = [];
const tokensFile = 'src/styles/design-tokens.css';
const tokens = new Map();
const system = 'src/styles/design-system.css';
const imports = new Set();
postcss.parse(read(system), { from: system }).walkAtRules('import', rule => {
  const path = /^['"]([^'"]+)['"]/.exec(rule.params)?.[1];
  if (path) imports.add(path);
});
const source = postcss.parse(read(tokensFile), { from: tokensFile });
source.walkDecls(/^--sp-/, decl => {
  if (decl.parent.selector === ':root' && decl.parent.parent.type === 'root') tokens.set(decl.prop, decl.value);
});

// Check the shared entry point even when only JSX or a build configuration changed.
for (const part of ['design-tokens', 'module-ribbon', 'module-design', 'apple-shell', 'apple-modules',
  'apple-management', 'apple-operations', 'apple-qhse']) {
  if (!imports.has('./' + part + '.css')) errors.push('Feuille commune manquante : ' + part);
}
const entries = git('ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', 'src/main.tsx', 'src/**/main.tsx');
for (const path of entries.split('\0').filter(Boolean)) {
  const entry = ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest);
  if (!entry.statements.some(node => ts.isImportDeclaration(node)
    && /^[./]+styles\/design-system\.css$/.test(node.moduleSpecifier.text))) {
    errors.push(path + ' doit charger styles/design-system.css');
  }
}
for (const key of ['shell', 'canvas', 'surface', 'text', 'heading', 'muted', 'border', 'primary', 'primary-hover',
  'primary-soft', 'focus', 'font', 'control-radius', 'panel-radius', 'shadow']) {
  if (!tokens.has('--sp-' + key)) errors.push('Variable de charte absente : --sp-' + key);
}
if (tokens.get('--sp-shell') !== '#000000') errors.push('Le fond de navigation SeaPilot doit rester noir.');
const charter = read('docs/design/design-system.md');
const palette = new Set();
for (const [, token, color] of charter.matchAll(/\x60(--sp-[\w-]+)\x60\s*=\s*\x60(#[\da-f]{6})\x60/gi)) {
  palette.add(token);
  if (tokens.get(token)?.toLowerCase() !== color.toLowerCase()) {
    errors.push(token + ' diffère de la couleur documentée ' + color);
  }
}
for (const token of ['--sp-shell', '--sp-canvas', '--sp-surface', '--sp-text', '--sp-primary', '--sp-focus']) {
  if (!palette.has(token)) errors.push('Couleur à documenter dans la charte : ' + token);
}

// Review new declarations only. Legacy sheets are migrated as the interface evolves.
const requestedBase = process.env.DESIGN_BASE_SHA;
const base = requestedBase && !/^0+$/.test(requestedBase)
  ? requestedBase
  : git('merge-base', 'HEAD', 'origin/main').trim();
const paths = ['src/*.css', 'src/*.tsx'];
const modified = git('diff', '--name-only', '-z', '--diff-filter=ACMR', base, '--', ...paths);
const untracked = git('ls-files', '--others', '--exclude-standard', '-z', '--', ...paths);
const files = new Set((modified + untracked).split('\0').filter(Boolean));
const newFiles = new Set(untracked.split('\0'));

function changedLines(path) {
  if (newFiles.has(path)) return () => true;
  const diff = git('diff', '--no-ext-diff', '--unified=0', base, '--', path);
  const ranges = Array.from(diff.matchAll(/^@@ -[\d,]+ \+(\d+)(?:,(\d+))? @@/gm), match => {
    const start = Number(match[1]);
    return [start, start + Number(match[2] ?? 1) - 1];
  });
  return (first, last) => ranges.some(([start, end]) => end >= start && start <= last && end >= first);
}

function checkStyle(path, line, property, value) {
  const prop = property.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  const issue = reason => errors.push(path + ':' + line + ' — ' + property + ' : ' + reason);
  if (tokens.has(prop) && !/^var\(--sp-/.test(value)) issue('définir cette variable dans design-tokens.css');
  if (/(?:^|-)color$|^background|^border|^outline|^box-shadow|^--/.test(prop)
    && /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|lab|lch|hwb)\(|^(?:white|black|blue|red|green)$/i.test(value)) {
    issue('utiliser une couleur de la charte');
  }
  if (prop === 'font-family' && !/^(?:inherit|var\()/.test(value)) issue('utiliser var(--sp-font)');
  if (/^border(?:-[\w-]+)?-radius$/.test(prop) && !/^(?:0|50%|inherit|initial|unset)$|var\(/.test(value)) {
    issue('utiliser un rayon de la charte');
  }
  if (prop === 'box-shadow' && !/^(?:none|inherit|initial|unset)$|var\(/.test(value)) issue('utiliser une ombre de la charte');
}

for (const path of files) {
  if (path === tokensFile || /\.(?:test|spec)\.tsx$/.test(path)) continue;
  const text = read(path);
  const changed = changedLines(path);
  if (path.endsWith('.css')) {
    postcss.parse(text, { from: path }).walkDecls(decl => {
      const { start, end } = decl.source;
      if (!changed(start.line, end.line)) return;
      for (let parent = decl.parent; parent; parent = parent.parent) {
        if (parent.name === 'media' && /^print\b/.test(parent.params)) return;
      }
      const note = decl.prev();
      if (note?.type === 'comment' && /^charte-(?:metier|document):\s*\S/.test(note.text)) return;
      checkStyle(path, start.line, decl.prop, decl.value);
    });
    continue;
  }
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const line = pos => file.getLineAndCharacterOfPosition(pos).line + 1;
  function inspectJsx(node) {
    if (ts.isJsxAttribute(node) && node.name.getText(file) === 'style') {
      const expression = node.initializer?.expression;
      if (!expression || !ts.isObjectLiteralExpression(expression)) return;
      for (const prop of expression.properties) {
        if (!ts.isPropertyAssignment(prop) || typeof prop.name.text !== 'string'
          || !changed(line(prop.getStart()), line(prop.end))) continue;
        if (ts.isStringLiteralLike(prop.initializer) || ts.isNumericLiteral(prop.initializer)) {
          checkStyle(path, line(prop.getStart()), prop.name.text, prop.initializer.text);
        }
      }
    }
    ts.forEachChild(node, inspectJsx);
  }
  inspectJsx(file);
}
if (errors.length) {
  console.error(errors.join('\n'));
  console.error('Référence : docs/design/design-system.md');
  process.exitCode = 1;
} else {
  console.log('Charte SeaPilot vérifiée. Fichiers CSS et TSX modifiés : ' + files.size);
}
