/* Đảo núi lớn (tây nam xa): ở xa vẫn là lưới thô 13m của terrain.js; quanh ga cáp treo thay bằng một ô lưới chi tiết
 * (~0.8m, 208 x 208m) đi bộ được: khoét các ô lưới thô tương ứng, mép ô chi tiết lấy đúng độ cao nội suy của lưới thô
 * nên không hở / không lệch; vào trong hoà dần sang hình dạng chi tiết (nhiễu nhỏ), san nền ga, đường mòn từ ga
 * xuống bãi biển. Màu + texture mặt đất như đảo chính (Leafy Grass / Sand 03 / Damp Beach Sand 02),
 * cây (cùng loài với đảo chính, qua vegetation.js), cỏ (theo hAt), đá CC0 (Rock 07, Namaqualand Boulder 02). */
import * as THREE from 'three';
import { fbm } from './util.js';
import { CLEAR_RECTS } from './route.js';
import { EXTRA_GROUND, ISLETS, detailMat, isletH } from './terrain.js';
import { CC, stL, stW } from './cablecar.js';
import { addSpeciesArea } from './vegetation.js';
import { MOSSY, instanced } from './props.js';
import { mulberry32, rngKit } from './rng.js';

const I = ISLETS.find((q) => q.id == 'mtn'); // Đảo núi lớn
const B = CC.B;
const CSTEP = (2.4 * I.r) / I.seg, // ô lưới thô
  CX0 = I.x - 1.2 * I.r,
  CZ0 = I.z - 1.2 * I.r;
// ô lưới thô bị thay: 16 x 16 ô quanh ga B
const ci = Math.floor((B.x - CX0) / CSTEP),
  cj = Math.floor((B.z - CZ0) / CSTEP);
const C0 = { i: ci - 7, j: cj - 8 },
  NC = 16,
  K = 16; // chia mỗi ô thô thành K x K ô mịn
export const MTN = {
  x0: CX0 + C0.i * CSTEP,
  z0: CZ0 + C0.j * CSTEP,
  size: NC * CSTEP,
  name: 'Đảo núi lớn',
};
MTN.x1 = MTN.x0 + MTN.size;
MTN.z1 = MTN.z0 + MTN.size;
const N = NC * K,
  STEP = MTN.size / N,
  GN = N + 1;

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const CN = new Map(); // độ cao đỉnh lưới thô (đệm)
/** độ cao lưới thô (đúng tam giác của PlaneGeometry: chéo b–d) */
function coarseH(x, z) {
  const fx = (x - CX0) / CSTEP,
    fz = (z - CZ0) / CSTEP,
    i = Math.floor(fx),
    j = Math.floor(fz),
    u = fx - i,
    v = fz - j;
  const n = (a, b) => {
    const k = a * 1000 + b;
    let h = CN.get(k);
    if (h == null) CN.set(k, (h = isletH(I, CX0 + a * CSTEP, CZ0 + b * CSTEP)));
    return h;
  };
  const ha = n(i, j),
    hb = n(i, j + 1),
    hc = n(i + 1, j + 1),
    hd = n(i + 1, j);
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}

/* nền ga: chữ nhật theo toạ độ ga (phẳng ở P - 0.3), mép hoà 11m */
const PAD = { x0: CC.xBack - 11, x1: CC.xEdge + 1.5, z: CC.W + 3.5, y: B.P - 0.3 };
/* đường mòn (toạ độ ga B): sau ga -> men sườn -> xuống bãi biển phía đông bắc */
const TRAIL_L = [
  [-21.5, 0],
  [-22, 8],
  [-17, 12.6],
  [-6, 12.8],
  [3, 14],
  [9, 19.5],
  [7.5, 27],
  [13, 31],
  [21, 33],
  [26, 39],
  [31, 45.5],
  [36.5, 49.8],
];
export const TRAIL = (() => {
  const c = new THREE.CatmullRomCurve3(
    TRAIL_L.map(([lx, lz]) => {
      const [x, z] = stW(B, lx, lz);
      return new THREE.Vector3(x, 0, z);
    }),
    false,
    'centripetal',
  );
  const len = c.getLength(),
    n = Math.ceil(len / 0.5),
    pts = [];
  for (let k = 0; k <= n; k++) {
    const p = c.getPointAt(k / n);
    pts.push({ x: p.x, z: p.z, s: (k / n) * len, y: 0 });
  }
  return { pts, len, w: 1.5 };
})();
// để trống cây / cỏ / đá trên đường mòn
for (let k = 0; k < TRAIL.pts.length - 8; k += 8) {
  const a = TRAIL.pts[k],
    b = TRAIL.pts[Math.min(TRAIL.pts.length - 1, k + 8)];
  CLEAR_RECTS.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.5, hz: 1.4, rot: Math.atan2(b.z - a.z, b.x - a.x) });
}
// lưới tra khoảng cách tới đường mòn (ô 1m) cho độ cao + tô màu
const TD = (() => {
  const n = Math.ceil(MTN.size) + 1,
    D = new Float32Array(n * n).fill(99),
    Sx = new Int32Array(n * n).fill(-1);
  TRAIL.pts.forEach((p, i) => {
    const i0 = Math.floor(p.x - MTN.x0),
      j0 = Math.floor(p.z - MTN.z0);
    for (let j = j0 - 6; j <= j0 + 6; j++)
      for (let k = i0 - 6; k <= i0 + 6; k++) {
        if (k < 0 || j < 0 || k >= n || j >= n) continue;
        const d = Math.hypot(MTN.x0 + k - p.x, MTN.z0 + j - p.z);
        if (d < D[j * n + k]) ((D[j * n + k] = d), (Sx[j * n + k] = i));
      }
  });
  return { n, D, Sx };
})();
function trailNear(x, z) {
  const fx = x - MTN.x0,
    fz = z - MTN.z0,
    i = Math.floor(fx),
    j = Math.floor(fz),
    n = TD.n;
  if (i < 0 || j < 0 || i >= n - 1 || j >= n - 1) return null;
  const u = fx - i,
    v = fz - j,
    k = j * n + i,
    D = TD.D;
  const d = (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + n] * (1 - u) + D[k + n + 1] * u) * v;
  if (d > 6) return null;
  return { d, i: TD.Sx[k] };
}

/** độ cao chi tiết (trước khi hoà mép): đảo + nhiễu nhỏ, san nền ga */
function natural(x, z) {
  return isletH(I, x, z) + (fbm(x * 0.07, z * 0.07) - 0.5) * 1.6 + (fbm(x * 0.31 + 4, z * 0.31) - 0.5) * 0.35;
}
function padW(x, z) {
  const [lx, lz] = stL(B, x, z);
  const dx = Math.max(PAD.x0 - lx, lx - PAD.x1, 0),
    dz = Math.max(Math.abs(lz) - PAD.z, 0),
    d = Math.hypot(dx, dz);
  return 1 - ss(0, 11, d + (fbm(x * 0.1, z * 0.1) - 0.5) * 4 * Math.min(1, d / 3));
}
function withPad(x, z) {
  const h = natural(x, z),
    w = padW(x, z);
  return h + (PAD.y - h) * w;
}
// độ cao mặt đường mòn: trung bình trượt ±7m của mặt đất (đã san nền) dọc tuyến
{
  const raw = TRAIL.pts.map((p) => withPad(p.x, p.z));
  TRAIL.pts.forEach((p, i) => {
    let s = 0,
      n = 0;
    for (let k = -14; k <= 14; k++) {
      const q = raw[Math.max(0, Math.min(raw.length - 1, i + k))];
      s += q;
      n++;
    }
    p.y = s / n;
  });
  // đầu đường sát nền ga: đúng mặt nền
  for (const p of TRAIL.pts) if (padW(p.x, p.z) > 0.98) p.y = PAD.y;
}
function detailH(x, z) {
  let h = withPad(x, z);
  const t = trailNear(x, z);
  if (t) {
    const w = 1 - ss(TRAIL.w * 0.5 + 0.3, TRAIL.w * 0.5 + 3.2, t.d),
      ty = TRAIL.pts[t.i].y - 0.06 * (1 - ss(0, TRAIL.w * 0.5, t.d));
    h += (ty - h) * w;
  }
  return h;
}
/** độ cao cuối: mép ô hoà về lưới thô */
function finalH(x, z) {
  const db = Math.min(x - MTN.x0, MTN.x1 - x, z - MTN.z0, MTN.z1 - z),
    w = ss(0, 30, db);
  if (w <= 0) return coarseH(x, z);
  const c = coarseH(x, z);
  return c + (detailH(x, z) - c) * w;
}
const GH = new Float32Array(GN * GN);
for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) GH[j * GN + i] = finalH(MTN.x0 + i * STEP, MTN.z0 + j * STEP);
/** độ cao đúng trên lưới tam giác đã dựng (-99 ngoài ô) */
export function mtnH(x, z) {
  if (x <= MTN.x0 || x >= MTN.x1 || z <= MTN.z0 || z >= MTN.z1) return -99;
  const fx = (x - MTN.x0) / STEP,
    fz = (z - MTN.z0) / STEP,
    i = Math.min(N - 1, Math.floor(fx)),
    j = Math.min(N - 1, Math.floor(fz)),
    u = fx - i,
    v = fz - j;
  const ha = GH[j * GN + i],
    hb = GH[(j + 1) * GN + i],
    hc = GH[(j + 1) * GN + i + 1],
    hd = GH[j * GN + i + 1];
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}
// mặt đất đi bộ / cây / cỏ dùng chung hAt()
EXTRA_GROUND.push(mtnH);

/* cây quanh ga (cùng loài + vật liệu với đảo chính): rải trong ô, tránh nền ga / đường mòn (isClear) */
{
  const pos = (K) => [MTN.x0 + 8 + K.rng() * (MTN.size - 16), MTN.z0 + 8 + K.rng() * (MTN.size - 16)];
  addSpeciesArea([
    { base: 'spruce', key: 'spruceM', n: 70, band: [14, 80], pos },
    { base: 'pine', key: 'pineM', n: 45, band: [12, 80], pos },
    { base: 'oak', key: 'oakM', n: 40, band: [3.5, 40], pos },
    { base: 'tall', key: 'tallM', n: 30, band: [3.5, 40], pos },
    { base: 'young', key: 'youngM', n: 40, band: [3, 50], pos },
    { base: 'bush', key: 'bushM', n: 120, band: [2.6, 60], pos },
    { base: 'shrub', key: 'shrubM', n: 90, band: [2.5, 50], pos },
    { base: 'palmA', key: 'palmAM', n: 10, band: [0.6, 4.5], pos },
    { base: 'palmC', key: 'palmCM', n: 8, band: [0.7, 5], pos },
  ]);
}

/* ---- lưới chi tiết + khoét lưới thô ---- */
const cS = new THREE.Color(0xd8c39a),
  cWet = new THREE.Color(0x8c7a5c),
  cG = new THREE.Color(0x4f6b32),
  cG2 = new THREE.Color(0x2f4a23),
  cR = new THREE.Color(0x6f6a62),
  cDirt = new THREE.Color(0x6b4e33),
  cGravel = new THREE.Color(0x7d766a),
  c1 = new THREE.Color(0x3d5530),
  c2 = new THREE.Color(0x5d5a52),
  c3 = new THREE.Color(0xb9a27a),
  tmp = new THREE.Color(),
  tc = new THREE.Color();
function colorAt(x, z, h, slope) {
  const n = fbm(x * 0.05, z * 0.05);
  if (h < 0.4) tmp.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
  else if (h < 2.2) tmp.copy(cS);
  else
    tmp
      .copy(cG)
      .lerp(cG2, n)
      .lerp(cS, Math.min(1, Math.max(0, (3.4 + (n - 0.5) * 1.2 - h) / 1.6)))
      .lerp(cR, Math.min(0.75, Math.max(0, (slope - 0.9) * 0.8)) + Math.min(0.3, Math.max(0, (h - 45) / 60)));
  tmp.multiplyScalar(0.9 + n * 0.2);
  // nền ga: sỏi; đường mòn: đất, mép loang
  const pw = padW(x, z);
  if (pw > 0.5) tmp.lerp(cGravel, Math.min(1, (pw - 0.5) * 2.4) * 0.8);
  const t = trailNear(x, z);
  if (t) {
    const ragged = 0.35 * (fbm(x * 0.6, z * 0.6) - 0.5),
      k = 1 - Math.min(1, Math.max(0, (t.d - 0.5 + ragged) / 2.0));
    if (k > 0) tmp.lerp(cDirt, k * 0.85);
  }
  // mép ô: hoà về màu lưới thô
  const db = Math.min(x - MTN.x0, MTN.x1 - x, z - MTN.z0, MTN.z1 - z),
    w = ss(0, 30, db);
  if (w < 1) {
    tc.copy(h < I.H * 0.02 ? c3 : c1).lerp(c2, Math.min(1, Math.max(0, h / I.H - 0.35) * 2));
    tmp.lerp(tc, 1 - w);
  }
  return tmp;
}

export function addMountainPatch(scene, { level = 'mid' } = {}) {
  // khoét lưới thô
  let coarse = null;
  scene.traverse((o) => {
    const g = o.isMesh && o.geometry;
    if (!g || g.type != 'PlaneGeometry' || Math.abs(g.parameters.width - I.r * 2.4) > 1e-6) return;
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3());
    if (Math.hypot(c.x - I.x, c.z - I.z) < 1) coarse = o;
  });
  if (coarse) {
    const g = coarse.geometry,
      idx = g.index.array,
      seg = I.seg,
      keep = [];
    for (let iy = 0; iy < seg; iy++)
      for (let ix = 0; ix < seg; ix++) {
        if (ix >= C0.i && ix < C0.i + NC && iy >= C0.j && iy < C0.j + NC) continue;
        const o = (iy * seg + ix) * 6;
        for (let k = 0; k < 6; k++) keep.push(idx[o + k]);
      }
    g.setIndex(keep);
  }
  // lưới mịn (cùng kiểu chia chéo với mtnH)
  const pos = new Float32Array(GN * GN * 3),
    col = new Float32Array(GN * GN * 3),
    idx = new Uint32Array(N * N * 6);
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      const k = j * GN + i,
        x = MTN.x0 + i * STEP,
        z = MTN.z0 + j * STEP,
        h = GH[k];
      pos[k * 3] = x;
      pos[k * 3 + 1] = h;
      pos[k * 3 + 2] = z;
      const sl = (Math.abs(GH[j * GN + Math.min(N, i + 1)] - GH[j * GN + Math.max(0, i - 1)]) + Math.abs(GH[Math.min(N, j + 1) * GN + i] - GH[Math.max(0, j - 1) * GN + i])) / (2 * STEP);
      colorAt(x, z, h, sl);
      col[k * 3] = tmp.r;
      col[k * 3 + 1] = tmp.g;
      col[k * 3 + 2] = tmp.b;
    }
  let o = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = j * GN + i,
        b = (j + 1) * GN + i,
        c = (j + 1) * GN + i + 1,
        d = j * GN + i + 1;
      idx.set([a, b, d, b, c, d], o);
      o += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const mat = detailMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = mesh.castShadow = true;
  mesh.name = 'mtn-patch';
  scene.add(mesh);
  return { mesh };
}

/** Đá / gốc cây / khúc gỗ CC0 rải quanh ga (dựng lại theo mức chất lượng); trả { group, colliders } */
export function addMountainProps(scene, models, level = 'mid') {
  const group = new THREE.Group(),
    circles = [];
  const nK = level == 'low' ? 0.6 : level == 'high' ? 1.3 : 1;
  const R = rngKit(mulberry32(7171));
  const scatter = (model, n, test, sc, coll, look) => {
    if (!model) return;
    const list = [];
    for (let i = 0; i < n * 40 && list.length < n; i++) {
      const x = MTN.x0 + 10 + R.rng() * (MTN.size - 20),
        z = MTN.z0 + 10 + R.rng() * (MTN.size - 20),
        h = mtnH(x, z);
      const sl = Math.abs(mtnH(x + 1, z) - h) + Math.abs(mtnH(x, z + 1) - h);
      if (!test(h, sl) || padW(x, z) > 0.02) continue;
      const t = trailNear(x, z);
      if (t && t.d < 3) continue;
      const s = R.r(sc[0], sc[1]);
      list.push({ x, y: h - 0.15 * s, z, rot: R.r(0, 6.283), tx: R.r(-0.15, 0.15), tz: R.r(-0.15, 0.15), sx: s, sy: s * R.r(0.8, 1.15), sz: s * R.r(0.9, 1.1) });
      if (coll) circles.push({ x, z, r: Math.max(model.size.x, model.size.z) * 0.36 * s });
    }
    const inst = instanced(model, list, { look });
    group.add(inst.group);
  };
  scatter(models.rock_07, Math.round(16 * nK), (h, sl) => h > 3 && sl > 0.5, [3, 7], true, MOSSY);
  scatter(models.namaqualand_boulder_02, Math.round(22 * nK), (h, sl) => h > 1.5 && h < 70, [0.35, 0.9], true, MOSSY);
  scatter(models.tree_stump_01, Math.round(5 * nK), (h, sl) => h > 4 && sl < 0.9, [0.8, 1.2], true, null);
  scatter(models.dead_tree_trunk, Math.round(4 * nK), (h, sl) => h > 4 && sl < 0.7, [1.2, 1.8], false, null);
  scene.add(group);
  return { group, colliders: { circles } };
}
