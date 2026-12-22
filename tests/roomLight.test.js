import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { roomLight } from '../src/roomLight.js';
import { configureCharacterMaterial } from '../src/wardrobe.js';
import { architecture } from '../src/architecture.js';
import { workbench } from './fixtures/bench.js';

function source(type, x, z) {
  const object = new THREE.Group();
  object.userData.data = { type, x, z };
  object.position.set(x + 0.5, 0.1, z + 0.5);
  return object;
}

function volume(t, profile) {
  const light = roomLight(profile);
  t.after(() => light.dispose());
  const { data, width, height, depth } = light.texture.image;
  assert.deepEqual([width, height, depth], [96, 96, 12]);
  const read = (x, y, z) => {
    const i = 4 * (Math.floor(4 * x) + width * (Math.floor(4 * z) + height * Math.floor(4 * y)));
    return { direction: new THREE.Vector3().fromArray(data, i).multiplyScalar(2 / 255).subScalar(1), power: data[i + 3] * 3.9 / 255 };
  };
  return { light, read };
}

test('moving a floor lamp moves the light, with no stale cells or unnecessary texture uploads', t => {
  const { light, read } = volume(t);
  const lamp = source('lamp', 5, 5);
  light.bake([lamp]);
  const before = light.texture.version;
  const sample = read(6.625, 1.375, 5.625);
  const delta = new THREE.Vector3(5.5, 1.52, 5.5).sub(new THREE.Vector3(6.625, 1.375, 5.625));
  const distance = delta.length();
  const expected = 1.04 * (1 - (distance / 2.88) ** 4) ** 2 / (0.34 + distance ** 2);
  assert.ok(Math.abs(sample.power - expected) <= 3.9 / 510, 'half a stored intensity step');
  assert.ok(sample.direction.angleTo(delta) < 0.008);
  assert.ok(read(5.625, 0.125, 5.625).direction.y > 0.96, 'floor faces light above it');
  assert.equal(read(9.125, 1.375, 5.625).power, 0);
  light.bake([lamp, source('chair', 9, 9)]);
  assert.equal(light.texture.version, before);
  lamp.position.x += 7;
  light.bake([lamp]);
  assert.equal(read(6.625, 1.375, 5.625).power, 0);
  assert.equal(read(13.625, 1.375, 5.625).power, sample.power);
  light.bake([]);
  assert.equal(read(13.625, 1.375, 5.625).power, 0);
});

test('a partition blocks light, glass attenuates it and the late profile raises its relative strength', t => {
  const { light, read } = volume(t);
  const lamp = source('lamp', 5, 5);
  const sample = () => read(7.125, 1.625, 5.625).power;
  light.bake([lamp]);
  const open = sample();
  light.bake([lamp, source('window', 6, 5)]);
  assert.ok(sample() > 0 && sample() < 0.5 * open);
  light.bake([lamp, source('wall', 6, 5)]);
  assert.equal(sample(), 0);
  const late = volume(t, 'late');
  late.light.bake([lamp]);
  assert.ok(late.read(7.125, 1.625, 5.625).power > open * 1.2);
});

test('both real wall globes shine toward their own face when tall walls are cut away', t => {
  const { light, read } = volume(t);
  const wall = source('wall', 7, 7);
  architecture(workbench(t)).wall(wall, 'wall', [{ x: 1, z: 0 }], { fixture: true });
  light.bake([wall]);
  const near = read(7.625, 2.125, 8.125);
  const far = read(7.625, 2.125, 6.875);
  assert.ok(near.power > 0.2 && near.direction.z < -0.4);
  assert.ok(far.power === near.power && far.direction.z > 0.4);
  const version = light.texture.version;
  for (const child of wall.children) child.visible = !child.visible;
  light.bake([wall]);
  assert.equal(light.texture.version, version);
});

test('the light shader composes once with skinned hair and cloth without reusing a plain program', t => {
  const { light } = volume(t);
  const regular = new THREE.MeshStandardMaterial(), skin = configureCharacterMaterial(regular.clone());
  t.after(() => { regular.dispose(); skin.dispose(); });
  light.bind(regular);
  light.bind(skin);
  light.bind(skin);
  assert.notEqual(skin.customProgramCacheKey(), regular.customProgramCacheKey());
  const shader = { ...THREE.ShaderLib.standard, uniforms: {} };
  skin.onBeforeCompile(shader);
  assert.equal(shader.uniforms.restaurantLight.value, light.texture);
  assert.equal(shader.fragmentShader.split('texture(restaurantLight').length, 2);
  assert.ok(shader.fragmentShader.includes('roughnessFactor = vFinish.x'));
  assert.ok(shader.fragmentShader.indexOf('irradiance +=') < shader.fragmentShader.indexOf('#include <lights_fragment_end>'));
});
