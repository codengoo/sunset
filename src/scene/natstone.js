/* Đá tự nhiên cho bậc / phiến lát / đá viền: hình học dựng bằng code (không thêm asset).
 * - roughSlab: phiến đá kích thước thật, bo mép, viền không thẳng, sứt mẻ ở mép trên, mặt trên lồi lõm vài cm;
 *   màu đỉnh lưới: rêu ở mép dưới + vài đốm mép trên, bùn đất bám chân, chỗ sứt sáng hơn, giữa mặt mòn sáng.
 * - roughRock: tảng đá tròn mòn (đá viền / đá rời), đáy phẳng để chìm vào đất, rêu ở mặt trên.
 * Tất cả trả về BufferGeometry có chỉ số với position / normal / color -> gộp (mergeGeometries) thành ít mesh.
 * Va chạm đi bộ không dùng hình này: mỗi nơi giữ mặt bậc phẳng riêng (paths.steps, tunnelFloor, exitF...). */
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm } from './util.js';
import { stoneLook } from './paths.js';

const MOSS = new THREE.Color(0.52, 0.6, 0.33),
  MUD = new THREE.Color(0.55, 0.46, 0.35);
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Hộp đơn vị đã hàn đỉnh (mergeVertices) theo số đoạn — dùng lại cho mọi phiến cùng số đoạn rồi co giãn (thứ tự đỉnh / chỉ số
 *  giống hệt hàn hộp kích thước thật; trước đây mergeVertices mỗi phiến tốn ~1 s lúc tải đảo chính) */
const WELD = new Map();
function weldedBox(sx, sy, sz) {
  const k = sx * 10000 + sy * 100 + sz;
  let b = WELD.get(k);
  if (!b) {
    const g0 = new THREE.BoxGeometry(1, 1, 1, sx, sy, sz);
    g0.deleteAttribute('normal');
    g0.deleteAttribute('uv');
    b = mergeVertices(g0, 1e-5);
    g0.dispose();
    WELD.set(k, b);
  }
  return b.clone();
}

/** Màu xám ấm ngẫu nhiên cho một phiến (sRGB lightness l0..l1), đôi khi ngả rêu / bùn */
export function stoneTint(K, l0 = 0.66, l1 = 0.8, out = new THREE.Color()) {
  out.setHSL(0.08 + K.r(0, 0.04), 0.1 + K.r(0, 0.08), K.r(l0, l1), THREE.SRGBColorSpace);
  const r = K.rng();
  if (r < 0.2) out.lerp(MOSS, K.r(0.05, 0.15));
  else if (r < 0.35) out.lerp(MUD, K.r(0.05, 0.15));
  return out;
}

/**
 * Phiến đá: rộng w (X), dày th (Y, mặt trên y = 0, đáy y = -th), sâu d (Z).
 * @param K rngKit
 * @param o { tint: Color, moss 0..1, mud 0..1, wear 0..1 (giữa mặt sáng hơn), bump (m), irr (viền không đều 0..0.2), chips (số chỗ sứt) }
 */
export function roughSlab(w, th, d, K, o = {}) {
  const { tint = null, moss = 0.6, mud = 0.5, wear = 0.15, bump = 0.016, irr = 0.07, chips = K.i(1, 3) } = o;
  const sx = clamp(Math.round(w / 0.14), 3, 12),
    sz = clamp(Math.round(d / 0.14), 3, 12),
    sy = th > 0.25 ? 3 : 2;
  const g = weldedBox(sx, sy, sz);
  g.scale(w, th, d);
  g.translate(0, -th / 2, 0);
  const P = g.attributes.position,
    hx = w / 2,
    hz = d / 2,
    r = Math.min(0.035, th * 0.3, w * 0.15, d * 0.15),
    ph = K.r(0, 50),
    ph2 = K.r(0, 50),
    A = [K.r(-1, 1), K.r(-1, 1), K.r(-1, 1)],
    B = [K.r(0, 6.3), K.r(0, 6.3), K.r(0, 6.3)];
  // chỗ sứt ở mép trên: điểm trên chu vi mặt trên
  const CH = [];
  for (let i = 0; i < chips; i++) {
    const a = K.r(0, 6.283),
      cx = Math.cos(a),
      cz = Math.sin(a),
      k = 1 / Math.max(Math.abs(cx) / hx, Math.abs(cz) / hz);
    CH.push({ x: cx * k, z: cz * k, nx: cx, nz: cz, rc: K.r(0.05, 0.12), dp: K.r(0.02, 0.05) });
  }
  const col = new Float32Array(P.count * 3),
    base = tint ? tint.clone() : new THREE.Color(1, 1, 1),
    c = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i),
      y = P.getY(i),
      z = P.getZ(i);
    // bo tròn mép / góc
    const qx = clamp(x, -hx + r, hx - r),
      qy = clamp(y, -th + r, -r),
      qz = clamp(z, -hz + r, hz - r);
    let dx = x - qx,
      dy = y - qy,
      dz = z - qz;
    const l = Math.hypot(dx, dy, dz);
    if (l > 1e-6) {
      x = qx + (dx / l) * r;
      y = qy + (dy / l) * r;
      z = qz + (dz / l) * r;
    }
    // viền không thẳng: co giãn theo góc quanh tâm
    const ang = Math.atan2(z / hz, x / hx),
      kk = 1 + irr * (A[0] * Math.sin(ang * 2 + B[0]) * 0.5 + A[1] * Math.sin(ang * 3 + B[1]) * 0.35 + A[2] * Math.sin(ang * 5 + B[2]) * 0.2);
    x *= kk;
    z *= kk;
    const top = y > -r * 1.3,
      rr = Math.min(1, Math.max(Math.abs(x) / hx, Math.abs(z) / hz));
    // mặt trên lồi lõm + hơi gồ giữa; mặt bên gồ ghề
    if (top) y += (fbm(x * 3.1 + ph, z * 3.1 + ph2) - 0.5) * bump * 2 + (1 - rr * rr) * bump * 0.15;
    else {
      const n = (fbm(x * 4 + y * 3 + ph, z * 4 - y * 3 + ph2) - 0.5) * 0.025;
      const hl = Math.hypot(x, z) || 1;
      x += (x / hl) * n;
      z += (z / hl) * n;
    }
    // sứt mẻ: lõm vào trong + xuống
    let chip = 0;
    for (const C of CH) {
      const dd = Math.hypot(x - C.x, z - C.z, Math.min(0, y) * 0.8);
      if (dd < C.rc) {
        const f = (1 - dd / C.rc) ** 2;
        chip = Math.max(chip, f);
        y -= f * C.dp;
        x -= C.nx * f * C.dp * 0.7;
        z -= C.nz * f * C.dp * 0.7;
      }
    }
    P.setXYZ(i, x, y, z);
    // màu
    const dep = clamp(-y / th, 0, 1),
      nz = fbm(x * 2.3 + ph2, z * 2.3 + y * 2 + ph);
    let m = moss * sm(0.2, 0.75, dep) * sm(0.3, 0.6, nz);
    if (top) m = Math.max(m, moss * 0.7 * sm(0.75, 1, rr) * sm(0.55, 0.72, nz));
    const u = mud * sm(0.45, 1, dep);
    c.copy(base).lerp(MOSS, Math.min(0.85, m)).lerp(MUD, Math.min(0.8, u * 0.9));
    let b = 1;
    if (top) b *= 1 + wear * (1 - rr) * (1 - rr);
    b *= 1 + chip * 0.18;
    b *= 0.92 + 0.16 * fbm(x * 6 + ph, z * 6 + y * 4);
    col[i * 3] = c.r * b;
    col[i * 3 + 1] = c.g * b;
    col[i * 3 + 2] = c.b * b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Tảng đá tròn mòn: bán kính ngang ~r, dẹt theo flat; tâm ở gốc, đáy phẳng ở y = -r*flat*0.55 (đặt tâm thấp hơn mặt đất để chìm).
 * @param o { tint, moss }
 */
export function roughRock(r, K, o = {}) {
  const { tint = null, moss = 0.7, flat = K.r(0.5, 0.72), detail = 2 } = o;
  const g0 = new THREE.IcosahedronGeometry(1, detail);
  g0.deleteAttribute('normal');
  g0.deleteAttribute('uv');
  const g = mergeVertices(g0, 1e-5);
  g0.dispose();
  const P = g.attributes.position,
    ph = K.r(0, 50),
    ex = K.r(0.85, 1.25),
    ez = K.r(0.8, 1.15);
  const col = new Float32Array(P.count * 3),
    base = tint ? tint.clone() : new THREE.Color(1, 1, 1),
    c = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const vx = P.getX(i),
      vy = P.getY(i),
      vz = P.getZ(i);
    const k = 0.82 + 0.36 * fbm(vx * 1.6 + ph, vz * 1.6 + vy * 1.3 + ph * 0.5);
    let y = vy * k * flat;
    y = Math.max(y, -0.55 * flat);
    P.setXYZ(i, vx * k * ex * r, y * r, vz * k * ez * r);
    const up = sm(0.1, 0.7, vy),
      nz = fbm(vx * 2.5 + ph, vz * 2.5 - vy);
    const m = moss * up * sm(0.35, 0.6, nz),
      u = sm(0.0, -0.5, vy) * 0.8;
    c.copy(base).lerp(MOSS, Math.min(0.85, m)).lerp(MUD, u);
    const b = 0.9 + 0.2 * fbm(vx * 5 + ph, vz * 5 + vy * 5);
    col[i * 3] = c.r * b;
    col[i * 3 + 1] = c.g * b;
    col[i * 3 + 2] = c.b * b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Vật liệu đá tự nhiên: Rock Face 03 (đá nguyên khối, không vân lát) chiếu ba mặt, pháp tuyến mạnh hơn, rêu ở khe, màu đỉnh (rêu / bùn / mòn) */
export function natStoneMat(texSize, o = {}) {
  const { env = 0.55, moss = 0.6, nrm = 1.5, scale = 0.75, id = 'rock_face_03' } = o;
  return stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: env, vertexColors: true }), texSize, scale, moss, id, nrm);
}

/** Đặt hình (đã dựng ở gốc) vào thế giới: xoay quanh trục Y (yaw) + nghiêng nhẹ (rx, rz), dời tới (x, y, z) */
const _e = new THREE.Euler(),
  _q = new THREE.Quaternion(),
  _m = new THREE.Matrix4(),
  _p = new THREE.Vector3(),
  _s = new THREE.Vector3(1, 1, 1);
export function placeGeo(g, x, y, z, yaw = 0, rx = 0, rz = 0) {
  _q.setFromEuler(_e.set(rx, yaw, rz, 'YXZ'));
  g.applyMatrix4(_m.compose(_p.set(x, y, z), _q, _s));
  return g;
}

/**
 * Một bậc ghép từ vài phiến: khung bậc (tâm x,z; yaw; rộng w theo ngang, sâu dep theo chiều đi; mặt trên top).
 * Các phiến lệch cao thấp vài cm, xoay lệch, dày xuống dưới đất (chìm, không lộ đáy).
 * @returns mảng hình đã đặt vào thế giới
 */
export function stepSlabs(K, { x, z, yaw, w, dep, top, th = 0.6, tint, n = null, moss = 0.6, wear = 0.2, ground = null }) {
  const out = [],
    cnt = n || (w > 2.6 ? 4 : w > 1.9 ? 3 : w > 1.1 ? 2 : 1);
  // chia bề rộng thành cnt phần không đều
  const parts = [];
  let sum = 0;
  for (let i = 0; i < cnt; i++) {
    const v = K.r(0.75, 1.25);
    parts.push(v);
    sum += v;
  }
  let off = -w / 2;
  const sn = Math.sin(yaw),
    cs = Math.cos(yaw);
  parts.forEach((v, i) => {
    const pw = (v / sum) * w,
      cxl = off + pw / 2;
    off += pw;
    const mid = 1 - Math.abs(cxl) / (w / 2), // giữa lối mòn sáng hơn
      t = tint ? tint.clone() : stoneTint(K);
    t.multiplyScalar(0.95 + 0.12 * mid);
    const al = K.r(-0.035, 0.035),
      d2 = dep + K.r(-0.03, 0.05),
      // ngang theo (cs, -sn), dọc theo (sn, cs)
      px = x + cs * cxl + sn * al,
      pz = z - sn * cxl + cs * al;
    let ty = top + K.r(-0.025, 0.012),
      t2 = th + K.r(0, 0.1);
    if (ground) {
      // dốc ngang: phiến phía đất cao nâng lên ngang mặt đất (không bị vùi chỉ lòi một mảnh nhọn); dày xuống dưới góc thấp nhất
      let hi = -1e9,
        lo = 1e9;
      for (const [a, b] of [[0, 0], [-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const h = ground(px + cs * a * pw + sn * b * d2, pz - sn * a * pw + cs * b * d2);
        hi = Math.max(hi, h);
        lo = Math.min(lo, h);
      }
      ty = Math.max(ty, Math.min(hi + 0.015, ty + 0.35));
      t2 = Math.max(t2, ty - lo + 0.15);
    }
    const g = roughSlab(pw - K.r(0.01, 0.03), t2, d2, K, { tint: t, moss, wear: wear * (0.4 + mid), irr: 0.05, chips: K.i(1, 3) });
    placeGeo(g, px, ty, pz, yaw + K.r(-0.06, 0.06), K.r(-0.025, 0.025), K.r(-0.025, 0.025));
    out.push(g);
  });
  return out;
}
