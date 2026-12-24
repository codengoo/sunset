/* Khu cắm trại ven hồ Núi Mây (bãi cỏ bằng bờ đông nam hồ, tâm (-1548, 1088), cao ~141 m):
 * vị trí, khung toạ độ cục bộ, san nền mềm (mặt phẳng khớp địa hình, dốc ≤ 3%, hoà dần 12 m), vùng để trống cây / đá,
 * bến câu cá, đường mòn nhánh nối đường mòn hồ.
 * Chỉ là hàm thuần (không three.js) để mtnpatch.js gọi lúc dựng độ cao + đường mòn; phần dựng hình ở camp.js. */
import { LAKE as LK, lakeQ } from './lakesite.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** tâm trại; trục u hướng ra hồ (về tâm hồ), trục v vuông góc (u x v hướng lên) */
export const CAMP = (() => {
  const x = -1548,
    z = 1088,
    dx = LK.x - x,
    dz = LK.z - z,
    l = Math.hypot(dx, dz),
    ux = dx / l,
    uz = dz / l;
  return { x, z, ux, uz, vx: -uz, vz: ux, rot: Math.atan2(-uz, ux), name: 'Khu cắm trại ven hồ' };
})();
/** cục bộ (a dọc u, b dọc v) -> thế giới */
export const cW = (a, b) => [CAMP.x + CAMP.ux * a + CAMP.vx * b, CAMP.z + CAMP.uz * a + CAMP.vz * b];
/** thế giới -> cục bộ */
export const cL = (x, z) => {
  const dx = x - CAMP.x,
    dz = z - CAMP.z;
  return [dx * CAMP.ux + dz * CAMP.uz, dx * CAMP.vx + dz * CAMP.vz];
};

/* nền trại: elip bán trục 11.5 (u) x 19 (v) m, tâm lùi về phía núi 3 m (mép phía hồ cách nước ~13 m); hoà 10 m,
 * không san trong dải 3–11 m sát mép nước (giữ bờ sỏi thoải của hồ) */
const PAD = { a0: -3, ra: 11.5, rb: 19, blend: 10 };
const padD = (a, b) => {
  // khoảng cách (m, xấp xỉ) ra ngoài elip; âm trong elip
  const ea = (a - PAD.a0) / PAD.ra,
    eb = b / PAD.rb,
    r = Math.hypot(ea, eb);
  return (r - 1) * Math.min(PAD.ra, PAD.rb) * (r > 1 ? 1 : 1.2);
};
/** mặt phẳng nền (độ cao tại tâm + dốc theo u, v); tính một lần từ mặt đất trước khi san */
const PL = { y: 0, ga: 0, gb: 0, ok: false };
export function fitCamp(ground) {
  if (PL.ok) return PL;
  let n = 0,
    sa = 0,
    sb = 0,
    sy = 0,
    saa = 0,
    sbb = 0,
    say = 0,
    sby = 0;
  for (let a = -12; a <= 12; a += 2)
    for (let b = -16; b <= 16; b += 2) {
      if (padD(a, b) > 0) continue;
      const [x, z] = cW(a, b),
        y = ground(x, z);
      n++;
      sa += a;
      sb += b;
      sy += y;
      saa += a * a;
      sbb += b * b;
      say += a * y;
      sby += b * y;
    }
  const ma = sa / n,
    mb = sb / n,
    my = sy / n;
  let ga = (say - n * ma * my) / (saa - n * ma * ma),
    gb = (sby - n * mb * my) / (sbb - n * mb * mb);
  // dốc tối đa 3% (nước mưa chảy ra hồ, ghế bàn không nghiêng)
  const g = Math.hypot(ga, gb);
  if (g > 0.03) {
    ga *= 0.03 / g;
    gb *= 0.03 / g;
  }
  PL.y = Math.max(LK.L + 0.9, my - ga * ma - gb * mb);
  PL.ga = ga;
  PL.gb = gb;
  PL.ok = true;
  return PL;
}
/** độ cao mặt nền phẳng tại toạ độ cục bộ */
export const padY = (a, b) => PL.y + PL.ga * a + PL.gb * b;
/** san nền trại (gọi trong mtnpatch.baseH sau khi khoét hồ): mặt phẳng trong elip, hoà mềm ra ngoài; gợn cỏ rất nhẹ */
export function campFlat(x, z, h) {
  if (!PL.ok || Math.abs(x - CAMP.x) > 40 || Math.abs(z - CAMP.z) > 40) return h;
  const [a, b] = cL(x, z),
    d = padD(a, b);
  if (d > PAD.blend) return h;
  const w = (1 - ss(0, PAD.blend, d)) * ss(3, 11, lakeQ(x, z).e),
    t = padY(a, b) + 0.05 * Math.sin(x * 0.9 + z * 0.4) * Math.sin(z * 0.7 - x * 0.3);
  return h + (t - h) * w;
}
/** trong nền trại (cho màu cỏ giẫm, để trống cây) */
export const inCamp = (x, z, pad = 0) => {
  if (Math.abs(x - CAMP.x) > 40 || Math.abs(z - CAMP.z) > 40) return false;
  const [a, b] = cL(x, z);
  return padD(a, b) < pad;
};

/* ---------------- Bố cục (toạ độ cục bộ a, b; yaw quanh trục đứng, 0 = mặt trước hướng ra hồ +u) ---------------- */
export const FIRE = { a: 3.2, b: 0.6 };
/** lều: col = hệ số nhân màu tuyến tính lên texture vải Fabric 030 (rất tối, trung bình ~0.1); kind 'cabin' (lều bạt chữ A có vách, đi vào được) / 'dome' (lều vòm 2 người); yaw: hướng cửa (0 = ra hồ) */
export const TENTS = [
  { kind: 'cabin', a: -5.6, b: -4.2, W: 3.4, L: 4.2, hs: 1.2, H: 2.4, col: [5.5, 4.6, 2.9] },
  { kind: 'dome', a: -6.2, b: 4.4, W: 2.1, L: 2.5, H: 1.25, col: [7.5, 1.5, 0.22] },
  { kind: 'dome', a: -1.8, b: 9.4, W: 1.9, L: 2.3, H: 1.15, col: [0.76, 2.1, 0.58] },
  { kind: 'dome', a: -0.6, b: -11.2, W: 2.3, L: 2.6, H: 1.3, col: [0.3, 1.1, 3.8] },
];
// cửa lều quay về đống lửa (yaw: góc quay quanh trục đứng trong khung cục bộ, a = x, b = z của three.js)
for (const t of TENTS) t.yaw = Math.atan2(-(FIRE.b - t.b), FIRE.a - t.a);
/** cây võng: 2 cây thông (vegetation.js 'campPine'), võng căng giữa */
export const HAMMOCK_TREES = [
  [7.8, 7.4],
  [7.2, 11.7],
];
/** xe bán tải: đỗ cạnh lối vào phía đông bắc (cuối đường mòn) */
export const TRUCK = { a: -10.2, b: 12.2, yaw: -0.2 };
/** bàn gấp (bếp ga, nồi, đèn bão), thùng đá, cột treo dây đèn */
export const TABLE = { a: -1.2, b: -4.6, yaw: 0.5 };
export const COOLER = { a: -2.6, b: -6.2, yaw: 0.9 };
export const LIGHT_POST = { a: 0.8, b: 5.2 };
/** bến câu: chìa ra hồ theo trục u (gốc bến tính lúc dựng: chỗ bờ cao gần bằng mặt sàn) */
export const PIER = { b: 2.2, len: 9, w: 1.3, y: LK.L + 0.5 };

/* chỗ đặt đồ (để trống cỏ cao): [a, b, bán kính] */
const SPOTS = [
  [FIRE.a, FIRE.b, 3.4],
  [TABLE.a, TABLE.b, 1.3],
  [COOLER.a, COOLER.b, 0.6],
  ...TENTS.map((t) => [t.a, t.b, Math.max(t.W, t.L) * 0.62 + 0.3]),
];
/** để trống: cây + đá (pad lớn): cả nền trại trừ đúng chỗ 2 cây võng; cỏ (pad nhỏ): chỉ chỗ lều, lửa, bàn, xe, bến */
export function campClear(x, z, pad = 0) {
  if (Math.abs(x - CAMP.x) > 45 || Math.abs(z - CAMP.z) > 45) return false;
  const [a, b] = cL(x, z);
  if (HAMMOCK_TREES.some(([ta, tb]) => Math.hypot(a - ta, b - tb) < 0.05)) return false;
  if (Math.abs(b - PIER.b) < PIER.w / 2 + 0.8 + pad && a > 8 && a < 40) return true;
  if (pad >= 0.5) return padD(a, b) < 2 + pad;
  if (SPOTS.some(([sa, sb, r]) => Math.hypot(a - sa, b - sb) < r + pad)) return true;
  // cỏ trong trại bị giẫm: còn từng đám thưa
  const d = padD(a, b);
  if (d < 1 && Math.sin(x * 0.83 + Math.sin(z * 0.37) * 2.1) * Math.sin(z * 0.71 - Math.sin(x * 0.29) * 1.7) > -0.2 + 0.55 * ss(-5, 1, d)) return true;
  const ta = a - TRUCK.a,
    tb = b - TRUCK.b,
    c = Math.cos(TRUCK.yaw),
    s = Math.sin(TRUCK.yaw);
  return Math.abs(ta * c - tb * s) < 3 + pad && Math.abs(ta * s + tb * c) < 1.3 + pad;
}

/** màu mặt đất: cỏ giẫm trong trại, đất trơ quanh lửa + trước cửa lều */
const C_DIRT = [0.36, 0.29, 0.2],
  C_TRAMP = [0.4, 0.42, 0.24];
export function campTint(x, z, c) {
  if (Math.abs(x - CAMP.x) > 32 || Math.abs(z - CAMP.z) > 32) return c;
  const [a, b] = cL(x, z),
    d = padD(a, b);
  if (d > 6) return c;
  const n = Math.sin(x * 1.7 + z * 0.9) * 0.5 + Math.sin(x * 0.6 - z * 2.3) * 0.5;
  let k = 0.35 * (1 - ss(-4, 6, d)),
    col = C_TRAMP;
  const kf = 1 - ss(1.6, 3.6 + n * 0.4, Math.hypot(a - FIRE.a, b - FIRE.b));
  if (kf > 0) {
    k = Math.max(k, kf * 0.9);
    col = C_DIRT;
  }
  for (const t of TENTS) {
    const kt = (1 - ss(0.8, 2.2 + n * 0.3, Math.hypot(a - (t.a + (FIRE.a - t.a) * 0.35), b - (t.b + (FIRE.b - t.b) * 0.35)))) * 0.6;
    if (kt > k) ((k = kt), (col = C_DIRT));
  }
  if (k > 0) {
    c.r += (col[0] - c.r) * k;
    c.g += (col[1] - c.g) * k;
    c.b += (col[2] - c.b) * k;
  }
  return c;
}

/* Đường mòn nhánh tới trại (tránh gờ thác phía nam / tây nam hồ, bến gỗ bờ tây):
 * đoạn 1: rẽ từ đường mòn hồ (khúc quanh tây bắc) men bờ bắc hồ (cách mép nước ~11 m) tới bờ tây suối vào;
 * cầu gỗ nhỏ qua suối gần cửa suối; đoạn 2: từ bờ đông suối men bờ đông hồ xuống lối vào trại (phía đông bắc).
 * Hai đầu đường cách tim suối 3.6 m: rãnh đường mòn gần như không chạm lòng suối. */
const SC = { x: -1564, z: 992.8, tx: 0, tz: 1 }; // tim suối chỗ bắc cầu + hướng dòng chảy (xuống hồ)
export const FOOTBRIDGE = (() => {
  const nx = SC.tz,
    nz = -SC.tx,
    h = 3.6;
  return { A: [SC.x - nx * h, SC.z - nz * h], B: [SC.x + nx * h, SC.z + nz * h], w: 1.2, name: 'Cầu gỗ qua suối' };
})();
/** đẩy điểm ra xa mép nước tối thiểu e m (theo hướng từ tâm hồ) */
const off = ([x, z], e) => {
  const q = lakeQ(x, z);
  if (q.e >= e) return [x, z];
  const k = (q.R + e) / q.r;
  return [+(LK.x + (x - LK.x) * k).toFixed(1), +(LK.z + (z - LK.z) * k).toFixed(1)];
};
export const CAMP_TRAIL = [
  [-1655, 998.9], // điểm trên đường mòn hồ
  ...[
    [-1647, 994],
    [-1637, 990],
    [-1625, 988],
    [-1613, 987],
    [-1601, 987],
    [-1589, 987],
    [-1578, 987.5],
    [-1572, 990],
  ].map((p) => off(p, 9)),
  FOOTBRIDGE.A.map((v) => +v.toFixed(2)),
];
export const CAMP_TRAIL2 = (() => {
  const P = [FOOTBRIDGE.B.map((v) => +v.toFixed(2)), [-1554, 998], [-1546.5, 1006], [-1539, 1016], [-1534, 1029], [-1532, 1043], [-1532.5, 1057], [-1534.5, 1068]];
  for (const [a, b] of [
    [-6.5, 17.5],
    [-5.5, 14.5],
  ]) {
    const [x, z] = cW(a, b);
    P.push([+x.toFixed(1), +z.toFixed(1)]);
  }
  return P;
})();

/** tên khu vực tại (x, z) (bản đồ nhỏ) hoặc null */
export function campArea(x, z) {
  if (Math.abs(x - CAMP.x) > 45 || Math.abs(z - CAMP.z) > 45) {
    const [ax, az] = FOOTBRIDGE.A,
      [bx, bz] = FOOTBRIDGE.B;
    const mx = (ax + bx) / 2,
      mz = (az + bz) / 2;
    return Math.hypot(x - mx, z - mz) < Math.hypot(bx - ax, bz - az) / 2 + 0.5 ? FOOTBRIDGE.name : null;
  }
  const [a, b] = cL(x, z);
  const t = TENTS[0],
    c = Math.cos(t.yaw),
    s = Math.sin(t.yaw),
    la = (a - t.a) * c - (b - t.b) * s,
    lb = (a - t.a) * s + (b - t.b) * c;
  if (Math.abs(la) < t.L / 2 && Math.abs(lb) < t.W / 2) return 'Trong lều bạt';
  if (Math.abs(b - PIER.b) < PIER.w / 2 + 0.6 && a > 18 && a < 34) return 'Bến câu cá';
  return padD(a, b) < 3 ? CAMP.name : null;
}
/** vẽ khu cắm trại lên canvas toạ độ mét thế giới (bản đồ nhỏ / bản đồ toàn cảnh): lều, bến câu, cầu gỗ, đống lửa */
export function drawCamp(c, k = 1) {
  const poly = (pts, fill) => {
    c.beginPath();
    pts.forEach(([a, b], i) => {
      const [x, z] = cW(a, b);
      i ? c.lineTo(x, z) : c.moveTo(x, z);
    });
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.strokeStyle = 'rgba(40,30,20,.7)';
    c.lineWidth = 0.4 * k;
    c.stroke();
  };
  const rect = (o, hl, hw, fill) => {
    const cs = Math.cos(o.yaw),
      sn = Math.sin(o.yaw);
    poly(
      [
        [-hl, -hw],
        [hl, -hw],
        [hl, hw],
        [-hl, hw],
      ].map(([x, z]) => [o.a + x * cs + z * sn, o.b - x * sn + z * cs]),
      fill,
    );
  };
  const hex = (col) => '#' + col.map((v) => Math.round(255 * Math.min(1, Math.pow(Math.min(1, v * 0.105), 1 / 2.2))).toString(16).padStart(2, '0')).join('');
  for (const t of TENTS) rect(t, t.L / 2, t.W / 2, hex(t.col));
  rect(TRUCK, 2.7, 0.93, '#b3302c');
  // bến câu (gốc ~ mép nước)
  const R = lakeQ(...cW(0, PIER.b)),
    a0 = R.r - R.R - 1.5;
  rect({ a: a0 + PIER.len / 2, b: PIER.b, yaw: 0 }, PIER.len / 2, PIER.w / 2, '#a57a4e');
  // đống lửa
  const [fx, fz] = cW(FIRE.a, FIRE.b);
  c.beginPath();
  c.arc(fx, fz, 0.9, 0, Math.PI * 2);
  c.fillStyle = '#e0702a';
  c.fill();
  // cầu gỗ qua suối
  c.beginPath();
  c.moveTo(...FOOTBRIDGE.A);
  c.lineTo(...FOOTBRIDGE.B);
  c.strokeStyle = '#a57a4e';
  c.lineWidth = FOOTBRIDGE.w * k;
  c.stroke();
}
