/* Model CC0 (Poly Haven, đã tối ưu bằng scripts/optimize-assets.mjs) + vật trang trí dựng bằng code:
 * cây lớn làm điểm nhấn, cầu gỗ ra biển, cây gãy cạnh chòi, tảng đá trên đỉnh, đá / gốc cây / khúc gỗ rải rác.
 * Trả về danh sách va chạm cho chế độ đi bộ. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mulberry32, rngKit } from './rng.js';
import { SUMMIT, isClear, pathDist } from './route.js';
import { PLAT, hAt, meshH, slope } from './terrain.js';
import { windy } from './util.js';
import * as THREE_BGU from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const BASE = import.meta.env.BASE_URL + 'assets/';
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _e = new THREE.Euler(),
  _c = new THREE.Color();

/* ---- texture PBR (WebP 1024 / 512) ---- */
const texLoader = new THREE.TextureLoader();
const TEX = {};
export function pbr(id, size, repeat = 1) {
  const k = id + size + repeat;
  if (TEX[k]) return TEX[k];
  const load = (kind, srgb) => {
    const t = texLoader.load(`${BASE}textures/${id}_${kind}_${size}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return (TEX[k] = { map: load('diffuse', true), normalMap: load('nor_gl', false), arm: load('arm', false) });
}
/** Vật liệu PBR: arm = AO (R) / độ nhám (G) / kim loại (B) */
export function pbrMat(id, size, repeat = 1, extra = {}) {
  const t = pbr(id, size, repeat);
  return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0, ...extra });
}

/** UV theo hình chiếu hộp (theo mét) — để texture gỗ không bị kéo giãn trên các thanh dài */
export function boxUV(g, scale = 1) {
  g = g.index ? g.toNonIndexed() : g;
  g.computeVertexNormals();
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) (u = p.getZ(i)), (v = p.getY(i));
    else if (ay >= az) (u = p.getX(i)), (v = p.getZ(i));
    else (u = p.getX(i)), (v = p.getY(i));
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/* ---- model glTF ---- */
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Đổi thuộc tính lượng tử hóa (int16 chuẩn hóa) sang float để dời/biến đổi tự do */
const GET = ['getX', 'getY', 'getZ', 'getW'];
function toFloat(g) {
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k];
    if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a[GET[c]](i);
    g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  return g;
}
/** Nạp model: gộp các mesh theo vật liệu, đặt gốc ở chân (y=0) và tâm thân (xz=0) */
async function loadModel(id) {
  const g = await gltf.loadAsync(`${BASE}models/${id}.glb`);
  g.scene.updateMatrixWorld(true);
  const parts = [];
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const geo = toFloat(o.geometry.clone()).applyMatrix4(o.matrixWorld);
    const mat = o.material;
    if (mat.map) mat.map.anisotropy = 8;
    parts.push({ geo, mat, name: mat.name || '' });
  });
  const box = new THREE.Box3();
  for (const p of parts) box.union(p.geo.computeBoundingBox() || p.geo.boundingBox);
  // tâm xz: theo phần thân (vật liệu không phải lá / cành)
  const trunk = parts.find((p) => !/leaves|branches/.test(p.name)) || parts[0];
  trunk.geo.computeBoundingBox();
  const tb = trunk.geo.boundingBox,
    cx = (tb.min.x + tb.max.x) / 2,
    cz = (tb.min.z + tb.max.z) / 2;
  for (const p of parts) {
    p.geo.translate(-cx, -box.min.y, -cz);
    p.geo.computeBoundingSphere();
  }
  const size = box.getSize(new THREE.Vector3());
  return { id, parts, size };
}
export async function loadModels(ids) {
  const out = {};
  await Promise.all(ids.map(async (id) => (out[id] = await loadModel(id))));
  return out;
}

/** Một bộ InstancedMesh cho model (mỗi vật liệu một mesh). `wind`: [amp, stiff] cho lá/cành */
export function instanced(model, list, { wind = null, tint = null, shadow = true } = {}) {
  const group = new THREE.Group(),
    meshes = [];
  for (const p of model.parts) {
    let mat = p.mat;
    if (wind && /leaves|branches/.test(p.name)) mat = windy(p.mat.clone(), wind[0], wind[1]);
    else if (wind) mat = windy(p.mat.clone(), wind[0] * 0.35, wind[1]);
    const m = new THREE.InstancedMesh(p.geo, mat, list.length);
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.userData.leaf = /leaves/.test(p.name);
    meshes.push(m);
    group.add(m);
  }
  list.forEach((a, i) => {
    _q.setFromEuler(_e.set(a.tx || 0, a.rot || 0, a.tz || 0, 'YXZ'));
    _m.compose(_p.set(a.x, a.y, a.z), _q, _s.set(a.sx, a.sy, a.sz));
    for (const m of meshes) {
      m.setMatrixAt(i, _m);
      if (tint && m.userData.leaf) m.setColorAt(i, tint(a, _c));
    }
  });
  for (const m of meshes) m.computeBoundingSphere();
  return { group, meshes };
}

/* ---- Các vị trí cố định ---- */
// cây lớn: 2 cây hai bên khung nhìn hoàng hôn mặc định (gần bãi), 2 cây cạnh đường mòn, 1 cây gần đỉnh
const BIG = [
  { x: 27, z: -24, m: 'island_tree_01', H: 19, w: 1.35, rot: 0.6 },
  { x: 25, z: 25, m: 'island_tree_03', H: 17, w: 1.4, rot: 2.1 },
  { x: 72, z: 30, m: 'island_tree_02', H: 18, w: 1.3, rot: 4.0 },
  { x: 92, z: -56, m: 'island_tree_01', H: 20, w: 1.3, rot: 1.2 },
  { x: 124, z: 30, m: 'island_tree_03', H: 16, w: 1.35, rot: 5.1 },
];
// cầu gỗ: từ bãi cát ra biển theo hướng -x
const PIER = { x0: 26, x1: -16, z: -12, w: 2.2, deck: 1.35, plat: 6 };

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

/** Dựng mọi thứ dùng model; trả về { group, colliders, stats } */
export function addProps(scene, M, level) {
  const group = new THREE.Group(),
    circles = [],
    segs = [],
    decks = [];
  const K = rngKit(mulberry32(911));
  const texSize = level == 'low' ? 512 : 1024;

  /* cây lớn */
  for (const id of ['island_tree_01', 'island_tree_02', 'island_tree_03']) {
    const list = BIG.filter((b) => b.m == id).map((b) => {
      const [x, z] = nudge(b.x, b.z, 2.5),
        k = b.H / M[id].size.y;
      circles.push({ x, z, r: 0.06 * b.H });
      return { x, y: meshH(x, z) - 0.2, z, rot: b.rot, sx: k * b.w, sy: k, sz: k * b.w };
    });
    if (!list.length) continue;
    const { group: g } = instanced(M[id], list, { wind: [0.1 / Math.pow(M[id].size.y, 2), 2], tint: (a, c) => c.setHSL(0.27, 0.35, 0.62) });
    group.add(g);
  }

  /* cầu gỗ */
  {
    const P = PIER,
      len = P.x0 - P.x1,
      deckMat = pbrMat('weathered_planks', texSize, 1),
      postMat = pbrMat('bark_brown_02', texSize, 1);
    const planks = [],
      posts = [],
      rails = [];
    const box = (arr, w, h, d, x, y, z) => arr.push(boxUV(new THREE.BoxGeometry(w, h, d).translate(x, y, z), 1.2));
    // ván ngang (dọc theo x), chừa khe nhỏ
    for (let x = P.x1 - P.plat / 2; x < P.x0; x += 0.24) {
      const wide = x < P.x1 + P.plat / 2;
      box(planks, 0.21, 0.06, wide ? P.plat : P.w, x + 0.105, P.deck - 0.03, P.z + K.r(-0.02, 0.02));
    }
    // dầm dọc
    for (const s of [-1, 1]) box(planks, len + P.plat / 2, 0.16, 0.14, (P.x0 + P.x1 - P.plat / 2) / 2, P.deck - 0.14, P.z + s * (P.w / 2 - 0.1));
    // cọc: mỗi 3m hai bên, cắm xuống đáy
    const post = (x, z) => {
      const bot = Math.min(hAt(x, z), -0.2) - 0.6,
        h = P.deck + 0.95 - bot;
      posts.push(new THREE.CylinderGeometry(0.11, 0.13, h, 8).translate(x, bot + h / 2, z));
      circles.push({ x, z, r: 0.14 });
    };
    for (let x = P.x0 - 0.5; x > P.x1 + P.plat / 2; x -= 3) for (const s of [-1, 1]) post(x, P.z + s * (P.w / 2 + 0.05));
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [0, -1], [0, 1]]) post(P.x1 + (a * P.plat) / 2, P.z + (b * P.plat) / 2);
    // lan can quanh bục cuối (chừa lối vào phía +x)
    const h = P.plat / 2;
    const railSeg = (x0, z0, x1, z1) => {
      const l = Math.hypot(x1 - x0, z1 - z0),
        g = boxUV(new THREE.BoxGeometry(l, 0.08, 0.1), 1.2);
      g.rotateY(-Math.atan2(z1 - z0, x1 - x0));
      g.translate((x0 + x1) / 2, P.deck + 0.9, (z0 + z1) / 2);
      rails.push(g);
      segs.push({ ax: x0, az: z0, bx: x1, bz: z1, r: 0.06, top: P.deck + 1 });
    };
    railSeg(P.x1 - h, P.z - h, P.x1 - h, P.z + h);
    railSeg(P.x1 - h, P.z - h, P.x1 + h, P.z - h);
    railSeg(P.x1 - h, P.z + h, P.x1 + h, P.z + h);
    railSeg(P.x1 + h, P.z - h, P.x1 + h, P.z - P.w / 2 - 0.1);
    railSeg(P.x1 + h, P.z + h, P.x1 + h, P.z + P.w / 2 + 0.1);
    // mặt sàn đi được
    decks.push({ x0: P.x1 + h, x1: P.x0 + 0.3, z0: P.z - P.w / 2, z1: P.z + P.w / 2, y: P.deck, surf: 'wood' });
    decks.push({ x0: P.x1 - h, x1: P.x1 + h, z0: P.z - h, z1: P.z + h, y: P.deck, surf: 'wood' });
    const { mergeGeometries } = THREE_BGU;
    const pm = new THREE.Mesh(mergeGeometries(planks.concat(rails)), deckMat),
      po = new THREE.Mesh(mergeGeometries(posts.map((g) => boxUV(g, 1.2))), postMat);
    pm.castShadow = pm.receiveShadow = po.castShadow = po.receiveShadow = true;
    group.add(pm, po);
  }

  /* cây gãy cạnh chòi (phía +x, không chắn lối vào phía -x) */
  {
    const bx = SUMMIT.x + 8.2,
      bz = SUMMIT.z + 4.5,
      by = meshH(bx, bz);
    // gốc đứng: thân trụ cao 3.4m, đỉnh gãy lởm chởm
    const H = 3.4,
      R = 0.5,
      g = new THREE.CylinderGeometry(R * 0.85, R * 1.15, H, 14, 6, false);
    const p = g.attributes.position,
      KK = rngKit(mulberry32(5));
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > H / 2 - 0.01) p.setY(i, y + KK.r(-0.15, 0.75) * (Math.abs(p.getX(i)) + Math.abs(p.getZ(i)) > 0.1 ? 1 : 0.3));
      const k = 1 + KK.r(-0.06, 0.06);
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    g.translate(bx, by + H / 2 - 0.2, bz);
    const barkM = pbrMat('bark_brown_02', texSize, 1);
    const stump = new THREE.Mesh(boxUV(g, 1), barkM);
    stump.castShadow = stump.receiveShadow = true;
    group.add(stump);
    circles.push({ x: bx, z: bz, r: R * 1.1 });
    // phần ngọn đổ nằm trên đất, hướng xuống dốc (+x)
    const T = M.dead_tree_trunk_02,
      k = 6.5 / T.size.x,
      fx = bx + 4.2,
      fz = bz + 1.4,
      fy = meshH(fx, fz);
    const { group: fallen } = instanced(T, [{ x: fx, y: fy - 0.25, z: fz, rot: 0.25, tz: 0.06, sx: k, sy: k * 1.3, sz: k * 1.3 }]);
    group.add(fallen);
    const dir = new THREE.Vector2(Math.cos(-0.25), Math.sin(-0.25));
    segs.push({ ax: fx - dir.x * 3.2, az: fz - dir.y * 3.2, bx: fx + dir.x * 3.2, bz: fz + dir.y * 3.2, r: 0.5, top: fy + 0.9 });
    // vài cành khô gãy rơi quanh
    const twigs = [];
    for (let i = 0; i < 7; i++) {
      const l = KK.r(0.8, 2.2),
        c = new THREE.CylinderGeometry(0.03, 0.06, l, 5);
      c.rotateZ(Math.PI / 2 + KK.r(-0.2, 0.2));
      c.rotateY(KK.r(0, 6.28));
      const x = bx + KK.r(-1, 6),
        z = bz + KK.r(-2, 3.5);
      c.translate(x, meshH(x, z) + 0.05, z);
      twigs.push(c);
    }
    const tw = new THREE.Mesh(THREE_BGU.mergeGeometries(twigs), barkM);
    tw.castShadow = true;
    group.add(tw);
  }

  /* tảng đá lớn quanh đỉnh (tránh phía tây là lối hai con đường lên + cửa chòi) */
  {
    const B = M.namaqualand_boulder_02,
      list = [];
    const ANG = [0.5, 1.15, 1.9, 4.4, 5.05, 5.75, -0.35];
    ANG.forEach((a, i) => {
      const r = K.r(8.5, 12),
        x = SUMMIT.x + Math.cos(a) * r,
        z = SUMMIT.z + Math.sin(a) * r;
      if (pathDist(x, z) < 3 || Math.hypot(x - (SUMMIT.x + 8.2), z - (SUMMIT.z + 4.5)) < 4) return;
      const s = K.r(0.7, 1.5),
        k = s * (1 + K.r(-0.15, 0.15));
      list.push({ x, y: meshH(x, z) - B.size.y * k * 0.32, z, rot: K.r(0, 6.28), tx: K.r(-0.2, 0.2), tz: K.r(-0.2, 0.2), sx: k, sy: s, sz: k * K.r(0.8, 1.2) });
      circles.push({ x, z, r: 0.45 * Math.max(B.size.x, B.size.z) * k });
    });
    group.add(instanced(B, list).group);
  }

  /* rải rác: đá (sườn dốc, đất cao), gốc cây, khúc gỗ */
  const scatter = (model, n, test, scale, coll, seed) => {
    const R = rngKit(mulberry32(seed)),
      list = [];
    for (let i = 0; i < n * 40 && list.length < n; i++) {
      const x = 150 + R.r(-190, 190),
        z = R.r(-190, 190),
        h = hAt(x, z);
      if (!test(x, z, h) || isClear(x, z, 1.2) || Math.hypot(x - 32, z - 6) < 10) continue;
      const s = R.r(scale[0], scale[1]);
      list.push({ x, y: meshH(x, z) - model.size.y * s * 0.25, z, rot: R.r(0, 6.28), tx: R.r(-0.15, 0.15), tz: R.r(-0.15, 0.15), sx: s, sy: s * R.r(0.8, 1.1), sz: s });
      if (coll) circles.push({ x, z, r: 0.4 * Math.max(model.size.x, model.size.z) * s });
    }
    if (list.length) group.add(instanced(model, list).group);
    return list.length;
  };
  const n = level == 'low' ? 0.5 : level == 'high' ? 1.4 : 1;
  const stats = {
    rocks: scatter(M.rock_07, Math.round(40 * n), (x, z, h) => h > 3 && (slope(x, z, h) > 0.9 || h > 28), [6, 14], true, 21),
    boulders: scatter(M.namaqualand_boulder_02, Math.round(10 * n), (x, z, h) => h > 2.5 && h < 45, [0.4, 0.9], true, 22),
    stumps: scatter(M.tree_stump_01, Math.round(8 * n), (x, z, h) => h > 4 && h < 40, [0.8, 1.2], true, 23) + scatter(M.tree_stump_02, Math.round(6 * n), (x, z, h) => h > 4 && h < 40, [0.8, 1.2], true, 24),
    logs: scatter(M.dead_tree_trunk, Math.round(8 * n), (x, z, h) => h > 3 && h < 40 && slope(x, z, h) < 0.7, [1.2, 2], false, 25),
    big: BIG.length,
  };
  // khúc gỗ trang trí quanh chòi (phía nam/bắc, ngoài lối vào)
  {
    const L = M.dead_tree_trunk,
      list = [];
    for (const [dx, dz, rot] of [[2, -6.2, 0.3], [-1.5, 6.4, 2.8], [4.5, 6.8, 1.9]]) {
      const x = SUMMIT.x + dx,
        z = SUMMIT.z + dz;
      const k = 1.7;
      list.push({ x, y: meshH(x, z) - 0.05, z, rot, sx: k, sy: k * 1.2, sz: k * 1.2 });
      const c = Math.cos(-rot),
        s = Math.sin(-rot),
        hl = (L.size.x * k) / 2;
      segs.push({ ax: x - c * hl, az: z - s * hl, bx: x + c * hl, bz: z + s * hl, r: 0.25, top: meshH(x, z) + 0.5 });
    }
    group.add(instanced(L, list).group);
  }

  scene.add(group);
  return { group, colliders: { circles, segs, decks }, stats };
}
