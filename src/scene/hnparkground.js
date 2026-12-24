/* San nền bãi đỗ Hòn Ngọc (file lá, nạp qua groundsites.js sau roadground.js): vỉa hè phía đảo của đường vào bãi (nền phẳng tới
 * mép hè + 0.6 m rồi mái thoải), dốc lát từ cổng đi bộ phía nam bãi xuống lối đá ven bờ (≤ ~1:7, hai bên vuốt về địa hình). */
import { GROUND_MODS } from './groundmods.js';
import { WAY, roadQ } from './roadnet.js';
import { RAMPS } from './hnparksite.js';

const W = WAY.hnPark,
  EDGE = 4.25 + 2.0; // mép ngoài vỉa hè
const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

function fn(x, z, h) {
  // vỉa hè trái đường vào: phẳng tới EDGE + 0.6, rồi mái 1:1.5 (đắp) / 1:0.8 (đào) về địa hình
  const q = roadQ(x, z);
  if (q && q.w === W && q.l > 0 && q.d < EDGE + 12) {
    const a = q.d - EDGE - 0.6,
      top = q.y - 0.12;
    if (a <= 0) h = top;
    else {
      const fill = top - a / 1.5,
        cut = top + a * 1.25;
      if (h < fill) h = fill;
      else if (h > cut) h = cut;
    }
  }
  // dốc đi bộ (cổng bãi, vạch đi bộ đầu cầu): dải rộng 2 × (hw + 0.4) từ mép hè xuống, vuốt hai bên 2.2 m, cuối 2.5 m
  for (const R of RAMPS) {
    const dx = x - R.x,
      dz = z - R.z,
      t0 = dx * R.dx + dz * R.dz,
      da = Math.abs(-dx * R.dz + dz * R.dx) - R.hw - 0.4;
    if (t0 < -0.7 || t0 > R.L + 2.5 || da > 2.2) continue;
    const t = Math.min(1, Math.max(0, t0 / R.L));
    const target = R.y0 + (h - R.y0) * sm(t),
      w = (1 - sm(da / 2.2)) * (1 - sm((t0 - R.L) / 2.5));
    h += (target - h) * w;
  }
  return h;
}
// khung bao: đường vào + bãi + dốc cổng
let x0 = 1e9,
  z0 = 1e9,
  x1 = -1e9,
  z1 = -1e9;
const grow = (x, z, r) => ((x0 = Math.min(x0, x - r)), (x1 = Math.max(x1, x + r)), (z0 = Math.min(z0, z - r)), (z1 = Math.max(z1, z + r)));
for (const p of W.P) grow(p.x, p.z, EDGE + 14);
for (const R of RAMPS) (grow(R.x, R.z, R.hw + 4), grow(R.x + R.dx * (R.L + 3), R.z + R.dz * (R.L + 3), R.hw + 4));
GROUND_MODS.push({ id: 'hnpark', isle: 'sw', x0, z0, x1, z1, fn });
