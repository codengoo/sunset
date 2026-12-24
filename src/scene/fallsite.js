/* Thác Mây (hồ Núi Mây tràn qua gờ đá bờ nam -> suối thác ghềnh ~55 m -> đổ xuống vách đá ~30 m vào hồ nhỏ chân thác
 * trong lòng chảo đá mở về phía nam -> suối chảy xuống biển). Hàm thuần: hình lòng chảo, hồ chân thác, hốc sau màn nước,
 * hai đoạn suối, bậc đá xuống chân thác. Dựng hình ở falls.js; khoét địa hình gọi từ lakesite.lakeCarve. */
import { fbm } from './util.js';
import { meander } from './meander.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** gờ thác (mép vách, giữa dòng), tâm lòng chảo / hồ chân thác, bán kính vách / hồ, mặt nước hồ chân thác */
export const FALL = {
  x: -1606,
  z: 1141,
  cx: -1606,
  cz: 1154,
  RW: 13, // vách đá (vòng cung phía bắc), gờ thác nằm trên vách
  RP: 10.6, // mặt nước hồ chân thác
  YP: 77.5,
  name: 'Thác Mây',
};
FALL.YL = FALL.YP + 0.5; // bờ đá quanh hồ chân thác (đi được)
/** hốc sau màn nước: nửa rộng, cao trần, độ lõm vào vách */
export const ALC = { hw: 2.9, h: 2.9, depth: 1.6 };
/** mặt sàn hốc */
ALC.y = FALL.YL + 0.05;

/* Suối trên: từ hồ (trong lòng hồ) qua gờ đá bờ nam, ghềnh xuống tới gờ thác. Ghềnh dốc: uốn nhẹ (meander.js),
 * giữ nguyên đoạn trong hồ + đoạn cuối trước gờ thác (lan can bắc qua) */
const UPPER0 = [
  [-1600, 1078],
  [-1600, 1086],
  [-1601, 1094],
  [-1602.5, 1102],
  [-1604, 1110],
  [-1605, 1118],
  [-1605.6, 1126],
  [-1606, 1133],
  [-1606, 1141.3],
];
export const UPPER = meander(UPPER0, { seed: 4407, amp: 1.3, lobe: [9, 14], rmin: 5, pinStart: 9, pinEnd: 11 }).pts.map(([x, z]) => [x, z]);
/* Suối dưới: từ cửa hồ chân thác xuống biển (cắt đường mòn ven biển gần z 1312). Uốn khúc khi ra khỏi lòng chảo;
 * neo chỗ cầu ván đường ven biển (cầu tự đặt theo chỗ cắt) */
const LOWER0 = [
  [-1606, 1163],
  [-1606.5, 1170],
  [-1607.5, 1180],
  [-1607.5, 1190],
  [-1606, 1200],
  [-1603, 1211],
  [-1600, 1222],
  [-1598, 1234],
  [-1597.5, 1246],
  [-1598, 1258],
  [-1599, 1270],
  [-1600, 1282],
  [-1600.5, 1294],
  [-1601, 1306],
  [-1601, 1318],
  [-1601, 1336],
];
export const LOWER = meander(LOWER0, {
  seed: 5521,
  amp: 2.8,
  lobe: [12, 19],
  rmin: 4,
  pinStart: 16,
  pinEnd: 5,
  pins: [{ x: -1601, z: 1312, r: 3, ramp: 6 }],
}).pts.map(([x, z]) => [x, z]);
/* Lối bậc đá từ bờ đông suối trên (cao nguyên ~121 m) gấp khúc men sườn đông xuống, vào lòng chảo chân thác từ đông nam */
export const STEPS_PATH = [
  [-1597, 1125],
  [-1590, 1138],
  [-1567, 1153],
  [-1590, 1152],
  [-1572, 1172],
  [-1592, 1170],
  [-1598.5, 1165.5],
];
/** dòng chảy lấy mẫu: { P: [{x,z,y,tx,tz,s}], segs, q(x,z,rmax) -> {d, y, t} | null } */
function makeStream(pts, groundH, { y0 = null, yEnd = null, minY = -1e9, win = 6, drop = 0.35, hold = null }) {
  const P = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1],
      n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5);
    for (let k = 0; k < n; k++) P.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n });
  }
  P.push({ x: pts[pts.length - 1][0], z: pts[pts.length - 1][1] });
  const raw = P.map((p) => (hold && hold(p.x, p.z) ? y0 + drop : groundH(p.x, p.z)));
  let prev = y0 != null ? y0 : 1e9;
  P.forEach((p, i) => {
    let s = 0,
      c = 0;
    for (let k = -win; k <= win; k++) {
      s += raw[Math.max(0, Math.min(P.length - 1, i + k))];
      c++;
    }
    let y = Math.min(prev - 0.004, s / c - drop);
    if (y0 != null && (i == 0 || (hold && hold(p.x, p.z)))) y = y0;
    p.y = Math.max(minY, y);
    prev = p.y;
  });
  if (yEnd != null) {
    // kéo đoạn cuối xuống đúng yEnd (mép thác)
    const n = Math.min(P.length, 16);
    for (let k = 0; k < n; k++) {
      const i = P.length - n + k,
        w = k / (n - 1);
      P[i].y = Math.min(P[i].y, P[i].y * (1 - w) + yEnd * w);
    }
  }
  const segs = [];
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[Math.min(P.length - 1, i + 1)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    a.tx = i < P.length - 1 ? (b.x - a.x) / l : P[i - 1].tx;
    a.tz = i < P.length - 1 ? (b.z - a.z) / l : P[i - 1].tz;
    a.s = i ? P[i - 1].s + Math.hypot(a.x - P[i - 1].x, a.z - P[i - 1].z) : 0;
    if (i < P.length - 1) segs.push([a.x, a.z, a.y, b.x, b.z, b.y]);
    x0 = Math.min(x0, a.x);
    x1 = Math.max(x1, a.x);
    z0 = Math.min(z0, a.z);
    z1 = Math.max(z1, a.z);
  }
  const R = { d: 0, y: 0, t: 0 };
  const q = (x, z, rmax = 4) => {
    if (x < x0 - rmax || x > x1 + rmax || z < z0 - rmax || z > z1 + rmax) return null;
    let best = rmax,
      bi = -1,
      bt = 0;
    for (let k = 0; k < segs.length; k++) {
      const [ax, az, , bx, bz] = segs[k],
        dx = bx - ax,
        dz = bz - az,
        l2 = dx * dx + dz * dz,
        t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0,
        d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) {
        best = d;
        bi = k;
        bt = t;
      }
    }
    if (bi < 0) return null;
    const sg = segs[bi];
    R.d = best;
    R.y = sg[2] + (sg[5] - sg[2]) * bt;
    R.t = (bi + bt) / segs.length;
    return R;
  };
  return { P, segs, q };
}

export const FS = { upper: null, lower: null, steps: null };
/** dựng hai đoạn suối + bậc đá theo mặt đất (gọi một lần lúc khởi tạo, sau khi có mặt đất hồ) */
export function buildFalls(groundH, lakeL, inLake = null) {
  if (FS.upper) return FS;
  FS.upper = makeStream(UPPER, groundH, { y0: lakeL, win: 5, drop: 0.3, hold: inLake });
  FALL.lipY = FS.upper.P[FS.upper.P.length - 1].y;
  FS.lower = makeStream(LOWER, groundH, { y0: FALL.YP - 0.05, minY: -0.3, win: 6, drop: 0.45 });
  buildSteps(groundH);
  return FS;
}

/* bậc đá: bám theo dốc thật (trơn ±3 m, chỉ đi xuống), mỗi bậc hạ RISE, mặt bậc dài tối thiểu MINRUN; đoạn thoải là đường lát phẳng */
const RISE = 0.17,
  MINRUN = 0.3;
function buildSteps(groundH) {
  const P = [];
  for (let i = 0; i < STEPS_PATH.length - 1; i++) {
    const [ax, az] = STEPS_PATH[i],
      [bx, bz] = STEPS_PATH[i + 1],
      n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05);
    for (let k = 0; k < n; k++) P.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n });
  }
  P.push({ x: STEPS_PATH[STEPS_PATH.length - 1][0], z: STEPS_PATH[STEPS_PATH.length - 1][1] });
  let s = 0;
  P.forEach((p, i) => {
    if (i) s += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z);
    p.s = s;
  });
  const L = s,
    y1 = FALL.YL + 0.02,
    raw = P.map((p, i) => (i % 10 == 0 ? groundH(p.x, p.z) : 0));
  for (let i = 0; i < P.length; i++) if (i % 10) raw[i] = raw[i - (i % 10)];
  // mặt mục tiêu: trung bình trượt ±3 m, không thấp hơn đáy lòng chảo, còn đủ chỗ xuống tới đáy ở cuối (thiếu thì nới dần)
  const W = 60,
    avg = P.map((p, i) => {
      let a = 0,
        c = 0;
      for (let k = -W; k <= W; k += 5) {
        a += raw[Math.max(0, Math.min(P.length - 1, i + k))];
        c++;
      }
      return a / c;
    });
  let y0, y, cuts;
  for (let fk = 0.92; fk > 0.3; fk -= 0.06) {
    const tg = P.map((p, i) => Math.max(y1, Math.min(avg[i], y1 + ((L - p.s) / MINRUN) * RISE * fk)));
    y0 = tg[0];
    y = y0;
    cuts = [];
    let last = -1e9;
    P.forEach((p, i) => {
      if (tg[i] < y - RISE * 0.5 && p.s - last >= MINRUN && y - RISE > y1 - 0.06) {
        y -= RISE;
        last = p.s;
        cuts.push(p.s);
      }
    });
    if (y - RISE <= y1 - 0.06) break;
  }
  FS.steps = { P, L, y0, y1: y, cuts, rise: RISE };
}
/** độ cao mặt lối tại chiều dài s */
export function stepY(s) {
  const S = FS.steps,
    C = S.cuts;
  let lo = 0,
    hi = C.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (C[m] <= s) lo = m + 1;
    else hi = m;
  }
  return S.y0 - lo * S.rise;
}
/** điểm gần nhất trên lối bậc: { d (khoảng cách ngang tới tim lối), y (mặt bậc), s } hoặc null */
const _sq = { d: 0, y: 0, s: 0 };
export function stepQ(x, z, rmax = 3) {
  const S = FS.steps;
  if (!S || x < -1602 - rmax || x > -1567 + rmax || z < 1125 - rmax || z > 1172 + rmax) return null;
  let best = rmax,
    bs = 0;
  const P = S.P;
  for (let i = 0; i < P.length - 10; i += 10) {
    const a = P[i],
      b = P[i + 10],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l2 = dx * dx + dz * dz,
      t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0,
      d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (d < best) {
      best = d;
      bs = a.s + (b.s - a.s) * t;
    }
  }
  if (best >= rmax) return null;
  _sq.d = best;
  _sq.s = bs;
  _sq.y = stepY(bs);
  return _sq;
}

/** hốc sau màn nước: mặt vách lõm sâu thêm ALC.depth sau màn nước, |l| < hw (l = x - FALL.x) */
export const alcW = (x, z) => (z < FALL.cz ? 1 - ss(ALC.hw - 0.6, ALC.hw + 0.4, Math.abs(x - FALL.x)) : 0);
/** bán kính khoét lòng chảo theo hướng (rộng hơn vách đá falls.js để mặt địa hình dốc nằm sau vách) */
export const carveR = (x, z) => FALL.RW + 1.8 + 1.8 * alcW(x, z);
/** lòng chảo + hồ chân thác (chưa có suối, chưa khoét hốc) */
function gorge(x, z, h) {
  const u = z - FALL.cz,
    v = x - FALL.cx,
    d = Math.hypot(u, v);
  if (d > FALL.RW + 16) return h;
  const { RP, YP, YL } = FALL,
    open = ss(0.5, 0.82, u / Math.max(d, 1e-3)), // 1 ở phía nam (cửa lòng chảo, ±35°), 0 phía vách (vòng cung ±120° quanh hướng bắc)
    nz = (fbm(x * 0.4, z * 0.4) - 0.5) * 0.25;
  let bed;
  if (d < RP) bed = YP - 0.25 - 2.6 * Math.pow(1 - (d / RP) ** 2, 0.8) + nz * (d / RP);
  else bed = YL + (d - RP) * 0.07 + nz * 0.6;
  // phía vách: trong vòng RW là lòng chảo, ngoài là mặt đất cũ (vách đá falls.js che bậc dựng đứng)
  const wall = d < carveR(x, z) ? bed : h;
  // phía cửa nam: bờ đá thấp giữ nước rồi thoải dần ra theo mặt đất
  let op;
  if (d < RP) op = bed;
  else if (d < RP + 2.6) op = Math.max(Math.min(h, YL + (d - RP) * 0.25), YL);
  else op = Math.min(h, YL + 0.65 + (d - RP - 2.6) * 0.55);
  return wall + (op - wall) * open;
}
/** khoét địa hình Thác Mây: lòng chảo, rãnh hai đoạn suối, bậc đá */
export function fallCarve(x, z, h) {
  if (x < -1650 || x > -1560 || z < 1070 || z > 1345) return h;
  h = gorge(x, z, h);
  const { upper, lower, steps } = FS;
  for (const S of [upper, lower]) {
    if (!S) continue;
    const q = S.q(x, z, 3.4);
    if (!q) continue;
    const w0 = S == upper ? 0.9 : 1.0,
      bed = q.y - 0.18 - 0.28 * (1 - ss(0, w0, q.d)),
      w = 1 - ss(w0, 3.4, q.d),
      tgt = Math.min(h, bed + Math.max(0, q.d - w0) * 0.5);
    h += (tgt - h) * w;
  }
  if (steps) {
    const q = stepQ(x, z, 2.6);
    if (q) {
      const w = 1 - ss(0.75, 2.6, q.d),
        tgt = q.y - 0.3;
      h += (tgt - h) * w;
    }
  }
  return h;
}

/** để trống (cây, cỏ, đá rải): lòng chảo + gờ vách, hai đoạn suối, lối bậc đá */
export function fallClear(x, z, pad = 0) {
  if (x < -1650 || x > -1560 || z < 1070 || z > 1345) return false;
  const d = Math.hypot(x - FALL.cx, z - FALL.cz);
  if (d < carveR(x, z) + 3.5 + pad) return true;
  for (const S of [FS.upper, FS.lower]) {
    const q = S && S.q(x, z, 3);
    if (q && q.d < (S == FS.upper && q.t > 0.8 ? 3 : 1.8) + pad) return true;
  }
  const q = stepQ(x, z, 2);
  return !!(q && q.d < 1.3 + pad);
}
/* màu đỉnh địa hình: đá sẫm ẩm trong lòng chảo, bờ suối ướt, đất sẫm dưới bậc đá */
const C_ROCK = [0.24, 0.24, 0.21],
  C_WETS = [0.27, 0.26, 0.2],
  C_SOIL = [0.3, 0.26, 0.19];
export function fallTint(x, z, h, c) {
  if (x < -1650 || x > -1560 || z < 1070 || z > 1345) return c;
  const d = Math.hypot(x - FALL.cx, z - FALL.cz);
  let k = 0,
    col = C_ROCK;
  if (d < FALL.RW + 16) k = 1 - ss(carveR(x, z) - 1, carveR(x, z) + 4 + fbm(x * 0.3, z * 0.3) * 4, d);
  for (const S of [FS.upper, FS.lower]) {
    const q = S && S.q(x, z, 3);
    if (q) {
      const w = 1 - ss(0.7, 2.8, q.d);
      if (w > k) ((k = w), (col = C_WETS));
    }
  }
  const q = stepQ(x, z, 2);
  if (q) {
    const w = 1 - ss(0.6, 1.8, q.d);
    if (w > k) ((k = w), (col = C_SOIL));
  }
  if (k > 0) {
    c.r += (col[0] - c.r) * k;
    c.g += (col[1] - c.g) * k;
    c.b += (col[2] - c.b) * k;
  }
  return c;
}
