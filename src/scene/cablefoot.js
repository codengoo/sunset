/* Móng chân cột cáp treo trên đất dốc — chỉ hình học (import duy nhất terrain.js, chạy được trong node để kiểm tra).
 *
 * Mỗi móng lấy cao độ theo đất THẤP NHẤT dưới toàn bộ đáy (lưới mẫu dày, không chỉ tâm): đáy = đất thấp nhất − EMBED,
 * mặt trên = đất cao nhất dưới móng + REVEAL (luôn nhô khỏi đất). Cột dàn trên sườn: mỗi chân một trụ móng riêng cao thấp
 * theo đất; chân dàn bắt đầu ở mặt móng cao nhất, các chân thấp hơn nối dài bằng thanh thép (leg extension) theo đúng
 * độ nghiêng chân xuống tới mặt trụ móng của nó — như cột điện / cột cáp thật dựng trên sườn.
 * cablecar.js dựng mesh theo các số ở đây; scripts/cablefoot-check.mjs và __sx.cableFootCheck() kiểm tra khe hở. */
import { hAt } from './terrain.js';

/* bố cục tuyến (cablecar.js dùng lại các hằng này) */
export const SA = { x: 43.5, z: 82.0 }; // dưới nhà kho + cụm đào (barnsite.js), sườn tây nam
export const SB = { x: -1125.15, z: 843.59 }; // ga trên sườn Đảo núi lớn
export const LEN = Math.hypot(SB.x - SA.x, SB.z - SA.z);
export const U = { x: (SB.x - SA.x) / LEN, z: (SB.z - SA.z) / LEN };
export const TOWERS = [
  { t: 185, y: 46, foot: 'islet' },
  { t: 470, y: 54 },
  { t: 760, y: 58 },
  { t: 1050, y: 56 },
];

export const EMBED = 0.5; // đáy móng cắm dưới điểm đất thấp nhất (yêu cầu ≥ 0.3)
export const REVEAL = 0.3; // mặt móng nhô trên điểm đất cao nhất dưới móng
export const PIER = 0.8; // nửa cạnh trụ móng chân cột dàn
export const COL_FOOT = 0.45; // nửa cạnh móng cột thép ngoài mũi ga
const STEP = 0.1; // bước lưới mẫu đất (m)

/** toạ độ cục bộ (lx dọc trục u, lz ngang) quanh (cx, cz) -> thế giới; giống stW / ma trận quay Y atan2(-uz, ux) */
export const locW = (cx, cz, ux, uz, lx, lz) => [cx + ux * lx - uz * lz, cz + uz * lx + ux * lz];

/** đất thấp nhất / cao nhất dưới hình vuông nửa cạnh h, tâm cục bộ (lx, lz) — lưới STEP gồm cả mép và góc */
export function groundUnder(cx, cz, ux, uz, lx, lz, h, step = STEP, r = 0) {
  const n = Math.max(2, Math.ceil((2 * h) / step));
  let min = 1e9,
    max = -1e9;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const u = -h + (2 * h * i) / n,
        v = -h + (2 * h * j) / n;
      if (r && u * u + v * v > r * r) continue; // đáy tròn (giếng chìm)
      const g = hAt(...locW(cx, cz, ux, uz, lx - h + (2 * h * i) / n, lz - h + (2 * h * j) / n));
      if (g < min) min = g;
      if (g > max) max = g;
    }
  return { min, max };
}

const LEGS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
/**
 * Bố cục chân cột dàn trên đảo: { x, z, ux, uz, yTop, yBase, b0, b1, half(y), legs: [{ a, b, lx, lz, x, z, top, bot, gmin, gmax }] }
 * yBase = mặt trụ móng cao nhất (chân dàn bắt đầu ở đây); chân nào trụ thấp hơn thì nối dài thép từ yBase xuống `top`,
 * trụ của nó dời ra ngoài theo độ nghiêng chân (lx, lz).
 */
export function towerPlan(T) {
  const x = SA.x + U.x * T.t,
    z = SA.z + U.z * T.t,
    yTop = T.y - 0.75,
    b1 = 1.05;
  // bề rộng chân theo chiều cao dàn với đất ở tâm (giữ hình dáng như cũ)
  const b0 = Math.max(3.2, (yTop - hAt(x, z) - 0.3) * 0.11);
  const plan = { x, z, ux: U.x, uz: U.z, yTop, b0, b1, yBase: 0, legs: [] };
  if (T.foot != 'islet') return plan;
  // độ loe chân dưới mặt móng chung (m ngang / m đứng), lấy theo tầng đầu của dàn
  const slopeAt = (yBase) => {
    const H = yTop - yBase,
      dy = 6.5;
    return (b0 - (b0 + (b1 - b0) * Math.pow(dy / H, 0.8))) / dy;
  };
  // lặp: mặt trụ phụ thuộc đất dưới trụ, vị trí trụ phụ thuộc độ dài nối chân
  let yBase = -1e9,
    legs = LEGS.map(([a, b]) => ({ a, b, lx: a * b0, lz: b * b0 }));
  for (let it = 0; it < 6; it++) {
    for (const L of legs) {
      const g = groundUnder(x, z, U.x, U.z, L.lx, L.lz, PIER);
      L.gmin = g.min;
      L.gmax = g.max;
      L.top = g.max + REVEAL;
      L.bot = g.min - EMBED;
    }
    yBase = Math.max(...legs.map((L) => L.top));
    const k = slopeAt(yBase);
    const next = legs.map((L) => {
      const off = b0 + k * (yBase - L.top);
      return { ...L, lx: L.a * off, lz: L.b * off };
    });
    const moved = next.some((N, i) => Math.hypot(N.lx - legs[i].lx, N.lz - legs[i].lz) > 1e-4);
    legs = next;
    if (!moved) break;
  }
  // chốt lại theo vị trí cuối
  for (const L of legs) {
    const g = groundUnder(x, z, U.x, U.z, L.lx, L.lz, PIER);
    Object.assign(L, {
      gmin: g.min,
      gmax: g.max,
      bot: g.min - EMBED,
      top: Math.min(yBase, Math.max(L.top, g.max + REVEAL)),
    });
    [L.x, L.z] = locW(x, z, U.x, U.z, L.lx, L.lz);
  }
  plan.yBase = yBase;
  plan.half = (y) => b0 + (b1 - b0) * Math.pow(Math.max(0, y - yBase) / (yTop - yBase), 0.8);
  plan.legs = legs;
  return plan;
}

/** móng cột thép ngoài mũi ga: tâm cục bộ ga (lx, lz) -> { top, bot, gmin, gmax } (cột thép đứng trên `top`) */
export function colFoot(S, lx, lz) {
  const g = groundUnder(S.x, S.z, S.ux, S.uz, lx, lz, COL_FOOT);
  return { gmin: g.min, gmax: g.max, top: g.max + REVEAL, bot: g.min - EMBED };
}

/* ---- sổ móng đã dựng (cablecar.js ghi vào) để kiểm tra trong trang ---- */
export const BUILT = [];

/**
 * Kiểm tra: lấy mẫu đất dày (bước `step`) dưới đáy từng móng, trả { rows, maxGap, minEmbed, minReveal }.
 * gap = đáy móng cao hơn đất bao nhiêu (phải 0); embed = đất thấp nhất − đáy (≥ 0.3); reveal = mặt móng − đất cao nhất (> 0).
 */
export function checkFootings(list, step = 0.05) {
  const rows = list.map((F) => {
    const g = groundUnder(F.cx, F.cz, F.ux, F.uz, F.lx, F.lz, F.h, F.r ? Math.max(step, 0.25) : step, F.r || 0);
    return {
      name: F.name,
      gap: Math.max(0, F.bot - g.min),
      embed: g.min - F.bot,
      reveal: F.top - g.max,
      gmin: g.min,
      gmax: g.max,
      bot: F.bot,
      top: F.top,
    };
  });
  return {
    rows,
    maxGap: Math.max(0, ...rows.map((r) => r.gap)),
    minEmbed: Math.min(...rows.map((r) => r.embed)),
    minReveal: Math.min(...rows.map((r) => r.reveal)),
  };
}
