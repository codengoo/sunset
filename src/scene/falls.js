/* Thác Mây (hình + khoét địa hình: fallsite.js): nước hồ Núi Mây tràn qua gờ đá bờ nam, chảy ghềnh ~55 m rồi đổ xuống
 * vách đá ~31 m vào hồ nhỏ chân thác trong lòng chảo đá mở về phía nam, thành suối chảy xuống biển.
 * - màn nước: 3 lớp shader trong suốt, mẫu sọc rơi theo thời gian xuất phát (càng xuống càng nhanh, kéo dài), đỉnh trong
 *   như kính rồi sủi trắng dần, mép rách; sương bụi nước + mù dày ở chân thác; cầu vồng khi góc nắng hợp (40.5–42.3° quanh
 *   điểm đối nhật, chỉ hiện trong vùng sương)
 * - hồ chân thác: nước xanh sẫm, bọt trắng cuộn ra từ chỗ nước rơi, gợn mạnh; suối trên / suối dưới chảy, bọt ở chỗ dốc
 * - vách đá (Rock Face 03 chiếu ba mặt, sẫm + bóng ướt gần thác, rêu), gờ trên che mép địa hình; hốc sau màn nước
 * - lối bậc đá (natstone) từ cao nguyên xuống chân thác; lan can gỗ mép vách; cầu ván nhỏ nơi suối cắt đường ven biển
 * - va chạm: chặn nước sâu (> 0.5 m), vách + lòng hốc, lan can, đá tảng; sàn bậc + cầu */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { natural, trailQ } from './mtnpatch.js';
import { lakeCarve, lakeQ } from './lakesite.js';
import { ALC, FALL, FS, alcW, carveR, stepQ, stepY } from './fallsite.js';
import { natStoneMat, placeGeo, roughRock, roughSlab, stepSlabs, stoneTint } from './natstone.js';
import { WEATHERED, matte, pbrMat } from './props.js';
import { waterNormals } from './water.js';
import { NOISE_GLSL, fbm } from './util.js';
import { mulberry32, rngKit } from './rng.js';
import { addGrime } from './groundgrime.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** mặt đất cuối cùng (đã khoét hồ + thác, không hạ lớp sỏi hồ) */
const G = (x, z) => lakeCarve(x, z, natural(x, z), true, false);
const G9 = 9.81,
  WADE = 0.5;

/* ---------------- Hình học màn nước ---------------- */
const CUR = { hw0: 2.5, hw1: 3.3, v0: 1.34 };
function curtainInfo() {
  const lip = FS.upper.P[FS.upper.P.length - 1],
    H = lip.y - FALL.YP,
    T = Math.sqrt((2 * H) / G9);
  return { x: lip.x, z: lip.z, y: lip.y + 0.04, H, T, landZ: lip.z + CUR.v0 * T };
}
/** một lớp màn nước: lưới (u ngang -1..1, t thời gian rơi 0..1), off: lệch ra trước, kv: hệ số văng */
function curtainGeo(C, off, kv, NU, NV) {
  const pos = [],
    fuv = [],
    idx = [];
  for (let j = 0; j <= NV; j++) {
    const f = Math.pow(j / NV, 0.8),
      t = f * C.T;
    for (let i = 0; i <= NU; i++) {
      const u = (i / NU) * 2 - 1,
        hw = CUR.hw0 + (CUR.hw1 - CUR.hw0) * f,
        // mép màn hơi cong vào giữa ở đỉnh (theo lòng gờ), giữa văng xa hơn mép một chút
        bow = (1 - u * u) * 0.18 * f,
        z = C.z + off + (CUR.v0 * kv * t + bow) - 0.12 * u * u * (1 - f);
      pos.push(C.x + u * hw + Math.sin(u * 3.1 + f * 5) * 0.08 * f, C.y - 0.5 * G9 * t * t, z);
      fuv.push(u, f);
    }
  }
  for (let j = 0; j < NV; j++)
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i,
        b = a + NU + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('fuv', new THREE.Float32BufferAttribute(fuv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
const LIGHT_UNI = () => ({
  time: { value: 0 },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  sunCol: { value: new THREE.Color(1, 1, 1) },
  light: { value: 1 },
});
function curtainMat(T, layer) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...LIGHT_UNI(), T: { value: T }, layer: { value: layer } },
    vertexShader: `attribute vec2 fuv;varying vec2 vU;varying vec3 vW;
#include <fog_pars_vertex>
void main(){vU=fuv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform float time,T,layer,light;uniform vec3 sunDir,sunCol;varying vec2 vU;varying vec3 vW;
${NOISE_GLSL}
#include <fog_pars_fragment>
void main(){
 float t=vU.y*T,dep=time-t; // thời điểm giọt nước rời gờ: mẫu chạy theo nó -> rơi nhanh dần, kéo dài xuống dưới
 float x=vU.x*3.+layer*5.3;
 float n1=ns(vec2(x*3.1,dep*2.3+layer)),n2=ns(vec2(x*8.7,dep*5.1-layer*2.)),n3=ns(vec2(x*21.,dep*10.7));
 float st=n1*.5+n2*.32+n3*.18;
 float aer=smoothstep(.02,.42,vU.y); // đỉnh trong như kính, xuống dưới sủi trắng
 float edge=1.-smoothstep(.62+.22*n1,1.,abs(vU.x));
 float bot=1.-smoothstep(.86,1.,vU.y);
 float a=mix(.5+.3*n2,smoothstep(.36,.74,st)*.9+.06*n3,aer)*edge*bot*(layer>1.5?.7:1.);
 if(a<.01)discard;
 vec3 glass=vec3(.1,.17,.15)+vec3(.3,.34,.36)*pow(n2,3.);
 vec3 foam=vec3(.88,.92,.93)*(.8+.2*n3);
 vec3 col=mix(glass,foam,aer*(.5+.5*smoothstep(.2,.7,st)));
 float sunK=max(sunDir.y,0.);
 col*=.72+.28*smoothstep(.2,.8,st);
 vec3 lit=col*(vec3(.52,.58,.64)*light*.9+sunCol*(.25+.45*sunK));
 // nhìn từ sau màn (trong hốc): nước ngược sáng tối hơn khung cảnh bên ngoài, khe hở rõ hơn
 if(!gl_FrontFacing){lit*=.62;a=min(1.,a*1.15);}
 gl_FragColor=vec4(lit,a);
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
}

/* ---------------- Sương bụi nước (hạt) ---------------- */
function mistPoints(n, C, { big = false } = {}) {
  const R = rngKit(mulberry32(big ? 77 : 55)),
    seed = new Float32Array(n * 4),
    pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    seed.set([R.r(-1, 1), R.r(0, 6.283), R.r(0.3, 1), R.rng()], i * 4);
    pos.set([C.x, FALL.YP, C.landZ], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(C.x, FALL.YP + 6, C.landZ + 3), 30);
  const m = new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...LIGHT_UNI(), scale: { value: 600 }, op: { value: big ? 0.045 : 0.16 } },
    vertexShader: `attribute vec4 seed;uniform float time,scale;varying float vA;
#include <fog_pars_vertex>
void main(){
 ${
   big
     ? `float age=fract(time*.045*(.6+.4*seed.z)+seed.w);
 vec3 p=position+vec3(seed.x*5.,0.,-1.)+vec3(cos(seed.y)*2.,0.,abs(sin(seed.y))*3.)*(.4+age*2.5)+vec3(0.,1.+age*13.,age*9.);
 float sz=(5.+age*9.)*(.7+.6*seed.z);vA=sin(age*3.1416);`
     : `float age=fract(time*.42*(.55+.45*seed.z)+seed.w);
 vec3 dir=vec3(cos(seed.y),0.,sin(seed.y));dir.z=dir.z>0.?dir.z*1.4:dir.z*.6;
 vec3 p=position+vec3(seed.x*${CUR.hw1.toFixed(2)},0.,0.)+dir*(.3+age*4.5*seed.z)+vec3(0.,.3+age*5.5-age*age*2.,0.);
 float sz=(.8+age*3.2)*(.6+.8*seed.z);vA=sin(age*3.1416)*(1.-age*.4);`
 }
 vec4 mvPosition=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mvPosition;
 gl_PointSize=min(sz*scale/max(-mvPosition.z,.5),256.);vA*=smoothstep(1.5,sz*1.6+2.5,-mvPosition.z);
#include <fog_vertex>
}`,
    fragmentShader: `uniform float op,light;uniform vec3 sunCol,sunDir;varying float vA;
#include <fog_pars_fragment>
void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.05,d)*vA*op;if(a<.003)discard;
 vec3 col=vec3(.86,.9,.92)*(vec3(.55,.6,.66)*light+sunCol*.45*max(sunDir.y,0.));
 gl_FragColor=vec4(col,a);
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const p = new THREE.Points(g, m);
  p.frustumCulled = true;
  p.renderOrder = 6;
  return p;
}

/* ---------------- Cầu vồng: tấm luôn quay về máy quay trong vùng sương, màu theo góc tới điểm đối nhật ---------------- */
function rainbowMesh(C) {
  const m = new THREE.ShaderMaterial({
    uniforms: { sunDir: { value: new THREE.Vector3(0, 1, 0) }, k: { value: 0 } },
    vertexShader: `varying vec3 vW;varying vec2 vUv;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform vec3 sunDir;uniform float k;varying vec3 vW;varying vec2 vUv;
vec3 hue(float h){return clamp(vec3(abs(h*6.-3.)-1.,2.-abs(h*6.-2.),2.-abs(h*6.-4.)),0.,1.);}
void main(){
 vec3 dir=normalize(vW-cameraPosition);
 float ang=degrees(acos(clamp(dot(dir,-sunDir),-1.,1.)));
 float r=(ang-40.5)/1.8; // 0 tím (trong) .. 1 đỏ (ngoài)
 float band=smoothstep(-.18,.12,r)*(1.-smoothstep(.88,1.18,r));
 float r2=(53.6-ang)/3.; // cầu vồng phụ (đảo màu, mờ)
 float band2=smoothstep(-.1,.15,r2)*(1.-smoothstep(.85,1.1,r2))*.3;
 vec2 q=(vUv-.5)*vec2(1.,1.25);float m=1.-smoothstep(.18,.5,length(q));
 m*=smoothstep(0.,.3,vUv.y); // sát mặt nước mỏng hơn
 vec3 c=hue((1.-clamp(r,0.,1.))*.78)*band+hue((1.-clamp(r2,0.,1.))*.78)*band2;
 gl_FragColor=vec4(c*m*k,1.);
}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(30, 22), m);
  q.position.set(C.x, FALL.YP + 8, C.landZ + 4);
  q.renderOrder = 7;
  q.name = 'falls-rainbow';
  return q;
}

/* ---------------- Hồ chân thác ---------------- */
function poolMesh(C, normals) {
  const NR = 16,
    NS = 72,
    pos = [],
    dep = [],
    idx = [];
  for (let r = 0; r <= NR; r++) {
    const rr = (FALL.RP + 0.6) * (r / NR);
    for (let s = 0; s < (r ? NS : 1); s++) {
      const a = (s / NS) * Math.PI * 2,
        x = FALL.cx + Math.sin(a) * rr,
        z = FALL.cz - Math.cos(a) * rr;
      pos.push(x, FALL.YP, z);
      dep.push(Math.max(0, FALL.YP - G(x, z)));
    }
  }
  const at = (r, s) => (r ? 1 + (r - 1) * NS + (s % NS) : 0);
  for (let s = 0; s < NS; s++) idx.push(0, at(1, s + 1), at(1, s));
  for (let r = 1; r < NR; r++)
    for (let s = 0; s < NS; s++) {
      const a = at(r, s),
        b = at(r, s + 1),
        c = at(r + 1, s),
        d = at(r + 1, s + 1);
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(dep, 1));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      ...LIGHT_UNI(),
      tNor: { value: normals },
      land: { value: new THREE.Vector3(C.x, C.landZ, CUR.hw1) },
      sky: { value: new THREE.Color(0.55, 0.68, 0.8) },
    },
    vertexShader: `attribute float depth;varying float vD;varying vec3 vW;
#include <fog_pars_vertex>
void main(){vD=depth;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform float time,light;uniform vec3 sunDir,sunCol,land,sky;uniform sampler2D tNor;varying float vD;varying vec3 vW;
${NOISE_GLSL}
#include <fog_pars_fragment>
void main(){
 vec2 lp=vec2(clamp(vW.x,land.x-land.z,land.x+land.z),land.y);
 float dl=length(vW.xz-lp);
 vec2 dir=normalize(vW.xz-lp+vec2(0.,.001));
 float turb=1.-smoothstep(1.,7.,dl);
 vec2 uv1=vW.xz*.21-dir*time*.35,uv2=vW.xz*.37+vec2(time*.05,-time*.08);
 vec3 n1=texture2D(tNor,uv1).xzy*2.-1.,n2=texture2D(tNor,uv2).xzy*2.-1.;
 vec3 N=normalize(vec3(0.,1.,0.)+(n1+n2)*vec3(1.,0.,1.)*(.18+.5*turb));
 vec3 V=normalize(cameraPosition-vW);
 float fres=.03+.97*pow(1.-max(dot(N,V),0.),5.);
 vec3 deep=vec3(.025,.06,.05),shal=vec3(.1,.15,.11);
 float dk=smoothstep(.1,2.2,vD);
 vec3 col=mix(shal,deep,dk)*(vec3(.6,.65,.7)*light+sunCol*.5);
 col=mix(col,sky*light,fres*.75);
 vec3 H=normalize(sunDir+V);col+=sunCol*pow(max(dot(N,H),0.),180.)*1.6*step(0.,sunDir.y);
 // bọt: cuộn ra từ chỗ nước rơi, kéo vệt về cửa suối phía nam
 float fn=fb(vW.xz*1.3-dir*time*1.1)*.6+fb(vW.xz*3.1+vec2(0.,-time*.7))*.4;
 float foam=(1.-smoothstep(.4,4.6+fn*2.,dl))*smoothstep(.3,.62,fn+turb*.35);
 foam=max(foam,smoothstep(.62,.8,fn)*(1.-smoothstep(3.,9.,dl))*.8);
 foam=max(foam,smoothstep(.66,.82,fb(vW.xz*.9+vec2(0.,-time*.25)))*.35*smoothstep(${FALL.cz.toFixed(1)}-2.,${(FALL.cz + 8).toFixed(1)},vW.z));
 vec3 fc=vec3(.88,.92,.93)*(vec3(.55,.6,.66)*light+sunCol*.5*max(sunDir.y,0.));
 col=mix(col,fc,foam);
 float a=mix(mix(.55,.93,dk),1.,foam)*smoothstep(0.,.12,vD+foam);
 gl_FragColor=vec4(col,a);
#include <fog_fragment>
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 3;
  mesh.name = 'falls-pool';
  return mesh;
}

/* ---------------- Suối (dải nước chảy theo tuyến) ---------------- */
const _c = new THREE.Color(),
  _c2 = new THREE.Color();
function ribbon(P, widthAt, normals, name) {
  const pos = [],
    col = [],
    idx = [];
  for (let i = 0; i < P.length; i++) {
    const p = P[i],
      nx = -p.tz,
      nz = p.tx,
      q = P[Math.min(P.length - 1, i + 2)],
      o = P[Math.max(0, i - 2)],
      slope = Math.max(0, (o.y - q.y) / Math.max(0.3, Math.hypot(q.x - o.x, q.z - o.z))),
      w = widthAt(i, p),
      foam = ss(0.3, 0.9, slope) * (0.5 + 0.5 * fbm(p.s * 0.8, 3.3)),
      end = Math.min(1, i / 4, (P.length - 1 - i) / 3 + 0.35);
    for (const sd of [-1, -0.4, 0.4, 1]) {
      const x = p.x + nx * w * sd,
        z = p.z + nz * w * sd;
      pos.push(x, p.y + 0.03 + foam * 0.05 * (1 - Math.abs(sd)), z);
      const fk = foam * (Math.abs(sd) > 0.9 ? 0.55 : 1);
      _c.setRGB(0.06, 0.1, 0.085).lerp(_c2.setRGB(0.84, 0.88, 0.87), fk * 0.8);
      col.push(_c.r, _c.g, _c.b, (0.55 + 0.4 * fk) * end * (Math.abs(sd) > 0.9 ? 0.6 : 1));
    }
  }
  for (let i = 0; i < P.length - 1; i++)
    for (let k = 0; k < 3; k++) {
      const a = i * 4 + k;
      idx.push(a, a + 1, a + 4, a + 1, a + 5, a + 4);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  // uv theo thế giới (sóng chảy dọc dòng)
  const uv = [];
  for (let i = 0; i < P.length; i++) for (const sd of [-1, -0.4, 0.4, 1]) uv.push(sd * 0.5 + 0.5, P[i].s / 1.6);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // pháp tuyến phải hướng lên (thứ tự đỉnh tuỳ hướng dòng): đảo nếu cần
  const nrm = g.attributes.normal;
  if (nrm.getY(0) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  const nt = normals.clone();
  nt.wrapS = nt.wrapT = THREE.RepeatWrapping;
  nt.repeat.set(0.6, 1.2);
  nt.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.18, metalness: 0, normalMap: nt, normalScale: new THREE.Vector2(1, 1), depthWrite: false, envMapIntensity: 0.6 });
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  m.renderOrder = 2;
  return { mesh: m, tex: nt };
}

/* ---------------- Vách đá + gờ trên + hốc sau màn nước ---------------- */
const TH0 = -2.12,
  TH1 = 2.12;
const polar = (th, r) => [FALL.cx + Math.sin(th) * r, FALL.cz - Math.cos(th) * r];
/** độ cao mặt gờ trên vách theo hướng th (cao nhất của mặt đất thật từ mép khoét ra ngoài) */
function rimTop(th) {
  const [x0, z0] = polar(th, FALL.RW),
    rc = carveR(x0, z0);
  let top = -1e9;
  for (let r = rc - 0.2; r <= rc + 2.6; r += 0.4) {
    const [x, z] = polar(th, r);
    top = Math.max(top, G(x, z));
  }
  return { top, rc };
}
/** mặt trên gờ tại (x, z): bằng gờ, trừ lòng suối trên (khoét rãnh tới mép thác) */
function capY(x, z, top) {
  const q = FS.upper.q(x, z, 3.4);
  if (!q) return top;
  const w0 = 0.9 + 1.6 * ss(0.84, 0.98, q.t),
    bed = q.y - 0.18 - 0.28 * (1 - ss(0, w0, q.d)) + Math.max(0, q.d - w0) * 0.5;
  return Math.min(top, bed);
}
function cliffGeo(C) {
  const NC = 200,
    NF = 44,
    NT = 9,
    pos = [],
    col = [],
    rows = [];
  const top = [];
  for (let i = 0; i <= NC; i++) top.push(rimTop(TH0 + ((TH1 - TH0) * i) / NC));
  for (let i = 0; i <= NC; i++) {
    const th = TH0 + ((TH1 - TH0) * i) / NC,
      { top: Y, rc } = top[i],
      [xm, zm] = polar(th, FALL.RW),
      aw = alcW(xm, zm),
      nearF = 1 - ss(CUR.hw0 + 0.5, CUR.hw0 + 3, Math.abs(xm - C.x)) * (zm < FALL.cz ? 1 : 0) || 0,
      wall = Math.max(0, Y - FALL.YL);
    // bán kính mặt vách theo độ cao: phân tầng ngang + khối lồi lõm; gần thác chỉ lõm vào (không chắn màn nước)
    const rAt = (y) => {
      const n = (fbm(th * 7.3, y * 0.21) - 0.5) * 1.5 + (fbm(th * 19, y * 0.6 + 4) - 0.5) * 0.55 + Math.sin(y * 1.35 + fbm(th * 4, y * 0.1) * 5) * 0.16;
      const nearCur = Math.abs(xm - C.x) < CUR.hw0 + 2.2 && zm < FALL.cz;
      return FALL.RW - 0.25 + (nearCur ? Math.abs(n) * 0.6 + 0.1 : n);
    };
    const prof = [];
    const rb = FALL.RW + ALC.depth * aw - 0.15,
      yc = FALL.YL + ALC.h;
    // hốc: sàn -> tường sau -> trần
    prof.push([rb, FALL.YL - 1.2]);
    for (let k = 0; k <= 4; k++) {
      const y = FALL.YL - 0.2 + ((yc - FALL.YL + 0.2) * k) / 4,
        r = aw > 0.01 ? rb + (fbm(th * 11, y) - 0.5) * 0.35 * aw - 0.25 * aw * ss(yc - 0.8, yc, y) : rAt(y);
      prof.push([Math.max(r, rAt(y) * (1 - aw) + r * aw), y]);
    }
    prof.push([aw > 0.01 ? rAt(yc + 0.25) * (1 - aw) + (FALL.RW + 0.3) * aw : rAt(yc + 0.25), yc + 0.25]);
    // mặt vách lên tới gờ
    const yTop = Math.max(Y, yc + 0.8);
    for (let k = 1; k <= NF; k++) {
      const y = yc + 0.25 + ((yTop - yc - 0.25) * k) / NF;
      let r = rAt(y);
      // gờ thác: nhô ra nhẹ sát mép trên
      if (nearF > 0) r -= 0.35 * nearF * ss(yTop - 1.5, yTop, y);
      // mép vách vê tròn
      r += 0.35 * ss(yTop - 0.6, yTop, y);
      prof.push([r, Math.min(y, yTop - 0.02)]);
    }
    // gờ trên: phẳng theo mặt đất ra ngoài, rồi vùi xuống đất
    const rOut = rc + 2.8;
    for (let k = 1; k <= NT; k++) {
      const r = FALL.RW + 0.3 + ((rOut - FALL.RW - 0.3) * k) / NT,
        [x, z] = polar(th, r);
      let y = capY(x, z, Y + 0.12) + (fbm(x * 0.7, z * 0.7) - 0.5) * 0.25;
      if (k == NT) y = Math.min(y, G(x, z) - 0.35);
      prof.push([r, y]);
    }
    rows.push({ th, prof, wall, Y });
  }
  const NP = rows[0].prof.length,
    idx = [];
  const K = rngKit(mulberry32(31));
  rows.forEach(({ th, prof }, i) => {
    prof.forEach(([r, y], k) => {
      const [x, z] = polar(th, r);
      pos.push(x, y, z);
      // màu: xám ấm, sẫm dần xuống chân + gần thác, mặt gờ trên rêu
      const tint = stoneTint(K, 0.5, 0.62);
      const low = 1 - ss(FALL.YL, FALL.YL + 8, y);
      tint.multiplyScalar(1 - 0.25 * low);
      if (k > NP - NT - 1) tint.lerp(_c.setRGB(0.24, 0.3, 0.16), 0.5);
      col.push(tint.r, tint.g, tint.b);
    });
  });
  for (let i = 0; i < NC; i++)
    for (let k = 0; k < NP - 1; k++) {
      const a = i * NP + k,
        b = a + NP;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // pháp tuyến mặt vách phải hướng vào lòng chảo
  const n = g.attributes.normal,
    p = g.attributes.position,
    k0 = 8 + 10;
  const dx = FALL.cx - p.getX(k0),
    dz = FALL.cz - p.getZ(k0);
  if (n.getX(k0) * dx + n.getZ(k0) * dz < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return { geo: g, top };
}
/** đá ướt: sẫm + bóng gần thác và sát mặt nước */
function wetLook(mat, C) {
  const ob = mat.onBeforeCompile,
    ok = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    ob(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(
      'float roughnessFactor=max(roughness*tArmV.g,.82);',
      `float wetK=(1.-smoothstep(${(CUR.hw0 + 1).toFixed(1)},${(CUR.hw0 + 7).toFixed(1)},length(vTW.xz-vec2(${C.x.toFixed(1)},${(C.z + 1).toFixed(1)}))))*(1.-.5*smoothstep(${(FALL.YP + 4).toFixed(1)},${C.y.toFixed(1)},vTW.y));
wetK=max(wetK,(1.-smoothstep(${(FALL.YP + 0.15).toFixed(2)},${(FALL.YP + 1.6).toFixed(2)},vTW.y))*(1.-smoothstep(12.,17.,length(vTW.xz-vec2(${FALL.cx.toFixed(1)},${FALL.cz.toFixed(1)})))));
diffuseColor.rgb*=1.-.5*wetK;
float roughnessFactor=mix(max(roughness*tArmV.g,.82),.34,wetK);`,
    );
  };
  mat.customProgramCacheKey = () => ok() + 'wet';
  return mat;
}

/* ---------------- Dựng ---------------- */
export function addFalls(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group();
  group.name = 'falls';
  scene.add(group);
  const C = curtainInfo(),
    texSize = level == 'low' ? 512 : 1024,
    normals = waterNormals(256);
  FALL.landZ = C.landZ;

  // màn nước: 3 lớp (sau, giữa, trước văng xa hơn)
  const NU = level == 'low' ? 20 : 32,
    NV = level == 'low' ? 32 : 56;
  const curtains = [
    [-0.12, 0.92, 0],
    [0, 1, 1],
    [0.16, 1.1, 2],
  ].map(([off, kv, layer]) => {
    const m = new THREE.Mesh(curtainGeo(C, off, kv, NU, NV), curtainMat(C.T, layer));
    m.renderOrder = 5 + layer * 0.1;
    m.name = 'falls-curtain';
    group.add(m);
    return m;
  });
  // sương
  const mist = mistPoints(level == 'low' ? 160 : level == 'high' ? 420 : 280, C);
  const fog = mistPoints(level == 'low' ? 30 : 60, C, { big: true });
  group.add(mist, fog);
  const rainbow = rainbowMesh(C);
  group.add(rainbow);
  moving(rainbow);
  // hồ chân thác
  const pool = poolMesh(C, normals);
  group.add(pool);
  // suối trên (mở rộng dần tới gờ thác) + suối dưới
  const PU = FS.upper.P,
    PL = FS.lower.P;
  const up = ribbon(PU, (i) => 0.75 + 0.18 * fbm(i * 0.15, 1.7) + (CUR.hw0 - 0.75) * ss(PU.length - 22, PU.length - 2, i), normals, 'falls-upper');
  const lo = ribbon(PL, (i) => 0.85 + 0.25 * fbm(i * 0.13, 4.1) + 0.6 * (1 - ss(0, 14, i)), normals, 'falls-lower');
  group.add(up.mesh, lo.mesh);

  // vách đá + gờ trên + hốc
  const stoneM = wetLook(natStoneMat(texSize, { env: 0.45, moss: 0.7, nrm: 1.6, scale: 0.42 }), C);
  const cliff = cliffGeo(C);
  const cliffMesh = new THREE.Mesh(cliff.geo, stoneM);
  cliffMesh.receiveShadow = true;
  cliffMesh.castShadow = true;
  cliffMesh.name = 'falls-cliff';
  group.add(cliffMesh);

  /* đá: tảng quanh hồ chân thác, trong hồ cạnh chỗ nước rơi, ven + giữa suối, gờ đá chắn ở cửa hồ Núi Mây */
  const K = rngKit(mulberry32(4242)),
    rocks = [],
    rockC = [];
  const addRock = (x, z, r, sink = 0.35, o = {}) => {
    const g = roughRock(r, K, { moss: o.moss ?? 0.5, tint: stoneTint(K, 0.5, 0.64) });
    const y = (o.y ?? G(x, z)) - r * sink;
    rocks.push(placeGeo(g, x, y, z, K.r(0, 6.283), K.r(-0.15, 0.15), K.r(-0.15, 0.15)));
    if (r > 0.45 && !o.noC) rockC.push({ x, z, r: r * 0.85, y: y + r * 0.6 });
  };
  // bờ hồ chân thác: chừa lối lên gờ sau màn nước (bắc), cửa suối (nam), chỗ bậc đá tới (đông nam)
  for (let i = 0; i < 70; i++) {
    const a = K.r(-Math.PI, Math.PI),
      d = FALL.RP + K.r(-0.4, 2.2),
      [x, z] = polar(a, d),
      deg = (a * 180) / Math.PI;
    if (Math.abs(deg) < 32 || Math.abs(deg) > 158 || (deg > 118 && deg < 150)) continue;
    if (deg > 0 && d > FALL.RP - 0.5 && d < FALL.RW + 0.5) continue; // lối men gờ phía đông vào sau màn nước
    if (d > carveR(x, z) - 0.6) continue;
    addRock(x, z, K.r(0.25, 0.75) * (K.rng() < 0.15 ? 1.7 : 1), 0.4);
  }
  // tảng to trong hồ quanh chỗ nước rơi (đầu nhô lên, bọt quanh)
  for (const [dx, dz, r] of [
    [-4.2, 1.6, 0.9],
    [3.9, 0.8, 0.75],
    [-2.6, 4.4, 0.6],
    [5.2, 3.6, 1.1],
    [-5.6, -0.6, 0.8],
  ])
    addRock(C.x + dx, C.landZ + dz, r, 0.5, { y: Math.max(G(C.x + dx, C.landZ + dz), FALL.YP - 0.7) });
  // ven suối: hai bờ + tảng giữa dòng ở chỗ dốc
  for (const [S, step] of [
    [PU, 5],
    [PL, 6],
  ])
    for (let i = 6; i < S.length - 4; i += step) {
      const p = S[i],
        q = S[Math.min(S.length - 1, i + 3)],
        slope = (p.y - q.y) / 1.5;
      for (const sd of [-1, 1]) {
        if (K.rng() < 0.3) continue;
        const off = K.r(1.1, 2.0),
          x = p.x - p.tz * off * sd,
          z = p.z + p.tx * off * sd;
        if (lakeQ(x, z).e < 1 || Math.hypot(x - FALL.cx, z - FALL.cz) < FALL.RW + 3) continue;
        addRock(x, z, K.r(0.25, 0.7), 0.35);
      }
      if (slope > 0.35 && K.rng() < 0.6) addRock(p.x + K.r(-0.4, 0.4), p.z + K.r(-0.4, 0.4), K.r(0.22, 0.4), 0.45, { y: p.y - 0.1, noC: true });
    }
  // gờ đá ở cửa hồ: hàng phiến dẹt ngang dòng, mặt phiến ngay dưới mặt nước (nước tràn qua)
  const i0 = PU.findIndex((p) => lakeQ(p.x, p.z).e > 0.3),
    sill = PU[Math.max(0, i0)];
  const slabs = [];
  for (let k = -3; k <= 3; k++) {
    const off = k * 0.62 + K.r(-0.08, 0.08),
      x = sill.x - sill.tz * off,
      z = sill.z + sill.tx * off,
      top = Math.abs(k) == 3 ? sill.y + 0.12 : sill.y - 0.04;
    slabs.push(placeGeo(roughSlab(0.62, 0.7, 0.9, K, { tint: stoneTint(K, 0.5, 0.6), moss: 0.8, wear: 0.4, irr: 0.12, chips: 2 }), x, top, z, Math.atan2(sill.tx, sill.tz) + K.r(-0.1, 0.1)));
  }

  /* lối nhỏ men gờ đá phía đông: từ chân bậc đá vòng quanh hồ chân thác vào hốc sau màn nước (phiến đá dẹt) */
  for (let th = 2.5; th > -0.05; th -= 0.075) {
    const r = FALL.RP + 1.15 + Math.sin(th * 5) * 0.15,
      [x, z] = polar(th, r);
    if (th < 0.35 && Math.abs(x - C.x) < ALC.hw) continue;
    slabs.push(placeGeo(roughSlab(K.r(0.55, 0.75), 0.35, K.r(0.5, 0.7), K, { tint: stoneTint(K, 0.5, 0.6), moss: 0.7, wear: 0.3, irr: 0.12, chips: 1 }), x, Math.max(G(x, z), FALL.YL) + 0.05, z, th + K.r(-0.3, 0.3)));
  }
  // sàn hốc: vài phiến lớn
  for (let k = -2; k <= 2; k++) {
    const x = C.x + k * 1.1 + K.r(-0.1, 0.1),
      z = FALL.cz - FALL.RW - 0.4 - K.r(0, 0.6);
    slabs.push(placeGeo(roughSlab(K.r(0.9, 1.1), 0.35, K.r(0.9, 1.3), K, { tint: stoneTint(K, 0.45, 0.55), moss: 0.85, wear: 0.2, irr: 0.12, chips: 1 }), x, FALL.YL + 0.06, z, K.r(-0.2, 0.2)));
  }

  /* lối bậc đá */
  const S = FS.steps,
    P = S.P,
    stepGeos = [];
  const dirAt = (s) => {
    const i = Math.min(P.length - 2, Math.max(0, Math.round((s / S.L) * (P.length - 1))));
    return Math.atan2(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z);
  };
  const posAt = (s) => P[Math.min(P.length - 1, Math.max(0, Math.round((s / S.L) * (P.length - 1))))];
  const cuts = [0, ...S.cuts, S.L];
  for (let k = 0; k < cuts.length - 1; k++) {
    const a = cuts[k],
      b = cuts[k + 1],
      top = stepY((a + b) / 2),
      n = Math.max(1, Math.ceil((b - a) / 0.75));
    for (let j = 0; j < n; j++) {
      const sa = a + ((b - a) * j) / n,
        sb = a + ((b - a) * (j + 1)) / n,
        p = posAt((sa + sb) / 2);
      stepGeos.push(...stepSlabs(K, { x: p.x, z: p.z, yaw: dirAt((sa + sb) / 2) + K.r(-0.04, 0.04), w: 1.35 * K.r(0.95, 1.05), dep: sb - sa + 0.08, top, th: 0.55, n: 2, moss: 0.55, wear: 0.25, ground: G }));
    }
  }
  // đá viền lối
  for (let s = 1; s < S.L - 1; s += K.r(1.2, 2.2)) {
    const p = posAt(s),
      yaw = dirAt(s),
      sd = K.rng() < 0.5 ? -1 : 1,
      off = K.r(0.95, 1.2),
      x = p.x + Math.cos(yaw) * off * sd,
      z = p.z - Math.sin(yaw) * off * sd;
    if (Math.hypot(x - FALL.cx, z - FALL.cz) < FALL.RP + 1) continue;
    addRock(x, z, K.r(0.18, 0.38), 0.45, { noC: true, y: Math.min(G(x, z), stepY(s) + 0.1) });
  }
  const rockMesh = new THREE.Mesh(mergeGeometries([...rocks, ...slabs]), stoneM);
  rockMesh.castShadow = rockMesh.receiveShadow = true;
  rockMesh.name = 'falls-rocks';
  group.add(rockMesh);
  const stepMesh = new THREE.Mesh(mergeGeometries(stepGeos), natStoneMat(texSize, { env: 0.45, moss: 0.55 }));
  stepMesh.receiveShadow = true;
  stepMesh.castShadow = true;
  stepMesh.name = 'falls-steps';
  group.add(stepMesh);

  /* lan can gỗ mép vách (đoạn vách cao > 3 m), bắc qua suối trên ngay trước gờ thác */
  const wood = matte(pbrMat('weathered_planks', texSize), { ...WEATHERED, k: 0.9 });
  const railSegs = [],
    railParts = [];
  const post = new THREE.BoxGeometry(0.12, 1.15, 0.12),
    rail = new THREE.BoxGeometry(0.07, 0.09, 1);
  {
    let prev = null;
    for (let th = TH0 + 0.12; th <= TH1 - 0.12; th += 0.13) {
      const [xm, zm] = polar(th, FALL.RW),
        r = carveR(xm, zm) + 1.3,
        [x, z] = polar(th, r),
        { top: Y } = rimTop(th);
      if (Y - FALL.YL < 3) {
        prev = null;
        continue;
      }
      const y = Math.max(G(x, z), capY(x, z, Y + 0.12));
      railParts.push(post.clone().translate(x, y + 0.5, z));
      if (prev) {
        const dx = x - prev.x,
          dz = z - prev.z,
          L = Math.hypot(dx, dz),
          yaw = Math.atan2(dx, dz);
        for (const hh of [0.55, 1.02]) {
          const g = rail.clone();
          g.scale(1, 1, L + 0.1);
          const m = new THREE.Matrix4().makeRotationY(yaw);
          m.setPosition((x + prev.x) / 2, (y + prev.y) / 2 + hh, (z + prev.z) / 2);
          g.applyMatrix4(m);
          // nghiêng theo chênh cao
          railParts.push(g);
        }
        railSegs.push({ ax: prev.x, az: prev.z, bx: x, bz: z, r: 0.12, top: Math.max(y, prev.y) + 1.3, bot: Math.min(y, prev.y) - 2 });
      }
      prev = { x, y, z };
    }
  }
  const railMesh = new THREE.Mesh(mergeGeometries(railParts), wood);
  railMesh.castShadow = true;
  railMesh.name = 'falls-rail';
  group.add(railMesh);
  addGrime(railMesh); // chân cột lan can ẩm, rêu

  /* cầu ván nhỏ: suối dưới cắt đường mòn ven biển */
  let bridge = null;
  {
    let best = 1e9,
      bi = -1;
    for (let i = 0; i < PL.length; i++) {
      const t = trailQ(PL[i].x, PL[i].z);
      if (t && t.d < best) {
        best = t.d;
        bi = i;
      }
    }
    if (bi >= 0 && best < 2) {
      const p = PL[bi],
        yaw = Math.atan2(p.tx, p.tz) + Math.PI / 2, // dọc cầu = vuông góc dòng
        len = 4.2,
        w = 1.5,
        ax = Math.sin(yaw),
        az = Math.cos(yaw),
        ya = G(p.x - ax * len * 0.5, p.z - az * len * 0.5),
        yb = G(p.x + ax * len * 0.5, p.z + az * len * 0.5),
        y = Math.max(ya, yb, p.y + 0.35) + 0.08;
      const parts = [];
      for (let k = 0; k < 14; k++) {
        const g = new THREE.BoxGeometry(w, 0.06, 0.27);
        g.translate(K.r(-0.03, 0.03), -0.03, -len / 2 + 0.15 + k * 0.3);
        g.rotateY(yaw + K.r(-0.02, 0.02));
        parts.push(g.translate(p.x, y, p.z));
      }
      for (const sd of [-0.55, 0.55]) {
        const g = new THREE.BoxGeometry(0.14, 0.18, len);
        g.translate(sd, -0.15, 0);
        g.rotateY(yaw);
        parts.push(g.translate(p.x, y, p.z));
      }
      const bm = new THREE.Mesh(mergeGeometries(parts), wood);
      bm.castShadow = bm.receiveShadow = true;
      bm.name = 'falls-bridge';
      group.add(bm);
      addGrime(bm, { k: 1.2 }); // cầu ván sát nước suối
      bridge = { x: p.x, z: p.z, c: Math.cos(yaw), s: Math.sin(yaw), hl: len / 2, hw: w / 2, y };
    }
  }
  const onBridge = (x, z, pad = 0) => {
    if (!bridge) return false;
    const dx = x - bridge.x,
      dz = z - bridge.z,
      a = dx * bridge.s + dz * bridge.c,
      b = dx * bridge.c - dz * bridge.s;
    return Math.abs(a) < bridge.hl + pad && Math.abs(b) < bridge.hw + pad;
  };

  /* va chạm */
  const capTop = (x, z) => {
    const th = Math.atan2(x - FALL.cx, -(z - FALL.cz)),
      i = Math.round(((th - TH0) / (TH1 - TH0)) * (cliff.top.length - 1));
    if (i < 0 || i >= cliff.top.length) return null;
    return capY(x, z, cliff.top[i].top + 0.12);
  };
  const near = (x, z) => x > -1640 && x < -1560 && z > 1070 && z < 1345;
  const zone = {
    floor(x, z, qf) {
      if (!near(x, z)) return null;
      if (onBridge(x, z) && qf > bridge.y - 0.9) return bridge.y;
      const q = stepQ(x, z, 0.8);
      if (q && Math.abs(qf - q.y) < 1.4) return q.y;
      // trên gờ (mặt đất thật bên dưới đã khoét): đứng trên mặt gờ
      const d = Math.hypot(x - FALL.cx, z - FALL.cz);
      if (z < FALL.cz + 4 && d > FALL.RW - 0.2 && d < carveR(x, z) + 0.3 && qf > FALL.YL + ALC.h + 1) {
        const y = capTop(x, z);
        if (y != null) return y;
      }
      return null;
    },
    ceil(x, z) {
      const d = Math.hypot(x - FALL.cx, z - FALL.cz);
      return alcW(x, z) > 0.2 && d > FALL.RW - 0.6 && d < carveR(x, z) ? FALL.YL + ALC.h : 1e9;
    },
    block(x, z, qf) {
      if (!near(x, z) || onBridge(x, z, 0.1)) return false;
      const d = Math.hypot(x - FALL.cx, z - FALL.cz);
      if (d < FALL.RP + 0.3 && FALL.YP - G(x, z) > WADE) return true;
      // vách + lòng hốc (mặt đất thật sau vách đã khoét sâu): không đi xuyên vào đá
      if (qf < FALL.YL + ALC.h + 1 && z < FALL.cz + 3 && d < carveR(x, z) + 1) {
        const lim = FALL.RW - 0.55 + ALC.depth * alcW(x, z);
        if (d > lim) return true;
      }
      return false;
    },
    surf(x, z, g) {
      if (!near(x, z)) return null;
      if (onBridge(x, z) && g > bridge.y - 0.05) return 'wood';
      const d = Math.hypot(x - FALL.cx, z - FALL.cz);
      if (d < FALL.RP && g < FALL.YP + 0.05) return 'water';
      for (const Sx of [FS.upper, FS.lower]) {
        const q = Sx.q(x, z, 1.2);
        if (q && q.d < 0.9) return 'water';
      }
      const q = stepQ(x, z, 0.8);
      if (q || d < FALL.RW + 1) return 'stone';
      return null;
    },
  };

  /* âm thanh: tiếng thác ầm (đặt giữa màn nước, cao theo người nghe), suối gần nhất */
  const audioS = { pos: new THREE.Vector3(), d: 1e9, stream: new THREE.Vector3(), streamD: 1e9 };
  function audio(cam) {
    const x = Math.max(C.x - CUR.hw1, Math.min(C.x + CUR.hw1, cam.x)),
      y = Math.max(FALL.YP + 1, Math.min(C.y, cam.y)),
      z = (C.z + C.landZ) / 2;
    audioS.pos.set(x, y, z);
    audioS.d = Math.hypot(cam.x - x, cam.y - y, cam.z - z);
    let bd = 1e9,
      bp = null;
    for (const Sx of [PU, PL])
      for (let i = 0; i < Sx.length; i += 6) {
        const p = Sx[i],
          d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z);
        if (d < bd) ((bd = d), (bp = p));
      }
    if (bp) audioS.stream.set(bp.x, bp.y, bp.z);
    audioS.streamD = bd;
    return audioS;
  }

  const mats = [...curtains.map((m) => m.material), mist.material, fog.material, pool.material];
  const sunAlt = { v: 0 };
  const api = {
    group,
    zone,
    colliders: () => ({ circles: rockC, segs: railSegs }),
    /** mỗi khung: thời gian (s), máy quay */
    update(t, camera) {
      const cp = camera.position,
        dist = Math.hypot(cp.x - C.x, cp.z - C.landZ);
      group.visible = dist < 1500;
      if (!group.visible) return;
      for (const m of mats) m.uniforms.time.value = t;
      up.tex.offset.y = -t * 1.6;
      lo.tex.offset.y = -t * 1.1;
      mist.material.uniforms.scale.value = fog.material.uniforms.scale.value = (window.innerHeight || 900) * 0.6;
      rainbow.quaternion.copy(camera.quaternion);
      const k = rainbow.material.uniforms.k.value;
      rainbow.visible = k > 0.003 && dist < 260;
    },
    /** hướng nắng thật (rainbow), màu + cường độ nắng, độ sáng chung 0..1 */
    setSun(dir, col, k, light, sky) {
      for (const m of mats) {
        m.uniforms.sunDir.value.copy(dir);
        m.uniforms.sunCol.value.copy(col).multiplyScalar(k);
        m.uniforms.light.value = light;
      }
      if (sky) pool.material.uniforms.sky.value.copy(sky);
      sunAlt.v = dir.y;
      rainbow.material.uniforms.sunDir.value.copy(dir);
      // cầu vồng: mặt trời trên trời, thấp hơn ~42° (cung còn trên mặt nước), nắng đủ mạnh
      rainbow.material.uniforms.k.value = 0.42 * ss(0.02, 0.12, dir.y) * (1 - ss(0.6, 0.7, dir.y)) * Math.min(1, k * 1.2) * light;
    },
    setQuality() {},
    audio,
    info: C,
  };
  return api;
}
