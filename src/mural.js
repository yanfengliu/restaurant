// Original wall paintings, lime plaster and shop lettering. The dining room
// mural is one continuous drawing apportioned over adjoining bays by UV.
const pi = Math.PI;

function path(ctx, fill, points) {
  ctx.fillStyle = fill;
  ctx.fill(new Path2D(points));
}

function stroke(ctx, color, width, points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(new Path2D(points));
}

function ellipse(ctx, color, x, y, rx, ry = rx, theta = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, theta, 0, 2 * pi);
  ctx.fillStyle = color;
  ctx.fill();
}

function plaster(ctx, rand, strength) {
  const { width, height } = ctx.canvas;
  for (let i = 0; i < width * height * 0.027; i++) {
    const size = 0.8 + rand() * 1.9;
    ctx.fillStyle = rand() < 0.5 ? 'rgba(92,61,22,0.097)' : 'rgba(255,248,214,0.19)';
    ctx.fillRect(rand() * width, rand() * height, size, 0.36 * size);
  }
  const image = ctx.getImageData(0, 0, width, height);
  for (let i = 0; i < image.data.length; i += 4) {
    const d = (rand() - 0.5) * strength;
    for (let c = 0; c < 3; c++) image.data[i + c] += d;
  }
  ctx.putImageData(image, 0, 0);
}

export function limewash(ctx, rand) {
  const { width, height } = ctx.canvas;
  const sheen = ctx.createLinearGradient(0, 0, 0, height);
  for (const [at, color] of [[0, '#ba8762'], [0.048, '#dbb586'], [0.145, '#f4d6ad'],
    [0.57, '#f5dcb2'], [0.90, '#ebcba5'], [1, '#c99c77']]) sheen.addColorStop(at, color);
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 1040; i++) {
    ellipse(ctx, i % 2 ? '#fff4ce0b' : '#a8744109',
      rand() * width, rand() * height, 18 + rand() * 29, 8 + rand() * 19, rand() * pi);
  }
  plaster(ctx, rand, 14);
}

function frond(ctx, x, y, theta, len, width, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(theta);
  ctx.scale(len, width);
  path(ctx, color, 'M0,0 Q.4,-1.38 1,-.19 Q.35,.98 0,0');
  stroke(ctx, '#f5d597aa', 0.014, 'M0,0 Q.54,-.33 .85,-.15');
  ctx.restore();
}

function lemon(ctx, x, y, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  path(ctx, '#f8ae1f', 'M-47,0 Q-46,-9 -40,-8 C-23,-45 29,-41 43,-7 Q56,0 43,7 C24,41 -25,39 -40,9 Q-47,8 -47,0');
  path(ctx, '#ffdb46', 'M-41,-2 C-22,-46 29,-33 43,-2 Q0,16 -41,-2');
  ellipse(ctx, '#fff1a6', -13, -16, 11, 3.5, -0.24);
  ctx.restore();
}

export function mural(ctx, rand) {
  const sand = '#ffe6b5', sea = '#105788', navy = '#113c50';
  ctx.fillStyle = '#f8d498';
  ctx.fillRect(0, 0, 1024, 512);
  ellipse(ctx, '#ef6038', 610, 227, 169);
  path(ctx, '#e8905b', 'M1024,74 Q885,99 814,209 T644,274 L720,342 H1024Z');
  path(ctx, '#c05040', 'M0,121 Q146,111 285,259 Q339,295 441,295 V406 H0Z');
  path(ctx, '#167c88', 'M0,330 C247,352 315,240 501,250 C704,275 797,346 1024,249 V512 H0Z');
  path(ctx, sea, 'M0,328 C251,293 390,455 648,352 Q882,299 1024,344 V512 H0Z');
  path(ctx, '#f1af47', 'M0,342 Q111,304 302,378 T612,411 Q235,488 0,342');
  path(ctx, '#19978e', 'M321,514 Q609,398 776,446 Q923,483 1024,333 V514Z');
  // Two sails sit on different water lines.
  for (const [x, y, s] of [[479, 328, 1], [708, 305, 0.49]]) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    path(ctx, sand, 'M-81,-11 L-10,-148 L-10,-18 Z');
    path(ctx, '#fff4d3', 'M-3,-131 Q44,-96 65,-19 L-3,-24Z');
    path(ctx, navy, 'M-98,-6 Q-27,4 81,-8 L61,11 H-62Z');
    path(ctx, '#ec4940', 'M-4,-160 L-49,-149 L-4,-142Z');
    stroke(ctx, '#fff4d3', 3, 'M-6,-162 V-2');
    ctx.restore();
  }
  for (const [x, y, s] of [[344, 84, 0.75], [392, 129, 0.59], [736, 58, 0.51]]) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    path(ctx, navy, 'M-64,-19 Q-23,-19 -6,0 Q16,-26 59,-27 Q8,-14 1,13 L-9,14 Q-24,-8 -64,-19');
    ctx.restore();
  }
  const ink = [navy, '#0d635e', '#4a8770', '#225d50'];
  for (let i = 0; i < 37; i++) {
    const x = rand() * 860 + 68, y = 312 + rand() * 189;
    if (x > 360 && x < 570 && y < 343) continue;
    ctx.fillStyle = i % 3 ? '#fceac77e' : '#90c7bf';
    ctx.fillRect(x, y, 7 + rand() * 51, 2 + rand() * 2);
  }
  // Each branch anchors outside the canvas so a seam never cuts a stalk.
  stroke(ctx, '#553f2d', 12, 'M-22,491 Q38,207 248,-20 M77,227 Q202,210 289,119 M1010,535 Q1003,254 854,64');
  for (let i = 0; i < 16; i++) {
    const a = i * 0.064, x = 185 * a * a + 90 * a, y = 445 - 482 * a;
    frond(ctx, x, y, i % 2 ? -0.17 : -2.17, 89 + rand() * 74, 41 + rand() * 65, ink[i % ink.length]);
  }
  for (let i = 0; i < 13; i++) {
    const a = i / 12;
    frond(ctx, 1011 - 137 * a * a, 489 - 397 * a, i % 2 ? -1.21 : -2.9,
      114 + rand() * 90, 56 + rand() * 58, ink[(i + 1) % 4]);
  }
  for (const [x, y, a] of [[180, 236, 0.73], [235, 268, 1.17], [295, 128, 1.82],
    [874, 205, 1.2], [921, 227, 1.47], [930, 407, 1.9]]) lemon(ctx, x, y, a);
  plaster(ctx, rand, 15);
}

export function portico(ctx, rand) {
  ctx.fillStyle = '#0d3a39';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.strokeStyle = '#e8ac52';
  ctx.lineWidth = 3;
  ctx.strokeRect(9, 9, 1006, 238);
  for (let i = -6; i <= 6; i++) {
    const theta = (i / 6) * 1.4;
    const point = r => [512 + r * Math.sin(theta), 101 - r * Math.cos(theta)];
    ctx.beginPath(); ctx.moveTo(...point(41)); ctx.lineTo(...point(i % 2 ? 66 : 77)); ctx.stroke();
  }
  ellipse(ctx, '#ffc560', 512, 102, 30);
  ctx.fillStyle = '#0d3a39'; ctx.fillRect(462, 102, 100, 34);
  for (const x of [65, 612]) for (const y of [88, 100]) ctx.fillRect(x, y, 347, 3);
  ctx.fillStyle = '#ffe3a3';
  ctx.fillRect(62, 98, 900, 3);
  ctx.textAlign = 'center';
  ctx.font = 'bold 98px Georgia, serif';
  ctx.letterSpacing = '6px';
  ctx.fillText('CORNER TABLE', 517, 211, 926);
  plaster(ctx, rand, 9);
}

export function dial(ctx) {
  ctx.fillStyle = '#fff1d0';
  ctx.fillRect(0, 0, 256, 256);
  ctx.translate(128, 128);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#173333';
  ctx.font = 'bold 27px Georgia, serif';
  for (let i = 1; i <= 60; i++) {
    const a = i * pi / 30;
    ctx.save(); ctx.rotate(a);
    ctx.fillRect(-1.3, -126, 2.6, i % 5 ? 7 : 12);
    ctx.restore();
    if (i % 5 === 0) ctx.fillText(String(i / 5), Math.sin(a) * 93, -Math.cos(a) * 93);
  }
}
