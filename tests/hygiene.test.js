import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED_DEBUG_KEYS = new Set(['getState', 'screenPosition']);
const EXTERNAL_GAME_TITLES = [
  /\btaste\s*maker\b/i,
  /\bovercooked\b/i,
  /\bplate\s*up\b/i,
  /\bdiner\s*dash\b/i,
  /\bcooking\s*mama\b/i,
  /\brestaurant\s*tycoon\b/i,
  /\bchef\s*life\b/i,
];

function walkFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

test('src/main.js exposes only read-only dev inspection on window, never mutable engine state', () => {
  const source = readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');
  const windowAssignments = [...source.matchAll(/\b(?:window|globalThis)\.([A-Za-z_$][\w$]*)\s*=/g)];
  assert.equal(
    windowAssignments.length,
    1,
    `expected exactly 1 dev-only window assignment (window.__cornerTable), found: ${windowAssignments.map((m) => m[1]).join(', ')}`,
  );
  assert.equal(windowAssignments[0][1], '__cornerTable');

  const hookMatch = /if\s*\(\s*import\.meta\.env\.DEV\s*\)\s*\{\s*window\.__cornerTable\s*=\s*\{([\s\S]*?)\};?\s*\}/.exec(source);
  assert.ok(hookMatch, 'window.__cornerTable must be guarded by if (import.meta.env.DEV) with an inline object literal');

  const body = hookMatch[1];
  const keys = [...body.matchAll(/^\s*([A-Za-z_$][\w$]*)\s*:/gm)].map((m) => m[1]);
  assert.ok(keys.length > 0, 'parsed zero keys from window.__cornerTable');
  for (const key of keys) {
    assert.ok(
      ALLOWED_DEBUG_KEYS.has(key),
      `window.__cornerTable exposes disallowed key "${key}"; keep window inspection read-only`,
    );
  }
  assert.match(
    body,
    /getState\s*:\s*\(\s*\)\s*=>\s*JSON\.parse\s*\(\s*serialize\s*\(\s*game\s*\)\s*\)/,
    'getState must return a serialized clone rather than live mutable engine state',
  );
});

test('src/ and index.html contain no external reference game titles', () => {
  const files = [
    path.join(ROOT, 'index.html'),
    ...walkFiles(path.join(ROOT, 'src')),
  ];
  assert.ok(files.length >= 5, `expected at least 5 product files to scan, found ${files.length}`);

  const hits = [];
  for (const absPath of files) {
    const relPath = path.relative(ROOT, absPath).replace(/\\/g, '/');
    const lines = readFileSync(absPath, 'utf8').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      for (const pattern of EXTERNAL_GAME_TITLES) {
        if (pattern.test(lines[i])) {
          hits.push(`${relPath}:${i + 1}: matched ${pattern} (${lines[i].trim()})`);
        }
      }
    }
  }
  assert.deepEqual(hits, [], 'external reference game titles belong only in docs/research.md, never in src/ or index.html');
});
