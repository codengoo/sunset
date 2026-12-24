/* Chừa mặt đường ô tô đã dựng cho các lớp rải (hoa / cỏ / bụi):
 *  roadSurf(x, z, y, pad) = true nếu (x, z) nằm trên mặt nhựa + lề bộ hành + bó vỉa + hộ lan của tuyến (roadnet),
 *  trên nút giao / bãi đỗ, cộng biên pad (mặc định 0.5 m). Nếu có y (cao độ vật rải) thì bỏ qua khi lệch cao
 *  độ mặt đường > 3.5 m (vật rải dưới gầm cầu ô tô / trên nền ray cao hơn hẳn đường).
 *  Dùng cả cho kiểm tra tự động (__sx.flowersOnRoad). */
import { XS, padDist, padsNear, roadQ, xsOf } from './roadnet.js';

const GUARD = 0.55, // hộ lan / gờ / bó vỉa ngoài mép mặt nhựa (roads.js: E + 0.55)
  DY = 3.5;

export function roadSurf(x, z, y = null, pad = 0.5) {
  const a = padsNear(x, z);
  if (a)
    for (const p of a) {
      if (padDist(p, x, z) >= GUARD + pad) continue;
      if (y == null || Math.abs(y - p.y) < DY) return true;
    }
  const q = roadQ(x, z);
  if (!q || q.d > XS.deckHW + GUARD + pad + 2) return false;
  const X = xsOf(q.w, q.k),
    e = q.l > 0 ? X.pl + X.wl : X.pr + X.wr;
  if (q.d >= e + GUARD + pad) return false;
  return y == null || Math.abs(y - q.y) < DY;
}

/** đếm điểm thuộc mặt đường trong danh sách [x, y, z] (kiểm tra tự động) */
export function countOnRoad(pts, pad = 0.5) {
  let n = 0;
  const bad = [];
  for (const [x, y, z] of pts)
    if (roadSurf(x, z, y, pad)) {
      n++;
      if (bad.length < 20) bad.push([+x.toFixed(1), +y.toFixed(2), +z.toFixed(1)]);
    }
  return { n, bad };
}
