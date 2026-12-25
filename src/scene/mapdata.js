/* Dữ liệu cho bản đồ nhỏ khi đi bộ: nướng ảnh nền 2D (độ cao tô màu + đường đồng mức + đường, cầu, suối, hầm)
 * một lần theo từng lát nhỏ (không giật khung hình), danh sách mốc và tên khu vực tại vị trí người đi. */
import { ISLETS, hAt, isletH, isletsAt } from './terrain.js';
import { IC } from './height.js';
import { ISLE_NAMES } from './islenames.js';
import { DIRT, LH, ROUTES, STONE, STREAM, SUMMIT, TUNNEL as T, pathDist, routeAt } from './route.js';
import { BRIDGES } from './bridges.js';
import { BIG } from './bigbridge.js';
import { MILL } from './stream.js';
import { inMill } from './mill.js';
import { PIER } from './props.js';
import { branchNear, branchPath } from './tunnel.js';
import { BARN, PEACH } from './barnsite.js';
import { EXIT, EXIT_TP, END, SQ_L, exitAt, exitNear } from './exitroute.js';
import { CC, stL } from './cablecar.js';
import { CAB, CAB_LAND_V, CAB_TP, CAB_U_END, CAB_U_TOP, cabAt, cabNear, cabUV, cabXZ } from './cableroute.js';
import { MTN, PEAK, TRAILS as MTN_TRAILS, trailQ } from './mtnpatch.js';
import { HUT2, SIGNS } from './bigsummit.js';
import { DOCK, INFLOW_PTS, LAKE, lakeQ, shoreR } from './lakesite.js';
import { ALC, FALL, FS, alcW, stepQ } from './fallsite.js';
import { CAMP, campArea, drawCamp } from './campsite.js';
import { GIANTS } from './giantsite.js';
import { harborArea, paintHarbor, toW as harborW } from './harborsite.js';
import { BEACH_C, BEACH_SETS } from './beachset.js';
import { TOWER, ZIP, towerL, towerW, zipL, zipW } from './towersite.js';
import { DIVE_SITES } from './divesite.js';
import { NE_MARKS, drawNeMap, neArea } from './nesite.js';
import { BUNGALOWS, CAFE, honNgocArea } from './honngocsite.js';
import { BOAT_PIER } from './boatdata.js';
import { PAGODA } from './pagoda.js';
import { TERRACE_MARKS, drawTerraces, terracePlace } from './terracemap.js';
import { HN, HN_HW, hnNear } from './hnroute.js';
import { HALL, inHall } from './stationhallsite.js';
export { EXTRA_MARKS, EXTRA_LINES } from './mapextra.js'; // mốc + nét của module mới (đường, ray, metro, điện)

const HW = T.W / 2;
/** Vùng bản đồ (m) và độ phân giải ảnh nền */
export const MAP = { x0: -350, x1: 740, z0: -1040, z1: 240, ppm: 2 };
const GS = 1; // lưới độ cao 1m
/** Ảnh nền thứ hai: Đảo núi lớn (tây nam xa), lưới độ cao 2 m */
export const MAP2 = { x0: MTN.x0, x1: MTN.x1, z0: MTN.z0, z1: MTN.z1, ppm: 2, gs: 2 };

/** Bảng tên đảo dùng chung: định nghĩa ở islenames.js (module lá), xuất lại ở đây */
export { ISLE_NAMES };
/** Các đảo: tâm, bán kính (m), tên; lx/lz: chỗ đặt nhãn tên trên bản đồ lớn (giữa đảo, né mốc);
 * side: chỗ đặt nhãn khi đảo còn nhỏ trên màn hình (right = bên phải, mặc định dưới đảo) */
export const ISLANDS = [
  { id: 'main', x: IC.x, z: IC.y, r: 200, lx: IC.x - 40, lz: IC.y + 85, side: 'right' },
  ...ISLETS.map((I) => ({ id: I.id, x: I.x, z: I.z, r: I.r, lx: I.x, lz: I.id == 'ne' ? I.z - 60 : I.id == 'mtn' ? I.z - 140 : I.z })),
].map((o) => ({ ...o, name: ISLE_NAMES[o.id] || o.id }));
/** Đảo gần nhất tại (x, z) (theo khoảng cách / bán kính); null nếu ngoài biển xa */
export function islandAt(x, z) {
  let best = null,
    bd = Infinity;
  for (const I of ISLANDS) {
    const d = Math.hypot(x - I.x, z - I.z) / (1.25 * I.r);
    if (d < bd) (bd = d), (best = I);
  }
  return bd < 1.6 ? best : null;
}

/** Các mốc (icon Tabler) */
export const LANDMARKS = [
  { x: LH.x, z: LH.z, ic: 'building-lighthouse', name: 'Hải đăng (đỉnh núi)' },
  { x: MILL.x, z: MILL.z, ic: 'windmill', name: 'Cối xay nước' },
  { x: PIER.x1, z: PIER.z, ic: 'anchor', name: 'Cầu tàu' },
  { x: SUMMIT.x + T.sP2, z: SUMMIT.z, ic: 'building-tunnel', name: 'Cửa hầm dưới' },
  { x: SUMMIT.x + T.s0, z: SUMMIT.z, ic: 'building-tunnel', name: 'Lối xuống hầm (đỉnh)' },
  { x: exitAt(EXIT_TP).x, z: exitAt(EXIT_TP).z, ic: 'building-tunnel', name: 'Cửa hầm ra suối' },
  { x: cabAt(CAB_TP).x, z: cabAt(CAB_TP).z, ic: 'building-tunnel', name: 'Cửa hầm ga cáp treo' },
  { x: HN.pts[HN.n].x, z: HN.pts[HN.n].z, ic: 'building-tunnel', name: 'Ngã ba hầm sang ' + ISLE_NAMES.sw + ' (trong hầm ga cáp treo)', small: true },
  { x: HN.pts[0].x, z: HN.pts[0].z, ic: 'building-tunnel', name: 'Cửa hầm dưới biển (sang ' + ISLE_NAMES.main + ')', small: true },
  { x: (BIG.A.x + BIG.B.x) / 2, z: (BIG.A.z + BIG.B.z) / 2, ic: 'building-bridge-2', name: 'Cầu đá vòm' },
  { x: BIG.B.x, z: BIG.B.z, ic: 'anchor', name: 'Bãi đáp ' + ISLE_NAMES.ne },
  { x: BARN.x, z: BARN.z, ic: 'building-warehouse', name: 'Nhà kho' },
  { x: CC.A.x, z: CC.A.z, ic: 'aerial-lift', name: 'Ga cáp treo ' + ISLE_NAMES.main },
  { x: CC.B.x, z: CC.B.z, ic: 'aerial-lift', name: 'Ga cáp treo ' + ISLE_NAMES.mtn },
  { x: HUT2.x, z: HUT2.z, ic: 'building-pavilion', name: 'Chòi đỉnh ' + ISLE_NAMES.mtn },
  { x: TOWER.x, z: TOWER.z, ic: 'building-castle', name: TOWER.name },
  { x: BOAT_PIER.x0 + 6, z: BOAT_PIER.z, ic: 'sailboat', name: BOAT_PIER.name },
  { x: PAGODA.x, z: PAGODA.z, ic: 'bell', name: PAGODA.name },
  { x: PAGODA.gate.x, z: PAGODA.gate.z, ic: 'building-arch', name: 'Cổng tam quan', small: true },
  { x: zipW(ZIP.sS)[0], z: zipW(ZIP.sS)[1], ic: 'aerial-lift', name: 'Trạm đích zipline', small: true },
  ...SIGNS.map((s) => ({ x: s.x, z: s.z, ic: 'directions', name: s.name, small: true })),
  { x: LAKE.x, z: LAKE.z, ic: 'ripple', name: LAKE.name },
  { x: CAMP.x, z: CAMP.z, ic: 'tent', name: CAMP.name },
  { x: DOCK.x + Math.cos(DOCK.dir) * DOCK.len, z: DOCK.z + Math.sin(DOCK.dir) * DOCK.len, ic: 'anchor', name: 'Bến thuyền hồ Núi Mây' },
  { x: FALL.x, z: FALL.z + 3.5, ic: 'droplet', name: FALL.name },
  ...GIANTS.map((g) => ({ x: g.x, z: g.z, ic: 'tree', name: g.name })),
  { x: harborW(-6, -4)[0], z: harborW(-6, -4)[1], ic: 'ship', name: 'Bến cảng' },
  { x: BEACH_C.x, z: BEACH_C.z, ic: 'beach', name: 'Bãi tắm' },
  ...DIVE_SITES.map((s) => ({ x: s.mark.x, z: s.mark.z, ic: 'scuba-mask', name: 'Điểm lặn — ' + s.name })),
  ...NE_MARKS,
  { x: CAFE.cx, z: CAFE.cz, ic: 'coffee', name: CAFE.name },
  { x: BUNGALOWS.reduce((a, b) => a + b.cx, 0) / BUNGALOWS.length, z: BUNGALOWS.reduce((a, b) => a + b.cz, 0) / BUNGALOWS.length, ic: 'bed', name: 'Bungalow' },
  ...TERRACE_MARKS,
];
/** Cầu (bản đồ lớn vẽ đè, bề rộng thật m; tối thiểu vài px để thấy ở toàn cảnh) */
export function bridgeLines() {
  return [
    ...BRIDGES.map((B) => ({ A: B.A, B: B.B, w: 2.6, col: '#b8875a', name: 'Cầu gỗ' })),
    { A: BIG.A, B: BIG.B, w: BIG.BW, col: '#e3d2ad', name: 'Cầu đá vòm' },
    { A: { x: PIER.x0, z: PIER.z }, B: { x: PIER.x1, z: PIER.z }, w: PIER.w, col: '#b8875a', name: 'Cầu tàu' },
  ];
}
/** Hầm ngầm (bản đồ lớn vẽ nét đứt đè lên ảnh nền): hầm chính, nhánh xuống Ga Hoàng Hôn, hầm ra suối */
export function tunnelLines() {
  return [
    [
      { x: SUMMIT.x + T.sP1, z: SUMMIT.z },
      { x: SUMMIT.x + T.sP2, z: SUMMIT.z },
    ],
    branchPath.pts.filter((p, i) => i % 4 == 0 || i == branchPath.pts.length - 1),
    EXIT.pts.filter((p) => p.t <= EXIT_TP),
    HN.pts.filter((p, i) => p.t >= HN.tFacHN && (i % 4 == 0 || i == HN.n)),
  ];
}
/** vẽ Hồ Núi Mây (mặt nước, suối chảy vào, bến gỗ) lên canvas đang ở toạ độ mét thế giới; k: hệ số nét */
export function drawLake(c, k = 1) {
  c.beginPath();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2,
      r = shoreR(a);
    const x = LAKE.x + Math.cos(a) * r,
      z = LAKE.z + Math.sin(a) * r;
    i ? c.lineTo(x, z) : c.moveTo(x, z);
  }
  c.closePath();
  c.fillStyle = '#4f8f86';
  c.fill();
  c.strokeStyle = 'rgba(20,50,45,.6)';
  c.lineWidth = 0.9 * k;
  c.stroke();
  c.beginPath();
  INFLOW_PTS.forEach((p, i) => (i % 4 ? null : i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
  c.strokeStyle = '#6cc0e6';
  c.lineWidth = 1.3 * k;
  c.stroke();
  // Thác Mây: suối trên, hồ chân thác, suối dưới ra biển, lối bậc đá
  for (const S of [FS.upper, FS.lower]) {
    if (!S) continue;
    c.beginPath();
    S.P.forEach((p, i) => (i % 4 ? null : i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
    c.strokeStyle = '#6cc0e6';
    c.lineWidth = 1.6 * k;
    c.stroke();
  }
  c.beginPath();
  c.arc(FALL.cx, FALL.cz, FALL.RP, 0, Math.PI * 2);
  c.fillStyle = '#4f8f86';
  c.fill();
  c.beginPath();
  c.arc(FALL.cx, FALL.cz, FALL.RW + 0.5, -Math.PI / 2 - 2.1, -Math.PI / 2 + 2.1);
  c.strokeStyle = 'rgba(70,60,50,.85)';
  c.lineWidth = 1.6 * k;
  c.stroke();
  if (FS.steps) {
    c.beginPath();
    FS.steps.P.forEach((p, i) => (i % 20 ? null : i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
    c.setLineDash([2.2 * k, 1.6 * k]);
    c.strokeStyle = '#b9a58a';
    c.lineWidth = 1.1 * k;
    c.stroke();
    c.setLineDash([]);
  }
  c.beginPath();
  c.moveTo(DOCK.x, DOCK.z);
  c.lineTo(DOCK.x + Math.cos(DOCK.dir) * DOCK.len, DOCK.z + Math.sin(DOCK.dir) * DOCK.len);
  c.strokeStyle = '#a57a4e';
  c.lineWidth = DOCK.w * k;
  c.stroke();
  drawCamp(c, k); // khu cắm trại ven hồ (campsite.js)
}
/** Đường vẽ đè lên bản đồ nhỏ mỗi khung (không phụ thuộc vùng ảnh nền): tuyến cáp treo 2 làn */
export const LINES = [-1, 1].map((sd) => ({
  col: '#e8463a',
  w: 1.6,
  dash: [5, 3],
  pts: CC.line.map((p) => ({ x: p.x - CC.uz * CC.hs * sd, z: p.z + CC.ux * CC.hs * sd })),
}));
// tuyến zipline: mũi sàn đua tháp canh -> cột neo trên bãi biển
LINES.push({ col: '#f39a2e', w: 1.4, dash: [3, 2], pts: [0, ZIP.sP].map((sv) => ({ x: zipW(sv)[0], z: zipW(sv)[1] })) });

/** Màu theo độ cao (biển xanh theo độ sâu, cát, cỏ, rừng, đá) */
export function colorH(h) {
  if (h < 0) {
    const k = Math.min(1, -h / 14);
    return [52 - 30 * k, 112 - 58 * k, 140 - 60 * k];
  }
  const S = [
    [0, [214, 199, 154]],
    [1.6, [205, 192, 146]],
    [2.6, [122, 160, 92]],
    [14, [98, 140, 74]],
    [30, [78, 118, 62]],
    [45, [92, 112, 70]],
    [60, [128, 124, 104]],
  ];
  for (let i = 1; i < S.length; i++)
    if (h < S[i][0]) {
      const [ha, ca] = S[i - 1],
        [hb, cb] = S[i],
        u = (h - ha) / (hb - ha);
      return [ca[0] + (cb[0] - ca[0]) * u, ca[1] + (cb[1] - ca[1]) * u, ca[2] + (cb[2] - ca[2]) * u];
    }
  return S[S.length - 1][1];
}

/** Nướng ảnh nền theo lát (mỗi lát ≤ budget ms, nhường khung hình giữa các lát); trả Promise<canvas> */
export const BAKE = { ms: 0, wall: 0, slices: 0 };
export function bakeMap(budget = 4) {
  const tStart = performance.now();
  const W = Math.round((MAP.x1 - MAP.x0) / GS) + 1,
    H = Math.round((MAP.z1 - MAP.z0) / GS) + 1,
    hs = new Float32Array(W * H);
  let j = 0;
  const idle = (fn) => setTimeout(fn, 0); // nhường khung hình giữa các lát (~4ms/lát, tổng ~0.3s CPU)
  return new Promise((done) => {
    const slice = () => {
      const t0 = performance.now();
      BAKE.slices++;
      while (j < H && performance.now() - t0 < budget) {
        const z = MAP.z0 + j * GS;
        for (let i = 0; i < W; i++) {
          const x = MAP.x0 + i * GS;
          hs[j * W + i] = hAt(x, z);
        }
        j++;
      }
      BAKE.ms += performance.now() - t0;
      if (j < H) return idle(slice);
      const t1 = performance.now(),
        cv = paint(hs, W, H);
      BAKE.paint = performance.now() - t1;
      BAKE.wall = performance.now() - tStart;
      done(cv);
    };
    idle(slice);
  });
}

/** Độ cao toàn thế giới: đảo chính + mọi đảo (kể cả đảo xa chưa đi bộ được) */
export function worldH(x, z) {
  let h = hAt(x, z);
  // Đảo núi lớn đã có trong hAt (mtnpatch.js, có bãi cát + đường mòn)
  for (const I of ISLETS) if (!I.walk && I.id != 'mtn' && Math.abs(x - I.x) < I.r * 1.2 && Math.abs(z - I.z) < I.r * 1.2) h = Math.max(h, isletH(I, x, z));
  return h;
}
/** Vùng ảnh nền toàn thế giới (bản đồ lớn): bao mọi đảo, lưới thô 3 m; đảo chính + Núi Mây vẽ đè bằng ảnh nền chi tiết */
export const WORLD = (() => {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const I of ISLANDS) {
    const r = I.r * 1.2;
    x0 = Math.min(x0, I.x - r);
    x1 = Math.max(x1, I.x + r);
    z0 = Math.min(z0, I.z - r);
    z1 = Math.max(z1, I.z + r);
  }
  const pad = 160,
    gs = 3;
  return { x0: Math.floor((x0 - pad) / gs) * gs, z0: Math.floor((z0 - pad) / gs) * gs, x1: Math.ceil((x1 + pad) / gs) * gs, z1: Math.ceil((z1 + pad) / gs) * gs, gs };
})();
/** Nướng ảnh nền toàn thế giới theo lát (1 px / 3 m, đồng mức 20 m, đậm mỗi 100 m) */
export function bakeWorld(budget = 4) {
  const M = WORLD,
    W = Math.round((M.x1 - M.x0) / M.gs) + 1,
    H = Math.round((M.z1 - M.z0) / M.gs) + 1,
    hs = new Float32Array(W * H);
  let j = 0;
  return new Promise((done) => {
    const slice = () => {
      const t0 = performance.now();
      while (j < H && performance.now() - t0 < budget) {
        const z = M.z0 + j * M.gs;
        for (let i = 0; i < W; i++) hs[j * W + i] = worldH(M.x0 + i * M.gs, z);
        j++;
      }
      if (j < H) return setTimeout(slice, 0);
      // biển xa một màu = màu trung bình ở mép ảnh (khớp màu nền ngoài ảnh, không lộ mép)
      let sum = 0,
        n = 0;
      for (let i = 0; i < W; i++) for (const jj of [0, H - 1]) if (hs[jj * W + i] < 0) (sum += hs[jj * W + i]), n++;
      for (let jj = 0; jj < H; jj++) for (const i of [0, W - 1]) if (hs[jj * W + i] < 0) (sum += hs[jj * W + i]), n++;
      const sea = (M.seaH = n ? sum / n : -8);
      done(shade(hs, W, H, M.gs, 20, 100, (h) => colorH(h < 2.6 ? Math.max(h, sea) : 2.6 + (h - 2.6) * 0.35)));
    };
    setTimeout(slice, 0);
  });
}
/** Ảnh nền dùng chung giữa bản đồ nhỏ và bản đồ lớn: mỗi ảnh nướng đúng một lần */
const _once = {};
const once = (k, f) => (_once[k] = _once[k] || f());
export const mainBase = () => once('main', () => bakeMap());
export const mtnBase = () => once('mtn', () => bakeMtn());
export const worldBase = () => once('world', () => bakeWorld());

/** Nướng ảnh nền Đảo núi lớn (cùng kiểu, theo lát): độ cao 2 m/ô, đường đồng mức 10 m (đậm mỗi 50 m), đường mòn, ga cáp treo, đỉnh */
export function bakeMtn(budget = 4) {
  const M = MAP2,
    W = Math.round((M.x1 - M.x0) / M.gs) + 1,
    H = Math.round((M.z1 - M.z0) / M.gs) + 1,
    hs = new Float32Array(W * H);
  let j = 0;
  return new Promise((done) => {
    const slice = () => {
      const t0 = performance.now();
      while (j < H && performance.now() - t0 < budget) {
        const z = M.z0 + j * M.gs;
        for (let i = 0; i < W; i++) hs[j * W + i] = hAt(M.x0 + i * M.gs, z);
        j++;
      }
      if (j < H) return setTimeout(slice, 0);
      // đảo cao 228 m, rừng phủ tới gần đỉnh: nén thang màu độ cao (đỉnh ~ màu 63 m của đảo chính)
      const raw = shade(hs, W, H, M.gs, 10, 50, (h) => colorH(h < 2.6 ? h : 2.6 + (h - 2.6) * 0.27)),
        P = M.ppm,
        cv = document.createElement('canvas');
      cv.width = (W - 1) * M.gs * P;
      cv.height = (H - 1) * M.gs * P;
      const c = cv.getContext('2d');
      c.imageSmoothingEnabled = true;
      c.drawImage(raw, 0, 0, cv.width, cv.height);
      c.setTransform(P, 0, 0, P, -M.x0 * P, -M.z0 * P);
      c.lineCap = c.lineJoin = 'round';
      for (const T of MTN_TRAILS) {
        c.beginPath();
        T.pts.forEach((p, i) => (i % 3 ? null : i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
        if (T.closed) c.closePath();
        else c.lineTo(T.pts[T.pts.length - 1].x, T.pts[T.pts.length - 1].z);
        c.strokeStyle = 'rgba(40,30,20,.35)';
        c.lineWidth = 2.8;
        c.stroke();
        c.strokeStyle = T.name == 'tower' ? '#b9b4aa' : '#c9a06a'; // đường mòn lát đá tới tháp canh: xám đá
        c.lineWidth = 2;
        c.stroke();
      }
      drawLake(c);
      drawTerraces(c);
      // ga cáp treo (bê tông) + ụ đá đỉnh
      c.save();
      c.translate(CC.B.x, CC.B.z);
      c.rotate(Math.atan2(CC.B.uz, CC.B.ux));
      c.fillStyle = '#b9b4aa';
      c.strokeStyle = 'rgba(40,30,20,.6)';
      c.lineWidth = 0.6;
      c.fillRect(CC.xBack, -CC.W, CC.xNose - CC.xBack, 2 * CC.W);
      c.strokeRect(CC.xBack, -CC.W, CC.xNose - CC.xBack, 2 * CC.W);
      c.restore();
      // chòi ngắm cảnh trên đỉnh (mái ngói đá nhìn từ trên) + ụ đá
      c.fillStyle = '#6f6a66';
      c.strokeStyle = 'rgba(40,30,20,.7)';
      c.lineWidth = 0.5;
      const ra = HUT2.S + 0.8;
      c.fillRect(HUT2.x - ra, HUT2.z - ra, 2 * ra, 2 * ra);
      c.strokeRect(HUT2.x - ra, HUT2.z - ra, 2 * ra, 2 * ra);
      c.beginPath();
      c.moveTo(HUT2.x - ra, HUT2.z - ra);
      c.lineTo(HUT2.x + ra, HUT2.z + ra);
      c.moveTo(HUT2.x + ra, HUT2.z - ra);
      c.lineTo(HUT2.x - ra, HUT2.z + ra);
      c.stroke();
      c.fillStyle = '#7a6a58';
      c.beginPath();
      c.arc(PEAK.x - 4.6, PEAK.z + 4.4, 1, 0, Math.PI * 2);
      c.fill();
      // tháp canh: sân đá (bệ) + thân tháp + sàn đua chìa ra phía trước
      const poly = (pts, fill) => {
        c.beginPath();
        pts.forEach(([lx, lz], i) => (i ? c.lineTo(...towerW(lx, lz)) : c.moveTo(...towerW(lx, lz))));
        c.closePath();
        c.fillStyle = fill;
        c.fill();
        c.stroke();
      };
      c.strokeStyle = 'rgba(40,30,20,.7)';
      c.lineWidth = 0.5;
      poly([[-5.4, -5.4], [5.4, -5.4], [5.4, 5.4], [-5.4, 5.4]], '#9c9a92');
      poly([[3.4, -2.3], [8.4, -2.3], [9.4, -1.3], [9.4, 1.3], [8.4, 2.3], [3.4, 2.3]], '#8a7a66');
      poly([[-3.8, -3.8], [3.8, -3.8], [3.8, 3.8], [-3.8, 3.8]], '#c4b294');
      // chùa Vân Sơn: sân trước cổng, bậc đá, sân, mái chính điện / tháp chuông / cổng
      for (const r of PAGODA.plan) {
        c.fillStyle = r.fill;
        c.beginPath();
        r.pts.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
        c.closePath();
        c.fill();
        c.stroke();
      }
      done(cv);
    };
    setTimeout(slice, 0);
  });
}

/** ảnh độ cao (1 px / ô gs m): màu + đổ bóng địa hình (sáng từ tây bắc) + đường đồng mức mỗi `step` m (đậm mỗi `bold` m) + viền bờ */
function shade(hs, W, H, gs = 1, step = 5, bold = 25, col = colorH) {
  const raw = document.createElement('canvas');
  raw.width = W;
  raw.height = H;
  const rc = raw.getContext('2d'),
    img = rc.createImageData(W, H),
    d = img.data;
  const at = (i, j) => hs[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const h = at(i, j),
        c = col(h),
        o = (j * W + i) * 4;
      let k = 1;
      if (h > 0) {
        const gx = at(i + 1, j) - at(i - 1, j),
          gz = at(i, j + 1) - at(i, j - 1);
        k = Math.max(0.55, Math.min(1.25, 1 + ((-gx - gz) / gs) * 0.06)); // dốc quay về tây bắc sáng hơn
      }
      // đường đồng mức, viền bờ biển
      let line = 0;
      if (h > 0.2) {
        const e = Math.floor(h / step);
        if (e != Math.floor(at(i + 1, j) / step) || e != Math.floor(at(i, j + 1) / step)) line = Math.floor(h / bold) != Math.floor(Math.max(at(i + 1, j), at(i, j + 1)) / bold) ? 0.32 : 0.16;
      }
      if ((h > 0) != (at(i + 1, j) > 0) || (h > 0) != (at(i, j + 1) > 0)) line = 0.5;
      for (let q = 0; q < 3; q++) d[o + q] = Math.min(255, c[q] * k + (255 - c[q] * k) * line);
      d[o + 3] = 255;
    }
  rc.putImageData(img, 0, 0);
  return raw;
}

function paint(hs, W, H) {
  /* 1) ảnh độ cao 1px/m */
  const raw = shade(hs, W, H);
  /* 2) phóng lên ppm px/m rồi vẽ vector (đường, cầu, suối, hầm) */
  const P = MAP.ppm,
    cv = document.createElement('canvas');
  cv.width = W * P;
  cv.height = H * P;
  const c = cv.getContext('2d');
  c.imageSmoothingEnabled = true;
  c.drawImage(raw, 0, 0, cv.width, cv.height);
  c.setTransform(P, 0, 0, P, -MAP.x0 * P, -MAP.z0 * P); // từ đây vẽ theo mét thế giới
  c.lineCap = c.lineJoin = 'round';
  const poly = (pts, step = 1) => {
    c.beginPath();
    for (let i = 0; i < pts.length; i += step) i ? c.lineTo(pts[i].x, pts[i].z) : c.moveTo(pts[i].x, pts[i].z);
    const l = pts[pts.length - 1];
    c.lineTo(l.x, l.z);
  };
  const stroke = (col, w, dash = null) => {
    c.setLineDash(dash || []);
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  };
  // suối
  for (const R of ROUTES.filter((r) => r.type == STREAM)) {
    poly(R.pts, 4);
    stroke('rgba(20,60,90,.55)', R.width + 0.9);
    stroke('#6cc0e6', R.width);
  }
  // đường đất / đường đá (viền tối mảnh cho rõ trên nền cỏ)
  for (const R of ROUTES.filter((r) => r.type == DIRT || r.type == STONE)) {
    poly(R.pts, 4);
    const w = Math.max(2, R.width);
    stroke('rgba(40,30,20,.35)', w + 0.8);
    stroke(R.type == DIRT ? '#c9a06a' : '#d9d3c6', w);
  }
  // rãnh hở hai đầu hầm chính (lát đá)
  const line = (ax, az, bx, bz) => {
    c.beginPath();
    c.moveTo(ax, az);
    c.lineTo(bx, bz);
  };
  for (const [a, b] of [
    [T.s0, T.sP1],
    [T.sP2, T.sEnd],
  ]) {
    line(SUMMIT.x + a, SUMMIT.z, SUMMIT.x + b, SUMMIT.z);
    stroke('rgba(40,30,20,.4)', T.W + 1.4);
    stroke('#d9d3c6', T.W);
  }
  // hầm ngầm: nét đứt (hầm chính + nhánh tới hải đăng)
  line(SUMMIT.x + T.sP1, SUMMIT.z, SUMMIT.x + T.sP2, SUMMIT.z);
  stroke('rgba(20,16,12,.55)', T.W + 0.6);
  line(SUMMIT.x + T.sP1, SUMMIT.z, SUMMIT.x + T.sP2, SUMMIT.z);
  stroke('#f2e6c8', 1.3, [3.2, 2.4]);
  poly(branchPath.pts, 4);
  stroke('rgba(20,16,12,.55)', T.W + 0.6);
  poly(branchPath.pts, 4);
  stroke('#f2e6c8', 1.3, [3.2, 2.4]);
  // lối ra bờ suối: hầm ngầm nét đứt, rãnh hở + sân lát nét liền
  {
    const tun = EXIT.pts.filter((p) => p.t <= EXIT_TP),
      open = EXIT.pts.filter((p) => p.t >= EXIT_TP).concat([{ x: END.x + END.tx * SQ_L, z: END.z + END.tz * SQ_L }]);
    poly(tun, 4);
    stroke('rgba(20,16,12,.55)', T.W + 0.6);
    poly(tun, 4);
    stroke('#f2e6c8', 1.3, [3.2, 2.4]);
    poly(open, 2);
    stroke('rgba(40,30,20,.4)', T.W + 1.4);
    stroke('#d9d3c6', T.W);
  }
  // hầm tới ga cáp treo: hầm ngầm nét đứt, rãnh + cầu thang nét liền, chiếu nghỉ lát đá
  {
    const tun = CAB.pts.filter((p) => p.t <= CAB_TP),
      open = CAB.pts.filter((p) => p.t >= CAB_TP);
    poly(tun, 4);
    stroke('rgba(20,16,12,.55)', T.W + 0.6);
    poly(tun, 4);
    stroke('#f2e6c8', 1.3, [3.2, 2.4]);
    poly(open, 2);
    stroke('rgba(40,30,20,.4)', T.W + 1.4);
    stroke('#d9d3c6', T.W);
    const u = (CAB_U_TOP + CAB_U_END) / 2,
      a = cabXZ(u, CAB_LAND_V[0]),
      b = cabXZ(u, CAB_LAND_V[1]);
    line(a.x, a.z, b.x, b.z);
    c.setLineDash([]);
    c.strokeStyle = '#d9d3c6';
    c.lineWidth = CAB_U_END - CAB_U_TOP;
    c.lineCap = 'butt';
    c.stroke();
    c.lineCap = 'round';
  }
  // hầm dưới biển sang Hòn Ngọc (nối vào hầm ga cáp treo): hầm ngầm nét đứt, rãnh hở Hòn Ngọc nét liền
  {
    const tun = HN.pts.filter((p) => p.t >= HN.tFacHN);
    poly(tun, 4);
    stroke('rgba(20,16,12,.55)', HN_HW * 2 + 0.6);
    poly(tun, 4);
    stroke('#f2e6c8', 1.3, [3.2, 2.4]);
    for (const open of [HN.pts.filter((p) => p.t <= HN.tFacHN)]) {
      poly(open, 2);
      stroke('rgba(40,30,20,.4)', HN_HW * 2 + 1.4);
      stroke('#d9d3c6', HN_HW * 2);
    }
  }
  // cầu gỗ dài
  for (const B of BRIDGES) {
    line(B.A.x, B.A.z, B.B.x, B.B.z);
    stroke('rgba(30,20,12,.6)', 3.6);
    stroke('#a57a4e', 2.6);
  }
  // cầu đá vòm lớn: thân đá + mặt đường + đèn
  line(BIG.A.x, BIG.A.z, BIG.B.x, BIG.B.z);
  stroke('rgba(40,30,20,.55)', BIG.BW + 1.2);
  stroke('#cdbb98', BIG.BW);
  line(BIG.A.x, BIG.A.z, BIG.B.x, BIG.B.z);
  stroke('#6f6a66', BIG.HW * 2 - 1.9);
  c.setLineDash([]);
  c.fillStyle = '#f3d79a';
  for (const p of BIG.lamps) {
    c.beginPath();
    c.arc(p.x, p.z, 0.55, 0, Math.PI * 2);
    c.fill();
  }
  // Đảo Vọng Hải chia đôi: đường mòn đá, hầm (nét đứt), thềm đầu cầu, cầu treo
  drawNeMap(c);
  // cầu tàu
  line(PIER.x0, PIER.z, PIER.x1, PIER.z);
  stroke('rgba(30,20,12,.6)', PIER.w + 0.9);
  stroke('#a57a4e', PIER.w);
  // bến cảng: bãi, cầu tàu, kè, đường nhựa; ô dù bãi tắm
  paintHarbor(c);
  for (const B of BEACH_SETS) {
    c.fillStyle = 'rgba(30,20,12,.5)';
    c.beginPath();
    c.arc(B.x, B.z, 1.7, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f2ede2';
    c.beginPath();
    c.arc(B.x, B.z, 1.35, 0, Math.PI * 2);
    c.fill();
  }
  // sân đá + chân hải đăng (đỉnh núi), nhà cối xay
  c.setLineDash([]);
  c.fillStyle = '#b9b2a6';
  c.beginPath();
  c.arc(LH.x, LH.z, LH.RT, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#f4f1ea';
  c.beginPath();
  c.arc(LH.x, LH.z, LH.R0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#9a7a55';
  c.fillRect(MILL.x - MILL.w / 2, MILL.z - MILL.l / 2, MILL.w, MILL.l);
  // nhà kho (mái tôn gỉ) + tán đào đỏ
  c.fillStyle = '#8a4a32';
  c.fillRect(BARN.x - BARN.L / 2 - 0.4, BARN.z - BARN.W / 2 - 0.5, BARN.L + 0.8, BARN.W + 1);
  c.fillStyle = 'rgba(196,22,44,.85)';
  for (const [px, pz] of PEACH) {
    c.beginPath();
    c.arc(px, pz, 1.9, 0, Math.PI * 2);
    c.fill();
  }
  return cv;
}

/** Tên chỗ đứng trong đảo (x, z, cao độ chân); null = không có tên riêng (chỉ hiện tên đảo) */
function placeAt(x, z, feet) {
  // cáp treo: trong ga / đang ngồi cabin (cao hơn mặt đất nhiều, dọc tuyến)
  for (const S of [CC.A, CC.B]) {
    const [lx, lz] = stL(S, x, z);
    if (lx > CC.xBack - 2.5 && lx < CC.xNose && Math.abs(lz) < CC.W + 0.6 && Math.abs(feet - S.P) < 2.5) return 'Ga cáp treo';
  }
  {
    const t = (x - CC.A.x) * CC.ux + (z - CC.A.z) * CC.uz,
      l = Math.abs(-(x - CC.A.x) * CC.uz + (z - CC.A.z) * CC.ux);
    if (t > CC.xNose - 2 && t < CC.L - CC.xNose + 2 && l < CC.hs + 2 && feet > hAt(x, z) + 4) return 'Trên cáp treo';
  }
  {
    const P = BOAT_PIER;
    if ((x > P.x0 - 1 && x < P.x1 + 9 && Math.abs(z - P.z) < 14) && feet > 0.8) return P.name;
  }
  if (x > MTN.x0 && x < MTN.x1 && z > MTN.z0 && z < MTN.z1) {
    const h = hAt(x, z);
    if (h < 0.2) return 'Dưới nước';
    if (Math.abs(x - HUT2.x) < HUT2.S + 0.1 && Math.abs(z - HUT2.z) < HUT2.S + 0.1) return 'Chòi ngắm cảnh';
    {
      const [lx, lz] = towerL(x, z);
      if (Math.abs(lx) < 4.1 && Math.abs(lz) < 4.1) return feet > TOWER.yG + 28 ? 'Đỉnh ' + TOWER.name : 'Trong ' + TOWER.name;
      if (lx > 3 && lx < 9.6 && Math.abs(lz) < 2.5 && feet > TOWER.yG + 25) return 'Sàn đua ' + TOWER.name;
      if (Math.abs(lx) < 5.6 && Math.abs(lz) < 5.6) return TOWER.name;
      const w = PAGODA.where(x, z);
      if (w) return { hall: 'Chính điện chùa Vân Sơn', yard: 'Sân chùa Vân Sơn', stair: 'Bậc đá lên chùa Vân Sơn', gate: 'Cổng tam quan chùa Vân Sơn' }[w];
      {
        const [sv, b] = zipL(x, z);
        if (sv > ZIP.sS - 3 && sv < ZIP.sS + 4 && Math.abs(b) < 6) return 'Trạm đích zipline';
        if (sv > 0 && sv < ZIP.sS && Math.abs(b) < 2.5 && feet > h + 3.5) return 'Trên zipline';
      }
    }
    if (Math.hypot(x - PEAK.x, z - PEAK.z) < 30) return 'Đỉnh núi';
    const ca = campArea(x, z);
    if (ca) return ca;
    {
      const d = Math.hypot(x - FALL.cx, z - FALL.cz);
      if (d < FALL.RW + 2) {
        if (z < FALL.cz && alcW(x, z) > 0.2 && d > FALL.RW - 2.6) return 'Hốc sau màn nước ' + FALL.name;
        return feet > FALL.YL + ALC.h + 6 ? 'Đỉnh ' + FALL.name : 'Chân ' + FALL.name;
      }
      const sq = stepQ(x, z, 1.6);
      if (sq) return 'Bậc đá xuống ' + FALL.name;
      for (const S of [FS.upper, FS.lower]) {
        const q = S && S.q(x, z, 4);
        if (q) return S == FS.upper && q.t > 0.85 ? 'Đỉnh ' + FALL.name : 'Suối ' + FALL.name;
      }
    }
    {
      const q = lakeQ(x, z),
        dx = x - DOCK.x,
        dz = z - DOCK.z,
        a = dx * Math.cos(DOCK.dir) + dz * Math.sin(DOCK.dir),
        b = -dx * Math.sin(DOCK.dir) + dz * Math.cos(DOCK.dir);
      if (a > -2 && a < DOCK.len + 1 && Math.abs(b) < DOCK.w / 2 + 1.5) return 'Bến thuyền hồ Núi Mây';
      if (q.e < 0) return 'Lội nước ' + LAKE.name;
      if (q.e < 25) return LAKE.name;
    }
    const tp = terracePlace(x, z, feet);
    if (tp) return tp;
    if (h < 2.4) return 'Bãi biển';
    const t = trailQ(x, z);
    if (t && t.d < 1.6) return 'Đường mòn';
    return null;
  }
  const dl = Math.hypot(x - LH.x, z - LH.z);
  if (dl < LH.R0 + 0.2) return feet > LH.yt - 0.6 ? 'Đỉnh hải đăng' : 'Trong hải đăng';
  const g = hAt(x, z),
    s = x - SUMMIT.x,
    lat = Math.abs(z - SUMMIT.z);
  if (lat < HW + 0.4) {
    if (s > T.sP1 && s < T.sP2 && feet < g - 1.5) return 'Trong hầm';
    if ((s > T.s0 && s <= T.sP1) || (s >= T.sP2 && s < T.sEnd)) return 'Lối vào hầm';
  }
  const q = branchNear(x, z);
  if (inHall(x, z) && Math.abs(feet - HALL.floor) < 2) return 'Sảnh Ga Hoàng Hôn';
  if (q && Math.abs(q.lat) < HW + 0.4 && feet < g - 1.5) return 'Hầm xuống Ga Hoàng Hôn';
  {
    const e = exitNear(x, z);
    if (e && Math.abs(e.lat) < HW + 0.4 && Math.abs(e.along) < 0.6) {
      if (e.t < EXIT_TP && feet < g - 1.5) return 'Hầm ra suối';
      if (e.t >= EXIT_TP) return 'Lối ra suối';
    }
  }
  {
    const e = cabNear(x, z);
    if (e && Math.abs(e.lat) < HW + 0.4 && Math.abs(e.along) < 0.6) {
      if (e.t < CAB_TP && feet < g - 1.5) return 'Hầm tới ga cáp treo';
      if (e.t >= CAB_TP) return 'Lối lên ga cáp treo';
    }
    const { u, v } = cabUV(x, z);
    if (u > CAB_U_TOP - 0.2 && u < CAB_U_END + 0.3 && v > CAB_LAND_V[0] - 0.3 && v < CAB_LAND_V[1] + 0.3) return 'Lối lên ga cáp treo';
  }
  {
    const e = hnNear(x, z);
    if (e && Math.abs(e.lat) < HN_HW + 0.4 && Math.abs(e.along) < 0.6) {
      if (e.t > HN.tFacHN && feet < g - 1.5) return feet < 0 ? 'Hầm dưới đáy biển' : 'Hầm sang ' + ISLE_NAMES.sw;
      if (e.t <= HN.tFacHN) return 'Lối vào hầm dưới biển';
    }
  }
  for (const B of BRIDGES) {
    const t = (x - B.A.x) * B.ux + (z - B.A.z) * B.uz,
      l = Math.abs((x - B.A.x) * B.uz - (z - B.A.z) * B.ux);
    if (t > 0 && t < B.L && l < 2 && feet > g + 0.3) return 'Trên cầu';
  }
  {
    const t = (x - BIG.A.x) * BIG.ux + (z - BIG.A.z) * BIG.uz,
      l = Math.abs((x - BIG.A.x) * BIG.uz - (z - BIG.A.z) * BIG.ux);
    if (t > 0 && t < BIG.L && l < BIG.HW + 0.6 && feet > g + 0.3) return 'Cầu đá vòm';
  }
  if (x < PIER.x0 + 0.5 && x > PIER.x1 - PIER.plat && Math.abs(z - PIER.z) < PIER.plat / 2 + 0.5 && feet > g + 0.3) return 'Cầu tàu';
  if (dl < 14) return 'Hải đăng';
  { const a = neArea(x, z, feet); if (a) return a; }
  if (inMill(x, z, feet)) return 'Trong nhà máy phát điện';
  if (Math.hypot(x - MILL.x, z - MILL.z) < 10) return 'Cối xay nước';
  if (Math.abs(x - BARN.x) < BARN.L / 2 && Math.abs(z - BARN.z) < BARN.W / 2) return 'Trong nhà kho';
  if (PEACH.some(([px, pz]) => Math.hypot(x - px, z - pz) < 3.2)) return 'Vườn đào';
  if (Math.abs(x - BARN.x) < BARN.L / 2 + 6 && Math.abs(z - BARN.z) < BARN.W / 2 + 6) return 'Nhà kho';
  if (Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 13) return 'Đỉnh núi';
  for (const t of GIANTS) if (Math.hypot(x - t.x, z - t.z) < t.crown * 0.7) return t.name;
  {
    const hb = harborArea(x, z);
    if (hb) return hb;
    if (BEACH_SETS.some((B) => Math.hypot(x - B.x, z - B.z) < 9) && g < 3) return 'Bãi tắm';
  }
  {
    const hn = honNgocArea(x, z, feet);
    if (hn) return hn;
  }
  if (Math.hypot(x - 150, z) > 185 && isletsAt(x, z) > -0.5) {
    return null;
  }
  const R = routeAt(x, z);
  if (R && pathDist(x, z) < R.width / 2 + 1.2) return R.type == STREAM ? 'Bên suối' : R.type == DIRT ? 'Đường mòn' : 'Đường đá';
  if (g < 2.4) return g < 0.2 ? 'Dưới nước' : 'Bãi biển';
  return null;
}

/** Tên khu vực tại chỗ đứng, ghép tên đảo: "Đường mòn · Đảo Hoàng Hôn" (chỉ tên đảo nếu chỗ đó không có tên riêng) */
export function areaAt(x, z, feet) {
  const p = placeAt(x, z, feet),
    I = islandAt(x, z);
  if (!I) return p || 'Biển';
  return p ? p + ' · ' + I.name : I.name;
}
