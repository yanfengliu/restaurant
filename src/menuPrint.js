import { RECIPES } from './catalog.js';

// One sheet, printed on both faces. The same two page instances and
// texture serve every seat, including the card in a reader's hands.
const width = 864, height = 632;
const paper = '#fff3ce', ink = '#073f39', orange = '#c23f22', gold = '#ffbb37';

function fruit(c, x, y, size, shade, angle) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(size, size);
  c.fillStyle = shade;
  c.beginPath();
  c.moveTo(0, 16);
  c.bezierCurveTo(-8, -5, -13, -21, -37, -28);
  c.bezierCurveTo(-32, -6, -22, -2, -9, -1);
  c.bezierCurveTo(-26, -29, -20, -36, -14, -51);
  c.bezierCurveTo(2, -41, -3, -15, -6, -6);
  c.bezierCurveTo(13, -35, 32, -31, 43, -30);
  c.bezierCurveTo(26, -10, 20, -6, 2, -7);
  c.fill();
  c.fillStyle = gold;
  c.beginPath();
  c.ellipse(9, 18, 33, 25, -0.53, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = paper;
  c.lineWidth = 3;
  c.beginPath();
  c.arc(11, 14, 19, -2.5, -1.2);
  c.stroke();
  c.restore();
}

function frame(c, bg, rule) {
  c.fillStyle = bg; c.fillRect(0, 0, width, height);
  c.strokeStyle = rule;
  for (const inset of [17, 28]) {
    c.lineWidth = inset === 17 ? 5 : 1.5;
    c.beginPath();
    c.roundRect(inset, inset, width - inset * 2, height - inset * 2, 21);
    c.stroke();
  }
}

function drawSheet(c, menu) {
  const label = (text, x, y, size, color, face, max = width) => {
    c.fillStyle = color;
    c.font = 'bold ' + size + 'px ' + face;
    c.fillText(text, x, y, max);
  };
  c.save();
  frame(c, paper, orange);
  c.textAlign = 'center';
  label('Corner Table', width / 2, 111, 76, ink, 'Georgia, serif');
  fruit(c, 118, 87, 0.84, ink, -0.48);
  fruit(c, 732, 83, 0.84, ink, 0.7);
  c.fillStyle = ink;
  c.fillRect(58, 139, 748, 4);
  c.fillRect(58, height - 78, 748, 3);
  label('F R O M   O U R   K I T C H E N', width / 2, height - 39, 22, orange, 'Arial, sans-serif');

  const columns = menu.length > 4 ? 2 : 1;
  const rows = Math.ceil(menu.length / columns);
  const step = Math.min(114, 388 / Math.max(rows, 1));
  if (!rows) label('Between services', width / 2, height * 0.58, 48, ink, 'Georgia, serif');
  for (const [i, entry] of menu.entries()) {
    const dish = RECIPES.find(item => item.id === entry.recipeId);
    const x = columns === 1 ? 95 : 57 + 396 * Math.floor(i / rows);
    const y = 351 + step * (i % rows - (rows - 1) / 2);
    c.textAlign = 'left';
    label(dish.name, x, y + 5, columns === 1 ? 57 : 38, ink, 'Georgia, serif', columns === 1 ? 532 : 260);
    const ingredients = Object.keys(dish.ingredients).join('   ·   ');
    label(ingredients, x + 2, y + 39, columns === 1 ? 25 : 19, '#85592b', 'Arial, sans-serif', 270);
    c.textAlign = 'right';
    label('$' + entry.price, x + (columns === 1 ? 675 : 349), y + 6, columns === 1 ? 52 : 36, orange, 'Arial, sans-serif', columns === 1 ? 139 : 81);
  }
  c.translate(0, height);
  frame(c, ink, '#f6bf63');
  c.textAlign = 'center';
  for (const x of [216, 648]) {
    fruit(c, x - 14, 198, 2.3, '#78bd82', -0.29);
    label('Corner', x, 408, 91, paper, 'Georgia, serif');
    label('Table', x, 496, 91, paper, 'Georgia, serif');
    c.fillStyle = gold; c.fillRect(x - 54, 544, 108, 5);
  }
  c.restore();
}

export function menuStock(painted) {
  const material = painted('menu-stock', width, ctx => drawSheet(ctx, []),
    { roughness: 0.69 }, height * 2);
  let key = '';
  return {
    material,
    update(entries) {
      const id = entries.map(entry => entry.recipeId + '/' + entry.price).join(' ');
      if (key === id) return false;
      key = id;
      const texture = material.map;
      if (texture) {
        drawSheet(texture.image.getContext('2d'), entries);
        texture.needsUpdate = true;
      }
      return true;
    },
  };
}
