/* San nền đường ô tô (file lá, nạp qua groundsites.js trước khi tính lưới địa hình): nền đào có rãnh thoát nước + mái taluy,
 * nền đắp mái 1:1.7, kè ven biển (mái dốc đứng, tường đá do roads.js dựng phủ lên), mặt nút giao / bãi đỗ.
 * Mặt đất dưới mặt nhựa hạ 0.12 m (lớp nhựa + móng do roads.js dựng nằm trên). Cầu cạn / cầu: không đụng địa hình. */
import { GROUND_MODS } from './groundmods.js';
import { PADS, PARKS, WAYS, XS, padDist, padsNear, roadQ } from './roadnet.js';

const P = XS.paved,
  D = XS.paved + 0.2 + XS.ditch,
  REACH = 25;
/** mặt đất sau san nền tại khoảng cách a (m) tới tim (đã trừ nửa bề rộng nút nếu là nút), cao độ thiết kế y */
export function roadProfile(h, a, y, kind) {
  if (a > REACH) return h;
  // đào: mặt nhựa -> rãnh -> mái taluy 1:0.8
  const cut = a <= P + 0.2 ? y - 0.12 : a <= D ? (kind == 'g' ? y - 0.55 : y - 0.12) : (kind == 'g' ? y - 0.55 : y - 0.12) + (a - D) * 1.25;
  // đắp: mặt nhựa -> lề đất 0.6 m -> mái 1:1.7 (kè: mái gần đứng, tường đá phủ)
  const fill = a <= P + 0.6 ? y - 0.12 : y - 0.12 - (a - P - 0.6) * (kind == 'k' ? 3.2 : 0.6);
  if (h < fill) return fill;
  if (h > cut) return cut;
  return h;
}
function modFor(isle) {
  return (x, z, h) => {
    const q = roadQ(x, z);
    if (q && (q.k == 'g' || q.k == 'k') && q.w.isleAt(x) == isle) h = roadProfile(h, q.d, q.y, q.k);
    const pads = padsNear(x, z);
    if (pads)
      for (const p of pads) {
        if (p.isle != isle) continue;
        h = roadProfile(h, Math.max(0, padDist(p, x, z)) + P, p.y, p.kind); // mép nút = mép mặt nhựa
      }
    return h;
  };
}
// khung bao từng đảo
const boxes = {};
const grow = (isle, x, z, r) => {
  const b = (boxes[isle] ||= { x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 });
  b.x0 = Math.min(b.x0, x - r);
  b.x1 = Math.max(b.x1, x + r);
  b.z0 = Math.min(b.z0, z - r);
  b.z1 = Math.max(b.z1, z + r);
};
for (const w of WAYS) for (const p of w.P) if (p.k == 'g' || p.k == 'k') grow(w.isleAt(p.x), p.x, p.z, REACH + 2);
for (const p of [...PADS, ...PARKS]) grow(p.isle, p.x, p.z, (p.r || Math.hypot(p.hl, p.hw)) + REACH + 2);
for (const [isle, b] of Object.entries(boxes)) GROUND_MODS.push({ id: 'road-' + isle, isle, ...b, fn: modFor(isle) });
