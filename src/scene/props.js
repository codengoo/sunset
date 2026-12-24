/* Model CC0 (Poly Haven, đã tối ưu bằng scripts/optimize-assets.mjs) + vật trang trí dựng bằng code:
 * cầu gỗ ra biển, cây gãy cạnh chòi, tảng đá trên đỉnh, đá / gốc cây / khúc gỗ rải rác.
 * Trả về danh sách va chạm cho chế độ đi bộ. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mulberry32, rngKit } from './rng.js';
import { SUMMIT, isClear, landPt, noTree, pathDist } from './route.js';
import { PLAT, hAt, meshH, slope } from './terrain.js';
import { windy } from './util.js';
import * as THREE_BGU from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addGrime } from './groundgrime.js';

const BASE = (import.meta.env ? import.meta.env.BASE_URL : '/') + 'assets/'; // node (script) không có import.meta.env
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
  return (TEX[k] = {
    map: load('diffuse', true),
    normalMap: load('nor_gl', false),
    arm: load('arm', false),
  });
}
/** Vật liệu PBR: arm = AO (R) / độ nhám (G) / kim loại (B) */
export function pbrMat(id, size, repeat = 1, extra = {}) {
  const t = pbr(id, size, repeat);
  return new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.arm,
    aoMap: t.arm,
    roughness: 1,
    metalness: 0,
    ...extra,
  });
}

/** Vật liệu mờ, hợp bảng màu đảo: bỏ kim loại, nhám tối thiểu, giảm phản chiếu môi trường, giảm bão hòa / tối màu,
 * rêu đất phủ nhẹ mặt hướng lên (theo pháp tuyến thế giới). o: { sat, k, moss, rough, env, tint:[r,g,b] } */
export function matte(mat, o = {}) {
  const { sat = 0.6, k = 0.8, moss = 0, rough = 0.85, env = 0.3, tint = [1, 1, 1] } = o;
  const f = (v) => (+v).toFixed(3);
  mat.metalness = 0;
  mat.metalnessMap = null;
  mat.roughness = 1;
  mat.envMapIntensity = env;
  mat.color.multiplyScalar(k);
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey,
    key = ['m', sat, moss, rough, ...tint].join('_');
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader
      // khử màu riêng ảnh texture rồi mới nhân màu vật liệu (để màu nhuộm như đỏ / vàng nâu không bị mất)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
{float l=dot(sampledDiffuseColor.rgb,vec3(.299,.587,.114));diffuseColor.rgb=diffuse*mix(vec3(l)*vec3(${tint.map(f)}),sampledDiffuseColor.rgb,${f(sat)});}
#else
{float l=dot(diffuseColor.rgb,vec3(.299,.587,.114));diffuseColor.rgb=mix(vec3(l)*vec3(${tint.map(f)}),diffuseColor.rgb,${f(sat)});}
#endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor=max(roughnessFactor,${f(rough)});`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{vec3 wn=inverseTransformDirection(normal,viewMatrix);float m=smoothstep(.35,.85,wn.y)*${f(moss)};
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.06,.025)+diffuseColor.rgb*vec3(.35,.45,.25),m);}`,
      );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + key;
  mat.needsUpdate = true;
  return mat;
}
// đá: xám ấm, rêu trên mặt trên; gỗ chết / gỗ cầu: xám bạc dãi nắng
export const MOSSY = { sat: 0.5, k: 0.85, moss: 0.55, rough: 0.88, env: 0.28 };
export const WEATHERED = {
  sat: 0.3,
  k: 0.85,
  moss: 0.12,
  rough: 0.9,
  env: 0.3,
  tint: [1.02, 1, 0.96],
};

/** Thanh gỗ xẻ dài `len` theo trục X: UV theo mét (u dọc thớ gỗ), lệch ngẫu nhiên để các thanh không giống nhau */
export function timberGeo(len, h, d, K, tile = 1.87) {
  const g = new THREE.BoxGeometry(len, h, d),
    p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv,
    ou = K.r(0, 4),
    ov = K.r(0, 4);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i));
    let u, v;
    if (ax > 0.5)
      ((u = p.getZ(i)), (v = p.getY(i))); // đầu thanh
    else if (ay > 0.5) ((u = p.getX(i)), (v = p.getZ(i)));
    else ((u = p.getX(i)), (v = p.getY(i)));
    uv.setXY(i, u / tile + ou, v / tile + ov);
  }
  return g;
}
/** Hộp gỗ xẻ (w x h x d) với thớ gỗ chạy theo cạnh dài nhất */
export function timberBox(w, h, d, K, tile) {
  if (d >= w && d >= h) return timberGeo(d, h, w, K, tile).rotateY(Math.PI / 2);
  if (h >= w) return timberGeo(h, w, d, K, tile).rotateZ(Math.PI / 2);
  return timberGeo(w, h, d, K, tile);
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
    if (ax >= ay && ax >= az) ((u = p.getZ(i)), (v = p.getY(i)));
    else if (ay >= az) ((u = p.getX(i)), (v = p.getZ(i)));
    else ((u = p.getX(i)), (v = p.getY(i)));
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
/** Nạp các mesh của model theo tên node, giữ tọa độ cục bộ (không gộp, không dời gốc) */
export async function loadParts(id) {
  const g = await gltf.loadAsync(`${BASE}models/${id}.glb`),
    out = {};
  g.scene.traverse((o) => o.isMesh && (out[o.name] = toFloat(o.geometry.clone())));
  return out;
}
export async function loadModels(ids) {
  const out = {};
  await Promise.all(ids.map(async (id) => (out[id] = await loadModel(id))));
  return out;
}

/** Một bộ InstancedMesh cho model (mỗi vật liệu một mesh). `wind`: [amp, stiff] cho lá/cành */
export function instanced(model, list, { wind = null, tint = null, shadow = true, look = null } = {}) {
  const group = new THREE.Group(),
    meshes = [];
  for (const p of model.parts) {
    let mat = p.mat;
    if (wind && /leaves|branches/.test(p.name)) mat = windy(p.mat.clone(), wind[0], wind[1]);
    else if (wind) mat = windy(p.mat.clone(), wind[0] * 0.35, wind[1]);
    if (look) mat = matte(mat == p.mat ? p.mat.clone() : mat, look);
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
// cầu gỗ: từ bãi cát ra biển theo hướng -x
const BIG_AREA = landPt(95, 0);
export const PIER = { x0: 26, x1: -16, z: -12, w: 2.2, deck: 1.35, plat: 6 };

/** Dựng mọi thứ dùng model; trả về { group, colliders, stats } */
export function addProps(scene, M, level) {
  const group = new THREE.Group(),
    circles = [],
    segs = [],
    decks = [];
  const K = rngKit(mulberry32(911));
  const texSize = level == 'low' ? 512 : 1024;

  /* cầu gỗ cũ: ván xám bạc màu loang lổ, vài tấm mất / gãy / vênh, sàn hơi võng, cọc nghiêng / gãy, rêu hà quanh mực nước */
  {
    const P = PIER,
      len = P.x0 - P.x1,
      h = P.plat / 2,
      R = rngKit(mulberry32(77)),
      wood = WEATHERED,
      deckMat = matte(pbrMat('raw_plank_wall', texSize, 1, { vertexColors: true }), { ...wood, sat: 0.22 }),
      postMat = matte(pbrMat('raw_plank_wall', texSize, 1, { vertexColors: true }), { ...wood, sat: 0.25 });
    // gỗ xẻ sáng màu, khử bão hòa -> xám bạc dãi nắng
    deckMat.color.setRGB(1.0, 0.98, 0.95);
    postMat.color.setRGB(0.92, 0.9, 0.86);
    const planks = [],
      posts = [];
    const tone = () => {
      const t = R.r(0.62, 1.05),
        w = R.r(-0.05, 0.05);
      return [t * (1 + w), t, t * (1 - w * 1.4)];
    };
    const paint = (g, c) => {
      const n = g.attributes.position.count,
        a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set(c, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return g;
    };
    // độ võng: giữa hai hàng cọc (3m) võng nhẹ, cả cầu võng ở giữa
    const sag = (x) =>
      x < P.x1 + h ? 0 : -0.035 * Math.sin((Math.PI * (x - P.x1 - h)) / (P.x0 - P.x1 - h)) - 0.02 * Math.pow(Math.sin((Math.PI * (P.x0 - 0.5 - x)) / 3), 2);
    const box = (w, hh, d, x, y, z, rx = 0, rz = 0, c = tone()) => {
      const g = timberBox(w, hh, d, R).toNonIndexed();
      if (rx) g.rotateX(rx);
      if (rz) g.rotateZ(rz);
      planks.push(paint(g.translate(x, y, z), c));
    };
    // ván ngang (dọc theo x), khe không đều; bục cuối và 2m đầu cầu không mất tấm nào
    let gapPrev = false;
    for (let x = P.x1 - h; x < P.x0; x += 0.24 + R.r(0, 0.03)) {
      const wide = x < P.x1 + h,
        W = wide ? P.plat : P.w,
        cx = x + 0.105,
        y = P.deck - 0.03 + sag(cx),
        r = R.rng(),
        safe = wide || x > P.x0 - 2;
      if (!safe && !gapPrev && r < 0.07) {
        gapPrev = true; // mất hẳn
        continue;
      }
      gapPrev = false;
      if (!safe && r < 0.13) {
        // gãy: còn một đoạn ở một bên, đầu gãy chúc xuống
        const l = W * R.r(0.35, 0.6),
          s = R.rng() < 0.5 ? -1 : 1;
        box(0.21, 0.06, l, cx, y - 0.02, P.z + s * (W / 2 - l / 2), s * R.r(0.06, 0.14));
        continue;
      }
      // vênh nhẹ / lệch cao độ
      const tilt = r < 0.3 ? R.r(-0.05, 0.05) : 0;
      box(0.21, 0.06, W * R.r(0.97, 1), cx, y + (r < 0.3 ? R.r(-0.012, 0.018) : 0), P.z + R.r(-0.05, 0.05), R.r(-0.012, 0.012), tilt);
    }
    // dầm dọc
    for (const s of [-1, 1]) box(len + h, 0.16, 0.14, (P.x0 + P.x1 - h) / 2, P.deck - 0.15, P.z + s * (P.w / 2 - 0.1), 0, 0, [0.5, 0.48, 0.44]);
    // cọc: thân xám, vệt rêu / hà tối quanh mực nước (y≈0), phần ngâm nước sẫm
    PIER.posts = []; // vị trí cọc (tide.js bọc lớp hà / rêu vùng triều)
    const post = (x, z, top, lean = 0, la = 0) => {
      const bot = Math.min(hAt(x, z), -0.2) - 0.6,
        hh = top - bot,
        g = new THREE.CylinderGeometry(0.11, 0.13, hh, 8, Math.max(4, Math.round(hh / 0.2)));
      // thớ gỗ dọc cọc: u theo chiều cao, v quanh chu vi
      const uv = g.attributes.uv,
        o = R.r(0, 3);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * hh) / 1.87 + o, uv.getX(i) * 0.4);
      g.translate(0, hh / 2, 0);
      if (lean) g.rotateZ(lean).rotateY(la);
      g.translate(x, bot, z);
      PIER.posts.push({ x, z, bot, top, lean, la });
      const p = g.attributes.position,
        c = new Float32Array(p.count * 3),
        t = tone();
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i),
          n = R.r(0.75, 1.15),
          // 0 = gỗ khô, 1 = rêu tảo sẫm
          a = 1 - THREE.MathUtils.smoothstep(y, 0.25, 0.85 + 0.15 * Math.sin(p.getX(i) * 9 + p.getZ(i) * 7));
        c[i * 3] = THREE.MathUtils.lerp(t[0], 0.16 * n, a);
        c[i * 3 + 1] = THREE.MathUtils.lerp(t[1], 0.2 * n, a);
        c[i * 3 + 2] = THREE.MathUtils.lerp(t[2], 0.1 * n, a);
        // hà bám: chấm sáng trong dải -0.3..0.4
        if (y > -0.3 && y < 0.4 && R.rng() < 0.25) c.set([0.55, 0.53, 0.47], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      posts.push(g);
      circles.push({ x, z, r: 0.14 });
    };
    for (let x = P.x0 - 0.5; x > P.x1 + h; x -= 3)
      for (const s of [-1, 1]) {
        const r = R.rng(),
          top = P.deck + (r < 0.2 ? R.r(0.15, 0.5) : 0.95 + R.r(-0.08, 0.04));
        post(x, P.z + s * (P.w / 2 + 0.05), top, r > 0.75 ? R.r(0.06, 0.16) * s : 0, R.r(-0.4, 0.4));
      }
    for (const [a, b] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
      [-1, 0],
      [0, -1],
      [0, 1],
    ])
      post(P.x1 + a * h, P.z + b * h, P.deck + 0.95);
    // lan can quanh bục cuối (chừa lối vào phía +x); một thanh gãy rủ xuống, va chạm vẫn giữ nguyên cho an toàn
    const railSeg = (x0, z0, x1, z1, broken) => {
      const l = Math.hypot(x1 - x0, z1 - z0),
        yaw = -Math.atan2(z1 - z0, x1 - x0),
        mx = (x0 + x1) / 2,
        mz = (z0 + z1) / 2;
      if (!broken) {
        const g = timberBox(l, 0.08, 0.1, R).toNonIndexed().rotateZ(R.r(-0.01, 0.01)).rotateY(yaw);
        planks.push(paint(g.translate(mx, P.deck + 0.9 + R.r(-0.03, 0.01), mz), tone()));
      } else {
        // nửa còn lại gắn cọc, nửa gãy chống xuống sàn
        const a = timberBox(l * 0.45, 0.08, 0.1, R)
          .toNonIndexed()
          .translate(-l * 0.275, 0, 0)
          .rotateY(yaw);
        planks.push(paint(a.translate(mx, P.deck + 0.9, mz), tone()));
        const bl = l * 0.5,
          ang = Math.asin(Math.min(0.95, 0.8 / bl)),
          b = timberBox(bl, 0.08, 0.1, R)
            .toNonIndexed()
            .translate(bl / 2, 0, 0)
            .rotateZ(-ang)
            .rotateY(yaw);
        planks.push(paint(b.translate(mx - Math.cos(yaw) * 0.05 * l, P.deck + 0.88, mz + Math.sin(yaw) * 0.05 * l), tone()));
      }
      segs.push({ ax: x0, az: z0, bx: x1, bz: z1, r: 0.06, top: P.deck + 1 });
    };
    railSeg(P.x1 - h, P.z - h, P.x1 - h, P.z + h, false);
    railSeg(P.x1 - h, P.z - h, P.x1 + h, P.z - h, true);
    railSeg(P.x1 - h, P.z + h, P.x1 + h, P.z + h, false);
    railSeg(P.x1 + h, P.z - h, P.x1 + h, P.z - P.w / 2 - 0.1, false);
    railSeg(P.x1 + h, P.z + h, P.x1 + h, P.z + P.w / 2 + 0.1, false);
    // mặt sàn đi được (chỗ ván mất chỉ là khe < 0.5m, vẫn bước qua được)
    decks.push({
      x0: P.x1 + h,
      x1: P.x0 + 0.3,
      z0: P.z - P.w / 2,
      z1: P.z + P.w / 2,
      y: P.deck - 0.02,
      surf: 'wood',
    });
    decks.push({
      x0: P.x1 - h,
      x1: P.x1 + h,
      z0: P.z - h,
      z1: P.z + h,
      y: P.deck,
      surf: 'wood',
    });
    const { mergeGeometries } = THREE_BGU;
    const pm = new THREE.Mesh(mergeGeometries(planks), deckMat),
      po = new THREE.Mesh(mergeGeometries(posts), postMat);
    pm.castShadow = pm.receiveShadow = po.castShadow = po.receiveShadow = true;
    group.add(pm, po);
    addGrime(po);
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
    const barkM = matte(pbrMat('bark_brown_02', texSize, 1), {
      ...WEATHERED,
      sat: 0.2,
      k: 1.25,
    });
    barkM.normalScale.set(1.6, 1.6); // vân vỏ sâu hơn khi nhìn gần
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
    const { group: fallen } = instanced(
      T,
      [
        {
          x: fx,
          y: fy - 0.25,
          z: fz,
          rot: 0.25,
          tz: 0.06,
          sx: k,
          sy: k * 1.3,
          sz: k * 1.3,
        },
      ],
      { look: WEATHERED },
    );
    group.add(fallen);
    const dir = new THREE.Vector2(Math.cos(-0.25), Math.sin(-0.25));
    segs.push({
      ax: fx - dir.x * 3.2,
      az: fz - dir.y * 3.2,
      bx: fx + dir.x * 3.2,
      bz: fz + dir.y * 3.2,
      r: 0.5,
      top: fy + 0.9,
    });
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
      list.push({
        x,
        y: meshH(x, z) - B.size.y * k * 0.32,
        z,
        rot: K.r(0, 6.28),
        tx: K.r(-0.2, 0.2),
        tz: K.r(-0.2, 0.2),
        sx: k,
        sy: s,
        sz: k * K.r(0.8, 1.2),
      });
      circles.push({ x, z, r: 0.45 * Math.max(B.size.x, B.size.z) * k });
    });
    group.add(instanced(B, list, { look: MOSSY }).group);
  }

  /* rải rác: đá (sườn dốc, đất cao), gốc cây, khúc gỗ */
  const scatter = (model, n, test, scale, coll, seed, look, area = [150, 0, 190]) => {
    const R = rngKit(mulberry32(seed)),
      list = [];
    for (let i = 0; i < n * 40 && list.length < n; i++) {
      const x = area[0] + R.r(-area[2], area[2]),
        z = area[1] + R.r(-area[2], area[2]),
        h = hAt(x, z);
      if (!test(x, z, h) || isClear(x, z, 1.2) || noTree(x, z) || Math.hypot(x - 32, z - 6) < 10) continue;
      const s = R.r(scale[0], scale[1]);
      list.push({
        x,
        y: meshH(x, z) - model.size.y * s * 0.25,
        z,
        rot: R.r(0, 6.28),
        tx: R.r(-0.15, 0.15),
        tz: R.r(-0.15, 0.15),
        sx: s,
        sy: s * R.r(0.8, 1.1),
        sz: s,
      });
      if (coll)
        circles.push({
          x,
          z,
          r: 0.4 * Math.max(model.size.x, model.size.z) * s,
        });
    }
    if (list.length) group.add(instanced(model, list, { look }).group);
    return list.length;
  };
  const n = level == 'low' ? 0.5 : level == 'high' ? 1.4 : 1;
  const stats = {
    rocks: scatter(M.rock_07, Math.round(40 * n), (x, z, h) => h > 3 && (slope(x, z, h) > 0.9 || h > 28), [6, 14], true, 21, MOSSY),
    boulders: scatter(M.namaqualand_boulder_02, Math.round(10 * n), (x, z, h) => h > 2.5 && h < 45, [0.4, 0.9], true, 22, MOSSY),
    stumps:
      scatter(M.tree_stump_01, Math.round(8 * n), (x, z, h) => h > 4 && h < 40, [0.8, 1.2], true, 23, WEATHERED) +
      scatter(M.tree_stump_02, Math.round(6 * n), (x, z, h) => h > 4 && h < 40, [0.8, 1.2], true, 24, WEATHERED),
    logs: scatter(M.dead_tree_trunk, Math.round(8 * n), (x, z, h) => h > 3 && h < 40 && slope(x, z, h) < 0.7, [1.2, 2], false, 25, WEATHERED),
    // Đảo núi lớn quanh bãi đáp
    bigIsle:
      scatter(M.rock_07, Math.round(24 * n), (x, z, h) => h > 3 && (slope(x, z, h) > 0.9 || h > 30), [6, 14], true, 31, MOSSY, [...BIG_AREA, 210]) +
      scatter(M.namaqualand_boulder_02, Math.round(10 * n), (x, z, h) => h > 2.5 && h < 60, [0.4, 0.9], true, 32, MOSSY, [...BIG_AREA, 210]) +
      scatter(M.tree_stump_01, Math.round(5 * n), (x, z, h) => h > 4 && h < 50, [0.8, 1.2], true, 33, WEATHERED, [...BIG_AREA, 180]) +
      scatter(M.dead_tree_trunk, Math.round(5 * n), (x, z, h) => h > 3 && h < 50 && slope(x, z, h) < 0.7, [1.2, 2], false, 34, WEATHERED, [...BIG_AREA, 180]),
  };
  // khúc gỗ trang trí quanh chòi (phía nam/bắc, ngoài lối vào)
  {
    const L = M.dead_tree_trunk,
      list = [];
    for (const [dx, dz, rot] of [
      [2, -6.2, 0.3],
      [-1.5, 6.4, 2.8],
      [4.5, 6.8, 1.9],
    ]) {
      const x = SUMMIT.x + dx,
        z = SUMMIT.z + dz;
      const k = 1.7;
      list.push({
        x,
        y: meshH(x, z) - 0.05,
        z,
        rot,
        sx: k,
        sy: k * 1.2,
        sz: k * 1.2,
      });
      const c = Math.cos(-rot),
        s = Math.sin(-rot),
        hl = (L.size.x * k) / 2;
      segs.push({
        ax: x - c * hl,
        az: z - s * hl,
        bx: x + c * hl,
        bz: z + s * hl,
        r: 0.25,
        top: meshH(x, z) + 0.5,
      });
    }
    group.add(instanced(L, list, { look: WEATHERED }).group);
  }

  scene.add(group);
  return { group, colliders: { circles, segs, decks }, stats };
}
