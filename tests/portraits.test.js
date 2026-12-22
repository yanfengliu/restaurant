import assert from 'node:assert/strict';
import test from 'node:test';
import { OrthographicCamera, PerspectiveCamera } from 'three';
import { createCharacter, updateCharacter } from '../src/characters.js';
import { createGame, expectedGuest, serialize, tick } from '../src/engine.js';
import { portraits } from '../src/portraits.js';
import { aimEyes } from '../src/gaze.js';
import { surfaceData } from '../src/characterSurface.js';

function studio(t) {
  const requests = [], people = [];
  let renders = 0, stops = 0;
  const worker = { postMessage: request => requests.push(structuredClone(request)), terminate: () => stops++ };
  function send(i) {
    const { id, person, staff, detail = true } = requests[i];
    const surface = surfaceData(person, staff, detail);
    const data = structuredClone({ id, surface }, { transfer: Object.values(surface).map(a => a.buffer) });
    assert.equal(surface.position.length, 0);
    worker.onmessage({ data });
  }
  const session = portraits(() => worker, () => renders++);
  function add(name) {
    const person = createCharacter({ id: 'guest-99', name, path: [], bill: 71 }, false);
    people.push(person);
    updateCharacter(person, { snap: true, seated: true, support: () => 0.1 });
    session.prepare(person);
    return person;
  }
  t.after(() => {
    session.dispose();
    for (const p of people) p.userData.disposeCharacter();
  });
  return { session, requests, worker, add, send, renders: () => renders, stops: () => stops };
}

function lens() {
  const camera = new PerspectiveCamera(38, 16 / 9, 0.041, 112);
  camera.position.set(0, 1.1, 3);
  camera.updateMatrixWorld();
  return camera;
}

test('a late surface cannot repaint another customer who reused a save id', t => {
  const { session, add, send, requests, renders } = studio(t);
  const camera = lens(), previous = add('A');
  session.frame(camera, 1080);
  session.release(previous);
  const current = add('B');
  session.prepare(current);
  session.frame(camera, 1080);
  assert.equal(requests.length, 2);
  assert.deepEqual(Object.keys(requests[1].person).sort(), ['id', 'name', 'skills']);
  const mesh = current.userData.mesh, original = mesh.geometry;
  const pose = mesh.skeleton, expression = mesh.morphTargetInfluences;
  send(0);
  session.frame(camera, 1080);
  assert.equal(renders(), 0);
  assert.equal(mesh.geometry, original);
  send(1);
  assert.equal(renders(), 1);
  session.frame(camera, 1080);
  assert.ok(mesh.geometry.index.count > original.index.count);
  assert.equal(mesh.skeleton, pose);
  assert.equal(mesh.morphTargetInfluences, expression);
  let releases = 0;
  mesh.geometry.addEventListener('dispose', () => releases++);
  session.release(current);
  session.release(current);
  assert.equal(releases, 1);
  assert.equal(mesh.geometry, original);
});

test('the two face sizes have separate focus thresholds on both cameras', t => {
  const { session, add, send, renders } = studio(t);
  const close = lens(), guest = add('A');
  const { mesh } = guest.userData, low = mesh.geometry;
  const desk = new OrthographicCamera(-10, 10, 6, -6, 0.1, 160);
  desk.position.z = 42;
  desk.updateMatrixWorld();
  session.frame(desk, 1080);
  send(0);
  assert.equal(renders(), 0);
  for (const [zoom, detailed] of [[2.2, false], [3, true], [2.2, true], [1.9, false]]) {
    desk.zoom = zoom;
    desk.updateProjectionMatrix();
    session.frame(desk, 1080);
    assert.equal(mesh.geometry !== low, detailed);
  }
  session.frame(close, 1080);
  assert.notEqual(mesh.geometry, low);
  close.position.x = 14;
  close.updateMatrixWorld();
  session.frame(close, 1080);
  assert.equal(mesh.geometry, low);
});

test('worker failure retains the compact animated mesh and teardown is repeatable', t => {
  const { worker, session, add, send, stops, requests } = studio(t);
  const { mesh } = add('A').userData;
  const original = mesh.geometry;
  worker.onerror();
  add('B');
  send(0);
  session.frame(lens(), 1080);
  assert.equal(mesh.geometry, original);
  assert.equal(requests.length, 1);
  session.dispose();
  assert.equal(stops(), 1);
});

test('a paused close-up inherits the last look even if the detailed face was still loading', t => {
  const { session, add, send } = studio(t);
  const actor = add('Alex'), { mesh } = actor.userData;
  const camera = lens();
  session.frame(camera, 1080);
  aimEyes(mesh, 0.25, -0.18, 0.52);
  send(0);
  session.frame(camera, 1080);
  const high = mesh.geometry, points = high.attributes.position;
  assert.equal(points.version, 1);
  const first = points.array.slice();
  session.frame(camera, 1080);
  assert.equal(points.version, 1);
  camera.position.z = 60;
  camera.updateMatrixWorld();
  session.frame(camera, 1080);
  assert.notEqual(mesh.geometry, high);
  aimEyes(mesh, -0.25, 0.12, 2);
  session.frame(lens(), 1080);
  assert.equal(mesh.geometry, high);
  assert.equal(points.version, 2);
  assert.ok(first.some((x, i) => Math.abs(points.array[i] - x) > 0.004));
});

test('previewing a face leaves the next ticket, random draws and actual admission unchanged', () => {
  const game = createGame(), control = createGame();
  assert.equal(expectedGuest(createGame('empty')), null);
  let same = 0, changed = 0, matched;
  for (let i = 0; i < 960; ++i) {
    const before = new Set(game.guests.map(a => a.id));
    const forecast = expectedGuest(game);
    assert.deepEqual(expectedGuest(game), forecast);
    if (game.arrivalIn <= 1.75) matched ??= forecast;
    tick(control, 0.25);
    tick(game, 0.25);
    const actual = game.guests.find(a => !before.has(a.id));
    if (actual) {
      if (forecast.id === actual.id && forecast.name === actual.name) ++same;
      if (matched.id !== actual.id || matched.name !== actual.name) ++changed;
    }
    if (game.arrivalIn > 1.75) matched = null;
  }
  assert.ok(same > 8 && changed > 0);
  assert.equal(serialize(game), serialize(control));
});

test('the compact arrival uses a single provisional surface and falls back if it is late', t => {
  const { session, add, requests, send, worker, stops } = studio(t);
  add('Staff');
  const a = { id: 'guest-102', name: 'Avery' };
  const b = { ...a, name: 'Drew' };
  session.expect(a);
  session.expect({ ...a });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].detail, false);
  session.expect(b);
  send(1);
  assert.equal(session.take(a), undefined);
  send(2);
  assert.equal(session.take({ ...b, id: 'guest-110' }), undefined);
  const ready = session.take(b);
  assert.deepEqual(ready, surfaceData(b, false, false));
  assert.equal(session.take(b), undefined);
  const actor = createCharacter({ ...b, path: [] }, false, false, ready);
  t.after(actor.userData.disposeCharacter);
  assert.equal(actor.userData.mesh.geometry.attributes.position.array, ready.position);
  assert.equal(actor.userData.mesh.morphTargetInfluences.length, 6);
  session.expect(a);
  assert.equal(session.take(a), undefined);
  send(3);
  assert.equal(session.take(a), undefined);
  session.expect(b);
  session.expect(null);
  send(4);
  assert.equal(session.take(b), undefined);
  worker.postMessage = () => { throw Error('worker unavailable'); };
  session.expect(b);
  session.expect(a);
  assert.equal(stops(), 1);
  assert.equal(session.take(b), undefined);
});
