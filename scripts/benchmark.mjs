// Run after npm run build. Playwright is optional and never ships with the game.
// --gpu-time adds a separate GPU timer pass when the driver exposes WebGL queries.
import { preview } from 'vite';
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { cpus, release, totalmem } from 'node:os';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createGame, serialize, tick } from '../src/engine.js';

const { values } = parseArgs({ options: {
  width: { type: 'string', default: '1920' }, height: { type: 'string', default: '1080' },
  seconds: { type: 'string', default: '15' }, speed: { type: 'string', default: '3' },
  save: { type: 'string' }, capped: { type: 'boolean' }, dist: { type: 'string', default: 'dist' },
  'gpu-time': { type: 'boolean' }, watch: { type: 'boolean' },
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
const warmupMs = 4000;
const sha256 = data => createHash('sha256').update(data).digest('hex');

function distribution(samples) {
  if (!samples.length) throw Error('No samples captured');
  samples.sort((a,b) => a - b);
  const percentile = p => +samples[Math.ceil(p * samples.length) - 1].toFixed(3);
  return { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99),
    max: percentile(1), overBudgetPercent: +(100 * samples.filter(ms => ms > 1000 / 240).length / samples.length).toFixed(2) };
}

// This code runs only in the benchmark's isolated page. Use native RAFs for
// sampling so the game callback timings exclude the sampler's own work.
function installProbe(input) {
  localStorage.setItem('corner-table.save.v1', input);
  const next = window.requestAnimationFrame.bind(window);
  let cpu = 0, gl, before, after;
  window.requestAnimationFrame = callback => next(t => {
    before?.();
    const start = performance.now();
    try { callback(t); } finally {
      cpu += performance.now() - start;
      after?.();
    }
  });

  // Count shadow and thumbnail draws in total work, but only draws to the
  // default framebuffer qualify as a submitted restaurant frame.
  function countDraws() {
    const counts = { total: 0, screen: 0 };
    let target = gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING);
    const bind = gl.bindFramebuffer;
    gl.bindFramebuffer = function (type, buffer) {
      if (type !== gl.READ_FRAMEBUFFER) target = buffer;
      return bind.call(this, type, buffer);
    };
    const ops = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'];
    for (const op of ops) {
      const draw = gl[op];
      gl[op] = function (...args) {
        counts.total++;
        if (!target) counts.screen++;
        return draw.apply(this, args);
      };
    }
    counts.restore = () => {
      delete gl.bindFramebuffer;
      for (const op of ops) delete gl[op];
    };
    return counts;
  }

  // Navigation to the first GPU-complete scene with a usable speed control.
  // Poll a fence on later frames, without forcing a synchronous readback.
  const probe = window.cornerBenchmark = {};
  before = () => {
    gl = document.querySelector('.restaurant-canvas')?.getContext('webgl2');
    if (!gl) return;
    before = null;
    const draws = countDraws();
    after = () => {
      if (!draws.screen) return;
      draws.restore();
      after = null;
      probe.firstSubmissionMs = performance.now();
      const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      next(function ready() {
        const result = gl.clientWaitSync(fence, 0, 0);
        if (result === gl.TIMEOUT_EXPIRED) return next(ready);
        gl.deleteSync(fence);
        if (result === gl.WAIT_FAILED || gl.isContextLost()) throw Error('First frame GPU fence failed');
        const button = document.querySelector('[data-speed="1"]');
        const { x, y, width, height } = button.getBoundingClientRect();
        if (button.disabled || !button.contains(document.elementFromPoint(x + width / 2, y + height / 2))) {
          throw Error('Speed control unavailable on first frame');
        }
        probe.firstUsableFrameMs = performance.now();
      });
    };
  };

  probe.measure = ms => new Promise(resolve => {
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

  probe.inspect = async () => {
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const buffer = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const viewport = [innerWidth, innerHeight], css = [gl.canvas.clientWidth, gl.canvas.clientHeight];
    const nativeResolution = buffer.every((n, i) => n === viewport[i] * devicePixelRatio && css[i] === viewport[i]);
    const { antialias } = gl.getContextAttributes();
    const samples = gl.getParameter(gl.SAMPLES);
    const calls = [], intervals = [];
    const draws = countDraws();
    let started, now, lastRender, renderedFrames = 0;
    try {
      // Cover at least one 250 ms simulation step, even on very fast GPUs.
      for (let i = 0; i <= 30 || now - started < 350; i++) {
        await new Promise(next);
        now = performance.now();
        if (!i) started = now;
        else calls.push(draws.total);
        if (draws.screen) {
          if (i) renderedFrames++;
          if (lastRender !== undefined) intervals.push(now - lastRender);
          lastRender = now;
        }
        draws.total = draws.screen = 0;
      }
    } finally { draws.restore(); }
    if (!intervals.length) throw Error('No repeated restaurant frames submitted');
    return { backend: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      buffer, viewport, css, devicePixelRatio, antialias, samples, nativeResolution,
      nativeMSAA: nativeResolution && antialias && samples > 1,
      calls, intervals, renderedFrames, elapsed: now - started };
  };

  // Sample the game canvas alone, before its WebGL drawing buffer is discarded.
  // Changes to the DOM clock, counters or pointer cannot pass this check.
  probe.motion = async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = Math.round(320 * gl.canvas.height / gl.canvas.width);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const changes = [];
    let previous;
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise(resolve => setTimeout(resolve, 350));
      await new Promise(next);
      ctx.drawImage(gl.canvas, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      if (previous) {
        let changed = 0;
        for (let p = 0; p < pixels.length; p += 4) {
          if (Math.abs(pixels[p] - previous[p]) > 4 || Math.abs(pixels[p + 1] - previous[p + 1]) > 4 ||
              Math.abs(pixels[p + 2] - previous[p + 2]) > 4) changed++;
        }
        changes.push(changed);
      }
      previous = pixels;
    }
    if (!changes.some(Boolean)) throw Error('Frozen restaurant canvas during live service');
    return { sampleSize: [canvas.width, canvas.height], changedPixels: changes };
  };

  // Only measure complete game callbacks. Do not wait for a query result
  // inside a measured frame. A disjoint invalidates the whole sample.
  probe.gpuTime = async () => {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return { status: 'unavailable' };
    const queries = [];
    gl.getParameter(ext.GPU_DISJOINT_EXT);
    try {
      before = () => {
        const query = gl.createQuery();
        queries.push(query);
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      };
      after = () => gl.endQuery(ext.TIME_ELAPSED_EXT);
      for (let i = 0; i < 60; i++) await new Promise(next);
      before = after = null;
      if (!queries.length) throw Error('No game callbacks for GPU timing');
      const deadline = performance.now() + 5000;
      while (!queries.every(q => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE))) {
        if (performance.now() >= deadline) return { status: 'timeout' };
        await new Promise(next);
      }
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) return { status: 'disjoint' };
      const times = queries.map(q => gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
      if (times.some(t => !Number.isFinite(t) || t <= 0)) return { status: 'invalid' };
      return { status: 'measured', times };
    } finally {
      before = after = null;
      for (const query of queries) gl.deleteQuery(query);
    }
  };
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
  await page.addInitScript(installProbe, save);
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/');
  await page.locator('.restaurant-canvas').waitFor({ timeout: 10000 });
  if (await page.locator('.toast-error:visible').count()) throw Error('Could not load benchmark save');
  await page.waitForFunction(() => window.cornerBenchmark.firstUsableFrameMs, null, { timeout: 30000 });
  const startup = await page.evaluate(() => {
    const { firstSubmissionMs, firstUsableFrameMs } = window.cornerBenchmark;
    return { firstSubmissionMs: +firstSubmissionMs.toFixed(2), firstUsableFrameMs: +firstUsableFrameMs.toFixed(2) };
  });
  if (values.watch) {
    await page.keyboard.press('v');
    await page.locator('#live-controls').waitFor({ timeout: 6000 });
  }
  await page.locator('[data-speed="' + values.speed + '"]').click();
  await page.locator('.active[data-speed="' + values.speed + '"]').waitFor({ timeout: 3000 });
  await page.mouse.move(0, 0);
  await observeProcesses();
  const runtime = await context.newCDPSession(page);
  const heap = () => runtime.send('Runtime.getHeapUsage');
  const guestCount = () => page.locator('#guest-count').innerText();
  await page.waitForTimeout(warmupMs);
  const initial = await guestCount(), before = await heap();
  const stats = await page.evaluate(ms => window.cornerBenchmark.measure(ms), duration);
  const after = await heap(), final = await guestCount();
  await runtime.detach();

  // Neither draw interception, pixel readback nor GPU queries run during the
  // interval and callback measurements. Keep their sample counts separate.
  const { calls, intervals, renderedFrames, elapsed, ...hardware } = await page.evaluate(() => window.cornerBenchmark.inspect());
  const gpu = values['gpu-time'] ? await page.evaluate(() => window.cornerBenchmark.gpuTime()) : { status: 'disabled' };
  const motion = await page.evaluate(() => window.cornerBenchmark.motion());
  if (values.watch) {
    await page.keyboard.press('v');
    await page.locator('#live-controls').waitFor({ state: 'hidden', timeout: 3000 });
  }
  if (!await page.locator('.session-controls [data-action="save"]').isVisible()) {
    await page.locator('[data-action="settings"]').click();
  }
  await page.locator('[data-action="save"]:visible').click();
  const simulated = await page.evaluate(() => JSON.parse(localStorage.getItem('corner-table.save.v1')).elapsed);
  const advancedSeconds = simulated - JSON.parse(save).elapsed;
  if (!(advancedSeconds > 0)) throw Error('Simulation clock did not advance');
  if (errors.length) throw Error(errors.join('\n'));
  const processors = cpus();
  console.log(JSON.stringify({
    machine: { platform: process.platform, release: release(), arch: process.arch, cpu: processors[0]?.model,
      logicalCPUs: processors.length, ramBytes: totalmem(), node: process.version },
    indexSHA256: sha256(readFileSync(resolve(values.dist, 'index.html'))), saveSHA256: sha256(save),
    browser: browser.version(), ...hardware, capped: Boolean(values.capped), speed: +values.speed,
    camera: values.watch ? 'watch' : 'room',
    ...startup, warmupMs, guests: [+initial, +final], frames: stats.intervals.length, elapsedMs: +stats.elapsed.toFixed(2),
    rafPerSecond: +(stats.intervals.length * 1000 / stats.elapsed).toFixed(1), intervalMs: distribution(stats.intervals),
    callbackWorkMs: distribution(stats.callbacks), heapBytes: { before, after }, medianGLDraws: distribution(calls).p50,
    drawProbe: { rafs: calls.length, renderedFrames, elapsedMs: +elapsed.toFixed(2),
      renderedPerSecond: +(renderedFrames * 1000 / elapsed).toFixed(1), renderedIntervalMs: distribution(intervals) },
    gpuTiming: gpu.times ? { status: gpu.status, samples: gpu.times.length, intervalMs: distribution(gpu.times) } : gpu,
    motion: { ...motion, advancedSeconds },
  }, null, 2));
} finally {
  if (session) await observeProcesses().catch(() => {});
  await context?.close().catch(() => {});
  await browser?.close().catch(() => {});
  await launcher?.close().catch(() => launcher.kill());
  await server?.close();
  for (let attempt = 0; attempt < 8 && surviving().length; attempt++) await delay(250);
  if (surviving().length || server?.httpServer?.listening) throw Error('Check benchmark processes ' + surviving().join(','));
}
