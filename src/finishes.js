
// Small original repeatable surface studies. No image downloads or use of
// the restaurant's simulation random stream.
export function brush(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function swatch(size, draw, height = size, readPixels = false) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: readPixels });
  ctx.save();
  draw(ctx, brush(775));
  ctx.restore();
  return canvas;
}

function rect(ctx, color, x, y, w, h, radius = 0) {
  ctx.fillStyle = color;
  if (radius === 0) ctx.fillRect(x, y, w, h);
  else {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
  }
}

function grain(ctx, rand, length, width, count) {
  for (let i = 0; i < count; i++) {
    const x = rand() * length, y = rand() * (width - 6) + 3;
    const span = Math.min(0.055 + rand() * 0.45, 1 - x / length) * length;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(110,42,18,.15)' : 'rgba(255,241,172,.22)';
    ctx.lineWidth = 0.45 + rand() * 0.95;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + span * 0.5, y + rand() * 4 - 2, x + span, y);
    ctx.stroke();
  }
}

export function parquet(ctx, rand) {
  const shades = ['#e2ab78', '#dc9c6c', '#dd9f6c', '#edb782', '#d69b69', '#e7b17b', '#e6ab77'];
  rect(ctx, '#a56a48', 0, 0, 1024, 1024);
  // The two orientations occupy complementary halves of each diagonal.
  for (let x = 0; x < 16; x++) for (let y = 0; y < 16; y++) {
    if ((x + y) % 4) continue;
    const vertical = (x + y) % 8 !== 0;
    const plank = swatch(256, board => {
      rect(board, shades[Math.floor(rand() * shades.length)], 0, 0, 255, 63, 2);
      rect(board, '#ffe0a05c', 2, 1, 251, 1.5);
      rect(board, '#8540252c', 1, 61, 254, 2);
      grain(board, rand, 254, 64, 40);
    }, 64);
    for (const repeat of [0, -1024]) {
      ctx.save();
      if (vertical) { ctx.translate((x + 1) * 64, y * 64 + repeat); ctx.rotate(Math.PI / 2); }
      else ctx.translate(x * 64 + repeat, y * 64);
      ctx.drawImage(plank, 0, 0);
      ctx.restore();
    }
  }
}

export function oak(ctx, rand) {
  rect(ctx, '#b87844', 0, 0, 512, 512);
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.translate(0, i * 102.4);
    rect(ctx, ['#c68b54', '#d9995a', '#d2965b', '#ce8b4d', '#db9f61'][i], 0, 0, 512, 101);
    grain(ctx, rand, 512, 102, 140);
    ctx.restore();
  }
}

export function porcelain(ctx, rand) {
  rect(ctx, '#acb3a4', 0, 0, 512, 512);
  for (let x = 0; x < 512; x += 128) for (let y = 0; y < 512; y += 128) {
    const shade = ['#e9e1c8', '#f2ebd4', '#eee7d1', '#ece5ce'][Math.floor(rand() * 4)];
    rect(ctx, shade, x + 1.5, y + 1.5, 125, 125, 6);
    rect(ctx, '#fff8dc', x + 10, y + 2.5, 108, 2);
    rect(ctx, '#d9d5bf', x + 10, y + 123, 108, 2);
  }
  for (let x = 0; x <= 512; x += 128) for (let y = 0; y <= 512; y += 128) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    rect(ctx, '#4c7773', -14, -14, 28, 28, 2);
    rect(ctx, '#95bcb0', -5, -5, 10, 10);
    ctx.restore();
  }
}

export function masonry(ctx, rand) {
  rect(ctx, '#d99b79', 0, 0, 512, 1024);
  for (let row = 0; row < 16; row++) for (let col = 0; col < 3; col++) {
    const color = ['#c16f53', '#c27254', '#b96049', '#c3795d', '#c87653', '#b8634c'][Math.floor(rand() * 6)];
    for (const wrap of [0, -512]) {
      const x = (col + (row % 2) * 0.5) * 512 / 3 + wrap, y = row * 64;
      rect(ctx, color, x + 2, y + 2, 167, 60, 4);
      rect(ctx, 'rgba(255,213,150,.33)', x + 6, y + 2, 158, 3, 1);
      rect(ctx, 'rgba(96,48,23,.23)', x + 7, y + 58, 157, 4, 1);
    }
  }
  for (let i = 0; i < 6300; i++) {
    rect(ctx, i % 3 ? '#ffdeae13' : '#8b40201a', rand() * 512, rand() * 1024, rand() * 8, 1 + rand() * 3);
  }
}

export function lawn(ctx, rand) {
  rect(ctx, '#688d52', 0, 0, 512, 512);
  // Mown grass has finer value variation than a uniformly cloudy field.
  // Cross the texture seams with each patch, then draw the tips in batches.
  for (let i = 0; i < 184; i++) {
    const x = 512 * rand(), y = 512 * rand(), r = 11 + rand() * 58;
    for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
      if (x + dx + r < 0 || x + dx - r > 512 || y + dy + r < 0 || y + dy - r > 512) continue;
      const color = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      const hue = i % 3 ? '#b1bd56' : '#346f46';
      color.addColorStop(0, hue + '33');
      color.addColorStop(1, hue + '00');
      rect(ctx, color, x + dx - r, y + dy - r, 2 * r, 2 * r);
    }
  }
  for (const color of ['#143d2161', '#39673296', '#95b145c9', '#dbd36384', '#acd36295']) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.36;
    ctx.beginPath();
    for (let i = 0; i < 7100; i++) {
      const x = rand() * 512, y = rand() * 512;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rand() - 0.46) * 3, y - 0.6 - 2.4 * rand());
    }
    ctx.stroke();
  }
  for (let i = 0; i < 174; i++) {
    const x = rand() * 512, y = rand() * 512;
    rect(ctx, i % 4 ? '#f2dc89b3' : '#fffbe6bd', x, y, 1.4, 1.6);
  }
}

// A floor-space occlusion field for indirect light. Overlapping translucent
// bands approximate a penumbra without screen-space blur or a frame-history pass.
export function contactField(canvas, objects, models) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / 24, 0, 0, canvas.height / 24, 0, 0);
  rect(ctx, 'white', 0, 0, 24, 24);
  function shade(x, z, w, h, density, falloff) {
    for (let i = 8; i >= 1; i--) {
      const r = i / 8 * falloff;
      ctx.globalAlpha = density * (10 - i) / 40;
      rect(ctx, 'black', x - w / 2 - r, z - h / 2 - r, w + r * 2, h + r * 2, r + 0.03);
    }
  }
  for (const object of objects) {
    ctx.save();
    ctx.translate(object.x + 0.5, object.z + 0.5);
    ctx.rotate(-(models?.get(object.id)?.rotation.y ?? object.rotation * Math.PI / 180));
    switch (object.type) {
      case 'wall': case 'window': shade(0, 0, 0.99, 0.16, 1.5, 0.67); break;
      case 'table':
        shade(0, 0, 0.58, 0.58, 0.54, 0.47);
        shade(0, 0, 0.32, 0.32, 1.85, 0.18);
        break;
      // Sliding pieces use a live contact footprint under each leg.
      case 'chair': break;
      case 'plant': case 'lamp': case 'toilet': case 'bin':
        shade(0, 0, 0.32, 0.32, 2.2, 0.43); break;
      case 'clock': case 'painting': case 'cuttingboard': case 'fryer': case 'door': break;
      default: shade(0, 0, 0.83, 0.8, 1.8, 0.39);
    }
    ctx.restore();
  }
}
