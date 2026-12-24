/* Cây cổ thụ khổng lồ (đa, lim, long não, si) dựng bằng code, một lần, gộp theo vật liệu:
 *  - thân: ống liền nhiều cạnh, gốc loe theo rễ bạnh vè, gân thân hợp (đa / si), bướu, hốc cây, nhiễu xù xì;
 *    vỏ CC0 riêng từng loài (normal mạnh), rêu (Moss Wood) + địa y loang theo nhiễu / mặt hướng lên / gần đất (shader)
 *  - rễ nổi bò theo mặt đất (mặt cắt elip, gần gốc thành vè cao), rễ phụ thả từ cành (đa), dây leo quấn thân, dây treo
 *  - cành: vài cành chính khổng lồ vươn ngang, phân nhánh đệ quy; cành gãy (mỏm cụt thớ gỗ nhạt, lõi mục), cành khô trơ lá;
 *    một đoạn cành lớn gãy rơi nằm dưới gốc
 *  - tán: nhiều tầng thẻ lá, pháp tuyến theo khối tán, xuyên sáng ngược nắng (util.foliage); lay chậm theo gió
 *  - LOD: gần = đủ chi tiết (3 draw call / cây), xa = thân + cành chính thô + tán bằng thẻ chùm lá (2 draw call / cây)
 *  - va chạm: thân (hình tròn), rễ (mặt đỡ theo lưới độ cao: leo lên rễ thấp, rễ vè cao chặn), rễ trụ, cành rơi (đoạn thẳng) */
import * as THREE from 'three';
import { GIANTS } from './giantsite.js';
import { hAt, meshH } from './terrain.js';
import { pathDist } from './route.js';
import { mulberry32, rngKit } from './rng.js';
import { pbr } from './props.js';
import { treeTextures } from './trees.js';
import { WIND, foliage, tex } from './util.js';

const V3 = THREE.Vector3,
  UP = new V3(0, 1, 0),
  TAU = Math.PI * 2;
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const angDiff = (a, b) => {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
};
/* nhiễu giá trị 3D (CPU) cho bề mặt thân */
const h3 = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise3(x, y, z) {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    iz = Math.floor(z);
  let fx = x - ix,
    fy = y - iy,
    fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => h3(ix + dx, iy + dy, iz + dz);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), fx), L(c(0, 1, 0), c(1, 1, 0), fx), fy), L(L(c(0, 0, 1), c(1, 0, 1), fx), L(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
}
function perp(d) {
  const a = Math.abs(d.y) < 0.9 ? UP : new V3(1, 0, 0);
  return new V3().crossVectors(d, a).normalize();
}

/* ---------- bộ gom lưới (có chỉ số) ---------- */
class Acc {
  constructor() {
    this.p = [];
    this.u = [];
    this.c = [];
    this.n = [];
    this.i = [];
    this.seams = [];
  }
  get vc() {
    return this.p.length / 3;
  }
  v(x, y, z, u, v, r, g, b, nx, ny, nz) {
    this.p.push(x, y, z);
    this.u.push(u, v);
    this.c.push(r, g, b);
    if (nx != null) this.n.push(nx, ny, nz);
  }
  geo(explicitNormals = false) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    if (explicitNormals) g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    else {
      g.computeVertexNormals();
      // nối mượt pháp tuyến ở đường may ống (đỉnh đầu / cuối vòng trùng chỗ)
      const nr = g.attributes.normal,
        q = new V3();
      for (const [a, b] of this.seams) {
        q.set(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
        nr.setXYZ(a, q.x, q.y, q.z);
        nr.setXYZ(b, q.x, q.y, q.z);
      }
    }
    g.computeBoundingSphere();
    return g;
  }
}

/** Ống qua các điểm: vòng đỉnh mỗi điểm, hệ trục chuyển song song (hoặc o.up: trục N hướng lên, cho rễ bò ngang).
 * o: { radial, tileU, tileV, v0, bump(i, dir, c) -> hệ số bán kính, ry[] bán kính dọc N (elip), col(i, dir, pos, k) -> [r,g,b], c:[r,g,b], n0 } */
const _T = [],
  _q = new V3(),
  _dir = new V3();
function tube(A, pts, rads, o = {}) {
  const n = pts.length,
    radial = o.radial || 8,
    T = [],
    N = [],
    Bv = [];
  for (let i = 0; i < n; i++) T.push(new V3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize());
  for (let i = 0; i < n; i++) {
    if (o.up) {
      const b = new V3().crossVectors(T[i], UP);
      if (b.lengthSq() < 1e-6) b.set(1, 0, 0);
      b.normalize();
      N.push(new V3().crossVectors(b, T[i]).normalize());
      Bv.push(b);
    } else {
      if (!i) N.push(o.n0 ? o.n0.clone().addScaledVector(T[0], -o.n0.dot(T[0])).normalize() : perp(T[0]));
      else {
        const v = N[i - 1].clone().addScaledVector(T[i], -N[i - 1].dot(T[i]));
        N.push(v.lengthSq() > 1e-8 ? v.normalize() : perp(T[i]));
      }
      Bv.push(new V3().crossVectors(T[i], N[i]));
    }
  }
  let rAvg = 0;
  for (const r of rads) rAvg += r / n;
  const tileU = o.tileU || 1.5,
    tileV = o.tileV || tileU,
    ku = Math.max(1, Math.round((TAU * rAvg) / tileU)),
    W = radial + 1,
    base = A.vc,
    c0 = o.c || [1, 1, 1];
  let s = o.v0 || 0;
  for (let i = 0; i < n; i++) {
    if (i) s += pts[i].distanceTo(pts[i - 1]) / tileV;
    for (let j = 0; j <= radial; j++) {
      const ang = (j / radial) * TAU,
        cs = Math.cos(ang),
        sn = Math.sin(ang);
      // o.up: cos theo phương ngang (B), sin theo phương lên (N)
      const X = o.up ? Bv[i] : N[i],
        Y = o.up ? N[i] : Bv[i];
      _dir.copy(X).multiplyScalar(cs).addScaledVector(Y, sn);
      const k = o.bump ? o.bump(i, _dir, pts[i]) : 1,
        r = rads[i] * k,
        ry = (o.ry ? o.ry[i] : rads[i]) * k;
      _q.copy(pts[i])
        .addScaledVector(X, cs * r)
        .addScaledVector(Y, sn * ry);
      const cc = o.col ? o.col(i, _dir, _q, k) : c0;
      A.v(_q.x, _q.y, _q.z, (j / radial) * ku, s, cc[0], cc[1], cc[2]);
    }
    A.seams.push([base + i * W, base + i * W + radial]);
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = base + i * W + j,
        b = a + 1,
        c = a + W,
        d = c + 1;
      A.i.push(a, c, b, b, c, d);
    }
  return s;
}

/** Mỏm gãy: dải gỗ trơ nham nhở (vỏ bong), dăm gỗ nhọn tua tủa, lõi mục tối sụt vào trong */
function stub(A, p, d, r, K, o = {}) {
  const M = o.n || 14,
    N = perp(d),
    B = new V3().crossVectors(d, N),
    base = A.vc,
    pale = [1.18, 1.1, 0.95],
    tip = [1.32, 1.24, 1.06],
    rot = [0.42, 0.33, 0.24],
    core = [0.13, 0.09, 0.06];
  const spikes = [],
    backs = [];
  for (let j = 0; j < M; j++) {
    spikes.push(K.rng() < 0.28 ? K.r(0.9, 1.9) * r : K.r(0.08, 0.55) * r);
    backs.push(K.r(0.25, 0.9) * r);
  }
  const ring = (j, along, rad, col, vv) => {
    const a = (j / M) * TAU,
      q = p
        .clone()
        .addScaledVector(d, along)
        .addScaledVector(N, Math.cos(a) * rad)
        .addScaledVector(B, Math.sin(a) * rad);
    A.v(q.x, q.y, q.z, (j / M) * Math.max(1, Math.round((TAU * r) / 0.6)), vv, col[0], col[1], col[2]);
  };
  // vòng 0: mép vỏ bong (lùi về sau), vòng 1: đầu dăm, vòng 2: mép lõi, tâm: lõi mục lõm
  for (let j = 0; j <= M; j++) ring(j % M, -backs[j % M], r * 1.025, pale, -backs[j % M] / 0.6);
  for (let j = 0; j <= M; j++) ring(j % M, spikes[j % M], r * K.r(0.72, 0.98), tip, spikes[j % M] / 0.6);
  for (let j = 0; j <= M; j++) ring(j % M, spikes[j % M] * 0.25, r * 0.48, rot, 0.3);
  const ctr = A.vc,
    cq = p.clone().addScaledVector(d, -0.18 * r);
  A.v(cq.x, cq.y, cq.z, 0.5, 0.5, core[0], core[1], core[2]);
  const W = M + 1;
  for (let k = 0; k < 2; k++)
    for (let j = 0; j < M; j++) {
      const a = base + k * W + j,
        b = a + 1,
        c = a + W,
        dd = c + 1;
      A.i.push(a, c, b, b, c, dd);
    }
  for (let j = 0; j < M; j++) A.i.push(base + 2 * W + j, ctr, base + 2 * W + j + 1);
  // vết nứt dọc vào trong cành (dăm dài tách ra)
  if (o.splits)
    for (let k = 0; k < o.splits; k++) {
      const a = K.r(0, TAU),
        out = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a)),
        q0 = p.clone().addScaledVector(out, r * 0.9),
        L = K.r(1.2, 2.4) * r,
        q1 = q0.clone().addScaledVector(d, L).addScaledVector(out, r * K.r(0.1, 0.5)),
        side = new V3().crossVectors(d, out).multiplyScalar(r * K.r(0.12, 0.22)),
        i0 = A.vc;
      for (const [q, s] of [
        [q0, -1],
        [q0, 1],
        [q1, 0],
      ])
        A.v(q.x + side.x * s, q.y + side.y * s, q.z + side.z * s, s * 0.3, L / 0.6, tip[0], tip[1], tip[2]);
      A.i.push(i0, i0 + 1, i0 + 2, i0 + 1, i0, i0 + 2);
    }
}

/* ---------- thẻ lá ---------- */
const _side = new V3(),
  _rq = new THREE.Quaternion();
/** Thẻ lá: gốc `b`, trục cuống `ax`, xoay `roll`; pháp tuyến / màu từng đỉnh qua nf(pos) -> [n, col] */
function leafCard(A, b, ax, roll, w, h, nf) {
  _side.copy(perp(ax)).applyQuaternion(_rq.setFromAxisAngle(ax, roll));
  const i0 = A.vc;
  const P = [
    [b.clone().addScaledVector(_side, -w / 2), 0, 0],
    [b.clone().addScaledVector(_side, w / 2), 1, 0],
    [b.clone().addScaledVector(_side, -w / 2).addScaledVector(ax, h), 0, 1],
    [b.clone().addScaledVector(_side, w / 2).addScaledVector(ax, h), 1, 1],
  ];
  for (const [q, u, v] of P) {
    const [n, c] = nf(q);
    A.v(q.x, q.y, q.z, u, v, c[0], c[1], c[2], n.x, n.y, n.z);
  }
  A.i.push(i0, i0 + 1, i0 + 2, i0 + 2, i0 + 1, i0 + 3);
}

/** Texture chùm lá (cho tán ở xa): khối lá tròn mép lởm chởm, lá đậm ở lõi */
let CLUMP = null;
function clumpTex() {
  if (CLUMP) return CLUMP;
  const K = rngKit(mulberry32(777));
  CLUMP = tex(256, 256, (g) => {
    for (let i = 0; i < 900; i++) {
      const a = K.r(0, TAU),
        rr = 118 * Math.sqrt(K.rng()) * (0.75 + 0.25 * Math.sin(a * 5 + 1.3)),
        x = 128 + Math.cos(a) * rr,
        y = 128 + Math.sin(a) * rr * 0.92,
        L = K.r(7, 15),
        inner = 1 - rr / 118;
      g.save();
      g.translate(x, y);
      g.rotate(K.r(0, TAU));
      g.fillStyle = `hsl(${K.r(84, 116)},${K.r(36, 58)}%,${K.r(14, 26) + 14 * (1 - inner) * K.rng()}%)`;
      g.beginPath();
      g.ellipse(0, 0, L * 0.4, L * 0.68, 0, 0, TAU);
      g.fill();
      g.restore();
    }
  });
  return CLUMP;
}

/* ---------- khung cây (dữ liệu, cục bộ: gốc tại 0,0,0 = mặt đất tâm thân) ---------- */
function skeleton(g) {
  const K = rngKit(mulberry32(g.seed * 7919 + 3)),
    R = g.R,
    y0 = meshH(g.x, g.z);
  const gy = (lx, lz) => meshH(g.x + lx, g.z + lz) - y0;
  // đường tâm thân: nghiêng nhẹ + uốn
  const ph1 = K.r(0, TAU),
    ph2 = K.r(0, TAU),
    lx = K.r(-1, 1) * 0.03,
    lz = K.r(-1, 1) * 0.03;
  const center = (y) => {
    const k = Math.min(1, Math.max(0, y) / g.trunkH);
    return new V3(lx * y + Math.sin(y * 0.13 + ph1) * 0.4 * k, y, lz * y + Math.cos(y * 0.11 + ph2) * 0.4 * k);
  };
  // rễ: phương vị + độ lớn (vè gốc trùng phương rễ)
  const nR = K.i(7, 10),
    roots = [];
  for (let k = 0; k < nR; k++) {
    const w = K.r(0.55, 1.2);
    roots.push({ az: (k / nR) * TAU + K.r(-0.25, 0.25), w, butt: w > 0.85 });
  }
  const burls = [];
  for (let k = 0, n = K.i(4, 7); k < n; k++) burls.push({ y: K.r(1.2, g.trunkH * 0.95), az: K.r(0, TAU), s: K.r(0.45, 1.1), a: K.r(0.1, 0.24) });
  const hol = { y: K.r(1.4, 3.2), az: K.r(0, TAU), s: R * K.r(0.42, 0.55), d: 0.55 };
  const F = g.fused || 0,
    fph = K.r(0, TAU),
    tw = g.twist || 0.02;
  const rb = (y) => {
    let r = R * (1 - 0.24 * Math.min(1, Math.max(0, y) / g.trunkH));
    if (y > g.trunkH) r *= 1 - 0.8 * sstep(g.trunkH, g.trunkH + R * 0.9, y);
    return r;
  };
  /** hệ số bán kính thân theo độ cao + phương vị (loe gốc theo rễ, gân, bướu, hốc, nhiễu) */
  const holeQ = (y, az) => Math.hypot(angDiff(az, hol.az) * R, (y - hol.y) * 0.5) / hol.s;
  const trunkMul = (y, az, px, pz) => {
    const above = y - gy(px, pz),
      fl = Math.exp(-Math.max(0, above) / (R * 0.75));
    let lobe = 0;
    for (const r of roots) {
      const c = Math.cos(az - r.az);
      if (c > 0) lobe += r.w * Math.pow(c, 14);
    }
    let m = 1 + fl * (0.18 + 0.95 * lobe);
    if (F) m += (0.14 * Math.pow(Math.max(0, Math.cos(F * (az + tw * y) + fph)), 2) - 0.05) * (1 - 0.6 * fl);
    else m += 0.035 * Math.cos(11 * az + tw * y * 4 + fph);
    m += 0.17 * (noise3(px * 0.24 + g.seed, y * 0.24, pz * 0.24) - 0.5) + 0.07 * (noise3(px * 0.85, y * 0.85 + g.seed, pz * 0.85) - 0.5);
    for (const b of burls) {
      const da = angDiff(az, b.az) * R,
        dy = y - b.y;
      m += b.a * Math.exp(-(da * da + dy * dy) / (b.s * b.s));
    }
    m -= hol.d * sstep(1.0, 0.5, holeQ(y, az));
    return m;
  };
  const S = {
    g,
    K,
    R,
    y0,
    gy,
    center,
    roots,
    rb,
    trunkMul,
    holeQ,
    limbs: [],
    stubs: [],
    tips: [],
    roots2: [],
    pillars: [],
    strands: [],
    vines: [],
    fallen: null,
  };

  /* ---- cành: đệ quy ---- */
  const crownC = new V3(0, (g.H + g.trunkH * 0.9) / 2, 0),
    crownR = new V3(g.crown, (g.H - g.trunkH * 0.9) / 2, g.crown);
  S.crownC = crownC;
  S.crownR = crownR;
  const KIDS = [null, [3, 4], [3, 4], [3, 4]],
    SPREAD = [0, 0.8, 0.72, 0.62],
    RATIO = [0, 0.55, 0.58, 0.62],
    RADR = [0, 0.5, 0.55, 0.5],
    UPK = [0, 0.03, 0.1, 0.16, 0.2],
    BEND = [0, 0.1, 0.18, 0.24, 0.3],
    SEGL = [0, 2.0, 1.4, 0.95, 0.7];
  let deadForce = 2;
  function grow(start, dir, len, rad, depth, fl = {}) {
    const n = Math.max(2, Math.min(10, Math.round(len / SEGL[depth]))),
      d = dir.clone().normalize(),
      pts = [start.clone()],
      rads = [rad * 1.12];
    let p = start.clone();
    const brk = fl.brk || 0; // 0 = không gãy, còn lại = tỉ lệ chiều dài tại chỗ gãy
    const nUse = brk ? Math.max(1, Math.round(n * brk)) : n;
    for (let i = 0; i < nUse; i++) {
      d.x += K.r(-1, 1) * BEND[depth];
      d.z += K.r(-1, 1) * BEND[depth];
      d.y += K.r(-0.5, 0.5) * BEND[depth] + UPK[depth];
      // cành chính dài: võng xuống giữa rồi ngóc đầu
      if (depth == 1 && !fl.leader) d.y -= 0.07 * Math.sin((i / n) * Math.PI);
      // giữ trong khối tán (elip)
      const e = _q.copy(p).sub(crownC).divide(crownR),
        el = e.length();
      if (el > 0.92 && depth > 1) {
        e.normalize();
        const out = d.dot(e);
        if (out > 0) d.addScaledVector(e, -out * Math.min(1, (el - 0.92) * 3));
      }
      if (p.y > g.H - 2.5) d.y -= 0.3;
      d.normalize();
      p = p.clone().addScaledVector(d, len / n);
      pts.push(p);
      rads.push(Math.max(0.02, rad * (1 - ((i + 1) / n) * 0.58)));
    }
    const L = { pts, rads, depth, dead: !!fl.dead, brk: !!brk };
    S.limbs.push(L);
    if (brk) {
      S.stubs.push({ p: p.clone(), d: d.clone(), r: rads[rads.length - 1], big: depth == 1, len: len * (1 - brk), dead: true });
      L.end = 'stub';
    } else if (depth == 4) {
      if (!fl.dead) S.tips.push({ p: p.clone(), d: d.clone(), depth });
      L.end = 'cap';
    } else L.end = 'cap';
    if (depth == 4) return L;
    if (depth == 3 && !fl.dead) S.tips.push({ p: pts[Math.floor(pts.length / 2)].clone(), d: d.clone(), depth: 3.5 });
    const [k0, k1] = KIDS[depth],
      nk = Math.max(1, K.i(k0, k1) - (fl.dead ? 1 : 0));
    for (let k = 0; k < nk; k++) {
      const t = K.r(0.28, 1);
      if (brk && t > 0.92) continue;
      const fi = t * (pts.length - 1),
        i0 = Math.min(pts.length - 2, Math.floor(fi)),
        f = fi - i0,
        at = pts[i0].clone().lerp(pts[i0 + 1], f),
        rAt = rads[i0] + (rads[i0 + 1] - rads[i0]) * f,
        td = pts[i0 + 1].clone().sub(pts[i0]).normalize();
      const az = (k / nk) * TAU + K.r(-0.5, 0.5),
        ang = SPREAD[depth] * K.r(0.75, 1.25),
        pv = perp(td),
        side = pv.applyAxisAngle(td, az);
      const cd = td.clone().multiplyScalar(Math.cos(ang)).addScaledVector(side, Math.sin(ang));
      cd.y += 0.12;
      cd.normalize();
      const crad = Math.min(rAt * 0.72, rad * RADR[depth]),
        clen = len * RATIO[depth] * K.r(0.75, 1.15);
      const kf = { dead: fl.dead };
      if (!fl.dead && depth == 1 && deadForce > 0 && K.rng() < 0.22) {
        kf.dead = true;
        deadForce--;
      } else if (!fl.dead && depth == 1 && K.rng() < 0.07) kf.dead = true;
      if (depth <= 2 && K.rng() < (depth == 1 ? 0.12 : 0.06)) kf.brk = K.r(0.35, 0.7);
      if (kf.dead && K.rng() < 0.4) kf.brk = K.r(0.5, 0.85);
      const st = at.clone().addScaledVector(cd, -rAt * 0.6);
      grow(st, cd, clen, crad, depth + 1, kf);
    }
    return L;
  }
  // cành chính: quanh đỉnh thân, vươn ngang
  const nL = g.limbs,
    brokenIdx = K.i(0, nL - 1),
    az0 = K.r(0, TAU);
  for (let i = 0; i < nL; i++) {
    const y = g.trunkH * K.r(0.72, 1.0),
      az = az0 + (i / nL) * TAU + K.r(-0.3, 0.3),
      e = K.r(g.limbUp[0], g.limbUp[1]);
    const dir = new V3(Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az));
    const reach = g.crown * K.r(0.62, 0.8),
      len = Math.min(reach / Math.max(0.35, Math.cos(e)), (g.H - 4 - y) / Math.max(0.2, Math.sin(e)) + 2),
      rad = R * K.r(0.4, 0.52);
    const fl = {};
    if (i == brokenIdx) fl.brk = K.r(0.38, 0.52);
    const L = grow(center(y), dir, len, rad, 1, fl);
    L.main = true;
    L.az = az;
  }
  // ngọn chính tiếp thân lên cao
  {
    const y = g.trunkH,
      d = new V3(K.r(-0.12, 0.12), 1, K.r(-0.12, 0.12)),
      L = grow(center(y - 0.3), d, (g.H - g.trunkH) * 0.6, R * 0.5, 1, { leader: true });
    L.main = true;
  }

  /* ---- rễ nổi: đường bò theo mặt đất, mặt cắt elip; gần gốc thành vè cao ---- */
  const rootPath = (sx, sz, az, Lr, rx0, butt, w) => {
    const out = [];
    let x = sx,
      z = sz,
      a = az;
    const step = 0.32,
      n = Math.max(4, Math.round(Lr / step));
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        rx = rx0 * Math.pow(1 - t, 1.15) + 0.045,
        top = rx * 0.62 + (butt ? R * 1.25 * w * Math.pow(Math.max(0, 1 - t * 1.25), 2.4) : 0),
        ry = top * 0.5 + rx * 0.5 + 0.12,
        gr = gy(x, z),
        cy = gr + top - ry - 0.28 * sstep(0.82, 1, t);
      out.push({ x, z, cy, rx, ry, top });
      a += K.r(-0.16, 0.16);
      x += Math.cos(a) * step;
      z += Math.sin(a) * step;
    }
    return out;
  };
  for (const r of roots) {
    const Lr = R * K.r(2.1, 3.9) * (0.75 + 0.3 * r.w),
      sx = Math.cos(r.az) * R * 0.3,
      sz = Math.sin(r.az) * R * 0.3,
      path = rootPath(sx, sz, r.az, Lr, R * 0.3 * r.w, r.butt, r.w);
    S.roots2.push(path);
    // nhánh rễ phụ
    if (K.rng() < 0.6) {
      const k = Math.floor(path.length * K.r(0.35, 0.6)),
        q = path[k];
      S.roots2.push(rootPath(q.x, q.z, r.az + K.pick([-1, 1]) * K.r(0.5, 0.9), Lr * K.r(0.35, 0.6), q.rx * 0.6, false, 0));
    }
  }

  /* ---- đa: rễ phụ thả từ cành (rễ trụ chạm đất + chùm rễ treo) ---- */
  if (g.aerial) {
    const cand = [];
    for (const L of S.limbs)
      if (L.depth <= 2 && !L.dead)
        for (let i = 1; i < L.pts.length; i++) {
          const p = L.pts[i],
            hr = Math.hypot(p.x, p.z);
          if (hr > R * 2 && hr < g.crown * 0.85 && p.y - gy(p.x, p.z) > 4.5) cand.push({ p, r: L.rads[i], depth: L.depth });
        }
    // rễ trụ: chọn điểm xa nhau, không rơi xuống đường mòn
    const pil = [];
    for (let k = 0; k < 400 && pil.length < 7; k++) {
      const c = K.pick(cand);
      if (c.depth != 1) continue;
      const gx = c.p.x + K.r(-0.4, 0.4),
        gz = c.p.z + K.r(-0.4, 0.4);
      if (pathDist(g.x + gx, g.z + gz) < 3.5 || pil.some((q) => Math.hypot(q.x - gx, q.z - gz) < 4.5)) continue;
      pil.push({ x: gx, z: gz, top: c.p.clone(), r: K.r(0.14, 0.3) });
    }
    S.pillars = pil;
    for (let k = 0; k < 90; k++) {
      const c = K.pick(cand),
        gr = gy(c.p.x, c.p.z),
        drop = c.p.y - gr,
        Lh = Math.min(drop - 0.6, K.r(1.5, drop * (K.rng() < 0.3 ? 0.95 : 0.6)));
      if (Lh < 1) continue;
      const n = K.i(2, 4);
      for (let s = 0; s < n; s++) S.strands.push({ top: c.p.clone().add(new V3(K.r(-0.3, 0.3), -c.r * 0.5, K.r(-0.3, 0.3))), len: Lh * K.r(0.7, 1), r: K.r(0.02, 0.06) });
    }
  }
  // dây treo (liana) võng giữa cành chính và cành thấp / thân
  for (let k = 0, n = g.aerial ? 3 : 6; k < n; k++) {
    const L = K.pick(S.limbs.filter((l) => l.depth == 1 && l.pts.length > 3)),
      a = L.pts[K.i(2, L.pts.length - 1)],
      gr = gy(a.x, a.z),
      Lh = Math.min(a.y - gr - 1.5, K.r(3, 9));
    if (Lh > 1.5) S.strands.push({ top: a.clone(), len: Lh, r: K.r(0.035, 0.07), liana: true });
  }

  /* ---- dây leo quấn thân ---- */
  for (let k = 0, n = g.id == 'lim' ? 2 : 3; k < n; k++) {
    const pts = [],
      az0v = K.r(0, TAU),
      turn = K.r(0.18, 0.3) * K.pick([-1, 1]),
      vr = K.r(0.05, 0.085),
      top = g.trunkH * K.r(0.75, 1.0);
    for (let y = -0.2; y < top; y += 0.28) {
      const az = az0v + y * turn + 0.15 * Math.sin(y * 1.3 + k),
        c = center(y),
        dx = Math.cos(az),
        dz = Math.sin(az),
        rr = rb(y) * trunkMul(y, az, c.x + dx * rb(y), c.z + dz * rb(y)) + vr * 0.7;
      pts.push(new V3(c.x + dx * rr, Math.max(y, gy(c.x + dx * rr, c.z + dz * rr) + 0.02), c.z + dz * rr));
    }
    S.vines.push({ pts, r: vr });
  }

  /* ---- cành lớn gãy rơi dưới gốc (phần còn lại của cành chính gãy) ---- */
  {
    const st = S.stubs.find((s) => s.big);
    const r0 = st ? st.r * 0.95 : R * 0.3,
      len = Math.min(13, st ? st.len : 9);
    let best = null;
    for (let k = 0; k < 24; k++) {
      const az = (st ? Math.atan2(st.p.z, st.p.x) : 0) + K.r(-0.9, 0.9),
        dist = K.r(R * 2.4, R * 3.6),
        sx = Math.cos(az) * dist,
        sz = Math.sin(az) * dist,
        ha = az + K.pick([-1, 1]) * K.r(0.9, 1.6),
        ex = sx + Math.cos(ha) * len,
        ez = sz + Math.sin(ha) * len;
      let ok = true;
      for (let t = 0; t <= 1; t += 0.1) if (pathDist(g.x + sx + (ex - sx) * t, g.z + sz + (ez - sz) * t) < 2.4) ok = false;
      if (!ok) continue;
      best = { sx, sz, ex, ez };
      break;
    }
    if (best) {
      const n = Math.round(len / 0.7),
        pts = [],
        rads = [];
      const ph = K.r(0, TAU);
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          r = r0 * (1 - 0.55 * t),
          x = best.sx + (best.ex - best.sx) * t + Math.sin(t * 3 + ph) * 0.35,
          z = best.sz + (best.ez - best.sz) * t + Math.cos(t * 2.4 + ph) * 0.35;
        pts.push(new V3(x, gy(x, z) + r * 0.72, z));
        rads.push(r);
      }
      // nhánh khô gãy chĩa lên từ thân cành rơi
      const kids = [];
      for (let k = 0; k < 4; k++) {
        const i = K.i(2, n - 1),
          at = pts[i],
          td = pts[Math.min(n, i + 1)].clone().sub(at).normalize(),
          side = perp(td).applyAxisAngle(td, K.r(-1.2, 1.2) + (k % 2 ? Math.PI : 0)),
          cd = td.clone().multiplyScalar(0.5).add(side).add(new V3(0, 0.45, 0)).normalize(),
          cl = K.r(1.4, 3.2),
          cr = rads[i] * K.r(0.3, 0.45),
          q = [at.clone().addScaledVector(cd, -rads[i] * 0.4)],
          qr = [cr];
        for (let s = 1; s <= 3; s++) {
          q.push(q[s - 1].clone().addScaledVector(cd, cl / 3).add(new V3(K.r(-0.1, 0.1), -0.05 * s, K.r(-0.1, 0.1))));
          qr.push(cr * (1 - s * 0.2));
        }
        kids.push({ pts: q, rads: qr, brk: K.rng() < 0.6 });
      }
      S.fallen = { pts, rads, kids };
    }
  }
  return S;
}

/* ---------- dựng hình từ khung ---------- */
const DEAD = [0.8, 0.79, 0.77];
function buildNear(S, lq) {
  const { g, K, R, center, rb, trunkMul, holeQ, gy } = S,
    bark = new Acc(),
    wood = new Acc(),
    leaf = new Acc(),
    tU = g.tile[0],
    tV = g.tile[1],
    tint = g.tint;
  // thân
  {
    const ys = [];
    for (let y = -2.4; y < g.trunkH + R * 0.9; y += y < 2.6 ? 0.16 : y < 6 ? 0.3 : 0.55) ys.push(y);
    ys.push(g.trunkH + R * 0.9);
    const pts = ys.map(center),
      rads = ys.map(rb);
    tube(bark, pts, rads, {
      radial: lq ? 40 : 60,
      tileU: tU,
      tileV: tV,
      n0: new V3(1, 0, 0),
      bump: (i, dir, c) => trunkMul(ys[i], Math.atan2(dir.z, dir.x), c.x + dir.x * rads[i], c.z + dir.z * rads[i]),
      col: (i, dir) => {
        const y = ys[i],
          az = Math.atan2(dir.z, dir.x),
          hq = holeQ(y, az),
          dk = hq < 0.85 ? 0.1 + 0.9 * sstep(0.35, 0.85, hq) : 1,
          damp = 0.82 + 0.18 * sstep(0, 1.2, y);
        return [tint[0] * dk * damp, tint[1] * dk * damp, tint[2] * dk * damp];
      },
    });
  }
  // cành
  const RADIAL = lq ? [0, 16, 9, 6, 4] : [0, 22, 12, 7, 5];
  for (const L of S.limbs) {
    const pts = L.pts.slice(),
      rads = L.rads.slice();
    if (L.end == 'cap') {
      const d = pts[pts.length - 1].clone().sub(pts[pts.length - 2]).normalize(),
        r = rads[rads.length - 1];
      pts.push(pts[pts.length - 1].clone().addScaledVector(d, r * 1.6));
      rads.push(r * 0.12);
    }
    const c = L.dead ? DEAD : tint;
    tube(bark, pts, rads, {
      radial: RADIAL[L.depth],
      tileU: tU,
      tileV: tV,
      c,
      // cành chính: bướu + nhiễu nhẹ cho xù xì
      bump: L.depth <= 2 ? (i, dir, q) => 1 + 0.12 * (noise3(q.x * 0.6 + dir.x, q.y * 0.6 + dir.y, q.z * 0.6 + dir.z) - 0.5) : null,
    });
  }
  // mỏm gãy
  for (const s of S.stubs) stub(wood, s.p, s.d, s.r, K, { n: s.big ? 18 : 12, splits: s.big ? 3 : 1 });
  // rễ nổi
  for (const path of S.roots2) {
    const pts = path.map((q) => new V3(q.x, q.cy, q.z));
    tube(bark, pts, path.map((q) => q.rx), {
      up: true,
      radial: lq ? 10 : 14,
      ry: path.map((q) => q.ry),
      tileU: tU,
      tileV: tV,
      col: (i) => {
        const k = 0.8 + 0.2 * sstep(0, 0.6, path[i].top);
        return [tint[0] * k, tint[1] * k, tint[2] * k];
      },
      bump: (i, dir, c) => 1 + 0.14 * (noise3(c.x * 0.7 + dir.x, c.y * 0.7 + dir.y, c.z * 0.7) - 0.5),
    });
  }
  // rễ trụ (đa)
  for (const p of S.pillars) {
    const gr = gy(p.x, p.z),
      pts = [],
      rads = [];
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        y = gr - 0.4 + (p.top.y - gr + 0.4) * t,
        x = p.x + (p.top.x - p.x) * t * t + Math.sin(t * 5 + p.r * 9) * 0.12,
        z = p.z + (p.top.z - p.z) * t * t + Math.cos(t * 4 + p.r * 7) * 0.12;
      pts.push(new V3(x, y, z));
      rads.push(p.r * (1 + 0.9 * Math.exp(-t * 9)) * (1 - 0.35 * t));
    }
    tube(bark, pts, rads, {
      radial: 12,
      tileU: tU,
      tileV: tV,
      c: [tint[0] * 0.95, tint[1] * 0.92, tint[2] * 0.88],
      bump: (i, dir, c) => 1 + 0.25 * (noise3(c.x * 2 + dir.x * 2, c.y * 1.5, c.z * 2 + dir.z * 2) - 0.5),
    });
  }
  // rễ treo / dây treo
  for (const s of S.strands) {
    const pts = [],
      rads = [],
      n = 5,
      ph = s.top.x * 3 + s.top.z;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      pts.push(new V3(s.top.x + Math.sin(ph + t * 2) * 0.15 * t, s.top.y - s.len * t, s.top.z + Math.cos(ph + t * 2.3) * 0.15 * t));
      rads.push(s.r * (1 - 0.5 * t));
    }
    tube(bark, pts, rads, { radial: 4, tileU: 0.5, tileV: 1.5, c: s.liana ? [0.62, 0.6, 0.48] : [0.85, 0.72, 0.6] });
  }
  // dây leo quấn thân + lá thường xuân
  const VL = [0.62, 0.66, 0.46];
  for (const v of S.vines) {
    tube(bark, v.pts, v.pts.map(() => v.r), { radial: 6, tileU: 0.4, tileV: 1, c: [0.56, 0.52, 0.42] });
    for (let i = 2; i < v.pts.length; i++) {
      if (K.rng() < 0.35) continue;
      const p = v.pts[i],
        c = center(p.y),
        out = new V3(p.x - c.x, 0, p.z - c.z).normalize(),
        ax = out.clone().multiplyScalar(K.r(0.3, 0.8)).add(new V3(K.r(-0.5, 0.5), K.r(0.3, 1), K.r(-0.5, 0.5))).normalize(),
        h = K.r(0.45, 0.8),
        nn = out.clone().add(new V3(0, 0.35, 0)).normalize(),
        b = K.r(0.75, 1.05);
      leafCard(leaf, p.clone().addScaledVector(out, 0.04), ax, K.r(0, TAU), h * 0.6, h, () => [nn, [VL[0] * b, VL[1] * b, VL[2] * b]]);
    }
  }
  // cành rơi
  if (S.fallen) {
    const f = S.fallen;
    tube(bark, f.pts, f.rads, { radial: 16, tileU: tU, tileV: tV, c: DEAD });
    const d0 = f.pts[0].clone().sub(f.pts[1]).normalize();
    stub(wood, f.pts[0], d0, f.rads[0], K, { n: 18, splits: 3 });
    const n = f.pts.length - 1,
      de = f.pts[n].clone().sub(f.pts[n - 1]).normalize();
    stub(wood, f.pts[n], de, f.rads[n], K, { n: 10 });
    for (const k of f.kids) {
      const pts = k.pts.slice(),
        rads = k.rads.slice(),
        d = pts[pts.length - 1].clone().sub(pts[pts.length - 2]).normalize();
      if (!k.brk) {
        pts.push(pts[pts.length - 1].clone().addScaledVector(d, rads[rads.length - 1] * 1.5));
        rads.push(rads[rads.length - 1] * 0.1);
      }
      tube(bark, pts, rads, { radial: 7, tileU: tU, tileV: tV, c: DEAD });
      if (k.brk) stub(wood, pts[pts.length - 1], d, rads[rads.length - 1], K, { n: 8 });
    }
  }
  // tán lá: chùm thẻ ở đầu cành, pháp tuyến theo khối tán, tối dần vào lõi
  const C = S.crownC,
    CR = S.crownR,
    lc = new THREE.Color(),
    nTip = lq ? 14 : 22;
  const crownNF = (col, td) => (q) => {
    const e = q.clone().sub(C).divide(CR),
      el = Math.min(1, e.length()),
      n = e.normalize().multiply(new V3(1, 0.65, 1)).add(new V3(0, 0.38, 0)).normalize().lerp(td, 0.2).normalize(),
      ao = 0.5 + 0.5 * Math.pow(el, 1.3),
      lo = 0.82 + 0.18 * sstep(C.y - CR.y, C.y, q.y),
      k = ao * lo;
    return [n, [col.r * k, col.g * k, col.b * k]];
  };
  for (const t of S.tips) {
    const small = t.depth == 3.5,
      c = t.p.clone().addScaledVector(t.d, 0.35),
      nc = small ? Math.round(nTip * 0.6) : nTip;
    lc.setHSL(g.leaf[0] + K.r(-0.025, 0.025), g.leaf[1] + K.r(-0.08, 0.08), g.leaf[2] + K.r(-0.05, 0.06));
    const nf = crownNF(lc, t.d);
    for (let k = 0; k < nc; k++) {
      const off = new V3(K.r(-1, 1), K.r(-0.6, 0.7), K.r(-1, 1)).multiplyScalar(small ? 1.1 : 1.6),
        ax = t.d
          .clone()
          .multiplyScalar(0.6)
          .add(new V3(K.r(-0.9, 0.9), K.r(-0.4, 0.6) + 0.55, K.r(-0.9, 0.9)))
          .normalize(),
        h = K.r(2.1, 3.2) * (small ? 0.85 : 1);
      leafCard(leaf, c.clone().add(off).addScaledVector(ax, -0.3 * h), ax, K.r(0, TAU), h * 0.56, h, nf);
    }
  }
  return { bark: bark.geo(), wood: wood.geo(), leaf: leaf.geo(true) };
}

/** Bản xa: thân + cành chính thô, rễ chính, cành rơi; tán = thẻ chùm lá xếp chéo theo cụm đầu cành */
function buildFar(S) {
  const { g, R, center, rb, trunkMul, gy } = S,
    bark = new Acc(),
    leaf = new Acc(),
    tU = g.tile[0],
    tV = g.tile[1],
    tint = g.tint;
  {
    const ys = [];
    for (let y = -2.4; y < g.trunkH + R * 0.9; y += y < 3 ? 0.5 : 1.4) ys.push(y);
    ys.push(g.trunkH + R * 0.9);
    const pts = ys.map(center),
      rads = ys.map(rb);
    tube(bark, pts, rads, {
      radial: 16,
      tileU: tU,
      tileV: tV,
      n0: new V3(1, 0, 0),
      c: tint,
      bump: (i, dir, c) => trunkMul(ys[i], Math.atan2(dir.z, dir.x), c.x + dir.x * rads[i], c.z + dir.z * rads[i]),
    });
  }
  for (const L of S.limbs) {
    if (L.depth > 2) continue;
    const pts = L.pts.filter((_, i) => i % 2 == 0 || i == L.pts.length - 1),
      rads = L.rads.filter((_, i) => i % 2 == 0 || i == L.rads.length - 1);
    if (pts.length < 2) continue;
    tube(bark, pts, rads, { radial: L.depth == 1 ? 7 : 4, tileU: tU, tileV: tV, c: L.dead ? DEAD : tint });
  }
  for (const path of S.roots2) {
    const p2 = path.filter((_, i) => i % 3 == 0);
    if (p2.length < 2) continue;
    tube(bark, p2.map((q) => new V3(q.x, q.cy, q.z)), p2.map((q) => q.rx), { up: true, radial: 6, ry: p2.map((q) => q.ry), tileU: tU, tileV: tV, c: tint });
  }
  for (const p of S.pillars) {
    const gr = gy(p.x, p.z);
    tube(bark, [new V3(p.x, gr - 0.4, p.z), p.top.clone()], [p.r * 1.3, p.r * 0.7], { radial: 6, tileU: tU, tileV: tV, c: tint });
  }
  if (S.fallen) tube(bark, S.fallen.pts.filter((_, i) => i % 2 == 0), S.fallen.rads.filter((_, i) => i % 2 == 0), { radial: 8, tileU: tU, tileV: tV, c: DEAD });
  // tán xa: gom đầu cành theo ô 3D 5.5m -> mỗi cụm 3 thẻ đứng chéo + 1 thẻ nằm
  const cells = new Map(),
    CS = 5.5;
  for (const t of S.tips) {
    const k = [Math.floor(t.p.x / CS), Math.floor(t.p.y / CS), Math.floor(t.p.z / CS)].join(',');
    (cells.get(k) || cells.set(k, []).get(k)).push(t.p);
  }
  const C = S.crownC,
    CR = S.crownR,
    lc = new THREE.Color(),
    K = rngKit(mulberry32(g.seed + 99));
  for (const list of cells.values()) {
    const c = new V3();
    list.forEach((p) => c.add(p));
    c.divideScalar(list.length);
    let sp = 0;
    list.forEach((p) => (sp = Math.max(sp, p.distanceTo(c))));
    const rad = 2.4 + sp * 0.9;
    lc.setHSL(g.leaf[0] + K.r(-0.02, 0.02), g.leaf[1], g.leaf[2] + K.r(-0.04, 0.04));
    const nf = (q) => {
      const e = q.clone().sub(C).divide(CR),
        el = Math.min(1, e.length()),
        n = e.normalize().multiply(new V3(1, 0.65, 1)).add(new V3(0, 0.38, 0)).normalize(),
        k = 0.55 + 0.45 * Math.pow(el, 1.3);
      return [n, [lc.r * k, lc.g * k, lc.b * k]];
    };
    const a0 = K.r(0, Math.PI);
    for (let k = 0; k < 3; k++) {
      const a = a0 + (k * Math.PI) / 3,
        ax = new V3(0, 1, 0);
      _rq.setFromAxisAngle(UP, a);
      leafCard(leaf, c.clone().add(new V3(0, -rad, 0)), ax, a, rad * 2.1, rad * 2, nf);
    }
    leafCard(leaf, c.clone().add(new V3(-rad, 0.2, 0)), new V3(1, 0.08, 0).normalize(), 0, rad * 2, rad * 2, nf);
  }
  return { bark: bark.geo(), leaf: leaf.geo(true) };
}

/* ---------- vật liệu ---------- */
const GLSL_NOISE = `float gh3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float gn3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(gh3(i),gh3(i+vec3(1,0,0)),f.x),mix(gh3(i+vec3(0,1,0)),gh3(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(gh3(i+vec3(0,0,1)),gh3(i+vec3(1,0,1)),f.x),mix(gh3(i+vec3(0,1,1)),gh3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
/** Gió chậm cho cây cao (lắc cả cây theo độ cao chuẩn hoá, lá rung nhẹ) + rêu / địa y loang trên vỏ (o.moss) */
function giantShader(mat, { H, amp = 0.35, leaf = false, moss = 0, lichen = 0, mossMap = null, base = 0 }) {
  const prev = mat.onBeforeCompile;
  const U = {
    uTime: WIND,
    uGH: { value: H },
    uGA: { value: amp },
    uBase: { value: base },
    uMoss: { value: moss },
    uLichen: { value: lichen },
    uMossMap: { value: mossMap },
  };
  mat.userData.giant = U;
  mat.onBeforeCompile = (sh, r) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader =
      'uniform float uTime,uGH,uGA;\nvarying vec3 vGW;varying vec3 vGN;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 {float hh=max(position.y,0.)/uGH;float kk=hh*hh*uGA;vec3 ip=modelMatrix[3].xyz;
 float gw=sin(uTime*.42+ip.x*.013)*.62+sin(uTime*.97+ip.z*.021+hh*1.4)*.28+sin(uTime*2.2+hh*7.+position.x*.15)*.1;
 transformed.x+=gw*kk;transformed.z+=gw*kk*.55;
 ${leaf ? 'transformed+=normal*sin(uTime*3.3+dot(position,vec3(.9,1.3,.7)))*.07*hh;' : ''}
 vGW=(modelMatrix*vec4(transformed,1.)).xyz;vGN=normalize(mat3(modelMatrix)*objectNormal);}`,
      );
    sh.fragmentShader = 'varying vec3 vGW;varying vec3 vGN;\nuniform float uBase,uMoss,uLichen;uniform sampler2D uMossMap;\n' + GLSL_NOISE + '\n' + sh.fragmentShader;
    if (moss > 0 || lichen > 0)
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
 {float nm=gn3(vGW*.3)*.62+gn3(vGW*1.25)*.38;float hb=vGW.y-uBase;
  float mm=nm*1.05+vGN.y*.5+(1.-smoothstep(0.,6.,hb))*.3-.05*smoothstep(8.,30.,hb)-.78;
  mm=smoothstep(0.,.3,mm)*uMoss;
  vec3 mc=texture2D(uMossMap,vMapUv*1.7).rgb*vec3(.8,1.,.62);
  diffuseColor.rgb=mix(diffuseColor.rgb,mc,mm);
  float li=gn3(vGW*1.7+7.3)*.7+gn3(vGW*5.1)*.3;
  float lm=smoothstep(.6,.68,li)*uLichen*(1.-mm);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.26,.28,.22)*(.8+.4*gn3(vGW*14.)),lm*.6);}`,
      );
    if (prev) prev(sh, r);
  };
  const pk = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.customProgramCacheKey = () => pk + '_giant' + leaf + (moss > 0 || lichen > 0);
  return mat;
}
function barkMat(id, size, g, base, mossT) {
  const t = pbr(id, size);
  return giantShader(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: t.map,
      normalMap: t.normalMap,
      normalScale: new THREE.Vector2(2.2, 2.2),
      roughnessMap: t.arm,
      aoMap: t.arm,
      aoMapIntensity: 1,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.45,
    }),
    { H: g.H, amp: 0.3, moss: 0.95, lichen: 0.9, mossMap: mossT.map, base },
  );
}
function leafMat(map, g, far) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: far ? 0.5 : 0.45, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
  giantShader(m, { H: g.H, amp: 0.35, leaf: true });
  // tán sáng tự nhiên: pháp tuyến đã bẻ theo khối tán trong lưới (bend 0), xuyên sáng ngược nắng
  foliage(m, { H: g.H, bend: 0, trans: 0.65, lift: 1.4 });
  m.color.setRGB(1.02, 1.06, 0.94);
  return m;
}

/* ---------- va chạm: lưới độ cao mặt rễ + gốc loe ---------- */
const RC = 0.25;
function raster(S) {
  const { g, R, rb, trunkMul, center, gy, y0 } = S,
    E = R * 5.2 + 2,
    n = Math.ceil((2 * E) / RC),
    H = new Float32Array(n * n).fill(-1e9);
  const put = (x, z, h) => {
    const i = Math.floor((x + E) / RC),
      j = Math.floor((z + E) / RC);
    if (i >= 0 && j >= 0 && i < n && j < n && h > H[j * n + i]) H[j * n + i] = h;
  };
  // rễ: mặt elip theo khoảng cách ngang tới đường tâm
  for (const path of S.roots2)
    for (let k = 0; k < path.length - 1; k++) {
      const a = path[k],
        b = path[k + 1],
        rx = Math.max(a.rx, b.rx),
        x0 = Math.min(a.x, b.x) - rx,
        x1 = Math.max(a.x, b.x) + rx,
        z0 = Math.min(a.z, b.z) - rx,
        z1 = Math.max(a.z, b.z) + rx;
      const vx = b.x - a.x,
        vz = b.z - a.z,
        vv = vx * vx + vz * vz || 1;
      for (let x = x0; x <= x1; x += RC * 0.7)
        for (let z = z0; z <= z1; z += RC * 0.7) {
          const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / vv)),
            d = Math.hypot(x - a.x - vx * t, z - a.z - vz * t),
            r = a.rx + (b.rx - a.rx) * t;
          if (d >= r) continue;
          const cy = a.cy + (b.cy - a.cy) * t,
            ry = a.ry + (b.ry - a.ry) * t;
          put(x, z, cy + ry * Math.sqrt(1 - (d / r) ** 2));
        }
    }
  // gốc loe: độ cao nơi bán kính thân (theo phương vị) còn vượt khoảng cách tới tâm
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const x = -E + (i + 0.5) * RC,
        z = -E + (j + 0.5) * RC,
        rho = Math.hypot(x, z);
      if (rho > R * 2.6) continue;
      const az = Math.atan2(z, x);
      let top = -1e9;
      for (let y = -0.4; y < 4; y += 0.2) {
        const c = center(y),
          rr = rb(y) * trunkMul(y, az, c.x + Math.cos(az) * rb(y), c.z + Math.sin(az) * rb(y));
        if (rr >= rho) top = y;
        else if (y > 0.5) break;
      }
      if (top > -1e9 && top > H[j * n + i]) H[j * n + i] = top;
    }
  // về toạ độ thế giới
  for (let k = 0; k < H.length; k++) if (H[k] > -1e8) H[k] += y0;
  return {
    E,
    n,
    H,
    at(wx, wz) {
      const x = wx - g.x,
        z = wz - g.z;
      if (Math.abs(x) >= E || Math.abs(z) >= E) return null;
      const h = H[Math.floor((z + E) / RC) * n + Math.floor((x + E) / RC)];
      return h > hAt(wx, wz) + 0.03 ? h : null;
    },
  };
}

/** Dựng các cây cổ thụ. Trả về { group, colliders, zone, setLevel, dispose, stats } */
export function addGiants(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group();
  group.name = 'giants';
  const T = treeTextures(),
    size = level == 'low' ? 512 : 1024,
    mossT = pbr('moss_wood', size),
    woodT = pbr('wood_table_worn', size),
    farMap = clumpTex(),
    mats = [],
    geos = [],
    lods = [],
    rasters = [],
    circles = [],
    segs = [];
  const stubMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: woodT.map,
    normalMap: woodT.normalMap,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughnessMap: woodT.arm,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.4,
  });
  let tris = 0;
  const t0 = performance.now();
  for (const g of GIANTS) {
    const S = skeleton(g),
      near = buildNear(S, level == 'low'),
      far = buildFar(S);
    const bm = barkMat(g.bark, size, g, S.y0, mossT),
      sm = giantShader(stubMat.clone(), { H: g.H, amp: 0.3 }),
      lm = leafMat(T.sprig, g, false),
      fm = leafMat(farMap, g, true);
    mats.push(bm, sm, lm, fm);
    const mk = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      geos.push(geo);
      return m;
    };
    const nearG = new THREE.Group(),
      farG = new THREE.Group();
    nearG.add(mk(near.bark, bm), mk(near.wood, sm), mk(near.leaf, lm));
    farG.add(mk(far.bark, bm), mk(far.leaf, fm));
    for (const geo of [near.bark, near.wood, near.leaf]) tris += geo.index.count / 3;
    const lod = new THREE.LOD();
    lod.name = 'giant_' + g.id;
    lod.position.set(g.x, S.y0, g.z);
    lod.addLevel(nearG, 0, 0.06);
    lod.addLevel(farG, 420, 0.06);
    group.add(lod);
    lods.push(lod);
    // va chạm: thân, rễ trụ, cành rơi, lưới mặt rễ
    circles.push({ x: g.x + S.center(1).x, z: g.z + S.center(1).z, r: g.R * 0.98 });
    for (const p of S.pillars) circles.push({ x: g.x + p.x, z: g.z + p.z, r: p.r * 1.25 });
    if (S.fallen) {
      const f = S.fallen;
      for (let i = 0; i < f.pts.length - 1; i++) {
        const a = f.pts[i],
          b = f.pts[i + 1];
        segs.push({ ax: g.x + a.x, az: g.z + a.z, bx: g.x + b.x, bz: g.z + b.z, r: f.rads[i] * 0.95, top: S.y0 + Math.max(a.y, b.y) + f.rads[i] * 0.9, bot: S.y0 - 50 });
      }
    }
    rasters.push(raster(S));
    g._S = S;
  }
  scene.add(group);
  const zone = {
    floor(x, z) {
      let best = null;
      for (const r of rasters) {
        const h = r.at(x, z);
        if (h != null && (best == null || h > best)) best = h;
      }
      return best;
    },
    ceil: () => 1e9,
  };
  function setLevel(q) {
    const d = q == 'low' ? 200 : 420;
    for (const l of lods) l.levels[1].distance = d;
  }
  setLevel(level);
  return {
    group,
    colliders: { circles, segs },
    zone,
    setLevel,
    stats: { giants: GIANTS.length, tris: Math.round(tris), buildMs: Math.round(performance.now() - t0) },
    dispose() {
      scene.remove(group);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
