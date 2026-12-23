/* Đảo chính, các đảo xa và ngọn hải đăng */
import * as THREE from 'three';
import { fbm } from './util.js';
import { DIRT, SUMMIT, pathCut, pathDist, pathType } from './route.js';
import { matte, pbrMat } from './props.js';

export const IC = new THREE.Vector2(150, 0); // tâm đảo chính
function hRaw(x, z) {
  const d = Math.hypot(x - IC.x, z - IC.y);
  const base = Math.pow(Math.max(0, 1 - d / 190), 1.4) * 55;
  return base + (fbm(x * 0.012, z * 0.012) - 0.45) * 28 * Math.min(1, base / 6 + 0.25) - 3.2;
}
/** Độ cao nền phẳng trên đỉnh (chỗ đặt chòi) */
export const PLAT = (() => {
  let s = 0;
  for (let i = 0; i < 16; i++) s += hRaw(SUMMIT.x + Math.cos(i * 0.3927) * SUMMIT.r, SUMMIT.z + Math.sin(i * 0.3927) * SUMMIT.r);
  return s / 16;
})();
/** Độ cao địa hình: núi + san phẳng đỉnh + rãnh đường mòn */
export function hAt(x, z) {
  let h = hRaw(x, z);
  const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
  if (ds < SUMMIT.r + 7) {
    const t = Math.min(1, Math.max(0, (ds - SUMMIT.r) / 7)),
      s = t * t * (3 - 2 * t);
    h = PLAT * (1 - s) + h * s;
  }
  return h - pathCut(x, z);
}

/* Lưới địa hình: dùng chung cho mesh và cho meshH() (độ cao đúng theo tam giác đã dựng) */
const TS = 520,
  SEG = 300,
  STEP = TS / SEG,
  GX0 = IC.x - TS / 2,
  GZ0 = IC.y - TS / 2,
  GN = SEG + 1;
const GH = new Float32Array(GN * GN);
for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) GH[j * GN + i] = hAt(GX0 + i * STEP, GZ0 + j * STEP);
/** Độ cao đúng trên bề mặt lưới tam giác (để đặt đường, đá, cây sát mặt đất) */
export function meshH(x, z) {
  const fx = (x - GX0) / STEP,
    fz = (z - GZ0) / STEP,
    i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= SEG || j >= SEG) return hAt(x, z);
  const u = fx - i,
    v = fz - j;
  const ha = GH[j * GN + i],
    hb = GH[(j + 1) * GN + i],
    hc = GH[(j + 1) * GN + i + 1],
    hd = GH[j * GN + i + 1];
  // PlaneGeometry chia ô theo đường chéo b–d
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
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
    cols = [],
    cS = new THREE.Color(0xd8c39a),
    cWet = new THREE.Color(0x8c7a5c),
    cG = new THREE.Color(0x4f6b32),
    cG2 = new THREE.Color(0x2f4a23),
    cR = new THREE.Color(0x6f6a62),
    tmp = new THREE.Color(),
    cDirt = new THREE.Color(0x6b4e33),
    cGravel = new THREE.Color(0x7d766a),
    cPlat = new THREE.Color(0x7a6a4a);
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i),
      z = P.getZ(i),
      h = GH[Math.round((z - GZ0) / STEP) * GN + Math.round((x - GX0) / STEP)];
    P.setY(i, h);
    const n = fbm(x * 0.05, z * 0.05);
    if (h < 0.4) tmp.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
    else if (h < 2.2) tmp.copy(cS);
    else if (h < 30) tmp.copy(cG).lerp(cG2, n).lerp(cS, Math.max(0, (3.2 - h) / 1));
    else tmp.copy(cG2).lerp(cR, Math.min(0.55, (h - 30) / 40) * (0.5 + n));
    tmp.multiplyScalar(0.9 + n * 0.2);
    // đường mòn: tô màu đất/sỏi, mép loang theo nhiễu
    const pd = pathDist(x, z);
    if (pd < 3.5) {
      const ragged = 0.35 * (fbm(x * 0.6, z * 0.6) - 0.5),
        k = 1 - Math.min(1, Math.max(0, (pd - 0.5 + ragged) / 2.2));
      if (k > 0) tmp.lerp(pathType(x, z) == DIRT ? cDirt : cGravel, k * 0.85);
    }
    const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
    if (ds < SUMMIT.r + 1.5) tmp.lerp(cPlat, 0.5 * Math.min(1, (SUMMIT.r + 1.5 - ds) / 2.5));
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  tg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, detailMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })));
  terrain.receiveShadow = terrain.castShadow = true;
  scene.add(terrain);
  return terrain;
}

/** Chi tiết texture CC0 (cỏ lá / cát biển) nhân lên màu đỉnh: chia cho màu trung bình (mip nhỏ nhất)
 *  nên giữ nguyên tông màu đã chỉnh, chỉ thêm vân; mờ dần ở xa; chỉ bật khi ảnh đã tải xong */
export const TERRAIN_DETAIL = { k: { value: 0 }, grass: { value: null }, sand: { value: null } };
function detailMat(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.dK = TERRAIN_DETAIL.k;
    sh.uniforms.tGrass = TERRAIN_DETAIL.grass;
    sh.uniforms.tSand = TERRAIN_DETAIL.sand;
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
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
         diffuseColor.rgb*=mix(vec3(1.),clamp(d,.35,1.8),f*.7);}`
      );
  };
  mat.customProgramCacheKey = () => 'terrainDetail';
  return mat;
}

/** Đảo xa (bóng núi trên mặt biển) */
function islet(scene, cx, cz, r, H, seed, seg = 96) {
  const g = new THREE.PlaneGeometry(r * 2.4, r * 2.4, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  const p = g.attributes.position,
    cl = [],
    c1 = new THREE.Color(0x3d5530),
    c2 = new THREE.Color(0x5d5a52),
    c3 = new THREE.Color(0xb9a27a),
    t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      d = Math.hypot(x - cx, z - cz) / r;
    const n = fbm((x / r) * 2.2 + seed, (z / r) * 2.2 - seed),
      rid = 1 - Math.abs(fbm((x / r) * 4 - seed, (z / r) * 4 + seed) * 2 - 1);
    const dd = Math.min(1, d * (0.85 + 0.4 * fbm(x / r + seed * 2, z / r)));
    const h = Math.pow(Math.max(0, 1 - dd * dd), 1.6) * H * (0.35 + 0.8 * n + 0.35 * rid) - H * 0.05;
    p.setY(i, h);
    t.copy(h < H * 0.02 ? c3 : c1).lerp(c2, Math.min(1, Math.max(0, h / H - 0.35) * 2));
    cl.push(t.r, t.g, t.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false }));
  scene.add(m);
  return m;
}
export function addIslets(scene) {
  islet(scene, -900, -650, 330, 120, 3.1);
  islet(scene, -1500, 900, 520, 190, 7.7);
  islet(scene, -260, 320, 70, 16, 1.3, 64);
  islet(scene, -2600, -80, 380, 110, 5.2);
  islet(scene, 500, -900, 300, 90, 9.4);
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
  const red = matte(pbrMat('concrete_layers_02', 1024, 1), { ...paint, sat: 0 });
  red.color.setRGB(2.2, 0.2, 0.13);
  const rAt = (y) => 2 - (0.7 * y) / 14 + 0.02;
  const band = new THREE.Mesh(cyl(rAt(7.2), rAt(4.8), 2.4), red);
  band.position.y = 6;
  const band2 = new THREE.Mesh(cyl(rAt(11.6), rAt(10), 1.6), red);
  band2.position.y = 10.8;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.18, 24), new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.6 }));
  deck.position.y = 14;
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.72, 0.7, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x2a2f38, wireframe: true }));
  rail.position.y = 14.45;
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.7, 0.2), new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.8 }));
  door.position.set(-1.92, 0.85, 0);
  door.rotation.y = Math.PI / 2;
  LH.add(band2, deck, rail, door);
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.6, 16), new THREE.MeshStandardMaterial({ color: 0x222, emissive: 0xffd27a, emissiveIntensity: 0 }));
  lamp.position.y = 14.8;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.4, 16), new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.5, metalness: 0.4 }));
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
