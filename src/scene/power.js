/* Lưới điện Hòn Tây – Núi Mây – các đảo (worker điện, xem docs/transport-plan.md mục 7):
 * - Nhà máy điện hạt nhân Hòn Tây (nuclear.js) + nền san (powersite.js).
 * - Đường dây 220 kV 2 mạch: 9 cột thép giàn (cổng 22 m, đỡ 45 m, vượt biển 110 m sơn đỏ trắng + đèn báo không),
 *   nhịp vượt eo Tây 893 m; dây võng theo đường xích (catenary), chuỗi sứ thuỷ tinh (đỡ: chuỗi treo, néo: chuỗi căng + lèo),
 *   2 dây chống sét, quả cầu cảnh báo hàng không trên nhịp vượt biển. Dây giữ tối thiểu ~1.5 px trên màn hình (không nhấp nháy).
 * - TBA Núi Mây 220/110/22 kV ngoài trời trên nền cắt +48.1 (tường chắn, sỏi, cổng thép cột 9, máy cắt, máy biến áp, nhà điều khiển,
 *   giá đầu cáp 110 kV); TBA Ga Hòn Tây, TBA Hòn Ngọc (kiốt, Hòn Ngọc trên bệ +1.2); TBA Hoàng Hôn (GIS trong nhà đá), TBA Vọng Hải (GIS trong nhà).
 * - Cáp ngầm 110 / 22 kV luồn trong dầm cầu: chỉ là dữ liệu (POWER.cables). Trên đất: nắp hào bê tông ở đoạn không theo đường,
 *   cọc mốc "CÁP NGẦM" dọc đoạn đi dưới lề đường.
 * - Âm ù máy biến áp khi lại gần (audio(cam) -> src/audio/powerSound.js). Mốc bản đồ: POWER_MARKS / POWER_LINES.
 * Đăng ký vùng (regions.js): plant, hvWest (theo PLAN_REGIONS) + hvMtn, tba* nhỏ. */
import * as THREE from 'three';
import { POWER, PLAN_REGIONS } from './routes-plan.js';
import { registerRegion } from './regions.js';
import { EXTRA_GROUND, hAt } from './terrain.js';
import { groundH } from './orbitpan.js';
import { addDetailMod } from './mtnpatch.js';
import { CLEAR_FNS } from './route.js';
import { ISLE_NAMES } from './islenames.js';
import {
  CABLES,
  NM_SLAB,
  NM_YARD,
  PAD_Y,
  PLANT_SLAB,
  POWER_MODS,
  SUBS,
  TOWERS,
  TOWER_KIND,
  attach,
  attachEW,
  catenary,
  growPoly,
  inBridge,
  nearRail,
  nearRoad,
  polyDist,
  powerGround,
  spanC,
  LAYOUT,
} from './powersite.js';
import { buildPlant, latticeGantry, lampPole, palisade, plantProxy, postIns, stand, transformer, updateSteam } from './nuclear.js';
import { boxGeo, makeKit, mat, setKitNight, signMesh } from './powerkit.js';
import { WIND } from './util.js';

const V = (x, y, z) => ({ x, y, z });

/* ---------- nền san: nạp lúc import (trước khi lưới địa hình dựng / cây rải) ---------- */
// Núi Mây: nền cắt TBA qua móc lưới mịn của mtnpatch
{
  const m = POWER_MODS.find((q) => q.id == 'power-tba-nm');
  addDetailMod((x, z, h) => (x > m.x0 && x < m.x1 && z > m.z0 && z < m.z1 ? m.fn(x, z, h) : h), m);
}
// chừa cây / cỏ / đá: nền nhà máy, sân TBA, chân cột
CLEAR_FNS.push((x, z, pad = 0) => {
  if (x < -3060 || x > -1500 || z < -300 || z > 820) {
    for (const s of SUBS) if (Math.abs(x - s.x) < 10 + pad && Math.abs(z - s.z) < 10 + pad) return true;
    return false;
  }
  if (polyDist(PLANT_SLAB, x, z) < 4 + pad) return true;
  if (polyDist(NM_SLAB, x, z) < 3 + pad) return true;
  for (const T of TOWERS) {
    const r = T.kind == 'cross' ? 13 : 6;
    if (Math.abs(x - T.x) < r + pad && Math.abs(z - T.z) < r + pad) return true;
  }
  for (const s of SUBS) if (Math.abs(x - s.x) < 10 + pad && Math.abs(z - s.z) < 10 + pad) return true;
  return false;
});

/** mặt đất tại (x, z) sau khi san nền (đảo xa chưa đi bộ được: lấy hình đảo) */
const G = (x, z) => powerGround(x, z, groundH(x, z));

/* ================= cột thép giàn ================= */
function tower(K, D, T, g0, colliders) {
  const k = TOWER_KIND[T.kind],
    hx = Math.cos(T.yaw),
    hz = Math.sin(T.yaw),
    px = -hz,
    pz = hx;
  if (T.kind == 'gantry') {
    // cổng: 2 cột giàn + dầm dọc trục z (hướng tuyến dọc x)
    const yb = T.h * k.arms[0] + 1.1;
    latticeGantry(K, T.x, T.z - 9.5, T.z + 9.5, g0, yb, 1.6);
    for (const dz of [-9.5, 9.5]) colliders.circles.push({ x: T.x, z: T.z + dz, r: 1.2, y: g0 + yb });
    return;
  }
  const W = (u, v, y) => V(T.x + hx * u + px * v, g0 + y, T.z + hz * u + pz * v);
  const h = T.h,
    yw = h * k.waistK,
    armY = k.arms.map((a) => a * h),
    armD = T.kind == 'cross' ? 3.2 : 1.9,
    ytop = armY[2] + armD + 0.4,
    ypk = h * k.peak;
  const hw = (y) => (y < yw ? k.base / 2 + ((k.waist - k.base) / 2) * (y / yw) : k.waist / 2);
  const band = (y) => (T.kind == 'cross' ? (Math.floor(((h - y) / (h + 10)) * 7) % 2 ? 'white' : 'red') : 'steel');
  const legW = T.kind == 'cross' ? 0.38 : 0.2,
    chW = T.kind == 'cross' ? 0.2 : 0.12,
    brW = T.kind == 'cross' ? 0.12 : 0.07;
  const C = [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  const corner = (c, y) => W(C[c][0] * hw(y), C[c][1] * hw(y), y);
  const mem = (a, b, w) => K.beam(band((a.y + b.y) / 2 - g0), a, b, w);
  // các mức thân: phần thon (ô cao dần nhỏ lại) rồi phần thẳng qua các xà
  const lv = [0];
  while (lv[lv.length - 1] < yw - 0.5) {
    const y = lv[lv.length - 1];
    lv.push(Math.min(yw, y + Math.max(1.8, Math.min(T.kind == 'cross' ? 9 : 5, hw(y) * 1.5))));
  }
  for (const a of armY) {
    if (a > lv[lv.length - 1] + 0.8) lv.push((lv[lv.length - 1] + a) / 2 > lv[lv.length - 1] + 2.5 ? (lv[lv.length - 1] + a) / 2 : a);
    if (lv[lv.length - 1] < a - 0.2) lv.push(a);
    lv.push(a + armD);
  }
  lv.push(ytop);
  lv.sort((a, b) => a - b);
  for (let i = 1; i < lv.length; i++) {
    const ya = lv[i - 1],
      yb = lv[i];
    if (yb - ya < 0.05) continue;
    for (let c = 0; c < 4; c++) {
      mem(corner(c, ya), corner(c, yb), legW);
      mem(corner(c, ya), corner((c + 1) % 4, yb), brW);
      mem(corner((c + 1) % 4, ya), corner(c, yb), brW);
      mem(corner(c, yb), corner((c + 1) % 4, yb), brW);
    }
    if (i % 3 == 0) mem(corner(0, yb), corner(2, yb), brW), mem(corner(1, yb), corner(3, yb), brW);
  }
  // xà: 2 thanh biên dưới + 1 thanh biên trên hội về đầu xà, thanh bụng
  for (let a = 0; a < 3; a++) {
    const ya = armY[a],
      r = k.reach[a],
      w0 = hw(ya);
    for (const sd of [-1, 1]) {
      const tipB = [W(0.35, sd * r, ya), W(-0.35, sd * r, ya)],
        tipT = W(0, sd * r, ya + 0.35);
      const bodyB = [W(w0, sd * w0, ya), W(-w0, sd * w0, ya)],
        bodyT = [W(w0, sd * w0, ya + armD), W(-w0, sd * w0, ya + armD)];
      mem(bodyB[0], tipB[0], chW);
      mem(bodyB[1], tipB[1], chW);
      mem(bodyT[0], tipT, chW);
      mem(bodyT[1], tipT, chW);
      mem(tipB[0], tipB[1], brW);
      mem(tipB[0], tipT, brW);
      mem(tipB[1], tipT, brW);
      const n = Math.max(2, Math.round((r - w0) / (T.kind == 'cross' ? 2.2 : 1.6)));
      for (let j = 1; j < n; j++) {
        const t = j / n,
          v = sd * (w0 + (r - w0) * t),
          ub = 0.35 + (w0 - 0.35) * (1 - t),
          yt = ya + 0.35 + (armD - 0.35) * (1 - t);
        const b0 = W(ub, v, ya),
          b1 = W(-ub, v, ya),
          tt = W(0, v, yt);
        mem(b0, b1, brW);
        mem(b0, tt, brW);
        mem(b1, tt, brW);
        if (j % 2) mem(b0, W(-ub, sd * (w0 + (r - w0) * (j + 1) / n), ya), brW);
      }
    }
  }
  // đỉnh: chóp + 2 tay dây chống sét
  const ew = k.ew / 2,
    tw = hw(ytop);
  for (const sd of [-1, 1]) {
    const tip = W(0, sd * ew, ypk);
    mem(W(tw, sd * tw, ytop), tip, chW);
    mem(W(-tw, sd * tw, ytop), tip, chW);
    mem(W(tw, -sd * tw, ytop), tip, brW);
    mem(W(-tw, -sd * tw, ytop), tip, brW);
  }
  mem(W(0, -ew, ypk), W(0, ew, ypk), brW);
  // móng 4 chân (theo đất từng chân), chân nối dài xuống khi đất thấp hơn
  for (let c = 0; c < 4; c++) {
    const p = corner(c, 0),
      gl = G(p.x, p.z);
    if (gl < g0 - 0.2) K.beam('conc', V(p.x, gl - 0.3, p.z), V(p.x, g0 + 0.3, p.z), 1.1);
    const top = Math.max(gl, g0) + 0.45;
    K.boxAt('conc', p.x - 0.75, p.x + 0.75, Math.min(gl, g0) - 0.6, top, p.z - 0.75, p.z + 0.75);
    colliders.circles.push({ x: p.x, z: p.z, r: 0.85, y: g0 + 3 });
    // chống trèo: biển nguy hiểm trên chân đầu tiên
    if (c == 0) D.signs.push(signMesh('hv', '', 0.5, 0.38, p.x + px * 0.42 + hx * 0.42, g0 + 2.6, p.z + pz * 0.42 + hz * 0.42, Math.atan2(px + hx, pz + hz)));
  }
  // đèn báo không (cột vượt biển: đỉnh + 2 tầng giữa)
  if (T.kind == 'cross')
    for (const [u, v, y] of [
      [0, ew, ypk + 0.2],
      [0, -ew, ypk + 0.2],
      [hw(h * 0.45), hw(h * 0.45), h * 0.45],
      [-hw(h * 0.45), -hw(h * 0.45), h * 0.45],
    ]) {
      const p = W(u, v, y);
      K.cyl('beacon', p.x, p.y, p.z, 0.3, 0.3, 0.45, 12);
    }
}
/** đĩa sứ thuỷ tinh: chuỗi từ a tới b, n đĩa */
function insulator(D, a, b, n, r = 0.14) {
  D.rod('steel', a, b, 0.025, 6);
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z,
    Ls = Math.hypot(dx, dy, dz),
    q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / Ls, dy / Ls, dz / Ls));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const g = new THREE.CylinderGeometry(r * 0.35, r, 0.06, 12, 1);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(a.x + dx * t, a.y + dy * t, a.z + dz * t), q, new THREE.Vector3(1, 1, 1));
    D.add('glass', g, m);
  }
}

/* ================= dây dẫn (ống mảnh, giữ ≥ ~1.5 px) ================= */
let WIRE_MAT = null;
function wireMat() {
  if (WIRE_MAT) return WIRE_MAT;
  const m = mat('wire').clone();
  const ob = mat('wire').onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    ob(sh, r);
    sh.vertexShader = sh.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      { vec4 wp = modelMatrix * vec4(position, 1.0); float d = distance(wp.xyz, cameraPosition);
        transformed += objectNormal * max(0.0, d * 0.00062 - 0.03); }`,
    );
  };
  m.customProgramCacheKey = () => 'pwrwire';
  return (WIRE_MAT = m);
}
/** paths: [{ pts: [{x,y,z}], r }] -> 1 mesh (4 cạnh) */
function wireMesh(paths) {
  const pos = [],
    nor = [],
    uv = [],
    idx = [];
  const S = 4;
  const t = new THREE.Vector3(),
    n1 = new THREE.Vector3(),
    n2 = new THREE.Vector3(),
    up = new THREE.Vector3(0, 1, 0);
  for (const { pts, r } of paths) {
    const base = pos.length / 3;
    let u = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)],
        b = pts[Math.min(pts.length - 1, i + 1)];
      t.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
      n1.crossVectors(t, up).normalize();
      n2.crossVectors(n1, t).normalize();
      if (i) u += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z);
      for (let k = 0; k < S; k++) {
        const a2 = (k / S) * Math.PI * 2,
          c = Math.cos(a2),
          s = Math.sin(a2);
        const nx = n1.x * c + n2.x * s,
          ny = n1.y * c + n2.y * s,
          nz = n1.z * c + n2.z * s;
        pos.push(pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r);
        nor.push(nx, ny, nz);
        uv.push(k / S, u / 2);
      }
    }
    for (let i = 1; i < pts.length; i++)
      for (let k = 0; k < S; k++) {
        const a0 = base + (i - 1) * S + k,
          a1 = base + (i - 1) * S + ((k + 1) % S),
          b0 = base + i * S + k,
          b1 = base + i * S + ((k + 1) % S);
        idx.push(a0, b0, a1, a1, b0, b1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, wireMat());
  m.castShadow = false;
  m.receiveShadow = false;
  m.name = 'power-wires';
  return m;
}
/** dây ngắn trong trạm: [a, b, độ võng] -> đường parabol */
function slack(a, b, sag, n = 10) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(V(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), a.z + (b.z - a.z) * t));
  }
  return pts;
}

/* ================= tuyến dây 220 kV ================= */
function buildLine(groundOf) {
  const west = { K: makeKit(), D: makeKit(), wires: [], signs: [], colliders: { segs: [], circles: [] } },
    mtn = { K: makeKit(), D: makeKit(), wires: [], signs: [], colliders: { segs: [], circles: [] } };
  const part = (i) => (i <= 6 ? west : mtn); // cột 1–7 thuộc vùng hvWest, 8–9 vùng hvMtn
  const g0 = TOWERS.map((T) => groundOf(T));
  TOWERS.forEach((T, i) => {
    const P = part(i);
    P.D.signs = P.signs;
    tower(P.K, P.D, T, g0[i], P.colliders);
  });
  // điểm mắc dây tại cột i về phía cột j (đỡ: đáy chuỗi treo; néo: đầu chuỗi căng)
  const end = (i, j, sd, lv) => {
    const T = TOWERS[i],
      O = TOWERS[j],
      a = attach(T, sd, lv, g0[i]);
    if (!T.strain) return V(a.x, a.y - 2.6, a.z);
    const dx = O.x - T.x,
      dz = O.z - T.z,
      L = Math.hypot(dx, dz);
    return V(a.x + (dx / L) * 3.4, a.y, a.z + (dz / L) * 3.4);
  };
  // chuỗi sứ + lèo
  TOWERS.forEach((T, i) => {
    const P = part(i);
    for (const sd of [-1, 1])
      for (let lv = 0; lv < 3; lv++) {
        const a = attach(T, sd, lv, g0[i]);
        if (!T.strain) {
          insulator(P.D, a, V(a.x, a.y - 2.6, a.z), 14);
          continue;
        }
        const ends = [];
        for (const j of [i - 1, i + 1]) {
          if (j < 0 || j >= TOWERS.length) continue;
          const e = end(i, j, sd, lv),
            dx = e.x - a.x,
            dz = e.z - a.z,
            L = Math.hypot(dx, dz);
          insulator(P.D, V(a.x + (dx / L) * 0.35, a.y, a.z + (dz / L) * 0.35), V(a.x + (dx / L) * 3.2, a.y, a.z + (dz / L) * 3.2), 16);
          ends.push(e);
        }
        if (ends.length == 2) P.wires.push({ pts: slack(ends[0], ends[1], 1.6, 12), r: 0.035 });
        else if (T.kind == 'gantry') {
          // xuống thiết bị trạm (nhà máy: đã có trong nuclear.js; Núi Mây: dựng ở TBA)
        }
      }
  });
  // các nhịp
  const markers = [];
  for (let i = 0; i < TOWERS.length - 1; i++) {
    const A = TOWERS[i],
      B = TOWERS[i + 1],
      L = Math.hypot(B.x - A.x, B.z - A.z),
      c = spanC(L),
      n = Math.max(16, Math.round(L / 8)),
      P = L > 500 ? west : part(i + 1);
    for (const sd of [-1, 1])
      for (let lv = 0; lv < 3; lv++) {
        const pts = catenary(end(i, i + 1, sd, lv), end(i + 1, i, sd, lv), c, n);
        P.wires.push({ pts, r: 0.04 });
      }
    for (const sd of [-1, 1]) {
      const pts = catenary(attachEW(A, sd, g0[i]), attachEW(B, sd, g0[i + 1]), c * 1.1, n);
      P.wires.push({ pts, r: 0.03 });
      // quả cầu cảnh báo hàng không trên dây chống sét nhịp vượt biển
      if (L > 500)
        for (let s = 60 + (sd > 0 ? 35 : 0); s < L - 50; s += 70) {
          const q = pts[Math.round((s / L) * n)];
          markers.push([q.x, q.y - 0.55, q.z, (markers.length % 2 ? 'white' : 'red')]);
        }
    }
  }
  for (const [x, y, z, k] of markers) {
    const g = new THREE.SphereGeometry(0.65, 16, 10);
    g.translate(x, y, z);
    west.K.add(k, g);
  }
  return { west, mtn, g0 };
}

/* ================= TBA ================= */
/** sân TBA Núi Mây: nền cắt, tường chắn, sỏi, hàng rào, thiết bị sau cột cổng 9, máy biến áp, nhà điều khiển, giá đầu cáp */
function buildNM(K, D, wires, colliders, group, T9, g9) {
  const Y = NM_YARD.y,
    cx = NM_YARD.x,
    cz = NM_YARD.z,
    hw = NM_YARD.hw,
    hd = NM_YARD.hd;
  const S = NM_SLAB;
  K.flat('gravel', S, Y + 0.06);
  // tường chắn / tường kè quanh sân
  const outward = (x, z) => (Math.abs(x - cx) / hw > Math.abs(z - cz) / hd ? [Math.sign(x - cx), 0] : [0, Math.sign(z - cz)]);
  const outH = (x, z) => {
    const [ox, oz] = outward(x, z);
    return hAt(x + ox * 0.8, z + oz * 0.8);
  };
  K.wall('conc', S.concat([S[0]]), (x, z) => (outH(x, z) > Y ? Y - 0.5 : outH(x, z) - 1), (x, z) => (outH(x, z) > Y ? Math.min(outH(x, z), Y + 4) + 0.3 : Y + 0.9), 0.7, 2);
  for (let i = 0; i < 4; i++) colliders.segs.push({ ax: S[i][0], az: S[i][1], bx: S[(i + 1) % 4][0], bz: S[(i + 1) % 4][1], r: 0.4 });
  palisade(group, growPoly(S, -1.2), Y, colliders, []);
  // thiết bị theo 6 pha phía đông cột cổng
  const phases = [];
  for (const sd of [-1, 1]) for (let lv = 0; lv < 3; lv++) phases.push({ z: T9.z + sd * (1.5 + 3 * lv), sd, lv });
  const xfs = [
    { x: cx + 20, z: cz - 7.5, ph: phases.filter((p) => p.sd < 0) },
    { x: cx + 20, z: cz + 7.5, ph: phases.filter((p) => p.sd > 0) },
  ];
  for (const p of phases) {
    const xs = [cx + 4, cx + 8, cx + 11.5];
    stand(D, xs[0], p.z, Y, 2.6);
    const a = postIns(D, xs[0] - 0.7, Y + 2.6, p.z, 2.1),
      b = postIns(D, xs[0] + 0.7, Y + 2.6, p.z, 2.1);
    D.beam('steel', V(xs[0] - 0.7, a, p.z), V(xs[0] + 0.7, b + 0.1, p.z), 0.08);
    stand(D, xs[1], p.z, Y, 2.4);
    const cb = postIns(D, xs[1], Y + 2.4, p.z, 3.4, 0.16);
    D.cyl('tank', xs[1], cb, p.z, 0.32, 0.32, 0.9, 12);
    D.boxAt('tank', xs[1] - 0.4, xs[1] + 0.4, Y + 0.35, Y + 1.6, p.z - 0.4, p.z + 0.4);
    stand(D, xs[2], p.z, Y, 2.4);
    const ct = postIns(D, xs[2], Y + 2.4, p.z, 2.6, 0.14);
    D.cyl('tank', xs[2], ct, p.z, 0.36, 0.28, 0.8, 12);
    const t9 = attach(T9, p.sd, p.lv, g9);
    const g = V(t9.x + 3.4, t9.y, t9.z);
    wires.push({ pts: slack(g, V(xs[0] - 0.7, a + 0.1, p.z), 0.8), r: 0.035 });
    wires.push({ pts: slack(V(xs[0] + 0.7, b + 0.1, p.z), V(xs[1], cb + 0.9, p.z), 0.15), r: 0.035 });
    wires.push({ pts: slack(V(xs[1], cb + 0.9, p.z), V(xs[2], ct + 0.8, p.z), 0.12), r: 0.035 });
    p.ct = V(xs[2], ct + 0.8, p.z);
  }
  // chuỗi căng phía trạm của cột cổng 9
  for (const p of phases) {
    const a = attach(T9, p.sd, p.lv, g9);
    insulator(D, V(a.x + 0.35, a.y, a.z), V(a.x + 3.2, a.y, a.z), 16);
  }
  // máy biến áp 220/110 kV + đầu cáp 110 kV ra hào
  const sealing = V(cx + hw - 3, Y, cz - hd + 4);
  for (const xf of xfs) {
    const r = transformer(D, xf.x, xf.z, true, Y);
    xf.ph.forEach((p, k) => wires.push({ pts: slack(p.ct, r.hv[k], 0.5), r: 0.035 }));
    colliders.segs.push({ ax: xf.x - 5.5, az: xf.z - 4.5, bx: xf.x + 5.5, bz: xf.z - 4.5, r: 0.4 }, { ax: xf.x - 5.5, az: xf.z + 4.5, bx: xf.x + 5.5, bz: xf.z + 4.5, r: 0.4 });
    xf.lv = r.lv;
  }
  K.boxAt('conc', cx + 20 - 0.2, cx + 20 + 0.2, Y, Y + 8, cz - 2, cz + 2); // tường ngăn cháy giữa 2 máy
  // giá đầu cáp 110 kV (3 đầu cáp sứ) ở góc đông bắc
  for (let k = -1; k <= 1; k++) {
    const x = sealing.x,
      z = sealing.z + k * 1.6;
    stand(D, x, z, Y, 3.2);
    const t = postIns(D, x, Y + 3.2, z, 1.6, 0.2);
    D.cyl('steel', x, t, z, 0.1, 0.1, 0.4, 8);
    wires.push({ pts: slack(xfs[0].lv[k + 1], V(x, t + 0.4, z), 0.6), r: 0.03 });
  }
  // nhà điều khiển (phía tây sân)
  {
    const x0 = cx - hw + 3,
      x1 = x0 + 11,
      z0 = cz - hd + 3,
      z1 = z0 + 7.5;
    K.boxAt('conc', x0, x1, Y - 0.3, Y + 0.4, z0, z1);
    K.boxAt('cladW', x0 + 0.1, x1 - 0.1, Y + 0.4, Y + 4.2, z0 + 0.1, z1 - 0.1);
    K.boxAt('roofM', x0 - 0.4, x1 + 0.4, Y + 4.2, Y + 4.45, z0 - 0.4, z1 + 0.4);
    K.boxAt('steelD', x1 - 3, x1 - 1.8, Y + 0.4, Y + 2.6, z1 - 0.08, z1 + 0.02);
    K.boxAt('win', x0 + 1.5, x0 + 6, Y + 1.6, Y + 3, z1 - 0.06, z1 + 0.04);
    for (let i = 0; i < 4; i++) {
      const c = [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ];
      colliders.segs.push({ ax: c[i][0], az: c[i][1], bx: c[(i + 1) % 4][0], bz: c[(i + 1) % 4][1], r: 0.2 });
    }
  }
  // đèn + biển
  for (const [x, z, a] of [
    [cx - hw + 2.5, cz + hd - 2.5, -0.8],
    [cx + hw - 2.5, cz + hd - 2.5, -2.3],
    [cx - 10, cz - hd + 2.5, 0.9],
    [cx + 10, cz - hd + 2.5, 2.2],
  ])
    lampPole(D, x, z, a, 8, Y);
  group.add(signMesh('sub', 'TRẠM BIẾN ÁP 220 kV ' + ISLE_NAMES.mtn.toUpperCase(), 6, 0.8, cx - 12, Y + 1.7, cz - hd + 1.05, Math.PI));
  for (const dx of [-16, 8, 22]) group.add(signMesh('hv', '', 0.8, 0.6, cx + dx, Y + 1.5, cz - hd + 1.05, Math.PI));
  return sealing;
}
/** kiốt TBA 22/0.4 kV trên bệ (top: cao độ mặt bệ) */
function kiosk(K, group, s, yaw, top, colliders) {
  const o = new THREE.Group(),
    k = makeKit();
  const gmin = Math.min(...[-1, 1].flatMap((a) => [-1, 1].map((b) => G(s.x + a * 2.4, s.z + b * 1.8))));
  k.boxAt('conc', -2.2, 2.2, gmin - 0.5 - top, 0, -1.7, 1.7);
  k.boxAt('kiosk', -1.6, 1.6, 0, 2.3, -1.1, 1.1);
  k.boxAt('kiosk', -1.75, 1.75, 2.3, 2.45, -1.25, 1.25);
  for (const sd of [-1, 1]) {
    k.boxAt('steelD', -1.3, -0.2, 0.15, 2.1, sd * 1.1 - 0.02, sd * 1.1 + 0.02);
    k.boxAt('steelD', 0.2, 1.3, 0.15, 2.1, sd * 1.1 - 0.02, sd * 1.1 + 0.02);
    for (let y = 1.4; y < 2.0; y += 0.12) k.boxAt('steel', 0.35, 1.15, y, y + 0.04, sd * 1.12 - 0.02, sd * 1.12 + 0.02);
  }
  k.build(o, { shadow: true });
  o.add(signMesh('hv', 'ĐIỆN CAO THẾ 22 kV', 0.5, 0.38, -0.75, 1.5, 1.13, 0));
  o.add(signMesh('sub', s.name.toUpperCase(), 1.8, 0.3, 0, 2.05, -1.13, Math.PI));
  o.position.set(s.x, top, s.z);
  o.rotation.y = yaw;
  group.add(o);
  const c = Math.cos(yaw),
    sn = Math.sin(yaw);
  const P = [
    [-2.2, -1.7],
    [2.2, -1.7],
    [2.2, 1.7],
    [-2.2, 1.7],
  ].map(([a, b]) => [s.x + a * c + b * sn, s.z - a * sn + b * c]);
  for (let i = 0; i < 4; i++) colliders.segs.push({ ax: P[i][0], az: P[i][1], bx: P[(i + 1) % 4][0], bz: P[(i + 1) % 4][1], r: 0.15 });
}
/** nhà GIS 110/22 kV (Hoàng Hôn: tường đá, mái ngói đá; Vọng Hải: bê tông + tôn) */
function gisHouse(group, s, yaw, stone, colliders) {
  const o = new THREE.Group(),
    k = makeKit(),
    hw = 7,
    hd = 4.5,
    H = 6.2;
  const c = Math.cos(yaw),
    sn = Math.sin(yaw),
    w = (a, b) => [s.x + a * c + b * sn, s.z - a * sn + b * c];
  let gmin = Infinity,
    gmax = -Infinity;
  for (const a of [-hw, 0, hw]) for (const b of [-hd, hd]) (gmin = Math.min(gmin, G(...w(a, b)))), (gmax = Math.max(gmax, G(...w(a, b))));
  const fl = Math.max(s.ground, gmax - 0.6) + 0.35; // sàn
  const wallK = stone ? 'stone' : 'conc';
  k.boxAt('conc', -hw - 0.4, hw + 0.4, gmin - 0.8 - fl, 0, -hd - 0.4, hd + 0.4);
  k.boxAt(wallK, -hw, hw, 0, H, -hd, hd);
  // cửa thép 2 cánh + mái hắt, cửa chớp thông gió
  k.boxAt('steelD', -1.6, 1.6, 0, 3.2, hd - 0.05, hd + 0.06);
  k.boxAt('conc', -2.1, 2.1, 3.2, 3.5, hd, hd + 0.9);
  for (const xx of [-4.8, 4.8]) for (let y = 3.6; y < 5.2; y += 0.18) k.boxAt('steelD', xx - 1, xx + 1, y, y + 0.06, hd - 0.02, hd + 0.08);
  for (const sd of [-1, 1]) for (let y = 1.2; y < 2.6; y += 0.18) k.boxAt('steelD', sd * hw - 0.08 * -sd, sd * hw + 0.08 * sd, y, y + 0.06, -1.2, 1.2);
  // mái dốc 2 phía
  const rise = 2.2,
    rw = hd + 0.6,
    ang = Math.atan2(rise, rw);
  for (const sd of [-1, 1]) {
    const g = boxGeo(2 * hw + 1.2, 0.25, Math.hypot(rw, rise), 3);
    const m = new THREE.Matrix4().makeRotationX(sd * ang);
    m.setPosition(0, H + rise / 2, (-sd * rw) / 2);
    k.add(stone ? 'slate' : 'roofM', g, m);
  }
  // hồi tam giác
  for (const sd of [-1, 1]) {
    const sh = new THREE.Shape([new THREE.Vector2(-hd, 0), new THREE.Vector2(hd, 0), new THREE.Vector2(0, rise)]);
    const g = new THREE.ShapeGeometry(sh);
    const uvA = g.attributes.uv,
      pA = g.attributes.position;
    for (let i = 0; i < pA.count; i++) uvA.setXY(i, pA.getX(i) / 3, pA.getY(i) / 3);
    const m = new THREE.Matrix4().makeRotationY((sd * Math.PI) / 2);
    m.setPosition(sd * hw, H, 0);
    k.add(wallK, g, m);
  }
  k.build(o, { shadow: true });
  o.add(signMesh('hv', 'ĐIỆN CAO THẾ 110 kV', 0.6, 0.45, 2.4, 1.7, hd + 0.08, 0));
  o.add(signMesh('sub', s.name.toUpperCase(), 3.6, 0.5, 0, 3.9, hd + 0.92, 0));
  o.position.set(s.x, fl, s.z);
  o.rotation.y = yaw;
  group.add(o);
  const P = [
    [-hw - 0.4, -hd - 0.4],
    [hw + 0.4, -hd - 0.4],
    [hw + 0.4, hd + 0.4],
    [-hw - 0.4, hd + 0.4],
  ].map(([a, b]) => w(a, b));
  for (let i = 0; i < 4; i++) colliders.segs.push({ ax: P[i][0], az: P[i][1], bx: P[(i + 1) % 4][0], bz: P[(i + 1) % 4][1], r: 0.2 });
  return fl;
}

/* ================= hào cáp ================= */
function cableWorks(group, colliders) {
  const covers = [],
    posts = [];
  for (const C of CABLES) {
    for (let i = 1; i < C.pts.length; i++) {
      const a = C.pts[i - 1],
        b = C.pts[i];
      if (inBridge(a, b)) continue; // trong dầm cầu: chỉ là dữ liệu
      const Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
        tx = (b[0] - a[0]) / Ls,
        tz = (b[1] - a[1]) / Ls;
      for (let s = 0.5; s < Ls; s += 1.0) {
        const x = a[0] + tx * s,
          z = a[1] + tz * s;
        if (polyDist(PLANT_SLAB, x, z) < 0 || polyDist(NM_SLAB, x, z) < 1) continue;
        if (SUBS.some((q) => Math.hypot(x - q.x, z - q.z) < 7)) continue;
        if (nearRail(x, z, 5)) continue;
        if (nearRoad(x, z, 7)) {
          // cáp dưới lề đường: cọc mốc mỗi 50 m ở mép ngoài
          if (Math.round(s) % 50 == 0) {
            const ox = x - tz * 7.6,
              oz = z + tx * 7.6,
              g = G(ox, oz);
            if (g > 0.8 && !nearRoad(ox, oz, 6.5)) posts.push([ox, g, oz, C.kv]);
          }
          continue;
        }
        const g = G(x, z);
        if (g < 0.5) continue;
        const g2 = G(x + tx * 0.5, z + tz * 0.5),
          g1 = G(x - tx * 0.5, z - tz * 0.5);
        covers.push([x, g + 0.04, z, Math.atan2(tz, tx), Math.atan2(g2 - g1, 1)]);
      }
    }
  }
  // nắp hào bê tông (instanced): tấm 0.98 x 0.9 x 0.1 m
  const geo = boxGeo(0.98, 0.1, 0.9, 6);
  const im = new THREE.InstancedMesh(geo, mat('slab'), covers.length);
  const m4 = new THREE.Matrix4(),
    e = new THREE.Euler(),
    q = new THREE.Quaternion();
  covers.forEach(([x, y, z, yaw, pitch], i) => {
    e.set(0, -yaw, pitch, 'YXZ');
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    im.setMatrixAt(i, m4);
  });
  im.castShadow = false;
  im.receiveShadow = true;
  im.name = 'power-trench';
  group.add(im);
  const K = makeKit();
  for (const [x, y, z, kv] of posts) {
    K.boxAt('conc', x - 0.09, x + 0.09, y - 0.3, y + 0.75, z - 0.09, z + 0.09);
    K.boxAt(kv >= 110 ? 'red' : 'white', x - 0.095, x + 0.095, y + 0.55, y + 0.72, z - 0.095, z + 0.095);
    colliders.circles.push({ x, z, r: 0.12, y: y + 0.8 });
  }
  K.build(group, { shadow: false });
  return { covers: covers.length, posts: posts.length };
}

/* ================= mốc bản đồ ================= */
export const POWER_MARKS = [
  { x: POWER.plant.x, z: POWER.plant.z, ic: 'bolt', name: POWER.plant.name },
  ...SUBS.filter((s) => s.id != 'ht').map((s) => ({ x: s.x, z: s.z, ic: 'bolt', name: s.name, small: s.type.startsWith('kiốt') })),
];
/** đường dây trên không (nét liền) + cáp ngầm (nét đứt) cho bản đồ */
export const POWER_LINES = [
  { pts: TOWERS.map((t) => ({ x: t.x, z: t.z })), col: '#d8a020', w: 1.6, name: 'Đường dây 220 kV' },
  ...CABLES.map((c) => ({ pts: c.pts.map(([x, z]) => ({ x, z })), col: '#d8a020', w: 1, dash: [4, 4], name: c.name })),
];

/* ================= dựng toàn bộ ================= */
export function addPower(scene, { walker } = {}) {
  const root = new THREE.Group();
  root.name = 'power';
  root.userData.noRegion = true; // trải 3 km: các phần tự đăng ký vùng riêng
  scene.add(root);
  /* nhà máy */
  const plant = buildPlant();
  const proxy = plantProxy();
  root.add(plant.group, proxy);
  /* tuyến dây */
  const groundOf = (T) => (T.kind == 'gantry' ? (T.i == 0 ? PAD_Y : NM_YARD.y) : G(T.x, T.z));
  const line = buildLine(groundOf);
  const westG = new THREE.Group(),
    westD = new THREE.Group(),
    mtnG = new THREE.Group(),
    mtnD = new THREE.Group();
  westG.name = 'power-hv-west';
  mtnG.name = 'power-hv-mtn';
  // dây trong trạm cắt nhà máy
  for (const [a, b, sag] of plant.wires) line.west.wires.push({ pts: slack(a, b, sag), r: 0.035 });
  /* TBA Núi Mây (cùng vùng với cột 8, 9) */
  const T9 = TOWERS[8];
  const nmGroup = new THREE.Group();
  buildNM(line.mtn.K, line.mtn.D, line.mtn.wires, line.mtn.colliders, nmGroup, T9, line.g0[8]);
  mtnG.add(nmGroup);
  line.west.K.build(westG);
  line.west.D.build(westD, { noShadow: ['glass'] });
  for (const s of line.west.signs) westD.add(s);
  line.mtn.K.build(mtnG);
  line.mtn.D.build(mtnD, { noShadow: ['glass'] });
  for (const s of line.mtn.signs) mtnD.add(s);
  westG.add(wireMesh(line.west.wires), westD);
  mtnG.add(wireMesh(line.mtn.wires), mtnD);
  root.add(westG, mtnG);
  /* TBA nhỏ */
  const subCol = { segs: [], circles: [] };
  const small = {};
  for (const s of SUBS) {
    if (s.id == 'ht' || s.id == 'nm') continue;
    const g = new THREE.Group();
    g.name = 'power-tba-' + s.id;
    if (s.id == 'ht2') kiosk(null, g, s, 0.66, s.ground + 0.25, subCol);
    else if (s.id == 'hn') kiosk(null, g, s, -0.2, s.ground + 1.2, subCol);
    else if (s.id == 'hh') gisHouse(g, s, Math.atan2(127.8 - 122, 98.8 - 67.7), true, subCol);
    else if (s.id == 'vh') gisHouse(g, s, -Math.atan2(-509 + 512, 378 - 362), false, subCol);
    root.add(g);
    small[s.id] = g;
  }
  /* hào cáp + cọc mốc */
  const trench = new THREE.Group();
  trench.name = 'power-trench';
  const cw = cableWorks(trench, subCol);
  root.add(trench);

  /* va chạm + sàn đi bộ: nền nhà máy (+7), sân ga hàng (+8.1) với dốc ở đầu nam */
  const f = LAYOUT.freight,
    deck = PAD_Y + f.deck;
  // mặt nền +7 đi bộ / xe chạy qua EXTRA_GROUND (cuối file); vùng sàn chỉ cho sân ga hàng (xe không lên được)
  const zones = [
    {
      ceil: () => 1e9,
      floor: (x, z, feet) => {
        if (x < f.x1 - 7 || x > f.x1) return null;
        if (z >= f.z0 && z <= f.z1) return feet > deck - 0.7 ? deck : null;
        if (z > f.z1 && z < f.z1 + 6) return PAD_Y + f.deck * (1 - (z - f.z1) / 6);
        return null;
      },
    },
  ];
  // hai cạnh dài sân ga hàng (mép cao 1.1 m) chặn khi đứng dưới
  const fz = [f.z0, f.z1];
  const platSegs = [
    { ax: f.x1 - 7, az: fz[0], bx: f.x1 - 7, bz: fz[1], r: 0.1, top: deck, bot: PAD_Y - 1 },
    { ax: f.x1, az: fz[0], bx: f.x1, bz: fz[1], r: 0.1, top: deck, bot: PAD_Y - 1 },
    { ax: f.x1 - 7, az: fz[0], bx: f.x1, bz: fz[0], r: 0.1, top: deck, bot: PAD_Y - 1 },
  ];
  if (walker)
    walker.addStatic({
      zones,
      segs: [...plant.colliders.segs, ...line.west.colliders.segs, ...line.mtn.colliders.segs, ...subCol.segs, ...platSegs],
      circles: [...plant.colliders.circles, ...line.west.colliders.circles, ...line.mtn.colliders.circles, ...subCol.circles],
    });

  /* vùng (regions.js) */
  let tm = 0,
    night = 0;
  const blink = () => {
    const b = mat('beacon');
    // đèn báo không chớp ~ 40 lần / phút
    const ph = (tm * 0.67) % 1;
    b.emissiveIntensity = night * 3.2 * (ph < 0.5 ? 1 : 0.12) + 0.15;
  };
  const RP = PLAN_REGIONS.plant,
    RW = PLAN_REGIONS.hvWest;
  registerRegion({
    name: 'plant',
    center: RP.center,
    radius: RP.radius,
    top: RP.top + 20, // ống thông gió 75 m + hơi nước
    bottom: RP.bottom,
    near: 600,
    objects: [plant.group],
    detail: [plant.detail],
    proxy: [proxy],
    update(dt) {
      tm += dt;
      updateSteam(plant.steam, tm, 1 - night, scene.fog);
      blink();
    },
  });
  registerRegion({
    name: 'hvWest',
    center: RW.center,
    radius: RW.radius,
    top: RW.top,
    bottom: RW.bottom,
    near: 250,
    objects: [westG],
    detail: [westD],
    update(dt) {
      tm += dt * 0; // đồng hồ chung do vùng plant đếm; ở xa nhà máy vẫn chớp theo
      blink();
    },
  });
  registerRegion({ name: 'hvMtn', center: { x: -1625, z: 570 }, radius: 90, top: 110, bottom: 30, near: 300, objects: [mtnG], detail: [mtnD] });
  for (const [id, g] of Object.entries(small)) {
    const s = SUBS.find((q) => q.id == id);
    registerRegion({ name: 'tba-' + id, center: { x: s.x, z: s.z }, radius: 14, top: s.ground + 10, bottom: s.ground - 2, near: 200, objects: [g] });
  }

  /* âm thanh: máy biến áp gần nhất */
  const hums = [
    ...LAYOUT.xfmr.map((x) => ({ x: x.x, y: PAD_Y + 3, z: x.z, k: x.main ? 1 : 0.6 })),
    { x: NM_YARD.x + 20, y: NM_YARD.y + 3, z: NM_YARD.z - 7.5, k: 1 },
    { x: NM_YARD.x + 20, y: NM_YARD.y + 3, z: NM_YARD.z + 7.5, k: 1 },
    ...SUBS.filter((s) => !['ht', 'nm'].includes(s.id)).map((s) => ({ x: s.x, y: s.ground + 2, z: s.z, k: s.kv.startsWith('110') ? 0.55 : 0.35 })),
  ];
  const aud = { pos: V(0, 0, 0), d: 1e9, k: 0, buzz: 0 };
  function audio(cam) {
    const p = cam.position;
    let best = null,
      bd = 1e9;
    for (const h of hums) {
      const d = Math.hypot(p.x - h.x, p.y - h.y, p.z - h.z);
      if (d < bd) (bd = d), (best = h);
    }
    if (bd > 160) return null;
    aud.pos.x = best.x;
    aud.pos.y = best.y;
    aud.pos.z = best.z;
    aud.d = bd;
    aud.k = best.k;
    // tiếng rè vầng quang khi đứng dưới dây / cạnh trạm cắt
    let bz = 0;
    for (const T of TOWERS) bz = Math.max(bz, 1 - Math.hypot(p.x - T.x, p.z - T.z) / 70);
    aud.buzz = bz * (0.6 + 0.4 * Math.sin(WIND.value * 0.7));
    return aud;
  }
  function setNight(k) {
    night = k;
    setKitNight(k);
    blink();
    for (const L of plant.lights) L.intensity = 40 * k;
  }
  setNight(0);
  return {
    group: root,
    audio,
    setNight,
    stats: { trenchCovers: cw.covers, cablePosts: cw.posts },
  };
}
// EXTRA_GROUND: nền nhà máy đi bộ được ngay cả khi Hòn Tây chưa bật walk (chỉ trong khung nền, không đụng phần đảo khác)
EXTRA_GROUND.push((x, z) => (x > -3040 && x < -2850 && z > -275 && z < -50 && polyDist(PLANT_SLAB, x, z) <= 0 ? PAD_Y : -99));
