import * as THREE from 'three';

export const rnd = (a, b) => a + Math.random() * (b - a);

/* Nhiễu giá trị + fbm (CPU) dùng cho địa hình */
const hash = (x, y) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const vnoise = (x, y) => {
  const ix = Math.floor(x),
    iy = Math.floor(y),
    fx = x - ix,
    fy = y - iy,
    u = fx * fx * (3 - 2 * fx),
    v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy),
    b = hash(ix + 1, iy),
    c = hash(ix, iy + 1),
    d = hash(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
export const fbm = (x, y) => {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < 5; i++) {
    s += a * vnoise(x * f, y * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
};

/** Texture vẽ bằng canvas 2D */
export function tex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Đồng hồ gió/hoạt cảnh dùng chung cho mọi shader (giây). */
export const WIND = { value: 0 };

/** Thêm dao động gió vào vật liệu chuẩn (cây, cỏ). */
export function windy(mat, amp, stiff = 2) {
  // biên độ / độ cứng là uniform riêng từng vật liệu -> mọi cây cỏ lay gió dùng chung một chương trình shader
  const U = { wAmp: { value: amp }, wStiff: { value: stiff } };
  mat.userData.windy = U;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND;
    Object.assign(sh.uniforms, U);
    sh.vertexShader =
      'uniform float uTime,wAmp,wStiff;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 vec3 ip=vec3(0.);
 #ifdef USE_INSTANCING
 ip=instanceMatrix[3].xyz;
 #endif
 float hh=max(position.y,0.);float kk=pow(hh,wStiff)*wAmp*(.65+.35*sin(uTime*.21+ip.x*.01));
 float gw=sin(uTime*1.25+ip.x*.05+ip.z*.04)*.7+sin(uTime*2.6+ip.x*.31+ip.z*.17)*.3+sin(uTime*6.3+ip.x+ip.z+hh*2.3)*.12;
 transformed.x+=gw*kk;transformed.z+=gw*kk*.45;`
      );
  };
  mat.customProgramCacheKey = () => 'w2';
  return mat;
}

/** Tán lá sáng, tự nhiên (gắn sau windy, nối chuỗi onBeforeCompile):
 *  - pháp tuyến bẻ theo khối tán (cầu quanh tâm tán / nón cho lá kim) -> sáng mềm như một khối, mặt sau lá không tối sập
 *  - không lật pháp tuyến ở mặt sau (DoubleSide)
 *  - xuyên sáng khi ngược nắng (ánh mặt trời xuyên qua lá), nâng ánh sáng trời (AO vừa phải trong tán) */
export function foliage(mat, { H = 6, cone = false, bend = 0.65, trans = 0.55, lift = 1.35 } = {}) {
  const prev = mat.onBeforeCompile,
    prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  const U = { fH: { value: H * 0.55 }, fBend: { value: bend }, fTrans: { value: trans }, fLift: { value: lift } };
  mat.userData.foliage = U;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, U);
    const cn = cone ? `normalize(vec3(position.x,.45*length(position.xz)+.05,position.z))` : `normalize(position-vec3(0.,fH,0.))`;
    sh.vertexShader = 'uniform float fH,fBend;\n' + sh.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nobjectNormal=normalize(mix(objectNormal,${cn},fBend));`);
    sh.fragmentShader = 'uniform float fTrans,fLift;\n' + sh.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
reflectedLight.indirectDiffuse*=fLift;
#if NUM_DIR_LIGHTS>0
{float bt=pow(max(0.,dot(normalize(-vViewPosition),directionalLights[0].direction)),3.);
 reflectedLight.directDiffuse+=diffuseColor.rgb*directionalLights[0].color*bt*fTrans*vec3(1.,1.08,.75);}
#endif`,
      );
  };
  mat.customProgramCacheKey = () => prevKey + '_fol2' + cone;
  return mat;
}

const UP = new THREE.Vector3(0, 1, 0);
export const M = new THREE.Matrix4();
const Q = new THREE.Quaternion(),
  S = new THREE.Vector3(),
  T = new THREE.Vector3();
/** Đặt một instance (xoay ngẫu nhiên quanh trục đứng); ma trận cuối nằm trong M. */
export function place(mesh, i, x, y, z, s, sy = s, col) {
  Q.setFromAxisAngle(UP, Math.random() * 6.283);
  S.set(s, sy, s);
  T.set(x, y, z);
  M.compose(T, Q, S);
  mesh.setMatrixAt(i, M);
  if (col) mesh.setColorAt(i, col);
}

/** GLSL nhiễu dùng chung (sóng vỗ bờ) */
export const NOISE_GLSL = `float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
 float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*ns(p);p*=2.03;a*=.5;}return s;}`;
