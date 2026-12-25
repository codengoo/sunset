/* Suối nhỏ: mạch nước rỉ ra từ vách đá sườn bắc (thác nhỏ xuống vũng), chảy xuống biển; mặt nước động
 * (normal map trôi theo dòng, bọt ở chỗ dốc / quanh đá), lòng suối sỏi (River Small Rocks), đá trong lòng suối,
 * hai cầu ván chỗ đường mòn cắt ngang. Bên suối: nhà guồng nước (đá + gỗ + mái đá phiến), guồng quay, nước bắn.
 * Trả về vị trí để định vị âm thanh (tiếng suối gần nhất, thác, guồng). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROUTES, STREAM_R as R, SPRING, STREAM_S } from './route.js';
import { hAt, meshH } from './terrain.js';
import { stoneLook } from './paths.js';
import { WEATHERED, boxUV, matte, pbrMat, timberBox } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { NOISE_GLSL, WIND, fbm } from './util.js';
import { waterNormals } from './water.js';
import { addGrime, skirtRect } from './groundgrime.js';
import { roadClear } from './roadnet.js';

/** quãng s của guồng nước trên suối (suối đã uốn khúc, neo giữ nguyên chỗ guồng) */
const S_MILL = STREAM_S.mill;
/** quãng s các chỗ đường mòn cắt ngang suối (cầu ván): không đặt đá tảng / cuội khúc cua ở đó */
const BB = R.pts.reduce((b, p) => [Math.min(b[0], p.x - 2), Math.max(b[1], p.x + 2), Math.min(b[2], p.z - 2), Math.max(b[3], p.z + 2)], [1e9, -1e9, 1e9, -1e9]);
const XS = ROUTES.filter((T) => T != R).flatMap((T) => {
  let bd = 1.5,
    bs = null;
  for (const p of T.pts) {
    if (p.x < BB[0] || p.x > BB[1] || p.z < BB[2] || p.z > BB[3]) continue;
    for (let i = 0; i < R.pts.length; i += 2) {
      const q = R.pts[i],
        d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < bd) (bd = d), (bs = q.s);
    }
  }
  return bs == null ? [] : [bs];
});
/** Mẫu suối tại quãng đường s */
const at = (s) => R.pts[Math.max(0, Math.min(R.pts.length - 1, Math.round((s / R.len) * (R.pts.length - 1))))];
/* mặt nước: đáy + 0.22m, không bao giờ cao hơn đoạn phía trên (nước chỉ chảy xuống) */
const WS = (() => {
  const out = new Float32Array(R.pts.length);
  let prev = 1e9;
  R.pts.forEach((p, i) => {
    const b = hAt(p.x, p.z);
    prev = Math.min(prev, b + 0.22);
    out[i] = Math.max(prev, b + 0.05);
    prev = out[i];
  });
  return out;
})();
export const waterY = (s) => WS[Math.max(0, Math.min(R.pts.length - 1, Math.round((s / R.len) * (R.pts.length - 1))))];

/* Nhà guồng nước: bên bờ đông, guồng nằm trong lòng suối */
export const MILL = (() => {
  const p = at(S_MILL);
  return {
    x: 170.45,
    z: -113.6,
    w: 4.5,
    l: 6,
    wheel: { x: p.x, z: p.z, y: waterY(S_MILL) + 1.7 - 0.32, r: 1.7, w: 0.7 },
  };
})();
/* Khung nhà (dùng chung với nội thất mill.js): mặt sàn FY, cao tường WH, dày tường T, tâm cửa dX (mặt +z),
 * hố bánh răng pit sát tường -x (trục guồng nằm dưới mặt sàn), cửa sổ tường -x win */
{
  const M = MILL,
    x0 = M.x - M.w / 2,
    x1 = M.x + M.w / 2,
    z0 = M.z - M.l / 2,
    z1 = M.z + M.l / 2;
  let gmax = -99,
    gmin = 99;
  for (let x = x0; x <= x1; x += 0.5)
    for (let z = z0; z <= z1; z += 0.5) {
      gmax = Math.max(gmax, hAt(x, z));
      gmin = Math.min(gmin, hAt(x, z));
    }
  const T = 0.4;
  Object.assign(M, {
    x0,
    x1,
    z0,
    z1,
    gmin,
    FY: gmax + 0.3,
    WH: 2.5,
    T,
    dX: M.x + 0.9,
    fz: Math.sign(at(S_MILL).tz) || -1, // chiều dòng chảy dọc z tại guồng (guồng quay rotation.x = -fz·góc)
    pit: { x0: x0 + T, x1: x0 + T + 0.7, z0: M.wheel.z - 1.42, z1: M.wheel.z + 1.42, y: M.wheel.y - 1.5 },
    win: { z: z0 + T + 1.05, w: 0.9, y0: 1.0, y1: 1.9 },
  });
}

/* ---- vật liệu nước suối ---- */
function waterMat() {
  const nor = waterNormals(128);
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.05, 0.085, 0.075),
    roughness: 0.04,
    metalness: 0,
    envMapIntensity: 1.0,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  /* uv.y tăng theo chiều xuôi dòng -> trừ thời gian để vân / bọt trôi xuôi; tốc độ theo độ dốc (aF.x).
   * Trong suốt ở giữa dòng (thấy sỏi lòng suối), Fresnel: nhìn xiên thì phản chiếu trời và đục hơn; bọt trắng ở chỗ dốc / quanh đá */
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = WIND;
    sh.uniforms.tN = { value: nor };
    sh.vertexShader =
      'attribute vec2 aF;varying vec2 vF;varying vec2 vUv2;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvF=aF;vUv2=uv;');
    sh.fragmentShader =
      `uniform float uT;uniform sampler2D tN;varying vec2 vF;varying vec2 vUv2;${NOISE_GLSL}
float fo,eA;
` +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{float sp=.7+vF.x*2.4;float n=fb(vUv2*vec2(3.,1.1)-vec2(0.,uT*sp*1.1))*.65+fb(vUv2*vec2(7.,2.6)+vec2(1.3,-uT*sp*1.7))*.45;
float side=min(vUv2.x,1.-vUv2.x);float edge=smoothstep(.22,.0,side);
float st=max(0.,vF.x-.25);fo=smoothstep(.68,.97,n+vF.y*.55+st*.5+edge*.12)*(.1+vF.y*.9+st*1.1);fo=clamp(fo,0.,.92);
eA=smoothstep(0.,.3,side);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.9),fo);}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
{float sp=.7+vF.x*2.4;vec2 a=vUv2*vec2(1.,.55)-vec2(0.,uT*sp*.55),b=vUv2*vec2(1.7,.9)+vec2(.37,-uT*sp*.8);
vec3 n1=texture2D(tN,a).xyz*2.-1.,n2=texture2D(tN,b).xyz*2.-1.;vec2 d=(n1.xy+n2.xy)*(.3+vF.x*.6);
vec3 wn=normalize(vec3(d.x,1.,d.y));normal=normalize((viewMatrix*vec4(wn,0.)).xyz);
float fr=pow(1.-clamp(abs(dot(normal,normalize(vViewPosition))),0.,1.),4.);
diffuseColor.a=clamp(mix(.3,.97,fr)+fo*.9,0.,1.)*eA;}`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.75,fo);');
  };
  mat.customProgramCacheKey = () => 'streamWater2';
  return mat;
}

/** Hơi nước / bụi nước: các đốm mờ mềm bốc lên rồi tan (thác, guồng) */
function mistPuffs(group, at0, n, spread, rise) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'),
    gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c),
    geo = new THREE.BufferGeometry(),
    P = new Float32Array(n * 3),
    life = Array.from({ length: n }, (_, i) => ({ t: i / n, o: new THREE.Vector3() }));
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({ map: tex, size: 1.5, transparent: true, opacity: 0.09, depthWrite: false, color: 0xeef4f6, sizeAttenuation: true }),
  );
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  group.add(pts);
  return (dt) => {
    for (let i = 0; i < n; i++) {
      const L = life[i];
      L.t += dt * 0.35;
      if (L.t > 1) {
        L.t -= 1;
        L.o.set(at0.x + (Math.random() - 0.5) * spread, at0.y, at0.z + (Math.random() - 0.5) * spread);
      }
      P[i * 3] = L.o.x + Math.sin(L.t * 3 + i) * 0.15;
      P[i * 3 + 1] = L.o.y + L.t * rise;
      P[i * 3 + 2] = L.o.z + Math.cos(L.t * 2.5 + i) * 0.15;
    }
    geo.attributes.position.needsUpdate = true;
  };
}

export function addStream(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group(),
    K = rngKit(mulberry32(3131)),
    texSize = level == 'low' ? 512 : 1024,
    circles = [],
    segs = [],
    decks = [];

  /* --- đá trong lòng suối (đặt trước để mặt nước biết chỗ nào sủi bọt) --- */
  const stones = [];
  for (let s = 2; s < R.len - 6; s += K.r(1.2, 3.2)) {
    const p = at(s),
      o = K.r(-0.7, 0.7),
      x = p.x - p.tz * o,
      z = p.z + p.tx * o,
      r = K.r(0.12, 0.32) * (Math.abs(o) > 0.45 ? 1.4 : 1);
    stones.push({ x, z, y: hAt(x, z) + r * 0.25, r, rot: K.r(0, 6.28), s });
  }

  /* --- mặt nước: dải theo dòng (5 cột), thuộc tính aF = (độ dốc, độ gần đá) --- */
  {
    const C = 7,
      W = 1.5,
      pos = [],
      uv = [],
      af = [],
      idx = [];
    let row = 0;
    for (let i = 2; i < R.pts.length; i += 2) {
      const p = R.pts[i],
        y = WS[i],
        j = Math.min(R.pts.length - 1, i + 6),
        slope = Math.max(0, (WS[Math.max(0, i - 6)] - WS[j]) / Math.max(0.5, R.pts[j].s - R.pts[Math.max(0, i - 6)].s));
      for (let c = 0; c < C; c++) {
        const u = c / (C - 1),
          o = (u - 0.5) * W,
          x = p.x - p.tz * o,
          z = p.z + p.tx * o;
        let near = 0;
        for (const st of stones) if (Math.abs(st.s - p.s) < 2) near = Math.max(near, 1 - Math.hypot(st.x - x, st.z - z) / (st.r + 0.55));
        // sườn dốc ngang: nước không cao hơn mặt đất ở mép quá 8cm (thành lớp nước mỏng, không lơ lửng)
        pos.push(x, Math.min(y, hAt(x, z) + 0.08 + (1 - Math.abs(u - 0.5) * 2) * 0.1), z);
        uv.push(u, p.s / 1.6);
        af.push(Math.min(1, slope * 1.2), Math.max(0, near));
      }
      if (row)
        for (let c = 0; c < C - 1; c++) {
          const a = (row - 1) * C + c,
            b = a + C;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      row++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aF', new THREE.Float32BufferAttribute(af, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, waterMat());
    m.renderOrder = 2;
    m.receiveShadow = true;
    group.add(m);
  }

  /* --- lòng suối: dải sỏi ướt dưới mặt nước (River Small Rocks, CC0) --- */
  {
    const C = 7,
      W = 2.4,
      pos = [],
      uv = [],
      idx = [];
    let row = 0;
    for (let i = 0; i < R.pts.length; i += 2) {
      const p = R.pts[i];
      for (let c = 0; c < C; c++) {
        const u = c / (C - 1),
          o = (u - 0.5) * W,
          x = p.x - p.tz * o,
          z = p.z + p.tx * o;
        pos.push(x, meshH(x, z) + 0.02, z);
        uv.push(o / 1.6, p.s / 1.6);
      }
      if (row)
        for (let c = 0; c < C - 1; c++) {
          const a = (row - 1) * C + c,
            b = a + C;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
      row++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const bedMat = matte(
      pbrMat('river_small_rocks', 512, 1, {
        side: THREE.DoubleSide,
        forceSinglePass: true,
        transparent: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      { sat: 0.55, k: 0.55, rough: 0.35, env: 0.45 },
    );
    // mép dải mờ dần vào bờ đất ướt
    bedMat.onBeforeCompile = ((ob) => (sh, r) => {
      ob(sh, r);
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <alphamap_fragment>',
        '#include <alphamap_fragment>\ndiffuseColor.a*=smoothstep(.75,.3,abs(vMapUv.x));',
      );
    })(bedMat.onBeforeCompile);
    const m = new THREE.Mesh(g, bedMat);
    m.receiveShadow = true;
    group.add(m);
  }

  /* --- bãi bồi phía trong khúc cua: dải sỏi cuội khô / ẩm (Clean Pebbles, CC0) trên bờ thoải, mờ dần ra cỏ --- */
  {
    const pos = [],
      uv = [],
      wt = [],
      idx = [],
      C = 5;
    let row = 0,
      run = 0;
    for (let i = 0; i < R.pts.length; i += 2) {
      const p = R.pts[i],
        w = Math.min(1, Math.max(0, (p.b - 0.2) / 0.3)),
        sg = Math.sign(p.k) || 1;
      if (w <= 0 || (run && sg != run)) {
        run = 0;
        continue;
      }
      const startRun = !run;
      run = sg;
      const o0 = 0.45,
        o1 = 0.45 + 0.7 + 2.3 * p.b;
      for (let c = 0; c < C; c++) {
        const u = c / (C - 1),
          o = (o0 + (o1 - o0) * u) * sg,
          x = p.x - p.tz * o,
          z = p.z + p.tx * o;
        pos.push(x, meshH(x, z) + 0.025, z);
        uv.push(o / 1.4, p.s / 1.4);
        wt.push(w, u);
      }
      if (!startRun)
        for (let c = 0; c < C - 1; c++) {
          const a = (row - 1) * C + c,
            b = a + C;
          if (sg > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
          else idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      row++;
    }
    if (idx.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('aW', new THREE.Float32BufferAttribute(wt, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const barMat = matte(
        pbrMat('clean_pebbles', texSize, 1, { transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }),
        { sat: 0.5, k: 0.72, rough: 0.8, env: 0.35 },
      );
      // mép trong ẩm sẫm (sát nước), mép ngoài loang vào đất theo nhiễu; độ đậm theo độ gắt khúc cua
      barMat.onBeforeCompile = ((ob) => (sh, r) => {
        ob(sh, r);
        sh.vertexShader = 'attribute vec2 aW;varying vec2 vW;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvW=aW;');
        sh.fragmentShader =
          'varying vec2 vW;\n' +
          sh.fragmentShader.replace(
            '#include <alphamap_fragment>',
            `#include <alphamap_fragment>
{float n=fract(sin(dot(floor(vMapUv*5.),vec2(12.9898,78.233)))*43758.5453);
float e=smoothstep(1.,.55+n*.15,vW.y)*smoothstep(0.,.12,vW.y);
diffuseColor.a*=e*vW.x;diffuseColor.rgb*=mix(.62,1.,smoothstep(0.,.35,vW.y));}`,
          );
      })(barMat.onBeforeCompile);
      barMat.customProgramCacheKey = ((ck) => () => (ck ? ck() : '') + '_streamBar')(barMat.customProgramCacheKey);
      const m = new THREE.Mesh(g, barMat);
      m.receiveShadow = true;
      m.renderOrder = 1;
      group.add(m);
    }
  }

  /* --- đá: trong lòng suối + đá to hai bên bờ --- */
  const stoneMat = stoneLook(
    new THREE.MeshStandardMaterial({
      color: 0x8a8780,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.5,
    }),
    texSize,
    0.8,
    0.6,
  );
  {
    for (let s = 4; s < R.len - 8; s += K.r(4, 9)) {
      const p = at(s),
        sd = K.rng() < 0.5 ? -1 : 1,
        o = sd * K.r(1.3, 2.2),
        x = p.x - p.tz * o,
        z = p.z + p.tx * o,
        r = K.r(0.3, 0.65);
      stones.push({
        x,
        z,
        y: hAt(x, z) + r * 0.1,
        r,
        rot: K.r(0, 6.28),
        s,
        bank: true,
      });
    }
    // khúc cua: đá tảng chân bờ lở phía ngoài (nước xói lộ đá), cuội nhỏ rải trên bãi bồi phía trong
    for (let i = 0; i < R.pts.length; i += 5) {
      const p = R.pts[i];
      if (p.b < 0.25 || p.s < 4 || p.s > R.len - 3 || Math.abs(p.s - S_MILL) < 6 || Math.abs(p.s - STREAM_S.exit) < 4 || XS.some((q) => Math.abs(p.s - q) < 4)) continue;
      const sg = Math.sign(p.k) || 1;
      if (K.rng() < 0.4 + p.b * 0.5) {
        const o = -sg * K.r(0.95, 1.5),
          x = p.x - p.tz * o,
          z = p.z + p.tx * o,
          r = K.r(0.4, 0.75) * (0.85 + p.b * 0.35);
        stones.push({ x, z, y: hAt(x, z) + r * 0.05, r, rot: K.r(0, 6.28), s: p.s, bank: true });
      }
      for (let n = 0; n < 4; n++) {
        const o = sg * K.r(0.45, 0.45 + 0.6 + 2.1 * p.b),
          x = p.x - p.tz * o,
          z = p.z + p.tx * o,
          r = K.r(0.06, 0.15);
        stones.push({ x, z, y: hAt(x, z) + r * 0.2, r, rot: K.r(0, 6.28), s: p.s, bar: true });
      }
    }
    // chừa mặt đường ô tô + lề (đoạn suối chui cống qua đường ven biển bắc)
    for (let i = stones.length - 1; i >= 0; i--) if (roadClear(stones[i].x, stones[i].z, 0.4)) stones.splice(i, 1);
    const geo = new THREE.IcosahedronGeometry(1, 1);
    {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = 0.85 + 0.3 * fbm(p.getX(i) * 2 + 3, p.getZ(i) * 2 + p.getY(i));
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.62, p.getZ(i) * k);
      }
      geo.computeVertexNormals();
    }
    const im = new THREE.InstancedMesh(geo, stoneMat, stones.length),
      _m = new THREE.Matrix4(),
      _q = new THREE.Quaternion(),
      _c = new THREE.Color();
    stones.forEach((st, i) => {
      _q.setFromEuler(new THREE.Euler(K.r(-0.2, 0.2), st.rot, K.r(-0.2, 0.2)));
      _m.compose(new THREE.Vector3(st.x, st.y, st.z), _q, new THREE.Vector3(st.r * K.r(1, 1.4), st.r, st.r));
      im.setMatrixAt(i, _m);
      // đá ướt trong lòng suối sẫm hơn
      im.setColorAt(i, _c.setScalar(st.bank ? 0.95 : st.bar ? 0.8 : 0.55));
      if (st.bank && st.r > 0.45) circles.push({ x: st.x, z: st.z, r: st.r * 0.8 });
    });
    im.castShadow = im.receiveShadow = true;
    group.add(im);
  }

  /* --- mạch nước: vách đá nhỏ phía trên đầu suối, nước rỉ / chảy thành dải xuống vũng --- */
  const mists = [];
  const sp0 = at(0.4);
  const spring = { x: SPRING.x + sp0.tx * -0.5, z: SPRING.z + sp0.tz * -0.5 };
  {
    const ux = -sp0.tx,
      uz = -sp0.tz, // hướng lên dốc (vào vách)
      base = WS[0];
    // cụm tảng đá lớn nửa chìm trong sườn dốc (Rock Face 03, rêu phủ mặt trên); nước rỉ ra từ khe giữa hai tảng
    const rockM = stoneLook(
      new THREE.MeshStandardMaterial({
        color: 0x8d8478,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.3,
      }),
      texSize,
      0.35,
      0.9,
      'rock_face_03',
    );
    const rg = [];
    const KR = rngKit(mulberry32(51));
    for (const [u, back, sc, sy] of [
      [-1.75, 0.6, 1.3, 1.5],
      [1.8, 0.5, 1.4, 1.35],
      [0, 1.95, 1.7, 1.9],
      [-3.4, 0.2, 1.0, 0.9],
      [3.3, 0.3, 0.9, 0.8],
      [0.6, 3.9, 1.5, 1.3],
    ]) {
      const g = new THREE.IcosahedronGeometry(1, 3),
        p = g.attributes.position,
        sd = KR.r(0, 9);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i),
          k = 0.78 + 0.42 * fbm(x * 1.3 + sd, z * 1.3 + y * 1.1 - sd) + 0.08 * fbm(x * 4 + sd, y * 4);
        // mặt dưới phẳng, khối hơi góc cạnh
        p.setXYZ(i, x * k * sc, Math.max(-0.35, y) * k * sy, z * k * sc * 0.85);
      }
      g.computeVertexNormals();
      const wx = spring.x - uz * u + ux * back,
        wz = spring.z + ux * u + uz * back;
      g.rotateY(KR.r(0, 6.28)).translate(wx, hAt(wx, wz) - 0.15 * sy, wz);
      rg.push(g);
      circles.push({ x: wx, z: wz, r: sc * 0.85 });
    }
    const cliff = new THREE.Mesh(mergeGeometries(rg), rockM);
    cliff.castShadow = cliff.receiveShadow = true;
    group.add(cliff);
    // dải nước chảy từ khe đá: tấm hẹp hơi cong, cùng vật liệu nước (độ dốc tối đa -> trắng xóa)
    const fall = new THREE.PlaneGeometry(0.4, 1.3, 2, 8),
      fp = fall.attributes.position,
      af = [];
    for (let i = 0; i < fp.count; i++) {
      const v = (fp.getY(i) + 0.65) / 1.3; // 0 đáy .. 1 đỉnh
      const out = 0.1 + (1 - v) * 0.45 * (1 - v);
      fp.setXYZ(
        i,
        spring.x + -uz * fp.getX(i) * (0.6 + v * 0.4) + ux * (0.15 - out),
        base - 0.05 + v * 1.3,
        spring.z + ux * fp.getX(i) * (0.6 + v * 0.4) + uz * (0.15 - out),
      );
      af.push(0.55, 0.15 + (1 - v) * 0.5);
    }
    fall.setAttribute('aF', new THREE.Float32BufferAttribute(af, 2));
    fall.computeVertexNormals();
    const fm = new THREE.Mesh(fall, waterMat());
    fm.material.side = THREE.DoubleSide;
    fm.renderOrder = 3;
    group.add(fm);
    // hơi nước ở chân thác
    mists.push(mistPuffs(group, new THREE.Vector3(spring.x + ux * (0.15 - 0.55), base, spring.z + uz * (0.15 - 0.55)), 16, 0.9, 1.1));
  }

  /* --- cầu ván nhỏ chỗ đường mòn cắt ngang suối --- */
  const timberMat = matte(pbrMat('raw_plank_wall', texSize, 1), {
    ...WEATHERED,
    sat: 0.3,
  });
  timberMat.color.setRGB(1.0, 0.92, 0.82);
  {
    const parts = [];
    for (const T of ROUTES) {
      if (T == R) continue;
      let best = [1e9];
      for (const p of T.pts)
        for (let i = 0; i < R.pts.length; i += 2) {
          const q = R.pts[i],
            d = Math.hypot(p.x - q.x, p.z - q.z);
          if (d < best[0]) best = [d, p, q, i];
        }
      if (best[0] > 1.5) continue;
      const [, p, , qi] = best,
        yaw = Math.atan2(p.tx, p.tz),
        L = 4.2;
      // mặt cầu dốc theo hai bờ: mỗi đầu ván sát mặt đất bờ bên đó (không bậc hẫng), giữa cầu đủ cao trên mặt nước
      const gAt = (z, x = 0) => hAt(p.x + p.tx * z + p.tz * x, p.z + p.tz * z - p.tx * x);
      let yP = gAt(2.0) + 0.07,
        yN = gAt(-2.0) + 0.07;
      const lift = Math.max(0, WS[qi] + 0.47 - (yP + yN) / 2);
      yP += lift;
      yN += lift;
      const y = (yP + yN) / 2,
        gr = (yP - yN) / 4.0,
        yz = (z) => y + gr * z,
        tilt = -Math.atan(gr);
      const KB = rngKit(mulberry32(qi)),
        n = parts.length;
      for (let k = -5; k <= 5; k++) {
        const b = timberBox(1.3, 0.07, 0.3, KB);
        b.rotateY(KB.r(-0.04, 0.04));
        b.rotateX(tilt);
        b.translate(0, gr * k * 0.36 - 0.035 + KB.r(-0.015, 0.015), k * 0.36);
        parts.push(b);
      }
      for (const sd of [-0.5, 0.5]) {
        const b = timberBox(0.14, 0.16, L / Math.cos(tilt), KB);
        b.rotateX(tilt);
        b.translate(sd, -0.15, 0);
        parts.push(b);
      }
      // gối đầu cầu: xà ngang gỗ nằm trên bờ ngay dưới dầm dọc, chân xà vùi vào đất; hai cọc nhỏ chốt hai đầu xà
      for (const e of [-1, 1]) {
        const z = e * 1.85,
          top = yz(z) - 0.23;
        let low = Infinity;
        for (const x of [-0.75, 0, 0.75]) low = Math.min(low, gAt(z, x));
        const bot = Math.min(low - 0.25, top - 0.25),
          sill = timberBox(1.55, top - bot, 0.22, KB);
        sill.translate(0, (top + bot) / 2 - y, z);
        parts.push(sill);
        for (const x of [-0.86, 0.86]) {
          const st = timberBox(0.1, top + 0.12 - (bot - 0.1), 0.1, KB);
          st.translate(x, (top + 0.12 + bot - 0.1) / 2 - y, z + e * 0.04);
          parts.push(st);
        }
      }
      for (let i = n; i < parts.length; i++) parts[i].rotateY(yaw).translate(p.x, y, p.z);
      decks.push({
        x: p.x,
        z: p.z,
        c: Math.sin(yaw),
        s: Math.cos(yaw),
        hl: L / 2,
        hw: 0.68,
        y,
        rot: yaw,
        yf: (a) => yz(Math.max(-2.0, Math.min(2.0, a))),
        surf: 'wood',
      });
    }
    if (parts.length) {
      const m = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), timberMat);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
  }

  const mill = addMill(group, {
    texSize,
    timberMat,
    stoneMat,
    K,
    circles,
    segs,
    decks,
  });

  // bụi nước quanh guồng
  mists.push(mistPuffs(group, new THREE.Vector3(MILL.wheel.x, waterY(S_MILL) + 0.1, MILL.wheel.z), 12, 1.4, 1.3));
  let lastT = null;
  const update = (t) => {
    const dt = lastT == null ? 0 : Math.min(0.1, t - lastT);
    lastT = t;
    mill.update(t);
    for (const m of mists) m(dt);
  };
  scene.add(group);
  addGrime(group);
  skirtRect('mill', MILL.x, MILL.z, MILL.w / 2 + 0.15, MILL.l / 2 + 0.15);
  /** Điểm suối gần máy quay nhất (để đặt nguồn âm), khoảng cách */
  const near = new THREE.Vector3();
  function nearest(p) {
    let bd = 1e9,
      bi = 0;
    for (let i = 0; i < R.pts.length; i += 4) {
      const q = R.pts[i],
        d = (q.x - p.x) ** 2 + (q.z - p.z) ** 2;
      if (d < bd) ((bd = d), (bi = i));
    }
    const q = R.pts[bi];
    return {
      pos: near.set(q.x, WS[bi], q.z),
      d: Math.sqrt(bd + (p.y - WS[bi]) ** 2),
      slope: bi < 40 ? 1 : 0.4,
    };
  }
  return {
    group,
    colliders: { circles, segs, decks },
    update,
    nearest,
    spring: new THREE.Vector3(spring.x, WS[0] + 0.8, spring.z),
    wheel: new THREE.Vector3(MILL.wheel.x, MILL.wheel.y, MILL.wheel.z),
    get wheelAngle() {
      return mill.angle;
    },
  };
}

/* ---- Nhà guồng nước ---- */
function addMill(group, { texSize, timberMat, stoneMat, K, circles, segs, decks }) {
  const M = MILL,
    { x0, x1, z0, z1, FY, WH, T, gmin, dX, pit: P, win: WN } = M,
    stone = [],
    wood = [],
    roofG = [];
  // nền + tường đá (tường dày 0.4), cửa ở mặt +z, cửa sổ ở mặt +x và -x; mặt nền thấp hơn sàn ván 5cm (sàn: mill.js)
  const box = (w, h, d, x, y, z, arr = stone) => {
    const b = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    arr.push(b.toNonIndexed());
  };
  // khối nền chừa hố bánh răng (sát tường -x, trục guồng xuyên tường vào dưới sàn)
  const bx0 = x0 - 0.15,
    bx1 = x1 + 0.15,
    bz0 = z0 - 0.15,
    bz1 = z1 + 0.15,
    fT = FY - 0.05,
    slab = (ax, az, cx, cz, y0, y1) => box(cx - ax, y1 - y0, cz - az, (ax + cx) / 2, (y0 + y1) / 2, (az + cz) / 2);
  slab(bx0, bz0, bx1, bz1, gmin - 0.4, P.y);
  slab(bx0, bz0, bx1, P.z0, P.y, fT);
  slab(bx0, P.z1, bx1, bz1, P.y, fT);
  slab(bx0, P.z0, P.x0, P.z1, P.y, fT);
  slab(P.x1, P.z0, bx1, P.z1, P.y, fT);
  const yW = FY + WH / 2;
  // tường -x (về phía suối) có cửa sổ nhìn ra guồng
  {
    const wz0 = WN.z - WN.w / 2,
      wz1 = WN.z + WN.w / 2;
    box(T, WH, wz0 - z0, x0 + T / 2, yW, (z0 + wz0) / 2);
    box(T, WH, z1 - wz1, x0 + T / 2, yW, (wz1 + z1) / 2);
    box(T, WN.y0, WN.w, x0 + T / 2, FY + WN.y0 / 2, WN.z);
    box(T, WH - WN.y1, WN.w, x0 + T / 2, FY + (WH + WN.y1) / 2, WN.z);
  }
  // tường +x có cửa sổ ở giữa
  box(T, WH, (M.l - 1) / 2, x1 - T / 2, yW, z0 + (M.l - 1) / 4);
  box(T, WH, (M.l - 1) / 2, x1 - T / 2, yW, z1 - (M.l - 1) / 4);
  box(T, 0.9, 1, x1 - T / 2, FY + 0.45, M.z);
  box(T, WH - 1.9, 1, x1 - T / 2, FY + 1.9 + (WH - 1.9) / 2, M.z);
  // tường -z
  box(M.w - 2 * T, WH, T, M.x, yW, z0 + T / 2);
  // tường +z có cửa (rộng 1, cao 1.9) lệch về +x
  box(dX - 0.5 - (x0 + T), WH, T, (x0 + T + dX - 0.5) / 2, yW, z1 - T / 2);
  box(x1 - T - (dX + 0.5), WH, T, (dX + 0.5 + x1 - T) / 2, yW, z1 - T / 2);
  box(1, WH - 1.95, T, dX, FY + 1.95 + (WH - 1.95) / 2, z1 - T / 2);
  // ống khói đá ở góc
  box(0.7, WH + 2.3, 0.7, x1 - 0.55, FY + (WH + 2.3) / 2, z0 + 0.75);
  // bậc đá trước cửa
  box(1.3, FY - hAt(dX, z1 + 0.5) + 0.1, 0.6, dX, (FY + hAt(dX, z1 + 0.5) - 0.1) / 2 - 0.03, z1 + 0.42);
  const sm = new THREE.Mesh(mergeGeometries(stone), stoneMat);
  sm.castShadow = sm.receiveShadow = true;
  group.add(sm);

  // khung gỗ: dầm đỉnh tường, lanh tô cửa / cửa sổ, cánh cửa ván, khung cửa sổ
  const tb = (w, h, d, x, y, z) => {
    const b = timberBox(w, h, d, K);
    b.translate(x, y, z);
    wood.push(b);
  };
  tb(M.w + 0.2, 0.2, 0.25, M.x, FY + WH + 0.1, z0 + 0.12);
  tb(M.w + 0.2, 0.2, 0.25, M.x, FY + WH + 0.1, z1 - 0.12);
  tb(0.25, 0.2, M.l + 0.2, x0 + 0.12, FY + WH + 0.1, M.z);
  tb(0.25, 0.2, M.l + 0.2, x1 - 0.12, FY + WH + 0.1, M.z);
  tb(1.3, 0.16, 0.5, dX, FY + 1.98, z1 - T / 2);
  tb(0.5, 0.14, 1.3, x1 - T / 2, FY + 1.97, M.z);
  // cửa ván mở toang ra ngoài: bản lề ở mép +x, cánh quay ~100° áp về phía tường +x
  {
    const KD = rngKit(mulberry32(515)),
      a = 1.75, // góc quay quanh trục đứng tại bản lề (mặt ngoài tường)
      hx = dX + 0.5,
      hz = z1 + 0.03,
      leaf = [];
    for (let i = 0; i < 5; i++) leaf.push(timberBox(0.19, 1.88, 0.05, KD).translate(-0.9 + i * 0.2, 0.95, 0));
    leaf.push(timberBox(0.95, 0.12, 0.05, KD).translate(-0.5, 0.45, 0.05), timberBox(0.95, 0.12, 0.05, KD).translate(-0.5, 1.45, 0.05));
    for (const g of leaf) wood.push(g.rotateY(a).translate(hx, FY, hz));
    // va chạm cánh cửa (bên ngoài): điểm đầu cánh = xoay (-0.98, 0) quanh bản lề
    segs.push({ ax: hx, az: hz, bx: hx - 0.98 * Math.cos(a), bz: hz + 0.98 * Math.sin(a), r: 0.06, top: FY + 1.9 });
  }
  // khung cửa sổ tường -x (nhìn ra guồng)
  tb(0.5, 0.14, WN.w + 0.3, x0 + T / 2, FY + WN.y1 + 0.07, WN.z);
  tb(0.5, 0.06, WN.w, x0 + T / 2, FY + WN.y0 + 0.03, WN.z);
  tb(0.08, WN.y1 - WN.y0, 0.06, x0 + 0.05, FY + (WN.y0 + WN.y1) / 2, WN.z);
  // khung + chấn song cửa sổ
  tb(0.1, 1, 0.1, x1 - 0.05, FY + 1.4, M.z - 0.45);
  tb(0.1, 1, 0.1, x1 - 0.05, FY + 1.4, M.z + 0.45);
  tb(0.1, 0.08, 1, x1 - 0.05, FY + 1.4, M.z);
  tb(0.06, 1, 0.06, x1 - 0.05, FY + 1.4, M.z);

  // mái hai dốc, nóc dọc theo z, đầu hồi gỗ ván; mái đá phiến / ván lợp (Roof Slates 02, CC0)
  const RH = 1.7,
    ov = 0.45,
    hw = M.w / 2 + ov,
    yE = FY + WH + 0.2,
    slopeL = Math.hypot(hw, RH);
  for (const sd of [-1, 1]) {
    const g = new THREE.BoxGeometry(slopeL + 0.05, 0.12, M.l + ov * 2);
    g.translate(0, 0, 0);
    g.rotateZ(sd * Math.atan2(RH, hw));
    g.translate(M.x - sd * (hw / 2) * 1, yE + RH / 2 - 0.05, M.z);
    roofG.push(boxUV(g, 1.6));
  }
  const roofMat = matte(pbrMat('roof_slates_02', 512, 1), {
    sat: 0.5,
    k: 0.85,
    moss: 0.35,
    rough: 0.85,
    env: 0.3,
  });
  const rm = new THREE.Mesh(mergeGeometries(roofG), roofMat);
  rm.castShadow = rm.receiveShadow = true;
  group.add(rm);
  // đầu hồi: tam giác ván gỗ
  for (const zz of [z0 + 0.15, z1 - 0.15]) {
    const sh = new THREE.Shape();
    sh.moveTo(-M.w / 2, 0);
    sh.lineTo(M.w / 2, 0);
    sh.lineTo(0, RH - 0.1);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, {
      depth: 0.08,
      bevelEnabled: false,
    });
    g.translate(M.x, yE, zz - 0.04);
    wood.push(boxUV(g, 1.87));
  }
  tb(0.2, 0.2, M.l + ov * 2 + 0.1, M.x, yE + RH, M.z);
  const wm = new THREE.Mesh(mergeGeometries(wood.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => (g.attributes.uv ? g : boxUV(g, 1.87)))), timberMat);
  wm.castShadow = wm.receiveShadow = true;
  group.add(wm);

  // va chạm: 4 tường (cửa mở được đi vào), sàn trong nhà
  const top = FY + WH;
  segs.push({ ax: x0, az: z0, bx: x1, bz: z0, r: 0.2, top }, { ax: x0, az: z0, bx: x0, bz: z1, r: 0.2, top }, { ax: x1, az: z0, bx: x1, bz: z1, r: 0.2, top });
  segs.push({ ax: x0, az: z1, bx: dX - 0.5, bz: z1, r: 0.2, top }, { ax: dX + 0.5, az: z1, bx: x1, bz: z1, r: 0.2, top });
  // ống khói đá chiếm góc trong (+x, -z)
  segs.push({ ax: x1 - 0.55, az: z0 + 0.4, bx: x1 - 0.55, bz: z0 + 0.75, r: 0.35, top: top + 3 });
  decks.push({
    x0: x0 + 0.2,
    x1: x1 - 0.2,
    z0: z0 + 0.2,
    z1: z1 + 0.1,
    y: FY,
    surf: 'wood',
  });
  decks.push({
    x0: dX - 0.65,
    x1: dX + 0.65,
    z0: z1,
    z1: z1 + 0.75,
    y: (FY + hAt(dX, z1 + 0.5)) / 2,
    surf: 'stone',
  });

  /* --- guồng nước: 2 vành, 8 nan hoa mỗi bên, 12 cánh gạt, trục sắt vào tường nhà, giá đỡ bờ tây --- */
  const W = M.wheel,
    wheel = new THREE.Group(),
    wp = [];
  wheel.position.set(W.x, W.y, W.z);
  const KW = rngKit(mulberry32(77));
  for (const sd of [-1, 1]) {
    // vành: 16 đoạn gỗ tiếp tuyến với vòng tròn (mặt phẳng yz)
    for (let i = 0; i < 16; i++) {
      const am = ((i + 0.5) / 16) * Math.PI * 2,
        L = 2 * W.r * Math.sin(Math.PI / 16) + 0.06,
        rr = (W.r - 0.08) * Math.cos(Math.PI / 16),
        b = timberBox(0.1, 0.16, L, KW);
      b.rotateX(-(am + Math.PI / 2)).translate((sd * W.w) / 2, Math.sin(am) * rr, Math.cos(am) * rr);
      wp.push(b);
    }
    // nan hoa
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + (sd > 0 ? 0 : Math.PI / 8),
        Lr = W.r - 0.12,
        b = timberBox(0.08, 0.09, Lr, KW);
      b.translate(0, 0, Lr / 2)
        .rotateX(-a)
        .translate((sd * W.w) / 2, 0, 0);
      wp.push(b);
    }
  }
  // cánh gạt
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2,
      b = timberBox(W.w + 0.1, 0.42, 0.05, KW);
    b.translate(0, W.r - 0.2, 0).rotateX(a);
    wp.push(b);
  }
  // moay-ơ
  wp.push(boxUV(new THREE.CylinderGeometry(0.2, 0.2, W.w + 0.15, 10).rotateZ(Math.PI / 2), 1.87));
  const wheelMat = timberMat.clone();
  wheelMat.color.setRGB(0.62, 0.55, 0.48); // gỗ ướt sẫm màu
  const wm2 = new THREE.Mesh(mergeGeometries(wp.map((g) => (g.index ? g.toNonIndexed() : g))), wheelMat);
  wm2.castShadow = wm2.receiveShadow = true;
  wheel.add(wm2);
  group.add(wheel);
  moving(wheel);
  // trục sắt + giá đỡ
  const metal = matte(pbrMat('rusty_metal_02', 512, 1), {
    sat: 0.35,
    k: 0.5,
    rough: 0.6,
    env: 0.4,
  });
  // trục xuyên tường -x vào hố bánh răng dưới sàn (bánh răng lớn: mill.js)
  const axEnd = P.x0 + 0.55,
    axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, axEnd - (W.x - 1.4), 8).rotateZ(Math.PI / 2), metal);
  axle.position.set((axEnd + W.x - 1.4) / 2, W.y, W.z);
  axle.castShadow = true;
  group.add(axle);
  {
    const fr = [],
      bx = W.x - 1.2,
      gy = hAt(bx, W.z);
    for (const sd of [-1, 1]) {
      const h = W.y - gy + 0.15,
        b = timberBox(0.16, h * 1.08, 0.16, KW);
      b.rotateX(sd * 0.3).translate(bx, gy + h / 2, W.z + sd * h * 0.15);
      fr.push(b);
    }
    fr.push(timberBox(0.18, 0.16, 0.5, KW).translate(bx, W.y - 0.1, W.z));
    // máng gỗ trên guồng? không — guồng đáy (nước chảy qua dưới đẩy cánh gạt)
    const m = new THREE.Mesh(mergeGeometries(fr.map((g) => (g.index ? g.toNonIndexed() : g))), timberMat);
    m.castShadow = true;
    group.add(m);
    circles.push({ x: bx, z: W.z, r: 0.35 });
  }
  circles.push({ x: W.x, z: W.z, r: Math.max(0.5, W.w / 2 + 0.1) }, { x: W.x, z: W.z + W.r * 0.8, r: 0.45 }, { x: W.x, z: W.z - W.r * 0.8, r: 0.45 });

  /* --- nước bắn ở chỗ cánh gạt chạm mặt nước: hạt điểm bay lên rồi rơi --- */
  const NP = 90,
    pg = new THREE.BufferGeometry(),
    pp = new Float32Array(NP * 3),
    life = [];
  for (let i = 0; i < NP; i++)
    life.push({
      t: Math.random(),
      v: new THREE.Vector3(),
      o: new THREE.Vector3(),
    });
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const pts = new THREE.Points(
    pg,
    new THREE.PointsMaterial({
      color: 0xdfe8ea,
      size: 0.06,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  );
  pts.frustumCulled = false;
  group.add(pts);
  const wy = waterY(S_MILL),
    // chiều dòng chảy dọc trục z tại guồng: đáy guồng (cánh gạt chìm) phải đi cùng chiều nước
    fz = Math.sign(at(S_MILL).tz) || -1;

  let angle = 0,
    last = null;
  function update(t) {
    const dt = last == null ? 0 : Math.min(0.1, t - last);
    last = t;
    angle += dt * 0.55; // ~5 vòng/phút
    // quay quanh +x một góc θ: điểm đáy (0,-r,0) đi theo -z khi θ tăng -> θ = -fz·angle cho đáy đi xuôi dòng
    wheel.rotation.x = -fz * angle;
    for (let i = 0; i < NP; i++) {
      const L = life[i];
      L.t += dt * 1.4;
      if (L.t > 1) {
        L.t -= 1;
        const side = (Math.random() - 0.5) * W.w,
          zz = W.z - fz * (Math.random() - 0.3) * 0.9; // cánh gạt đập nước phía thượng nguồn
        L.o.set(W.x + side, wy + 0.05, zz);
        L.v.set((Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 1.2, fz * (0.4 + Math.random() * 0.9)); // bắn xuôi dòng
      }
      const tt = L.t * 0.7;
      pp[i * 3] = L.o.x + L.v.x * tt;
      pp[i * 3 + 1] = Math.max(wy, L.o.y + L.v.y * tt - 4.9 * tt * tt);
      pp[i * 3 + 2] = L.o.z + L.v.z * tt;
    }
    pg.attributes.position.needsUpdate = true;
  }
  return {
    update,
    get angle() {
      return angle;
    },
  };
}
