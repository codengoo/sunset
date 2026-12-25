/* Chân tường bẩn / ẩm / rêu cho mọi công trình + dải đất sỏi, cỏ dại ôm chân tường.
 *
 * CÁCH GẮN (1 dòng mỗi công trình, sau khi đã dựng xong group / mesh và đặt đúng vị trí thế giới):
 *   import { addGrime, skirtRect, skirtCircle, skirtPoly } from './groundgrime.js';
 *   addGrime(group);                    // vá shader mọi vật liệu MeshStandard trong group + đăng ký mặt đất quanh chân
 *   addGrime(group, { k: 0.45 });       // kim loại sơn / chi tiết sạch hơn: giảm cường độ
 *   addGrime(mesh, { k: 1.3 });         // đá sát nước (trụ cầu, cọc): mạnh hơn, tự thêm rêu tảo + hà ở mép nước
 *   skirtRect('barn', x, z, hx, hz, rot);   // dải đất sỏi + cỏ dại ôm chân tường (khoá 'barn': dựng lại thì thay, không nhân đôi)
 *   skirtCircle('lh', x, z, r);  skirtPoly('id', [[x, z], ...]);
 * index.js gọi initGrime(scene) một lần (gộp mọi dải chân tường thành 2 lượt vẽ) và updateGrime() mỗi khung (chỉ dựng lại khi có thay đổi).
 *
 * CƠ CHẾ: cao độ mặt đất (terrain hAt) nướng sẵn vào một atlas half-float 1024² gồm các ô 16 m x 16 m (32² điểm, ~0.5 m),
 *   chỉ ở những ô có đỉnh lưới công trình nằm sát / dưới mặt đất (tự phát hiện khi addGrime). Một texture chỉ mục phủ cả
 *   vùng các đảo (ô 16 m) cho biết ô nào ứng với tile nào + cao độ gốc. Shader (onBeforeCompile, nối sau các vá khác như
 *   matte) lấy độ cao điểm so với mặt đất (hoặc mặt nước y = 0 nếu đất thấp hơn), trong dải ~0–1.2 m (mép trên loang theo noise):
 *   ẩm tối (giảm albedo, tăng độ nhám), đất bắn lấm tấm sát đất, rêu xanh / nâu loang lổ, vệt chảy dọc do mưa (lên tới ~3 m),
 *   mạnh hơn ở mặt hướng bắc (-z) và gần nước; chỉ trên mặt đứng (sàn / mặt trên không bị). Không thêm lượt vẽ nào. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hAt } from './terrain.js';
import { loadTex } from './texload.js';

/* ---------------- atlas cao độ mặt đất ---------------- */
const CELL = 16, // m mỗi ô
  TN = 32, // điểm mỗi cạnh tile
  ATL = 1024,
  PER = ATL / TN, // tile mỗi hàng atlas
  MAXT = PER * PER;
// vùng chỉ mục: phủ mọi đảo
const IX0 = -3200,
  IZ0 = -1400,
  IW = 256, // 4096 m
  IH = 208; // 3328 m
const toH = THREE.DataUtils.toHalfFloat;
const atlasData = new Uint16Array(ATL * ATL);
const atlas = new THREE.DataTexture(atlasData, ATL, ATL, THREE.RedFormat, THREE.HalfFloatType);
atlas.magFilter = atlas.minFilter = THREE.LinearFilter;
atlas.generateMipmaps = false;
atlas.needsUpdate = true;
const idxData = new Uint16Array(IW * IH * 2).fill(toH(-1));
const index = new THREE.DataTexture(idxData, IW, IH, THREE.RGFormat, THREE.HalfFloatType);
index.magFilter = index.minFilter = THREE.NearestFilter;
index.generateMipmaps = false;
index.needsUpdate = true;
const tiles = new Map(); // khoá ô -> số tile
let nT = 0;
const STATS = { tiles: 0, bakeMs: 0 };
/** nướng ô (ci, cj) nếu chưa có */
function bakeCell(ci, cj) {
  if (ci < 0 || cj < 0 || ci >= IW || cj >= IH) return;
  const key = cj * IW + ci;
  if (tiles.has(key) || nT >= MAXT) return;
  const t0 = performance.now(),
    t = nT++,
    x0 = IX0 + ci * CELL,
    z0 = IZ0 + cj * CELL,
    h = new Float32Array(TN * TN);
  let mn = 1e9;
  for (let j = 0; j < TN; j++)
    for (let i = 0; i < TN; i++) {
      const v = Math.max(hAt(x0 + (i * CELL) / (TN - 1), z0 + (j * CELL) / (TN - 1)), -30);
      h[j * TN + i] = v;
      mn = Math.min(mn, v);
    }
  // lấp hố khoét dưới công trình (lòng tháp, hầm...): điểm thấp hơn điểm bên cạnh quá 0.5 m được nâng lên,
  // để nội suy ở ngay chân tường không bị kéo xuống đáy hố (sườn dốc thường chênh < 0.5 m mỗi bước nên không đổi)
  for (let pass = 0; pass < 3; pass++) {
    const h0 = h.slice();
    for (let j = 0; j < TN; j++)
      for (let i = 0; i < TN; i++) {
        let m = -1e9;
        if (i > 0) m = Math.max(m, h0[j * TN + i - 1]);
        if (i < TN - 1) m = Math.max(m, h0[j * TN + i + 1]);
        if (j > 0) m = Math.max(m, h0[(j - 1) * TN + i]);
        if (j < TN - 1) m = Math.max(m, h0[(j + 1) * TN + i]);
        if (m - h0[j * TN + i] > 0.5) h[j * TN + i] = m - 0.5;
      }
  }
  mn = Math.min(...h);
  const base = Math.floor(mn * 4) / 4,
    tx = (t % PER) * TN,
    ty = Math.floor(t / PER) * TN;
  for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) atlasData[(ty + j) * ATL + tx + i] = toH(h[j * TN + i] - base);
  idxData[key * 2] = toH(t);
  idxData[key * 2 + 1] = toH(base);
  tiles.set(key, t);
  atlas.needsUpdate = index.needsUpdate = true;
  STATS.tiles = nT;
  STATS.bakeMs += performance.now() - t0;
}
const _v = new THREE.Vector3(),
  _m = new THREE.Matrix4();
/** đăng ký các ô mặt đất mà lưới chạm tới (đỉnh thấp hơn mặt đất + 2.5 m, hoặc dưới mặt nước + 1 m) */
function registerGround(mesh) {
  const pos = mesh.geometry && mesh.geometry.attributes.position;
  if (!pos) return;
  mesh.updateWorldMatrix(true, false);
  const lows = new Map(); // ô -> [miny, x, z]
  const mats = [];
  if (mesh.isInstancedMesh)
    for (let k = 0; k < mesh.count; k++) {
      const M = new THREE.Matrix4();
      mesh.getMatrixAt(k, M);
      mats.push(M.premultiply(mesh.matrixWorld));
    }
  else mats.push(mesh.matrixWorld);
  const step = Math.max(1, Math.floor(pos.count / 200000)); // lưới rất lớn: lấy mẫu thưa
  for (const M of mats)
    for (let i = 0; i < pos.count; i += step) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(M);
      const ci = Math.floor((_v.x - IX0) / CELL),
        cj = Math.floor((_v.z - IZ0) / CELL),
        k = cj * IW + ci,
        o = lows.get(k);
      if (!o) lows.set(k, [_v.y, _v.x, _v.z]);
      else if (_v.y < o[0]) ((o[0] = _v.y), (o[1] = _v.x), (o[2] = _v.z));
    }
  for (const [k, [y, x, z]] of lows) {
    const g = Math.max(hAt(x, z), 0);
    if (y < g + 2.5) bakeCell(k % IW, Math.floor(k / IW));
  }
}

/* ---------------- shader ---------------- */
const U = {
  gAtlas: { value: atlas },
  gIndex: { value: index },
};
const GLSL = /* glsl */ `
uniform sampler2D gAtlas; uniform sampler2D gIndex; uniform float gK;
varying vec3 vGW; varying vec3 vGN;
float gHash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float gNoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(gHash(i),gHash(i+vec3(1,0,0)),f.x),mix(gHash(i+vec3(0,1,0)),gHash(i+vec3(1,1,0)),f.x),f.y),
mix(mix(gHash(i+vec3(0,0,1)),gHash(i+vec3(1,0,1)),f.x),mix(gHash(i+vec3(0,1,1)),gHash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float gFbm(vec3 p){return (gNoise(p)*.5+gNoise(p*2.03+1.7)*.25+gNoise(p*4.1+3.1)*.125+gNoise(p*8.3+5.3)*.0625)/.9375;}
/* cao độ mặt đất tại xz (-1e4: ngoài vùng đã nướng) */
float gGround(vec2 xz){
  vec2 c=(xz-vec2(${IX0.toFixed(1)},${IZ0.toFixed(1)}))/${CELL.toFixed(1)};
  vec2 ci=floor(c);
  if(ci.x<0.||ci.y<0.||ci.x>=${IW.toFixed(1)}||ci.y>=${IH.toFixed(1)})return -1e4;
  vec2 e=texture2D(gIndex,(ci+.5)/vec2(${IW.toFixed(1)},${IH.toFixed(1)})).rg;
  if(e.r<-.5)return -1e4;
  float t=floor(e.r+.5);
  vec2 to=vec2(mod(t,${PER.toFixed(1)}),floor(t/${PER.toFixed(1)}))*${TN.toFixed(1)};
  vec2 uv=(to+.5+(c-ci)*${(TN - 1).toFixed(1)})/${ATL.toFixed(1)};
  return texture2D(gAtlas,uv).r+e.g;
}`;
const FRAG = /* glsl */ `
{
  float gy=gGround(vGW.xz);
  if(gy>-1e3&&gK>0.){
    vec3 p=vGW;
    vec3 gn=normalize(vGN);
    float gw=max(gy,0.);                  // đất, hoặc mặt nước nếu đất chìm
    float h=p.y-gw;
    float wall=1.-smoothstep(.5,.85,gn.y); // chỉ mặt đứng / mặt dưới
    float n1=gFbm(p*vec3(1.1,1.6,1.1));
    float n2=gNoise(p*5.3+7.);
    float wet=1.-smoothstep(.3,2.5,gy);   // gần nước / bãi
    float shade=.9+.45*max(0.,-gn.z)+.25*wet; // khuất nắng hướng bắc, gần nước
    // dải ẩm: mép trên loang lổ theo noise (không thành đường thẳng)
    float H=1.25*(.55+.85*gFbm(p*vec3(2.4,.6,2.4)+31.))*(1.+.35*wet);
    float band=pow(1.-smoothstep(0.,H,h),.65)*step(-2.5,h);
    // vệt chảy dọc do mưa (dài tới ~3 m), mảnh, không đều
    float sn=gNoise(vec3(p.x*6.5,p.y*.22,p.z*6.5));
    float streak=smoothstep(.7,.92,sn)*(1.-smoothstep(.4,2.4+1.6*n1,h))*step(-.4,h)*.32;
    float k=gK*wall*clamp(band*shade+streak,0.,1.);
    diffuseColor.rgb*=1.-.7*k;
    // ngả màu đất (nâu xám) trong dải ẩm
    diffuseColor.rgb*=mix(vec3(1.),vec3(.82,.74,.6),clamp(band*gK*wall,0.,1.));
    // lõi ẩm sẫm sát đất
    float core=(1.-smoothstep(0.,.3+.25*n1,h))*step(-.5,h)*wall*min(gK,1.);
    diffuseColor.rgb*=1.-.4*core;
    // đất bắn lấm tấm sát mặt đất
    float spl=smoothstep(.5,.78,gNoise(p*vec3(9.,13.,9.)))*(1.-smoothstep(0.,.3+.25*n1,h))*step(-.3,h);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.13,.09)*(.7+.6*n2),spl*.75*gK*wall);
    // rêu xanh / nâu loang lổ
    float mn=gFbm(p*vec3(3.1,2.6,3.1)+13.);
    float moss=smoothstep(.5,.68,mn+band*.28-.1)*band*min(shade,1.15)*wall*min(gK,1.);
    vec3 mc=mix(vec3(.1,.15,.04),vec3(.19,.15,.07),gNoise(p*2.7+3.));
    diffuseColor.rgb=mix(diffuseColor.rgb,mc*(.7+.5*n2),clamp(moss,0.,1.)*.78);
    // mép nước: tảo sẫm + hà trắng xám lấm tấm (chỉ nơi đất chìm / sát nước)
    float tide=wet*(1.-smoothstep(.35,1.1+.4*n1,abs(p.y-.05)))*wall;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.07,.035)+diffuseColor.rgb*.25,tide*.8*min(gK,1.));
    float hb=smoothstep(.78,.86,gNoise(p*31.))*tide*(1.-smoothstep(-.1,.45,p.y))*step(gy,.2);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.6,.55)*(.8+.4*n2),hb*.9);
    roughnessFactor=clamp(roughnessFactor+.25*k+.4*moss,0.,1.);
    metalnessFactor*=1.-clamp(moss+k*.6,0.,1.);
  }
}
`;
/** vá shader một vật liệu; k: cường độ (1 mặc định, kim loại sơn ~0.45, đá sát nước ~1.3) */
export function grimeMat(mat, k = 1) {
  if (!mat || !mat.isMeshStandardMaterial) return mat;
  if (mat.userData.grimeK) {
    mat.userData.grimeK.value = Math.max(mat.userData.grimeK.value, k);
    return mat;
  }
  const gK = { value: k };
  mat.userData.grimeK = gK;
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.uniforms.gAtlas = U.gAtlas;
    sh.uniforms.gIndex = U.gIndex;
    sh.uniforms.gK = gK;
    sh.vertexShader =
      'varying vec3 vGW; varying vec3 vGN;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 gp=vec4(transformed,1.);vec3 gn=objectNormal;
#ifdef USE_INSTANCING
gp=instanceMatrix*gp;gn=mat3(instanceMatrix)*gn;
#endif
vGW=(modelMatrix*gp).xyz;vGN=mat3(modelMatrix)*gn;}`,
      );
    sh.fragmentShader = GLSL + '\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FRAG);
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + '|grime';
  mat.needsUpdate = true;
  return mat;
}
const skipMat = (m) => !m || !m.isMeshStandardMaterial || m.transparent || (m.emissive && m.emissive.getHex() != 0 && !m.emissiveMap);
/** gắn cho cả group / mesh: vá vật liệu (bỏ kính, đèn) + đăng ký mặt đất quanh chân; o: { k } */
export function addGrime(obj, o = {}) {
  if (!obj) return obj;
  const k = o.k == null ? 1 : o.k;
  obj.updateWorldMatrix(true, true);
  obj.traverse((m) => {
    if (!m.isMesh) return;
    const ms = Array.isArray(m.material) ? m.material : [m.material];
    let any = false;
    for (const mt of ms)
      if (!skipMat(mt)) {
        grimeMat(mt, mt.metalness > 0.3 || mt.metalnessMap ? k * 0.45 : k); // kim loại: nhẹ hơn
        any = true;
      }
    if (any) registerGround(m);
  });
  return obj;
}

/* ---------------- dải đất sỏi + cỏ dại ôm chân tường ---------------- */
const SK = new Map(); // khoá -> { pts, o }
let scene = null,
  dirty = false,
  skirtMesh = null,
  tuftMesh = null;
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
/** đa giác chân tường (xz thế giới, khép kín); o: { w: bề rộng (m), tufts: số bụi cỏ / m chu vi } */
export function skirtPoly(key, pts, o = {}) {
  SK.set(key, { pts, o });
  dirty = true;
}
export function skirtCircle(key, x, z, r, o = {}) {
  const n = Math.max(12, Math.round(r * 6)),
    pts = [];
  for (let i = 0; i < n; i++) pts.push([x + Math.cos((i / n) * Math.PI * 2) * r, z + Math.sin((i / n) * Math.PI * 2) * r]);
  skirtPoly(key, pts, o);
}
/** hình chữ nhật nửa cạnh hx (theo trục x cục bộ), hz, quay rot (rad, như rotation.y của three) */
export function skirtRect(key, x, z, hx, hz, rot = 0, o = {}) {
  const c = Math.cos(rot),
    s = Math.sin(rot);
  const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  skirtPoly(key, [W(-hx, -hz), W(hx, -hz), W(hx, hz), W(-hx, hz)], o);
}
// 5 ô cụm cỏ trong atlas grass_clumps_rgba (như vegetation.js)
const CARDS = [
  [200, 760, 510, 898],
  [30, 890, 206, 1000],
  [245, 910, 510, 1006],
  [600, 776, 812, 878],
  [590, 882, 808, 1018],
];
function buildSkirts() {
  dirty = false;
  if (!scene) return;
  for (const m of [skirtMesh, tuftMesh])
    if (m) {
      scene.remove(m);
      m.geometry.dispose();
    }
  skirtMesh = tuftMesh = null;
  const P = [],
    C = [],
    UV = [],
    I = [],
    TP = [],
    TU = [],
    TN_ = [],
    TC = [],
    TI = [];
  let si = 0;
  for (const [key, { pts, o }] of SK) {
    const R = rng(1 + [...String(key)].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 100000);
    // chiều đa giác (để pháp tuyến hướng ra ngoài)
    let A = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length];
      A += a[0] * b[1] - b[0] * a[1];
    }
    const sg = A > 0 ? 1 : -1;
    // làm dày điểm (mỗi ~0.4 m) + pháp tuyến ngoài
    const D = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.max(1, Math.ceil(L / 0.4)),
        nx = (sg * (b[1] - a[1])) / L,
        nz = (-sg * (b[0] - a[0])) / L;
      for (let k = 0; k < n; k++) D.push({ x: a[0] + ((b[0] - a[0]) * k) / n, z: a[1] + ((b[1] - a[1]) * k) / n, nx, nz, c: k == 0 });
    }
    // pháp tuyến ở góc: trung bình hai cạnh
    for (let i = 0; i < D.length; i++)
      if (D[i].c) {
        const p = D[(i - 1 + D.length) % D.length];
        let nx = D[i].nx + p.nx,
          nz = D[i].nz + p.nz;
        const l = Math.hypot(nx, nz) || 1;
        D[i].nx = (nx / l) * 1.3;
        D[i].nz = (nz / l) * 1.3;
      }
    const w0 = o.w || 0.75,
      base = si;
    let ph = R() * 10;
    for (const d of D) {
      ph += 0.4;
      const w = w0 * (0.6 + 0.55 * (0.5 + 0.5 * Math.sin(ph * 0.9) * Math.sin(ph * 0.37 + 1.3)) + 0.25 * R());
      // 3 vòng: trong (lấn vào chân tường), giữa, ngoài (mờ dần)
      for (const [t, a, c] of [[-0.12, 1, 0.62], [w * 0.45, 0.95, 0.82], [w, 0, 1]]) {
        const x = d.x + d.nx * t,
          z = d.z + d.nz * t;
        P.push(x, hAt(x, z) + 0.035 - Math.max(0, t) * 0.006, z);
        C.push(c, c * 0.97, c * 0.92, a);
        UV.push(x * 0.45, z * 0.45);
        si++;
      }
    }
    const n = D.length;
    for (let i = 0; i < n; i++) {
      const a = base + i * 3,
        b = base + ((i + 1) % n) * 3;
      for (let r = 0; r < 2; r++) I.push(a + r, b + r, a + r + 1, b + r, b + r + 1, a + r + 1);
    }
    // bụi cỏ dại sát chân tường
    const per = o.tufts == null ? 1.1 : o.tufts;
    for (const d of D) {
      if (R() > per * 0.4) continue;
      const off = 0.1 + R() * 0.45,
        x = d.x + d.nx * off + (R() - 0.5) * 0.2,
        z = d.z + d.nz * off + (R() - 0.5) * 0.2,
        y = hAt(x, z) - 0.03,
        h = 0.28 + R() * 0.42,
        rc = CARDS[Math.floor(R() * 5)],
        asp = (rc[2] - rc[0]) / (rc[3] - rc[1]),
        wd = h * asp * 0.9,
        ry = R() * Math.PI,
        u0 = rc[0] / 1024,
        u1 = rc[2] / 1024,
        v0 = 1 - rc[3] / 1024,
        v1 = 1 - rc[1] / 1024,
        tint = 0.75 + R() * 0.35;
      for (const q of [0, Math.PI / 2]) {
        const cx = Math.cos(ry + q) * wd * 0.5,
          cz = Math.sin(ry + q) * wd * 0.5,
          b0 = TP.length / 3;
        TP.push(x - cx, y, z - cz, x + cx, y, z + cz, x + cx, y + h, z + cz, x - cx, y + h, z - cz);
        TU.push(u0, v0, u1, v0, u1, v1, u0, v1);
        for (let k = 0; k < 4; k++) (TN_.push(0, 1, 0), TC.push(tint * 0.85, tint, tint * 0.8));
        TI.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
      }
    }
  }
  if (P.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
    g.setIndex(I);
    g.computeVertexNormals();
    // pháp tuyến luôn hướng lên (chiều tam giác tuỳ chiều đa giác)
    const nm = g.attributes.normal;
    for (let i = 0; i < nm.count; i++) if (nm.getY(i) < 0) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i));
    skirtMesh = new THREE.Mesh(g, skirtMat());
    skirtMesh.receiveShadow = true;
    skirtMesh.renderOrder = 1;
    scene.add(skirtMesh);
  }
  if (TP.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(TP, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(TU, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(TN_, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(TC, 3));
    g.setIndex(TI);
    tuftMesh = new THREE.Mesh(g, tuftMat());
    tuftMesh.receiveShadow = true;
    scene.add(tuftMesh);
  }
}
let _sm = null,
  _tm = null;
function skirtMat() {
  if (_sm) return _sm;
  // repo chỉ có ảnh màu của stony_dirt_path (không có nor_gl / arm)
  const map = loadTex(`${import.meta.env.BASE_URL}assets/textures/stony_dirt_path_diffuse_1024.webp`);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  _sm = new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  _sm.color.setRGB(0.78, 0.72, 0.62);
  _sm.envMapIntensity = 0.25;
  return _sm;
}
function tuftMat() {
  if (_tm) return _tm;
  const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/grass_clumps_rgba_512.webp`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  _tm = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9, metalness: 0, envMapIntensity: 0.3 });
  return _tm;
}
/** gọi một lần từ index.js */
export function initGrime(sc) {
  scene = sc;
  dirty = true;
  buildSkirts();
}
/** mỗi khung: dựng lại dải chân tường khi có công trình mới đăng ký */
export function updateGrime() {
  if (dirty && scene) buildSkirts();
}
export const grimeStats = () => ({ ...STATS, skirts: SK.size });
/** (debug) cao độ mặt đất theo atlas tại (x, z) — như shader, không nội suy */
export function grimeGroundAt(x, z) {
  const ci = Math.floor((x - IX0) / CELL),
    cj = Math.floor((z - IZ0) / CELL),
    t = tiles.get(cj * IW + ci);
  if (t == null) return null;
  const fx = (x - IX0) / CELL - ci,
    fz = (z - IZ0) / CELL - cj,
    i = Math.round(fx * (TN - 1)),
    j = Math.round(fz * (TN - 1)),
    tx = (t % PER) * TN,
    ty = Math.floor(t / PER) * TN;
  return THREE.DataUtils.fromHalfFloat(atlasData[(ty + j) * ATL + tx + i]) + THREE.DataUtils.fromHalfFloat(idxData[(cj * IW + ci) * 2 + 1]);
}
