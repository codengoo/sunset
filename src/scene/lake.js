/* Hồ Núi Mây trên Đảo núi lớn (hình hồ + khoét địa hình: lakesite.js):
 * - mặt nước ngọt phẳng lặng, xanh rêu trong: phản chiếu phẳng (Reflector) cây + núi + trời, gợn gió nhẹ chạy thành mảng,
 *   nước nông ở mép trong thấy đáy (độ đục theo độ sâu thật), ánh nắng lấp lánh
 * - đáy hồ + bãi sỏi quanh bờ: Clean Pebbles (nông, bờ) chuyển dần sang Brown Mud 02 (chỗ sâu), mép bãi tan vào cỏ
 * - bờ: đá tảng CC0 (Namaqualand Boulder 02, Rock 07), lau sậy + cỏ nến đung đưa theo gió, súng (lá + hoa) trên mặt nước
 * - suối nhỏ từ khe núi đông bắc chảy vào hồ (dòng nước chảy, bọt trắng ở đoạn dốc), đá ven suối
 * - bến gỗ nhỏ (Weathered Planks) + thuyền gỗ buộc dây (Rope 001) dập dềnh nhẹ
 * - va chạm: lội được chỗ nông (≤ 0.5 m), chặn ở chỗ sâu; đi được trên bến; thuyền, cọc, đá chặn */
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLEAR_FNS } from './route.js';
import { mtnH, natural } from './mtnpatch.js';
import { DOCK, INFLOW_PTS, LAKE_DECKS, LAKE, inflowQ, lakeCarve, lakeClear, lakeQ, shoreR } from './lakesite.js';
import { MOSSY, WEATHERED, instanced, loadModels, matte, pbr, pbrMat } from './props.js';
import { waterNormals } from './water.js';
import { WIND, fbm, windy } from './util.js';
import { mulberry32, rngKit } from './rng.js';
import { addGrime } from './groundgrime.js';
import { hullSeal } from './boatseal.js';

CLEAR_FNS.push(lakeClear);
/** sàn của module khác trên mặt hồ (bến câu khu cắm trại): để trống lau sậy / súng / đá */
const onDeck = (x, z, pad) => LAKE_DECKS.some((f) => f(x, z, pad));

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** mặt đáy hồ / bãi sỏi nhìn thấy (không hạ) */
export const surfH = (x, z) => lakeCarve(x, z, natural(x, z), true, false);
const BED_E = 6; // m: lớp sỏi phủ tới đây ngoài mép nước
const WADE = 0.5; // m: lội được tới độ sâu này

/* ---------------- Bến gỗ: toạ độ cục bộ (a: dọc bến ra hồ, b: ngang) ---------------- */
const DC = Math.cos(DOCK.dir),
  DS = Math.sin(DOCK.dir);
const dockW = (a, b) => [DOCK.x + DC * a - DS * b, DOCK.z + DS * a + DC * b];
const dockL = (x, z) => {
  const dx = x - DOCK.x,
    dz = z - DOCK.z;
  return [dx * DC + dz * DS, -dx * DS + dz * DC];
};
/* gốc bến: lùi vào bờ tới chỗ mặt đất cao gần bằng mặt sàn */
const A0 = (() => {
  for (let a = 0; a > -8; a -= 0.25) {
    const [x, z] = dockW(a, 0);
    if (surfH(x, z) > DOCK.y - 0.16) return a;
  }
  return -8;
})();
const onDock = (x, z, pad = 0) => {
  const [a, b] = dockL(x, z);
  return a > A0 - pad && a < DOCK.len + pad && Math.abs(b) < DOCK.w / 2 + pad;
};
/* thuyền: buộc dọc mạn nam đầu bến, mũi hướng ra hồ */
const BOAT = (() => {
  const a = DOCK.len - 2.4,
    b = -(DOCK.w / 2 + 0.95),
    [x, z] = dockW(a, b);
  return { x, z, yaw: DOCK.dir + 0.12, L: 3.7, B: 1.28, D: 0.5 };
})();

/* ---------------- Vật liệu nước hồ ---------------- */
const LakeShader = {
  name: 'LakeWater',
  uniforms: THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      color: { value: null },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      tNormal: { value: null },
      time: { value: 0 },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      sunCol: { value: new THREE.Color(1, 1, 1) },
      light: { value: 1 },
      deepCol: { value: new THREE.Color(0.018, 0.05, 0.035) },
      shallowCol: { value: new THREE.Color(0.08, 0.15, 0.09) },
    },
  ]),
  vertexShader: `uniform mat4 textureMatrix;
attribute float depth;
varying vec4 vUv;varying vec3 vW;varying float vD;
#include <fog_pars_vertex>
void main(){
 vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vD=depth;
 vUv=textureMatrix*vec4(position,1.);
 vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
 #include <fog_vertex>
}`,
  fragmentShader: `uniform vec3 color;uniform sampler2D tDiffuse,tNormal;uniform float time,light;uniform vec3 sunDir,sunCol,deepCol,shallowCol;
varying vec4 vUv;varying vec3 vW;varying float vD;
#include <fog_pars_fragment>
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
void main(){
 vec2 p=vW.xz;
 // gợn gió nhẹ: lớp gợn nhỏ chạy theo gió tây nam, cường độ theo mảng nhiễu trôi chậm (chỗ lặng như gương, chỗ lăn tăn)
 vec2 wd=vec2(.8,.6)*time;
 float g=ns(p*.035+wd*.05)*.65+ns(p*.09-wd*.08)*.35;
 g=smoothstep(.35,.85,g);
 vec3 n1=texture2D(tNormal,p*.09+wd*.016).xyz*2.-1.;
 vec3 n2=texture2D(tNormal,p*.23-wd*.021+vec2(.37,.71)).xyz*2.-1.;
 vec3 n3=texture2D(tNormal,p*.71+vec2(wd.y,-wd.x)*.05).xyz*2.-1.;
 vec2 d=(n1.xy*.55+n2.xy*.45)*(.12+.88*g)*.22+n3.xy*.1*g;
 // sát bờ lặng hơn
 d*=smoothstep(0.,.8,vD)*.75+.25;
 vec3 n=normalize(vec3(d.x,1.,d.y));
 vec3 V=normalize(cameraPosition-vW);
 float cosT=max(dot(n,V),0.);
 float F=.02+.98*pow(1.-cosT,5.);
 vec4 uv=vUv;uv.xy+=n.xz*.45;
 vec3 refl=texture2DProj(tDiffuse,uv).rgb;
 float dep=max(vD,0.);
 // cột nước: trong ở mép (thấy đáy sỏi), xanh rêu đậm dần ra giữa
 float op=1.-exp(-dep*.85-.04);
 op=mix(op,1.,pow(1.-cosT,3.)*.6);
 vec3 body=mix(shallowCol,deepCol,smoothstep(.2,3.5,dep))*light;
 vec3 H=normalize(sunDir+V);
 float sp=pow(max(dot(n,H),0.),600.)*6.+pow(max(dot(n,H),0.),60.)*.12;
 vec3 col=refl*F+body*(1.-F)*op+sunCol*sp*step(0.,sunDir.y);
 float a=F+(1.-F)*op;
 float edge=smoothstep(0.,.08,vD);
 col*=edge;a*=edge;
 #ifdef USE_FOG
 #ifdef FOG_EXP2
 float fogF=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
 #else
 float fogF=smoothstep(fogNear,fogFar,vFogDepth);
 #endif
 col=mix(col,fogColor*a,fogF);
 #endif
 gl_FragColor=vec4(col,a);
}`,
};

/** lưới mặt nước: vòng theo bán kính bờ (tới 1.05 x mép), mặt phẳng XY cục bộ (Reflector cần pháp tuyến +Z cục bộ) */
function waterGeo() {
  const NR = 40,
    NS = 200,
    pos = [],
    dep = [],
    idx = [];
  pos.push(0, 0, 0);
  dep.push(LAKE.L - surfH(LAKE.x, LAKE.z));
  for (let i = 1; i <= NR; i++) {
    const t = i / NR,
      p = 1.06 * (1 - (1 - t) * (1 - t)); // vòng dày dần ra mép (độ sâu đổi nhanh sát bờ)
    for (let j = 0; j < NS; j++) {
      const a = (j / NS) * Math.PI * 2,
        r = p * shoreR(a),
        dx = Math.cos(a) * r,
        dz = Math.sin(a) * r;
      pos.push(dx, -dz, 0);
      dep.push(LAKE.L - surfH(LAKE.x + dx, LAKE.z + dz));
    }
  }
  for (let j = 0; j < NS; j++) idx.push(0, 1 + ((j + 1) % NS), 1 + j);
  for (let i = 1; i < NR; i++)
    for (let j = 0; j < NS; j++) {
      const a = 1 + (i - 1) * NS + j,
        b = 1 + (i - 1) * NS + ((j + 1) % NS),
        c = a + NS,
        d = b + NS;
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(dep, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/* ---------------- Đáy hồ + bãi sỏi ---------------- */
/** mặt địa hình cao nhất quanh đỉnh lưới sỏi (lưới địa hình 1.6 m gấp mép ở rãnh đường mòn / chân bến:
 * lấy đỉnh cao nhất trong ô lân cận để lớp sỏi 0.7 m không bị mặt đất đâm xuyên thành mảng răng cưa) */
function terrUnder(x, z, r) {
  let h = mtnH(x, z);
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, -r], [-r, r], [r, r], [-r, -r]]) h = Math.max(h, mtnH(x + dx, z + dz));
  return h;
}
function bedMesh(level) {
  const S = 0.7,
    HX = 74,
    HZ = 66,
    nx = Math.round((2 * HX) / S),
    nz = Math.round((2 * HZ) / S),
    vi = new Int32Array((nx + 1) * (nz + 1)).fill(-1),
    pos = [],
    col = [],
    mud = [],
    uv = [],
    idx = [];
  const E = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) E[j * (nx + 1) + i] = lakeQ(LAKE.x - HX + i * S, LAKE.z - HZ + j * S).e;
  const vid = (i, j) => {
    const k = j * (nx + 1) + i;
    if (vi[k] >= 0) return vi[k];
    const x = LAKE.x - HX + i * S,
      z = LAKE.z - HZ + j * S,
      e = E[k] + (fbm(x * 0.35, z * 0.35) - 0.5) * 1.4,
      h = Math.max(surfH(x, z), terrUnder(x, z, S / 2)),
      d = LAKE.L - h;
    pos.push(x, h + 0.03, z);
    uv.push(x / 2.2, z / 2.2);
    // sỏi khô sáng / sỏi ướt sẫm sát mép nước / dưới nước sẫm dần
    const wet = d > -0.25 ? 1 : 1 - ss(0.25, 1.1, -d),
      kc = 0.6 - 0.22 * wet - 0.12 * ss(0.3, 3, d);
    col.push(kc, kc * 0.97, kc * 0.9, 1 - ss(BED_E - 3.4, BED_E - 0.4, e));
    mud.push(ss(0.9, 2.6, d + (fbm(x * 0.12, z * 0.12) - 0.5) * 1.2));
    return (vi[k] = pos.length / 3 - 1);
  };
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i;
      if (Math.min(E[k], E[k + 1], E[k + nx + 1], E[k + nx + 2]) > BED_E) continue;
      const a = vid(i, j),
        b = vid(i + 1, j),
        c = vid(i, j + 1),
        d = vid(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setAttribute('mud', new THREE.Float32BufferAttribute(mud, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const size = level == 'low' ? 512 : 1024,
    peb = pbr('clean_pebbles', size),
    md = pbr('brown_mud_02', size);
  const mat = new THREE.MeshStandardMaterial({
    map: peb.map,
    normalMap: peb.normalMap,
    roughnessMap: peb.arm,
    aoMap: peb.arm,
    roughness: 1,
    metalness: 0,
    vertexColors: true,
    transparent: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.mudMap = { value: md.map };
    sh.uniforms.mudNor = { value: md.normalMap };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float mud;varying float vMud;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMud=mud;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D mudMap,mudNor;varying float vMud;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
 vec4 sampledDiffuseColor=mix(texture2D(map,vMapUv),texture2D(mudMap,vMapUv*.55),vMud);
 diffuseColor*=sampledDiffuseColor;
#endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
 vec3 mapN=mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(mudNor,vNormalMapUv*.55).xyz,vMud)*2.-1.;
 mapN.xy*=normalScale;
 normal=normalize(tbn*mapN);
#endif`,
      );
  };
  mat.customProgramCacheKey = () => 'lakebed1';
  const m = new THREE.Mesh(g, mat);
  m.name = 'lake-bed';
  m.receiveShadow = true;
  m.renderOrder = 1;
  return m;
}

/* ---------------- Lau sậy, cỏ nến, súng ---------------- */
const _c = new THREE.Color();
function blade(pos, col, x, z, h, w, lean, la, c0, c1, segs = 4) {
  const bx = Math.cos(la),
    bz = Math.sin(la),
    px = -bz,
    pz = bx,
    base = pos.length / 3,
    ix = [];
  for (let s = 0; s <= segs; s++) {
    const t = s / segs,
      off = lean * t * t * h,
      y = h * t,
      ww = w * (1 - t * 0.92);
    for (const sd of [-1, 1]) {
      pos.push(x + bx * off + px * ww * sd, y, z + bz * off + pz * ww * sd);
      _c.copy(c0).lerp(c1, Math.pow(t, 1.3));
      col.push(_c.r, _c.g, _c.b);
    }
  }
  for (let s = 0; s < segs; s++) {
    const a = base + s * 2;
    ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return ix;
}
function reedGeo(seed, kind) {
  const R = rngKit(mulberry32(seed)),
    pos = [],
    col = [],
    idx = [];
  const g0 = new THREE.Color(0.11, 0.17, 0.06),
    g1 = new THREE.Color(0.34, 0.42, 0.16),
    straw = new THREE.Color(0.55, 0.5, 0.3);
  const n = kind == 'reed' ? 22 : 9;
  for (let i = 0; i < n; i++) {
    const r = R.r(0, 0.32),
      a = R.r(0, 6.283),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      h = kind == 'reed' ? R.r(1.3, 2.4) : R.r(0.9, 1.6),
      tip = R.rng() < 0.3 ? straw : g1;
    idx.push(...blade(pos, col, x, z, h, kind == 'reed' ? R.r(0.012, 0.02) : R.r(0.016, 0.026), R.r(0.05, 0.28), a + R.r(-0.6, 0.6), g0, tip));
  }
  if (kind == 'cattail') {
    // thân tròn + bông nâu (cỏ nến) + đầu nhọn
    const nS = R.i(2, 4);
    const geos = [];
    for (let i = 0; i < nS; i++) {
      const x = R.r(-0.18, 0.18),
        z = R.r(-0.18, 0.18),
        h = R.r(1.5, 2.1),
        lean = R.r(-0.06, 0.06);
      const stem = new THREE.CylinderGeometry(0.006, 0.01, h, 5, 1, true).translate(x, h / 2, z);
      const head = new THREE.CylinderGeometry(0.03, 0.03, 0.26, 8, 1).translate(x, h - 0.2, z);
      const cap1 = new THREE.SphereGeometry(0.03, 8, 4, 0, 6.283, 0, Math.PI / 2).translate(x, h - 0.07, z);
      const cap2 = new THREE.SphereGeometry(0.03, 8, 4, 0, 6.283, Math.PI / 2, Math.PI / 2).translate(x, h - 0.33, z);
      const spike = new THREE.CylinderGeometry(0.001, 0.004, 0.2, 4, 1, true).translate(x, h + 0.03, z);
      for (const [gg, c] of [
        [stem, g1],
        [head, new THREE.Color(0.2, 0.11, 0.05)],
        [cap1, new THREE.Color(0.2, 0.11, 0.05)],
        [cap2, new THREE.Color(0.2, 0.11, 0.05)],
        [spike, straw],
      ]) {
        const ng = gg.toNonIndexed();
        ng.deleteAttribute('uv');
        ng.deleteAttribute('normal');
        const cc = new Float32Array(ng.attributes.position.count * 3);
        for (let k = 0; k < cc.length; k += 3) {
          cc[k] = c.r;
          cc[k + 1] = c.g;
          cc[k + 2] = c.b;
        }
        ng.setAttribute('color', new THREE.BufferAttribute(cc, 3));
        if (lean) ng.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, lean, 0, 0, 0));
        geos.push(ng);
      }
    }
    const bl = new THREE.BufferGeometry();
    bl.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bl.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    bl.setIndex(idx);
    const m = mergeGeometries([bl.toNonIndexed(), ...geos]);
    m.computeVertexNormals();
    return m;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** lá súng: đĩa có khe, gân toả tròn, mép hơi đỏ (vẽ canvas) */
function lilyTex() {
  const N = 256,
    c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'),
    R = rngKit(mulberry32(55));
  const gr = g.createRadialGradient(N / 2, N / 2, 4, N / 2, N / 2, N / 2);
  gr.addColorStop(0, '#5d7a2e');
  gr.addColorStop(0.75, '#40601f');
  gr.addColorStop(0.95, '#4a3d1c');
  gr.addColorStop(1, '#6b2f22');
  g.fillStyle = gr;
  g.fillRect(0, 0, N, N);
  // đốm sáng tối
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(${R.rng() < 0.5 ? '20,30,8' : '120,140,60'},${R.r(0.03, 0.09)})`;
    g.beginPath();
    g.arc(R.r(0, N), R.r(0, N), R.r(2, 12), 0, 6.283);
    g.fill();
  }
  // gân
  g.strokeStyle = 'rgba(160,180,90,.35)';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 6.283 + R.r(-0.05, 0.05);
    g.lineWidth = R.r(0.8, 1.6);
    g.beginPath();
    g.moveTo(N / 2, N / 2);
    g.quadraticCurveTo(N / 2 + Math.cos(a + 0.15) * N * 0.25, N / 2 + Math.sin(a + 0.15) * N * 0.25, N / 2 + Math.cos(a) * N * 0.48, N / 2 + Math.sin(a) * N * 0.48);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function lilyPadGeo() {
  const g = new THREE.CircleGeometry(1, 28, 0.2, Math.PI * 2 - 0.4);
  g.rotateX(-Math.PI / 2);
  // mép hơi vểnh
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    p.setY(i, r > 0.85 ? (r - 0.85) * 0.25 : 0);
  }
  g.computeVertexNormals();
  return g;
}
function lilyFlowerGeo(pink) {
  const geos = [],
    R = rngKit(mulberry32(pink ? 9 : 7));
  const cPet = pink ? new THREE.Color(0.95, 0.62, 0.72) : new THREE.Color(0.97, 0.95, 0.9),
    cBase = pink ? new THREE.Color(0.85, 0.35, 0.5) : new THREE.Color(0.9, 0.88, 0.72);
  for (const [n, len, tilt, rot] of [
    [10, 0.11, 0.35, 0],
    [9, 0.095, 0.75, 0.3],
    [7, 0.075, 1.1, 0.15],
  ])
    for (let i = 0; i < n; i++) {
      const s = new THREE.Shape();
      s.moveTo(0, 0);
      s.quadraticCurveTo(0.028, len * 0.45, 0, len);
      s.quadraticCurveTo(-0.028, len * 0.45, 0, 0);
      const g = new THREE.ShapeGeometry(s, 6);
      // cong lòng thìa
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) p.setZ(k, -Math.pow(Math.abs(p.getX(k)) / 0.028, 2) * 0.008);
      g.rotateX(-Math.PI / 2 + tilt);
      g.rotateY((i / n) * Math.PI * 2 + rot + R.r(-0.1, 0.1));
      const c = new Float32Array(p.count * 3);
      for (let k = 0; k < p.count; k++) {
        const t = Math.min(1, Math.hypot(p.getX(k), p.getZ(k)) / len);
        _c.copy(cBase).lerp(cPet, Math.min(1, t * 1.6));
        c.set([_c.r, _c.g, _c.b], k * 3);
      }
      g.deleteAttribute('uv');
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      geos.push(g.toNonIndexed());
    }
  // nhuỵ vàng
  const st = new THREE.CylinderGeometry(0.022, 0.016, 0.03, 10).translate(0, 0.02, 0).toNonIndexed();
  st.deleteAttribute('uv');
  const sc = new Float32Array(st.attributes.position.count * 3);
  for (let k = 0; k < sc.length; k += 3) sc.set([0.95, 0.75, 0.18], k);
  st.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  geos.push(st);
  for (const g of geos) g.deleteAttribute('normal');
  const m = mergeGeometries(geos);
  m.computeVertexNormals();
  return m;
}

/* ---------------- Bến gỗ + thuyền ---------------- */
const _m4 = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _v = new THREE.Vector3(),
  _s = new THREE.Vector3(1, 1, 1),
  _e = new THREE.Euler();
/** hộp gỗ UV theo mét (thớ theo trục X), lệch UV ngẫu nhiên */
function plank(len, h, d, R) {
  const g = new THREE.BoxGeometry(len, h, d),
    p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv,
    ou = R.r(0, 4),
    ov = R.r(0, 4);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i));
    let u, v;
    if (ax > 0.5) ((u = p.getZ(i)), (v = p.getY(i)));
    else if (ay > 0.5) ((u = p.getX(i)), (v = p.getZ(i)));
    else ((u = p.getX(i)), (v = p.getY(i)));
    uv.setXY(i, u / 1.6 + ou, v / 1.6 + ov);
  }
  return g;
}
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(_m4.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(1, 1, 1)));
function dockGroup(level) {
  const R = rngKit(mulberry32(4242)),
    size = level == 'low' ? 512 : 1024,
    wood = matte(pbrMat('weathered_planks', size), { ...WEATHERED, k: 1.15 }),
    post = matte(pbrMat('weathered_planks', size), { ...WEATHERED, k: 0.85, moss: 0.3 });
  const deck = [],
    posts = [],
    circles = [],
    segs = [];
  const y = DOCK.y,
    W = DOCK.w;
  // ván sàn ngang (lệch nhẹ, khe hở), hai dầm dọc, cọc từng cặp
  for (let a = A0 + 0.08; a < DOCK.len - 0.05; a += 0.165) {
    const g = plank(W + R.r(-0.04, 0.06), 0.035, 0.15, R);
    g.rotateY(Math.PI / 2);
    place(g, 0, 0, 0, R.r(-0.01, 0.01), R.r(-0.012, 0.012), 0);
    const [x, z] = dockW(a, R.r(-0.03, 0.03));
    g.rotateY(-DOCK.dir);
    g.translate(x, y - 0.018 + R.r(-0.006, 0.006), z);
    deck.push(g);
  }
  for (const b of [-W / 2 + 0.12, W / 2 - 0.12]) {
    const len = DOCK.len - A0,
      g = plank(len, 0.16, 0.09, R),
      [x, z] = dockW(A0 + len / 2, b);
    g.rotateY(-DOCK.dir).translate(x, y - 0.115, z);
    deck.push(g);
  }
  // cọc: từ đáy (cắm sâu) lên trên mặt sàn; hai cọc cuối cao hơn để buộc thuyền
  const nP = Math.max(2, Math.round((DOCK.len - A0) / 2.3));
  for (let i = 0; i <= nP; i++) {
    const a = A0 + 0.25 + ((DOCK.len - A0 - 0.5) * i) / nP;
    for (const sd of [-1, 1]) {
      const b = sd * (W / 2 + 0.06),
        [x, z] = dockW(a, b),
        bot = surfH(x, z) - 0.5,
        top = y + (i == nP ? 0.75 : i == 0 ? 0.1 : 0.12) + R.r(-0.03, 0.03),
        h = top - bot,
        g = new THREE.CylinderGeometry(0.085, 0.095, h, 10, 1);
      // UV: vân dọc thân cọc
      const uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 0.6 + i * 0.37, uv.getY(k) * h * 0.6);
      g.translate(x, bot + h / 2, z);
      posts.push(g);
      if (i == nP || i == 0) {
        // nắp cọc vát
      }
      circles.push({ x, z, r: 0.1, y: surfH(x, z) });
    }
  }
  // thanh giằng chéo dưới sàn (giữa các cặp cọc)
  for (let i = 0; i < nP; i++) {
    const a = A0 + 0.25 + ((DOCK.len - A0 - 0.5) * (i + 0.5)) / nP,
      [x, z] = dockW(a, 0),
      g = plank(W + 0.1, 0.1, 0.06, R);
    g.rotateY(Math.PI / 2 - DOCK.dir);
    g.rotateZ(0);
    g.translate(x, y - 0.25, z);
    deck.push(g);
  }
  const grp = new THREE.Group();
  grp.name = 'lake-dock';
  const md = new THREE.Mesh(mergeGeometries(deck), wood),
    mp = new THREE.Mesh(mergeGeometries(posts), post);
  for (const m of [md, mp]) {
    m.castShadow = m.receiveShadow = true;
    grp.add(m);
  }
  // cọc buộc thuyền cuối bến: dây quấn vài vòng
  return { group: grp, circles, segs };
}

/** thuyền chèo gỗ: vỏ ván dọc (Weathered Planks sơn xanh bạc màu), mạn, 2 băng ngồi, ván sàn, mái chèo, cọc chèo */
function boatGroup(level) {
  const size = level == 'low' ? 512 : 1024,
    R = rngKit(mulberry32(808)),
    { L, B, D } = BOAT;
  const hullT = pbr('weathered_planks', size);
  const paint = new THREE.MeshStandardMaterial({ map: hullT.map, normalMap: hullT.normalMap, roughnessMap: hullT.arm, roughness: 1, metalness: 0, color: new THREE.Color(0.42, 0.55, 0.5), side: THREE.DoubleSide });
  matte(paint, { sat: 0.35, k: 1, moss: 0.05, rough: 0.85, env: 0.3, tint: [0.75, 0.95, 0.88] });
  const wood = matte(pbrMat('weathered_planks', size), WEATHERED);
  // vỏ: lưới (dọc thân t x quanh mặt cắt u), gốc ở giữa thân, mũi +X
  const NT = 40,
    NU = 12,
    pos = [],
    uv = [],
    idx = [];
  const half = (t) => {
    // t: -1 (đuôi vuông) .. 1 (mũi nhọn)
    const s = t > 0 ? Math.pow(1 - Math.pow(t, 2.1), 0.62) : 1 - 0.3 * Math.pow(-t, 2.4);
    return (B / 2) * s;
  };
  const sheer = (t) => D + 0.07 * t * t + (t > 0 ? 0.06 * t * t * t : 0);
  const keel = (t) => (t > 0.6 ? ((t - 0.6) / 0.4) ** 2 * D * 0.75 : 0) + (t < -0.8 ? ((-t - 0.8) / 0.2) * 0.08 : 0);
  for (let i = 0; i <= NT; i++) {
    const t = -1 + (2 * i) / NT,
      x = (t * L) / 2,
      hb = half(t),
      top = sheer(t),
      kb = keel(t);
    for (let j = 0; j <= 2 * NU; j++) {
      const u = (j - NU) / NU, // -1 .. 1 quanh đáy
        au = Math.abs(u),
        sx = Math.sign(u) * hb * Math.pow(Math.sin((au * Math.PI) / 2), 0.55),
        yy = kb + (top - kb) * Math.pow(au, 1.7);
      pos.push(x, yy, sx);
      uv.push(x / 1.2, (u * (hb + top)) / 0.9);
    }
  }
  const NJ = 2 * NU + 1;
  for (let i = 0; i < NT; i++)
    for (let j = 0; j < 2 * NU; j++) {
      const a = i * NJ + j,
        b = a + 1,
        c = a + NJ,
        d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const hull = new THREE.BufferGeometry();
  hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  hull.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  hull.setIndex(idx);
  hull.computeVertexNormals();
  const parts = [];
  // ván đuôi
  {
    const t = -1,
      hb = half(t),
      top = sheer(t),
      kb = keel(t),
      s = new THREE.Shape();
    s.moveTo(-hb, top);
    for (let j = 0; j <= 2 * NU; j++) {
      const u = (j - NU) / NU,
        au = Math.abs(u);
      s.lineTo(Math.sign(u) * hb * Math.pow(Math.sin((au * Math.PI) / 2), 0.55), kb + (top - kb) * Math.pow(au, 1.7));
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false });
    g.rotateY(-Math.PI / 2).translate((-L / 2) + 0.0, 0, 0);
    parts.push([g, paint]);
  }
  // mạn (thanh gỗ chạy dọc mép trên)
  for (const sd of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= NT; i++) {
      const t = -1 + (2 * i) / NT;
      pts.push(new THREE.Vector3((t * L) / 2, sheer(t) + 0.012, sd * half(t)));
    }
    parts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.026, 6), wood]);
  }
  // ván sàn (che mặt nước bên trong thuyền), 2 băng ngồi, đà mũi
  {
    const fy = 0.2; // trên mặt hồ (y cục bộ 0.16 ± 0.02) để ván không chìm loang lổ
    for (let k = -3; k <= 3; k++) {
      const z = k * 0.1,
        g = plank(L * 0.74, 0.02, 0.085, R);
      g.translate(-0.05, fy, z);
      parts.push([g, wood]);
    }
    for (const [x, w] of [
      [-0.95, half(-0.51) * 2 - 0.04],
      [0.35, half(0.19) * 2 - 0.06],
      [-1.58, half(-0.85) * 2 - 0.06],
    ]) {
      const g = plank(0.24, 0.035, w, R);
      g.translate(x, D * 0.78, 0);
      parts.push([g, wood]);
    }
  }
  // mái chèo: cán tròn + bản chèo, gác trong lòng thuyền
  for (const sd of [-1, 1]) {
    const shaft = new THREE.CylinderGeometry(0.02, 0.02, 2.2, 8).rotateZ(Math.PI / 2),
      bladeG = plank(0.5, 0.012, 0.13, R).translate(1.25, 0, 0);
    const g = mergeGeometries([shaft, bladeG]);
    place(g, -0.25, D * 0.78 + 0.045, sd * 0.33, 0, sd * 0.06, 0);
    parts.push([g, wood]);
  }
  // cọc chèo kim loại nhỏ
  const iron = new THREE.MeshStandardMaterial({ color: 0x2c2a27, roughness: 0.55, metalness: 0.7 });
  for (const sd of [-1, 1]) {
    const g = new THREE.TorusGeometry(0.035, 0.008, 6, 12, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI / 2);
    g.translate(-0.15, sheer(-0.08) + 0.05, sd * half(-0.08));
    parts.push([g, iron]);
  }
  const grp = new THREE.Group();
  grp.name = 'lake-boat';
  const hm = new THREE.Mesh(hull, paint);
  hm.castShadow = hm.receiveShadow = true;
  grp.add(hm);
  // bịt lòng thuyền ngay trên mặt ván sàn: mặt hồ không lộ trong lòng thuyền
  {
    const ys = 0.222,
      sec = [];
    for (let i = 0; i <= NT; i++) {
      const t = -1 + (2 * i) / NT,
        kb = keel(t),
        top = sheer(t);
      if (ys <= kb + 0.002) continue;
      const au = Math.min(1, Math.pow((ys - kb) / (top - kb), 1 / 1.7));
      sec.push([(t * L) / 2 + (i == 0 ? 0.035 : 0), half(t) * Math.pow(Math.sin((au * Math.PI) / 2), 0.55) * 0.985]);
    }
    grp.add(hullSeal(sec, ys));
  }
  const byMat = new Map();
  for (const [g, m] of parts) {
    const gg = g.index ? g.toNonIndexed() : g;
    if (!gg.attributes.uv) gg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(gg.attributes.position.count * 2), 2));
    (byMat.get(m) || byMat.set(m, []).get(m)).push(gg);
  }
  for (const [m, list] of byMat) {
    const mesh = new THREE.Mesh(mergeGeometries(list), m);
    mesh.castShadow = mesh.receiveShadow = true;
    grp.add(mesh);
  }
  return grp;
}

/** dây thừng (Rope 001) từ cọc cuối bến tới mũi thuyền, võng xuống */
function ropeMesh(level, a, b) {
  const size = level == 'low' ? 512 : 1024,
    t = pbr('rope001', size, 1),
    mid = a.clone().lerp(b, 0.5);
  mid.y = Math.min(a.y, b.y) - 0.25;
  const curve = new THREE.CatmullRomCurve3([a, a.clone().lerp(mid, 0.5).setY(a.y - 0.12), mid, mid.clone().lerp(b, 0.5).setY(b.y - 0.1), b]),
    g = new THREE.TubeGeometry(curve, 40, 0.014, 6);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * curve.getLength() * 8, uv.getY(i));
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, roughness: 1, metalness: 0, color: 0xcbb89a }));
  m.castShadow = true;
  return m;
}

/* ---------------- Suối chảy vào hồ ---------------- */
function inflowMesh(normals) {
  const P = INFLOW_PTS,
    pos = [],
    col = [],
    uv = [],
    idx = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      nx = -p.tz,
      nz = p.tx,
      q = P[Math.min(P.length - 1, i + 2)],
      o = P[Math.max(0, i - 2)],
      slope = Math.max(0, (o.y - q.y) / Math.max(0.3, Math.hypot(q.x - o.x, q.z - o.z))),
      w = 0.45 + 0.2 * fbm(p.s * 0.3, 1.7) + (i > P.length - 12 ? (i - P.length + 12) * 0.08 : 0),
      foam = ss(0.45, 1.2, slope) * (0.45 + 0.55 * fbm(p.s * 0.9, 3.3)),
      end = i > P.length - 6 ? (P.length - 1 - i) / 6 : 1;
    for (const sd of [-1, 1]) {
      pos.push(p.x + nx * w * sd, p.y + 0.03 + foam * 0.03, p.z + nz * w * sd);
      _c.setRGB(0.07, 0.11, 0.09).lerp(_c.clone().setRGB(0.82, 0.86, 0.84), foam * 0.7);
      col.push(_c.r, _c.g, _c.b, (0.5 + 0.35 * foam) * end);
      uv.push(sd * 0.5 + 0.5, p.s / 1.4);
    }
  }
  for (let i = 0; i < P.length - 1; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nt = normals.clone();
  nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
  nt.repeat.set(0.6, 1.2);
  nt.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.2, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(0.9, 0.9), depthWrite: false, envMapIntensity: 0.55 });
  const m = new THREE.Mesh(g, mat);
  m.name = 'lake-inflow';
  m.renderOrder = 2;
  return { mesh: m, tex: nt };
}

/* ---------------- Dựng ---------------- */
export function addLake(scene, { sea = null, level = 'mid' } = {}) {
  const group = new THREE.Group();
  group.name = 'lake';
  scene.add(group);
  const R = rngKit(mulberry32(1337));
  // đáy + bãi sỏi
  group.add(bedMesh(level));
  // mặt nước (phản chiếu phẳng)
  const normals = waterNormals(256);
  const texW = level == 'low' ? 384 : level == 'high' ? 1024 : 768;
  const water = new Reflector(waterGeo(), { textureWidth: texW, textureHeight: texW, clipBias: 0.002, shader: LakeShader, multisample: level == 'low' ? 0 : 4 });
  water.rotation.x = -Math.PI / 2;
  water.position.set(LAKE.x, LAKE.L, LAKE.z);
  water.name = 'lake-water';
  water.renderOrder = 3;
  const wm = water.material;
  wm.uniforms.tNormal.value = normals;
  wm.transparent = true;
  wm.depthWrite = false;
  wm.fog = true;
  wm.blending = THREE.CustomBlending;
  wm.blendSrc = THREE.OneFactor;
  wm.blendDst = THREE.OneMinusSrcAlphaFactor;
  group.add(water);
  // phản chiếu: tối đa 1 lần / khung hình, chỉ khi ở gần (≤ 900 m); Thấp: cách 1 khung; ẩn mặt biển trong lượt vẽ phản chiếu
  const reflBR = water.onBeforeRender;
  let allow = true,
    frame = 0,
    camNear = true,
    skip = level == 'low' ? 2 : 1;
  // cỏ thẻ / cụm cỏ quanh máy quay (hàng chục nghìn instance, gần như không thấy trong ảnh phản chiếu): ẩn trong lượt phản chiếu
  let grassList = [],
    grassAt = -1e9;
  water.onBeforeRender = function (renderer, sc, cam) {
    if (!allow || !camNear) return;
    allow = false;
    if (frame - grassAt > 120) {
      grassAt = frame;
      grassList = [];
      sc.traverse((o) => o.isInstancedMesh && !o.frustumCulled && o.material && o.material.alphaTest > 0 && grassList.push(o));
    }
    const sv = sea ? sea.visible : false,
      gv = grassList.map((o) => o.visible);
    if (sea) sea.visible = false;
    for (const o of grassList) o.visible = false;
    reflBR.call(this, renderer, sc, cam);
    if (sea) sea.visible = sv;
    grassList.forEach((o, i) => (o.visible = gv[i]));
  };

  // suối
  const inflow = inflowMesh(normals);
  group.add(inflow.mesh);

  // lau sậy + cỏ nến (gió), dày theo mảng dọc bờ
  const reedMat = windy(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 }), 0.03, 1.6);
  const spots = { reed: [], cattail: [] };
  for (let i = 0; i < 9000 && spots.reed.length + spots.cattail.length < 900; i++) {
    const a = R.r(0, 6.283),
      e = R.r(-3.2, 1.6),
      rr = shoreR(a) + e,
      x = LAKE.x + Math.cos(a) * rr,
      z = LAKE.z + Math.sin(a) * rr;
    const patch = fbm(Math.cos(a) * 2.2 + 4, Math.sin(a) * 2.2 - 1);
    if (patch < 0.47 || R.rng() > (patch - 0.47) * 4) continue;
    if (onDock(x, z, 2.2) || onDeck(x, z, 2.2) || Math.hypot(x - BOAT.x, z - BOAT.z) < 3.4) continue;
    const s = inflowQ(x, z, 3);
    if (s && s.d < 2.5) continue;
    const h = surfH(x, z);
    if (LAKE.L - h > 0.9) continue;
    (R.rng() < 0.28 ? spots.cattail : spots.reed).push({ x, y: h + 0.01, z, rot: R.r(0, 6.283), sx: R.r(0.8, 1.25), sy: R.r(0.75, 1.2), sz: R.r(0.8, 1.25), tx: R.r(-0.06, 0.06), tz: R.r(-0.06, 0.06) });
  }
  for (const kind of ['reed', 'cattail'])
    for (let v = 0; v < 3; v++) {
      const list = spots[kind].filter((_, i) => i % 3 == v);
      const m = new THREE.InstancedMesh(reedGeo(100 + v * 7 + (kind == 'reed' ? 0 : 50), kind), reedMat, list.length);
      list.forEach((p, i) => {
        _q.setFromEuler(_e.set(p.tx, p.rot, p.tz, 'YXZ'));
        m.setMatrixAt(i, _m4.compose(_v.set(p.x, p.y, p.z), _q, _s.set(p.sx, p.sy, p.sz)));
      });
      m.computeBoundingSphere();
      m.castShadow = true;
      m.receiveShadow = true;
      m.name = 'lake-' + kind;
      group.add(m);
    }

  // súng: vài đám lá trên mặt nước nông 0.5–2 m, xen hoa trắng / hồng
  {
    const pads = [],
      flowers = [[], []];
    for (let k = 0, made = 0; k < 600 && made < 11; k++) {
      const a = R.r(0, 6.283),
        rr = shoreR(a) * R.r(0.55, 0.9),
        cx = LAKE.x + Math.cos(a) * rr,
        cz = LAKE.z + Math.sin(a) * rr,
        d = LAKE.L - surfH(cx, cz);
      if (d < 0.6 || d > 2.2 || onDock(cx, cz, 5) || onDeck(cx, cz, 7) || Math.hypot(cx - BOAT.x, cz - BOAT.z) < 6) continue;
      made++;
      const n = R.i(30, 60),
        rad = R.r(2.5, 5.5);
      for (let i = 0; i < n; i++) {
        const t = Math.sqrt(R.rng()) * rad,
          b = R.r(0, 6.283),
          x = cx + Math.cos(b) * t,
          z = cz + Math.sin(b) * t;
        const dd = LAKE.L - surfH(x, z);
        if (dd < 0.35 || dd > 2.6) continue;
        if (pads.some((p) => Math.hypot(p.x - x, p.z - z) < (p.sx + 0.2) * 1.05)) continue;
        const s = R.r(0.22, 0.48);
        pads.push({ x, y: LAKE.L + 0.025, z, rot: R.r(0, 6.283), sx: s, sy: s, sz: s });
        if (R.rng() < 0.12) flowers[R.rng() < 0.35 ? 1 : 0].push({ x: x + R.r(-0.1, 0.1), y: LAKE.L + 0.03, z: z + R.r(-0.1, 0.1), rot: R.r(0, 6.283), sx: R.r(0.9, 1.3), sy: R.r(0.8, 1.1), sz: R.r(0.9, 1.3) });
      }
    }
    const pm = new THREE.MeshStandardMaterial({ map: lilyTex(), roughness: 0.42, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    const im = new THREE.InstancedMesh(lilyPadGeo(), pm, pads.length);
    pads.forEach((p, i) => {
      _q.setFromEuler(_e.set(0, p.rot, 0));
      im.setMatrixAt(i, _m4.compose(_v.set(p.x, p.y, p.z), _q, _s.set(p.sx, p.sy, p.sz)));
    });
    im.receiveShadow = true;
    im.name = 'lake-lilypads';
    im.computeBoundingSphere();
    group.add(im);
    const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
    flowers.forEach((list, k) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(lilyFlowerGeo(k == 1), fm, list.length);
      list.forEach((p, i) => {
        _q.setFromEuler(_e.set(0, p.rot, 0));
        m.setMatrixAt(i, _m4.compose(_v.set(p.x, p.y, p.z), _q, _s.set(p.sx, p.sy, p.sz)));
      });
      m.castShadow = true;
      m.name = 'lake-lily';
      m.computeBoundingSphere();
      group.add(m);
    });
  }

  // bến + thuyền + dây buộc
  const dock = dockGroup(level);
  group.add(dock.group);
  addGrime(dock.group);
  const boat = boatGroup(level);
  boat.position.set(BOAT.x, LAKE.L - 0.16, BOAT.z);
  boat.rotation.y = -BOAT.yaw;
  group.add(boat);
  {
    const [px, pz] = dockW(DOCK.len - 0.25 + 0.02, -(DOCK.w / 2 + 0.06)),
      a = new THREE.Vector3(px, DOCK.y + 0.62, pz),
      bow = new THREE.Vector3(BOAT.L / 2 - 0.12, BOAT.D + 0.1, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), -BOAT.yaw).add(boat.position);
    group.add(ropeMesh(level, a, bow));
    // vài vòng dây quấn quanh cọc
    const coil = new THREE.TorusGeometry(0.1, 0.016, 6, 16).rotateX(Math.PI / 2);
    const t = pbr('rope001', level == 'low' ? 512 : 1024);
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(coil, new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: 1, color: 0xcbb89a }));
      m.position.set(px, DOCK.y + 0.56 + k * 0.03, pz);
      m.rotation.z = (k - 1) * 0.08;
      group.add(m);
    }
  }

  // đá ven hồ + ven suối (model CC0, nạp nền)
  const rockC = [];
  loadModels(['namaqualand_boulder_02', 'rock_07']).then((M) => {
    const R2 = rngKit(mulberry32(9090)),
      big = [],
      small = [];
    for (let i = 0; i < 1600 && small.length < 120; i++) {
      const a = R2.r(0, 6.283),
        e = R2.r(-2, 5),
        rr = shoreR(a) + e,
        x = LAKE.x + Math.cos(a) * rr,
        z = LAKE.z + Math.sin(a) * rr;
      if (onDock(x, z, 1.6) || onDeck(x, z, 1.6) || Math.hypot(x - BOAT.x, z - BOAT.z) < 2.6) continue;
      if (fbm(Math.cos(a) * 3 + 9, Math.sin(a) * 3) < 0.48 && R2.rng() < 0.7) continue;
      const h = surfH(x, z),
        s = R2.r(0.25, 0.85) * (R2.rng() < 0.12 ? 1.8 : 1);
      small.push({ x, y: h - 0.12 * s, z, rot: R2.r(0, 6.283), tx: R2.r(-0.2, 0.2), tz: R2.r(-0.2, 0.2), sx: s, sy: s * R2.r(0.6, 1), sz: s * R2.r(0.8, 1.1) });
      if (s > 0.45 && LAKE.L - h < WADE + 0.2) rockC.push({ x, z, r: M.namaqualand_boulder_02.size.x * 0.34 * s, y: h });
    }
    // ven suối: đá to nhỏ hai bên + vài tảng giữa dòng ở thác
    for (let i = 0; i < INFLOW_PTS.length; i += 3) {
      const p = INFLOW_PTS[i];
      for (const sd of [-1, 1]) {
        if (R2.rng() < 0.35) continue;
        const off = R2.r(0.7, 1.6),
          x = p.x - p.tz * off * sd,
          z = p.z + p.tx * off * sd,
          s = R2.r(0.25, 0.7);
        if (lakeQ(x, z).e < 0) continue;
        small.push({ x, y: surfH(x, z) - 0.1 * s, z, rot: R2.r(0, 6.283), tx: R2.r(-0.3, 0.3), tz: R2.r(-0.3, 0.3), sx: s, sy: s * 0.8, sz: s });
      }
    }
    // tảng lớn (Rock 07) ở bờ đông bắc cạnh cửa suối + bờ bắc dốc
    for (const [a, e, s] of [
      [-0.95, 1.5, 1.0],
      [-0.75, 3, 1.4],
      [-1.25, 2.2, 0.8],
      [-2.1, 3.5, 1.2],
      [2.6, 3.2, 0.9],
    ]) {
      const rr = shoreR(a) + e,
        x = LAKE.x + Math.cos(a) * rr,
        z = LAKE.z + Math.sin(a) * rr;
      big.push({ x, y: surfH(x, z) - 0.3 * s, z, rot: a * 3.1, tx: 0.05, tz: -0.04, sx: s, sy: s * 0.75, sz: s });
      rockC.push({ x, z, r: Math.max(M.rock_07.size.x, M.rock_07.size.z) * 0.36 * s, y: surfH(x, z) });
    }
    group.add(instanced(M.namaqualand_boulder_02, small, { look: MOSSY }).group);
    group.add(instanced(M.rock_07, big, { look: MOSSY }).group);
    if (api.onColliders) api.onColliders();
  });

  /* va chạm: vùng đặc biệt (sàn bến gỗ, chặn nước sâu) + cọc / thuyền / đá */
  const boatC = [-1.1, 0, 1.1].map((k) => {
    const x = BOAT.x + Math.cos(BOAT.yaw) * k,
      z = BOAT.z + Math.sin(BOAT.yaw) * k;
    return { x, z, r: 0.55, y: LAKE.L - 0.3 };
  });
  const near = (x, z) => Math.abs(x - LAKE.x) < 80 && Math.abs(z - LAKE.z) < 72;
  const zone = {
    floor(x, z, qf) {
      if (!near(x, z)) return null;
      if (onDock(x, z, 0.02) && qf > DOCK.y - 0.9) return DOCK.y;
      // đáy hồ / bãi sỏi nhìn thấy (địa hình bên dưới hạ thấp hơn lớp sỏi)
      if (lakeQ(x, z).e < BED_E) return Math.max(surfH(x, z), mtnH(x, z)) + 0.03;
      return null;
    },
    ceil: () => 1e9,
    block(x, z) {
      if (!near(x, z) || onDock(x, z, 0.05) || LAKE_DECKS.some((f) => f(x, z))) return false;
      const q = lakeQ(x, z);
      if (q.e > 0) return false;
      return LAKE.L - surfH(x, z) > WADE;
    },
    surf(x, z, g) {
      if (!near(x, z)) return null;
      if (onDock(x, z, 0.02) && g > DOCK.y - 0.05) return 'wood';
      if (lakeQ(x, z).e < 0.3 && g < LAKE.L + 0.02) return 'water';
      const s = inflowQ(x, z, 1);
      if (s && s.d < 0.6) return 'water';
      if (lakeQ(x, z).e < BED_E - 1) return 'stone';
      return null;
    },
  };

  /* âm thanh: điểm gần nhất trên bờ, mạch suối */
  const audioS = { lake: new THREE.Vector3(), d: 1e9, stream: new THREE.Vector3(), streamD: 1e9, center: new THREE.Vector3(LAKE.x, LAKE.L, LAKE.z), night: 0 };
  let nightK = 0;
  function audio(cam) {
    const q = lakeQ(cam.x, cam.z),
      k = Math.max(0, q.R) / Math.max(q.r, 1e-3);
    if (q.e > 0) audioS.lake.set(LAKE.x + (cam.x - LAKE.x) * k, LAKE.L + 0.3, LAKE.z + (cam.z - LAKE.z) * k);
    else audioS.lake.set(cam.x, LAKE.L + 0.3, cam.z);
    audioS.d = Math.hypot(Math.max(0, q.e), cam.y - LAKE.L - 1.7);
    let bd = 1e9,
      bp = null;
    for (let i = 0; i < INFLOW_PTS.length; i += 4) {
      const p = INFLOW_PTS[i],
        d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z);
      if (d < bd) ((bd = d), (bp = p));
    }
    if (bp) audioS.stream.set(bp.x, bp.y, bp.z);
    audioS.streamD = bd;
    audioS.night = nightK;
    return audioS;
  }

  let t0 = 0;
  const api = {
    group,
    zone,
    colliders: () => ({ circles: [...dock.circles, ...boatC, ...rockC], segs: dock.segs }),
    onColliders: null,
    /** mỗi khung: thời gian (s), vị trí máy quay */
    update(t, cam) {
      frame++;
      camNear = Math.hypot(cam.x - LAKE.x, cam.z - LAKE.z) < 900 && group.visible;
      allow = frame % skip == 0;
      wm.uniforms.time.value = t;
      inflow.tex.offset.y = -t * 0.9;
      // thuyền dập dềnh nhẹ
      boat.position.y = LAKE.L - 0.16 + Math.sin(t * 1.1) * 0.012 + Math.sin(t * 0.47) * 0.006;
      boat.rotation.z = Math.sin(t * 0.8) * 0.012;
      boat.rotation.x = Math.sin(t * 0.63 + 1) * 0.008;
      boat.rotation.y = -BOAT.yaw + Math.sin(t * 0.11) * 0.02;
      t0 = t;
    },
    /** hướng + màu nắng (mặt trời / trăng), độ sáng chung 0..1 */
    setSun(dir, col, k, light, night) {
      wm.uniforms.sunDir.value.copy(dir);
      wm.uniforms.sunCol.value.copy(col).multiplyScalar(k);
      wm.uniforms.light.value = light;
      nightK = night;
    },
    setQuality(q) {
      skip = q == 'low' ? 2 : 1;
    },
    audio,
  };
  return api;
}
