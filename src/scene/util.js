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
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND;
    sh.vertexShader =
      'uniform float uTime;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 vec3 ip=vec3(0.);
 #ifdef USE_INSTANCING
 ip=instanceMatrix[3].xyz;
 #endif
 float hh=max(position.y,0.);float kk=pow(hh,${stiff.toFixed(2)})*${amp.toFixed(5)}*(.65+.35*sin(uTime*.21+ip.x*.01));
 float gw=sin(uTime*1.25+ip.x*.05+ip.z*.04)*.7+sin(uTime*2.6+ip.x*.31+ip.z*.17)*.3+sin(uTime*6.3+ip.x+ip.z+hh*2.3)*.12;
 transformed.x+=gw*kk;transformed.z+=gw*kk*.45;`
      );
  };
  mat.customProgramCacheKey = () => 'w' + amp + '_' + stiff;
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
