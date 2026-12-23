/* Đảo chính, các đảo xa và ngọn hải đăng */
import * as THREE from 'three';
import { fbm } from './util.js';
import { DIRT, STREAM, STREAM_R, SUMMIT, TUNNEL, pathCut, pathDist, pathType, tunnelFloor } from './route.js';
import * as H0 from './height.js';
import { hBase } from './height.js';
import { WEATHERED, matte, pbrMat } from './props.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const IC = new THREE.Vector2(H0.IC.x, H0.IC.y); // tâm đảo chính
export const PLAT = H0.PLAT;
/* Hai đảo lân cận nối bằng cầu (đi bộ được): cùng công thức với hình đảo */
export const ISLETS = [
  { x: -120, z: 170, r: 55, H: 15, seed: 1.3, seg: 110, walk: true },
  { x: -220, z: -200, r: 120, H: 42, seed: 3.1, seg: 190, walk: true },
  { x: -1500, z: 900, r: 520, H: 190, seed: 7.7, seg: 96 },
  { x: -2600, z: -80, r: 380, H: 110, seed: 5.2, seg: 96 },
  { x: 500, z: -900, r: 300, H: 90, seed: 9.4, seg: 96 },
];
/** Độ cao đảo I tại (x,z) (âm ngoài bờ; vành ngoài chìm sâu để không lộ mép lưới vuông dưới nước) */
export function isletH(I, x, z) {
  const { x: cx, z: cz, r, H, seed } = I,
    d = Math.hypot(x - cx, z - cz) / r;
  const n = fbm((x / r) * 2.2 + seed, (z / r) * 2.2 - seed),
    rid = 1 - Math.abs(fbm((x / r) * 4 - seed, (z / r) * 4 + seed) * 2 - 1);
  const dd = Math.min(1, d * (0.85 + 0.4 * fbm(x / r + seed * 2, z / r)));
  const e = Math.max(Math.abs(x - cx), Math.abs(z - cz)) / (r * 1.2),
    rim = Math.min(1, Math.max(0, (e - 0.72) / 0.28));
  return Math.pow(Math.max(0, 1 - dd * dd), 1.6) * H * (0.35 + 0.8 * n + 0.35 * rid) - H * 0.05 - rim * rim * (3 - 2 * rim) * H * 0.25;
}
const WALK_ISLETS = ISLETS.filter((I) => I.walk);
/** Độ cao đảo lân cận (đi bộ được) — -99 nếu xa các đảo */
export function isletsAt(x, z) {
  let h = -99;
  for (const I of WALK_ISLETS) if (Math.abs(x - I.x) < I.r * 1.2 && Math.abs(z - I.z) < I.r * 1.2) h = Math.max(h, isletH(I, x, z));
  return h;
}
/** Độ cao đảo chính: núi + san phẳng đỉnh + rãnh đường mòn / lòng suối + rãnh hầm */
function hMain(x, z) {
  let h = hBase(x, z) - pathCut(x, z);
  const T = TUNNEL,
    s = x - SUMMIT.x,
    lat = Math.abs(z - SUMMIT.z);
  if (lat < T.W / 2 + 0.3 && ((s > T.s0 - 0.3 && s < T.sP1 + 0.6) || (s > T.sP2 - 0.6 && s < T.sEnd + 6))) h = Math.min(h, tunnelFloor(s, PLAT) - 0.03);
  return h;
}
/** Độ cao địa hình (đảo chính + hai đảo nối cầu) */
export function hAt(x, z) {
  const h = hMain(x, z);
  return x < -20 ? Math.max(h, isletsAt(x, z)) : h;
}

/* Lưới địa hình: dùng chung cho mesh và cho meshH() (độ cao đúng theo tam giác đã dựng) */
const TS = 520,
  SEG = 300,
  STEP = TS / SEG,
  GX0 = IC.x - TS / 2,
  GZ0 = IC.y - TS / 2,
  GN = SEG + 1;
const GH = new Float32Array(GN * GN);
for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) GH[j * GN + i] = hMain(GX0 + i * STEP, GZ0 + j * STEP);
/* Ô lưới cần vá bằng lưới mịn (rãnh hầm, lòng suối hẹp hơn ô lưới 1.73m): các ô này bị bỏ khỏi lưới chính,
 * thay bằng lưới mịn ${PN}x${PN} mỗi ô; đỉnh trên cạnh giáp ô thường lấy theo lưới thô để không hở mép */
const PN = 6,
  PCELL = new Set();
{
  const cell = (x, z) => [Math.floor((x - GX0) / STEP), Math.floor((z - GZ0) / STEP)];
  const addRect = (x0, x1, z0, z1) => {
    const [i0, j0] = cell(x0, z0),
      [i1, j1] = cell(x1, z1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) PCELL.add(j * SEG + i);
  };
  addRect(SUMMIT.x + TUNNEL.s0 - 1.5, SUMMIT.x + TUNNEL.sP1 + 2.5, SUMMIT.z - TUNNEL.W / 2 - 3, SUMMIT.z + TUNNEL.W / 2 + 3);
  addRect(SUMMIT.x + TUNNEL.sP2 - 2.5, SUMMIT.x + TUNNEL.sEnd + 7, SUMMIT.z - TUNNEL.W / 2 - 3, SUMMIT.z + TUNNEL.W / 2 + 3);
  for (const p of STREAM_R.pts) addRect(p.x - 3.2, p.x + 3.2, p.z - 3.2, p.z + 3.2);
}
const inPatch = (x, z) => {
  const i = Math.floor((x - GX0) / STEP),
    j = Math.floor((z - GZ0) / STEP);
  return i >= 0 && j >= 0 && i < SEG && j < SEG && PCELL.has(j * SEG + i);
};
/** Độ cao đúng trên bề mặt lưới tam giác (để đặt đường, đá, cây sát mặt đất) */
export function meshH(x, z) {
  if (inPatch(x, z)) return hMain(x, z);
  return gridH(x, z);
}
function gridH(x, z) {
  const fx = (x - GX0) / STEP,
    fz = (z - GZ0) / STEP,
    i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= SEG || j >= SEG) return hAt(x, z);
  const hi = x < -20 ? isletsAt(x, z) : -99;
  const u = fx - i,
    v = fz - j;
  const ha = GH[j * GN + i],
    hb = GH[(j + 1) * GN + i],
    hc = GH[(j + 1) * GN + i + 1],
    hd = GH[j * GN + i + 1];
  // PlaneGeometry chia ô theo đường chéo b–d
  return Math.max(hi, u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v));
}
export const slope = (x, z, h) => Math.abs(hAt(x + 1, z) - h) + Math.abs(hAt(x, z + 1) - h);

/** Chỗ người xem đứng */
export const CAM0 = new THREE.Vector3(32, 0, 6);
CAM0.y = hAt(CAM0.x, CAM0.z) + 2.2;

export function addTerrain(scene) {
  const tg = new THREE.PlaneGeometry(TS, TS, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  tg.translate(IC.x, 0, IC.y);
  const P = tg.attributes.position,
    cols = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i),
      z = P.getZ(i),
      h = GH[Math.round((z - GZ0) / STEP) * GN + Math.round((x - GX0) / STEP)];
    P.setY(i, h);
    colorAt(x, z, h, tmp);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  tg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  tg.computeVertexNormals();
  // bỏ các ô lưới trong vùng vá (rãnh hầm): thay bằng lưới mịn bám đúng vách rãnh
  {
    const idx = tg.index.array,
      keep = [];
    for (let iy = 0; iy < SEG; iy++)
      for (let ix = 0; ix < SEG; ix++) {
        const o = (iy * SEG + ix) * 6;
        if (PCELL.has(iy * SEG + ix)) continue;
        for (let k = 0; k < 6; k++) keep.push(idx[o + k]);
      }
    tg.setIndex(keep);
  }
  const mat = detailMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  const terrain = new THREE.Mesh(tg, mat);
  terrain.receiveShadow = terrain.castShadow = true;
  scene.add(terrain);
  {
    // lưới mịn chung cho mọi ô vá (đỉnh dùng chung -> pháp tuyến mượt qua các ô)
    const VID = new Map(),
      pos = [],
      cl = [],
      idx = [];
    const has = (i, j) => i >= 0 && j >= 0 && i < SEG && j < SEG && PCELL.has(j * SEG + i);
    const vid = (fi, fj) => {
      const k = fi * 100000 + fj;
      let v = VID.get(k);
      if (v != null) return v;
      const x = GX0 + (fi / PN) * STEP,
        z = GZ0 + (fj / PN) * STEP,
        ci = Math.floor(fi / PN),
        cj = Math.floor(fj / PN),
        ei = fi % PN == 0,
        ej = fj % PN == 0;
      // trên cạnh giáp ô thường -> theo lưới thô
      let coarse = false;
      if (ei && ej) coarse = true;
      else if (ei) coarse = !has(ci - 1, cj) || !has(ci, cj);
      else if (ej) coarse = !has(ci, cj - 1) || !has(ci, cj);
      const h = coarse ? gridH(x, z) : hMain(x, z);
      pos.push(x, h, z);
      colorAt(x, z, h, tmp);
      cl.push(tmp.r, tmp.g, tmp.b);
      VID.set(k, (v = pos.length / 3 - 1));
      return v;
    };
    for (const key of PCELL) {
      const ci = key % SEG,
        cj = Math.floor(key / SEG);
      for (let b = 0; b < PN; b++)
        for (let a = 0; a < PN; a++) {
          const fi = ci * PN + a,
            fj = cj * PN + b;
          const v00 = vid(fi, fj),
            v10 = vid(fi + 1, fj),
            v01 = vid(fi, fj + 1),
            v11 = vid(fi + 1, fj + 1);
          idx.push(v00, v01, v10, v10, v01, v11);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = m.castShadow = true;
    scene.add(m);
  }
  return terrain;
}
const cS = new THREE.Color(0xd8c39a),
  cWet = new THREE.Color(0x8c7a5c),
  cG = new THREE.Color(0x4f6b32),
  cG2 = new THREE.Color(0x2f4a23),
  cR = new THREE.Color(0x6f6a62),
  cDirt = new THREE.Color(0x6b4e33),
  cGravel = new THREE.Color(0x7d766a),
  cPlat = new THREE.Color(0x7a6a4a),
  cMud = new THREE.Color(0x3b3226),
  tmp = new THREE.Color();
/** Màu đỉnh địa hình: cát / cỏ / đá theo độ cao, đường mòn, bờ suối, nền đỉnh */
function colorAt(x, z, h, tmp) {
  {
    const n = fbm(x * 0.05, z * 0.05);
    if (h < 0.4) tmp.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
    else if (h < 2.2) tmp.copy(cS);
    else if (h < 30)
      tmp
        .copy(cG)
        .lerp(cG2, n)
        .lerp(cS, Math.max(0, (3.2 - h) / 1));
    else tmp.copy(cG2).lerp(cR, Math.min(0.55, (h - 30) / 40) * (0.5 + n));
    tmp.multiplyScalar(0.9 + n * 0.2);
    // đường mòn: tô màu đất/sỏi, mép loang theo nhiễu
    const pd = pathDist(x, z);
    if (pd < 3.5) {
      const ragged = 0.35 * (fbm(x * 0.6, z * 0.6) - 0.5),
        k = 1 - Math.min(1, Math.max(0, (pd - 0.5 + ragged) / 2.2));
      const ty = pathType(x, z);
      if (ty == STREAM) {
        // bờ suối ướt sẫm màu, rộng hơn mặt đường
        const kw = 1 - Math.min(1, Math.max(0, (pd - 1.2 + ragged) / 2.3));
        tmp.lerp(cMud, kw * 0.8);
      } else if (k > 0) tmp.lerp(ty == DIRT ? cDirt : cGravel, k * 0.85);
    }
    if (Math.abs(z - SUMMIT.z) < TUNNEL.W / 2 + 1 && x - SUMMIT.x > TUNNEL.sP2 - 1 && x - SUMMIT.x < TUNNEL.sEnd + 5) tmp.lerp(cDirt, 0.7);
    const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
    if (ds < SUMMIT.r + 1.5) tmp.lerp(cPlat, 0.5 * Math.min(1, (SUMMIT.r + 1.5 - ds) / 2.5));
  }
  return tmp;
}

/** Chi tiết texture CC0 (cỏ lá / cát biển) nhân lên màu đỉnh: chia cho màu trung bình (mip nhỏ nhất)
 *  nên giữ nguyên tông màu đã chỉnh, chỉ thêm vân; mờ dần ở xa; chỉ bật khi ảnh đã tải xong */
export const TERRAIN_DETAIL = {
  k: { value: 0 },
  grass: { value: null },
  sand: { value: null },
};
function detailMat(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.dK = TERRAIN_DETAIL.k;
    sh.uniforms.tGrass = TERRAIN_DETAIL.grass;
    sh.uniforms.tSand = TERRAIN_DETAIL.sand;
    sh.vertexShader =
      'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader =
      'varying vec3 vWp;uniform float dK;uniform sampler2D tGrass,tSand;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if(dK>0.){vec2 a=vWp.xz*.33,b=vWp.xz*.071;
         vec3 g=texture2D(tGrass,a).rgb*.6+texture2D(tGrass,b).rgb*.4,ga=texture2D(tGrass,a,14.).rgb+.03;
         vec3 s=texture2D(tSand,a*.8).rgb*.6+texture2D(tSand,b).rgb*.4,sa=texture2D(tSand,a,14.).rgb+.03;
         float sk=1.-smoothstep(1.8,3.4,vWp.y);vec3 d=mix(g/ga,s/sa,sk);
         float f=dK*(1.-smoothstep(50.,240.,distance(vWp,cameraPosition)));
         diffuseColor.rgb*=mix(vec3(1.),clamp(d,.35,1.8),f*.7);}`,
      );
  };
  mat.customProgramCacheKey = () => 'terrainDetail';
  return mat;
}

/** Đảo lân cận / đảo xa: hai đảo nối cầu có màu cỏ/cát như đảo chính + texture chi tiết, đảo xa chỉ tô màu */
function islet(scene, I) {
  const { x: cx, z: cz, r, H, seg } = I;
  const g = new THREE.PlaneGeometry(r * 2.4, r * 2.4, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  const p = g.attributes.position,
    cl = [],
    c1 = new THREE.Color(0x3d5530),
    c2 = new THREE.Color(0x5d5a52),
    c3 = new THREE.Color(0xb9a27a),
    cS = new THREE.Color(0xd8c39a),
    cG = new THREE.Color(0x4f6b32),
    cG2 = new THREE.Color(0x2f4a23),
    cWet = new THREE.Color(0x8c7a5c),
    t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      h = isletH(I, x, z);
    p.setY(i, h);
    if (I.walk) {
      const n = fbm(x * 0.05, z * 0.05);
      if (h < 0.4) t.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
      else if (h < 2) t.copy(cS);
      else
        t.copy(cG)
          .lerp(cG2, n)
          .lerp(cS, Math.max(0, 3 - h))
          .lerp(c2, Math.min(0.5, Math.max(0, h / H - 0.6)));
      t.multiplyScalar(0.9 + n * 0.2);
    } else t.copy(h < H * 0.02 ? c3 : c1).lerp(c2, Math.min(1, Math.max(0, h / H - 0.35) * 2));
    cl.push(t.r, t.g, t.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: I.walk ? 0.95 : 1,
  });
  const m = new THREE.Mesh(g, I.walk ? detailMat(mat) : mat);
  if (I.walk) m.receiveShadow = m.castShadow = true;
  scene.add(m);
  return m;
}
export function addIslets(scene) {
  for (const I of ISLETS) islet(scene, I);
}

/** Hải đăng: trả về { lamp, beam } để bật đèn ban đêm */
export function addLighthouse(scene) {
  const LH = new THREE.Group(),
    lhx = 60,
    lhz = -58,
    lhy = hAt(lhx, lhz);
  // thân bê tông đổ khuôn (Concrete Layers 02, CC0): sơn trắng / đỏ đã cũ, vân lớp ván khuôn chạy ngang, mờ
  // UV theo mét: texture ~2m, quanh thân lặp 5 lần, dọc thân theo chiều cao
  const cyl = (rt, rb, h) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, 32),
      uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, (uv.getY(i) * h) / 2);
    return g;
  };
  const paint = { sat: 0.12, k: 1, moss: 0.05, rough: 0.8, env: 0.35 };
  const white = matte(pbrMat('concrete_layers_02', 1024, 1), paint);
  white.color.setRGB(3.2, 3.15, 3.0);
  const tower = new THREE.Mesh(cyl(1.3, 2, 14), white);
  tower.position.y = 7;
  // hai vành đỏ (bán kính theo độ thon của tháp + 2cm) + ban công quanh đèn
  const red = matte(pbrMat('concrete_layers_02', 1024, 1), {
    ...paint,
    sat: 0,
  });
  red.color.setRGB(2.2, 0.2, 0.13);
  const rAt = (y) => 2 - (0.7 * y) / 14 + 0.02;
  const band = new THREE.Mesh(cyl(rAt(7.2), rAt(4.8), 2.4), red);
  band.position.y = 6;
  const band2 = new THREE.Mesh(cyl(rAt(11.6), rAt(10), 1.6), red);
  band2.position.y = 10.8;
  // ban công + lan can + mũ đèn: sắt sơn xám đen đã gỉ (Rusty Metal 02, CC0); cửa: ván gỗ (Raw Plank Wall, CC0)
  const iron = matte(pbrMat('rusty_metal_02', 512, 1), {
    sat: 0.3,
    k: 0.42,
    rough: 0.6,
    env: 0.35,
  });
  const ironUV = (g, su, sv) => {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    return g;
  };
  const deck = new THREE.Mesh(ironUV(new THREE.CylinderGeometry(1.75, 1.75, 0.18, 24), 5, 0.2), iron);
  deck.position.y = 14;
  const railParts = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    railParts.push(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 5).translate(Math.cos(a) * 1.68, 14.5, Math.sin(a) * 1.68));
  }
  for (const y of [14.92, 14.5]) railParts.push(new THREE.TorusGeometry(1.68, y > 14.8 ? 0.035 : 0.02, 5, 40).rotateX(Math.PI / 2).translate(0, y, 0));
  const rail = new THREE.Mesh(mergeGeometries(railParts.map((g) => g.toNonIndexed())), iron);
  const doorMat = matte(pbrMat('raw_plank_wall', 1024, 1), {
    ...WEATHERED,
    sat: 0.45,
  });
  doorMat.color.setRGB(0.75, 0.55, 0.4);
  const dg = new THREE.BoxGeometry(0.9, 1.7, 0.2),
    duv = dg.attributes.uv;
  for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) * 0.48, duv.getY(i) * 0.9);
  const door = new THREE.Mesh(dg, doorMat);
  door.position.set(-1.92, 0.85, 0);
  door.rotation.y = Math.PI / 2;
  // bản lề / tay nắm sắt
  const hinge = new THREE.Mesh(mergeGeometries([0.35, 1.35].map((y) => new THREE.BoxGeometry(0.04, 0.06, 0.5).translate(-2.03, y, 0.15).toNonIndexed())), iron);
  LH.add(band2, deck, rail, door, hinge);
  const lamp = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 1.6, 16),
    new THREE.MeshStandardMaterial({
      color: 0x222,
      emissive: 0xffd27a,
      emissiveIntensity: 0,
    }),
  );
  lamp.position.y = 14.8;
  const cap = new THREE.Mesh(ironUV(new THREE.ConeGeometry(1.4, 1.4, 16), 4, 1), iron);
  cap.position.y = 16.3;
  [tower, band, lamp, cap].forEach((m) => {
    m.castShadow = true;
    LH.add(m);
  });
  LH.position.set(lhx, lhy - 0.5, lhz);
  scene.add(LH);
  const beam = new THREE.PointLight(0xffc47a, 0, 140, 1.6);
  beam.position.set(lhx, lhy + 14.8, lhz);
  scene.add(beam);
  return { lamp, beam };
}
