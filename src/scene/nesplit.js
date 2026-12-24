/* Đảo Vọng Hải bổ đôi (số liệu + độ cao: nesite.js):
 * - Địa hình: lưới 1 m chia ô 60 m, 3 mức chi tiết theo khoảng cách (như Đảo núi lớn); vách vực / vách thềm / sườn dốc
 *   phủ đá Rock Face 03 chiếu ba mặt theo toạ độ thế giới (không kéo giãn), mặt thoải giữ cỏ / cát (Leafy Grass, Sand 03).
 * - Eo biển dưới đáy vực: dải nước chảy (vệt bọt trôi dọc vực, bọt trắng vỗ chân vách).
 * - Cầu treo: 2 cặp tháp thép sơn (Metal 016) trên bệ bê tông (Concrete Wall 008), cáp chính + cáp neo + dây treo
 *   (Rope 001 khử màu thành cáp thép), khung dầm thép mạ (Metal 032), ván gỗ (Weathered Planks), lan can cột thép + 4 dây cáp;
 *   mặt cầu đung đưa theo gió, rung mạnh hơn khi có người đi; đi bộ được, va chạm lan can.
 * - Hai hầm (vách Rock Face 03, sàn lát Grey Stone Path kín + bậc đá, đèn lồng Wooden Lantern 01 trên giá sắt gỉ Rusty Metal 02),
 *   cửa vòm đá đẽo (Medieval Blocks 02), tường chắn sân cửa (Castle Wall Slates).
 * - Đường mòn đá: phiến lát + bậc đá chỗ dốc + đá viền (Grey Stone Path), không cây mọc trên đường. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm } from './util.js';
import { CLEAR_FNS } from './route.js';
import { SEA } from './tide.js';
import { addGrime, skirtCircle } from './groundgrime.js';
import { detailMat, hAt } from './terrain.js';
import { addSpeciesArea } from './vegetation.js';
import { MOSSY, boxUV, instanced, pbr, pbrMat, matte } from './props.js';
import { stoneLook } from './paths.js';
import { mulberry32, rngKit } from './rng.js';
import {
  BEACH,
  BR,
  BRG,
  CANYON,
  HELI,
  NE,
  NE_GS,
  NE_I,
  NE_NG,
  NE_STEPS,
  NE_TRAILS,
  PORTALS,
  SHELF,
  TRAIL_W,
  TUNNELS,
  TUN_HW,
  bridgeSway,
  canyonPt,
  canyonQ,
  carved,
  floorW,
  inCut,
  inNE,
  natural,
  neH,
  neHv,
  neTrailQ,
  portalL,
  ss,
  tunnelQ,
} from './nesite.js';

const HW = TUN_HW,
  WALL_H = 2.2,
  ARCH_TOP = WALL_H + HW;
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
const V3 = THREE.Vector3;

/* ======================= chừa trống (cây / cỏ / hoa / đá) ======================= */
CLEAR_FNS.push((x, z, pad) => {
  if (!inNE(x, z)) return false;
  const t = neTrailQ(x, z);
  if (t && t.d < TRAIL_W / 2 + 0.9 + pad) return true;
  if (Math.hypot(x - HELI.x, z - HELI.z) < HELI.r + 3 + pad) return true;
  for (const P of Object.values(PORTALS)) {
    const [al, la] = portalL(P, x, z);
    if (al > -(P.apron || 0) - 3 - pad && al < 3 && Math.abs(la) < (P.hw || HW) + 2.5 + pad) return true;
  }
  const q = canyonQ(x, z);
  if (q) {
    for (const S of SHELF) if (Math.sign(q.lat) == S.sd && Math.abs(q.lat) > S.a0 - 2 && Math.abs(q.lat) < S.a1 + 2 && q.t > S.t0 - 2 && q.t < S.t1 + 2) return true;
    if (Math.abs(q.lat) < floorW(q.t) + 3) return true; // eo biển + chân vách
  }
  return false;
});

/* ======================= cây: rừng nửa đông + cây bám mép vực ======================= */
/** mép vực (|lat| nơi vách gặp sườn tự nhiên) tại t, bên sd: tính dần, lưu theo t mỗi 4 m */
const RIM = new Map();
export function rimLat(t, sd) {
  const k = Math.round(t / 4) * 2 + (sd > 0 ? 1 : 0);
  let a = RIM.get(k);
  if (a != null) return a;
  const tt = Math.round(t / 4) * 4;
  for (a = 12; a < 80; a += 1) {
    const p = canyonPt(tt, sd * a);
    if (carved(p.x, p.z) > natural(p.x, p.z) - 0.5) break;
  }
  RIM.set(k, a);
  return a;
}
{
  const far = [1e5, 1e5];
  // rừng nửa đông (rừng cũ quanh bãi đáp chỉ phủ tới ~x 600)
  const east = (K) => {
    const x = 520 + K.rng() * 190,
      z = -930 + K.rng() * 420,
      q = canyonQ(x, z);
    return q && q.lat < 8 ? far : [x, z];
  };
  // cây bám mép vực hai bên (thông / bách / bụi), cách mép 0.5–9 m
  const rim = (K) => {
    const t = 30 + K.rng() * (CANYON.L - 70),
      sd = K.rng() < 0.5 ? -1 : 1,
      p = canyonPt(t, sd * (rimLat(t, sd) + 0.5 + K.rng() * 8.5));
    return [p.x, p.z];
  };
  addSpeciesArea([
    ...[
      ['spruce', 'spruceE', 240, [14, 140]],
      ['pine', 'pineE', 160, [10, 140]],
      ['oak', 'oakE', 70, [3.5, 60]],
      ['young', 'youngE', 90, [3, 90]],
      ['bush', 'bushE', 260, [2.6, 120]],
      ['shrub', 'shrubE', 200, [2.5, 110]],
      ['palmA', 'palmAE', 16, [0.6, 4.5]],
    ].map(([base, key, n, band]) => ({ base, key, n, band, pos: east, lod: true })),
    ...[
      ['pine', 'pineR', 120, [8, 170]],
      ['spruce', 'spruceR', 90, [8, 170]],
      ['bush', 'bushR', 160, [4, 170]],
      ['shrub', 'shrubR', 120, [4, 170]],
    ].map(([base, key, n, band]) => ({ base, key, n, band, pos: rim, lod: true })),
  ]);
}

/* ======================= địa hình ======================= */
const cS = new THREE.Color(0xd8c39a),
  cWet = new THREE.Color(0x8c7a5c),
  cG = new THREE.Color(0x4f6b32),
  cG2 = new THREE.Color(0x2f4a23),
  cR = new THREE.Color(0x67604f), // đá: nâu xám ấm, sẫm hơn (cũ 0x77716a nhạt)
  cRw = new THREE.Color(0x3e3c37),
  cDirt = new THREE.Color(0x6b4e33),
  cGravel = new THREE.Color(0x7d766a),
  cDry = new THREE.Color(0x6c7a3e), // cỏ khô: vàng ô liu nhưng kênh lục trội (cũ 0x7c7642 bị móc thời tiết coi là đất -> vũng nước trắng loá trên mảng rộng khi mưa)
  tmp = new THREE.Color();
function colorAt(x, z, h, slope) {
  const n = fbm(x * 0.05, z * 0.05);
  if (h < 0.4) tmp.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
  else if (h < 2.2) tmp.copy(cS);
  else
    tmp
      .copy(cG)
      .lerp(cG2, n)
      .lerp(cS, Math.min(1, Math.max(0, (3.4 + (n - 0.5) * 1.2 - h) / 1.6)))
      .lerp(cR, Math.min(0.6, Math.max(0, (slope - 1.0) * 0.7)) + Math.min(0.3, Math.max(0, (h - 110) / 160)));
  if (h > 2.6) {
    const n2 = fbm(x * 0.012 + 5.3, z * 0.012 - 2.1),
      k = ss(2.6, 5, h);
    tmp.lerp(cDry, Math.max(0, n2 - 0.52) * 1.5 * k).lerp(cG2, Math.max(0, 0.46 - n2) * 1.3 * k);
  }
  tmp.multiplyScalar(0.9 + n * 0.2);
  // vách đá: xám ấm, chân vách sát nước ẩm sẫm + rêu tảo
  if (slope > 1.4) {
    tmp.lerp(cR, ss(1.4, 2.4, slope));
    if (h < 3.5) tmp.lerp(cRw, 0.75 * (1 - ss(0.5, 3.5, h)));
  }
  // nền thềm cầu, sân cửa hầm, mỏm trực thăng: sỏi đá
  if (Math.abs(h - BR.Y) < 0.05 && slope < 0.2) tmp.lerp(cGravel, 0.75);
  if (Math.hypot(x - HELI.x, z - HELI.z) < HELI.r + 1.5) tmp.lerp(cGravel, 0.7);
  const t = neTrailQ(x, z);
  if (t) {
    const ragged = 0.35 * (fbm(x * 0.6, z * 0.6) - 0.5),
      k = 1 - Math.min(1, Math.max(0, (t.d - 0.6 + ragged) / 2.0));
    if (k > 0) tmp.lerp(h < 2.2 ? cWet : cDirt, k * (h < 2.2 ? 0.35 : 0.8));
  }
  return tmp;
}

/* ô bị bỏ (lỗ trên mặt đất ngay sau cửa hầm: lòng hầm + tường cửa che kín) — chỉ ở mức chi tiết mịn nhất */
const HOLES = Object.values(PORTALS).map((P) => ({ P, top: P.F + ARCH_TOP + 0.8, max: P.F + ARCH_TOP + 0.6 }));
function holeCell(i, j) {
  const x = NE.x0 + (i + 0.5) * NE_GS,
    z = NE.z0 + (j + 0.5) * NE_GS;
  for (const H of HOLES) {
    const [al, la] = portalL(H.P, x, z);
    if (al < 0.15 || al > 7 || Math.abs(la) > HW + 0.9) continue;
    const m = Math.min(neHv(i, j), neHv(i + 1, j), neHv(i, j + 1), neHv(i + 1, j + 1));
    if (m < H.top) {
      H.max = Math.max(H.max, neHv(i, j), neHv(i + 1, j), neHv(i, j + 1), neHv(i + 1, j + 1));
      return true;
    }
  }
  return false;
}

/** vật liệu mặt đất: chi tiết cỏ / cát (terrain.js) + đá Rock Face 03 chiếu ba mặt trên mặt dốc */
function groundMat() {
  const mat = detailMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  const rk = pbr('rock_face_03', 1024),
    ob = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    ob(sh, r);
    sh.uniforms.tNeRk = { value: rk.map };
    sh.uniforms.tNeRkN = { value: rk.normalMap };
    sh.fragmentShader = 'uniform sampler2D tNeRk,tNeRkN;\n' + sh.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
{vec3 wn=normalize(inverseTransformDirection(normal,viewMatrix));
 float rk=1.-smoothstep(.4,.64,wn.y); // phủ đúng vùng đá dốc của detailMat (cùng ngưỡng) bằng đá Rock Face 03 hai tỉ lệ
 if(rk>.002){
  vec3 bw=pow(abs(wn),vec3(4.));bw/=bw.x+bw.y+bw.z;
  vec2 a1=vWp.zy*.14,a2=vWp.xz*.14,a3=vWp.xy*.14,b1=vWp.zy*.031+.37,b2=vWp.xz*.031+.37,b3=vWp.xy*.031+.37;
  vec3 c=(texture2D(tNeRk,a1).rgb*bw.x+texture2D(tNeRk,a2).rgb*bw.y+texture2D(tNeRk,a3).rgb*bw.z)*.62
        +(texture2D(tNeRk,b1).rgb*bw.x+texture2D(tNeRk,b2).rgb*bw.y+texture2D(tNeRk,b3).rgb*bw.z)*.38;
  // giữ màu nâu tự nhiên của đá (không khử màu + kéo tương phản như trước: sườn dốc bậc thang rộng nửa đông bị nhạt
  // trắng hồng khi nhìn từ cao), tông ấm hơi sẫm như vách đá các đảo khác (detailMat)
  c*=vec3(.9,.84,.76)*.8;
  // vệt ẩm sẫm + tảo sát mặt nước, rêu trên gờ hướng lên
  c*=mix(.55,1.,smoothstep(.3,3.,vWp.y));c=mix(c,c*vec3(.75,.85,.62),(1.-smoothstep(.5,2.5,vWp.y))*.6);
  // cỏ / rêu bám trên gờ, bậc hướng lên: lấy màu cỏ của đỉnh (vColor) thay vì đá trơ
  c=mix(c,vColor.rgb*vec3(.85,.95,.8)+c*.12,smoothstep(.3,.56,wn.y)*.65);
  diffuseColor.rgb=mix(diffuseColor.rgb,c*mix(vec3(1.),vColor.rgb/max(vec3(.2),vec3(dot(vColor.rgb,vec3(.33)))),.25),rk);
  vec3 n1=texture2D(tNeRkN,a1).xyz*2.-1.,n2=texture2D(tNeRkN,a2).xyz*2.-1.,n3=texture2D(tNeRkN,a3).xyz*2.-1.;
  n1=vec3(n1.xy+wn.zy,abs(n1.z)*wn.x);n2=vec3(n2.xy+wn.xz,abs(n2.z)*wn.y);n3=vec3(n3.xy+wn.xy,abs(n3.z)*wn.z);
  vec3 wN=normalize(n1.zyx*bw.x+n2.xzy*bw.y+n3.xyz*bw.z);
  normal=normalize(mix(normal,(viewMatrix*vec4(wN,0.)).xyz,rk));
 }}`,
    );
  };
  const ck = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => ck() + 'neRock';
  return mat;
}

const CHN = 60,
  NCH = NE_NG / CHN,
  LSTEP = [1, 3, 6],
  SKIRT = [1.5, 4, 9],
  NEAR = [150, 520];
let GMAT = null;
function buildChunk(ci, cj, lod) {
  const s = LSTEP[lod],
    n = CHN / s,
    nv = (n + 1) * (n + 1),
    nb = 4 * n,
    pos = new Float32Array((nv + nb) * 3),
    nor = new Float32Array((nv + nb) * 3),
    col = new Float32Array((nv + nb) * 3),
    i0 = ci * CHN,
    j0 = cj * CHN,
    NG = NE_NG;
  let hmax = -1e9;
  for (let b = 0; b <= n; b++)
    for (let a = 0; a <= n; a++) {
      const gi = i0 + a * s,
        gj = j0 + b * s,
        h = neHv(gi, gj),
        x = NE.x0 + gi * NE_GS,
        z = NE.z0 + gj * NE_GS,
        dx = (neHv(Math.min(NG, gi + s), gj) - neHv(Math.max(0, gi - s), gj)) / (2 * s * NE_GS),
        dz = (neHv(gi, Math.min(NG, gj + s)) - neHv(gi, Math.max(0, gj - s))) / (2 * s * NE_GS),
        l = Math.hypot(dx, 1, dz),
        o = (b * (n + 1) + a) * 3;
      hmax = Math.max(hmax, h);
      pos[o] = x;
      pos[o + 1] = h;
      pos[o + 2] = z;
      nor[o] = -dx / l;
      nor[o + 1] = 1 / l;
      nor[o + 2] = -dz / l;
      colorAt(x, z, h, Math.hypot(dx, dz));
      col[o] = tmp.r;
      col[o + 1] = tmp.g;
      col[o + 2] = tmp.b;
    }
  const ring = [];
  for (let a = 0; a < n; a++) ring.push(a);
  for (let b = 0; b < n; b++) ring.push(b * (n + 1) + n);
  for (let a = n; a > 0; a--) ring.push(n * (n + 1) + a);
  for (let b = n; b > 0; b--) ring.push(b * (n + 1));
  ring.forEach((v, k) => {
    const o = (nv + k) * 3;
    for (let q = 0; q < 3; q++) {
      pos[o + q] = pos[v * 3 + q];
      nor[o + q] = nor[v * 3 + q];
      col[o + q] = col[v * 3 + q];
    }
    pos[o + 1] -= SKIRT[lod];
  });
  const idx = [];
  for (let b = 0; b < n; b++)
    for (let a = 0; a < n; a++) {
      if (lod == 0 && holeCell(i0 + a, j0 + b)) continue;
      const va = b * (n + 1) + a,
        vb = va + n + 1,
        vc = vb + 1,
        vd = va + 1;
      idx.push(va, vb, vd, vb, vc, vd);
    }
  for (let k = 0; k < nb; k++) {
    const a = ring[k],
      b = ring[(k + 1) % nb],
      sa = nv + k,
      sb = nv + ((k + 1) % nb);
    idx.push(a, sa, b, b, sa, sb, a, b, sa, b, sb, sa);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, GMAT);
  m.matrixAutoUpdate = false;
  m.receiveShadow = true;
  m.castShadow = lod < 2;
  m.visible = false;
  m.name = 'ne-' + lod;
  return { m, hmax };
}
function addGround(group) {
  GMAT = groundMat();
  const chunks = [];
  for (let cj = 0; cj < NCH; cj++)
    for (let ci = 0; ci < NCH; ci++) {
      const { m, hmax } = buildChunk(ci, cj, 2);
      if (hmax < -9) {
        m.geometry.dispose();
        continue;
      }
      group.add(m);
      chunks.push({ ci, cj, x0: NE.x0 + ci * CHN * NE_GS, z0: NE.z0 + cj * CHN * NE_GS, m: [null, null, m], cur: -1, d: 1e9 });
    }
  const W = CHN * NE_GS;
  const want = (c) => {
    const t = c.cur;
    const lo = (k) => NEAR[k] + (t >= 0 && t <= k ? 12 : 0);
    return c.d < lo(0) ? 0 : c.d < lo(1) ? 1 : 2;
  };
  const stats = { built: 0, ms: 0 };
  function update(cam) {
    const queue = [];
    for (const c of chunks) {
      const dx = Math.max(c.x0 - cam.x, 0, cam.x - c.x0 - W),
        dz = Math.max(c.z0 - cam.z, 0, cam.z - c.z0 - W);
      c.d = Math.hypot(dx, dz);
      const w = want(c);
      if (!c.m[w]) queue.push([c.d, c, w]);
      let show = w;
      while (!c.m[show]) show++;
      if (show != c.cur) {
        if (c.cur >= 0 && c.m[c.cur]) c.m[c.cur].visible = false;
        c.m[show].visible = true;
        c.cur = show;
      }
      for (const [k, far] of [
        [0, 420],
        [1, 1400],
      ])
        if (c.m[k] && c.d > far && c.cur != k) {
          group.remove(c.m[k]);
          c.m[k].geometry.dispose();
          c.m[k] = null;
        }
    }
    if (!queue.length) return;
    queue.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now();
    for (const [, c, w] of queue) {
      const { m } = buildChunk(c.ci, c.cj, w);
      group.add(m);
      c.m[w] = m;
      stats.built++;
      if (performance.now() - t0 > 6) break;
    }
    stats.ms += performance.now() - t0;
  }
  return { update, stats, chunks };
}

/* ======================= eo biển: dải nước chảy dọc đáy vực ======================= */
function addStrait(group) {
  const pos = [],
    dep = [],
    uv = [],
    idx = [],
    NC = 28;
  let rows = 0;
  for (let t = -30; t <= CANYON.L + 30; t += 2, rows++) {
    const tc = Math.max(0, Math.min(CANYON.L, t)),
      half = floorW(tc) + 7;
    for (let c = 0; c <= NC; c++) {
      const lat = -half + (2 * half * c) / NC,
        p = canyonPt(tc, lat),
        x = p.x + p.tx * (t - tc),
        z = p.z + p.tz * (t - tc),
        h = hAt(x, z);
      pos.push(x, 0.06, z);
      dep.push(-h);
      uv.push(t, lat);
    }
    if (rows)
      for (let c = 0; c < NC; c++) {
        const a = (rows - 1) * (NC + 1) + c,
          b = a + NC + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(dep, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const U = { uT: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) }, uSea: SEA };
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: U,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: `uniform float uSea;attribute float depth;varying float vD;varying vec2 vUv;varying vec3 vW;
 void main(){vD=depth+uSea;vUv=uv;vec4 w=modelMatrix*vec4(position+vec3(0.,uSea,0.),1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform float uT;uniform vec3 uCol;varying float vD;varying vec2 vUv;varying vec3 vW;
 float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
 float fb(vec2 p){return vn(p)*.55+vn(p*2.1+3.)*.3+vn(p*4.3-1.)*.15;}
 void main(){
  if(vD<-.4)discard;
  // dòng chảy về phía bắc (t tăng) ~0.9 m/s, xoáy nhẹ; vệt bọt kéo dài theo dòng
  vec2 q=vec2(vUv.x*.09-uT*.085,vUv.y*.42);
  float st=smoothstep(.62,.86,fb(q+vec2(fb(q*.7+uT*.03)*.8,0.)));
  float mid=1.-smoothstep(4.,9.,abs(vUv.y));
  // bọt vỗ chân vách: vạch sóng dồn vào mép (độ sâu nhỏ), nhịp theo thời gian
  float e=clamp(vD,0.,3.);
  float ph=fract(e*.55-uT*.32+fb(vW.xz*.08)*.9);
  float wash=(1.-smoothstep(.05,1.6,e))*(.55+.45*smoothstep(.6,1.,ph))*smoothstep(-.4,.1,vD);
  float lace=smoothstep(.45,.7,fb(vW.xz*.6+uT*.15));
  float rim=(1.-smoothstep(.3,2.6,e))*lace*.8;
  float a=max(max(wash*.85,rim),st*(.28+.25*mid)*smoothstep(.8,2.,e));
  if(a<.02)discard;
  gl_FragColor=vec4(uCol,clamp(a,0.,.9));}`,
    }),
  );
  m.renderOrder = 2;
  m.frustumCulled = false;
  group.add(m);
  return U;
}

/* ======================= cầu treo ======================= */
/** đung đưa theo mặt cầu (uSw.x: dọc đứng, uSw.y: ngang; nhân sin(πs/L)) */
const SWAY = { uSw: { value: new THREE.Vector2(0, 0) } };
function swayMat(m, k = 1) {
  const ob = m.onBeforeCompile,
    ck = m.customProgramCacheKey;
  const f = (v) => v.toFixed(4);
  m.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(m, sh, r);
    sh.uniforms.uSw = SWAY.uSw;
    sh.vertexShader =
      'uniform vec2 uSw;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{vec2 d=transformed.xz-vec2(${f(BRG.A.x)},${f(BRG.A.z)});float s=dot(d,vec2(${f(BRG.ux)},${f(BRG.uz)}));
 float w=sin(3.14159*clamp(s/${f(BRG.L)},0.,1.))*${f(k)};
 transformed.y+=w*uSw.x;transformed.xz+=vec2(${f(BRG.cx)},${f(BRG.cz)})*w*uSw.y;}`,
      );
  };
  m.customProgramCacheKey = () => (ck ? ck.call(m) : '') + 'sway' + k;
  m.userData.swayK = k;
  return m;
}
/** vật liệu đổ bóng cùng độ dời đung đưa (không thì mặt cầu võng xuống tự nằm trong bóng của chính nó) */
function swayDepth(mesh) {
  const k = mesh.material.userData.swayK;
  if (k != null) mesh.customDepthMaterial = swayMat(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), k);
  return mesh;
}
/** vật liệu PBR nhám tối thiểu (như cablecar.js), tuỳ chọn khử màu */
function pmat(id, size, o = {}) {
  const t = pbr(id, size);
  const m = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.arm,
    metalnessMap: o.metal ? t.arm : null,
    aoMap: t.arm,
    roughness: 1,
    metalness: o.metal ?? 0,
    color: o.color ?? 0xffffff,
    envMapIntensity: o.env ?? 0.6,
    side: o.side ?? THREE.FrontSide,
  });
  const rmin = o.rmin ?? 0.5,
    ds = o.desat ?? 0;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=max(roughnessFactor,${rmin.toFixed(2)});`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l)*diffuse,${ds.toFixed(2)});}`);
  };
  m.customProgramCacheKey = () => 'nem' + rmin + '_' + ds;
  return m;
}
/** ống tròn dọc đường cong (cáp), uv theo mét */
function tube(pts, r, seg = 6) {
  const c = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2),
    L = c.getLength(),
    n = Math.max(2, Math.ceil(L / 0.6)),
    g = new THREE.TubeGeometry(c, n, r, seg, false),
    uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (L / 0.5), uv.getY(i) * 0.4);
  return g;
}
/** hộp đặt theo hai đầu (dầm, thanh giằng, dây treo) */
function beam(a, b, w, h) {
  const d = new V3().subVectors(b, a),
    L = d.length(),
    g = new THREE.BoxGeometry(w, h, L),
    up = Math.abs(d.y / L) > 0.99 ? new V3(1, 0, 0) : new V3(0, 1, 0);
  g.applyMatrix4(new THREE.Matrix4().lookAt(new V3(), d, up));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
function addBridge(group, ts) {
  const B = BRG,
    P = (s, c, y) => {
      const q = B.at(s, c);
      return new V3(q.x, y, q.z);
    };
  const M = {
    // thép sơn xám (tháp, cột lan can thềm), thép mạ (khung mặt cầu), ván gỗ, bê tông
    tower: pmat('metal016', ts, { metal: 0.1, rmin: 0.45, color: 0xb8bcc0, env: 1.3, desat: 0.6 }),
    frame: swayMat(pmat('metal032', ts, { metal: 0.25, rmin: 0.5, color: 0xb9bbbd, env: 0.7, desat: 0.7 })),
    plank: swayMat(matte(pbrMat('weathered_planks', ts, 1), { sat: 0.55, k: 1.05, rough: 0.85, env: 0.9 })),
    conc: pmat('concrete_wall_008', ts, { rmin: 0.75, color: 0xd8d4cc }),
  };
  const rt = pbr('rope001', ts),
    ropeMap = rt.map.clone(),
    ropeNor = rt.normalMap.clone();
  for (const t of [ropeMap, ropeNor]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
  }
  const cableBase = () => {
    const m = new THREE.MeshStandardMaterial({ map: ropeMap, normalMap: ropeNor, color: 0xb4b6b8, metalness: 0.35, roughness: 0.5, envMapIntensity: 0.8 });
    m.onBeforeCompile = (sh) => {
      // khử màu vàng sợi thừng -> cáp thép xoắn
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=vec3(l)*1.15;}');
    };
    m.customProgramCacheKey = () => 'neRope';
    return m;
  };
  M.cable = swayMat(cableBase(), 1);
  M.cableT = swayMat(cableBase(), 0.35); // cáp chính: đung đưa ít hơn mặt cầu
  M.cableS = cableBase(); // cáp neo + lan can thềm: đứng yên
  const G = { tower: [], frame: [], plank: [], conc: [], cable: [], cableT: [], cableS: [] };
  const [s0, s1] = B.tower,
    yT = B.Y + B.towerH;
  /* --- tháp: mỗi đầu 2 cột thép hộp, dầm ngang đỉnh + giằng chéo, bệ bê tông --- */
  for (const st of [s0, s1]) {
    for (const sd of [-1, 1]) {
      const c = sd * B.FW;
      G.tower.push(beam(P(st, c, B.Y - 0.6), P(st, c, yT), 0.42, 0.42));
      G.tower.push(beam(P(st, c, yT), P(st, c, yT + 0.35), 0.62, 0.3)); // yên ngựa đỡ cáp
      const pl = new THREE.BoxGeometry(1.4, 0.9, 1.4),
        q = B.at(st, c);
      pl.rotateY(Math.atan2(B.ux, B.uz));
      pl.translate(q.x, B.Y - 0.15, q.z);
      G.conc.push(pl);
    }
    G.tower.push(beam(P(st, -B.FW - 0.2, yT - 0.4), P(st, B.FW + 0.2, yT - 0.4), 0.5, 0.45));
    G.tower.push(beam(P(st, -B.FW, yT - 3.2), P(st, B.FW, yT - 3.2), 0.3, 0.28));
    for (const sd of [-1, 1]) G.tower.push(beam(P(st, -B.FW * sd, yT - 3.2), P(st, B.FW * sd, yT - 0.6), 0.14, 0.14));
  }
  /* --- khối neo cáp gần vách sau thềm --- */
  for (const sa of B.anchor)
    for (const sd of [-1, 1]) {
      const q = B.at(sa, sd * B.anchorC),
        g = new THREE.BoxGeometry(2.2, 2.0, 2.6);
      g.rotateY(Math.atan2(B.ux, B.uz));
      g.translate(q.x, B.Y + 0.6, q.z);
      G.conc.push(g);
    }
  /* --- cáp chính: võng giữa hai đỉnh tháp; cáp neo từ đỉnh tháp xuống khối neo (toả ngang) --- */
  for (const sd of [-1, 1]) {
    const span = [];
    for (let k = 0; k <= 40; k++) {
      const s = s0 + ((s1 - s0) * k) / 40;
      span.push(P(s, sd * B.FW, B.cableY(s) + 0.2));
    }
    G.cableT.push(tube(span, 0.055, 8));
    for (const [sa, st] of [
      [B.anchor[0], s0],
      [B.anchor[1], s1],
    ])
      G.cableS.push(tube([P(sa, sd * B.anchorC, B.Y + 1.4), P((sa + st) / 2, (sd * (B.anchorC + B.FW)) / 2, (B.Y + 1.4 + yT) / 2 + 0.25), P(st, sd * B.FW, yT + 0.2)], 0.055, 8));
  }
  /* --- khung mặt cầu: dầm ngang mỗi ~1.5 m, dầm dọc, gờ chắn chân; cột + 4 dây lan can; dây treo --- */
  const nb = Math.round(B.L / 1.5),
    db = B.L / nb,
    yAt = (s) => B.deckY(s);
  for (let k = 0; k <= nb; k++) {
    const s = k * db,
      y = yAt(s) - 0.06;
    G.frame.push(beam(P(s, -B.FW - 0.05, y - 0.12), P(s, B.FW + 0.05, y - 0.12), 0.1, 0.16));
    for (const sd of [-1, 1]) {
      G.frame.push(beam(P(s, sd * (B.HW + 0.04), y - 0.18), P(s, sd * (B.HW + 0.04), y + 1.08), 0.05, 0.05));
      const yc = B.cableY(s) + 0.15;
      if (s > s0 + 0.3 && s < s1 - 0.3 && yc - y > 0.35) G.cable.push(beam(P(s, sd * B.FW, y - 0.12), P(s, sd * B.FW, yc), 0.024, 0.024));
    }
  }
  for (const sd of [-1, 1]) {
    for (const c of [0.62, B.FW]) {
      for (let s = 0; s < B.L - 1e-6; s += db / 2) G.frame.push(beam(P(s, sd * c, yAt(s) - 0.17), P(s + db / 2, sd * c, yAt(s + db / 2) - 0.17), c > 1 ? 0.08 : 0.12, c > 1 ? 0.14 : 0.2));
    }
    for (let s = 0; s < B.L - 1e-6; s += db / 2) G.frame.push(beam(P(s, sd * (B.HW + 0.02), yAt(s) + 0.05), P(s + db / 2, sd * (B.HW + 0.02), yAt(s + db / 2) + 0.05), 0.03, 0.12));
    for (const h of [1.06, 0.78, 0.5, 0.24]) {
      const pts = [];
      for (let s = 0; s <= B.L + 1e-6; s += db) pts.push(P(s, sd * (B.HW + 0.04), yAt(s) - 0.06 + h));
      G.cable.push(tube(pts, h > 1 ? 0.024 : 0.012, 6));
    }
  }
  // ván gỗ ngang: rộng 0.22 m, khe 0.025 m (nhìn xuống thấy đáy vực), lệch nhẹ
  {
    const K = rngKit(mulberry32(5150)),
      n = Math.floor(B.L / 0.245);
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * (B.L / n),
        g = new THREE.BoxGeometry(2 * B.HW + 0.08 + K.r(-0.04, 0.04), 0.05, 0.22);
      g.rotateX(-Math.atan2(yAt(s + 0.1) - yAt(s - 0.1), 0.2));
      g.rotateY(Math.atan2(B.ux, B.uz) + K.r(-0.012, 0.012));
      const q = B.at(s, K.r(-0.03, 0.03));
      g.translate(q.x, yAt(s) - 0.025, q.z);
      G.plank.push(boxUV(g, 1.6));
    }
  }
  for (const [k, list] of Object.entries(G)) {
    if (!list.length) continue;
    const rope = k.startsWith('cable'),
      geo = mergeGeometries(list.map((g) => (rope || k == 'plank' ? nonIdx(g) : boxUV(nonIdx(g), k == 'conc' ? 2.2 : 1.4)))),
      m = new THREE.Mesh(geo, M[k]);
    m.castShadow = true;
    m.receiveShadow = !rope;
    m.frustumCulled = false;
    m.name = 'ne-bridge-' + k;
    swayDepth(m);
    group.add(m);
    // chân tường bẩn / ẩm / rêu: mố bê tông, chân tháp thép (groundgrime.js)
    if (k == 'conc' || k == 'tower') addGrime(m, { k: k == 'conc' ? 1 : 0.6 });
  }
  for (const [i, s] of B.anchor.entries()) for (const sd of [-1, 1]) { const p = B.at(s, sd * B.anchorC); skirtCircle('ne-anchor-' + i + sd, p.x, p.z, 1.2); }
  for (const [i, s] of B.tower.entries()) for (const sd of [-1, 1]) { const p = B.at(s, sd * B.FW); skirtCircle('ne-tower-' + i + sd, p.x, p.z, 0.7); }
  /* --- va chạm: lan can hai bên (mỗi 3 m) --- */
  const segs = [];
  for (const sd of [-1, 1])
    for (let s = 0; s < B.L - 1e-6; s += 3) {
      const a = B.at(s, sd * (B.HW + 0.05)),
        b = B.at(Math.min(B.L, s + 3), sd * (B.HW + 0.05));
      segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.06, top: B.Y + 2.5 });
    }
  // cột tháp + khối neo
  const circles = [];
  for (const st of B.tower) for (const sd of [-1, 1]) circles.push({ ...B.at(st, sd * B.FW), r: 0.75, y: B.Y });
  for (const sa of B.anchor) for (const sd of [-1, 1]) circles.push({ ...B.at(sa, sd * B.anchorC), r: 1.5, y: B.Y });
  return { segs, circles, M };
}

/* ======================= lan can mép thềm (cột thép + dây cáp như cầu) ======================= */
function addShelfRails(group, M, segs) {
  const parts = [],
    cables = [];
  for (const S of SHELF) {
    const a = S.a0 + 0.45,
      runs = [[]];
    for (let t = S.t0 + 0.4; t <= S.t1 - 0.4 + 1e-6; t += 0.5) {
      const p = canyonPt(t, S.sd * a),
        [, c] = BRG.local(p.x, p.z);
      // chừa lối lên cầu
      if (Math.abs(c) < BRG.FW + 0.25) {
        if (runs[runs.length - 1].length) runs.push([]);
      } else runs[runs.length - 1].push(p);
    }
    for (const r of runs) {
      if (r.length < 2) continue;
      for (let i = 0; i < r.length; i += 3) parts.push(beam(new V3(r[i].x, S.Y - 0.2, r[i].z), new V3(r[i].x, S.Y + 1.08, r[i].z), 0.06, 0.06));
      parts.push(beam(new V3(r[r.length - 1].x, S.Y - 0.2, r[r.length - 1].z), new V3(r[r.length - 1].x, S.Y + 1.08, r[r.length - 1].z), 0.06, 0.06));
      for (const h of [1.05, 0.7, 0.35]) cables.push(tube(r.map((p) => new V3(p.x, S.Y + h, p.z)), h > 1 ? 0.022 : 0.012, 6));
      for (let i = 1; i < r.length; i++) segs.push({ ax: r[i - 1].x, az: r[i - 1].z, bx: r[i].x, bz: r[i].z, r: 0.06, top: S.Y + 1.15 });
    }
  }
  const pm = new THREE.Mesh(mergeGeometries(parts.map((g) => boxUV(nonIdx(g), 1.4))), M.tower);
  pm.castShadow = true;
  group.add(pm);
  group.add(new THREE.Mesh(mergeGeometries(cables.map(nonIdx)), M.cableS));
}

/* ======================= hầm ======================= */
/* ánh sáng trong hầm: tắt dần ánh trời khi vào sâu (theo hai cửa), đèn lồng chiếu (tối đa NL đèn) */
const NL = 48;
export const NE_TUN_U = {
  uNp: { value: Array.from({ length: NL }, () => new V3(0, -999, 0)) },
  uNc: { value: new THREE.Color(1, 0.62, 0.3) },
};
/** biểu thức GLSL "độ sâu trong hầm" 0..1 (vTL: toạ độ thế giới): trong cả hai nửa không gian sau hai cửa */
function insExpr(T) {
  const f = (v) => v.toFixed(3),
    h = (P) => `smoothstep(-0.5,7.,dot(vTL.xz-vec2(${f(P.x)},${f(P.z)}),vec2(${f(P.ux)},${f(P.uz)})))`;
  return `min(${h(T.A)},${h(T.B)})`;
}
function neLight(mat, ins) {
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.uniforms.uNp = NE_TUN_U.uNp;
    sh.uniforms.uNc = NE_TUN_U.uNc;
    sh.vertexShader =
      'varying vec3 vTL;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 tlw=vec4(transformed,1.);
#ifdef USE_INSTANCING
tlw=instanceMatrix*tlw;
#endif
vTL=(modelMatrix*tlw).xyz;}`,
      );
    sh.fragmentShader =
      `varying vec3 vTL;uniform vec3 uNp[${NL}];uniform vec3 uNc;\n` +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{float ins=${ins};
reflectedLight.indirectDiffuse*=1.-.93*ins;reflectedLight.indirectSpecular*=1.-.95*ins;reflectedLight.directDiffuse*=1.-.8*ins;reflectedLight.directSpecular*=1.-.8*ins;
vec3 acc=vec3(0.);
for(int i=0;i<${NL};i++){vec3 d=uNp[i]-vTL;float l2=dot(d,d);vec3 ld=normalize((viewMatrix*vec4(d,0.)).xyz);acc+=(max(dot(ld,normal),0.)*.8+.2)/(1.+l2*.45);}
reflectedLight.directDiffuse+=diffuseColor.rgb*uNc*acc*2.2;}`,
      );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'neTun' + ins.length + ins.slice(20, 60);
  return mat;
}
/** mặt cắt vòm (ngang, cao so với sàn) như hầm đảo chính */
function profile() {
  const P = [
    [HW, -0.4],
    [HW, 1.1],
    [HW, WALL_H],
  ];
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    P.push([Math.cos(a) * HW, WALL_H + Math.sin(a) * HW]);
  }
  P.push([-HW, WALL_H], [-HW, 1.1], [-HW, -0.4]);
  return P;
}
/** vòng đá cuốn quanh lỗ vòm (cục bộ: x ngang, y lên, z dọc trục) */
function archRing() {
  const ring = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI,
      r = HW + 0.32,
      b = new THREE.BoxGeometry(0.5, i == 5 ? 0.85 : 0.62, 0.42);
    b.rotateZ(a - Math.PI / 2);
    b.translate(Math.cos(a) * r, WALL_H + Math.sin(a) * r + (i == 5 ? 0.08 : 0), 0);
    ring.push(b.toNonIndexed());
  }
  for (const sd of [-1, 1])
    for (let h = 0; h < WALL_H - 0.2; h += 0.62) {
      const b = new THREE.BoxGeometry(0.42 + (Math.round(h / 0.62) % 2) * 0.16, 0.58, 0.42);
      b.translate(sd * (HW + 0.25), h + 0.29, 0);
      ring.push(b.toNonIndexed());
    }
  return mergeGeometries(ring);
}
const mortarM = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 1, metalness: 0, side: THREE.DoubleSide });

function buildTunnel(group, T, ts, K, lamps, segs) {
  const ins = insExpr(T);
  const rockM = neLight(matte(pbrMat('rock_face_03', ts, 1, { side: THREE.DoubleSide }), { sat: 0.45, k: 0.9, moss: 0.15, rough: 0.85, env: 0.2 }), ins);
  const stoneM = neLight(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.35 }), ts, 0.55, 0.5), ins);
  const P = profile(),
    per = [0];
  for (let i = 1; i < P.length; i++) per.push(per[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  /* --- ống đá theo đường tâm (mẫu 0.5 m), lồi lõm đẩy ra ngoài, phẳng sát hai cửa --- */
  {
    const pos = [],
      uv = [],
      idx = [];
    T.pts.forEach((p, k) => {
      const F = T.Fs(p.t),
        edge = Math.max(0, Math.min(1, p.t / 2.2, (T.L - p.t) / 2.2));
      P.forEach(([l, h], i) => {
        const nl = h > WALL_H ? Math.cos(Math.atan2(h - WALL_H, l)) : Math.sign(l),
          nh = h > WALL_H ? Math.sin(Math.atan2(h - WALL_H, l)) : 0,
          o = Math.max(0, fbm(p.t * 0.45 + i * 0.37 + T.L, i * 0.61 + p.t * 0.13) - 0.32) * 0.55 * (h < 0 ? 0.3 : 1) * edge,
          L = l + nl * o;
        pos.push(p.x + p.nx * L, F + h + nh * o, p.z + p.nz * L);
        uv.push(p.t / 2.2, per[i] / 2.2);
      });
      if (k)
        for (let i = 0; i < P.length - 1; i++) {
          const a = (k - 1) * P.length + i,
            b = a + P.length;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockM);
    m.receiveShadow = true;
    group.add(m);
    // vách va chạm hai bên mỗi 1 m
    for (let k = 2; k < T.pts.length; k += 2) {
      const a = T.pts[k - 2],
        b = T.pts[k];
      for (const sd of [-1, 1]) segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: b.x + b.nx * sd * HW, bz: b.z + b.nz * sd * HW, r: 0.05, top: Math.max(T.Fs(a.t), T.Fs(b.t)) + ARCH_TOP });
    }
    // lớp vữa lót liền dưới sàn
    const up = [],
      ui = [],
      w = HW + 0.05;
    T.pts.forEach((p, k) => {
      const y = Math.min(T.F(p.t - 0.3), T.F(p.t + 0.3)) - 0.12;
      up.push(p.x - p.nx * w, y, p.z - p.nz * w, p.x + p.nx * w, y, p.z + p.nz * w);
      if (k) ui.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
    });
    const ug = new THREE.BufferGeometry();
    ug.setAttribute('position', new THREE.Float32BufferAttribute(up, 3));
    ug.setIndex(ui);
    ug.computeVertexNormals();
    group.add(new THREE.Mesh(ug, mortarM));
  }
  /* --- sàn: bậc đá nguyên khối trên các đợt bậc, phiến lát 4 dải ở chiếu nghỉ / đoạn phẳng (kín khe) --- */
  {
    const at = (t) => {
      const i = Math.max(0, Math.min(T.pts.length - 2, Math.floor(t / 0.5))),
        a = T.pts[i],
        b = T.pts[i + 1],
        f = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t || 1)));
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, tx: a.tx, tz: a.tz, nx: a.nx, nz: a.nz };
    };
    const inFlight = (t) => T.flights.some(([t0, k]) => t > t0 + 1e-4 && t < t0 + k * T.run - 1e-4);
    const steps = [],
      slabs = [];
    for (const [t0, k] of T.flights)
      for (let i = 0; i < k; i++) {
        const tm = t0 + (i + 0.5) * T.run,
          p = at(tm);
        steps.push({ p, top: T.F(tm), yaw: Math.atan2(p.tx, p.tz) });
      }
    for (let t = -1.2; t < T.L + 1.2; t += 0.9) {
      const tm = t + 0.45;
      if (inFlight(tm - 0.4) || inFlight(tm + 0.4) || inFlight(tm)) continue;
      const p = at(Math.max(0, Math.min(T.L, tm))),
        q = tm < 0 || tm > T.L ? { x: p.x + p.tx * (tm - Math.max(0, Math.min(T.L, tm))), z: p.z + p.tz * (tm - Math.max(0, Math.min(T.L, tm))) } : p;
      for (const l of [-1.2, -0.4, 0.4, 1.2]) slabs.push({ x: q.x + p.nx * l, z: q.z + p.nz * l, top: T.F(Math.max(0, Math.min(T.L, tm))), yaw: Math.atan2(p.tx, p.tz) });
    }
    const _m = new THREE.Matrix4(),
      _q = new THREE.Quaternion(),
      _c = new THREE.Color(),
      geo = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0);
    const sm = new THREE.InstancedMesh(geo, stoneM, steps.length + slabs.length);
    let n = 0;
    for (const s of steps) {
      _q.setFromAxisAngle(new V3(0, 1, 0), s.yaw + K.r(-0.01, 0.01));
      _m.compose(new V3(s.p.x, s.top, s.p.z), _q, new V3(2 * HW + 0.1, Math.abs(T.rise) + 0.45, T.run + 0.03));
      sm.setMatrixAt(n, _m);
      sm.setColorAt(n++, _c.setHSL(0.08, 0.05, 0.66 + K.r(0, 0.2), THREE.SRGBColorSpace));
    }
    for (const s of slabs) {
      _q.setFromAxisAngle(new V3(0, 1, 0), s.yaw + K.r(-0.03, 0.03));
      _m.compose(new V3(s.x + K.r(-0.015, 0.015), s.top + K.r(-0.006, 0.006), s.z + K.r(-0.015, 0.015)), _q, new V3(0.79, 0.22, 0.87));
      sm.setMatrixAt(n, _m);
      sm.setColorAt(n++, _c.setHSL(0.08 + K.r(0, 0.03), 0.05, 0.6 + K.r(0, 0.16), THREE.SRGBColorSpace));
    }
    sm.receiveShadow = true;
    sm.castShadow = true;
    group.add(sm);
  }
  /* --- đèn lồng: mỗi ~10 m so le hai bên; hai đèn trong mỗi cửa --- */
  for (let t = 5, i = 0; t < T.L - 4; t += 10.5, i++) {
    const i0 = Math.min(T.pts.length - 1, Math.round(t / 0.5)),
      p = T.pts[i0],
      sd = i % 2 ? -1 : 1;
    lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: T.Fs(p.t) + 2.35, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
  }
  for (const t of [1.6, T.L - 1.6]) {
    const p = T.pts[Math.round(t / 0.5)];
    for (const sd of [-1, 1]) lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: T.F(p.t) + 2.3, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
  }
}

/** cửa vòm: tường đá đẽo có lỗ vòm, đỉnh phủ hết lỗ khoét trên mặt đất sau cửa (Medieval Blocks 02) + vòng đá cuốn */
function buildPortal(group, P, top, blockM, segs) {
  const F = P.F,
    outer = HW + 2.5,
    yaw = Math.atan2(P.ux, P.uz);
  const shape = new THREE.Shape();
  shape.moveTo(-outer, -1.2);
  shape.lineTo(outer, -1.2);
  // đỉnh tường: bậc nhẹ hai vai (như tường cánh gà), giữa cao nhất
  const Y = Math.max(top, F + ARCH_TOP + 0.7) - F;
  shape.lineTo(outer, Y - 0.9);
  shape.lineTo(outer - 1.1, Y - 0.9);
  shape.lineTo(outer - 1.1, Y);
  shape.lineTo(-outer + 1.1, Y);
  shape.lineTo(-outer + 1.1, Y - 0.9);
  shape.lineTo(-outer, Y - 0.9);
  shape.closePath();
  const hole = new THREE.Path(),
    pr = profile();
  hole.moveTo(pr[0][0], -1.2);
  for (const [l, h] of pr.slice(1, -1)) hole.lineTo(l, h);
  hole.lineTo(-HW, -1.2);
  hole.closePath();
  shape.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 1.3, bevelEnabled: false, curveSegments: 12 });
  // đùn theo +Z cục bộ (= hướng vào núi): từ -0.9 tới +0.4 quanh mặt cửa
  g.translate(0, 0, -0.9);
  g.rotateY(yaw);
  g.translate(P.x, F, P.z);
  g.deleteAttribute('uv');
  const wm = new THREE.Mesh(g, blockM);
  wm.castShadow = wm.receiveShadow = true;
  group.add(wm);
  addGrime(wm);
  const rg = archRing();
  rg.rotateY(yaw);
  rg.translate(P.x - P.ux * 0.95, F, P.z - P.uz * 0.95);
  // không cho đi từ mặt núi phía trên rơi xuống trước cửa / không đi xuyên tường cửa
  const toW = (X, Z) => ({ x: P.x + P.uz * X + P.ux * Z, z: P.z - P.ux * X + P.uz * Z });
  for (const sd of [-1, 1]) {
    const a = toW(sd * HW, -0.9),
      b = toW(sd * outer, -0.9);
    segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.1, top: F + Y + 1 });
  }
  return rg;
}

/** tường chắn hai bên sân trước cửa (Castle Wall Slates, nhám, không kim loại; mặt quay vào sân) */
function buildApronWalls(P, wallM, segs) {
  const parts = [];
  for (const sd of [-1, 1]) {
    for (let al = -P.apron; al < 0.6; al += 1) {
      const a1 = Math.min(0.6, al + 1),
        lat = sd * (P.hw + 0.22);
      // điểm giữa + mặt đất tự nhiên ngoài tường
      const mid = (al + a1) / 2,
        px = P.x + P.ux * mid + -P.uz * lat,
        pz = P.z + P.uz * mid + P.ux * lat,
        ox = P.x + P.ux * mid + -P.uz * (lat + sd * 1.4),
        oz = P.z + P.uz * mid + P.ux * (lat + sd * 1.4),
        top = Math.max(P.F + 0.6, natural(ox, oz) + 0.25, hAt(ox, oz) + 0.15);
      if (top - P.F < 0.35 && al < -P.apron + 2) continue;
      const h = top - (P.F - 0.6),
        b = new THREE.BoxGeometry(0.44, h, a1 - al + 0.02);
      b.rotateY(Math.atan2(P.ux, P.uz));
      b.translate(px, P.F - 0.6 + h / 2, pz);
      parts.push(b.toNonIndexed());
      // gờ đỉnh
      const c = new THREE.BoxGeometry(0.58, 0.14, a1 - al + 0.02);
      c.rotateY(Math.atan2(P.ux, P.uz));
      c.translate(px, top + 0.07, pz);
      parts.push(c.toNonIndexed());
      const s0 = { x: P.x + P.ux * al - P.uz * (sd * P.hw), z: P.z + P.uz * al + P.ux * (sd * P.hw) },
        s1 = { x: P.x + P.ux * a1 - P.uz * (sd * P.hw), z: P.z + P.uz * a1 + P.ux * (sd * P.hw) };
      segs.push({ ax: s0.x, az: s0.z, bx: s1.x, bz: s1.z, r: 0.06, top: top + 0.6 });
    }
  }
  return parts;
}

function addTunnels(group, ts, segs) {
  const K = rngKit(mulberry32(6161)),
    lamps = [];
  for (const T of TUNNELS) buildTunnel(group, T, ts, K, lamps, segs);
  // tường cửa: đỉnh theo lỗ khoét lớn nhất trên mặt đất sau cửa (tính trước các ô quanh cửa)
  for (const H of HOLES) {
    const P = H.P,
      i0 = Math.floor((P.x - 10 - NE.x0) / NE_GS),
      j0 = Math.floor((P.z - 10 - NE.z0) / NE_GS);
    for (let j = j0; j < j0 + 20; j++) for (let i = i0; i < i0 + 20; i++) holeCell(i, j);
  }
  const blockM = stoneLook(new THREE.MeshStandardMaterial({ color: 0xa29d94, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.3 }), ts, 0.5, 0.45, 'medieval_blocks_02');
  const wallM = stoneLook(new THREE.MeshStandardMaterial({ color: 0xd6d0c4, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.6 }), ts, 0.45, 0.3, 'castle_wall_slates');
  const rings = [],
    walls = [];
  for (const H of HOLES) rings.push(buildPortal(group, H.P, H.max + 0.3, blockM, segs));
  for (const P of [PORTALS.W1, PORTALS.E2]) walls.push(...buildApronWalls(P, wallM, segs));
  const rm = new THREE.Mesh(mergeGeometries(rings.map(nonIdx)), blockM);
  rm.castShadow = rm.receiveShadow = true;
  group.add(rm);
  const wm = new THREE.Mesh(mergeGeometries(walls), wallM);
  wm.castShadow = wm.receiveShadow = true;
  group.add(wm);
  addGrime(wm);
  addGrime(rm);
  // đèn ngoài cửa: hai bên mỗi cửa
  for (const P of Object.values(PORTALS))
    for (const sd of [-1, 1]) {
      const X = sd * (HW + 0.75),
        x = P.x - P.ux * 1.05 + P.uz * X,
        z = P.z - P.uz * 1.05 - P.ux * X;
      lamps.push({ x, y: P.F + 2.4, z, wx: P.ux, wz: P.uz });
    }
  lamps.forEach((L, i) => i < NL && NE_TUN_U.uNp.value[i].set(L.x, L.y + 0.15, L.z));
  // giá sắt gỉ (Rusty Metal 02)
  const metal = matte(pbrMat('rusty_metal_02', 512, 1), { sat: 0.25, k: 0.55, rough: 0.7, env: 0.3 });
  const br = [];
  for (const L of lamps) {
    const yaw = Math.atan2(L.wx, L.wz);
    for (const g of [new THREE.BoxGeometry(0.05, 0.05, 0.36).translate(0, 0.42, 0.16), new THREE.BoxGeometry(0.04, 0.04, 0.42).rotateX(0.8).translate(0, 0.28, 0.2)]) {
      g.rotateY(yaw);
      g.translate(L.x, L.y, L.z);
      br.push(nonIdx(g));
    }
  }
  const bm = new THREE.Mesh(mergeGeometries(br), metal);
  bm.castShadow = true;
  group.add(bm);
  return lamps;
}

/* ======================= đường mòn đá: phiến lát, bậc đá chỗ dốc, đá viền ======================= */
function flagGeo(seed) {
  const K = rngKit(mulberry32(seed)),
    g = new THREE.CylinderGeometry(0.5, 0.52, 1, 7, 1),
    p = g.attributes.position,
    jit = Array.from({ length: 8 }, () => K.r(0.72, 1.12));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      k = jit[Math.round(((Math.atan2(z, x) + Math.PI) / 6.283) * 7) % 7];
    p.setXYZ(i, x * k, p.getY(i) + (p.getY(i) > 0 ? K.r(-0.05, 0.05) : 0), z * k);
  }
  g.computeVertexNormals();
  return g;
}
/** bậc đá trên đường mòn: hash ô 4 m (cho người đi) */
const SGRID = new Map();
for (const s of NE_STEPS) {
  const k = Math.floor(s.x / 4) + ',' + Math.floor(s.z / 4);
  (SGRID.get(k) || SGRID.set(k, []).get(k)).push(s);
}
function stepAt(x, z) {
  const ci = Math.floor(x / 4),
    cj = Math.floor(z / 4);
  let best = null;
  for (let i = ci - 1; i <= ci + 1; i++)
    for (let j = cj - 1; j <= cj + 1; j++) {
      const a = SGRID.get(i + ',' + j);
      if (a)
        for (const s of a) {
          const dx = x - s.x,
            dz = z - s.z,
            sn = Math.sin(s.yaw),
            cs = Math.cos(s.yaw);
          if (Math.abs(dx * sn + dz * cs) < s.depth / 2 && Math.abs(dx * cs - dz * sn) < s.w / 2 && (!best || s.y > best.y)) best = s;
        }
    }
  return best;
}
function addTrails(group, ts) {
  const K = rngKit(mulberry32(7373)),
    flags = [],
    edges = [];
  const stepped = (x, z) => !!stepAt(x, z);
  for (const T of NE_TRAILS) {
    let last = -9;
    T.pts.forEach((p, i) => {
      // đoạn đường mòn chạy trên sàn bê tông bãi đáp trực thăng (helipad.js, bán kính 12.5 m): không lát phiến / đá viền
      if (Math.hypot(p.x - HELI.x, p.z - HELI.z) < 13.4) return;
      const yaw = Math.atan2(p.tx, p.tz);
      if (p.t - last > 0.7 && !stepped(p.x, p.z)) {
        last = p.t;
        for (const u of [-0.3, 0.3]) {
          const o = u * TRAIL_W + K.r(-0.08, 0.08),
            x = p.x + p.nx * o,
            z = p.z + p.nz * o,
            s = K.r(0.5, 0.68);
          if (stepped(x, z)) continue;
          flags.push({ x, z, y: neH(x, z), yaw: yaw + K.r(-0.4, 0.4), sx: s * K.r(1, 1.35), sz: s, c: K.r(0, 1), tilt: K.r(-0.03, 0.03) });
        }
      }
      if (i % 4 == 0)
        for (const sd of [-1, 1]) {
          if (K.rng() < 0.3) continue;
          const o = sd * (TRAIL_W * 0.5 + K.r(0.15, 0.4)),
            x = p.x + p.nx * o,
            z = p.z + p.nz * o;
          edges.push({ x, z, y: neH(x, z), s: K.r(0.18, 0.36), r: K.r(0, 6), c: K.r(0, 1) });
        }
    });
  }
  const stoneMat = stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.35 }), ts, 0.55, 0.8);
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _e = new THREE.Euler(),
    _p = new V3(),
    _s = new V3(),
    _c = new THREE.Color();
  const fm = new THREE.InstancedMesh(flagGeo(31), stoneMat, flags.length);
  flags.forEach((f, i) => {
    _q.setFromEuler(_e.set(f.tilt, f.yaw, -f.tilt, 'YXZ'));
    fm.setMatrixAt(i, _m.compose(_p.set(f.x, f.y + 0.02, f.z), _q, _s.set(f.sx, 0.16, f.sz)));
    fm.setColorAt(i, _c.setHSL(0.09 + f.c * 0.04, 0.05 + f.c * 0.06, 0.66 + f.c * 0.2, THREE.SRGBColorSpace));
  });
  const sg = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0),
    sm = new THREE.InstancedMesh(sg, stoneMat, NE_STEPS.length);
  NE_STEPS.forEach((s, i) => {
    const below = Math.max(0.5, s.y - Math.min(neH(s.x, s.z), s.y) + 0.45);
    _q.setFromEuler(_e.set(0, s.yaw + K.r(-0.04, 0.04), 0));
    sm.setMatrixAt(i, _m.compose(_p.set(s.x, s.y, s.z), _q, _s.set(s.w * K.r(0.95, 1.05), below, s.depth)));
    sm.setColorAt(i, _c.setHSL(0.08 + K.r(0, 0.04), 0.04 + K.r(0, 0.05), 0.68 + K.r(0, 0.2), THREE.SRGBColorSpace));
  });
  const em = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), stoneMat, edges.length);
  edges.forEach((r, i) => {
    _q.setFromEuler(_e.set(r.r, r.r * 2, 0));
    em.setMatrixAt(i, _m.compose(_p.set(r.x, r.y + r.s * 0.2, r.z), _q, _s.set(r.s * 1.3, r.s * 0.7, r.s)));
    em.setColorAt(i, _c.setHSL(0.1, 0.06, 0.6 + r.c * 0.25, THREE.SRGBColorSpace));
  });
  for (const m of [fm, sm, em]) {
    m.castShadow = m.receiveShadow = true;
    m.computeBoundingSphere();
    group.add(m);
  }
}

/* ======================= đá CC0 trên gờ vách, mép vực, chân vách sát nước; đèn lồng hầm ======================= */
function addRocks(models, level) {
  const group = new THREE.Group(),
    circles = [],
    R = rngKit(mulberry32(8282)),
    nK = level == 'low' ? 0.6 : level == 'high' ? 1.3 : 1;
  const put = (model, n, gen, sc, look, coll) => {
    if (!model) return;
    const list = [];
    for (let i = 0; i < n * 40 && list.length < n; i++) {
      const g = gen(R);
      if (!g) continue;
      const [x, z] = g,
        h = neH(x, z);
      if (!isFinite(h) || neTrailQ(x, z)?.d < 2.6) continue;
      const s = R.r(sc[0], sc[1]);
      list.push({ x, y: h - 0.2 * s, z, rot: R.r(0, 6.283), tx: R.r(-0.25, 0.25), tz: R.r(-0.25, 0.25), sx: s, sy: s * R.r(0.75, 1.2), sz: s * R.r(0.85, 1.1) });
      if (coll) circles.push({ x, z, r: Math.max(model.size.x, model.size.z) * 0.36 * s });
    }
    group.add(instanced(model, list, { look }).group);
  };
  const onWall = (Rr, lo, hi) => {
    const t = Rr.r(10, CANYON.L - 20),
      sd = Rr.rng() < 0.5 ? -1 : 1,
      a = Rr.r(lo, hi),
      p = canyonPt(t, sd * a);
    return [p.x, p.z];
  };
  // mỏm đá lớn nhô ra trên vách vực (gờ), đá rơi dưới chân vách (một nửa chìm trong nước, sóng vỗ)
  put(models.rock_07, Math.round(55 * nK), (Rr) => {
    const p = onWall(Rr, 14, 50),
      h = neH(p[0], p[1]);
    return h > 6 && h < 150 ? p : null;
  }, [2.5, 6.5], MOSSY, false);
  put(models.rock_07, Math.round(26 * nK), (Rr) => {
    const t = Rr.r(0, CANYON.L),
      sd = Rr.rng() < 0.5 ? -1 : 1,
      p = canyonPt(t, sd * (floorW(t) + Rr.r(-2.5, 1.5)));
    return [p.x, p.z];
  }, [1.6, 3.8], { sat: 0.4, k: 0.7, moss: 0.25, rough: 0.8, env: 0.3 }, false);
  // tảng đá trên mép vực + quanh thềm, sân cửa hầm, mỏm trực thăng
  put(models.namaqualand_boulder_02, Math.round(55 * nK), (Rr) => {
    const t = Rr.r(20, CANYON.L - 30),
      sd = Rr.rng() < 0.5 ? -1 : 1,
      p = canyonPt(t, sd * (rimLat(t, sd) + Rr.r(0.5, 14)));
    return [p.x, p.z];
  }, [0.4, 1.3], MOSSY, true);
  put(models.namaqualand_boulder_02, Math.round(70 * nK), (Rr) => {
    const x = Rr.r(NE.x0 + 60, NE.x1 - 60),
      z = Rr.r(NE.z0 + 60, NE.z1 - 60),
      h = neH(x, z);
    return h > 3 && !inCut(x, z) && Math.hypot(x - HELI.x, z - HELI.z) > HELI.r + 4 && !(Math.abs(h - BR.Y) < 0.3) ? [x, z] : null;
  }, [0.35, 1.0], MOSSY, true);
  put(models.tree_stump_01, Math.round(14 * nK), (Rr) => {
    const x = Rr.r(NE.x0 + 80, NE.x1 - 80),
      z = Rr.r(NE.z0 + 80, NE.z1 - 80),
      h = neH(x, z);
    return h > 5 && !inCut(x, z) ? [x, z] : null;
  }, [0.8, 1.2], null, true);
  return { group, colliders: { circles } };
}

/* ======================= dựng tất cả ======================= */
export function addNeSplit(scene, { level = 'mid' } = {}) {
  // bỏ lưới thô cũ của đảo (terrain.js) — thay bằng lưới chia ô
  const old = [];
  scene.traverse((o) => {
    const g = o.isMesh && o.geometry;
    if (!g || g.type != 'PlaneGeometry' || Math.abs(g.parameters.width - NE_I.r * 2.4) > 1e-6) return;
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new V3());
    if (Math.hypot(c.x - NE_I.x, c.z - NE_I.z) < 1) old.push(o);
  });
  for (const o of old) {
    o.parent.remove(o);
    o.geometry.dispose();
  }
  const ts = level == 'low' ? 512 : 1024;
  const group = new THREE.Group();
  group.name = 'ne-split';
  scene.add(group);
  const ground = addGround(group);
  const strait = addStrait(group);
  const segs = [];
  const br = addBridge(group, ts);
  segs.push(...br.segs);
  addShelfRails(group, br.M, segs);
  const tunG = new THREE.Group();
  tunG.name = 'ne-tunnels';
  group.add(tunG);
  const lamps = addTunnels(tunG, ts, segs);
  // hầm + đèn chỉ vẽ khi máy quay ở gần (trong lòng núi, không thấy từ xa; shader nhiều đèn tốn)
  const tunBox = new THREE.Box3();
  for (const T of TUNNELS) for (const p of T.pts) tunBox.expandByPoint(new V3(p.x, T.F(p.t), p.z));
  tunBox.expandByScalar(60);
  addTrails(group, ts);

  /* --- đi bộ: mặt cầu (đung đưa), sàn hầm (bậc), bậc đá đường mòn; chặn bước ra mép vực / mép thềm --- */
  let swayT = 0,
    swayA = 1,
    walkA = 0;
  const cur = { y: 0, c: 0 };
  const onDeck = (x, z, feet) => {
    const [s, c] = BRG.local(x, z);
    if (s < -0.05 || s > BRG.L + 0.05 || Math.abs(c) > BRG.HW + 0.3) return null;
    const y = BRG.deckY(s);
    if (feet < y - 1.6) return null;
    return y + bridgeSway(s, swayT, swayA).y;
  };
  const inTube = (x, z, feet) => {
    const q = tunnelQ(x, z);
    if (!q || Math.abs(q.lat) > HW + 0.35 || q.t < -0.3 || q.t > q.T.L + 0.3) return null;
    const F = q.T.F(Math.max(0, Math.min(q.T.L, q.t)));
    if (feet > F + 2.6 || feet < F - 3) return null;
    return { q, F };
  };
  const zone = {
    floor(x, z, feet) {
      if (!inNE(x, z)) return null;
      const d = onDeck(x, z, feet);
      if (d != null) return d;
      const tb = inTube(x, z, feet);
      if (tb) return tb.F;
      const s = stepAt(x, z);
      if (s && Math.abs(feet - s.y) < 1.2) return s.y;
      return null;
    },
    ceil(x, z) {
      if (!inNE(x, z)) return 1e9;
      const q = tunnelQ(x, z);
      if (!q || Math.abs(q.lat) > HW + 0.35 || q.t < 0.2 || q.t > q.T.L - 0.2) return 1e9;
      return q.T.Fs(q.t) + ARCH_TOP - 0.15;
    },
    block(x, z, feet) {
      if (!inNE(x, z)) return false;
      if (onDeck(x, z, feet) != null || inTube(x, z, feet)) return false;
      if (inCut(x, z)) return true;
      // vách khoét khác (sân cửa hầm, vách thềm): không bước từ trên mép xuống; mép dốc khác: không bước xuống chỗ thấp hơn chân > 1.4 m
      const h = hAt(x, z);
      if (h < feet - 1.0 && carved(x, z) - h > 1.4) return true;
      return h < feet - 1.4 && h < natural(x, z) - 0.3; // chỉ ở chỗ đã khoét (không chặn sàn cầu, công trình khác bắc qua vùng này)
    },
  };

  let rocks = null,
    lanternMeshes = [];
  function setModels(models, q = level) {
    if (rocks) {
      group.remove(rocks.group);
      rocks.group.traverse((o) => o.isInstancedMesh && o.dispose());
    }
    rocks = addRocks(models, q);
    group.add(rocks.group);
    if (!lanternMeshes.length && models.wooden_lantern_01) {
      const K = rngKit(mulberry32(99)),
        s = 1.15,
        _m = new THREE.Matrix4();
      for (const p of models.wooden_lantern_01.parts) {
        const glass = /glass/.test(p.name),
          mat = p.mat.clone();
        if (glass) {
          mat.emissive = new THREE.Color(1, 0.62, 0.28);
          mat.emissiveIntensity = 3;
          mat.transparent = false;
        }
        const im = new THREE.InstancedMesh(p.geo, mat, lamps.length);
        lamps.forEach((L, i) => im.setMatrixAt(i, _m.makeRotationY(K.r(0, 6.28)).scale(new V3(s, s, s)).setPosition(L.x, L.y - 0.02, L.z)));
        im.castShadow = !glass;
        tunG.add(im);
        lanternMeshes.push(im);
      }
    }
    return rocks.colliders;
  }
  function setNight(k) {
    NE_TUN_U.uNc.value.setRGB(1, 0.62, 0.3).multiplyScalar(0.8 + 0.5 * k);
    for (const m of lanternMeshes) if (m.material.emissive) m.material.emissiveIntensity = 2.5 + 3 * k;
  }
  const last = new V3(1e9, 0, 0);
  /** mỗi khung: lưới mức chi tiết, nước eo biển, đung đưa mặt cầu (gió + bước chân người đi trên cầu) */
  function update(cam, time, dt, walking) {
    ground.update(cam);
    tunG.visible = tunBox.containsPoint(cam);
    strait.uT.value = time;
    swayT = time;
    // người đi trên cầu: rung tăng dần theo tốc độ, tắt dần khi đứng yên
    let k = 0;
    if (walking) {
      const v = Math.hypot(cam.x - last.x, cam.z - last.z) / Math.max(1e-3, dt);
      const [s, c] = BRG.local(cam.x, cam.z);
      if (s > 0 && s < BRG.L && Math.abs(c) < BRG.HW + 0.3 && cam.y < BRG.Y + 4) k = Math.min(1, v / 5) * Math.sin(Math.PI * s / BRG.L);
    }
    last.copy(cam);
    walkA += (k - walkA) * (1 - Math.exp(-dt * (k > walkA ? 2 : 0.6)));
    swayA = 1 + 3.2 * walkA;
    const sw = bridgeSway(BRG.L / 2, time, swayA);
    // độ dời giữa nhịp (shader nhân sin(πs/L))
    SWAY.uSw.value.set(sw.y, sw.c);
    cur.y = sw.y;
    cur.c = sw.c;
  }
  return {
    group,
    colliders: { segs, circles: br.circles },
    zones: [zone],
    update,
    setModels,
    setNight,
    lamps,
    ground,
    sway: cur,
  };
}
