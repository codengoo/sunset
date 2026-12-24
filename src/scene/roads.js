/* Đường ô tô + cầu cạn ô tô + Cầu Hòn Ngọc + làn ô tô trên cầu chung (Cầu Tây, Cầu Mây) — dữ liệu tuyến: roadnet.js (từ routes-plan.js).
 *
 * Dựng (gộp theo vùng regions.js × vật liệu):
 *  - mặt nhựa Asphalt 02 (Poly Haven) dày 0.15 m, vạch sơn (mép liền, tim đứt / liền trên cầu, vạch qua đường, ô đỗ xe), lề gia cố;
 *  - nền: rãnh thoát nước bê tông bên đào (Concrete Floor Worn 001), hộ lan tôn sóng (Metal Plate 02) bên đắp cao, cọc tiêu nhựa
 *    (Plastic 006) có mắt phản quang; kè ven biển: tường đá (Castle Wall Slates) + gờ bê tông + hộ lan;
 *  - cầu cạn ô tô (nhánh Cầu Mây J_NE → M, cầu dẫn đường Hòn Tây, nhánh Tây Bắc): dầm hộp + gờ chắn New Jersey + tay vịn thép,
 *    trụ tròn xà mũ (Concrete Wall 008 / Concrete Layers 02); cầu bản qua suối;
 *  - Cầu Hòn Ngọc: dầm liên tục 5 nhịp ~36 m, lề bộ hành, lan can thép, trụ tránh dải 15 m quanh hầm đi bộ;
 *  - trên cầu chung (kết cấu do worker ray): làn ô tô, dải phân cách, lan can, đèn. Khi chưa có dầm ray: bản mặt cầu tạm (TEMP_DECK);
 *  - đèn đường (cột thép, chụp LED tự phát sáng + vũng sáng mặt đường ban đêm, không thêm THREE.Light), biển báo (tốc độ, chỉ đường,
 *    tên cầu, người đi bộ), nút giao (vòng xuyến J_NE có đảo giữa), bãi đỗ Hòn Ngọc / Vọng Hải.
 * Va chạm: zones (drive: xe chạy được) cho mặt đường / mặt cầu, segs cho gờ chắn, lan can, hộ lan, dải phân cách. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { matte, pbr, pbrMat } from './props.js';
import { metalMat } from './watchtower.js';
import { pierParts } from './piercap.js';
import { hAt } from './terrain.js';
import { CLEAR_FNS } from './route.js';
import { HN } from './hnroute.js';
import { registerRegion } from './regions.js';
import { PLAN_REGIONS } from './routes-plan.js';
import { EXTRA_LINES, EXTRA_MARKS } from './mapextra.js';
import { PADS, PARKS, WAY, WAYS, XS, kindAt, padDist, padsNear, roadClear, roadQ, wayAt, xsOf } from './roadnet.js';

/** chưa có dầm cầu chung của worker ray trên origin: dựng bản mặt cầu tạm dưới làn ô tô (gỡ khi rebase có railsite.js) */
export const TEMP_DECK = false; // dầm chung đã có (railbridge.js, 4b5f3a0)
const P = XS.paved,
  LANE = XS.lane,
  KERB = 0.18, // gờ lề bộ hành
  ELEV = { v: 1, d: 1, b: 1, c: 1 };

/* ---------------- vùng ---------------- */
const REG = {
  roadMtn: PLAN_REGIONS.roadMtn,
  bridgeM: PLAN_REGIONS.bridgeM,
  roadWest: PLAN_REGIONS.roadWest,
  roadWestBr: { center: { x: -2110, z: 340 }, radius: 560, top: 45, bottom: -10 }, // cầu dẫn + làn Cầu Tây (khung như railWest)
  bridgeHN: PLAN_REGIONS.bridgeHN,
  roadMain: PLAN_REGIONS.roadMain,
  roadNE: { center: { x: 362, z: -512 }, radius: 50, top: 12, bottom: 0 },
  roadMtnUp: { center: { x: -1390, z: 985 }, radius: 405, top: 200, bottom: 0 }, // mạng nhánh Núi Mây
};
function regionOf(w, k, x, z) {
  if (w.branch) return 'roadMtnUp';
  if (w.id == 'ring') return 'roadMtn';
  if (w.id == 'mayBr') return k == 'k' ? 'roadMtn' : 'bridgeM';
  if (w.id == 'west') return x < -2330 && k == 'g' ? 'roadWest' : k == 'g' ? 'roadMtn' : 'roadWestBr';
  if (w.id == 'hnBr' || w.id == 'hnPark') return 'bridgeHN';
  if (w.id == 'vhPark') return 'roadNE';
  return 'roadMain';
}

/* ---------------- tiện ích hình học ---------------- */
class Bin {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.idx = [];
  }
  get n() {
    return this.pos.length / 3;
  }
  v(x, y, z, u, w) {
    this.pos.push(x, y, z);
    this.uv.push(u, w);
    return this.n - 1;
  }
  quad(a, b, c, d) {
    this.idx.push(a, b, c, a, c, d);
  }
  geo() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}
/** điểm thế giới tại vòng i của tuyến, lệch ngang l (trái +), cao dy so với cao độ thiết kế */
const at = (p, l, dy = 0) => [p.x + p.tz * l, p.y + dy, p.z - p.tx * l];
/**
 * Đùn mặt cắt dọc tuyến w từ vòng i0..i1. prof(i) -> [[l, dy], ...] (mỗi đoạn mặt cắt một dải riêng, cạnh sắc).
 * uv: u = s / us, v = chiều dài mặt cắt cộng dồn / vs.
 */
function extrude(bin, w, i0, i1, prof, us = 3, vs = 3) {
  const rings = [];
  for (let i = i0; i <= i1; i++) rings.push({ p: w.P[i], s: w.S[i], pr: typeof prof == 'function' ? prof(i) : prof });
  const nS = rings[0].pr.length - 1;
  for (let j = 0; j < nS; j++) {
    let prev = null;
    for (const r of rings) {
      const a = r.pr[j],
        b = r.pr[j + 1];
      if (!a || !b) {
        prev = null;
        continue;
      }
      let v0 = 0;
      for (let q = 0; q < j; q++) v0 += Math.hypot(r.pr[q + 1][0] - r.pr[q][0], r.pr[q + 1][1] - r.pr[q][1]);
      const v1 = v0 + Math.hypot(b[0] - a[0], b[1] - a[1]);
      const A = at(r.p, a[0], a[1]),
        B = at(r.p, b[0], b[1]);
      const ia = bin.v(A[0], A[1], A[2], r.s / us, v0 / vs),
        ib = bin.v(B[0], B[1], B[2], r.s / us, v1 / vs);
      if (prev) bin.quad(prev[0], ia, ib, prev[1]);
      prev = [ia, ib];
    }
  }
}
/** dải phẳng dọc tuyến giữa l0..l1 (mặt hướng lên khi l0 < l1 theo quy ước trái +) */
function flat(bin, w, i0, i1, l0, l1, dy, us = 3) {
  // l1 > l0: từ phải sang trái -> pháp tuyến lên
  extrude(bin, w, i0, i1, [
    [l1, dy],
    [l0, dy],
  ], us, us);
}

/* ---------------- vật liệu ---------------- */
function makeMats(level) {
  const ts = level == 'low' ? 512 : 1024;
  const conc = matte(pbrMat('concrete_wall_008', ts), { sat: 0.45, k: 0.95, moss: 0.08, rough: 0.92, env: 0.3 });
  const concDark = matte(pbrMat('concrete_layers_02', ts), { sat: 0.4, k: 0.82, moss: 0.12, rough: 0.94, env: 0.25 });
  const ditch = matte(pbrMat('concrete_floor_worn_001', ts), { sat: 0.4, k: 0.85, moss: 0.25, rough: 0.94, env: 0.25 });
  const asphalt = matte(pbrMat('asphalt_02', ts), { sat: 0.6, k: 0.9, rough: 0.9, env: 0.3 });
  const at2 = pbr('asphalt_02', ts);
  // sơn vạch: bám vân + độ nhám của mặt nhựa (không trơn), màu sơn trắng / vàng đã bạc
  const paint = new THREE.MeshStandardMaterial({ color: 0xe8e6dc, normalMap: at2.normalMap, roughnessMap: at2.arm, roughness: 0.85, metalness: 0, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const paintY = paint.clone();
  paintY.color.set(0xe0b23a);
  const stone = matte(pbrMat('castle_wall_slates', ts), { sat: 0.5, k: 0.85, moss: 0.3, rough: 0.95, env: 0.25 });
  const steel = metalMat('metal_plate_02', ts, { metal: 0.35, rmin: 0.38, color: 0xe4e8ec, env: 1.6, desat: 0.8, side: THREE.DoubleSide });
  const steelI = metalMat('metal_plate_02', ts, { metal: 0.35, rmin: 0.38, color: 0xe4e8ec, env: 1.6, desat: 0.8 }); // bản riêng cho InstancedMesh
  const pole = metalMat('metal_plate', ts, { metal: 0.3, rmin: 0.45, color: 0xd0d4d8, env: 1.3, desat: 0.85 });
  const plastic = matte(pbrMat('plastic006', ts), { sat: 0.2, k: 1.05, rough: 0.7, env: 0.4 });
  // cỏ đảo giữa: màu Leafy Grass (chỉ có diffuse) + pháp tuyến / ARM của Sparse Grass
  const grass = matte(pbrMat('sparse_grass', ts), { sat: 0.85, k: 0.9, rough: 0.95, env: 0.2 });
  {
    const t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}assets/textures/leafy_grass_diffuse_1024.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    grass.map = t;
  }
  const kerb = matte(pbrMat('concrete_wall_008', ts), { sat: 0.3, k: 1.1, moss: 0.05, rough: 0.9, env: 0.3 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: 0xfff1d0, emissiveIntensity: 0, roughness: 0.4, normalMap: pbr('plastic006', ts).normalMap });
  const refl = new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff7a20, emissiveIntensity: 0.15, roughness: 0.35, normalMap: pbr('plastic006', ts).normalMap });
  const temp = matte(pbrMat('concrete_wall_008', ts), { sat: 0.35, k: 0.9, moss: 0.05, rough: 0.92, env: 0.3 });
  return { conc, concDark, ditch, asphalt, paint, paintY, stone, steel, steelI, pole, plastic, grass, kerb, glow, refl, temp, ts };
}

/* ---------------- dữ liệu dựng ---------------- */
const NEAR_PAD = (x, z, m = 0) => {
  const a = padsNear(x, z);
  if (a) for (const p of a) if (padDist(p, x, z) < m) return p;
  return null;
};
/** đánh dấu phía thấp (đắp cao / biển) theo địa hình đã san: drop = y - mặt đất ở mép ngoài */
function sideDrops(w) {
  w.drop = w.P.map((p) => {
    if (ELEV[p.k]) return [0, 0];
    return [1, -1].map((sd) => {
      const [x, , z] = at(p, sd * (P + 2.6));
      return p.y - hAt(x, z);
    });
  });
  // làm mượt + giữ ≥ 10 m liền
  const sm = (arr) => arr.map((v, i) => Math.max(...arr.slice(Math.max(0, i - 3), i + 4)));
  for (const k of [0, 1]) {
    const col = sm(w.drop.map((d) => d[k]));
    w.drop.forEach((d, i) => (d[k] = col[i]));
  }
}

export function addRoads(scene, { walker, level = 'mid' } = {}) {
  const M = makeMats(level);
  const bins = {}; // region -> matKey -> Bin
  const B = (reg, key) => ((bins[reg] ||= {})[key] ||= new Bin());
  const segs = [];
  const lamps = []; // { x, y, z, yaw, reg }
  const delin = []; // cọc tiêu
  const posts = []; // cột hộ lan
  const signs = [];
  const islands = []; // đảo giữa vòng xuyến (va chạm tròn)
  const piers = []; // { x, z, y (đáy dầm), g (mặt đất), yaw, w (bề rộng xà), reg, r }

  /** điểm mép (x, z, y) nằm hẳn trong mặt nhựa / lề của một tuyến (thường là tuyến khác ở chỗ nối) hoặc trong nút / bãi đỗ cùng cao độ */
  const onOther = ([x, z, y]) => {
    const q = roadQ(x, z);
    if (q && Math.abs(q.y - y) < 1.5) {
      const X = xsOf(q.w, q.k);
      if (q.d < (q.l > 0 ? X.pl + X.wl : X.pr + X.wr) - 0.3) return true;
    }
    const a = padsNear(x, z);
    if (a) for (const p of a) if (padDist(p, x, z) < -0.6 && Math.abs(p.y - y) < 1.5) return true;
    return false;
  };
  /** va chạm mép (lan can / gờ / hộ lan): bỏ phần chạy vào mặt tuyến khác / trong nút (đầu tuyến ở chỗ nối), rồi gộp */
  const edgeSeg = (pts, r, top, bot) => {
    let run = [];
    for (const q of pts) {
      if (onOther(q)) {
        if (run.length > 1) edgeSeg0(run, r, top, bot);
        run = [];
      } else run.push(q);
    }
    if (run.length > 1) edgeSeg0(run, r, top, bot);
  };
  const edgeSeg0 = (pts, r, top, bot) => {
    // Douglas–Peucker gộp đoạn gần thẳng (ít đoạn va chạm hơn)
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop();
      let md = 0,
        mi = -1;
      const A = pts[a],
        Bp = pts[b],
        dx = Bp[0] - A[0],
        dz = Bp[1] - A[1],
        L = Math.hypot(dx, dz) || 1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i][0] - A[0]) * dz - (pts[i][1] - A[1]) * dx) / L;
        if (d > md) (md = d), (mi = i);
      }
      if (md > 0.1 && mi > 0) {
        keep[mi] = 1;
        st.push([a, mi], [mi, b]);
      }
    }
    let prev = 0;
    for (let i = 1; i < pts.length; i++)
      if (keep[i]) {
        const a = pts[prev],
          b = pts[i];
        segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], r, top: Math.max(a[2], b[2]) + top, bot: Math.min(a[2], b[2]) + bot });
        prev = i;
      }
  };

  for (const w of WAYS) {
    sideDrops(w);
    // chia đoạn theo (cấu tạo, vùng)
    const runs = [];
    let cur = null;
    // phần tim tuyến nằm sâu trong nút / bãi đỗ (mặt nút đã phủ): không dựng dải mặt đường chồng lên
    const deep = (p) => {
      const a = padsNear(p.x, p.z);
      if (a) for (const q of a) if (padDist(q, p.x, p.z) < -1.5) return true;
      return false;
    };
    let wasDeep = false;
    w.P.forEach((p, i) => {
      const reg = regionOf(w, p.k, p.x, p.z);
      if (deep(p)) {
        if (cur) cur.i1 = i;
        cur = null;
        wasDeep = true;
        return;
      }
      if (!cur || cur.k != p.k || cur.reg != reg) {
        if (cur) cur.i1 = i;
        cur = { k: p.k, reg, i0: wasDeep ? i - 1 : i, i1: i };
        runs.push(cur);
      }
      wasDeep = false;
    });
    if (cur) cur.i1 = w.P.length - 1;
    for (const r of runs) buildRun(w, r);
  }

  function buildRun(w, r) {
    const { k, reg, i0, i1 } = r;
    if (i1 <= i0) return;
    const X = xsOf(w, k);
    const elev = !!ELEV[k];
    // mặt nhựa + mép dày 0.15
    extrude(B(reg, 'asphalt'), w, i0, i1, [
      [-X.pr, -0.15],
      [-X.pr, 0],
      [X.pl, 0],
      [X.pl, -0.15],
    ]);
    // vạch sơn
    paintRun(w, r, X);
    // lề bộ hành (trên cầu)
    if (X.wl && !w.ownWalk) walkway(reg, w, i0, i1, X.pl, X.pl + X.wl);
    if (X.wr) walkway(reg, w, i0, i1, -X.pr - X.wr, -X.pr);
    if (k == 'v' || k == 'c') viaduct(w, r, X);
    else if (k == 'b') hnBridge(w, r, X);
    else if (k == 'd') sharedDeck(w, r, X);
    else grade(w, r, X);
    // đèn
    if (w.lamps) lampRun(w, r, X);
    // đường đi bộ / xe: không cần zone ở đây (zone chung cho cả mạng, xem cuối)
    void elev;
  }

  function walkway(reg, w, i0, i1, l0, l1) {
    extrude(B(reg, 'kerb'), w, i0, i1, [
      [l0, 0],
      [l0, KERB],
      [l1, KERB],
      [l1, 0],
    ], 2, 1);
  }

  /* vạch sơn: mép liền ±3.25, tim đứt 3/6 m (liền trên cầu), bỏ trong nút giao */
  function paintRun(w, r, X) {
    const { k, reg, i0, i1 } = r;
    const bin = B(reg, 'paint'),
      binY = B(reg, 'paintY');
    const inPad = (i) => !!NEAR_PAD(w.P[i].x, w.P[i].z, 3);
    const strip = (bn, l, hw, dash, gap, i) => {
      // một đoạn vạch giữa vòng i và i+1 (cắt theo nhịp đứt)
      const a = w.P[i],
        b = w.P[i + 1],
        sa = w.S[i],
        sb = w.S[i + 1];
      if (inPad(i) || inPad(i + 1)) return;
      let s0 = sa;
      while (s0 < sb) {
        let s1 = sb;
        if (dash) {
          const ph = s0 % (dash + gap);
          if (ph >= dash) {
            s0 += dash + gap - ph;
            continue;
          }
          s1 = Math.min(sb, s0 + dash - ph);
        }
        const ta = (s0 - sa) / (sb - sa || 1),
          tb = (s1 - sa) / (sb - sa || 1);
        const pa = lerpP(a, b, ta),
          pb = lerpP(b, a, 1 - tb);
        const q = [at(pa, l - hw, 0.012), at(pa, l + hw, 0.012), at(pb, l + hw, 0.012), at(pb, l - hw, 0.012)];
        const id = q.map((v, j) => bn.v(v[0], v[1], v[2], (j < 2 ? s0 : s1) / 3, (j == 0 || j == 3 ? 0 : 0.05)));
        bn.quad(id[1], id[0], id[3], id[2]);
        s0 = s1 + 1e-4;
      }
    };
    const solidC = k == 'v' || k == 'd' || k == 'b' || k == 'c';
    for (let i = i0; i < i1; i++) {
      strip(bin, LANE, 0.075, 0, 0, i);
      strip(bin, -LANE, 0.075, 0, 0, i);
      if (solidC) {
        strip(binY, 0.11, 0.06, 0, 0, i);
        strip(binY, -0.11, 0.06, 0, 0, i);
      } else strip(bin, 0, 0.075, 3, 6, i);
    }
  }
  function lerpP(a, b, t) {
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, tx: a.tx, tz: a.tz };
  }

  /* gờ chắn bê tông New Jersey + tay vịn thép (mép ngoài ở eo), đặt tại mép mặt nhựa e (dấu sd: +1 trái, -1 phải) */
  function njBarrier(reg, w, i0, i1, e, sd, outer) {
    const L = (l) => sd * (e + l);
    extrude(B(reg, 'conc'), w, i0, i1, [
      [L(0), -0.02],
      [L(0.06), 0.08],
      [L(0.2), 0.33],
      [L(0.3), 0.81],
      [L(0.48), 0.81],
      [L(0.5), 0.0],
      [L(outer), -0.05],
    ].map((q, j, A) => (sd > 0 ? q : A[A.length - 1 - j])), 2, 1);
    // tay vịn ống thép trên đỉnh gờ (cao 1.1 m) + cột đỡ mỗi 2 m
    tube(reg, w, i0, i1, sd * (e + 0.39), 1.1, 0.05);
    for (let s = w.S[i0] + 1; s < w.S[i1]; s += 2) posts.push({ ...pAt(w, s, sd * (e + 0.39), 0.81), h: 0.29, kind: 'rod', reg });
    const ed = [];
    for (let i = i0; i <= i1; i++) {
      const q = at(w.P[i], sd * (e + 0.25));
      ed.push([q[0], q[2], w.P[i].y]);
    }
    edgeSeg(ed, 0.28, 1.15, -0.6);
  }
  /** ống tròn nhỏ (tay vịn, thanh lan can) dọc tuyến ở lệch l, cao dy */
  function tube(reg, w, i0, i1, l, dy, r, key = 'steel') {
    const pr = [];
    for (let a = 0; a <= 6; a++) {
      const t = -(a / 6) * Math.PI * 2;
      pr.push([l + Math.cos(t) * r, dy + Math.sin(t) * r]);
    }
    extrude(B(reg, key), w, i0, i1, pr, 1, 0.3);
  }
  /** lan can thép bộ hành (3 thanh + cột 2 m) ở mép l */
  function railing(reg, w, i0, i1, l, base = 0) {
    for (const h of [0.35, 0.72, 1.12]) tube(reg, w, i0, i1, l, base + h, h > 1 ? 0.035 : 0.022);
    for (let s = w.S[i0] + 0.5; s < w.S[i1]; s += 2) posts.push({ ...pAt(w, s, l, base), h: 1.12, kind: 'rod', reg });
    const ed = [];
    for (let i = i0; i <= i1; i++) {
      const q = at(w.P[i], l);
      ed.push([q[0], q[2], w.P[i].y]);
    }
    edgeSeg(ed, 0.12, base + 1.2, -0.6);
  }

  /* cầu cạn ô tô: dầm hộp + gờ chắn + trụ mỗi 40 m */
  function viaduct(w, r, X) {
    const { reg, i0, i1, k } = r;
    const E = P + 0.75; // mép bản mặt
    const deep = k == 'c' ? 0.75 : 2.1;
    extrude(B(reg, k == 'c' ? 'conc' : 'concDark'), w, i0, i1, k == 'c'
      ? [
          [E, -0.05],
          [E, -0.55],
          [E - 0.2, -deep],
          [-E + 0.2, -deep],
          [-E, -0.55],
          [-E, -0.05],
        ]
      : [
          [E, -0.05],
          [E, -0.4],
          [3.4, -0.65],
          [3.0, -deep],
          [-3.0, -deep],
          [-3.4, -0.65],
          [-E, -0.4],
          [-E, -0.05],
        ], 3, 3);
    // bản mặt dưới lớp nhựa + gờ đỡ lớp nhựa ở mép
    njBarrier(reg, w, i0, i1, P, 1, 0.75);
    njBarrier(reg, w, i0, i1, P, -1, 0.75);
    if (k == 'c') {
      // tường đầu cầu bản (mố) hai đầu, xuống mặt đất
      for (const i of [i0, i1]) abutWall(reg, w, i, E);
      return;
    }
    // trụ: đều nhịp 40 m, bỏ chỗ đất cao (< 3 m dưới đáy dầm)
    const s0 = w.S[i0],
      s1 = w.S[i1],
      n = Math.max(1, Math.round((s1 - s0) / 40));
    for (let j = 1; j < n; j++) {
      const s = s0 + ((s1 - s0) * j) / n,
        p = wayAt(w, s),
        g = hAt(p.x, p.z);
      if (g > p.y - deep - 2.5) continue;
      // trụ chữ T: xà mũ đỡ hết bản mặt (2E + 0.3 m mỗi bên), gối dưới hai sườn dầm hộp (đáy ±3.0)
      piers.push({ x: p.x, z: p.z, y: p.y - deep, g: Math.min(g, -1), yaw: Math.atan2(-p.tz, p.tx), w: 6.2, r: 1.05, reg, deckW: 2 * E, bearings: [-2.6, 2.6], type: 'T', col: [2.2, 3.4], colR: 1.1, depth: 2.0 });
    }
  }
  function abutWall(reg, w, i, E) {
    const p = w.P[i],
      g = Math.min(hAt(p.x, p.z), p.y - 1);
    const bin = B(reg, 'conc');
    const c = [at(p, E + 0.3, 0), at(p, -E - 0.3, 0)];
    const ids = [c[0], c[1]].flatMap((q) => [bin.v(q[0], q[1], q[2], 0, 0), bin.v(q[0], g - 0.5, q[2], 0, (q[1] - g) / 3)]);
    bin.quad(ids[0], ids[1], ids[3], ids[2]);
    bin.quad(ids[2], ids[3], ids[1], ids[0]);
  }

  /* Cầu Hòn Ngọc: dầm liên tục 5 nhịp, lề bộ hành phải, lan can hai bên, 4 trụ thân đôi */
  function hnBridge(w, r, X) {
    const { reg, i0, i1 } = r;
    const L = X.pl + 0.35,
      R = X.pr + X.wr + 0.15;
    extrude(B(reg, 'concDark'), w, i0, i1, [
      [L, -0.05],
      [L, -0.45],
      [L - 0.9, -1.75],
      [-R + 0.9, -1.75],
      [-R, -0.45],
      [-R, -0.05],
    ], 3, 3);
    // gờ trái (bê tông thấp 0.3) + lan can
    extrude(B(reg, 'kerb'), w, i0, i1, [
      [X.pl, 0],
      [X.pl, 0.3],
      [L, 0.3],
      [L, -0.05],
    ], 2, 1);
    railing(reg, w, i0, i1, X.pl + 0.17, 0.3);
    railing(reg, w, i0, i1, -R + 0.1, KERB);
    // mép trong lề bộ hành: không cho xe lên (gờ 0.18 + seg thấp)
    const ed = [];
    for (let i = i0; i <= i1; i++) {
      const q = at(w.P[i], -X.pr);
      ed.push([q[0], q[2], w.P[i].y]);
    }
    // gờ lề cao 0.18: xe bị chặn bởi bậc, người bước lên được -> không thêm seg
    // trụ: 5 nhịp đều, dời trụ ra khỏi dải 15 m quanh tim hầm đi bộ
    const L0 = w.S[i0],
      L1 = w.S[i1];
    for (let j = 1; j < 5; j++) {
      let s = L0 + ((L1 - L0) * j) / 5;
      for (let it = 0; it < 30 && hnDist(wayAt(w, s)) < 15.5; it++) s += j < 3 ? -1 : 1;
      const p = wayAt(w, s),
        g = hAt(p.x, p.z);
      // hai cột + xà ngang đỡ hết bản mặt (−R..L + 0.3 m mỗi bên), gối dưới đáy dầm
      piers.push({ x: p.x, z: p.z, y: p.y - 1.75, g: Math.min(g, -0.5), yaw: Math.atan2(-p.tz, p.tx), w: 7.6, r: 0.7, twin: 2.4, reg, l0: (X.pl - X.pr - X.wr) / 2, deckW: L + R, dl: (L - R) / 2, bearings: [-(L + R) / 2 + 1.6, 0, (L + R) / 2 - 1.6], type: 'twin', col: [1.6, 1.6], colR: 0.8, tw: 3.0, depth: 1.4 });
    }
    // mố hai đầu
    for (const i of [i0, i1]) abutWall(reg, w, i, Math.max(L, R));
  }

  /* làn ô tô trên cầu chung: dải phân cách + lan can ngoài (+ bản tạm khi chưa có dầm ray) */
  function sharedDeck(w, r, X) {
    const { reg, i0, i1 } = r;
    const west = w.id == 'west';
    // dải phân cách 0.8 m (bê tông 2 mặt NJ)
    const dv = west ? -X.pr : X.pl, // mép trong tại phía dải
      sd = west ? -1 : 1;
    extrude(B(reg, 'conc'), w, i0, i1, [
      [dv, -0.02],
      [dv + sd * 0.06, 0.08],
      [dv + sd * 0.2, 0.33],
      [dv + sd * 0.3, 0.81],
      [dv + sd * 0.5, 0.81],
      [dv + sd * 0.6, 0.33],
      [dv + sd * 0.74, 0.08],
      [dv + sd * 0.8, -0.02],
    ].map((q, j, A) => (sd > 0 ? q : A[A.length - 1 - j])), 2, 1);
    {
      const ed = [];
      for (let i = i0; i <= i1; i++) {
        const q = at(w.P[i], dv + sd * 0.4);
        ed.push([q[0], q[2], w.P[i].y]);
      }
      edgeSeg(ed, 0.4, 1.15, -0.6);
    }
    // lan can ngoài trên gờ của dầm ray (mép ngoài lề bộ hành)
    const lo = west ? X.pl + X.wl + 0.15 : -(X.pr + X.wr + 0.1);
    railing(reg, w, i0, i1, lo, KERB);
    if (TEMP_DECK) {
      const a = west ? -X.pr - 0.9 : -(X.pr + X.wr + 0.35),
        b = west ? X.pl + X.wl + 0.35 : X.pl + 0.9;
      extrude(B(reg, 'temp'), w, i0, i1, [
        [b, -0.05],
        [b, -0.5],
        [b - 1.2, -1.6],
        [a + 1.2, -1.6],
        [a, -0.5],
        [a, -0.05],
      ], 3, 3);
      const s0 = w.S[i0],
        s1 = w.S[i1],
        n = Math.max(1, Math.round((s1 - s0) / 50));
      for (let j = 1; j < n; j++) {
        const s = s0 + ((s1 - s0) * j) / n,
          p = wayAt(w, s),
          g = hAt(p.x, p.z);
        if (g > p.y - 4) continue;
        piers.push({ x: p.x, z: p.z, y: p.y - 1.6, g: Math.min(g, -1), yaw: Math.atan2(-p.tz, p.tx), w: Math.abs(b - a) - 1, r: 1.0, reg, l0: (a + b) / 2, temp: true });
      }
    }
  }

  /* nền đường: rãnh bên đào, hộ lan bên đắp cao, cọc tiêu; kè: tường đá + gờ + hộ lan phía biển */
  function grade(w, r, X) {
    const { reg, i0, i1, k } = r;
    for (const [side, sd] of [
      [0, 1],
      [1, -1],
    ]) {
      // các đoạn con theo loại mép
      let j = i0;
      while (j < i1) {
        const kind = edgeKind(w, j, side, k);
        let e = j;
        while (e < i1 && edgeKind(w, e + 1, side, k) == kind) e++;
        if (e == j) e = Math.min(i1, j + 1);
        edgeBuild(w, reg, j, e, sd, kind, sd > 0 ? X.pl + X.wl : X.pr + X.wr);
        j = e;
      }
    }
  }
  function edgeKind(w, i, side, k) {
    // mép nằm trên mặt nhựa của tuyến khác (đoạn nhập tuyến, vd. nhánh Tây Bắc nhập đường vòng): không dựng gờ / rãnh / hộ lan
    {
      const p = w.P[i],
        sd = side ? -1 : 1,
        q = roadQ(p.x + p.tz * sd * (P + 0.3), p.z - p.tx * sd * (P + 0.3));
      if (q && q.w !== w && Math.abs(q.y - p.y) < 1) {
        const X = xsOf(q.w, q.k);
        if (q.d < (q.l > 0 ? X.pl + X.wl : X.pr + X.wr)) return 'none';
      }
    }
    const d = w.drop[i][side];
    if (k == 'k' && d > 1.6) return 'wall';
    if (d > 1.6) return 'guard';
    if (d < -0.15) return 'ditch';
    return 'plain';
  }
  function edgeBuild(w, reg, i0, i1, sd, kind, E = P) {
    if (kind == 'none') return;
    // lề đất / vai đường: dải bê tông mỏng mép nhựa (bó vỉa thấp)
    extrude(B(reg, 'kerb'), w, i0, i1, [
      [sd * E, -0.15],
      [sd * E, 0.02],
      [sd * (E + 0.2), 0.02],
      [sd * (E + 0.2), -0.2],
    ].map((q, j, A) => (sd > 0 ? q : A[A.length - 1 - j])), 2, 1);
    if (kind == 'ditch') {
      const a = E + 0.2,
        b = E + 0.2 + XS.ditch;
      extrude(B(reg, 'ditch'), w, i0, i1, [
        [sd * a, -0.2],
        [sd * (a + 0.25), -0.5],
        [sd * (b - 0.25), -0.5],
        [sd * b, -0.3],
        [sd * (b + 0.15), -0.3],
      ].map((q, j, A) => (sd > 0 ? q : A[A.length - 1 - j])), 1.5, 1.5);
      for (let s = w.S[i0] + 12; s < w.S[i1] - 2; s += 25) delin.push({ ...pAt(w, s, sd * (E + 1.45), -0.3), reg, sd });
    } else if (kind == 'guard' || kind == 'wall') {
      if (kind == 'wall') seawall(w, reg, i0, i1, sd, E);
      guardrail(w, reg, i0, i1, sd * (E + 0.55));
    } else for (let s = w.S[i0] + 12; s < w.S[i1] - 2; s += 25) delin.push({ ...pAt(w, s, sd * (E + 0.75), 0), reg, sd });
  }
  /** hộ lan tôn sóng 2 sóng (W-beam), cột thép mỗi 4 m */
  function guardrail(w, reg, i0, i1, l) {
    const sd = Math.sign(l),
      pr = [
        [0, 0.48],
        [0.07, 0.53],
        [0.02, 0.6],
        [0.07, 0.67],
        [0, 0.74],
      ].map(([o, y]) => [l - sd * o, y]);
    extrude(B(reg, 'steel'), w, i0, i1, sd > 0 ? pr : pr.slice().reverse(), 2, 0.3);
    for (let s = w.S[i0] + 1; s < w.S[i1]; s += 4) posts.push({ ...pAt(w, s, l + sd * 0.1, -0.25), h: 1.0, kind: 'post', reg });
    const ed = [];
    for (let i = i0; i <= i1; i++) {
      const q = at(w.P[i], l);
      ed.push([q[0], q[2], w.P[i].y]);
    }
    edgeSeg(ed, 0.15, 1.15, -0.6);
  }
  /** tường kè đá phía biển: từ gờ (mép nhựa + 0.7) xuống đáy biển, mái nghiêng 1:0.25, chân đá hộc */
  function seawall(w, reg, i0, i1, sd, E0 = P) {
    const E = E0 + 0.75;
    extrude(B(reg, 'kerb'), w, i0, i1, [
      [sd * (E0 + 0.2), 0.02],
      [sd * E, 0.02],
      [sd * E, -0.25],
    ].map((q, j, A) => (sd > 0 ? q : A[A.length - 1 - j])), 2, 1);
    extrude(
      B(reg, 'stone'),
      w,
      i0,
      i1,
      (i) => {
        const p = w.P[i],
          g = hAt(...[at(p, sd * (E + 3))].map((q) => [q[0], q[2]])[0]),
          dep = Math.max(1.5, p.y - Math.min(g, p.y - 1.5) + 0.8);
        const pr = [
          [sd * E, -0.25],
          [sd * (E + dep * 0.4), -dep],
          [sd * (E + dep * 0.4 + 1.8), -dep - 0.4],
        ];
        return sd > 0 ? pr : pr.slice().reverse();
      },
      2.5,
      2.5,
    );
  }

  /* đèn đường: cột 9 m, cần vươn 1.8 m, chụp LED */
  function lampRun(w, r, X) {
    const { k, reg, i0, i1 } = r;
    const ranges = w.lamps == 'bridge' ? [[0, w.L]] : w.lamps;
    const s0 = w.S[i0],
      s1 = w.S[i1];
    const step = k == 'g' || k == 'k' ? 36 : 32;
    let n = Math.floor(s0 / step) + 1;
    for (let s = n * step; s < s1 - 2; s += step, n++) {
      if (!ranges.some(([a, b]) => s >= a && s <= b)) continue;
      if (NEAR_PAD(wayAt(w, s).x, wayAt(w, s).z, 2)) continue;
      let l, base;
      if (k == 'd') ((l = w.id == 'west' ? X.pl + X.wl - 0.25 : -(X.pr + X.wr - 0.25)), (base = KERB));
      else if (k == 'b') ((l = -(X.pr + X.wr - 0.3)), (base = KERB));
      else if (k == 'v' || k == 'c') ((l = (n % 2 ? 1 : -1) * (P + 0.39)), (base = 0.81));
      else {
        const i = Math.min(w.P.length - 1, w.S.findIndex((v) => v >= s));
        const sd = w.drop[i][0] > w.drop[i][1] ? 1 : -1; // phía thấp (biển)
        ((l = sd * (P + 0.95)), (base = 0));
      }
      const p = wayAt(w, s),
        q = at(p, l, base);
      // cần đèn hướng vào lòng đường
      const sd = -Math.sign(l);
      lamps.push({ x: q[0], y: q[1], z: q[2], dx: p.tz * sd, dz: -p.tx * sd, reg, road: p.y });
    }
  }

  /* ---- nút giao + bãi đỗ ---- */
  for (const p of PADS) padBuild(p);
  for (const p of PARKS) parkBuild(p);
  function regOfXZ(x, z) {
    let best = 'roadMain',
      bd = 1e9;
    for (const [n, R] of Object.entries(REG)) {
      const d = Math.hypot(x - R.center.x, z - R.center.z) - R.radius;
      if (d < bd) (bd = d), (best = n);
    }
    return best;
  }
  /** hướng (ux, uz) từ tâm nút p là chỗ một tuyến đường rẽ ra (mặt nhựa / lề + 0.9 m): không dựng kè + lan can mép nút cắt ngang lối */
  function wayEntry(p, ux, uz) {
    for (const d of [0.6, 1.5, 3]) {
      const q = roadQ(p.x + ux * (p.r + d), p.z + uz * (p.r + d));
      if (!q || Math.abs(q.y - p.y) > 2.5) continue;
      const X = xsOf(q.w, q.k);
      if (q.d < (q.l > 0 ? X.pl + X.wl : X.pr + X.wr) + 0.9) return true;
    }
    return false;
  }
  function padBuild(p) {
    const reg = p.reg || (p.id == 'J_MAIN' ? 'roadMain' : 'roadMtn');
    const bin = B(reg, 'asphalt'),
      N = 48,
      y = p.y + 0.02;
    const c = bin.v(p.x, y, p.z, p.x / 3, p.z / 3);
    const ring = [],
      clip = []; // đỉnh bị dây cung p.cut cắt (phía đường ray): không dựng kè / lan can ở đó
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      let x = p.x + Math.cos(a) * p.r,
        z = p.z + Math.sin(a) * p.r;
      const o = p.cut ? (x - p.x) * p.cut.nx + (z - p.z) * p.cut.nz - p.cut.d : -1;
      if (o > 0) (x -= p.cut.nx * o), (z -= p.cut.nz * o);
      ring.push([x, z]);
      clip.push(o > -0.05);
    }
    const ids = ring.map(([x, z]) => bin.v(x, y, z, x / 3, z / 3));
    for (let i = 0; i < N; i++) bin.idx.push(c, ids[i + 1], ids[i]);
    // mép dày
    const sk = ring.map(([x, z]) => [bin.v(x, y, z, 0, 0), bin.v(x, y - 0.17, z, 0, 0.06)]);
    for (let i = 0; i < N; i++) bin.quad(sk[i][0], sk[i + 1][0], sk[i + 1][1], sk[i][1]);
    // kè quanh nút (phía thấp)
    const wallB = B(reg, 'stone');
    let prev = null,
      edges = [];
    ring.forEach(([x, z], i) => {
      const a = (i / N) * Math.PI * 2,
        ux = Math.cos(a),
        uz = Math.sin(a),
        g = hAt(x + ux * 3.5, z + uz * 3.5),
        low = p.y - g > 1.6 && !clip[i] && !wayEntry(p, ux, uz);
      if (low && (p.kind == 'k' || p.reg == 'roadMtnUp')) { // nhánh núi: đỉnh cua trên sườn có tường đá + lan can phía thấp
        const dep = p.y - Math.min(g, p.y - 1.5) + 0.8,
          r0 = p.r + 0.6;
        const t = [p.x + ux * r0, p.y - 0.25, p.z + uz * r0],
          b = [p.x + ux * (r0 + dep * 0.4), p.y - dep, p.z + uz * (r0 + dep * 0.4)];
        const ia = wallB.v(...t, (a * p.r) / 2.5, 0),
          ib = wallB.v(...b, (a * p.r) / 2.5, dep / 2.5);
        if (prev) wallB.quad(prev[0], ia, ib, prev[1]);
        // lan can thép trên đỉnh kè
        const rx = p.x + ux * (p.r + 0.3),
          rz = p.z + uz * (p.r + 0.3);
        posts.push({ x: rx, y: p.y, z: rz, yaw: 0, h: 1.12, kind: 'rod', reg });
        if (prev) railBar(reg, edges[edges.length - 1], [rx, rz], p.y);
        prev = [ia, ib];
        edges.push([rx, rz, p.y]);
      } else {
        prev = null;
        if (edges.length > 1) edgeSeg(edges, 0.15, 1.15, -0.6);
        edges = [];
      }
    });
    if (edges.length > 1) edgeSeg(edges, 0.15, 1.15, -0.6);
    // gờ bó vỉa quanh nút
    const kb = B(reg, 'kerb');
    const kr = ring.map(([x, z], i) => {
      const a = (i / N) * Math.PI * 2,
        ux = Math.cos(a),
        uz = Math.sin(a);
      return [kb.v(x, y + 0.02, z, i / 4, 0), kb.v(x + ux * 0.6, y + 0.02, z + uz * 0.6, i / 4, 0.2), kb.v(x + ux * 0.6, y - 0.3, z + uz * 0.6, i / 4, 0.3)];
    });
    void kr;
    // đỉnh cua có ô đỗ: ô đỗ dọc mép ngoài, phía đối diện hai nhánh đường vào + biển P
    if (p.bays) {
      let mx = 0,
        mz = 0;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2,
          q = roadQ(p.x + Math.cos(a) * (p.r + 3), p.z + Math.sin(a) * (p.r + 3));
        if (q && q.d < P) (mx += Math.cos(a)), (mz += Math.sin(a));
      }
      const b0 = Math.atan2(-mz, -mx),
        pb = B(reg, 'paint'),
        da = 2.6 / (p.r - 0.6);
      for (let k = 0; k <= p.bays; k++) {
        const a = b0 + (k - p.bays / 2) * da,
          ux = Math.cos(a),
          uz = Math.sin(a),
          vx = -uz * 0.06,
          vz = ux * 0.06;
        const q = [
          [p.x + ux * (p.r - 0.6) - vx, p.z + uz * (p.r - 0.6) - vz],
          [p.x + ux * (p.r - 0.6) + vx, p.z + uz * (p.r - 0.6) + vz],
          [p.x + ux * (p.r - 5) + vx, p.z + uz * (p.r - 5) + vz],
          [p.x + ux * (p.r - 5) - vx, p.z + uz * (p.r - 5) - vz],
        ].map(([x, z]) => pb.v(x, y + 0.012, z, 0, 0));
        pb.quad(q[0], q[1], q[2], q[3]);
        pb.quad(q[3], q[2], q[1], q[0]);
      }
      signs.push({ x: p.x + Math.cos(b0) * (p.r + 1.2), z: p.z + Math.sin(b0) * (p.r + 1.2), y: p.y, yaw: Math.atan2(-Math.cos(b0), -Math.sin(b0)), face: 'P', reg });
    }
    // vòng xuyến: đảo giữa (gờ cao 0.2 + cỏ) + vạch vòng
    if (p.island) {
      const gb = B(reg, 'grass'),
        kk = B(reg, 'kerb');
      const cc = gb.v(p.x, y + 0.22, p.z, p.x / 2, p.z / 2);
      const ir = [];
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        ir.push([p.x + Math.cos(a) * p.island, p.z + Math.sin(a) * p.island]);
      }
      const gi = ir.map(([x, z]) => gb.v(x, y + 0.22, z, x / 2, z / 2));
      for (let i = 0; i < N; i++) gb.idx.push(cc, gi[i + 1], gi[i]);
      const kz = ir.map(([x, z], i) => [kk.v(x, y + 0.22, z, i / 3, 0), kk.v(x, y, z, i / 3, 0.07)]);
      for (let i = 0; i < N; i++) kk.quad(kz[i][0], kz[i + 1][0], kz[i + 1][1], kz[i][1]);
      // va chạm đảo giữa: vòng tròn (xe đi vòng quanh)
      islands.push({ x: p.x, z: p.z, r: p.island, y: p.y });
      // vạch vòng trong + ngoài
      const pb = B(reg, 'paint');
      for (const rr of [p.island + 0.6, p.r - 0.6]) {
        const v = [];
        for (let i = 0; i <= N * 2; i++) {
          const a = (i / (N * 2)) * Math.PI * 2;
          v.push([p.x + Math.cos(a) * rr, p.z + Math.sin(a) * rr, a]);
        }
        for (let i = 0; i < N * 2; i++) {
          if (rr > p.island + 1 && i % 3 == 2) continue; // vạch ngoài đứt (lối vào / ra)
          const [x0, z0] = v[i],
            [x1, z1] = v[i + 1];
          const o = 0.075,
            ax = Math.cos(v[i][2]),
            az = Math.sin(v[i][2]),
            bx = Math.cos(v[i + 1][2]),
            bz = Math.sin(v[i + 1][2]);
          const q = [
            [x0 - ax * o, z0 - az * o],
            [x0 + ax * o, z0 + az * o],
            [x1 + bx * o, z1 + bz * o],
            [x1 - bx * o, z1 - bz * o],
          ].map(([x, z]) => pb.v(x, y + 0.012, z, 0, 0));
          pb.quad(q[0], q[3], q[2], q[1]);
        }
      }
    }
  }
  function parkBuild(p) {
    if (p.custom) return; // dựng riêng (bãi Hòn Ngọc: hnpark.js)
    const reg = p.reg || (p.id == 'hn' ? 'bridgeHN' : 'roadNE');
    const c = Math.cos(p.ang),
      s = Math.sin(p.ang),
      y = p.y + 0.02;
    const W = (a, b) => [p.x + a * c - b * s, p.z + a * s + b * c];
    const bin = B(reg, 'asphalt');
    const cr = [W(-p.hl, -p.hw), W(p.hl, -p.hw), W(p.hl, p.hw), W(-p.hl, p.hw)];
    const ids = cr.map(([x, z]) => bin.v(x, y, z, x / 3, z / 3));
    bin.quad(ids[0], ids[3], ids[2], ids[1]);
    // mép dày + gờ + kè / hộ lan
    const loop = [...cr, cr[0]];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = loop[i],
        [bx, bz] = loop[i + 1];
      const q = [bin.v(ax, y, az, 0, 0), bin.v(bx, y, bz, 1, 0), bin.v(bx, y - 0.17, bz, 1, 0.06), bin.v(ax, y - 0.17, az, 0, 0.06)];
      bin.quad(q[0], q[1], q[2], q[3]);
      // cạnh nối đường vào (cạnh ngắn phía +u, gần đầu tuyến): không chắn
      const mx = (ax + bx) / 2,
        mz = (az + bz) / 2,
        E = p.side ? W(0, p.side * p.hw) : W(p.hl, 0),
        isEntry = Math.hypot(mx - E[0], mz - E[1]) < 1;
      if (isEntry) continue;
      const nx = (bz - az) / Math.hypot(bx - ax, bz - az),
        nz = -(bx - ax) / Math.hypot(bx - ax, bz - az);
      const g = hAt(mx + nx * 1.5, mz + nz * 1.5);
      const L = Math.hypot(bx - ax, bz - az);
      // kè đá nếu nền đắp cao
      if (p.y - g > 1.4) {
        const dep = p.y - Math.min(g, p.y - 1.5) + 0.6;
        const sb = B(reg, 'stone');
        const v = [sb.v(ax, y - 0.2, az, 0, 0), sb.v(bx, y - 0.2, bz, L / 2.5, 0), sb.v(bx + nx * dep * 0.25, y - dep, bz + nz * dep * 0.25, L / 2.5, dep / 2.5), sb.v(ax + nx * dep * 0.25, y - dep, az + nz * dep * 0.25, 0, dep / 2.5)];
        sb.quad(v[0], v[1], v[2], v[3]);
      }
      // lan can thép quanh bãi (chừa lối 3.6 m chỗ đường mòn cắt qua mép bãi: p.gaps)
      let iv = [[0, 1]];
      for (const [gx, gz] of p.gaps || []) {
        const tg = ((gx - ax) * (bx - ax) + (gz - az) * (bz - az)) / (L * L),
          dg = Math.abs((gx - ax) * nx + (gz - az) * nz);
        if (dg > 1.5 || tg < -0.2 || tg > 1.2) continue;
        const h = 1.8 / L;
        iv = iv.flatMap(([t0, t1]) => [[t0, Math.min(t1, tg - h)], [Math.max(t0, tg + h), t1]]).filter(([t0, t1]) => t1 - t0 > 0.4 / L);
      }
      // chừa lối chỗ tuyến đường (mặt nhựa / lề + 0.4 m) đi qua mép bãi (vd. Cầu Hòn Ngọc vào bãi Hòn Ngọc, vịnh đỗ sát mép đường)
      {
        const m = Math.max(2, Math.ceil(L / 0.25)),
          on = [];
        for (let j = 0; j <= m; j++) {
          const t = j / m,
            q = roadQ(ax + (bx - ax) * t - nx * 0.2, az + (bz - az) * t - nz * 0.2);
          let hit = false;
          if (q && Math.abs(q.y - p.y) < 1.5 && (q.w.id != p.way || q.s < q.w.L - 1.5)) {
            const X = xsOf(q.w, q.k);
            hit = q.d < (q.l > 0 ? X.pl + X.wl : X.pr + X.wr) + 0.4;
          }
          on.push(hit);
        }
        const cut = [];
        for (let j = 0; j <= m; j++) if (on[j]) cut.push([(j - 0.5) / m, (j + 0.5) / m]);
        for (const [c0, c1] of cut) iv = iv.flatMap(([t0, t1]) => [[t0, Math.min(t1, c0)], [Math.max(t0, c1), t1]]).filter(([t0, t1]) => t1 - t0 > 0.4 / L);
      }
      for (const [t0, t1] of iv) {
        const A = [ax + (bx - ax) * t0 - nx * 0.2, az + (bz - az) * t0 - nz * 0.2],
          Bq = [ax + (bx - ax) * t1 - nx * 0.2, az + (bz - az) * t1 - nz * 0.2],
          n = Math.max(1, Math.ceil(((t1 - t0) * L) / 2));
        for (let j = 0; j <= n; j++) {
          const t = j / n;
          posts.push({ x: A[0] + (Bq[0] - A[0]) * t, y, z: A[1] + (Bq[1] - A[1]) * t, yaw: 0, h: 1.12, kind: 'rod', reg });
        }
        railBar(reg, A, Bq, y);
        segs.push({ ax: A[0], az: A[1], bx: Bq[0], bz: Bq[1], r: 0.12, top: y + 1.2, bot: y - 0.6 });
      }
    }
    // ô đỗ: vạch trắng vuông góc cạnh dài, hai dãy (vịnh đỗ cạnh đường: một dãy phía xa đường; parallel: ô dọc 6.5 m)
    const pb = B(reg, 'paint');
    const bay = p.parallel ? 6.5 : 2.6,
      n = p.side ? p.bays * 2 : p.bays,
      depth = p.parallel ? 2.4 : 5.2;
    for (const side of p.side ? [-p.side] : [-1, 1])
      for (let j = 0; j <= n / 2; j++) {
        const a = -p.hl + (p.parallel ? 2.25 : 2) + j * bay;
        const b0 = side * p.hw,
          b1 = side * (p.hw - depth);
        const q = [W(a - 0.06, b0), W(a + 0.06, b0), W(a + 0.06, b1), W(a - 0.06, b1)].map(([x, z]) => pb.v(x, y + 0.012, z, 0, 0));
        if (side > 0) pb.quad(q[0], q[1], q[2], q[3]);
        else pb.quad(q[3], q[2], q[1], q[0]);
      }
    signs.push({ ...(() => {
      const [x, z] = p.side ? W(p.hl + 0.8, p.side * (p.hw - 1)) : W(p.hl - 1, p.hw + 0.8);
      return { x, z };
    })(), y: p.y, yaw: p.ang + Math.PI / 2, face: 'P', reg });
  }
  function railBar(reg, a, b, y) {
    const bin = B(reg, 'steel');
    for (const h of [0.35, 0.72, 1.12]) {
      const r = h > 1 ? 0.035 : 0.022;
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        L = Math.hypot(dx, dz),
        nx = dz / L,
        nz = -dx / L;
      const ring = [];
      for (let k = 0; k <= 6; k++) {
        const t = (k / 6) * Math.PI * 2;
        ring.push([Math.cos(t) * r, Math.sin(t) * r]);
      }
      for (let k = 0; k < 6; k++) {
        const [o0, y0] = ring[k],
          [o1, y1] = ring[k + 1];
        const q = [bin.v(a[0] + nx * o0, y + h + y0, a[1] + nz * o0, 0, 0), bin.v(b[0] + nx * o0, y + h + y0, b[1] + nz * o0, L, 0), bin.v(b[0] + nx * o1, y + h + y1, b[1] + nz * o1, L, 0.1), bin.v(a[0] + nx * o1, y + h + y1, a[1] + nz * o1, 0, 0.1)];
        bin.quad(q[0], q[1], q[2], q[3]);
      }
    }
  }

  /* ---- vạch qua đường (giao bằng với đường mòn, quy hoạch mục 4 #10 #11 #15) ---- */
  for (const [x, z] of [
    [-1167, 649],
    [-1400, 475],
    [-1102, 813],
    [31.5, -55],
    [-1678.5, 777.5], // đường Tháp ngắm – Chùa: đường mòn lên đỉnh cắt qua trước bãi đỗ chùa
    [-1508, 478.4], // vịnh đỗ Ga Bản Mây: sang ga phía nam đường
  ]) {
    const q = roadQ(x, z);
    if (!q) continue;
    const w = q.w,
      reg = regionOf(w, q.k, x, z),
      pb = B(reg, 'paint');
    for (let l = -LANE + 0.3; l < LANE - 0.2; l += 1.0) {
      const a = wayAt(w, q.s - 2),
        b = wayAt(w, q.s + 2);
      const v = [at(a, l, 0.013), at(a, l + 0.5, 0.013), at(b, l + 0.5, 0.013), at(b, l, 0.013)].map((c) => pb.v(c[0], c[1], c[2], 0, 0));
      pb.quad(v[1], v[0], v[3], v[2]);
    }
    for (const sd of [-1, 1]) {
      const p = wayAt(w, q.s + sd * 9);
      const c = at(p, sd * (P + 1.2));
      signs.push({ x: c[0], z: c[2], y: p.y, yaw: Math.atan2(sd * p.tx, sd * p.tz), face: 'walk', reg });
    }
  }

  /* ---- biển báo: tốc độ, tên cầu, chỉ đường ---- */
  const sign = (w, s, sd, face) => {
    const p = wayAt(w, s);
    const X = xsOf(w, p.k);
    const l = sd > 0 ? X.pl + X.wl + (ELEV[p.k] ? -0.2 : 1.3) : -(X.pr + X.wr + (ELEV[p.k] ? -0.2 : 1.3));
    const c = at(p, l);
    // mặt biển quay về phía xe tới (xe đi theo hướng +t khi sd < 0 là làn phải)
    const dir = sd < 0 ? 1 : -1;
    signs.push({ x: c[0], z: c[2], y: p.y + (ELEV[p.k] ? 0.81 : 0), yaw: Math.atan2(-p.tx * dir, -p.tz * dir), face, reg: regionOf(w, p.k, c[0], c[2]) });
  };
  {
    const r = WAY.ring,
      m = WAY.mayBr,
      ws = WAY.west,
      hn = WAY.hnBr;
    for (const s of [60, 700, 1400, 2100]) (sign(r, s, -1, '40'), sign(r, s + 12, 1, '40'));
    sign(m, 40, -1, 'Cầu Mây'), sign(m, m.L - 30, 1, 'Cầu Mây'), sign(m, 60, -1, '40');
    sign(ws, ws.kinds[1].s0 - 8, -1, 'Cầu Tây'), sign(ws, ws.kinds[4].s0 + 8, 1, 'Cầu Tây'), sign(ws, 30, -1, '40');
    sign(hn, 4, -1, 'Cầu Hòn Ngọc'); // đầu Hòn Ngọc: biển trên giá long môn ở miệng bãi (hnpark.js)
    sign(WAY.main, WAY.main.L - 12, -1, '20');
    sign(WAY.hnW, 14, -1, 'dir:Cầu Hòn Ngọc|Hòn Ngọc ↑');
    sign(WAY.main, 14, -1, 'dir:Cầu đá vòm|Vọng Hải →');
    sign(m, m.L - 60, 1, 'dir:Đảo Hoàng Hôn|Hòn Ngọc · Vọng Hải');
    sign(m, 60, -1, 'dir:Cầu Mây|Đảo Hoàng Hôn ↑');
    sign(r, 30, -1, 'dir:Đường vòng Núi Mây|Bản Mây · Ga cáp treo');
    sign(r, r.L - 70, -1, 'dir:Nút Đông Bắc|Cầu Mây ↑');
    sign(ws, ws.L - 30, -1, 'dir:Nút Tây Bắc|Đường vòng Núi Mây');
    sign(ws, 40, 1, 'dir:Hòn Tây|Nhà máy điện');
    // mạng nhánh Núi Mây: biển chỉ hướng trước mỗi ngã ba (cả hai chiều) + tốc độ 30
    const T = WAY.mtnTower,
      Lk = WAY.mtnLake,
      F = WAY.mtnFalls,
      Sm = WAY.mtnSummit;
    const sOn = (w, id) => {
      const p = PADS.find((q) => q.id == id);
      let b = 1e9,
        bs = 0;
      w.P.forEach((q, i) => {
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < b) (b = d), (bs = w.S[i]);
      });
      return bs;
    };
    sign(r, sOn(r, 'J_M1') - 40, -1, 'dir:Ngã ba Bến Mây|Tháp ngắm · Hồ · Thác · Chùa →');
    sign(r, sOn(r, 'J_M1') + 40, 1, 'dir:Ngã ba Bến Mây|Tháp ngắm · Hồ · Thác · Chùa ←');
    sign(T, 22, -1, '30'), sign(T, 34, -1, 'dir:Đường Tháp ngắm|Tháp ngắm 1.9 km · Chùa 2.2 km');
    sign(T, T.L - 40, 1, '30'), sign(T, T.L - 30, 1, 'dir:Đường Tháp ngắm|Bến Mây · Đường vòng ↑');
    const s2 = sOn(T, 'J_M2'), s7 = sOn(T, 'J_M7'), s8 = sOn(T, 'J_M8');
    sign(T, s2 - 30, -1, 'dir:Ngã ba Hồ Núi Mây|Hồ · Thác Mây ← · Tháp ngắm ↑');
    sign(T, s2 + 30, 1, 'dir:Ngã ba Hồ Núi Mây|Hồ · Thác Mây → · Bến Mây ↑');
    sign(Lk, 30, -1, 'dir:Đường Hồ Núi Mây|Hồ · Cắm trại ↑ · Thác Mây');
    sign(Lk, Lk.L - 40, 1, 'dir:Đường Hồ Núi Mây|Tháp ngắm · Chùa ↑');
    const s4 = sOn(Lk, 'J_M4');
    sign(Lk, s4 - 30, -1, 'dir:Ngã ba Thác Mây|Thác Mây ← · Hồ ↑');
    sign(Lk, s4 + 30, 1, 'dir:Ngã ba Thác Mây|Thác Mây → · Tháp ngắm ↑');
    sign(F, 30, -1, 'dir:Đường Thác Mây|Gờ thác · Chân thác ↑'), sign(F, 42, -1, '30');
    sign(F, F.L - 40, 1, 'dir:Đường Thác Mây|Chân thác · Gờ thác · Hồ ↑');
    sign(T, s7 - 34, -1, 'dir:Ngã ba chân dốc|Thác Mây ← · Tháp ngắm ↑');
    sign(T, s7 + 34, 1, 'dir:Ngã ba chân dốc|Thác Mây → · Bến Mây ↑');
    sign(F, F.L - 30, -1, 'dir:Ngã ba chân dốc|Bến Mây · Tháp ngắm');
    sign(T, s8 - 30, -1, 'dir:Ngã ba lên đỉnh|Đỉnh Núi Mây ← · Chùa Vân Sơn ↑');
    sign(T, s8 + 30, 1, 'dir:Ngã ba lên đỉnh|Đỉnh Núi Mây → · Tháp ngắm ↑');
    sign(Sm, 24, -1, 'dir:Đường lên đỉnh|Bãi đỗ đỉnh · đi bộ 80 m');
  }

  /* ---------------- gộp lưới theo vùng ---------------- */
  const groups = {};
  const G = (reg) => (groups[reg] ||= new THREE.Group());
  for (const [reg, mats] of Object.entries(bins))
    for (const [key, bin] of Object.entries(mats)) {
      const g = bin.geo();
      if (!g) continue;
      const m = new THREE.Mesh(g, M[key]);
      m.receiveShadow = true;
      m.castShadow = !/paint/.test(key);
      m.name = 'road-' + reg + '-' + key;
      G(reg).add(m);
    }
  pierMeshes();
  function pierMeshes() {
    const byReg = {},
      pads = {};
    for (const q of piers) {
      const list = (byReg[q.reg + (q.temp ? 'T' : '')] ||= []);
      if (q.deckW) {
        // trụ thật: xà mũ bè rộng + gối cầu (piercap.js); z cục bộ = −l
        const pp = pierParts({ x: q.x, z: q.z, yaw: q.yaw, ySoffit: q.y, g: q.g - 1, deckW: q.deckW, oz: -(q.dl || 0), along: 2.4, bearings: q.bearings, type: q.type, col: q.col, colR: q.colR, twin: q.tw, depth: q.depth, tile: 3 });
        list.push(...pp.conc);
        (pads[q.reg] ||= []).push(...pp.pad);
        segs.push(...pp.segs);
        continue;
      }
      const H = q.y - q.g + 1;
      const cols = q.twin ? [-q.twin, q.twin] : [0];
      const c = Math.cos(q.yaw),
        s = Math.sin(q.yaw),
        // ngang tuyến (trái) theo yaw: hướng (cos yaw, -sin yaw) -> pháp tuyến trái (-sin.., -cos..)? dùng tx,tz
        tx = c,
        tz = -s,
        nx = tz,
        nz = -tx;
      const ox = q.x + nx * (q.l0 || 0),
        oz = q.z + nz * (q.l0 || 0);
      for (const o of cols) {
        const g = new THREE.CylinderGeometry(q.r * 0.92, q.r, H, 20, 1);
        g.translate(ox + nx * o, q.g - 1 + H / 2, oz + nz * o);
        list.push(g);
      }
      // xà mũ
      const cap = new THREE.BoxGeometry(2.0, 1.0, q.w);
      cap.rotateY(q.yaw);
      cap.translate(ox, q.y - 0.5, oz);
      list.push(cap);
    }
    for (const [k, list] of Object.entries(byReg)) {
      const reg = k.replace(/T$/, '');
      const g = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
      worldUV(g, 3);
      const m = new THREE.Mesh(g, k.endsWith('T') ? M.temp : M.concDark);
      m.castShadow = m.receiveShadow = true;
      m.name = 'road-piers-' + k;
      G(reg).add(m);
    }
    // gối cầu cao su (Rubber 004)
    const padMat = Object.keys(pads).length ? matte(pbrMat('rubber004', M.ts), { sat: 0.3, k: 0.55, rough: 0.9, env: 0.2 }) : null;
    for (const [reg, list] of Object.entries(pads)) {
      const m = new THREE.Mesh(mergeGeometries(list), padMat);
      m.castShadow = m.receiveShadow = true;
      m.name = 'road-bearings-' + reg;
      G(reg).add(m);
    }
  }
  function worldUV(g, sc) {
    const p = g.attributes.position,
      n = g.attributes.normal,
      uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)),
        az = Math.abs(n.getZ(i));
      uv[i * 2] = (ax > az ? p.getZ(i) : p.getX(i)) / sc;
      uv[i * 2 + 1] = p.getY(i) / sc;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }

  /* ---- vật nhỏ instanced: cột lan can / hộ lan, cọc tiêu, đèn, biển ---- */
  const detail = {};
  const D = (reg) => (detail[reg] ||= new THREE.Group());
  const m4 = new THREE.Matrix4(),
    q4 = new THREE.Quaternion(),
    v3 = new THREE.Vector3(),
    s3 = new THREE.Vector3(),
    e3 = new THREE.Euler();
  function inst(geo, mat, list, f, parent, shadow = true) {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((a, i) => {
      f(a, m4);
      m.setMatrixAt(i, m4);
    });
    m.castShadow = shadow;
    m.receiveShadow = true;
    m.computeBoundingSphere();
    parent.add(m);
    return m;
  }
  const byR = (arr) => arr.reduce((o, a) => ((o[a.reg] ||= []).push(a), o), {});
  // cột
  {
    const rod = new THREE.CylinderGeometry(0.022, 0.022, 1, 6).translate(0, 0.5, 0);
    const post = new THREE.BoxGeometry(0.1, 1, 0.15).translate(0, 0.5, 0);
    for (const [reg, list] of Object.entries(byR(posts))) {
      inst(rod, M.steelI, list.filter((p) => p.kind == 'rod'), (a, m) => m.compose(v3.set(a.x, a.y, a.z), q4.identity(), s3.set(1, a.h, 1)), D(reg), false);
      inst(post, M.steelI, list.filter((p) => p.kind == 'post'), (a, m) => m.compose(v3.set(a.x, a.y, a.z), q4.setFromEuler(e3.set(0, a.yaw, 0)), s3.set(1, a.h, 1)), D(reg), false);
    }
  }
  // cọc tiêu: thân trắng 1.0 m + mắt phản quang cam
  {
    const body = new THREE.CylinderGeometry(0.06, 0.07, 1.05, 8).translate(0, 0.52, 0);
    const eye = new THREE.BoxGeometry(0.05, 0.14, 0.13).translate(0, 0.85, 0);
    for (const [reg, list] of Object.entries(byR(delin))) {
      inst(body, M.plastic, list, (a, m) => m.compose(v3.set(a.x, a.y, a.z), q4.identity(), s3.set(1, 1, 1)), D(reg), false);
      inst(eye, M.refl, list, (a, m) => m.compose(v3.set(a.x, a.y, a.z), q4.setFromEuler(e3.set(0, a.yaw, 0)), s3.set(1, 1, 1)), D(reg), false);
    }
  }
  // đèn
  const glows = [],
    pools = [];
  {
    const base = new THREE.CylinderGeometry(0.22, 0.26, 0.5, 10).translate(0, 0.25, 0);
    const shaft = new THREE.CylinderGeometry(0.07, 0.11, 9, 10).translate(0, 4.5, 0);
    const arm = new THREE.CylinderGeometry(0.045, 0.045, 1.9, 6).rotateZ(Math.PI / 2 - 0.12).translate(0.9, 9.05, 0);
    const head = new THREE.BoxGeometry(0.75, 0.16, 0.32).translate(1.85, 9.2, 0);
    const lens = new THREE.BoxGeometry(0.62, 0.03, 0.24).translate(1.85, 9.11, 0);
    const poleG = mergeGeometries([base, shaft, arm, head].map((g) => g.toNonIndexed()));
    const pt = makePoolTex();
    const poolM = new THREE.MeshBasicMaterial({ map: pt, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffd9a0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const poolG = new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2);
    for (const [reg, list] of Object.entries(byR(lamps))) {
      const f = (a, m) => m.compose(v3.set(a.x, a.y, a.z), q4.setFromEuler(e3.set(0, Math.atan2(-a.dz, a.dx), 0)), s3.set(1, 1, 1));
      inst(poleG, M.pole, list, f, D(reg));
      glows.push(inst(lens, M.glow, list, f, D(reg), false));
      pools.push(inst(poolG, poolM, list, (a, m) => m.compose(v3.set(a.x + a.dx * 1.85, a.road + 0.03, a.z + a.dz * 1.85), q4.identity(), s3.set(1, 1, 1)), D(reg), false));
    }
    var poolMat = poolM;
  }
  // biển báo
  {
    const atlas = makeSignAtlas(signs);
    const postG = new THREE.CylinderGeometry(0.04, 0.04, 1, 8).translate(0, 0.5, 0);
    const faceM = new THREE.MeshStandardMaterial({ map: atlas.tex, roughness: 0.55, metalness: 0.1, normalMap: pbr('painted_metal004', M.ts).normalMap, envMapIntensity: 0.6 });
    for (const [reg, list] of Object.entries(byR(signs))) {
      inst(postG, M.pole, list, (a, m) => m.compose(v3.set(a.x, a.y, a.z), q4.identity(), s3.set(1, a.ph, 1)), D(reg));
      // mặt biển: hộp mỏng, UV mặt trước lấy ô trong atlas
      const panels = list.map((a) => {
        const g = new THREE.BoxGeometry(a.pw, a.phh, 0.04);
        const uv = g.attributes.uv,
          n = g.attributes.normal;
        for (let i = 0; i < uv.count; i++) {
          const front = n.getZ(i) > 0.5;
          const u = uv.getX(i),
            v = uv.getY(i);
          uv.setXY(i, front ? a.u0 + u * (a.u1 - a.u0) : a.bu, front ? a.v0 + v * (a.v1 - a.v0) : a.bv);
        }
        g.rotateY(a.yaw);
        g.translate(a.x, a.y + a.ph + a.phh / 2 - 0.05, a.z);
        return g.toNonIndexed();
      });
      const m = new THREE.Mesh(mergeGeometries(panels), faceM);
      m.castShadow = true;
      D(reg).add(m);
    }
  }

  /* ---------------- vào cảnh + vùng ---------------- */
  const root = new THREE.Group();
  root.name = 'roads';
  const regs = {};
  for (const reg of new Set([...Object.keys(groups), ...Object.keys(detail)])) {
    const R = REG[reg];
    const og = groups[reg] || new THREE.Group(),
      dg = detail[reg] || new THREE.Group();
    root.add(og, dg);
    regs[reg] = registerRegion({ name: reg, center: R.center, radius: R.radius, top: R.top, bottom: R.bottom, objects: [og, dg], detail: [dg], near: 450 });
  }
  scene.add(root);

  /* ---------------- va chạm ---------------- */
  const zone = {
    drive: true, // xe chạy được (car.js bỏ qua khi kiểm tra vùng cấm)
    floor(x, z, f) {
      const y = surfaceY(x, z);
      // cầu / cầu cạn (không có gì đè lên): nhận cả dò từ trên cao; mặt đất: nhận dò từ trời (car.js settle dò từ y=50)
      return y != null && f > y - 1.3 && (f < y + 2.5 || surfaceY.br || f > y + 40) ? y : null;
    },
    ceil: () => 1e9,
    surf(x, z, g) {
      const y = surfaceY(x, z);
      return y != null && Math.abs(g - y) < 0.05 ? (surfaceY.grass ? 'grass' : 'stone') : null;
    },
  };
  function surfaceY(x, z) {
    surfaceY.grass = false;
    surfaceY.br = false;
    const pads = padsNear(x, z);
    if (pads)
      for (const p of pads) {
        if (padDist(p, x, z) > 0) continue;
        if (p.island && Math.hypot(x - p.x, z - p.z) < p.island) {
          surfaceY.grass = true;
          return p.y + 0.24;
        }
        return p.y + 0.02;
      }
    const q = roadQ(x, z);
    if (!q) return null;
    const X = xsOf(q.w, q.k);
    const l = q.l;
    surfaceY.br = q.k == 'v' || q.k == 'b' || q.k == 'd';
    if (l > X.pl + X.wl + 0.02 || -l > X.pr + X.wr + 0.02) return null;
    if ((X.wl && l > X.pl) || (X.wr && -l > X.pr)) return q.y + KERB;
    return q.y;
  }
  walker.addStatic({ segs, zones: [zone], circles: islands.map((c) => ({ x: c.x, z: c.z, r: c.r, y: c.y })) });


  /* đêm: đèn LED + vũng sáng */
  function setNight(k) {
    M.glow.emissiveIntensity = 2.6 * k;
    M.glow.color.setRGB(0.16 + 0.5 * k, 0.16 + 0.47 * k, 0.15 + 0.38 * k);
    poolMat.opacity = 0.32 * k;
    for (const p of pools) if (p) p.visible = k > 0.02;
    M.refl.emissiveIntensity = 0.15 + 0.6 * k;
  }
  setNight(0);
  return { group: root, regions: regs, setNight, segs, zone, stats: { segs: segs.length, lamps: lamps.length, signs: signs.length, piers: piers.length } };
}

function pAt(w, s, l, dy) {
  const p = wayAt(w, s),
    q = at(p, l, dy);
  return { x: q[0], y: q[1], z: q[2], yaw: Math.atan2(-p.tz, p.tx) };
}
function hnDist(p) {
  let b = 1e9;
  for (const q of HN.pts) b = Math.min(b, Math.hypot(p.x - q.x, p.z - q.z));
  return b;
}

// chừa trống cây / cỏ / hoa trên mặt đường + lề + mái taluy gần (đăng ký lúc nạp module, trước khi rải cây)
CLEAR_FNS.push(roadClear);

/* ---------------- texture vẽ bằng canvas ---------------- */
function makePoolTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'),
    gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** atlas mặt biển báo: '40' / '20' tốc độ tối đa (tròn viền đỏ), 'P' bãi đỗ, 'walk' người đi bộ qua đường, 'dir:a|b' chỉ đường (xanh),
 *  còn lại: biển tên cầu (xanh lá). Gán u0..v1, kích thước, chiều cao cột vào từng phần tử. */
function makeSignAtlas(list) {
  const faces = [...new Set(list.map((s) => s.face))];
  const CW = 512,
    CH = 256,
    cols = 4,
    rows = Math.ceil((faces.length + 1) / cols);
  const c = document.createElement('canvas');
  c.width = CW * cols;
  c.height = CH * rows;
  const g = c.getContext('2d');
  g.fillStyle = '#8a8f94';
  g.fillRect(0, 0, c.width, c.height);
  const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
  const info = {};
  faces.forEach((f, i) => {
    const x0 = (i % cols) * CW,
      y0 = Math.floor(i / cols) * CH;
    g.save();
    g.translate(x0, y0);
    let w = 0.75,
      h = 0.75,
      ph = 2.1;
    if (/^d+$/.test(f)) {
      g.fillStyle = '#f4f2ec';
      g.fillRect(0, 0, CW, CH);
      // biển tròn: vẽ ở giữa ô vuông 256
      g.translate(128, 0);
      g.fillStyle = '#c8202a';
      g.beginPath();
      g.arc(128, 128, 124, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f7f5ef';
      g.beginPath();
      g.arc(128, 128, 96, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#16181c';
      g.font = `800 120px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(f, 128, 136);
      info[f] = { w, h, ph, u: [0.25, 0.75] };
    } else if (f == 'P' || f == 'walk') {
      g.translate(128, 0);
      g.fillStyle = '#1f5fb4';
      g.fillRect(4, 4, 248, 248);
      g.strokeStyle = '#f2f2f2';
      g.lineWidth = 8;
      g.strokeRect(14, 14, 228, 228);
      g.fillStyle = '#f7f7f7';
      if (f == 'P') {
        g.font = `800 190px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('P', 128, 140);
      } else {
        g.beginPath();
        g.moveTo(128, 30);
        g.lineTo(226, 210);
        g.lineTo(30, 210);
        g.closePath();
        g.fill();
        g.fillStyle = '#16181c';
        g.beginPath();
        g.arc(132, 92, 12, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 12;
        g.strokeStyle = '#16181c';
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(128, 108);
        g.lineTo(120, 150);
        g.lineTo(100, 190);
        g.moveTo(120, 150);
        g.lineTo(146, 190);
        g.moveTo(104, 128);
        g.lineTo(150, 124);
        g.stroke();
        g.fillStyle = '#f2f2f2';
        for (let k = 0; k < 4; k++) g.fillRect(54 + k * 40, 196, 26, 10);
      }
      info[f] = { w: 0.7, h: 0.7, ph: 2.1, u: [0.25, 0.75] };
    } else {
      const dir = f.startsWith('dir:');
      const [t1, t2] = (dir ? f.slice(4) : f).split('|');
      g.fillStyle = dir ? '#1d5fae' : '#1f7a4a';
      g.fillRect(0, 0, CW, CH);
      g.strokeStyle = '#f4f4f4';
      g.lineWidth = 10;
      g.strokeRect(14, 14, CW - 28, CH - 28);
      g.fillStyle = '#ffffff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${t1.length > 16 ? 52 : 64}px ${FONT}`;
      g.fillText(t1, CW / 2, t2 ? 92 : CH / 2 + 4);
      if (t2) {
        g.font = `600 ${t2.length > 22 ? 36 : 44}px ${FONT}`;
        g.fillText(t2, CW / 2, 170);
      }
      info[f] = { w: dir ? 2.4 : 2.0, h: dir ? 1.2 : 1.0, ph: dir ? 2.3 : 2.0, u: [0, 1] };
    }
    g.restore();
    info[f].x0 = x0;
    info[f].y0 = y0;
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  // ô xám mặt sau (ô cuối)
  const bi = faces.length,
    bx = ((bi % cols) * CW + CW / 2) / c.width,
    by = 1 - (Math.floor(bi / cols) * CH + CH / 2) / c.height;
  for (const s of list) {
    const I = info[s.face];
    s.pw = I.w;
    s.phh = I.h;
    s.ph = I.ph;
    s.u0 = (I.x0 + I.u[0] * CW) / c.width;
    s.u1 = (I.x0 + I.u[1] * CW) / c.width;
    s.v1 = 1 - I.y0 / c.height;
    s.v0 = 1 - (I.y0 + CH) / c.height;
    s.bu = bx;
    s.bv = by;
  }
  return { tex };
}

/* ---------------- bản đồ: nét đường + mốc ---------------- */
for (const w of WAYS) {
  // tách theo cầu / nền để tô màu khác
  let cur = null;
  w.P.forEach((p, i) => {
    const br = !!ELEV[p.k];
    if (!cur || cur.br != br) {
      if (cur) cur.pts.push({ x: p.x, z: p.z });
      cur = { br, pts: [] };
      EXTRA_LINES.push({ pts: cur.pts, w: w.branch ? 6 : 9, col: br ? '#c9c4b8' : '#4b4e54', edge: br ? 'rgba(40,36,30,.85)' : 'rgba(250,246,236,.85)', min: 2.2, name: w.name, br });
    }
    if (i % 3 == 0 || i == w.P.length - 1) cur.pts.push({ x: p.x, z: p.z });
  });
  void kindAt;
}
EXTRA_MARKS.push(
  { x: (WAY.hnBr.P[0].x + WAY.hnBr.P[WAY.hnBr.P.length - 1].x) / 2, z: (WAY.hnBr.P[0].z + WAY.hnBr.P[WAY.hnBr.P.length - 1].z) / 2, ic: 'building-bridge', name: 'Cầu Hòn Ngọc (ô tô)' },
  ...PARKS.map((p) => ({ x: p.x, z: p.z, ic: 'parking', name: p.name, small: true })),
  ...PADS.filter((p) => p.name).map((p) => ({ x: p.x, z: p.z, ic: p.bays ? 'parking' : 'road', name: p.name, small: true })),
  { ...(() => wayAt(WAY.mtnTower, 700))(), ic: 'road', name: 'Đường Tháp ngắm – Chùa Vân Sơn' },
  { ...(() => wayAt(WAY.ring, 1300))(), ic: 'road', name: 'Đường vòng Núi Mây' },
  { ...(() => wayAt(WAY.west, 300))(), ic: 'road', name: 'Đường Hòn Tây' },
);
