import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { contactLight } from '../src/contactLight.js';

function rig(float = true, samples = [4, 2]) {
  const gl = { RENDERBUFFER: 1, RGBA16F: 2, SAMPLES: 3,
    getInternalformatParameter: (...args) => {
      assert.deepEqual(args, [1, 2, 3]);
      return new Int32Array(samples);
    },
  };
  const output = new THREE.Vector2(1920, 1080), sequence = [];
  const renderer = {
    extensions: { has(name) { return float && name === 'EXT_color_buffer_float'; } },
    getContext: () => gl,
    getDrawingBufferSize: out => out.copy(output),
    setRenderTarget: target => sequence.push(target),
    render: mesh => sequence.push(mesh),
  };
  return { output, sequence, pass: contactLight(renderer) };
}

test('keep the direct renderer when four-sample HDR is unavailable', () => {
  assert.equal(rig(false).pass, null);
  assert.equal(rig(true, [2, 1]).pass, null);
});

test('depth reconstruction uses metric camera coordinates after resize and a lens change', () => {
  const { output, sequence, pass } = rig();
  for (const camera of [new THREE.OrthographicCamera(-10, 10, 6, -6, 0.1, 160),
    new THREE.PerspectiveCamera(36, 16 / 9, 0.041, 112)]) {
    for (const size of [[1920, 1080], [1365, 767]]) {
      sequence.length = 0;
      output.set(...size);
      pass.begin(camera);
      pass.finish();
      const [scene, half, estimate, screen, resolve] = sequence;
      assert.equal(sequence.length, 5);
      assert.equal(scene.samples, 4);
      assert.equal(scene.texture.type, THREE.HalfFloatType);
      assert.ok(scene.depthTexture.isDepthTexture);
      assert.deepEqual([scene.width, scene.height], size);
      assert.deepEqual([half.width, half.height], size.map(n => Math.ceil(n / 2)));
      assert.equal(half.depthBuffer, false);
      assert.equal(screen, null);
      assert.equal(estimate.material.toneMapped, false);
      assert.equal(resolve.material.toneMapped, true);
      const u = resolve.material.uniforms;
      assert.equal(u.image.value, scene.texture);
      assert.equal(u.lobes.value, half.texture);
      assert.equal(u.depth.value, scene.depthTexture);
      assert.deepEqual(u.size.value.toArray(), size);
      const lens = u.lens.value, pixel = u.pixel.value;
      for (const d of [0.31, 1.06, 11.5, 27, 42, 70]) {
        const p = new THREE.Vector3(0.041, -0.023, -d).project(camera);
        const dist = u.perspective.value ? lens.y / (p.z + lens.x) : (lens.y - p.z) / lens.x;
        const m = camera.isPerspectiveCamera ? dist : 1;
        assert.ok(Math.abs(dist - d) < 1e-8);
        assert.ok(Math.abs(0.5 * size[0] * p.x * pixel.x * m - 0.041) < 1e-8);
        assert.ok(Math.abs(0.5 * size[1] * p.y * pixel.y * m + 0.023) < 1e-8);
      }
    }
  }
  let count = 0;
  const [scene, half, estimate, , resolve] = sequence;
  for (const item of [scene, half, estimate.geometry, estimate.material, resolve.material]) {
    item.addEventListener('dispose', () => count++);
  }
  pass.dispose();
  assert.equal(count, 5);
});
