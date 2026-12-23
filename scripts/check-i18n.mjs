import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { english as messages } from '../src/i18n/messages-en.ts';
import { english as catalog } from '../shared/catalog-en.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const srcDir = join(root, 'src');

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) files.push(...walk(full));
    else if (['.ts', '.tsx'].includes(extname(full))) files.push(full);
  }
  return files;
}

// Match static single- or double-quoted string literals inside t('...') and msg('...')
const CALL_PATTERN = /\b(?:t|msg)\(\s*(['"])((?:\\.|(?!\1)[^\\\r\n])+)\1/g;

function unescapeLiteral(raw) {
  return raw.replace(/\\(['"\\nrt])/g, (_, ch) => {
    if (ch === 'n') return '\n';
    if (ch === 'r') return '\r';
    if (ch === 't') return '\t';
    return ch;
  });
}

const missing = [];
let checked = 0;

for (const file of walk(srcDir)) {
  if (file.endsWith('messages-en.ts')) continue;
  const content = readFileSync(file, 'utf8');
  for (const match of content.matchAll(CALL_PATTERN)) {
    const key = unescapeLiteral(match[2]).trim();
    if (!key) continue;
    checked++;
    if (Object.hasOwn(messages, key) || Object.hasOwn(catalog, key)) continue;
    // Allow pure punctuation/symbol strings or English-only brand strings
    if (!/[\p{L}]/u.test(key)) continue;
    const line = content.slice(0, match.index).split('\n').length;
    missing.push({ file: file.replace(root, ''), line, key });
  }
}

if (missing.length) {
  console.error(`Missing English translations (${missing.length} found out of ${checked} calls):`);
  for (const item of missing) {
    console.error(`  ${item.file}:${item.line} -> ${JSON.stringify(item.key)}`);
  }
  process.exit(1);
}

console.log(`i18n check passed: ${checked} t()/msg() literals verified against messages-en.ts & catalog-en.ts.`);
