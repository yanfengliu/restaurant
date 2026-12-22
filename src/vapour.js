import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial,
} from 'three';
import { SKILLET } from './skillet.js';
import { pattyThickness } from './burgerSize.js';

// Steam starts where the food contacts the hot surface. Stop replenishing
// it as the basket, patty or pan lifts, then let the last parcels disperse.
// All times are seconds on the same clock as the cooking stroke.
export function startSteam(station, recipe) {
  const { frying, end } = station;
  const sear = recipe === 'burger';
  station.cutoff = end - (frying ? 3.65 : sear ? 2.01 : 2.71);
  station.radius = frying ? 0.081 : sear ? 0.055 : 0.104;
  station.level = frying ? 0.1 : SKILLET.floorY + (sear ? pattyThickness : 0.025);
  station.strength = frying ? 0.67 : sear ? 0.33 : 0.51;
}

const streams = 5, packets = 40, capacity = 64;
// Give each packet a small, flowing elliptical profile in the view plane.
// The centre, direction and drift are all in world space. Old packets see
// the state at their own birth, including when redrawing a paused frame.
export function vapour(scene) {
  const plane = new PlaneGeometry(2, 2);
  const shape = new InstancedBufferGeometry();
  shape.setIndex(plane.index);
  shape.setAttribute('position', plane.attributes.position);
  const attribute = name => {
    const a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4, false, streams * packets);
    a.setUsage(DynamicDrawUsage);
    shape.setAttribute(name, a);
    return a;
  };
  const source = attribute('source');
  const phase = attribute('phase');
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      attribute vec4 source;
      attribute vec4 phase;
      varying vec2 coord;
      varying float density;
      varying vec3 vapourField;
      void main(){
        float stream = mod(float(gl_InstanceID), ${streams}.);
        float packet = mod(floor(float(gl_InstanceID)/${streams}.), ${packets}.);
        float s = stream * 2.39996 + phase.z;
        float t = phase.x;
        float age = fract((packet + stream * .632) / ${packets}. + t);
        float birth = t - age;
        float sweep = birth * 5.7 + s;
        float a = s + .36 * sin(sweep);
        vec2 radial = vec2(cos(a), sin(a));
        vec2 lateral = vec2(-radial.y, radial.x);
        float r = source.w * (.78 + .21 * sin(s * 1.3 + .6) + .12 * sin(7. * birth));
        float curl = 20. * age + s + 4.6 * birth;
        float wave = 12.4 * age + s * 3. + 2.8 * birth;
        vec2 turn = lateral * (.018 * sin(curl) + .052 * sin(wave)) + radial * .026 * cos(curl);
        vec2 wind = vec2(.057 + .038 * sin(1.2 * t), .035 * cos(1.5 * t));
        float h = age * (.47 + .074 * cos(s) + .13 * age);
        vec2 path = r * radial + age * (turn + wind);
        vec3 p = source.xyz + vec3(path.x, h, path.y);
        // Follow the tangent to the plume, including lateral motion at
        // emission. Stretch the visible footprint where packets separate.
        vec2 slope = lateral * (.277 * cos(curl) + .499 * cos(wave)) - radial * .4 * sin(curl);
        vec2 drift = turn + wind + age * slope - r * lateral * 2.052 * cos(sweep)
                     - radial * source.w * .84 * cos(7. * birth);
        vec3 tangent = mat3(viewMatrix) * vec3(drift.x, .47 + .074 * cos(s) + .26 * age, drift.y);
        float stepSize = length(tangent.xy);
        vec2 along = tangent.xy / max(.001, stepSize);
        vec2 across = vec2(along.y, -along.x);
        float spread = .018 + .004 * sin(wave) + .052 * age;
        vec4 eye = viewMatrix * vec4(p, 1.);
        vec2 footprint = position.x * across * spread + position.y * along * (.038 * stepSize + spread);
        eye.xy += footprint;
        // The density field rises in the room, independent of the eye.
        vec3 field = p - source.xyz + vec3(footprint, 0.) * mat3(viewMatrix);
        vapourField = vec3(field.x * 124. - t * 2., field.y * 53. - t * 23., field.z * 147. + t * 3.);
        coord = position.xy;
        float life = smoothstep(0., .088, age) * (1. - smoothstep(.18, .98, age));
        float heat = smoothstep(0., .4, birth) * (1. - smoothstep(-.22, .0, birth - phase.y));
        float eddy = sin(8.4 * birth + s) * .46 + sin(s * 3.4 - 4.7 * birth) * .41;
        density = life * heat * phase.w * .046 * (1. + eddy) * min(1., .33 + stepSize);
        gl_Position = density < .0001 ? vec4(2., 2., 2., 1.) : projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float density;
      varying vec3 vapourField;
      void main(){
        float d = max(0., 1. - dot(coord, coord));
        vec3 p = vapourField + 1.28 * sin(vapourField.yzx * .67);
        float ripple = .92 + .39 * sin(p.x + p.y) + .31 * cos(p.z - p.x * .56);
        gl_FragColor = vec4(1.2, 1.17, 1.11, d*d*d*d * density * ripple);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(shape, material);
  mesh.name = 'kitchen-steam';
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);
  function draw(stations, clock) {
    let n = 0;
    for (const p of stations) {
      if (!p.cutoff || clock < p.start || clock > p.cutoff + 1 || n === capacity) continue;
      const { x, y, z } = p.base;
      source.setXYZW(n, x, y + p.level, z, p.radius);
      phase.setXYZW(n++, clock - p.start, p.cutoff - p.start, p.start % 31, p.strength);
    }
    shape.instanceCount = n * streams * packets;
    mesh.visible = n > 0;
    if (n) source.needsUpdate = phase.needsUpdate = true;
  }
  return { draw, dispose() { mesh.removeFromParent(); shape.dispose(); material.dispose(); } };
}
