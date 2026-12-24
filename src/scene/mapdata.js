/* Dữ liệu cho bản đồ nhỏ khi đi bộ: nướng ảnh nền 2D (độ cao tô màu + đường đồng mức + đường, cầu, suối, hầm)
 * một lần theo từng lát nhỏ (không giật khung hình), danh sách mốc và tên khu vực tại vị trí người đi. */
import { ISLETS, hAt, isletsAt } from './terrain.js';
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

const HW = T.W / 2;
/** Vùng bản đồ (m) và độ phân giải ảnh nền */
export const MAP = { x0: -350, x1: 740, z0: -1040, z1: 240, ppm: 2 };
const GS = 1; // lưới độ cao 1m
/** Ảnh nền thứ hai: Đảo núi lớn (tây nam xa), lưới độ cao 2 m */
export const MAP2 = { x0: MTN.x0, x1: MTN.x1, z0: MTN.z0, z1: MTN.z1, ppm: 2, gs: 2 };

/** Các mốc (icon Tabler) */
export const LANDMARKS = [
  { x: SUMMIT.x, z: SUMMIT.z, ic: 'home', name: 'Chòi đỉnh núi' },
  { x: LH.x, z: LH.z, ic: 'building-lighthouse', name: 'Hải đăng' },
  { x: MILL.x, z: MILL.z, ic: 'windmill', name: 'Cối xay nước' },
  { x: PIER.x1, z: PIER.z, ic: 'anchor', name: 'Cầu tàu' },
  { x: SUMMIT.x + T.sP2, z: SUMMIT.z, ic: 'building-tunnel', name: 'Cửa hầm dưới' },
  { x: SUMMIT.x + T.s0, z: SUMMIT.z, ic: 'building-tunnel', name: 'Lối xuống hầm (đỉnh)' },
  { x: exitAt(EXIT_TP).x, z: exitAt(EXIT_TP).z, ic: 'building-tunnel', name: 'Cửa hầm ra suối' },
  { x: cabAt(CAB_TP).x, z: cabAt(CAB_TP).z, ic: 'building-tunnel', name: 'Cửa hầm ga cáp treo' },
  { x: (BIG.A.x + BIG.B.x) / 2, z: (BIG.A.z + BIG.B.z) / 2, ic: 'building-bridge-2', name: 'Cầu đá vòm' },
  { x: BIG.B.x, z: BIG.B.z, ic: 'anchor', name: 'Bãi đáp đảo đông bắc' },
  { x: BARN.x, z: BARN.z, ic: 'building-warehouse', name: 'Nhà kho' },
  { x: CC.A.x, z: CC.A.z, ic: 'aerial-lift', name: CC.A.name },
  { x: CC.B.x, z: CC.B.z, ic: 'aerial-lift', name: CC.B.name },
  { x: HUT2.x, z: HUT2.z, ic: 'building-pavilion', name: HUT2.name },
  ...SIGNS.map((s) => ({ x: s.x, z: s.z, ic: 'directions', name: s.name, small: true })),
];
/** Đường vẽ đè lên bản đồ nhỏ mỗi khung (không phụ thuộc vùng ảnh nền): tuyến cáp treo 2 làn */
export const LINES = [-1, 1].map((sd) => ({
  col: '#e8463a',
  w: 1.6,
  dash: [5, 3],
  pts: CC.line.map((p) => ({ x: p.x - CC.uz * CC.hs * sd, z: p.z + CC.ux * CC.hs * sd })),
}));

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
        c.strokeStyle = '#c9a06a';
        c.lineWidth = 2;
        c.stroke();
      }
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
  // cầu tàu
  line(PIER.x0, PIER.z, PIER.x1, PIER.z);
  stroke('rgba(30,20,12,.6)', PIER.w + 0.9);
  stroke('#a57a4e', PIER.w);
  // chân hải đăng, chòi, nhà cối xay
  c.setLineDash([]);
  c.fillStyle = '#f4f1ea';
  c.beginPath();
  c.arc(LH.x, LH.z, LH.R0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#9a7a55';
  c.fillRect(SUMMIT.x - 2.6, SUMMIT.z - 2.6, 5.2, 5.2);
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

/** Tên khu vực tại chỗ đứng (x, z, cao độ chân) */
export function areaAt(x, z, feet) {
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
  if (x > MTN.x0 && x < MTN.x1 && z > MTN.z0 && z < MTN.z1) {
    const h = hAt(x, z);
    if (h < 0.2) return 'Dưới nước';
    if (Math.abs(x - HUT2.x) < HUT2.S + 0.1 && Math.abs(z - HUT2.z) < HUT2.S + 0.1) return HUT2.name;
    if (Math.hypot(x - PEAK.x, z - PEAK.z) < 30) return 'Đỉnh Đảo núi lớn';
    if (h < 2.4) return 'Bãi biển Đảo núi lớn';
    const t = trailQ(x, z);
    if (t && t.d < 1.6) return 'Đường mòn Đảo núi lớn';
    return MTN.name;
  }
  const dl = Math.hypot(x - LH.x, z - LH.z);
  if (dl < LH.R0 + 0.2) return feet > LH.yt - 0.6 ? 'Đỉnh hải đăng' : feet < LH.yb + 1 ? 'Tầng hầm hải đăng' : 'Trong hải đăng';
  const g = hAt(x, z),
    s = x - SUMMIT.x,
    lat = Math.abs(z - SUMMIT.z);
  if (lat < HW + 0.4) {
    if (s > T.sP1 && s < T.sP2 && feet < g - 1.5) return 'Trong hầm';
    if ((s > T.s0 && s <= T.sP1) || (s >= T.sP2 && s < T.sEnd)) return 'Lối vào hầm';
  }
  const q = branchNear(x, z);
  if (q && Math.abs(q.lat) < HW + 0.4 && feet < g - 1.5) return 'Hầm nhánh tới hải đăng';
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
  if (inMill(x, z, feet)) return 'Trong nhà máy phát điện';
  if (Math.hypot(x - MILL.x, z - MILL.z) < 10) return 'Cối xay nước';
  if (Math.abs(x - BARN.x) < BARN.L / 2 && Math.abs(z - BARN.z) < BARN.W / 2) return 'Trong nhà kho';
  if (PEACH.some(([px, pz]) => Math.hypot(x - px, z - pz) < 3.2)) return 'Vườn đào';
  if (Math.abs(x - BARN.x) < BARN.L / 2 + 6 && Math.abs(z - BARN.z) < BARN.W / 2 + 6) return 'Nhà kho';
  if (Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 13) return 'Đỉnh núi';
  if (Math.hypot(x - 150, z) > 185 && isletsAt(x, z) > -0.5) {
    const I = ISLETS.filter((q) => q.walk).sort((a, b) => Math.hypot(x - a.x, z - a.z) / a.r - Math.hypot(x - b.x, z - b.z) / b.r)[0];
    return I.id == 'sw' ? 'Đảo nhỏ tây nam' : 'Đảo đông bắc';
  }
  const R = routeAt(x, z);
  if (R && pathDist(x, z) < R.width / 2 + 1.2) return R.type == STREAM ? 'Bên suối' : R.type == DIRT ? 'Đường mòn' : 'Đường đá';
  if (g < 2.4) return g < 0.2 ? 'Dưới nước' : 'Bãi biển';
  return 'Đảo chính';
}
