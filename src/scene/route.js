/* Tuyến đường mòn trên đảo (chỉ mặt bằng XZ) + trường khoảng cách để đào rãnh, tô màu đất, tránh cây/cỏ.
 * Không phụ thuộc terrain.js (terrain.js dùng module này để tính độ cao); vòng đường mòn theo đường đồng mức
 * tính từ độ cao gốc (height.js). Suối cũng là một "tuyến" (đào lòng suối, không trải mặt đường). */
import * as THREE from 'three';
import { PLAT as SUMMIT_Y, SUMMIT, hBase } from './height.js';
import { BARN, BARN_PATH, PEACH } from './barnsite.js';
import { GIANTS, giantCrownR, giantRootR } from './giantsite.js';
import { HARBOR_ROAD, harborClear } from './harborsite.js';
import { meander, tagBends } from './meander.js';
export { SUMMIT };

/** Hải đăng trên đỉnh núi đảo chính (thay chòi gỗ cũ): lệch tây 2.5 m khỏi tâm nền đỉnh, chừa miệng rãnh bậc đá lên từ hầm chính
 * (phía đông, s0 = 4.6). Trước ở sườn tây bắc (60, -58), tầng hầm nối hầm nhánh — hầm nhánh nay lên Ga Hoàng Hôn. */
export const LIGHTHOUSE = { x: 147.5, z: 0 };
/** Hải đăng leo được: thân bê tông rỗng, cầu thang xoắn quanh cột giữa, cửa ra vào ở sàn trệt.
 * Góc a đo trong mặt x-z: x = cos a, z = sin a. Bậc i chiếm góc [a0 + iΔ, a0 + (i+1)Δ], mặt bậc ở yb + rise*(i+1).
 * Sân đá quanh chân tháp (tới bán kính RT, lan can sắt) cao yS; ngưỡng cửa cao hơn sân một bậc 0.12 m. */
export const LH = (() => {
  const rise = 0.18,
    per = 16, // bậc mỗi vòng
    dA = (Math.PI * 2) / per,
    aDoor = Math.PI, // cửa ra vào hướng tây: ra sân, đón hai đường mòn lên đỉnh từ phía tây
    a0 = aDoor + 0.5 * dA, // bậc đầu ngay sau cửa (trên đầu cửa là bậc 15 ở +2.88 m)
    yS = SUMMIT_Y + 0.12, // mặt sân đá
    yD = yS + 0.12, // sàn trệt = sàn cửa (một bậc đá ngoài cửa xuống sân)
    yb = yD,
    N = 122,
    yt = yb + rise * N; // sàn phòng đèn
  return {
    ...LIGHTHOUSE,
    rise,
    per,
    dA,
    a0,
    N,
    yb,
    yt,
    yD,
    yS,
    aDoor,
    tun: false, // chân tháp không còn lối hầm
    aTun: 0,
    aBal: Math.PI, // cửa ra ban công: hướng tây (nhìn ra biển)
    R0: 4.0, // bán kính ngoài ở chân
    R1: 3.0, // bán kính ngoài ở đỉnh thân
    RI: 2.4, // lòng tháp
    RC: 0.35, // cột giữa
    RG: 2.62, // vách kính phòng đèn
    RB: 3.85, // mép ban công
    RT: 6.2, // mép ngoài sân đá quanh chân (lan can)
    doorW: 1.2,
    doorH: 2.2,
    hole: 7, // số bậc cuối có lỗ sàn phòng đèn phía trên
  };
})();
/** Độ cao mặt bậc i (0..N-1) */
export const lhStep = (i) => LH.yb + LH.rise * (i + 1);
/** Hầm nhánh: từ hành lang hầm chính (s = 52) rẽ về phía nam rồi chạy ngầm sang tây (trước vào tầng hầm hải đăng cũ ở (60, -58)) */
export const BRANCH = {
  sJ: 52,
  pts: [
    [202, -1.45],
    [202, -8],
    [200.5, -15],
    [194, -22.5],
    [183, -30],
    [168, -37.5],
    [150, -44.5],
    [130, -50],
    [110, -54],
    [90, -57.2],
    // từ đây (sau ngã ba hầm cáp t = 114) rẽ phải lên bắc, xuống dốc đều tới cửa sau sảnh Ga Hoàng Hôn (stationhallsite.js)
    [84.6, -65.6],
    [85.4, -76],
    [89.6, -86.2],
    [94.4, -94.6],
    [96.3, -99.8],
    [96.6, -104.55], // lọt vào giữa bề dày tường sau sảnh ga (mặt ngoài z = −104.28)
  ],
  yEnd: 7.4, // sàn cuối hầm nhánh = sàn sảnh ga = mặt sân ga (TOR 6.45 + 0.95)
  Lref: 162.406, // chiều dài đường tâm cũ (tới tầng hầm hải đăng cũ): sàn đoạn đầu giữ nguyên độ dốc cũ (ngã ba hầm cáp t = 114)
  tK: 118, // sau quãng này sàn dốc đều xuống sảnh ga
};
/** Sàn hầm nhánh tại quãng t (L: chiều dài đường tâm hiện tại, F0: sàn ở ngã ba hầm chính) */
export function branchFloor(t, L, F0) {
  const B = BRANCH,
    k = (u) => F0 + (B.yEnd - F0) * Math.min(1, Math.max(0, (u - 4) / (B.Lref - 8)));
  if (t <= B.tK) return k(t);
  const fK = k(B.tK);
  return fK + (B.yEnd - fK) * Math.min(1, (t - B.tK) / (L - 1.2 - B.tK));
}

/** Bãi đáp của cầu đá vòm trên Đảo xa đông bắc: điểm mép nước + hướng vào trong đảo (đơn vị).
 * Địa hình quanh đây được san thành bãi cát thoải (terrain.js); cầu đá đi từ đảo chính tới đây. */
export const LAND = (() => {
  const x = 341.9,
    z = -490.5,
    cx = 430,
    cz = -720,
    l = Math.hypot(cx - x, cz - z);
  return { x, z, ix: (cx - x) / l, iz: (cz - z) / l };
})();
/** toạ độ thế giới từ (s: vào trong đảo, l: sang ngang) quanh bãi đáp */
export const landPt = (s, l) => [LAND.x + LAND.ix * s - LAND.iz * l, LAND.z + LAND.iz * s + LAND.ix * l];
/** điểm đầu cầu trên đảo chính (bờ bắc, phía đông cửa suối) */
export const BIG_A = { x: 205.8, z: -137 };

/** 1 = đường đất, 2 = đường lát đá, 3 = suối */
export const DIRT = 1,
  STONE = 2,
  STREAM = 3;

/** Vòng đường mòn quanh núi ở độ cao H: bán kính theo góc (đường đồng mức), làm mượt */
function ring(H, win, N = 120) {
  const R = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    let r = 8;
    while (r < 200 && hBase(SUMMIT.x + Math.cos(a) * r, SUMMIT.z + Math.sin(a) * r) > H) r += 0.5;
    R.push(r);
  }
  return R.map((_, i) => {
    let s = 0;
    for (let k = -win; k <= win; k++) s += R[(i + k + N) % N];
    const r = s / (2 * win + 1),
      a = (i / N) * Math.PI * 2;
    const x = SUMMIT.x + Math.cos(a) * r,
      z = SUMMIT.z + Math.sin(a) * r;
    return [x, z];
  });
}

/* Suối: từ mạch nước ở vách đá sườn bắc chảy thẳng xuống biển (đi theo hướng dốc nhất của địa hình đã làm mượt) */
export const SPRING = { x: 165, z: -42 };
function streamPts() {
  const hs = (x, z) => {
    let s = 0;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) s += hBase(x + i * 3, z + j * 3);
    return s / 25;
  };
  let x = SPRING.x,
    z = SPRING.z,
    dx = 0,
    dz = 0;
  const P = [[x, z]];
  for (let k = 0; k < 400; k++) {
    const e = 0.5,
      gx = (hs(x + e, z) - hs(x - e, z)) / (2 * e),
      gz = (hs(x, z + e) - hs(x, z - e)) / (2 * e),
      g = Math.hypot(gx, gz) || 1;
    dx = dx * 0.75 - (gx / g) * 0.25;
    dz = dz * 0.75 - (gz / g) * 0.25;
    const l = Math.hypot(dx, dz);
    x += (dx / l) * 1.5;
    z += (dz / l) * 1.5;
    if (k % 4 == 3) P.push([x, z]);
    if (hBase(x, z) < -2.5) break;
  }
  return P;
}

/* Đường hầm: từ chân núi phía đông (+x) vào trong núi, bậc đá thẳng lên đỉnh cạnh chòi.
 * Trục là đường thẳng z = SUMMIT.z; s = khoảng cách tới tâm đỉnh theo +x. */
export const TUNNEL = {
  W: 3.2, // rộng lòng hầm (m)
  s0: 4.6, // đầu bậc trên (sát nền đỉnh)
  sStair: 48, // chân cầu thang trong núi
  sP1: 16, // cửa hầm trên (phía đỉnh)
  sP2: 74, // cửa hầm dưới (sườn núi)
  sEnd: 91, // cuối rãnh dẫn vào cửa dưới (gặp mặt đất)
  rise: 0.19,
  run: 0.28,
};

const DEFS = [
  {
    type: DIRT,
    width: 1.7,
    cut: 0.28,
    // từ bãi cát phía tây nam (gần chỗ đứng) vòng lên đỉnh theo sườn nam
    pts: [
      [0, 36],
      [14, 39],
      [28, 43],
      [42, 37],
      [54, 31],
      [66, 39],
      [78, 49],
      [92, 43],
      [104, 51],
      [116, 45],
      [126, 41],
      [133, 34],
      [128, 26],
      [135, 19],
      [141, 11],
      [142.4, 5.2], // tới mép sân đá hải đăng
    ],
  },
  {
    type: STONE,
    width: 2.1,
    cut: 0.18,
    // từ bãi phía tây bắc, đi ngang hải đăng, rồi bậc đá lên đỉnh
    pts: [
      [18, -48],
      [28, -54],
      [40, -55],
      [50, -50],
      [58, -48.5],
      [68, -46],
      [80, -41],
      [92, -45],
      [104, -37],
      [115, -30],
      [124, -22],
      [132, -14],
      [139, -7],
      [141.6, -3.9], // tới mép sân đá hải đăng
    ],
  },
  // vòng thấp (~13m) và vòng giữa (~32m) quanh núi
  { type: DIRT, width: 1.4, cut: 0.22, closed: true, pts: ring(13, 4) },
  { type: DIRT, width: 1.3, cut: 0.2, closed: true, pts: ring(32, 4) },
  // nhánh xuống cầu gỗ ra biển (tây)
  {
    type: DIRT,
    width: 1.3,
    cut: 0.2,
    pts: [
      [53, -17],
      [45, -14.5],
      [37, -12.8],
      [28.5, -12],
      [24.6, -12], // tới đầu ván cầu tàu (props.js: mặt cát gặp mặt sàn ~x 23.5)
    ],
  },
  // nhánh xuống bãi biển phía nam
  {
    type: DIRT,
    width: 1.3,
    cut: 0.2,
    pts: [
      [151, 118],
      [149, 130],
      [147, 142],
      [146, 152],
      [146, 160],
    ],
  },
  // nhánh nối vòng giữa với vòng thấp phía bắc (dọc bờ suối, xuống nhà guồng nước)
  {
    type: DIRT,
    width: 1.2,
    cut: 0.2,
    // đầu trên nối vào vòng giữa phía đông cửa hầm ra suối, đi vòng ngoài tường rãnh (cách chân tường >= 2m)
    pts: [
      [182.2, -43.6],
      [182.5, -49],
      [181, -55.5],
      [179.4, -61.5],
      [178.5, -67],
      [177.9, -71.5],
      [176.4, -75.6],
      [174.6, -78.6],
    ],
  },
  // lối đá lát từ sân ngoài cửa hầm ra suối, dọc bờ đông suối xuống tới bậc cửa nhà guồng nước (bậc đá chỗ dốc, paths.js)
  {
    type: STONE,
    width: 1.5,
    cut: 0.12,
    paved: true,
    pts: [
      [173.42, -65.9],
      [173.6, -69],
      [174.0, -74],
      [174.3, -80],
      [174.2, -86],
      [173.8, -92],
      [173.3, -98],
      [172.6, -103],
      [171.8, -107],
      [171.35, -109.7],
    ],
  },
  // nhánh tới cửa hầm phía đông
  {
    type: DIRT,
    width: 1.4,
    cut: 0.2,
    pts: [
      [275, 12],
      [266, 8],
      [256, 4],
      [247, 1],
      [241.5, 0],
    ],
  },
  // nhánh ra đầu cầu sang đảo nhỏ (tây nam)
  {
    type: DIRT,
    width: 1.3,
    cut: 0.2,
    pts: [
      [28, 43],
      [21, 50],
      [14, 56],
      [8, 60.5],
      [3.5, 64.4],
      [-0.1, 67.4], // tới mép ván đầu cầu (bridges.js: A ~ (0.02, 67.33))
    ],
  },
  // cầu đá vòm sang Đảo xa đông bắc: từ vòng thấp xuống đầu cầu ở bờ bắc (rộng 3.4m: đủ cho ô tô chạy)
  {
    type: DIRT,
    width: 3.4,
    cut: 0.15,
    pts: [
      [180.8, -95.6],
      [188, -104],
      [195, -115.5],
      [201, -126.5],
      [205.4, -136],
    ],
  },
  // trên Đảo xa đông bắc: từ đầu cầu qua bãi đáp rồi đường đá zíc zắc lên sườn núi một đoạn
  {
    type: STONE,
    width: 2.0,
    cut: 0,
    far: true,
    pts: [
      [24, 0],
      [44, 1],
      [58, -9],
      [66, -24],
      [79, -30],
      [92, -16],
      [100, 2],
      [112, 14],
      [126, 8],
    ].map(([s, l]) => landPt(s, l)),
  },
  // lối nhỏ tới cửa nhà kho (sườn tây nam)
  { type: DIRT, width: 1.2, cut: 0.06, pts: BARN_PATH },
  // lối ra bờ suối từ hầm (streamexit.js): bờ tây sau phiến đá bước qua suối lên vòng giữa; sân lát ngoài cửa sang lối dọc bờ đông
  {
    type: DIRT,
    width: 1.2,
    cut: 0.15,
    pts: [
      [167.3, -65.3],
      [163.5, -64.7],
      [159.5, -62.7],
      [155.8, -59.7],
      [152.8, -56.3],
      [150.6, -53.1],
      [150.1, -51],
    ],
  },
  {
    type: DIRT,
    width: 1.1,
    cut: 0.12,
    pts: [
      [175.3, -64.6],
      [176.8, -65.2],
      [178.6, -65.7],
    ],
  },
  // nhánh từ đường mòn chính (sườn tây nam) lên lối vào sau ga cáp treo (cablecar.js)
  {
    type: DIRT,
    width: 1.5,
    cut: 0.12,
    pts: [
      [70.3, 62.3],
      [66.5, 66],
      [62.6, 69.4],
      [59.6, 71.6],
    ],
  },
  // đường nhựa từ bến cảng (harborsite.js) lên vòng đường mòn ngoài: nền san trong harborGround, mặt nhựa dựng ở harbor.js
  { type: DIRT, width: 4.8, cut: 0, ribbon: false, road: true, pts: HARBOR_ROAD },
  { type: STREAM, width: 1.5, cut: 0.75, pts: streamPts(), ribbon: false },
];

/* ---- Suối uốn khúc (meander.js): đường dốc nhất ở trên chỉ là "thung lũng"; tim suối uốn lượn trong đó.
 * Neo (độ lệch 0): mạch nước + chỗ vòng giữa cắt qua (s < 10), bậc đá + phiến đá bước qua ở lối ra hầm (s ~23.5),
 * chỗ vòng thấp cắt qua (s ~60.7), guồng nước + nhà cối (s ~72). Không dời tim suối tới gần đường mòn chạy dọc bờ / nhà cối. */
const STREAM_DEF = DEFS.find((d) => d.type == STREAM);
/** điểm neo trên đường gốc (dùng lại để tìm quãng s mới) */
export const STREAM_PINS = {};
{
  const base = new THREE.CatmullRomCurve3(
    STREAM_DEF.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  );
  const bl = base.getLength(),
    dense = [];
  for (let i = 0, n = Math.ceil(bl / 0.5); i <= n; i++) {
    const q = base.getPointAt(i / n);
    dense.push([q.x, q.z]);
  }
  const atS = (s) => {
    const q = base.getPointAt(Math.min(1, s / bl));
    return { x: q.x, z: q.z };
  };
  STREAM_PINS.exit = atS(23.5);
  STREAM_PINS.ring = atS(60.7);
  STREAM_PINS.mill = atS(72);
  // tuyến khác gần suối (bỏ đảo xa): tim suối cách mép đường >= 2.6 m (lòng 0.75 + bờ), trừ chỗ cắt ngang (đã neo)
  const near = [];
  for (const d of DEFS) {
    if (d == STREAM_DEF || d.far) continue;
    for (let i = 0; i < d.pts.length - 1 + (d.closed ? 1 : 0); i++) {
      const a = d.pts[i],
        b = d.pts[(i + 1) % d.pts.length],
        n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
      for (let k = 0; k < n; k++) {
        const x = a[0] + ((b[0] - a[0]) * k) / n,
          z = a[1] + ((b[1] - a[1]) * k) / n;
        if (x > 135 && x < 200 && z > -170 && z < -30) near.push([x, z, d.width / 2 + 2.6]);
      }
    }
  }
  const ok = (x, z) => {
    for (const [px, pz, r] of near) if (Math.abs(px - x) < r && Math.abs(pz - z) < r && Math.hypot(px - x, pz - z) < r) return false;
    if (Math.abs(x - 170.45) < 4.2 && Math.abs(z + 113.6) < 4.8) return false; // nhà cối nước
    return true;
  };
  const M = meander(dense, {
    seed: 7311,
    amp: 5.2,
    lobe: [12, 19],
    rmin: 3.2,
    pinStart: 10,
    pinEnd: -8,
    pins: [
      { ...STREAM_PINS.exit, r: 3.5, ramp: 5 },
      { ...STREAM_PINS.ring, r: 2.5, ramp: 4 },
      { ...STREAM_PINS.mill, r: 4.5, ramp: 5 },
    ],
    h: hBase,
    maxClimb: 0.9,
    ok,
  });
  STREAM_DEF.pts = M.pts;
}

/** Các tuyến đã lấy mẫu đều: { type, width, cut, pts: [{x,z,tx,tz,s}], len } */
export const ROUTES = DEFS.map((d) => {
  const curve = new THREE.CatmullRomCurve3(
    d.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    !!d.closed,
    'centripetal',
  );
  const len = curve.getLength(),
    n = Math.ceil(len / 0.25);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      p = curve.getPointAt(u),
      t = curve.getTangentAt(u);
    const tl = Math.hypot(t.x, t.z) || 1;
    pts.push({ x: p.x, z: p.z, tx: t.x / tl, tz: t.z / tl, s: u * len });
  }
  return { ...d, pts, len };
});
export const STREAM_R = ROUTES.find((r) => r.type == STREAM);
/* mỗi mẫu suối: ex = đất phải khắc thêm (tim suối dời lên sườn), k / b = độ cong / độ gắt khúc cua (bãi bồi trong, bờ lở ngoài) */
{
  const C = STREAM_DEF.pts;
  let j = 0;
  for (const p of STREAM_R.pts) {
    while (j < C.length - 1 && Math.hypot(C[j + 1][0] - p.x, C[j + 1][1] - p.z) <= Math.hypot(C[j][0] - p.x, C[j][1] - p.z)) j++;
    p.ex = Math.min(1.1, C[j][2] || 0);
  }
  tagBends(STREAM_R.pts, 8, 10);
}
/** quãng s mới (theo suối đã uốn) của điểm neo */
const sOf = (q) => STREAM_R.pts.reduce((b, p) => (Math.hypot(p.x - q.x, p.z - q.z) < Math.hypot(b.x - q.x, b.z - q.z) ? p : b)).s;
/** quãng s trên suối của guồng nước / bậc đá lối ra hầm */
export const STREAM_S = { mill: sOf(STREAM_PINS.mill), exit: sOf(STREAM_PINS.exit) };
/** tuyến ở đảo xa (ngoài trường khoảng cách): để trống cây/cỏ/đá dọc tuyến bằng các hình chữ nhật */
const FAR_RECTS = [];
for (const R of ROUTES.filter((r) => r.far))
  for (let i = 0; i + 8 < R.pts.length; i += 8) {
    const a = R.pts[i],
      b = R.pts[i + 8];
    FAR_RECTS.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.6, hz: R.width / 2 + 0.6, rot: Math.atan2(b.z - a.z, b.x - a.x) });
  }

/* ---- Trường khoảng cách (ô 0.5m) phủ cả đảo: khoảng cách + tuyến gần nhất + mẫu gần nhất ---- */
const X0 = -150,
  Z0 = -260,
  CELL = 0.5,
  NX = 1120,
  NZ = 1040,
  RAD = 7;
const DIST = new Float32Array(NX * NZ).fill(99);
const IDX = new Uint8Array(NX * NZ); // chỉ số tuyến + 1
const SMP = new Uint16Array(NX * NZ); // chỉ số mẫu trên tuyến
// suối được ưu tiên trong 0.8m quanh lòng suối (chỗ đường cắt ngang suối vẫn giữ lòng suối)
const PRI = (R, d) => (R.type == STREAM ? d - 0.8 : d);
const pri = new Float32Array(NX * NZ).fill(99);
ROUTES.forEach((R, ri) => {
  const rc = Math.ceil(RAD / CELL);
  R.pts.forEach((p, pi) => {
    const ci = Math.round((p.x - X0) / CELL),
      cj = Math.round((p.z - Z0) / CELL);
    for (let j = cj - rc; j <= cj + rc; j++) {
      if (j < 0 || j >= NZ) continue;
      for (let i = ci - rc; i <= ci + rc; i++) {
        if (i < 0 || i >= NX) continue;
        const d = Math.hypot(X0 + i * CELL - p.x, Z0 + j * CELL - p.z),
          k = j * NX + i,
          q = PRI(R, d);
        if (q < pri[k]) {
          pri[k] = q;
          DIST[k] = d;
          IDX[k] = ri + 1;
          SMP[k] = pi;
        }
      }
    }
  });
});
const cellK = (x, z) => {
  const i = Math.round((x - X0) / CELL),
    j = Math.round((z - Z0) / CELL);
  return i < 0 || j < 0 || i >= NX || j >= NZ ? -1 : j * NX + i;
};
/** Khoảng cách (m) tới tâm đường gần nhất (nội suy song tuyến), tối đa ~7m */
export function pathDist(x, z) {
  const fx = (x - X0) / CELL,
    fz = (z - Z0) / CELL,
    i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return 99;
  const u = fx - i,
    v = fz - j,
    k = j * NX + i;
  return (DIST[k] * (1 - u) + DIST[k + 1] * u) * (1 - v) + (DIST[k + NX] * (1 - u) + DIST[k + NX + 1] * u) * v;
}
/** Tuyến gần nhất (null nếu không gần tuyến nào) */
export function routeAt(x, z) {
  const k = cellK(x, z);
  return k < 0 || DIST[k] >= RAD || !IDX[k] ? null : ROUTES[IDX[k] - 1];
}
/** Mẫu gần nhất trên tuyến gần nhất */
export function sampleAt(x, z) {
  const k = cellK(x, z);
  return k < 0 || !IDX[k] ? null : ROUTES[IDX[k] - 1].pts[SMP[k]];
}
/** Loại đường gần nhất (0 nếu không gần đường nào) */
export function pathType(x, z) {
  const R = routeAt(x, z);
  return R ? R.type : 0;
}
export const routeOf = (type) => ROUTES.find((r) => r.type == type);

/** Độ sâu rãnh đường / lòng suối tại (x,z) */
export function pathCut(x, z) {
  const d = pathDist(x, z);
  if (d > 6) return 0;
  const R = routeAt(x, z);
  if (!R) return 0;
  const a = R.width * 0.5;
  if (R.type == STREAM) return streamCut(R, x, z, d, a);
  if (d > 4.5) return 0;
  const t = Math.min(1, Math.max(0, (d - a) / 1.4));
  return R.cut * (1 - t * t * (3 - 2 * t));
}

/** lòng suối hình máng; mạch nước bắt đầu nông rồi sâu dần. Ở khúc cua: lạch sâu dồn ra phía ngoài, bờ ngoài dốc đứng
 * (bờ lở, hẹp), bờ trong thoải rộng (bãi bồi). ex: đất cao hơn tim gốc khi tim suối dời lên sườn -> khắc thêm, bờ ra mặt đất tự nhiên */
function streamCut(R, x, z, d, a) {
  const p = sampleAt(x, z),
    k = Math.min(1, 0.25 + p.s / 10),
    b = p.b || 0,
    side = (x - p.x) * -p.tz + (z - p.z) * p.tx, // + : phía pháp tuyến trái
    inner = b > 0.05 && side * p.k > 0,
    dd = Math.max(0, d + (b > 0.05 ? (inner ? 0.3 : -0.3) * b : 0)), // lạch sâu lệch ra ngoài
    wb = 2.2 * (inner ? 1 + 0.8 * b : 1 - 0.5 * b),
    t = Math.min(1, Math.max(0, (dd - a) / wb)),
    c = Math.min(1, dd / a);
  let cut = R.cut * k * (dd < a ? 1 - 0.45 * c * c : 0.55 * (1 - t * t * (3 - 2 * t)));
  // bãi bồi: phía trong khúc cua nâng nhẹ gần mép nước (sỏi lộ ra trên mặt nước)
  if (inner && dd > a * 0.7) cut -= 0.1 * b * Math.min(1, (dd - a * 0.7) / 0.6) * (1 - t);
  if (p.ex > 0.01) {
    const w0 = a + 0.25,
      w1 = w0 + (inner ? 2.4 + p.ex * 1.6 : 0.7 + p.ex * 0.5);
    cut += p.ex * (1 - ss01(w0, w1, d));
  }
  return Math.max(0, cut);
}
const ss01 = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---- Vùng để trống khác (không cây / cỏ / đá): rãnh + cửa hầm, nhà guồng nước, đầu cầu ---- */
export const CLEAR_RECTS = []; // { x, z, hx, hz, rot } (hình chữ nhật quay)
/** hàm chừa trống thêm (module khác: đường mòn đảo xa...): f(x, z, pad) -> true nếu phải để trống */
export const CLEAR_FNS = [harborClear]; // bến cảng: bãi, cầu tàu, kè
export const CLEAR_CIRCLES = []; // { x, z, r }
{
  const T = TUNNEL;
  CLEAR_RECTS.push({
    x: SUMMIT.x + (T.s0 + T.sP1 + 2) / 2,
    z: SUMMIT.z,
    hx: (T.sP1 + 2 - T.s0) / 2,
    hz: T.W / 2 + 2.4,
    rot: 0,
  });
  CLEAR_RECTS.push({
    x: SUMMIT.x + (T.sP2 - 3 + T.sEnd + 3) / 2,
    z: SUMMIT.z,
    hx: (T.sEnd - T.sP2 + 6) / 2,
    hz: T.W / 2 + 3,
    rot: 0,
  });
  // nhà guồng nước + guồng + giá đỡ; vách đá mạch nước
  CLEAR_RECTS.push({ x: 169.3, z: -113.6, hx: 4.6, hz: 4.4, rot: 0 });
  CLEAR_CIRCLES.push({ x: SPRING.x, z: SPRING.z + 1.6, r: 3.6 });
  // nhà kho + sân trước cửa; gốc đào (tán đào không chen cây khác, đất dưới gốc rải cánh hoa)
  CLEAR_RECTS.push({ x: BARN.x - 0.6, z: BARN.z, hx: BARN.L / 2 + 1.6, hz: BARN.W / 2 + 0.7, rot: 0 });
  for (const [x, z] of PEACH) CLEAR_CIRCLES.push({ x, z, r: 2.8 });
  // gốc cây cổ thụ (giants.js): đất trống quanh gốc, rễ nổi
  for (const g of GIANTS) CLEAR_CIRCLES.push({ x: g.x, z: g.z, r: giantRootR(g) });
}
/** Vườn đào: không mọc cây khác (cây lớn, cây gãy, gốc cây) trong bán kính cụm + tán */
const GROVE = (() => {
  const x = PEACH.reduce((s, p) => s + p[0], 0) / PEACH.length,
    z = PEACH.reduce((s, p) => s + p[1], 0) / PEACH.length;
  return { x, z, r: Math.max(...PEACH.map((p) => Math.hypot(p[0] - x, p[1] - z))) + 5.5 };
})();
export const noTree = (x, z) => Math.hypot(x - GROVE.x, z - GROVE.z) < GROVE.r || GIANTS.some((g) => Math.hypot(x - g.x, z - g.z) < giantCrownR(g));
/** Có nên để trống (không cây/cỏ) tại (x,z)? `pad`: khoảng đệm thêm (m) ngoài mép đường */
export function isClear(x, z, pad = 0.6, summit = true) {
  const d = pathDist(x, z);
  if (d < 99) {
    const R = routeAt(x, z);
    if (R && d < R.width * 0.5 + pad + (R.type == STREAM ? 0.8 : 0)) return true;
  }
  if (summit && Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < SUMMIT.r + 2 + pad) return true;
  if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < LH.RT + 0.6 + pad) return true;
  const inRect = (r) => {
    const dx = x - r.x,
      dz = z - r.z,
      c = Math.cos(r.rot),
      s = Math.sin(r.rot);
    return Math.abs(dx * c + dz * s) < r.hx + pad && Math.abs(-dx * s + dz * c) < r.hz + pad;
  };
  if (Math.abs(x - LAND.x) < 240 && Math.abs(z - LAND.z) < 240 && FAR_RECTS.some(inRect)) return true;
  for (const r of CLEAR_RECTS) {
    const dx = x - r.x,
      dz = z - r.z,
      c = Math.cos(r.rot),
      s = Math.sin(r.rot);
    if (Math.abs(dx * c + dz * s) < r.hx + pad && Math.abs(-dx * s + dz * c) < r.hz + pad) return true;
  }
  for (const c of CLEAR_CIRCLES) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true;
  for (const f of CLEAR_FNS) if (f(x, z, pad)) return true;
  return false;
}

/** Mặt sàn hầm tại khoảng cách s (theo +x từ tâm đỉnh): bậc đá (mặt trên mỗi bậc) rồi hành lang dốc nhẹ ra cửa dưới */
export function tunnelFloor(s, PLAT) {
  const T = TUNNEL;
  if (s <= T.s0) return PLAT;
  const nAll = Math.ceil((T.sStair - T.s0) / T.run);
  if (s <= T.s0 + nAll * T.run) return PLAT - Math.ceil((s - T.s0) / T.run - 1e-6) * T.rise;
  return PLAT - nAll * T.rise - 0.05 * (s - T.s0 - nAll * T.run);
}
