// One original atlas for shop windows, signs, shutters and stone. The same
// material covers the ironwork and fabric so an entire row is one draw.
const signs = [
  ['Flor del Vent', 'FLORS   I   PLANTES', '#29594e'],
  ['Pa de Mar', 'FORN   •   1931', '#923e28'],
  ['Llibres Duna', 'LLIBRERIA', '#1e4455'],
  ['Rosella', 'GELATS', '#a2414b'],
  ['Les Voltes', 'QUEVIURES', '#29504a'],
  ['Citrina', 'TALLER   DE   CERÀMICA', '#28546a'],
  ['La Vela', 'FRUITES   I   VERDURES', '#a94732'],
  ['Doble Nou', 'CAFÈ   •   TE', '#285a4f'],
  ['Mestral', 'VINS   I   CAVES', '#66353d'],
  ['Xaloc', 'FOTOGRAFIA', '#243b41'],
  ['Caliu', 'XOCOLATERIA', '#843121'],
  ['Línia Clara', 'ESTUDI   GRÀFIC', '#283e55'],
];
export const shopCount = signs.length;

export function shopAtlas(ctx, random) {
  function rect(color, ...args) { ctx.fillStyle = color; ctx.fillRect(...args); }
  function disc(color, x, y, r) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  function wash(x, y, w, h, ...colors) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    rect(g, x, y, w, h);
  }
  rect('#fff', 0, 0, 2048, 1024);
  function display(index) {
    rect('#253339', 0, 0, 256, 256);
    wash(5, 5, 246, 246, '#15252d', '#745847', '#573929');
    const stock = ['#f3c866', '#c96947', '#80a692', '#ffac50', '#e2ceb5', '#df7d57', '#d7e6d8', '#668757'];
    const tone = () => stock[Math.floor(random() * stock.length)];
    for (let i = 0; i < 4; i++) {
      const x = 5 + i * 63;
      rect('#342417', x, 38, 4, 191);
      for (let j = 0; j < 4; j++) {
        const y = 122 + j * 26;
        rect('#392d24', x, y, 63, 4);
        rect('#b4815a', x, y, 63, 1);
        for (let k = 0; k < 7; k++) {
          const h = 5 + 15 * random();
          rect(tone(), x + k * 7 + 7, y - h, 5, h);
        }
      }
    }
    rect('#291f18a8', 5, 42, 246, 204);
    for (let x = 41; x <= 216; x += 87) {
      const bulb = ctx.createRadialGradient(x, 74, 0, x, 74, 57);
      bulb.addColorStop(0, '#ffae4f9c'); bulb.addColorStop(1, '#ffd66500');
      rect(bulb, x - 57, 15, 114, 114);
      rect('#241e1b', x - 1, 16, 2, 52);
      disc('#ffe190', x, 70, 7);
      disc('#fffad2', x, 71, 4);
    }
    if (index !== 7) {
      for (const y of [185, 227]) {
        rect('#3c3027', 10, y, 236, 10);
        rect('#c08d5e', 10, y, 236, 4);
        for (let x = 20; x < 230; x += index % 3 === 1 ? 13 : 31) {
          const color = tone();
          if (index % 3 === 0) {
            rect('#d88b56', x, y - 22, 21, 22);
            const size = 13 + random() * 27;
            for (let k = 0; k < 8; k++) {
              const px = x - 4 + random() * 28, py = y - 24 - random() * size;
              disc(k % 2 ? '#365c32' : '#748744', px, py, 9);
              if (k > 4) disc(color, px, py, 5);
            }
          } else if (index % 3 === 1) {
            const h = 19 + random() * 18;
            rect(color, x, y - h, 11, h);
            rect('#fff7c9', x + 2, y - h + 4, 7, 3);
          } else {
            disc(color, x + 8, y - 10, 12);
            rect(color, x + 3, y - 26, 10, 21);
            rect('#fff6d499', x, y - 17, 4, 9);
          }
        }
      }
    }
    // Muted reflections behind the stone jambs. Vary both the skyline and
    // upper tint with the individual light, preserving the display below.
    wash(6, 7, 244, 238, '#97d2ef99', '#36799442', '#76aaa925');
    for (let x = 7; x < 247; x += 41) {
      const y = 47 + random() * 87;
      rect('#253d4d55', x, y, 41, 232 - y);
      rect('#ddefe744', x + 6, y + 13, 9, 22);
      rect('#ddefe744', x + 21, y + 13, 9, 22);
    }
    if (index === 7) {
      rect('#24373b', 8, 49, 237, 14);
      rect('#2f403b', 119, 50, 18, 200);
      rect('#e4c98a', 98, 158, 55, 5);
      rect('#26312f', 7, 225, 242, 23);
    }
    rect('#1d3334', 4, 36, 248, 6);
    for (const x of [65, 188]) {
      rect('#24312b', x, 0, 5, 249);
      rect('#b2a887', x, 42, 1, 204);
    }
    wash(4, 4, 248, 48, '#181920be', '#17192000');
  }

  function window(index) {
    const shutter = ['#354c40', '#694c39', '#585849', '#4f7267'][index % 4];
    rect('#282824', 0, 0, 256, 256);
    wash(18, 12, 220, 232, '#39545b', '#232d2f', '#795845');
    const curtains = index === 1 || index === 5 || index === 7;
    for (const x of [25, 137]) {
      const tint = index % 3 === 0 ? '#fde3aa77' : '#92c3d152';
      rect(tint, x + 3, 42, 72, 136);
      if (curtains) for (let i = 0; i < 7; i++) {
        rect(i % 2 ? '#efdcc293' : '#fdf3dec0', x + i * 13, 15, 14, 222);
      }
      for (let j = 0; j < 3; j++) {
        const y = 15 + j * 76;
        rect('#24302a', x, y, 94, 7);
        rect('#9b9177', x, y, 94, 2);
      }
    }
    for (const x of [16, 120, 226]) {
      rect(shutter, x, 12, 14, 232);
      rect('#aea684', x, 12, 3, 230);
    }
    const h = [224, 28, 104, 238, 63, 0, 160, 84][index];
    if (h) {
      rect(shutter, 10, 6, 236, h);
      for (let y = 11; y < h; y += 7) {
        rect('#f4edbc52', 14, y, 229, 2);
        rect('#120b0ca3', 14, y + 5, 229, 2);
      }
      rect('#211d1c', 9, h + 1, 238, 4);
    }
    wash(6, 5, 244, 67, '#121421a3', '#17192000');
    rect('#11161855', 8, 8, 19, 239);
  }

  for (let i = 0; i < 8; i++) {
    ctx.save(); ctx.translate(i * 256, 0);
    ctx.beginPath(); ctx.rect(0, 0, 256, 512); ctx.clip();
    display(i); ctx.translate(0, 256); window(i);
    ctx.restore();
  }
  signs.forEach(([name, small, color], i) => {
    ctx.save(); ctx.translate(i % 4 * 512, 512 + Math.floor(i / 4) * 80);
    rect(color, 0, 0, 512, 80);
    rect('#eac795', 14, 7, 484, 1.5); rect('#eac795', 14, 71, 484, 1.5);
    ctx.fillStyle = '#fff0c0'; ctx.textAlign = 'center';
    ctx.font = 'bold 43px Georgia, serif'; ctx.fillText(name, 256, 49, 427);
    ctx.font = 'bold 14px Arial, sans-serif'; ctx.fillText(small, 256, 66, 424);
    for (const x of [41, 471]) {
      disc('#eaba68', x, 40, 4.5);
      for (const s of [-1, 1]) disc('#eaba68', x + 11 * s, 40, 2);
    }
    ctx.restore();
  });
  // Fine sand and dressed stone. Leave white for the untextured trim.
  for (let i = 0; i < 14500; i++) {
    const x = 768 * random(), y = 768 + 256 * random(), r = i % 8 ? 1.5 : 8;
    rect(i % 8 ? '#75482a30' : '#7953380a', x, y, r, r * random());
  }
  for (let i = 0; i < 6; i++) {
    const y = 768 + 256 / 6 * i;
    rect('#44322768', 256, y, 512, 2);
    for (let x = 256 + i % 2 * 56; x < 760; x += 112) rect('#45362547', x, y, 2, 43);
  }
  // Hand-painted botanical frieze.
  rect('#e4a465', 768, 768, 512, 256);
  for (let i = 0; i < 8; i++) {
    const x = 800 + i * 64, y = i % 2 ? 151 : 98;
    ctx.lineWidth = 8; ctx.strokeStyle = '#fff4ce';
    ctx.beginPath(); ctx.ellipse(x, 896, 21, 79, 0, 0, 2 * Math.PI); ctx.stroke();
    disc('#5d6a4a', x, 768 + y, 14); disc('#fde1a3', x, 768 + y, 7);
  }
}
