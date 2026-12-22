import * as THREE from 'three';
import { FRYER } from './fryer.js';
import { fryStation } from './fryMotion.js';
import { panPlacement, pass, hotRing, plateBurger } from './kitchen.js';
import { RECIPES } from './catalog.js';

export const padAngle = -0.27, pencilAngle = -1.02;
export const paperHeight = 0.0455;

// All offsets are metres from the palm. Local +Z points away from the actor.
export function createUtensils({ box, cyl, softBox, material, palette }) {
  const { steel, darkwood, enamel, brass, cream, white } = palette;
  return function utensils(group, staff) {
    const tools = [];
    function hand(action, side = 'R') {
      const tool = new THREE.Group();
      tool.name = action;
      tool.userData.side = side;
      tool.visible = false;
      group.add(tool);
      tools.push(tool);
      return tool;
    }
    if (staff) {
      const pad = hand('write', 'L');
      pad.rotation.x = padAngle;
      softBox(pad, 0.168, 0.018, 0.213, 0.005, enamel, 0, 0.029, 0);
      box(pad, 0.152, 0.007, 0.19, white, 0, 0.042, 0);
      box(pad, 0.061, 0.012, 0.023, brass, 0, 0.049, 0.088);
      pad.userData.lines = [0, 1].map(row => {
        const line = box(pad, 1, 0.0008, 0.003, palette.deep, 0, paperHeight + 0.0004, 0.022 - 0.043 * row);
        line.userData.row = row;
        line.visible = false;
        return line;
      });
      const pencil = hand('write');
      pencil.rotation.z = pencilAngle;
      cyl(pencil, 0.006, 0.147, material('#a52b1d'), -0.012, 0, 0, 6);
      cyl(pencil, 0.002, 0.016, palette.lightwood, -0.012, -0.081, 0, 6, 0.006);
      cyl(pencil, 0.00055, 0.004, palette.black, -0.012, -0.091, 0, 6, 0.002);
      cyl(pencil, 0.0066, 0.012, brass, -0.012, 0.066, 0, 8);

      const spatula = hand('cook');
      spatula.rotation.order = 'YXZ';
      spatula.rotation.x = 0.33;
      softBox(spatula, 0.032, 0.022, 0.162, 0.008, darkwood, 0, 0, 0.012);
      box(spatula, 0.016, 0.008, 0.126, steel, 0, 0, 0.142);
      softBox(spatula, 0.074, 0.009, 0.109, 0.004, steel, 0, 0, 0.25);
      const knife = hand('prep');
      softBox(knife, 0.022, 0.032, 0.126, 0.008, darkwood, 0, 0, 0);
      box(knife, 0.005, 0.048, 0.174, steel, 0, -0.02, 0.14);
      for (const action of ['clean', 'wash']) {
        const rag = hand(action);
        if (action === 'wash') {
          softBox(rag, 0.118, 0.036, 0.086, 0.013, material('#edb94c'), 0, -0.04, 0.03);
          softBox(rag, 0.117, 0.01, 0.085, 0.005, material('#14775c'), 0, -0.062, 0.03);
        } else softBox(rag, 0.16, 0.046, 0.13, 0.021, palette.sage, 0, -0.043, 0.031);
      }
    } else {
      const menu = hand('menu', 'L');
      menu.rotation.x = -0.96;
      for (const direction of [-1, 1]) {
        const page = new THREE.Group();
        page.position.x = 0.135;
        menu.add(page);
        page.rotation.y = direction * 0.32;
        const x = direction * 0.073;
        softBox(page, 0.146, 0.014, 0.214, 0.005, enamel, x, 0, 0);
        box(page, 0.131, 0.005, 0.20, cream, x, 0.009, 0);
        box(page, 0.068, 0.002, 0.012, palette.red, x, 0.013, 0.065);
        for (let i = 0; i < 4; i++) box(page, i % 2 ? 0.083 : 0.102, 0.002, 0.004, palette.wood, x, 0.013, 0.03 - 0.023 * i);
      }
    }
    group.userData.tools = tools;
  };
}

const temp = new THREE.Object3D();
const axis = new THREE.Vector3(0, 0, 1);
// A thin, backlit column of vapour with a soft edge and a rising curl.
// Fade out parcels emitted before a burner shut off. Don't restart on pause.
function vapour(scene) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { clock: { value: 0 } },
    vertexShader: `
      varying vec2 coord;
      varying vec3 cycle;
      void main(){
        coord = uv;
        cycle = instanceColor;
        vec4 p = modelViewMatrix * instanceMatrix * vec4(0.,0.,0.,1.);
        p.xy += position.xy;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform float clock;
      varying vec2 coord;
      varying vec3 cycle;
      void main(){
        float y = coord.y;
        float t = clock * 3.8 + cycle.b;
        float x = coord.x - .5;
        float u = x + (.03 + y * .1) * sin(y * 7. - t * .65) + y * .056 * cos(t);
        float haze = exp(-u*u/(.005+y*.045));
        float v = u + .055 * sin(13.*y-t*1.5) + .04 * sin(u*13. + t);
        float curl = exp(-v*v/(.00042 + .008*y));
        float w = u + .09*cos(y*9.-t);
        float rim = exp(-w*w/(.001+.003*y));
        float body = (haze*.135+curl*.28+rim*.14) * smoothstep(0.,.09,y) * (1.-smoothstep(.25,1.,y));
        float life = smoothstep(0.,.16,cycle.r-y)*(1.-smoothstep(-.09,.09,cycle.g-y));
        gl_FragColor = vec4(1.,.98,.9,body*life);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mist = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.53, 0.91), material, 64);
  mist.frustumCulled = false; mist.visible = false;
  mist.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mist.setColorAt(0, new THREE.Color());
  mist.instanceColor.setUsage(THREE.DynamicDrawUsage);
  scene.add(mist);
  return mist;
}

export function createHearth(scene, { addMesh, cyl, box, softBox, material, palette, clearChildren, burgerParts, fryPieces }) {
  const glow = new THREE.PointLight(0xff843b, 0, 1.68, 2);
  const mist = vapour(scene);
  const cycle = new THREE.Color();
  const pans = new Map(), poses = new Map();
  const duration = new Map(RECIPES.map(item => [item.id, item.cookTime]));
  scene.add(glow);
  const ember = material('#ef7a31', { emissive: '#ff510e', emissiveIntensity: 3.5, roughness: 0.36 });
  const copper = material('#c56935', { roughness: 0.3, metalness: 0.4 });
  const steel = palette.steel;
  function skillet() {
    const pan = new THREE.Group(), burner = new THREE.Group();
    pan.add(burner);
    const ring = addMesh(burner, new THREE.TorusGeometry(0.148, 0.017, 7, 26), ember);
    ring.rotation.x = Math.PI / 2;
    cyl(pan, 0.141, 0.075, copper, 0, 0.0575, 0, 28, 0.199);
    cyl(pan, 0.175, 0.033, palette.black, 0, 0.081, 0, 28, 0.196);
    const rim = addMesh(pan, new THREE.TorusGeometry(0.195, 0.007, 6, 28), steel, 0, 0.095, 0);
    rim.rotation.x = Math.PI / 2;
    const grip = new THREE.Group(); pan.add(grip);
    grip.rotation.y = 0.97;
    box(grip, 0.031, 0.018, 0.14, steel, 0, 0.07, 0.241);
    softBox(grip, 0.056, 0.041, 0.214, 0.019, palette.darkwood, 0, 0.079, 0.38);
    const ingredients = new THREE.Group();
    scene.add(pan, ingredients);
    const pose = { blade: new THREE.Vector3(), cover: new THREE.Vector3() };
    return { pan, burner, grip, ingredients, pose, plate: new THREE.Vector3(), start: 0, end: -10 };
  }

  function loadFood(record, recipe) {
    if (record.recipe === recipe) return;
    clearChildren(record.ingredients);
    record.recipe = recipe;
    record.parts = null;
    if (!recipe) return;
    if (recipe === 'burger') {
      record.parts = burgerParts(record.ingredients);
      return;
    }
    const meat = recipe === 'steak';
    const g = record.ingredients;
    cyl(g, meat ? 0.099 : 0.157, meat ? 0.03 : 0.012, material(meat ? '#703720' : '#dc9835'), 0, 0.107, 0.009, 17);
    for (let i = 0; i < 5; i++) {
      const piece = box(g, 0.015, 0.006, meat ? 0.15 : 0.12,
        meat ? palette.soil : i % 2 ? palette.leaf : palette.red, 0.029 * (i - 2), meat ? 0.124 : 0.115, 0);
      piece.rotation.y = meat ? 0.13 : i * 1.8;
    }
  }

  function update(game, objects, reset) {
    const now = game.elapsed;
    poses.clear();
    for (const [id, record] of pans) {
      if (reset || record.source !== objects.get(id)) {
        record.fryer?.dispose();
        clearChildren(record.pan); clearChildren(record.ingredients);
        scene.remove(record.pan, record.ingredients);
        pans.delete(id);
      } else record.active = false;
    }
    for (const [id, source] of objects) {
      const type = source.userData.data.type;
      if (type !== 'stove' && type !== 'fryer') continue;
      if (pans.has(id)) continue;
      const record = skillet();
      record.source = source;
      record.frying = type === 'fryer';
      record.pan.rotation.y = source.rotation.y;
      record.pan.position.copy(hotRing).applyQuaternion(source.quaternion).add(source.position);
      if (record.frying) {
        record.pan.position.copy(FRYER.contact).setY(FRYER.oilY - 0.1).applyQuaternion(source.quaternion).add(source.position);
        record.fryer = fryStation(source, record.ingredients, fryPieces(record.ingredients), material);
      }
      record.plate.copy(pass).applyQuaternion(source.quaternion).add(source.position);
      pans.set(id, record);
    }
    for (const order of game.orders) {
      if (order.state !== 'cooking' || !order.staffId) continue;
      const record = pans.get(order.sourceId);
      const cook = game.staff.find(s => s.id === order.staffId);
      if (!record || !cook || cook.path.length || cook.blocked) continue;
      const source = record.source;
      const placement = panPlacement(source.userData.data, cook);
      record.pan.rotation.y = placement.yaw;
      record.grip.rotation.y = placement.flip ? -0.925 : 0.925;
      if (!record.frying) record.pan.position.copy(placement.offset).add(source.position);
      record.active = true;
      record.start = now - order.progress;
      record.end = record.start + duration.get(order.recipeId);
      record.rotation = source.rotation.y;
      if (record.frying) {
        poses.set(cook.id, record.fryer.motion);
        continue;
      }
      loadFood(record, order.recipeId);
      if (record.parts) {
        record.ingredients.position.set(0, 0, 0);
        record.ingredients.rotation.set(0, 0, 0);
        for (const mesh of record.parts) mesh.rotation.y = record.rotation;
        if (Math.cos(record.rotation - placement.yaw) > 0.99) poses.set(cook.id, record.pose);
      } else {
        record.ingredients.position.copy(record.pan.position);
        record.ingredients.rotation.copy(record.pan.rotation);
      }
    }
    for (const record of pans.values()) {
      if (record.active || record.frying) continue;
      if (record.recipe) record.end = Math.min(now, record.end);
      loadFood(record, null);
    }
  }
  function draw(clock) {
    let moved = false;
    glow.intensity = 0; mist.count = 0;
    mist.material.uniforms.clock.value = clock;
    for (const p of pans.values()) {
      p.pan.visible = !p.frying;
      p.burner.visible = p.active;
      p.ingredients.visible = p.active;
      if (p.fryer?.draw(p.active, clock - p.start, p.end - clock)) moved = true;
      if (p.parts) plateBurger(p.parts, p.pan.position, p.plate, p.rotation, p.end - clock, p.pose);
      if (p.active && !p.frying && !glow.intensity) {
        glow.intensity = 0.28 + Math.sin(clock * 15) * 0.019;
        glow.position.copy(p.pan.position); glow.position.y += 0.045;
      }
      if (!p.active && (clock - p.end > 1.25 || p.end > clock)) continue;
      if (mist.count >= mist.instanceMatrix.count) continue;
      temp.position.copy(p.pan.position); temp.position.y += 0.425;
      temp.updateMatrix();
      mist.setMatrixAt(mist.count, temp.matrix);
      cycle.setRGB(Math.min(1.2, (clock - p.start) * 1.32), p.active ? -0.2 : Math.min(1.1, (clock - p.end) * 1.36), p.start);
      mist.setColorAt(mist.count++, cycle);
    }
    mist.visible = mist.count > 0;
    if (mist.visible) mist.instanceMatrix.needsUpdate = mist.instanceColor.needsUpdate = true;
    return moved;
  }
  function dispose() {
    mist.geometry.dispose(); mist.material.dispose(); mist.dispose(); glow.dispose();
    for (const record of pans.values()) record.fryer?.dispose();
    pans.clear();
  }
  return { update, draw, dispose, pose: id => poses.get(id) };
}

// The directional shadow is a view of the sun. These small soft footprints
// model the indirect light blocked directly below soles, plates and bowls.
// Project them onto their actual support planes, never onto the screen.
export function ambientContacts(scene) {
  const shape = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 offset;
      varying float density;
      void main() {
        offset = uv * 2. - 1.;
        density = instanceColor.r;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying float density;
      void main() {
        float d = dot(offset, offset);
        float soft = .34 * (1.-smoothstep(0., 1., d)) + .66 * exp(-d*6.);
        gl_FragColor = vec4(.027,.011,.01,density * soft);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const stamp = new THREE.Object3D(), value = new THREE.Color();
  let layer;
  const rest = [];
  function resize(n) {
    if (layer && layer.instanceMatrix.count >= n) return;
    if (layer) { layer.removeFromParent(); layer.dispose(); }
    layer = new THREE.InstancedMesh(shape, mat, Math.max(64, 2 * n));
    layer.frustumCulled = false;
    layer.setColorAt(0, value);
    layer.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    layer.instanceColor.setUsage(THREE.DynamicDrawUsage);
    layer.renderOrder = -2;
    scene.add(layer);
  }
  function mark(x, y, z, rx, rz, opacity, yaw = 0) {
    stamp.position.set(x, y + 0.0014, z);
    stamp.rotation.y = yaw;
    stamp.scale.set(rx, 1, rz);
    stamp.updateMatrix();
    layer.setMatrixAt(layer.count, stamp.matrix);
    layer.setColorAt(layer.count++, value.setRGB(opacity, 0, 0));
  }
  function update(items) {
    rest.length = 0;
    for (const model of items) {
      if (model.parent?.userData.data?.type === 'table') rest.push(model.getWorldPosition(new THREE.Vector3()));
    }
  }
  function draw(actors, ground, chairs, street) {
    resize(actors.length * 3 + rest.length + chairs.length * 5 + 10);
    layer.count = 0;
    street?.shade(mark);
    for (const group of actors) {
      const { feet, motion } = group.userData;
      const { x, y, z } = group.position;
      mark(x, y, z, 0.43, 0.34, 0.27 - motion.seated * 0.11, group.rotation.y);
      for (const foot of feet) {
        const m = foot.matrixWorld.elements;
        const yaw = group.rotation.y;
        const x = m[12] + Math.sin(yaw) * 0.049, z = m[14] + Math.cos(yaw) * 0.049;
        const support = ground(x, z);
        const height = Math.max(0, m[13] - 0.097 - support);
        mark(x, support, z, 0.145 + height * 0.4, 0.219 + height * 0.4, 0.62 / (1 + 17 * height), yaw);
      }
    }
    for (const chair of chairs) {
      const m = chair.matrixWorld.elements;
      mark(m[12], m[13], m[14], 0.425, 0.43, 0.34);
      for (const x of [-0.217, 0.217]) for (const z of [-0.246, 0.185]) {
        mark(m[12] + x * m[0] + z * m[8], m[13], m[14] + x * m[2] + z * m[10], 0.081, 0.08, 0.58);
      }
    }
    for (const p of rest) mark(p.x, p.y - 0.002, p.z, 0.205, 0.205, 0.62);
    layer.visible = layer.count > 0;
    if (layer.visible) layer.instanceMatrix.needsUpdate = layer.instanceColor.needsUpdate = true;
  }
  function dispose() {
    shape.dispose(); mat.dispose(); layer?.dispose();
  }
  return { update, draw, dispose };
}
