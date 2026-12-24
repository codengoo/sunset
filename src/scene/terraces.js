/* Ruộng bậc thang trên sườn đông bắc Đảo núi lớn (hình dạng: terracesite.js).
 * - Mặt đất riêng (lưới chia ô 10 m, 3 mức chi tiết 0.33 / 1 / 2.5 m theo khoảng cách) phủ lên lưới đảo (lưới đảo hạ 1 m
 *   bên dưới); vẽ từng điểm ảnh trong shader: vách bậc + bờ đắp cỏ (Sparse Grass), sàn ruộng bùn (Brown Mud 03),
 *   thửa mới cấy ngập nước phản chiếu trời (Fresnel, gợn sóng, lấp lánh dưới nắng chiều), lối đất (Dry Ground 01),
 *   bờ suối sỏi (Rocks Ground 02); xa thì sàn ruộng thành màu tán lúa, có sóng sáng chạy theo gió.
 * - Lúa: InstancedMesh theo khối 20 m (gần: khóm 7 lá + bông; vừa: khóm 3 lá, mật độ nửa; xa: chỉ màu tán), lay theo gió
 *   thành sóng lúa; thửa chín vàng (bông trĩu), thửa xanh non, thửa mới cấy (mạ non thưa trên mặt nước).
 * - Suối: dải nước chảy theo lòng suối, mỗi vách bậc một thác nhỏ (bọt trắng); nước tràn bờ từ thửa trên xuống thửa dưới.
 * Va chạm: mặt đất đi bộ theo độ cao thiết kế (EXTRA_GROUND); cây / cỏ / đá chừa ruộng + lối + suối + nền nhà. */
import * as THREE from 'three';
import { BROOK, BROOK_W, GPU, MEADOW, LEV, NLEV, TB, TF, brookQ, designH, fieldClear, fieldQ, overlayW, pathQ, yardW } from './terracesite.js';
import { addDetailMod, colorAt, detailH } from './mtnpatch.js';
import { EXTRA_GROUND, detailMat } from './terrain.js';
import { CLEAR_FNS } from './route.js';
import { pbr } from './props.js';
import { WIND } from './util.js';
import { mulberry32 } from './rng.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const inBox = (x, z) => x > TB.x0 && x < TB.x1 && z > TB.z0 && z < TB.z1;

/* ---------------- móc vào địa hình đảo ---------------- */
const DROP = 1.0; // lưới đảo hạ xuống dưới lưới ruộng
addDetailMod((x, z, h) => {
  if (!inBox(x, z)) return h;
  const w = overlayW(x, z);
  if (w <= 0) return h;
  return designH(x, z, h) - DROP * ss(0, 0.12, w);
}, TB);
/** độ cao đi bộ = đúng mặt thiết kế (lưới ruộng mức mịn) */
export function fieldH(x, z) {
  if (!inBox(x, z) || overlayW(x, z) <= 0) return -99;
  return designH(x, z, detailH(x, z));
}
EXTRA_GROUND.push(fieldH);
CLEAR_FNS.push((x, z, pad) => fieldClear(x, z, pad) || Math.hypot(x - MEADOW.x, z - MEADOW.z) < MEADOW.r + pad); // ruộng, lối, nền nhà + bãi chăn trâu

/* ---------------- dữ liệu cho shader ---------------- */
const U = {
  tS: { value: null },
  tP: { value: null },
  tC: { value: null },
  uLev: { value: new Float32Array(32) },
  uPF: { value: new Float32Array(32) },
  uN: { value: NLEV },
  uOrg: { value: new THREE.Vector2(TB.x0, TB.z0) },
  uSz: { value: new THREE.Vector2(GPU.SN_X, GPU.SN_Z) },
  uTF: { value: new THREE.Vector4(TF.x, TF.z, TF.ax, TF.az) },
  uT: WIND,
  tGr: { value: null },
  tMud: { value: null },
  tDirt: { value: null },
  tRkB: { value: null },
  uDK: { value: 0 },
  uGl: { value: 0 },
  uSkyC: { value: new THREE.Color() },
  uSunD: { value: new THREE.Vector3(0, 1, 0) },
  uSunC: { value: new THREE.Color() },
};
for (let i = 0; i < 32; i++) {
  U.uLev.value[i] = LEV[Math.min(i, NLEV)] + (i > NLEV ? 100 : 0);
  U.uPF.value[i] = GPU.PF[Math.min(i, NLEV)];
}
function gpuData() {
  const { SN_X, SN_Z, SGRID, GGRID, MGRID, CROSS } = GPU;
  const a = new Float32Array(SN_X * SN_Z * 4);
  for (let i = 0; i < SN_X * SN_Z; i++) {
    a[i * 4] = SGRID[i];
    a[i * 4 + 1] = MGRID[i];
    a[i * 4 + 2] = GGRID[i];
  }
  const tS = new THREE.DataTexture(a, SN_X, SN_Z, THREE.RGBAFormat, THREE.FloatType);
  tS.needsUpdate = true;
  const c = new Float32Array(16 * NLEV * 4);
  for (let k = 0; k < NLEV; k++) {
    const C = CROSS[k];
    for (let j = 0; j < 16; j++) {
      const o = (k * 16 + j) * 4;
      c[o] = j < C.length ? C[j] : 1e4;
      c[o + 1] = GPU.stageOf(k, Math.min(j, C.length));
    }
  }
  const tC = new THREE.DataTexture(c, 16, NLEV, THREE.RGBAFormat, THREE.FloatType);
  tC.needsUpdate = true;
  U.tS.value = tS;
  U.tC.value = tC;
  // lối / bờ suối / sân: 0.5 m, nướng dần theo lát (không chặn khung hình)
  const PW = (TB.x1 - TB.x0) * 2 + 1,
    PH = (TB.z1 - TB.z0) * 2 + 1,
    pd = new Uint8Array(PW * PH * 4);
  const tP = new THREE.DataTexture(pd, PW, PH, THREE.RGBAFormat);
  tP.magFilter = tP.minFilter = THREE.LinearFilter;
  tP.needsUpdate = true;
  U.tP.value = tP;
  let j = 0;
  const slice = () => {
    const t0 = performance.now();
    while (j < PH && performance.now() - t0 < 8) {
      const z = TB.z0 + j * 0.5;
      for (let i = 0; i < PW; i++) {
        const x = TB.x0 + i * 0.5,
          o = (j * PW + i) * 4;
        const p = pathQ(x, z),
          b = brookQ(x, z);
        pd[o] = p ? 255 * (1 - ss(p.w / 2 - 0.15, p.w / 2 + 0.3, p.d)) : 0;
        pd[o + 1] = b ? 255 * (1 - ss(0.85, 2.1, b.d)) : 0;
        pd[o + 2] = 255 * ss(0.3, 0.9, yardW(x, z));
      }
      j++;
    }
    if (j < PH) setTimeout(slice, 0);
    tP.needsUpdate = true;
  };
  setTimeout(slice, 0);
}

/* ---------------- vật liệu mặt ruộng ---------------- */
const FIELD_FRAG_HEAD = `uniform sampler2D tS,tP,tC,tGr,tMud,tDirt,tRkB;uniform float uLev[32],uPF[32],uT,uDK,uGl;uniform vec3 uSkyC,uSunD,uSunC;uniform int uN;uniform vec2 uOrg,uSz;uniform vec4 uTF;
float fW,fRf;
vec4 sS(vec2 p){p=clamp(p,vec2(0.),uSz-1.001);vec2 i=floor(p),f=p-i;ivec2 c=ivec2(i);
 return mix(mix(texelFetch(tS,c,0),texelFetch(tS,c+ivec2(1,0),0),f.x),mix(texelFetch(tS,c+ivec2(0,1),0),texelFetch(tS,c+ivec2(1,1),0),f.x),f.y);}
float th(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float tn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(th(i),th(i+vec2(1,0)),f.x),mix(th(i+vec2(0,1)),th(i+1.),f.x),f.y);}
`;
const FIELD_FRAG = `
fW=0.;fRf=-1.;
{vec2 lp=vWp.xz-uOrg;
 if(lp.x>0.&&lp.y>0.&&lp.x<uSz.x-1.&&lp.y<uSz.y-1.){
  vec4 sv=sS(lp);float S=sv.r,m=sv.g,g=max(sv.b,.06);
  vec4 pv=texture2D(tP,(lp*2.+.5)/(uSz*2.-1.));
  float dist=distance(vWp,cameraPosition);
  float u=dot(vWp.xz-uTF.xy,uTF.zw);
  vec2 uvF=vWp.xz*.42,uvR=vec2(u,vWp.y*1.6)*.42;
  float nz=tn(vWp.xz*.35),nz2=tn(vWp.xz*1.7+7.);
  vec3 grass=texture2D(tGr,uvF).rgb,grassR=texture2D(tGr,uvR).rgb;{float lg=dot(grass,vec3(.3,.59,.11)),lr=dot(grassR,vec3(.3,.59,.11));grass=mix(vec3(lg),grass,.6)*vec3(.95,1.35,.62)*1.3;grassR=mix(vec3(lr),grassR,.6)*vec3(.92,1.32,.6)*1.25;}
  vec3 mud=texture2D(tMud,uvF*.8).rgb*1.35,dirt=texture2D(tDirt,uvF*.7).rgb*vec3(1.,.93,.82),rock=texture2D(tRkB,uvF*.9).rgb;
  vec3 col=diffuseColor.rgb;float rough=-1.;
  if(m>.002){
   int k=-1;for(int i=0;i<32;i++){if(i>uN)break;if(uLev[i]<=S)k=i;}
   vec3 tc=grassR;float wet=0.;
   if(k>=0&&k<uN){
    float dh=uLev[k+1]-uLev[k],e=(S-uLev[k])/g,W=dh/g,P=uPF[k],Pp=k>0?uPF[k-1]:uLev[0]-.35;
    float rise=P+.24-Pp,rw=min(.32+.32*rise,.3*W),bw=min(.46,.18*W),iw=min(.24,.1*W),aa=fwidth(e)*.75+.015;
    float wR=1.-smoothstep(rw-aa,rw+aa,e),wB=smoothstep(rw-aa,rw+aa,e)*(1.-smoothstep(rw+bw-aa,rw+bw+aa,e));
    float wI=smoothstep(rw+bw-aa,rw+bw+aa,e)*(1.-smoothstep(rw+bw+iw-aa,rw+bw+iw+aa,e)),wF=smoothstep(rw+bw+iw-aa,rw+bw+iw+aa,e);
    float st=2.,dX=9.;
    for(int j=0;j<16;j++){vec4 c=texelFetch(tC,ivec2(j,k),0);dX=min(dX,abs(u-c.r));if(u<c.r){st=c.g;break;}}
    float wX=(1.-smoothstep(.16,.42,dX))*(wF+wI);
    wB+=wX*(wF+wI);wF*=1.-wX;wI*=1.-wX;
    // vách bậc: cỏ dày, chân vách đất ẩm sẫm rêu
    float toe=1.-smoothstep(0.,.55,e/max(rw,.01));
    vec3 cR=mix(grassR,mud*vec3(.7,.72,.6),toe*toe*.4);
    // mặt bờ: cỏ, vệt đất mòn giữa (lối đi trên bờ)
    float tr=(1.-smoothstep(.06,.17,abs(e-rw-bw*.5)))*smoothstep(.35,.6,nz);
    vec3 cB=mix(grass*1.05,dirt*.9,tr*.7);
    vec3 cI=mix(grass,mud*.8,.55);
    // sàn ruộng theo giai đoạn
    float far=max(.32,smoothstep(12.,65.,dist))*step(.5,st);
    vec3 cF;float wf;
    if(st<.5){cF=mud*.55;wf=1.;}
    else if(st<1.5){cF=mud*.7;wf=smoothstep(.4,.62,nz)*.85;}
    else{cF=mud*vec3(.95,.9,.82);wf=smoothstep(.7,.85,nz)*.4;}
    float row=.9+.1*sin(u*21.)*sin(e*19.);vec3 canopy=(st<1.5?vec3(.16,.31,.06):vec3(.52,.42,.14))*(.82+.36*nz2)*row;
    float wave=sin(dot(vWp.xz,vec2(.91,.41))*.32-uT*1.7)+.5*sin(dot(vWp.xz,vec2(.6,.8))*.71-uT*2.6);
    canopy*=1.+.13*wave;
    cF=mix(cF,canopy,far);
    wf*=1.-far;
    tc=cR*wR+cB*wB+cI*wI+cF*wF;
    wet=wf*wF;
    rough=mix(.92,.55,wF*(1.-far)*step(st,1.5));
   }
   col=mix(col,tc,m);
   fW=wet*m;
  }
  // lối đất, bờ suối sỏi ướt, sân đất nện
  float wP=pv.r,wK=pv.g,wY=pv.b*(1.-wP);
  col=mix(col,mix(dirt*vec3(.74,.66,.52),grass*.8,nz2*.45),wY*.8);
  col=mix(col,rock*.75,wK*(1.-wP));
  col=mix(col,dirt*(.85+.2*nz),wP);
  fW*=(1.-wP)*(1.-wK);
  if(m>.002||wP+wK+wY>.01){
   diffuseColor.rgb=col;
   fRf=mix(rough<0.?.93:rough,.62,wK*(1.-wP));
   fRf=mix(fRf,.05,fW);
  }
 }}
`;
const FIELD_NRM = `
if(fW>.001){
 vec2 q=vWp.xz;float t=uT;
 vec2 gr=vec2(cos(q.x*3.1+q.y*1.3+t*2.1),cos(q.y*2.7-q.x*.9+t*1.7))*.5+vec2(cos(q.x*7.3-q.y*5.1-t*3.3),cos(q.y*6.7+q.x*4.3+t*2.9))*.28
   +vec2(cos(q.x*17.-q.y*11.+t*5.),cos(q.y*15.+q.x*9.-t*4.6))*.12;
 vec3 pw=vec3(gr.x,0.,gr.y)*.045*fW;
 normal=normalize(normal+(viewMatrix*vec4(pw,0.)).xyz);
 float F=.02+.98*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
 F=min(1.,F*1.7+.03)*fW;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.),F);
 metalnessFactor=mix(metalnessFactor,1.,F);
 // phản chiếu trời (màu chân trời) + lấp lánh mặt trời trên gợn nước — rõ nhất lúc hoàng hôn, kể cả khi sườn đã khuất nắng
 vec3 wn=inverseTransformDirection(normal,viewMatrix),vd=normalize(vWp-cameraPosition),rf=reflect(vd,wn);
 float sg=pow(max(dot(rf,uSunD),0.),20.),tw=smoothstep(.6,1.,(sin(q.x*23.+t*6.1)*sin(q.y*19.-t*5.3))*.5+.5);
 float hz=pow(1.-clamp(rf.y,0.,1.),3.);
 totalEmissiveRadiance+=fW*(uSkyC*F*(.4+1.5*uGl*hz)+uSunC*sg*(.3+9.*tw)*uGl*(.4+.6*hz));
}
`;
let FIELD_MAT = null;
function fieldMat(level) {
  const size = level == 'low' ? 512 : 1024;
  U.tGr.value = pbr('sparse_grass', size).map;
  U.tMud.value = pbr('brown_mud_03', size).map;
  U.tDirt.value = pbr('dry_ground_01', size).map;
  U.tRkB.value = pbr('rocks_ground_02', size).map;
  const mat = detailMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 }), { beach: false });
  const ob = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    ob.call(mat, sh, r);
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = FIELD_FRAG_HEAD + sh.fragmentShader;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', FIELD_FRAG + '#include <roughnessmap_fragment>')
      .replace('#include <metalnessmap_fragment>', 'if(fRf>=0.)roughnessFactor=fRf;\n#include <metalnessmap_fragment>')
      .replace('#include <emissivemap_fragment>', FIELD_NRM + '#include <emissivemap_fragment>');
  };
  mat.customProgramCacheKey = () => 'terraceField1';
  return mat;
}

/* ---------------- lưới chia ô ---------------- */
const CS = 10,
  NCX = Math.ceil((TB.x1 - TB.x0) / CS),
  NCZ = Math.ceil((TB.z1 - TB.z0) / CS),
  LSTEP = [1 / 3, 0.5, 1.25],
  LNEAR = [70, 230],
  SKIRT = [0.5, 0.8, 1.2];
function buildChunk(ci, cj, lod) {
  const st = LSTEP[lod],
    n = Math.round(CS / st),
    x0 = TB.x0 + ci * CS,
    z0 = TB.z0 + cj * CS,
    N1 = n + 3; // lưới có viền 1 ô để tính pháp tuyến
  const H = new Float32Array(N1 * N1),
    Wt = new Float32Array(N1 * N1);
  for (let b = 0; b < N1; b++)
    for (let a = 0; a < N1; a++) {
      const x = x0 + (a - 1) * st,
        z = z0 + (b - 1) * st,
        w = overlayW(x, z);
      Wt[b * N1 + a] = w;
      const d = designH(x, z, detailH(x, z));
      if (lod < 2) H[b * N1 + a] = d;
      else {
        // ô xa: mặt dốc trơn qua giữa các bậc (sàn ruộng trung bình = S), bậc vẽ theo điểm ảnh — không răng cưa khi bước lưới > vách bậc
        const q = fieldQ(x, z);
        H[b * N1 + a] = d + (q.S - d) * q.m;
      }
    }
  const nv = (n + 1) * (n + 1),
    pos = new Float32Array(nv * 3 + 8 * n * 3),
    nor = new Float32Array(pos.length),
    col = new Float32Array(pos.length),
    idx = [];
  const at = (a, b) => (b + 1) * N1 + (a + 1);
  for (let b = 0; b <= n; b++)
    for (let a = 0; a <= n; a++) {
      const x = x0 + a * st,
        z = z0 + b * st,
        h = H[at(a, b)],
        dx = (H[at(a + 1, b)] - H[at(a - 1, b)]) / (2 * st),
        dz = (H[at(a, b + 1)] - H[at(a, b - 1)]) / (2 * st),
        l = Math.hypot(dx, 1, dz),
        o = (b * (n + 1) + a) * 3;
      pos[o] = x;
      pos[o + 1] = h;
      pos[o + 2] = z;
      nor[o] = -dx / l;
      nor[o + 1] = 1 / l;
      nor[o + 2] = -dz / l;
      const c = colorAt(x, z, h, Math.hypot(dx, dz));
      col[o] = c.r;
      col[o + 1] = c.g;
      col[o + 2] = c.b;
    }
  const used = (a, b) => Wt[at(a, b)] > 0 || Wt[at(a + 1, b)] > 0 || Wt[at(a, b + 1)] > 0 || Wt[at(a + 1, b + 1)] > 0;
  let any = false;
  for (let b = 0; b < n; b++)
    for (let a = 0; a < n; a++) {
      if (!used(a, b)) continue;
      any = true;
      const va = b * (n + 1) + a,
        vb = va + n + 1;
      idx.push(va, vb, va + 1, vb, vb + 1, va + 1);
    }
  if (!any) return null;
  // vạt mép ô (chỉ ở cạnh có ô được dùng): kéo xuống SKIRT m
  let sk = nv;
  const skirt = (cells) => {
    for (const [a, b, va, vb] of cells) {
      if (!used(a, b)) continue;
      for (const v of [va, vb]) {
        pos.set([pos[v * 3], pos[v * 3 + 1] - SKIRT[lod], pos[v * 3 + 2]], sk * 3);
        nor.set(nor.subarray(v * 3, v * 3 + 3), sk * 3);
        col.set(col.subarray(v * 3, v * 3 + 3), sk * 3);
        sk++;
      }
    }
  };
  const ring = [];
  for (let a = 0; a < n; a++) ring.push([a, 0, a, a + 1]);
  for (let a = 0; a < n; a++) ring.push([a, n - 1, n * (n + 1) + a + 1, n * (n + 1) + a]);
  for (let b = 0; b < n; b++) ring.push([0, b, (b + 1) * (n + 1), b * (n + 1)]);
  for (let b = 0; b < n; b++) ring.push([n - 1, b, b * (n + 1) + n, (b + 1) * (n + 1) + n]);
  const s0 = sk;
  skirt(ring);
  // tam giác vạt: mỗi cạnh 2 đỉnh trên + 2 đỉnh dưới (vẽ hai mặt bằng cách thêm cả hai chiều)
  let k = s0,
    e = 0;
  for (const [a, b, va, vb] of ring) {
    if (!used(a, b)) continue;
    const sa = k,
      sb = k + 1;
    idx.push(va, sa, vb, vb, sa, sb, va, vb, sa, vb, sb, sa);
    k += 2;
    e++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, sk * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, sk * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(col.subarray(0, sk * 3), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, FIELD_MAT);
  m.matrixAutoUpdate = false;
  m.receiveShadow = true;
  m.castShadow = lod < 2;
  m.visible = false;
  m.name = 'terrace-' + lod;
  return m;
}

/* ---------------- lúa ---------------- */
/** khóm lúa (cao 1 m, thu nhỏ theo instance): nB lá cong toả ra + nP bông trĩu; thuộc tính aT (0 gốc -> 1 ngọn), aP (bông) */
function clumpGeo(nB, nP, seg, R) {
  const P = [],
    N = [],
    C = [],
    T = [],
    PP = [],
    I = [];
  const strip = (pts, wid, isP) => {
    const base = P.length / 3;
    for (let i = 0; i < pts.length; i++) {
      const [x, y, z, t, sx, sz] = pts[i],
        w = wid(t);
      for (const s of [-1, 1]) {
        P.push(x + sx * w * s, y, z + sz * w * s);
        N.push(-sz * 0.3 + x * 0.6, 0.75, sx * 0.3 + z * 0.6);
        const k = isP ? 1 : 0.42 + 0.58 * t;
        C.push(isP ? 1.12 : k, isP ? 0.98 : k, isP ? 0.62 : k);
        T.push(t);
        PP.push(isP ? 1 : 0);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const a = base + i * 2;
      I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  };
  for (let b = 0; b < nB; b++) {
    const ang = (b / nB) * Math.PI * 2 + R() * 0.6,
      o = 0.035 + R() * 0.05,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      lean = 0.1 + R() * 0.42,
      H = 0.78 + R() * 0.22,
      bend = 0.15 + R() * 0.3,
      pts = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg,
        r = (Math.sin(lean) * t + bend * t * t) * H,
        y = (Math.cos(lean) * t - bend * 0.55 * t * t * t) * H;
      pts.push([ca * (r + o), y, sa * (r + o), t, -sa, ca]);
    }
    strip(pts, (t) => 0.017 * (1 - t * 0.7), false);
  }
  for (let p = 0; p < nP; p++) {
    const ang = R() * Math.PI * 2,
      ca = Math.cos(ang),
      sa = Math.sin(ang),
      H = 0.82 + R() * 0.15,
      pts = [];
    // cuống thẳng lên rồi bông cong trĩu xuống
    for (let i = 0; i <= 5; i++) {
      const t = i / 5,
        r = 0.04 * t + 0.2 * t * t,
        y = H * (0.72 + 0.28 * Math.sin(t * 1.9)) - 0.25 * t * t * t;
      pts.push([ca * r, y, sa * r, 0.75 + 0.25 * t, -sa, ca]);
    }
    strip(pts, (t) => 0.008 + 0.02 * Math.sin(Math.min(1, (t - 0.75) * 4) * Math.PI * 0.9), true);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1));
  g.setAttribute('aP', new THREE.Float32BufferAttribute(PP, 1));
  g.setIndex(I);
  g.normalizeNormals();
  return g;
}
function riceMat() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = WIND;
    sh.vertexShader =
      'uniform float uT;attribute float aT,aP,aS;varying float vT;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 vT=aT;
 if(aP>.5&&aS<1.5)transformed=vec3(0.,-.05,0.); // bông chỉ có ở lúa chín
 vec3 ip=instanceMatrix[3].xyz;
 vec2 wd=vec2(.91,.41);
 float wv=sin(dot(ip.xz,wd)*.32-uT*1.7)+.5*sin(dot(ip.xz,vec2(.6,.8))*.71-uT*2.6);
 float gst=.55+.45*sin(uT*.23+ip.x*.004);
 float bnd=aT*aT*(.05+.11*(wv*.5+.5)*gst)+aT*aT*.02*sin(uT*5.1+ip.x*1.7+ip.z*1.3);
 mat3 R=mat3(instanceMatrix);vec3 lw=transpose(R)*vec3(wd.x,0.,wd.y);lw.y=0.;lw=normalize(lw)/max(length(R[0]),.2);
 transformed+=lw*bnd*(1.+aP*.4);transformed.y-=bnd*bnd*.6;`,
      );
    sh.fragmentShader = 'varying float vT;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=.75+.25*vT;');
  };
  mat.customProgramCacheKey = () => 'rice1';
  return mat;
}

/* ---------------- suối: dải nước + thác nhỏ ---------------- */
function brookMesh() {
  const P = BROOK.pts,
    pos = [],
    uv = [],
    foam = [],
    I = [];
  let v = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)],
      b = P[Math.min(P.length - 1, i + 1)],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz) || 1,
      nx = -dz / l,
      nz = dx / l,
      p = P[i],
      y = p.y + 0.17,
      drop = i > 0 ? (P[i - 1].y - p.y) / Math.max(0.3, Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z)) : 0;
    if (i > 0) v += Math.hypot(p.x - P[i - 1].x, p.z - P[i - 1].z);
    const hw = BROOK_W * 0.92;
    pos.push(p.x + nx * hw, y, p.z + nz * hw, p.x - nx * hw, y, p.z - nz * hw);
    uv.push(0, v, 1, v);
    const f = Math.min(1, Math.max(0, drop - 0.25) * 1.3);
    foam.push(f, f);
    if (i > 0) {
      const o = (i - 1) * 2;
      I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(foam, 1));
  g.setIndex(I);
  g.computeVertexNormals();
  // bọt ở chân thác: lan xuống vài điểm sau mỗi đoạn dốc
  const F = g.attributes.aF;
  for (let i = 2; i < P.length * 2; i++) F.setX(i, Math.max(F.getX(i), F.getX(i - 2) * 0.72));
  const mat = new THREE.MeshStandardMaterial({ color: 0x2a3a30, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.86 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = WIND;
    sh.vertexShader = 'attribute float aF;varying float vF;varying vec2 vU;varying vec3 vWq;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=aF;vU=uv;vWq=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader =
      'uniform float uT;varying float vF;varying vec2 vU;varying vec3 vWq;\nfloat bh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}\nfloat bn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(bh(i),bh(i+vec2(1,0)),f.x),mix(bh(i+vec2(0,1)),bh(i+1.),f.x),f.y);}\n' +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
 float sp=1.2+vF*3.;
 float n1=bn(vec2(vU.x*4.,vU.y*1.6-uT*sp*1.6)),n2=bn(vec2(vU.x*9.+3.,vU.y*3.5-uT*sp*2.4));
 float fo=clamp(vF*(.5+.9*n2)+smoothstep(.8,.98,n1*n2*1.5)*.18,0.,1.);
 float edge=smoothstep(.36,.5,abs(vU.x-.5));
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.7,.74,.72),fo*.85);
 diffuseColor.a=mix(diffuseColor.a,.96,fo)*(1.-edge*.7);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
 {float sp=1.2+vF*3.;vec2 q=vec2(vU.x*5.,vU.y*2.-uT*sp*2.);
  vec2 gr=vec2(bn(q)-bn(q+vec2(.3,0.)),bn(q)-bn(q+vec2(0.,.3)))*2.2+vec2(sin(vWq.x*6.+uT*3.),cos(vWq.z*5.-uT*2.7))*.1;
  normal=normalize(normal+(viewMatrix*vec4(gr.x,0.,gr.y,0.)).xyz*.35);}`,
        );
  };
  const m = new THREE.Mesh(g, mat);
  m.name = 'terrace-brook';
  m.receiveShadow = true;
  m.renderOrder = 2;
  return m;
}

/* ---------------- dựng ---------------- */
export function addTerraces(scene, { level = 'mid' } = {}) {
  if (!U.tS.value) gpuData();
  FIELD_MAT = fieldMat(level);
  const group = new THREE.Group();
  group.name = 'terraces';
  scene.add(group);
  // ô: mức thô ngay từ đầu
  const chunks = [];
  for (let cj = 0; cj < NCZ; cj++)
    for (let ci = 0; ci < NCX; ci++) {
      const m = buildChunk(ci, cj, 2);
      if (!m) continue;
      group.add(m);
      chunks.push({ ci, cj, x0: TB.x0 + ci * CS, z0: TB.z0 + cj * CS, m: [null, null, m], cur: -1, d: 1e9, empty: [false, false, false] });
    }
  const brook = brookMesh();
  group.add(brook);
  const riceG = new THREE.Group();
  riceG.name = 'rice';
  group.add(riceG);

  /* lúa: khối 20 m, dựng dần khi lại gần */
  const RB = 20,
    rice = new Map(),
    R = mulberry32(5150);
  const geoN = clumpGeo(11, 4, 2, R),
    geoM = clumpGeo(5, 2, 2, R),
    rmat = riceMat();
  const SP = 0.3;
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _e = new THREE.Euler(),
    _p = new THREE.Vector3(),
    _s = new THREE.Vector3(),
    _c = new THREE.Color();
  function riceBlock(bx, bz) {
    const x0 = TB.x0 + bx * RB,
      z0 = TB.z0 + bz * RB,
      list = [],
      Rr = mulberry32(bx * 977 + bz * 131 + 7);
    for (let z = z0 + SP / 2; z < z0 + RB; z += SP)
      for (let x = x0 + SP / 2; x < x0 + RB; x += SP) {
        const px = x + (Rr() - 0.5) * SP * 0.7,
          pz = z + (Rr() - 0.5) * SP * 0.7;
        const q = fieldQ(px, pz);
        if (q.m < 0.92 || q.cls != 3 || q.st < 0 || q.e < 0) continue;
        if (q.st == 0 && Rr() < 0.55) continue; // mạ non: thưa
        const k = q.k,
          st = q.st,
          y = q.h;
        const p = pathQ(px, pz);
        if (p && p.d < p.w / 2 + 0.25) continue;
        const b = brookQ(px, pz);
        if (b && b.d < 1.3) continue;
        list.push({ x: px, y: y - 0.02, z: pz, st, r: Rr(), k });
      }
    if (!list.length) return { meshes: [], n: 0 };
    const mk = (geo, L, sc) => {
      const g = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'color', 'aT', 'aP']) g.setAttribute(k, geo.attributes[k]);
      g.setIndex(geo.index);
      const aS = new Float32Array(L.length);
      L.forEach((a, i) => (aS[i] = a.st));
      g.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 1));
      const m = new THREE.InstancedMesh(g, rmat, L.length);
      L.forEach((a, i) => {
        const H = a.st == 2 ? 0.98 + a.r * 0.18 : a.st == 1 ? 0.62 + a.r * 0.16 : 0.2 + a.r * 0.08,
          wd = (a.st == 0 ? 0.55 : 1) * sc;
        _q.setFromEuler(_e.set((a.r - 0.5) * 0.12, a.r * 40, (Rr() - 0.5) * 0.12, 'YXZ'));
        _m.compose(_p.set(a.x, a.y, a.z), _q, _s.set(wd * (0.9 + Rr() * 0.3), H * sc, wd * (0.9 + Rr() * 0.3)));
        m.setMatrixAt(i, _m);
        const v = 0.88 + Rr() * 0.24;
        if (a.st == 2) _c.setRGB(0.74 * v, 0.6 * v, 0.2 * v).lerp(_c.clone().setRGB(0.5, 0.55, 0.2), Rr() * 0.18);
        else if (a.st == 1) _c.setRGB(0.27 * v, 0.5 * v, 0.1 * v);
        else _c.setRGB(0.36 * v, 0.6 * v, 0.16 * v);
        m.setColorAt(i, _c);
      });
      m.computeBoundingSphere();
      m.castShadow = false;
      m.receiveShadow = true;
      m.frustumCulled = true;
      m.visible = false;
      m.name = 'rice';
      riceG.add(m);
      return m;
    };
    const near = mk(geoN, list, 1),
      mid = mk(
        geoM,
        list.filter((a, i) => i % 2 == 0),
        1.12,
      );
    return { meshes: [near, mid], n: list.length };
  }
  // khối lúa có ruộng (kiểm tra thô)
  const blocks = [];
  for (let bz = 0; bz < Math.ceil((TB.z1 - TB.z0) / RB); bz++)
    for (let bx = 0; bx < Math.ceil((TB.x1 - TB.x0) / RB); bx++) {
      let any = false;
      for (let z = 1; z < RB && !any; z += 2) for (let x = 1; x < RB && !any; x += 2) if (fieldQ(TB.x0 + bx * RB + x, TB.z0 + bz * RB + z).m > 0.9) any = true;
      if (any) blocks.push({ bx, bz, cx: TB.x0 + (bx + 0.5) * RB, cz: TB.z0 + (bz + 0.5) * RB, b: null, cur: -1 });
    }

  const stats = { chunks: 0, rice: 0, riceN: 0 };
  let sunL = null;
  function update(cam) {
    // trời + mặt trời cho nước ruộng: màu chân trời = màu sương mù cảnh, hướng / màu = đèn mặt trời (lấy một lần)
    if (!sunL) scene.traverse((o) => o.isDirectionalLight && o.castShadow && !sunL && (sunL = o));
    if (scene.fog) U.uSkyC.value.copy(scene.fog.color).multiplyScalar(1.6);
    if (sunL) {
      U.uSunD.value.subVectors(sunL.position, sunL.target.position).normalize();
      U.uSunC.value.copy(sunL.color).multiplyScalar(Math.min(2.5, sunL.intensity));
      const y = U.uSunD.value.y;
      U.uGl.value = (y > -0.04 ? 1 : 0) * (0.3 + 0.7 * (1 - Math.min(1, Math.max(0, (y - 0.04) / 0.3))));
    }
    const px = cam.x,
      pz = cam.z,
      py = cam.y;
    // ô mặt ruộng
    const queue = [];
    for (const c of chunks) {
      const dx = Math.max(c.x0 - px, 0, px - c.x0 - CS),
        dz = Math.max(c.z0 - pz, 0, pz - c.z0 - CS),
        dy = Math.max(0, py - 60) * 0.5;
      c.d = Math.hypot(dx, dz, dy);
      const t = c.cur,
        lo = (k) => LNEAR[k] + (t >= 0 && t <= k ? 10 : 0),
        w = c.d < lo(0) ? 0 : c.d < lo(1) ? 1 : 2;
      if (!c.m[w] && !c.empty[w]) queue.push([c.d, c, w]);
      let show = w;
      while (!c.m[show]) show++;
      if (show != c.cur) {
        if (c.cur >= 0 && c.m[c.cur]) c.m[c.cur].visible = false;
        c.m[show].visible = true;
        c.cur = show;
      }
      for (const [k, far] of [
        [0, 160],
        [1, 600],
      ])
        if (c.m[k] && c.d > far && c.cur != k) {
          group.remove(c.m[k]);
          c.m[k].geometry.dispose();
          c.m[k] = null;
        }
    }
    if (queue.length) {
      queue.sort((a, b) => a[0] - b[0]);
      const t0 = performance.now();
      let nb = 0;
      for (const [, c, w] of queue) {
        const m = buildChunk(c.ci, c.cj, w);
        if (m) {
          group.add(m);
          c.m[w] = m;
        } else c.empty[w] = true;
        stats.chunks++;
        if (++nb >= 2 && performance.now() - t0 > 5) break;
      }
    }
    // lúa
    let built = 0;
    for (const B of blocks) {
      const d = Math.hypot(B.cx - px, B.cz - pz, Math.max(0, py - 40) * 0.6) - RB * 0.7;
      const w = d < 30 ? 0 : d < 95 ? 1 : 2;
      if (w < 2 && !B.b && built < 1) {
        B.b = riceBlock(B.bx, B.bz);
        built++;
        stats.riceN += B.b.n;
        stats.rice++;
      }
      if (B.b && w != B.cur) {
        B.b.meshes.forEach((m, i) => (m.visible = i == w));
        B.cur = w;
      }
    }
  }
  function dispose() {
    scene.remove(group);
    group.traverse((o) => o.isMesh && o.geometry.dispose());
  }
  /** máy quay trong tầm (m) quanh tâm ruộng */
  const near = (p, r) => Math.hypot(p.x - TF.x, p.z - TF.z) < r;
  return { group, rice: riceG, update, dispose, stats, near };
}
