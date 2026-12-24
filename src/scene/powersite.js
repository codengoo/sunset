/* Nhà máy điện hạt nhân Hòn Tây + lưới điện: dữ liệu bố trí + san nền (module thuần, không import three).
 * Nguồn toạ độ duy nhất: routes-plan.js (POWER.*) — file này chỉ suy ra chi tiết dựng (khung nhà, nền, cột, dây).
 * Hệ toạ độ cảnh: x đông +, z NAM +, y cao độ. */
import { POWER, ROADS, RAIL, RAIL_SPUR, nearest } from './routes-plan.js';

const P = POWER.plant;
export const PLANT = P;
export const PAD_Y = P.padY; // +7
/** nền nhà máy: khung quy hoạch nới đều 3 m ra ngoài (tường kè / tường chắn đặt ở mép nới) */
export const PAD_GROW = 3;

/* ---------------- hình học phẳng ---------------- */
/** đa giác lồi -> đa giác nới d mét (theo pháp tuyến cạnh, giao hai cạnh kề) */
export function growPoly(poly, d) {
  const n = poly.length,
    cw = area(poly) < 0; // z nam +: thứ tự trong quy hoạch theo chiều kim đồng hồ khi nhìn từ trên
  const off = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i],
      b = poly[(i + 1) % n],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      L = Math.hypot(dx, dz);
    let nx = dz / L,
      nz = -dx / L;
    if (cw) (nx = -nx), (nz = -nz);
    off.push([a[0] + nx * d, a[1] + nz * d, b[0] + nx * d, b[1] + nz * d]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = off[(i + n - 1) % n],
      q = off[i];
    out.push(lineX(p, q));
  }
  return out;
}
function lineX(p, q) {
  const x1 = p[0],
    y1 = p[1],
    x2 = p[2],
    y2 = p[3],
    x3 = q[0],
    y3 = q[1],
    x4 = q[2],
    y4 = q[3];
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4) || 1e-9,
    t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
  return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
}
function area(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
/** khoảng cách có dấu tới đa giác lồi (âm bên trong) */
export function polyDist(poly, x, z) {
  let dmin = Infinity,
    inside = true;
  const cw = area(poly) > 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      L2 = dx * dx + dz * dz,
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2)),
      d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t),
      cr = dx * (z - a[1]) - dz * (x - a[0]);
    if (cw ? cr < 0 : cr > 0) inside = false;
    dmin = Math.min(dmin, d);
  }
  return inside ? -dmin : dmin;
}
export const rectPoly = (cx, cz, hw, hd) => [
  [cx - hw, cz - hd],
  [cx + hw, cz - hd],
  [cx + hw, cz + hd],
  [cx - hw, cz + hd],
];
const ss = (a, b, t) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/* ---------------- nền san (đào / đắp) ---------------- */
/** Nền phẳng y trong đa giác `poly`; ngoài mép: phía đất cao bị đào — tường chắn cao wallH rồi mái 1:slope;
 *  phía thấp (biển / đất trũng) giữ nguyên (tường kè / tường chắn dựng bằng mesh). */
function padFn(poly, y, wallH, slope) {
  return (x, z, h) => {
    const d = polyDist(poly, x, z);
    if (d <= 0) return y;
    if (h <= y) return h;
    return Math.min(h, y + wallH + d * slope);
  };
}
const boxOf = (poly, m) => {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const [x, z] of poly) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x)), (z0 = Math.min(z0, z)), (z1 = Math.max(z1, z));
  return { x0: x0 - m, x1: x1 + m, z0: z0 - m, z1: z1 + m };
};
/** nền nhà máy (đã nới) */
export const PLANT_SLAB = growPoly(P.pad, PAD_GROW);
export const PLANT_WALL = 5; // tường chắn chân mái đào
/** TBA Núi Mây: nền cắt +48.1, 60 x 30 m dọc đồng mức */
const NM = POWER.substations.find((s) => s.id == 'nm');
export const NM_YARD = { x: NM.x, z: NM.z, hw: 30, hd: 15, y: NM.ground };
export const NM_SLAB = rectPoly(NM.x, NM.z, NM_YARD.hw, NM_YARD.hd);
/** các nền san theo mẫu GROUND_MODS: { id, x0, z0, x1, z1, fn(x, z, h) } */
export const POWER_MODS = [
  { id: 'power-plant', isle: 'west', ...boxOf(PLANT_SLAB, 60), fn: padFn(PLANT_SLAB, PAD_Y, PLANT_WALL, 1) },
  { id: 'power-tba-nm', isle: 'mtn', ...boxOf(NM_SLAB, 30), fn: padFn(NM_SLAB, NM_YARD.y, 4, 1.1) },
];
/** áp các nền san lên độ cao h tại (x, z) */
export function powerGround(x, z, h) {
  for (const m of POWER_MODS) if (x > m.x0 && x < m.x1 && z > m.z0 && z < m.z1) h = m.fn(x, z, h);
  return h;
}

/* ---------------- bố trí trong nhà máy ---------------- */
/* Khung quy hoạch: nền (−3030…−2860, −265…−60), 2 lò, nhà tua-bin, trạm cắt, bãi ray hàng (của worker ray), cửa nước.
 * Trạm cắt quy hoạch [−2905…−2868] trùng làn đường Hòn Tây đi vào (x ≈ −2878): thu trạm về x ≤ −2885, cột cổng 1 giữ nguyên
 * (−2886, −90) ở mép đông trạm, đường nội bộ chạy dọc mép đông. Tháp giải nhiệt phụ (theo yêu cầu dựng thêm, quy hoạch không có)
 * đặt ở dải đông bắc trống giữa nhà tua-bin và mép nền. */
export const LAYOUT = {
  domes: P.domes, // { x, z, r: 21, h: 62 }
  turbine: { x0: -2950, x1: -2905, z0: -235, z1: -130, h: 31 },
  yard: { x0: -2905, x1: -2885, z0: -112, z1: -66 },
  railYard: { x0: -2972, x1: -2952, z0: -128, z1: -60 },
  towers: [
    { x: -2886, z: -240, r: 15, h: 46, throat: 9, top: 9.8 },
    { x: -2886, z: -190, r: 15, h: 46, throat: 9, top: 9.8 },
  ],
  /** máy biến áp chính (22/220 kV) + tự dùng, phía nam nhà tua-bin, có tường ngăn cháy */
  xfmr: [
    { x: -2940, z: -106, main: true },
    { x: -2926, z: -106, main: true },
    { x: -2913, z: -106, main: false },
  ],
  /** đường nội bộ (tim, bề rộng): nối điểm cuối đường Hòn Tây (−2876, −128) */
  roads: [
    { pts: [[-2877, -58], [-2877, -128], [-2877, -170]], w: 8 },
    { pts: [[-2877, -122], [-2950, -122]], w: 7 },
    { pts: [[-2877, -170], [-2903, -170]], w: 6 },
  ],
  gate: { x: -2877, z: -63 }, // cổng chính (đường Hòn Tây vào nền)
  railGate: { x: -2952, z: -61 }, // cổng ray (nhánh hàng vào nền ở cạnh nam)
  admin: { x0: -2950, x1: -2918, z0: -92, z1: -70, h: 13 },
  guard: { x: -2867, z: -66 },
  /** ga hàng: sân hàng + kho cạnh tây bãi ray hàng (mặt sân cao hơn đỉnh ray +7 là 1.1 m) */
  freight: { x0: -2990, x1: -2973, z0: -124, z1: -66, deck: 1.1 },
  pump: { x0: -3027, x1: -3008, z0: -106, z1: -84, h: 9 }, // trạm bơm nước làm mát ở cửa lấy nước
  aux: { x0: -3008, x1: -2972, z0: -192, z1: -173, h: 24 }, // nhà phụ trợ nối 2 lò
  fuel: [
    { x0: -3027, x1: -3012, z0: -232, z1: -198, h: 20 },
    { x0: -3027, x1: -3012, z0: -167, z1: -133, h: 20 },
  ],
  link: [
    { x0: -2969, x1: -2950, z0: -222, z1: -206, h: 18 }, // nhà hơi / nước cấp lò 1 -> tua-bin
    { x0: -2969, x1: -2950, z0: -158, z1: -142, h: 18 },
  ],
  intake: { a: P.intake[0], b: P.intake[1], w: 12 },
  outfall: { a: P.outfall[0], b: P.outfall[1], w: 7 },
};

/* ---------------- đường dây 220 kV ---------------- */
/** dời cột dọc tuyến (m, về phía cột trước 'prev' / cột sau 'next') để chân + móng cách mép công trình đường ô tô đã dựng ≥ 1 m
 *  (scripts/piers-check.mjs). Cột 5 (vượt biển, chân 19 m) quy hoạch đứng giữa đường Hòn Tây: lùi 26 m về phía cột 4 (khe hở 2.1 m). */
const TOWER_SLIDE = { 4: ['prev', 26] };
const TOWER_POS = POWER.towers.map((t, i, A) => {
  const m = TOWER_SLIDE[i];
  if (!m) return t;
  const o = A[m[0] == 'prev' ? i - 1 : i + 1],
    L = Math.hypot(o.x - t.x, o.z - t.z);
  return { ...t, x: t.x + ((o.x - t.x) * m[1]) / L, z: t.z + ((o.z - t.z) * m[1]) / L, plan: [t.x, t.z] };
});
export const TOWERS = TOWER_POS.map((t, i, A) => {
  const a = A[i - 1],
    b = A[i + 1];
  const dir = (p, q) => Math.atan2(q.z - p.z, q.x - p.x);
  const din = a ? dir(a, t) : dir(t, b),
    dout = b ? dir(t, b) : din;
  let turn = dout - din;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  const kind = t.kind == 'cổng' ? 'gantry' : t.kind == 'vượt biển' ? 'cross' : 'susp';
  return {
    ...t,
    i,
    kind,
    din,
    dout,
    turn,
    /** hướng tuyến tại cột (phân giác); xà vuông góc. Cột cổng quay theo sân trạm (dầm dọc trục z) */
    yaw: kind == 'gantry' ? 0 : din + turn / 2,
    strain: kind != 'susp' || Math.abs(turn) > 0.17,
  };
});
/** Thông số hình cột theo loại: chiều cao các tầng xà (tỉ lệ h), tầm với xà (m), bề rộng chân / thân */
export const TOWER_KIND = {
  susp: { base: 7.5, waist: 2.2, waistK: 0.62, arms: [0.66, 0.8, 0.94], reach: [5.2, 6.2, 5.2], peak: 1.08, ew: 3.2 },
  cross: { base: 19, waist: 4.2, waistK: 0.7, arms: [0.8, 0.87, 0.94], reach: [9, 11, 9], peak: 1.04, ew: 6.5 },
  gantry: { span: 18, col: 1.6, arms: [0.82], reach: [0], peak: 1.015, ew: 19 },
};
/** điểm treo dây của cột T: 2 mạch x 3 pha + 2 dây chống sét. side: -1 / +1 (hai bên), lv: tầng (0 dưới); trả {x,y,z} */
export function attach(T, side, lv, ground = T.ground) {
  const K = TOWER_KIND[T.kind],
    c = Math.cos(T.yaw),
    s = Math.sin(T.yaw);
  // hướng ngang xà (vuông góc hướng tuyến)
  const px = -s,
    pz = c;
  let off, y;
  if (T.kind == 'gantry') {
    // dầm cổng: 2 mạch x 3 pha trải đều trên dầm 18 m
    off = side * (1.5 + 3 * lv);
    y = ground + T.h * K.arms[0];
  } else {
    off = side * K.reach[lv];
    y = ground + T.h * K.arms[lv];
  }
  return { x: T.x + px * off, y, z: T.z + pz * off };
}
/** điểm treo dây chống sét */
export function attachEW(T, side, ground = T.ground) {
  const K = TOWER_KIND[T.kind],
    px = -Math.sin(T.yaw),
    pz = Math.cos(T.yaw);
  return { x: T.x + px * side * K.ew * 0.5, y: ground + T.h * K.peak, z: T.z + pz * side * K.ew * 0.5 };
}
/** tham số dây xích (m) theo nhịp: dây nhịp vượt eo căng hơn */
export const spanC = (L) => (L > 500 ? 3900 : 950);
/** Đường dây xích giữa hai điểm A, B (tham số c); n đoạn: mảng {x,y,z}; trả cả điểm thấp nhất */
export function catenary(A, B, c, n) {
  const L = Math.hypot(B.x - A.x, B.z - A.z),
    dy = B.y - A.y;
  // y(s) = k + c cosh((s - s0)/c), qua (0, A.y) và (L, B.y)
  const s0 = L / 2 - c * Math.asinh(dy / (2 * c * Math.sinh(L / (2 * c))));
  const k = A.y - c * Math.cosh(-s0 / c);
  const pts = [];
  let low = Infinity;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      s = t * L,
      y = k + c * Math.cosh((s - s0) / c);
    low = Math.min(low, y);
    pts.push({ x: A.x + (B.x - A.x) * t, y, z: A.z + (B.z - A.z) * t });
  }
  pts.low = low;
  return pts;
}

/* ---------------- TBA + cáp ngầm ---------------- */
export const SUBS = POWER.substations;
export const CABLES = POWER.cables;
/** đoạn cáp nằm trong dầm cầu (chỉ là dữ liệu, không dựng gì) — so theo đầu mút */
const BRIDGE_SEGS = [
  [
    [-1140.2, 608.6],
    [31.8, -102],
  ],
  [
    [205.8, -137],
    [348.3, -507.3],
  ],
  [
    [8, -3],
    [-124, 122],
  ],
];
const same = (a, b) => Math.abs(a[0] - b[0]) < 0.5 && Math.abs(a[1] - b[1]) < 0.5;
export const inBridge = (a, b) => BRIDGE_SEGS.some(([p, q]) => (same(a, p) && same(b, q)) || (same(a, q) && same(b, p)));
/** cáp chạy dọc tim đường (hào dưới lề đường của worker đường): chỉ cắm cọc mốc ở mép ngoài, không dựng nắp hào */
const ROAD_LINES = Object.values(ROADS).map((r) => r.pts);
export function nearRoad(x, z, m = 7) {
  for (const P of ROAD_LINES) if (Math.abs(nearest(P, x, z).d) < m) return true;
  return false;
}
export function nearRail(x, z, m = 5) {
  return Math.abs(nearest(RAIL, x, z).d) < m || Math.abs(nearest(RAIL_SPUR, x, z).d) < m;
}

/* ---------------- tiện ích ---------------- */
export { ss };
