import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCharacter, updateCharacter } from '../src/characters.js';
import { createUtensils, paperHeight } from '../src/serviceProps.js';
import { solidProp } from '../src/staticGeometry.js';
import { workbench } from './fixtures/bench.js';

test('the receipt, holder and pencil retain their shape and finishes after batching in a moved room', t => {
  const before = new THREE.Group(), after = new THREE.Group();
  const kit = workbench(t);
  createUtensils(kit)(before, true);
  const paint = kit.material('#ffffff', { vertexColors: true });
  after.position.set(12, 0.039, 10);
  after.rotation.y = -1.5;
  after.updateMatrixWorld(true);
  createUtensils({ ...kit, groupProp(group) {
    group.updateWorldMatrix(true, true);
    const merged = solidProp(group, paint);
    t.after(() => merged.geometry.dispose());
    group.clear().add(merged);
  } })(after, true);
  for (const part of ['book', 'belt', 'pencil']) {
    const a = before.userData.notebook[part], b = after.userData.notebook[part];
    assert.equal(b.children.length, part === 'book' ? 3 : 1);
    const { position, normal, color } = b.children[0].geometry.attributes;
    let n = 0;
    a.updateMatrixWorld(true);
    const sample = new THREE.Vector3(), point = new THREE.Vector3();
    a.traverse(source => {
      if (!source.isMesh || before.userData.notebook.lines.includes(source)) return;
      const attributes = source.geometry.attributes;
      for (let j = 0; j < attributes.position.count; j++, n++) {
        point.fromBufferAttribute(attributes.position, j).applyMatrix4(source.matrixWorld);
        assert.ok(sample.fromBufferAttribute(position, n).distanceTo(point) < 0.000001);
        point.fromBufferAttribute(attributes.normal, j).transformDirection(source.matrixWorld);
        assert.ok(sample.fromBufferAttribute(normal, n).distanceTo(point) < 0.000001);
        assert.ok(sample.fromBufferAttribute(color, n).distanceTo(point.setFromColor(source.material.color)) < 0.000001);
      }
    });
    assert.equal(n, position.count);
  }
  for (const line of after.userData.notebook.lines) {
    const { attributes, index } = line.geometry;
    const pt = j => new THREE.Vector3().fromBufferAttribute(attributes.position, index.getX(j));
    for (let j = 0; j < index.count; j += 3) {
      const face = new THREE.Triangle(pt(j), pt(j + 1), pt(j + 2));
      assert.ok(face.getNormal(new THREE.Vector3()).y > 0.999, 'each ink triangle faces out of the page');
    }
  }
});

test('interrupting a line lifts the graphite before either tool returns to the apron', t => {
  const server = createCharacter({ id: 'staff-1', name: 'Sam', priorities: { serving: 'high' } });
  const kit = workbench(t);
  t.after(() => server.userData.disposeCharacter());
  createUtensils(kit)(server, true);
  const { book, pencil, lines } = server.userData.notebook;
  const { motion } = server.userData;
  for (const [delay, stop, rate] of [[0, 1.06, 120], [0.25, 1.5, 60], [0.425, 1.5, 30]]) {
    let falling = 0, contacts = 0;
    for (let i = 0; i <= 3 * rate; i++) {
      const t = i / rate - 0.3;
      const action = t >= 0 && t + delay < stop ? 'write' : '';
      updateCharacter(server, { dt: 1 / rate, snap: !i, service: { clock: t + 7, action, progress: Math.max(t + delay, 0), gaze: 0.4 } });
      server.updateMatrixWorld(true);
      assert.ok(book.visible && pencil.visible);
      const tip = book.worldToLocal(pencil.localToWorld(new THREE.Vector3(-0.012, -0.093, 0)));
      if (Math.abs(tip.x) < 0.0445 && Math.abs(tip.z) < 0.0855) {
        assert.ok(tip.y >= paperHeight - 0.00001, 'the lead clears the page at ' + t);
        if (tip.y - paperHeight < 0.001) contacts++;
      }
      if (!action && motion.gesture === 'write' && motion.actionWeight > 0.6) falling++;
      if (motion.gesture === 'write' && action && motion.actionWeight < 0.965) assert.ok(lines.every(line => !line.visible));
    }
    assert.ok(falling && contacts, 'exercise an interrupted mark and its withdrawal');
    assert.ok(lines.every(line => !line.visible));
  }
});
