/* Tháp canh Núi Mây: tháp đá xây cao ~35 m trên sườn đông Đảo núi lớn (~156 m, quay về đảo chính), sàn quan sát
 * đua ra phía trước 6 m trên dầm thép công-xon + thanh chống xiên, mũi sàn lát kính cường lực, lan can thép, mái ngói đá
 * trên bốn trụ đá, cột cờ. Trong thân tháp: cầu thang đá công-xon chạy vòng theo bốn vách (bậc 0.19 m, chiếu nghỉ ở góc)
 * từ sảnh tầng trệt lên sàn quan sát; cửa tháp ở mặt nam nối đường mòn lát đá từ đường lên đỉnh.
 * Vật liệu CC0 (public/assets/CREDITS.md): thân tháp Large Sandstone Blocks 01, bệ + sân + tường chắn Castle Wall Slates (rêu, ẩm),
 * gờ / lanh tô / sàn đỉnh / mũ tường Concrete Wall 008, bậc thang Medieval Blocks 02, sàn tầng đỉnh Concrete Floor Worn 001,
 * dầm + thanh chống Painted Metal 004, lan can + khung kính + cột cờ Metal 032, ván sàn đua Weathered Planks, cửa gỗ Raw Plank Wall,
 * kính sàn (vết bẩn / độ nhám) Surface Imperfections 003, mái Roof Slates 02, đèn pha Metal Plate 02, cờ (thớ vải) Fabric 061,
 * đường mòn lát đá Grey Stone Path. Ban đêm: đèn hắt sáng thân tháp (tô trong shader, không thêm đèn thật), ô cửa sổ sáng,
 * đèn pha quét chậm (chùm sáng cộng màu), đèn tầng đỉnh. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWER, ZIP, towerL, towerW } from './towersite.js';
import { TRAILS, mtnH } from './mtnpatch.js';
import { boxUV, matte, pbr, pbrMat } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { addGrime, skirtRect } from './groundgrime.js';

/* ---------------- kích thước (m, toạ độ cục bộ; y tuyệt đối) ---------------- */
const yG = TOWER.yG; // mặt sân đá
const yF = yG + 0.15; // sàn sảnh trong tháp
const RISE = 0.19, // chiều cao bậc
  NQ = 12, // số đợt thang (mỗi đợt dọc một vách = 12 bậc + 1 chiếu nghỉ)
  NS = 12;
const yD = yF + NQ * (NS + 1) * RISE; // mặt sàn quan sát (~186 m)
const SA = 2.6, // nửa cạnh lòng tháp
  WELL = 1.6, // nửa cạnh giếng thang
  A0 = 4.0, // nửa cạnh ngoài ở chân
  A1 = 3.45, // nửa cạnh ngoài ở đầu thân (thót dần)
  yC = yD - 1.5, // hết phần thân thót, bắt đầu gờ đua đỡ tầng đỉnh
  TOPO = 3.8, // nửa cạnh ngoài tầng đỉnh (gờ đua)
  PI_ = 3.42, // mặt trong tường lan can đá tầng đỉnh
  PAR_H = 1.05,
  P = 5.4, // nửa cạnh sân đá (mặt bệ)
  yE = yD + 2.9, // đỉnh trụ mái
  DOOR_W = 1.3,
  DOOR_H = 2.55;
const Aof = (y) => (y >= yC ? A1 : A0 + (A1 - A0) * Math.max(0, (y - yG) / (yC - yG)));
/** sàn đua: nửa bề rộng theo x (mũi vát) */
const DK = { x0: PI_, x1: 9.4, xc: 8.4, hw: 2.3 };
const deckHalf = (lx) => (lx < DK.xc ? DK.hw : DK.hw - (lx - DK.xc));
/** kính sàn ở mũi */
const GL = { x0: 7.1, x1: 9.15, hw: 1.15 };
export const ZG = 0.78; // nửa bề rộng ô cổng zipline ở lan can mũi sàn đua

/* ---------------- cầu thang: danh sách bậc / chiếu nghỉ (hình chữ nhật cục bộ + cao độ mặt trên) ---------------- */
const STEPS = [];
{
  const T = (2 * WELL) / NS;
  for (let k = 1; k < NQ * (NS + 1); k++) {
    const i = k - 1,
      q = Math.floor(i / (NS + 1)),
      j = i % (NS + 1),
      w = q % 4,
      top = yF + k * RISE;
    let r;
    if (j < NS) {
      const s0 = -WELL + j * T,
        s1 = s0 + T;
      r =
        w == 0
          ? [WELL, SA, s0, s1]
          : w == 1
            ? [-s1, -s0, WELL, SA]
            : w == 2
              ? [-SA, -WELL, -s1, -s0]
              : [s0, s1, -SA, -WELL];
    } else
      r = w == 0 ? [WELL, SA, WELL, SA] : w == 1 ? [-SA, -WELL, WELL, SA] : w == 2 ? [-SA, -WELL, -SA, -WELL] : [WELL, SA, -SA, -WELL];
    STEPS.push({ x0: r[0], x1: r[1], z0: r[2], z1: r[3], top, w, land: j == NS, j });
  }
}
/** lỗ sàn tầng đỉnh: giếng thang + dải đợt thang cuối (vách -z) */
const inOpening = (lx, lz) => lx > -WELL && lx < WELL && lz > -SA && lz < WELL;
const inWell = (lx, lz) => Math.abs(lx) < WELL && Math.abs(lz) < WELL;

/* ---------------- vật liệu ---------------- */
export function metalMat(id, size, o = {}) {
  const t = pbr(id, size);
  const m = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.arm,
    aoMap: t.arm,
    roughness: 1,
    metalness: o.metal ?? 0.3,
    color: o.color ?? 0xffffff,
    envMapIntensity: o.env ?? 1,
    side: o.side ?? THREE.FrontSide,
  });
  const rmin = o.rmin ?? 0.45,
    ds = o.desat ?? 0;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=max(roughnessFactor,${rmin.toFixed(2)});`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l)*diffuse,${ds.toFixed(2)});}`);
  };
  m.customProgramCacheKey = () => 'wtm' + rmin + '_' + ds;
  return m;
}
/* đèn hắt sáng thân tháp ban đêm + chân tường ẩm tối, rêu (theo độ cao trên mặt sân), tính trong shader */
const UPL = { value: 0 };
function towerShade(mat, { damp = 0.6, up = 1 } = {}) {
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  const f = (v) => (+v).toFixed(4);
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.uniforms.uUpl = UPL;
    sh.vertexShader =
      'varying vec3 vTwW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 tw=vec4(transformed,1.);
#ifdef USE_INSTANCING
tw=instanceMatrix*tw;
#endif
vTwW=(modelMatrix*tw).xyz;}`,
      );
    sh.fragmentShader =
      'varying vec3 vTwW;uniform float uUpl;\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{float hb=vTwW.y-${f(yG)};float d=(1.-smoothstep(-.5,3.4,hb))*${f(damp)};
diffuseColor.rgb*=1.-.5*d;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.62,.8,.48),d*.7);}`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
if(uUpl>0.001){vec3 wn=inverseTransformDirection(normal,viewMatrix);
vec2 dp=vTwW.xz-vec2(${f(TOWER.x)},${f(TOWER.z)});
vec2 lp=vec2(dp.x*${f(TOWER.fx)}+dp.y*${f(TOWER.fz)},dp.x*${f(TOWER.nx)}+dp.y*${f(TOWER.nz)});
vec2 ln=vec2(wn.x*${f(TOWER.fx)}+wn.z*${f(TOWER.fz)},wn.x*${f(TOWER.nx)}+wn.z*${f(TOWER.nz)});
float hb=vTwW.y-${f(yG)};
float face=step(.5,length(ln))*step(0.,dot(ln,lp));
float u=abs(ln.x)>abs(ln.y)?lp.y:lp.x;
float spread=1.1+hb*.09;
float k=exp(-u*u/(spread*spread))*smoothstep(-.2,1.2,hb)*(1.-smoothstep(5.,33.,hb))*(.35+.65/(1.+hb*.06));
totalEmissiveRadiance+=uUpl*${f(up)}*face*k*vec3(1.,.8,.55)*diffuseColor.rgb*2.4;}`,
        );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'wtshade' + damp + up;
  mat.needsUpdate = true;
  return mat;
}
function glassMat(size) {
  const t = pbr('surface_imperfections003', size);
  const m = new THREE.MeshStandardMaterial({
    color: 0xa9c4c6,
    roughness: 0.08,
    metalness: 0,
    roughnessMap: t.map,
    normalMap: t.normalMap,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.5,
  });
  m.normalScale.set(0.15, 0.15);
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness;\n#ifdef USE_ROUGHNESSMAP\nfloat dirt=texture2D(roughnessMap,vRoughnessMapUv).g;roughnessFactor=mix(.05,.45,dirt*dirt);\n#endif')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n#ifdef USE_ROUGHNESSMAP\n{float dd=texture2D(roughnessMap,vRoughnessMapUv).g;diffuseColor.a=min(1.,diffuseColor.a+dd*dd*.3);}\n#endif');
  };
  m.customProgramCacheKey = () => 'wtglass';
  return m;
}

/* ---------------- hình học ---------------- */
export const fix = (g) => (g.index ? g.toNonIndexed() : g);
/** pháp tuyến ngoài + hướng "phải" (nhìn từ ngoài vào) của mặt s: 0:+x 1:+z 2:-x 3:-z */
const faceN = (s) => [Math.round(Math.cos((s * Math.PI) / 2)), Math.round(Math.sin((s * Math.PI) / 2))];
const faceT = (s) => {
  const [nx, nz] = faceN(s);
  return [nz, -nx];
};
/** điểm trên mặt s tại toạ độ dọc mặt u, độ cao y, khoảng cách tới tâm d */
const fp = (s, u, y, d) => {
  const [nx, nz] = faceN(s),
    [tx, tz] = faceT(s);
  return [nx * d + tx * u, y, nz * d + tz * u];
};
/** tam giác hướng theo pháp tuyến mong muốn (tự lật thứ tự đỉnh) */
function pushQuad(pos, uv, P, U, want) {
  const [a, b, c, d] = P;
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const flip = n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0;
  const ids = flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
  for (const i of ids) {
    pos.push(...P[i]);
    uv.push(...U[i]);
  }
}
function geo(pos, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** Mặt tường s (lưới ô, bỏ ô trong lỗ cửa): khoảng cách theo độ cao dist(y), nửa bề rộng = dist(y) (góc khít nhau)
 * holes: [{u0,u1,y0,y1}] toạ độ dọc mặt (m); inward: mặt hướng vào lòng tháp (nửa bề rộng cố định = dist) */
function wallFace(s, dist, y0, y1, holes, inward, tile, extraY = []) {
  const pos = [],
    uv = [];
  const ys = [];
  for (let y = y0; y < y1 - 0.05; y += 1.25) ys.push(y);
  ys.push(y1);
  for (const h of holes) ys.push(h.y0, h.y1);
  for (const y of extraY) ys.push(y);
  const Y = [...new Set(ys.filter((y) => y >= y0 && y <= y1).map((y) => +y.toFixed(4)))].sort((a, b) => a - b);
  // dọc mặt: chia theo tỉ lệ (-1..1) để góc khít khi tường thót
  const ref = dist((y0 + y1) / 2);
  const ts = [];
  for (let i = 0; i <= 10; i++) ts.push(-1 + (2 * i) / 10);
  for (const h of holes) ts.push(h.u0 / dist((h.y0 + h.y1) / 2), h.u1 / dist((h.y0 + h.y1) / 2));
  const Tn = [...new Set(ts.filter((t) => t >= -1 && t <= 1).map((t) => +t.toFixed(5)))].sort((a, b) => a - b);
  const [nx, nz] = faceN(s),
    want = inward ? [-nx, 0, -nz] : [nx, 0, nz];
  void ref;
  for (let j = 0; j < Y.length - 1; j++)
    for (let i = 0; i < Tn.length - 1; i++) {
      const ya = Y[j],
        yb = Y[j + 1],
        ym = (ya + yb) / 2,
        um = ((Tn[i] + Tn[i + 1]) / 2) * dist(ym);
      if (holes.some((h) => um > h.u0 && um < h.u1 && ym > h.y0 && ym < h.y1)) continue;
      const da = dist(ya),
        db = dist(yb);
      const Pq = [fp(s, Tn[i] * da, ya, da), fp(s, Tn[i + 1] * da, ya, da), fp(s, Tn[i + 1] * db, yb, db), fp(s, Tn[i] * db, yb, db)];
      const Uq = [
        [(Tn[i] * da) / tile + s * 1.37, ya / tile],
        [(Tn[i + 1] * da) / tile + s * 1.37, ya / tile],
        [(Tn[i + 1] * db) / tile + s * 1.37, yb / tile],
        [(Tn[i] * db) / tile + s * 1.37, yb / tile],
      ];
      pushQuad(pos, uv, Pq, Uq, want);
    }
  return geo(pos, uv);
}
/** hộp đặt theo mặt s: (u dọc mặt, y, d khoảng cách tâm) kích thước (wu, h, wd) */
function faceBox(s, u, y, d, wu, h, wd) {
  const [nx, nz] = faceN(s),
    [tx, tz] = faceT(s);
  const g = new THREE.BoxGeometry(Math.abs(nx) ? wd : wu, h, Math.abs(nx) ? wu : wd);
  g.translate(nx * d + tx * u, y, nz * d + tz * u);
  return g;
}
/** thanh nối 2 điểm (hộp tiết diện w x h, trục dọc theo AB) */
export function bar(a, b, w, h) {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    L = A.distanceTo(B);
  const g = new THREE.BoxGeometry(w, h, L);
  const m = new THREE.Matrix4().lookAt(A, B, Math.abs(B.y - A.y) / L > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(m);
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
export function tube(a, b, r, seg = 8) {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r, r, L, seg, 1);
  g.rotateX(Math.PI / 2);
  const m = new THREE.Matrix4().lookAt(A, B, Math.abs(B.y - A.y) / L > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(m);
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
/** dầm chữ I dọc trục x (từ x0 tới x1), mặt trên ở yTop, tâm z */
function iBeam(arr, x0, x1, yTop, z, H, B) {
  const L = x1 - x0,
    cx = (x0 + x1) / 2,
    tf = 0.028,
    tw = 0.016;
  arr.push(new THREE.BoxGeometry(L, tf, B).translate(cx, yTop - tf / 2, z));
  arr.push(new THREE.BoxGeometry(L, tf, B).translate(cx, yTop - H + tf / 2, z));
  arr.push(new THREE.BoxGeometry(L, H - 2 * tf, tw).translate(cx, yTop - H / 2, z));
}

/* ---------------- cờ ---------------- */
function flagTexture() {
  const cv = document.createElement('canvas');
  cv.width = 384;
  cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#c8202a';
  c.fillRect(0, 0, 384, 256);
  c.fillStyle = '#f6d33c';
  c.beginPath();
  const cx = 192,
    cy = 128,
    R = 78,
    r = R * 0.382;
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      rr = i % 2 ? r : R;
    c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function addWatchtower(scene, { level = 'mid' } = {}) {
  const K = rngKit(mulberry32(4040));
  const ts = level == 'low' ? 512 : 1024;
  const root = new THREE.Group();
  root.name = 'watchtower';
  root.position.set(TOWER.x, 0, TOWER.z);
  root.rotation.y = TOWER.th; // +x cục bộ -> hướng đảo chính
  const far = new THREE.Group(), // luôn hiện (nhìn thấy từ đảo chính)
    near = new THREE.Group(); // chi tiết trong tháp + lan can + đường mòn: chỉ khi lại gần
  root.add(far, near);

  /* ---- vật liệu ---- */
  const M = {
    sand: towerShade(matte(pbrMat('large_sandstone_blocks_01', ts, 1), { sat: 0.7, k: 1, moss: 0.18, rough: 0.85, env: 0.55 }), { damp: 0.55 }),
    sandIn: matte(pbrMat('large_sandstone_blocks_01', ts, 1), { sat: 0.6, k: 0.9, moss: 0, rough: 0.9, env: 0.45 }),
    slate: towerShade(matte(pbrMat('castle_wall_slates', ts, 1), { sat: 0.55, k: 0.9, moss: 0.55, rough: 0.9, env: 0.28 }), { damp: 0.9, up: 0.6 }),
    conc: towerShade(matte(pbrMat('concrete_wall_008', ts, 1), { sat: 0.4, k: 1, moss: 0.12, rough: 0.85, env: 0.35 }), { damp: 0.4 }),
    tread: matte(pbrMat('medieval_blocks_02', ts, 1), { sat: 0.5, k: 1, moss: 0, rough: 0.9, env: 0.45 }),
    topFloor: matte(pbrMat('concrete_floor_worn_001', ts, 1), { sat: 0.45, k: 1, moss: 0.05, rough: 0.85, env: 0.4 }),
    pave: matte(pbrMat('grey_stone_path', ts, 1), { sat: 0.55, k: 1, moss: 0.2, rough: 0.9, env: 0.3 }),
    boards: matte(pbrMat('weathered_planks', ts, 1), { sat: 0.7, k: 1, moss: 0, rough: 0.85, env: 0.35 }),
    door: matte(pbrMat('raw_plank_wall', ts, 1), { sat: 0.55, k: 1, moss: 0, rough: 0.9, env: 0.3 }),
    roof: matte(pbrMat('roof_slates_02', ts, 1, { side: THREE.DoubleSide }), { sat: 0.6, k: 1, moss: 0.25, rough: 0.85, env: 0.3 }),
    // thép sơn xám chì (dầm, thanh chống): sơn, không phải kim loại trần -> metalness thấp, không đen khi ngược sáng
    beam: metalMat('painted_metal004', ts, { metal: 0.15, rmin: 0.45, color: 0x8d969c, env: 1.3, desat: 1 }),
    // lan can, khung kính, cột cờ: thép không gỉ mờ
    rail: metalMat('metal032', ts, { metal: 0.6, rmin: 0.35, color: 0xd6d9dc, env: 1.1 }),
    lampBody: metalMat('metal_plate_02', ts, { metal: 0.2, rmin: 0.4, color: 0xc8ccd0, env: 1.3, desat: 0.6 }),
    glass: glassMat(ts),
    win: new THREE.MeshStandardMaterial({ color: 0x1a2228, roughness: 0.12, metalness: 0.3, envMapIntensity: 1.2, emissive: 0xffb866, emissiveIntensity: 0 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.2, metalness: 0, emissive: 0xfff0d0, emissiveIntensity: 0 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.6, emissive: 0xffc27a, emissiveIntensity: 0 }),
  };
  M.sand.color.setRGB(1.42, 1.36, 1.26);
  M.sandIn.color.setRGB(0.95, 0.9, 0.84);
  M.slate.color.setRGB(0.95, 0.95, 0.92);
  M.conc.color.setRGB(1.05, 1.04, 1.0);
  M.boards.color.setRGB(1.5, 1.3, 1.1);
  M.door.color.setRGB(0.8, 0.6, 0.45);
  M.roof.color.setRGB(1.0, 0.97, 0.94);
  M.tread.color.setRGB(1.05, 1.02, 0.97);
  M.topFloor.color.setRGB(1.0, 0.98, 0.95);

  /* ---- túi hình học theo vật liệu ---- */
  const B = {};
  const put = (k, g, uvs = 0) => (B[k] ||= []).push(uvs ? boxUV(g, uvs) : fix(g));
  const nearKeys = new Set(['tread', 'rail', 'door', 'sandIn', 'topFloor', 'lamp']);

  /* ---- bệ đá + sân: tường đá thót chân (dốc 12%), đáy chôn dưới đất ---- */
  let yBot = yG;
  for (let i = 0; i <= 16; i++)
    for (const [sx, sz] of [
      [1, -1 + i / 8],
      [-1, -1 + i / 8],
      [-1 + i / 8, 1],
      [-1 + i / 8, -1],
    ]) {
      const [wx, wz] = towerW(sx * (P + 0.6), sz * (P + 0.6));
      yBot = Math.min(yBot, mtnH(wx, wz));
    }
  yBot -= 1.2;
  const plinthD = (y) => P + Math.max(0, yG - y) * 0.12;
  for (let s = 0; s < 4; s++) put('slate', wallFace(s, plinthD, yBot, yG - 0.25, [], false, 2.2));
  // mũ tường bệ (bê tông) + mặt sân lát đá
  for (let s = 0; s < 4; s++) put('conc', faceBox(s, 0, yG - 0.14, P - 0.05, 2 * P + 0.3, 0.28, 0.5), 1.6);
  put('pave', new THREE.BoxGeometry(2 * P - 0.4, 0.1, 2 * P - 0.4).translate(0, yG - 0.05, 0), 2.0);
  // tường chắn thấp trên sân ở những cạnh hẫng (đất bên ngoài thấp hơn sân > 0.45 m)
  const segs = [],
    circles = [];
  const seg = (x0, z0, x1, z1, o = {}) => {
    const [ax, az] = towerW(x0, z0),
      [bx, bz] = towerW(x1, z1);
    segs.push({ ax, az, bx, bz, r: o.r ?? 0.06, ...(o.top != null ? { top: o.top } : {}), ...(o.bot != null ? { bot: o.bot } : {}) });
  };
  const parapetRuns = [];
  for (let s = 0; s < 4; s++) {
    let run = null;
    const N = 44;
    for (let i = 0; i <= N; i++) {
      const u = -P + (2 * P * i) / N;
      const [lx, , lz] = fp(s, u, 0, P + 0.8);
      const [wx, wz] = towerW(lx, lz);
      const low = mtnH(wx, wz) < yG - 0.45;
      // chừa lối lên ở mặt cửa (-z) quanh cửa
      const gate = s == 3 && Math.abs(u) < 1.6;
      if (low && !gate) {
        if (!run) run = { s, u0: u };
        run.u1 = u;
      } else if (run) {
        parapetRuns.push(run);
        run = null;
      }
    }
    if (run) parapetRuns.push(run);
  }
  for (const r of parapetRuns) {
    const u0 = Math.max(-P, r.u0 - 0.25),
      u1 = Math.min(P, r.u1 + 0.25),
      len = u1 - u0;
    if (len < 0.6) continue;
    const d = P - 0.2;
    put('slate', faceBox(r.s, (u0 + u1) / 2, yG + 0.4, d, len, 0.8, 0.36), 1.4);
    put('conc', faceBox(r.s, (u0 + u1) / 2, yG + 0.86, d, len + 0.06, 0.12, 0.46), 1.4);
    const a = fp(r.s, u0, 0, d - 0.2),
      b = fp(r.s, u1, 0, d - 0.2);
    seg(a[0], a[2], b[0], b[2], { top: yG + 3 });
  }

  /* ---- thân tháp: mặt ngoài (đá sa thạch khối), mặt trong (đá, sáng hơn), cửa, cửa sổ khe ---- */
  const WIN = []; // {s, u, y}
  for (let s = 0; s < 4; s++)
    for (const yy of [6.2, 13.4, 20.6, 26.4]) {
      const y = yF + yy + (s % 2) * 1.6;
      if (y > yC - 1.6) continue;
      WIN.push({ s, u: 0, y });
    }
  const winHoles = (s) => WIN.filter((w) => w.s == s).map((w) => ({ u0: w.u - 0.21, u1: w.u + 0.21, y0: w.y - 0.6, y1: w.y + 0.6 }));
  const doorHole = { u0: -DOOR_W / 2, u1: DOOR_W / 2, y0: yG - 0.01, y1: yF + DOOR_H };
  const bands = [yF + 10.1, yF + 17.3, yF + 24.0];
  for (let s = 0; s < 4; s++) {
    const holes = winHoles(s);
    // mặt cửa (-z): s=3 -> hướng "phải" t=(-1,0): u = -lx, cửa ở giữa
    if (s == 3) holes.push(doorHole);
    put('sand', wallFace(s, Aof, yG - 0.3, yD - 0.6, holes, false, 2.6, [yC, ...bands]));
    put('sandIn', wallFace(s, () => SA, yF - 0.05, yD - 0.42, holes.map((h) => ({ ...h, u0: h.u0 * (h === doorHole ? 1 : 1), u1: h.u1 })), true, 2.6));
  }
  // gờ bê tông chạy quanh thân (chia tầng)
  for (const y of bands) for (let s = 0; s < 4; s++) put('conc', faceBox(s, 0, y, Aof(y) + 0.06, 2 * Aof(y) + 0.36, 0.26, 0.24), 1.6);
  // ô cửa: má, lanh tô, bậu (bê tông) xuyên bề dày tường + khung viền mặt ngoài; kính tối (sáng về đêm)
  const winGlass = [];
  for (const w of WIN) {
    const d0 = SA,
      d1 = Aof(w.y),
      dm = (d0 + d1) / 2,
      dl = d1 - d0 + 0.02;
    for (const sd of [-1, 1]) put('conc', faceBox(w.s, w.u + sd * 0.235, w.y, dm, 0.05, 1.22, dl), 1);
    put('conc', faceBox(w.s, w.u, w.y + 0.62, dm, 0.52, 0.05, dl), 1);
    put('conc', faceBox(w.s, w.u, w.y - 0.62, dm, 0.52, 0.05, dl), 1);
    put('conc', faceBox(w.s, w.u, w.y + 0.74, d1 + 0.05, 0.86, 0.22, 0.14), 1);
    put('conc', faceBox(w.s, w.u, w.y - 0.7, d1 + 0.06, 0.7, 0.1, 0.2), 1);
    const [nx, nz] = faceN(w.s),
      [tx, tz] = faceT(w.s);
    const g = new THREE.PlaneGeometry(0.42, 1.2);
    g.lookAt(new THREE.Vector3(nx, 0, nz));
    g.translate(nx * (dm + 0.15) + tx * w.u, w.y, nz * (dm + 0.15) + tz * w.u);
    winGlass.push(g);
  }
  // cửa ra vào: má + lanh tô bê tông, ngưỡng đá, vòm khung viền ngoài; cánh cửa gỗ mở vào trong
  {
    const s = 3,
      d0 = SA,
      d1 = A0,
      dm = (d0 + d1) / 2,
      dl = d1 - d0 + 0.04;
    for (const sd of [-1, 1]) {
      put('conc', faceBox(s, sd * (DOOR_W / 2 + 0.03), yF + DOOR_H / 2 - 0.05, dm, 0.06, DOOR_H + 0.1, dl), 1);
      put('conc', faceBox(s, sd * (DOOR_W / 2 + 0.22), yG + (DOOR_H + 0.15) / 2, d1 + 0.08, 0.36, DOOR_H + 0.15, 0.18), 1);
    }
    put('conc', faceBox(s, 0, yF + DOOR_H + 0.25, dm + 0.02, DOOR_W + 0.9, 0.5, dl + 0.24), 1.2);
    put('tread', faceBox(s, 0, yF - 0.08, dm + 0.1, DOOR_W + 0.1, 0.16, dl + 0.2), 1);
    // cánh cửa: bản lề mép trái (nhìn từ ngoài), mở ~95° áp vào vách trong
    const dg = new THREE.BoxGeometry(DOOR_W - 0.06, DOOR_H - 0.05, 0.07),
      duv = dg.attributes.uv;
    for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) * 0.7, duv.getY(i) * 1.3);
    dg.translate((DOOR_W - 0.06) / 2, (DOOR_H - 0.05) / 2, 0);
    dg.rotateY(1.66);
    // gốc bản lề ở (lx = +DOOR_W/2, lz = -SA - 0.05), cửa nhìn từ ngoài: u = -lx
    dg.translate(DOOR_W / 2 - 0.04, yF, -SA + 0.06);
    put('door', dg);
  }
  // sàn sảnh tầng trệt
  put('tread', new THREE.BoxGeometry(2 * SA, 0.16, 2 * SA).translate(0, yF - 0.08, 0), 1.4);

  /* ---- cầu thang đá công-xon: mỗi bậc là khối đá ngàm vào vách, mặt dưới bậc so le; tay vịn thép phía giếng ---- */
  for (const S of STEPS) {
    const w = S.x1 - S.x0,
      d = S.z1 - S.z0,
      th = S.land ? 0.32 : 0.42;
    const g = new THREE.BoxGeometry(w + (S.land ? 0 : S.w % 2 ? 0.02 : 0), th, d + (S.land ? 0 : S.w % 2 ? 0 : 0.02));
    g.translate((S.x0 + S.x1) / 2, S.top - th / 2, (S.z0 + S.z1) / 2);
    put('tread', g, 0.9);
  }
  // tay vịn giếng thang: theo mép trong mỗi đợt (cột mỗi 2 bậc), nối nhau ở góc
  {
    const H = 0.95;
    for (let q = 0; q < NQ; q++) {
      const fl = STEPS.filter((S, i) => Math.floor(i / (NS + 1)) == q && !S.land);
      if (!fl.length) continue;
      const w = fl[0].w;
      const edge = (S) => {
        // điểm giữa mép giáp giếng của bậc
        if (w == 0) return [WELL, (S.z0 + S.z1) / 2];
        if (w == 1) return [(S.x0 + S.x1) / 2, WELL];
        if (w == 2) return [-WELL, (S.z0 + S.z1) / 2];
        return [(S.x0 + S.x1) / 2, -WELL];
      };
      const a = fl[0],
        b = fl[fl.length - 1];
      const [ax, az] = edge(a),
        [bx, bz] = edge(b);
      put('rail', tube([ax, a.top + H, az], [bx, b.top + H, bz], 0.026));
      put('rail', tube([ax, a.top + 0.45, az], [bx, b.top + 0.45, bz], 0.012, 6));
      fl.forEach((S, i) => {
        if (i % 2) return;
        const [x, z] = edge(S);
        put('rail', new THREE.CylinderGeometry(0.018, 0.018, H, 6).translate(x, S.top + H / 2, z));
      });
      // khúc nối ở góc giếng (tới đợt sau)
      const nx = STEPS[(q + 1) * (NS + 1)];
      if (nx && !nx.land) {
        const n = STEPS.filter((S, i) => Math.floor(i / (NS + 1)) == q + 1 && !S.land)[0];
        const corner = w == 0 ? [WELL, WELL] : w == 1 ? [-WELL, WELL] : w == 2 ? [-WELL, -WELL] : [WELL, -WELL];
        put('rail', tube([bx, b.top + H, bz], [corner[0], b.top + RISE + H, corner[1]], 0.026));
        if (n) {
          const nw = n.w;
          const ne = nw == 0 ? [WELL, (n.z0 + n.z1) / 2] : nw == 1 ? [(n.x0 + n.x1) / 2, WELL] : nw == 2 ? [-WELL, (n.z0 + n.z1) / 2] : [(n.x0 + n.x1) / 2, -WELL];
          put('rail', tube([corner[0], b.top + RISE + H, corner[1]], [ne[0], n.top + H, ne[1]], 0.026));
        }
        put('rail', new THREE.CylinderGeometry(0.022, 0.022, H, 6).translate(corner[0], b.top + RISE + H / 2, corner[1]));
      }
    }
  }
  // đèn tường nhỏ ở mỗi chiếu nghỉ (sáng về đêm)
  for (const S of STEPS.filter((S) => S.land)) {
    const cx = (S.x0 + S.x1) / 2,
      cz = (S.z0 + S.z1) / 2;
    const ox = Math.sign(cx) * (SA - 0.06),
      oz = Math.sign(cz) * (SA - 0.06);
    put('lamp', new THREE.BoxGeometry(0.16, 0.24, 0.16).translate(ox, S.top + 2.0, cz * 0.5 + oz * 0.5));
  }

  /* ---- tầng đỉnh: gờ đua (con-xơn đá bê tông), sàn, tường lan can đá, trụ mái, mái ngói đá, cột cờ ---- */
  for (let s = 0; s < 4; s++) {
    // dải gờ liền: yC+0.9..yD (đua tới TOPO)
    put('conc', faceBox(s, 0, yD - 0.3, (A1 + TOPO) / 2, 2 * TOPO, 0.6, TOPO - A1), 1.4);
    // con-xơn bậc cấp dưới gờ
    for (let u = -TOPO + 0.45; u <= TOPO - 0.44; u += 0.85) {
      put('conc', faceBox(s, u, yC + 0.25, (A1 + 3.62) / 2, 0.34, 0.5, 3.62 - A1 + 0.04), 1);
      put('conc', faceBox(s, u, yC + 0.72, (A1 + TOPO) / 2, 0.36, 0.44, TOPO - A1 + 0.04), 1);
    }
  }
  // sàn tầng đỉnh (bê tông, chừa lỗ cầu thang): tấm dưới + lớp mặt
  {
    const slabs = [
      [-SA, SA, WELL, SA],
      [-SA, SA, -SA - 0.001, -SA],
      [-SA, -WELL, -SA, WELL],
      [WELL, SA, -SA, WELL],
    ];
    for (const [x0, x1, z0, z1] of slabs) {
      if (x1 - x0 < 0.01 || z1 - z0 < 0.01) continue;
      put('conc', new THREE.BoxGeometry(x1 - x0, 0.36, z1 - z0).translate((x0 + x1) / 2, yD - 0.24, (z0 + z1) / 2), 1.5);
      put('topFloor', new THREE.BoxGeometry(x1 - x0, 0.06, z1 - z0).translate((x0 + x1) / 2, yD - 0.03, (z0 + z1) / 2), 1.6);
    }
    // vành sàn trên đỉnh tường (từ lòng tháp ra tới tường lan can)
    for (let s = 0; s < 4; s++) put('topFloor', faceBox(s, 0, yD - 0.03, (SA + PI_) / 2, 2 * PI_, 0.06, PI_ - SA), 1.6);
    // lan can quanh lỗ cầu thang ở tầng đỉnh (trừ mép đến cầu thang)
    const H = 1.0,
      y = yD;
    const L = [
      [
        [-WELL, -SA + 0.05],
        [-WELL, WELL],
      ],
      [
        [-WELL, WELL],
        [WELL, WELL],
      ],
      [
        [WELL, WELL],
        [WELL, -WELL],
      ],
    ];
    for (const [[x0, z0], [x1, z1]] of L) {
      put('rail', tube([x0, y + H, z0], [x1, y + H, z1], 0.028));
      put('rail', tube([x0, y + 0.5, z0], [x1, y + 0.5, z1], 0.014, 6));
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.8);
      for (let i = 0; i <= n; i++) put('rail', new THREE.CylinderGeometry(0.022, 0.022, H, 6).translate(x0 + ((x1 - x0) * i) / n, y + H / 2, z0 + ((z1 - z0) * i) / n));
    }
  }
  // tường lan can đá tầng đỉnh: -x, ±z đủ; +x chừa lối ra sàn đua (|z| < hw)
  {
    const t = TOPO - PI_;
    const wall = (s, u0, u1) => {
      put('sand', faceBox(s, (u0 + u1) / 2, yD + PAR_H / 2, (PI_ + TOPO) / 2, u1 - u0, PAR_H, t), 2.2);
      put('conc', faceBox(s, (u0 + u1) / 2, yD + PAR_H + 0.05, (PI_ + TOPO) / 2, u1 - u0 + 0.08, 0.1, t + 0.12), 1.4);
    };
    wall(1, -TOPO, TOPO);
    wall(2, -TOPO, TOPO);
    wall(3, -TOPO, TOPO);
    wall(0, -TOPO, -DK.hw - 0.05);
    wall(0, DK.hw + 0.05, TOPO);
  }
  // trụ đá góc + xà bê tông + mái bốn mái ngói đá + cột cờ
  const PC = 3.1;
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    put('sand', new THREE.BoxGeometry(0.62, yE - yD, 0.62).translate(sx * PC, (yD + yE) / 2, sz * PC), 1.6);
    circles.push({ lx: sx * PC, lz: sz * PC, r: 0.42, y: yD });
  }
  for (let s = 0; s < 4; s++) put('conc', faceBox(s, 0, yE + 0.2, PC, 2 * PC + 0.62, 0.42, 0.56), 1.4);
  const RA = 4.45,
    yEv = yE + 0.15,
    yAp = yE + 2.7;
  {
    const pos = [],
      uv = [],
      pu = [],
      uu = [];
    const tile = 1.4,
      slant = Math.hypot(RA, yAp - yEv);
    for (let s = 0; s < 4; s++) {
      const a = fp(s, -RA, yEv, RA),
        b = fp(s, RA, yEv, RA),
        c = [0, yAp, 0];
      const [nx, nz] = faceN(s);
      const Ptri = [a, b, c];
      // tam giác: dùng pushQuad với điểm thứ 4 trùng đỉnh
      pushQuad(pos, uv, [a, b, c, c], [[-RA / tile, 0], [RA / tile, 0], [0, slant / tile], [0, slant / tile]], [nx, 1, nz]);
      const a2 = fp(s, -RA + 0.05, yEv - 0.1, RA - 0.05),
        b2 = fp(s, RA - 0.05, yEv - 0.1, RA - 0.05),
        c2 = [0, yAp - 0.12, 0];
      pushQuad(pu, uu, [a2, b2, c2, c2], [[-RA / 1.6, 0], [RA / 1.6, 0], [0, slant / 1.6], [0, slant / 1.6]], [-nx, -1, -nz]);
      void Ptri;
      // diềm mái (bê tông) + sống góc (bê tông)
      put('conc', faceBox(s, 0, yEv - 0.08, RA - 0.02, 2 * RA + 0.1, 0.2, 0.08), 1);
      put('conc', bar([...fp(s, RA, yEv + 0.05, RA)], [0, yAp + 0.07, 0], 0.16, 0.12));
    }
    put('roof', geo(pos, uv));
    put('door', geo(pu, uu)); // mặt dưới mái lót ván gỗ
  }
  // cột cờ + quả cầu đầu cột
  const poleTop = yAp + 7.5;
  put('rail', new THREE.CylinderGeometry(0.05, 0.075, poleTop - yAp + 0.2, 10).translate(0, (yAp - 0.2 + poleTop) / 2, 0));
  put('rail', new THREE.SphereGeometry(0.1, 10, 8).translate(0, poleTop + 0.08, 0));
  put('conc', new THREE.CylinderGeometry(0.22, 0.3, 0.35, 10).translate(0, yAp + 0.05, 0), 0.8);

  /* ---- sàn đua: dầm I công-xon xuyên vào sàn đỉnh, thanh chống xiên neo vào thân tháp, ván gỗ, kính ở mũi, lan can thép ---- */
  {
    const st = [];
    const yT = yD - 0.06; // mặt trên dầm (dưới lớp ván)
    for (const z of [-1.6, 0, 1.6]) iBeam(st, 1.2, z == 0 ? GL.x0 - 0.04 : DK.xc + 0.2, yT, z, 0.46, 0.22);
    // dầm biên vát mũi + dầm viền
    const edgePts = [
      [DK.x0, -DK.hw],
      [DK.xc, -DK.hw],
      [DK.x1, -(DK.hw - (DK.x1 - DK.xc))],
      [DK.x1, DK.hw - (DK.x1 - DK.xc)],
      [DK.xc, DK.hw],
      [DK.x0, DK.hw],
    ];
    for (let i = 0; i < edgePts.length - 1; i++) {
      const [x0, z0] = edgePts[i],
        [x1, z1] = edgePts[i + 1];
      st.push(bar([x0, yT - 0.16, z0], [x1, yT - 0.16, z1], 0.08, 0.32));
    }
    // dầm ngang (xà gồ) mỗi ~0.8 m
    for (let x = DK.x0 + 0.5; x < DK.x1 - 0.1; x += 0.8) {
      const h = deckHalf(x);
      if (x > GL.x0 - 0.1 && x < GL.x1 + 0.1) {
        // ô kính: dầm ngang chỉ ở hai bên ô
        for (const sd of [-1, 1]) st.push(new THREE.BoxGeometry(0.1, 0.18, h - GL.hw - 0.1).translate(x, yT - 0.09, sd * (GL.hw + 0.05 + (h - GL.hw - 0.1) / 2)));
      } else st.push(new THREE.BoxGeometry(0.1, 0.18, 2 * h - 0.05).translate(x, yT - 0.09, 0));
    }
    // thanh chống xiên: từ dưới dầm (x ~ 7.6) xuống bản neo trên mặt trước thân tháp (~6.5 m dưới sàn)
    const yA = yD - 6.6,
      xA = Aof(yA) + 0.06;
    for (const z of [-1.6, 1.6]) {
      st.push(bar([7.6, yT - 0.46, z], [xA + 0.15, yA + 0.2, z], 0.26, 0.26));
      st.push(new THREE.BoxGeometry(0.05, 0.7, 0.55).translate(xA + 0.02, yA + 0.25, z)); // bản neo
      st.push(new THREE.BoxGeometry(0.3, 0.3, 0.3).translate(7.6, yT - 0.5, z)); // bản mã đầu chống
    }
    // giằng chéo giữa hai thanh chống
    st.push(bar([5.9, yT - 2.7, -1.55], [3.95 + 0.6, yA + 2.6, 1.55], 0.07, 0.07));
    st.push(bar([5.9, yT - 2.7, 1.55], [3.95 + 0.6, yA + 2.6, -1.55], 0.07, 0.07));
    // bản neo dầm vào gờ tường
    for (const z of [-1.6, 0, 1.6]) st.push(new THREE.BoxGeometry(0.06, 0.6, 0.4).translate(TOPO + 0.02, yD - 0.4, z));
    for (const g of st) put('beam', g, 0.9);

    // ván sàn gỗ (trừ ô kính ở mũi), chạy ngang
    const bw = 0.18;
    for (let x = DK.x0 + bw / 2; x < DK.x1 - 0.02; x += bw + 0.012) {
      const h = deckHalf(x + bw / 2) - 0.02;
      const pieces = x + bw / 2 > GL.x0 && x - bw / 2 < GL.x1 ? [[-h, -GL.hw - 0.06], [GL.hw + 0.06, h]] : [[-h, h]];
      for (const [z0, z1] of pieces) {
        if (z1 - z0 < 0.05) continue;
        const g = new THREE.BoxGeometry(bw, 0.05, z1 - z0).translate(x, yD - 0.025, (z0 + z1) / 2),
          u = g.attributes.uv;
        for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 0.12 + x * 0.37, u.getY(k) * (z1 - z0) * 0.4);
        put('boards', g);
      }
    }
    // kính cường lực ở mũi: 2 tấm + khung thép
    const gw = GL.x1 - GL.x0;
    const gg = [];
    for (const z of [-GL.hw / 2, GL.hw / 2]) {
      const g = new THREE.BoxGeometry(gw - 0.06, 0.04, GL.hw - 0.04).translate((GL.x0 + GL.x1) / 2, yD - 0.03, z),
        u = g.attributes.uv;
      for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 1.2, u.getY(k) * 0.7);
      gg.push(g);
    }
    put('glass', mergeGeometries(gg.map(fix)));
    for (const z of [-GL.hw - 0.03, 0, GL.hw + 0.03]) put('rail', new THREE.BoxGeometry(gw + 0.06, 0.05, 0.06).translate((GL.x0 + GL.x1) / 2, yD - 0.02, z));
    for (const x of [GL.x0 - 0.03, GL.x1 + 0.03]) put('rail', new THREE.BoxGeometry(0.06, 0.05, 2 * GL.hw + 0.12).translate(x, yD - 0.02, 0));

    // lan can thép quanh sàn đua: cột vuông + tay vịn ống + 4 thanh giằng ngang
    const RH = 1.1,
      rp = edgePts.map(([x, z]) => [x, z * 0.985 - Math.sign(z) * 0.04]);
    rp[0][0] = rp[5][0] = DK.x0 + 0.02;
    const railRun = (x0, z0, x1, z1) => {
      put('rail', tube([x0, yD + RH, z0], [x1, yD + RH, z1], 0.032, 10), 0);
      for (const h of [0.15, 0.4, 0.65, 0.9]) put('rail', tube([x0, yD + h, z0], [x1, yD + h, z1], 0.009, 5));
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.1));
      for (let k = 0; k <= n; k++)
        put('rail', new THREE.BoxGeometry(0.05, RH, 0.05).translate(x0 + ((x1 - x0) * k) / n, yD + RH / 2, z0 + ((z1 - z0) * k) / n));
    };
    for (let i = 0; i < rp.length - 1; i++) {
      const [x0, z0] = rp[i],
        [x1, z1] = rp[i + 1];
      // mũi sàn: chừa ô cổng zipline (|z| < ZG, hai cánh cổng dựng ở zipline.js); va chạm vẫn chặn cả đoạn
      if (i == 2) {
        railRun(x0, z0, x1, -ZG);
        railRun(x0, ZG, x1, z1);
      } else railRun(x0, z0, x1, z1);
      seg(x0, z0, x1, z1, { bot: yD - 0.7, top: yD + 3, r: 0.05 });
    }
  }

  /* ---- đèn pha quét (đặt trên xà khung cổng zipline ở mũi sàn đua) + đèn hắt chân tháp ---- */
  const spot = new THREE.Group();
  {
    spot.position.set(ZIP.lx0, yD + ZIP.gy + 0.5, 0.85);
    const body = [
      new THREE.CylinderGeometry(0.27, 0.23, 0.55, 16).rotateZ(Math.PI / 2),
      new THREE.TorusGeometry(0.27, 0.035, 6, 20).rotateY(Math.PI / 2).translate(0.28, 0, 0),
      new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(0, -0.2, 0.3),
      new THREE.BoxGeometry(0.08, 0.5, 0.08).translate(0, -0.2, -0.3),
      new THREE.CylinderGeometry(0.06, 0.06, 0.66, 8).rotateX(Math.PI / 2).translate(0, -0.42, 0),
    ];
    const bm = new THREE.Mesh(mergeGeometries(body.map((g) => boxUV(g, 0.6))), M.lampBody);
    bm.castShadow = true;
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.24, 20).rotateY(Math.PI / 2).translate(0.281, 0, 0), M.lens);
    spot.add(bm, lens);
    // chùm sáng (cộng màu, chỉ ban đêm)
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff0d2, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(9, 170, 24, 1, true).rotateZ(Math.PI / 2).translate(85 + 0.3, 0, 0), beamMat);
    // mờ dần về xa: tô theo toạ độ dọc chùm
    beamMat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying float vBx;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBx=position.x;');
      sh.fragmentShader = 'varying float vBx;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a*=(1.-smoothstep(5.,170.,vBx))*smoothstep(0.,4.,vBx);');
    };
    cone.renderOrder = 2;
    spot.add(cone);
    spot.userData.beamMat = beamMat;
    far.add(spot);
  }
  // đèn hắt chân tháp: hộp đèn trên sân trước 3 mặt (+x, +z, -z) và sau (-x)
  for (let s = 0; s < 4; s++) {
    const u = s == 3 ? 2.2 : 0;
    const [lx, , lz] = fp(s, u, 0, A0 + 0.9);
    put('lampBody', new THREE.BoxGeometry(0.42, 0.22, 0.42).translate(lx, yG + 0.11, lz), 0.5);
    const g = new THREE.CircleGeometry(0.17, 16).rotateX(-Math.PI / 2).translate(lx, yG + 0.225, lz);
    put('lens', g);
    circles.push({ lx, lz, r: 0.32, y: yG });
  }
  void K;

  /* ---- cờ ---- */
  const flagGeo = new THREE.PlaneGeometry(2.1, 1.4, 14, 7);
  flagGeo.translate(1.05 + 0.07, poleTop - 0.85, 0);
  const flagBase = flagGeo.attributes.position.array.slice();
  const fab = pbr('burlap_fabric061', 512);
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTexture(), normalMap: fab.normalMap, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  flagMat.normalScale.set(0.5, 0.5);
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.castShadow = true;
  far.add(flag);

  /* ---- dựng lưới theo vật liệu ---- */
  const winMesh = new THREE.Mesh(mergeGeometries(winGlass.map(fix)), M.win);
  far.add(winMesh);
  for (const k in B) {
    const list = B[k].map((g) => {
      g = fix(g);
      if (!g.attributes.uv) g = boxUV(g, 1);
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
      return g;
    });
    const m = new THREE.Mesh(mergeGeometries(list), M[k]);
    m.name = 'wt-' + k;
    m.castShadow = !['glass', 'lens', 'lamp'].includes(k);
    m.receiveShadow = true;
    (nearKeys.has(k) ? near : far).add(m);
  }

  /* ---- đường mòn lát đá (dải đá trên rãnh đường mòn nhánh) ---- */
  const path = new THREE.Group();
  {
    const T = TRAILS.find((t) => t.name == 'tower');
    if (T) {
      const P_ = T.pts,
        pos = [],
        uv = [],
        idx = [],
        HW = 0.72;
      let s = 0;
      const n = P_.length;
      for (let i = 0; i < n; i++) {
        const a = P_[Math.max(0, i - 1)],
          b = P_[Math.min(n - 1, i + 1)],
          dl = Math.hypot(b.x - a.x, b.z - a.z) || 1,
          nx = -(b.z - a.z) / dl,
          nz = (b.x - a.x) / dl;
        if (i) s += Math.hypot(P_[i].x - P_[i - 1].x, P_[i].z - P_[i - 1].z);
        for (let k = -2; k <= 2; k++) {
          const w = (k / 2) * HW * (1 + 0.08 * Math.sin(i * 0.7 + k));
          const x = P_[i].x + nx * w,
            z = P_[i].z + nz * w;
          // trong sân tháp: đặt bằng mặt sân
          const [lx, lz] = towerL(x, z);
          const y = Math.abs(lx) < P + 0.3 && Math.abs(lz) < P + 0.3 ? yG + 0.01 : mtnH(x, z) + 0.035;
          pos.push(x, y, z);
          uv.push((k / 2) * HW * 0.7, s * 0.7);
        }
      }
      for (let i = 0; i < n - 1; i++)
        for (let k = 0; k < 4; k++) {
          const a = i * 5 + k,
            b = a + 1,
            c = a + 5,
            d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const pm = matte(pbrMat('grey_stone_path', ts, 1, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { sat: 0.55, k: 0.95, moss: 0.25, rough: 0.9, env: 0.3 });
      // mép dải đá hoà vào đất (tối dần + rêu)
      const mesh = new THREE.Mesh(g, pm);
      mesh.receiveShadow = true;
      mesh.name = 'wt-path';
      path.add(mesh);
    }
  }
  scene.add(path);

  scene.add(root);
  root.updateMatrixWorld(true);
  // chân bệ / chân tháp ẩm tối, rêu + dải đất sỏi, cỏ dại ôm chân bệ (groundgrime.js)
  addGrime(root);
  skirtRect('watchtower', TOWER.x, TOWER.z, P + 0.35, P + 0.35, TOWER.th);

  /* ---- đèn tầng đỉnh (đèn điểm, chỉ bật khi lại gần ban đêm) ---- */
  const light = new THREE.PointLight(0xffc988, 0, 22, 2);
  light.position.set(0, yE - 0.5, 0);
  root.add(light);

  /* ---- va chạm (toạ độ thế giới) ---- */
  // mặt ngoài thân tháp (ở chân), chừa cửa
  const A0e = A0 + 0.03;
  const faceSeg = (s, d, u0, u1, o) => {
    const a = fp(s, u0, 0, d),
      b = fp(s, u1, 0, d);
    seg(a[0], a[2], b[0], b[2], o);
  };
  for (let s = 0; s < 4; s++) {
    if (s == 3) {
      faceSeg(s, A0e, -A0e, -DOOR_W / 2, { top: yD - 1 });
      faceSeg(s, A0e, DOOR_W / 2, A0e, { top: yD - 1 });
      faceSeg(s, SA, -SA, -DOOR_W / 2, { top: yD - 0.6, r: 0.05 });
      faceSeg(s, SA, DOOR_W / 2, SA, { top: yD - 0.6, r: 0.05 });
      faceSeg(s, SA, -DOOR_W / 2, DOOR_W / 2, { bot: yF + 1.0, top: yD - 0.6, r: 0.05 });
    } else {
      faceSeg(s, A0e, -A0e, A0e, { top: yD - 1 });
      faceSeg(s, SA, -SA, SA, { top: yD - 0.6, r: 0.05 });
    }
  }
  // chân bệ đá thót (từ dưới dốc không đi lẹm vào tường bệ)
  for (let s = 0; s < 4; s++) faceSeg(s, P + 0.3, -P - 0.3, P + 0.3, { top: yG - 0.8 });
  // má cửa
  for (const sd of [-1, 1]) seg(sd * (DOOR_W / 2), -SA, sd * (DOOR_W / 2), -A0e, { top: yF + 2.6, r: 0.04 });
  // tường lan can đá tầng đỉnh
  for (let s = 1; s < 4; s++) faceSeg(s, PI_, -PI_, PI_, { bot: yD - 0.7, top: yD + 3 });
  faceSeg(0, PI_, -PI_, -DK.hw, { bot: yD - 0.7, top: yD + 3 });
  faceSeg(0, PI_, DK.hw, PI_, { bot: yD - 0.7, top: yD + 3 });
  // mép lỗ cầu thang ở tầng đỉnh (giáp góc -x,-z)
  seg(-WELL, -SA, -WELL, -WELL, { bot: yD - 0.7, top: yD + 3, r: 0.05 });
  const wc = circles.map((c) => {
    const [x, z] = towerW(c.lx, c.lz);
    return { x, z, r: c.r, y: c.y };
  });

  const zone = {
    floor(x, z, feet) {
      const [lx, lz] = towerL(x, z);
      const ax = Math.abs(lx),
        az = Math.abs(lz),
        m = Math.max(ax, az);
      if (m > DK.x1 + 0.5) return null;
      // sàn đua
      if (feet > yD - 1.5 && lx > SA && lx <= DK.x1 && az <= deckHalf(lx)) return yD;
      if (ax < SA && az < SA) {
        let best = yF;
        const lim = feet + 0.45;
        for (const S of STEPS) if (S.top <= lim && S.top > best && lx >= S.x0 && lx <= S.x1 && lz >= S.z0 && lz <= S.z1) best = S.top;
        if (yD <= lim && !inOpening(lx, lz)) best = yD;
        return best;
      }
      if (m < A0 + 0.05) {
        if (feet > yD - 1.5) return m < PI_ + 0.1 ? yD : null;
        return yF; // lối cửa (bề dày tường: chặn bằng block)
      }
      if (ax <= P && az <= P && feet < yG + 4) return yG;
      return null;
    },
    ceil: () => 1e9,
    block(x, z, feet) {
      const [lx, lz] = towerL(x, z);
      const ax = Math.abs(lx),
        az = Math.abs(lz),
        m = Math.max(ax, az);
      if (m > A0 + 0.4) return false;
      // bề dày tường (trừ lối cửa ở tầng trệt); tầng đỉnh: đi được trên đỉnh tường tới lan can đá
      if (m >= SA - 0.02 && m < A0 + 0.04) {
        if (feet > yD - 0.6) return m > PI_ && !(lx > 0 && az < DK.hw);
        if (lz < 0 && az > ax && ax < DOOR_W / 2 && feet < yF + 1.5) return false;
        return true;
      }
      if (m >= SA) return false;
      // giếng thang (trên tầng trệt)
      if (inWell(lx, lz) && feet > yF + 0.6) return true;
      // gầm cầu thang / gầm sàn đỉnh (đầu chạm đáy bậc phía trên)
      for (const S of STEPS) if (S.top > feet + 0.45 && S.top < feet + 2.4 && lx >= S.x0 && lx <= S.x1 && lz >= S.z0 && lz <= S.z1) return true;
      if (yD > feet + 0.45 && yD < feet + 2.2 && !inOpening(lx, lz)) return true;
      return false;
    },
  };

  /* ---- ban đêm + cập nhật ---- */
  let night = 0,
    t = 0;
  const ctr = new THREE.Vector3(TOWER.x, yG + 15, TOWER.z),
    topW = new THREE.Vector3(TOWER.x, yD, TOWER.z);
  function setNight(k) {
    night = k;
    UPL.value = k;
    M.win.emissiveIntensity = 1.6 * k;
    M.lamp.emissiveIntensity = 4 * k;
    M.lens.emissiveIntensity = 6 * k;
    spot.userData.beamMat.opacity = 0.085 * k;
  }
  function update(dt, cam) {
    t += dt;
    const d = cam.position.distanceTo(ctr);
    const isNear = d < 650;
    near.visible = isNear;
    path.visible = d < 380;
    // đèn pha quét chậm (±65°, chu kỳ ~30 s), chúc nhẹ xuống biển
    spot.rotation.set(0, 1.13 * Math.sin(t * 0.21), -0.09);
    light.intensity = night > 0.02 && cam.position.distanceTo(topW) < 160 ? 30 * night : 0;
    // cờ bay: sóng chạy dọc mặt cờ (biên độ tăng dần từ cán)
    if (d < 900) {
      const p = flagGeo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const bx = flagBase[i * 3] - 0.07,
          by = flagBase[i * 3 + 1],
          k = bx / 2.1;
        p.setZ(i, Math.sin(bx * 2.6 - t * 6.2 + by * 0.6) * 0.17 * k + Math.sin(bx * 1.3 - t * 3.1) * 0.08 * k);
        p.setY(i, by - k * k * 0.12);
      }
      p.needsUpdate = true;
      flagGeo.computeVertexNormals();
    }
  }
  return { group: root, path, colliders: { segs, circles: wc }, zones: [zone], setNight, update, stats: { yD, yG, steps: STEPS.length } };
}
/** thông số cho bản đồ / kiểm thử */
export const WT = { yG, yF, yD, SA, A0, P, DK };
