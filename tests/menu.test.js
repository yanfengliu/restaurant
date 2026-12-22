import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Group, Triangle, Vector3 } from 'three';
import { availableMenu, createGame, dispatch, tick } from '../src/engine.js';
import { setMenu, moveMenu } from '../src/menu.js';
import { menuStock } from '../src/menuPrint.js';
import { createCharacter, updateCharacter, updateCharacterPlacement } from '../src/characters.js';
import { choreograph, sampleRoute, sampleStride, servicePlan } from '../src/serviceMotion.js';
import { workbench } from './fixtures/bench.js';
import { digits } from './fixtures/hand.js';

test('the price list on each table follows the orderable dishes, including edits made on pause', () => {
  const game = createGame(), labels = [];
  const context = new Proxy({ fillText(text) { labels.push(text); } }, {
    get: (target, key) => target[key] ?? (() => {}),
  });
  const map = { image: { getContext: () => context } };
  const stock = menuStock((name, size, paint, options, height) => {
    assert.ok(size > 256 && height > size);
    paint(context);
    return { map };
  });
  const draw = () => {
    labels.length = 0;
    map.needsUpdate = false;
    assert.equal(stock.update(availableMenu(game)), map.needsUpdate);
    return labels;
  };
  assert.ok(draw().includes('Garden Salad') && labels.includes('$18'));
  assert.deepEqual(draw(), [], 'unchanged menus reuse the printed texture');
  assert.ok(dispatch(game, { type: 'SPEED', speed: 0 }).ok);
  assert.ok(dispatch(game, { type: 'TOGGLE_RECIPE', recipeId: 'salad' }).ok);
  assert.ok(dispatch(game, { type: 'PRICE', recipeId: 'burger', price: 36 }).ok);
  assert.ok(draw().includes('House Burger') && labels.includes('$36'));
  assert.ok(!labels.includes('$18') && !labels.includes('Garden Salad'));
  assert.equal(game.elapsed, 0);
  assert.deepEqual(draw(), []);
  assert.ok(stock.update([]) && labels.includes('Between services'));
});

function checkHand(actor, page, side) {
  const { mesh } = actor.userData;
  const { index, attributes: { position, skinIndex } } = mesh.geometry;
  const { chains, faces } = digits({ position: position.array, skinIndex: skinIndex.array, index: index.array }, side);
  const vertices = new Map();
  for (const chain of chains) for (const ring of chain) for (const j of ring) vertices.set(j, new Vector3());
  const skin = faces.map(f => new Triangle(...Array.from(f, j => vertices.get(j))));
  const bounds = new Box3().setFromBufferAttribute(page.geometry.attributes.position);
  return raised => {
    const toPage = page.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    let gap = Infinity;
    for (const [j, p] of vertices) {
      mesh.getVertexPosition(j, p).applyMatrix4(toPage);
      gap = Math.min(gap, bounds.distanceToPoint(p));
    }
    assert.ok(!skin.some(f => bounds.intersectsTriangle(f)), side + ' fingers do not pass through paper');
    if (raised) assert.ok(gap < 0.001, side + ' supports moving leaf within 1 mm, gap ' + gap);
    if (actor.userData.motion.hold?.fold === 0.31) {
      const near = chains.filter(chain => chain.slice(-2).some(ring =>
        [...ring].some(j => bounds.distanceToPoint(vertices.get(j)) < 0.0005)));
      assert.ok(near.length >= 4 && near.some(chain => chain.length === 5), 'opposed thumb and three fingertips');
    }
  };
}

test('one physical menu per chair, supported from contact to release, including a refused order', t => {
  const kit = workbench(t);
  for (const [visit, hz] of [['normal', 60], ['price', 120], ['timeout', 30], ['second', 60]]) {
    const game = createGame(), dt = 1 / hz;
    const second = visit === 'second';
    tick(game, second ? 21 : 7);
    const guest = game.guests[second ? 1 : 0], find = id => game.objects.find(o => o.id === id);
    if (visit === 'price') {
      for (const row of game.menu) row.price *= 2;
      game.seed = 1;
    } else if (visit === 'timeout') {
      for (const member of game.staff) member.priorities.serving = 'off';
      guest.patience = 3.01;
    }
    const diner = createCharacter(guest, false, second), u = diner.userData;
    t.after(() => u.disposeCharacter());
    u.stride = {};
    const table = find(guest.tableId), chair = find(guest.seatId);
    const place = new Group();
    place.position.set(table.x + 0.5, 0.842, table.z + 0.5);
    place.rotation.y = Math.atan2(chair.x - table.x, chair.z - table.z);
    const sheet = setMenu(place, kit.palette.cream, kit.addMesh);
    const home = sheet.position.clone(), aim = sheet.quaternion.clone();
    const hands = ['L', 'R'].map((side, i) => checkHand(diner, sheet.children[i], side));
    const plan = new Set();
    let last, open = false, previous;
    for (let i = 0; i <= (second ? 5 : 3.5) * hz; i++) {
      if (i) tick(game, dt);
      const clock = game.elapsed + game.accumulator;
      if (last !== game.elapsed) {
        last = game.elapsed;
        u.track = sampleRoute(u.track, guest, last, !i);
        u.plan = servicePlan(game, guest, find);
      }
      sampleStride(u.track, game.accumulator, u.stride, u.plan);
      const step = choreograph(u, diner.rotation.y, clock, game.accumulator, dt, !i);
      const move = updateCharacterPlacement(diner, { ...step, dt, y: 0, interpolated: true, reset: !i });
      updateCharacter(diner, { ...step, ...move, dt, support: () => 0 });
      moveMenu(sheet, u.plan.seated ? diner : null);
      place.updateMatrixWorld(true);
      const extent = new Vector3(0.146, 0, 0.107).applyMatrix4(sheet.children[1].matrixWorld);
      if (previous) assert.ok(previous.distanceTo(extent) / dt < 2.7, 'no jump when ownership changes');
      previous = extent;
      const raised = !!sheet.userData.raised;
      if (raised) {
        assert.equal(guest.state, 'waiting');
        assert.equal(u.motion.hold.grip, 1);
        assert.ok(sheet.scale.equals(new Vector3(1, 1, 1)));
        assert.ok(new Box3().setFromObject(sheet, true).min.y >= 0.842);
        if (u.motion.hold.fold === 0.31) { open = true; plan.add('read'); }
        else plan.add(open ? 'return' : 'take');
      }
      if (u.motion.gesture === 'menu') for (const hand of hands) hand(raised);
    }
    assert.deepEqual([...plan], ['take', 'read', 'return'], visit);
    assert.ok(sheet.position.equals(home) && sheet.quaternion.equals(aim));
    assert.ok(sheet.children.every(child => child.rotation.z === 0));
    assert.equal(guest.state, ['price', 'timeout'].includes(visit) ? 'leaving' : 'ordered');
  }
});
