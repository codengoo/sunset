/* Thảm thực vật: nhiều loài (lá kim, lá rộng, bụi, cây chết, dừa) + cỏ.
 * Mỗi loài 1 cặp InstancedMesh (gỗ + lá) dùng chung gió -> lá luôn dính cành.
 * Bố cục có hạt giống: đổi chất lượng chỉ thay độ chi tiết/số lượng, vị trí giữ nguyên. */
import * as THREE from 'three';
import { isClear } from './route.js';
import { CAM0, IC, hAt, meshH, slope } from './terrain.js';
import { broadleaf, conifer, palm, treeTextures } from './trees.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm, windy } from './util.js';
import { pbr } from './props.js';

/** Mức chất lượng: 0 = Thấp, 1 = Vừa (mặc định), 2 = Cao */
export const QUALITY = {
  // grass: số ngọn tối đa; grassR: bán kính quanh máy quay; gDens: tỉ lệ mật độ (1 = 3.2 ngọn/m² ở vùng gần)
  low: { q: 0, count: 0.55, grass: 9000, grassR: 60, gDens: 0.4, bladeSeg: 3 },
  mid: { q: 1, count: 1, grass: 42000, grassR: 95, gDens: 0.75, bladeSeg: 4 },
  high: { q: 2, count: 1.35, grass: 100000, grassR: 135, gDens: 1, bladeSeg: 5 },
};

const hsl = (h, s, l) => ({ h, s, l });
/* kind, tham số hình, số lượng (mức Vừa), dải độ cao, độ dốc tối đa, mặt nạ nhiễu, khoảng cách tối thiểu,
 * scale [min,max], rộng/cao tán, nghiêng tối đa (rad), màu lá HSL [min,max], biên độ gió */
const SPECIES = [
  { key: 'spruce', kind: 'conifer', P: { H: 10, base: 0.08, R: 2.5, gap: 0.34, per: 7, droop: 0.32, shape: 1, r0: 0.22, card: 1.5, core: true }, n: 200, band: [12, 46], sl: 1.6, mask: (x, z) => fbm(x * 0.03 + 9, z * 0.03) > 0.44, sp: 2.2, sc: [0.7, 1.3], w: [0.85, 1.15], t: [0.85, 1.2], lean: 0.04, col: [hsl(0.24, 0.25, 0.55), hsl(0.33, 0.45, 0.8)], sway: 0.12 },
  { key: 'pine', kind: 'conifer', P: { H: 13, base: 0.52, R: 2.1, gap: 0.42, per: 6, droop: -0.08, shape: 0.6, r0: 0.26, card: 1.6, core: true, cross: true }, n: 110, band: [18, 52], sl: 1.5, mask: (x, z) => fbm(x * 0.025 - 4, z * 0.025 + 7) > 0.42, sp: 2.6, sc: [0.75, 1.25], w: [0.85, 1.2], t: [0.85, 1.15], lean: 0.05, col: [hsl(0.2, 0.3, 0.55), hsl(0.3, 0.45, 0.78)], sway: 0.14 },
  { key: 'fir', kind: 'conifer', P: { H: 4.2, base: 0.04, R: 1.4, gap: 0.26, per: 6, droop: 0.2, shape: 1.05, r0: 0.1, card: 1.0, core: true }, n: 120, band: [8, 44], sl: 1.7, mask: (x, z) => fbm(x * 0.04 + 2, z * 0.04 - 6) > 0.4, sp: 1.5, sc: [0.6, 1.25], w: [0.85, 1.15], t: [0.8, 1.2], lean: 0.05, col: [hsl(0.25, 0.3, 0.6), hsl(0.34, 0.5, 0.85)], sway: 0.08 },
  { key: 'oak', kind: 'broad', P: { trunk: 2.8, r0: 0.3, depth: 3, kids: [[3, 4], [2, 3], [2, 3]], spread: [0.95, 0.75, 0.6], ratio: 0.72, radRatio: 0.62, up: 0.12, bend: 0.22, trunkFrom: 0.55, leaf: 1.25, cards: 4, leafUp: 0.3, bark: 0x4a3626 }, n: 90, band: [3, 22], sl: 1.4, mask: (x, z) => fbm(x * 0.04 - 3, z * 0.04 + 5) > 0.42, sp: 3.2, sc: [0.75, 1.3], w: [0.85, 1.25], t: [0.85, 1.15], lean: 0.06, col: [hsl(0.2, 0.3, 0.45), hsl(0.3, 0.6, 0.72)], sway: 0.18 },
  { key: 'tall', kind: 'broad', P: { trunk: 4.2, r0: 0.26, depth: 3, kids: [[4, 5], [2, 3], [2, 3]], spread: [0.5, 0.6, 0.55], ratio: 0.6, radRatio: 0.6, up: 0.35, bend: 0.18, trunkFrom: 0.45, leader: 0.55, leaf: 1.1, cards: 4, leafUp: 0.4, bark: 0x5a4a3a }, n: 90, band: [3, 24], sl: 1.4, mask: (x, z) => fbm(x * 0.035 + 11, z * 0.035 - 2) > 0.43, sp: 2.8, sc: [0.75, 1.25], w: [0.8, 1.15], t: [0.85, 1.25], lean: 0.05, col: [hsl(0.18, 0.35, 0.5), hsl(0.27, 0.6, 0.75)], sway: 0.2 },
  { key: 'umbrella', kind: 'broad', P: { trunk: 2.4, r0: 0.24, depth: 3, kids: [[4, 5], [2, 3], [2, 3]], spread: [1.2, 0.7, 0.5], ratio: 0.75, radRatio: 0.6, up: -0.02, bend: 0.2, trunkFrom: 0.8, leaf: 1.15, cards: 4, leafUp: 0.9, bark: 0x5b4632 }, n: 55, band: [2.5, 12], sl: 1.6, mask: () => true, sp: 3.4, sc: [0.8, 1.2], w: [0.9, 1.3], t: [0.85, 1.1], lean: 0.08, col: [hsl(0.17, 0.4, 0.45), hsl(0.26, 0.6, 0.7)], sway: 0.16 },
  { key: 'young', kind: 'broad', P: { trunk: 2.6, r0: 0.08, depth: 2, kids: [[4, 6], [2, 3]], spread: [0.6, 0.6], ratio: 0.55, radRatio: 0.55, up: 0.3, bend: 0.25, trunkFrom: 0.4, leader: 0.6, leaf: 0.95, cards: 4, leafUp: 0.4, bark: 0x8a8070 }, n: 80, band: [3, 26], sl: 1.6, mask: (x, z) => fbm(x * 0.05 + 1, z * 0.05 + 1) > 0.38, sp: 1.6, sc: [0.7, 1.3], w: [0.8, 1.2], t: [0.85, 1.3], lean: 0.1, col: [hsl(0.19, 0.4, 0.55), hsl(0.28, 0.65, 0.8)], sway: 0.22 },
  { key: 'dead', kind: 'broad', P: { trunk: 3.4, r0: 0.22, depth: 3, kids: [[2, 4], [2, 3], [1, 2]], spread: [0.7, 0.7, 0.6], ratio: 0.62, radRatio: 0.6, up: 0.25, bend: 0.3, trunkFrom: 0.5, noLeaves: true, bark: 0x7a7266 }, n: 20, band: [5, 40], sl: 1.6, mask: () => true, sp: 3, sc: [0.7, 1.2], w: [0.9, 1.1], t: [0.9, 1.1], lean: 0.14, sway: 0.08 },
  { key: 'bush', kind: 'broad', small: true, P: { stems: 6, trunk: 1.0, r0: 0.05, depth: 2, kids: [[0, 0], [3, 4], [2, 3]], spread: [0, 0.6, 0.6], ratio: 0.65, radRatio: 0.6, up: 0.2, bend: 0.3, trunkFrom: 0, leaf: 0.75, cards: 5, leafUp: 0.5, bark: 0x4a3a2a }, n: 200, band: [2.5, 30], sl: 1.8, mask: (x, z) => fbm(x * 0.06 - 7, z * 0.06 + 3) > 0.4, sp: 1.2, sc: [0.6, 1.3], w: [0.9, 1.4], t: [0.7, 1.1], lean: 0.1, col: [hsl(0.18, 0.35, 0.45), hsl(0.3, 0.6, 0.72)], sway: 0.12 },
  { key: 'shrub', kind: 'broad', small: true, P: { stems: 8, trunk: 0.7, r0: 0.04, depth: 2, kids: [[0, 0], [3, 4], [2, 3]], spread: [0, 0.75, 0.6], ratio: 0.6, radRatio: 0.6, up: 0.1, bend: 0.3, trunkFrom: 0, leaf: 0.65, cards: 5, leafUp: 0.6, bark: 0x4a3a2a }, n: 160, band: [2.4, 20], sl: 1.9, mask: () => true, sp: 1, sc: [0.6, 1.2], w: [1, 1.5], t: [0.7, 1], lean: 0.1, col: [hsl(0.14, 0.35, 0.45), hsl(0.26, 0.55, 0.7)], sway: 0.1 },
  { key: 'palmA', kind: 'palm', P: { H: 7.5, lean: 1.7, bow: 0.12, fronds: 12, frond: 4.1 }, n: 40, band: [0.5, 4.5], sl: 2.5, mask: () => true, sp: 2.5, minCam: 15, sc: [0.8, 1.2], w: [0.95, 1.05], t: [0.85, 1.15], lean: 0, col: [hsl(0.22, 0.5, 0.55), hsl(0.3, 0.5, 0.8)], sway: 0.25 },
  { key: 'palmB', kind: 'palm', P: { H: 9.8, lean: 3.2, bow: 0.05, fronds: 13, frond: 4.4 }, n: 28, band: [0.5, 4], sl: 2.5, mask: () => true, sp: 2.5, minCam: 15, sc: [0.85, 1.15], w: [0.95, 1.05], t: [0.9, 1.1], lean: 0, col: [hsl(0.22, 0.5, 0.55), hsl(0.3, 0.5, 0.8)], sway: 0.3 },
  { key: 'palmC', kind: 'palm', P: { H: 5.2, lean: 0.6, bow: 0.3, fronds: 11, frond: 3.6 }, n: 28, band: [0.6, 5], sl: 2.5, mask: () => true, sp: 2.2, minCam: 15, sc: [0.8, 1.2], w: [0.95, 1.05], t: [0.85, 1.15], lean: 0, col: [hsl(0.22, 0.5, 0.55), hsl(0.3, 0.5, 0.8)], sway: 0.2 },
];

/* ---- Bố cục cố định: danh sách vị trí cho mức Cao, mức thấp hơn lấy phần đầu ---- */
let LAYOUT = null;
function layout() {
  if (LAYOUT) return LAYOUT;
  const occ = new Map(),
    CELL = 4;
  const near = (x, z, r) => {
    const ci = Math.floor(x / CELL),
      cj = Math.floor(z / CELL);
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const a = occ.get(i + ',' + j);
        if (a) for (const p of a) if (Math.hypot(p[0] - x, p[1] - z) < Math.max(r, p[2])) return true;
      }
    return false;
  };
  const add = (x, z, r) => {
    const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
    (occ.get(k) || occ.set(k, []).get(k)).push([x, z, r]);
  };
  LAYOUT = {};
  SPECIES.forEach((S, si) => {
    const K = rngKit(mulberry32(1000 + si * 77)),
      list = [],
      max = Math.ceil(S.n * QUALITY.high.count);
    for (let i = 0; i < max * 60 && list.length < max; i++) {
      const x = IC.x + K.r(-205, 205),
        z = K.r(-205, 205),
        h = hAt(x, z);
      if (h < S.band[0] || h > S.band[1] || slope(x, z, h) > S.sl || !S.mask(x, z)) continue;
      if (Math.hypot(x - CAM0.x, z - CAM0.z) < (S.minCam || 24) || isClear(x, z, S.sp * 0.6) || near(x, z, S.sp)) continue;
      add(x, z, S.sp);
      const tilt = K.r(0, S.lean),
        ta = K.r(0, 6.283);
      list.push({ x, z, y: meshH(x, z), rot: K.r(0, 6.283), s: K.r(S.sc[0], S.sc[1]), w: K.r(S.w[0], S.w[1]), t: K.r(S.t[0], S.t[1]), tx: Math.cos(ta) * tilt, tz: Math.sin(ta) * tilt, c: K.r(0, 1), c2: K.r(0, 1), c3: K.r(0, 1) });
    }
    LAYOUT[S.key] = list;
  });
  return LAYOUT;
}

/* ---- Cây lớn làm điểm nhấn (dựng bằng code, tán xòe rộng): 2 cây hai bên khung nhìn hoàng hôn mặc định,
 * 2 cây cạnh đường mòn, 1 cây gần đỉnh ---- */
const BIG = [
  { x: 27, z: -24, H: 19, w: 1.35, rot: 0.6, seed: 3 },
  { x: 25, z: 25, H: 17, w: 1.4, rot: 2.1, seed: 8 },
  { x: 72, z: 30, H: 18, w: 1.3, rot: 4.0, seed: 5 },
  { x: 92, z: -56, H: 20, w: 1.3, rot: 1.2, seed: 3 },
  { x: 124, z: 30, H: 16, w: 1.35, rot: 5.1, seed: 8 },
];
const BIG_P = { trunk: 4.2, r0: 0.62, depth: 4, kids: [[5, 6], [3, 4], [2, 3], [2, 2]], spread: [1.05, 0.75, 0.6, 0.5], ratio: 0.74, radRatio: 0.58, up: 0.06, bend: 0.2, trunkFrom: 0.55, leaf: 1.9, cards: 4, leafUp: 0.45, bark: 0x5a4636 };
/** Vị trí đất trống gần (x,z) (tránh đường/hải đăng) */
function nudge(x, z, pad) {
  for (let r = 0; r < 14; r += 1.5)
    for (let a = 0; a < 6.28; a += 0.7) {
      const px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r;
      if (!isClear(px, pz, pad) && hAt(px, pz) > 1.2) return [px, pz];
    }
  return [x, z];
}
let BIG_POS = null;
const bigPos = () => (BIG_POS ||= BIG.map((b) => [...nudge(b.x, b.z, 2.5), b]));

/** Thân cây để va chạm khi đi bộ (đúng số cây đang hiện theo mức chất lượng); bỏ qua bụi thấp */
export function trunks(level) {
  const L = layout(),
    Q = QUALITY[level] || QUALITY.mid,
    out = [];
  for (const S of SPECIES) {
    if (S.small) continue;
    const n = Math.min(L[S.key].length, Math.round(S.n * Q.count)),
      r0 = S.kind == 'palm' ? 0.22 : S.P.r0;
    for (let i = 0; i < n; i++) {
      const a = L[S.key][i];
      out.push({ x: a.x, z: a.z, r: Math.max(0.12, r0 * a.s * a.w) });
    }
  }
  for (const [x, z, b] of bigPos()) out.push({ x, z, r: 0.055 * b.H });
  return out;
}

/* ---- Cỏ theo ô: dữ liệu mỗi ô (mật độ tối đa) sinh một lần theo seed của ô rồi giữ lại ---- */
const CH = 16,
  CHUNKS = new Map(),
  GCAM = { value: new THREE.Vector3() };
function chunkData(ci, cj) {
  const key = ci + ',' + cj;
  let C = CHUNKS.get(key);
  if (C) return C;
  const K = rngKit(mulberry32((ci * 73856093) ^ (cj * 19349663) ^ 4242)),
    out = [];
  for (let i = 0, n = Math.round(CH * CH * 3.2); i < n; i++) {
    const x = ci * CH + K.rng() * CH,
      z = cj * CH + K.rng() * CH,
      h = hAt(x, z),
      keep = K.rng(),
      rot = K.r(0, 6.283),
      sc = K.r(0.6, 1.7),
      sw = sc * K.r(0.8, 1.3),
      hu = K.r(0.17, 0.27),
      sa = K.r(0.4, 0.7),
      li = K.r(0.5, 0.9);
    // không mọc trên cát, đá (thưa dần từ 30m), dốc đứng, đường mòn
    if (h < 2.6 || keep > 1 - ss01((h - 30) / 20) || slope(x, z, h) > 1.8 || isClear(x, z, 0.1)) continue;
    out.push(x, meshH(x, z) - 0.05, z, rot, sw, sc, hu, sa, li);
  }
  C = new Float32Array(out);
  CHUNKS.set(key, C);
  return C;
}
const ss01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Ngọn cỏ ở rìa bán kính co dần về 0 */
function grassFade(mat, R) {
  const ob = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh) => {
    ob(sh);
    sh.uniforms.gCam = GCAM;
    sh.vertexShader = 'uniform vec3 gCam;\n' + sh.vertexShader.replace('transformed.x+=gw*kk;', 'transformed*=smoothstep(' + R.toFixed(1) + ',' + (R * 0.72).toFixed(1) + ',distance(ip.xz,gCam.xz));transformed.x+=gw*kk;');
  };
  const ck = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => ck() + 'g' + R;
  return mat;
}

const GEO = {}; // cache hình học theo loài + mức
function geoFor(S, q) {
  const k = S.key + q;
  if (!GEO[k]) GEO[k] = S.kind == 'conifer' ? conifer(S.P, q, 7 + S.key.length * 13) : S.kind == 'palm' ? palm(S.P, q, 31 + S.key.length) : broadleaf(S.P, q, 17 + S.key.length * 29);
  return GEO[k];
}

const _m = new THREE.Matrix4(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _qa = new THREE.Quaternion(),
  _qb = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _c = new THREE.Color();

function blade(seg) {
  const b = new THREE.PlaneGeometry(0.09, 0.6, 1, seg);
  b.translate(0, 0.3, 0);
  const p = b.attributes.position,
    c = [];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 0.6;
    p.setX(i, p.getX(i) * (1 - y * 0.9));
    p.setZ(i, y * y * 0.12);
    c.push(0.06 + 0.22 * y, 0.13 + 0.3 * y, 0.04 + 0.08 * y);
  }
  b.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  b.computeVertexNormals();
  return b;
}

/** Dựng toàn bộ thực vật cho mức chất lượng `level`; trả về { group, stats, dispose } */
/** (debug) vị trí các cây của một loài */
export const layoutOf = (key) => layout()[key] || [];

export function buildVegetation(level = 'mid') {
  const Q = QUALITY[level] || QUALITY.mid,
    T = treeTextures(),
    L = layout();
  const group = new THREE.Group(),
    mats = [];
  let inst = 0,
    tris = 0;
  const per = {};
  for (const S of SPECIES) {
    const all = L[S.key],
      n = Math.min(all.length, Math.round(S.n * Q.count));
    if (!n) continue;
    const G = geoFor(S, Q.q),
      H = G.height;
    const stiff = S.kind == 'palm' ? 2.4 : 2,
      amp = S.sway / Math.pow(Math.max(H, 1), stiff);
    // vỏ cây CC0 (dừa: Palm Tree Bark có vòng; còn lại: Bark Brown 02), màu đỉnh từng loài nhân lên texture
    const bt = pbr(S.kind == 'palm' ? 'palm_tree_bark' : 'bark_brown_02', Q.q == 0 ? 512 : 1024);
    const woodMat = windy(
      new THREE.MeshStandardMaterial({ vertexColors: true, map: bt.map, normalMap: bt.normalMap, roughnessMap: bt.arm, roughness: 1, metalness: 0, envMapIntensity: 0.45 }),
      amp,
      stiff
    );
    // bù độ tối do nhân 2 lần màu; cây chết: xám bạc, lạnh hơn
    if (S.key == 'dead') woodMat.color.setRGB(1.55, 1.58, 1.65);
    else woodMat.color.setScalar(S.kind == 'palm' ? 1.5 : 1.9);
    const meshes = [new THREE.InstancedMesh(G.wood, woodMat, n)];
    mats.push(woodMat);
    if (G.leaf) {
      const map = S.kind == 'conifer' ? T.needles : S.kind == 'palm' ? T.frond : S.small ? T.small : T.sprig;
      const leafMat = windy(new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, vertexColors: S.kind != 'palm' }), amp, stiff);
      meshes.push(new THREE.InstancedMesh(G.leaf, leafMat, n));
      mats.push(leafMat);
    }
    for (let i = 0; i < n; i++) {
      const a = all[i];
      _qa.setFromEuler(_e.set(a.tx, 0, a.tz));
      _qb.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, a.rot);
      _qa.multiply(_qb);
      _s.set(a.s * a.w, a.s * a.t, a.s * a.w);
      _p.set(a.x, a.y - 0.15 * a.s, a.z);
      _m.compose(_p, _qa, _s);
      for (const m of meshes) m.setMatrixAt(i, _m);
      if (meshes[1] && S.col) {
        const [c0, c1] = S.col;
        _c.setHSL(c0.h + (c1.h - c0.h) * a.c, c0.s + (c1.s - c0.s) * a.c2, c0.l + (c1.l - c0.l) * a.c3);
        meshes[1].setColorAt(i, _c);
      }
    }
    for (const m of meshes) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      group.add(m);
      tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * n;
    }
    inst += n;
    per[S.key] = n + '/' + all.length;
  }

  // cây lớn: mỗi hạt giống một dáng, thân / lá cùng gió như cây thường
  {
    const bt = pbr('bark_brown_02', Q.q == 0 ? 512 : 1024);
    for (const seed of [...new Set(BIG.map((b) => b.seed))]) {
      const G = (GEO['big' + seed + Q.q] ||= broadleaf(BIG_P, Q.q, 400 + seed)),
        list = bigPos().filter(([, , b]) => b.seed == seed),
        amp = 0.1 / Math.pow(G.height, 2);
      const woodMat = windy(new THREE.MeshStandardMaterial({ vertexColors: true, map: bt.map, normalMap: bt.normalMap, roughnessMap: bt.arm, roughness: 1, metalness: 0, envMapIntensity: 0.45 }), amp * 0.5, 2);
      woodMat.color.setScalar(1.9);
      const leafMat = windy(new THREE.MeshStandardMaterial({ map: T.sprig, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true }), amp, 2);
      const meshes = [new THREE.InstancedMesh(G.wood, woodMat, list.length), new THREE.InstancedMesh(G.leaf, leafMat, list.length)];
      mats.push(woodMat, leafMat);
      list.forEach(([x, z, b], i) => {
        const k = b.H / G.height;
        _qa.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, b.rot);
        _m.compose(_p.set(x, meshH(x, z) - 0.25, z), _qa, _s.set(k * b.w, k, k * b.w));
        for (const m of meshes) m.setMatrixAt(i, _m);
        meshes[1].setColorAt(i, _c.setHSL(0.25 + 0.02 * i, 0.45, 0.62));
      });
      for (const m of meshes) {
        m.castShadow = m.receiveShadow = true;
        m.computeBoundingSphere();
        group.add(m);
        tris += ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3) * list.length;
      }
      inst += list.length;
    }
    per.big = BIG.length;
  }

  // cỏ phủ cả đảo: chia ô 16m quanh máy quay, gần dày / xa thưa, ngọn ở rìa co dần (không thấy ranh giới)
  const bl = blade(Q.bladeSeg),
    gMat = grassFade(windy(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 0.35, 2), Q.grassR);
  mats.push(gMat);
  const grass = new THREE.InstancedMesh(bl, gMat, Q.grass);
  grass.count = 0;
  grass.receiveShadow = true;
  grass.frustumCulled = false;
  group.add(grass);
  let lastKey = '',
    lastX = 1e9,
    lastZ = 1e9,
    ng = 0;
  /** Gọi mỗi khung hình: đổ lại cỏ khi máy quay sang ô khác hoặc đi xa > 6m */
  function updateGrass(cp) {
    GCAM.value.copy(cp);
    const ci = Math.floor(cp.x / CH),
      cj = Math.floor(cp.z / CH),
      key = ci + ',' + cj;
    if (key == lastKey && Math.hypot(cp.x - lastX, cp.z - lastZ) < 6) return;
    lastKey = key;
    lastX = cp.x;
    lastZ = cp.z;
    const R = Q.grassR,
      n = Math.ceil(R / CH) + 1,
      near = Math.min(42, R * 0.45);
    ng = 0;
    // ô gần trước để khi đầy bộ đệm thì phần thiếu là phần xa
    const cells = [];
    for (let j = cj - n; j <= cj + n; j++)
      for (let i = ci - n; i <= ci + n; i++) {
        const d = Math.hypot((i + 0.5) * CH - cp.x, (j + 0.5) * CH - cp.z);
        if (d < R + CH) cells.push([d, i, j]);
      }
    cells.sort((u, v) => u[0] - v[0]);
    for (const [d, i, j] of cells) {
      const C = chunkData(i, j),
        frac = Q.gDens * (d < near ? 1 : d < R * 0.7 ? 0.42 : 0.16),
        m = Math.floor((C.length / 9) * frac);
      for (let k = 0; k < m && ng < Q.grass; k++) {
        const o = k * 9,
          x = C[o],
          z = C[o + 2];
        if (Math.hypot(x - cp.x, z - cp.z) > R) continue;
        _qa.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, C[o + 3]);
        _m.compose(_p.set(x, C[o + 1], z), _qa, _s.set(C[o + 4], C[o + 5], C[o + 4]));
        grass.setMatrixAt(ng, _m);
        grass.setColorAt(ng, _c.setHSL(C[o + 6], C[o + 7], C[o + 8]));
        ng++;
      }
    }
    grass.count = ng;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  }
  updateGrass(CAM0);
  tris += (bl.index.count / 3) * ng;

  return {
    group,
    stats: { instances: inst, grass: ng, grassMax: Q.grass, vegTris: Math.round(tris), per },
    updateGrass,
    get grassCount() {
      return ng;
    },
    dispose() {
      group.traverse((o) => o.isInstancedMesh && o.dispose());
      bl.dispose();
      mats.forEach((m) => m.dispose());
    },
  };
}
