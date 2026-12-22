// Build an offline copy that can open directly in a desktop browser. The
// ordinary production build stays intact for Vite, hosting and benchmarks.
import { build } from 'vite';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
await build({ root });
const folders = await readdir(join(dist, 'assets'));
assert.equal(folders.length, 2, 'Check every production asset before packaging the game');
const html = await readFile(join(dist, 'index.html'), 'utf8');
const source = ext => folders.find(file => /^index-[\w-]+\.(js|css)$/.test(file) && file.endsWith(ext));
const jsFile = source('.js'), cssFile = source('.css');
assert.ok(jsFile && cssFile, 'Expected one script and one style');
const [script, css, license] = await Promise.all([
  readFile(join(dist, 'assets', jsFile), 'utf8'),
  readFile(join(dist, 'assets', cssFile), 'utf8'),
  readFile(join(root, 'node_modules/three/LICENSE'), 'utf8'),
]);
assert.doesNotMatch(css, /url\(\s*['"]?(?!data:)[a-z0-9_.\/]/i, 'Styles must work offline');
assert.doesNotMatch(script, /<\/script/i);
assert.doesNotMatch(css, /<\/style/i);
const bundled = html
  .replace(`<script type="module" crossorigin src="/assets/${jsFile}"></script>`, () =>
    `<!-- Three.js and its bundled addons\n${license}-->\n    <script type="module">\n${script}\n    </script>`)
  .replace(`<link rel="stylesheet" crossorigin href="/assets/${cssFile}">`, () => `<style>\n${css}\n    </style>`);
assert.ok(bundled.includes(script) && bundled.includes(css));
const out = join(root, 'output', 'play');
await mkdir(out, { recursive: true });
const path = join(out, 'Corner-Table.html');
await writeFile(path, bundled);
console.log('Offline game', path);
