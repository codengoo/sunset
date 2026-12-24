/* Đảo núi lớn (tây nam xa, ISLETS 'mtn', đỉnh 228 m): cả đảo đi bộ được.
 * - Địa hình: hình đảo gốc (terrain.js isletH) + nén dải ven bờ thành bãi cát / bãi cạn thoải + nhiễu nhỏ trên cạn,
 *   san nền ga cáp treo, nền đỉnh, rãnh đường mòn (từ ga lên đỉnh + vòng quanh đảo ven biển + nhánh xuống bãi).
 * - Lưới 1.6 m chia 13 x 13 ô 96 m, mỗi ô 3 mức chi tiết (1.6 / 4.8 / 9.6 m) đổi theo khoảng cách tới máy quay,
 *   mép ô có vạt che khe nứt giữa hai mức; mức mịn chỉ dựng khi lại gần (vài ô mỗi khung). Độ cao đi bộ (hAt) lấy
 *   đúng tam giác của mức mịn nhất.
 * - Màu + texture mặt đất như đảo chính (Leafy Grass / Sand 03 / Damp Beach Sand 02 qua detailMat), cỏ + hoa (theo hAt),
 *   cây cùng loài với đảo chính (vegetation.js: gần dựng đủ, xa bản đơn giản), đá CC0 (Rock 07, Namaqualand Boulder 02). */
import * as THREE from 'three';
import { fbm } from './util.js';
import { applyGround } from './groundmods.js';
import { CLEAR_CIRCLES, CLEAR_FNS } from './route.js';
import { EXTRA_GROUND, ISLETS, ISLET_SHAPE, detailMat, isletH } from './terrain.js';
import { CC, stL, stW } from './cablecar.js';
import { addSpeciesArea } from './vegetation.js';
import { MOSSY, instanced } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { ISLE_NAMES } from './islenames.js';
import { COAST_LOOP, STATION_TRAIL, SUMMIT_TRAIL } from './mtntrails.js';
import { LAKE, LAKE_TRAIL, buildInflow, lakeCarve, lakeClear, lakeQ, lakeTint } from './lakesite.js';
import { TOWER_TRAIL, towerClear, towerCut, zipClear } from './towersite.js';
import { CAMP_TRAIL, CAMP_TRAIL2, campClear, campFlat, campTint, fitCamp } from './campsite.js';
import { buildFalls } from './fallsite.js';
import { roadClear } from './roadnet.js';

const I = ISLETS.find((q) => q.id == 'mtn');
const B = CC.B;
export const MTN = {
  x0: I.x - 1.2 * I.r,
  z0: I.z - 1.2 * I.r,
  size: 2.4 * I.r,
  cx: I.x,
  cz: I.z,
  name: ISLE_NAMES.mtn,
};
MTN.x1 = MTN.x0 + MTN.size;
MTN.z1 = MTN.z0 + MTN.size;
/** nền đỉnh (cao nhất của hình đảo gốc) */
export const PEAK = { x: -1556, z: 872, y: 228, r: 7 };
const GS = 1.6, // ô lưới mịn
  NG = Math.round(MTN.size / GS),
  GN = NG + 1,
  X0 = MTN.x0,
  Z0 = MTN.z0;

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const inBox = (x, z) => x > MTN.x0 && x < MTN.x1 && z > MTN.z0 && z < MTN.z1;

/** nén dải -3..10 m quanh mực nước (hai đoạn Hermite, nối trơn): bờ thoải thành bãi cát + bãi cạn */
function shore(h) {
  if (h <= -3 || h >= 10) return h;
  if (h < 0) {
    const t = (h + 3) / 3;
    return -2.25 * t * t * t + 2.25 * t * t + 3 * t - 3;
  }
  const t = h / 10;
  return 10 * (-0.75 * t * t * t + 1.5 * t * t + 0.25 * t);
}
/** địa hình tự nhiên: hình đảo + bãi + nhiễu nhỏ (gò, rãnh) trên cạn */
export function natural(x, z) {
  const h = shore(isletH(I, x, z)),
    up = ss(2.4, 10, h);
  if (up <= 0) return h;
  return h + ((fbm(x * 0.07, z * 0.07) - 0.5) * 1.6 + (fbm(x * 0.021 + 9.1, z * 0.021 - 3.3) - 0.5) * 7 * ss(12, 50, h)) * up;
}
/* nền ga: chữ nhật theo toạ độ ga (phẳng ở P - 0.3), mép hoà 11m */
const PAD = { x0: CC.xBack - 11, x1: CC.xEdge + 1.5, z: CC.W + 3.5, y: B.P - 0.3 };
function padW(x, z) {
  const [lx, lz] = stL(B, x, z);
  const dx = Math.max(PAD.x0 - lx, lx - PAD.x1, 0),
    dz = Math.max(Math.abs(lz) - PAD.z, 0);
  if (dx > 16 || dz > 16) return 0;
  const d = Math.hypot(dx, dz);
  return 1 - ss(0, 11, d + (fbm(x * 0.1, z * 0.1) - 0.5) * 4 * Math.min(1, d / 3));
}
/** mặt đất trước khi khoét đường mòn: tự nhiên + nền đỉnh + nền ga */
export function baseH(x, z) {
  let h = towerCut(x, z, lakeCarve(x, z, natural(x, z), true)); // Hồ Núi Mây + suối chảy vào (lakesite.js); nền tháp canh cắt vào sườn (towersite.js)
  h = campFlat(x, z, h); // nền khu cắm trại ven hồ (campsite.js)
  const dp = Math.hypot(x - PEAK.x, z - PEAK.z);
  if (dp < PEAK.r + 18) h += (PEAK.y - h) * (1 - ss(PEAK.r, PEAK.r + 18, dp));
  const w = padW(x, z);
  return w > 0 ? h + (PAD.y - h) * w : h;
}

/* ---------------- Đường mòn ---------------- */
const TW = 1.5; // bề rộng mặt đường
export const TRAILS = [];
function makeTrail(pts, closed, name) {
  if (pts.length < 2) return;
  const c = new THREE.CatmullRomCurve3(
      pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      closed,
      'centripetal',
    ),
    len = ((c.arcLengthDivisions = pts.length * 12), c.getLength()),
    n = Math.ceil(len),
    P = [];
  for (let k = 0; k <= (closed ? n - 1 : n); k++) {
    const p = c.getPointAt(k / n);
    P.push({ x: p.x, z: p.z, y: 0 });
  }
  // độ cao mặt đường: trung bình trượt ±8 m của mặt đất dọc tuyến; sát nền ga = mặt nền
  const raw = P.map((p) => baseH(p.x, p.z)),
    m = P.length;
  P.forEach((p, i) => {
    let s = 0;
    for (let k = -8; k <= 8; k++) s += raw[closed ? (i + k + m) % m : Math.max(0, Math.min(m - 1, i + k))];
    p.y = s / 17;
    if (padW(p.x, p.z) > 0.98) p.y = PAD.y;
  });
  TRAILS.push({ pts: P, closed, len, name });
}
fitCamp((x, z) => lakeCarve(x, z, natural(x, z), true)); // mặt phẳng nền khu cắm trại (campsite.js)
buildInflow((x, z) => lakeCarve(x, z, natural(x, z)));
buildFalls((x, z) => lakeCarve(x, z, natural(x, z)), LAKE.L, (x, z) => lakeQ(x, z).e < 0.5);
makeTrail(STATION_TRAIL, false, 'station');
makeTrail(SUMMIT_TRAIL, false, 'summit');
makeTrail(COAST_LOOP, true, 'coast');
makeTrail(LAKE_TRAIL, false, 'lake');
makeTrail(TOWER_TRAIL, false, 'tower');
makeTrail(CAMP_TRAIL, false, 'camp');
makeTrail(CAMP_TRAIL2, false, 'camp2');
/* tra cứu: băm đoạn thẳng theo ô 8 m (mỗi đoạn ghi vào mọi ô trong tầm ảnh hưởng) */
const TC = 8,
  TN = Math.ceil(MTN.size / TC),
  TR = TW / 2 + 3.4, // tầm ảnh hưởng (mép rãnh hoà)
  THASH = new Array(TN * TN);
const SEGS = []; // [ax, az, ay, bx, bz, by]
for (const T of TRAILS) {
  const P = T.pts,
    m = P.length;
  for (let i = 0; i < (T.closed ? m : m - 1); i++) {
    const a = P[i],
      b = P[(i + 1) % m],
      k = SEGS.length;
    SEGS.push([a.x, a.z, a.y, b.x, b.z, b.y]);
    const i0 = Math.floor((Math.min(a.x, b.x) - TR - X0) / TC),
      i1 = Math.floor((Math.max(a.x, b.x) + TR - X0) / TC),
      j0 = Math.floor((Math.min(a.z, b.z) - TR - Z0) / TC),
      j1 = Math.floor((Math.max(a.z, b.z) + TR - Z0) / TC);
    for (let j = Math.max(0, j0); j <= Math.min(TN - 1, j1); j++)
      for (let ii = Math.max(0, i0); ii <= Math.min(TN - 1, i1); ii++) (THASH[j * TN + ii] ||= []).push(k);
  }
}
const _tq = { d: 0, y: 0 };
/** đường mòn gần nhất: { d: khoảng cách, y: mặt đường } hoặc null nếu xa hơn tầm ảnh hưởng */
export function trailQ(x, z) {
  const ci = Math.floor((x - X0) / TC),
    cj = Math.floor((z - Z0) / TC);
  if (ci < 0 || cj < 0 || ci >= TN || cj >= TN) return null;
  const L = THASH[cj * TN + ci];
  if (!L) return null;
  let best = TR;
  for (const k of L) {
    const [ax, az, ay, bx, bz, by] = SEGS[k],
      dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz,
      t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0,
      d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) {
      best = d;
      _tq.y = ay + (by - ay) * t;
    }
  }
  if (best >= TR) return null;
  _tq.d = best;
  return _tq;
}
/** Sửa địa hình thêm từ module khác (san nền công trình): f(x, z, h) -> h mới; đăng ký lúc nạp module (trước khi dựng lưới) */
export const MTN_MODS = [];
/** độ cao cuối (trước khi lấy mẫu lưới): mặt đất + rãnh đường mòn + sửa thêm (MTN_MODS) */
export function detailH(x, z) {
  let h = baseH(x, z);
  const t = trailQ(x, z);
  if (t) {
    const w = 1 - ss(TW * 0.5 + 0.3, TW * 0.5 + 3.2, t.d),
      ty = t.y - 0.06 * (1 - ss(0, TW * 0.5, t.d));
    h += (ty - h) * w;
  }
  for (const f of MTN_MODS) h = f(x, z, h);
  return applyGround('mtn', x, z, h); // san nền công trình mới (groundmods.js)
}
/* lưới độ cao mịn: tính dần khi cần (Float32, NaN = chưa tính) */
const GH = new Float32Array(GN * GN).fill(NaN);
/** chỉnh độ cao lưới theo vùng do module khác dựng (ruộng bậc thang...): f(x, z, h) -> h; box = {x0,x1,z0,z1} xoá ô đã tính */
const DETAIL_MODS = [];
export function addDetailMod(f, box) {
  DETAIL_MODS.push(f);
  for (let j = Math.max(0, Math.floor((box.z0 - Z0) / GS)); j <= Math.min(NG, Math.ceil((box.z1 - Z0) / GS)); j++)
    for (let i = Math.max(0, Math.floor((box.x0 - X0) / GS)); i <= Math.min(NG, Math.ceil((box.x1 - X0) / GS)); i++) GH[j * GN + i] = NaN;
}
function hv(i, j) {
  const k = j * GN + i;
  let h = GH[k];
  if (h !== h) {
    const x = X0 + i * GS,
      z = Z0 + j * GS;
    h = detailH(x, z);
    for (const f of DETAIL_MODS) h = f(x, z, h);
    GH[k] = h;
  }
  return h;
}
/** độ cao đúng trên lưới tam giác mịn (-99 ngoài đảo) */
export function mtnH(x, z) {
  if (!inBox(x, z)) return -99;
  const fx = (x - X0) / GS,
    fz = (z - Z0) / GS,
    i = Math.min(NG - 1, Math.floor(fx)),
    j = Math.min(NG - 1, Math.floor(fz)),
    u = fx - i,
    v = fz - j;
  const ha = hv(i, j),
    hb = hv(i, j + 1),
    hc = hv(i + 1, j + 1),
    hd = hv(i + 1, j);
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}
// mặt đất đi bộ / cây / cỏ / hoa dùng chung hAt(); đáy biển (độ sâu cho bọt sóng) theo hình đảo mới
EXTRA_GROUND.push(mtnH);
ISLET_SHAPE.mtn = natural;
// chừa trống đường mòn, nền ga, nền đỉnh (cây, cỏ, hoa, đá)
CLEAR_FNS.push((x, z, pad) => {
  if (!inBox(x, z)) return false;
  const t = trailQ(x, z);
  if (t && t.d < TW / 2 + 0.9 + pad) return true;
  if (Math.hypot(x - PEAK.x, z - PEAK.z) < PEAK.r + 1.5 + pad) return true;
  if (towerClear(x, z, pad) || zipClear(x, z, pad)) return true;
  return padW(x, z) > 0.05;
});

/* ---------------- Cây (cùng loài + vật liệu với đảo chính; gần dựng đủ, xa bản đơn giản) ---------------- */
{
  const pos = (K) => [MTN.x0 + 20 + K.rng() * (MTN.size - 40), MTN.z0 + 20 + K.rng() * (MTN.size - 40)];
  addSpeciesArea(
    [
      ['spruce', 'spruceM', 1500, [14, 215]],
      ['pine', 'pineM', 900, [10, 200]],
      ['fir', 'firM', 500, [45, 226]],
      ['oak', 'oakM', 450, [3.5, 90]],
      ['tall', 'tallM', 260, [3.5, 80]],
      ['umbrella', 'umbrellaM', 70, [2.8, 26]],
      ['young', 'youngM', 450, [3, 110]],
      ['dead', 'deadM', 50, [12, 170]],
      ['bush', 'bushM', 1100, [2.6, 150]],
      ['shrub', 'shrubM', 800, [2.5, 120]],
      ['palmA', 'palmAM', 90, [0.6, 4.5]],
      ['palmB', 'palmBM', 40, [0.8, 4.5]],
      ['palmC', 'palmCM', 60, [0.7, 5]],
    ].map(([base, key, n, band]) => ({ base, key, n, band, pos, lod: true })),
  );
}

/* ---------------- Màu mặt đất ---------------- */
const cS = new THREE.Color(0xd8c39a),
  cWet = new THREE.Color(0x8c7a5c),
  cG = new THREE.Color(0x4f6b32),
  cG2 = new THREE.Color(0x2f4a23),
  cR = new THREE.Color(0x6f6a62),
  cDirt = new THREE.Color(0x6b4e33),
  cGravel = new THREE.Color(0x7d766a),
  cDry = new THREE.Color(0x7c7642),
  tmp = new THREE.Color();
export function colorAt(x, z, h, slope) {
  const n = fbm(x * 0.05, z * 0.05);
  if (h < 0.4) tmp.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
  else if (h < 2.2) tmp.copy(cS);
  else
    tmp
      .copy(cG)
      .lerp(cG2, n)
      .lerp(cS, Math.min(1, Math.max(0, (3.4 + (n - 0.5) * 1.2 - h) / 1.6)))
      .lerp(cR, Math.min(0.8, Math.max(0, (slope - 0.75) * 0.9)) + Math.min(0.35, Math.max(0, (h - 120) / 160)));
  // mảng cỏ khô vàng (sườn nắng) / nền rừng sẫm theo nhiễu tần số thấp
  if (h > 2.6) {
    const n2 = fbm(x * 0.012 + 5.3, z * 0.012 - 2.1),
      k = ss(2.6, 5, h);
    tmp.lerp(cDry, Math.max(0, n2 - 0.52) * 1.5 * k).lerp(cG2, Math.max(0, 0.46 - n2) * 1.3 * k);
  }
  tmp.multiplyScalar(0.9 + n * 0.2);
  // nền ga + nền đỉnh: sỏi; đường mòn: đất, mép loang
  const pw = padW(x, z);
  if (pw > 0.5) tmp.lerp(cGravel, Math.min(1, (pw - 0.5) * 2.4) * 0.8);
  const dp = Math.hypot(x - PEAK.x, z - PEAK.z);
  if (dp < PEAK.r + 3) tmp.lerp(cGravel, 0.7 * Math.min(1, (PEAK.r + 3 - dp) / 3));
  const t = trailQ(x, z);
  if (t) {
    const ragged = 0.35 * (fbm(x * 0.6, z * 0.6) - 0.5),
      k = 1 - Math.min(1, Math.max(0, (t.d - 0.5 + ragged) / 2.0));
    if (k > 0) tmp.lerp(h < 2.2 ? cWet : cDirt, k * (h < 2.2 ? 0.35 : 0.85));
  }
  lakeTint(x, z, h, tmp);
  campTint(x, z, tmp);
  return tmp;
}

/* ---------------- Lưới chia ô + mức chi tiết ---------------- */
const CHN = 60, // ô lưới mịn mỗi cạnh ô lớn (96 m)
  NCH = NG / CHN,
  LSTEP = [1, 3, 6],
  SKIRT = [1.5, 4, 9],
  NEAR = [150, 520]; // m: ranh mức 0 / 1 / 2 (tính tới mép ô)
let MAT = null;
function buildChunk(ci, cj, lod) {
  const s = LSTEP[lod],
    n = CHN / s,
    nv = (n + 1) * (n + 1),
    nb = 4 * n,
    pos = new Float32Array((nv + nb) * 3),
    nor = new Float32Array((nv + nb) * 3),
    col = new Float32Array((nv + nb) * 3),
    i0 = ci * CHN,
    j0 = cj * CHN;
  let hmax = -1e9;
  for (let b = 0; b <= n; b++)
    for (let a = 0; a <= n; a++) {
      const gi = i0 + a * s,
        gj = j0 + b * s,
        h = hv(gi, gj),
        x = X0 + gi * GS,
        z = Z0 + gj * GS,
        dx = (hv(Math.min(NG, gi + s), gj) - hv(Math.max(0, gi - s), gj)) / (2 * s * GS),
        dz = (hv(gi, Math.min(NG, gj + s)) - hv(gi, Math.max(0, gj - s))) / (2 * s * GS),
        l = Math.hypot(dx, 1, dz),
        o = (b * (n + 1) + a) * 3;
      hmax = Math.max(hmax, h);
      pos[o] = x;
      pos[o + 1] = h;
      pos[o + 2] = z;
      nor[o] = -dx / l;
      nor[o + 1] = 1 / l;
      nor[o + 2] = -dz / l;
      colorAt(x, z, h, Math.hypot(dx, dz));
      col[o] = tmp.r;
      col[o + 1] = tmp.g;
      col[o + 2] = tmp.b;
    }
  // vạt mép: vòng biên (theo thứ tự) kéo xuống SKIRT m
  const ring = [];
  for (let a = 0; a < n; a++) ring.push(a);
  for (let b = 0; b < n; b++) ring.push(b * (n + 1) + n);
  for (let a = n; a > 0; a--) ring.push(n * (n + 1) + a);
  for (let b = n; b > 0; b--) ring.push(b * (n + 1));
  ring.forEach((v, k) => {
    const o = (nv + k) * 3;
    for (let q = 0; q < 3; q++) {
      pos[o + q] = pos[v * 3 + q];
      nor[o + q] = nor[v * 3 + q];
      col[o + q] = col[v * 3 + q];
    }
    pos[o + 1] -= SKIRT[lod];
  });
  const idx = new (nv + nb > 65535 ? Uint32Array : Uint16Array)(n * n * 6 + nb * 12);
  let o = 0;
  for (let b = 0; b < n; b++)
    for (let a = 0; a < n; a++) {
      const va = b * (n + 1) + a,
        vb = va + n + 1,
        vc = vb + 1,
        vd = va + 1;
      idx[o++] = va;
      idx[o++] = vb;
      idx[o++] = vd;
      idx[o++] = vb;
      idx[o++] = vc;
      idx[o++] = vd;
    }
  for (let k = 0; k < nb; k++) {
    const a = ring[k],
      b = ring[(k + 1) % nb],
      sa = nv + k,
      sb = nv + ((k + 1) % nb);
    idx.set([a, sa, b, b, sa, sb, a, b, sa, b, sb, sa], o);
    o += 12;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, MAT);
  m.matrixAutoUpdate = false;
  m.receiveShadow = true;
  m.castShadow = lod < 2;
  m.visible = false;
  m.name = 'mtn-' + lod;
  return { m, hmax };
}

export function addMountainPatch(scene) {
  // bỏ lưới thô cũ của đảo (terrain.js) — thay bằng lưới chia ô ở dưới
  const old = [];
  scene.traverse((o) => {
    const g = o.isMesh && o.geometry;
    if (!g || g.type != 'PlaneGeometry' || Math.abs(g.parameters.width - I.r * 2.4) > 1e-6) return;
    g.computeBoundingBox();
    const c = g.boundingBox.getCenter(new THREE.Vector3());
    if (Math.hypot(c.x - I.x, c.z - I.z) < 1) old.push(o);
  });
  for (const o of old) {
    o.parent.remove(o);
    o.geometry.dispose();
  }
  MAT = detailMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  const group = new THREE.Group();
  group.name = 'mtn-island';
  scene.add(group);
  // mức thô cho mọi ô ngay từ đầu (bỏ ô toàn biển sâu)
  const chunks = [];
  for (let cj = 0; cj < NCH; cj++)
    for (let ci = 0; ci < NCH; ci++) {
      const { m, hmax } = buildChunk(ci, cj, 2);
      if (hmax < -9) {
        m.geometry.dispose();
        continue;
      }
      group.add(m);
      chunks.push({ ci, cj, x0: X0 + ci * CHN * GS, z0: Z0 + cj * CHN * GS, m: [null, null, m], cur: -1, d: 1e9 });
    }
  const W = CHN * GS;
  const want = (c) => {
    const t = c.cur;
    const lo = (k) => NEAR[k] + (t >= 0 && t <= k ? 12 : 0); // trễ chuyển 12 m
    return c.d < lo(0) ? 0 : c.d < lo(1) ? 1 : 2;
  };
  const stats = { built: 0, ms: 0 };
  function update(cam) {
    const px = cam.x,
      pz = cam.z;
    const queue = [];
    for (const c of chunks) {
      const dx = Math.max(c.x0 - px, 0, px - c.x0 - W),
        dz = Math.max(c.z0 - pz, 0, pz - c.z0 - W);
      c.d = Math.hypot(dx, dz);
      const w = want(c);
      if (!c.m[w]) queue.push([c.d, c, w]);
      // hiện mức mịn nhất đã có, không mịn hơn mức cần
      let show = w;
      while (!c.m[show]) show++;
      if (show != c.cur) {
        if (c.cur >= 0 && c.m[c.cur]) c.m[c.cur].visible = false;
        c.m[show].visible = true;
        c.cur = show;
      }
      // giải phóng mức mịn khi đã ở xa
      for (const [k, far] of [
        [0, 420],
        [1, 1400],
      ])
        if (c.m[k] && c.d > far && c.cur != k) {
          group.remove(c.m[k]);
          c.m[k].geometry.dispose();
          c.m[k] = null;
        }
    }
    if (!queue.length) return;
    queue.sort((a, b) => a[0] - b[0]);
    const t0 = performance.now();
    for (const [, c, w] of queue) {
      const { m } = buildChunk(c.ci, c.cj, w);
      group.add(m);
      c.m[w] = m;
      stats.built++;
      if (performance.now() - t0 > 6) break;
    }
    stats.ms += performance.now() - t0;
  }
  /** máy quay trong bán kính r (m) quanh tâm đảo? */
  const near = (p, r) => Math.hypot(p.x - MTN.cx, p.z - MTN.cz) < r;
  return { group, update, near, stats, chunks };
}

/** Đá / gốc cây / khúc gỗ CC0 rải khắp đảo + cụm đá quanh nền đỉnh (dựng lại theo mức chất lượng); trả { group, colliders } */
export function addMountainProps(scene, models, level = 'mid') {
  const group = new THREE.Group(),
    circles = [];
  const nK = level == 'low' ? 0.6 : level == 'high' ? 1.3 : 1;
  const R = rngKit(mulberry32(7171));
  const scatter = (model, n, test, sc, coll, look, at = null) => {
    if (!model) return;
    const list = [];
    for (let i = 0; i < n * 60 && list.length < n; i++) {
      const [x, z] = at ? at(R) : [MTN.x0 + 30 + R.rng() * (MTN.size - 60), MTN.z0 + 30 + R.rng() * (MTN.size - 60)],
        h = mtnH(x, z);
      const sl = Math.abs(mtnH(x + 1, z) - h) + Math.abs(mtnH(x, z + 1) - h);
      if (!test(h, sl, x, z) || padW(x, z) > 0.02 || lakeClear(x, z, 1.5) || towerClear(x, z, 1.5) || zipClear(x, z, 1.5) || campClear(x, z, 1.5) || roadClear(x, z, 1.5)) continue;
      const t = trailQ(x, z);
      if (t && t.d < 2.6) continue;
      if (Math.hypot(x - PEAK.x, z - PEAK.z) < PEAK.r + 0.8) continue;
      const s = R.r(sc[0], sc[1]);
      // chừa chòi đỉnh + biển chỉ đường (bigsummit.js)
      const rr = Math.max(model.size.x, model.size.z) * 0.5 * s;
      if (CLEAR_CIRCLES.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + rr)) continue;
      list.push({ x, y: h - 0.15 * s, z, rot: R.r(0, 6.283), tx: R.r(-0.15, 0.15), tz: R.r(-0.15, 0.15), sx: s, sy: s * R.r(0.8, 1.15), sz: s * R.r(0.9, 1.1) });
      if (coll) circles.push({ x, z, r: Math.max(model.size.x, model.size.z) * 0.36 * s });
    }
    const inst = instanced(model, list, { look });
    group.add(inst.group);
  };
  scatter(models.rock_07, Math.round(70 * nK), (h, sl) => h > 3 && sl > 0.55, [3, 8], true, MOSSY);
  scatter(models.namaqualand_boulder_02, Math.round(130 * nK), (h, sl) => h > 1.2 && h < 200, [0.35, 1.0], true, MOSSY);
  // vài tảng đá trên bãi cát
  scatter(models.namaqualand_boulder_02, Math.round(24 * nK), (h) => h > 0.3 && h < 2, [0.4, 0.9], true, null);
  // mỏm đá quanh nền đỉnh
  scatter(models.rock_07, 12, (h) => h > 190, [1.4, 3.2], true, MOSSY, (Rr) => {
    const a = Rr.r(0, 6.283),
      r = PEAK.r + Rr.r(2, 26);
    return [PEAK.x + Math.cos(a) * r, PEAK.z + Math.sin(a) * r];
  });
  // ụ đá đánh dấu đỉnh (xếp chồng tảng đá nhỏ dần): góc tây nam nền đỉnh, cạnh chòi ngắm cảnh
  {
    const CX = PEAK.x - 4.6,
      CZ = PEAK.z + 4.4;
    const M = models.namaqualand_boulder_02;
    if (M) {
      const list = [];
      let y = PEAK.y - 0.1;
      for (let k = 0; k < 6; k++) {
        const s = 1.25 - k * 0.17;
        list.push({ x: CX + R.r(-0.08, 0.08), y, z: CZ + R.r(-0.08, 0.08), rot: R.r(0, 6.283), tx: R.r(-0.1, 0.1), tz: R.r(-0.1, 0.1), sx: s, sy: s * 0.8, sz: s });
        y += M.size.y * s * 0.62;
      }
      group.add(instanced(M, list, { look: MOSSY }).group);
      circles.push({ x: CX, z: CZ, r: Math.max(M.size.x, M.size.z) * 0.5 * 1.25 });
    }
  }
  scatter(models.tree_stump_01, Math.round(22 * nK), (h, sl) => h > 4 && sl < 0.9, [0.8, 1.2], true, null);
  scatter(models.dead_tree_trunk, Math.round(16 * nK), (h, sl) => h > 4 && sl < 0.7, [1.2, 1.8], false, null);
  scene.add(group);
  return { group, colliders: { circles } };
}
