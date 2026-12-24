/* Tàu hỏa: vật liệu dùng chung (texture CC0 Poly Haven, vật liệu nhám) + bộ dựng hình có UV theo mét:
 *  - sweep(): quét mặt cắt [d, y] dọc một tuyến (polyline có y) — ba lát, ray, dầm, lan can, kè, sân ga;
 *  - lineTrack(): "tuyến" thẳng theo trục cầu (cầu Tây / cầu Mây) để dùng chung sweep();
 *  - boxG / tubeG / tubePath(): hộp xoay, ống nối hai điểm, ống theo đường cong (vòm, cáp);
 *  - Bin: gom hình theo vật liệu rồi gộp (mỗi vật liệu một draw call mỗi vùng). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbrMat } from './props.js';

/* ---------------- vật liệu ---------------- */
const MATS = {};
export const SPEC = {
  // id: [texture, cỡ ô texture (m), thêm]
  ballast: ['gravel_stones', 2.2, { color: 0xb8b2aa }],
  sleeper: ['concrete_floor_worn_001', 1.4, { color: 0xd8d4cc }],
  railSide: ['rusty_metal_02', 1.2, { color: 0x6a4a36, metalness: 0.35 }, 512],
  railHead: ['metal032', 0.8, { color: 0xa9a49c, metalness: 0.85, roughness: 0.5, envMapIntensity: 0.45 }],
  deck: ['concrete_wall_008', 4, { color: 0xd4d0c6 }],
  pier: ['concrete_layers_02', 3.5, { color: 0xc9c5bc }],
  pylon: ['concrete_layers_02', 5, { color: 0xe0ddd6 }],
  bearing: ['rubber004', 0.5, { color: 0x4a4a48 }], // gối cầu cao su
  cable: ['plastic010', 1, { color: 0xe4e6e8, roughness: 0.55 }],
  anchor: ['metal027', 1, { color: 0x8a9096, metalness: 0.7 }],
  arch: ['blue_metal_plate', 3, { color: 0xc8d4e0, metalness: 0.45 }],
  steel: ['metal_plate_02', 2, { color: 0x9a9a98, metalness: 0.5 }],
  handrail: ['metal016', 1, { color: 0xb0b4b8, metalness: 0.8, roughness: 0.5 }],
  ke: ['large_sandstone_blocks_01', 3, { color: 0xcfc6b8 }],
  pave: ['square_concrete_pavers', 2.4, { color: 0xd8d2c8 }],
  tactile: ['anti_slip_concrete', 0.9, { color: 0xf0d060 }],
  roof: ['painted_metal_shutter', 2.5, { color: 0x9aa8b4, metalness: 0.4 }],
  column: ['metal027', 1.5, { color: 0x506070, metalness: 0.6 }],
  wood: ['teak_veneer', 1.2, { color: 0xc89a6a }],
  buffer: ['painted_metal004', 1.5, { color: 0xffffff }],
  signFrame: ['metal027', 1, { color: 0x3a4652, metalness: 0.6 }],
  soil: ['brown_mud_02', 2, { color: 0x8a7058 }],
  // đoàn tàu
  tBody: ['metal016', 2.5, { color: 0xf4f4f0, metalness: 0.25, roughness: 0.75 }],
  tStripe: ['blue_metal_plate', 2, { color: 0xd8e4ff, metalness: 0.3 }],
  tInt: ['plastic010', 1.5, { color: 0xece9e2 }],
  tFloor: ['rubber004', 1, { color: 0x80868c }],
  tSeat: ['fabric030', 0.6, { color: 0x3f74b8 }],
  tFrame: ['metal032', 1, { color: 0xb8bcc0, metalness: 0.8, roughness: 0.6 }],
  tBogie: ['metal027', 1, { color: 0x45474b, metalness: 0.6 }],
  tWheel: ['rusty_metal_02', 0.8, { color: 0x5e554c, metalness: 0.6 }, 512],
  tBellows: ['rubber004', 0.6, { color: 0x3a3a3a }],
  loco: ['painted_metal004', 3, { color: 0xffffff, metalness: 0.3 }],
  wagon: ['metal_plate_02', 2, { color: 0x8c8a86, metalness: 0.4 }],
  contG: ['container_side', 2.6, { color: 0xffffff, metalness: 0.3 }],
  contR: ['box_profile_metal_sheet', 2.6, { color: 0xffffff, metalness: 0.3 }],
};
/** vật liệu theo khoá (MeshStandard + map / normal / ARM, nhám) */
export function mat(k) {
  if (MATS[k]) return MATS[k];
  const [id, , extra, size = 1024] = SPEC[k];
  const m = pbrMat(id, size, 1, { ...extra });
  m.name = 'rail_' + k;
  return (MATS[k] = m);
}
/** cỡ ô texture (m) của vật liệu */
export const tileOf = (k) => (SPEC[k] ? SPEC[k][1] : 2);
/** vật liệu tự phát sáng (đèn) — cường độ theo đêm */
const GLOWS = [];
export function glow(color, k = 1) {
  const m = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(color), emissiveIntensity: 0, roughness: 0.4 });
  m.userData.k = k;
  GLOWS.push(m);
  return m;
}
export function setGlow(night) {
  for (const m of GLOWS) m.emissiveIntensity = (0.15 + 3.2 * night) * m.userData.k;
}

/* ---------------- gom hình theo vật liệu ---------------- */
export class Bin {
  constructor() {
    this.g = {};
  }
  add(k, geo) {
    if (!geo) return;
    (this.g[k] || (this.g[k] = [])).push(geo.index ? geo.toNonIndexed() : geo);
  }
  /** gộp thành các Mesh, thêm vào group (shadow: đổ bóng) */
  build(group, { cast = true, receive = true, matOf = mat } = {}) {
    const out = [];
    for (const k in this.g) {
      const arr = this.g[k];
      if (!arr.length) continue;
      for (const g of arr) {
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!g.attributes.normal) g.computeVertexNormals();
      }
      const geo = arr.length == 1 ? arr[0] : mergeGeometries(arr);
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, matOf(k));
      m.castShadow = cast;
      m.receiveShadow = receive;
      m.name = 'rail:' + k;
      group.add(m);
      out.push(m);
    }
    this.g = {};
    return out;
  }
}

/* ---------------- tuyến thẳng (trục cầu) ---------------- */
/** "tuyến" thẳng: điểm gốc O (sa0), hướng u, cao độ yFn(sa); at(sa) giống TRK.*.at; breaks: các điểm gãy cao độ */
export function lineTrack(O, ux, uz, sa0, yFn, breaks = []) {
  return {
    at(s, o = {}) {
      const t = s - sa0;
      o.x = O[0] + ux * t;
      o.z = O[1] + uz * t;
      o.y = yFn(s);
      o.tx = ux;
      o.tz = uz;
      o.g = (yFn(s + 0.5) - yFn(s - 0.5)) / 1;
      return o;
    },
    breaks,
    straight: true,
  };
}

/* ---------------- quét mặt cắt ---------------- */
const _a = {},
  _b = {};
/** các trạm dọc tuyến trong [s0, s1]: đỉnh polyline + mỗi `step` m */
function stations(T, s0, s1, step) {
  const out = [s0];
  const add = (s) => {
    if (s > s0 + 0.05 && s < s1 - 0.05) out.push(s);
  };
  if (T.S) for (const s of T.S) add(s);
  if (T.breaks) for (const s of T.breaks) add(s);
  const n = Math.ceil((s1 - s0) / step);
  for (let i = 1; i < n; i++) add(s0 + ((s1 - s0) * i) / n);
  out.push(s1);
  out.sort((a, b) => a - b);
  // bỏ trạm quá sát
  const res = [out[0]];
  for (let i = 1; i < out.length; i++) if (out[i] - res[res.length - 1] > 0.08 || i == out.length - 1) res.push(out[i]);
  return res;
}
/**
 * Quét mặt cắt prof = [[d, y], ...] (polyline hở; d lệch ngang +trái, y so với mặt ray) dọc T trong [s0, s1].
 * opt: step (m), tile (m, ô texture), closed (nối điểm cuối về đầu), prof có thể là hàm s -> mảng (đổi theo s, cùng số điểm),
 *      yOf(s, p) cao độ gốc thay cho mặt ray, cap0 / cap1: đóng hai đầu (mặt cắt kín).
 * Pháp tuyến phẳng theo từng cạnh mặt cắt; tam giác tự quay về phía pháp tuyến.
 */
export function sweep(T, s0, s1, prof, opt = {}) {
  const { step = 6, tile = 2, closed = false, yOf = null, cap0 = false, cap1 = false } = opt;
  if (s1 - s0 < 0.05) return null;
  const st = stations(T, s0, s1, step);
  const pf = typeof prof == 'function' ? prof : () => prof;
  const P0 = pf(s0),
    m = P0.length,
    ne = closed ? m : m - 1;
  const pos = [],
    nor = [],
    uv = [];
  // vị trí từng trạm
  const rows = st.map((s) => {
    const p = T.at(s, {}),
      pr = pf(s),
      base = yOf ? yOf(s, p) : p.y,
      nx = p.tz,
      nz = -p.tx;
    return { s, pts: pr.map(([d, y]) => [p.x + nx * d, base + y, p.z + nz * d]), pr, nx, nz };
  });
  // độ dài mặt cắt tích luỹ (cho v)
  for (let e = 0; e < ne; e++) {
    const i0 = e,
      i1 = (e + 1) % m;
    for (let r = 1; r < rows.length; r++) {
      const A = rows[r - 1],
        B = rows[r];
      const a0 = A.pts[i0],
        a1 = A.pts[i1],
        b0 = B.pts[i0],
        b1 = B.pts[i1];
      // pháp tuyến cạnh mặt cắt: xoay (dd, dy) -90° trong mặt (n, lên)
      const dd = A.pr[i1][0] - A.pr[i0][0],
        dy = A.pr[i1][1] - A.pr[i0][1],
        l = Math.hypot(dd, dy) || 1,
        nd = dy / l,
        ny = -dd / l;
      const wn = [A.nx * nd, ny, A.nz * nd];
      const v0 = vAcc(A.pr, i0) / tile,
        v1 = v0 + l / tile,
        u0 = A.s / tile,
        u1 = B.s / tile;
      quad(pos, nor, uv, a0, a1, b1, b0, wn, [u0, v0], [u0, v1], [u1, v1], [u1, v0]);
    }
  }
  const capAt = (row, flip) => {
    // quạt tam giác (mặt cắt lồi hoặc gần lồi)
    const n = [row.nz * 0 + -row.nz * 0, 0, 0];
    void n;
    const p = T.at(row.s, {}),
      tn = flip ? [-p.tx, 0, -p.tz] : [p.tx, 0, p.tz];
    for (let i = 1; i < m - 1; i++) tri(pos, nor, uv, row.pts[0], row.pts[i], row.pts[i + 1], tn, row.pr[0], row.pr[i], row.pr[i + 1], tile);
  };
  if (cap0) capAt(rows[0], true);
  if (cap1) capAt(rows[rows.length - 1], false);
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function vAcc(pr, i) {
  let v = 0;
  for (let k = 1; k <= i; k++) v += Math.hypot(pr[k][0] - pr[k - 1][0], pr[k][1] - pr[k - 1][1]);
  return v;
}
const _e1 = new THREE.Vector3(),
  _e2 = new THREE.Vector3(),
  _cr = new THREE.Vector3();
function quad(pos, nor, uv, a, b, c, d, n, ua, ub, uc, ud) {
  tri0(pos, nor, uv, a, b, c, n, ua, ub, uc);
  tri0(pos, nor, uv, a, c, d, n, ua, uc, ud);
}
function tri0(pos, nor, uv, a, b, c, n, ua, ub, uc) {
  _e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  _e2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
  _cr.crossVectors(_e1, _e2);
  if (_cr.lengthSq() < 1e-10) return;
  const flip = _cr.x * n[0] + _cr.y * n[1] + _cr.z * n[2] < 0;
  const L = flip ? [a, c, b] : [a, b, c],
    U = flip ? [ua, uc, ub] : [ua, ub, uc];
  for (let i = 0; i < 3; i++) {
    pos.push(L[i][0], L[i][1], L[i][2]);
    nor.push(n[0], n[1], n[2]);
    uv.push(U[i][0], U[i][1]);
  }
}
function tri(pos, nor, uv, a, b, c, n, pa, pb, pc, tile) {
  tri0(pos, nor, uv, a, b, c, n, [pa[0] / tile, pa[1] / tile], [pb[0] / tile, pb[1] / tile], [pc[0] / tile, pc[1] / tile]);
}

/* ---------------- hộp, ống ---------------- */
const _m4 = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _v = new THREE.Vector3(),
  _s = new THREE.Vector3(),
  _up = new THREE.Vector3(0, 1, 0);
/** hộp tâm (x,y,z), cỡ (w theo hướng yaw, h, d ngang), xoay yaw quanh trục đứng (+ pitch theo w); UV theo mét / tile */
export function boxG(x, y, z, w, h, d, yaw = 0, tile = 2, pitch = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  // UV theo mét cho từng mặt
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i));
    const px = p.getX(i),
      py = p.getY(i),
      pz = p.getZ(i);
    if (ax > 0.5) uv.setXY(i, pz / tile, py / tile);
    else if (ay > 0.5) uv.setXY(i, px / tile, pz / tile);
    else uv.setXY(i, px / tile, py / tile);
  }
  _q.setFromEuler(new THREE.Euler(0, yaw, pitch, 'YXZ'));
  _m4.compose(_v.set(x, y, z), _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m4);
  return g;
}
/** ống tròn nối a -> b (mảng [x,y,z]), bán kính r (r2 ở đầu b) */
export function tubeG(a, b, r, seg = 8, r2 = r, tile = 1, caps = false) {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    L = A.distanceTo(B);
  if (L < 1e-4) return null;
  const g = new THREE.CylinderGeometry(r2, r, L, seg, 1, !caps);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 2 * Math.PI * r) / tile, (uv.getY(i) * L) / tile);
  _q.setFromUnitVectors(_up, _v.subVectors(B, A).normalize());
  _m4.compose(A.clone().add(B).multiplyScalar(0.5), _q, _s.set(1, 1, 1));
  g.applyMatrix4(_m4);
  return g;
}
/** ống theo đường cong qua các điểm pts ([x,y,z]), bán kính r */
export function tubePath(pts, r, seg = 10, tile = 2) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const L = curve.getLength(),
    g = new THREE.TubeGeometry(curve, Math.max(4, Math.round(L / 3)), r, seg, false);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * L) / tile, (uv.getY(i) * 2 * Math.PI * r) / tile);
  return g;
}

/* ---------------- chữ (biển tên ga) ---------------- */
/** texture biển tên: nền xanh đậm, chữ trắng, dòng phụ nhỏ */
export function signTex(text, sub = '', w = 1024, h = 256) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, '#174a7c');
  gr.addColorStop(1, '#0f3559');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,.85)';
  g.lineWidth = h * 0.035;
  g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(h * (sub ? 0.4 : 0.5))}px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif`;
  g.fillText(text, w / 2, sub ? h * 0.42 : h / 2);
  if (sub) {
    g.font = `500 ${Math.round(h * 0.17)}px "Be Vietnam Pro", "Segoe UI", Arial, sans-serif`;
    g.fillStyle = 'rgba(255,255,255,.82)';
    g.fillText(sub, w / 2, h * 0.76);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
