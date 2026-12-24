/* Hồ Núi Mây (hồ nước ngọt trên bồn trũng sườn nam Đảo núi lớn, ~110 x 85 m, mặt nước 139.2 m):
 * hình hồ, lòng hồ, bờ thoải, rãnh suối nhỏ chảy vào từ khe núi phía đông bắc, đường mòn nhánh từ đường lên đỉnh.
 * Chỉ là hàm thuần (không three.js) để mtnpatch.js gọi lúc dựng độ cao + đường mòn; phần dựng hình ở lake.js. */
import { fbm } from './util.js';
import { fallCarve, fallClear, fallTint } from './fallsite.js';
import { meander } from './meander.js';

export const LAKE = {
  x: -1597,
  z: 1036,
  L: 139.2, // mặt nước
  R: 50, // bán kính gốc (m)
  D: 4.6, // sâu nhất
  BANK: 32, // m: dải bờ được san lại quanh mép nước (phía núi: sườn thoải dần lên; phía thấp: đắp gờ 14 m)
  name: 'Hồ Núi Mây',
};
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** bán kính mép nước theo góc (hình bầu dục lượn, trục dài hướng đông - đông nam) */
export function shoreR(a) {
  return LAKE.R * (1 + 0.14 * Math.cos(2 * (a - 0.4)) + 0.06 * Math.cos(3 * a + 1.3) + 0.04 * Math.sin(5 * a + 0.5));
}
/** { r: khoảng cách tới tâm, R: bán kính bờ theo góc, e: m ngoài mép nước (âm = trong hồ), p: r/R } */
const _q = { r: 0, R: 0, e: 0, p: 0, a: 0 };
export function lakeQ(x, z) {
  const dx = x - LAKE.x,
    dz = z - LAKE.z,
    r = Math.hypot(dx, dz),
    a = Math.atan2(dz, dx),
    R = shoreR(a);
  _q.r = r;
  _q.R = R;
  _q.e = r - R;
  _q.p = r / R;
  _q.a = a;
  return _q;
}
/** đáy hồ (độ cao) tại tỉ lệ bán kính p < 1: thềm nông sát bờ rồi sâu dần, đáy gợn nhẹ */
export function bedH(x, z, p) {
  const k = Math.max(0, 1 - p * p);
  return LAKE.L - LAKE.D * Math.pow(k, 1.5) - 0.06 * (1 - k) + (fbm(x * 0.09, z * 0.09) - 0.5) * 0.5 * Math.min(1, k * 4);
}
/** mặt bờ quanh hồ (e m ngoài mép nước): bãi sỏi dốc ~11% */
const bankH = (x, z, e) => LAKE.L - 0.06 + e * 0.11 + (fbm(x * 0.15 + 3, z * 0.15) - 0.5) * 0.3 * ss(1, 6, e);

/* Suối nhỏ: từ mạch nước trong khe núi đông bắc chảy xuống, đổ vào hồ ở bờ đông bắc (thác bậc nhỏ) */
const INFLOW0 = [
  [-1553.5, 944],
  [-1555, 952],
  [-1557.5, 960],
  [-1558.5, 968],
  [-1559.5, 976],
  [-1561, 984],
  [-1563.5, 991],
  [-1566.5, 997],
  [-1570, 1003],
];
/* uốn khúc (meander.js): giữ nguyên chỗ cầu gỗ khu cắm trại (campsite.js: tim suối (-1564, 992.8)) + cửa suối vào hồ */
export const INFLOW = meander(INFLOW0, {
  seed: 2291,
  amp: 2.0,
  lobe: [10, 15],
  rmin: 4,
  pinStart: 4,
  pinEnd: 3,
  pins: [{ x: -1564, z: 992.8, r: 3, ramp: 5 }],
}).pts.map(([x, z]) => [x, z]);
/** đường mòn nhánh: từ đường lên đỉnh (khúc quanh tây bắc hồ) xuống bến gỗ bờ tây, vài khúc gấp cho đỡ dốc */
export const LAKE_TRAIL = [
  [-1650, 949],
  [-1661, 955],
  [-1671, 963],
  [-1676, 973],
  [-1672, 983],
  [-1662, 990],
  [-1655, 998],
  [-1660, 1007],
  [-1668, 1015],
  [-1668, 1025],
  [-1661, 1033],
  [-1654, 1036.5],
];
/** bến gỗ: gốc trên bờ tây, chìa vào hồ theo hướng đông */
/** sàn đi trên mặt hồ do module khác dựng (bến câu khu cắm trại...): hàm (x, z, pad) -> true nếu trên sàn (nới pad m)
 * — không chặn nước sâu dưới sàn, để trống lau sậy / súng / đá quanh sàn */
export const LAKE_DECKS = [];
export const DOCK = { x: -1652, z: 1036.5, dir: 0.05, len: 13, w: 1.7, y: LAKE.L + 0.55 };

/* suối: lấy mẫu thành đoạn thẳng, độ cao lòng suối = mặt đất trơn dọc tuyến, chỉ được đi xuống (về phía hồ) */
const IN_SEGS = [];
export const INFLOW_PTS = [];
export function buildInflow(groundH) {
  if (INFLOW_PTS.length) return INFLOW_PTS;
  const P = [];
  for (let i = 0; i < INFLOW.length - 1; i++) {
    const [ax, az] = INFLOW[i],
      [bx, bz] = INFLOW[i + 1],
      n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let k = 0; k < n; k++) P.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n });
  }
  P.push({ x: INFLOW[INFLOW.length - 1][0], z: INFLOW[INFLOW.length - 1][1] });
  // mặt nước: trung bình trượt mặt đất, đơn điệu giảm, không thấp hơn mặt hồ
  const raw = P.map((p) => groundH(p.x, p.z));
  let prev = 1e9;
  P.forEach((p, i) => {
    let s = 0,
      c = 0;
    for (let k = -6; k <= 6; k++) {
      const j = Math.max(0, Math.min(P.length - 1, i + k));
      s += raw[j];
      c++;
    }
    p.y = Math.max(LAKE.L + 0.02, Math.min(prev - 0.005, s / c - 0.35));
    prev = p.y;
  });
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[Math.min(P.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    a.tx = (b.x - a.x) / l;
    a.tz = (b.z - a.z) / l;
    a.s = i ? P[i - 1].s + Math.hypot(a.x - P[i - 1].x, a.z - P[i - 1].z) : 0;
    if (i < P.length - 1) IN_SEGS.push([a.x, a.z, a.y, b.x, b.z, b.y]);
  }
  P[P.length - 1].tx = P[P.length - 2].tx;
  P[P.length - 1].tz = P[P.length - 2].tz;
  INFLOW_PTS.push(...P);
  return P;
}
/** suối gần nhất: { d, y: mặt nước } hoặc null */
const _s = { d: 0, y: 0 };
export function inflowQ(x, z, rmax = 4) {
  if (!IN_SEGS.length || x < -1580 || x > -1544 || z < 936 || z > 1010) return null;
  let best = rmax;
  for (const [ax, az, ay, bx, bz, by] of IN_SEGS) {
    const dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz,
      t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0,
      d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) {
      best = d;
      _s.y = ay + (by - ay) * t;
    }
  }
  if (best >= rmax) return null;
  _s.d = best;
  return _s;
}

/** lớp đáy hồ + bãi sỏi dựng riêng (lake.js) phủ tới e = 6 m: mặt đất địa hình hạ xuống dưới lớp đó (không lộ qua khi ở xa) */
export const SINK = 0.3;
export const sinkAt = (e) => SINK * (1 - ss(3, 6, e));
/** Độ cao sau khi khoét hồ + rãnh suối (gọi trong mtnpatch.baseH, trước khi khoét đường mòn).
 * sink = false: mặt đáy hồ / bãi sỏi nhìn thấy (lake.js dựng lớp sỏi ở đây) */
export function lakeCarve(x, z, h, stream = false, sink = true) {
  if (Math.abs(x - LAKE.x) > 110 || Math.abs(z - LAKE.z) > 110) return stream ? fallCarve(x, z, h) : h;
  const q = lakeQ(x, z),
    e = q.e;
  if (q.e < 0) {
    // trong hồ: đáy hồ; sát mép nối trơn với bờ
    h = bedH(x, z, q.p);
  } else if (q.e < LAKE.BANK) {
    const t = bankH(x, z, q.e),
      w = Math.pow(ss(0, LAKE.BANK, q.e), 0.8);
    // bờ dốc lên phía núi: hoà dần vào mặt đất; bờ thấp: đắp tới mặt bờ (giữ nước, không lộ mép)
    h = h > t ? t + (h - t) * w : Math.max(h, t * (1 - ss(5, 14, q.e)) + h * ss(5, 14, q.e));
  }
  // rãnh suối chảy vào
  if (stream && INFLOW_PTS.length) {
    const s = inflowQ(x, z, 3.2);
    if (s) {
      const bed = s.y - 0.18 - 0.22 * (1 - ss(0, 0.7, s.d)),
        w = 1 - ss(0.7, 3.2, s.d);
      const tgt = Math.min(h, bed + Math.max(0, s.d - 0.6) * 0.55);
      h += (tgt - h) * w;
    }
  }
  // Thác Mây: suối tràn qua gờ đá bờ nam, lòng chảo + hồ chân thác (fallsite.js)
  if (stream) h = fallCarve(x, z, h);
  return sink && e < 6 ? h - sinkAt(e) : h;
}

/** để trống (cây, cỏ, hoa, đá rải): mặt hồ + dải bờ sỏi, lòng suối, bến gỗ */
export function lakeClear(x, z, pad = 0) {
  if (fallClear(x, z, pad)) return true;
  if (Math.abs(x - LAKE.x) > 100 || Math.abs(z - LAKE.z) > 110) return false;
  if (lakeQ(x, z).e < 2.5 + pad) return true;
  const s = inflowQ(x, z, 3);
  if (s && s.d < 1.6 + pad) return true;
  const c = Math.cos(DOCK.dir),
    sn = Math.sin(DOCK.dir),
    dx = x - DOCK.x,
    dz = z - DOCK.z,
    a = dx * c + dz * sn,
    b = -dx * sn + dz * c;
  return a > -4 - pad && a < DOCK.len + 2 && Math.abs(b) < DOCK.w / 2 + 1.2 + pad;
}

/* màu đỉnh địa hình quanh hồ (dưới lớp đáy hồ / bãi sỏi dựng riêng ở lake.js): bùn sẫm dưới nước, bờ ướt, sỏi khô */
const C_MUD = [0.2, 0.18, 0.13],
  C_WET = [0.32, 0.29, 0.22],
  C_GRAVEL = [0.46, 0.43, 0.37];
export function lakeTint(x, z, h, c) {
  fallTint(x, z, h, c);
  if (Math.abs(x - LAKE.x) > 100 || Math.abs(z - LAKE.z) > 110) return c;
  const q = lakeQ(x, z);
  let k = 0,
    col = C_GRAVEL;
  if (q.e < 0) {
    k = 1;
    col = C_MUD;
  } else if (q.e < 1.5) {
    k = 1;
    col = C_WET;
  } else if (q.e < 7) {
    k = 1 - ss(3.5, 7, q.e + (fbm(x * 0.3, z * 0.3) - 0.5) * 3);
  }
  const s = inflowQ(x, z, 3);
  if (s) {
    const w = 1 - ss(0.6, 2.6, s.d);
    if (w > k) {
      k = w;
      col = C_WET;
    }
  }
  if (k > 0) {
    c.r += (col[0] - c.r) * k;
    c.g += (col[1] - c.g) * k;
    c.b += (col[2] - c.b) * k;
  }
  return c;
}
