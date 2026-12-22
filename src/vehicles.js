import * as THREE from 'three';

const { PI, sin, cos, sqrt, abs } = Math;
const sides = [-1, 1], tau = PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = x => Math.max(0, Math.min(x, 1));

// Local offsets in metres. First unseat the insulated plug, then roll the
// panel back. Extend the tray only after opening and retract before closing.
export function bayOffset(open = 0, extension = 0) {
  const lift = clamp(open / 0.18);
  const slide = clamp((open - 0.18) / 0.82);
  return {
    slide: slide ? -0.91 * slide : 0,
    lift: 0.056 * lift * lift * (3 - 2 * lift),
    reach: 0.485 * clamp(extension),
  };
}

const bayX = -0.65, bayY = 1.535;
const parcelZ = 0.66, deck = 1.048;

// Four finishes are shared across both models. Panels carry their own linear
// vertex tints so dark wells, curved glazing and badges can all be instanced.
export function vehicles({ addMesh, material, box, softBox, craft }) {
  const enamel = { roughness: 0.3, metalness: 0.16 };
  const alloy = { roughness: 0.23, metalness: 0.71 };
  const gasket = { roughness: 0.79, metalness: 0 };
  const lens = { roughness: 0.138, metalness: 0.33 };
  const paint = (hex, finish = enamel) => material(hex, finish);
  const black = paint(0x161e23, gasket), edge = paint(0x394143, gasket);
  const silver = paint(0xe0e4dc, alloy), steel = paint(0x798787, alloy);
  const cream = paint(0xffedc3), citrus = paint(0xe55519), teal = paint(0x07645d);
  const amber = paint(0xff870f, lens), ruby = paint(0xd71017, lens);
  const bulb = paint(0xfff6cf, lens), reflector = paint(0xb9d9dd, lens);
  const finish = new Map();
  const { post, slab } = craft;

  // In an open grid, the horizontal tangent crossed with the rising one
  // points out of the panel. Closed grids weld the first and last normals.
  function grid(group, surface, cols, rows, sample, flip = false, loop = false, cap = false) {
    const xyz = [], colors = [], faces = [];
    const count = loop ? cols : cols + 1, c = new THREE.Color();
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < count; i++) {
        const [x, y, z, tint, intensity = 1] = sample(i / cols, j / (rows - 1), i, j);
        xyz.push(x, y, z);
        c.set(tint).multiplyScalar(intensity);
        colors.push(c.r, c.g, c.b);
        if (j && i < cols) {
          const a = (j - 1) * count + i, b = (j - 1) * count + (i + 1) % count;
          if (flip) faces.push(a, a + count, b, b, a + count, b + count);
          else faces.push(a, b, a + count, b, b + count, a + count);
        }
      }
    }
    if (cap) {
      const base = (rows - 1) * count;
      for (let i = 1; i < cols - 1; i++) faces.push(base, base + i + 1, base + i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    if (!finish.has(surface)) finish.set(surface, material(0xffffff, { ...surface, vertexColors: true }));
    return addMesh(group, geo, finish.get(surface));
  }

  // A rolled lip and a recessed steel face on each side keep one wheel
  // prototype valid on both axles and both sides, without flipping its spin.
  function rollingStock(body, { axles, track, radius, tyre: width, refrigerated: van }) {
    const rim = new THREE.Group();
    function turn(profile, surface, side) {
      grid(rim, surface, 24, profile.length, (u, v, i, j) => {
        const [r, depth, color, shade] = profile[j];
        return [radius * r * cos(tau * u), radius * r * sin(tau * u), width * side * depth, color, shade];
      }, side < 0, true);
    }
    const rubber = 0x25282c;
    const bead = van ? 0x373b3e : 0xf5e9cc;
    const wall = [[0.58, 0.98, rubber], [0.685, 1.019, rubber], [0.694, 1.022, bead],
      [0.745, 1.026, bead], [0.754, 1.023, rubber], [0.82, 1.017, rubber],
      [0.93, 0.935, rubber], [1, 0.71, rubber]];
    turn([...wall.map(([r, d, c]) => [r, -d, c]), ...wall.reverse()], gasket, 1);
    for (const sign of sides) {
      turn([[0.64, 0.98, 0x777e81], [0.625, 1.055, 0xf3e8cf], [0.584, 1.056, 0xe2ded0],
        [0.55, 0.86, 0x515961], [0.423, 0.87, 0xcbc4b4], [0.36, 1.014, 0xf1ede0],
        [0.29, 1.064, 0x9a9b96], [0.255, 1.135, 0xf6f2d8], [0.082, 1.19, 0xdfdacf]], alloy, sign);
      const cap = addMesh(rim, new THREE.CircleGeometry(radius * 0.086, 12), steel, 0, 0, sign * width * 1.192);
      if (sign < 0) cap.rotation.y = PI;
      for (let i = 0; i < 8; i++) {
        const phi = tau * i / 8;
        const r = radius * 0.485;
        const vent = addMesh(rim, new THREE.CircleGeometry(radius * 0.053, 7), black,
          r * cos(phi), r * sin(phi), sign * width * 0.899);
        vent.scale.y = 1.75;
        vent.rotation.set(0, sign < 0 ? PI : 0, phi, 'ZYX');
      }
    }
    const wheels = [];
    for (const x of axles) for (const sign of sides) {
      const wheel = rim.clone();
      wheel.position.set(x, radius, sign * track);
      wheels.push(wheel);
    }
    return { body, wheels, radius };
  }

  // Lower pressings. Both flanks, the bonnet and the end panels share the
  // same stations. Cut the actual circular openings before rolling the lips.
  function shell(body, { length, width, axles, radius, tint, high, refrigerated: van }) {
    const mouth = radius + 0.063, bottom = 0.188;
    const bend = 0.166, shoulder = high - 0.119;
    const stations = [];
    for (const side of sides) {
      for (let i = 0; i <= 5; i++) {
        const a = i * PI * 0.1;
        stations.push({ x: side * (length - bend + bend * sin(a)), low: bottom, inset: bend * (1 - cos(a)) });
      }
      for (let i = 0; i < 5; i++) stations.push({ x: side * (0.084 + i * 0.15), low: bottom, inset: 0 });
    }
    const zAt = y => width - 0.054 * clamp((0.525 - y) / 0.337) ** 2;
    for (const x of axles) {
      const arc = [];
      for (let i = -1; i <= 17; i++) {
        const a = PI * (clamp(i / 16) - 0.5), foot = i < 0 || i > 16;
        arc.push({ x: x + (mouth + (foot ? 0.018 : 0)) * sin(a),
          low: foot ? bottom : radius + mouth * cos(a), inset: 0, a });
      }
      stations.push(...arc);
      for (const sign of sides) {
        const inset = [0.267, 0.062, 0.004];
        grid(body, gasket, arc.length - 1, inset.length, (u, v, i, j) => {
          const { x, low } = arc[i];
          return [x, low, sign * (zAt(low) - inset[j]), 0x15191a, 0.38 + v * 0.62];
        }, sign < 0);
        const roll = [[0, -0.008], [0, 0.018], [0.012, 0.022], [0.034, 0.003], [0.046, -0.009]];
        grid(body, enamel, arc.length - 1, roll.length, (u, v, i, j) => {
          const { x, low, a } = arc[i], [d, extra] = roll[j];
          const y = low + d * cos(a);
          return [x + d * sin(a), y, sign * (zAt(y) + extra), tint, 0.67 + 0.4 * v];
        }, sign < 0);
      }
    }
    stations.sort((a, b) => a.x - b.x);
    const steps = stations.length - 1;
    const section = (station, j) => {
      const { x, low, inset } = station;
      const drop = (van ? 0.051 : 0.092) * clamp((x - (van ? 1.86 : 1.07)) / (van ? 0.22 : 0.73)) ** 1.5;
      if (j < 5) {
        const y = mix(low, shoulder - drop, j / 4);
        return [y, zAt(y) - inset, 0.62 + 0.38 * clamp((y - bottom) / 0.33)];
      }
      const [dy, dz, tone] = [[-0.11, 0.004, 1.04], [-0.079, -0.001, 1],
        [-0.035, -0.02, 1], [-0.009, -0.048, 1.04], [0, -0.082, 1]][j - 5];
      return [high + dy - drop, width + dz - inset, tone];
    };
    for (const sign of sides) {
      grid(body, enamel, steps, 10, (u, v, i, j) => {
        const [y, z, tone] = section(stations[i], j);
        return [stations[i].x, y, sign * z, tint, tone];
      }, sign < 0);
      const belt = stations.slice(3, -3);
      grid(body, alloy, belt.length - 1, 4, (u, v, i, j) => {
        const [y, z] = section(belt[i], 5);
        const [lift, depth, hue] = [[-0.018, -0.006, 0x353e40], [-0.011, 0.009, 0x737d76],
          [0.008, 0.009, 0xe8e1d6], [0.013, -0.007, 0xeaeedc]][j];
        return [belt[i].x, y + lift, sign * (z + depth), hue];
      }, sign < 0);
      const end = stations[sign > 0 ? steps : 0];
      grid(body, enamel, 1, 10, (u, v, i, j) => {
        const [y, z, tone] = section(end, j);
        return [end.x, y, z * (1 - 2 * u), tint, tone];
      }, sign < 0);
    }
    grid(body, enamel, steps, 7, (u, v, i, j) => {
      const { x } = stations[i], [y, z] = section(stations[i], 9);
      const crown = 0.017 * (1 - (2 * v - 1) ** 2) * clamp((length - abs(x)) / 0.12);
      return [x, y + crown, z * (1 - 2 * v), tint, j === 1 || j === 5 ? 0.947 : 1];
    });
    if (!van) {
      // Raised shoulders on either side of the bonnet follow the pressed
      // panel exactly, including its longitudinal slope and slight camber.
      const bonnet = stations.filter(({ x }) => x > 1.03 && x < length - 0.038);
      for (const sign of sides) {
        grid(body, enamel, bonnet.length - 1, 4, (u, v, i, j) => {
          const { x } = bonnet[i], [y, z] = section(bonnet[i], 9);
          const [dz, dy, shade] = [[-0.031, -0.002, 0.86], [-0.012, 0.011, 1.02],
            [0.004, 0.011, 1.1], [0.009, -0.003, 0.55]][j];
          const crown = 0.017 * 5 / 9 * clamp((length - x) / 0.12);
          return [x, y + crown + dy * (0.18 + 0.82 * sin(PI * u)), sign * (z * 2 / 3 + dz), tint, shade];
        }, sign > 0);
      }
    }
    box(body, 2 * length - 0.19, shoulder - 0.21, (width - 0.253) * 2, black, 0, (shoulder + 0.16) / 2, 0);
    for (const sign of sides) {
      const lo = axles[0] + mouth + 0.026, hi = axles[1] - mouth - 0.026;
      box(body, hi - lo, 0.048, 0.048, edge, (lo + hi) / 2, 0.209, sign * (width - 0.05));
      box(body, hi - lo, 0.012, 0.024, silver, (lo + hi) / 2, 0.241, sign * (width - 0.025));
    }
  }

  // A low rolled roof over a raked greenhouse. Model the two window reveals,
  // curved reflective pane and its wiper in the very same surface coordinates.
  function cabin(body, van, tint) {
    const base = van ? 0.929 : 0.841, height = van ? 0.868 : 0.531;
    const end = base + height, rise = van ? 0.107 : 0.117;
    const corner = van ? 0.105 : 0.117;
    function level(v) {
      const bow = v * (1 - v);
      return {
        y: base + height * v,
        back: van ? 0.403 : mix(-1.648, -1.302, v) - 0.093 * bow,
        front: van ? mix(1.928, 1.551, v) + 0.084 * bow : mix(1.053, 0.506, v) + 0.135 * bow,
        width: van ? mix(0.849, 0.791, v) + 0.041 * bow : mix(0.77, 0.647, v) + 0.056 * bow,
      };
    }
    const ring = (i, { y, back, front, width }, inset) => {
      const q = Math.floor(i / 5), a = (q + (i % 5) / 4) * PI / 2;
      const r = Math.min(corner, (width - inset) * 0.6);
      const x = q === 0 || q === 3 ? front - inset - r : back + inset + r;
      const z = (q <= 1 ? 1 : -1) * (width - inset - r);
      return [x + r * cos(a), y, z + r * sin(a)];
    };
    grid(body, enamel, 20, 6, (u, v, i) => [...ring(i, level(v), 0), tint], true, true);
    const roof = [[-0.012, 0], [0.008, -0.003], [0.023, 0], [0.061, 0.029],
      [0.085, 0.081], [rise - 0.012, 0.162], [rise, 0.321]];
    grid(body, enamel, 20, roof.length, (u, v, i, j) => {
      const [h, d] = roof[j];
      return [...ring(i, { ...level(1), y: end + h }, d), cream.color, j ? 1 : 0.48];
    }, true, true, true);

    function windowPane(point, front, flip) {
      const colors = [0x162126, 0x24393c, 0x354d58, 0x446879, 0x94b3bb, 0x789da9, 0x476675];
      // Reflected pavement at the base, a silver horizon and a cool sky above.
      // Opaque depth holds up when the body and wheels are instanced separately.
      for (const [pad, d, surface, color] of [[0, 0.003, alloy, 0xcccfbe],
        [0.013, 0.005, gasket, 0x19212a], [0.038, 0.011, lens, null]]) {
        grid(body, surface, color ? 2 : 8, 7, (u, v, i, j) => {
          const dx = [0.063, 0.017, 0, 0, 0, 0.017, 0.063][j] * (front ? 0.63 : 1);
          const vv = [0, 0.033, 0.127, 0.473, 0.89, 0.967, 1][j];
          const shrink = dx + pad * (front ? 0.47 : 0.86);
          const x = mix(shrink, 1 - shrink, u);
          const y = mix(pad, 1 - pad, vv);
          const glint = 0.92 + 0.21 * cos(6 * x - y) + 0.19 * sin(15 * x - 3 * y);
          return [...point(x, y, d), color ?? colors[j], color ? 1 : glint];
        }, flip);
      }
    }
    for (const side of sides) {
      const pane = (u, v, depth) => {
        const { y, back, front, width } = level(mix(0.119, 0.942, v));
        const bow = 0.026 * (1 - (u * 2 - 1) ** 2) * (0.37 + sin(PI * v));
        return [(side > 0 ? front : back) + side * (depth + bow), y,
          (1 - 2 * u) * (width - corner + 0.045)];
      };
      if (side > 0 || !van) {
        windowPane(pane, true, side < 0);
        for (const u of side > 0 ? [0.19, 0.61] : [0.49]) {
          post(body, pane(u, 0.016, 0.016), pane(u + 0.098, 0.126, 0.019), 0.009, black, 0.007, 5);
          post(body, pane(u - 0.01, 0.113, 0.019), pane(u + 0.281, 0.15, 0.022), 0.011, edge, 0.008, 5);
        }
      }
      for (const frontDoor of van ? [true] : [false, true]) {
        windowPane((u, v, depth) => {
          const { y, back, front, width } = level(mix(0.104, 0.939, v));
          const post = -0.292 - 0.047 * v;
          const left = van || !frontDoor ? back + corner - 0.024 : post + 0.029;
          const right = frontDoor ? front - corner + 0.022 : post - 0.029;
          const convex = 0.013 * sin(u * PI) * sin(v * PI);
          return [mix(left, right, u), y, side * (width + depth + convex)];
        }, false, side < 0);
      }
      const { back, front, width } = level(0.021);
      box(body, front - back - 0.18, 0.017, 0.023, silver, (back + front) / 2, base + 0.031, side * width);
      const mx = van ? 1.672 : 0.757, my = base + (van ? 0.227 : 0.179);
      const mz = van ? 0.94 : 0.846;
      post(body, [mx + 0.024, base + 0.044, side * (width - 0.014)],
        [mx, my, side * mz], 0.018, steel, 0.013, 8);
      const h = van ? 0.223 : 0.118, w = van ? 0.119 : 0.139;
      softBox(body, 0.081, h, w, 0.036, van ? black : silver, mx, my, side * mz);
      softBox(body, 0.022, h - 0.019, w - 0.017, 0.01, reflector, mx - 0.034, my, side * mz);
    }
  }

  function roundLight(body, x, y, z) {
    const profile = [
      [0.143, -0.017, 0x34403f], [0.145, 0.009, 0x495255], [0.132, 0.048, 0xece4ce],
      [0.12, 0.049, 0xffefd6], [0.115, 0.036, 0x76817f], [0.11, 0.038, 0xc2ccbc],
    ];
    grid(body, alloy, 16, profile.length, (u, v, i, j) => {
      const [r, h, hue] = profile[j];
      return [x + h, y + r * sin(u * tau), z - r * cos(u * tau), hue];
    }, false, true);
    grid(body, lens, 16, 3, (u, v, i, j) => {
      const r = [0.112, 0.082, 0.026][j];
      return [x + 0.04 + 0.021 * v, y + r * sin(u * tau), z - r * cos(u * tau),
        [0xb9c9c6, 0xfff1ca, 0xfffbe1][j], 1.09 - 0.31 * sin(u * tau) - (i % 2) * 0.09];
    }, false, true);
    craft.oval(body, [0.015, 0.035, 0.035], bulb, x + 0.057, y, z, 8, 4);
  }

  function fascia(body, { length, width, refrigerated: van, indicators }) {
    const signal = indicators || amber;
    for (const side of sides) {
      const x = length * side;
      slab(body, 0.214, 0.107, width * 2.01, 0.099, 0.021, van ? edge : silver,
        x - side * 0.03, 0.335, 0, 3);
      box(body, 0.027, 0.045, width * 1.76, black, x + side * 0.072, 0.341, 0);
      const py = side > 0 ? 0.34 : 0.527;
      const px = side > 0 ? x + 0.088 : x - 0.019;
      box(body, 0.028, 0.115, 0.428, black, px, py, 0);
      box(body, 0.012, 0.093, 0.399, cream, px + side * 0.016, py, 0);
      for (const offset of [-0.137, -0.097, -0.047, 0.024, 0.066, 0.12]) {
        box(body, 0.008, 0.057, offset < 0 ? 0.016 : 0.024, edge, px + side * 0.021, py, offset);
      }
      for (const z of sides) {
        softBox(body, 0.111, 0.148, 0.067, 0.019, black,
          x + side * 0.042, 0.347, z * width * 0.654);
      }
    }
    const y = van ? 0.652 : 0.593;
    const span = van ? 0.954 : 0.756;
    const h = van ? 0.256 : 0.194;
    softBox(body, 0.064, h + 0.039, span + 0.041, 0.029, silver, length, y, 0);
    softBox(body, 0.058, h, span, 0.026, black, length + 0.01, y, 0);
    for (let i = -2; i <= 2; i++) {
      box(body, 0.016, 0.013, span - 0.034, i === 0 ? silver : steel, length + 0.039, y + i * h / 5.5, 0);
    }
    for (const sign of sides) {
      const z = sign * (width - 0.233);
      if (van) {
        softBox(body, 0.094, 0.234, 0.291, 0.038, silver, length - 0.013, y, z);
        softBox(body, 0.05, 0.163, 0.224, 0.019, bulb, length + 0.02, y + 0.016, z);
        box(body, 0.057, 0.044, 0.199, signal, length + 0.018, y - 0.073, z);
        for (let i = -2; i <= 2; i++) box(body, 0.005, 0.14, 0.007, reflector, length + 0.046, y + 0.019, z + i * 0.039);
      } else {
        roundLight(body, length, y + 0.008, z);
        softBox(body, 0.061, 0.049, 0.122, 0.02, signal, length + 0.002, 0.43, z);
      }
      const rz = sign * (width - 0.139), ry = van ? 0.619 : 0.616;
      softBox(body, 0.109, 0.301, 0.162, 0.043, black, -length + 0.019, ry, rz);
      softBox(body, 0.065, 0.263, 0.127, 0.028, ruby, -length - 0.016, ry, rz);
      box(body, 0.047, 0.055, 0.114, signal, -length - 0.028, ry + 0.084, rz);
      box(body, 0.038, 0.036, 0.112, reflector, -length - 0.034, ry - 0.095, rz);
      box(body, 0.023, 0.089, 0.082, signal, length - 0.204, y + 0.022, sign * width).rotation.y = PI / 2;
    }
    box(body, 0.043, 0.036, 0.368, silver, -length - 0.015, 0.711, 0);
    if (!van) {
      for (const side of sides) {
        const frame = [[0.409, 0], [0.409, 0.36], [0.468, 0.489], [0.604, 0.516], [0.829, 0.514]];
        craft.cane(body, frame.map(([y, z]) => [-length - 0.002, y, z * side]), 0.0044, edge, 16, 4);
      }
      post(body, [-length, 0.645, 0], [-length - 0.017, 0.645, 0], 0.021, silver, 0.019, 10);
    }
  }

  function doors(body, { width, axles, radius, high, refrigerated: van }) {
    const top = high - 0.111;
    const front = van ? 1.823 : 0.909, back = van ? 0.443 : -0.293;
    const frontArch = axles[1] - radius - 0.121;
    const recess = van ? 0.413 : 0.389;
    const bottom = van ? 0.781 : 0.703;
    for (const sign of sides) {
      const curve = y => sign * (width - 0.054 * clamp((0.525 - y) / 0.337) ** 2 + 0.004);
      const path = [[back, 0.326], [back + 0.069, 0.277], [frontArch - 0.052, 0.277]];
      const points = [[back, top], [back, 0.514], [back, recess], ...path,
        [frontArch, 0.33], [frontArch, 0.44], [frontArch + 0.056, 0.573],
        [axles[1] - 0.231, bottom - 0.024], [front, bottom], [front, top]];
      craft.cane(body, points.map(([x, y]) => [x, y, curve(y)]), 0.0043, edge, 29, 4);
      softBox(body, 0.215, 0.051, 0.026, 0.011, edge, back + 0.164, top - 0.075, curve(0.662));
      box(body, 0.165, 0.026, 0.042, silver, back + 0.171, top - 0.063, curve(0.66) + 0.02 * sign);
      if (van) {
        softBox(body, 1.229, 0.081, 0.033, 0.016, edge, -0.219, 0.604, sign * (width + 0.003));
        box(body, 1.191, 0.017, 0.023, steel, -0.219, 0.612, sign * (width + 0.013));
      } else {
        if (sign > 0) {
          const z = width + 0.002;
          post(body, [-1.516, 0.637, z], [-1.516, 0.637, z + 0.019], 0.058, steel, 0.056, 12);
          post(body, [-1.516, 0.637, z + 0.019], [-1.516, 0.637, z + 0.027], 0.046, silver, 0.04, 12);
        }
        for (let i = 0; i < 4; i++) {
          const fin = box(body, 0.021, 0.124, 0.016, edge, -0.694 + i * 0.052, 0.604, sign * width);
          fin.rotation.z = 0.263;
        }
      }
    }
  }

  // Hand-laid citrus still life on the insulated panels. The rind and the
  // individual wedges are opaque as well, so the box has no decal pass.
  function fruit(body, sign, z) {
    function disc(x, y, radius, d, hue) {
      const panel = addMesh(body, new THREE.CircleGeometry(radius, 28), paint(hue), x, y, sign * (z + d));
      if (sign < 0) panel.rotation.y = PI;
    }
    const origin = -0.834;
    disc(origin - 0.214, 1.547, 0.281, 0.003, 0xde5f19);
    disc(origin - 0.191, 1.57, 0.258, 0.005, 0xfb8c14);
    disc(origin + 0.108, 1.511, 0.297, 0.007, 0xdf5910);
    disc(origin + 0.108, 1.511, 0.267, 0.009, 0xffdf82);
    for (let i = 0; i < 8; i++) {
      grid(body, enamel, 3, 3, (u, v) => {
        const a = (i + 0.055 + 0.89 * u) * tau / 8 + 0.27;
        const r = mix(0.033, 0.249, v) * (0.958 + 0.048 * sin(PI * u));
        return [origin + 0.108 + r * cos(a), 1.511 + r * sin(a),
          sign * (z + 0.011), i % 2 ? 0xff971c : 0xf57711, 1.22 - 0.25 * v];
      }, sign > 0);
    }
    for (const [x, y, dx, dy, span] of [
      [-0.196, 1.79, -0.323, 0.083, 0.08], [-0.183, 1.81, 0.279, 0.135, 0.073],
      [0.34, 1.412, 0.325, -0.037, 0.085], [0.391, 1.426, 0.178, 0.193, 0.055],
    ]) {
      grid(body, enamel, 7, 3, (u, v, i, j) => {
        const wave = (v - 0.4) * 2 * sin(PI * (u * 0.975 + 0.013)) * span;
        return [origin + x + dx * u - wave * dy / 0.3, y + dy * u + wave * dx / 0.3,
          sign * (z + 0.013 + span * 0.05), [0x224939, 0x377354, 0x93aa41][j]];
      }, sign < 0);
    }
  }

  // The refrigerated shell has a continuous flat face between its corner
  // radii. Keep the rolled sides and roof, replace just that near-side face
  // with four panels around the opening. The opposite flank stays intact.
  function cutBay(body, shell, w) {
    const { index, attributes: { position } } = shell.geometry;
    const face = i => abs(position.getZ(i) - w) < 1e-6;
    const keep = [];
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      if (!face(a) || !face(b) || !face(c)) keep.push(a, b, c);
    }
    shell.geometry.setIndex(keep);
    const left = bayX - 0.42, right = bayX + 0.42;
    const panel = (x0, x1, y0, y1) =>
      box(body, x1 - x0, y1 - y0, 0.09, cream, (x0 + x1) / 2, (y0 + y1) / 2, w - 0.045);
    panel(-1.96, left, 0.979, 2.203);
    panel(right, 0.28, 0.979, 2.203);
    panel(left, right, 0.979, 1.019);
    panel(left, right, 2.05, 2.203);

    // Shallow pressed beads stiffen the broad side panels. Their crests
    // must stay behind the back of the sliding door even at mid-travel.
    for (const x of [-1.824, -1.63, -1.436, -1.242, -0.061, 0.133]) {
      grid(body, enamel, 4, 6, (u, v, i, j) => {
        const height = [0, 0.009, 0.03, 0.694, 0.715, 0.724][j];
        const swell = [0, 0.48, 1, 1, 0.48, 0][j];
        const ridge = [0, 0.76, 1, 0.76, 0][i];
        return [x + (u - 0.5) * (0.037 + 0.032 * swell), 1.232 + height,
          w - 0.001 + 0.009 * ridge * swell, cream.color, 0.966 + 0.05 * ridge - 0.09 * u];
      });
    }

    // A single folded reveal returns into the cabinet on all four sides.
    // Work from the bright outer trim towards the dark compression seal.
    const lip = [
      [0.026, 0.884, 0x424d52], [0.026, 0.898, 0xa7b2ae], [0.021, 0.904, 0xf3f4e5],
      [0.016, 0.904, 0xb0b6b5], [0.014, 0.901, 0x243637], [0.004, 0.901, 0x14252d],
      [0, 0.889, 0x354246], [0, 0.798, 0x809394],
    ];
    grid(body, alloy, 20, lip.length, (u, v, i, j) => {
      const [pad, z, color] = lip[j], q = Math.floor(i / 5);
      const a = (q + i % 5 / 4) * PI / 2, r = 0.025 + pad;
      return [bayX + (q === 0 || q === 3 ? 0.376 : -0.376) + r * cos(a),
        bayY + (q < 2 ? 0.487 : -0.487) + r * sin(a), z, color];
    }, false, true);
  }

  function coldShelf(body) {
    const liner = paint(0x82aaad), shadow = paint(0x29464e), frost = paint(0xc0e0d9);
    box(body, 0.84, 1.03, 0.023, shadow, bayX, bayY, 0.123);
    // Drain channels run under the cassette, clear of the moving beam.
    grid(body, alloy, 40, 3, (u, v, i) => {
      const rib = [0, 0.95, 1, 0.23][i % 4];
      return [bayX + (u - 0.5) * 0.789, 1.0205 + rib * 0.003, 0.798 - 0.668 * v,
        0xb7cccb, (0.56 + rib * 0.44) * (1 - 0.42 * v)];
    });
    box(body, 0.828, 0.025, 0.711, liner, bayX, 2.057, 0.482);
    for (const side of sides) {
      box(body, 0.02, 1.031, 0.706, liner, bayX + side * 0.413, bayY, 0.48);
      // Stationary U channels around the two outboard runners. There is
      // still 16 cm of overlap between the rails at full extension.
      box(body, 0.047, 0.062, 0.684, steel, bayX + side * 0.378, 1.051, 0.515);
      for (const y of [1.0235, 1.062]) {
        box(body, 0.07, 0.007, 0.686, silver, bayX + side * 0.338, y, 0.516);
      }
      box(body, 0.009, 0.02, 0.676, black, bayX + side * 0.35, 1.043, 0.516);
      for (const y of [1.505, 1.797]) {
        box(body, 0.031, 0.025, 0.601, steel, bayX + side * 0.39, y, 0.458);
      }
    }
    // Upper chilled shelf, fluted return-air grille and satin light strip.
    box(body, 0.784, 0.024, 0.555, frost, bayX, 1.526, 0.422);
    box(body, 0.79, 0.033, 0.019, silver, bayX, 1.531, 0.699);
    box(body, 0.765, 0.015, 0.006, teal, bayX, 1.534, 0.709);
    box(body, 0.686, 0.241, 0.125, edge, bayX, 1.866, 0.197);
    for (let i = -2; i <= 2; i++) {
      box(body, 0.657, 0.014, 0.044, steel, bayX, 1.87 + 0.044 * i, 0.26).rotation.x = 0.44;
    }
    box(body, 0.68, 0.044, 0.06, frost, bayX, 2.025, 0.672);
    box(body, 0.599, 0.034, 0.022, reflector, bayX, 2.023, 0.7);
    for (let i = -3; i <= 3; i++) {
      box(body, 0.012, 0.439, 0.014, liner, bayX + i * 0.104, 1.266, 0.137);
    }
  }

  function tracks(body, hatch) {
    for (const s of sides) {
      const y = s > 0 ? 2.108 : 0.978;
      box(body, 1.739, 0.042, 0.027, steel, -1.093, y, 0.903);
      box(body, 1.716, 0.03, 0.005, black, -1.093, y, 0.917);
      box(body, 1.742, 0.01, 0.111, silver, -1.093, y + s * 0.024, 0.948);
      box(body, 1.736, 0.012, 0.008, steel, -1.093, y + s * 0.025, 1.004);
      for (const stop of [-1.932, -0.257]) box(body, 0.034, 0.038, 0.084, edge, stop, y, 0.961);
      for (const x of [bayX - 0.315, bayX + 0.315]) {
        box(hatch, 0.041, 0.069, 0.016, steel, x, y - s * 0.036, 0.934);
        post(hatch, [x, y, 0.937], [x, y, 0.953], 0.019, steel, 0.019, 12);
        post(hatch, [x, y, 0.953], [x, y, 0.958], 0.009, silver, 0.008, 8);
      }
    }
  }

  function slidingDoor(body, hatch, center, w) {
    // The cold plug seats inside the gasket. Only the outer skin overlaps
    // the body. The carriage takes the skins and their artwork with it.
    function skin(width, height, depth, radius, fillet, mat, z) {
      slab(hatch, width, depth, height, radius, fillet, mat, bayX, bayY, z, 5).rotation.x = PI / 2;
    }
    skin(0.774, 0.978, 0.054, 0.049, 0.011, steel, 0.893);
    skin(0.896, 1.069, 0.014, 0.043, 0.004, steel, 0.916);
    skin(0.89, 1.063, 0.046, 0.041, 0.013, cream, 0.937);
    tracks(body, hatch);
    for (const [y, height, hue] of [[1.101, 0.038, teal], [1.146, 0.013, citrus], [2.037, 0.013, teal]]) {
      for (const side of sides) {
        const a = bayX + side * 0.427, b = center + side * 1.11;
        box(body, abs(b - a), height, 0.008, hue, (a + b) / 2, y, w);
      }
      box(hatch, 0.88, height, 0.007, hue, bayX, y, 0.96);
    }
    const artwork = new THREE.Group();
    fruit(artwork, 1, 0);
    artwork.scale.setScalar(0.61);
    artwork.position.set(-0.219, 0.613, 0.96);
    hatch.add(artwork);
    // Recessed vertical pull, two bright feet and a turn catch.
    const x = bayX + 0.369;
    softBox(hatch, 0.082, 0.324, 0.018, 0.006, paint(0x293537, alloy), x, 1.458, 0.966);
    for (const y of [1.364, 1.552]) {
      post(hatch, [x, y, 0.967], [x, y, 0.997], 0.023, silver, 0.012, 8);
    }
    post(hatch, [x, 1.36, 0.996], [x, 1.556, 0.996], 0.012, silver, 0.012, 8);
    post(hatch, [x, 1.323, 0.97], [x, 1.323, 0.979], 0.012, silver, 0.011, 10);
    box(hatch, 0.004, 0.014, 0.002, steel, x, 1.323, 0.979);
  }

  function slidingTray(tray) {
    // Nothing is raised above the non-slip contact plane. Both hands
    // can come in low under a parcel without snagging the tray sides.
    slab(tray, 0.554, 0.014, 0.357, 0.03, 0.004, silver, bayX, deck - 0.015, parcelZ, 4);
    slab(tray, 0.498, 0.008, 0.309, 0.022, 0.003, edge, bayX, deck - 0.004, parcelZ, 4);
    const lip = paint(0xfa6f1a, alloy);
    for (const side of sides) {
      const x = bayX + side * 0.303;
      box(tray, 0.067, 0.013, 0.633, steel, x, deck - 0.0115, 0.5315);
      box(tray, 0.063, 0.004, 0.628, silver, x, deck - 0.003, 0.5315);
      box(tray, 0.012, 0.001, 0.24, edge, x, deck - 0.0005, 0.661);
      for (const z of [0.517, 0.805]) {
        post(tray, [x, deck - 0.009, z], [x, deck, z], 0.01, steel, 0.009, 8);
      }
      box(tray, 0.082, 0.018, 0.018, silver, x, deck - 0.009, 0.848);
      post(tray, [x, deck - 0.009, 0.853], [x, deck - 0.009, 0.86], 0.006, steel, 0.005, 8);
    }
    box(tray, 0.555, 0.016, 0.022, steel, bayX, deck - 0.010, 0.841);
    box(tray, 0.269, 0.009, 0.009, lip, bayX, deck - 0.010, 0.852);
  }

  function cargo(body) {
    const w = 0.89, center = -0.84;
    const hatch = new THREE.Group(), tray = new THREE.Group();
    const shell = slab(body, 2.46, 1.354, w * 2, 0.11, 0.065, cream, center, 1.591, 0, 4);
    cutBay(body, shell, w);
    coldShelf(body);
    slidingDoor(body, hatch, center, w);
    slidingTray(tray);
    slab(body, 2.493, 0.074, 1.806, 0.11, 0.018, teal, center, 0.982, 0, 3);
    slab(body, 2.487, 0.046, 1.796, 0.11, 0.01, steel, center, 2.16, 0, 3);
    for (let i = -2; i <= 2; i++) {
      box(body, 2.163, 0.018, 0.042, cream, center, 2.271, 0.287 * i);
    }
    // The compact condenser fits above the cab and vents through the front.
    slab(body, 0.653, 0.299, 1.139, 0.134, 0.066, cream, 0.63, 2.089, 0, 4);
    softBox(body, 0.042, 0.18, 0.861, 0.02, edge, 0.943, 2.085, 0);
    for (let i = -2; i <= 2; i++) box(body, 0.021, 0.011, 0.843, steel, 0.964, 2.085 + i * 0.031, 0);
    for (const sign of sides) {
      for (let i = 0; i < 6; i++) {
        box(body, 0.149, 0.027, 0.015, edge, 0.598, 2.006 + i * 0.032, sign * 0.568);
      }
      if (sign < 0) {
        box(body, 2.243, 0.038, 0.009, teal, center, 1.101, -w);
        box(body, 2.236, 0.013, 0.009, citrus, center, 1.146, -w);
        box(body, 2.224, 0.013, 0.009, teal, center, 2.072, -w);
        fruit(body, sign, w);
      }
      const z = 0.383 * sign;
      box(body, 0.028, 1.118, 0.761, edge, -2.074, 1.589, z);
      softBox(body, 0.038, 1.079, 0.721, 0.018, cream, -2.078, 1.589, z);
      for (const y of [1.16, 1.972]) {
        box(body, 0.03, 0.049, 0.16, steel, -2.107, y, sign * 0.701);
        box(body, 0.027, 0.081, 0.062, steel, -2.119, y, sign * 0.189);
      }
      post(body, [-2.116, 1.067, sign * 0.189], [-2.116, 2.089, sign * 0.189], 0.015, silver, 0.015, 7);
      box(body, 0.033, 0.061, 0.192, edge, -2.124, 1.506, sign * 0.23);
      box(body, 0.019, 0.039, 0.128, ruby, -2.089, 2.168, sign * 0.662);
    }
    return { hatch, tray };
  }

  function build(spec) {
    const body = new THREE.Group();
    shell(body, spec);
    cabin(body, spec.refrigerated, spec.tint);
    doors(body, spec);
    fascia(body, spec);
    const bay = spec.refrigerated ? cargo(body) : null;
    return { ...rollingStock(body, spec), ...bay };
  }

  // All dimensions are in metres. Length, track, tyre and body widths here
  // are half dimensions. Place at road level with the nose pointing along +X.
  return {
    compact: () => build({ length: 1.78, width: 0.804, high: 0.88, tint: citrus.color,
      axles: [-1.171, 1.127], radius: 0.289, tyre: 0.084, track: 0.69, refrigerated: false }),
    van: indicators => build({ indicators, length: 2.05, width: 0.875, high: 0.975, tint: teal.color,
      axles: [-1.313, 1.374], radius: 0.327, tyre: 0.096, track: 0.75, refrigerated: true }),
  };
}
