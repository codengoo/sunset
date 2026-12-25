/* Đảo chính và các đảo xa (hải đăng: lighthouse.js) */
import './groundsites.js'; // san nền công trình mới (groundmods.js) — nạp trước khi tính lưới đảo chính
import * as THREE from 'three';
import { applyGround } from './groundmods.js';
import { WIND, fbm } from './util.js';
import { SEA, WET_TOP } from './sealevel.js';
import { DIRT, LAND, LH, STREAM, STREAM_R, SUMMIT, TUNNEL, pathCut, pathDist, pathType, tunnelFloor } from './route.js';
import * as H0 from './height.js';
import { hBase } from './height.js';
import { barnFlat } from './barnsite.js';
import { harborGround } from './harborsite.js';
import { pierFlat } from './piersite.js';
import { EXIT_PATCH, exitCut, exitSkipCell } from './exitroute.js';
import { CABLE_PATCH, cableCut, cableDirtK, cableSkipCell } from './cableroute.js';
import { HALL_PATCH } from './stationhallsite.js';

export const IC = new THREE.Vector2(H0.IC.x, H0.IC.y); // tâm đảo chính
export const PLAT = H0.PLAT;
/* Đảo lân cận nối cầu (đi bộ được) + đảo xa: cùng công thức hình đảo.
 * Đảo xa đông bắc: giữ "bản thiết kế" cũ (tâm 500,-900, r 300) nhưng dời lại gần ~190m theo phương tới đảo chính
 * và nâng cao gấp 1.6 (đỉnh ~160m); nối cầu đá vòm từ đảo chính, đi bộ được (lưới chi tiết, cây, cỏ, đá quanh bãi đáp). */
export const ISLETS = [
  { id: 'sw', x: -120, z: 170, r: 55, H: 15, seed: 1.3, seg: 110, walk: true },
  { id: 'mtn', x: -1500, z: 900, r: 520, H: 190, seed: 7.7, seg: 96 },
  { id: 'west', x: -2600, z: -80, r: 380, H: 110, seed: 5.2, seg: 240, walk: true }, // đi bộ được: đường ô tô, ray, nhà máy điện
  { id: 'ne', x: 430, z: -720, r: 300, H: 144, k: 1, hk: 1.6, x0: 500, z0: -900, r0: 300, H0: 90, seed: 9.4, seg: 300, walk: true, big: true },
];
/** Độ cao đảo I tại (x,z) (âm ngoài bờ; vành ngoài chìm sâu để không lộ mép lưới vuông dưới nước) */
export function isletH(I, x, z) {
  // đảo đã dời + co đều: tra về toạ độ bản thiết kế rồi nhân độ cao theo k
  if (I.k) {
    const h = isletH({ x: I.x0, z: I.z0, r: I.r0, H: I.H0, seed: I.seed }, I.x0 + (x - I.x) / I.k, I.z0 + (z - I.z) / I.k) * I.k * (I.hk || 1);
    return I.big ? landing(x, z, h) : h;
  }
  const { x: cx, z: cz, r, H, seed } = I,
    d = Math.hypot(x - cx, z - cz) / r;
  const n = fbm((x / r) * 2.2 + seed, (z / r) * 2.2 - seed),
    rid = 1 - Math.abs(fbm((x / r) * 4 - seed, (z / r) * 4 + seed) * 2 - 1);
  const dd = Math.min(1, d * (0.85 + 0.4 * fbm(x / r + seed * 2, z / r)));
  // vành chìm theo bán kính (trước theo ô vuông của lưới): bãi cạn quanh đảo tròn, góc ô vuông chìm sâu, không lộ hình vuông
  const er = Math.hypot(x - cx, z - cz) / (r * 1.2),
    rim = Math.min(1, Math.max(0, (er - 0.72) / 0.28));
  return Math.pow(Math.max(0, 1 - dd * dd), 1.6) * H * (0.35 + 0.8 * n + 0.35 * rid) - H * 0.05 - rim * rim * (3 - 2 * rim) * H * 0.25;
}
/** Bãi đáp đầu cầu trên Đảo xa đông bắc: dải cát thoải ra biển (dốc ~10%), lên dần thành thềm cỏ rồi nhập vào sườn núi */
function landing(x, z, h) {
  const dx = x - LAND.x,
    dz = z - LAND.z,
    s = dx * LAND.ix + dz * LAND.iz,
    l = Math.abs(-dx * LAND.iz + dz * LAND.ix);
  if (s < -60 || s > 120 || l > 90) return h;
  const sm = (a, b, t) => {
    const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  const nz = fbm(x * 0.06, z * 0.06) - 0.5,
    target = 0.5 + 0.1 * s + Math.max(0, s - 40) * 0.12 + nz * 1.2 + (l / 60) ** 2 * 2,
    w = sm(85, 52, l + nz * 14) * sm(115, 78, s) * sm(-58, -36, s);
  return h + (target - h) * w;
}
const WALK_ISLETS = ISLETS.filter((I) => I.walk);
/** Độ cao thay thế cho đảo đi bộ (module khác dựng lại đảo, vd. Đảo Vọng Hải bổ đôi: nesite.js): id -> f(x,z) */
export const ISLET_H = {};
/** Độ cao đảo lân cận (đi bộ được) — -99 nếu xa các đảo */
export function isletsAt(x, z) {
  let h = -99;
  for (const I of WALK_ISLETS) if (Math.abs(x - I.x) < I.r * 1.2 && Math.abs(z - I.z) < I.r * 1.2) h = Math.max(h, applyGround(I.id, x, z, ISLET_H[I.id] ? ISLET_H[I.id](x, z) : isletH(I, x, z)));
  return h;
}
/* Bãi ngầm ngoài khơi tây bắc hải đăng (đỉnh chỉ sâu ~0.5m, nổi vòng bọt trắng giữa biển): hạ xuống ~3.2m.
 * Chỉ hạ phần dưới -0.2m, lượng hạ liên tục theo độ cao + khoảng cách, nên bờ biển gần đó không đổi */
const SHOAL = { x: -4, z: -172, rx: 52, rz: 44, to: -3.2 };
function sinkShoal(x, z, h) {
  if (h > -0.2) return h;
  const e = Math.hypot((x - SHOAL.x) / SHOAL.rx, (z - SHOAL.z) / SHOAL.rz);
  if (e >= 1) return h;
  const sm = (a, b, t) => {
    const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  return h - Math.max(0, h - SHOAL.to) * sm(1, 0.55, e) * sm(-0.2, -1.1, h);
}
/** Độ cao đảo chính: núi + san phẳng đỉnh + rãnh đường mòn / lòng suối + rãnh hầm */
function hMain(x, z) {
  let h = pierFlat(x, z, barnFlat(x, z, hBase(x, z)), hBase) - pathCut(x, z);
  h = sinkShoal(x, z, h);
  h = harborGround(x, z, h); // bến cảng bờ đông nam (harborsite.js)
  // sân đá hải đăng trên đỉnh: dưới sân hạ đất dưới mặt sân; ngoài mép đắp dốc thoải 3 m lên ngang mép sân (đường mòn tới sân không bậc)
  {
    const dh = Math.hypot(x - LH.x, z - LH.z);
    if (dh < LH.RT + 3) {
      const yT = LH.yS - 0.03;
      if (dh < LH.RT - 0.05) h = Math.min(h, LH.yS - 0.04);
      else if (h < yT) {
        const t = Math.max(0, (dh - LH.RT) / 3);
        h = yT + (h - yT) * t * t * (3 - 2 * t);
      }
    }
  }
  const T = TUNNEL,
    s = x - SUMMIT.x,
    lat = Math.abs(z - SUMMIT.z);
  if (lat < T.W / 2 + 0.3 && ((s > T.s0 - 0.3 && s < T.sP1 + 0.6) || (s > T.sP2 - 0.6 && s < T.sEnd + 6))) h = Math.min(h, tunnelFloor(s, PLAT) - 0.03);
  h = exitCut(x, z, h); // rãnh + sân + bậc lối ra bờ suối (exitroute.js)
  h = cableCut(x, z, h); // rãnh + cầu thang + chiếu nghỉ hầm ga cáp treo (cableroute.js)
  // lòng hải đăng: khoét xuống dưới sàn tầng hầm. Vách khoét dựng đứng (dl ~3.0–3.3) nằm trọn trong vành ô lưới mịn bị bỏ
  // giữa vách trong / vách ngoài tháp (LH_RING), nên không chui vào ống hầm nhánh, không lộ qua lỗ hầm hay lối cửa
  const dl = Math.hypot(x - LH.x, z - LH.z);
  if (dl < LH.R0 - 0.15) h = Math.min(h, LH.yb - 0.8 + Math.max(0, dl - LH.RI - 0.6) * 30);
  // lối cửa + bậc đá ngoài cửa: hạ đất xuống dưới mặt sàn cửa
  if (dl < LH.R0 + 2.1) {
    const ux = Math.cos(LH.aDoor),
      uz = Math.sin(LH.aDoor),
      along = (x - LH.x) * ux + (z - LH.z) * uz,
      side = Math.abs(-(x - LH.x) * uz + (z - LH.z) * ux);
    if (along > 0 && side < LH.doorW / 2 + 0.38) h = Math.min(h, LH.yD - 0.35 - 0.12 * Math.max(0, Math.ceil((dl - LH.R0 - 0.84) / 0.45)));
  }
  return applyGround('main', x, z, h); // san nền công trình mới (groundmods.js)
}
/** Mặt đất thêm do module khác dựng (vd. ô lưới chi tiết quanh ga cáp treo trên Đảo núi lớn): f(x,z) -> độ cao, -99 nếu ngoài */
export const EXTRA_GROUND = [];
/** Độ cao địa hình (đảo chính + hai đảo nối cầu + mặt đất thêm) */
export function hAt(x, z) {
  const h = hMain(x, z);
  let m = Math.max(h, isletsAt(x, z));
  for (const f of EXTRA_GROUND) m = Math.max(m, f(x, z));
  return m;
}

/* Lưới địa hình: dùng chung cho mesh và cho meshH() (độ cao đúng theo tam giác đã dựng) */
const TS = 520,
  SEG = 300,
  STEP = TS / SEG,
  GX0 = IC.x - TS / 2,
  GZ0 = IC.y - TS / 2,
  GN = SEG + 1;
const GH = new Float32Array(GN * GN);
for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) GH[j * GN + i] = hMain(GX0 + i * STEP, GZ0 + j * STEP);
/* Ô lưới cần vá bằng lưới mịn (rãnh hầm, lòng suối hẹp hơn ô lưới 1.73m): các ô này bị bỏ khỏi lưới chính,
 * thay bằng lưới mịn ${PN}x${PN} mỗi ô; đỉnh trên cạnh giáp ô thường lấy theo lưới thô để không hở mép */
const PN = 6,
  PCELL = new Set();
/** lùi tâm ô lưới mịn khỏi hai vách tháp hải đăng (nửa đường chéo ô ~0.2m): ô có tâm trong vành [RI+, R0-] bị bỏ */
const LH_RING = 0.22;
{
  const cell = (x, z) => [Math.floor((x - GX0) / STEP), Math.floor((z - GZ0) / STEP)];
  const addRect = (x0, x1, z0, z1) => {
    const [i0, j0] = cell(x0, z0),
      [i1, j1] = cell(x1, z1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) PCELL.add(j * SEG + i);
  };
  addRect(SUMMIT.x + TUNNEL.s0 - 1.5, SUMMIT.x + TUNNEL.sP1 + 2.5, SUMMIT.z - TUNNEL.W / 2 - 3, SUMMIT.z + TUNNEL.W / 2 + 3);
  addRect(SUMMIT.x + TUNNEL.sP2 - 2.5, SUMMIT.x + TUNNEL.sEnd + 7, SUMMIT.z - TUNNEL.W / 2 - 3, SUMMIT.z + TUNNEL.W / 2 + 3);
  addRect(LH.x - 4.5, LH.x + 4.5, LH.z - 4.5, LH.z + 4.5);
  for (const p of STREAM_R.pts) addRect(p.x - 4.4, p.x + 4.4, p.z - 4.4, p.z + 4.4); // bờ suối (bãi bồi khúc cua rộng hơn)
  for (const r of EXIT_PATCH) addRect(r[0], r[1], r[2], r[3]);
  for (const r of CABLE_PATCH) addRect(r[0], r[1], r[2], r[3]);
  for (const r of HALL_PATCH) addRect(r[0], r[1], r[2], r[3]); // chân tường sảnh Ga Hoàng Hôn
}
const inPatch = (x, z) => {
  const i = Math.floor((x - GX0) / STEP),
    j = Math.floor((z - GZ0) / STEP);
  return i >= 0 && j >= 0 && i < SEG && j < SEG && PCELL.has(j * SEG + i);
};
/** Độ cao đúng trên bề mặt lưới tam giác (để đặt đường, đá, cây sát mặt đất) */
export function meshH(x, z) {
  if (inPatch(x, z)) return hMain(x, z);
  return gridH(x, z);
}
function gridH(x, z) {
  const fx = (x - GX0) / STEP,
    fz = (z - GZ0) / STEP,
    i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= SEG || j >= SEG) return hAt(x, z);
  const hi = isletsAt(x, z);
  const u = fx - i,
    v = fz - j;
  const ha = GH[j * GN + i],
    hb = GH[(j + 1) * GN + i],
    hc = GH[(j + 1) * GN + i + 1],
    hd = GH[j * GN + i + 1];
  // PlaneGeometry chia ô theo đường chéo b–d
  return Math.max(hi, u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v));
}
/** Hình đảo thay thế (module khác dựng lại đảo, vd. Đảo núi lớn có bãi cát thoải): id -> f(x,z); dùng cho đáy biển */
export const ISLET_SHAPE = {};
/** Độ cao đáy biển thật sự có lưới vẽ tại (x,z) (lưới đảo chính hoặc lưới vuông của một đảo); null nếu không có lưới nào */
export function seabedAt(x, z) {
  let h = x >= GX0 && z >= GZ0 && x <= GX0 + TS && z <= GZ0 + TS ? hAt(x, z) : null;
  for (const I of ISLETS)
    if (Math.abs(x - I.x) < I.r * 1.2 && Math.abs(z - I.z) < I.r * 1.2) {
      const v = ISLET_SHAPE[I.id] ? ISLET_SHAPE[I.id](x, z) : isletH(I, x, z);
      h = h == null ? v : Math.max(h, v);
    }
  return h;
}
export const slope = (x, z, h) => Math.abs(hAt(x + 1, z) - h) + Math.abs(hAt(x, z + 1) - h);

/** Chỗ người xem đứng */
export const CAM0 = new THREE.Vector3(32, 0, 6);
CAM0.y = hAt(CAM0.x, CAM0.z) + 2.2;

export function addTerrain(scene) {
  const tg = new THREE.PlaneGeometry(TS, TS, SEG, SEG);
  tg.rotateX(-Math.PI / 2);
  tg.translate(IC.x, 0, IC.y);
  const P = tg.attributes.position,
    cols = [];
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i),
      z = P.getZ(i),
      h = GH[Math.round((z - GZ0) / STEP) * GN + Math.round((x - GX0) / STEP)];
    P.setY(i, h);
    colorAt(x, z, h, tmp);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  tg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  tg.computeVertexNormals();
  // bỏ các ô lưới trong vùng vá (rãnh hầm): thay bằng lưới mịn bám đúng vách rãnh
  {
    const idx = tg.index.array,
      keep = [];
    for (let iy = 0; iy < SEG; iy++)
      for (let ix = 0; ix < SEG; ix++) {
        const o = (iy * SEG + ix) * 6;
        if (PCELL.has(iy * SEG + ix)) continue;
        for (let k = 0; k < 6; k++) keep.push(idx[o + k]);
      }
    tg.setIndex(keep);
  }
  const mat = detailMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  const terrain = new THREE.Mesh(tg, mat);
  terrain.receiveShadow = terrain.castShadow = true;
  terrain.customDepthMaterial = holeDepth();
  scene.add(terrain);
  {
    // lưới mịn chung cho mọi ô vá (đỉnh dùng chung -> pháp tuyến mượt qua các ô)
    const VID = new Map(),
      pos = [],
      cl = [],
      idx = [];
    const has = (i, j) => i >= 0 && j >= 0 && i < SEG && j < SEG && PCELL.has(j * SEG + i);
    const vid = (fi, fj) => {
      const k = fi * 100000 + fj;
      let v = VID.get(k);
      if (v != null) return v;
      const x = GX0 + (fi / PN) * STEP,
        z = GZ0 + (fj / PN) * STEP,
        ci = Math.floor(fi / PN),
        cj = Math.floor(fj / PN),
        ei = fi % PN == 0,
        ej = fj % PN == 0;
      // trên cạnh giáp ô thường -> theo lưới thô
      let coarse = false;
      if (ei && ej) coarse = true;
      else if (ei) coarse = !has(ci - 1, cj) || !has(ci, cj);
      else if (ej) coarse = !has(ci, cj - 1) || !has(ci, cj);
      const h = coarse ? gridH(x, z) : hMain(x, z);
      pos.push(x, h, z);
      colorAt(x, z, h, tmp);
      cl.push(tmp.r, tmp.g, tmp.b);
      VID.set(k, (v = pos.length / 3 - 1));
      return v;
    };
    for (const key of PCELL) {
      const ci = key % SEG,
        cj = Math.floor(key / SEG);
      for (let b = 0; b < PN; b++)
        for (let a = 0; a < PN; a++) {
          const fi = ci * PN + a,
            fj = cj * PN + b;
          // trong bề dày tường cửa hầm: bỏ ô (vách đất dựng đứng từ sàn rãnh lên mặt núi lộ qua lỗ vòm); tường cửa + ống hầm che kín
          {
            const s = GX0 + ((fi + 0.5) / PN) * STEP - SUMMIT.x,
              lat = Math.abs(GZ0 + ((fj + 0.5) / PN) * STEP - SUMMIT.z);
            if (lat < TUNNEL.W / 2 + 0.45 && ((s > TUNNEL.sP2 - 0.85 && s < TUNNEL.sP2 + 0.15) || (s > TUNNEL.sP1 - 0.15 && s < TUNNEL.sP1 + 0.85))) continue;
            if (exitSkipCell(s + SUMMIT.x, GZ0 + ((fj + 0.5) / PN) * STEP)) continue;
            if (cableSkipCell(s + SUMMIT.x, GZ0 + ((fj + 0.5) / PN) * STEP)) continue;
            // trong bề dày tường hải đăng: bỏ ô (vách khoét lòng tháp); tường trong / ngoài, lối cửa, ống hầm nhánh che kín
            const dl = Math.hypot(s + SUMMIT.x - LH.x, GZ0 + ((fj + 0.5) / PN) * STEP - LH.z);
            if (dl > LH.RI + LH_RING && dl < LH.R0 - LH_RING) continue;
          }
          const v00 = vid(fi, fj),
            v10 = vid(fi + 1, fj),
            v01 = vid(fi, fj + 1),
            v11 = vid(fi + 1, fj + 1);
          idx.push(v00, v01, v10, v10, v01, v11);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = m.castShadow = true;
    scene.add(m);
  }
  return terrain;
}
const cS = new THREE.Color(0xd8c39a),
  cWet = new THREE.Color(0x8c7a5c),
  cG = new THREE.Color(0x4f6b32),
  cG2 = new THREE.Color(0x2f4a23),
  cR = new THREE.Color(0x6f6a62),
  cDirt = new THREE.Color(0x6b4e33),
  cGravel = new THREE.Color(0x7d766a),
  cPlat = new THREE.Color(0x7a6a4a),
  cMud = new THREE.Color(0x3b3226),
  tmp = new THREE.Color();
/** Màu đỉnh địa hình: cát / cỏ / đá theo độ cao, đường mòn, bờ suối, nền đỉnh */
function colorAt(x, z, h, tmp) {
  {
    const n = fbm(x * 0.05, z * 0.05);
    if (h < 0.4) tmp.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
    else if (h < 2.2) tmp.copy(cS);
    else if (h < 30)
      tmp
        .copy(cG)
        .lerp(cG2, n)
        .lerp(cS, Math.min(1, Math.max(0, (3.4 + (n - 0.5) * 1.2 - h) / 1.6)));
    else tmp.copy(cG2).lerp(cR, Math.min(0.55, (h - 30) / 40) * (0.5 + n));
    tmp.multiplyScalar(0.9 + n * 0.2);
    // đường mòn: tô màu đất/sỏi, mép loang theo nhiễu
    const pd = pathDist(x, z);
    if (pd < 3.5) {
      const ragged = 0.35 * (fbm(x * 0.6, z * 0.6) - 0.5),
        k = 1 - Math.min(1, Math.max(0, (pd - 0.5 + ragged) / 2.2));
      const ty = pathType(x, z);
      if (ty == STREAM) {
        // bờ suối ướt sẫm màu, rộng hơn mặt đường
        const kw = 1 - Math.min(1, Math.max(0, (pd - 1.2 + ragged) / 2.3));
        tmp.lerp(cMud, kw * 0.8);
      } else if (k > 0) tmp.lerp(ty == DIRT ? cDirt : cGravel, k * 0.85);
    }
    if (Math.abs(z - SUMMIT.z) < TUNNEL.W / 2 + 1 && x - SUMMIT.x > TUNNEL.sP2 - 1 && x - SUMMIT.x < TUNNEL.sEnd + 5) tmp.lerp(cDirt, 0.7);
    {
      const kc = cableDirtK(x, z); // vách đất rãnh hầm ga cáp treo: màu đất, không phải cỏ
      if (kc > 0) tmp.lerp(cDirt, 0.75 * kc);
    }
    const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
    if (ds < SUMMIT.r + 1.5) tmp.lerp(cPlat, 0.5 * Math.min(1, (SUMMIT.r + 1.5 - ds) / 2.5));
  }
  return tmp;
}

/** Chi tiết texture CC0 (cỏ lá / cát biển) nhân lên màu đỉnh: chia cho màu trung bình (mip nhỏ nhất)
 *  nên giữ nguyên tông màu đã chỉnh, chỉ thêm vân; mờ dần ở xa; chỉ bật khi ảnh đã tải xong */
export const TERRAIN_DETAIL = {
  k: { value: 0 },
  grass: { value: null },
  sand: { value: null }, // cát khô (Sand 03)
  sandN: { value: null },
  wet: { value: null }, // cát ướt sát mép nước (Damp Beach Sand 02, có vân gợn)
  wetN: { value: null },
  rock: { value: null }, // vách dốc đứng (Rock Face 03, chiếu ba mặt)
};
/* Lỗ khoét mặt đất cho rãnh hở của module khác (hntunnel.js: rãnh hai đầu hầm dưới biển) mà không đổi lưới địa hình:
 * bỏ vẽ (cả bóng) phần mặt đất trong hộp xoay. Tối đa 4 hộp; A = (tâm x, tâm z, hướng dọc x, z), B = (nửa dài, nửa rộng, y thấp, y cao) */
export const TERRAIN_HOLES = {
  A: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  B: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
};
const HOLE_GLSL =
  'uniform vec4 uHoA[4],uHoB[4];void holeClip(vec3 p){for(int i=0;i<4;i++){vec2 d=p.xz-uHoA[i].xy;' +
  'if(abs(dot(d,uHoA[i].zw))<uHoB[i].x&&abs(dot(d,vec2(-uHoA[i].w,uHoA[i].z)))<uHoB[i].y&&p.y>uHoB[i].z&&p.y<uHoB[i].w)discard;}}\n';
let holeDM = null;
/** vật liệu bóng (shadow map) cho địa hình có lỗ khoét */
function holeDepth() {
  if (holeDM) return holeDM;
  holeDM = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  holeDM.onBeforeCompile = (sh) => {
    sh.uniforms.uHoA = TERRAIN_HOLES.A;
    sh.uniforms.uHoB = TERRAIN_HOLES.B;
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = 'varying vec3 vWp;' + HOLE_GLSL + sh.fragmentShader.replace('void main() {', 'void main() {holeClip(vWp);');
  };
  holeDM.customProgramCacheKey = () => 'terrainHoleDepth';
  return holeDM;
}
/* Mặt đất: vân texture CC0 nhân lên màu đỉnh; cát khô sáng / cát ướt sẫm và bóng hơn ở dải 0–0.9m (sóng tràn tới),
 * vân gợn cát (normal map + gợn sóng thủ tục vuông góc hướng gió), chuyển sang cỏ mềm theo nhiễu */
export function detailMat(mat, { beach = true } = {}) {
  // beach=false: mặt đất trên cao (ruộng bậc thang...) không bao giờ có cát / cát ướt -> bỏ 4 texture cát (tiết kiệm texture unit:
  // vật liệu đã có nhiều texture riêng + bóng + thời tiết dễ vượt giới hạn 16 sampler, chương trình không link được -> mặt ruộng biến mất)
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.dK = TERRAIN_DETAIL.k;
    sh.uniforms.tGrass = TERRAIN_DETAIL.grass;
    sh.uniforms.tSand = TERRAIN_DETAIL.sand;
    sh.uniforms.tSandN = TERRAIN_DETAIL.sandN;
    sh.uniforms.tWet = TERRAIN_DETAIL.wet;
    sh.uniforms.tWetN = TERRAIN_DETAIL.wetN;
    sh.uniforms.tRock = TERRAIN_DETAIL.rock;
    sh.uniforms.cT = WIND;
    sh.uniforms.uSea = SEA;
    sh.uniforms.uWet = WET_TOP;
    sh.uniforms.uHoA = TERRAIN_HOLES.A;
    sh.uniforms.uHoB = TERRAIN_HOLES.B;
    sh.vertexShader =
      'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader =
      (beach ? '' : '#define TD_NOBEACH\n') +
      'varying vec3 vWp;uniform float dK,cT,uSea,uWet;uniform sampler2D tGrass,tRock;\n#ifndef TD_NOBEACH\nuniform sampler2D tSand,tSandN,tWet,tWetN;\n#endif\nfloat sK,wK,dF,stK;\n' +
      HOLE_GLSL +
      sh.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        holeClip(vWp);
        sK=0.;wK=0.;dF=0.;stK=0.;
        if(dK>0.){
         // mặt dốc đứng (vách khoét, rãnh hầm, bờ taluy): vân cỏ/cát chiếu theo xz bị kéo thành sọc dọc ->
         // thay bằng đá Rock Face 03 chiếu ba mặt (triplanar) theo pháp tuyến mặt tam giác
         vec3 fn=normalize(cross(dFdx(vWp),dFdy(vWp))),bw=pow(abs(fn),vec3(4.));bw/=bw.x+bw.y+bw.z;
         vec3 rk=texture2D(tRock,vWp.zy*.3).rgb*bw.x+texture2D(tRock,vWp.xz*.3).rgb*bw.y+texture2D(tRock,vWp.xy*.3).rgb*bw.z;
         stK=1.-smoothstep(.4,.64,abs(fn.y));vec2 a=vWp.xz*.33,b=vWp.xz*.071;
         vec3 g=texture2D(tGrass,a).rgb*.6+texture2D(tGrass,b).rgb*.4,ga=texture2D(tGrass,a,14.).rgb+.03;
         #ifndef TD_NOBEACH
         vec3 s=texture2D(tSand,a*.7).rgb*.65+texture2D(tSand,b).rgb*.35,sa=texture2D(tSand,a,14.).rgb+.03;
         vec3 w=texture2D(tWet,a*.6).rgb*.7+texture2D(tWet,b*.9).rgb*.3,wa=texture2D(tWet,a,14.).rgb+.03;
         #else
         vec3 s=vec3(1.),sa=vec3(1.),w=vec3(1.),wa=vec3(1.);
         #endif
         float nz=texture2D(tGrass,vWp.xz*.013,5.).g/(ga.g)-1.;
         #ifndef TD_NOBEACH
         sK=1.-smoothstep(1.6,3.8,vWp.y+nz*1.4);
         #endif
         // cát ướt: dải sóng tràn trên mực triều hiện tại + vùng nước vừa rút (dưới mức cao nhất ~3 giờ qua)
         wK=max(1.-smoothstep(.12,.95,vWp.y-uSea+nz*.25),1.-smoothstep(-.05,.3,vWp.y-uWet+nz*.12))*sK;
         vec3 sd=mix(s/sa,w/wa,wK),d=mix(g/ga,sd,sK);
         dF=dK*(1.-smoothstep(50.,240.,distance(vWp,cameraPosition)));
         diffuseColor.rgb*=mix(vec3(1.),clamp(d,.35,1.8),dF*.75);
         diffuseColor.rgb*=mix(1.,.74,wK);
         // caustics: lưới vệt sáng nhẹ chạy chậm trên cát dưới nước nông (mờ dần ra chỗ sâu và ở xa)
         float uw=smoothstep(.05,-.3,vWp.y-uSea)*(1.-smoothstep(2.,6.,uSea-vWp.y))*dF;
         if(uw>.01){vec2 q=vWp.xz*1.25,q2=vWp.xz*2.1+vec2(3.1,-1.7);
          float c1=sin(q.x+sin(q.y*.83+cT*.9)*1.4)*sin(q.y*1.13+sin(q.x*.71-cT*.8)*1.4);
          float c2=sin(q2.x+sin(q2.y*.9-cT*1.1)*1.3)*sin(q2.y*1.07+sin(q2.x*.77+cT*.7)*1.3);
          diffuseColor.rgb*=1.+(pow(1.-abs(c1),8.)*.6+pow(1.-abs(c2),8.)*.4)*uw*.6;}
         diffuseColor.rgb=mix(diffuseColor.rgb,rk*vec3(.9,.84,.76),stK);}`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        #ifndef TD_NOBEACH
        if(dF>0.&&sK>.01&&stK<.99){vec2 a=vWp.xz*.33;
         vec3 n1=texture2D(tSandN,a*.7).xyz*2.-1.,n2=texture2D(tWetN,a*.6).xyz*2.-1.;vec3 nt=mix(n1,n2,wK);
         // gợn cát gió: sóng nhỏ ~14cm vuông góc hướng tây nam, chỉ trên cát khô
         vec2 rd=normalize(vec2(.8,.6));float rp=dot(vWp.xz,rd)*44.+sin(dot(vWp.xz,vec2(-.6,.8))*3.)*2.;
         float rip=cos(rp)*.35*(1.-wK)*(1.-smoothstep(25.,60.,distance(vWp,cameraPosition)));
         vec3 pw=vec3(nt.x*.8+rd.x*rip,0.,nt.y*.8+rd.y*rip)*dF*sK*(1.-stK);
         normal=normalize(normal+(viewMatrix*vec4(pw,0.)).xyz);}
        #endif`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.42,wK);');
  };
  mat.customProgramCacheKey = () => (beach ? 'terrainDetail4' : 'terrainDetail4nb');
  return mat;
}

/** Đảo lân cận / đảo xa: hai đảo nối cầu có màu cỏ/cát như đảo chính + texture chi tiết, đảo xa chỉ tô màu */
function islet(scene, I) {
  const { x: cx, z: cz, r, H, seg } = I;
  const g = new THREE.PlaneGeometry(r * 2.4, r * 2.4, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  const p = g.attributes.position,
    cl = [],
    c1 = new THREE.Color(0x3d5530),
    c2 = new THREE.Color(0x5d5a52),
    c3 = new THREE.Color(0xb9a27a),
    cS = new THREE.Color(0xd8c39a),
    cG = new THREE.Color(0x4f6b32),
    cG2 = new THREE.Color(0x2f4a23),
    cWet = new THREE.Color(0x8c7a5c),
    t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      h = I.walk ? applyGround(I.id, x, z, isletH(I, x, z)) : isletH(I, x, z);
    p.setY(i, h);
    if (I.walk) {
      const n = fbm(x * 0.05, z * 0.05);
      if (h < 0.4) t.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
      else if (h < 2) t.copy(cS);
      else
        t.copy(cG)
          .lerp(cG2, n)
          .lerp(cS, Math.max(0, 3 - h))
          .lerp(c2, Math.min(0.5, Math.max(0, h / H - 0.6)));
      t.multiplyScalar(0.9 + n * 0.2);
    } else t.copy(h < H * 0.02 ? c3 : c1).lerp(c2, Math.min(1, Math.max(0, h / H - 0.35) * 2));
    cl.push(t.r, t.g, t.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: I.walk ? 0.95 : 1,
  });
  const m = new THREE.Mesh(g, I.walk ? detailMat(mat) : mat);
  if (I.walk) (m.receiveShadow = m.castShadow = true), (m.customDepthMaterial = holeDepth());
  scene.add(m);
  return m;
}
export function addIslets(scene) {
  for (const I of ISLETS) islet(scene, I);
}


