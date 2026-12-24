/* Bến cảng bờ đông nam đảo chính: vị trí, khung toạ độ, nền san phẳng, kè chắn sóng (đưa vào địa hình),
 * đường nhựa lên vòng đường mòn ngoài, mặt nạ nước lặng trong cảng (GLSL).
 * Chỉ phụ thuộc height.js để terrain.js / route.js / water.js dùng được mà không vòng lặp import.
 *
 * Hướng: ảnh docs/screens/owner-harbor-dir.png chụp từ gần đỉnh núi, minimap xoay theo hướng nhìn, chữ N ở góc dưới trái
 * (lệch ~(-48,+57) px so với tâm) => phương vị nhìn ~140° (đông nam). Theo tia 140° từ đỉnh (150,0), mép nước ở (263.2,134.8):
 * sườn thoải rừng thông xuống bãi cát, nhìn ra biển trống. Trục cảng a = hướng ra biển (140°), b = dọc bờ (dương về phía tây nam). */
import { hBase } from './height.js';

const ux = 0.6428,
  uz = 0.766, // phương vị 140°: (sin, -cos) với bắc = -z
  vx = -uz,
  vz = ux;
/** gốc: mép nước trên tia 140° từ đỉnh núi */
export const HB = {
  x: 263.2,
  z: 134.8,
  ux,
  uz,
  vx,
  vz,
  bearing: 140,
  Y: 1.8, // mặt bãi / cầu tàu (m)
  yard: { a0: -24, a1: 3, b0: -36, b1: 24 }, // bãi bê tông (mặt kè đứng ở a = 3)
  pier: { a0: 3, a1: 60, b: 2, hw: 4 }, // cầu tàu bê tông chính
  jetty: { a0: 3, a1: 26, b: -17, hw: 1.3, y: 1.45 }, // cầu gỗ nhỏ cho tàu cá (thấp hơn, dốc xuống 4 m đầu; trên triều cường +1.2 m)
  dredge: { a0: 4, a1: 84, b0: -27, b1: 28, y: -4.6 },
};
/** Container 20ft (6.06 x 2.44 x 2.59 m) trên bãi: tâm (a, b), tầng, màu sơn; r: quay 90° (dài theo b) */
export const CONTAINERS = [
  { a: -18.5, b: 6.5, lv: 0, col: [0.55, 0.17, 0.11] },
  { a: -18.5, b: 9.1, lv: 0, col: [0.13, 0.27, 0.52] },
  { a: -18.5, b: 11.7, lv: 0, col: [0.74, 0.74, 0.72] },
  { a: -18.5, b: 6.5, lv: 1, col: [0.8, 0.38, 0.1] },
  { a: -18.5, b: 9.1, lv: 1, col: [0.16, 0.36, 0.22] },
  { a: -10.5, b: 16.5, lv: 0, col: [0.13, 0.27, 0.52], r: 1 },
];
export const toW = (a, b) => [HB.x + a * ux + b * vx, HB.z + a * uz + b * vz];
export const toL = (x, z) => {
  const dx = x - HB.x,
    dz = z - HB.z;
  return [dx * ux + dz * uz, dx * vx + dz * vz];
};
/** góc quay quanh trục Y (three.js) để trục +X cục bộ của vật trỏ theo hướng (a, b) */
export const yawL = (a, b) => {
  const dx = a * ux + b * vx,
    dz = a * uz + b * vz;
  return Math.atan2(-dz, dx);
};

/* ---- Kè chắn sóng: 2 cánh cong (đá hộc + tường mũ bê tông) ---- */
function polyline(pts) {
  const P = pts.map(([a, b]) => ({ a, b }));
  let s = 0;
  P.forEach((p, i) => {
    if (i) s += Math.hypot(p.a - P[i - 1].a, p.b - P[i - 1].b);
    p.s = s;
  });
  return { P, len: s };
}
/** Cánh chính (phía đông bắc, đón sóng đông nam) cong ôm trước cảng; cánh ngắn phía tây nam; cửa cảng giữa hai đầu đê */
export const BW = [
  { id: 'main', ...polyline([[-6, -30], [12, -34], [32, -35.5], [52, -32], [69, -23.5], [82.5, -10], [89, 5], [90, 17]]), sea: -1, light: 'green' },
  { id: 'short', ...polyline([[-6, 25], [12, 29], [30, 33], [47, 33.5]]), sea: 1, light: 'red' },
];
export const BWC = { crest: 3.0, capHW: 1.9, topHW: 3.3, slope: 1.45, ramp: 12 };
/** cao độ đỉnh kè theo chiều dài (dốc từ mặt bãi lên 3 m trong 12 m đầu) */
export const crestY = (s) => HB.Y + (BWC.crest - HB.Y) * Math.min(1, Math.max(0, s / BWC.ramp));
/** điểm gần nhất trên cánh đê: { d, s, t (vector tiếp tuyến), side (dấu phía biển) } */
export function bwNear(B, a, b) {
  let best = null;
  for (let i = 1; i < B.P.length; i++) {
    const p = B.P[i - 1],
      q = B.P[i],
      ta = q.a - p.a,
      tb = q.b - p.b,
      L = Math.hypot(ta, tb),
      t = Math.max(0, Math.min(1, ((a - p.a) * ta + (b - p.b) * tb) / (L * L))),
      ca = p.a + ta * t,
      cb = p.b + tb * t,
      d = Math.hypot(a - ca, b - cb);
    if (!best || d < best.d) best = { d, s: p.s + L * t, ta: ta / L, tb: tb / L, ca, cb, cross: (a - ca) * -tb / L + (b - cb) * ta / L };
  }
  return best;
}
/** cao độ mặt kè (đá + tường mũ) tại khoảng cách d tới tim: mũ phẳng, vai đá, mái dốc 1:1.45 xuống đáy */
export function bwH(d, s) {
  const c = crestY(s);
  if (d <= BWC.capHW) return c;
  if (d <= BWC.topHW) return c - 0.18 - (d - BWC.capHW) * 0.12;
  return c - 0.18 - (BWC.topHW - BWC.capHW) * 0.12 - (d - BWC.topHW) / BWC.slope;
}

/* ---- Đường nhựa: từ sau bãi cảng lên vòng đường mòn ngoài (sườn đông nam, ~12.5 m), dốc ≤ ~12% ---- */
const ROAD_L = [
  [-21, -16],
  [-25, -30],
  [-30, -45],
  [-38, -60],
  [-50, -74],
  [-64, -85],
  [-80, -93],
  [-94, -96.5],
];
export const HARBOR_ROAD = ROAD_L.map(([a, b]) => toW(a, b));
export const ROAD = (() => {
  // lấy mẫu dày (Catmull-Rom đều) + cao độ mặt đường: theo địa hình gốc làm mượt, đầu dưới bằng mặt bãi
  const P = HARBOR_ROAD,
    out = [];
  const cr = (p0, p1, p2, p3, t) => {
    const t2 = t * t,
      t3 = t2 * t;
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  };
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)],
      p1 = P[i],
      p2 = P[i + 1],
      p3 = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < 40; k++) {
      const t = k / 40;
      out.push({ x: cr(p0[0], p1[0], p2[0], p3[0], t), z: cr(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  out.push({ x: P[P.length - 1][0], z: P[P.length - 1][1] });
  let s = 0;
  out.forEach((p, i) => {
    if (i) s += Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z);
    p.s = s;
    p.h0 = hBase(p.x, p.z);
  });
  const len = s;
  // làm mượt cao độ (cửa sổ ±10 m), đầu dưới khớp mặt bãi, đầu trên khớp địa hình
  for (const p of out) {
    let sum = 0,
      w = 0;
    for (const q of out)
      if (Math.abs(q.s - p.s) < 10) {
        const k = 1 - Math.abs(q.s - p.s) / 10;
        sum += q.h0 * k;
        w += k;
      }
    p.y = sum / w;
  }
  const yEnd = out[out.length - 1].h0;
  for (const p of out) {
    const u = p.s / len,
      lin = HB.Y + (yEnd - HB.Y) * u;
    // trộn: gần như tuyến tính (đều dốc), một phần bám địa hình cho đỡ đào đắp
    p.y = lin + (p.y - lin) * 0.2 * Math.min(1, p.s / 25, (len - p.s) / 25);
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)],
      b = out[Math.min(out.length - 1, i + 1)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out[i].tx = (b.x - a.x) / l;
    out[i].tz = (b.z - a.z) / l;
  }
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const p of out) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
  }
  return { pts: out, len, HW: 2.4, box: [x0 - 9, x1 + 9, z0 - 9, z1 + 9] };
})();
/** điểm gần nhất trên tim đường */
export function roadNear(x, z) {
  const R = ROAD;
  if (x < R.box[0] || x > R.box[1] || z < R.box[2] || z > R.box[3]) return null;
  let bi = -1,
    bd = 1e9;
  for (let i = 0; i < R.pts.length; i += 4) {
    const p = R.pts[i],
      d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  for (let i = Math.max(0, bi - 4); i <= Math.min(R.pts.length - 1, bi + 4); i++) {
    const p = R.pts[i],
      d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  const p = R.pts[bi];
  return { p, d: Math.sqrt(bd), i: bi };
}

const sm = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const BOX = (() => {
  // vùng ảnh hưởng (thế giới) để thoát sớm
  const L = [];
  for (const [a, b] of [
    [-34, -50],
    [-34, 46],
    [104, -50],
    [104, 46],
  ])
    L.push(toW(a, b));
  return [Math.min(...L.map((p) => p[0])), Math.max(...L.map((p) => p[0])), Math.min(...L.map((p) => p[1])), Math.max(...L.map((p) => p[1]))];
})();

/** Độ cao địa hình sau khi làm cảng (h: độ cao đảo chính tại x,z): san bãi, nạo vét lòng cảng, đắp kè, san nền đường */
export function harborGround(x, z, h) {
  const rn = roadNear(x, z);
  if (rn && rn.d < ROAD.HW + 7) {
    // nền đường: phẳng ngang trong 3.2 m, mái taluy mềm ra 7 m
    const w = 1 - sm(3.2, ROAD.HW + 7, rn.d);
    h = h + (rn.p.y - 0.02 - h) * w;
  }
  if (x < BOX[0] || x > BOX[1] || z < BOX[2] || z > BOX[3]) return h;
  const [a, b] = toL(x, z),
    Yd = HB.yard;
  // bãi: phẳng ở HB.Y (mặt tấm bê tông cao hơn 2 cm che kín); dải chuyển 6 m về phía đất liền / hai bên
  const da = Math.max(Yd.a0 - a, 0),
    db = Math.max(Yd.b0 - b, 0, b - Yd.b1);
  if (a < Yd.a1 + 2 && da < 7 && db < 7) {
    const t = Math.hypot(da, db),
      w = 1 - sm(0, 7, t);
    // phía biển: dưới tấm kè hạ nhanh xuống đáy để lưới thô không nhô qua mặt nước trước tường kè
    const target = a <= 0 ? HB.Y : HB.Y + (-3 - HB.Y) * Math.min(1, a / 1.5);
    h = h + (target - h) * w;
  }
  // nạo vét lòng cảng
  const D = HB.dredge;
  const wd = sm(D.a0 - 2, D.a0 + 6, a) * (1 - sm(D.a1 - 8, D.a1 + 6, a)) * sm(D.b0 - 6, D.b0 + 4, b) * (1 - sm(D.b1 - 4, D.b1 + 6, b));
  if (wd > 0 && h > D.y) h = h + (D.y - h) * wd;
  // kè chắn sóng (trên mặt bãi chỉ phần tường mũ, mái đá không trồi qua tấm bê tông)
  const onYard = a < Yd.a1 - 0.3 && b > Yd.b0 && b < Yd.b1;
  for (const B of BW) {
    const q = bwNear(B, a, b);
    if (q.d < 15 && (!onYard || q.d <= BWC.capHW)) h = Math.max(h, bwH(q.d, q.s));
  }
  return h;
}

/** Mặt nạ nước lặng (0 ngoài khơi, 1 trong lòng cảng sau đê): giảm sóng Gerstner, gợn và bọt */
export const CALM_GLSL = `float hCalm(vec2 p){vec2 d=p-vec2(${HB.x.toFixed(2)},${HB.z.toFixed(2)});
 float a=dot(d,vec2(${ux},${uz})),b=dot(d,vec2(${vx},${vz}));
 float k=smoothstep(-8.,4.,a)*(1.-smoothstep(80.,96.,a))*smoothstep(-36.,-27.,b)*(1.-smoothstep(30.,40.,b));
 k*=1.-.55*smoothstep(52.,92.,a)*smoothstep(10.,34.,b);
 return k;}`;

/** Vùng để trống (không cây / cỏ / đá) quanh bãi, cầu, kè */
export function harborClear(x, z, pad = 0) {
  if (x < BOX[0] - 4 || x > BOX[1] + 4 || z < BOX[2] - 4 || z > BOX[3] + 4) return false;
  const [a, b] = toL(x, z),
    Y = HB.yard;
  if (a > Y.a0 - 2.5 - pad && a < 100 && b > Y.b0 - 2.5 - pad && b < Y.b1 + 2.5 + pad) return true;
  for (const B of BW) if (bwNear(B, a, b).d < 14 + pad) return true;
  return false;
}

/** Tên khu vực cho bản đồ nhỏ */
export function harborArea(x, z) {
  if (x < BOX[0] || x > BOX[1] || z < BOX[2] || z > BOX[3]) return null;
  const [a, b] = toL(x, z),
    Y = HB.yard,
    P = HB.pier,
    J = HB.jetty;
  if (a > P.a0 - 0.5 && a < P.a1 && Math.abs(b - P.b) < P.hw + 0.3) return 'Cầu tàu bến cảng';
  if (a > J.a0 - 0.5 && a < J.a1 && Math.abs(b - J.b) < J.hw + 0.3) return 'Cầu gỗ tàu cá';
  for (const B of BW) if (bwNear(B, a, b).d < 4) return 'Đê chắn sóng';
  if (a > Y.a0 && a < Y.a1 && b > Y.b0 && b < Y.b1) return 'Bến cảng';
  return null;
}

/** Vẽ cảng lên ảnh nền bản đồ nhỏ (ctx đã đặt hệ toạ độ thế giới) */
export function paintHarbor(c) {
  const poly = (pts) => {
    c.beginPath();
    pts.forEach(([a, b], i) => {
      const [x, z] = toW(a, b);
      i ? c.lineTo(x, z) : c.moveTo(x, z);
    });
    c.closePath();
  };
  const Y = HB.yard,
    P = HB.pier,
    J = HB.jetty;
  // kè đá
  c.setLineDash([]);
  c.lineCap = c.lineJoin = 'round';
  for (const B of BW) {
    c.beginPath();
    B.P.forEach((p, i) => {
      const [x, z] = toW(p.a, p.b);
      i ? c.lineTo(x, z) : c.moveTo(x, z);
    });
    c.strokeStyle = 'rgba(40,36,32,.6)';
    c.lineWidth = 9;
    c.stroke();
    c.strokeStyle = '#8d8a84';
    c.lineWidth = 7.4;
    c.stroke();
    c.strokeStyle = '#c9c5bb';
    c.lineWidth = 3.6;
    c.stroke();
  }
  // bãi bê tông, cầu tàu, cầu gỗ
  c.fillStyle = 'rgba(30,26,22,.55)';
  poly([
    [Y.a0 - 0.6, Y.b0 - 0.6],
    [Y.a1 + 0.6, Y.b0 - 0.6],
    [Y.a1 + 0.6, Y.b1 + 0.6],
    [Y.a0 - 0.6, Y.b1 + 0.6],
  ]);
  c.fill();
  c.fillStyle = '#bdb8ad';
  poly([
    [Y.a0, Y.b0],
    [Y.a1, Y.b0],
    [Y.a1, Y.b1],
    [Y.a0, Y.b1],
  ]);
  c.fill();
  poly([
    [P.a0, P.b - P.hw],
    [P.a1, P.b - P.hw],
    [P.a1, P.b + P.hw],
    [P.a0, P.b + P.hw],
  ]);
  c.fill();
  c.fillStyle = '#a57a4e';
  poly([
    [J.a0, J.b - J.hw],
    [J.a1, J.b - J.hw],
    [J.a1, J.b + J.hw],
    [J.a0, J.b + J.hw],
  ]);
  c.fill();
  // container
  for (const C of CONTAINERS) {
    if (C.lv) continue;
    const ha = C.r ? 1.22 : 3.03,
      hb = C.r ? 3.03 : 1.22;
    c.fillStyle = `rgb(${C.col.map((v) => Math.round(v * 255)).join(',')})`;
    poly([
      [C.a - ha, C.b - hb],
      [C.a + ha, C.b - hb],
      [C.a + ha, C.b + hb],
      [C.a - ha, C.b + hb],
    ]);
    c.fill();
  }
  // đường nhựa
  c.beginPath();
  ROAD.pts.forEach((p, i) => (i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
  c.strokeStyle = 'rgba(30,26,22,.55)';
  c.lineWidth = ROAD.HW * 2 + 1.4;
  c.stroke();
  c.strokeStyle = '#5d5c5a';
  c.lineWidth = ROAD.HW * 2;
  c.stroke();
  // đèn đầu đê
  for (const B of BW) {
    const p = B.P[B.P.length - 1],
      [x, z] = toW(p.a, p.b);
    c.fillStyle = B.light == 'red' ? '#e0392b' : '#2fbf5a';
    c.beginPath();
    c.arc(x, z, 1.6, 0, Math.PI * 2);
    c.fill();
  }
}
