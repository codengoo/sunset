/* Mạng đường ô tô (dữ liệu + hình học thuần, file lá: chỉ import routes-plan.js) — dùng chung cho roadground.js (san nền, nạp trước
 * terrain.js) và roads.js (dựng 3D, va chạm, bản đồ).
 *
 * Mỗi tuyến (WAY): polyline [x, z, y] lấy thẳng từ ROADS.* trong routes-plan.js (không dời điểm neo), chia lại ≤ 3 m; cao độ thiết kế
 * làm mượt nhẹ (cửa sổ 16 m) chỉ ở đoạn nền, sai khác < 0.15 m. Cấu tạo theo s (KIND):
 *   g  nền đường trên đất (san nền đào / đắp, rãnh thoát nước bên đào)      k  kè ven biển (nền đắp, tường đá phía biển)
 *   v  cầu cạn ô tô (dầm hộp + trụ, roads.js dựng)                          d  mặt cầu chung do worker ray dựng (chỉ làn ô tô ở đây)
 *   b  Cầu Hòn Ngọc (dầm liên tục 5 nhịp)                                  c  cầu bản ngắn qua suối / gốc cầu tàu
 * Bảng KIND sinh bằng scripts/road-kinds.mjs (lấy mẫu độ cao tự nhiên dọc tim tuyến), sửa tay vài chỗ (ghi chú tại chỗ). */
import { BRIDGES, NODES, ROADS } from './routes-plan.js';
import { TRK, cmLocal, cmY } from './railsite.js';
import { HN_PARK, BAYS as HN_BAYS } from './hnparksite.js';

/** mặt cắt ngang (m) */
export const XS = {
  lane: 3.25, // 2 làn
  paved: 4.25, // nửa bề rộng mặt nhựa (làn + lề gia cố 1.0)
  ditch: 1.0, // rãnh thoát nước bê tông ngoài lề (bên đào)
  deckHW: 5.5, // nửa bề rộng cầu cạn ô tô (mặt nhựa + gờ chắn bê tông)
  barrier: 0.5, // bề dày gờ chắn bê tông (New Jersey) trên cầu
  walk: 1.5, // lề bộ hành trên cầu chung / Cầu Hòn Ngọc
};
const K = (s0, s1, k) => ({ s0, s1, k });
const cum = (P) => {
  const S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z));
  return S;
};
function resample(src, step = 3) {
  const out = [];
  for (let i = 0; i < src.length - 1; i++) {
    const a = src[i],
      b = src[i + 1],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      n = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: a[2] + (b[2] - a[2]) * t });
    }
  }
  const e = src[src.length - 1];
  out.push({ x: e[0], z: e[1], y: e[2] });
  return out;
}

/* ---- Cầu Tây: làn ô tô trên mặt cầu chung (s 300..640), nối hai nhánh chạy song song mép đông bắc ---- */
const BW = BRIDGES.find((b) => b.id == 'bridgeW');
export const BW_AX = (() => {
  const dx = BW.B[0] - BW.A[0],
    dz = BW.B[1] - BW.A[1],
    L = Math.hypot(dx, dz);
  return { x: BW.A[0], z: BW.A[1], ux: dx / L, uz: dz / L, nx: dz / L, nz: -dx / L, L, y: 30.3 };
})();
/** tim làn ô tô trên Cầu Tây: lệch về phía đông bắc (n) */
export const BW_LANE = { s0: 300, s1: 640, off: 9.5, offBranch0: 9.5, offBranch1: 9.6 }; // worker ray: bản mặt đường +2.6..+14.2 (+30.2), dải phân cách +4.4..+5.2
const sm = (a, b, t) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
function westDeck() {
  const A = BW_AX,
    P = [];
  for (let s = BW_LANE.s0 + 5; s < BW_LANE.s1 - 2; s += 5) {
    const o = BW_LANE.offBranch0 + (BW_LANE.off - BW_LANE.offBranch0) * sm(BW_LANE.s0, BW_LANE.s0 + 70, s) + (BW_LANE.offBranch1 - BW_LANE.off) * sm(BW_LANE.s1 - 70, BW_LANE.s1, s);
    P.push([A.x + A.ux * s + A.nx * o, A.z + A.uz * s + A.nz * o, A.y]);
  }
  return P;
}
// đầu đường Hòn Tây: cổng nhà máy điện do worker điện chốt (−2877, −63), nền nhà máy +7 (quy hoạch cũ: (−2876, −128) +8)
export const PLANT_GATE = { x: -2877, z: -63, y: 7 };
const westPts = [[PLANT_GATE.x, PLANT_GATE.z, PLANT_GATE.y], ...ROADS.roadHT.pts.slice().reverse().slice(1), ...westDeck(), ...ROADS.rampNW.pts];

/** thay back đoạn cuối polyline [x, z, y] bằng Bézier bậc ba tiếp tuyến cả hai đầu: điểm cuối giữ nguyên, hướng cuối (ux, uz);
 *  k1 / k2: tay đòn đầu / cuối (m) */
function endCurve(src, [ux, uz], back, k1, k2) {
  const i0 = src.length - 1 - back,
    P0 = src[i0],
    Pm = src[i0 - 1],
    P3 = src[src.length - 1],
    L = Math.hypot(P0[0] - Pm[0], P0[1] - Pm[1]),
    dx = (P0[0] - Pm[0]) / L,
    dz = (P0[1] - Pm[1]) / L,
    C1 = [P0[0] + dx * k1, P0[1] + dz * k1],
    C2 = [P3[0] - ux * k2, P3[1] - uz * k2],
    out = src.slice(0, i0 + 1),
    n = 24;
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      a = (1 - t) ** 3,
      b = 3 * (1 - t) ** 2 * t,
      c = 3 * (1 - t) * t * t,
      d = t ** 3;
    out.push([a * P0[0] + b * C1[0] + c * C2[0] + d * P3[0], a * P0[1] + b * C1[1] + c * C2[1] + d * P3[1], P0[2] + (P3[2] - P0[2]) * t]);
  }
  return out;
}
/** Các tuyến. isle: lưới địa hình chứa phần nền (groundmods). walk: lề bộ hành (+1 trái / -1 phải theo hướng đi) trên phần cầu. */
const SHIFT_CC = 5;
const DEF = [
  {
    id: 'ring',
    name: ROADS.ringMtn.name,
    src: ROADS.ringMtn.pts,
    loop: true,
    isle: 'mtn',
    kinds: [K(0, 44, 'k'), K(44, 1052, 'g'), K(1052, 1071, 'c'), K(1071, 2414, 'g'), K(2414, 2751, 'k')],
    // cầu bản qua suối dưới Thác Mây (s 1052..1071): suối +12.6..13, quy hoạch ghi mặt đường +12 (thấp hơn suối) -> nâng lên +14.8, dốc dẫn 7 %
    lift: [[1012, 1052, 1071, 1111, 14.8]],
    // mũi ga cáp treo Núi Mây (cablecar.js): cột thép mũi ga (24.5, +7.75) nằm giữa làn -> dời ra phía biển 5 m (s 215..300)
    shift: [[215, 240, 268, 300, SHIFT_CC]],
    lamps: [[2380, 2751], [0, 60]],
  },
  {
    id: 'west',
    name: 'Đường Hòn Tây – Cầu Tây – Nút Tây Bắc',
    src: westPts,
    isle: (x) => (x < -2300 ? 'west' : 'mtn'),
    kinds: null, // tính trong mkWest()
    lamps: 'bridge',
    lift: [[-1, 0, 0, 125, 7]], // vuốt từ cổng nhà máy +7 lên đồng mức +13 (dốc ~5 %)
    // nhánh Tây Bắc nhập đường vòng trước nút J_NW (mặt nhựa chồng ~30 m): 52..29 m cuối hạ dần về đúng cao độ đường vòng (dốc ~7 %)
    merge: ['ring', 52, 29],
  },
  {
    id: 'mayBr',
    name: ROADS.bridgeM.name,
    src: ROADS.bridgeM.pts,
    isle: (x) => (x < -800 ? 'mtn' : 'main'),
    kinds: [K(0, 36, 'k'), K(36, 530, 'v'), K(530, 1371.5, 'd')],
    lamps: 'bridge',
    walk: 0,
  },
  // đầu cuối: vuốt cong 38 m cuối (bán kính nhỏ nhất ~10 m) cho tiếp tuyến trục Cầu đá vòm (bigbridge.js BIG.ux/uz; tuyến cũ gãy 60° ngay mố, lan can đầu cầu cắt vào mặt đường)
  { id: 'main', name: ROADS.roadMain.name, src: endCurve(ROADS.roadMain.pts, [0.3592, -0.9333], 4, 14, 18), isle: 'main', kinds: [K(0, 20, 'k'), K(20, 133, 'g'), K(133, 148, 'c'), K(148, 181, 'g')], lamps: [[0, 181]],
    // s 6..42: tim đường cách tim ray 7.8 m (mép nhựa sát chân kè ray, đường thấp hơn ray tới 1.5 m) -> dời 1.3 m ra xa ray
    shift: [[6, 16, 28, 42, -1.3]], lift: [[112, 135, 146, 180.5, 5.9]], endCut: true }, // cầu bản cửa suối (166, -133): nước +4.6, mặt đường nâng +5.9, xuống cầu đá vòm dốc 11 %
  { id: 'hnW', name: ROADS.roadHN.name, src: ROADS.roadHN.pts, isle: 'main', kinds: [K(0, 26, 'k'), K(26, 84, 'g'), K(84, 94, 'c'), K(94, 109, 'k')], lamps: [[0, 109]] },
  { id: 'hnBr', name: ROADS.bridgeHN.name, src: ROADS.bridgeHN.pts, isle: 'sw', kinds: [K(0, 182.5, 'b')], lamps: 'bridge', walk: -1, hw: 4.25 },
  // đường vào bãi Hòn Ngọc: vỉa hè lát 2 m phía đảo (trái), hnpark.js dựng (ownWalk)
  { id: 'hnPark', name: ROADS.parkHN.name, src: ROADS.parkHN.pts, isle: 'sw', kinds: [K(0, 1e3, 'k')], lamps: [[0, 19]], ownWalk: true },
  { id: 'vhPark', name: ROADS.roadNE.name, src: ROADS.roadNE.pts, isle: 'ne', kinds: [K(0, 32, 'g')], lamps: [[0, 32]] },
  // mạng nhánh Núi Mây (quy hoạch mục nhánh, routes-plan.js): nền đất, dốc ≤ 11 %, không đèn
  ...['mtnTower', 'mtnLake', 'mtnFalls', 'mtnSummit'].map((id) => ({ id, name: ROADS[id].name, src: ROADS[id].pts, isle: 'mtn', kinds: [K(0, 1e5, 'g')], branch: true })),
];

/** nút giao: mặt nhựa tròn (vòng xuyến có đảo giữa) */
export const PADS = [
  { id: 'J_NE', ...NODES.J_NE, r: 18.5, island: 7.5, isle: 'mtn', kind: 'k', name: 'Vòng xuyến Đông Bắc' },
  { id: 'J_NW', ...NODES.J_NW, r: 9, isle: 'mtn', kind: 'g', name: 'Ngã ba Tây Bắc' },
  { id: 'J_MAIN', ...NODES.J_MAIN, r: 10, isle: 'main', kind: 'k', name: 'Ngã ba đầu Cầu Mây' },
  // nhánh Núi Mây: ngã ba (J_M*), đỉnh cua tay áo mở rộng (HP_*), đỉnh cua có ô đỗ (P_*, bays = số ô)
  { id: 'J_M1', x: -1089.6, z: 963.0, y: 12.00, r: 10, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Ngã ba Bến Mây (đường Tháp ngắm)' },
  { id: 'J_M2', x: -1416.9, z: 866.1, y: 140.63, r: 11, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Ngã ba Hồ Núi Mây' },
  { id: 'J_M4', x: -1405.9, z: 1004.3, y: 154.73, r: 10, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Ngã ba Thác Mây' },
  { id: 'J_M7', x: -1305.4, z: 1089.2, y: 84.37, r: 13, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Ngã ba chân dốc Thác Mây' },
  { id: 'J_M8', x: -1522.9, z: 771.7, y: 154.28, r: 10, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Ngã ba lên đỉnh' },
  { id: 'HP_T1', x: -1327.1, z: 1202.3, y: 37.79, r: 12, isle: 'mtn', kind: 'g', reg: 'roadMtnUp' },
  { id: 'HP_T2', x: -1211.0, z: 803.4, y: 59.93, r: 12, isle: 'mtn', kind: 'g', reg: 'roadMtnUp' },
  { id: 'HP_T3', x: -1355.9, z: 940.9, y: 131.39, r: 12, isle: 'mtn', kind: 'g', reg: 'roadMtnUp' },
  { id: 'HP_T4', x: -1367.0, z: 872.6, y: 137.11, r: 12, isle: 'mtn', kind: 'g', reg: 'roadMtnUp' },
  { id: 'P_TOWER', x: -1433.6, z: 825.2, y: 144.15, r: 13, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Bãi đỗ Tháp ngắm', bays: 6 },
  { id: 'P_LIP', x: -1569.3, z: 1129.9, y: 135.80, r: 13, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Bãi đỗ gờ Thác Mây', bays: 6 },
  { id: 'HP_F2', x: -1336.6, z: 1072.7, y: 108.92, r: 12, isle: 'mtn', kind: 'g', reg: 'roadMtnUp' },
  { id: 'P_FOOT', x: -1563.1, z: 1190.6, y: 86.00, r: 13, isle: 'mtn', kind: 'g', reg: 'roadMtnUp', name: 'Bãi đỗ chân Thác Mây', bays: 6 },
  { id: 'HP_L1', x: -1381.9, z: 978.3, y: 152.96, r: 12, isle: 'mtn', kind: 'g', reg: 'roadMtnUp' },
];
// Ngã ba đầu Cầu Mây: mặt nút tròn r 10 trùm lên đường ray chính ~2 m (tim ray cách tâm nút 7.9 m) -> cắt theo dây cung song song
// tim ray, cách tim ray 3.6 m (mép nền ray phía đất liền); padDist / san nền / mặt nhựa theo dây cung
{
  const p = PADS.find((q) => q.id == 'J_MAIN'),
    T = TRK.main,
    f = T.at(T.near(p.x, p.z).s),
    dx = f.x - p.x,
    dz = f.z - p.z,
    L = Math.hypot(dx, dz);
  p.cut = { nx: dx / L, nz: dz / L, d: L - 3.6 };
}
/** bãi đỗ: hình chữ nhật quay (tâm, hướng dài u, nửa dài / nửa rộng), cao độ mặt */
export const PARKS = [
  // mũi bắc Hòn Ngọc: hình học + ô đỗ ở hnparksite.js, dựng ở hnpark.js (custom: roads.js chỉ lo va chạm / mặt đi)
  { id: 'hn', name: 'Bãi đỗ Hòn Ngọc', ...HN_PARK, isle: 'sw', kind: 'k', bays: HN_BAYS.length, custom: true },
  // phía nam đường (phía bắc là TBA Vọng Hải của worker điện), cạnh ngắn phía bắc giáp mép đường
  { id: 'vh', name: 'Bãi đỗ Vọng Hải', x: 372, z: -495, y: 3.75, ang: -Math.PI / 2, hl: 9.5, hw: 11, isle: 'ne', kind: 'k', bays: 8 },
  // vịnh đỗ cạnh đường vòng (side: cạnh dài ±v mở ra mép đường; parallel: ô đỗ dọc)
  { id: 'benmay', name: 'Bãi đỗ Bến Mây (cáp treo · bến thuyền · metro)', x: -1101.1, z: 922.2, y: 12, ang: 1.5554, hl: 11, hw: 6.5, isle: 'mtn', kind: 'g', bays: 7, side: -1, reg: 'roadMtn' },
  { id: 'gabm', name: 'Vịnh đỗ Ga Bản Mây · Metro Bản Mây', x: -1525, z: 468, y: 12, ang: -0.0188, hl: 12, hw: 3, isle: 'mtn', kind: 'g', bays: 3, side: 1, parallel: true, reg: 'roadMtn' },
  // cuối nhánh Núi Mây (cạnh ngắn +u nối đầu tuyến); gaps: chỗ đường mòn cắt mép bãi (không lan can)
  { id: 'lake', way: 'mtnLake', name: 'Bãi đỗ Hồ Núi Mây', x: -1530.4, z: 1045.5, y: 157.35, ang: -0.1776, hl: 9.5, hw: 8, isle: 'mtn', kind: 'g', bays: 8, reg: 'roadMtnUp', gaps: [[-1532.4, 1037.7], [-1532.2, 1054]] },
  { id: 'pagoda', way: 'mtnTower', name: 'Bãi đỗ Chùa Vân Sơn', x: -1685.9, z: 764.4, y: 156.57, ang: 1.0960, hl: 9.5, hw: 8, isle: 'mtn', kind: 'g', bays: 8, reg: 'roadMtnUp', gaps: [[-1681.4, 755.7]] },
  { id: 'summit', way: 'mtnSummit', name: 'Bãi đỗ đỉnh Núi Mây', x: -1483.7, z: 900.1, y: 178.69, ang: -1.3668, hl: 9.5, hw: 8, isle: 'mtn', kind: 'g', bays: 8, reg: 'roadMtnUp' },
];

/** dời ngang cục bộ (+ trái): a..b vuốt vào, b..c dời đủ off, c..d vuốt về */
function shifted(src, shift) {
  if (!shift) return src;
  const P = resample(src),
    S = cum(P);
  const o = P.map((p, i) => {
    const s = S[i];
    let off = 0;
    for (const [a, b, c, d, v] of shift) off += s > a && s < b ? v * sm(a, b, s) : s >= b && s <= c ? v : s > c && s < d ? v * (1 - sm(c, d, s)) : 0;
    if (!off) return [p.x, p.z, p.y];
    const q0 = P[Math.max(0, i - 1)],
      q1 = P[Math.min(P.length - 1, i + 1)],
      tx = q1.x - q0.x,
      tz = q1.z - q0.z,
      L = Math.hypot(tx, tz) || 1;
    return [p.x + (tz / L) * off, p.z - (tx / L) * off, p.y];
  });
  return o;
}
function build(d) {
  const P = resample(shifted(d.src, d.shift));
  const S = cum(P);
  const L = S[S.length - 1];
  return { ...d, P, S, L, hw: d.hw || XS.paved };
}
export const WAYS = DEF.map(build);
export const WAY = Object.fromEntries(WAYS.map((w) => [w.id, w]));

/* đường Hòn Tây + Cầu Tây + nhánh Tây Bắc: tìm s của các mốc trên polyline ghép */
{
  const w = WAY.west,
    nHT = ROADS.roadHT.pts.length,
    sHT = cumLenSrc([[PLANT_GATE.x, PLANT_GATE.z], ...ROADS.roadHT.pts.slice().reverse().slice(1)]),
    Lht = sHT[sHT.length - 1],
    sNW = cumLenSrc(ROADS.rampNW.pts),
    Lnw = sNW[sNW.length - 1];
  // đường Hòn Tây (đảo ngược): nền 0..(Lht-259), cầu dẫn 259 m tới Cầu Tây; mặt cầu chung; nhánh Tây Bắc: cầu cạn 353 m rồi nền
  const sDeck0 = Lht,
    sDeck1 = w.L - Lnw;
  w.kinds = [K(0, Lht - 259, 'g'), K(Lht - 259, sDeck0 + 2, 'v'), K(sDeck0 + 2, sDeck1 - 2, 'd'), K(sDeck1 - 2, sDeck1 + 362, 'v'), K(sDeck1 + 362, w.L + 0.5, 'g')];
  w.lamps = [[Lht - 259, sDeck1 + 362]];
  w.sDeck = [sDeck0, sDeck1];
  void nHT;
}
function cumLenSrc(P) {
  const s = [0];
  for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  return s;
}

/** mặt cắt ngang theo cấu tạo: pl / pr mép mặt nhựa trái / phải (m tính từ tim), wl / wr bề rộng lề bộ hành, el / er loại mép
 *  ('nj' gờ chắn bê tông, 'rail' lan can thép trên gờ, 'div' dải phân cách bê tông, 'g' nền (hộ lan / cọc tiêu), 'k' kè). */
export function xsOf(w, k) {
  if (k == 'd' && w.id == 'west') return { pl: 3.25, pr: 4.3, wl: 1.45, wr: 0, el: 'rail', er: 'div' }; // phía đông bắc = trái
  if (k == 'd') return { pl: 3.6, pr: 3.25, wl: 0, wr: 1.6, el: 'div', er: 'rail' }; // Cầu Mây: phân cách ở phía bắc (trái)
  if (k == 'b') return { pl: 3.4, pr: 3.4, wl: 0, wr: 1.5, el: 'rail', er: 'rail' };
  if (k == 'v' || k == 'c') return { pl: 4.25, pr: 4.25, wl: 0, wr: 0, el: 'nj', er: 'nj' };
  if (w.id == 'hnPark') return { pl: 4.25, pr: 4.25, wl: 2.0, wr: 0, el: k, er: k }; // vỉa hè phía đảo
  return { pl: 4.25, pr: 4.25, wl: 0, wr: 0, el: k, er: k };
}
/** cấu tạo tại s */
export function kindAt(w, s) {
  for (const k of w.kinds) if (s >= k.s0 && s < k.s1) return k.k;
  return w.kinds[w.kinds.length - 1].k;
}
for (const w of WAYS)
  for (const [a, b, c, d, y] of w.lift || []) {
    // nâng cao độ cục bộ: a..b dốc lên, b..c phẳng y, c..d dốc xuống (về cao độ gốc tại d)
    const ya = wayAt0(w, a),
      yd = wayAt0(w, d);
    w.P.forEach((p, i) => {
      const s = w.S[i];
      if (s > a && s < b) p.y = ya + (y - ya) * sm(a, b, s);
      else if (s >= b && s <= c) p.y = y;
      else if (s > c && s < d) p.y = y + (yd - y) * sm(c, d, s);
    });
  }
// Cầu Mây đoạn chung: mặt nhựa = mặt bản ô tô của worker ray (mặt ray − 0.3) + 0.1
{
  const w = WAYS.find((w) => w.id == 'mayBr');
  w.P.forEach((p, i) => {
    if (kindAt(w, w.S[i]) == 'd') p.y = cmY(cmLocal(p.x, p.z)[0]) - 0.2;
  });
}
function wayAt0(w, s) {
  let i = 1;
  while (i < w.S.length - 1 && w.S[i] < s) i++;
  const t = (s - w.S[i - 1]) / (w.S[i] - w.S[i - 1] || 1);
  return w.P[i - 1].y + (w.P[i].y - w.P[i - 1].y) * t;
}
for (const w of WAYS) {
  // làm mượt cao độ ở đoạn nền (cửa sổ ±8 m), giữ nguyên đầu mút + điểm neo
  const y0 = w.P.map((p) => p.y),
    n = w.P.length;
  for (let i = 1; i < n - 1; i++) {
    const k = kindAt(w, w.S[i]);
    if (k != 'g' && k != 'k') continue;
    let a = 0,
      c = 0;
    for (let j = i; j >= 0 && w.S[i] - w.S[j] <= 8; j--) (a += y0[j]), c++;
    for (let j = i + 1; j < n && w.S[j] - w.S[i] <= 8; j++) (a += y0[j]), c++;
    w.P[i].y = a / c;
  }
  // vuốt cao độ về cao độ nút giao (mặt nút phẳng): trong nút = cao độ nút; ngoài nút hiệu chỉnh δ = (cao độ nút − cao độ tuyến tại mép)
  // tắt dần trong 25 m dọc tuyến; giữa hai nút gần nhau nội suy liên tục (các đỉnh cua tay áo cách nhau < 50 m)
  {
    const y0 = w.P.map((p) => p.y),
      pin = w.P.map((p) => PADS.find((q) => Math.hypot(p.x - q.x, p.z - q.z) < q.r + 1.5) || null), // phẳng thêm 1.5 m ngoài mép nút: làn xe ra khỏi mép không bị bậc
      iB = [],
      iF = [];
    for (let i = 0, l = -1; i < n; i++) (l = pin[i] ? i : l), (iB[i] = l);
    for (let i = n - 1, l = -1; i >= 0; i--) (l = pin[i] ? i : l), (iF[i] = l);
    const f = (d) => 1 - sm(0, 25, d);
    w.P.forEach((p, i) => {
      if (pin[i]) return void (p.y = pin[i].y);
      const dB = iB[i] < 0 ? 1e9 : w.S[i] - w.S[iB[i]],
        dF = iF[i] < 0 ? 1e9 : w.S[iF[i]] - w.S[i],
        eB = iB[i] < 0 ? 0 : pin[iB[i]].y - y0[iB[i]],
        eF = iF[i] < 0 ? 0 : pin[iF[i]].y - y0[iF[i]],
        fB = f(dB),
        fF = f(dF);
      p.y = y0[i] + eB * fB * (1 - fF) + eF * fF * (1 - fB) + fB * fF * (eB + ((eF - eB) * dB) / (dB + dF));
    });
  }
  // nhập tuyến (merge: [tuyến, s0, s1] tính từ cuối): đoạn chồng lên mặt tuyến kia đi đúng cao độ tuyến kia (vuốt s0..s1), không thành gờ
  if (w.merge) {
    const [into, b0, b1] = w.merge,
      W2 = WAY[into];
    w.P.forEach((p, i) => {
      const s = w.S[i] - (w.L - b0);
      if (s <= 0) return;
      let bd = 1e9,
        y2 = p.y;
      for (const q of W2.P) {
        const d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
        if (d < bd) (bd = d), (y2 = q.y);
      }
      p.y += (y2 - p.y) * sm(0, b0 - b1, s);
    });
  }
  // hướng + pháp tuyến (trái theo hướng đi, nhìn từ trên: n = (tz, -tx))
  for (let i = 0; i < n; i++) {
    const a = w.P[Math.max(0, i - 1)],
      b = w.P[Math.min(n - 1, i + 1)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    w.P[i].tx = (b.x - a.x) / l;
    w.P[i].tz = (b.z - a.z) / l;
    w.P[i].k = kindAt(w, w.S[i]);
  }
  w.isleAt = typeof w.isle == 'function' ? w.isle : () => w.isle;
}

// bãi đỗ cuối tuyến: mặt bãi = cao độ đầu mút tuyến (sau làm mượt)
for (const p of PARKS)
  if (p.way) {
    const w = WAY[p.way],
      yE = w.P[w.P.length - 1].y;
    w.P.forEach((q, i) => w.S[i] > w.L - 3.5 && (q.y = yE)); // 3.5 m cuối phẳng (mép bãi ở L − 1)
    p.y = yE;
  }

/* ---------------- chỉ mục không gian (lưới 16 m) ---------------- */
const CELL = 16,
  REACH = 26; // tầm ảnh hưởng tối đa (san nền: mái đào / đắp)
const GRID = new Map();
const key = (i, j) => i * 100003 + j;
for (const w of WAYS)
  for (let i = 0; i < w.P.length - 1; i++) {
    const a = w.P[i],
      b = w.P[i + 1];
    const i0 = Math.floor((Math.min(a.x, b.x) - REACH) / CELL),
      i1 = Math.floor((Math.max(a.x, b.x) + REACH) / CELL),
      j0 = Math.floor((Math.min(a.z, b.z) - REACH) / CELL),
      j1 = Math.floor((Math.max(a.z, b.z) + REACH) / CELL);
    for (let ii = i0; ii <= i1; ii++)
      for (let jj = j0; jj <= j1; jj++) {
        const k = key(ii, jj);
        (GRID.get(k) || GRID.set(k, []).get(k)).push(w, i);
      }
  }
const PADGRID = new Map();
for (const p of [...PADS, ...PARKS]) {
  const r = (p.r || Math.hypot(p.hl, p.hw)) + REACH;
  for (let ii = Math.floor((p.x - r) / CELL); ii <= Math.floor((p.x + r) / CELL); ii++)
    for (let jj = Math.floor((p.z - r) / CELL); jj <= Math.floor((p.z + r) / CELL); jj++) {
      const k = key(ii, jj);
      (PADGRID.get(k) || PADGRID.set(k, []).get(k)).push(p);
    }
}
/** khoảng cách tới mép mặt nhựa của nút / bãi đỗ (âm = bên trong) */
export function padDist(p, x, z) {
  if (p.r) return p.cut ? Math.max(Math.hypot(x - p.x, z - p.z) - p.r, (x - p.x) * p.cut.nx + (z - p.z) * p.cut.nz - p.cut.d) : Math.hypot(x - p.x, z - p.z) - p.r;
  const c = Math.cos(p.ang),
    s = Math.sin(p.ang),
    dx = x - p.x,
    dz = z - p.z,
    a = Math.abs(dx * c + dz * s) - p.hl,
    b = Math.abs(-dx * s + dz * c) - p.hw;
  return a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b);
}
const Q = { w: null, i: 0, s: 0, l: 0, y: 0, k: 'g', d: 0 };
let qx = NaN,
  qz = NaN,
  qOk = false;
/** tim tuyến gần nhất quanh (x, z) trong tầm REACH: { w, i, s, l (lệch ngang có dấu, + trái), y, k, d = |l| } hoặc null.
 *  Kết quả dùng lại cho lần gọi cùng toạ độ (walker gọi floor + surf liên tiếp). */
/** điểm đã vượt mặt phẳng đầu mút cuối tuyến (tuyến có endCut: đoạn cuối uốn cong, chiếu vào đỉnh gấp phía trong thành mặt đường ma) */
function pastEnd(w, x, z, s) {
  const P = w.P,
    n = P.length - 1;
  if (s > w.S[n] - 12) {
    const e = P[n],
      f = P[n - 1],
      L = Math.hypot(e.x - f.x, e.z - f.z) || 1;
    if (((x - e.x) * (e.x - f.x) + (z - e.z) * (e.z - f.z)) / L > 0.01) return true;
  }
  return false;
}
export function roadQ(x, z) {
  if (x === qx && z === qz) return qOk ? Q : null;
  qx = x;
  qz = z;
  qOk = false;
  const a = GRID.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
  if (!a) return null;
  let best = REACH;
  for (let n = 0; n < a.length; n += 2) {
    const w = a[n],
      i = a[n + 1],
      p = w.P[i],
      q = w.P[i + 1],
      dx = q.x - p.x,
      dz = q.z - p.z,
      L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L2));
    const ex = x - p.x - dx * t,
      ez = z - p.z - dz * t,
      d = Math.hypot(ex, ez);
    // ở đầu mút tuyến (t chạm 0 / 1 tại điểm cuối) không kéo dài ra ngoài
    if ((t == 0 && i == 0 && !w.loop) || (t == 1 && i == w.P.length - 2 && !w.loop)) {
      const along = t == 0 ? (x - p.x) * dx + (z - p.z) * dz : (x - q.x) * dx + (z - q.z) * dz;
      if ((t == 0 && along < -0.01) || (t == 1 && along > 0.01)) continue;
    }
    if (w.endCut && pastEnd(w, x, z, w.S[i] + t * Math.sqrt(L2))) continue;
    if (d < best) {
      best = d;
      Q.w = w;
      Q.i = i;
      Q.s = w.S[i] + t * Math.sqrt(L2);
      const sg = Math.sign(dz * (x - p.x) - dx * (z - p.z)) || 1;
      Q.l = sg * d;
      Q.d = d;
      Q.y = p.y + (q.y - p.y) * t;
      Q.k = t < 0.5 ? p.k : q.k;
      qOk = true;
    }
  }
  return qOk ? Q : null;
}
/** hành lang đường (mặt nhựa + 2.8 m) / nút / bãi đỗ: chừa trống cây, đá rải */
export function roadClear(x, z, pad = 0) {
  const q = roadQ(x, z);
  if (q && q.d < XS.paved + 2.8 + pad) return true;
  const a = padsNear(x, z);
  if (a) for (const p of a) if (padDist(p, x, z) < 2.5 + pad) return true;
  return false;
}
/** các nút / bãi đỗ gần (x, z) */
export function padsNear(x, z) {
  return PADGRID.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || null;
}
/** điểm trên tuyến tại s: { x, y, z, tx, tz, k } */
export function wayAt(w, s) {
  s = Math.max(0, Math.min(w.L, s));
  let lo = 0,
    hi = w.S.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (w.S[m] <= s) lo = m;
    else hi = m;
  }
  const a = w.P[lo],
    b = w.P[hi],
    L = w.S[hi] - w.S[lo] || 1,
    t = (s - w.S[lo]) / L;
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, tx: (b.x - a.x) / L, tz: (b.z - a.z) / L, k: t < 0.5 ? a.k : b.k };
}
