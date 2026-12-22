import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createGame, deserialize, dispatch, serialize, tick } from '../src/engine.js';
import { traffic } from '../src/traffic.js';
import { receiving, caseModel } from '../src/receiving.js';
import { staticGeometry } from '../src/staticGeometry.js';
import { workbench } from './fixtures/bench.js';
import { INGREDIENTS } from '../src/catalog.js';

const ground = (x, z) => z < 6 ? 0.036 : 0.1;
const near = (a, b, epsilon = 0.00001) => assert.ok(Math.abs(a - b) < epsilon, a + ' vs ' + b);

function fixture(t) {
  const scene = new THREE.Scene(), tools = workbench(t), batches = staticGeometry(scene);
  const street = traffic(tools, batches);
  const station = receiving(scene, tools, batches, { bind() {} }, ground);
  t.after(() => { station.dispose(); batches.dispose(); });
  return { scene, street, ...station };
}

test('every scheduled ingredient fits in the open tote and below the cold bay ceiling', t => {
  const batches = staticGeometry(new THREE.Scene());
  t.after(batches.dispose);
  const goods = caseModel(workbench(t), batches);
  for (const key of Object.keys(INGREDIENTS)) {
    goods.pack([key]);
    const b = new THREE.Box3().setFromObject(goods.stock, true);
    assert.ok(b.min.x > -0.151 && b.max.x < 0.151 && b.min.z > -0.117 && b.max.z < 0.117, key);
    assert.ok(b.min.y > 0.018 && b.max.y <= 0.245 && b.max.y > 0.217, key);
  }
});

for (const [rate, paid] of [[60, false], [120, true]]) {
  test('the case follows the hands, shelves and ' + (paid ? 'accepted' : 'rejected') + ' charge at ' + rate + ' Hz', t => {
    const g = createGame();
    for (const seconds of [60, 53]) tick(g, seconds);
    const { street, actor, draw, parcel, locker } = fixture(t);
    const { bones, palms, mesh } = actor.userData;
    const p = new THREE.Vector3(), axis = new THREE.Vector3();
    let step, last, previous, stock, stored, height, hand, onTray = 0, duration = 0;
    let gap = 0, turn = 0, jump = 0, swing = 0, compression = 0, planted = 0;
    const dt = 1 / rate;
    for (let i = 0; i <= rate * 42; i++) {
      if (i) tick(g, dt);
      const now = g.elapsed + g.accumulator;
      if (step !== g.elapsed) {
        if (!paid && g.elapsed >= 134.5 && g.elapsed < 135) g.cash = 3;
        street.sync(g, i === 0);
        step = g.elapsed;
      }
      const state = street.draw(g, g.accumulator);
      draw(state, now, dt, false, i === 0);
      if (now < 116 || now > 151) {
        // The bench seat extends to Z = -1.9785 and its top is Y = .498.
        // Sample both legs, including the blended cloth at the knee.
        if (i % (rate / 30) === 0) {
          const rest = mesh.geometry.attributes.position;
          for (let j = 0; j < rest.count; j++) {
            if (rest.getY(j) > 0.79) continue;
            mesh.getVertexPosition(j, p).applyMatrix4(mesh.matrixWorld);
            if (p.z > -1.9785 || p.z < -2.459 || p.y < 0.454 || p.y > 0.498) continue;
            assert.ok(rest.getY(j) > 0.57, 'shin inside bench at ' + now);
            compression = Math.max(compression, Math.min(0.498 - p.y, -1.9785 - p.z, p.y - 0.454));
          }
        }
        if (now > 114.1 && now < 115) {
          for (const foot of actor.userData.feet) planted = Math.max(planted, Math.abs(foot.matrixWorld.elements[14] + 1.775));
        }
      }
      if (last && parcel.box.visible && previous) jump = Math.max(jump, last.distanceTo(parcel.box.position) * rate);
      previous = parcel.box.visible;
      last = parcel.box.position.clone();
      for (const side of ['L', 'R']) {
        const b = bones['hand' + side];
        p.copy(palms[side]).applyMatrix4(b.matrixWorld);
        if (side === 'R') {
          if (hand) swing = Math.max(swing, hand.distanceTo(p) * rate);
          hand = p.clone();
        }
        if (parcel.hold < 0.999) continue;
        gap = Math.max(gap, p.distanceTo(side === 'L' ? parcel.leftHandle : parcel.rightHandle));
        turn = Math.max(turn, b.getWorldDirection(axis).angleTo(bones['forearm' + side].getWorldDirection(p)));
        duration += dt / 2;
      }
      if (state.bay.extend === 1 && parcel.reach === 1) {
        near(parcel.box.position.y, 0.966);
        near(parcel.box.position.z, -2.849);
        onTray += dt;
      }
      if (now >= 134.9 && now < 135) {
        locker.shelf.updateWorldMatrix(true, true);
        height ??= new THREE.Box3().setFromObject(locker.shelf, true).max.y;
        near(parcel.box.position.y, height);
        stock = g.supplies.stocks.reduce((sum, row) => sum + row.quantity, 0);
      }
      if (i === 22 * rate) {
        assert.equal(state.accepted, paid);
        stored = g.supplies.stocks.reduce((sum, row) => sum + row.quantity, 0);
      }
      if (i === 24 * rate) {
        assert.equal(parcel.box.visible, !paid);
        assert.equal(parcel.stock.visible, !paid);
      }
    }
    assert.equal(stored - stock, paid ? 24 : 0);
    assert.ok(onTray > (paid ? 0.12 : 0.42));
    assert.ok(duration > (paid ? 12 : 22) && duration < (paid ? 14 : 26));
    assert.ok(gap < 0.002 && turn < 0.7, 'grip and wrist angle ' + gap + ', ' + turn);
    assert.ok(jump < 2.5 && swing < 5.6, 'parcel and palm speed ' + jump + ', ' + swing);
    assert.ok(compression < 0.003 && planted < 0.006, 'bench and ankle ' + compression + ', ' + planted);
  });
}

test('the displayed trip resumes from the same drawer on a fresh or a restored payment', t => {
  const g = createGame();
  tick(g, 60); tick(g, 60); tick(g, 15.25);
  const { street, draw, actor, parcel, locker } = fixture(t);
  for (const game of [g, deserialize(serialize(g))]) {
    assert.ok(dispatch(game, { type: 'SPEED', speed: 0 }).ok);
    street.sync(game, true);
    const visit = street.draw(game, game.accumulator);
    draw(visit, game.elapsed, 0, true, true);
    const snapshot = () => [actor.position, actor.quaternion, parcel.box.position].map(v => v.toArray());
    const before = snapshot();
    locker.roof.updateWorldMatrix(true, true);
    const foot = new THREE.Box3().setFromObject(locker.roof, true).min.y;
    near(foot, 0.036, 0.002);
    near(actor.position.x, 12.5);
    near(parcel.box.position.z, 5.792);
    assert.ok(visit.accepted && parcel.box.visible);
    tick(game, 10);
    draw(street.draw(game, game.accumulator), game.elapsed, 0, true, false);
    assert.deepEqual(snapshot(), before);
  }
});
