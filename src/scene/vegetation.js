/* Thảm thực vật: nhiều loài (lá kim, lá rộng, bụi, cây chết, dừa) + cỏ.
 * Mỗi loài 1 cặp InstancedMesh (gỗ + lá) dùng chung gió -> lá luôn dính cành.
 * Bố cục có hạt giống: đổi chất lượng chỉ thay độ chi tiết/số lượng, vị trí giữ nguyên. */
import * as THREE from 'three';
import { isClear, landPt, noTree } from './route.js';
import { CAM0, IC, ISLETS, hAt, meshH, slope } from './terrain.js';
const SW_ISLET = ISLETS.find((I) => I.id == 'sw');
import { broadleaf, conifer, palm, treeTextures } from './trees.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm, foliage, windy } from './util.js';
import { loadParts, pbr } from './props.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Mức chất lượng: 0 = Thấp, 1 = Vừa (mặc định), 2 = Cao */
export const QUALITY = {
  // grass: số thẻ cụm cỏ tối đa; grassR: bán kính quanh máy quay; gDens: tỉ lệ mật độ; near3: bán kính cụm cỏ 3D
  low: { q: 0, count: 0.55, grass: 9000, grassR: 60, gDens: 0.4, near3: 0 },
  mid: { q: 1, count: 1, grass: 42000, grassR: 95, gDens: 0.75, near3: 14 },
  high: { q: 2, count: 1.35, grass: 100000, grassR: 135, gDens: 1, near3: 22 },
};

const hsl = (h, s, l) => ({ h, s, l });
/* kind, tham số hình, số lượng (mức Vừa), dải độ cao, độ dốc tối đa, mặt nạ nhiễu, khoảng cách tối thiểu,
 * scale [min,max], rộng/cao tán, nghiêng tối đa (rad), màu lá HSL [min,max], biên độ gió */
const SPECIES = [
  {
    key: 'spruce',
    kind: 'conifer',
    P: {
      H: 10,
      base: 0.08,
      R: 2.5,
      gap: 0.34,
      per: 7,
      droop: 0.32,
      shape: 1,
      r0: 0.22,
      card: 1.5,
      core: true,
    },
    n: 200,
    band: [12, 46],
    sl: 1.6,
    mask: (x, z) => fbm(x * 0.03 + 9, z * 0.03) > 0.44,
    sp: 2.2,
    sc: [0.7, 1.3],
    w: [0.85, 1.15],
    t: [0.85, 1.2],
    lean: 0.04,
    col: [hsl(0.24, 0.25, 0.55), hsl(0.33, 0.45, 0.8)],
    sway: 0.12,
  },
  {
    key: 'pine',
    kind: 'conifer',
    P: {
      H: 13,
      base: 0.52,
      R: 2.1,
      gap: 0.42,
      per: 6,
      droop: -0.08,
      shape: 0.6,
      r0: 0.26,
      card: 1.6,
      core: true,
      cross: true,
    },
    n: 110,
    band: [18, 52],
    sl: 1.5,
    mask: (x, z) => fbm(x * 0.025 - 4, z * 0.025 + 7) > 0.42,
    sp: 2.6,
    sc: [0.75, 1.25],
    w: [0.85, 1.2],
    t: [0.85, 1.15],
    lean: 0.05,
    col: [hsl(0.2, 0.3, 0.55), hsl(0.3, 0.45, 0.78)],
    sway: 0.14,
  },
  {
    key: 'fir',
    kind: 'conifer',
    P: {
      H: 4.2,
      base: 0.04,
      R: 1.4,
      gap: 0.26,
      per: 6,
      droop: 0.2,
      shape: 1.05,
      r0: 0.1,
      card: 1.0,
      core: true,
    },
    n: 120,
    band: [8, 44],
    sl: 1.7,
    mask: (x, z) => fbm(x * 0.04 + 2, z * 0.04 - 6) > 0.4,
    sp: 1.5,
    sc: [0.6, 1.25],
    w: [0.85, 1.15],
    t: [0.8, 1.2],
    lean: 0.05,
    col: [hsl(0.25, 0.3, 0.6), hsl(0.34, 0.5, 0.85)],
    sway: 0.08,
  },
  {
    key: 'oak',
    kind: 'broad',
    P: {
      trunk: 2.8,
      r0: 0.3,
      depth: 3,
      kids: [
        [3, 4],
        [2, 3],
        [2, 3],
      ],
      spread: [0.95, 0.75, 0.6],
      ratio: 0.72,
      radRatio: 0.62,
      up: 0.12,
      bend: 0.22,
      trunkFrom: 0.55,
      leaf: 1.25,
      cards: 4,
      leafUp: 0.3,
      bark: 0x4a3626,
    },
    n: 90,
    band: [3, 22],
    sl: 1.4,
    mask: (x, z) => fbm(x * 0.04 - 3, z * 0.04 + 5) > 0.42,
    sp: 3.2,
    sc: [0.75, 1.3],
    w: [0.85, 1.25],
    t: [0.85, 1.15],
    lean: 0.06,
    col: [hsl(0.2, 0.3, 0.45), hsl(0.3, 0.6, 0.72)],
    sway: 0.18,
  },
  {
    key: 'tall',
    kind: 'broad',
    P: {
      trunk: 4.2,
      r0: 0.26,
      depth: 3,
      kids: [
        [4, 5],
        [2, 3],
        [2, 3],
      ],
      spread: [0.5, 0.6, 0.55],
      ratio: 0.6,
      radRatio: 0.6,
      up: 0.35,
      bend: 0.18,
      trunkFrom: 0.45,
      leader: 0.55,
      leaf: 1.1,
      cards: 4,
      leafUp: 0.4,
      bark: 0x5a4a3a,
    },
    n: 90,
    band: [3, 24],
    sl: 1.4,
    mask: (x, z) => fbm(x * 0.035 + 11, z * 0.035 - 2) > 0.43,
    sp: 2.8,
    sc: [0.75, 1.25],
    w: [0.8, 1.15],
    t: [0.85, 1.25],
    lean: 0.05,
    col: [hsl(0.18, 0.35, 0.5), hsl(0.27, 0.6, 0.75)],
    sway: 0.2,
  },
  {
    key: 'umbrella',
    kind: 'broad',
    P: {
      trunk: 2.4,
      r0: 0.24,
      depth: 3,
      kids: [
        [4, 5],
        [2, 3],
        [2, 3],
      ],
      spread: [1.2, 0.7, 0.5],
      ratio: 0.75,
      radRatio: 0.6,
      up: -0.02,
      bend: 0.2,
      trunkFrom: 0.8,
      leaf: 1.15,
      cards: 4,
      leafUp: 0.9,
      bark: 0x5b4632,
    },
    n: 55,
    band: [2.5, 12],
    sl: 1.6,
    mask: () => true,
    sp: 3.4,
    sc: [0.8, 1.2],
    w: [0.9, 1.3],
    t: [0.85, 1.1],
    lean: 0.08,
    col: [hsl(0.17, 0.4, 0.45), hsl(0.26, 0.6, 0.7)],
    sway: 0.16,
  },
  {
    key: 'young',
    kind: 'broad',
    P: {
      trunk: 2.6,
      r0: 0.08,
      depth: 2,
      kids: [
        [4, 6],
        [2, 3],
      ],
      spread: [0.6, 0.6],
      ratio: 0.55,
      radRatio: 0.55,
      up: 0.3,
      bend: 0.25,
      trunkFrom: 0.4,
      leader: 0.6,
      leaf: 0.95,
      cards: 4,
      leafUp: 0.4,
      bark: 0x8a8070,
    },
    n: 80,
    band: [3, 26],
    sl: 1.6,
    mask: (x, z) => fbm(x * 0.05 + 1, z * 0.05 + 1) > 0.38,
    sp: 1.6,
    sc: [0.7, 1.3],
    w: [0.8, 1.2],
    t: [0.85, 1.3],
    lean: 0.1,
    col: [hsl(0.19, 0.4, 0.55), hsl(0.28, 0.65, 0.8)],
    sway: 0.22,
  },
  {
    key: 'dead',
    kind: 'broad',
    P: {
      trunk: 3.4,
      r0: 0.22,
      depth: 3,
      kids: [
        [2, 4],
        [2, 3],
        [1, 2],
      ],
      spread: [0.7, 0.7, 0.6],
      ratio: 0.62,
      radRatio: 0.6,
      up: 0.25,
      bend: 0.3,
      trunkFrom: 0.5,
      noLeaves: true,
      bark: 0x7a7266,
    },
    n: 20,
    band: [5, 40],
    sl: 1.6,
    mask: () => true,
    sp: 3,
    sc: [0.7, 1.2],
    w: [0.9, 1.1],
    t: [0.9, 1.1],
    lean: 0.14,
    sway: 0.08,
  },
  {
    key: 'bush',
    kind: 'broad',
    small: true,
    P: {
      stems: 6,
      trunk: 1.0,
      r0: 0.05,
      depth: 2,
      kids: [
        [0, 0],
        [3, 4],
        [2, 3],
      ],
      spread: [0, 0.6, 0.6],
      ratio: 0.65,
      radRatio: 0.6,
      up: 0.2,
      bend: 0.3,
      trunkFrom: 0,
      leaf: 0.75,
      cards: 5,
      leafUp: 0.5,
      bark: 0x4a3a2a,
    },
    n: 200,
    band: [2.5, 30],
    sl: 1.8,
    mask: (x, z) => fbm(x * 0.06 - 7, z * 0.06 + 3) > 0.4,
    sp: 1.2,
    sc: [0.6, 1.3],
    w: [0.9, 1.4],
    t: [0.7, 1.1],
    lean: 0.1,
    col: [hsl(0.18, 0.35, 0.45), hsl(0.3, 0.6, 0.72)],
    sway: 0.12,
  },
  {
    key: 'shrub',
    kind: 'broad',
    small: true,
    P: {
      stems: 8,
      trunk: 0.7,
      r0: 0.04,
      depth: 2,
      kids: [
        [0, 0],
        [3, 4],
        [2, 3],
      ],
      spread: [0, 0.75, 0.6],
      ratio: 0.6,
      radRatio: 0.6,
      up: 0.1,
      bend: 0.3,
      trunkFrom: 0,
      leaf: 0.65,
      cards: 5,
      leafUp: 0.6,
      bark: 0x4a3a2a,
    },
    n: 160,
    band: [2.4, 20],
    sl: 1.9,
    mask: () => true,
    sp: 1,
    sc: [0.6, 1.2],
    w: [1, 1.5],
    t: [0.7, 1],
    lean: 0.1,
    col: [hsl(0.14, 0.35, 0.45), hsl(0.26, 0.55, 0.7)],
    sway: 0.1,
  },
  {
    key: 'palmA',
    kind: 'palm',
    P: { H: 7.5, lean: 1.7, bow: 0.12, fronds: 12, frond: 4.1 },
    n: 40,
    band: [0.5, 4.5],
    sl: 2.5,
    mask: () => true,
    sp: 2.5,
    minCam: 15,
    sc: [0.8, 1.2],
    w: [0.95, 1.05],
    t: [0.85, 1.15],
    lean: 0,
    col: [hsl(0.22, 0.5, 0.55), hsl(0.3, 0.5, 0.8)],
    sway: 0.25,
  },
  {
    key: 'palmB',
    kind: 'palm',
    P: { H: 9.8, lean: 3.2, bow: 0.05, fronds: 13, frond: 4.4 },
    n: 28,
    band: [0.5, 4],
    sl: 2.5,
    mask: () => true,
    sp: 2.5,
    minCam: 15,
    sc: [0.85, 1.15],
    w: [0.95, 1.05],
    t: [0.9, 1.1],
    lean: 0,
    col: [hsl(0.22, 0.5, 0.55), hsl(0.3, 0.5, 0.8)],
    sway: 0.3,
  },
  {
    key: 'palmC',
    kind: 'palm',
    P: { H: 5.2, lean: 0.6, bow: 0.3, fronds: 11, frond: 3.6 },
    n: 28,
    band: [0.6, 5],
    sl: 2.5,
    mask: () => true,
    sp: 2.2,
    minCam: 15,
    sc: [0.8, 1.2],
    w: [0.95, 1.05],
    t: [0.85, 1.15],
    lean: 0,
    col: [hsl(0.22, 0.5, 0.55), hsl(0.3, 0.5, 0.8)],
    sway: 0.2,
  },
];
/* Đảo nhỏ tây nam (nối cầu gỗ): thêm cây (dùng chung hình cây với các loài trên đảo chính; hạt giống riêng, không đổi bố cục đảo chính) */
for (const [base, n, band] of [
  ['spruce', 70, [10, 60]],
  ['pine', 40, [14, 60]],
  ['oak', 30, [3, 20]],
  ['umbrella', 22, [2.5, 12]],
  ['young', 30, [3, 30]],
  ['bush', 80, [2.5, 40]],
  ['shrub', 60, [2.4, 30]],
  ['palmA', 14, [0.5, 4]],
  ['palmC', 10, [0.6, 5]],
]) {
  const S = SPECIES.find((x) => x.key == base);
  SPECIES.push({
    ...S,
    key: base + 'I',
    geo: base,
    n: Math.ceil(n * 0.3), // trước chia 30% đảo nhỏ / 70% đảo lớn tây bắc (đã xoá): giữ mật độ đảo nhỏ
    band,
    area: 'islets',
    minCam: 0.01,
  });
}

/* Đảo núi lớn: rừng quanh bãi đáp đầu cầu đá (bán kính ~230m), chừa bãi cát + đường mòn */
const BIG_C = landPt(95, 0);
for (const [base, n, band] of [
  ['spruce', 170, [14, 90]],
  ['pine', 90, [16, 90]],
  ['oak', 60, [3.5, 30]],
  ['umbrella', 30, [2.8, 16]],
  ['young', 60, [3, 40]],
  ['bush', 170, [2.6, 60]],
  ['shrub', 130, [2.5, 45]],
  ['palmA', 22, [0.6, 4.5]],
  ['palmC', 14, [0.7, 5]],
]) {
  const S = SPECIES.find((x) => x.key == base);
  SPECIES.push({ ...S, key: base + 'B', geo: base, n, band, area: 'big', minCam: 0.01 });
}

/** Thêm khu trồng cây ngoài đảo chính (gọi trước lần dựng thực vật đầu tiên):
 *  [{ base: loài gốc, key, n, band: [hMin, hMax], pos: (K) => [x, z] }] — cùng hình học / vật liệu với loài gốc */
export function addSpeciesArea(list) {
  for (const a of list) {
    const S = SPECIES.find((x) => x.key == a.base);
    if (S && !SPECIES.some((x) => x.key == a.key)) SPECIES.push({ ...S, key: a.key, geo: S.geo || a.base, n: a.n, band: a.band, pos: a.pos, area: 'extra', minCam: 0.01, lod: !!a.lod });
  }
}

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
      let x, z;
      if (S.pos) [x, z] = S.pos(K);
      else if (S.area == 'islets') {
        const I = SW_ISLET;
        x = I.x + K.r(-I.r, I.r);
        z = I.z + K.r(-I.r, I.r);
      } else if (S.area == 'big') {
        const a = K.r(0, 6.283),
          r = 230 * Math.sqrt(K.rng());
        x = BIG_C[0] + Math.cos(a) * r;
        z = BIG_C[1] + Math.sin(a) * r;
      } else {
        x = IC.x + K.r(-205, 205);
        z = K.r(-205, 205);
      }
      const h = hAt(x, z);
      if (h < S.band[0] || h > S.band[1] || slope(x, z, h) > S.sl || !S.mask(x, z)) continue;
      if (Math.hypot(x - CAM0.x, z - CAM0.z) < (S.minCam || 24) || isClear(x, z, S.sp * 0.6) || noTree(x, z) || near(x, z, S.sp)) continue;
      add(x, z, S.sp);
      const tilt = K.r(0, S.lean),
        ta = K.r(0, 6.283);
      list.push({
        x,
        z,
        y: meshH(x, z),
        rot: K.r(0, 6.283),
        s: K.r(S.sc[0], S.sc[1]),
        w: K.r(S.w[0], S.w[1]),
        t: K.r(S.t[0], S.t[1]),
        tx: Math.cos(ta) * tilt,
        tz: Math.sin(ta) * tilt,
        c: K.r(0, 1),
        c2: K.r(0, 1),
        c3: K.r(0, 1),
      });
    }
    LAYOUT[S.key] = list;
  });
  return LAYOUT;
}

/* ---- Cây lớn làm điểm nhấn (dựng bằng code, tán xòe rộng): 2 cây hai bên khung nhìn hoàng hôn mặc định,
 * 2 cây cạnh đường mòn, 1 cây gần đỉnh ---- */
/** Vật liệu vỏ cây: normal map mạnh hơn mặc định cho vân sâu, AO + độ nhám từ kênh ARM */
function barkMat(bt) {
  return new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: bt.map,
    normalMap: bt.normalMap,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughnessMap: bt.arm,
    aoMap: bt.arm,
    aoMapIntensity: 0.9,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.5,
  });
}
const BIG = [
  { x: 27, z: -24, H: 19, w: 1.35, rot: 0.6, seed: 3 },
  { x: 25, z: 25, H: 17, w: 1.4, rot: 2.1, seed: 8 },
  { x: 72, z: 30, H: 18, w: 1.3, rot: 4.0, seed: 5 },
  { x: 92, z: -56, H: 20, w: 1.3, rot: 1.2, seed: 3 },
  { x: 124, z: 30, H: 16, w: 1.35, rot: 5.1, seed: 8 },
];
const BIG_P = {
  trunk: 4.2,
  r0: 0.62,
  depth: 4,
  kids: [
    [5, 6],
    [3, 4],
    [2, 3],
    [2, 2],
  ],
  spread: [1.05, 0.75, 0.6, 0.5],
  ratio: 0.74,
  radRatio: 0.58,
  up: 0.06,
  bend: 0.2,
  trunkFrom: 0.55,
  leaf: 1.9,
  cards: 4,
  leafUp: 0.45,
  bark: 0x5a4636,
};
/** Vị trí đất trống gần (x,z) (tránh đường/hải đăng) */
function nudge(x, z, pad) {
  for (let r = 0; r < 14; r += 1.5)
    for (let a = 0; a < 6.28; a += 0.7) {
      const px = x + Math.cos(a) * r,
        pz = z + Math.sin(a) * r;
      if (!isClear(px, pz, pad) && !noTree(px, pz) && hAt(px, pz) > 1.2) return [px, pz];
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
export function chunkData(ci, cj) {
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
    // đảo chính thưa dần từ 30m (đỉnh ~70m); Đảo núi lớn (x < -800, đỉnh 228m) thưa dần từ 170m
    const hr = x < -800 ? (h - 170) / 90 : (h - 30) / 20;
    if (h < 2.6 || keep > 1 - ss01(hr) || slope(x, z, h) > 1.8 || isClear(x, z, 0.1)) continue;
    out.push(x, meshH(x, z) - 0.05, z, rot, sw, sc, hu, sa, li);
  }
  C = new Float32Array(out);
  CHUNKS.set(key, C);
  return C;
}
const ss01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** Ngọn cỏ ở rìa bán kính co dần về 0 */
export function grassFade(mat, R) {
  const ob = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh) => {
    ob(sh);
    sh.uniforms.gCam = GCAM;
    sh.uniforms.gFadeR = { value: R };
    sh.vertexShader =
      'uniform vec3 gCam;uniform float gFadeR;\n' +
      sh.vertexShader.replace(
        'transformed.x+=gw*kk;',
        'transformed*=smoothstep(gFadeR,gFadeR*.72,distance(ip.xz,gCam.xz));transformed.x+=gw*kk;',
      );
  };
  const ck = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => ck() + 'g2';
  return mat;
}

const GEO = {}; // cache hình học theo loài + mức
function geoFor(S, q) {
  const key = S.geo || S.key,
    k = key + q;
  if (!GEO[k])
    GEO[k] =
      S.kind == 'conifer' ? conifer(S.P, q, 7 + key.length * 13) : S.kind == 'palm' ? palm(S.P, q, 31 + key.length) : broadleaf(S.P, q, 17 + key.length * 29);
  return GEO[k];
}

const _m = new THREE.Matrix4(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _qa = new THREE.Quaternion(),
  _qb = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _c = new THREE.Color();

/* ---- Cỏ CC0 (Poly Haven "Grass Medium 01"): atlas RGBA dùng chung cho
 *  - thẻ cụm cỏ: 2 mặt chéo nhau, mỗi thẻ là một trong 5 ảnh cụm cỏ có sẵn trong atlas (phủ cả đảo, nhẹ)
 *  - cụm cỏ 3D thật (lá rời) quanh máy quay ở Vừa / Cao (scripts/grass-assets.mjs) ---- */
// 5 ảnh cụm cỏ trong atlas 1024: [x0, y0 (đỉnh), x1, y gốc] (pixel)
const CARD_RECTS = [
  [200, 760, 510, 898],
  [30, 890, 206, 1000],
  [245, 910, 510, 1006],
  [600, 776, 812, 878],
  [590, 882, 808, 1018],
];
const GLSL_RECTS = (() => {
  const r = CARD_RECTS.map(
      ([x0, y0, x1, y1]) => `vec4(${(x0 / 1024).toFixed(4)},${(1 - y1 / 1024).toFixed(4)},${((x1 - x0) / 1024).toFixed(4)},${((y1 - y0) / 1024).toFixed(4)})`,
    ),
    a = CARD_RECTS.map(([x0, y0, x1, y1]) => ((x1 - x0) / (y1 - y0)).toFixed(3));
  return `const vec4 GR[5]=vec4[5](${r.join(',')});const float GA[5]=float[5](${a.join(',')});`;
})();
const GRASS_TEX = {};
function grassTex(size) {
  if (GRASS_TEX[size]) return GRASS_TEX[size];
  const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/grass_clumps_rgba_${size}.webp`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return (GRASS_TEX[size] = t);
}
let CLUMPS = null;
/** Nạp các cụm cỏ 3D (gọi một lần; cảnh vẫn chạy với thẻ cỏ khi chưa xong) */
export async function loadGrassClumps() {
  const P = await loadParts('grass_clumps');
  CLUMPS = Object.values(P).map((geo) => {
    geo.computeBoundingBox();
    return geo;
  });
  return CLUMPS.length;
}
/** Thẻ cụm cỏ: 2 mặt chéo, gốc ở y=0, cao 1 (rộng nhân theo tỉ lệ ảnh trong shader) */
function cardGeo() {
  const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  return mergeGeometries([a, a.clone().rotateY(Math.PI / 2)]);
}
/** Shader chung cho cỏ: pháp tuyến hướng lên (sáng như mặt đất, mặt sau không bị tối), tối dần về gốc;
 *  thẻ: chọn 1 trong 5 ảnh cụm theo vị trí, giãn ngang theo tỉ lệ ảnh */
function grassLook(mat, card, hMax) {
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    ob(sh, r);
    sh.uniforms.gHMax = { value: hMax };
    let v = 'varying float vGH;uniform float gHMax;\n' + (card ? GLSL_RECTS + '\n' : '') + sh.vertexShader;
    if (card)
      v = v.replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vec3 gip=vec3(0.);
#ifdef USE_INSTANCING
gip=instanceMatrix[3].xyz;
#endif
int gv=int(fract(sin(dot(gip.xz,vec2(12.9898,78.233)))*43758.5453)*4.999);
vMapUv=GR[gv].xy+vMapUv*GR[gv].zw;float gAsp=GA[gv];`,
      );
    sh.vertexShader = v.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\nvGH=position.y/gHMax;` + (card ? 'transformed.xz*=gAsp;' : ''),
    );
    sh.fragmentShader =
      'varying float vGH;\n' +
      sh.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=.45+.55*smoothstep(0.,.8,vGH);');
  };
  mat.customProgramCacheKey = () => ck() + (card ? 'card2' : 'clump2');
  return mat;
}

/** khối tán thô cho cây rất xa: nón 7 cạnh (lá kim) / khối cầu thô (lá rộng) theo hộp bao tán của bản hình mức 0 */
function farGeo(cone, leaf) {
  leaf.computeBoundingBox();
  const b = leaf.boundingBox,
    hx = (b.max.x - b.min.x) / 2,
    hy = (b.max.y - b.min.y) / 2,
    hz = (b.max.z - b.min.z) / 2,
    g = cone ? new THREE.ConeGeometry(1, 2, 7, 1) : new THREE.IcosahedronGeometry(1, 1);
  if (cone) g.scale(hx * 0.8, hy, hz * 0.8);
  else g.scale(hx * 0.75, hy * 0.72, hz * 0.75);
  return g.translate((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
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
  const per = {},
    BIG_LOD = [],
    TREE_LOD = []; // khu trồng thêm có LOD theo từng cây (Đảo núi lớn)
  let bigNear = null;
  const LOD_R = Q.q == 2 ? 220 : 170,
    LOD_F = 600, // xa hơn: khối tán đơn giản (nón / khối cầu thô, vài chục tam giác)
    LOD_RM = 320, // đảo chính / Hòn Ngọc: đủ chi tiết trong bán kính này quanh điểm LOD
    LOD_FM = 950,
    lodAt = new THREE.Vector3(1e9, 0, 1e9),
    FAR2 = [new THREE.MeshStandardMaterial({ color: 0x35512b, roughness: 1 }), new THREE.MeshStandardMaterial({ color: 0x4a6a33, roughness: 1 })];
  mats.push(...FAR2);
  for (const S of SPECIES) {
    const all = L[S.key],
      n = Math.min(all.length, Math.round(S.n * Q.count));
    if (!n) continue;
    const G = geoFor(S, Q.q),
      H = G.height;
    const stiff = S.kind == 'palm' ? 2.4 : 2,
      amp = S.sway / Math.pow(Math.max(H, 1), stiff);
    // vỏ cây CC0: dừa Palm Tree Bark; cây lá rộng Japanese Camphor Bark; lá kim và cây chết Bark Brown 02
    const broad = S.kind == 'broad' && (S.geo || S.key) != 'dead',
      bt = pbr(S.kind == 'palm' ? 'palm_tree_bark' : broad ? 'japanese_camphor_bark' : 'bark_brown_02', Q.q == 0 ? 512 : 1024);
    const woodMat = windy(barkMat(bt), amp, stiff);
    // cây lá rộng: màu đỉnh chỉ là sắc nhẹ (trees.js barkTint); dừa / lá kim vẫn dùng màu đỉnh tối cũ nên bù sáng
    if ((S.geo || S.key) == 'dead') woodMat.color.setRGB(0.42, 0.42, 0.44);
    else woodMat.color.setScalar(S.kind == 'palm' ? 1.5 : broad ? 1.0 : 1.9);
    const meshes = [new THREE.InstancedMesh(G.wood, woodMat, n)];
    mats.push(woodMat);
    if (G.leaf) {
      const map = S.kind == 'conifer' ? T.needles : S.kind == 'palm' ? T.frond : S.small ? T.small : T.sprig;
      const leafMat = windy(
        new THREE.MeshStandardMaterial({
          map,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.85,
          vertexColors: S.kind != 'palm',
        }),
        amp,
        stiff,
      );
      // tán sáng tự nhiên: pháp tuyến theo khối tán, xuyên sáng ngược nắng; lá kim sáng / tươi hơn
      foliage(leafMat, { H, cone: S.kind == 'conifer', bend: S.kind == 'palm' ? 0.35 : 0.65, trans: 0.6, lift: S.kind == 'conifer' ? 1.85 : 1.4 });
      if (S.kind == 'conifer') leafMat.color.setRGB(1.3, 1.42, 1.18);
      else if (S.kind != 'palm') leafMat.color.setRGB(1.1, 1.16, 1.02);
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
      tris += ((m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3) * n;
    }
    // đảo đông bắc ở xa: bản hình đơn giản (mức 0, không đổ bóng) khi máy quay xa đảo, bản đầy đủ khi lại gần
    if (S.area == 'big' && Q.q > 0) {
      const F = geoFor(S, 0),
        far = [new THREE.InstancedMesh(F.wood, meshes[0].material, n)];
      if (F.leaf && meshes[1]) far.push(new THREE.InstancedMesh(F.leaf, meshes[1].material, n));
      far.forEach((m, j) => {
        m.instanceMatrix.copy(meshes[j].instanceMatrix);
        if (meshes[j].instanceColor) m.instanceColor = meshes[j].instanceColor;
        m.receiveShadow = true;
        m.computeBoundingSphere();
        m.visible = false;
        group.add(m);
      });
      BIG_LOD.push([meshes, far]);
    }
    // khu trồng thêm có LOD (Đảo núi lớn, rộng ~1 km): cây trong bán kính LOD_R quanh máy quay dựng đủ, xa hơn bản hình
    // đơn giản (mức 0, không đổ bóng); chia lại hai nhóm khi máy quay đi quá 15 m (chép ma trận, không dựng lại)
    // đảo chính + Hòn Ngọc (hiệu năng bản đồ rộng): cùng cơ chế nhưng bán kính rộng hơn — trong 320 m quanh điểm LOD
    // (đi bộ / xoay quanh đảo: cả đảo) vẫn đủ chi tiết; nhìn từ đảo khác (> 1 km) là bản hình / khối tán thô
    const lodMain = !S.lod && (!S.area || S.area == 'islets') && Q.q > 0;
    if ((S.lod || lodMain) && Q.q > 0) {
      const F = geoFor(S, 0),
        far = [new THREE.InstancedMesh(F.wood, meshes[0].material, n)];
      if (F.leaf && meshes[1]) far.push(new THREE.InstancedMesh(F.leaf, meshes[1].material, n));
      const srcC = meshes[1] && meshes[1].instanceColor ? meshes[1].instanceColor.array.slice() : null;
      far.forEach((m, j) => {
        if (j == 1 && srcC) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        m.receiveShadow = true;
        m.castShadow = lodMain; // đảo chính: tán bản hình vẫn đổ bóng (khung bóng phủ cả đảo khi xoay quanh)
        m.count = 0;
        group.add(m);
      });
      // cây bụi / cây non: xa quá 420 m thì bỏ hẳn (không thấy được); dừa xa quá LOD_F cũng bỏ
      const cut = ['bush', 'shrub', 'young', 'dead'].includes(S.geo || S.key) ? (lodMain ? 700 : 420) : S.kind == 'palm' ? (lodMain ? LOD_FM : LOD_F) : 1e9;
      let far2 = null;
      if (S.kind != 'palm' && F.leaf) {
        const g = (GEO['far2' + (S.geo || S.key)] ||= farGeo(S.kind == 'conifer', F.leaf));
        far2 = new THREE.InstancedMesh(g, FAR2[S.kind == 'conifer' ? 0 : 1], n);
        if (srcC) far2.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
        far2.count = 0;
        group.add(far2);
      }
      TREE_LOD.push({ near: meshes, far, far2, src: meshes[0].instanceMatrix.array.slice(), srcC, xz: all.slice(0, n).map((a) => [a.x, a.z]), n, cut2: cut * cut, R2: lodMain ? LOD_RM * LOD_RM : 0, F2: lodMain ? LOD_FM * LOD_FM : 0 });
      for (const m of meshes) m.count = 0;
    }
    inst += n;
    per[S.key] = n + '/' + all.length;
  }

  // cây lớn: mỗi hạt giống một dáng, thân / lá cùng gió như cây thường
  {
    const bt = pbr('japanese_camphor_bark', Q.q == 0 ? 512 : 1024);
    for (const seed of [...new Set(BIG.map((b) => b.seed))]) {
      const G = (GEO['big' + seed + Q.q] ||= broadleaf(BIG_P, Q.q, 400 + seed)),
        list = bigPos().filter(([, , b]) => b.seed == seed),
        amp = 0.1 / Math.pow(G.height, 2);
      const woodMat = windy(barkMat(bt), amp * 0.5, 2);
      woodMat.color.setScalar(1.0);
      const leafMat = windy(
        new THREE.MeshStandardMaterial({
          map: T.sprig,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.85,
          vertexColors: true,
        }),
        amp,
        2,
      );
      foliage(leafMat, { H: G.height, trans: 0.6, lift: 1.35 });
      leafMat.color.setRGB(1.1, 1.16, 1.02);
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

  // cỏ phủ cả đảo: chia ô 16m quanh máy quay, gần dày / xa thưa, cỏ ở rìa co dần (không thấy ranh giới)
  // thẻ cụm cỏ ở mọi khoảng cách; cụm cỏ 3D thật trong bán kính near3 (Vừa / Cao) khi đã nạp xong
  const gt = grassTex(Q.q == 0 ? 512 : 1024),
    card = cardGeo(),
    gMat = grassFade(
      grassLook(
        windy(
          new THREE.MeshStandardMaterial({
            map: gt,
            alphaTest: 0.42,
            side: THREE.DoubleSide,
            roughness: 1,
            metalness: 0,
            envMapIntensity: 0.5,
          }),
          0.22,
          2,
        ),
        true,
        1,
      ),
      Q.grassR,
    );
  gMat.color.setScalar(1.8);
  mats.push(gMat);
  const grass = new THREE.InstancedMesh(card, gMat, Q.grass);
  grass.count = 0;
  grass.receiveShadow = true;
  grass.frustumCulled = false;
  group.add(grass);
  const R3 = Q.near3;
  let clumps = null,
    n3 = 0;
  function makeClumps() {
    if (clumps || !CLUMPS || !R3) return;
    // UV của glTF tính từ góc trên ảnh: cần bản texture không lật dọc
    const gt3 = gt.clone();
    gt3.flipY = false;
    gt3.needsUpdate = true;
    const cm = grassFade(
      grassLook(
        windy(
          new THREE.MeshStandardMaterial({
            map: gt3,
            alphaTest: 0.42,
            side: THREE.DoubleSide,
            roughness: 1,
            metalness: 0,
            envMapIntensity: 0.5,
          }),
          0.9,
          2,
        ),
        false,
        0.3,
      ),
      R3,
    );
    cm.color.copy(gMat.color);
    mats.push(cm);
    const cap = Math.ceil((Math.PI * R3 * R3 * 1.4 * Q.gDens) / CLUMPS.length) + 60;
    clumps = CLUMPS.map((geo) => {
      const m = new THREE.InstancedMesh(geo, cm, cap);
      m.count = 0;
      m.receiveShadow = true;
      m.frustumCulled = false;
      group.add(m);
      return m;
    });
    lastKey = '';
  }
  // màu nhuộm từng cụm: xanh hơi khác nhau, ~12% cụm úa vàng
  const tint = (C, o) =>
    (C[o + 3] * 7.13) % 1 < 0.12
      ? _c.setHSL(0.11 + 0.03 * C[o + 7], 0.45, 0.72 + 0.12 * C[o + 8])
      : _c.setHSL(0.2 + (C[o + 6] - 0.22) * 0.6, 0.22 + 0.35 * (C[o + 7] - 0.4), 0.7 + 0.25 * (C[o + 8] - 0.7));
  let lastKey = '',
    lastX = 1e9,
    lastZ = 1e9,
    ng = 0;
  /** Gọi mỗi khung hình: đổ lại cỏ khi máy quay sang ô khác hoặc đi xa > 6m */
  function lodSplit(cp) {
    const R2d = LOD_R * LOD_R,
      F2d = LOD_F * LOD_F;
    for (const E of TREE_LOD) {
      const R2 = E.R2 || R2d,
        F2 = E.F2 || F2d;
      let a = 0,
        b = 0,
        c2 = 0;
      const f2 = E.far2 ? [E.far2] : null;
      for (let i = 0; i < E.n; i++) {
        const [x, z] = E.xz[i],
          d2 = (x - cp.x) ** 2 + (z - cp.z) ** 2;
        if (d2 > E.cut2) continue;
        const tier = d2 < R2 ? 0 : d2 < F2 || !f2 ? 1 : 2,
          tgt = tier == 0 ? E.near : tier == 1 ? E.far : f2,
          k = tier == 0 ? a++ : tier == 1 ? b++ : c2++,
          ci = tier == 2 ? 0 : 1; // mesh nào mang màu tán
        for (const m of tgt) m.instanceMatrix.array.set(E.src.subarray(i * 16, i * 16 + 16), k * 16);
        if (E.srcC && tgt[ci] && tgt[ci].instanceColor) tgt[ci].instanceColor.array.set(E.srcC.subarray(i * 3, i * 3 + 3), k * 3);
      }
      for (const [L, c] of [
        [E.near, a],
        [E.far, b],
        [f2 || [], c2],
      ])
        for (const m of L) {
          m.count = c;
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
          m.computeBoundingSphere();
        }
    }
  }
  function updateGrass(cp) {
    GCAM.value.copy(cp);
    if (TREE_LOD.length && Math.hypot(cp.x - lodAt.x, cp.z - lodAt.z) > 15) {
      lodAt.copy(cp);
      lodSplit(cp);
    }
    const nb = Math.hypot(cp.x - BIG_C[0], cp.z - BIG_C[1]) < 330;
    if (nb !== bigNear) {
      bigNear = nb;
      for (const [a, b] of BIG_LOD) {
        for (const m of a) m.visible = nb;
        for (const m of b) m.visible = !nb;
      }
    }
    makeClumps();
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
    n3 = 0;
    const cnt = clumps ? clumps.map(() => 0) : null;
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
        N = C.length / 9,
        frac = Q.gDens * (d < near ? 0.62 : d < R * 0.7 ? 0.28 : 0.1),
        m = Math.floor(N * frac);
      for (let k = 0; k < m && ng < Q.grass; k++) {
        const o = k * 9,
          x = C[o],
          z = C[o + 2];
        if (Math.hypot(x - cp.x, z - cp.z) > R) continue;
        const h = 0.3 + 0.3 * C[o + 5];
        _qa.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, C[o + 3]);
        _m.compose(_p.set(x, C[o + 1] + 0.02, z), _qa, _s.set(h, h, h));
        grass.setMatrixAt(ng, _m);
        grass.setColorAt(ng, tint(C, o));
        ng++;
      }
      // cụm 3D: lấy từ cuối danh sách của ô (không trùng chỗ thẻ cỏ)
      if (clumps && d < R3 + CH) {
        const m3 = Math.floor(N * 0.36 * Q.gDens);
        for (let k = N - 1; k >= N - m3; k--) {
          const o = k * 9,
            x = C[o],
            z = C[o + 2];
          if (Math.hypot(x - cp.x, z - cp.z) > R3) continue;
          const t = k % clumps.length;
          if (cnt[t] >= clumps[t].instanceMatrix.count) continue;
          const s = 2.4 + 1.1 * (C[o + 5] - 0.6);
          _qa.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, C[o + 3]);
          _m.compose(_p.set(x, C[o + 1] + 0.03, z), _qa, _s.set(s, s * (0.9 + 0.25 * C[o + 8]), s));
          clumps[t].setMatrixAt(cnt[t], _m);
          clumps[t].setColorAt(cnt[t], tint(C, o));
          cnt[t]++;
          n3++;
        }
      }
    }
    grass.count = ng;
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
    if (clumps)
      clumps.forEach((c, t) => {
        c.count = cnt[t];
        c.instanceMatrix.needsUpdate = true;
        if (c.instanceColor) c.instanceColor.needsUpdate = true;
      });
  }
  updateGrass(CAM0);
  tris += (card.index.count / 3) * ng;

  return {
    group,
    stats: {
      instances: inst,
      grass: ng,
      grassMax: Q.grass,
      vegTris: Math.round(tris),
      per,
    },
    updateGrass,
    get grassCount() {
      return ng;
    },
    get clumpCount() {
      return n3;
    },
    dispose() {
      group.traverse((o) => o.isInstancedMesh && o.dispose());
      card.dispose();
      mats.forEach((m) => m.dispose());
    },
  };
}
