/* Thuỷ triều trong cảnh 3D: mực biển lên xuống theo giờ + ngày đang xem (mô hình ở src/tide.js).
 *
 * API DÙNG CHUNG cho các module khác (thuyền, lặn biển, phao…):
 *   getSeaLevel(t?), getTideInfo()  — tính toán thuần (re-export từ src/tide.js, xem ghi chú ở đó)
 *   SEA          — uniform { value }: mực nước ĐANG HIỂN THỊ (đã làm mượt), dùng thẳng trong shader hoặc đọc .value
 *   WET_TOP      — uniform { value }: mực nước cao nhất ~3 giờ qua (trừ dần theo độ khô): cát/đá dưới mức này còn ướt
 *   waterHeightAt(x, z) — mực triều + độ cao sóng Gerstner tại (x, z) (m): vật nổi đặt y = giá trị này
 *   waterSlopeAt(x, z)  — { dx, dz } độ dốc mặt sóng (để nghiêng thân thuyền / phao)
 *
 * Vật dựng (dựng lại theo mức chất lượng cùng addProps):
 *   - đá ngầm vùng triều (Namaqualand Boulder 02 / Rock 07, vật liệu riêng: Mossy Rock = rêu tảo phần thấp,
 *     Low Tide Rocks = lớp hà phần giữa, đá khô phía trên; ướt bóng dưới WET_TOP) — chỉ lộ ra khi triều xuống
 *   - lớp hà + rêu bám chân cọc cầu tàu (theo vị trí cọc thật trong props.js) từ đáy lên tới ~0.9 m
 *   - vũng nước đọng trên bãi giữa các cụm đá khi triều rút (ẩn khi nước còn ngập)
 *   - 3 phao neo (Painted Metal 004 + dây Rope 001) nổi theo triều + sóng */
import * as THREE from 'three';
import { moving } from './frame.js';
import { getSeaLevel, getTideInfo } from '../tide.js';
import { arcTime, S } from '../state.js';
import { IC, hAt, seabedAt } from './terrain.js';
import { PIER, pbr, pbrMat, matte } from './props.js';
import { isClear } from './route.js';
import { BIG } from './bigbridge.js';
import { mulberry32, rngKit } from './rng.js';
import { WIND } from './util.js';
import { WAVES, waterNormals } from './water.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import { SEA, WET_TOP } from './sealevel.js';

export { getSeaLevel, getTideInfo, SEA, WET_TOP };

/* ---- mực nước hiển thị: bám theo giờ đang xem, làm mượt khi kéo thanh trượt ---- */
let tgt = null,
  lastKey = '',
  override = null;
/** Chỉ để kiểm thử (?debug): ép mực nước (m), null = theo thuỷ triều thật */
export function setTideOverride(v) {
  override = v;
  lastKey = '';
}
/** Gọi mỗi khung hình (index.js). dt: giây */
export function updateTide(dt) {
  if (!S.D) return SEA.value;
  const t = arcTime(),
    key = S.Y + '|' + S.SEL + '|' + S.LOC.lon + '|' + t.toFixed(2);
  if (key != lastKey) {
    lastKey = key;
    tgt = override != null ? override : getSeaLevel(t);
    // vệt ướt: mức cao nhất 6 giờ qua, cát khô dần ~0.07 m mỗi giờ (cát thoát nước chậm, vùng triều còn ẩm tới con nước sau)
    let w = tgt;
    if (override == null) for (let k = 1; k <= 24; k++) w = Math.max(w, getSeaLevel(t - k * 15) - 0.0175 * k);
    WET_TOP.value = w;
  }
  if (tgt == null) return SEA.value;
  // lần đầu: nhảy thẳng; sau đó nội suy (đổi ngày / kéo giờ xa không giật mặt nước)
  if (!updateTide.init) {
    updateTide.init = true;
    SEA.value = tgt;
  } else SEA.value += (tgt - SEA.value) * (1 - Math.exp(-dt * 4));
  return SEA.value;
}

/* ---- sóng Gerstner trên CPU (cùng tham số với shader nước) ---- */
const GW = WAVES.map(([deg, L, A, Q]) => {
  const a = (deg * Math.PI) / 180,
    k = (2 * Math.PI) / L;
  return { x: Math.cos(a), z: Math.sin(a), k, A, Q, c: Math.sqrt(9.81 / k) };
});
const ss = THREE.MathUtils.smoothstep;
/** hệ số sóng lặng dần vào bờ (xấp xỉ gFade của shader theo độ sâu thật) */
function fadeAt(x, z) {
  const b = seabedAt(x, z),
    d = b == null ? 8 : SEA.value - b;
  return ss(d, 0.3, 6) * ss(d, 0.2, 2.5);
}
export function waterHeightAt(x, z, n = 6) {
  const f = fadeAt(x, z),
    t = WIND.value;
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = GW[i];
    y += w.A * f * Math.sin(w.k * (w.x * x + w.z * z - w.c * t));
  }
  return SEA.value + y;
}
export function waterSlopeAt(x, z, n = 6) {
  const f = fadeAt(x, z),
    t = WIND.value;
  let dx = 0,
    dz = 0;
  for (let i = 0; i < n; i++) {
    const w = GW[i],
      c = w.A * f * w.k * Math.cos(w.k * (w.x * x + w.z * z - w.c * t));
    dx += c * w.x;
    dz += c * w.z;
  }
  return { dx, dz };
}

/* ---- vật liệu vùng triều: chiếu 3 mặt theo toạ độ thế giới, phân tầng theo cao độ ---- */
const TEX_ALG = (s) => pbr('mossy_rock', s),
  TEX_BAR = (s) => pbr('low_tide_rocks', s);
/** Đá/cọc vùng triều: y > 1.0 đá khô (texture gốc của model hoặc màu nền), 0.1–0.9 lớp hà, < 0.2 rêu tảo xanh sẫm;
 *  dưới WET_TOP ướt: tối màu + bóng. `dry`: có dùng texture gốc ở phần khô không */
function tidalMat(size, base = null, { top = 0.95, scale = 0.55 } = {}) {
  const A = TEX_ALG(size),
    B = TEX_BAR(size);
  const m = base
    ? matte(base.clone(), { sat: 0.5, k: 0.85, rough: 0.85, env: 0.3 })
    : new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.9, metalness: 0 });
  const prev = m.onBeforeCompile,
    pk = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    Object.assign(sh.uniforms, { tAlg: { value: A.map }, tAlgN: { value: A.normalMap }, tBar: { value: B.map }, tBarN: { value: B.normalMap }, uSea: SEA, uWet: WET_TOP });
    sh.vertexShader = 'varying vec3 tWp;varying vec3 tWn;\n' + sh.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      {vec4 wq=vec4(transformed,1.);
      #ifdef USE_INSTANCING
       wq=instanceMatrix*wq;
      #endif
       tWp=(modelMatrix*wq).xyz;
       vec3 on=objectNormal;
      #ifdef USE_INSTANCING
       on=mat3(instanceMatrix)*on;
      #endif
       tWn=normalize(mat3(modelMatrix)*on);}`,
    );
    sh.fragmentShader =
      `varying vec3 tWp;varying vec3 tWn;uniform sampler2D tAlg,tAlgN,tBar,tBarN;uniform float uSea,uWet;float tBk,tAk,tWk;vec3 tW;
vec4 tri(sampler2D t,vec3 p,vec3 w){return texture2D(t,p.zy)*w.x+texture2D(t,p.xz)*w.y+texture2D(t,p.xy)*w.z;}
float tHs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float tNs(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(tHs(i),tHs(i+vec2(1,0)),f.x),mix(tHs(i+vec2(0,1)),tHs(i+1.),f.x),f.y);}\n` +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        {vec3 p=tWp*${scale.toFixed(3)};tW=pow(abs(tWn),vec3(4.));tW/=tW.x+tW.y+tW.z;
         float n=tNs(tWp.xz*1.7)*.6+tNs(tWp.xz*5.3+tWp.y)*.4;
         // phân tầng vùng triều (cao độ tuyệt đối): rêu tảo thấp, hà ở giữa, mép trên loang theo nhiễu
         tAk=1.-smoothstep(-.15,.35,tWp.y+(n-.5)*.5);
         tBk=(1.-smoothstep(${(top - 0.35).toFixed(2)},${top.toFixed(2)},tWp.y+(n-.5)*.35))*(1.-tAk);
         // mặt hướng lên giữ rêu nhiều hơn, mặt dốc lộ hà
         tAk=clamp(tAk*(.75+.5*tWn.y),0.,1.);
         vec3 alg=tri(tAlg,p*1.6,tW).rgb*vec3(.62,.82,.52),bar=tri(tBar,p*2.2,tW).rgb;bar=mix(vec3(dot(bar,vec3(.3,.59,.11))),bar,.6)*1.9+.03;
         diffuseColor.rgb=mix(diffuseColor.rgb,bar,tBk);
         diffuseColor.rgb=mix(diffuseColor.rgb,alg,tAk);
         // ướt: dưới vệt nước cao nhất gần đây
         tWk=1.-smoothstep(-.04,.12,tWp.y-uWet+(n-.5)*.06);
         diffuseColor.rgb*=mix(1.,.7,tWk);}//TIDAL_END`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        {vec3 p=tWp*${scale.toFixed(3)};float k=max(tAk,tBk);
         if(k>.01){vec3 na=tri(tAlgN,p*1.6,tW).xyz*2.-1.,nb=tri(tBarN,p*2.2,tW).xyz*2.-1.;vec3 nt=mix(nb,na,tAk/(k+1e-3));
          vec3 wn=normalize(tWn+vec3(nt.x,0.,nt.y)*tW.y+vec3(0.,nt.y,nt.x)*tW.x+vec3(nt.x,nt.y,0.)*tW.z);
          normal=normalize(mix(normal,(viewMatrix*vec4(wn,0.)).xyz,k*.8));}}`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.22,tWk);');
  };
  m.customProgramCacheKey = () => (pk ? pk.call(m) : '') + 'tidal' + top + scale;
  m.needsUpdate = true;
  return m;
}

/* ---- chỗ đặt: bãi quanh đảo chính, trong vùng triều, tránh cầu tàu / cầu đá / đường mòn ---- */
function nearBig(x, z) {
  const dx = x - BIG.A.x,
    dz = z - BIG.A.z,
    t = dx * BIG.ux + dz * BIG.uz;
  return t > -10 && t < BIG.L + 10 && Math.abs(-dx * BIG.uz + dz * BIG.ux) < BIG.BW / 2 + 6;
}
const nearPier = (x, z) => x > PIER.x1 - PIER.plat / 2 - 5 && x < PIER.x0 + 3 && Math.abs(z - PIER.z) < PIER.plat / 2 + 4;
const CAM_BEACH = { x: 2, z: 10 }; // bãi chính: bãi tây trước chỗ đứng mặc định + bãi thoải phía nam (đầu cầu gỗ)
const N = { low: [14, 5, 2], mid: [36, 10, 3], high: [52, 16, 3] }; // [cụm đá, vũng nước, phao]

export function addTideScene(scene, M, level = 'mid') {
  const group = new THREE.Group(),
    circles = [],
    K = rngKit(mulberry32(5150)),
    texSize = level == 'low' ? 512 : 1024,
    [nC, nP, nB] = N[level] || N.mid;
  group.name = 'tide';

  /* tâm cụm đá: nửa quanh bãi chính, nửa rải quanh bờ đảo chính; đáy -1.1..0.1 m (lộ ra khi triều xuống) */
  const centers = [];
  for (let tries = 0; centers.length < nC && tries < 6000; tries++) {
    const main = centers.length < nC * 0.65;
    let x, z;
    if (main) {
      x = CAM_BEACH.x + K.r(-28, 28);
      z = CAM_BEACH.z + K.r(-70, 70);
    } else {
      const a = K.r(0, 6.283),
        r = K.r(60, 200);
      x = IC.x + Math.cos(a) * r;
      z = IC.y + Math.sin(a) * r;
    }
    const h = hAt(x, z);
    if (h < -1.3 || h > 0.25) continue;
    if (nearPier(x, z) || nearBig(x, z) || isClear(x, z, 2, false)) continue;
    if (centers.some((c) => Math.hypot(c.x - x, c.z - z) < (main ? 6 : 9))) continue;
    centers.push({ x, z, h });
  }

  /* đá: mỗi cụm 3–7 tảng, tảng lớn ở giữa; model CC0 với vật liệu vùng triều */
  const kinds = [M.namaqualand_boulder_02, M.rock_07].filter(Boolean),
    lists = kinds.map(() => []);
  for (const c of centers) {
    const n = 3 + Math.floor(K.rng() * 5);
    for (let i = 0; i < n; i++) {
      const a = K.r(0, 6.283),
        r = i == 0 ? 0 : K.r(0.8, 3.2),
        x = c.x + Math.cos(a) * r,
        z = c.z + Math.sin(a) * r,
        h = hAt(x, z);
      if (h > 0.4 || h < -1.6) continue;
      const ki = K.rng() < 0.65 ? 0 : kinds.length - 1,
        mdl = kinds[ki],
        w = (i == 0 ? K.r(1.4, 2.4) : K.r(0.45, 1.3)) / Math.max(mdl.size.x, mdl.size.z),
        sy = w * K.r(0.55, 0.95);
      const top = h + mdl.size.y * sy * 0.7;
      lists[ki].push({ x, y: h - mdl.size.y * sy * 0.3, z, rot: K.r(0, 6.283), tx: K.r(-0.15, 0.15), tz: K.r(-0.15, 0.15), sx: w, sy, sz: w * K.r(0.8, 1.2) });
      const rr = Math.max(mdl.size.x, mdl.size.z) * w * 0.42;
      // tảng cao > 0.45 m chặn đường đi; tảng thấp bước qua được
      if (top - h > 0.45 && rr > 0.3) circles.push({ x, z, r: rr, y: h });
    }
  }
  let nRocks = 0;
  kinds.forEach((mdl, ki) => {
    const L = lists[ki];
    if (!L.length) return;
    nRocks += L.length;
    for (const p of mdl.parts) {
      const im = new THREE.InstancedMesh(p.geo, tidalMat(texSize, p.mat, { top: 0.95 }), L.length);
      im.castShadow = im.receiveShadow = true;
      const q = new THREE.Quaternion(),
        e = new THREE.Euler(),
        mm = new THREE.Matrix4(),
        v = new THREE.Vector3(),
        s = new THREE.Vector3();
      L.forEach((a, i) => {
        q.setFromEuler(e.set(a.tx, a.rot, a.tz, 'YXZ'));
        im.setMatrixAt(i, mm.compose(v.set(a.x, a.y, a.z), q, s.set(a.sx, a.sy, a.sz)));
      });
      im.computeBoundingSphere();
      group.add(im);
    }
  });

  /* hà + rêu bám chân cọc cầu tàu: ống mỏng ôm ngoài cọc từ đáy lên ~0.9 m, mép trên loang (shader) */
  if (PIER.posts && PIER.posts.length) {
    const gs = [];
    for (const P of PIER.posts) {
      const len = Math.min(P.top, 1.15) - P.bot;
      if (len <= 0.2) continue;
      const g = new THREE.CylinderGeometry(0.128, 0.142, len, 12, Math.max(3, Math.round(len / 0.25)), true);
      g.translate(0, len / 2, 0);
      if (P.lean) g.rotateZ(P.lean).rotateY(P.la);
      g.translate(P.x, P.bot, P.z);
      gs.push(g);
    }
    if (gs.length) {
      const g = mergeGeometries(gs);
      const mat = tidalMat(texSize, null, { top: 0.85, scale: 1.4 });
      mat.color.setHex(0x6b665c);
      mat.onBeforeCompile = ((ob) => (sh, r) => {
        ob(sh, r);
        // phía trên lớp hà: bỏ hẳn (để lộ gỗ cọc), mép răng cưa theo nhiễu
        sh.fragmentShader = sh.fragmentShader.replace('//TIDAL_END', '\nif(tAk+tBk<.35)discard;');
      })(mat.onBeforeCompile);
      const sleeve = new THREE.Mesh(g, mat);
      sleeve.castShadow = false;
      sleeve.receiveShadow = true;
      group.add(sleeve);
    }
  }

  /* vũng nước đọng: lưới nhỏ ở cao độ mặt vũng, chỉ hiện chỗ mặt vũng cao hơn cát; ẩn khi biển còn phủ */
  {
    const pos = [],
      att = [],
      idx = [];
    let made = 0;
    for (const c of centers) {
      if (made >= nP) break;
      // dịch ra mép cụm đá phía bờ (chỗ nước rút bị đá chặn lại)
      const a = K.r(0, 6.283),
        cx = c.x + Math.cos(a) * K.r(1.5, 3.5),
        cz = c.z + Math.sin(a) * K.r(1.5, 3.5),
        h0 = hAt(cx, cz);
      if (h0 > -0.1 || h0 < -0.95) continue;
      const R = K.r(1.4, 3),
        lev = h0 + K.r(0.05, 0.09),
        G = 18,
        b = pos.length / 3,
        ph = K.r(0, 6.283);
      for (let j = 0; j <= G; j++)
        for (let i = 0; i <= G; i++) {
          const u = (i / G) * 2 - 1,
            v = (j / G) * 2 - 1,
            x = cx + u * R,
            z = cz + v * R,
            ang = Math.atan2(v, u),
            rr = Math.hypot(u, v) / (0.75 + 0.18 * Math.sin(ang * 3 + ph) + 0.08 * Math.sin(ang * 5 - ph));
          pos.push(x, lev, z);
          att.push(lev - hAt(x, z), 1 - rr, lev);
        }
      for (let j = 0; j < G; j++)
        for (let i = 0; i < G; i++) {
          const k = b + j * (G + 1) + i;
          idx.push(k, k + G + 1, k + 1, k + 1, k + G + 1, k + G + 2);
        }
      made++;
    }
    if (made) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 == 1 ? 1 : 0)), 3));
      g.setAttribute('pool', new THREE.Float32BufferAttribute(att, 3));
      g.setIndex(idx);
      const nm = POOL_NORMALS || (POOL_NORMALS = waterNormals(128));
      const mat = new THREE.MeshStandardMaterial({ color: 0x1b2624, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.4 });
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uSea = SEA;
        sh.uniforms.uT = WIND;
        sh.uniforms.tPN = { value: nm };
        sh.vertexShader = 'attribute vec3 pool;varying vec3 vPool;varying vec2 vPxz;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvPool=pool;vPxz=(modelMatrix*vec4(position,1.)).xz;');
        sh.fragmentShader =
          'varying vec3 vPool;varying vec2 vPxz;uniform float uSea,uT;uniform sampler2D tPN;\n' +
          sh.fragmentShader
            .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{vec3 mn=texture2D(tPN,vPxz*.35+vec2(uT*.01,uT*.007)).xyz*2.-1.;normal=normalize(normal+(viewMatrix*vec4(mn.x*.08,0.,mn.y*.08,0.)).xyz);}')
            .replace(
              '#include <alphatest_fragment>',
              `#include <alphatest_fragment>
          {float d=vPool.x,e=vPool.y,vis=1.-smoothstep(vPool.z-.22,vPool.z-.06,uSea);
           if(d<=0.||e<=0.||vis<=0.)discard;
           diffuseColor.a=clamp(smoothstep(0.,.035,d)*smoothstep(0.,.12,e),0.,1.)*vis*.8;}`,
            );
      };
      mat.customProgramCacheKey = () => 'tidePool';
      const pool = new THREE.Mesh(g, mat);
      pool.renderOrder = 2;
      pool.receiveShadow = true;
      group.add(pool);
    }
  }

  /* phao neo: thân sơn đỏ trầy (Painted Metal 004), đai trắng, dây neo (Rope 001) thả xuống đáy */
  const buoys = [];
  {
    const body = new THREE.LatheGeometry(
        [
          [0, -0.38],
          [0.22, -0.34],
          [0.4, -0.18],
          [0.46, 0],
          [0.42, 0.14],
          [0.28, 0.3],
          [0.1, 0.4],
          [0.06, 0.62],
          [0, 0.66],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        20,
      ),
      paint = matte(pbrMat('painted_metal004', texSize, 1), { sat: 0.9, k: 0.95, rough: 0.55, env: 0.5 }),
      rope = matte(pbrMat('rope001', texSize, 1), { sat: 0.4, k: 0.7, rough: 0.9 }),
      spots = [
        [PIER.x1 - 14, PIER.z + 9],
        [PIER.x1 - 20, PIER.z - 7],
        [PIER.x1 - 9, PIER.z - 16],
      ];
    paint.map.repeat.set(1, 1);
    for (const [x, z] of spots.slice(0, nB)) {
      const b = seabedAt(x, z);
      if (b == null || b > -1.5) continue;
      const g = new THREE.Group(),
        m = new THREE.Mesh(body, paint);
      m.castShadow = true;
      g.add(m);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 6, 14), rope);
      ring.position.y = -0.4;
      ring.rotation.y = Math.PI / 2;
      g.add(ring);
      group.add(g);
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true).translate(0, -0.5, 0), rope);
      group.add(line);
      buoys.push({ g, line, x, z, bed: b, ph: K.r(0, 6) });
      moving(g, line);
    }
  }

  scene.add(group);
  const _v = new THREE.Vector3();
  return {
    group,
    colliders: { circles },
    stats: { tideRocks: nRocks, tidePools: nP },
    /** mỗi khung: phao nổi theo mặt nước + nghiêng theo độ dốc sóng */
    update() {
      for (const B of buoys) {
        const y = waterHeightAt(B.x, B.z),
          s = waterSlopeAt(B.x, B.z),
          drift = 0.25 * Math.sin(WIND.value * 0.3 + B.ph);
        B.g.position.set(B.x + drift, y - 0.08, B.z + drift * 0.6);
        B.g.rotation.set(-Math.atan(s.dz) * 0.8, 0, Math.atan(s.dx) * 0.8);
        // dây neo: từ đáy lên tới móc dưới phao
        const top = _v.set(B.g.position.x, y - 0.48, B.g.position.z),
          dx = top.x - B.x,
          dz = top.z - B.z,
          len = Math.hypot(dx, top.y - B.bed, dz);
        B.line.position.copy(top);
        B.line.scale.set(1, len, 1);
        B.line.lookAt(B.x, B.bed, B.z);
        B.line.rotateX(-Math.PI / 2);
      }
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        else if (o.isMesh) o.geometry.dispose();
      });
    },
  };
}
let POOL_NORMALS = null;
