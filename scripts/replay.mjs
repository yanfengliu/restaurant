// node scripts/replay.mjs [--stills-only | --study | --real-time] [--watch]
// Movies use fixed browser time by default. --real-time records the live display.
// Optional tooling: Playwright and its FFmpeg installation. PLAYWRIGHT_PATH may
// point to index.mjs. CHROME_PATH and FFMPEG_PATH may specify local executables.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { createGame, deserialize, dispatch, serialize, tick } from '../src/engine.js';

const { values } = parseArgs({ options: { watch: { type: 'boolean' }, 'stills-only': { type: 'boolean' }, study: { type: 'boolean' }, 'real-time': { type: 'boolean' } } });
assert.ok([values.study, values['real-time'], values['stills-only']].filter(Boolean).length <= 1, 'Choose a single replay mode');
assert.ok(!values.watch || (!values.study && !values['real-time']), 'The watch route uses the fixed clock');
const { chromium } = await import(process.env.PLAYWRIGHT_PATH
  ? pathToFileURL(resolve(process.env.PLAYWRIGHT_PATH)).href : 'playwright');
const root = resolve(import.meta.dirname, '..');
const viewport = { width: 1920, height: 1080 };
const start = 7.5, end = 25.5;
const times = [start, 9.75, 10, 13.5, 17.75, 20.25, 21.5, 22.75, 23, 24.75, end];
const shots = {
  room: { times },
  pass: { yaw: -0.51, pitch: 0.435, zoom: 4.93, focus: [8.7, 9], height: 0.67, times },
  table: { yaw: -0.66, pitch: 0.365, zoom: 6.9, focus: [9.48, 9.83], height: 0.68, times: [9.75, 21.5, 22.75, 23, 24.75, end] },
  stove: { yaw: 0.93, pitch: 0.61, zoom: 6.3, focus: [7.2, 7.7], height: 0.72, times: [13.5, 20.25] },
  aisle: { yaw: 0.83, pitch: 0.92, zoom: 2.94, focus: [10, 9.5], height: 0.57, times: [21.5] },
};

if (values.watch) shots.watch = { times };

const hash = data => createHash('sha256').update(data).digest('hex');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', windowsHide: true }).trim();
function source() {
  const files = ['index.html', 'package.json', 'package-lock.json'];
  for (const item of readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })) {
    if (item.isFile()) files.push(relative(root, join(item.parentPath, item.name)).replaceAll('\\', '/'));
  }
  return hash(JSON.stringify(files.sort().map(file => [file, hash(readFileSync(join(root, file)))])));
}
const scene = readFileSync(join(root, 'src/scene.js'), 'utf8');
const game = createGame();
assert.equal(game.seed, 741852);
const report = {
  created: new Date().toISOString(), revision: git('rev-parse', 'HEAD'),
  dirty: Boolean(git('status', '--porcelain', '--', 'src', 'index.html', 'package*.json')),
  sourceSHA256: source(), scriptSHA256: hash(readFileSync(import.meta.filename)),
  seed: game.seed, start, end, viewport, speed: 1,
  exposure: Number(scene.match(/\bexposure:\s*([\d.]+)/)?.[1]),
  toneMapping: scene.match(/\btoneMapping:\s*THREE\.(\w+)/)?.[1],
  stillClock: 'Playwright clock, 16 ms animation frames, first frame on or after each simulation step',
  views: {}, stills: [], films: [],
};
assert.ok(report.exposure && report.toneMapping, 'Check the current scene lighting profile');
tick(game, start);
assert.ok(dispatch(game, { type: 'SPEED', speed: 0 }).ok);
const save = serialize(game), guestId = game.guests[0].id;
report.saveSHA256 = hash(save);
const parent = join(root, 'output/gallery/living-restaurant/replays');
mkdirSync(parent, { recursive: true });
const out = mkdtempSync(join(parent, report.created.replaceAll(/[:.]/g, '-') + '-'));
const cacheDir = join(out, '.vite');

// Check independent expectations against the live browser, including the transfer
// of the same physical plate, rather than deriving expected phases from the run.
function verify(state, time, priorPlate) {
  const g = deserialize(JSON.stringify(state));
  assert.equal(g.speed, 1);
  assert.equal(g.elapsed, time, 'Missed replay checkpoint');
  const guest = g.guests.find(p => p.id === guestId);
  const alex = g.staff.find(p => p.name === 'Alex'), sam = g.staff.find(p => p.name === 'Sam');
  const order = g.orders.find(o => o.guestId === guestId);
  const plate = g.supplies.ware.find(w => w.id === (order?.wareId ?? guest.wareId));
  assert.equal(guest.state, time < 9.75 ? 'waiting' : time < 23 ? 'ordered' : 'eating');
  if (time < 9.75) {
    assert.equal(sam.task, 'taking-order');
    assert.equal(sam.guestId, guestId);
  } else if (time < 23) {
    assert.equal(order.recipeId, 'burger');
    assert.equal(order.createdAt, 9.75);
    assert.equal(order.state, time < 10 ? 'queued' : time < 17.75 ? 'cooking' : 'ready');
    if (time >= 10) {
      assert.ok(g.objects.some(item => item.id === order.sourceId && item.type === 'stove'));
      assert.equal(g.supplies.ware.filter(w => w.orderId === order.id).length, 1);
      if (time < 17.75) {
        assert.equal(alex.task, 'cooking');
        assert.equal(order.staffId, alex.id);
      } else {
        assert.equal(order.waiterId, sam.id);
        assert.equal(sam.task, time < 20.25 ? 'pickup' : 'serving');
      }
    }
  } else {
    assert.equal(order, undefined);
    assert.equal(guest.mealRecipeId, 'burger');
    assert.equal(plate.guestId, guestId);
    assert.notEqual(sam.task, 'serving');
    assert.notEqual(alex.task, 'cooking');
    if (time === end) assert.ok(g.orders.some(o => o.guestId !== guestId && o.state === 'queued'));
  }
  if (time >= 10) {
    assert.equal(plate.type, 'plate');
    if (priorPlate) assert.equal(plate.id, priorPlate);
    assert.equal(plate.state, time < 20.25 ? 'order' : time < 23 ? 'carriedMeal' : 'guest');
    if (plate.state === 'carriedMeal') assert.equal(plate.staffId, sam.id);
  }
  return { time, guest: guest.state, alex: alex.task, sam: sam.task, order: order?.state, plate: plate?.id, holder: plate?.state };
}

// Three projected points define the orthographic camera on the restaurant floor.
// Preserve the actual points as well as angles, magnification and input gestures.
function projection() {
  const point = window.__cornerTable.screenPosition;
  const origin = point(9, 10), east = point(10, 10), south = point(9, 11);
  if (origin.camera) return origin.camera;
  const x = east.x - origin.x, z = south.x - origin.x, scale = Math.hypot(x, z);
  return {
    yaw: Math.atan2(-z, x), pitch: Math.asin(Math.hypot(east.y - origin.y, south.y - origin.y) / scale),
    zoom: scale * 25 / innerHeight, origin, east, south,
  };
}
async function frame(page, name, fixed) {
  const inputs = ['Home'], view = shots[name], cx = viewport.width / 2, cy = viewport.height / 2;
  const settle = () => fixed ? page.clock.runFor(32) : page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  async function drag(button, dx, dy) {
    await page.mouse.move(cx, cy);
    await page.mouse.down({ button });
    await page.mouse.move(cx + dx, cy + dy, { steps: 4 });
    await page.mouse.up({ button });
    inputs.push({ button, dx, dy });
    await settle();
  }
  await page.keyboard.press('Home');
  await settle();
  if (name === 'watch') {
    await page.keyboard.press('v');
    inputs.push('V');
    await settle();
    assert.ok(await page.locator('#live-caption').isVisible(), 'Service view did not open');
  }
  if (view.focus) {
    const home = await page.evaluate(projection);
    await drag('right', (home.yaw - view.yaw) / 0.008, (view.pitch - home.pitch) / 0.006);
    const wheel = -1000 * Math.log(view.zoom / home.zoom);
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, wheel);
    inputs.push({ wheel });
    await settle();
    for (let i = 0; i < 5; i++) {
      const { x, y } = await page.evaluate(([x, z]) => window.__cornerTable.screenPosition(x, z), view.focus);
      const dx = cx - x, dy = view.height * viewport.height - y;
      if (Math.hypot(dx, dy) < 6) break;
      assert.ok(i < 4, 'Could not center ' + name);
      const fraction = Math.min(1, cx * 0.84 / Math.abs(dx), cy * 0.8 / Math.abs(dy));
      await drag('middle', dx * fraction, dy * fraction);
    }
  }
  await page.mouse.move(1, 1);
  await settle();
  const camera = await page.evaluate(projection);
  if (view.focus) for (const key of ['yaw', 'pitch', 'zoom']) assert.ok(Math.abs(camera[key] - view[key]) < 0.01, 'Unexpected ' + key);
  return { camera, inputs: [...inputs, 'Space'] };
}

const errors = [], observed = new Set();
let server, launcher, browser, session, checker, url;
async function observe() {
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  for (const { id } of processInfo) observed.add(id);
}
function surviving() {
  return [...observed].filter(id => { try { process.kill(id, 0); return true; } catch { return false; } });
}
const state = page => page.evaluate(() => window.__cornerTable.getState());
async function open(name, fixed) {
  // Playwright clocks are context-wide. Isolate each take, including its save.
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'en-US' });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('crash', () => errors.push('Page crashed'));
  await page.addInitScript(({ url, save }) => {
    if (location.href === url) localStorage.setItem('corner-table.save.v1', save);
  }, { url, save });
  if (fixed) {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  }
  await page.goto(url);
  assert.equal((await state(page)).speed, 0, 'Could not load the paused starter');
  assert.equal((await state(page)).elapsed, start);
  const view = await frame(page, name, fixed);
  const quality = await page.evaluate(() => {
    const gl = document.querySelector('.restaurant-canvas').getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return { renderer: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
      antialias: gl.getContextAttributes().antialias, samples: gl.getParameter(gl.SAMPLES),
      width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, dpr: devicePixelRatio };
  });
  assert.ok(quality.antialias && quality.dpr === 1 && quality.width === viewport.width && quality.height === viewport.height, 'Expected native antialiasing at 1920 × 1080');
  report.quality = quality;
  await observe();
  return { page, view };
}

// Decode exported pixels independently. Check the center so the HUD alone
// cannot make an empty WebGL buffer look like a successful capture.
async function inspect(bytes, film = false) {
  return checker.evaluate(async ({ base64, film, width, height }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 80; canvas.height = 45;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    function sample(element, w, h) {
      if (w !== width || h !== height) throw Error('Unexpected media dimensions');
      ctx.drawImage(element, w / 8, h / 8, w * 0.75, h * 0.75, 0, 0, 80, 45);
      const pixels = new Uint32Array(ctx.getImageData(0, 0, 80, 45).data.buffer);
      if (new Set(pixels).size < 100) throw Error('Blank capture');
      return pixels.slice();
    }
    if (!film) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + base64;
      await image.decode();
      sample(image, image.naturalWidth, image.naturalHeight);
      return;
    }
    const video = document.createElement('video');
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: 'video/webm' }));
    try {
      const ready = event => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('Video decode timeout')), 10000);
        video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
        video.onerror = () => { clearTimeout(timer); reject(Error('Video decode failed')); };
      });
      const loaded = ready('loadedmetadata');
      video.src = url; await loaded;
      if (Math.abs(video.duration - 18) > 0.01 || !Number.isFinite(video.duration)) throw Error('Unexpected duration ' + video.duration);
      let first;
      for (const t of [0.25, 6, 14, 17.75]) {
        const seek = ready('seeked');
        video.currentTime = t; await seek;
        const pixels = sample(video, video.videoWidth, video.videoHeight);
        if (first && !first.some((color, i) => pixels[i] !== color)) throw Error('Static movie');
        first ??= pixels;
      }
      return video.duration;
    } finally { URL.revokeObjectURL(url); }
  }, { base64: bytes.toString('base64'), film, ...viewport });
}

async function stills(name) {
  const { page, view } = await open(name, true);
  report.views[name] = view;
  await page.keyboard.press('Space');
  let priorPlate, advanced = 0;
  for (const t of shots[name].times) {
    const target = Math.max(16, Math.ceil((t - start) * 1000 / 16) * 16);
    await page.clock.runFor(target - advanced);
    advanced = target;
    const phase = verify(await state(page), t, priorPlate);
    priorPlate = phase.plate;
    const file = name + '-' + t.toFixed(2) + '.png';
    const bytes = await page.screenshot({ path: join(out, file) });
    await inspect(bytes);
    const camera = name === 'watch' ? await page.evaluate(projection) : undefined;
    report.stills.push({ file, view: name, ...phase, camera, browserMs: advanced, sha256: hash(bytes) });
  }
  await page.close();
  console.log(name, shots[name].times.length, 'verified stills');
}

function encoder() {
  if (process.env.FFMPEG_PATH) return resolve(process.env.FFMPEG_PATH);
  const cache = resolve(chromium.executablePath(), '../../..');
  if (existsSync(cache)) {
    for (const name of readdirSync(cache).filter(name => /^ffmpeg-\d+$/.test(name)).sort().reverse()) {
      const executable = join(cache, name, process.platform === 'win32' ? 'ffmpeg-win64.exe' : 'ffmpeg-' + process.platform);
      if (existsSync(executable)) return executable;
    }
  }
  return 'ffmpeg';
}

// Capture the entire composited viewport, including the normal HUD. Sample
// swap timestamps before encoding to avoid a synthetic freeze at the end.
async function liveFilm(name) {
  const { page, view } = await open(name, false);
  const phases = [];
  const fps = 30, quality = 94, frames = Array((end - start) * fps);
  const cdp = await page.context().newCDPSession(page);
  const now = () => page.evaluate(() => (performance.timeOrigin + performance.now()) / 1000);
  let begin, elapsed;
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const index = Math.floor((metadata.timestamp - begin) * fps);
    if (index >= 0 && index < frames.length) frames[index] = Buffer.from(data, 'base64');
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality, maxWidth: viewport.width, maxHeight: viewport.height });
  try {
    await page.waitForTimeout(250);
    begin = await now();
    await page.keyboard.press('Space');
    for (const t of times) {
      await page.waitForFunction(t => window.__cornerTable.getState().elapsed >= t, t, { timeout: 10000 });
      phases.push(verify(await state(page), t, phases.at(-1)?.plate));
    }
    elapsed = await now() - begin;
    await page.waitForTimeout(125);
  } finally { await cdp.send('Page.stopScreencast'); }
  await page.close();
  const captured = frames.filter(Boolean).length;
  console.log(name, captured, 'of', frames.length, 'frame intervals covered in', elapsed.toFixed(3), 'seconds');
  assert.ok(Math.abs(elapsed - (end - start)) < 0.2, 'Recording fell behind real time');
  assert.ok(captured >= frames.length * 0.6, 'Insufficient live frames');
  let last = frames.find(Boolean), misses = 0;
  for (let i = 0; i < frames.length; i++) {
    if (frames[i]) { last = frames[i]; misses = 0; }
    else { assert.ok(++misses <= 4, 'Gap in screen capture'); frames[i] = last; }
  }
  await encodeFilm(name, view, phases, frames, fps, quality, captured, 'real time', elapsed);
}

// Sample the real composited game, including its HUD, once per video frame.
// Round each interval midpoint to the nearest 16 ms animation frame. The
// browser is paused between samples, so slow readback cannot skip a pose.
async function fixedFilm(name) {
  const { page, view } = await open(name, true);
  const cdp = await page.context().newCDPSession(page);
  const fps = 30, quality = 94, frames = [], phases = [], unique = new Set();
  if (name === 'watch') view.track = [];
  let advanced = 0;
  async function advance(target) {
    assert.ok(target > advanced);
    await page.clock.runFor(target - advanced);
    advanced = target;
    const next = times[phases.length];
    if (start + advanced / 1000 >= next) {
      phases.push(verify(await state(page), next, phases.at(-1)?.plate));
    }
  }
  try {
    await page.keyboard.press('Space');
    for (let i = 0; i < (end - start) * fps; i++) {
      const target = 16 * Math.round((i + 0.5) * 1000 / (16 * fps));
      await advance(target);
      if (view.track) view.track.push({ browserMs: advanced, ...await page.evaluate(projection) });
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true });
      const frame = Buffer.from(data, 'base64');
      const digest = hash(frame);
      assert.ok(!unique.has(digest), name + ' repeated source frame ' + i);
      unique.add(digest);
      frames.push(frame);
    }
    await advance((end - start) * 1000);
    assert.deepEqual(phases.map(p => p.time), times);
  } finally {
    await page.close();
  }
  await encodeFilm(name, view, phases, frames, fps, quality, frames.length, 'fixed browser time, nearest 16 ms frame to each interval midpoint', advanced / 1000);
}

async function encodeFilm(name, view, phases, frames, fps, quality, captured, clock, elapsed) {
  const file = name + '.webm', path = join(out, file);
  assert.equal(frames.length, (end - start) * fps);
  execFileSync(encoder(), ['-nostdin', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps),
    '-c:v', 'mjpeg', '-i', 'pipe:0', '-an', '-c:v', 'libvpx', '-deadline', 'good', '-speed', '4',
    '-threads', '4', '-b:v', '10M', '-crf', '10', '-g', '30', path],
  { windowsHide: true, input: Buffer.concat(frames), timeout: 120000 });
  const bytes = readFileSync(path);
  const duration = await inspect(bytes, true);
  report.films.push({ file, ...view, phases, duration, sha256: hash(bytes), fps, quality, captured,
    repeated: frames.length - captured, clock, elapsed });
  console.log(file, duration, 'seconds, normal speed,', captured, 'captured intervals');
}

// Isolate the worktop, one setting, the active cooker and their operators.
// Use the exact scene factory and the live fixed-step engine under a different
// sun direction. This is a material/contact check, not a saved game fixture.
async function study(profile) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, locale: 'en-US' });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const surface = url + 'material-study.html';
  await page.route(surface, route => route.fulfill({
    contentType: 'text/html', body: '<html><head><link rel="icon" href="data:,"></head><body style="margin:0"></body></html>',
  }));
  await page.goto(surface);
  const model = await page.evaluateHandle(async profile => {
    const { createScene } = await import('/src/scene.js');
    const { createGame, tick } = await import('/src/engine.js');
    const restaurant = createGame();
    tick(restaurant, 11.5);
    let camera;
    const set = createScene(document.body, { onCameraChange: c => camera = c }, profile);
    const keep = new Set(['table', 'chair', 'prep', 'stove', 'counter']);
    const objects = restaurant.objects.filter(o => keep.has(o.type) && o.x < 11 && o.z < 11);
    const visible = {
      ...restaurant, objects, floors: restaurant.floors.filter(t => t.x > 5 && t.x < 12 && t.z < 13),
      guests: [restaurant.guests[0]], staff: [restaurant.staff[0], restaurant.staff[1]],
    };
    set.update(visible);
    set.pan(-3.26, -2.53); set.zoom(Math.log(6.1 / camera.zoom)); set.rotate(0.33 - camera.azimuth);
    set.draw(0);
    return {
      render(t) {
        const advance = Math.round((t - restaurant.elapsed - restaurant.accumulator) * 60);
        for (let i = 0; i < advance; i++) {
          const last = restaurant.elapsed;
          tick(restaurant, 1 / 60);
          visible.elapsed = restaurant.elapsed;
          visible.accumulator = restaurant.accumulator;
          if (last !== restaurant.elapsed) set.update(visible, false);
          set.draw(1 / 60);
        }
        return { t: restaurant.elapsed + restaurant.accumulator, camera,
          stove: set.screenPosition(7, 7), table: set.screenPosition(9, 10) };
      },
      dispose() { set.dispose(); },
    };
  }, profile);
  try {
    const samples = [];
    for (const t of [11.5, 11.75, 12]) {
      const frame = await model.evaluate((model, t) => model.render(t), t);
      assert.ok(Math.abs(frame.t - t) < 0.00001);
      const file = 'study-' + profile + '-' + t.toFixed(2) + '.png';
      const bytes = await page.screenshot({ path: join(out, file) });
      await inspect(bytes);
      samples.push({ file, ...frame, sha256: hash(bytes) });
    }
    assert.equal(new Set(samples.map(s => s.sha256)).size, samples.length, 'No motion in material test');
    return samples;
  } finally {
    await model.evaluate(model => model.dispose());
    await model.dispose();
    await page.close();
  }
}


try {
  server = await createServer({ root, cacheDir, configFile: false, envDir: false, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, open: false } });
  await server.listen();
  url = 'http://127.0.0.1:' + server.httpServer.address().port + '/';
  launcher = await chromium.launchServer({ headless: true, host: '127.0.0.1', executablePath: process.env.CHROME_PATH,
    args: ['--enable-gpu', '--corner-table-replay=' + process.pid] });
  observed.add(launcher.process().pid);
  browser = await chromium.connect(launcher.wsEndpoint());
  session = await browser.newBrowserCDPSession();
  report.browser = browser.version();
  checker = await browser.newPage();
  if (values.study) {
    const lunch = await study('lunch'), late = await study('late');
    assert.deepEqual(lunch[0].camera, late[0].camera);
    assert.notEqual(lunch[0].sha256, late[0].sha256, 'Lighting should differ');
    report.study = { lunch, late };
  } else {
    for (const name of values.watch ? ['watch'] : Object.keys(shots)) await stills(name);
    const film = values['real-time'] ? liveFilm : fixedFilm;
    if (!values['stills-only']) for (const name of values.watch ? ['watch'] : ['room', 'pass']) await film(name);
  }
  assert.equal(errors.length, 0, errors.join('\n'));
  assert.equal(source(), report.sourceSHA256, 'Source changed during replay');
  writeFileSync(join(out, 'manifest.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Replay saved under', relative(root, out));
} finally {
  if (session) await observe().catch(() => {});
  for (const context of browser?.contexts() ?? []) await context.close().catch(() => {});
  await browser?.close().catch(() => {});
  await launcher?.close().catch(() => launcher.kill());
  await server?.close();
  rmSync(cacheDir, { recursive: true, force: true });
  for (let i = 0; i < 8 && surviving().length; i++) await delay(250);
  if (surviving().length || server?.httpServer?.listening) throw Error('Check owned replay processes ' + surviving().join(','));
}
