/* Hầm nhánh tới ga cáp treo A (đảo chính) — chỉ hình học (không dựng mesh, không phụ thuộc terrain.js / cablecar.js):
 * rẽ từ vách phía nam hầm nhánh hải đăng (quãng CJ_T), chạy ngầm xuống phía nam dưới sườn tây, vòng về tây nam,
 * ra cửa vòm đá ở sườn ngay sau ga (dưới vòng đường mòn thấp), rãnh đá có tường chắn dẫn tới cầu thang đá
 * lên mặt đất, chiếu nghỉ lát đá nối sang chân bậc lối vào sau ga.
 * terrain.js dùng `cableCut` để khoét rãnh / bậc / chiếu nghỉ (lưới mịn ở `CABLE_PATCH`), cabletunnel.js dựng mesh + va chạm. */
import * as THREE from 'three';
import { BRANCH, CLEAR_CIRCLES, TUNNEL as T, tunnelFloor } from './route.js';
import { PLAT, hBase } from './height.js';

const HW = T.W / 2;
export const CAB_HW = HW;

/* ---- khung ga A (chép từ cablecar.js — không import để tránh vòng terrain.js -> cablecar.js -> terrain.js) ---- */
const SA = { x: 43.5, z: 82.0 },
  SB = { x: -1125.15, z: 843.59 },
  SL = Math.hypot(SB.x - SA.x, SB.z - SA.z),
  SU = { x: (SB.x - SA.x) / SL, z: (SB.z - SA.z) / SL };
/** toạ độ ga A (lx dọc tuyến cáp về phía ga kia, lz ngang) -> thế giới */
const staW = (lx, lz) => ({ x: SA.x + SU.x * lx - SU.z * lz, z: SA.z + SU.z * lx + SU.x * lz });

/* ---- điểm rẽ trên hầm nhánh hải đăng (tính lại đường tâm như tunnel.js: cùng điểm điều khiển, cùng sàn) ---- */
/** quãng t trên hầm nhánh hải đăng chỗ rẽ (lỗ ở vách phía nam, bên -n) */
export const CJ_T = 114;
const J = (() => {
  const c = new THREE.CatmullRomCurve3(
      BRANCH.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal',
    ),
    L = c.getLength(),
    u = CJ_T / L,
    p = c.getPointAt(u),
    a = c.getPointAt(Math.max(0, u - 0.5 / L)),
    b = c.getPointAt(Math.min(1, u + 0.5 / L)),
    l = Math.hypot(b.x - a.x, b.z - a.z),
    F0 = tunnelFloor(BRANCH.sJ, PLAT),
    F = F0 + (BRANCH.yEnd - F0) * THREE.MathUtils.clamp((CJ_T - 4) / (L - 8), 0, 1),
    sB = (BRANCH.yEnd - F0) / (L - 8); // độ dốc dọc hầm nhánh hải đăng (m/m)
  const tx = (b.x - a.x) / l,
    tz = (b.z - a.z) / l;
  // hướng rẽ = -n của hầm nhánh (n = (-tz, tx) chỉ về phía bắc ở đây)
  return { x: p.x, z: p.z, F, dx: tz, dz: -tx, sB };
})();
export const CAB_J = J;

/* ---- đường tâm (mẫu mỗi 0.5m) ---- */
/** cửa vòm (mặt ngoài tường cửa) và trục rãnh trong khung ga: dọc lz = LZ, cửa ở lx = LX_P */
const LZ = -5,
  LX_P = -31.5,
  LX_TOP = -19, // đỉnh cầu thang (mặt đất)
  LX_END = -17.8; // hết chiếu nghỉ
const CTRL = [
  [J.x + J.dx * (HW - 0.15), J.z + J.dz * (HW - 0.15)],
  [J.x + J.dx * 6, J.z + J.dz * 6],
  [107.5, -30],
  [104, -5],
  [100.5, 18],
  [97, 38],
  ...[-55.5, -43.5, LX_P, LX_TOP, LX_END].map((lx) => {
    const q = staW(lx, LZ);
    return [q.x, q.z];
  }),
];
/** sàn ở cửa vòm / rãnh; mặt đất ở đỉnh cầu thang */
export const CAB_FP = 6.6;
const GT = (() => {
  const q = staW(LX_TOP + 0.6, LZ);
  return hBase(q.x, q.z);
})();
export const CAB_GT = GT;

export const CAB = (() => {
  const curve = new THREE.CatmullRomCurve3(
      CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal',
    ),
    L = curve.getLength(),
    n = Math.ceil(L / 0.5),
    P = curve.getSpacedPoints(n);
  const pts = P.map((p, i) => ({ x: p.x, z: p.z, t: (i / n) * L }));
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
  // các mốc dọc tuyến (đoạn cuối thẳng nên t tính theo lx)
  const tAt = (lx) => L - (LX_END - lx);
  const tP = tAt(LX_P),
    tTop = tAt(LX_TOP),
    nS = Math.ceil((GT - CAB_FP) / 0.19 - 1e-6),
    rise = (GT - CAB_FP) / nS,
    run = 0.3,
    tS = tTop - nS * run;
  return { pts, L, n, tP, tTop, tS, nS, rise, run };
})();
const CP = CAB.pts;
/** quãng t của cửa vòm (mặt ngoài tường cửa) */
export const CAB_TP = CAB.tP;
/** sàn tại quãng t: phẳng 4m ở ngã ba, dốc đều xuống sàn cửa, rãnh phẳng, bậc đá đều lên mặt đất, chiếu nghỉ */
export function cabF(t) {
  const { tP, tS, tTop, rise, run, nS } = CAB;
  if (t < 4) return J.F;
  if (t < tP - 3) return J.F + (CAB_FP - J.F) * ((t - 4) / (tP - 7));
  if (t < tS) return CAB_FP;
  if (t < tTop) return CAB_FP + Math.min(nS, Math.floor((t - tS) / run + 1e-6) + 1) * rise;
  return GT;
}
/** Sàn tại quãng t, lệch ngang l (theo n): mấy mét đầu nghiêng ngang theo dốc dọc hầm hải đăng (n của nhánh mới ở ngã ba
 *  trùng hướng dọc hầm hải đăng) để mép lỗ rẽ khít sàn hầm đó, rồi phẳng dần */
export const cabRollK = (t) => 1 - THREE.MathUtils.smoothstep(t, 1.6, 5.5);
export const cabFL = (t, l) => cabF(t) + J.sB * l * cabRollK(t);
/** bậc thứ k (0 = bậc dưới cùng): khoảng t [tS + k*run, tS + (k+1)*run), mặt ở FP + (k+1)*rise */
export const cabStepTop = (k) => CAB_FP + (k + 1) * CAB.rise;
/** mẫu gần quãng t nhất */
export const cabAt = (t) => CP[THREE.MathUtils.clamp(Math.round(t / (CAB.L / CAB.n)), 0, CAB.n)];

/* ---- điểm gần nhất trên đường tâm (lưới thô 4m) ---- */
const GRID = new Map();
for (const [i, p] of CP.entries()) {
  const k = Math.floor(p.x / 4) + ',' + Math.floor(p.z / 4);
  (GRID.get(k) || GRID.set(k, []).get(k)).push(i);
}
/** { p, i, lat, along, t } hoặc null */
export function cabNear(x, z) {
  const ci = Math.floor(x / 4),
    cj = Math.floor(z / 4);
  let best = -1,
    bd = 1e9;
  for (let i = ci - 1; i <= ci + 1; i++)
    for (let j = cj - 1; j <= cj + 1; j++) {
      const a = GRID.get(i + ',' + j);
      if (a)
        for (const k of a) {
          const p = CP[k],
            d = (x - p.x) ** 2 + (z - p.z) ** 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
    }
  if (best < 0) return null;
  const p = CP[best],
    along = (x - p.x) * p.tx + (z - p.z) * p.tz;
  return { p, i: best, lat: (x - p.x) * p.nx + (z - p.z) * p.nz, along, t: THREE.MathUtils.clamp(p.t + along, 0, CAB.L) };
}

/* ---- khung rãnh (thẳng): u dọc ra phía ga tính từ cửa vòm, v ngang (cùng chiều n) ---- */
const E = cabAt(CAB.tP);
export const CAB_FRAME = { x: E.x, z: E.z, tx: E.tx, tz: E.tz, nx: E.nx, nz: E.nz };
export const cabUV = (x, z) => ({ u: (x - E.x) * E.tx + (z - E.z) * E.tz, v: (x - E.x) * E.nx + (z - E.z) * E.nz });
export const cabXZ = (u, v) => ({ x: E.x + E.tx * u + E.nx * v, z: E.z + E.tz * u + E.nz * v });
/** chiếu nghỉ đỉnh cầu thang: u trong [U_TOP, U_END]; mở rộng ngang (v) sang chân bậc sau ga */
export const CAB_U_TOP = CAB.tTop - CAB.tP,
  CAB_U_END = CAB.L - CAB.tP;
/** v của chân bậc sau ga (lz = 0) — dải lát nối sang đó; dấu theo hướng n */
export const CAB_V_STEPS = (() => {
  const q = staW(LX_TOP, 0);
  return cabUV(q.x, q.z).v;
})();
/** khoảng v của chiếu nghỉ (một bên mở rộng tới sát chân bậc sau ga) */
export const CAB_LAND_V = CAB_V_STEPS > 0 ? [-HW, CAB_V_STEPS - 1.7] : [CAB_V_STEPS + 1.7, HW];

/* ---- khoét địa hình (terrain.hMain) ---- */
const BX0 = Math.min(...CP.filter((p) => p.t > CAB.tP - 4).map((p) => p.x)) - 8,
  BX1 = Math.max(...CP.filter((p) => p.t > CAB.tP - 4).map((p) => p.x)) + 8,
  BZ0 = Math.min(...CP.filter((p) => p.t > CAB.tP - 4).map((p) => p.z)) - 8,
  BZ1 = Math.max(...CP.filter((p) => p.t > CAB.tP - 4).map((p) => p.z)) + 8;
const sm = (a, b, x) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Độ cao đất sau khi khoét: rãnh từ trong cửa 0.6m tới đỉnh cầu thang (đúng mặt sàn / mặt bậc); chiếu nghỉ đặt đúng mặt lát, viền đất thoải */
export function cableCut(x, z, h) {
  if (x < BX0 || x > BX1 || z < BZ0 || z > BZ1) return h;
  const { u, v } = cabUV(x, z);
  if (u < -1.5 || u > CAB_U_END + 4) return h;
  const [v0, v1] = CAB_LAND_V;
  if (u >= CAB_U_TOP - 0.05) {
    // chiếu nghỉ: mặt lát; quanh mép kéo đất về mặt chiếu nghỉ (chênh nhỏ < 0.4m), mượt trong 1.6m
    const du = Math.max(0, CAB_U_TOP - 0.05 - u, u - CAB_U_END),
      dv = Math.max(0, v0 - v, v - v1),
      d = Math.hypot(du, dv);
    if (d < 1e-6) return GT - 0.03;
    return GT - 0.03 + (h - GT + 0.03) * sm(0, 1.6, d);
  }
  if (Math.abs(v) < HW + 0.3 && u > -0.6) {
    const t = CAB.tP + u;
    h = Math.min(h, cabF(t) - 0.03);
  }
  return h;
}
/** Vùng tô màu đất (vách rãnh / mép chiếu nghỉ): 0..1 */
export function cableDirtK(x, z) {
  if (x < BX0 || x > BX1 || z < BZ0 || z > BZ1) return 0;
  const { u, v } = cabUV(x, z);
  if (u < -1.5 || u > CAB_U_END + 2) return 0;
  return 1 - sm(HW + 0.35, HW + 0.9, Math.abs(v));
}
/** Hộp cần vá lưới mịn [x0, x1, z0, z1]: quanh rãnh + bậc + chiếu nghỉ */
export const CABLE_PATCH = (() => {
  const R = [];
  for (const p of CP) if (p.t > CAB.tP - 3) R.push([p.x - 3.4, p.x + 3.4, p.z - 3.4, p.z + 3.4]);
  for (let u = CAB_U_TOP - 1; u <= CAB_U_END + 2; u += 1)
    for (let v = CAB_LAND_V[0] - 2; v <= CAB_LAND_V[1] + 2; v += 1.5) {
      const q = cabXZ(u, v);
      R.push([q.x - 1.8, q.x + 1.8, q.z - 1.8, q.z + 1.8]);
    }
  return R;
})();
/** ô lưới mịn nằm trong bề dày tường cửa (vách đất dựng đứng không lộ qua lỗ vòm; tường cửa + ống hầm che kín) */
export function cableSkipCell(x, z) {
  if (x < BX0 || x > BX1 || z < BZ0 || z > BZ1) return false;
  const { u, v } = cabUV(x, z);
  return Math.abs(v) < HW + 0.45 && u > -0.85 && u < 0.15;
}

/* vùng để trống (không cây / cỏ / đá): rãnh, bậc, chiếu nghỉ */
for (const p of CP) if (p.t > CAB.tP - 1 && Math.round(p.t * 2) % 3 == 0) CLEAR_CIRCLES.push({ x: p.x, z: p.z, r: HW + 1.4 });
for (let v = CAB_LAND_V[0]; v <= CAB_LAND_V[1] + 0.01; v += 1) {
  const q = cabXZ((CAB_U_TOP + CAB_U_END) / 2, v);
  CLEAR_CIRCLES.push({ x: q.x, z: q.z, r: 1.6 });
}
