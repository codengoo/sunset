/* Rạn san hô quanh Hòn Ngọc + bãi lặn nam đảo chính:
 *  - đáy biển mới phía tây Hòn Ngọc (lưới 2 m, cát gợn Aerial Beach 01 + nền vụn san hô Coral Ground 02, CC0)
 *  - san hô dựng bằng code (không có model san hô CC0 phù hợp): cành (staghorn), não, bàn, quạt, mềm lay theo dòng,
 *    bọt biển ống, hải quỳ; rong biển + cỏ biển lay; đá CC0 (Rock 07, Namaqualand Boulder 02, Sand Rocks Small 01) phủ tảo;
 *    vỏ ốc Lambis Shell (CC0), sao biển, cầu gai
 *  - mức chi tiết: mỗi loại 2 bộ InstancedMesh (gần: lưới đủ; xa: lưới thưa), danh sách cá thể chọn lại theo vị trí máy quay;
 *    ngoài tầm nhìn dưới nước (~48 m) thì không vẽ. Trên cạn chỉ vẽ phần nông gần bờ (nhìn xuyên nước nông). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIVE_SITES, REEF_GRID, WRECK, floorAt, inCover, reefMeshH } from './divesite.js';
import { mulberry32, rngKit } from './rng.js';
import { WIND, fbm } from './util.js';
import { loadTex } from './texload.js';

const BASE = import.meta.env.BASE_URL + 'assets/';
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _e = new THREE.Euler(),
  _c = new THREE.Color(),
  _up = new THREE.Vector3(0, 1, 0),
  _n = new THREE.Vector3();

/* ================= GLSL dùng chung ================= */
export const N3_GLSL = `float h31(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float f3(vec3 p){return n3(p)*.55+n3(p*2.07+1.7)*.3+n3(p*4.3-3.1)*.15;}
vec3 bumpN(vec3 N,float h,vec3 pos){vec3 dpx=dFdx(pos),dpy=dFdy(pos);float dhx=dFdx(h),dhy=dFdy(h);
 vec3 r1=cross(dpy,N),r2=cross(N,dpx);float det=dot(dpx,r1);vec3 g=sign(det)*(dhx*r1+dhy*r2);return normalize(abs(det)*N-g);}
float holeD(vec3 p,vec4 H){return length(p-H.xyz)/H.w+(n3(p*2.3)-.5)*.5+(n3(p*9.)-.5)*.12;}`;

/** Phủ tảo / tảo vôi hồng / rêu lên mặt hướng lên (đá, xác tàu, đại bác): theo pháp tuyến + vị trí thế giới */
export function algae(mat, { k = 1, dark = 0.8, crust = 1, holes = null, side = null } = {}) {
  const m = mat.clone();
  if (side != null) m.side = side;
  m.roughness = 1;
  m.metalness = Math.min(m.metalness, 0.2);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uAlg = { value: k };
    sh.uniforms.uDark = { value: dark };
    sh.uniforms.uCrust = { value: crust };
    if (holes) sh.uniforms.uHoles = { value: holes };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAWP;varying vec3 vAWN;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
 {mat4 mm=modelMatrix;
 #ifdef USE_INSTANCING
 mm=modelMatrix*instanceMatrix;
 #endif
 vAWP=(mm*vec4(transformed,1.)).xyz;vAWN=normalize(mat3(mm)*objectNormal);}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAWP;varying vec3 vAWN;uniform float uAlg,uDark,uCrust;float aH=0.;\n' + (holes ? `uniform vec4 uHoles[${holes.length}];` : '') + N3_GLSL)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
 ${holes ? `for(int i=0;i<${holes.length};i++){vec4 H=uHoles[i];if(holeD(vAWP,H)<1.)discard;}` : ''}
 {float up=normalize(vAWN).y,n=f3(vAWP*1.7),n2=n3(vAWP*7.3),n3b=n3(vAWP*.55+4.);
  float a=smoothstep(.05,.75,up+(n-.5)*.9)*uAlg;
  vec3 turf=mix(vec3(.11,.11,.06),vec3(.24,.2,.11),n2);
  diffuseColor.rgb*=uDark;
  diffuseColor.rgb=mix(diffuseColor.rgb,turf*(.75+.5*n2),a*.7);
  float cr=smoothstep(.56,.78,n3b+(n2-.5)*.3)*uCrust*(.4+.6*smoothstep(-.6,.3,up));
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.5,.3,.36),vec3(.66,.46,.5),n2),cr*.8);
  float sp=smoothstep(.7,.86,n3(vAWP*3.1+9.))*(1.-a)*uCrust;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.5,.28),sp*.4);
  aH=a*n2*.6+cr*.25+n*.2;}`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal=bumpN(normal,aH*.025,-vViewPosition);');
  };
  m.customProgramCacheKey = () => 'algae' + k + dark + crust + (holes ? holes.length : 0);
  return m;
}

/* Vật liệu san hô: màu đỉnh (vertex color × màu cá thể) + lay theo dòng (thuộc tính sw: 0 gốc .. 1 ngọn) + hoa văn */
const CORAL_VS = `attribute float sw;uniform float uT,uAmp,uFreq,uWave;varying vec3 vOP;varying float vSw;`;
function coralMat({ amp = 0, freq = 1, wave = 0, pattern = 'none', rough = 0.82, side = THREE.FrontSide, map = null, alphaTest = 0, emissive = 0 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: !map, roughness: rough, metalness: 0, side, map, alphaTest, emissive: emissive ? new THREE.Color(1, 1, 1) : 0x000000, emissiveIntensity: emissive });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uT: WIND, uAmp: { value: amp }, uFreq: { value: freq }, uWave: { value: wave } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + CORAL_VS).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
 vOP=position;vSw=sw;
 {vec3 ip=vec3(0.);
 #ifdef USE_INSTANCING
 ip=instanceMatrix[3].xyz;
 #endif
 float ph=uT*uFreq+dot(ip.xz,vec2(.37,.23))-sw*uWave,k=uAmp*sw*sw;
 transformed.x+=(sin(ph)*.75+.3)*k;transformed.z+=(sin(ph*1.63+1.3)*.45+.15)*k;transformed.y-=abs(sin(ph))*k*.25;}`,
    );
    let pat = '';
    if (pattern == 'polyp') pat = 'float pp=n3(vOP*55.);pH=smoothstep(.45,.85,pp);diffuseColor.rgb*=.78+.3*pH;';
    else if (pattern == 'brain')
      pat = `float bn=f3(vOP*6.5)+.3*n3(vOP*19.);float rr=abs(fract(bn*5.)-.5)*2.;pH=smoothstep(.2,.55,rr);
 diffuseColor.rgb*=mix(.62,1.08,pH);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.05,1.,.8),n3(vOP*2.)*.6);`;
    else if (pattern == 'skin') pat = 'float pp=n3(vOP*90.);pH=pp*.6;diffuseColor.rgb*=.85+.25*pp;';
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vOP;varying float vSw;float pH=0.;\n' + N3_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + pat)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n normal=bumpN(normal,pH*${pattern == 'brain' ? '.02' : '.006'},-vViewPosition);`);
  };
  m.customProgramCacheKey = () => 'coral' + pattern + amp + freq + wave + side + !!map + emissive;
  return m;
}
const CORAL_MAT_CACHE = {};

/* ================= dựng lưới (geometry) ================= */
/** Chuẩn hóa: không chỉ mục, bỏ uv, thêm color + sw */
function prep(g, col, swf) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const p = g.attributes.position,
    n = p.count,
    c = new Float32Array(n * 3),
    s = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    _p.fromBufferAttribute(p, i);
    const cc = col(_p, i);
    c[i * 3] = cc[0];
    c[i * 3 + 1] = cc[1];
    c[i * 3 + 2] = cc[2];
    s[i] = swf(_p, i);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('sw', new THREE.BufferAttribute(s, 1));
  return g;
}
const finish = (parts) => {
  const g = mergeGeometries(parts, false);
  g.computeBoundingSphere();
  return g;
};
/** ống thon từ a tới b */
function tube(a, b, r0, r1, seg) {
  const d = _n.subVectors(b, a),
    L = d.length(),
    g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(_q.setFromUnitVectors(_up, d.normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
const rotAway = (K, d, a0, a1) => {
  const ax = new THREE.Vector3(K.r(-1, 1), 0, K.r(-1, 1)).normalize();
  const v = d.clone().applyAxisAngle(ax, K.r(a0, a1));
  v.y = Math.max(v.y, 0.15);
  return v.normalize();
};

/** San hô cành (staghorn / Acropora): nhánh phân đôi, đầu nhánh sáng màu */
function staghorn(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    parts = [],
    seg = lo ? 3 : 6,
    H = 0.9;
  const br = (p, dir, len, r, depth) => {
    const e = p.clone().addScaledVector(dir, len);
    const g = tube(p, e, r, r * 0.8, seg);
    parts.push(prep(g, (v) => { const t = Math.min(1, v.y / H); return [0.55 + 0.45 * t, 0.55 + 0.42 * t, 0.55 + 0.38 * t]; }, (v) => Math.min(1, v.y / H)));
    if (depth == 0) {
      const tip = new THREE.SphereGeometry(r * 0.85, seg, 3);
      tip.translate(e.x, e.y, e.z);
      parts.push(prep(tip, () => [1.15, 1.12, 1.05], (v) => Math.min(1, v.y / H)));
      return;
    }
    const n = depth > 2 ? 2 : K.i(1, 3);
    for (let i = 0; i < n; i++) br(e, rotAway(K, dir, 0.3, 0.75), len * K.r(0.72, 0.95), r * 0.8, depth - 1);
  };
  const nT = K.i(4, 6);
  for (let i = 0; i < nT; i++) {
    const a = (i / nT) * 6.283 + K.r(0, 0.8),
      d = new THREE.Vector3(Math.cos(a) * 0.55, 1, Math.sin(a) * 0.55).normalize();
    br(new THREE.Vector3(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05), d, K.r(0.16, 0.24), 0.04, lo ? 3 : 4);
  }
  return finish(parts);
}
/** San hô não: vòm u nần (hoa văn rãnh mê cung trong shader) */
function brain(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    g = new THREE.SphereGeometry(0.5, lo ? 18 : 44, lo ? 9 : 22, 0, Math.PI * 2, 0, Math.PI * 0.6),
    p = g.attributes.position,
    a = K.r(0, 6),
    b = K.r(0, 6);
  for (let i = 0; i < p.count; i++) {
    _p.fromBufferAttribute(p, i);
    const l = 1 + 0.09 * Math.sin(_p.x * 7 + a) * Math.sin(_p.z * 6 + b) + 0.05 * Math.sin(_p.x * 13 - _p.z * 11 + a);
    p.setXYZ(i, _p.x * l, _p.y * l * 0.72 - 0.06, _p.z * l);
  }
  g.computeVertexNormals();
  return finish([prep(g, (v) => { const t = Math.max(0, v.y) / 0.35; return [0.75 + 0.3 * t, 0.75 + 0.28 * t, 0.7 + 0.25 * t]; }, () => 0)]);
}
/** San hô bàn (table Acropora): chân + mặt bàn mép lượn */
function table(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    parts = [],
    R = 0.75,
    NA = lo ? 18 : 40,
    NR = lo ? 3 : 7,
    H = 0.32;
  parts.push(prep(tube(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.03, H, 0.02), 0.1, 0.07, lo ? 5 : 9), () => [0.6, 0.58, 0.55], () => 0));
  const ph = K.r(0, 6),
    rad = (a) => R * (1 + 0.14 * Math.sin(3 * a + ph) + 0.07 * Math.sin(7 * a - ph)),
    pos = [];
  const P = (a, t) => {
    const r = rad(a) * t;
    return [Math.cos(a) * r, H + 0.04 * t + 0.1 * t * t * t, Math.sin(a) * r];
  };
  for (let j = 0; j < NR; j++)
    for (let i = 0; i < NA; i++) {
      const a0 = (i / NA) * 6.283,
        a1 = ((i + 1) / NA) * 6.283,
        t0 = j / NR,
        t1 = (j + 1) / NR;
      const A = P(a0, t0),
        B = P(a1, t0),
        C = P(a0, t1),
        D = P(a1, t1);
      pos.push(...A, ...C, ...B, ...B, ...C, ...D);
    }
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  top.computeVertexNormals();
  const bot = top.clone();
  { // mặt dưới: lật thứ tự đỉnh, hạ 3 cm
    const p = bot.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1);
      p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
      p.setXYZ(i + 2, x, y, z);
    }
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.035);
    bot.computeVertexNormals();
  }
  parts.push(prep(top, (v) => { const t = Math.hypot(v.x, v.z) / R; return [0.85 + 0.3 * t, 0.85 + 0.25 * t, 0.8 + 0.25 * t]; }, () => 0));
  parts.push(prep(bot, () => [0.45, 0.43, 0.4], () => 0));
  return finish(parts);
}
/** San hô mềm (dạng cây): thân cong, chùm polyp tròn ở ngọn — lay mạnh theo dòng */
function softCoral(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    parts = [],
    H = 0.6;
  const n = K.i(5, 9);
  for (let i = 0; i < n; i++) {
    const a = K.r(0, 6.283),
      lean = K.r(0.1, 0.5);
    let p = new THREE.Vector3(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04),
      d = new THREE.Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(),
      r = K.r(0.03, 0.045);
    const segs = lo ? 2 : 3;
    for (let s = 0; s < segs; s++) {
      const e = p.clone().addScaledVector(d, K.r(0.12, 0.2));
      parts.push(prep(tube(p, e, r, r * 0.8, lo ? 4 : 6), (v) => [0.95, 0.9, 0.88], (v) => Math.min(1, v.y / H)));
      p = e;
      r *= 0.8;
      d = rotAway(K, d, 0.1, 0.35);
    }
    const nb = lo ? 6 : 18;
    for (let b = 0; b < nb; b++) {
      const s = new THREE.IcosahedronGeometry(K.r(0.012, 0.024), lo ? 0 : 1);
      s.translate(p.x + K.r(-0.05, 0.05), p.y + K.r(-0.03, 0.05), p.z + K.r(-0.05, 0.05));
      parts.push(prep(s, () => [1.15, 1.1, 1.1], (v) => Math.min(1, v.y / H)));
    }
  }
  return finish(parts);
}
/** Bọt biển ống: ống rỗng thành dày, miệng loe, lòng tối */
function sponge(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    parts = [],
    n = K.i(3, 6);
  for (let i = 0; i < n; i++) {
    const h = K.r(0.3, 0.85),
      r = K.r(0.05, 0.09),
      prof = [
        new THREE.Vector2(r * 0.9, 0),
        new THREE.Vector2(r * 1.05, h * 0.5),
        new THREE.Vector2(r * 1.25, h),
        new THREE.Vector2(r * 1.05, h + 0.012),
        new THREE.Vector2(r * 0.8, h * 0.96),
        new THREE.Vector2(r * 0.7, h * 0.3),
        new THREE.Vector2(0.001, h * 0.25),
      ];
    const g = new THREE.LatheGeometry(prof, lo ? 7 : 14);
    const a = K.r(0, 6.283),
      off = i ? K.r(0.06, 0.16) : 0,
      tilt = K.r(0, 0.3);
    g.rotateZ(tilt);
    g.rotateY(a);
    g.translate(Math.cos(a) * off, 0, Math.sin(a) * off);
    parts.push(prep(g, (v, j) => { const rr = Math.hypot(v.x - Math.cos(a) * off, v.z - Math.sin(a) * off); return rr < r * 0.95 && v.y > 0.02 ? [0.3, 0.25, 0.25] : [0.9, 0.9, 0.9]; }, (v) => Math.min(1, v.y / 0.85) * 0.4));
  }
  return finish(parts);
}
/** Hải quỳ: thân + đĩa miệng + xúc tu thon dài (lay mạnh, đầu xúc tu sáng) */
function anemone(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    parts = [],
    R = 0.16;
  const base = new THREE.CylinderGeometry(R * 0.9, R, 0.1, lo ? 8 : 16, 1, false);
  base.translate(0, 0.05, 0);
  parts.push(prep(base, () => [0.55, 0.42, 0.45], () => 0));
  const nT = lo ? 36 : 110;
  for (let i = 0; i < nT; i++) {
    const a = K.r(0, 6.283),
      rr = Math.sqrt(K.r(0.05, 1)) * R * 0.95,
      L = K.r(0.12, 0.2),
      p0 = new THREE.Vector3(Math.cos(a) * rr, 0.1, Math.sin(a) * rr),
      out = rr / R,
      d = new THREE.Vector3(Math.cos(a) * (0.3 + out), 1.1 - out * 0.4, Math.sin(a) * (0.3 + out)).normalize(),
      p1 = p0.clone().addScaledVector(d, L * 0.55),
      d2 = d.clone().add(new THREE.Vector3(Math.cos(a), -0.15, Math.sin(a)).multiplyScalar(0.5)).normalize(),
      p2 = p1.clone().addScaledVector(d2, L * 0.45);
    const sw = (v) => Math.min(1, Math.max(0, (v.y - 0.1) / 0.18 + Math.hypot(v.x, v.z) / R - out));
    parts.push(prep(tube(p0, p1, 0.011, 0.009, lo ? 3 : 4), () => [0.9, 0.85, 0.85], sw));
    parts.push(prep(tube(p1, p2, 0.009, 0.004, lo ? 3 : 4), (v) => [1.2, 1.25, 1.05], sw));
  }
  return finish(parts);
}
/** Rong biển (Sargassum): vài dải lá dài uốn, lay theo sóng chạy dọc thân */
function seaweed(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    parts = [],
    n = K.i(3, 6),
    S = lo ? 5 : 12;
  for (let k = 0; k < n; k++) {
    const L = K.r(0.6, 1.7),
      w = K.r(0.02, 0.045),
      a0 = K.r(0, 6.283),
      ox = K.r(-0.1, 0.1),
      oz = K.r(-0.1, 0.1),
      tw = K.r(1, 3),
      pos = [];
    const P = (t, s) => {
      const a = a0 + t * tw,
        ww = w * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08)) * (0.7 + 0.3 * Math.sin(t * 17 + k));
      return [ox + Math.cos(a) * ww * s + Math.sin(t * 4 + k) * 0.05 * t, t * L, oz + Math.sin(a) * ww * s];
    };
    for (let i = 0; i < S; i++) {
      const t0 = i / S,
        t1 = (i + 1) / S;
      const A = P(t0, -1),
        B = P(t0, 1),
        C = P(t1, -1),
        D = P(t1, 1);
      pos.push(...A, ...B, ...C, ...B, ...D, ...C);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    parts.push(prep(g, (v) => { const t = v.y / L; return [0.75 + 0.3 * t, 0.8 + 0.25 * t, 0.6 + 0.2 * t]; }, (v) => v.y / 1.7));
  }
  return finish(parts);
}
/** Cụm cỏ biển: lá dẹt mảnh */
function seagrass(seed) {
  const K = rngKit(mulberry32(seed)),
    pos = [],
    n = 9;
  for (let k = 0; k < n; k++) {
    const h = K.r(0.18, 0.42),
      w = K.r(0.008, 0.013),
      a = K.r(0, 3.14),
      ox = K.r(-0.08, 0.08),
      oz = K.r(-0.08, 0.08),
      bend = K.r(-0.08, 0.08),
      ca = Math.cos(a),
      sa = Math.sin(a);
    for (let i = 0; i < 3; i++) {
      const t0 = i / 3,
        t1 = (i + 1) / 3,
        w0 = w * (1 - t0 * 0.6),
        w1 = w * (1 - t1 * 0.6),
        b0 = bend * t0 * t0,
        b1 = bend * t1 * t1;
      const A = [ox - ca * w0 + sa * b0, t0 * h, oz - sa * w0 - ca * b0],
        B = [ox + ca * w0 + sa * b0, t0 * h, oz + sa * w0 - ca * b0],
        C = [ox - ca * w1 + sa * b1, t1 * h, oz - sa * w1 - ca * b1],
        D = [ox + ca * w1 + sa * b1, t1 * h, oz + sa * w1 - ca * b1];
      pos.push(...A, ...B, ...C, ...B, ...D, ...C);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return finish([prep(g, (v) => { const t = v.y / 0.42; return [0.7 + 0.4 * t, 0.85 + 0.3 * t, 0.6 + 0.2 * t]; }, (v) => v.y / 0.42)]);
}
/** Sao biển 5 cánh: vòm thấp, cánh thon */
function starfish(lo) {
  const NA = lo ? 30 : 80,
    NR = lo ? 3 : 6,
    R = 0.5,
    pos = [];
  const rad = (a) => R * (0.26 + 0.74 * Math.pow(0.5 + 0.5 * Math.cos(5 * a), 1.6));
  const P = (a, t) => {
    const r = rad(a) * t;
    return [Math.cos(a) * r, 0.11 * (1 - t * t) * (0.5 + 0.5 * rad(a) / R) + 0.01, Math.sin(a) * r];
  };
  for (let j = 0; j < NR; j++)
    for (let i = 0; i < NA; i++) {
      const a0 = (i / NA) * 6.283,
        a1 = ((i + 1) / NA) * 6.283;
      const A = P(a0, j / NR),
        B = P(a1, j / NR),
        C = P(a0, (j + 1) / NR),
        D = P(a1, (j + 1) / NR);
      pos.push(...A, ...C, ...B, ...B, ...C, ...D);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return finish([prep(g, (v) => { const t = Math.hypot(v.x, v.z) / R; return [1 - 0.25 * t, 1 - 0.3 * t, 1 - 0.3 * t]; }, () => 0)]);
}
/** Cầu gai: thân tròn + gai dài */
function urchin(seed, lo) {
  const K = rngKit(mulberry32(seed)),
    parts = [];
  const b = new THREE.IcosahedronGeometry(0.05, lo ? 0 : 1);
  b.scale(1, 0.75, 1);
  b.translate(0, 0.035, 0);
  parts.push(prep(b, () => [0.5, 0.45, 0.5], () => 0));
  const n = lo ? 14 : 46;
  for (let i = 0; i < n; i++) {
    const d = new THREE.Vector3(K.r(-1, 1), K.r(-0.1, 1), K.r(-1, 1)).normalize(),
      a = d.clone().multiplyScalar(0.04).add(new THREE.Vector3(0, 0.035, 0)),
      e = a.clone().addScaledVector(d, K.r(0.08, 0.16));
    parts.push(prep(tube(a, e, 0.0045, 0.0008, 3), () => [1, 1, 1], () => 0));
  }
  return finish(parts);
}
/** Quạt biển (gorgonian): tấm phẳng, texture mạng nhánh vẽ canvas (alpha) */
let fanTex = null;
function fanTexture() {
  if (fanTex) return fanTex;
  const N = 512,
    c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'),
    K = rngKit(mulberry32(77));
  g.lineCap = 'round';
  const tips = [];
  const br = (x, y, a, len, w, d) => {
    const x2 = x + Math.cos(a) * len,
      y2 = y + Math.sin(a) * len;
    g.strokeStyle = `rgba(255,255,255,1)`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo((x + x2) / 2 + K.r(-6, 6), (y + y2) / 2 + K.r(-6, 6), x2, y2);
    g.stroke();
    tips.push([x2, y2]);
    if (d <= 0 || y2 < 12) return;
    const n = d > 4 ? 2 : K.i(1, 2);
    for (let i = 0; i < n; i++) br(x2, y2, a + K.r(-0.55, 0.55) + (i - 0.5) * 0.5, len * K.r(0.7, 0.92), Math.max(1.2, w * 0.72), d - 1);
  };
  br(N / 2, N, -Math.PI / 2, 70, 14, 7);
  br(N / 2, N - 40, -Math.PI / 2 - 0.6, 60, 9, 6);
  br(N / 2, N - 40, -Math.PI / 2 + 0.6, 60, 9, 6);
  // mạng lưới nối ngang giữa các nhánh gần nhau
  g.lineWidth = 1.4;
  for (let i = 0; i < 2600; i++) {
    const a = tips[K.i(0, tips.length - 1)],
      b = tips[K.i(0, tips.length - 1)],
      d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (d < 8 || d > 34) continue;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0] + K.r(-2, 2), b[1] + K.r(-2, 2));
    g.stroke();
  }
  // polyp lấm tấm
  g.fillStyle = 'rgba(255,240,230,1)';
  for (const [x, y] of tips) for (let k = 0; k < 3; k++) g.fillRect(x + K.r(-3, 3), y + K.r(-3, 3), 2, 2);
  fanTex = new THREE.CanvasTexture(c);
  fanTex.colorSpace = THREE.SRGBColorSpace;
  fanTex.anisotropy = 4;
  return fanTex;
}
function fanGeo(lo) {
  const g = new THREE.PlaneGeometry(1.3, 1.1, lo ? 2 : 6, lo ? 2 : 6);
  g.translate(0, 0.55, 0);
  const p = g.attributes.position,
    s = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    s[i] = p.getY(i) / 1.1;
    p.setZ(i, Math.sin(p.getX(i) * 2.2) * 0.06 + p.getY(i) * p.getY(i) * 0.04);
  }
  g.computeVertexNormals();
  g.setAttribute('sw', new THREE.BufferAttribute(s, 1));
  return g;
}

/* ================= tập cá thể + LOD ================= */
/** Một loại vật: 2 InstancedMesh (gần / xa), danh sách cá thể chọn lại theo máy quay */
class Field {
  constructor(group, geoHi, geoLo, mat, items, { near = 16, far = 46, shadow = false, matLo = null } = {}) {
    this.items = items;
    this.near2 = near * near;
    this.far2 = far * far;
    const n = items.length;
    this.hi = new THREE.InstancedMesh(geoHi, mat, n);
    this.lo = geoLo ? new THREE.InstancedMesh(geoLo, matLo || mat, n) : null;
    for (const m of [this.hi, this.lo]) {
      if (!m) continue;
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (items[0] && items[0].c) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      group.add(m);
    }
    this.mats = new Float32Array(n * 16);
    items.forEach((it, i) => {
      _q.setFromEuler(_e.set(it.tx || 0, it.rot || 0, it.tz || 0, 'YXZ'));
      if (it.nrm) _q.premultiply(new THREE.Quaternion().setFromUnitVectors(_up, it.nrm));
      _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.s, it.sy || it.s, it.s));
      _m.toArray(this.mats, i * 16);
    });
  }
  update(cx, cy, cz, under) {
    const H = this.hi,
      L = this.lo,
      hm = H.instanceMatrix.array,
      lm = L && L.instanceMatrix.array,
      hc = H.instanceColor && H.instanceColor.array,
      lc = L && L.instanceColor && L.instanceColor.array;
    let nh = 0,
      nl = 0;
    const far2 = under ? this.far2 : Math.min(this.far2, 60 * 60);
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!under && !it.shallow) continue;
      const dx = it.x - cx,
        dy = it.y - cy,
        dz = it.z - cz,
        d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > far2) continue;
      if (d2 < this.near2 || !L) {
        hm.set(this.mats.subarray(i * 16, i * 16 + 16), nh * 16);
        if (hc) hc.set(it.c, nh * 3);
        nh++;
      } else {
        lm.set(this.mats.subarray(i * 16, i * 16 + 16), nl * 16);
        if (lc) lc.set(it.c, nl * 3);
        nl++;
      }
    }
    H.count = nh;
    H.instanceMatrix.needsUpdate = true;
    if (hc) H.instanceColor.needsUpdate = true;
    if (L) {
      L.count = nl;
      L.instanceMatrix.needsUpdate = true;
      if (lc) L.instanceColor.needsUpdate = true;
    }
  }
}

/* ================= bố cục ================= */
const CAFE_DECK = { x: -172, z: 170, r: 14 };
const BRIDGE_SEG = [0.02, 67.3, -88.9, 143.4];
function segD(x, z, [ax, az, bx, bz]) {
  const vx = bx - ax,
    vz = bz - az,
    t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(x - ax - vx * t, z - az - vz * t);
}
/** Bản đồ độ cao đáy (lưới 2 m) quanh một điểm lặn: tra nhanh cho bố cục + cá */
export function floorGrid(S, pad = 50) {
  const R = S.r + pad,
    c = 2,
    N = Math.ceil((2 * R) / c) + 1,
    x0 = S.x - R,
    z0 = S.z - R,
    h = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) h[j * N + i] = floorAt(x0 + i * c, z0 + j * c);
  const at = (x, z) => {
    const fx = Math.min(N - 1.001, Math.max(0, (x - x0) / c)),
      fz = Math.min(N - 1.001, Math.max(0, (z - z0) / c)),
      i = Math.floor(fx),
      j = Math.floor(fz),
      u = fx - i,
      v = fz - j,
      k = j * N + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + N] * (1 - u) + h[k + N + 1] * u) * v;
  };
  return { at, x0, z0, N, c };
}
/** độ sâu tối thiểu để không chạm cấu trúc người khác: quán cà phê (sàn trên cọc), cầu gỗ */
const blockedSpot = (x, z) => Math.hypot(x - CAFE_DECK.x, z - CAFE_DECK.z) < CAFE_DECK.r || segD(x, z, BRIDGE_SEG) < 7 || Math.hypot(x - WRECK.x, z - WRECK.z) < 10;

/** Mật độ rạn: gò san hô theo nhiễu + dải rạn viền quanh đảo (sâu 2–9 m) */
function reefDensity(x, z, depth) {
  const m = fbm(x * 0.028 + 5.3, z * 0.028 - 2.1),
    patch = Math.min(1, Math.max(0, (m - 0.42) * 6)),
    fringe = Math.exp(-Math.pow((depth - 5) / 3.2, 2));
  return Math.min(1, patch * 0.85 + fringe * 0.45) * (depth > 1.4 ? 1 : 0);
}

/* bảng màu san hô thật (đã chỉnh cho ánh sáng dưới nước) */
const PAL = {
  stag: ['#b89a7a', '#9f7fb8', '#c9a56d', '#7fa4b8', '#c98a8a', '#a8b87a'],
  brain: ['#a89a5a', '#8d9b62', '#b08a5c', '#7d8c6e', '#b9a26c'],
  table: ['#9aa08a', '#8fa3ad', '#b09878', '#a6927f'],
  soft: ['#e06a8a', '#f08a5a', '#c860c0', '#f0b050', '#e05050', '#9070e0'],
  sponge: ['#e07a30', '#8a4fb0', '#d8b030', '#c04060', '#5a70c0'],
  fan: ['#a03070', '#c04838', '#e09030', '#7a3aa0', '#d8c050'],
  anem: ['#c070a0', '#90c070', '#e0a070', '#d06080'],
  weed: ['#9a9440', '#86983f', '#a8903f', '#7f9a50'],
  grass: ['#4f7a3a', '#5f8040', '#6a7a3a'],
  star: ['#e06a30', '#c83a30', '#3a60c0', '#8040a0', '#e0a040'],
  urch: ['#2a1a2a', '#3a2030', '#1a1a1a'],
};
const col = (K, arr, v = 0.12) => {
  _c.set(K.pick(arr));
  _c.offsetHSL(K.r(-0.02, 0.02), K.r(-v, v), K.r(-v, v));
  return [_c.r, _c.g, _c.b];
};

/** Dựng rạn cho mọi điểm lặn. models: { rock_07, namaqualand_boulder_02, sand_rocks_small_01, lambis_shell } (có thể thiếu) */
export function buildReef(scene, { quality = 'mid', models = {}, extra = {} } = {}) {
  const group = new THREE.Group();
  group.name = 'reef';
  scene.add(group);
  const k = quality == 'low' ? 0.5 : 1;
  const fields = [],
    colliders = []; // đá lớn: hình cầu va chạm khi bơi
  const L = {}; // danh sách cá thể theo loại
  for (const key of ['stag', 'brain', 'table', 'soft', 'sponge', 'fan', 'anem', 'weed', 'grass', 'star', 'urch', 'rock', 'boulder', 'pebble', 'shell']) L[key] = [];
  const grids = {},
    bommies = [];
  for (const S of DIVE_SITES) {
    const G = (grids[S.id] = floorGrid(S)),
      K = rngKit(mulberry32(S.id == 'honngoc' ? 4242 : 917)),
      big = S.id == 'honngoc',
      R = S.r + 22,
      area = (Math.PI * R * R) / (Math.PI * 154 * 154);
    const N = (n) => Math.round(n * k * (big ? 1 : 0.4 / area) * area);
    const nrmAt = (x, z) => _n.set(G.at(x - 0.6, z) - G.at(x + 0.6, z), 1.2, G.at(x, z - 0.6) - G.at(x, z + 0.6)).normalize().clone();
    /** rải n cá thể theo điều kiện (độ sâu, mật độ rạn) */
    const scatter = (key, n, { d0 = 1.5, d1 = 18, dens = 1, sMin = 0.7, sMax = 1.3, pal = null, tilt = 0.6, sink = 0.04, extra = null }) => {
      let tries = 0,
        got = 0;
      while (got < n && tries++ < n * 40) {
        const a = K.r(0, 6.283),
          r = Math.sqrt(K.r(0, 1)) * R,
          x = S.x + Math.cos(a) * r,
          z = S.z + Math.sin(a) * r;
        if (blockedSpot(x, z)) continue;
        const y = G.at(x, z),
          depth = -y;
        if (depth < d0 || depth > d1) continue;
        const dn = reefDensity(x, z, depth);
        if (dens > 0 ? K.r(0, 1) > dn * dens : K.r(0, 1) < dn * -dens) continue;
        const s = K.r(sMin, sMax),
          it = { x, y: y - sink * s, z, s, rot: K.r(0, 6.283), shallow: depth < 5.5 && inCover(x, z) };
        const nn = nrmAt(x, z);
        it.nrm = new THREE.Vector3().lerpVectors(_up, nn, tilt).normalize();
        if (pal) it.c = col(K, pal);
        if (extra) extra(it, K);
        L[key].push(it);
        got++;
      }
    };
    scatter('stag', N(260), { d0: 1.6, d1: 15, sMin: 0.6, sMax: 1.7, pal: PAL.stag, tilt: 0.3 });
    scatter('brain', N(90), { d0: 1.8, d1: 16, sMin: 0.5, sMax: 1.6, pal: PAL.brain, tilt: 0.7, sink: 0.08 });
    scatter('table', N(50), { d0: 2.5, d1: 14, sMin: 0.7, sMax: 1.6, pal: PAL.table, tilt: 0.25 });
    scatter('soft', N(120), { d0: 2.2, d1: 18, sMin: 0.6, sMax: 1.3, pal: PAL.soft, tilt: 0.4 });
    scatter('sponge', N(70), { d0: 3, d1: 18, sMin: 0.7, sMax: 1.4, pal: PAL.sponge, tilt: 0.3 });
    scatter('fan', N(70), { d0: 3.5, d1: 18, sMin: 0.6, sMax: 1.5, pal: PAL.fan, tilt: 0.2, sink: 0.02 });
    scatter('anem', N(14), { d0: 1.8, d1: 12, sMin: 0.8, sMax: 1.5, pal: PAL.anem, tilt: 0.6 });
    scatter('weed', N(520), { d0: 1.2, d1: 12, dens: 0.6, sMin: 0.6, sMax: 1.4, pal: PAL.weed, tilt: 0.2 });
    scatter('grass', N(4200), { d0: 1.0, d1: 7, dens: -0.8, sMin: 0.7, sMax: 1.4, pal: PAL.grass, tilt: 0.5 });
    scatter('star', N(150), { d0: 1.2, d1: 16, dens: -0.5, sMin: 0.12, sMax: 0.24, pal: PAL.star, tilt: 0.9, sink: 0 });
    scatter('urch', N(170), { d0: 1.5, d1: 15, sMin: 0.8, sMax: 1.4, pal: PAL.urch, tilt: 0.8, sink: 0 });
    scatter('rock', N(170), { d0: 1.4, d1: 18, dens: 0.8, sMin: 0.5, sMax: 1.6, tilt: 0.4, sink: 0.25, extra: (it, K) => ((it.tx = K.r(-0.3, 0.3)), (it.tz = K.r(-0.3, 0.3))) });
    scatter('boulder', N(46), { d0: 2.5, d1: 18, dens: 0.7, sMin: 0.6, sMax: 1.5, tilt: 0.3, sink: 0.4 });
    scatter('pebble', N(240), { d0: 1.0, d1: 16, dens: -0.6, sMin: 0.6, sMax: 1.5, tilt: 0.8, sink: 0.03 });
    scatter('shell', N(130), { d0: 1.0, d1: 16, dens: -0.4, sMin: 0.5, sMax: 0.9, tilt: 0.9, sink: 0.02, extra: (it, K) => (it.tz = K.r(-0.2, 0.2)) });
    /* gò san hô (bommie): lõi đá phủ tảo + san hô dày đặc mọc trên vòm, cá tụ quanh */
    const rockH = models.rock_07 ? models.rock_07.size.y : 1;
    const nB = N(150);
    let tries = 0;
    while (bommies.filter((b) => b.site == S.id).length < nB && tries++ < nB * 60) {
      const a = K.r(0, 6.283),
        r = Math.sqrt(K.r(0, 1)) * (S.r + 10),
        x = S.x + Math.cos(a) * r,
        z = S.z + Math.sin(a) * r;
      if (blockedSpot(x, z)) continue;
      const fy = G.at(x, z),
        depth = -fy;
      if (depth < 2.4 || depth > 16) continue;
      if (K.r(0, 1) > reefDensity(x, z, depth) * 1.2 + 0.08) continue;
      if (bommies.some((b) => Math.hypot(b.x - x, b.z - z) < b.R + 3)) continue;
      const R = K.r(1.6, 4.2),
        H = Math.min(depth - 1.3, K.r(0.5, 1.5) * (0.6 + R / 6));
      const B = { site: S.id, x, z, y: fy, R, H };
      bommies.push(B);
      colliders.push({ x, y: fy + H * 0.2, z, r: R * 0.62 });
      const dome = (px, pz) => {
        const d = Math.hypot(px - x, pz - z) / R;
        return G.at(px, pz) + (d < 1 ? H * (1 - d * d) : 0);
      };
      // lõi đá: vài tảng dẹt chồng
      const nr = 2 + Math.round(R);
      for (let i = 0; i < nr; i++) {
        const aa = K.r(0, 6.283),
          rr = K.r(0, 0.55) * R,
          px = x + Math.cos(aa) * rr,
          pz = z + Math.sin(aa) * rr,
          sc = (R * K.r(0.45, 0.75)) / Math.max(0.5, rockH);
        L.rock.push({ x: px, y: dome(px, pz) - H * 0.55, z: pz, s: sc, sy: (sc * H) / Math.max(0.6, R * 0.5), rot: K.r(0, 6.283), tx: K.r(-0.2, 0.2), tz: K.r(-0.2, 0.2), shallow: depth < 5.5 && inCover(px, pz) });
      }
      const put = (key, n, sMin, sMax, rad = 1.05, sink = 0.05, tilt = 0.5) => {
        for (let i = 0; i < n; i++) {
          const aa = K.r(0, 6.283),
            rr = Math.sqrt(K.r(0, 1)) * R * rad,
            px = x + Math.cos(aa) * rr,
            pz = z + Math.sin(aa) * rr,
            py = dome(px, pz),
            dd = Math.min(1, rr / R),
            nn = _n.set((px - x) / R, 1.2, (pz - z) / R).normalize();
          const sc = K.r(sMin, sMax);
          L[key].push({
            x: px,
            y: py - sink * sc,
            z: pz,
            s: sc,
            rot: K.r(0, 6.283),
            nrm: new THREE.Vector3().lerpVectors(_up, dd < 1 ? nn : nrmAt(px, pz), tilt).normalize(),
            c: PAL[key] ? col(K, PAL[key]) : undefined,
            shallow: depth < 5.5 && inCover(px, pz),
          });
        }
      };
      put('stag', K.i(5, 13), 0.5, 1.4, 0.95, 0.06, 0.25);
      put('brain', K.i(2, 5), 0.4, 1.2, 0.9, 0.1, 0.6);
      if (depth > 3) put('table', K.i(0, 2), 0.6, 1.3, 0.8, 0.05, 0.2);
      put('soft', K.i(3, 8), 0.5, 1.1, 1.0, 0.04, 0.4);
      if (depth > 3) put('sponge', K.i(1, 4), 0.6, 1.2, 1.0, 0.05, 0.3);
      if (depth > 4) put('fan', K.i(0, 3), 0.6, 1.3, 1.0, 0.02, 0.2);
      if (K.r(0, 1) < 0.3) put('anem', 1, 0.9, 1.4, 0.6, 0.03, 0.5);
      put('weed', K.i(1, 4), 0.6, 1.2, 1.25, 0.02, 0.2);
      put('urch', K.i(2, 6), 0.8, 1.3, 1.3, 0, 0.7);
      put('star', K.i(0, 2), 0.12, 0.22, 1.35, 0, 0.9);
    }
  }
  // vật mọc thêm (san hô / bọt biển trên xác tàu): màu theo bảng của loại
  {
    const K = rngKit(mulberry32(555));
    for (const [key, list] of Object.entries(extra))
      for (const it of list) {
        if (PAL[key]) it.c = col(K, PAL[key]);
        L[key].push(it);
      }
  }
  // san hô: hai biến thể lưới mỗi loại, cá thể chia đều; LOD gần / xa
  const mk = (key, makers, opts, mat, matLo) => {
    const items = L[key],
      n = makers.length;
    makers.forEach(([hi, lo], v) => {
      const its = items.filter((_, i) => i % n == v);
      if (its.length) fields.push(new Field(group, hi, lo, mat, its, { ...opts, matLo }));
    });
  };
  const M = (key, o) => CORAL_MAT_CACHE[key] || (CORAL_MAT_CACHE[key] = coralMat(o));
  mk('stag', [11, 12, 13].map((s) => [staghorn(s, false), staghorn(s, true)]), { near: 14, far: 46, shadow: true }, M('stag', { amp: 0.004, freq: 0.9, pattern: 'polyp', rough: 0.78 }));
  mk('brain', [21, 22].map((s) => [brain(s, false), brain(s, true)]), { near: 16, far: 48, shadow: true }, M('brain', { pattern: 'brain', rough: 0.85 }));
  mk('table', [31, 32].map((s) => [table(s, false), table(s, true)]), { near: 16, far: 48, shadow: true }, M('table', { pattern: 'polyp', rough: 0.8, side: THREE.FrontSide }));
  mk('soft', [41, 42, 43].map((s) => [softCoral(s, false), softCoral(s, true)]), { near: 12, far: 40 }, M('soft', { amp: 0.09, freq: 1.3, wave: 2, pattern: 'skin', rough: 0.65, emissive: 0.06 }));
  mk('sponge', [51, 52].map((s) => [sponge(s, false), sponge(s, true)]), { near: 14, far: 44, shadow: true }, M('sponge', { amp: 0.01, freq: 0.7, pattern: 'polyp', rough: 0.9 }));
  {
    const fm = M('fan', { amp: 0.06, freq: 0.8, wave: 1, map: fanTexture(), alphaTest: 0.45, side: THREE.DoubleSide, rough: 0.75 });
    mk('fan', [[fanGeo(false), fanGeo(true)]], { near: 16, far: 44 }, fm);
  }
  mk('anem', [61, 62].map((s) => [anemone(s, false), anemone(s, true)]), { near: 12, far: 34 }, M('anem', { amp: 0.12, freq: 1.6, wave: 3, rough: 0.55, emissive: 0.12 }));
  mk('weed', [71, 72, 73].map((s) => [seaweed(s, false), seaweed(s, true)]), { near: 14, far: 40 }, M('weed', { amp: 0.32, freq: 1.0, wave: 2.5, side: THREE.DoubleSide, rough: 0.7 }));
  mk('grass', [[seagrass(81), null], [seagrass(82), null]], { near: 26, far: 26 }, M('grass', { amp: 0.18, freq: 1.4, wave: 1.5, side: THREE.DoubleSide, rough: 0.8 }));
  mk('star', [[starfish(false), starfish(true)]], { near: 10, far: 26 }, M('star', { pattern: 'polyp', rough: 0.85 }));
  mk('urch', [91, 92].map((s) => [urchin(s, false), urchin(s, true)]), { near: 8, far: 24 }, M('urch', { rough: 0.5 }));
  // model CC0: đá phủ tảo, vỏ ốc
  const modelField = (key, model, opts, algaeOpt) => {
    if (!model || !L[key].length) return;
    for (const p of model.parts) {
      const mat = algaeOpt ? algae(p.mat, algaeOpt) : p.mat;
      fields.push(new Field(group, p.geo, null, mat, L[key], opts));
    }
  };
  modelField('rock', models.rock_07, { near: 52, far: 52, shadow: true }, { k: 0.8, dark: 0.72, crust: 0.5 });
  modelField('boulder', models.namaqualand_boulder_02, { near: 56, far: 56, shadow: true }, { k: 1, dark: 0.7 });
  modelField('pebble', models.sand_rocks_small_01, { near: 22, far: 22 }, { k: 0.6, dark: 0.85, crust: 0.4 });
  modelField('shell', models.lambis_shell, { near: 14, far: 14 }, null);
  for (const it of L.boulder) colliders.push({ x: it.x, y: it.y + 0.9 * it.s, z: it.z, r: 1.4 * it.s });

  // đáy biển mới phía tây Hòn Ngọc
  const floor = buildFloor(quality);
  floor.visible = false;
  scene.add(floor);

  let last = null;
  return {
    group,
    floor,
    colliders,
    grids,
    bommies,
    /** anemone: chỗ cá hề ở */
    anemones: L.anem.map((it) => ({ x: it.x, y: it.y + 0.15 * it.s, z: it.z })),
    count: Object.fromEntries(Object.entries(L).map(([a, b]) => [a, b.length])),
    /** chọn lại cá thể theo máy quay (gọi thưa: khi đi được > 1.5 m hoặc đổi trên / dưới nước) */
    update(cam, under, near) {
      group.visible = near;
      floor.visible = near && under;
      if (!near) return;
      const p = cam.position;
      if (last && last.under == under && Math.abs(p.x - last.x) + Math.abs(p.y - last.y) + Math.abs(p.z - last.z) < 1.5) return;
      last = { x: p.x, y: p.y, z: p.z, under };
      for (const f of fields) f.update(p.x, p.y, p.z, under);
    },
    stats() {
      let calls = 0,
        inst = 0;
      group.traverse((o) => o.isInstancedMesh && o.count && (calls++, (inst += o.count)));
      return { calls, inst };
    },
    dispose() {
      scene.remove(group, floor);
      group.traverse((o) => o.isInstancedMesh && o.dispose());
      floor.geometry.dispose();
    },
  };
}

/* ================= đáy biển mới ================= */
function buildFloor(quality) {
  const { x0, x1, z0, z1, cell } = REEF_GRID,
    NX = Math.round((x1 - x0) / cell) + 1,
    NZ = Math.round((z1 - z0) / cell) + 1,
    pos = new Float32Array(NX * NZ * 3),
    uv = new Float32Array(NX * NZ * 2),
    rub = new Float32Array(NX * NZ),
    inside = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i,
        x = x0 + i * cell,
        z = z0 + j * cell,
        y = reefMeshH(x, z);
      pos.set([x, y, z], k * 3);
      uv.set([x / 7, z / 7], k * 2);
      inside[k] = inCover(x, z, cell * 1.5) ? 1 : 0;
      rub[k] = Math.min(1, reefDensity(x, z, -y) * 1.3);
    }
  const idx = [];
  for (let j = 0; j < NZ - 1; j++)
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i,
        b = a + 1,
        c = a + NX,
        d = c + 1;
      if (inside[a] && inside[b] && inside[c] && inside[d]) continue;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('rub', new THREE.BufferAttribute(rub, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const sz = quality == 'low' ? 512 : 1024,
    tl = new THREE.TextureLoader(),
    T = (id, m) => {
      const t = loadTex(`${BASE}textures/${id}_${m}_${sz}.webp`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      if (m == 'diffuse') t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
  const rubD = T('coral_ground_02', 'diffuse'),
    rubN = T('coral_ground_02', 'nor_gl');
  const mat = new THREE.MeshStandardMaterial({
    map: T('aerial_beach_01', 'diffuse'),
    normalMap: T('aerial_beach_01', 'nor_gl'),
    roughnessMap: T('aerial_beach_01', 'arm'),
    color: 0xd8cbb0,
    roughness: 1,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.rubD = { value: rubD };
    sh.uniforms.rubN = { value: rubN };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float rub;varying float vRub;varying vec3 vFW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRub=rub;vFW=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D rubD,rubN;varying float vRub;varying vec3 vFW;float rM=0.;\n' + N3_GLSL)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
 {float n=f3(vFW*vec3(.35,0.,.35));rM=smoothstep(.45,.75,vRub+(n-.5)*.8);
  vec3 rc=texture2D(rubD,vMapUv*1.6).rgb;diffuseColor.rgb=mix(diffuseColor.rgb,rc*vec3(1.05,1.,.95),rM);
  // vệt sẫm loang (tảo / bóng gò) + sạn vỏ sò sáng
  diffuseColor.rgb*=.86+.22*n3(vFW*.12);}`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
 {vec3 rn=texture2D(rubN,vMapUv*1.6).xyz*2.-1.;normal=normalize(mix(normal,normalize(tbn*rn),rM*.8));
  // gợn cát lớn do sóng (vuông góc hướng sóng), mờ ở chỗ vụn san hô
  float rp=sin(dot(vFW.xz,vec2(.62,1.6))+f3(vFW*.2)*5.)*(1.-rM);normal=bumpN(normal,rp*.035,-vViewPosition);}`,
      );
  };
  mat.customProgramCacheKey = () => 'reefFloor';
  const m = new THREE.Mesh(g, mat);
  m.name = 'reefFloor';
  m.receiveShadow = true;
  return m;
}
