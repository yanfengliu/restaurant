// Run after npm run build. Playwright is optional and never ships with the game.
import { preview } from 'vite';
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createGame, serialize, tick } from '../src/engine.js';

const { values } = parseArgs({ options: {
  width: { type: 'string', default: '1920' }, height: { type: 'string', default: '1080' },
  seconds: { type: 'string', default: '15' }, speed: { type: 'string', default: '3' },
  save: { type: 'string' }, capped: { type: 'boolean' }, dist: { type: 'string', default: 'dist' },
} });
const width = Number(values.width), height = Number(values.height), duration = Number(values.seconds) * 1000;
if (![width, height, duration].every(n => Number.isSafeInteger(n) && n > 0) || !['1', '2', '3'].includes(values.speed)) {
  throw Error('Use positive pixel sizes, a duration in seconds and speed 1, 2 or 3.');
}
const { chromium } = await import(process.env.PLAYWRIGHT_PATH
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href : 'playwright');
// A fresh 57-second lunch exercises preparation, waiting and returns immediately.
// Pass one saved lunch to compare two builds with exactly the same initial state.
function lunchSave() {
  const lunch = createGame();
  tick(lunch, 57);
  return serialize(lunch);
}
const save = values.save ? readFileSync(values.save, 'utf8') : lunchSave();

function distribution(samples) {
  if (!samples.length) throw Error('No samples captured');
  samples.sort((a,b) => a - b);
  const percentile = p => +samples[Math.ceil(p * samples.length) - 1].toFixed(3);
  return { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99),
    max: percentile(1), overBudgetPercent: +(100 * samples.filter(ms => ms > 1000 / 240).length / samples.length).toFixed(2) };
}

const observed = new Set(), errors = [];
let server, launcher, browser, session, context;
async function observeProcesses() {
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  for (const { id } of processInfo) observed.add(id);
}
function surviving() {
  return [...observed].filter(id => { try { process.kill(id, 0); return true; } catch { return false; } });
}
try {
  server = await preview({ configFile: false, logLevel: 'error', build: { outDir: resolve(values.dist) },
    preview: { host: '127.0.0.1', port: 0, open: false } });
  launcher = await chromium.launchServer({ headless: true, host: '127.0.0.1', executablePath: process.env.CHROME_PATH,
    args: ['--enable-gpu', '--corner-table-benchmark=' + process.pid,
      ...(values.capped ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])] });
  observed.add(launcher.process().pid);
  browser = await chromium.connect(launcher.wsEndpoint());
  session = await browser.newBrowserCDPSession();
  context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error' && !message.text().includes('404')) errors.push(message.text()); });
  await page.addInitScript(input => {
    if (input) localStorage.setItem('corner-table.save.v1', input);
    // Sum only the game's animation callbacks, including driver submission.
    // Use a separate native callback to measure actual callback spacing.
    const next = window.requestAnimationFrame.bind(window);
    let cpu = 0;
    window.requestAnimationFrame = callback => next(t => {
      const start = performance.now();
      try { callback(t); } finally { cpu += performance.now() - start; }
    });
    window.measureFrames = ms => new Promise(resolve => {
      const intervals = [], callbacks = [];
      let started, last;
      function sample() {
        const now = performance.now();
        if (last !== undefined) { intervals.push(now - last); callbacks.push(cpu); }
        else started = now;
        last = now;
        cpu = 0;
        if (now - started < ms) next(sample);
        else resolve({ intervals, callbacks, elapsed: now - started });
      }
      next(sample);
    });
  }, save);
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/');
  await page.locator('.restaurant-canvas').waitFor({ timeout: 10000 });
  if (await page.locator('.toast-error:visible').count()) throw Error('Could not load benchmark save');
  await page.locator('[data-speed="' + values.speed + '"]').click();
  await page.locator('.active[data-speed="' + values.speed + '"]').waitFor({ timeout: 3000 });
  await page.mouse.move(0, 0);
  await observeProcesses();
  await page.waitForTimeout(4000);
  const guestCount = () => page.locator('#guest-count').innerText();
  const initial = await guestCount();
  const stats = await page.evaluate(ms => window.measureFrames(ms), duration);
  const final = await guestCount();
  // Instrument draws separately so dispatch interception cannot bias frame timing.
  const gpu = await page.evaluate(async () => {
    const gl = document.querySelector('.restaurant-canvas').getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const draws = [], originals = {};
    let count = 0;
    try {
      for (const op of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        originals[op] = gl[op];
        gl[op] = function (...args) { count++; return originals[op].apply(this, args); };
      }
      for (let i = 0; i < 30; i++) {
        await new Promise(requestAnimationFrame);
        if (i) draws.push(count);
        count = 0;
      }
    } finally { Object.assign(gl, originals); }
    return { backend: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], calls: draws };
  });
  if (errors.length || !gpu.calls.some(Boolean)) throw Error(errors.join('\n') || 'No draw calls in live service');
  const { calls, ...hardware } = gpu;
  console.log(JSON.stringify({ browser: browser.version(), ...hardware, capped: Boolean(values.capped), speed: +values.speed,
    guests: [+initial, +final], frames: stats.intervals.length, elapsedMs: +stats.elapsed.toFixed(2),
    rafPerSecond: +(stats.intervals.length * 1000 / stats.elapsed).toFixed(1), intervalMs: distribution(stats.intervals),
    callbackWorkMs: distribution(stats.callbacks), medianGLDraws: distribution(calls).p50 }, null, 2));
} finally {
  if (session) await observeProcesses().catch(() => {});
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
  await launcher?.close().catch(() => launcher.kill());
  await server?.close();
  for (let attempt = 0; attempt < 8 && surviving().length; attempt++) await delay(250);
  if (surviving().length || server?.httpServer?.listening) throw Error('Check benchmark processes ' + surviving().join(','));
}
