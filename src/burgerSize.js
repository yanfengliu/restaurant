// Apply the same bakery dimensions to the three worktop pieces, the whole
// sandwich and each cut portion. Space is in metres, before the 0.9 serving
// scale. Leave the contact plane on the porcelain at 12 mm in model space.
const base = 0.012;
export const bunWidth = 0.74;
function height(y) {
  const heel = Math.min(y, 0.043) - base;
  const filling = Math.max(0, Math.min(y, 0.101) - 0.043);
  const crown = Math.max(0, y - 0.101);
  return base + heel * 0.68 + filling * 0.72 + crown * 0.48;
}

export function sizeBurger(model) {
  const p = model.positions;
  for (let i = 0; i < p.length; i += 3) {
    p[i] *= bunWidth;
    p[i + 1] = height(p[i + 1]);
    p[i + 2] *= bunWidth;
  }
}

export const pattyBottom = height(0.046) * 0.9;
export const pattyThickness = height(0.0816) * 0.9 - pattyBottom;
export const crownTop = height(0.164) * 0.9;
