/* Model CC0 (Poly Haven, đã tối ưu bằng scripts/optimize-assets.mjs) + vật trang trí dựng bằng code:
 * cầu gỗ ra biển, cây gãy cạnh chòi, tảng đá trên đỉnh, đá / gốc cây / khúc gỗ rải rác.
 * Trả về danh sách va chạm cho chế độ đi bộ. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { mulberry32, rngKit } from './rng.js';
import { SUMMIT, isClear, landPt, noTree, pathDist } from './route.js';
import { PLAT, hAt, meshH, slope } from './terrain.js';
import { PIER } from './piersite.js';
import { windy } from './util.js';
import { seaHeight } from './water.js';
import * as THREE_BGU from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addGrime } from './groundgrime.js';
import { discSeal, hullSeal } from './boatseal.js';
import { loadTex, syncTex } from './texload.js';

const BASE = (import.meta.env ? import.meta.env.BASE_URL : '/') + 'assets/'; // node (script) không có import.meta.env
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _e = new THREE.Euler(),
  _c = new THREE.Color();

/* ---- texture PBR (KTX2 / WebP 1024 / 512, texload.js) ---- */
const TEX = {};
/* ảnh dùng chung theo URL: cùng ảnh khác repeat -> bản sao Texture chung Source (GPU chỉ nạp một lần, không tốn thêm bộ nhớ) */
const SRC = {};
function loadShared(url) {
  let e = SRC[url];
  if (!e) {
    e = SRC[url] = { users: [], loaded: false };
    e.base = loadTex(url, () => {
      e.loaded = true;
      for (const u of e.users) {
        syncTex(u, e.base);
        u.needsUpdate = true;
      }
    });
    return e.base;
  }
  const t = e.base.clone();
  if (e.loaded) t.needsUpdate = true;
  else e.users.push(t);
  return t;
}
/** ảnh chỉ có bản 512 trong repo: xin 1024 vẫn trả 512 (tránh 404 -> texture trống) */
const MAX_SIZE = { rusty_metal_02: 512, roof_slates_02: 512 };
export function pbr(id, size, repeat = 1) {
  size = Math.min(size, MAX_SIZE[id] || size);
  const k = id + size + repeat;
  if (TEX[k]) return TEX[k];
  const load = (kind, srgb) => {
    const t = loadShared(`${BASE}textures/${id}_${kind}_${size}.webp`);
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
  mat.metalness = 0;
  mat.metalnessMap = null;
  mat.roughness = 1;
  mat.envMapIntensity = env;
  mat.color.multiplyScalar(k);
  // hằng số là uniform riêng từng vật liệu: mọi vật liệu matte dùng chung MỘT chương trình shader (khoá cố định)
  const U = { mtSat: { value: sat }, mtMoss: { value: moss }, mtRough: { value: rough }, mtTint: { value: new THREE.Vector3(...tint) } };
  mat.userData.matte = U;
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = 'uniform float mtSat,mtMoss,mtRough;uniform vec3 mtTint;\n' + sh.fragmentShader
      // khử màu riêng ảnh texture rồi mới nhân màu vật liệu (để màu nhuộm như đỏ / vàng nâu không bị mất)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
#ifdef USE_MAP
{float l=dot(sampledDiffuseColor.rgb,vec3(.299,.587,.114));diffuseColor.rgb=diffuse*mix(vec3(l)*mtTint,sampledDiffuseColor.rgb,mtSat);}
#else
{float l=dot(diffuseColor.rgb,vec3(.299,.587,.114));diffuseColor.rgb=mix(vec3(l)*mtTint,diffuseColor.rgb,mtSat);}
#endif`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
roughnessFactor=max(roughnessFactor,mtRough);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{vec3 wn=inverseTransformDirection(normal,viewMatrix);float m=smoothstep(.35,.85,wn.y)*mtMoss;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.06,.025)+diffuseColor.rgb*vec3(.35,.45,.25),m);}`,
      );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + '|matte2';
  mat.needsUpdate = true;
  return mat;
}
/** Nhám tối thiểu + khử màu theo màu vật liệu (kim loại sơn, gỗ, bê tông của cáp treo / tháp canh / Vọng Hải…).
 * rmin, ds là uniform riêng từng vật liệu -> mọi vật liệu dùng chung một chương trình shader. */
export function roughDesat(m, rmin, ds) {
  const U = { rdMin: { value: rmin }, rdDs: { value: ds } };
  m.userData.roughDesat = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader =
      'uniform float rdMin,rdDs;\n' +
      sh.fragmentShader
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=max(roughnessFactor,rdMin);')
        .replace('#include <map_fragment>', '#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l)*diffuse,rdDs);}');
  };
  m.customProgramCacheKey = () => 'rdMat1';
  return m;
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
/* ---------- Kính của model ----------
 * Vài glb khai transmission = 1: three vẽ lại TOÀN BỘ vật đục của cảnh vào một texture riêng (~19 ms/khung) rồi kính mới lấy nền từ đó.
 * Ở đây không dùng transmission:
 *  - Lantern_01_brass là đồng thau đục (lỗi xuất file): bỏ transmission là đúng vật liệu gốc.
 *  - bóng đèn: bulbGlass() trộn với nền đã vẽ (kính mỏng, độ khúc xạ quá nhỏ để thấy). */
/** Chỉ giữ vỏ ngoài của lưới (mảng tam giác liền nhau có bán kính quanh trục y lớn nhất): bỏ mặt trong trùng lên */
function outerShell(geo) {
  const P = geo.attributes.position,
    I = geo.index ? geo.index.array : Uint32Array.from({ length: P.count }, (_, i) => i),
    at = new Map(),
    up = [];
  for (let i = 0; i < P.count; i++) {
    const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => v.toFixed(5)).join();
    if (!at.has(k)) at.set(k, i);
    up[i] = at.get(k);
  }
  const root = (a) => {
    while (up[a] !== a) a = up[a] = up[up[a]];
    return a;
  };
  for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) up[root(I[t + k])] = root(I[t]);
  const shells = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const r = root(I[t]);
    if (!shells.has(r)) shells.set(r, { r: 0, idx: [] });
    const s = shells.get(r);
    for (let k = 0; k < 3; k++) {
      s.idx.push(I[t + k]);
      s.r = Math.max(s.r, Math.hypot(P.getX(I[t + k]), P.getZ(I[t + k])));
    }
  }
  const out = geo.clone();
  out.setIndex([...shells.values()].sort((a, b) => b.r - a.r)[0].idx);
  return out;
}
/** Kính bóng đèn từ một phần của model lightbulb_01: { geo, mat } mới, một lượt vẽ, nền thấy xuyên qua.
 * Mặt trước: phản chiếu + phát sáng, che bớt nền; mặt sau: chỉ góp phản chiếu yếu. */
export function bulbGlass(part) {
  const mat = part.mat.clone();
  mat.color.setRGB(0, 0, 0); // không có phần khuếch tán: kính trong
  mat.side = THREE.DoubleSide;
  mat.forceSinglePass = mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = THREE.OneMinusSrcAlphaFactor;
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif(!gl_FrontFacing)totalEmissiveRadiance*=0.;')
      .replace('#include <opaque_fragment>', 'gl_FragColor=gl_FrontFacing?vec4(outgoingLight*diffuseColor.a,diffuseColor.a*.6):vec4(outgoingLight*diffuseColor.a*.15,0.);');
  };
  mat.customProgramCacheKey = () => 'bulbGlass';
  return { geo: outerShell(part.geo), mat };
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
    if (mat.transmission) mat.transmission = 0; // xem "Kính của model"
    if (mat.transparent && mat.side == THREE.DoubleSide) mat.forceSinglePass = true;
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
// cầu gỗ: từ bãi cát ra biển theo hướng -x (vị trí + san bãi đầu bờ: piersite.js)
const BIG_AREA = landPt(95, 0);
export { PIER };

/** Dựng mọi thứ dùng model; trả về { group, colliders, stats } */
export function addProps(scene, M, level) {
  const group = new THREE.Group(),
    circles = [],
    segs = [],
    decks = [];
  const K = rngKit(mulberry32(911));
  const texSize = level == 'low' ? 512 : 1024;

  /* cầu tàu gỗ cũ: ván xám bạc loang lổ, vài tấm mất / gãy / vênh, sàn hơi võng; vì cọc đôi đều đặn có xà mũ + giằng chéo,
   * bục cuối có lưới cọc 3x3 + dầm gánh dưới toàn bộ ván; đầu bờ gối lên cũi gỗ vùi trong cát (bãi san bằng ngang cầu, piersite.js).
   * Cọc: đầu sứt mẻ, rêu tảo + hà ở mực nước. Lan can dây thừng (Rope 001) võng nhẹ nối đầu cọc, quấn dây đầu cọc,
   * dây buộc ván vào dầm, cuộn thừng trên sàn, cọc neo + ca nô gỗ và thuyền thúng buộc dây dập dềnh cạnh bục. */
  {
    const { mergeGeometries } = THREE_BGU;
    const P = PIER,
      h = P.plat / 2,
      R = rngKit(mulberry32(77)),
      wood = WEATHERED,
      low = level == 'low',
      deckMat = matte(pbrMat('raw_plank_wall', texSize, 1, { vertexColors: true }), { ...wood, sat: 0.22 }),
      postMat = matte(pbrMat('raw_plank_wall', texSize, 1, { vertexColors: true }), { ...wood, sat: 0.25 }),
      ropeMat = matte(pbrMat('rope001', texSize, 1), { sat: 0.55, k: 0.9, moss: 0, rough: 0.95, env: 0.2 });
    // gỗ xẻ sáng màu, khử bão hòa -> xám bạc dãi nắng; thừng gai ngả xám
    deckMat.color.setRGB(1.0, 0.98, 0.95);
    postMat.color.setRGB(0.92, 0.9, 0.86);
    ropeMat.color.setRGB(0.9, 0.82, 0.68);
    const planks = [],
      posts = [],
      ropes = [];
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
    const box = (w, hh, d, x, y, z, rx = 0, rz = 0, c = tone()) => {
      const g = timberBox(w, hh, d, R).toNonIndexed();
      if (rx) g.rotateX(rx);
      if (rz) g.rotateZ(rz);
      planks.push(paint(g.translate(x, y, z), c));
    };
    /* đầu bờ: chỗ mặt cát trên trục cầu lên tới mặt sàn; ván kéo thêm 0.35m vùi vào cát */
    const xs = P.x1 + h; // mép bục cuối
    let xl = xs;
    while (xl < P.x0 + 6 && hAt(xl, P.z) < P.deck - 0.04) xl += 0.05;
    const xe = xl + 0.35;
    // vì cọc: vì đầu ngay trước cũi gỗ, vì cuối ở mép bục, giữa cách đều ~3m
    const xb0 = xl - 1.1,
      nb = Math.max(2, Math.round((xb0 - xs) / 3)),
      step = (xb0 - xs) / nb,
      bentX = [];
    for (let i = 0; i <= nb; i++) bentX.push(xb0 - i * step);
    // độ võng: giữa hai vì võng nhẹ, cả cầu võng ở giữa; bục + đoạn trên cũi không võng
    const sag = (x) => (x < xs || x > xb0 ? 0 : -0.035 * Math.sin((Math.PI * (x - xs)) / (xb0 - xs)) - 0.02 * Math.pow(Math.sin((Math.PI * (xb0 - x)) / step), 2));
    // ván ngang (dọc theo x), khe không đều; bục cuối và 2.5m đầu bờ không mất tấm nào
    let gapPrev = false;
    for (let x = P.x1 - h; x < xe; x += 0.24 + R.r(0, 0.03)) {
      const wide = x < xs,
        W = wide ? P.plat : P.w,
        cx = x + 0.105,
        y = P.deck - 0.03 + sag(cx),
        r = R.rng(),
        safe = wide || x > xe - 2.5;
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
    const DARK = [0.5, 0.48, 0.44];
    // dầm dọc (3 thanh) từ mép bục tới cũi gỗ đầu bờ
    for (const s of [-1, 0, 1]) box(xe - 0.2 - (xs - 0.1), 0.16, 0.14, (xe - 0.2 + xs - 0.1) / 2, P.deck - 0.15, P.z + s * (P.w / 2 - 0.1), 0, 0, DARK);
    // bục: dầm gánh dọc x mỗi ~1m dưới toàn bộ ván + xà mũ ngang trên 3 hàng cọc
    for (let k = -3; k <= 3; k++) box(P.plat - 0.1, 0.16, 0.14, P.x1, P.deck - 0.15, P.z + k * 0.97, 0, 0, DARK);
    for (const xc of [P.x1 - h, P.x1, P.x1 + h]) box(0.2, 0.2, P.plat + 0.3, xc, P.deck - 0.33, P.z, 0, 0, tone());
    // cũi gỗ đầu bờ: các lớp xà vuông chồng so le, vùi trong cát, mặt trên đỡ dầm dọc
    {
      const c0 = xl - 0.85,
        c1 = xl + 0.3,
        top = P.deck - 0.23;
      let lowG = top;
      for (let x = c0; x <= c1; x += 0.25) for (const o of [-1.2, 0, 1.2]) lowG = Math.min(lowG, hAt(x, P.z + o));
      for (let y = top - 0.085, k = 0; y > lowG - 0.45; y -= 0.17, k++) {
        if (k % 2 == 0) for (const s of [-1, 1]) box(c1 - c0, 0.17, 0.17, (c0 + c1) / 2, y, P.z + s * (P.w / 2 - 0.05), 0, 0, tone());
        else for (const xc of [c0 + 0.1, c1 - 0.1]) box(0.17, 0.17, P.w + 0.25, xc, y, P.z, 0, 0, tone());
      }
    }
    PIER.posts = []; // vị trí cọc (tide.js bọc lớp hà / rêu vùng triều)
    /* cọc: thân xám, đầu sứt mẻ (mặt trên lồi lõm, một góc vỡ), rêu tảo sẫm + hà quanh mực nước (y≈0) */
    const post = (x, z, top, r = 0.12) => {
      const bot = Math.min(hAt(x, z), -0.2) - 0.6,
        hh = top - bot;
      let g = new THREE.CylinderGeometry(r, r + 0.02, hh, 9, Math.max(4, Math.round(hh / 0.2)));
      const pa = g.attributes.position,
        a0 = R.r(0, 6.283),
        da = R.r(0.9, 1.8),
        dep = R.r(0.04, 0.1),
        f1 = R.i(2, 4),
        ph = R.r(0, 6.283);
      for (let i = 0; i < pa.count; i++) {
        if (pa.getY(i) < hh / 2 - 0.001) continue;
        const ang = Math.atan2(pa.getX(i), pa.getZ(i)),
          rr = Math.hypot(pa.getX(i), pa.getZ(i)),
          d = (((ang - a0) % 6.283) + 6.283) % 6.283,
          chip = d < da ? Math.sin((Math.PI * d) / da) : 0;
        pa.setY(i, pa.getY(i) - (0.012 * (1 + Math.sin(ang * f1 + ph)) + dep * chip) * (0.4 + (0.6 * rr) / r));
      }
      // thớ gỗ dọc cọc: u theo chiều cao, v quanh chu vi
      const uv = g.attributes.uv,
        o = R.r(0, 3);
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * hh) / 1.87 + o, uv.getX(i) * 0.4);
      g = g.toNonIndexed();
      g.translate(x, bot + hh / 2, z);
      PIER.posts.push({ x, z, bot, top, lean: 0, la: 0 });
      const p = g.attributes.position,
        c = new Float32Array(p.count * 3),
        t = tone();
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i),
          n = R.r(0.75, 1.15),
          // 0 = gỗ khô, 1 = rêu tảo sẫm
          a = 1 - THREE.MathUtils.smoothstep(y, 0.25, 0.85 + 0.15 * Math.sin(p.getX(i) * 9 + p.getZ(i) * 7));
        c[i * 3] = THREE.MathUtils.lerp(t[0], 0.15 * n, a);
        c[i * 3 + 1] = THREE.MathUtils.lerp(t[1], 0.21 * n, a);
        c[i * 3 + 2] = THREE.MathUtils.lerp(t[2], 0.1 * n, a);
        if (y > -0.3 && y < 0.4 && R.rng() < 0.2) c.set([0.55, 0.53, 0.47], i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      posts.push(g);
      // hà bám: vỏ nhỏ dẹt quanh thân trong dải -0.25..0.35
      for (let k = 0, nk = low ? 5 : 16; k < nk; k++) {
        const ang = R.r(0, 6.283),
          s = R.r(0.012, 0.028),
          b = new THREE.IcosahedronGeometry(1, 0);
        b.scale(s, s * 0.8, s * 0.5).rotateY(ang);
        b.translate(x + Math.sin(ang) * (r + 0.015), R.r(-0.25, 0.35), z + Math.cos(ang) * (r + 0.015));
        const q = R.r(0.8, 1.1);
        posts.push(paint(b, [0.62 * q, 0.6 * q, 0.54 * q]));
      }
      circles.push({ x, z, r: r + 0.02 });
      return { x, z, top, r };
    };
    /* dây thừng: ống theo đường cong, UV theo mét (u dọc sợi) */
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const rope = (pts, rad = 0.02, closed = false) => {
      const cv = new THREE.CatmullRomCurve3(pts, closed),
        len = cv.getLength(),
        g = new THREE.TubeGeometry(cv, Math.max(4, Math.ceil(len / 0.06)), rad, 5, closed),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / (rad * 16), uv.getY(i) / 6);
      ropes.push(g);
    };
    const hang = (a, b, sagH, n = 10) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        pts.push(V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sagH * 4 * t * (1 - t), a.z + (b.z - a.z) * t));
      }
      rope(pts);
    };
    // dây quấn đầu cọc (3 vòng)
    const wrap = (q, turns = 3) => {
      const pts = [],
        rad = q.r + 0.03,
        n = turns * 12;
      for (let i = 0; i <= n; i++) {
        const a = (i / 12) * Math.PI * 2;
        pts.push(V(q.x + Math.sin(a) * rad, q.top - 0.07 - (i / n) * 0.045 * turns, q.z + Math.cos(a) * rad));
      }
      rope(pts, 0.019);
    };
    // vì cọc đôi dọc cầu: cọc cũng là cột lan can; vì đầu bờ cọc to; xà mũ dưới dầm dọc; giằng chéo ở chỗ nước sâu
    const side = { [-1]: [], [1]: [] };
    bentX.forEach((x, i) => {
      for (const s of [-1, 1]) side[s].push(post(x, P.z + s * (P.w / 2 + 0.05), P.deck + 0.95 + R.r(-0.03, 0.02), i == 0 ? 0.16 : 0.12));
      box(0.2, 0.2, P.w + 0.55, x, P.deck - 0.33, P.z, 0, 0, tone());
      const g = Math.min(hAt(x, P.z - 1.2), hAt(x, P.z + 1.2));
      if (g < -0.6 && i < nb) {
        const yT = P.deck - 0.45,
          yB = Math.max(g + 0.15, -1.3),
          s = i % 2 ? 1 : -1,
          dz = P.w + 0.1,
          len = Math.hypot(dz, yT - yB);
        box(0.08, 0.12, len, x + 0.15, (yT + yB) / 2, P.z, s * Math.atan2(yT - yB, dz));
      }
    });
    // bục cuối: lưới cọc 3x3 (giữa chỉ đỡ sàn), cọc viền là cột lan can
    const plat = {};
    for (const a of [-1, 0, 1])
      for (const b of [-1, 0, 1]) {
        if (a == 0 && b == 0) post(P.x1, P.z, P.deck - 0.2);
        else plat[a + ',' + b] = post(P.x1 + a * h, P.z + b * h, P.deck + 0.95 + R.r(-0.03, 0.02));
      }
    // lan can dây: đầu bờ để trống lối lên; quanh bục kín ba mặt + hai đoạn ngắn mép bục
    const railRope = (A, B) => {
      wrap(A);
      hang(V(A.x, A.top - 0.1, A.z), V(B.x, B.top - 0.1, B.z), 0.05 + 0.025 * Math.hypot(B.x - A.x, B.z - A.z));
      segs.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, r: 0.08, top: P.deck + 1 });
    };
    for (const s of [-1, 1]) {
      const L = side[s];
      for (let i = 0; i + 1 < L.length; i++) railRope(L[i], L[i + 1]);
      railRope(L[L.length - 1], plat[1 + ',' + s]);
      railRope(plat[1 + ',' + s], plat[0 + ',' + s]);
      railRope(plat[0 + ',' + s], plat[-1 + ',' + s]);
      railRope(plat[-1 + ',' + s], plat[-1 + ',0']);
    }
    wrap(plat['-1,0']);
    // dây buộc ván vào dầm dọc ở vài chỗ (2 vòng quanh ván + dầm)
    for (const x of bentX.slice(1, -1)) {
      for (const s of [-1, 1]) {
        if (R.rng() < 0.45) continue;
        const xc = x - step * R.r(0.3, 0.7),
          zs = P.z + s * (P.w / 2 - 0.1),
          yc = P.deck - 0.1 + sag(xc),
          pts = [];
        for (let i = 0; i <= 24; i++) {
          const a = (i / 12) * Math.PI * 2;
          pts.push(V(xc + i * 0.002, yc + 0.1 * Math.sin(a), zs + 0.11 * Math.cos(a)));
        }
        rope(pts, 0.012);
      }
    }
    // cuộn thừng trên sàn bục: hai lớp xoắn ốc + đầu dây buông
    {
      const cx = P.x1 + 1.6,
        cz = P.z - 1.9,
        pts = [];
      for (let i = 0; i <= 48; i++) {
        const a = (i / 12) * Math.PI * 2,
          r = 0.09 + (i / 48) * 0.22;
        pts.push(V(cx + Math.cos(a) * r, P.deck + 0.02, cz + Math.sin(a) * r));
      }
      for (let i = 1; i <= 36; i++) {
        const a = ((48 + i) / 12) * Math.PI * 2,
          r = 0.31 - (i / 36) * 0.16;
        pts.push(V(cx + Math.cos(a) * r, P.deck + 0.058, cz + Math.sin(a) * r));
      }
      const e = pts[pts.length - 1];
      pts.push(V(e.x + 0.15, P.deck + 0.05, e.z + 0.25), V(e.x + 0.35, P.deck + 0.02, e.z + 0.55), V(e.x + 0.7, P.deck + 0.02, e.z + 0.7));
      rope(pts, 0.02);
    }
    /* cọc neo đứng riêng ngoài nước + thuyền buộc dây */
    const moorA = post(P.x1 + h + 1.3, P.z - h - 1.5, 1.05),
      moorB = post(P.x1 - h - 1.4, P.z + 1.1, 1.15);
    wrap(moorA, 4);
    wrap(moorB, 4);
    const boats = new THREE.Group();
    const boatMat = matte(pbrMat('raw_plank_wall', texSize, 1, { vertexColors: true, side: THREE.DoubleSide }), { ...wood, sat: 0.4 });
    boatMat.color.setRGB(0.98, 0.9, 0.78);
    // ca nô gỗ: thân vỏ ván chạy dọc, mũi lái nhọn, mạn cong lên ở hai đầu; viền mạn + 2 ván ngồi
    const canoe = (() => {
      const L = 3.4,
        NU = 30,
        NT = 14,
        pos = [],
        uvs = [],
        col = [],
        idx = [],
        strake = Array.from({ length: NT }, () => R.r(0.72, 1.0));
      const bw = (u) => 0.5 * Math.pow(Math.max(0, 1 - u * u), 0.55),
        sh = (u) => 0.1 * u * u;
      for (let i = 0; i <= NU; i++) {
        const u = -1 + (2 * i) / NU,
          b = bw(u),
          d = 0.36 * (1 - 0.3 * u * u);
        let arc = 0,
          pz = 0,
          py = 0;
        for (let j = 0; j <= NT; j++) {
          const th = -Math.PI / 2 + (Math.PI * j) / NT,
            Z = b * Math.sin(th),
            Y = sh(u) - d * Math.pow(Math.cos(th), 0.6);
          if (j) arc += Math.hypot(Z - pz, Y - py);
          pz = Z;
          py = Y;
          pos.push((u * L) / 2, Y, Z);
          uvs.push((u * L) / 2 / 1.87, arc / 1.87);
          const k = strake[Math.min(NT - 1, Math.floor(j))] * (j % 2 ? 1 : 0.9);
          col.push(k, k * 0.97, k * 0.92);
        }
      }
      for (let i = 0; i < NU; i++)
        for (let j = 0; j < NT; j++) {
          const a = i * (NT + 1) + j,
            b = a + NT + 1;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      const hull = new THREE.BufferGeometry();
      hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      hull.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      hull.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      hull.setIndex(idx);
      hull.computeVertexNormals();
      const parts = [hull];
      // viền mạn: một vòng kín quanh miệng thuyền
      const rim = [];
      for (let i = 0; i < 24; i++) {
        const u = -0.98 + (1.96 * i) / 23;
        rim.push(V((u * L) / 2, sh(u) + 0.015, bw(u) + 0.01));
      }
      for (let i = 23; i >= 0; i--) {
        const u = -0.98 + (1.96 * i) / 23;
        rim.push(V((u * L) / 2, sh(u) + 0.015, -bw(u) - 0.01));
      }
      const rg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 96, 0.028, 5, true);
      parts.push(paint(rg, [0.7, 0.66, 0.6]));
      for (const u of [-0.35, 0.3]) {
        const g = timberBox(0.24, 0.035, bw(u) * 2 - 0.03, R);
        g.translate((u * L) / 2, sh(u) - 0.1, 0);
        parts.push(paint(g, tone()));
      }
      const m = new THREE.Mesh(mergeGeometries(parts), boatMat);
      m.castShadow = m.receiveShadow = true;
      const grp = new THREE.Group();
      grp.add(m);
      // bịt lòng ca nô dưới băng ngồi (mặt biển ở y cục bộ ~ -0.33): không thấy nước trong lòng khi sóng / nghiêng
      {
        const ys = -0.15,
          sec = [];
        for (let i = 0; i <= 40; i++) {
          const u = -1 + (2 * i) / 40,
            d = 0.36 * (1 - 0.3 * u * u),
            c = Math.pow(Math.max(0, sh(u) - ys) / d, 1 / 0.6);
          if (c < 1) sec.push([(u * L) / 2, bw(u) * Math.sqrt(1 - c * c) * 0.985]);
        }
        grp.add(hullSeal(sec, ys));
      }
      grp.position.set(P.x1 + 0.2, 0.34, P.z - h - 1.0);
      grp.rotation.order = 'YXZ';
      grp.rotation.y = R.r(-0.08, 0.08);
      for (const dx of [-1.1, 0, 1.1]) circles.push({ x: grp.position.x + dx, z: grp.position.z, r: 0.5 });
      return grp;
    })();
    // thuyền thúng: nong tre đan quét dầu rái (tự vẽ), vành tre
    const thung = (() => {
      const cv = document.createElement('canvas');
      cv.width = cv.height = 256;
      const c = cv.getContext('2d');
      c.fillStyle = '#1e1610';
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 8; j++) {
          const hz = (i + j) % 2 == 0,
            x = i * 32,
            y = j * 32,
            gr = hz ? c.createLinearGradient(x, y, x, y + 32) : c.createLinearGradient(x, y, x + 32, y),
            b = 70 + Math.random() * 25;
          gr.addColorStop(0, `rgb(${b * 0.5},${b * 0.38},${b * 0.26})`);
          gr.addColorStop(0.5, `rgb(${b},${b * 0.78},${b * 0.52})`);
          gr.addColorStop(1, `rgb(${b * 0.45},${b * 0.34},${b * 0.24})`);
          c.fillStyle = gr;
          for (let k = 0; k < 2; k++) (hz ? c.fillRect(x + 1, y + 1 + k * 15, 30, 14) : c.fillRect(x + 1 + k * 15, y + 1, 14, 30));
        }
      const tx = new THREE.CanvasTexture(cv);
      tx.colorSpace = THREE.SRGBColorSpace;
      tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
      tx.anisotropy = 8;
      const prof = [
        [0.001, -0.4],
        [0.35, -0.39],
        [0.62, -0.34],
        [0.82, -0.24],
        [0.93, -0.1],
        [0.96, 0.02],
      ].map(([r, y]) => new THREE.Vector2(r, y));
      const g = new THREE.LatheGeometry(prof, 32),
        uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 14, uv.getY(i) * 3.5);
      const bowl = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tx, roughness: 0.72, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.4 }));
      const rim = new THREE.Mesh(paint(new THREE.TorusGeometry(0.97, 0.04, 6, 40).rotateX(Math.PI / 2).translate(0, 0.02, 0), [0.62, 0.55, 0.42]), postMat);
      bowl.castShadow = bowl.receiveShadow = rim.castShadow = true;
      const grp = new THREE.Group();
      grp.add(bowl, rim, discSeal(0.79, -0.25)); // bịt lòng thúng trên mặt nước (mặt biển ~ -0.37)
      grp.position.set(P.x1 - 0.7, 0.39, P.z + h + 1.3);
      grp.rotation.order = 'YXZ';
      circles.push({ x: grp.position.x, z: grp.position.z, r: 1.0 });
      return grp;
    })();
    boats.add(canoe, thung);
    // dây buộc thuyền: dây từ cọc chùng xuống nước sát mũi / lái thuyền (thuyền nhấp nhô theo sóng nên dây chìm một đoạn);
    // trên thuyền có đoạn dây buộc khuyên mũi / vành rủ xuống nước
    {
      const cp = canoe.position,
        tp = thung.position,
        q1 = plat['-1,-1'],
        q2 = plat['0,1'];
      hang(V(q1.x, q1.top - 0.3, q1.z - 0.1), V(cp.x - 1.75, -0.45, cp.z + 0.1), 0.25);
      hang(V(moorA.x, moorA.top - 0.15, moorA.z), V(cp.x + 1.75, -0.45, cp.z - 0.05), 0.2);
      hang(V(q2.x, q2.top - 0.3, q2.z + 0.1), V(tp.x + 0.3, -0.45, tp.z - 1.05), 0.2);
      hang(V(moorB.x, moorB.top - 0.15, moorB.z), V(tp.x - 0.7, -0.45, tp.z - 0.85), 0.3);
      const own = (grp, pts) => {
        const cv = new THREE.CatmullRomCurve3(pts),
          len = cv.getLength(),
          g = new THREE.TubeGeometry(cv, 24, 0.02, 5, false),
          uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * len) / 0.32, uv.getY(i) / 6);
        const m = new THREE.Mesh(g, ropeMat);
        m.castShadow = true;
        grp.add(m);
      };
      own(canoe, [V(-1.64, 0.12, 0), V(-1.78, 0.0, 0.03), V(-1.85, -0.35, 0.06), V(-1.9, -0.8, 0.1)]);
      own(canoe, [V(1.64, 0.12, 0), V(1.78, 0.0, -0.03), V(1.85, -0.35, -0.04), V(1.9, -0.8, -0.05)]);
      own(thung, [V(0.3, 0.06, -0.96), V(0.3, -0.05, -1.03), V(0.3, -0.4, -1.06), V(0.3, -0.85, -1.08)]);
    }
    // dập dềnh theo đúng mặt sóng (seaHeight: cùng sóng Gerstner với shader nước): nhô lên hạ xuống, chúi mũi + nghiêng mạn
    // theo độ dốc mặt nước dưới thân; cập nhật ngay trước khi vẽ (không cần vòng lặp ngoài)
    for (const [grp, hl, hw, fb] of [
      [canoe, 1.4, 0.45, 0.33],
      [thung, 0.8, 0.8, 0.37],
    ]) {
      const { x, z } = grp.position,
        ry = grp.rotation.y,
        cs = Math.cos(ry),
        sn = Math.sin(ry);
      let last = -1;
      moving(grp);
      grp.children[0].onBeforeRender = () => {
        const now = performance.now();
        if (now == last) return;
        last = now;
        // trục dọc thân (x cục bộ) và ngang (z cục bộ) sau khi xoay ry quanh trục đứng
        const fx = cs * hl,
          fz = -sn * hl,
          sx = sn * hw,
          sz = cs * hw;
        const yc = seaHeight(x, z),
          yF = seaHeight(x + fx, z + fz),
          yB = seaHeight(x - fx, z - fz),
          yL = seaHeight(x + sx, z + sz),
          yR = seaHeight(x - sx, z - sz);
        grp.position.y = (yc * 2 + yF + yB + yL + yR) / 6 + fb;
        grp.rotation.z = Math.atan2(yF - yB, 2 * hl) * 0.8;
        grp.rotation.x = -Math.atan2(yL - yR, 2 * hw) * 0.8;
      };
    }
    group.add(boats);
    // mặt sàn đi được (chỗ ván mất chỉ là khe < 0.5m, vẫn bước qua được)
    decks.push({
      x0: xs,
      x1: xl + 0.1,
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
    const pm = new THREE.Mesh(mergeGeometries(planks), deckMat),
      po = new THREE.Mesh(mergeGeometries(posts), postMat),
      rm = new THREE.Mesh(mergeGeometries(ropes), ropeMat);
    pm.castShadow = pm.receiveShadow = po.castShadow = po.receiveShadow = rm.castShadow = rm.receiveShadow = true;
    group.add(pm, po, rm);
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
      [-1.0, 8.6, 2.8], // ngoài lan can sân hải đăng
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
