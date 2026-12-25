/* Cáp treo vượt biển (gondola một cáp, kẹp tháo rời) từ đảo chính sang Đảo núi lớn (tây nam xa).
 *  - 2 ga: bệ bê tông, sàn chờ có lan can, khung thép mái tôn sóng, bánh xe dẫn cáp lớn quay, ray dẫn cabin,
 *    đèn ban đêm. Cabin vào ga tách khỏi cáp, chạy chậm 0.45 m/s vòng quanh bánh xe, cửa trượt mở -> đi bộ vào được.
 *  - 4 cột thép dàn cao (1 trên đảo nhỏ tây nam, 3 trên móng giữa biển), cụm puly đỡ cáp, đèn báo không lưu.
 *  - Cáp võng tự nhiên (parabol theo nhịp) giữa các điểm đỡ; 50 cabin kín cửa kính chạy vòng liên tục,
 *    lắc khi qua cột / khi tăng giảm tốc, lắc nhẹ theo gió.
 *  - Lên: bước vào cabin đang đỗ (hoặc phím E ở sân ga); ngồi trong cabin nhìn quanh bằng chuột, giữ Shift tua nhanh;
 *    tới ga bên kia cửa mở là tự bước ra sân ga (hoặc E).
 * Texture CC0: Metal Plate / Metal Plate 02 / Blue Metal Plate / Concrete Wall 008 / Concrete Floor Worn 001 /
 * Box Profile Metal Sheet (Poly Haven), Rope 001 + Surface Imperfections 003 (ambientCG). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CLEAR_CIRCLES, CLEAR_RECTS } from './route.js';
import { hAt } from './terrain.js';
import { pbr, roughDesat } from './props.js';
import { ISLE_NAMES } from './islenames.js';
import { addGrime, skirtRect } from './groundgrime.js';
import { BUILT, COL_FOOT, LEN, PIER, SA, TOWERS, U, checkFootings, colFoot, towerPlan } from './cablefoot.js';

/* ---------------- Bố cục ---------------- */
// SA (ga A, sườn tây nam dưới nhà kho), SB (ga trên sườn Đảo núi lớn), LEN (~1395 m), U (hướng A -> B), TOWERS: cablefoot.js
/** Hình học tuyến cáp (chung cho cảnh, bản đồ, đảo núi). Toạ độ ga: x dọc tuyến (về phía ga kia), z ngang (bên phải). */
export const CC = {
  ux: U.x,
  uz: U.z,
  L: LEN,
  A: { x: SA.x, z: SA.z, P: 10.4, ux: U.x, uz: U.z, name: 'Ga cáp treo ' + ISLE_NAMES.main },
  B: { x: SA.x + U.x * LEN, z: SA.z + U.z * LEN, P: 31.5, ux: -U.x, uz: -U.z, name: 'Ga cáp treo ' + ISLE_NAMES.mtn },
  hs: 3.25, // nửa khoảng cách 2 làn cáp = bán kính bánh xe dẫn cáp
  xw: -9.5, // tâm bánh xe
  xSlow: 2, // hết đoạn giảm tốc (cabin chạy chậm, cửa mở)
  xNose: 24, // mũi ga (cáp vào / ra)
  xBack: -16, // mép sau sân ga
  xEdge: 3.5, // mép trước sân ga
  W: 7.5, // nửa bề rộng sân ga
  drop: 3.0, // từ kẹp cáp xuống sàn cabin
  V: 7, // tốc độ cáp (m/s)
  vs: 0.45, // tốc độ cabin trong ga
  N: 50, // số cabin
  towers: TOWERS.map((T) => ({ ...T })), // 1 trên đảo nhỏ tây nam, 3 giữa biển (cablefoot.js)
};
const { hs, xw, xSlow, xNose, xBack, xEdge, W, drop } = CC;
const LANE = 1.0; // nửa bề rộng làn cabin trong ga
const STEP_W = 1.6; // nửa bề rộng bậc lối vào sau ga
/** toạ độ ga -> thế giới */
export function stW(S, lx, lz) {
  return [S.x + S.ux * lx - S.uz * lz, S.z + S.uz * lx + S.ux * lz];
}
/** thế giới -> toạ độ ga */
export function stL(S, x, z) {
  const dx = x - S.x,
    dz = z - S.z;
  return [dx * S.ux + dz * S.uz, -dx * S.uz + dz * S.ux];
}
const towerXZ = (T, lat = 0) => [SA.x + U.x * T.t - U.z * lat, SA.z + U.z * T.t + U.x * lat];
CC.towers.forEach((T) => {
  [T.x, T.z] = towerXZ(T);
});
/** điểm tuyến (cho bản đồ): 2 ga + các cột */
CC.line = [CC.A, ...CC.towers, CC.B].map((p) => ({ x: p.x, z: p.z }));

// để trống cây / cỏ / đá: nền ga + mũi ga + hành lang cáp thấp gần 2 ga + chân cột
{
  const rot = Math.atan2(U.z, U.x);
  for (const S of [CC.A, CC.B]) {
    const [cx, cz] = stW(S, (xBack - 7 + xNose + 3) / 2, 0);
    CLEAR_RECTS.push({ x: cx, z: cz, hx: (xNose + 3 - xBack + 7) / 2, hz: W + 3, rot });
  }
  // cáp còn thấp (< 25m trên đất) trong ~110m đầu mỗi bên
  for (const [t0, t1] of [
    [20, 125],
    [LEN - 125, LEN - 20],
  ]) {
    const [cx, cz] = [SA.x + U.x * ((t0 + t1) / 2), SA.z + U.z * ((t0 + t1) / 2)];
    CLEAR_RECTS.push({ x: cx, z: cz, hx: (t1 - t0) / 2, hz: hs + 4, rot });
  }
  for (const T of CC.towers) CLEAR_CIRCLES.push({ x: T.x, z: T.z, r: 9 });
}

/* ---------------- Vòng cáp: lấy mẫu đường đi của cabin + hồ sơ tốc độ ---------------- */
const ACC = (CC.V * CC.V - CC.vs * CC.vs) / (2 * (xNose - xSlow));
/** chiều cao cáp dọc tuyến (t: khoảng cách từ tâm ga A theo trục) — parabol võng giữa các điểm đỡ */
const SUP = [{ t: xNose, y: CC.A.P + drop }, ...CC.towers.map((T) => ({ t: T.t, y: T.y })), { t: LEN - xNose, y: CC.B.P + drop }];
function ropeY(t) {
  let i = 0;
  while (i < SUP.length - 2 && t > SUP[i + 1].t) i++;
  const a = SUP[i],
    b = SUP[i + 1],
    f = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))),
    sag = 0.031 * (b.t - a.t);
  return a.y + (b.y - a.y) * f - 4 * sag * f * (1 - f);
}
CC.ropeY = ropeY;
const LOOP = (() => {
  const X = [],
    Y = [],
    Z = [],
    VV = [],
    ST = []; // ga: 0 A, 1 B, -1 trên tuyến
  const push = (x, y, z, v, st) => {
    const n = X.length;
    if (n && Math.hypot(x - X[n - 1], z - Z[n - 1], y - Y[n - 1]) < 1e-3) return;
    X.push(x);
    Y.push(y);
    Z.push(z);
    VV.push(v);
    ST.push(st);
  };
  const vAt = (lx) => Math.min(CC.V, Math.sqrt(CC.vs * CC.vs + 2 * ACC * Math.max(0, lx - xSlow)));
  function station(S, si) {
    const y = S.P + drop;
    // vào (làn +z) từ mũi về bánh xe
    for (let lx = xNose; lx >= xw; lx -= 0.25) push(...xyz(S, lx, hs, y), vAt(lx), si);
    // vòng quanh bánh xe
    const nT = Math.ceil((Math.PI * hs) / 0.25);
    for (let k = 0; k <= nT; k++) {
      const f = (k / nT) * Math.PI;
      push(...xyz(S, xw - hs * Math.sin(f), hs * Math.cos(f), y), CC.vs, si);
    }
    // ra (làn -z)
    for (let lx = xw; lx <= xNose + 1e-6; lx += 0.25) push(...xyz(S, lx, -hs, y), vAt(lx), si);
  }
  function xyz(S, lx, lz, y) {
    const [x, z] = stW(S, lx, lz);
    return [x, y, z];
  }
  const TW = []; // s tại các cột (để lắc cabin khi qua cột)
  function line(t0, t1, lat) {
    const n = Math.ceil(Math.abs(t1 - t0) / 2);
    for (let k = 1; k < n; k++) {
      const t = t0 + ((t1 - t0) * k) / n;
      push(SA.x + U.x * t - U.z * lat, ropeY(t), SA.z + U.z * t + U.x * lat, CC.V, -1);
    }
  }
  station(CC.A, 0);
  const iAB = X.length;
  line(xNose, LEN - xNose, -hs);
  station(CC.B, 1);
  const iBA = X.length;
  line(LEN - xNose, xNose, hs);
  // độ dài tích luỹ + thời gian tích luỹ
  const n = X.length,
    S = new Float64Array(n + 1),
    T = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) {
    const j = i % n,
      d = Math.hypot(X[j] - X[i - 1], Y[j] - Y[i - 1], Z[j] - Z[i - 1]);
    S[i] = S[i - 1] + d;
    T[i] = T[i - 1] + (2 * d) / (VV[j] + VV[i - 1]);
  }
  // s tại cột trên 2 nhánh
  for (const T0 of CC.towers) {
    for (const [i0, dir] of [
      [iAB, 1],
      [iBA, -1],
    ]) {
      for (let i = i0; i < n - 1; i++) {
        const t = (X[i] - SA.x) * U.x + (Z[i] - SA.z) * U.z;
        if ((dir > 0 && t >= T0.t) || (dir < 0 && t <= T0.t)) {
          TW.push(S[i]);
          break;
        }
      }
    }
  }
  TW.sort((a, b) => a - b);
  // vùng chậm của từng ga (cửa mở): [s0, s1]
  const slow = [0, 1].map((si) => {
    let s0 = Infinity,
      s1 = -Infinity;
    for (let i = 0; i < n; i++) if (ST[i] == si && VV[i] <= CC.vs + 1e-6) ((s0 = Math.min(s0, S[i])), (s1 = Math.max(s1, S[i])));
    return [s0, s1];
  });
  return { X, Y, Z, V: VV, ST, S, T, n, len: S[n], period: T[n], TW, slow };
})();
CC.period = LOOP.period;
CC.loopLen = LOOP.len;

/** trạng thái theo thời gian vòng τ (0..period): vị trí, hướng, tốc độ, gia tốc, ga, phần trong vùng chậm */
const _st = { x: 0, y: 0, z: 0, tx: 1, tz: 0, v: 0, a: 0, s: 0, st: -1, slowS: -1, slowL: 0 };
function stateAt(tau) {
  const { S, T, X, Y, Z, V, ST, n } = LOOP;
  tau = ((tau % LOOP.period) + LOOP.period) % LOOP.period;
  let lo = 0,
    hi = n;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (T[m] <= tau) lo = m;
    else hi = m;
  }
  const i0 = lo,
    i1 = (lo + 1) % n,
    dt = T[lo + 1] - T[lo],
    f = dt > 0 ? (tau - T[lo]) / dt : 0;
  // trong một đoạn mẫu: vận tốc tuyến tính theo thời gian
  const v0 = V[i0],
    v1 = V[i1],
    ds = S[lo + 1] - S[lo],
    sf = ds > 0 ? (v0 * f * dt + 0.5 * (v1 - v0) * f * f * dt) / ds : f;
  const g = Math.max(0, Math.min(1, sf));
  _st.x = X[i0] + (X[i1] - X[i0]) * g;
  _st.y = Y[i0] + (Y[i1] - Y[i0]) * g;
  _st.z = Z[i0] + (Z[i1] - Z[i0]) * g;
  const tl = Math.hypot(X[i1] - X[i0], Z[i1] - Z[i0]) || 1;
  _st.tx = (X[i1] - X[i0]) / tl;
  _st.tz = (Z[i1] - Z[i0]) / tl;
  _st.v = v0 + (v1 - v0) * f;
  _st.a = dt > 0 ? (v1 - v0) / dt : 0;
  _st.s = S[lo] + ds * g;
  _st.st = ST[i0] == ST[i1] ? ST[i0] : -1;
  _st.slowS = -1;
  for (let k = 0; k < 2; k++) {
    const [a, b] = LOOP.slow[k];
    if (_st.s >= a - 0.01 && _st.s <= b + 0.01) {
      _st.slowS = _st.s - a;
      _st.slowL = b - a;
      _st.st = k;
    }
  }
  return _st;
}
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** độ mở cửa (0..1) theo vị trí trong vùng chậm */
const doorOpen = (st) => (st.slowS < 0 ? 0 : ss(0.15, 0.85, st.slowS) * (1 - ss(st.slowL - 1.6, st.slowL - 0.9, st.slowS)));

/* ---------------- Vật liệu CC0 ---------------- */
function mat(id, size, o = {}) {
  const t = pbr(id, size);
  const m = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.arm,
    metalnessMap: o.metal ? t.arm : null,
    aoMap: t.arm,
    roughness: o.rough ?? 1,
    metalness: o.metal ?? 0,
    color: o.color ?? 0xffffff,
    envMapIntensity: o.env ?? 0.6,
    side: o.side ?? THREE.FrontSide,
  });
  if (o.normal) m.normalScale.set(o.normal, o.normal);
  // nhám tối thiểu (không bóng loáng như nhựa)
  const rmin = o.rmin ?? 0.5,
    ds = o.desat ?? 0;
  roughDesat(m, rmin, ds);
  return m;
}

/** Vệt gỉ chảy từ mối nối: vân + màu gỉ thật (Rusty Metal 02, CC0), độ trong theo mặt nạ dọc (đậm ở mối nối, mảnh dần xuống) */
let RUST_MASK = null;
function rustStreakMat(size) {
  if (!RUST_MASK) {
    const W = 128,
      H = 256,
      c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d'),
      img = g.createImageData(W, H);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    // các dòng chảy: vị trí ngang, bề rộng, chiều dài khác nhau
    const drips = Array.from({ length: 14 }, () => ({ x: rnd() * W, w: 1.5 + rnd() * 6, l: 0.25 + rnd() * 0.75, a: 0.4 + rnd() * 0.6 }));
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = 1 - y / (H - 1); // 1 ở mép trên (mối nối)
        let a = Math.pow(v, 3) * 0.55; // quầng gỉ ngay dưới mối nối
        for (const d of drips) {
          const dx = Math.min(Math.abs(x - d.x), W - Math.abs(x - d.x));
          if (dx < d.w && 1 - v < d.l) a = Math.max(a, d.a * (1 - dx / d.w) * Math.pow(1 - (1 - v) / d.l, 0.7));
        }
        const o = (y * W + x) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = Math.round(Math.min(1, a) * 255);
        img.data[o + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    RUST_MASK = new THREE.CanvasTexture(c);
    RUST_MASK.wrapS = THREE.RepeatWrapping;
  }
  const t = pbr('rusty_metal_02', size);
  const m = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    alphaMap: RUST_MASK,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    roughness: 0.9,
    metalness: 0,
    color: 0xb07050,
  });
  return m;
}

/* ---------------- Dựng hình: gom khối theo vật liệu (toạ độ thế giới, UV hộp theo mét) ---------------- */
class Kit {
  constructor() {
    this.g = {};
  }
  add(key, geo) {
    (this.g[key] ||= []).push(geo.index ? geo.toNonIndexed() : geo);
    return geo;
  }
  /** hộp (w theo x, h theo y, d theo z) đặt bằng ma trận m */
  box(key, w, h, d, m) {
    return this.add(key, new THREE.BoxGeometry(w, h, d).applyMatrix4(m));
  }
  cyl(key, r0, r1, h, seg, m, open = false) {
    return this.add(key, new THREE.CylinderGeometry(r0, r1, h, seg, 1, open).applyMatrix4(m));
  }
  /** thanh hộp nối 2 điểm (tiết diện a x b) */
  bar(key, p, q, a, b = a) {
    const d = new THREE.Vector3().subVectors(q, p),
      l = d.length();
    if (l < 1e-4) return;
    const m = new THREE.Matrix4().lookAt(p, q, Math.abs(d.y) / l > 0.99 ? _X : _Y);
    m.setPosition(p.clone().add(q).multiplyScalar(0.5));
    return this.add(key, new THREE.BoxGeometry(a, b, l).applyMatrix4(m));
  }
  /** ống tròn nối 2 điểm */
  tube(key, p, q, r, seg = 8) {
    const d = new THREE.Vector3().subVectors(q, p),
      l = d.length();
    if (l < 1e-4) return;
    const g = new THREE.CylinderGeometry(r, r, l, seg, 1, true).rotateX(Math.PI / 2);
    const m = new THREE.Matrix4().lookAt(p, q, Math.abs(d.y) / l > 0.99 ? _X : _Y);
    m.setPosition(p.clone().add(q).multiplyScalar(0.5));
    return this.add(key, g.applyMatrix4(m));
  }
  build(mats, uvScale = {}, parent, opt = {}) {
    const out = {};
    for (const k in this.g) {
      let g = mergeGeometries(this.g[k].map((x) => (x.attributes.uv ? x : x)), false);
      if (!opt.keepUV || !opt.keepUV.includes(k)) g = boxUV(g, uvScale[k] || 2);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]);
      m.castShadow = opt.noShadow && opt.noShadow.includes(k) ? false : true;
      m.receiveShadow = true;
      m.name = 'cable-' + k;
      parent.add(m);
      out[k] = m;
    }
    return out;
  }
}
const _X = new THREE.Vector3(1, 0, 0),
  _Y = new THREE.Vector3(0, 1, 0);
/** UV hộp theo mét (giữ pháp tuyến phẳng từng mặt) */
/** trục Y cục bộ theo hướng d: trả 3 vector cơ sở (x, y=d, z) */
function basisY(d) {
  const t = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const x = new THREE.Vector3().crossVectors(d, t).normalize(),
    z = new THREE.Vector3().crossVectors(x, d).normalize();
  return [x, d, z];
}
/** UV hộp theo mét nhưng giữ pháp tuyến mượt sẵn có (đệm bo tròn, ống thép) */
function keepNormalUV(g, scale) {
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position,
    nn = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    // chọn mặt chiếu theo pháp tuyến trung bình của tam giác (không xé vân giữa tam giác)
    let ax = 0,
      ay = 0,
      az = 0;
    for (let k = 0; k < 3; k++) ((ax += nn.getX(i + k)), (ay += nn.getY(i + k)), (az += nn.getZ(i + k)));
    ((ax = Math.abs(ax)), (ay = Math.abs(ay)), (az = Math.abs(az)));
    for (let k = i; k < i + 3; k++) {
      let u, v;
      if (ax >= ay && ax >= az) ((u = p.getZ(k)), (v = p.getY(k)));
      else if (ay >= az) ((u = p.getX(k)), (v = p.getZ(k)));
      else ((u = p.getX(k)), (v = p.getY(k)));
      uv[k * 2] = u / scale;
      uv[k * 2 + 1] = v / scale;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function boxUV(g, scale) {
  g = g.index ? g.toNonIndexed() : g;
  g.computeVertexNormals();
  const p = g.attributes.position,
    nn = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(nn.getX(i)),
      ay = Math.abs(nn.getY(i)),
      az = Math.abs(nn.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) ((u = p.getZ(i)), (v = p.getY(i)));
    else if (ay >= az) ((u = p.getX(i)), (v = p.getZ(i)));
    else ((u = p.getX(i)), (v = p.getY(i)));
    uv[i * 2] = u / scale;
    uv[i * 2 + 1] = v / scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const M4 = () => new THREE.Matrix4();
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------------- Ga ---------------- */
/** ma trận toạ độ ga -> thế giới */
function stMatrix(S) {
  return new THREE.Matrix4().makeRotationY(Math.atan2(-S.uz, S.ux)).setPosition(S.x, 0, S.z);
}
/** mặt sàn đi bộ trong ga (null nếu ngoài ga) */
function stationFloor(S, x, z) {
  const [lx, lz] = stL(S, x, z),
    P = S.P,
    az = Math.abs(lz);
  if (lx >= xBack && lx <= xEdge && az <= W + 0.05) {
    if (lx >= xw) {
      if (az < hs - LANE) return P + 0.9; // bệ máy giữa
      if (az <= hs + LANE) return P - 0.18; // làn cabin
      return P;
    }
    const r = Math.hypot(lx - xw, lz);
    if (r < hs - LANE) return P + 0.9;
    if (r <= hs + LANE) return P - 0.18;
    return P;
  }
  // bậc lối vào phía sau
  if (lx < xBack && lx > xBack - S.stepN * 0.4 && az < STEP_W) {
    const i = Math.floor((xBack - lx) / 0.4);
    return Math.max(P - (i + 1) * S.stepR, hAt(x, z));
  }
  return null;
}

function buildStation(S, kit, lights) {
  const M = stMatrix(S),
    P = S.P,
    yR = P + 6.4, // đỉnh cột / dầm mái
    yRope = P + drop;
  const at = (lx, y, lz) => V3(lx, y, lz).applyMatrix4(M);
  const place = (lx, y, lz, ry = 0) => M4().makeRotationY(ry).setPosition(lx, y, lz).premultiply(M);
  const gAt = (lx, lz) => hAt(...stW(S, lx, lz));
  // đất thấp nhất dưới bệ
  let gmin = 1e9;
  for (let lx = xBack; lx <= xEdge; lx += 2) for (let lz = -W; lz <= W; lz += 2) gmin = Math.min(gmin, gAt(lx, lz));
  // bậc sau: từ sàn xuống đất
  const gBack = gAt(xBack - 1.5, 0);
  S.stepN = Math.max(1, Math.min(8, Math.ceil((P - gBack) / 0.19)));
  S.stepR = (P - Math.min(P - 0.1, gBack)) / S.stepN;
  const segs = [],
    circles = [];
  const seg = (x0, z0, x1, z1, top, bot = P - 1.6, r = 0.08) => {
    const [ax, az] = stW(S, x0, z0),
      [bx, bz] = stW(S, x1, z1);
    segs.push({ ax, az, bx, bz, r, top, bot });
  };

  /* bệ bê tông + sàn */
  const yb = gmin - 1.2,
    LX = xEdge - xBack;
  kit.box('wall', LX, P - 0.28 - yb, 2 * W, place(xBack + LX / 2, (P - 0.28 + yb) / 2, 0));
  // sàn hai bên (dày 0.28, mặt ở P)
  for (const sd of [-1, 1]) kit.box('floor', LX, 0.28, W - hs - LANE, place(xBack + LX / 2, P - 0.14, (sd * (W + hs + LANE)) / 2));
  // sàn sau: chữ nhật trừ nửa hình tròn quanh bánh xe (đùn xuống 0.28)
  {
    const R = hs + LANE,
      sh = new THREE.Shape();
    sh.moveTo(xBack, -R);
    sh.lineTo(xw, -R);
    sh.absarc(xw, 0, R, -Math.PI / 2, -Math.PI * 1.5, true);
    sh.lineTo(xBack, R);
    sh.lineTo(xBack, -R);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.28, bevelEnabled: false, curveSegments: 40 });
    g.deleteAttribute('normal');
    g.rotateX(Math.PI / 2).translate(0, P, 0);
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    kit.add('floor', g.applyMatrix4(M));
  }
  // làn cabin (thấp 0.18): thẳng + nửa vành khuyên quanh bánh xe
  for (const sd of [-1, 1]) kit.box('lane', xEdge - xw, 0.1, 2 * LANE, place((xEdge + xw) / 2, P - 0.23, sd * hs));
  {
    const g = new THREE.RingGeometry(hs - LANE, hs + LANE, 40, 1, Math.PI / 2, Math.PI);
    g.rotateX(-Math.PI / 2);
    kit.add('lane', g.translate(xw, P - 0.18, 0).applyMatrix4(M));
  }
  // bệ máy giữa: khối bê tông thấp + nửa trụ tròn sau
  kit.box('wall', xEdge - xw, 0.9 + 0.2, 2 * (hs - LANE), place((xEdge + xw) / 2, P + 0.35, 0));
  kit.cyl('wall', hs - LANE, hs - LANE, 1.1, 24, place(xw, P + 0.35, 0));
  // vạch vàng an toàn dọc mép làn
  for (const sd of [-1, 1]) for (const e of [hs + LANE - 0.07, hs - LANE + 0.07]) kit.box('paint', xEdge - xw - 0.1, 0.012, 0.1, place((xEdge + xw) / 2, P + 0.006 + (e < hs ? 0.9 : 0), sd * e));
  // mép trước sân: gờ vàng
  for (const sd of [-1, 1]) kit.box('paint', 0.12, 0.012, W - hs - LANE, place(xEdge - 0.08, P + 0.006, (sd * (W + hs + LANE)) / 2));
  // bậc lối vào phía sau
  for (let i = 0; i < S.stepN; i++) {
    const y = P - (i + 1) * S.stepR,
      lx = xBack - (i + 0.5) * 0.4;
    kit.box('floor', 0.4, y - yb, 2 * STEP_W, place(lx, (y + yb) / 2, 0));
  }
  // va chạm bệ máy giữa
  seg(xEdge + 0.3, -(hs - LANE), xw, -(hs - LANE), P + 2.5, P - 1, 0.05);
  seg(xEdge + 0.3, hs - LANE, xw, hs - LANE, P + 2.5, P - 1, 0.05);
  circles.push({ ...xzOf(S, xw, 0), r: hs - LANE, y: P - 1 });

  /* lan can thép: mép ngoài, mép sau (chừa lối vào), mép trước ở sân hai bên */
  const rail = (x0, z0, x1, z1) => {
    const p = at(x0, 0, z0),
      q = at(x1, 0, z1),
      L = p.distanceTo(q),
      n = Math.max(1, Math.round(L / 1.4));
    for (let k = 0; k <= n; k++) {
      const f = k / n,
        lx = x0 + (x1 - x0) * f,
        lz = z0 + (z1 - z0) * f;
      kit.box('steel', 0.06, 1.1, 0.06, place(lx, P + 0.55, lz));
    }
    for (const y of [P + 1.1, P + 0.58, P + 0.12]) kit.tube('steel', at(x0, y, z0), at(x1, y, z1), y > P + 1 ? 0.03 : 0.018, 8);
    // kính an toàn giữa 2 thanh dưới
    kit.box('glassP', Math.hypot(x1 - x0, z1 - z0), 0.92, 0.012, place((x0 + x1) / 2, P + 0.6, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0)));
    seg(x0, z0, x1, z1, P + 1.15);
  };
  for (const sd of [-1, 1]) {
    rail(xBack, sd * W, xEdge, sd * W);
    rail(xEdge, sd * W, xEdge, sd * (hs + LANE + 0.05));
    rail(xBack, sd * W, xBack, sd * (STEP_W + 0.05));
  }
  // chặn làn cabin ở mép trước (cabin ra khỏi ga, sàn kết thúc)
  for (const sd of [-1, 1]) seg(xEdge + 0.2, sd * (hs - LANE), xEdge + 0.2, sd * (hs + LANE), P + 2.5, P - 1.6, 0.1);

  /* khung thép: cột hộp, dầm dọc, dầm ngang, giằng chéo, mái tôn sóng 2 mái */
  const colX = [xBack, xw, -3, xEdge, 10, 17, 24.5],
    zc = W + 0.25;
  for (const cx of colX) {
    for (const sd of [-1, 1]) {
      // cột ngoài mũi ga đứng trên móng bê tông: đáy móng theo đất thấp nhất dưới cả đáy, mặt móng nhô trên đất cao nhất
      const F = cx > xEdge + 0.1 ? colFoot(S, cx, sd * zc) : null,
        y0 = F ? F.top : P;
      kit.box('steel', 0.36, yR - y0, 0.36, place(cx, (yR + y0) / 2, sd * zc));
      if (F) {
        kit.box('wall', 2 * COL_FOOT, F.top - F.bot, 2 * COL_FOOT, place(cx, (F.top + F.bot) / 2, sd * zc));
        circles.push({ ...xzOf(S, cx, sd * zc), r: 0.55 });
        BUILT.push({ name: `${S === CC.A ? 'ga A' : 'ga B'} cột mũi x${cx} ${sd < 0 ? 'trái' : 'phải'}`, cx: S.x, cz: S.z, ux: S.ux, uz: S.uz, lx: cx, lz: sd * zc, h: COL_FOOT, bot: F.bot, top: F.top });
      }
    }
    // dầm ngang chữ I (bản cánh + bụng)
    kit.box('steel', 0.3, 0.04, 2 * zc + 0.4, place(cx, yR + 0.24, 0));
    kit.box('steel', 0.3, 0.04, 2 * zc + 0.4, place(cx, yR - 0.24, 0));
    kit.box('steel', 0.03, 0.48, 2 * zc + 0.4, place(cx, yR, 0));
    // vì kèo tam giác đỡ mái
    for (const sd of [-1, 1]) {
      kit.bar('steel', at(cx, yR + 0.24, sd * zc), at(cx, yR + 1.25, 0), 0.14, 0.14);
      kit.bar('steel', at(cx, yR + 0.24, (sd * zc) / 2), at(cx, yR + 0.24 + (1.0 * 1) / 2, (sd * zc) / 2), 0.08, 0.08);
    }
    // đèn dưới dầm ngang (2 bên sân)
    if (cx <= xEdge + 0.1) for (const sd of [-1, 1]) kit.box('lamp', 0.16, 0.06, 1.3, place(cx + 0.35, yR - 0.3, sd * (W - 1.4)));
  }
  const x0 = xBack - 0.5,
    x1 = 25.3;
  for (const z of [-zc, 0, zc]) {
    kit.box('steel', x1 - x0, 0.42, 0.26, place((x0 + x1) / 2, yR + (z ? 0 : 1.15), z));
  }
  // giằng chéo mặt bên giữa các cột
  for (let k = 0; k < colX.length - 1; k++) {
    const a = colX[k],
      b = colX[k + 1];
    for (const sd of [-1, 1]) {
      const ya = a > xEdge + 0.1 ? gAt(a, sd * zc) + 1.5 : P + 2.6,
        yb2 = b > xEdge + 0.1 ? gAt(b, sd * zc) + 1.5 : P + 2.6;
      kit.bar('steel', at(a, yR - 0.3, sd * zc), at(b, Math.max(ya, yb2, P + 2.6), sd * zc), 0.1, 0.1);
      kit.bar('steel', at(b, yR - 0.3, sd * zc), at(a, Math.max(ya, yb2, P + 2.6), sd * zc), 0.1, 0.1);
    }
  }
  // mái tôn: 2 mái dốc ~9°, chìa ra ngoài 0.6m
  for (const sd of [-1, 1]) {
    const w = zc + 0.7,
      ang = Math.atan2(1.0, zc);
    const m = M4()
      .makeRotationX(sd * ang)
      .setPosition((x0 + x1) / 2, yR + 0.5 + 0.55, (sd * w) / 2)
      .premultiply(M);
    kit.box('roof', x1 - x0 + 0.8, 0.06, w / Math.cos(ang), m);
    // máng xối
    kit.box('steel', x1 - x0 + 0.8, 0.12, 0.14, place((x0 + x1) / 2, yR + 0.42, sd * (w + 0.02)));
  }
  // vách sau phía trên lối vào (tấm tôn che gió) + biển tên ga
  kit.box('roof', 0.06, 1.4, 2 * zc, place(x0 + 0.03, yR + 0.25, 0));

  /* ray dẫn cabin (theo đường đi trong ga + đoạn giảm tốc) treo từ dầm mái */
  {
    const yr = yRope + 0.42,
      pts = [];
    for (let lx = xNose + 0.5; lx >= xw; lx -= 1.5) pts.push([lx, hs]);
    for (let k = 0; k <= 14; k++) {
      const f = (k / 14) * Math.PI;
      pts.push([xw - hs * Math.sin(f), hs * Math.cos(f)]);
    }
    for (let lx = xw; lx <= xNose + 0.6; lx += 1.5) pts.push([lx, -hs]);
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, az] = pts[k],
        [bx, bz] = pts[k + 1];
      kit.bar('steel', at(ax, yr, az), at(bx, yr, bz), 0.12, 0.2);
    }
    // thanh treo ray mỗi ~3m
    for (let k = 0; k < pts.length; k += 2) {
      const [lx, lz] = pts[k];
      kit.box('steel', 0.06, yR - 0.25 - yr, 0.06, place(lx, (yR - 0.25 + yr) / 2, lz));
    }
  }
  /* bánh xe dẫn cáp: trụ đứng từ bệ máy + hộp số; bánh xe riêng (quay) */
  kit.cyl('steel', 0.32, 0.38, yRope - 0.35 - (P + 0.9), 16, place(xw, (yRope - 0.35 + P + 0.9) / 2, 0));
  kit.box('green', 1.7, 0.9, 1.5, place(xw, P + 1.35, 0));
  // động cơ + hộp số trên bệ máy
  kit.box('green', 2.6, 1.0, 1.2, place(-3.4, P + 1.4, 0));
  kit.cyl('green', 0.45, 0.45, 1.6, 20, M4().makeRotationZ(Math.PI / 2).setPosition(-0.9, P + 1.45, 0).premultiply(M));
  kit.cyl('steel', 0.12, 0.12, 0.8, 12, M4().makeRotationZ(Math.PI / 2).setPosition(-4.9, P + 1.4, 0).premultiply(M));
  // puly dẫn hướng cáp ở mũi ga (2 làn)
  for (const sd of [-1, 1]) {
    kit.box('steel', 3.2, 0.25, 0.3, place(xNose - 0.5, yRope + 0.55, sd * hs));
    kit.box('steel', 0.2, yR - yRope - 0.6, 0.2, place(xNose - 0.5, (yR + yRope + 0.5) / 2, sd * hs));
  }
  /* buồng điều khiển (tường bê tông thấp + kính) trên sân bên ra, gần phía sau */
  {
    const bx0 = -8,
      bx1 = -5.4,
      bz0 = -W,
      bz1 = -5.45,
      h = 2.6;
    const cxb = (bx0 + bx1) / 2,
      czb = (bz0 + bz1) / 2;
    kit.box('wall', bx1 - bx0, 1.0, bz1 - bz0, place(cxb, P + 0.5, czb));
    kit.box('glassP', bx1 - bx0 - 0.04, h - 1.05, bz1 - bz0 - 0.04, place(cxb, P + 1.0 + (h - 1.0) / 2, czb));
    kit.box('roof', bx1 - bx0 + 0.3, 0.1, bz1 - bz0 + 0.3, place(cxb, P + h + 0.05, czb));
    for (const [a, b] of [
      [bx0, bz1],
      [bx1, bz1],
    ])
      kit.box('steel', 0.08, h - 1.0, 0.08, place(a, P + 1.0 + (h - 1.0) / 2, b));
    kit.box('lamp', 0.8, 0.04, 0.5, place(cxb, P + h - 0.03, czb));
    seg(bx0, bz1, bx1, bz1, P + 3);
    seg(bx0, bz1, bx0, bz0, P + 3);
    seg(bx1, bz1, bx1, bz0, P + 3);
  }
  /* ghế chờ thép trên sân hai bên */
  for (const sd of [-1, 1])
    for (const bx of sd < 0 ? [-12.6, -1.2] : [-12.6, -6.2]) {
      const z = sd * (W - 0.55);
      kit.box('steel', 1.8, 0.05, 0.42, place(bx, P + 0.45, z));
      kit.box('steel', 1.8, 0.4, 0.05, place(bx, P + 0.72, z + sd * 0.2));
      for (const e of [-0.8, 0.8]) kit.box('steel', 0.05, 0.45, 0.4, place(bx + e, P + 0.22, z));
      seg(bx - 0.9, z, bx + 0.9, z, P + 0.5, P - 1.6, 0.25);
    }
  // nguồn sáng ban đêm (1 đèn điểm dùng chung, dời theo ga gần máy quay)
  lights.push(at(-5, yR - 0.9, 0));
  // biển tên ga (CanvasTexture) phía sau, trên lối vào
  return { segs, circles, M, yR };
}
const xzOf = (S, lx, lz) => {
  const [x, z] = stW(S, lx, lz);
  return { x, z };
};

/* ---------------- Cột thép dàn ---------------- */
/** Mặt ngoài của thanh hộp p->q (cùng hệ trục với Kit.bar / Matrix4.lookAt): trả các mặt có pháp tuyến hướng ra (out) */
function barFaces(p, q, a, out) {
  const z = V3().subVectors(p, q).normalize(),
    up = Math.abs(z.y) > 0.99 ? _X : _Y,
    x = V3().crossVectors(up, z).normalize(),
    y = V3().crossVectors(z, x);
  const res = [];
  for (const [n, t] of [
    [x, y],
    [x.clone().negate(), y],
    [y, x],
    [y.clone().negate(), x],
  ])
    if (n.dot(out) > 0.2) res.push({ n, t, off: a / 2 });
  return res;
}
/** Nút chân cột tại điểm P trên thanh chân (dọc d = hướng xuống theo chân): bản mã + 4 bulông mỗi mặt ngoài,
 *  vệt gỉ chảy xuống từ mối nối (dài ngẫu nhiên) */
function legNode(kit, P, d, faces, seed, rust = true) {
  for (const f of faces) {
    const c = P.clone().addScaledVector(f.n, f.off);
    // bản mã (tấm thép ốp mặt ngoài)
    const mP = M4().makeBasis(f.t, d.clone().negate(), f.n).setPosition(c.clone().addScaledVector(f.n, 0.008));
    kit.add('tower', new THREE.BoxGeometry(0.46, 0.5, 0.016).applyMatrix4(mP));
    // bulông đầu lục giác
    for (const [u, v] of [
      [-0.12, -0.13],
      [0.12, -0.13],
      [-0.12, 0.13],
      [0.12, 0.13],
    ]) {
      const b = c.clone().addScaledVector(f.t, u).addScaledVector(d, v).addScaledVector(f.n, 0.016 + 0.014);
      const mB = M4().makeBasis(f.t, f.n, d).setPosition(b);
      kit.add('bolt', new THREE.CylinderGeometry(0.026, 0.026, 0.028, 6).applyMatrix4(mB));
      kit.add('bolt', new THREE.CylinderGeometry(0.012, 0.012, 0.05, 6).applyMatrix4(M4().makeBasis(f.t, f.n, d).setPosition(b.clone().addScaledVector(f.n, 0.02))));
    }
    if (!rust) continue;
    // vệt gỉ: dải dọc theo mặt chân, bắt đầu dưới bản mã, mờ dần xuống dưới
    const r = Math.abs(Math.sin(seed * 12.9898 + f.off * 78.233 + c.x * 0.37) * 43758.5453) % 1,
      L = 0.7 + r * 1.6,
      w = 0.2 + r * 0.08,
      top = c.clone().addScaledVector(f.n, 0.004).addScaledVector(d, 0.2 + r * 0.1),
      g = new THREE.PlaneGeometry(w, L);
    g.translate(0, -L / 2, 0);
    g.applyMatrix4(M4().makeBasis(f.t, d.clone().negate(), f.n).setPosition(top));
    // UV: u ngang, v từ 1 (mép mối nối) -> 0 (đầu vệt); lệch u ngẫu nhiên để mỗi vệt khác nhau
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + r * 0.5);
    kit.add('rust', g);
  }
}
function buildTower(T, kit, sheaves) {
  const yTop = T.y - 0.75, // đỉnh dàn (dưới cụm puly)
    islet = T.foot == 'islet',
    plan = islet ? towerPlan(T) : null, // chân trên sườn dốc: trụ móng + nối chân theo đất (cablefoot.js)
    ground = islet ? hAt(T.x, T.z) : -4.5;
  const yBase = islet ? plan.yBase : 3.2; // mặt móng (cao nhất) = chân dàn bắt đầu
  const rot = Math.atan2(-U.z, U.x),
    M = M4().makeRotationY(rot).setPosition(T.x, 0, T.z);
  const at = (lx, y, lz) => V3(lx, y, lz).applyMatrix4(M);
  const place = (lx, y, lz) => M4().setPosition(lx, y, lz).premultiply(M);
  const H = yTop - yBase,
    b0 = islet ? plan.b0 : Math.max(3.2, H * 0.11), // nửa bề rộng chân
    b1 = 1.05; // nửa bề rộng đỉnh
  const half = (y) => b0 + (b1 - b0) * Math.pow((y - yBase) / H, 0.8);
  // móng: trên đảo -> 4 trụ bê tông cao thấp theo sườn; giữa biển -> trụ giếng chìm + gờ chống va
  const C4 = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  if (islet) {
    plan.legs.forEach((L, i) => {
      // trụ móng: đáy dưới đất thấp nhất EMBED, mặt nhô trên đất cao nhất; vát mép trên (đầu trụ 1.4 m) cho đỡ thô
      kit.box('wall', 2 * PIER, L.top - 0.12 - L.bot, 2 * PIER, place(L.lx, (L.top - 0.12 + L.bot) / 2, L.lz));
      kit.box('wall', 2 * PIER - 0.2, 0.12, 2 * PIER - 0.2, place(L.lx, L.top - 0.06, L.lz));
      // bản đế thép + 4 bulông neo
      kit.box('steel', 0.7, 0.04, 0.7, place(L.lx, L.top + 0.02, L.lz));
      for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.cyl('bolt', 0.025, 0.025, 0.14, 6, place(L.lx + p * 0.26, L.top + 0.09, L.lz + q * 0.26));
      // chân thấp: thanh nối dài theo đúng độ loe chân, từ mặt trụ lên chân dàn ở yBase + giằng ngang về 2 chân kề
      if (yBase - L.top > 0.05) {
        const pa = at(L.lx, L.top + 0.04, L.lz),
          pb = at(L.a * b0, yBase, L.b * b0);
        kit.bar('tower', pa, pb, 0.3, 0.3);
        if (yBase - L.top > 1.6) {
          const m = pa.clone().lerp(pb, 0.5);
          for (const [na, nb] of [[-L.a, L.b], [L.a, -L.b]]) kit.bar('tower', m, at(na * b0 * 0.5 + L.a * b0 * 0.5, yBase, nb * b0 * 0.5 + L.b * b0 * 0.5), 0.1, 0.1);
        }
      }
      // thanh giằng ngang chân dàn ở mặt móng chung (nối chân này sang chân kề theo chiều kim đồng hồ)
      const [na, nb] = C4[(i + 1) % 4];
      kit.bar('tower', at(L.a * b0, yBase + 0.07, L.b * b0), at(na * b0, yBase + 0.07, nb * b0), 0.14, 0.14);
      BUILT.push({ name: `cột ${CC.towers.indexOf(T) + 1} chân ${i + 1}`, cx: T.x, cz: T.z, ux: U.x, uz: U.z, lx: L.lx, lz: L.lz, h: PIER, bot: L.bot, top: L.top });
    });
  } else {
    kit.cyl('wall', b0 + 1.6, b0 + 2.2, 3.2 + 9, 32, place(0, yBase - (3.2 + 9) / 2, 0));
    BUILT.push({ name: `cột ${CC.towers.indexOf(T) + 1} (giếng chìm giữa biển)`, cx: T.x, cz: T.z, ux: U.x, uz: U.z, lx: 0, lz: 0, h: b0 + 2.2, r: b0 + 2.2, bot: yBase - 3.2 - 9, top: yBase });
    kit.cyl('steel', b0 + 1.75, b0 + 1.75, 0.35, 32, place(0, 1.2, 0), true);
    // thang lên móng
    kit.box('steel', 0.05, 4.4, 0.5, place(b0 + 2.25, 1.0, 0));
  }
  // chân cột (4 thanh nghiêng) + thanh giằng ngang + giằng chéo chữ X mỗi tầng
  const levels = [];
  for (let y = yBase, k = 0; y < yTop - 0.1; k++) {
    levels.push(y);
    y += Math.max(2.4, 6.5 - k * 0.45);
  }
  levels.push(yTop);
  const C = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let i = 0; i < levels.length - 1; i++) {
    const ya = levels[i],
      yb = levels[i + 1],
      ha = half(ya),
      hb = half(yb);
    for (let c = 0; c < 4; c++) {
      const [ax, az] = C[c],
        [bx, bz] = C[(c + 1) % 4];
      kit.bar('tower', at(ax * ha, ya, az * ha), at(ax * hb, yb, az * hb), 0.3, 0.3);
      {
        const pa = at(ax * ha, ya, az * ha),
          pb = at(ax * hb, yb, az * hb),
          out = at(ax, 0, az).sub(at(0, 0, 0)).normalize(),
          d = V3().subVectors(pa, pb).normalize();
        // nút trên (nơi thanh ngang + giằng chéo gặp chân): bản mã + bulông + vệt gỉ chảy xuống
        legNode(kit, pb, d, barFaces(pb, pa, 0.3, out), T.t + i * 7 + c * 3, i < levels.length - 2);
        if (i == 0) legNode(kit, pa.clone().addScaledVector(d, -0.35), d, barFaces(pb, pa, 0.3, out), T.t + c, false);
      }
      // thanh ngang + chéo X trên mặt
      kit.bar('tower', at(ax * hb, yb, az * hb), at(bx * hb, yb, bz * hb), 0.14, 0.14);
      kit.bar('tower', at(ax * ha, ya, az * ha), at(bx * hb, yb, bz * hb), 0.1, 0.1);
      kit.bar('tower', at(bx * ha, ya, bz * ha), at(ax * hb, yb, az * hb), 0.1, 0.1);
    }
  }
  // xà ngang đỉnh (2 thanh hộp) + chân đỡ cụm puly
  const arm = hs + 1.0;
  for (const dx of [-0.7, 0.7]) kit.box('tower', 0.4, 0.6, 2 * arm, place(dx, yTop + 0.05, 0));
  for (const sd of [-1, 1]) {
    kit.bar('tower', at(-b1, yTop - 2.6, sd * b1), at(0, yTop - 0.2, sd * arm), 0.16, 0.16);
    kit.bar('tower', at(b1, yTop - 2.6, sd * b1), at(0, yTop - 0.2, sd * arm), 0.16, 0.16);
  }
  // cụm puly (8 bánh mỗi bên) dưới cáp: dầm + bánh xe (InstancedMesh quay)
  for (const sd of [-1, 1]) {
    const lz = sd * hs;
    kit.box('tower', 4.6, 0.18, 0.14, place(0, T.y - 0.5, lz + 0.22));
    kit.box('tower', 4.6, 0.18, 0.14, place(0, T.y - 0.5, lz - 0.22));
    kit.box('tower', 0.5, 0.55, 0.6, place(0, T.y - 0.65, lz));
    for (let k = 0; k < 8; k++) {
      const lx = -2.1 + k * 0.6,
        t = T.t + lx,
        y = ropeY(t) - 0.2;
      sheaves.push({ p: at(lx, y, lz), rot, dir: sd });
    }
  }
  // sàn công tác + lan can quanh đỉnh
  kit.box('grate', 2 * b1 + 1.6, 0.06, 2 * arm, place(0, yTop - 1.2, 0));
  for (const sd of [-1, 1]) {
    kit.tube('tower', at(-b1 - 0.8, yTop - 0.1, sd * arm), at(b1 + 0.8, yTop - 0.1, sd * arm), 0.03);
    kit.tube('tower', at(sd * (b1 + 0.8), yTop - 0.1, -arm), at(sd * (b1 + 0.8), yTop - 0.1, arm), 0.03);
  }
  // thang leo dọc 1 chân
  {
    const L0 = islet ? plan.legs[0] : { lx: -b0, lz: -b0, top: yBase }, // chân (-1, -1)
      p0 = at(L0.lx + 0.05, L0.top + 0.05, L0.lz - 0.35),
      p1 = at(-b1 + 0.05, yTop - 1.2, -b1 - 0.35);
    kit.bar('tower', p0, p1, 0.05, 0.05);
    const off = V3(0.45, 0, 0).applyMatrix4(M4().makeRotationY(rot));
    kit.bar('tower', p0.clone().add(off), p1.clone().add(off), 0.05, 0.05);
  }
  return { top: at(0, yTop + 0.5, 0), legs: islet ? plan.legs.map((L) => V3(L.x, 0, L.z)) : C.map(([a, b]) => at(a * b0, 0, b * b0)), b0, ground, foot: T.foot };
}

/* ---------------- Cabin ---------------- */
const CA = 1.05, // nửa dài
  CB = 0.82, // nửa rộng
  CR = 0.32, // bán kính góc
  DOOR = 0.55; // nửa bề rộng ô cửa (bên trái = -z)
const Y_FLOOR = -drop, // sàn cabin (cục bộ, gốc = kẹp cáp)
  Y_WIN = -2.05,
  Y_TOP = -1.22,
  Y_ROOF = -0.82;
/** chu vi hình chữ nhật bo góc (mặt bằng), ngược chiều kim đồng hồ nhìn từ trên */
function outline(sc = 1) {
  const pts = [],
    nC = 7;
  const corners = [
    [CA - CR, CB - CR, 0],
    [-(CA - CR), CB - CR, Math.PI / 2],
    [-(CA - CR), -(CB - CR), Math.PI],
    [CA - CR, -(CB - CR), (3 * Math.PI) / 2],
  ];
  for (const [cx, cz, a0] of corners)
    for (let k = 0; k <= nC; k++) {
      const a = a0 + (k / nC) * (Math.PI / 2);
      pts.push([(cx + Math.cos(a) * CR) * sc, (cz + Math.sin(a) * CR) * sc]);
    }
  // chèn điểm mép ô cửa trên cạnh trái (z = -CB) để cắt khe cửa gọn
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length];
    out.push(p);
    if (p[1] < -CB * sc + 1e-3 && q[1] < -CB * sc + 1e-3 && p[0] < q[0]) {
      for (const x of [-DOOR, -DOOR / 2, 0, DOOR / 2, DOOR].map((v) => v * sc)) if (x > p[0] + 1e-3 && x < q[0] - 1e-3) out.push([x, -CB * sc]);
    }
  }
  return out;
}
/** dải vách theo các hàng y (mỗi hàng 1 tỉ lệ thu nhỏ); skip(x,z,y) -> bỏ ô vách (khe cửa) */
function band(rows, skip) {
  const ring = rows.map(([y, s]) => outline(s).map(([x, z]) => [x, y, z]));
  const pos = [],
    uv = [];
  const n = ring[0].length;
  for (let r = 0; r < rows.length - 1; r++)
    for (let i = 0; i < n; i++) {
      const a = ring[r][i],
        b = ring[r][(i + 1) % n],
        c = ring[r + 1][(i + 1) % n],
        d = ring[r + 1][i];
      const mx = (a[0] + b[0]) / 2,
        mz = (a[2] + b[2]) / 2,
        my = (a[1] + d[1]) / 2;
      if (skip && skip(mx, mz, my)) continue;
      pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      const u0 = (i / n) * 7.4,
        u1 = ((i + 1) / n) * 7.4;
      uv.push(u0, a[1], u1, b[1], u1, c[1], u0, a[1], u1, c[1], u0, d[1]);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.map((v) => v / 1.6), 2));
  g.computeVertexNormals();
  return g;
}
/** nắp phẳng theo chu vi (y, tỉ lệ), up: hướng pháp tuyến lên */
function cap(y, s, up) {
  const o = outline(s),
    pos = [],
    uv = [];
  for (let i = 0; i < o.length; i++) {
    const a = o[i],
      b = o[(i + 1) % o.length];
    const tri = up ? [[0, 0], b, a] : [[0, 0], a, b];
    for (const [x, z] of tri) {
      pos.push(x, y, z);
      uv.push(x / 1.6, z / 1.6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
const inDoor = (x, z, y) => z < -CB + 0.02 && Math.abs(x) < DOOR - 1e-3 && y > Y_FLOOR - 0.01 && y < Y_TOP;
function cabinGeos() {
  const G = {};
  const boxG = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  // thân dưới (sơn xanh): đáy bo + vách đến chân kính
  G.body = mergeGeometries([band([[Y_FLOOR - 0.16, 0.84], [Y_FLOOR, 1], [Y_WIN, 1]], inDoor), cap(Y_FLOOR - 0.16, 0.84, false)].map((g) => g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g));
  // mái (sơn trắng) + khung kính: thanh ngang trên / dưới, cột góc, cột 2 bên cửa
  const frame = [
    band(
      [
        [Y_TOP, 1],
        [Y_TOP + 0.16, 0.97],
        [Y_ROOF - 0.1, 0.8],
        [Y_ROOF, 0.45],
      ],
      null,
    ),
    cap(Y_ROOF, 0.45, true),
    band([[Y_WIN - 0.03, 1.012], [Y_WIN + 0.05, 1.012]], inDoor),
    band([[Y_TOP - 0.06, 1.012], [Y_TOP + 0.01, 1.012]], null),
  ];
  const o = outline(1.008);
  const posts = [3, 11, 19, 27].map((i) => o[Math.min(i, o.length - 1)]);
  for (const [x, z] of posts) frame.push(boxG(0.06, Y_TOP - Y_WIN, 0.06, x, (Y_TOP + Y_WIN) / 2, z));
  for (const x of [-DOOR - 0.03, DOOR + 0.03]) frame.push(boxG(0.06, Y_TOP - Y_FLOOR, 0.07, x, (Y_TOP + Y_FLOOR) / 2, -CB));
  for (const x of [-0.35, 0.35]) frame.push(boxG(0.05, Y_TOP - Y_WIN, 0.05, x, (Y_TOP + Y_WIN) / 2, CB + 0.005));
  for (const z of [-0.3, 0.3]) for (const x of [-CA - 0.005, CA + 0.005]) frame.push(boxG(0.05, Y_TOP - Y_WIN, 0.05, x, (Y_TOP + Y_WIN) / 2, z));
  // ray cửa trượt trên đầu ô cửa
  frame.push(boxG(2 * DOOR + 1.2, 0.07, 0.05, 0, Y_TOP + 0.02, -CB - 0.06));
  G.frame = mergeGeometries(frame.map((g) => (g.index ? g.toNonIndexed() : g)));
  G.frame = boxUV(G.frame, 1.2);
  // kính vòng quanh (trừ ô cửa)
  G.glass = band(
    [
      [Y_WIN, 1],
      [Y_TOP, 1],
    ],
    inDoor,
  );
  // nội thất: sàn thép gân chống trượt, mỗi đầu 1 băng ghế 2 chỗ (đệm + tựa bọc da trên khung thép ống), tay vịn inox
  const ni = (g) => (g.index ? g.toNonIndexed() : g);
  G.floor = boxUV(cap(Y_FLOOR + 0.03, 0.985, true), 0.7);
  const seat = [],
    rail = [],
    tube = (r, x0, y0, z0, x1, y1, z1) => {
      const a = new THREE.Vector3(x0, y0, z0),
        b = new THREE.Vector3(x1, y1, z1),
        l = a.distanceTo(b);
      const g = new THREE.CylinderGeometry(r, r, l, 10, 1);
      g.applyMatrix4(new THREE.Matrix4().makeBasis(...basisY(b.clone().sub(a).normalize())).setPosition(a.add(b).multiplyScalar(0.5)));
      return g;
    };
  const SW = CB - 0.12, // nửa bề rộng băng ghế
    YS = Y_FLOOR + 0.44; // mặt khung đỡ đệm
  for (const sd of [-1, 1]) {
    const xw = sd * (CA - 0.06), // sát vách đầu cabin
      xf = sd * (CA - 0.52); // mép trước ghế
    // 2 đệm ngồi + 2 tựa lưng (bo tròn, hơi ngả ra sau)
    for (const zc of [-SW / 2, SW / 2]) {
      seat.push(new RoundedBoxGeometry(0.44, 0.1, SW - 0.03, 3, 0.04).translate((xw + xf) / 2 + sd * 0.02, YS + 0.06, zc));
      seat.push(
        new RoundedBoxGeometry(0.08, 0.5, SW - 0.05, 3, 0.035)
          .rotateZ(sd * 0.16)
          .translate(xw - sd * 0.06, YS + 0.4, zc),
      );
    }
    // khung thép: mặt đỡ, 2 chân chữ U, thanh ngang trước, giá tựa
    rail.push(boxG(0.48, 0.02, 2 * SW, (xw + xf) / 2, YS, 0));
    for (const z of [-SW + 0.06, 0, SW - 0.06]) {
      rail.push(tube(0.017, xf + sd * 0.04, Y_FLOOR + 0.04, z, xf + sd * 0.04, YS - 0.01, z));
      rail.push(tube(0.017, xf + sd * 0.04, Y_FLOOR + 0.04, z, xw - sd * 0.02, Y_FLOOR + 0.04, z));
      rail.push(tube(0.015, xw - sd * 0.03, YS, z, xw - sd * 0.01, YS + 0.62, z));
    }
    rail.push(tube(0.017, xf + sd * 0.03, YS - 0.03, -SW, xf + sd * 0.03, YS - 0.03, SW));
    rail.push(tube(0.015, xw - sd * 0.02, YS + 0.66, -SW, xw - sd * 0.02, YS + 0.66, SW));
  }
  // tay vịn vách dọc 2 bên (bên cửa chia 2 đoạn) + thanh nắm trên trần + cột nắm cạnh cửa
  const yr = Y_WIN + 0.12,
    zr = CB - 0.075;
  rail.push(tube(0.016, -CA + 0.5, yr, zr, CA - 0.5, yr, zr));
  for (const sd of [-1, 1]) rail.push(tube(0.016, sd * (DOOR + 0.12), yr, -zr, sd * (CA - 0.5), yr, -zr));
  for (const x of [-CA + 0.5, CA - 0.5]) {
    rail.push(tube(0.012, x, yr, zr, x, yr, CB - 0.01));
    rail.push(tube(0.012, x, yr, -zr, x, yr, -CB + 0.01));
  }
  for (const sd of [-1, 1]) rail.push(tube(0.012, sd * (DOOR + 0.12), yr, -zr, sd * (DOOR + 0.12), yr, -CB + 0.01));
  rail.push(tube(0.017, -0.55, Y_TOP - 0.12, 0.22, 0.55, Y_TOP - 0.12, 0.22));
  for (const x of [-0.55, 0.55]) rail.push(tube(0.012, x, Y_TOP - 0.12, 0.22, x, Y_ROOF - 0.18, 0.22));
  for (const sd of [-1, 1]) rail.push(tube(0.018, sd * (DOOR + 0.16), Y_FLOOR + 0.03, -CB + 0.12, sd * (DOOR + 0.16), Y_TOP - 0.02, -CB + 0.12));
  // ốp vách trong (tấm nhựa xám nhạt) từ sàn tới chân kính, chừa ô cửa
  G.lining = band(
    [
      [Y_FLOOR + 0.03, 0.972],
      [Y_WIN + 0.03, 0.972],
    ],
    (x, z) => z < -CB * 0.9 && Math.abs(x) < DOOR + 0.02,
  );
  G.seat = keepNormalUV(mergeGeometries(seat.map(ni)), 0.45);
  G.rail = keepNormalUV(mergeGeometries(rail.map(ni)), 0.6);
  G.lamp = boxG(0.9, 0.03, 0.34, 0, Y_ROOF - 0.2, 0);
  // kẹp cáp + tay treo: kẹp (hộp + 2 con lăn) ở gốc, ống treo cong xuống tâm mái
  const hang = [
    boxG(0.62, 0.2, 0.18, 0, 0.0, 0),
    new THREE.CylinderGeometry(0.09, 0.09, 0.08, 14).rotateX(Math.PI / 2).translate(-0.24, 0.16, 0),
    new THREE.CylinderGeometry(0.09, 0.09, 0.08, 14).rotateX(Math.PI / 2).translate(0.24, 0.16, 0),
    boxG(0.08, 0.32, 0.06, 0, 0.26, 0), // thanh nối con lăn
    new THREE.CylinderGeometry(0.05, 0.05, Y_ROOF * -1 - 0.1, 10).translate(0, (Y_ROOF - 0.1) / 2, 0.0),
    // chân treo chữ A trên mái
    new THREE.CylinderGeometry(0.035, 0.035, 0.62, 8).rotateZ(0.9).translate(0.22, Y_ROOF + 0.1, 0),
    new THREE.CylinderGeometry(0.035, 0.035, 0.62, 8).rotateZ(-0.9).translate(-0.22, Y_ROOF + 0.1, 0),
    boxG(0.5, 0.05, 0.28, 0, Y_ROOF + 0.01, 0),
  ];
  G.hang = boxUV(mergeGeometries(hang.map((g) => (g.index ? g.toNonIndexed() : g))), 1);
  // cánh cửa trượt (1 cánh, gốc ở tâm cánh): thân dưới + kính trên
  const dw = DOOR + 0.02;
  G.doorBody = boxUV(
    mergeGeometries(
      [boxG(dw, Y_WIN - Y_FLOOR, 0.035, 0, (Y_WIN + Y_FLOOR) / 2, 0), boxG(dw, 0.05, 0.04, 0, Y_TOP - 0.03, 0), boxG(0.04, Y_TOP - Y_WIN, 0.04, -dw / 2 + 0.02, (Y_TOP + Y_WIN) / 2, 0), boxG(0.04, Y_TOP - Y_WIN, 0.04, dw / 2 - 0.02, (Y_TOP + Y_WIN) / 2, 0)].map(
        (g) => g.toNonIndexed(),
      ),
    ),
    1.2,
  );
  G.doorGlass = boxG(dw - 0.06, Y_TOP - Y_WIN - 0.06, 0.012, 0, (Y_TOP + Y_WIN) / 2, 0);
  return G;
}

/* ---------------- Cáp: ống dọc vòng cáp (UV u theo mét để cuộn texture theo chiều chạy) ---------------- */
function ropeGeo(r, seg = 6) {
  const { X, Y, Z, S, n } = LOOP;
  const pos = [],
    uv = [],
    idx = [];
  const T = new THREE.Vector3(),
    N0 = new THREE.Vector3(),
    B0 = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const a = i % n,
      b = (i + 1) % n;
    T.set(X[b] - X[a], Y[b] - Y[a], Z[b] - Z[a]).normalize();
    N0.crossVectors(T, up).normalize();
    B0.crossVectors(N0, T).normalize();
    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * Math.PI * 2,
        c = Math.cos(t),
        s = Math.sin(t);
      pos.push(X[a] + (N0.x * c + B0.x * s) * r, Y[a] + (N0.y * c + B0.y * s) * r, Z[a] + (N0.z * c + B0.z * s) * r);
      uv.push(S[i] / 0.6, j / seg / 6);
    }
    if (i < n)
      for (let j = 0; j < seg; j++) {
        const p = k + j,
          q = k + j + seg + 1;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    k += seg + 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ---------------- Dựng toàn bộ ---------------- */
export function addCableCar(scene, { level = 'mid', hud = document.body } = {}) {
  const group = new THREE.Group();
  group.name = 'cablecar';
  const ts = level == 'low' ? 512 : 1024;
  const M = {
    wall: mat('concrete_wall_008', ts, { rmin: 0.75 }),
    floor: mat('concrete_floor_worn_001', ts, { rmin: 0.7, color: 0xd8d4cc }),
    lane: mat('concrete_floor_worn_001', ts, { rmin: 0.7, color: 0x8a8580 }),
    paint: mat('concrete_floor_worn_001', ts, { rmin: 0.6, color: 0xe8b320 }),
    steel: mat('metal032', ts, { metal: 0.7, rmin: 0.4, color: 0xd0d3d6, env: 0.9 }),
    green: mat('blue_metal_plate', ts, { metal: 0.3, rmin: 0.45, color: 0xcfd6dc }),
    // thép sơn xám nhạt (sơn chống gỉ, không phải kim loại trần: metalness thấp để nhận ánh trời, không đen khi ngược sáng)
    tower: mat('metal016', ts, { metal: 0.1, rmin: 0.42, color: 0xc2c6ca, env: 1.4, desat: 0.6 }),
    // bulông, đai ốc, bánh puly: thép mạ kẽm (sáng, hơi bóng)
    bolt: mat('metal016', ts, { metal: 0.6, rmin: 0.35, color: 0x9ea4aa, env: 1.1, desat: 0.9 }),
    rust: rustStreakMat(ts),
    // sàn công tác đỉnh cột: cùng thép sơn xám, tối hơn chút (không đen khi nhìn từ dưới lên)
    grate: mat('metal016', ts, { metal: 0.12, rmin: 0.5, color: 0x9da2a7, env: 1.3, desat: 0.6 }),
    roof: mat('box_profile_metal_sheet', ts, { metal: 0.4, rmin: 0.45, color: 0xc4ccd2, side: THREE.DoubleSide, desat: 0.75 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xdedad0, emissive: 0xffe2b0, emissiveIntensity: 0, roughness: 0.6 }),
    glassP: glassMat(ts, 0.22),
  };
  const lights = [];
  const kit = new Kit();
  const stA = buildStation(CC.A, kit, lights),
    stB = buildStation(CC.B, kit, lights);
  const sheaves = [];
  const towers = CC.towers.map((T) => buildTower(T, kit, sheaves));
  kit.build(M, { wall: 2.4, floor: 2.2, lane: 2.2, paint: 2, steel: 1.6, green: 1.4, tower: 1.8, grate: 1.5, roof: 2.4, lamp: 1, glassP: 2, bolt: 0.4 }, group, {
    noShadow: ['glassP', 'paint', 'lamp', 'rust', 'bolt'],
    keepUV: ['rust'],
  });

  // bánh xe dẫn cáp lớn (quay): vành + vành trong + 10 nan + moay-ơ
  const wheels = [CC.A, CC.B].map((S) => {
    const parts = [];
    parts.push(new THREE.TorusGeometry(hs, 0.13, 10, 72).rotateX(Math.PI / 2));
    parts.push(new THREE.TorusGeometry(hs - 0.32, 0.06, 8, 64).rotateX(Math.PI / 2));
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      parts.push(new THREE.BoxGeometry(hs - 0.4, 0.12, 0.09).translate((hs - 0.4) / 2 + 0.3, 0, 0).rotateY(a));
    }
    parts.push(new THREE.CylinderGeometry(0.55, 0.55, 0.5, 20));
    const g = boxUV(mergeGeometries(parts.map((p) => p.toNonIndexed())), 1.2);
    const m = new THREE.Mesh(g, M.steel);
    m.castShadow = m.receiveShadow = true;
    const [x, z] = stW(S, xw, 0);
    m.position.set(x, S.P + drop - 0.12, z);
    moving(m);
    group.add(m);
    return m;
  });
  // puly cụm đỡ cáp trên cột (quay theo cáp)
  const sheaveG = boxUV(mergeGeometries([new THREE.CylinderGeometry(0.24, 0.24, 0.12, 16).rotateX(Math.PI / 2).toNonIndexed(), new THREE.TorusGeometry(0.21, 0.035, 6, 16).toNonIndexed()]), 0.6);
  const sheaveM = new THREE.InstancedMesh(sheaveG, M.bolt, sheaves.length);
  sheaveM.castShadow = true;
  group.add(sheaveM);

  // đèn báo không lưu đỏ trên đỉnh cột (nhấp nháy ban đêm)
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x220000 });
  for (const T of towers) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), beaconMat);
    b.position.copy(T.top).add(V3(0, 0.35, 0));
    group.add(b);
  }

  // cáp kéo: ống mảnh (gần) + đường 1px (xa vẫn thấy sợi cáp mảnh)
  const rt = pbr('rope001', ts);
  const ropeMap = rt.map.clone(),
    ropeNor = rt.normalMap.clone();
  for (const t of [ropeMap, ropeNor]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
  }
  const ropeMat = new THREE.MeshStandardMaterial({ map: ropeMap, normalMap: ropeNor, color: 0x8a8d90, metalness: 0.75, roughness: 0.42, envMapIntensity: 0.9 });
  ropeMat.onBeforeCompile = (sh) => {
    // khử màu vàng của sợi thừng -> thép xoắn
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=vec3(l)*1.15;}');
  };
  const rope = new THREE.Mesh(ropeGeo(0.028, 6), ropeMat);
  rope.castShadow = true;
  rope.frustumCulled = false;
  group.add(rope);
  {
    const { X, Y, Z, n } = LOOP,
      p = new Float32Array((n + 1) * 3);
    for (let i = 0; i <= n; i++) p.set([X[i % n], Y[i % n], Z[i % n]], i * 3);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x3a3d40, transparent: true, opacity: 0.75 }));
    line.frustumCulled = false;
    group.add(line);
  }

  /* cabin */
  const G = cabinGeos();
  const ct = level == 'low' ? 512 : 1024;
  const CM = {
    body: mat('painted_metal004', ct, { metal: 0.3, rmin: 0.38, env: 0.8, side: THREE.DoubleSide, color: 0xd8c8c8, desat: 0.15 }),
    frame: mat('metal032', ct, { metal: 0.6, rmin: 0.35, color: 0xeef0f2, env: 0.9, side: THREE.DoubleSide }),
    floor: mat('metal_plate', ct, { metal: 0.6, rmin: 0.42, color: 0x9ea4aa, env: 1, desat: 0.85 }),
    seat: mat('brown_leather', ct, { rmin: 0.38, env: 0.8, color: 0xffeee2 }),
    rail: mat('metal027', ct, { metal: 0.35, rmin: 0.25, color: 0xf4f6f8, env: 1.6 }),
    lining: mat('metal027', ct, { metal: 0.05, rmin: 0.7, color: 0xe6e8ea, env: 1.3, side: THREE.DoubleSide, desat: 0.6 }),
    hang: M.steel,
    glass: glassMat(ct, 0.34),
    lamp: new THREE.MeshStandardMaterial({ color: 0xf4f0e6, emissive: 0xffe0b0, emissiveIntensity: 0, roughness: 0.5 }),
    doorBody: null,
    doorGlass: null,
  };
  CM.doorBody = CM.body;
  CM.doorGlass = CM.glass;
  const N = CC.N;
  const IM = {};
  for (const k of ['body', 'frame', 'floor', 'lining', 'seat', 'rail', 'hang', 'glass', 'lamp', 'doorBody', 'doorGlass']) {
    const cnt = k.startsWith('door') ? 2 * N : N;
    const m = new THREE.InstancedMesh(G[k], CM[k], cnt);
    m.castShadow = !['glass', 'doorGlass', 'lamp', 'floor', 'rail', 'lining'].includes(k);
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.name = 'cabin-' + k;
    if (k == 'glass' || k == 'doorGlass') m.renderOrder = 2;
    group.add(m);
    IM[k] = m;
  }

  scene.add(group);
  addGrime(group);
  for (const S of [CC.A, CC.B]) skirtRect(S.name, ...stW(S, (xBack + xEdge) / 2, 0), (xEdge - xBack) / 2, W, Math.atan2(-S.uz, S.ux));
  towers.forEach((t, i) => t.foot == 'islet' && t.legs.forEach((p, j) => skirtRect(`cct${i}-${j}`, p.x, p.z, 0.8, 0.8, Math.atan2(-U.z, U.x))));

  /* va chạm + vùng sàn đi bộ cho walker */
  const segs = [...stA.segs, ...stB.segs],
    circles = [...stA.circles, ...stB.circles];
  for (const T of towers)
    if (T.foot == 'islet') for (const l of T.legs) circles.push({ x: l.x, z: l.z, r: 1.0 });
  const zones = [CC.A, CC.B].map((S) => ({
    floor: (x, z) => stationFloor(S, x, z),
    ceil: () => 1e9,
  }));

  /* ---------------- chạy: cabin + lên / xuống ---------------- */
  let clock = 0,
    night = 0,
    fast = false,
    wheelA = 0,
    ropeOff = 0;
  const cab = []; // trạng thái từng cabin (cho đi bộ vào / chở người)
  for (let i = 0; i < N; i++) cab.push({ m: new THREE.Matrix4(), st: { ...stateAt(0) }, door: 0, tower: 0, swing: 0 });
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _e = new THREE.Euler(0, 0, 0, 'YXZ'),
    _p = new THREE.Vector3(),
    _one = new THREE.Vector3(1, 1, 1),
    _d = new THREE.Matrix4();
  const phase = (i) => (i * LOOP.period) / N;
  /** góc lắc dọc khi qua cột: dao động tắt dần (con lắc ~3.5s) */
  function towerSwing(s) {
    const TW = LOOP.TW;
    let lo = 0,
      hi = TW.length - 1,
      k = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (TW[m] <= s) ((k = m), (lo = m + 1));
      else hi = m - 1;
    }
    if (k < 0) return 0;
    const t = (s - TW[k]) / CC.V;
    return 0.07 * Math.exp(-t / 4.5) * Math.sin(1.8 * t) * Math.min(1, t * 3);
  }
  function poseCabins() {
    for (let i = 0; i < N; i++) {
      const st = stateAt(clock + phase(i)),
        c = cab[i];
      Object.assign(c.st, st);
      c.door = doorOpen(st);
      const yaw = Math.atan2(-st.tz, st.tx);
      // lắc dọc: nghiêng khi tăng / giảm tốc + qua cột; lắc ngang nhẹ theo gió (trên tuyến)
      const onLine = st.st < 0 ? 1 : 0,
        tsw = onLine ? towerSwing(st.s) : 0;
      const pitch = -Math.max(-0.12, Math.min(0.12, (st.a / 9.8) * 0.9)) + tsw,
        roll = onLine * (0.014 * Math.sin(clock * 0.63 + i * 1.7) + 0.008 * Math.sin(clock * 1.71 + i * 2.3));
      c.swing = Math.abs(tsw);
      _e.set(roll, yaw, pitch, 'YXZ');
      // Euler YXZ: yaw quanh Y, rồi roll quanh trục dọc (x cục bộ) ... dùng ma trận tường minh
      _q.setFromEuler(_e.set(0, yaw, 0));
      const qp = new THREE.Quaternion().setFromAxisAngle(_Zax, pitch),
        qr = new THREE.Quaternion().setFromAxisAngle(_Xax, roll);
      _q.multiply(qp).multiply(qr);
      c.m.compose(_p.set(st.x, st.y, st.z), _q, _one);
      for (const k of ['body', 'frame', 'floor', 'lining', 'seat', 'rail', 'hang', 'glass', 'lamp']) IM[k].setMatrixAt(i, c.m);
      // cửa trượt: 2 cánh ra 2 bên, hơi lùi ra ngoài
      const o = c.door;
      for (const sd of [-1, 1]) {
        _d.makeTranslation(sd * (DOOR / 2 + o * (DOOR + 0.04)), 0, -CB - 0.02 - 0.06 * Math.min(1, o * 4));
        _m.multiplyMatrices(c.m, _d);
        const j = i * 2 + (sd > 0 ? 1 : 0);
        IM.doorBody.setMatrixAt(j, _m);
        IM.doorGlass.setMatrixAt(j, _m);
      }
    }
    for (const k in IM) IM[k].instanceMatrix.needsUpdate = true;
  }
  const _Zax = new THREE.Vector3(0, 0, 1),
    _Xax = new THREE.Vector3(1, 0, 0);

  /* người đi */
  const SEAT = new THREE.Vector3(-(CA - 0.42), Y_FLOOR + 1.2, 0.18); // ghế sau, nhìn về phía trước
  let rider = null, // { i, mode: 'in'|'ride'|'out', t, from:Vector3, to:Vector3 }
    cooldown = 0,
    hint = '',
    lastStation = -1;
  const keys = new Set();
  let wantE = false;
  addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input,select,textarea,[contenteditable]')) return;
    keys.add(e.code);
    if (e.code == 'KeyE' && !e.repeat) wantE = true;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const hudEl = document.createElement('div');
  hudEl.className = 'walkhint glass';
  hudEl.style.top = '128px';
  hudEl.hidden = true;
  hud.appendChild(hudEl);
  function setHint(t) {
    if (t == hint) return;
    hint = t;
    hudEl.hidden = !t;
    hudEl.textContent = t;
  }
  const local = new THREE.Vector3(),
    inv = new THREE.Matrix4();
  /** cabin đang mở cửa gần điểm (x,z) */
  function openCabinNear(x, z, feet, maxD) {
    let best = -1,
      bd = maxD;
    for (let i = 0; i < N; i++) {
      const c = cab[i];
      if (c.door < 0.6) continue;
      const S = c.st.st == 0 ? CC.A : CC.B;
      if (Math.abs(feet - S.P) > 0.7) continue;
      inv.copy(c.m).invert();
      local.set(x, c.st.y - drop + 0.2, z).applyMatrix4(inv);
      // khoảng cách tới ô cửa (bên -z) hoặc trong lòng cabin
      const inside = Math.abs(local.x) < CA - 0.08 && Math.abs(local.z) < CB - 0.08;
      const d = inside ? 0 : Math.hypot(Math.max(0, Math.abs(local.x) - DOOR), Math.max(0, -CB - local.z, local.z + CB));
      if (d < bd) ((bd = d), (best = i));
    }
    return best;
  }
  const seatWorld = (i, out) => out.copy(SEAT).applyMatrix4(cab[i].m);
  function board(i, cam) {
    rider = { i, mode: 'in', t: 0, from: cam.position.clone() };
    lastStation = cab[i].st.st;
    // nhìn về phía trước (theo chiều chạy)
    const c = cab[i].st;
    rider.look = Math.atan2(-c.tx, -c.tz);
  }
  function alight(cam, walker) {
    const c = cab[rider.i],
      S = c.st.st == 0 ? CC.A : CC.B;
    // điểm sân ga ngay ngoài cửa (bên trái theo chiều chạy)
    const p = V3(0, 0, -CB - 1.45).applyMatrix4(c.m);
    const [lx, lz] = stL(S, p.x, p.z);
    const az = Math.max(hs + LANE + 0.6, Math.min(W - 0.5, Math.abs(lz))),
      lxc = Math.max(xBack + 0.6, Math.min(xEdge - 0.6, lx));
    const [tx, tz] = stW(S, lxc, Math.sign(lz || 1) * az);
    rider.mode = 'out';
    rider.t = 0;
    rider.from = cam.position.clone();
    rider.to = V3(tx, S.P + 1.7, tz);
    rider.S = S;
  }
  function finishOut(cam, walker) {
    const p = rider.to;
    walker.teleport(p.x, p.z, rider.S.P + 0.3);
    rider = null;
    cooldown = 3;
  }

  /** mỗi khung hình (dt giây); walker để kiểm tra lên cabin; trả về true nếu đang chở người */
  function update(dt, cam, walker) {
    const ff = rider && rider.mode == 'ride' && (keys.has('ShiftLeft') || keys.has('ShiftRight'));
    fast = ff;
    const k = ff ? 8 : 1;
    clock += dt * k;
    wheelA += (dt * k * CC.V) / hs;
    ropeOff += (dt * k * CC.V) / 0.6;
    for (const w of wheels) w.rotation.y = -wheelA;
    ropeMap.offset.x = ropeNor.offset.x = -ropeOff;
    poseCabins();
    // puly quay
    for (let j = 0; j < sheaves.length; j++) {
      const s = sheaves[j];
      _q.setFromEuler(_e.set(0, s.rot, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(_Zax, -s.dir * wheelA * (hs / 0.24) * 0.02));
      _m.compose(s.p, _q, _one);
      sheaveM.setMatrixAt(j, _m);
    }
    sheaveM.instanceMatrix.needsUpdate = true;
    // đèn báo không lưu
    beaconMat.color.setRGB(night > 0.3 && Math.sin(clock * 3) > 0.2 ? 1.6 : 0.25 + 0.2 * (1 - night), 0.02, 0.02);
    cooldown = Math.max(0, cooldown - dt);
    const E = wantE;
    wantE = false;
    if (!walker.active) {
      if (rider) rider = null;
      setHint('');
      return false;
    }
    const feet = cam.position.y - 1.7;
    if (!rider) {
      // gần ga? bước vào cabin đang mở cửa (hoặc E)
      let txt = '';
      for (const S of [CC.A, CC.B]) {
        const [lx, lz] = stL(S, cam.position.x, cam.position.z);
        if (lx > xBack - 3 && lx < xEdge + 1 && Math.abs(lz) < W + 1 && Math.abs(feet - S.P) < 1.2) {
          const i = openCabinNear(cam.position.x, cam.position.z, feet, 3.2);
          if (i >= 0) {
            txt = 'Cabin đang mở cửa — bước vào để lên cáp treo (hoặc nhấn E)';
            const c = cab[i];
            inv.copy(c.m).invert();
            local.set(cam.position.x, c.st.y - drop + 0.2, cam.position.z).applyMatrix4(inv);
            const inside = Math.abs(local.x) < CA - 0.12 && Math.abs(local.z) < CB - 0.1;
            if (cooldown <= 0 && (inside || E)) board(i, cam);
          } else txt = 'Ga cáp treo — chờ cabin vào ga, cửa mở thì bước vào';
        }
      }
      setHint(rider ? '' : txt);
      if (!rider) return false;
    }
    // đang trên cabin
    const c = cab[rider.i];
    rider.t += dt;
    if (rider.mode == 'in') {
      const f = ss(0, 1, rider.t / 0.9);
      seatWorld(rider.i, _p);
      cam.position.lerpVectors(rider.from, _p, f);
      if (rider.t >= 0.9) rider.mode = 'ride';
    } else if (rider.mode == 'ride') {
      seatWorld(rider.i, cam.position);
      // tới ga kia (hoặc ga cũ sau một vòng): cửa mở hẳn -> bước ra; E: ra ngay khi cửa đang mở
      const st = c.st;
      if (st.slowS >= 0 && c.door > 0.9 && (E || (st.st != lastStation && st.slowS < 4))) alight(cam, walker);
      else if (st.st < 0) lastStation = -2; // đã rời ga: lần vào ga sau (kể cả ga cũ) sẽ tự bước ra
      setHint(st.slowS >= 0 && c.door > 0.5 ? 'Cửa đang mở — nhấn E để bước ra' : 'Trên cáp treo · chuột nhìn quanh · giữ Shift tua nhanh');
    } else if (rider.mode == 'out') {
      const f = ss(0, 1, rider.t / 1.3);
      cam.position.lerpVectors(rider.from, rider.to, f);
      if (rider.t >= 1.3) finishOut(cam, walker);
    }
    return !!rider;
  }
  // khi vừa rời ga đi, lần vào ga đầu tiên sẽ là ga bên kia -> lastStation = ga lên
  let lightPos = new THREE.Vector3();
  const plight = new THREE.PointLight(0xffd9a8, 0, 48, 1.7);
  plight.position.copy(lights[0]);
  group.add(plight);
  moving(plight);
  function setNight(k) {
    night = k;
    M.lamp.emissiveIntensity = 6 * k;
    CM.lamp.emissiveIntensity = 2.6 * k;
    CM.glass.emissive.setRGB(1, 0.78, 0.5);
    CM.glass.emissiveIntensity = 0.07 * k;
  }
  /** đèn điểm dời theo ga gần máy quay */
  function nearLight(cam) {
    let best = lights[0],
      bd = 1e9;
    for (const L of lights) {
      const d = L.distanceTo(cam.position);
      if (d < bd) ((bd = d), (best = L));
    }
    plight.position.copy(best);
    plight.intensity = bd < 260 ? 520 * night : 0;
  }
  poseCabins();

  return {
    group,
    colliders: { segs, circles },
    zones,
    update(dt, cam, walker) {
      nearLight(cam);
      return update(dt, cam, walker);
    },
    setNight,
    get riding() {
      return !!rider;
    },
    /** huỷ đang ngồi (thoát chế độ đi bộ) */
    abort() {
      rider = null;
      setHint('');
    },
    /** cho âm thanh: khoảng cách tới ga gần nhất, đang ngồi, độ lắc */
    audio(cam) {
      let d = 1e9;
      for (const S of [CC.A, CC.B]) {
        const [x, z] = stW(S, xw, 0);
        d = Math.min(d, Math.hypot(cam.position.x - x, cam.position.y - S.P - 3, cam.position.z - z));
      }
      // cột gần nhất (tiếng puly khi cabin qua)
      let dt2 = 1e9;
      for (const T of towers) dt2 = Math.min(dt2, T.top.distanceTo(cam.position));
      const r = rider ? cab[rider.i] : null;
      return {
        station: d,
        tower: dt2,
        ride: rider && rider.mode == 'ride' ? 1 : 0,
        speed: r ? r.st.v * (fast ? 8 : 1) : 0,
        swing: r ? r.swing : 0,
        inStation: r ? (r.st.st >= 0 ? 1 : 0) : 0,
      };
    },
    /** (debug) __sx.cable.footCheck(): khe hở đáy móng chân cột / cột mũi ga với đất (lấy mẫu 5 cm) — maxGap phải 0 */
    footCheck: (step = 0.05) => {
      const r = checkFootings(BUILT, step);
      console.table(r.rows.map((o) => ({ móng: o.name, 'khe hở': +o.gap.toFixed(3), 'cắm sâu': +o.embed.toFixed(2), 'nhô': +o.reveal.toFixed(2) })));
      return { maxGap: r.maxGap, minEmbed: r.minEmbed, minReveal: r.minReveal, n: r.rows.length };
    },
    /** (debug) trạng thái */
    debug: () => ({ clock, period: LOOP.period, len: LOOP.len, rider: rider && { ...rider, st: { ...cab[rider.i].st } } }),
    /** (debug) cabin i */
    cabin: (i) => ({ ...cab[i].st, door: cab[i].door }),
    /** (debug) dịch thời gian để có cabin mở cửa ở ga A */
    skip: (s) => (clock += s),
  };
}

/** Kính: trong suốt, phản chiếu trời, vân bẩn / vết ố CC0 làm nhám không đều */
function glassMat(size, op) {
  const t = pbr('surface_imperfections003', size);
  const m = new THREE.MeshStandardMaterial({
    color: 0xb8c8cc,
    roughness: 0.08,
    metalness: 0.0,
    roughnessMap: t.map,
    transparent: true,
    opacity: op,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    envMapIntensity: 1.4,
    emissive: 0x000000,
  });
  m.onBeforeCompile = (sh) => {
    // ảnh vết bẩn (sáng = bẩn): nhám 0.06..0.5, hơi đục hơn chỗ bẩn
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness;\n#ifdef USE_ROUGHNESSMAP\nfloat dirt=texture2D(roughnessMap,vRoughnessMapUv).g;roughnessFactor=mix(.05,.5,dirt*dirt);\n#endif')
      // (alphamap_fragment chạy trước roughnessmap_fragment: đọc lại vết bẩn tại chỗ)
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n#ifdef USE_ROUGHNESSMAP\n{float dd=texture2D(roughnessMap,vRoughnessMapUv).g;diffuseColor.a=min(1.,diffuseColor.a+dd*dd*.25);}\n#endif');
  };
  m.customProgramCacheKey = () => 'ccglass2';
  return m;
}
