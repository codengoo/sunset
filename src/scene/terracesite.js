/* Ruộng bậc thang + Bản Mây (sườn đông bắc Đảo núi lớn, nhìn về đảo chính / cáp treo): hàm thuần dựng hình dạng.
 * - Mặt "đồng mức" S: địa hình tự nhiên làm mượt (Gauss ~6 m) -> các bậc ruộng chạy theo đường đồng mức của S.
 * - Mỗi bậc k: sàn ruộng phẳng P_k, bờ đất đắp (mặt bờ BH trên sàn) ở mép dưới, vách bậc cao 0.8–1.4 m xuống bậc dưới;
 *   bờ ngang chia thửa dọc theo đường đồng mức; mỗi thửa một giai đoạn lúa (mới cấy ngập nước / xanh non / chín vàng).
 * - Lối đi đất đắp chéo qua các bậc (dốc thoải, không bậc), suối nhỏ từ mạch nước trên cùng chảy xuống qua ruộng
 *   (mỗi vách bậc một thác nhỏ) rồi qua giữa bản ra biển; nền nhà sàn san phẳng nhẹ trên sườn.
 * Không dựng three.js ở đây (dùng chung cho mtnpatch.js / terraces.js / village.js / bản đồ). */
import { natural, trailQ, TRAILS } from './mtnpatch.js';
import { fbm } from './util.js';
import { mulberry32 } from './rng.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (a, b) => {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Hộp vùng (m, toạ độ thế giới) */
export const TB = { x0: -1400, x1: -1190, z0: 490, z1: 700 };
/** Khung sườn: tâm, hướng dọc đồng mức A, hướng xuống dốc D */
export const TF = { x: -1296, z: 606, ax: 0.75, az: 0.661, dx: 0.661, dz: -0.75 };
export const TERRACE = { x: -1290, z: 614, name: 'Ruộng bậc thang' };
export const VILLAGE = { x: -1300, z: 563, name: 'Bản Mây' };

/* ---------------- mặt S: tự nhiên làm mượt trên lưới 1 m ---------------- */
const SN_X = TB.x1 - TB.x0 + 1,
  SN_Z = TB.z1 - TB.z0 + 1;
const SGRID = (() => {
  let a = new Float32Array(SN_X * SN_Z);
  for (let j = 0; j < SN_Z; j++) for (let i = 0; i < SN_X; i++) a[j * SN_X + i] = natural(TB.x0 + i, TB.z0 + j);
  const b = new Float32Array(a.length),
    R = 4;
  for (let p = 0; p < 3; p++) {
    for (let j = 0; j < SN_Z; j++)
      for (let i = 0; i < SN_X; i++) {
        let s = 0;
        for (let k = -R; k <= R; k++) s += a[j * SN_X + Math.min(SN_X - 1, Math.max(0, i + k))];
        b[j * SN_X + i] = s / (2 * R + 1);
      }
    for (let j = 0; j < SN_Z; j++)
      for (let i = 0; i < SN_X; i++) {
        let s = 0;
        for (let k = -R; k <= R; k++) s += b[Math.min(SN_Z - 1, Math.max(0, j + k)) * SN_X + i];
        a[j * SN_X + i] = s / (2 * R + 1);
      }
  }
  return a;
})();
/** nội suy song tuyến trên lưới 1 m của vùng */
function bil(A, x, z) {
  const fx = Math.min(SN_X - 1.001, Math.max(0, x - TB.x0)),
    fz = Math.min(SN_Z - 1.001, Math.max(0, z - TB.z0)),
    i = Math.floor(fx),
    j = Math.floor(fz),
    u = fx - i,
    v = fz - j,
    o = j * SN_X + i;
  return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + SN_X] * (1 - u) + A[o + SN_X + 1] * u) * v;
}
/** S tại điểm */
export const sAt = (x, z) => bil(SGRID, x, z);
/** độ dốc của S (m/m), lưới tính sẵn */
const GGRID = new Float32Array(SN_X * SN_Z);
for (let j = 0; j < SN_Z; j++)
  for (let i = 0; i < SN_X; i++) {
    const a = (ii, jj) => SGRID[Math.min(SN_Z - 1, Math.max(0, jj)) * SN_X + Math.min(SN_X - 1, Math.max(0, ii))];
    GGRID[j * SN_X + i] = Math.max(0.06, Math.hypot((a(i + 1, j) - a(i - 1, j)) / 2, (a(i, j + 1) - a(i, j - 1)) / 2));
  }
export const sGrad = (x, z) => bil(GGRID, x, z);
const uOf = (x, z) => (x - TF.x) * TF.ax + (z - TF.z) * TF.az;

/* ---------------- các bậc ruộng ---------------- */
const RNG = mulberry32(2611);
/** mức chân bậc L_k (theo S), sàn ruộng P_k */
export const LEV = [];
{
  let L = 16.2;
  while (L < 41.5) {
    LEV.push(L);
    L += 0.85 + RNG() * 0.5;
  }
  LEV.push(L);
}
export const NLEV = LEV.length - 1; // số bậc
const PF = LEV.map((L, k) => (k < NLEV ? L + 0.5 * (LEV[k + 1] - L) : L)); // sàn ruộng
export const BH = 0.24; // mặt bờ cao hơn sàn
/** giới hạn dọc đồng mức (u) của ruộng ở mỗi bậc: hai đầu lượn theo nhiễu */
const U0 = -78,
  U1 = 66;
const uLim = (k) => [U0 + 9 * Math.sin(k * 0.55 + 1.2) + 5 * Math.sin(k * 1.7), U1 + 8 * Math.sin(k * 0.47 + 0.3) + 4 * Math.cos(k * 1.3)];
/** bờ ngang chia thửa: vị trí u theo từng bậc */
const CROSS = [];
for (let k = 0; k < NLEV; k++) {
  const [a, b] = uLim(k),
    L = [];
  let u = a + 6 + RNG() * 10;
  while (u < b - 6) {
    L.push(u);
    u += 11 + RNG() * 13;
  }
  CROSS.push(L);
}
/** thửa (k, j): giai đoạn lúa 0 = mới cấy (ngập nước, mạ non thưa), 1 = xanh non, 2 = chín vàng */
export function stageOf(k, j) {
  const r = hash(k * 7 + 3, j * 13 + 5),
    up = k / NLEV; // phía trên xanh hơn, phía dưới chín nhiều hơn
  if (r < 0.2 + 0.08 * up) return 0;
  if (r < 0.5 + 0.25 * up) return 1;
  return 2;
}
function levelOf(S) {
  if (S < LEV[0]) return -1;
  if (S >= LEV[NLEV]) return NLEV;
  let lo = 0,
    hi = NLEV;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (LEV[m] <= S) lo = m;
    else hi = m;
  }
  return lo;
}

/* ---------------- lối đi (đất đắp chéo qua ruộng, lối trong bản) ---------------- */
/** đi từ bản (dưới) lên tới đường mòn lên đỉnh (trên) */
export const FIELD_PATHS = [];
/* ---------------- suối ---------------- */
export const BROOK = { pts: [], src: null };
/* ---------------- nhà sàn ---------------- */
export const HOUSES = [];

/** mặt nạ ruộng 0..1 (chỉ trong dải bậc + giới hạn dọc) */
function maskOf(x, z, S, k) {
  if (S < LEV[0] - 3 || S > LEV[NLEV] + 3) return 0;
  const kk = Math.max(0, Math.min(NLEV - 1, k)),
    [a, b] = uLim(kk),
    u = uOf(x, z) + (fbm(x * 0.05, z * 0.05) - 0.5) * 6;
  const mU = ss(a - 5, a + 1, u) * (1 - ss(b - 1, b + 5, u));
  const g = sGrad(x, z);
  const mS = ss(LEV[0] - 1.6 * g, LEV[0] + 0.15, S) * (1 - ss(LEV[NLEV] - 0.15, LEV[NLEV] + 2.2 * g, S));
  return mU * mS;
}

/** mặt nạ tính sẵn trên lưới 1 m (CPU + shader dùng chung) */
const MGRID = new Float32Array(SN_X * SN_Z);
for (let j = 0; j < SN_Z; j++)
  for (let i = 0; i < SN_X; i++) {
    const x = TB.x0 + i,
      z = TB.z0 + j,
      S = SGRID[j * SN_X + i];
    MGRID[j * SN_X + i] = maskOf(x, z, S, levelOf(S));
  }
/** Thông tin ruộng tại điểm: { h (độ cao ruộng thuần, chưa trộn), m (mặt nạ), k (bậc), j (thửa), st (giai đoạn),
 *   cls: 0 vách bậc / 1 mặt bờ / 2 sườn bờ trong / 3 sàn ruộng / 4 bờ ngang, e (m tính từ mép dưới bậc), w (bề rộng bậc) } */
const _q = { h: 0, m: 0, k: 0, j: 0, st: 0, cls: 0, e: 0, w: 0, S: 0 };
let _fx = NaN,
  _fz = NaN;
export function fieldQ(x, z) {
  if (x === _fx && z === _fz) return _q;
  _fx = x;
  _fz = z;
  const S = sAt(x, z),
    k = levelOf(S),
    q = _q;
  q.S = S;
  q.m = bil(MGRID, x, z);
  q.k = k;
  q.j = -1;
  q.st = -1;
  if (q.m <= 0) {
    q.h = S;
    q.cls = -1;
    return q;
  }
  const g = sGrad(x, z);
  if (k < 0 || k >= NLEV) {
    // dưới bậc thấp nhất / trên bậc cao nhất: nối mượt về sườn tự nhiên
    q.h = k < 0 ? Math.min(S, PF[0] - (LEV[0] - S) * 0.6) : Math.max(S, PF[NLEV - 1] + BH + (S - LEV[NLEV]) * 1.2);
    q.cls = 0;
    q.e = 0;
    q.w = 1;
    return q;
  }
  const dh = LEV[k + 1] - LEV[k],
    W = dh / g,
    e = (S - LEV[k]) / g,
    P = PF[k],
    Pp = k > 0 ? PF[k - 1] : LEV[0] - 0.35;
  q.e = e;
  q.w = W;
  const rise = P + BH - Pp,
    rw = Math.min(0.32 + 0.32 * rise, 0.3 * W),
    bw = Math.min(0.46, 0.18 * W),
    iw = Math.min(0.24, 0.1 * W);
  // thửa: theo u giữa các bờ ngang
  const u = uOf(x, z),
    C = CROSS[k];
  let j = 0;
  while (j < C.length && u > C[j]) j++;
  q.j = j;
  q.st = stageOf(k, j);
  let h, cls;
  if (e < rw) {
    const t = e / rw;
    // vách: chân lõm nhẹ, đỉnh bo tròn
    h = Pp + rise * (t * t * (3 - 2 * t) * 0.85 + t * 0.15);
    cls = 0;
  } else if (e < rw + bw) {
    const t = (e - rw) / bw - 0.5;
    h = P + BH - 0.035 * t * t * 4;
    cls = 1;
  } else if (e < rw + bw + iw) {
    h = P + BH * (1 - ss(0, 1, (e - rw - bw) / iw));
    cls = 2;
  } else {
    h = P;
    cls = 3;
    if (q.st > 0) h += (fbm(x * 0.9, z * 0.9) - 0.5) * 0.03; // ruộng đã cạn nước: mặt bùn gợn
  }
  // bờ ngang (chia thửa) — chỉ trong phần sàn
  if (cls >= 2) {
    let dmin = 9;
    for (const c of C) dmin = Math.min(dmin, Math.abs(u - c));
    if (dmin < 0.42) {
      const t = ss(0.42, 0.16, dmin);
      const hb = P + BH * 0.9 * t;
      if (hb > h) {
        h = hb;
        if (t > 0.5) cls = 4;
      }
    }
  }
  q.h = h;
  q.cls = cls;
  return q;
}

/* ---------------- lối đi: polyline [x,z] + độ cao theo S ---------------- */
function polyQ(P, x, z) {
  let best = 1e9,
    by = 0,
    bt = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l2 = dx * dx + dz * dz,
      t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0,
      d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (d < best) {
      best = d;
      by = a.y + (b.y - a.y) * t;
      bt = i + t;
    }
  }
  return { d: best, y: by, t: bt };
}
function densify(pts, step = 1) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[i + 1],
      n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
    for (let s = 0; s < n; s++) out.push({ x: ax + ((bx - ax) * s) / n, z: az + ((bz - az) * s) / n, y: 0 });
  }
  const l = pts[pts.length - 1];
  out.push({ x: l[0], z: l[1], y: 0 });
  return out;
}
/** làm cong góc: Catmull-Rom qua các điểm [x, z], mỗi đoạn chia ~1.5 m */
function curve(pts) {
  const out = [],
    n = pts.length,
    P = (i) => pts[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1),
      p1 = P(i),
      p2 = P(i + 1),
      p3 = P(i + 2),
      m = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.5));
    for (let k = 0; k < m; k++) {
      const t = k / m,
        t2 = t * t,
        t3 = t2 * t,
        f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[n - 1]);
  return out;
}
/** điểm theo khung (u dọc đồng mức, S độ cao): tìm điểm trên đường u = const có S cần */
function atUS(u, S) {
  // dò theo D từ tâm khung
  let lo = -120,
    hi = 120;
  for (let it = 0; it < 40; it++) {
    const m = (lo + hi) / 2,
      x = TF.x + TF.ax * u + TF.dx * m,
      z = TF.z + TF.az * u + TF.dz * m;
    if (sAt(x, z) > S) lo = m;
    else hi = m;
  }
  const m = (lo + hi) / 2;
  return [TF.x + TF.ax * u + TF.dx * m, TF.z + TF.az * u + TF.dz * m];
}

/* ---- suối: mạch nước dưới đường lên đỉnh, đổ xuống theo hướng dốc nhất của S ---- */
const MQ = (() => {
  const r = mulberry32(6203);
  return [0.15 + r() * 0.08, r() * 6.28, 0.31 + r() * 0.12, r() * 6.28];
})();
{
  const [sx, sz] = atUS(-34, 44.5);
  BROOK.src = { x: sx, z: sz };
  const P = [[sx, sz]];
  let x = sx,
    z = sz,
    vx = TF.dx,
    vz = TF.dz;
  for (let i = 0; i < 400; i++) {
    const gx = (sAt(x + 1.5, z) - sAt(x - 1.5, z)) / 3,
      gz = (sAt(x, z + 1.5) - sAt(x, z - 1.5)) / 3,
      l = Math.hypot(gx, gz) || 1;
    // quán tính + uốn khúc: hai sóng bước ngẫu nhiên có seed (không đều như hình sin), qua ruộng bậc vẫn men theo đồng mức
    const w = (Math.sin(i * MQ[0] + MQ[1]) * 0.6 + Math.sin(i * MQ[2] + MQ[3]) * 0.4) * 0.5;
    vx = vx * 0.75 + (-gx / l + TF.ax * w) * 0.25;
    vz = vz * 0.75 + (-gz / l + TF.az * w) * 0.25;
    const vl = Math.hypot(vx, vz);
    x += (vx / vl) * 1.0;
    z += (vz / vl) * 1.0;
    if (i % 3 == 2) P.push([x, z]);
    if (natural(x, z) < -0.8) break;
  }
  BROOK.pts = densify(P, 0.8);
}

/* ---- nhà sàn: trên nền san phẳng dọc hai bên suối, trên đường ven biển ---- */
{
  // [u lệch dọc đồng mức so với suối, S, hướng mái (0 = dọc đồng mức), mái: 0 lá / 1 ngói, vách: 0 phên tre / 1 ván]
  const DEF = [
    [-16, 13.2, 0.05, 0, 0],
    [-30, 9.8, -0.08, 1, 1],
    [14, 12.6, 0.1, 0, 1],
    [28, 9.0, -0.04, 0, 0],
    [10, 8.6, 0.02, 1, 0], // nhà vào được (giữa bản, cạnh cầu tre)
    [42, 13.8, 0.12, 1, 0],
    [-44, 14.0, -0.1, 0, 1],
  ];
  // u của suối ở độ cao S (dò theo các điểm suối)
  const brookU = (S) => {
    let best = null,
      bd = 1e9;
    for (const p of BROOK.pts) {
      const d = Math.abs(sAt(p.x, p.z) - S);
      if (d < bd) ((bd = d), (best = p));
    }
    return uOf(best.x, best.z);
  };
  DEF.forEach(([du, S, yaw, roof, wall], i) => {
    const [x, z] = atUS(brookU(S) + du, S);
    HOUSES.push({
      i,
      x,
      z,
      yaw: Math.atan2(TF.az, TF.ax) + yaw, // trục dài ~ dọc đồng mức
      L: 8.4 + (i % 3) * 0.6,
      W: 5.4,
      roof,
      wall,
      enter: i == 4,
      y: 0,
      fl: 0,
    });
  });
}

/* ---------------- độ cao cuối (thiết kế) ---------------- */
const inBox = (x, z) => x > TB.x0 && x < TB.x1 && z > TB.z0 && z < TB.z1;
/** cầu thang nhà sàn: chân thang (ngoài đầu hiên, theo trục dài +x cục bộ) */
export function stairFoot(H) {
  const c = Math.cos(H.yaw),
    s = Math.sin(H.yaw),
    d = H.L / 2 + 2.0 + 3.0;
  return { x: H.x + c * d, z: H.z + s * d };
}
/** nền nhà: hình chữ nhật xoay (gồm hiên + cầu thang phía +x), mép hoà 6.5 m */
function padQ(x, z) {
  let best = 0,
    y = 0;
  for (const H of HOUSES) {
    const dx = x - H.x,
      dz = z - H.z;
    if (dx * dx + dz * dz > 600) continue;
    const c = Math.cos(H.yaw),
      s = Math.sin(H.yaw),
      lx = dx * c + dz * s - 1.6,
      a = Math.abs(lx) - (H.L / 2 + 3.8),
      b = Math.abs(-dx * s + dz * c) - (H.W / 2 + 2.4),
      d = Math.hypot(Math.max(a, 0), Math.max(b, 0)),
      w = 1 - ss(0, 6.5, d);
    if (w > best) ((best = w), (y = H.y));
  }
  return { w: best, y };
}
export const yardW = (x, z) => (inBox(x, z) ? padQ(x, z).w : 0);
/** độ cao gốc (trước suối / lối): ruộng + nền nhà, trộn với h0 */
function fieldH(x, z, h0) {
  const q = fieldQ(x, z);
  let h = h0;
  if (q.m > 0) h = h0 + (q.h - h0) * q.m;
  const p = padQ(x, z);
  if (p.w > 0) h += (p.y - h) * p.w * 0.5; // nhà sàn: chỉ san bớt nửa độ dốc (cột theo mặt đất từng cột)
  return h;
}
// độ cao nền nhà: trung bình mặt đất tự nhiên trong khuôn nhà, sàn cao 1.95 m trên nền
for (const H of HOUSES) {
  let s = 0,
    n = 0;
  for (let a = -1; a <= 1; a += 0.5)
    for (let b = -1; b <= 1; b += 0.5) {
      const c = Math.cos(H.yaw),
        sn = Math.sin(H.yaw),
        lx = (a * H.L) / 2,
        lz = (b * H.W) / 2;
      s += natural(H.x + lx * c - lz * sn, H.z + lx * sn + lz * c);
      n++;
    }
  H.y = s / n;
  H.fl = H.y + 1.95;
}

/* ---- băm đoạn thẳng theo ô 4 m (lối đi + suối) ---- */
const HC = 4,
  HNX = Math.ceil((TB.x1 - TB.x0) / HC),
  HNZ = Math.ceil((TB.z1 - TB.z0) / HC);
function segHash(P, R) {
  const H = new Array(HNX * HNZ);
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i],
      b = P[i + 1],
      i0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - R - TB.x0) / HC)),
      i1 = Math.min(HNX - 1, Math.floor((Math.max(a.x, b.x) + R - TB.x0) / HC)),
      j0 = Math.max(0, Math.floor((Math.min(a.z, b.z) - R - TB.z0) / HC)),
      j1 = Math.min(HNZ - 1, Math.floor((Math.max(a.z, b.z) + R - TB.z0) / HC));
    for (let j = j0; j <= j1; j++) for (let ii = i0; ii <= i1; ii++) (H[j * HNX + ii] ||= []).push(i);
  }
  return H;
}
const _s = { d: 0, y: 0, t: 0 };
function segQ(P, H, R, x, z) {
  const ci = Math.floor((x - TB.x0) / HC),
    cj = Math.floor((z - TB.z0) / HC);
  if (ci < 0 || cj < 0 || ci >= HNX || cj >= HNZ) return null;
  const L = H[cj * HNX + ci];
  if (!L) return null;
  let best = R;
  for (const i of L) {
    const a = P[i],
      b = P[i + 1],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l2 = dx * dx + dz * dz,
      t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0,
      d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    if (d < best) {
      best = d;
      _s.y = a.y + (b.y - a.y) * t;
      _s.t = i + t;
    }
  }
  if (best >= R) return null;
  _s.d = best;
  return _s;
}
/** điểm gần nhất trên một đường mòn của đảo (tên) */
function nearestTrail(name, x, z) {
  const T = TRAILS.find((t) => t.name == name);
  let bp = null,
    bd = 1e9;
  if (T)
    for (const q of T.pts) {
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < bd) ((bd = d), (bp = q));
    }
  return { p: bp, d: bd };
}

/* ---- lối đi ---- */
const brookAtS = (S) => {
  let best = null,
    bd = 1e9;
  for (const p of BROOK.pts) {
    const d = Math.abs(sAt(p.x, p.z) - S);
    if (d < bd) ((bd = d), (best = p));
  }
  return best;
};
/** cầu tre: { x, z, yaw (theo chiều đi), L, y } */
export const BRIDGES_T = [];
{
  const bp0 = brookAtS(10.5),
    bu = uOf(bp0.x, bp0.z);
  // 1) lối chính: từ đường ven biển qua bản, zíc zắc chéo qua các bậc ruộng lên đường mòn lên đỉnh
  const nodes = [
    [bu + 7, 9.0],
    [bu + 9, 15.4],
    [bu + 36, 19.6],
    [bu + 12, 23.8],
    [bu + 40, 28.0],
    [bu + 16, 32.2],
    [bu + 42, 36.4],
    [bu + 22, 40.6],
    [bu + 28, 44.2],
  ];
  const P = densify(curve(nodes.map(([u, S]) => atUS(u, S))), 0.8);
  const top = nearestTrail('summit', P[P.length - 1].x, P[P.length - 1].z);
  if (top.p && top.d < 40) P.push(...densify([[P[P.length - 1].x, P[P.length - 1].z], [top.p.x, top.p.z]], 0.8).slice(1));
  const bot = nearestTrail('coast', P[0].x, P[0].z);
  if (bot.p && bot.d < 40) P.unshift(...densify([[bot.p.x, bot.p.z], [P[0].x, P[0].z]], 0.8).slice(0, -1));
  FIELD_PATHS.push({ pts: P, w: 1.3, name: 'field' });
  // 2) lối ngang trong bản: từ lối chính sang bờ tây suối qua cầu tre
  const Q = densify(
    [
      [bu + 7, 11.2],
      [bu - 4, 11.0],
      [bu - 22, 11.6],
      [bu - 40, 12.4],
    ].map(([u, S]) => atUS(u, S)),
    0.8,
  );
  FIELD_PATHS.push({ pts: Q, w: 1.1, name: 'village' });
  // 3) lối nhỏ từ chân cầu thang mỗi nhà ra lối gần nhất
  for (const H of HOUSES) {
    const f = stairFoot(H);
    let bp = null,
      bd = 1e9;
    for (const F of FIELD_PATHS)
      if (F.name != 'yard')
        for (const q of F.pts) {
          const d = Math.hypot(q.x - f.x, q.z - f.z);
          if (d < bd) ((bd = d), (bp = q));
        }
    const c = nearestTrail('coast', f.x, f.z);
    if (c.d < bd) bp = c.p;
    if (bp) FIELD_PATHS.push({ pts: densify([[f.x, f.z], [bp.x, bp.z]], 0.8), w: 0.9, name: 'yard' });
  }
}
// độ cao lối: "nửa bậc" trên S trong ruộng (đắp qua sàn, xẻ qua vách), ngoài ruộng theo mặt đất; làm mượt trượt
function pathRawY(p) {
  const t = trailQ(p.x, p.z);
  if (t && t.d < 1.2) return t.y;
  const h0 = natural(p.x, p.z),
    q = fieldQ(p.x, p.z);
  let h = fieldH(p.x, p.z, h0);
  if (q.m > 0.02 && q.k >= 0 && q.k < NLEV) {
    const base = q.S + 0.5 * (LEV[q.k + 1] - LEV[q.k]) + 0.12;
    h += (base - h) * Math.min(1, q.m * 1.5);
  }
  return h;
}
for (const F of FIELD_PATHS) {
  const P = F.pts,
    raw = P.map(pathRawY),
    R = F.name == 'field' ? 6 : 3;
  P.forEach((p, i) => {
    let s = 0,
      n = 0;
    for (let k = -R; k <= R; k++) {
      s += raw[Math.max(0, Math.min(P.length - 1, i + k))];
      n++;
    }
    p.y = s / n;
  });
  // hai đầu khớp đúng mặt đất / đường mòn
  P[0].y = raw[0];
  P[P.length - 1].y = raw[raw.length - 1];
  F.hash = segHash(P, F.w / 2 + 1.6);
}
/** lối đi gần nhất: { d, y, w } hoặc null */
const _p = { d: 0, y: 0, w: 0 };
export function pathQ(x, z) {
  let r = null;
  for (const F of FIELD_PATHS) {
    const q = segQ(F.pts, F.hash, F.w / 2 + 1.6, x, z);
    if (q && (!r || q.d < r.d)) {
      r = _p;
      r.d = q.d;
      r.y = q.y;
      r.w = F.w;
    }
  }
  return r;
}

// suối: lòng suối = mặt (ruộng + nền + lối) dọc tuyến, giữ đơn điệu giảm (thác nhỏ ở mỗi vách bậc)
const BRK_R = 2.6;
{
  const P = BROOK.pts;
  let prev = 1e9;
  for (const p of P) {
    let h = fieldH(p.x, p.z, natural(p.x, p.z));
    const t = trailQ(p.x, p.z);
    if (t && t.d < 2) h = Math.min(h, t.y);
    p.g = Math.min(prev, h);
    prev = p.g;
  }
  P.forEach((p, i) => {
    const q = fieldQ(p.x, p.z);
    if (q.m > 0.5) p.y = p.g - 0.42;
    else {
      let s = 0,
        n = 0;
      for (let k = -4; k <= 4; k++) {
        s += P[Math.max(0, Math.min(P.length - 1, i + k))].g;
        n++;
      }
      p.y = Math.min(p.g, s / n) - 0.42;
    }
  });
  for (let i = 1; i < P.length; i++) P[i].y = Math.min(P[i].y, P[i - 1].y);
  BROOK.hash = segHash(P, BRK_R);
}
/** suối gần nhất: { d (m tới tim), y (đáy), t (chỉ số điểm) } hoặc null */
export function brookQ(x, z) {
  return segQ(BROOK.pts, BROOK.hash, BRK_R, x, z);
}
export const BROOK_W = 0.75; // nửa bề rộng lòng suối
// cầu tre: chỗ các lối đi / đường ven biển cắt qua suối
{
  const add = (x, z, yaw, y) => {
    if (BRIDGES_T.some((b) => Math.hypot(b.x - x, b.z - z) < 6)) return;
    BRIDGES_T.push({ x, z, yaw, L: 5.2, y });
  };
  for (const F of FIELD_PATHS) {
    for (let i = 0; i < F.pts.length - 1; i++) {
      const a = F.pts[i];
      const b = brookQ(a.x, a.z);
      if (b && b.d < 0.5) {
        const n = F.pts[Math.min(F.pts.length - 1, i + 2)],
          m = F.pts[Math.max(0, i - 2)];
        add(a.x, a.z, Math.atan2(n.z - m.z, n.x - m.x), a.y + 0.05);
      }
    }
  }
  const C = TRAILS.find((t) => t.name == 'coast');
  if (C)
    for (let i = 0; i < C.pts.length; i++) {
      const a = C.pts[i];
      if (!(a.x > TB.x0 && a.x < TB.x1 && a.z > TB.z0 && a.z < TB.z1)) continue;
      const b = brookQ(a.x, a.z);
      if (b && b.d < 0.6) {
        const n = C.pts[(i + 2) % C.pts.length],
          m = C.pts[(i - 2 + C.pts.length) % C.pts.length];
        add(a.x, a.z, Math.atan2(n.z - m.z, n.x - m.x), a.y + 0.05);
      }
    }
}

/** Độ cao thiết kế tại (x, z) từ mặt gốc h0 (đã có rãnh đường mòn). Ngoài hộp: h0. */
let _mx = NaN,
  _mz = NaN,
  _mh0 = NaN,
  _mh = 0;
export function designH(x, z, h0) {
  if (!inBox(x, z)) return h0;
  if (x === _mx && z === _mz && h0 === _mh0) return _mh;
  let h = fieldH(x, z, h0);
  const p = pathQ(x, z);
  if (p) {
    const w = 1 - ss(p.w / 2, p.w / 2 + 1.5, p.d);
    h += (p.y - h) * w;
  }
  const b = brookQ(x, z);
  if (b) {
    // lòng suối: đáy lõm, bờ dốc, hoà ra 2.6 m
    const t = b.d / BROOK_W,
      bed = b.y + (t < 1 ? 0.16 * t * t : 0.16 + (t - 1) * 0.55);
    if (bed < h) h += (bed - h) * (1 - ss(BROOK_W * 1.4, BRK_R, b.d));
  }
  _mx = x;
  _mz = z;
  _mh0 = h0;
  _mh = h;
  return h;
}
/** mặt nạ vùng phủ lưới riêng (ruộng + suối + lối + nền nhà): > 0 thì lưới mịn của ruộng vẽ */
export function overlayW(x, z) {
  if (!inBox(x, z)) return 0;
  const q = fieldQ(x, z);
  let w = q.m;
  const b = brookQ(x, z);
  if (b) w = Math.max(w, 1 - ss(1.6, BRK_R, b.d));
  const p = pathQ(x, z);
  if (p) w = Math.max(w, 1 - ss(p.w / 2 + 0.6, p.w / 2 + 1.6, p.d));
  w = Math.max(w, padQ(x, z).w);
  return w;
}
/** chừa trống cây / cỏ / đá: ruộng, suối, lối, nền nhà */
export function fieldClear(x, z, pad = 0) {
  if (!inBox(x, z)) return false;
  const q = fieldQ(x, z);
  if (q.m > 0.05) return true;
  const b = brookQ(x, z);
  if (b && b.d < 1.6 + pad) return true;
  const p = pathQ(x, z);
  if (p && p.d < p.w / 2 + 0.6 + pad) return true;
  return padQ(x, z).w > 0.02;
}
/* dữ liệu cho shader (ruộng vẽ theo từng điểm ảnh): mức bậc, sàn, giới hạn, bờ ngang + giai đoạn từng thửa */
export const GPU = { LEV, PF, CROSS, NLEV, stageOf, U: uOf, SN_X, SN_Z, SGRID, GGRID, MGRID };
export { atUS, uOf };
/** bãi cỏ chăn trâu: phía đông bản, dưới mép ruộng (tâm + bán kính) */
export const MEADOW = (() => {
  const P = BROOK.pts;
  let bu = 0,
    bd = 1e9;
  for (const p of P) {
    const d = Math.abs(sAt(p.x, p.z) - 11);
    if (d < bd) ((bd = d), (bu = uOf(p.x, p.z)));
  }
  const [x, z] = atUS(bu + 64, 11.5);
  return { x, z, r: 15 };
})();
