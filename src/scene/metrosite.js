/* Tàu điện ngầm M1 — dữ liệu + hình học thuần (không import three), dùng chung cho metro.js, kiểm tra (scripts/metro-check.mjs).
 * Nguồn: routes-plan.js (METRO, STATIONS.metro, STD.metro) — không đổi tuyến; chỉ:
 *  - làm trơn polyline (Catmull-Rom hướng tâm qua đúng các đỉnh, mẫu ~1 m): lệch < 0.1 m;
 *  - dời cửa lên (kiốt) ra khỏi lòng đường ô tô ở nơi toạ độ quy hoạch nằm trên đường vòng Núi Mây (xem EXIT_FIX).
 * Hệ toạ độ: x đông, z nam, y cao. "lat" = lệch ngang so với tim ray, + bên trái hướng đi (s tăng) — cùng quy ước nearest().
 *
 * Mặt cắt ga (mọi ga giống nhau):
 *   ray −28 · sân ga P = −26.9 (cao 1.1 m trên đỉnh ray, ngang sàn tàu) · trần sảnh ray P + 4.6
 *   sảnh trên (concourse) C = P + 7 · trần C + 3.4 · thang bộ 2 đợt 40 bậc 0.175 m từ sân ga lên sảnh
 *   cửa lên: giếng thang máy từ C lên kiốt kính trên mặt đất.  */
import { METRO, STATIONS, STD } from './routes-plan.js';
import { XS, padDist, padsNear, roadQ, wayAt } from './roadnet.js';
import { CLEAR_CIRCLES, CLEAR_RECTS } from './route.js';
import { ISLETS, hAt, isletH } from './terrain.js';

export const RAIL_Y = STD.metro.railY; // −28
export const PLAT_Y = RAIL_Y + 1.1; // sân ga = sàn tàu
export const HALL_H = 4.6; // trần sảnh ray (trên sân ga)
export const CONC_Y = PLAT_Y + 7; // sảnh trên
export const CONC_H = 3.4;
export const BED_Y = RAIL_Y - 0.2; // mặt bản đáy ray
export const TUBE_R = STD.metro.tubeD / 2; // 3.25
export const TUBE_YC = RAIL_Y + 1.45; // tâm ống
export const LAT_WALL = -2.6; // tường phía ray của sảnh
export const LAT_EDGE = 1.5; // mép sân ga
export const LAT_PSD = 1.66; // cửa chắn sân ga
export const LAT_BACK = 7.6; // tường sau sân ga
export const STAIR = { lat0: 4.55, lat1: 6.85, n1: 20, n2: 20, run: 0.3, land: 1.5 };
STAIR.rise = (CONC_Y - PLAT_Y) / (STAIR.n1 + STAIR.n2);
STAIR.len = (STAIR.n1 + STAIR.n2) * STAIR.run + STAIR.land; // 13.5
export const CAR = { L: 18.8, gap: 0.6, W: 2.8, n: 3, bog: 6.3, doors: [-6, 0, 6], doorW: 1.4, H: 3.75 };
CAR.pitch = CAR.L + CAR.gap;
CAR.len = CAR.n * CAR.L + (CAR.n - 1) * CAR.gap;
export const CELL = 0.5; // ô lưới sảnh trên
/* giếng thang máy (khung cục bộ của kiốt: a dọc hướng cửa F, b ngang) */
export const SHAFT = { a0: -2.5, a1: -0.5, b: 1.0, door: 0.55 }; // lòng cabin 2×2, cửa rộng 1.1
export const LOBBY = { a0: -0.5, a1: 2.5, b: 1.5 };
export const KIOSK = { a0: -2.9, a1: 2.9, b: 2.4, H: 3.1, doorW: 1.8 };

/** Độ cao mặt đất nhìn thấy: đảo chính + đảo đi bộ (hAt, gồm Núi Mây) + Hòn Tây (chưa đi bộ: theo hình đảo) */
const WEST = ISLETS.find((I) => I.id == 'west');
export function groundY(x, z) {
  let h = hAt(x, z);
  if (WEST && !WEST.walk && Math.abs(x - WEST.x) < WEST.r * 1.2 && Math.abs(z - WEST.z) < WEST.r * 1.2) h = Math.max(h, isletH(WEST, x, z));
  return h;
}

/* ---------------- tuyến làm trơn ---------------- */
function catmull(P, step = 1) {
  const out = [],
    n = P.length,
    at = (i) => (i < 0 ? [2 * P[0][0] - P[1][0], 2 * P[0][1] - P[1][1]] : i >= n ? [2 * P[n - 1][0] - P[n - 2][0], 2 * P[n - 1][1] - P[n - 2][1]] : P[i]);
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2);
    const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, 0.5);
    const t0 = 0,
      t1 = t0 + d(p0, p1),
      t2 = t1 + d(p1, p2),
      t3 = t2 + d(p2, p3);
    const L = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]),
      m = Math.max(1, Math.ceil(L / step));
    for (let k = 0; k < m; k++) {
      const t = t1 + ((t2 - t1) * k) / m,
        r = [0, 1].map((c) => {
          const A1 = ((t1 - t) / (t1 - t0)) * p0[c] + ((t - t0) / (t1 - t0)) * p1[c],
            A2 = ((t2 - t) / (t2 - t1)) * p1[c] + ((t - t1) / (t2 - t1)) * p2[c],
            A3 = ((t3 - t) / (t3 - t2)) * p2[c] + ((t - t2) / (t3 - t2)) * p3[c],
            B1 = ((t2 - t) / (t2 - t0)) * A1 + ((t - t0) / (t2 - t0)) * A2,
            B2 = ((t3 - t) / (t3 - t1)) * A2 + ((t - t1) / (t3 - t1)) * A3;
          return ((t2 - t) / (t2 - t1)) * B1 + ((t - t1) / (t2 - t1)) * B2;
        });
      out.push(r);
    }
  }
  out.push(P[n - 1].slice(0, 2));
  return out;
}
/** Tuyến M1 đã làm trơn: mảng mẫu { x, z, s, tx, tz, nx, nz } (n: pháp tuyến trái) */
export const M1 = (() => {
  const raw = catmull(METRO.pts.map((p) => [p[0], p[1]]), 1);
  const pts = [];
  let s = 0;
  for (let i = 0; i < raw.length; i++) {
    if (i) s += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]);
    pts.push({ x: raw[i][0], z: raw[i][1], s });
  }
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(pts.length - 1, i + 1)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    pts[i].tx = (b.x - a.x) / l;
    pts[i].tz = (b.z - a.z) / l;
    pts[i].nx = pts[i].tz;
    pts[i].nz = -pts[i].tx;
  }
  return { pts, L: s };
})();
const MP = M1.pts;
/** Chỉ số mẫu ngay trước s (tìm nhị phân) */
function idxAt(s) {
  let lo = 0,
    hi = MP.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (MP[m].s <= s) lo = m;
    else hi = m;
  }
  return lo;
}
/** Điểm trên tuyến tại s: { x, z, tx, tz, nx, nz } */
export function m1At(s, o = {}) {
  s = Math.max(0, Math.min(M1.L, s));
  const i = idxAt(s),
    a = MP[i],
    b = MP[Math.min(MP.length - 1, i + 1)],
    k = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
  o.x = a.x + (b.x - a.x) * k;
  o.z = a.z + (b.z - a.z) * k;
  let tx = a.tx + (b.tx - a.tx) * k,
    tz = a.tz + (b.tz - a.tz) * k;
  const l = Math.hypot(tx, tz) || 1;
  o.tx = tx / l;
  o.tz = tz / l;
  o.nx = o.tz;
  o.nz = -o.tx;
  o.s = s;
  return o;
}
/** Chiếu (x,z) lên tuyến trong khoảng [s0, s1]: { s, lat } (lat + bên trái) */
export function m1Near(x, z, s0 = 0, s1 = M1.L, o = {}) {
  const i0 = Math.max(0, idxAt(s0)),
    i1 = Math.min(MP.length - 1, idxAt(s1) + 1);
  let bd = 1e18;
  for (let i = i0; i < i1; i++) {
    const a = MP[i],
      b = MP[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      L2 = dx * dx + dz * dz || 1e-9,
      t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2)),
      qx = a.x + dx * t,
      qz = a.z + dz * t,
      d2 = (x - qx) ** 2 + (z - qz) ** 2;
    if (d2 < bd) {
      bd = d2;
      const L = Math.sqrt(L2);
      o.s = a.s + t * (b.s - a.s);
      o.lat = (dz * (x - qx) - dx * (z - qz)) / L; // trái + (cùng quy ước nearest())
    }
  }
  return o;
}
export const m1Lat = m1Near;

/* ---------------- ga ---------------- */
/** Mép ngoài cùng của công trình đường ĐÃ DỰNG (roads.js, tính từ tim tuyến): mặt nhựa 4.25 + bó vỉa 0.2 + rãnh bê tông 1.0 + gờ 0.15.
 *  Bên đắp / phẳng: hộ lan (4.8–4.9), cọc tiêu (5.0), cột đèn (5.2) đều nằm trong mép này. */
export const ROAD_EDGE = XS.paved + 0.2 + XS.ditch + 0.15; // 5.6
/** nút giao / bãi đỗ: mép mặt nhựa + bó vỉa / lan can */
const PAD_EDGE = 0.35;
/** khoảng hở tối thiểu từ mọi bộ phận kiốt (vách, mái, biển, thềm, bậc, gờ bậc) tới mép công trình đường */
export const KIOSK_GAP = 1.5;
/** thềm trước cửa kiốt quay ra đường (cùng cao độ sàn) */
const LANDING = 1.2;
/** Dời có chủ đích (ghi trong commit): side = phía đặt kiốt so với tim đường */
export const EXIT_FIX = {
  'mb.0': { side: 'sea', why: 'toạ độ quy hoạch (−1470, 478) nằm giữa lòng đường vòng Núi Mây (cách tim 2.3 m): đặt kiốt ra phía biển, ngoài mép đường + 1.5 m' },
  'mm.0': { side: 'keep', why: '(−1092, 835) cách tim đường vòng 7.2 m — nền đường 11 m chồng lên kiốt: lùi ra ngoài mép đường + 1.5 m' },
  'mm.1': { side: 'keep', why: '(−1100, 790) nằm trên lòng đường vòng (cách tim 4.2 m): lùi ra phía biển, ngoài mép đường + 1.5 m' },
};
const STN_DEF = {
  mt: { short: 'Hòn Tây', en: 'Hon Tay' },
  mb: { short: 'Bản Mây', en: 'Ban May' },
  mm: { short: 'Bến Mây', en: 'Ben May' },
  mh: { short: 'Hoàng Hôn', en: 'Hoang Hon' },
};

/** Ga ngầm: dải sảnh ray [sA, sB], sân ga [pA, pB], điểm dừng tàu sc (tâm đoàn tàu), khung sảnh trên (O, U, V) */
export const MST = STATIONS.metro.map((st, i) => {
  const q = m1Lat(st.x, st.z),
    sAnc = q.s,
    first = i == 0,
    last = i == STATIONS.metro.length - 1;
  let pA, pB;
  if (first) pA = 6;
  else if (last) pA = M1.L - 66;
  else if (st.id == 'mm') pA = sAnc - 6; // ga Bến Mây: phía tây ga là khúc cua R≈60 m — sân ga dồn về phía đông (vẫn chứa điểm neo)
  else pA = sAnc - 30;
  pB = pA + STD.metro.platformL;
  const sA = first ? 0 : pA - 6,
    sB = last ? M1.L : pB + 6,
    sc = (pA + pB) / 2;
  // khung sảnh trên: gốc ở tim ray tại sc, U theo tiếp tuyến, V sang trái (phía sân ga)
  const o = m1At(sc),
    F = { ox: o.x, oz: o.z, ux: o.tx, uz: o.tz, vx: o.nx, vz: o.nz };
  return { ...st, ...STN_DEF[st.id], idx: i, sAnc, pA, pB, sA, sB, sc, first, last, F };
});
/** khung -> thế giới */
export const fW = (F, u, v) => ({ x: F.ox + F.ux * u + F.vx * v, z: F.oz + F.uz * u + F.vz * v });
/** thế giới -> khung */
export const fL = (F, x, z) => {
  const dx = x - F.ox,
    dz = z - F.oz;
  return { u: dx * F.ux + dz * F.uz, v: dx * F.vx + dz * F.vz };
};

/* ---- sảnh trên: chữ nhật + hành lang tới từng giếng thang máy (lưới ô 0.5 m trong khung ga) ---- */
export const CONC = { u0: -20, u1: 20, v0: -4.5, v1: 11.5 };
// lỗ cầu thang (khung ga): thang lên theo +U, tới mặt sảnh ở u = len/2
// (bám lưới 0.5 m; bậc cuối của thang [6.45, 6.75] nằm dưới mép sàn sảnh cùng cao độ)
export const HOLE = { u0: -4.5, u1: 6.5, v0: 4.5, v1: 7.0 };
// khu trả tiền (trong cửa soát vé) quanh lỗ thang
export const PAID = { u0: -5.5, u1: 10, v0: 2.5, v1: 9.0 };
export const GATES = { u: PAID.u1, v0: PAID.v0, v1: PAID.v1, n: 4 }; // 4 tủ soát vé, 3 lối qua + 2 lối sát lan can

function snap(v) {
  return Math.round(v / CELL) * CELL;
}
/** Vết bằng của kiốt (khung cục bộ a, b): vách + mái chìa (−0.22..+0.82, ±0.42) + biển trên mái + thềm + bậc + gờ bậc */
export function kioskBox(k) {
  const out = k.apron + k.steps.length * 0.32;
  return { a0: KIOSK.a0 - 0.25, a1: Math.max(KIOSK.a1 + 0.85, KIOSK.a1 + out + 0.1), b: KIOSK.b + 0.45 };
}
/** điểm mẫu (thế giới) phủ vết bằng của kiốt, bước ≤ 0.25 m */
export function kioskFoot(k) {
  const B = kioskBox(k),
    pts = [],
    na = Math.ceil((B.a1 - B.a0) / 0.25),
    nb = Math.ceil((2 * B.b) / 0.25);
  for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) pts.push(kioskW(k, B.a0 + ((B.a1 - B.a0) * i) / na, -B.b + (2 * B.b * j) / nb));
  return pts;
}
/** Khoảng hở nhỏ nhất từ vết kiốt tới mép công trình đường đã dựng (tuyến roadnet + nút / bãi đỗ):
 *  { d, x, z (điểm vết gần nhất), nx, nz (hướng từ đường ra điểm đó), what } */
export function kioskClear(k) {
  const r = { d: 1e9, x: 0, z: 0, nx: 0, nz: 0, what: '' };
  for (const p of kioskFoot(k)) {
    const q = roadQ(p.x, p.z);
    if (q) {
      const d = q.d - ROAD_EDGE;
      if (d < r.d) {
        const c = wayAt(q.w, q.s),
          dx = p.x - c.x,
          dz = p.z - c.z,
          l = Math.hypot(dx, dz) || 1;
        Object.assign(r, { d, x: p.x, z: p.z, nx: dx / l, nz: dz / l, what: q.w.id + ' s=' + q.s.toFixed(0) });
      }
    }
    for (const pd of padsNear(p.x, p.z) || []) {
      const d = padDist(pd, p.x, p.z) - PAD_EDGE;
      if (d < r.d) {
        const dx = p.x - pd.x,
          dz = p.z - pd.z,
          l = Math.hypot(dx, dz) || 1;
        Object.assign(r, { d, x: p.x, z: p.z, nx: dx / l, nz: dz / l, what: 'nút/bãi ' + (pd.id || '') });
      }
    }
  }
  return r;
}
/** Chọn chỗ đặt kiốt: dời khỏi đường (theo tim đường ĐÃ DỰNG — roadnet.js, có đoạn dời cục bộ so với quy hoạch, không theo polyline
 *  quy hoạch), rồi đẩy dần ra xa tới khi mọi bộ phận cách mép công trình đường ≥ KIOSK_GAP. */
function placeKiosk(st, e, j) {
  const key = st.id + '.' + j,
    fix = EXIT_FIX[key];
  let x = e.x,
    z = e.z,
    road = null;
  const r0 = roadQ(x, z);
  if (r0 && r0.d < ROAD_EDGE + KIOSK_GAP + 2 * KIOSK.a1) {
    const P0 = r0.w.P[r0.i],
      P1 = r0.w.P[r0.i + 1],
      ry = r0.y,
      dx = P1.x - P0.x,
      dz = P1.z - P0.z,
      L = Math.hypot(dx, dz) || 1,
      tx = dx / L,
      tz = dz / L,
      t = Math.max(0, Math.min(1, ((x - P0.x) * dx + (z - P0.z) * dz) / (L * L))),
      qx = P0.x + dx * t,
      qz = P0.z + dz * t;
    let nx = x - qx,
      nz = z - qz;
    const nl = Math.hypot(nx, nz);
    if (nl > 0.3) ((nx /= nl), (nz /= nl));
    else ((nx = tz), (nz = -tx));
    if (fix && fix.side == 'sea') {
      // phía thấp hơn (biển)
      const hA = groundY(qx + tz * 10, qz - tx * 10),
        hB = groundY(qx - tz * 10, qz + tx * 10);
      if (hA < hB) ((nx = tz), (nz = -tx));
      else ((nx = -tz), (nz = tx));
    }
    const d0 = fix && fix.side == 'sea' ? 0 : nl,
      dMin = ROAD_EDGE + KIOSK_GAP + KIOSK.b;
    if (d0 < dMin) ((x = qx + nx * dMin), (z = qz + nz * dMin));
    road = { y: ry, nx, nz };
    // đường nằm trong hào thấp hơn hẳn mặt đất chỗ kiốt: không quay cửa ra đường (bậc sẽ chạy xuống tận lòng đường)
    if (ry < groundY(x, z) - 1.2) road = null;
  }
  let k = null;
  for (let it = 0; it < 60; it++) {
    k = buildKiosk(st, e, j, key, x, z, road);
    const c = kioskClear(k);
    k.clear = c;
    if (c.d >= KIOSK_GAP + 0.01) break;
    const m = KIOSK_GAP - c.d + 0.12;
    x = k.x + c.nx * m;
    z = k.z + c.nz * m;
  }
  return k;
}
/** Dựng dữ liệu kiốt tại (x, z): bám lưới khung ga, hướng cửa (±U, ±V), cao độ sàn, thềm + bậc */
function buildKiosk(st, e, j, key, x, z, road) {
  const F = st.F;
  // khung ga, bám lưới
  const l = fL(F, x, z),
    u = snap(l.u),
    v = snap(l.v);
  const W = fW(F, u, v);
  x = W.x;
  z = W.z;
  // 4 hướng cửa
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const dw = (d) => ({ x: F.ux * d[0] + F.vx * d[1], z: F.uz * d[0] + F.vz * d[1] }); // hướng thế giới
  let best = null;
  for (const d of dirs) {
    const w = dw(d);
    let sc;
    if (road) sc = w.x * -road.nx + w.z * -road.nz; // quay cửa về phía đường
    else sc = groundY(x + w.x * (KIOSK.a1 + 1.5), z + w.z * (KIOSK.a1 + 1.5)); // phía đất cao nhất (ít bậc nhất)
    if (!best || sc > best.sc) best = { d, w, sc };
  }
  const fx = best.w.x,
    fz = best.w.z,
    bx = -fz,
    bz = fx;
  // cao độ sàn: trên điểm đất cao nhất của vết kiốt (+ thềm trước cửa nếu quay ra đường)
  const apron = road ? LANDING : 0;
  let gMax = -1e9,
    gMin = 1e9;
  for (let a = KIOSK.a0; a <= KIOSK.a1 + apron + 1e-6; a += (KIOSK.a1 + apron - KIOSK.a0) / 8)
    for (let b = -KIOSK.b; b <= KIOSK.b + 1e-6; b += KIOSK.b / 3) {
      const g = groundY(x + fx * a + bx * b, z + fz * a + bz * b);
      gMax = Math.max(gMax, g);
      gMin = Math.min(gMin, g);
    }
  const fy = gMax + 0.15;
  // bậc xuống mặt đất trước cửa / thềm
  const steps = [];
  {
    const rise = 0.17,
      run = 0.32;
    let y = fy,
      a = KIOSK.a1 + apron;
    for (let n = 0; n < 40; n++) {
      const tgt = groundY(x + fx * (a + run / 2), z + fz * (a + run / 2));
      if (y - tgt < 0.2) break;
      y = Math.max(tgt, y - rise);
      steps.push({ a0: a, a1: a + run, y });
      a += run;
    }
  }
  return { st: st.id, j, key, x, z, u, v, fu: best.d[0], fv: best.d[1], fx, fz, bx, bz, fy, gMin, gMax, apron, steps, road, plan: { x: e.x, z: e.z }, note: e.note };
}
for (const st of MST) {
  st.exits = st.exits.map((e, j) => placeKiosk(st, e, j));
  for (const k of st.exits) {
    const c = kioskW(k, (KIOSK.a0 + KIOSK.a1) / 2 + (k.apron + k.steps.length * 0.32) / 2, 0),
      len = KIOSK.a1 - KIOSK.a0 + k.apron + k.steps.length * 0.32;
    // chừa cây quanh kiốt (tán cây lớn trùm lên mái / che cửa): 3.5 m trước-sau, 3 m hai bên
    CLEAR_RECTS.push({ x: c.x, z: c.z, hx: len / 2 + 3.5, hz: KIOSK.b + 3, rot: Math.atan2(k.fz, k.fx) });
    CLEAR_CIRCLES.push({ x: k.x, z: k.z, r: 1 });
  }
}
/** toạ độ kiốt (a theo hướng cửa, b ngang: b+ = (−fz, fx)) -> thế giới */
export function kioskW(k, a, b) {
  return { x: k.x + k.fx * a + k.bx * b, z: k.z + k.fz * a + k.bz * b };
}
export function kioskL(k, x, z) {
  const dx = x - k.x,
    dz = z - k.z;
  return { a: dx * k.fx + dz * k.fz, b: dx * k.bx + dz * k.bz };
}

/* ---- lưới sảnh trên mỗi ga: 1 = sàn, 2 = lỗ cầu thang, 3 = giếng (đặc, tường bao) ---- */
for (const st of MST) {
  let u0 = CONC.u0,
    u1 = CONC.u1,
    v0 = CONC.v0,
    v1 = CONC.v1;
  for (const k of st.exits) {
    u0 = Math.min(u0, k.u - 6);
    u1 = Math.max(u1, k.u + 6);
    v0 = Math.min(v0, k.v - 6);
    v1 = Math.max(v1, k.v + 6);
  }
  const G = { u0: Math.floor(u0), v0: Math.floor(v0) };
  G.nu = Math.ceil((u1 - G.u0) / CELL);
  G.nv = Math.ceil((v1 - G.v0) / CELL);
  G.c = new Uint8Array(G.nu * G.nv);
  const fillR = (a0, a1, b0, b1, val, over = true) => {
    // ô có tâm trong [a0,a1]×[b0,b1] (khung ga)
    const i0 = Math.max(0, Math.ceil((a0 - G.u0) / CELL - 0.5)),
      i1 = Math.min(G.nu - 1, Math.floor((a1 - G.u0) / CELL - 0.5)),
      j0 = Math.max(0, Math.ceil((b0 - G.v0) / CELL - 0.5)),
      j1 = Math.min(G.nv - 1, Math.floor((b1 - G.v0) / CELL - 0.5));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const q = j * G.nu + i;
        if (over || !G.c[q]) G.c[q] = val;
      }
  };
  G.fill = fillR;
  fillR(CONC.u0, CONC.u1, CONC.v0, CONC.v1, 1);
  st.corr = [];
  // giếng + sảnh chờ thang máy + hành lang chữ L tới sảnh
  for (const k of st.exits) {
    const S = (a, b) => ({ u: k.u + k.fu * a - k.fv * b, v: k.v + k.fv * a + k.fu * b }); // a theo hướng cửa, b ngang (khung ga)
    const R = (a0, a1, b0, b1) => {
      const p = S(a0, b0),
        q = S(a1, b1);
      return [Math.min(p.u, q.u), Math.max(p.u, q.u), Math.min(p.v, q.v), Math.max(p.v, q.v)];
    };
    k.shaftR = R(SHAFT.a0 - 0.25, SHAFT.a1, -SHAFT.b - 0.25, SHAFT.b + 0.25);
    const lob = R(LOBBY.a0, LOBBY.a1, -LOBBY.b, LOBBY.b);
    fillR(...lob, 1);
    // hành lang: ra thêm 1 m theo hướng cửa rồi chữ L tới điểm gần nhất của chữ nhật sảnh
    const p0 = S(LOBBY.a1 - 1.5, 0),
      p1 = S(LOBBY.a1 + 1.0, 0);
    const tu = Math.max(CONC.u0 + 2, Math.min(CONC.u1 - 2, p1.u)),
      tv = Math.max(CONC.v0 + 2, Math.min(CONC.v1 - 2, p1.v));
    const hit = (a, b) => {
      // đoạn thẳng trục a->b có cắt giếng (nới 1.7 m)?
      const [x0, x1, y0, y1] = k.shaftR,
        m = 1.6,
        lu0 = Math.min(a.u, b.u) - m,
        lu1 = Math.max(a.u, b.u) + m,
        lv0 = Math.min(a.v, b.v) - m,
        lv1 = Math.max(a.v, b.v) + m;
      return lu0 < x1 && lu1 > x0 && lv0 < y1 && lv1 > y0;
    };
    let path = null;
    const cands = [
      [p0, p1, { u: p1.u, v: tv }, { u: tu, v: tv }],
      [p0, p1, { u: tu, v: p1.v }, { u: tu, v: tv }],
    ];
    for (const c of cands) if (!hit(c[1], c[2]) && !hit(c[2], c[3])) (path = c), 0;
    if (!path) {
      // vòng qua bên hông giếng
      const side = S(LOBBY.a1 + 1.0, 4);
      path = [p0, p1, side, { u: side.u, v: tv }, { u: tu, v: tv }];
    }
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      fillR(Math.min(a.u, b.u) - 1.5, Math.max(a.u, b.u) + 1.5, Math.min(a.v, b.v) - 1.5, Math.max(a.v, b.v) + 1.5, 1);
    }
    st.corr.push({ k, path });
  }
  for (const k of st.exits) fillR(...k.shaftR, 3);
  fillR(HOLE.u0, HOLE.u1, HOLE.v0, HOLE.v1, 2);
  st.G = G;
}
/** ô lưới tại (u,v) khung ga */
export function cellAt(G, u, v) {
  const i = Math.floor((u - G.u0) / CELL),
    j = Math.floor((v - G.v0) / CELL);
  if (i < 0 || j < 0 || i >= G.nu || j >= G.nv) return 0;
  return G.c[j * G.nu + i];
}

/* ---------------- lịch chạy tàu (một đoàn, chạy con thoi) ---------------- */
export const RUN = { vmax: 22, acc: 1.0, dec: 1.1, dwell: 22, dwellEnd: 32, doorT: 2.4 };
/** dãy pha: { t0, t1, kind: 'dwell'|'move', a, b (s), st } — một chu kỳ đi + về */
export const TIMETABLE = (() => {
  const stops = MST.map((s) => s.sc),
    order = [0, 1, 2, 3, 2, 1],
    ph = [];
  let t = 0;
  for (let k = 0; k < order.length; k++) {
    const i = order[k],
      j = order[(k + 1) % order.length],
      end = i == 0 || i == 3;
    const dw = end ? RUN.dwellEnd : RUN.dwell;
    ph.push({ t0: t, t1: t + dw, kind: 'dwell', a: stops[i], b: stops[i], st: i, next: j, dir: Math.sign(stops[j] - stops[i]) });
    t += dw;
    const D = Math.abs(stops[j] - stops[i]),
      v = RUN.vmax,
      ta = v / RUN.acc,
      td = v / RUN.dec,
      da = (v * ta) / 2,
      dd = (v * td) / 2;
    let T, prof;
    if (da + dd <= D) {
      const tc = (D - da - dd) / v;
      T = ta + tc + td;
      prof = { v, ta, tc, td };
    } else {
      const vp = Math.sqrt((2 * D * RUN.acc * RUN.dec) / (RUN.acc + RUN.dec));
      prof = { v: vp, ta: vp / RUN.acc, tc: 0, td: vp / RUN.dec };
      T = prof.ta + prof.td;
    }
    ph.push({ t0: t, t1: t + T, kind: 'move', a: stops[i], b: stops[j], from: i, st: j, prof, D, dir: Math.sign(stops[j] - stops[i]) });
    t += T;
  }
  return { ph, T: t };
})();
/** Trạng thái đoàn tàu tại thời điểm t (giây): { s (tâm đoàn), v, dir (+1/−1 hướng chạy), door (0..1 mở), st (ga đang đỗ / sắp tới), phase } */
export function trainAt(t, o = {}) {
  const T = TIMETABLE.T,
    tt = ((t % T) + T) % T;
  let ph = TIMETABLE.ph[0];
  for (const p of TIMETABLE.ph)
    if (tt >= p.t0 && tt < p.t1) {
      ph = p;
      break;
    }
  const u = tt - ph.t0;
  o.phase = ph;
  o.dir = ph.dir || 1;
  if (ph.kind == 'dwell') {
    o.s = ph.a;
    o.v = 0;
    o.st = ph.st;
    const dur = ph.t1 - ph.t0;
    o.door = Math.min(1, Math.max(0, (u - 1.2) / RUN.doorT), Math.max(0, (dur - 3 - u) / RUN.doorT));
    o.left = ph.t1 - tt; // giây còn lại trước khi chạy
  } else {
    const p = ph.prof;
    let d, v;
    if (u < p.ta) ((v = RUN.acc * u), (d = 0.5 * RUN.acc * u * u));
    else if (u < p.ta + p.tc) ((v = p.v), (d = (p.v * p.ta) / 2 + p.v * (u - p.ta)));
    else {
      const w = Math.min(p.td, u - p.ta - p.tc);
      v = p.v - RUN.dec * w;
      d = (p.v * p.ta) / 2 + p.v * p.tc + p.v * w - 0.5 * RUN.dec * w * w;
    }
    o.s = ph.a + ph.dir * Math.min(d, ph.D);
    o.v = v * ph.dir;
    o.st = ph.st;
    o.door = 0;
    o.left = ph.t1 - tt;
  }
  o.tt = tt;
  return o;
}
/** Giây tới lúc tàu dừng ở ga i (đang đỗ: 0) + hướng tàu đi tiếp (để bảng điện tử ghi điểm đến) */
export function etaAt(t, i) {
  const T = TIMETABLE.T,
    tt = ((t % T) + T) % T;
  let best = 1e9,
    dir = 0;
  for (const off of [0, T])
    for (const p of TIMETABLE.ph)
      if (p.kind == 'dwell' && p.st == i) {
        const a = p.t0 + off - tt,
          b = p.t1 + off - tt;
        if (b < 0) continue;
        const e = Math.max(0, a);
        if (e < best) ((best = e), (dir = p.dir));
      }
  return { eta: best, dir };
}
