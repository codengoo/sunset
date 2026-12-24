/* Hầm đi bộ dưới đáy biển: Hòn Ngọc (sườn đồi ngay sau chiếu nghỉ quán "Cà phê Hoàng Hôn", chỗ rẽ lối đá tới quán và tới các
 * bungalow) <-> mạng hầm đảo chính (ngã ba trên vách hầm nhánh ga cáp treo, cableroute.js). Chỉ hình học (không dựng mesh).
 *
 * Tuyến (t tính từ miệng rãnh Hòn Ngọc, mẫu mỗi 0.5 m):
 *  - Hòn Ngọc: rãnh hở sàn phẳng (miệng ngang mặt đất) -> cửa vòm trong sườn đồi -> 4 m hành lang -> rẽ trái 90° (từ cửa
 *    không nhìn thấy đoạn dưới mực nước biển) -> cầu thang đá xuống dưới lòng đảo, uốn dần về đông bắc.
 *  - Dưới eo biển: sàn phẳng ở L, đỉnh vòm luôn nằm dưới đáy biển ≥ 3 m (kiểm tra: scripts/hntunnel-check.mjs).
 *  - Đảo chính: cầu thang lên dưới bờ / cao nguyên theo hướng đông, rồi hầm nhánh nối (dốc ≤ 7.2 % + một đợt bậc ngắn) chạy
 *    ngầm về đông nam, gặp vách tây hầm ga cáp treo vuông góc (ngã ba ở quãng CAB_T_HN của hầm đó). Không còn cửa riêng
 *    trên mặt đất đảo chính: đi từ hầm chính / hải đăng / ga cáp treo vào.
 * Rãnh hở Hòn Ngọc không đổi lưới địa hình: hntunnel.js đặt hộp TERRAIN_HOLES (terrain.js) để bỏ vẽ mặt đất (cả bóng) trên lòng
 * rãnh; va chạm / sàn đi bộ trong rãnh do vùng đi bộ của hntunnel.js lo. */
import * as THREE from 'three';
import { hAt } from './terrain.js';
import { CLEAR_CIRCLES } from './route.js';
import { cabAt, cabF } from './cableroute.js';

export const HN_HW = 1.6, // nửa bề rộng lòng hầm (như hầm chính)
  HN_WALL_H = 2.2,
  HN_ARCH = HN_WALL_H + HN_HW; // đỉnh vòm trên sàn: 3.8 m
/** sàn đoạn dưới eo biển (m) */
export const HN_L = -10.6;

/* ---- mốc ---- */
const MOUTH_HN = { x: -155.5, z: 170.4 }, // miệng rãnh Hòn Ngọc (mặt đất), rãnh vào sườn đồi theo +x
  FAC_HN = { x: -146.6, z: 170.4 }, // mặt ngoài tường cửa vòm Hòn Ngọc
  STAIR_M = { x: 45.5, z: 36.0 }; // đỉnh cầu thang đảo chính (đầu hầm nhánh nối)
/** quãng t trên hầm ga cáp treo chỗ ngã ba (lỗ ở vách phía tây bắc của hầm đó; giữa hai đèn t = 111 và 121.5) */
export const CAB_T_HN = 118;
/** ngã ba: tâm trên trục hầm ga cáp treo; (dx, dz) hướng rẽ (đơn vị, từ trục hầm cáp sang hầm Hòn Ngọc) = side·n của hầm
 *  cáp; F sàn hầm cáp ở tâm; sC dốc dọc hầm cáp (m/m theo chiều t của nó); (tx, tz) tiếp tuyến hầm cáp */
export const HN_J = (() => {
  const c = cabAt(CAB_T_HN),
    side = (STAIR_M.x - c.x) * c.nx + (STAIR_M.z - c.z) * c.nz > 0 ? 1 : -1;
  return { x: c.x, z: c.z, dx: c.nx * side, dz: c.nz * side, side, F: cabF(CAB_T_HN), sC: (cabF(CAB_T_HN + 1) - cabF(CAB_T_HN - 1)) / 2, tx: c.tx, tz: c.tz };
})();
const jAt = (d) => [HN_J.x + HN_J.dx * d, HN_J.z + HN_J.dz * d];
/** đèn lồng của hầm cáp soi ngã ba: trên vách đối diện lỗ rẽ, lệch về phía hầm hải đăng (cạnh biển chỉ hướng) — cabletunnel.js
 *  treo đèn, hntunnel.js đưa ánh sáng vào shader vật liệu hầm Hòn Ngọc */
export const HN_J_LAMP = { t: CAB_T_HN - 2.2, sd: -HN_J.side };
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
  // hầm nhánh nối: thẳng về đông dưới cao nguyên, uốn về đông nam, gặp vách hầm ga cáp treo vuông góc
  [55.5, 36.4],
  [65.5, 38.6],
  jAt(20),
  jAt(12),
  jAt(6),
  // đầu ống nằm trong lòng hầm cáp 0.15 m (cách trục HW - 0.15)
  jAt(HN_HW - 0.15),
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
  // tJ: mặt vách hầm ga cáp treo (cách trục hầm cáp HW); ống kết thúc ở L, 0.15 m trong lòng hầm cáp
  return { pts, L, n, tFacHN, tStairM, tBendHN, tJ: L - 0.15 };
})();
const CP = HN.pts;
/** mẫu gần quãng t nhất */
export const hnAt = (t) => CP[THREE.MathUtils.clamp(Math.round(t / (HN.L / HN.n)), 0, HN.n)];
const kAt = (t) => hnAt(t).k;

/* ---- mặt sàn: hàm bậc thang theo t ---- */
/** sàn ở miệng rãnh Hòn Ngọc = mặt đất ở đó (rãnh sàn phẳng); sàn đỉnh cầu thang đảo chính (đầu hầm nhánh nối) */
export const HN_PH = Math.round(hAt(MOUTH_HN.x, MOUTH_HN.z) * 100) / 100,
  HN_PM = 2.8;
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
/** Hầm nhánh nối (đỉnh cầu thang đảo chính -> ngã ba hầm ga cáp treo): phẳng 2 m, dốc đều ≤ 7.2 %, một đợt bậc ngắn
 *  (bậc ≤ 0.18 m) ở đoạn thẳng giữa tuyến, dốc tiếp, phẳng 3 m sát ngã ba ở đúng sàn hầm cáp tại tâm ngã ba. */
const LK = (() => {
  const t0 = HN.tStairM + 2,
    t1 = HN.tJ - 3,
    dF = HN_J.F - HN_PM,
    SMAX = 0.072,
    RISE = 0.175;
  let nF = 0;
  while ((dF - nF * RISE) / (t1 - t0 - nF * TREAD) > SMAX) nF++;
  const rise = RISE,
    s = (dF - nF * rise) / (t1 - t0 - nF * TREAD);
  // đợt bậc: quãng giữa đoạn dốc, dời tới chỗ đủ thẳng (bậc thẳng góc trục, không vặn)
  const straight = (a) => {
    for (let t = a - 0.6; t <= a + nF * TREAD + 0.6; t += 0.25) if (kAt(t) > K_MAX * 0.5) return false;
    return true;
  };
  let tA = t0 + (t1 - t0 - nF * TREAD) * 0.4;
  for (let d = 0; d < 24 && !straight(tA); d += 0.5) {
    if (straight(tA - d)) tA -= d;
    else if (straight(tA + d)) tA += d;
  }
  const tB = tA + nF * TREAD;
  return { t0, t1, s, nF, rise, tA, tB, FA: HN_PM + s * (tA - t0) };
})();
const LK_STEPS = Array.from({ length: LK.nF }, (_, k) => ({ t0: LK.tA + k * TREAD, t1: LK.tA + (k + 1) * TREAD, F: LK.FA + (k + 1) * LK.rise, k: k + 1 }));
export const HN_STAIRS = { hn: SH, main: SM, link: { ...LK, steps: LK_STEPS } };
/* bảng bậc: các khoảng [t0, t1) có cao độ riêng; ngoài các khoảng: phẳng theo vùng */
const STEPS = [...SH.steps, ...SM.steps].sort((a, b) => a.t0 - b.t0);
const T_HN_END = SH.steps[SH.steps.length - 1].t1, // hết cầu thang Hòn Ngọc (sàn = L)
  T_M_END = SM.steps[SM.steps.length - 1].t0; // chân cầu thang đảo chính (sàn = L từ đây về phía Hòn Ngọc)
/** sàn hầm nhánh nối tại t (t ≥ tStairM) */
function linkF(t) {
  if (t <= LK.t0) return HN_PM;
  if (t < LK.tA) return HN_PM + LK.s * (t - LK.t0);
  if (t < LK.tB) return LK.FA + Math.min(LK.nF, Math.floor((t - LK.tA) / TREAD + 1e-6) + 1) * LK.rise;
  if (t < LK.t1) return LK.FA + LK.nF * LK.rise + LK.s * (t - LK.tB);
  return HN_J.F;
}
/** đoạn dốc (không bậc) của hầm nhánh nối: sàn lát nghiêng theo dốc */
export const hnSlope = (t) => (t > LK.t0 && t < LK.t1 && (t < LK.tA || t >= LK.tB) ? LK.s : 0);
/** Sàn (mặt bước) tại quãng t */
export function hnF(t) {
  if (t >= HN.tStairM) return linkF(t);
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
/** đoạn có trần: từ mặt ngoài tường cửa Hòn Ngọc tới hết ống (đầu ống trong lòng hầm ga cáp treo) */
export const HN_TUBE = [HN.tFacHN, HN.L];
/** quãng t sau khúc rẽ Hòn Ngọc: từ đây vào sâu là đoạn không nhìn thấy biển qua cửa nào -> ẩn mặt biển (đỡ một lượt vẽ
 *  phản chiếu, và mặt biển phẳng y≈0 không cắt ngang lòng cầu thang dưới mực nước) */
export const HN_T_HIDE = HN.tBendHN + 0.3;
/** cửa ra ngoài trời (giữa lỗ vòm, cao 2 m) cho culling trong lòng đất — chỉ còn cửa Hòn Ngọc (đầu kia nối vào mạng hầm) */
export const HN_PORTALS = [{ ...hnAt(HN.tFacHN), y: HN_PH + 2, t: HN.tFacHN, out: -1 }];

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

/* vùng để trống cây / cỏ / đá: rãnh hở, cửa, lối đá Hòn Ngọc */
for (const p of CP) if (p.t < HN.tFacHN + 3 && Math.round(p.t * 2) % 2 == 0) CLEAR_CIRCLES.push({ x: p.x, z: p.z, r: HN_HW + 2.4 });
for (const p of HN_LINK_HN) CLEAR_CIRCLES.push({ x: p.x, z: p.z, r: 1.6 });
