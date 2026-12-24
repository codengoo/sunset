/* Lối ra bờ suối từ hầm chính — chỉ hình học (không dựng mesh, không phụ thuộc terrain.js):
 * hầm nhánh rẽ từ hành lang dưới hầm chính (phía đông ngã ba hải đăng), vòng xuống phía bắc dưới vòng đường mòn giữa,
 * ra cửa vòm ở sườn bờ đông suối, rãnh đá dẫn ra sân lát, bậc đá xuống mép nước, phiến đá bước qua suối.
 * terrain.js dùng `exitCut` để khoét rãnh / sân / bậc (lưới mịn ở `EXIT_PATCH`), streamexit.js dựng mesh + va chạm. */
import * as THREE from 'three';
import { CLEAR_CIRCLES, ROUTES, STREAM_R, SUMMIT, TUNNEL as T, pathCut, tunnelFloor } from './route.js';
import { PLAT, hBase } from './height.js';

const HW = T.W / 2;
export const EXIT_HW = HW;
/** vị trí ngã ba trên hầm chính (s theo +x từ tâm đỉnh), lỗ ở vách -z */
export const EXIT_SJ = 60;

/* ---- đường tâm hầm + rãnh (mẫu mỗi 0.5m): xuống nam rồi vòng tây bắc, cách hầm hải đăng >= 8m, dưới mặt núi >= 1m ---- */
const CTRL = [
  [SUMMIT.x + EXIT_SJ, SUMMIT.z - 1.45],
  [SUMMIT.x + EXIT_SJ, SUMMIT.z - 8],
  [209.2, -16],
  [206, -24],
  [200.5, -31],
  [193.5, -37.3],
  [186.5, -42.3],
  [180.5, -46.4],
  [176.6, -50.2],
  [174.7, -54.2],
  [173.9, -59],
  [173.6, -63.2],
];
/** sàn ở ngã ba (bằng sàn hành lang hầm chính) và ở sân lát ngoài cửa */
const F0 = tunnelFloor(EXIT_SJ, PLAT);
export const F_END = 24.95;

export const EXIT = (() => {
  const curve = new THREE.CatmullRomCurve3(
      CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal',
    ),
    L = curve.getLength(),
    n = Math.ceil(L / 0.5),
    P = curve.getSpacedPoints(n);
  const pts = P.map((p, i) => {
    const t = (i / n) * L,
      k = THREE.MathUtils.clamp((t - 4) / (L - 4), 0, 1);
    return { x: p.x, z: p.z, t, F: F0 + (F_END - F0) * k };
  });
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(n, i + 1)],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz);
    p.tx = dx / l;
    p.tz = dz / l;
    p.nx = -p.tz; // pháp tuyến ngang
    p.nz = p.tx;
  });
  return { pts, L, n };
})();
const EP = EXIT.pts;
/** mẫu gần quãng t nhất */
export const exitAt = (t) => EP[THREE.MathUtils.clamp(Math.round(t / (EXIT.L / EXIT.n)), 0, EXIT.n)];
/** sàn tại quãng t (nội suy) */
export const exitF = (t) => {
  const i = THREE.MathUtils.clamp(t / (EXIT.L / EXIT.n), 0, EXIT.n),
    a = Math.floor(i),
    b = Math.min(EXIT.n, a + 1);
  return EP[a].F + (EP[b].F - EP[a].F) * (i - a);
};
/** quãng t của cửa vòm (mặt ngoài tường cửa): chỗ cuối cùng đất trên đỉnh vòm còn dày ~0.65m (đã dò theo hBase) */
export const EXIT_TP = 66.5;
/** sân lát ngoài rãnh: dài SQ_L theo hướng cuối đường tâm */
export const SQ_L = 2.6;
const E = EP[EXIT.n];
/** khung cuối (sân): gốc ở cuối đường tâm, t dọc ra ngoài, n ngang */
export const END = { x: E.x, z: E.z, tx: E.tx, tz: E.tz, nx: E.nx, nz: E.nz, F: F_END };

/* ---- bậc đá xuống mép nước + phiến đá bước qua suối ---- */
const SQC = { x: E.x + E.tx * (SQ_L / 2), z: E.z + E.tz * (SQ_L / 2) };
/** điểm suối gần tâm sân nhất */
const SP = STREAM_R.pts.reduce((b, p) => (Math.hypot(p.x - SQC.x, p.z - SQC.z) < Math.hypot(b.x - SQC.x, b.z - SQC.z) ? p : b));
/** bậc: từ mép sân thẳng xuống tim suối (vuông góc dòng chảy). Khung: a = khoảng cách từ tim suối về phía sân, b = ngang */
export const STAIR = (() => {
  let ux = -SP.tz,
    uz = SP.tx;
  if ((SQC.x - SP.x) * ux + (SQC.z - SP.z) * uz < 0) {
    ux = -ux;
    uz = -uz;
  }
  const dSq = (SQC.x - SP.x) * ux + (SQC.z - SP.z) * uz;
  return { sx: SP.x, sz: SP.z, s: SP.s, ux, uz, dSq, n: 6, rise: 0.19, run: 0.27, w: 1.6 };
})();
export const stairAB = (x, z) => ({
  a: (x - STAIR.sx) * STAIR.ux + (z - STAIR.sz) * STAIR.uz,
  b: -(x - STAIR.sx) * STAIR.uz + (z - STAIR.sz) * STAIR.ux,
});
export const stairXZ = (a, b) => ({ x: STAIR.sx + STAIR.ux * a - STAIR.uz * b, z: STAIR.sz + STAIR.uz * a + STAIR.ux * b });
/** mép trên / dưới dải bậc (theo a) */
export const STAIR_A0 = STAIR.dSq - HW + 0.04;
export const STAIR_A1 = STAIR_A0 - STAIR.n * STAIR.run;
/** mặt bậc thứ k (0 = bậc trên cùng sát sân) */
export const stairTop = (k) => F_END - (k + 1) * STAIR.rise;
/** chỉ số bậc tại (x,z) hoặc -1 */
export function stairAt(x, z) {
  const { a, b } = stairAB(x, z);
  if (Math.abs(b) > STAIR.w / 2 + 0.04 || a > STAIR_A0 || a < STAIR_A1) return -1;
  return Math.min(STAIR.n - 1, Math.floor((STAIR_A0 - a) / STAIR.run));
}

/* ---- điểm gần nhất trên đường tâm (lưới thô 4m) ---- */
const GRID = new Map();
for (const [i, p] of EP.entries()) {
  const k = Math.floor(p.x / 4) + ',' + Math.floor(p.z / 4);
  (GRID.get(k) || GRID.set(k, []).get(k)).push(i);
}
/** { p, i, lat, along, t } hoặc null */
export function exitNear(x, z) {
  const ci = Math.floor(x / 4),
    cj = Math.floor(z / 4);
  let best = -1,
    bd = 1e9;
  for (let i = ci - 1; i <= ci + 1; i++)
    for (let j = cj - 1; j <= cj + 1; j++) {
      const a = GRID.get(i + ',' + j);
      if (a)
        for (const k of a) {
          const p = EP[k],
            d = (x - p.x) ** 2 + (z - p.z) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
    }
  if (best < 0) return null;
  const p = EP[best],
    along = (x - p.x) * p.tx + (z - p.z) * p.tz;
  return { p, i: best, lat: (x - p.x) * p.nx + (z - p.z) * p.nz, along, t: THREE.MathUtils.clamp(p.t + along, 0, EXIT.L) };
}
/** tọa độ khung sân: u dọc ra ngoài từ cuối đường tâm, v ngang */
export const endUV = (x, z) => ({ u: (x - E.x) * E.tx + (z - E.z) * E.tz, v: (x - E.x) * E.nx + (z - E.z) * E.nz });

/* ---- lối đá lát từ sân xuống nhà guồng nước (route.js, paved): đoạn đầu ngay mép sân đất tụt ~3m trong 2m,
 * nên đắp / xén thành một dốc đều (bậc đá đều ~0.24m) từ mặt sân tới chỗ gặp đất tự nhiên, taluy đất hai bên ---- */
const MR = ROUTES.find((r) => r.paved);
const MR_N = (s) => {
  const p = MR.pts[Math.min(MR.pts.length - 1, Math.round((s / MR.len) * (MR.pts.length - 1)))];
  return hBase(p.x, p.z) - pathCut(p.x, p.z);
};
/** dốc đều: từ mặt sân (s = 0) xuống gặp đất tự nhiên ở RAMP.s1 (chọn s1 cho dốc thoải nhất không phải đắp quá cao) */
export const RAMP = (() => {
  const h0 = F_END - 0.03;
  let best = null;
  for (let s1 = 8; s1 < 30; s1 += 0.25) {
    const g = (h0 - MR_N(s1)) / s1;
    let fill = 0;
    for (let s = 0; s < s1; s += 0.5) fill = Math.max(fill, h0 - g * s - MR_N(s));
    // ưu tiên dốc <= 0.55, rồi đắp thấp nhất
    const score = Math.max(0, g - 0.55) * 40 + fill;
    if (!best || score < best.score) best = { s1, g, fill, score, h0 };
  }
  return best;
})();
const rampY = (s) => RAMP.h0 - RAMP.g * s;
/** { s, d } trên lối lát gần (x,z) trong đoạn dốc đầu (hoặc null) */
function rampNear(x, z) {
  let bd = 1e9,
    bp = null;
  for (const p of MR.pts) {
    if (p.s > RAMP.s1 + 6) break;
    const d = (x - p.x) ** 2 + (z - p.z) ** 2;
    if (d < bd) (bd = d), (bp = p);
  }
  if (!bp || bd > 64) return null;
  return { s: bp.s + (x - bp.x) * bp.tx + (z - bp.z) * bp.tz, d: Math.abs((x - bp.x) * -bp.tz + (z - bp.z) * bp.tx) };
}
/** độ cao sau khi đắp / xén dốc lối lát (h: độ cao trước đó) */
function rampCut(x, z, h) {
  if (x < 166 || x > 183 || z > -62 || z < -96) return h;
  const q = rampNear(x, z);
  if (!q || q.s < -1 || q.s > RAMP.s1 + 0.5) return h;
  const y = rampY(Math.max(0, Math.min(RAMP.s1, q.s))),
    e = Math.max(0, q.d - MR.width / 2 - 0.35),
    side = 0.85 * e + 0.2 * e * e, // taluy đất: dốc ~40° sát mép rồi thoải dần
    c = Math.min(y + side, Math.max(y - side, h)),
    w = Math.min(1, (RAMP.s1 + 0.5 - q.s) / 2.5);
  return h + (c - h) * w * w * (3 - 2 * w);
}

/* ---- khoét địa hình (terrain.hMain) ---- */
/** Độ cao đất sau khi khoét (h: độ cao trước đó): rãnh từ trong cửa 0.6m tới sân; sân; bậc */
export function exitCut(x, z, h) {
  if (x < 163 || x > 182 || z > -45 || z < -72) return rampCut(x, z, h);
  const q = exitNear(x, z);
  if (q && Math.abs(q.lat) < HW + 0.3 && q.t > EXIT_TP - 0.6 && q.along < 0.6) h = Math.min(h, exitF(q.t) - 0.03);
  const { u, v } = endUV(x, z);
  // sân: đặt đúng mặt sân (đất thấp hơn cũng được đắp lên, để chân đứng đúng trên phiến lát)
  if (u > -0.5 && u < SQ_L + 0.05 && Math.abs(v) < HW + 0.3) h = u < 0.5 ? Math.min(h, F_END - 0.03) : F_END - 0.03;
  else {
    // đắp đất thoải quanh sân (sườn dốc về phía bắc / suối thấp hơn mặt sân): bờ đất ôm mép phiến lát
    const du = Math.max(0, u - SQ_L, -0.5 - u),
      dv = Math.max(0, Math.abs(v) - HW - 0.15),
      d = Math.hypot(du, dv);
    if (u > -1.5) h = Math.max(h, F_END - 0.06 - 0.35 * d - 0.45 * d * d);
  }
  h = rampCut(x, z, h); // sau bờ đất đắp quanh sân, trước bậc xuống suối
  const k = stairAt(x, z);
  if (k >= 0) h = stairTop(k) - 0.03; // bậc: đúng mặt bậc (cả chỗ bờ thấp hơn bậc)
  return h;
}
/** Hộp cần vá lưới mịn [x0, x1, z0, z1]: quanh rãnh + sân + bậc */
export const EXIT_PATCH = (() => {
  const R = [];
  for (const p of EP) if (p.t > EXIT_TP - 3) R.push([p.x - 3.2, p.x + 3.2, p.z - 3.2, p.z + 3.2]);
  R.push([SQC.x - 4.2, SQC.x + 4.2, SQC.z - 4.2, SQC.z + 4.2]);
  // dốc đắp lối lát (lưới mịn cho taluy gọn)
  for (const p of MR.pts) if (p.s < RAMP.s1 + 1 && Math.round(p.s * 4) % 8 == 0) R.push([p.x - 3.5, p.x + 3.5, p.z - 3.5, p.z + 3.5]);
  return R;
})();
/** ô lưới mịn nằm trong bề dày tường cửa (bỏ để vách đất dựng đứng không lộ qua lỗ vòm; tường cửa + ống hầm che kín) */
export function exitSkipCell(x, z) {
  if (x < 165 || x > 185 || z > -45 || z < -62) return false;
  const q = exitNear(x, z);
  return !!q && Math.abs(q.lat) < HW + 0.45 && q.t > EXIT_TP - 0.85 && q.t < EXIT_TP + 0.15;
}

/* vùng để trống (không cây / cỏ / đá): rãnh, sân, bậc, chỗ bước qua suối */
for (const p of EP) if (p.t > EXIT_TP - 1 && Math.round(p.t * 2) % 3 == 0) CLEAR_CIRCLES.push({ x: p.x, z: p.z, r: HW + 1.3 });
CLEAR_CIRCLES.push({ x: SQC.x, z: SQC.z, r: HW + 1.4 });
for (let a = -2.4; a <= STAIR_A0; a += 0.8) {
  const q = stairXZ(a, 0);
  CLEAR_CIRCLES.push({ x: q.x, z: q.z, r: 1.3 });
}
export { SQC };
