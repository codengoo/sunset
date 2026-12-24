/* Tàu hỏa Hòn Tây – Bản Mây – Hoàng Hôn (docs/transport-plan.md mục 7, worker ray + ga):
 *  - kết cấu tầng trên toàn tuyến 2 982 m + nhánh hàng + đường đón gửi Bản Mây: đá ba lát (Gravel Stones), tà vẹt bê tông
 *    (Concrete Floor Worn 001, instanced), ray thép (thân Rusty Metal 02, mặt lăn Metal 032 bóng);
 *  - cầu cạn ray riêng (dầm hộp bê tông Concrete Wall 008, trụ Concrete Layers 02, lan can bê tông + tay vịn thép),
 *    nền đào / đắp sườn bắc Núi Mây (sửa địa hình qua railGroundMtn), kè đá ven biển đảo chính (Large Sandstone Blocks 01);
 *  - dải hoa dày nhiều màu hai bên ray (model Flowers CC0), loài + độ dày đổi theo mùa (ngày đang xem);
 *  - Cầu Tây + Cầu Mây (railbridge.js), 3 ga (stations.js), đoàn tàu (train.js);
 *  - va chạm: mặt đi trên dầm / nền / kè (zones), lan can mép cầu + kè (segs); vùng regions.js theo PLAN_REGIONS. */
import * as THREE from 'three';
import { PLAN_REGIONS } from './routes-plan.js';
import { YARD, CW, CM, GAUGE, LOOP, PIERS, PIERS_SPUR, SPUR_SEC, STN, S_MAIN, TRK, Y, cmEdges, cmLocal, cmY, cwEdges, cwLocal, secAt } from './railsite.js';
import { Bin, boxG, mat, setGlow, sweep, tileOf } from './railgeo.js';
import { pierParts } from './piercap.js';
import { hAt } from './terrain.js';
import { registerRegion } from './regions.js';
import { loadParts } from './props.js';
import { windy } from './util.js';
import { S as APP } from '../state.js';
import { addRailBridges } from './railbridge.js';
import { addStations } from './stations.js';
import { addTrains } from './train.js';
import { CLEAR_FNS } from './route.js';
import { EXTRA_LINES, EXTRA_MARKS } from './mapextra.js';
import { railClear } from './railsite.js';
import { roadSurf } from './roadkeep.js';
import { padDist, padsNear, roadQ, xsOf } from './roadnet.js';
import { pathDist } from './route.js';

// chừa cây trong hành lang tuyến; mốc ga + nét ray trên bản đồ
CLEAR_FNS.push(railClear);
for (const st of STN) {
  const p = TRK.main.at(st.mid);
  EXTRA_MARKS.push({ x: p.x, z: p.z, ic: 'train', name: st.name });
}
{
  const pts = (T, a = 0, b = T.L, step = 8) => {
    const o = [];
    for (let s = a; s < b; s += step) o.push({ x: T.at(s).x, z: T.at(s).z });
    const e = T.at(b);
    o.push({ x: e.x, z: e.z });
    return o;
  };
  EXTRA_LINES.push({ pts: pts(TRK.main), w: 5, col: '#4a4038', edge: 'rgba(240,230,210,.9)', dash: [7, 5], name: 'Đường sắt', min: 2 });
  EXTRA_LINES.push({ pts: pts(TRK.spur, SPUR_SEC.sLeave), w: 4, col: '#4a4038', edge: 'rgba(240,230,210,.8)', dash: [5, 5], name: 'Nhánh ray hàng', min: 1.5 });
  EXTRA_LINES.push({ pts: pts(TRK.yard, 0, TRK.yard.L, 4), w: 4, col: '#4a4038', edge: 'rgba(240,230,210,.8)', dash: [5, 5], name: 'Đường dạt ga hàng', min: 1.5 });
}

const { main, spur, loop, yard } = TRK;
// đường dạt ga hàng: s trên TRK.yard nơi tim cách tim nhánh ≥ 4.4 m
const yardSplit = (() => {
  for (let s = 0; s < yard.L; s += 0.5) {
    const p = yard.at(s, {}),
      q = spur.near(p.x, p.z);
    if (!q || q.ad > 4.4) return s;
  }
  return 0;
})();
const H = GAUGE / 2 + 0.036; // tim ray (giữa nấm ray) cách tim đường
/** đáy (mặt đất / đáy biển) dưới (x,z) */
const groundAt = (x, z) => hAt(x, z);

/* ---------------- mặt cắt ---------------- */
// ba lát trên nền đất (mặt tà vẹt -0.172; đá lấp gần ngang mặt tà vẹt)
const P_BALLAST_G = [
  [3.1, -0.66],
  [1.75, -0.27],
  [-1.75, -0.27],
  [-3.1, -0.66],
];
// ba lát trong máng dầm (giữa hai gờ)
const P_BALLAST_D = [
  [2.3, -0.42],
  [1.8, -0.27],
  [-1.8, -0.27],
  [-2.3, -0.42],
];
// tấm bê tông ray chìm (bãi ray nhà máy): mặt ở TOR − 0.08
const P_PANEL = [
  [1.5, -0.4],
  [1.5, -0.08],
  [-1.5, -0.08],
  [-1.5, -0.4],
];
// dầm hộp cầu cạn ray riêng (CCW, d sang phải là âm… quy ước trong sweep: pháp tuyến = xoay cạnh -90°)
const P_DECK = [
  [-1.3, -2.9],
  [1.3, -2.9],
  [1.65, -1.6],
  [2.6, -1.25],
  [3.05, -1.0],
  [3.05, 0.35],
  [2.75, 0.35],
  [2.75, -0.75],
  [-2.75, -0.75],
  [-2.75, 0.35],
  [-3.05, 0.35],
  [-3.05, -1.0],
  [-2.6, -1.25],
  [-1.65, -1.6],
];
// ray: thân + đế (UIC60 giản lược), nấm ray riêng (bóng)
const railWeb = (c) => [
  [c - 0.075, -0.172],
  [c + 0.075, -0.172],
  [c + 0.075, -0.16],
  [c + 0.012, -0.14],
  [c + 0.009, -0.05],
  [c + 0.036, -0.038],
  [c - 0.036, -0.038],
  [c - 0.009, -0.05],
  [c - 0.012, -0.14],
  [c - 0.075, -0.16],
];
const railHead = (c) => [
  [c + 0.036, -0.038],
  [c + 0.036, -0.008],
  [c + 0.026, 0],
  [c - 0.026, 0],
  [c - 0.036, -0.008],
  [c - 0.036, -0.038],
];
// kè ven biển đảo chính: thân kè (bắc = +d là phía biển), mặt kè TOR-0.6
const P_KE = [
  [-15.5, -6.5],
  [5.6, -10.5],
  [3.6, -0.75],
  [3.6, -0.15],
  [3.25, -0.15],
  [3.25, -0.6],
  [-8.2, -0.6],
  [-15.5, -6.5],
];
/** Bỏ phần đoạn va chạm (mép dầm / lan can ray) nằm trên mặt nhựa + lề bộ hành của đường ô tô đã dựng hoặc trong nút / bãi đỗ
 *  ở cùng cao độ (vd. mép làn ô tô Cầu Mây chạy vào ngã ba đầu cầu): lan can thật phía ô tô do roads.js dựng. */
function offRoad(list) {
  const out = [];
  for (const g of list) {
    const L = Math.hypot(g.bx - g.ax, g.bz - g.az),
      n = Math.max(1, Math.ceil(L / 0.5)),
      ff = (g.bot != null ? g.bot : -1e9) + 1.2;
    const on = (t) => {
      const x = g.ax + (g.bx - g.ax) * t,
        z = g.az + (g.bz - g.az) * t;
      const q = roadQ(x, z);
      if (q && q.y > ff - 1.6 && (g.top == null || q.y < g.top - 0.6)) {
        const X = xsOf(q.w, q.k);
        if (q.d < (q.l > 0 ? X.pl + X.wl : X.pr + X.wr) - 0.1) return true;
      }
      const a = padsNear(x, z);
      if (a) for (const p of a) if (padDist(p, x, z) < -0.3 && p.y > ff - 1.6 && (g.top == null || p.y < g.top - 0.6)) return true;
      return false;
    };
    let t0 = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        bad = on(t);
      if (!bad && t0 == null) t0 = t;
      if ((bad || i == n) && t0 != null) {
        const t1 = bad ? Math.max(t0, t - 0.5 / n) : t;
        if (t1 - t0 > 0.05 / L) out.push(t0 == 0 && t1 == 1 ? g : { ...g, ax: g.ax + (g.bx - g.ax) * t0, az: g.az + (g.bz - g.az) * t0, bx: g.ax + (g.bx - g.ax) * t1, bz: g.az + (g.bz - g.az) * t1 });
        t0 = null;
      }
    }
  }
  return out;
}
/* Kè phía đất liền chỗ đường ô tô (thấp hơn mặt kè) chạy sát: mái 1:1.2 trồi lên mặt đường (đường bắc Đảo Hoàng Hôn trước ga)
 * -> thay bằng tường chắn đứng, mặt kè dừng cách mép công trình đường (bó vỉa / hộ lan) 0.5 m, chân tường dưới mặt đường 1 m.
 * keAt(s) -> { c: bề rộng mặt kè phía đất liền (≤ 8.2), k: 0 mái / 1 tường, yb: chân tường (tương đối mặt ray) } */
const KE_W = 8.2;
let KE_G = null;
function keAt(s) {
  const main = TRK.main,
    s0 = S_MAIN.cmEnd - 6,
    s1 = main.L + 6;
  if (!KE_G) {
    const n = Math.ceil(s1 - s0) + 1,
      raw = [],
      p = {};
    for (let i = 0; i < n; i++) {
      main.at(s0 + i, p);
      let hit = null;
      for (let d = -3.0; d >= -16; d -= 0.1) {
        const x = p.x + p.tz * d,
          z = p.z - p.tx * d;
        if (!roadSurf(x, z, p.y - 0.6, 0.5)) continue;
        const q = roadQ(x, z);
        const ry = q && q.d < 8 ? q.y : p.y;
        if (ry > p.y - 0.6 + 0.05) continue; // mặt đường cao hơn mặt kè: kè nằm dưới đường
        hit = { c: Math.max(3.4, Math.min(KE_W, -d)), yb: ry - p.y - 1 };
        break;
      }
      raw.push(hit);
    }
    KE_G = raw.map((_, i) => {
      let c = KE_W,
        yb = 0,
        w = 0;
      for (let j = Math.max(0, i - 6); j <= Math.min(n - 1, i + 6); j++) {
        const h = raw[j];
        if (!h) continue;
        if (Math.abs(j - i) <= 3) c = Math.min(c, h.c);
        yb = Math.min(yb, h.yb);
        w = Math.max(w, 1 - Math.max(0, Math.abs(j - i) - 3) / 4);
      }
      return { c, k: w, yb: Math.min(-1.2, yb) };
    });
  }
  const i = Math.max(0, Math.min(KE_G.length - 1, Math.round(s - s0)));
  return KE_G[i];
}
const keProf = (s) => {
  const { c, k, yb } = keAt(s);
  return [...P_KE.slice(0, 6), [-c, -0.6], [-15.5 + (15.5 - c - 0.12) * k, -6.5 + (yb + 6.5) * k]];
};
// lan can thép (tay vịn) trên gờ bê tông
const P_HANDRAIL = (d, y0) => [
  [d - 0.03, y0],
  [d + 0.03, y0],
  [d + 0.03, y0 + 0.05],
  [d - 0.03, y0 + 0.05],
];

/* ---------------- dựng ---------------- */
export function addRail(scene, { walker, quality = () => 'mid', hud = document.body } = {}) {
  const root = new THREE.Group();
  root.name = 'rail';
  scene.add(root);
  const REG = {}; // tên vùng -> { objects, detail }
  const R = (name) => REG[name] || (REG[name] = { obj: new THREE.Group(), det: new THREE.Group(), bin: new Bin(), dbin: new Bin(), sleepers: [] });
  const segs = [];
  /** tên vùng của một điểm trên tuyến chính */
  const regMain = (s) => (s < S_MAIN.groundMtn[0] ? 'railWest' : s < S_MAIN.groundMtn[1] ? 'railMtnN' : s < S_MAIN.cmStart ? 'railNE' : s < S_MAIN.cmEnd ? 'railBridgeM' : 'railMain');

  /* ---- tầng trên: ba lát + ray + tà vẹt ---- */
  function superstructure(T, s0, s1, reg, onDeck, sBal = s0) {
    const r = R(reg),
      embed = onDeck == 'embed';
    // ray chìm (bãi nhà máy): tấm bê tông thay ba lát + tà vẹt
    if (embed) r.bin.add('deck', sweep(T, sBal, s1, P_PANEL, { tile: tileOf('deck'), step: 3, closed: true }));
    else r.bin.add('ballast', sweep(T, sBal, s1, onDeck ? P_BALLAST_D : P_BALLAST_G, { tile: tileOf('ballast'), step: 6 }));
    for (const c of [H, -H]) {
      r.dbin.add('railSide', sweep(T, s0, s1, railWeb(c), { tile: tileOf('railSide'), step: 6, closed: true }));
      r.dbin.add('railHead', sweep(T, s0, s1, railHead(c), { tile: tileOf('railHead'), step: 6 }));
    }
    // tà vẹt mỗi 0.62 m
    const p = {};
    for (let s = s0 + 0.31; s < s1 && !embed; s += 0.62) {
      T.at(s, p);
      r.sleepers.push([p.x, p.y + Y.sleeper - 0.1, p.z, Math.atan2(-p.tz, p.tx)]);
    }
  }
  // tuyến chính: theo đoạn
  const mainCuts = [0, S_MAIN.groundMtn[0], S_MAIN.groundMtn[1], S_MAIN.cmStart, S_MAIN.cmEnd, main.L];
  for (let i = 1; i < mainCuts.length; i++) {
    const a = mainCuts[i - 1],
      b = mainCuts[i],
      reg = regMain((a + b) / 2);
    // trên dầm: cầu cạn, cầu Tây, cầu Mây; trên đất: nền Hòn Tây (đầu cụt), sườn Núi Mây, kè
    const pieces = [];
    let k = a;
    while (k < b - 0.01) {
      const sec = secAt(k + 0.01),
        onDeck = sec == 'via' || sec == 'cw' || sec == 'cm';
      let e = k + 1;
      while (e < b && (secAt(e) == 'via' || secAt(e) == 'cw' || secAt(e) == 'cm') == onDeck) e += 1;
      e = Math.min(b, e);
      pieces.push([k, e, onDeck]);
      k = e;
    }
    for (const [x0, x1, od] of pieces) superstructure(main, x0, x1, reg, od);
  }
  // nhánh hàng (đoạn trên mặt cầu Tây thuộc vùng railWest)
  superstructure(spur, 0, SPUR_SEC.sLeave, 'railWest', true);
  superstructure(spur, SPUR_SEC.sLeave, SPUR_SEC.ground[0], 'railSpur', true);
  superstructure(spur, SPUR_SEC.ground[0], SPUR_SEC.ground[1], 'railSpur', false);
  superstructure(spur, SPUR_SEC.ground[1], YARD.sIn, 'railSpur', true);
  // bãi ray nhà máy (nền bê tông +7): ray chìm; đường dạt ga hàng (tấm bê tông chỉ từ chỗ tách hẳn khỏi nhánh)
  superstructure(spur, YARD.sIn, spur.L, 'railSpur', 'embed');
  superstructure(yard, 0, yard.L, 'railSpur', 'embed', yardSplit);
  // đường đón gửi Ga Bản Mây
  superstructure(loop, 0, loop.L, 'railMtnN', false);

  /* ---- cầu cạn ray riêng ---- */
  const pier = (T, s, reg) => {
    const p = T.at(s, {}),
      yaw = Math.atan2(-p.tz, p.tx);
    let g = 1e9;
    for (const [dx, dz] of [
      [0, 0],
      [1.5, 1.5],
      [-1.5, -1.5],
      [1.5, -1.5],
      [-1.5, 1.5],
    ])
      g = Math.min(g, groundAt(p.x + dx, p.z + dz));
    const bot = Math.min(g, -0.5) - 2;
    const r = R(reg);
    // trụ chữ T: xà mũ chìa đỡ hết bề rộng dầm (6.1 + 0.3 m mỗi bên), gối cầu dưới hai sườn dầm, thân bo góc + bệ
    const pp = pierParts({ x: p.x, z: p.z, yaw, ySoffit: p.y - 2.9, g: bot, deckW: 6.1, along: 2.8, bearings: [-1.0, 1.0], type: 'T', col: [2.0, 3.0], colR: 0.35, depth: 1.8, tile: tileOf('pier') });
    for (const q of pp.conc) r.bin.add('pier', q);
    for (const q of pp.pad) r.bin.add('bearing', q);
    segs.push(...pp.segs);
    // bệ: vùi dưới điểm đất thấp nhất trong mặt bằng bệ (sườn dốc không lòi khối bệ lơ lửng)
    let gf = g;
    for (const a of [-2.2, 0, 2.2]) for (const c of [-2.9, 0, 2.9]) gf = Math.min(gf, groundAt(p.x + p.tx * a + p.tz * c, p.z + p.tz * a - p.tx * c));
    r.bin.add('pier', boxG(p.x, Math.max(bot, gf - 1.35) + 0.6, p.z, 4.4, 1.2, 5.8, yaw, tileOf('pier')));
  };
  function viaduct(T, s0, s1, reg, piers) {
    const r = R(reg);
    r.bin.add('deck', sweep(T, s0, s1, P_DECK, { tile: tileOf('deck'), step: 6, closed: true, cap0: true, cap1: true }));
    for (const sd of [1, -1]) r.dbin.add('handrail', sweep(T, s0, s1, P_HANDRAIL(sd * 2.9, 0.92), { tile: 1, step: 6, closed: true }));
    for (const s of piers) pier(T, s, reg);
    // cột lan can thép mỗi 2.5 m
    const p = {};
    for (let s = s0 + 1.25; s < s1; s += 2.5) {
      T.at(s, p);
      for (const sd of [1, -1]) r.dbin.add('handrail', boxG(p.x + p.tz * sd * 2.9, p.y + 0.63, p.z - p.tx * sd * 2.9, 0.05, 0.58, 0.05, 0, 1));
    }
    edgeSegs(T, s0, s1, [2.95, -2.95], -0.2);
  }
  /** lan can mép (va chạm): các đoạn thẳng ~8 m dọc tuyến ở các độ lệch ds */
  function edgeSegs(T, s0, s1, ds, dy) {
    const n = Math.max(1, Math.ceil((s1 - s0) / 8)),
      a = {},
      b = {};
    for (let i = 0; i < n; i++) {
      T.at(s0 + ((s1 - s0) * i) / n, a);
      T.at(s0 + ((s1 - s0) * (i + 1)) / n, b);
      for (const d of ds) {
        const y0 = Math.min(a.y, b.y) + dy,
          y1 = Math.max(a.y, b.y) + dy;
        segs.push({ ax: a.x + a.tz * d, az: a.z - a.tx * d, bx: b.x + b.tz * d, bz: b.z - b.tx * d, r: 0.15, bot: y0 - 1.2, top: y1 + 1.05 });
      }
    }
  }
  viaduct(main, PIERS.west[0], S_MAIN.csStart, 'railWest', PIERS.west.slice(1, -1).concat([PIERS.west[PIERS.west.length - 1]]));
  viaduct(main, S_MAIN.csEnd, S_MAIN.groundMtn[0], 'railWest', PIERS.mtnW.slice(0, -1));
  viaduct(main, S_MAIN.groundMtn[1], S_MAIN.cmStart, 'railNE', PIERS.ne.slice(1));
  // nhánh hàng: trên biển + ven bờ nam Hòn Tây (phần nền đất chờ nền đắp Hòn Tây)
  {
    const pl = PIERS_SPUR.filter((s) => s < SPUR_SEC.ground[0] - 2 || s > SPUR_SEC.ground[1] + 2);
    viaduct(spur, SPUR_SEC.sLeave, SPUR_SEC.ground[0], 'railSpur', pl.filter((s) => s < SPUR_SEC.ground[0]));
    viaduct(spur, SPUR_SEC.ground[1], YARD.sIn, 'railSpur', pl.filter((s) => s > SPUR_SEC.ground[1] && s < YARD.sIn - 3));
    // nền đắp đoạn trên bờ
    R('railSpur').bin.add(
      'soil',
      sweep(
        spur,
        SPUR_SEC.ground[0],
        SPUR_SEC.ground[1],
        [
          [-9, -5.5],
          [-3.1, -0.66],
          [3.1, -0.66],
          [9, -5.5],
        ],
        { tile: tileOf('soil') },
      ),
    );
  }
  // mố đầu nền đất Núi Mây (tường chắn + cánh)
  for (const s of [S_MAIN.groundMtn[0], S_MAIN.groundMtn[1]]) {
    const p = main.at(s, {}),
      yaw = Math.atan2(-p.tz, p.tx);
    R('railMtnN').bin.add('pier', boxG(p.x, p.y - 4, p.z, 2.2, 7.4, 8.6, yaw, tileOf('pier')));
  }

  /* ---- kè đảo chính ---- */
  {
    const s0 = S_MAIN.cmEnd - 2,
      s1 = main.L,
      r = R('railMain');
    r.bin.add('ke', sweep(main, s0, s1 + 3, keProf, { tile: tileOf('ke'), step: 2, cap0: true, cap1: true, closed: true }));
    // lề đất trồng hoa phía đất liền (mặt kè)
    r.bin.add(
      'soil',
      sweep(
        main,
        s0,
        s1 + 3,
        (s) => [
          [-keAt(s).c, -0.58],
          [-3.0, -0.58],
        ],
        { tile: tileOf('soil'), step: 2 },
      ),
    );
    r.dbin.add('handrail', sweep(main, s0, s1 + 3, P_HANDRAIL(3.42, 0.95), { tile: 1, closed: true }));
    const p = {};
    for (let s = s0 + 1; s < s1 + 3; s += 2.5) {
      main.at(s, p);
      r.dbin.add('handrail', boxG(p.x + p.tz * 3.42, p.y + 0.4, p.z - p.tx * 3.42, 0.05, 1.1, 0.05, 0, 1));
    }
    edgeSegs(main, s0, s1 + 3, [3.45], -0.6);
    // đầu kè phía đông (bịt)
    const e = main.at(s1 + 3, {});
    segs.push({ ax: e.x + e.tz * 3.5, az: e.z - e.tx * 3.5, bx: e.x - e.tz * 8, bz: e.z + e.tx * 8, r: 0.2, bot: e.y - 2, top: e.y + 1 });
  }

  /* ---- cầu Tây, cầu Mây, ga, tàu ---- */
  const bridges = addRailBridges({ R, segs });
  const stations = addStations({ R, segs, hud });

  /* ---- gộp hình theo vùng ---- */
  const sleeperGeo = (() => {
    // tà vẹt bê tông dự ứng lực: dài 2.6, rộng đáy 0.3 -> mặt 0.22, cao 0.2 ở đế ray, 0.17 giữa
    const g = new THREE.BoxGeometry(2.6, 0.2, 0.26, 6, 1, 1),
      p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      if (y > 0) {
        p.setZ(i, z * 0.82);
        if (Math.abs(x) < 0.5) p.setY(i, y - 0.03);
      }
      uv.setXY(i, (x + 1.3) / 1.4, (z + y) / 1.4);
    }
    g.computeVertexNormals();
    return g;
  })();
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _p = new THREE.Vector3(),
    _s = new THREE.Vector3(1, 1, 1),
    _up = new THREE.Vector3(0, 1, 0);
  for (const name in REG) {
    const r = REG[name];
    r.bin.build(r.obj);
    r.dbin.build(r.det, { cast: false });
    if (r.sleepers.length) {
      const im = new THREE.InstancedMesh(sleeperGeo, mat('sleeper'), r.sleepers.length);
      r.sleepers.forEach(([x, y, z, a], i) => {
        // hộp dài theo trục x -> xoay vuông góc với tim tuyến
        _q.setFromAxisAngle(_up, a + Math.PI / 2);
        _m.compose(_p.set(x, y, z), _q, _s);
        im.setMatrixAt(i, _m);
      });
      im.computeBoundingSphere();
      im.receiveShadow = true;
      im.castShadow = false;
      im.name = 'rail:sleepers';
      r.det.add(im);
    }
    root.add(r.obj, r.det);
  }

  /* ---- hoa hai bên ray (theo mùa) ---- */
  const flowers = addTrackFlowers(R, root, stations);

  /* ---- va chạm: mặt đi ---- */
  const zone = {
    floor(x, z, f) {
      if (x < -3010 || x > 190 || z < -300 || z > 640) return null;
      let y = null;
      const take = (v) => {
        if (v != null && f > v - 2.6 && (y == null || v > y)) y = v;
      };
      // cầu Tây
      if (x < -1700 && z > 40) {
        const [sb, off] = cwLocal(x, z);
        if (sb > CW.cs[0] - 0.3 && sb < CW.cs[1] + 0.3) {
          const [sw, ne] = cwEdges(sb);
          if (off > sw && off < ne) take(CW.y - 0.2);
        }
      }
      // cầu Mây (đoạn chung)
      if (x > -720 && x < 60) {
        const [sa, off] = cmLocal(x, z);
        if (sa > CM.sa0 - 0.5 && sa < CM.sa1 + 0.5) {
          const [so, no] = cmEdges(sa);
          if (off > so && off < no) take(cmY(sa) - 0.2);
        }
      }
      // tuyến chính: cầu cạn / nền / kè
      const q = main.near(x, z);
      if (q) {
        const sec = secAt(q.s),
          ad = q.ad;
        if (sec == 'via' && ad < 2.8) take(q.y - 0.2);
        else if ((sec == 'ground' || sec == 'cut') && ad < 3.0) take(q.y - 0.2 - (ad > 1.8 ? (ad - 1.8) * 0.3 : 0));
        else if (sec == 'ke' && q.d < 3.4 && q.d > -keAt(q.s).c) take(ad < 1.8 ? q.y - 0.2 : q.y - 0.58);
      }
      const qs = spur.near(x, z);
      if (qs && qs.s > SPUR_SEC.sLeave - 1 && qs.ad < 2.8) take(qs.s > YARD.sIn ? (qs.ad < 1.5 ? qs.y - 0.08 : null) : qs.y - 0.2);
      const ql = loop.near(x, z);
      if (ql && ql.ad < 2.6) take(ql.y - 0.2);
      const qy = yard.near(x, z);
      if (qy && qy.ad < 1.5) take(qy.y - 0.08);
      const st = stations.floor(x, z, f);
      if (st != null && f > st - 2.6) y = y == null ? st : Math.max(y, st);
      // trên mặt đường ô tô đã dựng (cùng tầng): mặt đi do roads.js lo — mép dầm / mặt kè ray không đè lên nút / đường (ngã ba đầu Cầu Mây)
      return y != null && roadSurf(x, z, y, 0) ? null : y;
    },
    ceil: () => 1e9,
    surf(x, z, g) {
      // đá ba lát dưới chân
      const q = main.near(x, z);
      if (q && q.ad < 1.8 && Math.abs(g - (q.y - 0.2)) < 0.05) return 'stone';
      return null;
    },
  };
  void LOOP;
  if (walker) walker.addStatic({ segs: offRoad(segs.concat(bridges.segs, stations.segs)), zones: [zone], circles: bridges.circles.concat(stations.circles) });

  /* ---- đoàn tàu ---- */
  const trains = addTrains(scene, { walker, hud, stations, quality });

  /* ---- vùng ---- */
  for (const name of ['railWest', 'railMtnN', 'railNE', 'railMain', 'railSpur']) {
    const P = PLAN_REGIONS[name],
      r = REG[name];
    if (!r) continue;
    registerRegion({ name, center: P.center, radius: P.radius, top: P.top, bottom: P.bottom, objects: [r.obj], detail: [r.det], near: 420 });
  }
  if (REG.railBridgeM) {
    const P = PLAN_REGIONS.bridgeM;
    registerRegion({ name: 'railBridgeM', center: P.center, radius: P.radius, top: P.top, bottom: P.bottom, objects: [REG.railBridgeM.obj], detail: [REG.railBridgeM.det], near: 420 });
  }

  let night = 0;
  return {
    group: root,
    trains,
    /** điểm trồng hoa ven ray (kiểm tra tự động: scripts/flowers-check.mjs) */
    flowerSpots: flowers.spots,
    /** mỗi khung: tàu chạy + lên/xuống tàu; trả true khi người đang ở trên tàu (máy quay theo tàu) */
    update(dt, cam, busy) {
      flowers.update(cam);
      return trains.update(dt, cam, busy);
    },
    setNight(k) {
      night = k;
      setGlow(k);
      trains.setNight(k);
    },
    audio: (cam) => trains.audio(cam),
    abort: () => trains.abort(),
    get riding() {
      return trains.riding;
    },
    pose: () => trains.pose(),
    get night() {
      return night;
    },
  };
}

/* ---------------- hoa theo mùa ---------------- */
// loài trong model Flowers (props: flowers.glb) — mỗi mùa 3–4 loài chủ đạo
const SP = ['flower_empodium', 'flower_gazania', 'flower_heliophila', 'flower_stinkkruid', 'flower_ursinia', 'dandelion_01', 'periwinkle_plant'];
/** tỉ lệ cỡ từng loài [min, max] (như flowers.js) */
const SP_SIZE = [
  [1.3, 1.9],
  [1.0, 1.4],
  [1.0, 1.5],
  [1.4, 2.0],
  [1.3, 1.9],
  [1.6, 2.3],
  [1.0, 1.5],
];
const SEASON = [
  // [ngày bắt đầu, tên, trọng số loài (empodium vàng, gazania cam đỏ, heliophila xanh lam, stinkkruid vàng, ursinia cam, bồ công anh, dừa cạn tím), mật độ]
  [1, 'đông', [0, 2, 3, 0, 1, 1, 3], 0.7],
  [32, 'xuân', [1, 3, 3, 0, 2, 2, 2], 1],
  [121, 'hạ', [3, 4, 0, 2, 3, 1, 1], 1],
  [244, 'thu', [1, 3, 1, 3, 4, 0, 1], 0.9],
  [335, 'đông', [0, 2, 3, 0, 1, 1, 3], 0.7],
];
const seasonOf = (d) => {
  let s = SEASON[0];
  for (const q of SEASON) if (d >= q[0]) s = q;
  return s;
};
function addTrackFlowers(R, root, stations) {
  // điểm trồng: lề nền đất (2.5–7 m hai bên) — sườn Núi Mây, nền nhánh hàng, đầu cụt Hòn Tây, mặt kè đảo chính
  const spots = { railMtnN: [], railSpur: [], railWest: [], railMain: [] };
  let seed = 9173;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const p = {};
  const plant = (T, s0, s1, dMin, dMax, reg, per = 3.2, side = 0, yOf = null) => {
    for (let s = s0; s < s1; s += 1 / per) {
      T.at(s, p);
      const sd = side || (rnd() < 0.5 ? 1 : -1),
        d = sd * (dMin + Math.pow(rnd(), 0.8) * (dMax - dMin));
      const x = p.x + p.tz * d,
        z = p.z - p.tx * d;
      if (stations.busy(x, z)) continue;
      if (loopBusy(x, z)) continue;
      const y = yOf ? yOf(x, z, p) : hAt(x, z);
      // cụm: 2..5 cây sát nhau (một loài / cụm: chung số a)
      const n = 2 + Math.floor(rnd() * 4),
        a = rnd();
      for (let k = 0; k < n; k++) {
        const v = [x + (rnd() - 0.5) * 1.1, y, z + (rnd() - 0.5) * 1.1, rnd() * 6.28, rnd(), k < 2 ? a : rnd(), rnd()];
        // từng cây (không chỉ tâm cụm): không mọc trên mặt đường ô tô / nút / bãi đỗ / vỉa hè (+0.5 m), sân ga, lối đi
        if (keepOut(v[0], v[2], y)) continue;
        spots[reg].push(v);
      }
    }
  };
  const keepOut = (x, z, y) => roadSurf(x, z, y) || stations.busy(x, z) || pathDist(x, z) < 1.3;
  const loopBusy = (x, z) => {
    const q = TRK.loop.near(x, z);
    return q && q.ad < 2.6;
  };
  plant(main, S_MAIN.groundMtn[0] + 4, S_MAIN.groundMtn[1] - 4, 2.6, 7.2, 'railMtnN', 6.5);
  plant(spur, SPUR_SEC.ground[0] + 3, SPUR_SEC.ground[1] - 3, 3.2, 8.5, 'railSpur', 4, 0, (x, z, q) => q.y - 0.66 - 0.6 * 0);
  plant(main, 3, S_MAIN.cutHT[1], 2.8, 6.5, 'railWest', 4.5);
  plant(main, S_MAIN.cmEnd + 2, main.L + 2, 3.0, 8.0, 'railMain', 6, -1, (x, z, q) => q.y - 0.58);
  // (đoạn nền đắp nhánh hàng: cao độ hoa theo mặt nền, hoa chỉ trên đỉnh nền)
  for (const sp of spots.railSpur) {
    const q = spur.near(sp[0], sp[2]);
    if (q) sp[1] = q.y - 0.66 - Math.max(0, q.ad - 3.1) * (4.84 / 5.9);
  }
  const meshes = [];
  let ready = false,
    curSeason = null;
  loadParts('flowers').then((parts) => {
    const loader = new THREE.TextureLoader(),
      base = (import.meta.env ? import.meta.env.BASE_URL : '/') + 'assets/';
    const mats = SP.map((id) => {
      const t = loader.load(`${base}textures/${id}_diffuse_512.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false;
      t.anisotropy = 4;
      return windy(new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, envMapIntensity: 0.5 }), 0.9, 1.6);
    });
    for (const reg in spots) {
      const list = spots[reg];
      if (!list.length) continue;
      SP.forEach((id, si) => {
        for (const v of ['a', 'b']) {
          const g = parts[id + '_' + v];
          if (!g) continue;
          const m = new THREE.InstancedMesh(g, mats[si], list.length);
          m.count = 0;
          m.userData = { reg, si, v };
          m.receiveShadow = true;
          m.castShadow = false;
          m.name = 'rail:flowers';
          R(reg).det.add(m);
          meshes.push(m);
        }
      });
    }
    ready = true;
  });
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _p = new THREE.Vector3(),
    _s = new THREE.Vector3(),
    _up = new THREE.Vector3(0, 1, 0);
  // chỉ dựng hoa trong NEAR m quanh máy quay (hoa ~900 tam giác / cây), co nhỏ dần ở rìa (như flowers.js)
  const NEAR = 60,
    NEAR2 = NEAR * NEAR;
  function layout(season, cx, cz) {
    const [, , W, dens] = season,
      tot = W.reduce((a, b) => a + b, 0);
    for (const m of meshes) m.count = 0;
    const by = new Map(meshes.map((m) => [m.userData.reg + m.userData.si + m.userData.v, m]));
    for (const reg in spots)
      for (const [x, y, z, rot, sc, a, b] of spots[reg]) {
        if (b > dens || (x - cx) ** 2 + (z - cz) ** 2 > NEAR2) continue;
        // chọn loài theo trọng số mùa (a ngẫu nhiên cố định cho mỗi cây)
        let acc = 0,
          si = 0;
        for (let i = 0; i < W.length; i++) {
          acc += W[i] / tot;
          if (a < acc) {
            si = i;
            break;
          }
        }
        const m = by.get(reg + si + (b < dens * 0.5 ? 'a' : 'b')) || by.get(reg + si + 'a');
        if (!m) continue;
        _q.setFromAxisAngle(_up, rot);
        const dd = Math.sqrt((x - cx) ** 2 + (z - cz) ** 2),
          edge = dd < NEAR * 0.7 ? 1 : Math.max(0.25, 1 - (dd - NEAR * 0.7) / (NEAR * 0.3)),
          [k0, k1] = SP_SIZE[si],
          k = (k0 + (k1 - k0) * sc) * 1.45 * edge;
        _m.compose(_p.set(x, y - 0.02, z), _q, _s.set(k, k, k));
        m.setMatrixAt(m.count++, _m);
      }
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }
  let tick = 0,
    lx = 1e9,
    lz = 1e9;
  return {
    update(cam) {
      if (!ready || ++tick % 15) return;
      const s = seasonOf(APP.SEL || APP.TODAY || 1),
        p = cam.position;
      if (s !== curSeason || (p.x - lx) ** 2 + (p.z - lz) ** 2 > 20 * 20) {
        curSeason = s;
        lx = p.x;
        lz = p.z;
        layout(s, lx, lz);
      }
    },
    spots,
    get season() {
      return curSeason && curSeason[1];
    },
  };
}
