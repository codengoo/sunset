/* Hầm đi bộ dưới đáy biển: đảo chính (cao nguyên ven bờ tây, cạnh đường mòn ra cầu gỗ) <-> Hòn Ngọc (sườn đồi ngay sau
 * chiếu nghỉ quán "Cà phê Hoàng Hôn", chỗ rẽ lối đá tới quán và tới các bungalow). Chỉ hình học (không dựng mesh).
 *
 * Tuyến (t tính từ miệng rãnh Hòn Ngọc, mẫu mỗi 0.5 m):
 *  - Hòn Ngọc: rãnh hở sàn phẳng (miệng ngang mặt đất) -> cửa vòm trong sườn đồi -> 4 m hành lang -> rẽ trái 90° (từ cửa
 *    không nhìn thấy đoạn dưới mực nước biển) -> cầu thang đá xuống dưới lòng đảo, uốn dần về đông bắc.
 *  - Dưới eo biển: sàn phẳng ở L, đỉnh vòm luôn nằm dưới đáy biển ≥ 3 m (kiểm tra: scripts/hntunnel-check.mjs).
 *  - Đảo chính: cầu thang lên dưới bờ / cao nguyên theo hướng đông, vòng chữ U (hai lần rẽ phải) -> cửa vòm hướng tây ->
 *    rãnh hở có cầu thang đá lên mặt đất (kiểu lối xuống ga ngầm), chiếu nghỉ, phiến đá dẫn ra đường mòn.
 * Rãnh hở không đổi lưới địa hình: hntunnel.js đặt hộp TERRAIN_HOLES (terrain.js) để bỏ vẽ mặt đất (cả bóng) trên lòng rãnh;
 * va chạm / sàn đi bộ trong rãnh do vùng đi bộ của hntunnel.js lo. */
import * as THREE from 'three';
import { hAt } from './terrain.js';
import { CLEAR_CIRCLES } from './route.js';

export const HN_HW = 1.6, // nửa bề rộng lòng hầm (như hầm chính)
  HN_WALL_H = 2.2,
  HN_ARCH = HN_WALL_H + HN_HW; // đỉnh vòm trên sàn: 3.8 m
/** sàn đoạn dưới eo biển (m) */
export const HN_L = -10.6;

/* ---- mốc ---- */
const MOUTH_HN = { x: -155.5, z: 170.4 }, // miệng rãnh Hòn Ngọc (mặt đất), rãnh vào sườn đồi theo +x
  FAC_HN = { x: -146.6, z: 170.4 }, // mặt ngoài tường cửa vòm Hòn Ngọc
  TOP_M = { x: 34.6, z: 50.0 }, // cuối chiếu nghỉ đỉnh cầu thang rãnh đảo chính
  FAC_M = { x: 43.4, z: 50.0 }, // mặt ngoài tường cửa vòm đảo chính (cửa hướng tây)
  STAIR_M = { x: 45.5, z: 36.0 }; // đầu đoạn thẳng hướng tây sau vòng chữ U (bắt đầu cầu thang xuống)
const CTRL = [
  [MOUTH_HN.x, MOUTH_HN.z],
  [FAC_HN.x, FAC_HN.z],
  [-143.6, 170.4],
  // rẽ trái (bắc, -z) bán kính ~3.5 m
  [-140.9, 169.4],
  [-139.5, 166.8],
  [-139.3, 163.5],
  // cầu thang xuống, uốn dần về đông bắc (bán kính lớn)
  [-139.0, 157],
  [-137.3, 150],
  [-133.2, 143.8],
  [-126.5, 139.2],
  [-117, 136],
  [-104, 133.2],
  [-90, 129.5],
  // dưới eo biển: thẳng tới bờ tây đảo chính
  [-46, 83],
  [-4, 38.5],
  [10, 36.2],
  [STAIR_M.x - 10, 36.0],
  [STAIR_M.x, 36.0],
  // vòng chữ U: rẽ phải (nam, +z) rồi rẽ phải (tây)
  [48.9, 36.9],
  [50.9, 39.6],
  [51.2, 43.0],
  [50.8, 46.4],
  [48.7, 49.2],
  [46.6, 49.95],
  [FAC_M.x, FAC_M.z],
  [TOP_M.x, TOP_M.z],
];

export const HN = (() => {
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
    p.nx = -p.tz; // pháp tuyến ngang (bên trái khi đi theo chiều t)
    p.nz = p.tx;
  });
  // độ cong (rad/m) mỗi mẫu: góc quay của tiếp tuyến trên ±1 m
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 2)],
      b = pts[Math.min(n, i + 2)];
    p.k = Math.abs(Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz)) / Math.max(0.5, b.t - a.t);
  });
  const tNear = (q) => {
    let bi = 0,
      bd = 1e9;
    pts.forEach((p, i) => {
      const d = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (d < bd) (bd = d), (bi = i);
    });
    const p = pts[bi];
    return p.t + (q.x - p.x) * p.tx + (q.z - p.z) * p.tz;
  };
  const tFacHN = tNear(FAC_HN),
    tFacM = tNear(FAC_M),
    tStairM = tNear(STAIR_M);
  // hết khúc rẽ ở Hòn Ngọc: mẫu đầu tiên sau cửa có độ cong lớn rồi trở lại nhỏ
  let tBendHN = tFacHN;
  {
    let seen = false;
    for (const p of pts) {
      if (p.t < tFacHN) continue;
      if (p.k > 0.12) seen = true;
      else if (seen) {
        tBendHN = p.t;
        break;
      }
    }
  }
  return { pts, L, n, tFacHN, tFacM, tStairM, tBendHN };
})();
const CP = HN.pts;
/** mẫu gần quãng t nhất */
export const hnAt = (t) => CP[THREE.MathUtils.clamp(Math.round(t / (HN.L / HN.n)), 0, HN.n)];
const kAt = (t) => hnAt(t).k;

/* ---- mặt sàn: hàm bậc thang theo t ---- */
/** sàn ở miệng rãnh Hòn Ngọc = mặt đất ở đó (rãnh sàn phẳng); sàn cửa vòm đảo chính (đáy rãnh, trên mực triều cao nhất) */
export const HN_PH = Math.round(hAt(MOUTH_HN.x, MOUTH_HN.z) * 100) / 100,
  HN_PM = 2.8;
/** mặt đất ở đỉnh cầu thang rãnh đảo chính (chiếu nghỉ) */
export const HN_GT = (() => {
  let m = -99;
  for (let u = -0.6; u <= 0.6; u += 0.3) for (const l of [-1.2, 0, 1.2]) m = Math.max(m, hAt(TOP_M.x + 1.2 + u, TOP_M.z + l));
  return Math.round((m + 0.04) * 100) / 100;
})();
const TREAD = 0.3,
  FLIGHT = 16,
  LANDING = 1.5,
  K_MAX = 0.06; // độ cong tối đa cho phép đặt bậc (bán kính ≥ ~17 m)
/** dựng cầu thang đi xuống từ tStart theo hướng dir (+1 / -1) từ cao độ P tới L: trả về [{ t0, t1, F }] (t0 < t1) */
function stairsDown(tStart, dir, P, Lv) {
  const nTot = Math.ceil((P - Lv) / 0.185 - 1e-6),
    rise = (P - Lv) / nTot,
    out = [];
  let t = tStart,
    F = P,
    k = 0,
    fl = 0;
  while (k < nTot) {
    const a = Math.min(t, t + dir * TREAD),
      b = Math.max(t, t + dir * TREAD);
    if (Math.max(kAt(a), kAt(b), kAt((a + b) / 2)) > K_MAX) {
      t += dir * 0.5;
      fl = 0;
      continue;
    }
    k++;
    F = P - k * rise;
    out.push({ t0: a, t1: b, F, k });
    t += dir * TREAD;
    if (++fl == FLIGHT && k < nTot) {
      t += dir * LANDING;
      fl = 0;
    }
  }
  return { steps: out, rise, end: t, n: nTot };
}
const SH = stairsDown(HN.tBendHN + 0.8, 1, HN_PH, HN_L),
  SM = stairsDown(HN.tStairM, -1, HN_PM, HN_L);
/** cầu thang rãnh hở đảo chính: từ chiếu nghỉ sau cửa (1.4 m) lên tới mặt đất, bậc đều */
const TR = (() => {
  const tS = HN.tFacM + 1.4,
    nS = Math.ceil((HN_GT - HN_PM) / 0.185 - 1e-6),
    rise = (HN_GT - HN_PM) / nS,
    tTop = tS + nS * TREAD;
  return { tS, nS, rise, run: TREAD, tTop };
})();
export const HN_STAIRS = { hn: SH, main: SM, trench: TR };
/* bảng bậc: các khoảng [t0, t1) có cao độ riêng; ngoài các khoảng: phẳng theo vùng */
const STEPS = [...SH.steps, ...SM.steps].sort((a, b) => a.t0 - b.t0);
const T_HN_END = SH.steps[SH.steps.length - 1].t1, // hết cầu thang Hòn Ngọc (sàn = L)
  T_M_END = SM.steps[SM.steps.length - 1].t0; // chân cầu thang đảo chính (sàn = L từ đây về phía Hòn Ngọc)
/** Sàn (mặt bước) tại quãng t */
export function hnF(t) {
  if (t >= HN.tFacM) {
    if (t < TR.tS) return HN_PM;
    if (t < TR.tTop) return HN_PM + Math.min(TR.nS, Math.floor((t - TR.tS) / TR.run + 1e-6) + 1) * TR.rise;
    return HN_GT;
  }
  // bậc trong hầm (tìm nhị phân)
  let lo = 0,
    hi = STEPS.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1,
      s = STEPS[m];
    if (t < s.t0) hi = m - 1;
    else if (t >= s.t1) lo = m + 1;
    else return s.F;
  }
  // chiếu nghỉ: giữ cao độ bậc ngay trước (theo chiều đi xuống của từng đầu)
  if (t < SH.steps[0].t0) return HN_PH;
  if (t > SM.steps[0].t1) return HN_PM;
  if (t >= T_HN_END && t <= T_M_END) return HN_L;
  if (t < T_HN_END) {
    // giữa các bậc Hòn Ngọc: cao độ bậc gần nhất phía trước (t nhỏ hơn)
    let F = HN_PH;
    for (const s of SH.steps) if (s.t1 <= t) F = s.F;
    return F;
  }
  let F = HN_PM;
  for (const s of SM.steps) if (s.t0 >= t) F = s.F;
  return F;
}
/** Sàn trơn (trung bình trượt ±0.35 m) làm chuẩn cho vòm hầm / vách va chạm — không gãy khúc theo từng bậc */
const FREF = new Float32Array(HN.n + 1);
for (let i = 0; i <= HN.n; i++) {
  const t = CP[i].t;
  let s = 0;
  for (let k = -7; k <= 7; k++) s += hnF(t + k * 0.05);
  FREF[i] = s / 15;
}
export const hnFref = (t) => {
  const f = THREE.MathUtils.clamp(t / (HN.L / HN.n), 0, HN.n),
    i = Math.floor(f),
    u = f - i;
  return FREF[i] + ((FREF[Math.min(HN.n, i + 1)] ?? FREF[i]) - FREF[i]) * u;
};
/** đoạn có trần (giữa hai mặt ngoài tường cửa) */
export const HN_TUBE = [HN.tFacHN, HN.tFacM];
/** quãng t sau khúc rẽ Hòn Ngọc: từ đây vào sâu là đoạn không nhìn thấy biển qua cửa nào -> ẩn mặt biển (đỡ một lượt vẽ
 *  phản chiếu, và mặt biển phẳng y≈0 không cắt ngang lòng cầu thang dưới mực nước) */
export const HN_T_HIDE = HN.tBendHN + 0.3;
/** cửa (giữa lỗ vòm, cao 2 m) cho culling trong lòng đất */
export const HN_PORTALS = [
  { ...hnAt(HN.tFacHN), y: HN_PH + 2, t: HN.tFacHN, out: -1 },
  { ...hnAt(HN.tFacM), y: HN_PM + 2, t: HN.tFacM, out: 1 },
];

/* ---- điểm gần nhất trên đường tâm (lưới 4 m) ---- */
const GRID = new Map();
for (const [i, p] of CP.entries()) {
  const k = Math.floor(p.x / 4) + ',' + Math.floor(p.z / 4);
  (GRID.get(k) || GRID.set(k, []).get(k)).push(i);
}
/** { p, i, lat, along, t } hoặc null (xa đường tâm > ~4 m) */
export function hnNear(x, z) {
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
          if (d < bd) (bd = d), (best = k);
        }
    }
  if (best < 0) return null;
  const p = CP[best],
    along = (x - p.x) * p.tx + (z - p.z) * p.tz;
  return { p, i: best, lat: (x - p.x) * p.nx + (z - p.z) * p.nz, along, t: THREE.MathUtils.clamp(p.t + along, 0, HN.L) };
}
/** hộp bao toàn tuyến (lọc nhanh) */
export const HN_BOX = (() => {
  const xs = CP.map((p) => p.x),
    zs = CP.map((p) => p.z);
  return { x0: Math.min(...xs) - 4, x1: Math.max(...xs) + 4, z0: Math.min(...zs) - 4, z1: Math.max(...zs) + 4 };
})();

/* ---- lối đá nối ra ngoài ---- */
/** Hòn Ngọc: từ miệng rãnh tới chiếu nghỉ quán (chỗ rẽ lối đá tới quán / bungalow) */
export const HN_LINK_HN = [
  { x: MOUTH_HN.x - 0.2, z: MOUTH_HN.z },
  { x: -157.0, z: 170.3 },
  { x: -158.2, z: 170.15 },
];
/** đảo chính: từ chiếu nghỉ đỉnh rãnh ra đường mòn ra cầu gỗ (điểm (27.5, 44.2) trên đường mòn) */
export const HN_LINK_M = [
  { x: TOP_M.x - 0.4, z: TOP_M.z },
  { x: 32.6, z: 48.6 },
  { x: 30.6, z: 46.9 },
  { x: 28.9, z: 45.4 },
  { x: 27.6, z: 44.3 },
];

/* vùng để trống cây / cỏ / đá: rãnh hở, cửa, lối đá */
for (const p of CP) if ((p.t < HN.tFacHN + 3 || p.t > HN.tFacM - 3) && Math.round(p.t * 2) % 2 == 0) CLEAR_CIRCLES.push({ x: p.x, z: p.z, r: HN_HW + 2.4 });
for (const P of [HN_LINK_HN, HN_LINK_M]) for (const p of P) CLEAR_CIRCLES.push({ x: p.x, z: p.z, r: 1.6 });
