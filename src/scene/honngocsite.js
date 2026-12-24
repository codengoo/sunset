/* Hòn Ngọc (đảo nhỏ tây nam): bố cục quán "Cà phê Hoàng Hôn" + 4 bungalow + lối đá + dừa / võng / ghế bố.
 * Chỉ dữ liệu + hàm hình học (không dựng mesh) để bản đồ / va chạm / thực vật dùng chung; dựng cảnh ở honngoc.js.
 * Hướng quán: mặt trời lặn ở Hà Nội có phương vị ~245° (đông chí) .. ~295° (hạ chí) theo astro.js, trung bình ~270°
 * (chính tây = -x trong cảnh) -> quán đặt ở mép tây đảo, sàn hiên đua ra mặt nước về phía -x. */
import { hAt } from './terrain.js';
import { CLEAR_FNS, CLEAR_RECTS } from './route.js';
import { BRIDGES } from './bridges.js';
import { CC } from './cablecar.js';
import { RAMPS } from './hnparksite.js';

/** Khung toạ độ cục bộ: z cục bộ = hướng mặt nhìn (ra biển), x cục bộ = bên phải; y giữ nguyên toạ độ thế giới */
export function frame(cx, cz, yaw) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  return {
    cx,
    cz,
    yaw,
    c,
    s,
    toW: (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c],
    toL: (x, z) => {
      const dx = x - cx,
        dz = z - cz;
      return [dx * c - dz * s, dx * s + dz * c];
    },
  };
}
/** yaw để z cục bộ trùng hướng (fx, fz) */
const yawOf = (fx, fz) => Math.atan2(fx, fz);

/* ---------------- quán cà phê ---------------- */
/** Quán: sàn trên cọc. Cục bộ: z ra biển (-x thế giới). Phòng có mái lz ∈ [-8, 1.6], hiên lộ thiên lz ∈ [1.6, 8], rộng lx ∈ [-7, 7].
 * Sàn ở độ cao F; lối vào từ phía đất (lz < -8) qua sàn chiếu nghỉ tới mặt đất. */
export const CAFE = (() => {
  const f = frame(-170, 170, yawOf(-1, 0));
  return {
    ...f,
    name: 'Cà phê Hoàng Hôn',
    F: 2.4, // mặt sàn
    E: 2.4 + 2.6, // đỉnh cột / chân mái
    HX: 7, // nửa bề rộng sàn
    Z0: -8, // tường sau (phía đất)
    ZR: 1.6, // mép trước phòng có mái
    Z1: 8, // mép hiên
    LZ: -11.6, // cuối sàn chiếu nghỉ ngoài cửa
    DW: 1.0, // nửa bề rộng cửa + chiếu nghỉ
    az: 270, // phương vị hướng nhìn (độ)
  };
})();

/* ---------------- bungalow ---------------- */
/** Kích thước bungalow (cục bộ): phòng lx ∈ [-RW, RW], lz ∈ [-RD, RD]; hiên trước lz ∈ [RD, PZ]; lối bên trái lx ∈ [SX, -RW] */
export const BG = { RW: 1.9, RD: 2.1, PZ: 3.9, SX: -3.0, H: 2.4, rise: 0.18, tread: 0.3 };
const BG_SPOTS = [
  [-156, 194],
  [-145, 205],
  [-129, 212],
  [-112, 212],
];
export const BUNGALOWS = BG_SPOTS.map(([x, z], i) => {
  const fx = x + 120,
    fz = z - 170,
    l = Math.hypot(fx, fz);
  const f = frame(x, z, yawOf(fx / l, fz / l));
  // mặt sàn: cao hơn chỗ đất cao nhất dưới sàn 0.35 m (sườn đảo dốc: phía biển thành nhà sàn trên cột cao)
  let mx = -99;
  for (let a = -BG.RD; a <= BG.PZ + 0.01; a += 0.3)
    for (let b = BG.SX; b <= BG.RW + 0.01; b += 0.3) {
      const [wx, wz] = f.toW(b, a);
      mx = Math.max(mx, hAt(wx, wz));
    }
  const F = Math.round((mx + 0.35) * 100) / 100;
  // bậc gỗ ở cuối lối bên trái, đi xuống phía sau (lên dốc) tới mặt đất
  const sx = (BG.SX + -BG.RW) / 2;
  let n = 1;
  for (let it = 0; it < 4; it++) {
    const [wx, wz] = f.toW(sx, -BG.RD - n * BG.tread - 0.15);
    n = Math.max(1, Math.ceil((F - hAt(wx, wz)) / BG.rise) - 1);
  }
  const [gx, gz] = f.toW(sx, -BG.RD - n * BG.tread - 0.15),
    rise = (F - hAt(gx, gz)) / (n + 1);
  const steps = [];
  for (let k = 0; k < n; k++) steps.push({ z0: -BG.RD - (k + 1) * BG.tread, z1: -BG.RD - k * BG.tread, y: F - rise * (k + 1) });
  const [ex, ez] = f.toW(sx, -BG.RD - n * BG.tread - 0.6);
  return { ...f, i, F, steps, rise, stepEnd: { x: ex, z: ez }, name: `Bungalow ${i + 1}` };
});

/* ---------------- lối đi lát đá ---------------- */
/** Catmull-Rom qua các điểm, lấy mẫu mỗi ~0.4 m */
function smooth(P) {
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)],
      p1 = P[i],
      p2 = P[i + 1],
      p3 = P[Math.min(P.length - 1, i + 2)],
      n = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 0.4));
    for (let k = 0; k < n; k++) {
      const t = k / n,
        t2 = t * t,
        t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  out.push(P[P.length - 1]);
  return out;
}
const [LX, LZ] = CAFE.toW(0, CAFE.LZ - 0.4); // cuối sàn chiếu nghỉ
const BR = BRIDGES[0];
/** đầu cầu gỗ phía đảo (lùi vào trong 2.5 m, không đè lên đầu cầu) */
const BRIDGE_END = { x: BR.B.x + BR.ux * 2.5, z: BR.B.z + BR.uz * 2.5 };
/** chân dốc lát của bãi đỗ Hòn Ngọc (hnparksite.js): cổng phía nam bãi, vạch đi bộ đầu cầu */
const rampFoot = (id) => {
  const R = RAMPS.find((r) => r.id == id);
  return { x: R.x + R.dx * (R.L + 0.3), z: R.z + R.dz * (R.L + 0.3) };
};
export const PATHS = [
  // quán -> men bờ bắc -> cổng đi bộ bãi đỗ mũi bắc
  smooth([{ x: LX, z: LZ }, { x: -157.2, z: 165.5 }, { x: -156.4, z: 158 }, { x: -154, z: 150.5 }, { x: -152.3, z: 144.2 }, rampFoot('gate')]),
  // vạch đi bộ đầu cầu Hòn Ngọc (sang lề bộ hành cầu) -> men bờ bắc -> đầu cầu gỗ
  smooth([rampFoot('zebra'), { x: -114, z: 133.6 }, { x: -106, z: 134.4 }, { x: -97.5, z: 139.6 }, BRIDGE_END]),
  // quán -> các bungalow (đi phía sau, men theo đường đồng mức)
  smooth([{ x: LX, z: LZ }, { x: -157.6, z: 176.5 }, { x: -158.6, z: 184 }, ...BUNGALOWS.map((b) => b.stepEnd)]),
];
/** khoảng cách ngang tới lối đi gần nhất */
export function pathDistHN(x, z) {
  let d = 1e9;
  for (const P of PATHS)
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i],
        b = P[i + 1];
      if (Math.abs(x - a.x) > 6 || Math.abs(z - a.z) > 6) continue;
      const vx = b.x - a.x,
        vz = b.z - a.z,
        t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz || 1)));
      d = Math.min(d, Math.hypot(x - a.x - vx * t, z - a.z - vz * t));
    }
  return d;
}

/* ---------------- dừa, võng, ghế bố ---------------- */
const W = (B, lx, lz) => {
  const [x, z] = B.toW(lx, lz);
  return { x, z };
};
/** Võng giữa hai cây dừa (cạnh bungalow 2 và 4, trên bãi cát phía biển) */
export const HAMMOCKS = [
  [W(BUNGALOWS[1], 3.6, 6.3), W(BUNGALOWS[1], 7.3, 5.3)],
  [W(BUNGALOWS[3], -5.4, 4.2), W(BUNGALOWS[3], -9.1, 3.4)],
];
/** Dừa trồng thêm cho bóng mát: 4 cây giữ võng trước (luôn hiện ở mọi mức chất lượng), rồi dừa quanh các căn */
export const PALMS = [
  ...HAMMOCKS.flat(),
  W(BUNGALOWS[0], 4.6, 1.4),
  W(BUNGALOWS[0], -5.6, 4.6),
  W(BUNGALOWS[1], -5.3, -0.4),
  W(BUNGALOWS[2], 4.7, 2.2),
  W(BUNGALOWS[2], -5.5, 5.4),
  W(BUNGALOWS[3], 4.6, 0.8),
  W(CAFE, -9.6, -10.5),
  W(CAFE, 9.8, -9.4),
];
/** Ghế bố trên cát trước bungalow 1 và 3, quay ra biển */
export const DECKCHAIRS = [
  { ...W(BUNGALOWS[0], -0.7, 6.4), yaw: BUNGALOWS[0].yaw + 0.12 },
  { ...W(BUNGALOWS[0], 0.9, 6.3), yaw: BUNGALOWS[0].yaw - 0.1 },
  { ...W(BUNGALOWS[2], -0.8, 6.2), yaw: BUNGALOWS[2].yaw + 0.1 },
  { ...W(BUNGALOWS[2], 0.9, 6.4), yaw: BUNGALOWS[2].yaw - 0.14 },
];
for (const c of DECKCHAIRS) c.y = hAt(c.x, c.z);

/* ---------------- chừa trống cây / cỏ ---------------- */
{
  const rect = (F, x0, x1, z0, z1) => {
    const [x, z] = F.toW((x0 + x1) / 2, (z0 + z1) / 2);
    CLEAR_RECTS.push({ x, z, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, rot: -F.yaw });
  };
  rect(CAFE, -CAFE.HX - 1.2, CAFE.HX + 1.2, CAFE.LZ - 1.5, CAFE.Z1 + 0.5);
  for (const B of BUNGALOWS) rect(B, BG.SX - 0.7, BG.RW + 0.7, -BG.RD - B.steps.length * BG.tread - 1, BG.PZ + 0.7);
  for (const c of DECKCHAIRS) CLEAR_RECTS.push({ x: c.x, z: c.z, hx: 0.6, hz: 1.1, rot: -c.yaw });
  // dừa trồng thêm: không cây / cỏ nào khác trong 2.4 m (riêng điểm trồng dừa thì để trống cho chính nó)
  CLEAR_FNS.push((x, z, pad) => {
    for (const p of PALMS) if (Math.abs(x - p.x) < 0.01 && Math.abs(z - p.z) < 0.01) return false;
    for (const p of PALMS) if (Math.hypot(x - p.x, z - p.z) < 2.4 + pad) return true;
    for (const [a, b] of HAMMOCKS) {
      const vx = b.x - a.x,
        vz = b.z - a.z,
        t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / (vx * vx + vz * vz)));
      if (Math.hypot(x - a.x - vx * t, z - a.z - vz * t) < 1.2 + pad) return true;
    }
    if (Math.abs(x + 120) > 70 || Math.abs(z - 170) > 70) return false;
    return pathDistHN(x, z) < 0.9 + pad;
  });
}

/** Tên khu vực khi đứng trên Hòn Ngọc (null nếu không thuộc quán / bungalow) */
export function honNgocArea(x, z, feet) {
  if (Math.abs(x + 120) > 75 || Math.abs(z - 170) > 75) return null;
  {
    const [lx, lz] = CAFE.toL(x, z);
    if (Math.abs(lx) < CAFE.HX + 0.3 && lz > CAFE.LZ - 0.3 && lz < CAFE.Z1 + 0.3 && feet > CAFE.F - 0.6) return lz < CAFE.ZR ? 'Trong quán Cà phê Hoàng Hôn' : 'Hiên Cà phê Hoàng Hôn';
    if (Math.hypot(lx, lz) < 18) return CAFE.name;
  }
  for (const B of BUNGALOWS) {
    const [lx, lz] = B.toL(x, z);
    if (Math.abs(lx) < BG.RW && Math.abs(lz) < BG.RD && feet > B.F - 0.5) return 'Trong bungalow';
    if (Math.hypot(lx, lz) < 9) return 'Bungalow';
  }
  return null;
}
/** Kiểm tra bố cục: khoảng cách tới chân cột cáp treo trên đảo (phải > 9 m) */
export const TOWER_GAP = (() => {
  const T = CC.towers.find((t) => t.foot == 'islet');
  const pts = [...BUNGALOWS.map((b) => ({ x: b.cx, z: b.cz })), ...PATHS.flat(), ...PALMS];
  return Math.min(...pts.map((p) => Math.hypot(p.x - T.x, p.z - T.z)));
})();
