/* Đèn đường cầu đá vòm: cột gang sơn xanh rêu (Green Metal Rust) đứng trên lan can, cần cong vươn ra lòng đường,
 * chụp đèn kính lấy từ model Street Lamp 01 (Poly Haven). Ban đêm:
 * - bóng + kính đèn phát sáng (emissive > ngưỡng bloom), quầng sáng mềm quanh bóng (billboard cộng sáng, nhìn xa vẫn thấy,
 *   mặt nước phản chiếu theo gương của Water);
 * - ánh sáng hắt xuống: mỗi đèn là một nguồn điểm tính trong shader (BRDF vật lý của three, suy giảm 1/d² có cắt mềm)
 *   cho mọi vật liệu của cầu (đường nhựa, vỉa hè, gờ vỉa, lan can, cột đèn) -> vũng sáng tròn, tâm ngay dưới đèn,
 *   mép mờ dần, không thêm đèn thật vào cảnh (không biên dịch lại toàn bộ shader, giá cố định ~22 vòng lặp / điểm ảnh cầu);
 * - hoàng hôn: từng đèn bật dần lệch nhau theo độ tối (nightK). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadModels, matte, pbrMat } from './props.js';
import { hAt } from './terrain.js';

const LANT_CUT = 2.84, // model: phần chụp đèn (khung + kính + bóng) nằm trên mốc này
  LANT_S = 1.15, // phóng chụp đèn cho cân với cột cao
  ARM_X = 1.6, // cần vươn ra phía lòng đường (m, tính từ tâm cột)
  SOCK_Y = 3.62, // đỉnh cần (đáy chụp đèn) so với đỉnh lan can
  BULB_Y = SOCK_Y + (3.27 - LANT_CUT) * LANT_S, // tâm bóng đèn so với đỉnh lan can
  RAIL = 1.18, // đỉnh lan can so với mặt đường
  CUT = 13; // bán kính tắt ánh sáng (m)
export const LAMP_H = RAIL + BULB_Y; // bóng đèn cao hơn mặt đường
const INT = 1000; // cường độ (cd, theo phơi sáng ban đêm của cảnh)

/* uniform cho vật liệu nhận ánh đèn (mỗi lần dựng cầu một bộ riêng): xyz vị trí bóng (thế giới), w độ sáng (0 = tắt) */
const newU = (n) => ({ uBL: { value: Array.from({ length: n }, () => new THREE.Vector4()) }, uBC: { value: new THREE.Color(1, 0.71, 0.42) } });

/** Nối thêm ánh đèn cầu vào vật liệu MeshStandard (giữ onBeforeCompile cũ) */
export function lampLit(mat, U, minD = 0.3) {
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    const NL = U.uBL.value.length;
    if (!NL) return;
    sh.uniforms.uBL = U.uBL;
    sh.uniforms.uBC = U.uBC;
    sh.vertexShader =
      'varying vec3 vBLW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 bw=vec4(transformed,1.);
#ifdef USE_INSTANCING
bw=instanceMatrix*bw;
#endif
vBLW=(modelMatrix*bw).xyz;}`,
      );
    sh.fragmentShader =
      `varying vec3 vBLW;uniform vec4 uBL[${NL}];uniform vec3 uBC;\n` +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `{for(int i=0;i<${NL};i++){vec4 L=uBL[i];if(L.w<.001)continue;
vec3 d=L.xyz-vBLW;float l2=dot(d,d);
// dưới mặt cầu (lòng vòm, trụ, mặt biển) bị mặt cầu che
if(l2>${(CUT * CUT).toFixed(1)}||vBLW.y<L.y-${(LAMP_H + 0.45).toFixed(2)})continue;
float dl=max(sqrt(l2),${minD.toFixed(2)});
IncidentLight il;il.direction=normalize((viewMatrix*vec4(d,0.)).xyz);il.visible=true;
// mái chụp đèn chắn ánh sáng hắt lên trên
float dn=d.y/dl,up=1.-smoothstep(-.35,.1,dn);
// chụp kính + phản quang mái: rọi xuống mạnh hơn sang ngang
il.color=uBC*L.w*getDistanceAttenuation(dl,${CUT.toFixed(1)},2.)*(1.-.85*up)*mix(.3,1.,smoothstep(.35,.92,dn));
RE_Direct(il,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}}
#include <lights_fragment_end>`,
      );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'blamp' + minD;
  mat.needsUpdate = true;
  return mat;
}

/* ---- hình học cột (hệ cục bộ: gốc = tâm cột trên đỉnh lan can, +x = hướng ra lòng đường, y lên) ---- */
function lathe(pts, seg = 14) {
  const g = new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    seg,
  );
  // UV theo mét: u quanh chu vi, v theo chiều cao
  const p = g.attributes.position,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, uv.getX(i) * 0.6, p.getY(i));
  return g.toNonIndexed();
}
function tube(points, r, seg = 24) {
  const c = new THREE.CatmullRomCurve3(points.map(([x, y, z = 0]) => new THREE.Vector3(x, y, z)));
  const g = new THREE.TubeGeometry(c, seg, r, 7, false),
    len = c.getLength(),
    uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len, uv.getY(i) * 0.3);
  return g.toNonIndexed();
}
function postGeo() {
  const parts = [];
  // chân đế loe có gờ, thân côn, vòng cổ, núm đỉnh
  parts.push(
    lathe([
      [0.001, 0],
      [0.2, 0],
      [0.2, 0.07],
      [0.17, 0.1],
      [0.17, 0.16],
      [0.145, 0.2],
      [0.13, 0.32],
      [0.115, 0.62],
      [0.1, 0.86],
      [0.125, 0.9],
      [0.125, 0.96],
      [0.085, 1.0],
      [0.075, 1.08],
      [0.07, 2.2],
      [0.062, 3.3],
      [0.085, 3.33],
      [0.085, 3.4],
      [0.06, 3.43],
      [0.058, 3.66],
      [0.078, 3.7],
      [0.078, 3.76],
      [0.045, 3.8],
      [0.05, 3.86],
      [0.068, 3.92],
      [0.05, 3.99],
      [0.02, 4.06],
      [0.006, 4.14],
      [0.001, 4.15],
    ]),
  );
  // cần chính: cong lên nhẹ, đầu cần quặp lên làm đế chụp đèn
  parts.push(
    tube(
      [
        [0, 3.5],
        [0.45, 3.53],
        [0.95, 3.52],
        [1.35, 3.47],
        [ARM_X - 0.04, 3.44],
        [ARM_X, 3.5],
      ],
      0.038,
    ),
  );
  // ống đế chụp đèn
  {
    const g = lathe([
      [0.001, -0.06],
      [0.045, -0.04],
      [0.05, 0.02],
      [0.04, 0.06],
      [0.055, SOCK_Y - 3.48],
      [0.075, SOCK_Y - 3.46],
      [0.001, SOCK_Y - 3.46],
    ]);
    g.translate(ARM_X, 3.48, 0);
    parts.push(g);
  }
  // giằng cuộn hoa văn dưới cần: cong chữ S từ thân cột lên đỡ cần, cuộn xoắn ở đầu
  {
    const pts = [
      [0, 2.86],
      [0.2, 2.9],
      [0.42, 3.04],
      [0.6, 3.24],
      [0.72, 3.4],
      [0.9, 3.49],
    ];
    parts.push(tube(pts, 0.022, 16));
    // cuộn xoắn ốc nhỏ ở giữa giằng
    const sp = [];
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI * 1.75,
        r = 0.12 * (1 - (i / 26) * 0.7);
      sp.push([0.34 + Math.sin(a) * r, 3.12 - Math.cos(a) * r]);
    }
    parts.push(tube(sp, 0.016, 22));
  }
  return mergeGeometries(parts);
}

/** Tách phần chụp đèn (tam giác nằm hẳn trên mốc LANT_CUT) của model, đặt vào đầu cần */
function lanternGeo(geo, all = false) {
  const src = geo.index ? geo.toNonIndexed() : geo.clone(),
    p = src.attributes.position,
    keep = [];
  for (let t = 0; t < p.count; t += 3)
    if (all || Math.min(p.getY(t), p.getY(t + 1), p.getY(t + 2)) >= LANT_CUT) keep.push(t);
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const a = src.attributes[k];
    if (!a) continue;
    const f = new Float32Array(keep.length * 3 * a.itemSize);
    keep.forEach((t, j) => {
      for (let v = 0; v < 3; v++) for (let c = 0; c < a.itemSize; c++) f[(j * 3 + v) * a.itemSize + c] = a.array[(t + v) * a.itemSize + c];
    });
    out.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  out.translate(0, -LANT_CUT, 0);
  out.scale(LANT_S, LANT_S, LANT_S);
  out.rotateY(Math.PI / 4);
  out.translate(ARM_X, SOCK_Y, 0);
  return out;
}

/** Quầng sáng quanh bóng: billboard cộng sáng, kích thước tối thiểu theo điểm ảnh để nhìn xa vẫn thấy */
function haloMat(NL, on) {
  return new THREE.ShaderMaterial({
    uniforms: { uOn: on, uCol: { value: new THREE.Color(1, 0.74, 0.46) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    vertexShader: `uniform float uOn[${NL}];varying vec2 vQ;varying float vK,vC;
void main(){vec4 c=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);float dist=-c.z;
float sz=max(1.3,dist*.028);c.xy+=position.xy*sz;vQ=position.xy;
// lõi sáng: cỡ bóng đèn khi gần, tối thiểu ~2-3 điểm ảnh khi xa
vC=max(.2/sz,.11);
vK=uOn[gl_InstanceID]*exp(-dist/1600.);gl_Position=projectionMatrix*c;}`,
    fragmentShader: `uniform vec3 uCol;varying vec2 vQ;varying float vK,vC;
void main(){float r=length(vQ);if(r>1.)discard;
float q=r/vC,a=exp(-q*q*2.)*2.+exp(-r*4.)*.5*(1.-r);
gl_FragColor=vec4(uCol*a*vK,1.);}`,
  });
}


/** Vệt phản chiếu dãy đèn trên mặt biển: dải sáng kéo dài từ chân đèn về phía người nhìn, vỡ thành gợn lăn tăn
 * (như ảnh chụp đêm thật; gương của Water chỉ cho chấm nhỏ vì sóng làm nhiễu) */
function streakMat(NL, on, uT) {
  return new THREE.ShaderMaterial({
    uniforms: { uOn: on, uT, uCol: { value: new THREE.Color(1, 0.66, 0.36) } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uOn[${NL}];varying vec2 vQ;varying float vK,vS;
void main(){vec3 L=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
vec2 tc=cameraPosition.xz-L.xz;float D=max(length(tc),.01);vec2 dir=tc/D,per=vec2(-dir.y,dir.x);
float h=max(cameraPosition.y,.4),mD=D*L.y/(L.y+h),len=clamp(D*.5,6.,140.),w=clamp(.35+D*.005,.35,2.4);
vec2 p=L.xz+dir*(mD+position.y*len)+per*position.x*w;
vQ=position.xy;vS=dot(p,dir);vK=uOn[gl_InstanceID]*exp(-D/1100.);
gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.06,p.y,1.);}`,
    fragmentShader: `uniform vec3 uCol;uniform float uT;varying vec2 vQ;varying float vK,vS;
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
void main(){float u=vQ.x,v=vQ.y,s=vS;
// sóng làm vệt lắc ngang, càng xa chân cầu càng lắc mạnh
float uu=u+(sin(s*.8+uT*1.1)*.3+sin(s*2.3-uT*1.6)*.15)*(.3+1.4*(v+.5));
float a=exp(-uu*uu*6.)*smoothstep(-.5,-.3,v)*(1.-smoothstep(-.2,.5,v));
// gợn sáng vỡ vụn: nhiễu kéo dài theo bề ngang (đỉnh sóng), trôi chậm
float n=vn(vec2(s*2.6+uT*.5,uu*1.6-uT*.25))*.65+vn(vec2(s*7.1-uT*.9,uu*4.))*.35;
float sh=smoothstep(.42,.8,n);
gl_FragColor=vec4(uCol*a*sh*vK*1.8,1.);}`,
  });
}

/**
 * Dựng đèn dọc cầu. B: hình học cầu (BIG: A, ux, uz, deckY, lamps[{s, sd}], HW).
 * mats: vật liệu cầu cần nhận ánh đèn. Trả về { group, setNight(k) }.
 */
export function addBridgeLamps(parent, B, { level = 'mid', mats = [] } = {}) {
  const group = new THREE.Group(),
    ts = level == 'low' ? 512 : 1024,
    NL = B.lamps.length,
    ON = { value: new Array(NL).fill(0) };
  const U = newU(NL);
  group.userData.lampU = U;
  for (const m of mats) lampLit(m, U);

  // ma trận đặt từng cột: gốc trên đỉnh lan can, +x cục bộ hướng vào lòng đường
  const nx = B.uz,
    nz = -B.ux, // pháp tuyến ngang bên phải (A→B), như B.lamps
    mtx = [];
  B.lamps.forEach((L, i) => {
    const o = L.sd * (B.HW + 0.25),
      x = B.A.x + B.ux * L.s + nx * o,
      z = B.A.z + B.uz * L.s + nz * o,
      y = B.deckY(L.s) + RAIL,
      dx = -L.sd * nx,
      dz = -L.sd * nz;
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition(x, y, z);
    mtx.push(m);
    // tâm bóng đèn (thế giới)
    const b = new THREE.Vector3(ARM_X, BULB_Y, 0).applyMatrix4(m);
    U.uBL.value[i].set(b.x, b.y, b.z, 0);
    L.bulb = b;
    // ngưỡng bật lệch nhau (giả ngẫu nhiên cố định) -> đèn sáng dần từng chiếc khi trời tối
    L.on0 = 0.06 + 0.3 * ((Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1 + 1) % 1;
  });
  const inst = (geo, mat, shadow = true) => {
    const m = new THREE.InstancedMesh(geo, mat, NL);
    mtx.forEach((t, i) => m.setMatrixAt(i, t));
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    group.add(m);
    return m;
  };

  // cột + cần: gang sơn xanh rêu sẫm, nhám vừa (sơn bóng mờ), có vệt gỉ của texture
  const ironM = lampLit(matte(pbrMat('green_metal_rust', ts, 1), { sat: 0.7, k: 0.5, rough: 0.5, env: 0.7 }), U, 2.2);
  inst(postGeo(), ironM);

  // chụp đèn từ model CC0 (khi nạp xong)
  const lantern = { glassM: null, bulbM: null };
  loadModels(['street_lamp_01'])
    .then(({ street_lamp_01: M }) => {
      const [frame, glass, bulb] = M.parts;
      // khung chụp: kim loại sơn đen (bỏ metalness = 1 khiến ban đêm đen kịt), nhận ánh bóng đèn của chính nó
      const fm = frame.mat.clone();
      fm.metalnessMap = null;
      fm.metalness = 0.25;
      fm.envMapIntensity = 0.8;
      inst(lanternGeo(frame.geo), lampLit(fm, U, 1.2));
      // kính mờ: ban đêm sáng ấm từ trong ra
      const gm = glass.mat.clone();
      gm.metalnessMap = null;
      gm.metalness = 0;
      gm.emissive.setRGB(1, 0.72, 0.42);
      gm.emissiveIntensity = 0;
      // hộp kính kín: mặt sau trước, mặt trước sau (hai nhóm vẽ, mỗi nhóm một mặt; vẽ một lượt thì các tấm chồng sai thứ tự)
      gm.side = THREE.BackSide;
      const gf = gm.clone();
      gf.side = THREE.FrontSide;
      for (const m of [gm, gf]) perLampEmissive(m, ON, NL);
      const gg = lanternGeo(glass.geo, true),
        gn = (gg.index || gg.attributes.position).count;
      gg.clearGroups();
      gg.addGroup(0, gn, 0);
      gg.addGroup(0, gn, 1);
      inst(gg, [gm, gf], false);
      const bm = new THREE.MeshStandardMaterial({ color: 0xfff1dd, emissive: 0xffc27a, emissiveIntensity: 0, roughness: 0.3 });
      perLampEmissive(bm, ON, NL);
      inst(lanternGeo(bulb.geo, true), bm, false);
      lantern.glassM = [gm, gf];
      lantern.bulbM = bm;
      apply();
    })
    .catch((e) => console.warn('[đèn cầu] không tải được chụp đèn', e));

  // quầng sáng
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), haloMat(NL, ON), NL);
  B.lamps.forEach((L, i) => halo.setMatrixAt(i, new THREE.Matrix4().makeTranslation(L.bulb.x, L.bulb.y, L.bulb.z)));
  halo.frustumCulled = false;
  halo.renderOrder = 3;
  group.add(halo);

  // vệt phản chiếu trên mặt biển (chỉ đèn đứng trên nước)
  const uT = { value: 0 },
    wet = B.lamps.map((L) => hAt(L.bulb.x, L.bulb.z) < -0.4),
    ONW = { value: new Array(NL).fill(0) };
  const streak = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 1, 1, 1), streakMat(NL, ONW, uT), NL);
  B.lamps.forEach((L, i) => streak.setMatrixAt(i, new THREE.Matrix4().makeTranslation(L.bulb.x, L.bulb.y, L.bulb.z)));
  streak.frustumCulled = false;
  streak.renderOrder = 4;
  streak.onBeforeRender = () => (uT.value = performance.now() / 1000);
  group.add(streak);

  parent.add(group);
  let night = 0;
  function apply() {
    let any = 0;
    B.lamps.forEach((L, i) => {
      // bật dần: mỗi đèn sáng lên trong khoảng nightK [on0, on0 + 0.14]
      const t = THREE.MathUtils.clamp((night - L.on0) / 0.14, 0, 1),
        k = t * t * (3 - 2 * t);
      ON.value[i] = k;
      ONW.value[i] = wet[i] ? k : 0;
      U.uBL.value[i].w = k * INT;
      any = Math.max(any, k);
    });
    halo.visible = streak.visible = any > 0.001;
    if (lantern.glassM) {
      for (const m of lantern.glassM) m.emissiveIntensity = any > 0 ? 3.2 : 0;
      lantern.bulbM.emissiveIntensity = any > 0 ? 14 : 0;
    }
  }
  return {
    group,
    setNight(k) {
      night = k;
      apply();
    },
  };
}

/** Độ phát sáng riêng từng đèn (theo gl_InstanceID) để đèn bật lệch nhau */
function perLampEmissive(mat, ON, NL) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOn = ON;
    sh.vertexShader = `uniform float uOn[${NL}];varying float vOn;\n` + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn=uOn[gl_InstanceID];');
    sh.fragmentShader = 'varying float vOn;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=vOn;');
  };
  mat.customProgramCacheKey = () => 'blampE';
}
