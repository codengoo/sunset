/* Dùng chung cho sinh vật: độ cao mặt biển (CPU, cùng sóng Gerstner với shader nước), lưới ô quanh máy quay,
 * vá shader cho vật liệu chuẩn có instancing, và nơi để module khác khai báo hồ / ruộng / bãi hoa (FAUNA_SPOTS). */
import * as THREE from 'three';
import { WAVES } from '../water.js';
import { hAt } from '../terrain.js';
import { SEA } from '../sealevel.js';

/** Nơi sống khai báo thêm từ module khác (vd. hồ + ruộng Núi Mây):
 *  lakes:   { x, z, r, y, inside?(x,z), dep?(x,z), frogs? }  mặt hồ (tâm, bán kính, độ cao mặt nước; frogs:false = hồ đã có tiếng ếch riêng)
 *  paddies: { x, z, r, y? }      ruộng lúa — đom đóm, ếch, côn trùng ban đêm
 *  meadows: { x, z, r }          bãi hoa — bướm ban ngày
 *  ponds:   { x, z, r, y }       vũng / suối nhỏ — ếch, đom đóm */
export const FAUNA_SPOTS = { lakes: [], paddies: [], meadows: [], ponds: [] };

export const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/* sóng Gerstner trên CPU (thành phần đứng; bỏ dời ngang — sai lệch vài cm) */
const GW = WAVES.map(([deg, L, A]) => {
  const a = (deg * Math.PI) / 180,
    k = (2 * Math.PI) / L;
  return [Math.cos(a), Math.sin(a), k, A, Math.sqrt(9.81 / k)];
});
/** độ cao mặt nước biển tại (x,z) lúc t (giây WIND): mực thuỷ triều + sóng, lặng dần vào chỗ nông như shader */
export function seaY(x, z, t, n = 6) {
  const dep = SEA.value - hAt(x, z),
    f = ss(0.3, 6, dep);
  if (f <= 0) return SEA.value;
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = GW[i];
    y += w[3] * Math.sin(w[2] * (w[0] * x + w[1] * z - w[4] * t));
  }
  return SEA.value + y * f;
}
/** mực thuỷ triều hiện tại */
export const seaLevel = () => SEA.value;
/** mặt nước tại (x,z): hồ khai báo (nếu trong hồ) hoặc biển; null nếu là đất */
export function waterAt(x, z, t) {
  for (const L of FAUNA_SPOTS.lakes) if (L.inside ? L.inside(x, z) : Math.hypot(x - L.x, z - L.z) < L.r * 0.92) return { y: L.y, lake: true, dep: L.dep ? L.dep(x, z) : L.y - hAt(x, z) };
  const h = hAt(x, z);
  if (h > SEA.value - 0.5) return null;
  return { y: seaY(x, z, t), lake: false, dep: SEA.value - h };
}

/** Các ô vuông (cỡ C) trong bán kính R quanh (x,z): gọi fn(ci, cj) */
export function eachCell(x, z, R, C, fn) {
  const i0 = Math.floor((x - R) / C),
    i1 = Math.floor((x + R) / C),
    j0 = Math.floor((z - R) / C),
    j1 = Math.floor((z + R) / C);
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const dx = Math.max(0, Math.abs((i + 0.5) * C - x) - C / 2),
        dz = Math.max(0, Math.abs((j + 0.5) * C - z) - C / 2);
      if (dx * dx + dz * dz < R * R) fn(i, j);
    }
}

/** Vá vật liệu chuẩn: chèn khai báo + mã đầu vertex shader (sau begin_vertex, có `transformed`, `objectNormal`) */
export function patchVS(mat, { uniforms = {}, decl = '', body = '', frag = null, key }) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = decl + '\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + body);
    if (frag) frag(sh);
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Màu đỉnh cho một BufferGeometry: fn(x,y,z,nx,ny,nz) -> [r,g,b] (tuyến tính) */
export function paint(g, fn) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = fn(p.getX(i), p.getY(i), p.getZ(i), n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0);
    c[i * 3] = v[0];
    c[i * 3 + 1] = v[1];
    c[i * 3 + 2] = v[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
/** thêm thuộc tính hằng cho mọi đỉnh */
export function constAttr(g, name, val, size = 1) {
  const n = g.attributes.position.count,
    a = new Float32Array(n * size);
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) a[i * size + k] = Array.isArray(val) ? val[k] : val;
  g.setAttribute(name, new THREE.BufferAttribute(a, size));
  return g;
}
/** thuộc tính theo hàm vị trí đỉnh */
export function fnAttr(g, name, fn) {
  const p = g.attributes.position,
    a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) a[i] = fn(p.getX(i), p.getY(i), p.getZ(i));
  g.setAttribute(name, new THREE.BufferAttribute(a, 1));
  return g;
}
/** bỏ uv / chỉ giữ thuộc tính chung để gộp được */
export function keep(g, names) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (!names.includes(k)) g.deleteAttribute(k);
  return g;
}

/** Thân hình thoi dọc trục +z (đầu ở +z): profile [[z, rx (ngang), ry (đứng), cy (tâm đứng)]...], seg cạnh vòng */
export function loftBody(prof, seg = 16) {
  const pos = [],
    idx = [];
  for (let i = 0; i < prof.length; i++) {
    const [z, rx, ry, cy] = prof[i];
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      pos.push(Math.sin(a) * rx, cy + Math.cos(a) * ry, z);
    }
  }
  const W = seg + 1;
  for (let i = 0; i < prof.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = i * W + k,
        b = a + 1,
        c = a + W,
        d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  // nắp hai đầu
  const cap = (i, flip) => {
    const [z, , , cy] = prof[i],
      ci = pos.length / 3;
    pos.push(0, cy, z);
    for (let k = 0; k < seg; k++) {
      const a = i * W + k;
      if (flip) idx.push(ci, a + 1, a);
      else idx.push(ci, a, a + 1);
    }
  };
  cap(0, true);
  cap(prof.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Vây / cánh phẳng có bề dày: đa giác 2D (x,y) -> đùn dày d theo trục z, đặt bằng ma trận m */
export function fin(pts, d, m) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: d * 0.4, bevelSize: d * 0.5, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -d / 2);
  if (m) g.applyMatrix4(m);
  return g;
}
export const mat4 = (pos = [0, 0, 0], rot = [0, 0, 0], sc = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), new THREE.Vector3(...sc));

/** Bộ đặt ma trận instance nhanh */
const _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _s = new THREE.Vector3(),
  _p = new THREE.Vector3(),
  _m = new THREE.Matrix4();
export function setInst(mesh, i, x, y, z, yaw, pitch = 0, roll = 0, s = 1) {
  _e.set(pitch, yaw, roll, 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_p.set(x, y, z), _q, _s.set(s, s, s));
  mesh.setMatrixAt(i, _m);
}
