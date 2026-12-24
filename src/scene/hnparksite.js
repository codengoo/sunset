/* Bãi đỗ mũi bắc Hòn Ngọc (thiết kế lại) — chỉ dữ liệu + hình học, file lá (chỉ import routes-plan.js): roadnet.js (mặt bãi, va chạm
 * chung), hnparkground.js (san nền), honngocsite.js (lối đi bộ), hnpark.js (dựng 3D) cùng đọc.
 *
 * Toạ độ cục bộ: a = dọc bãi từ mép đông (chỗ đường vào) về phía tây (0..LEN), b = ngang bãi từ mép nam (phía đảo) lên bắc (0..WID).
 * Đường vào (ROADS.parkHN: cong chuyển tiếp + cung R 14 m) kết thúc thẳng 3 m vào mép đông, tim đường ở b = ROAD_B.
 * Mặt cắt ngang (b, từ nam lên bắc):
 *   0 .. 2      vỉa hè lát gạch (cao +0.18 như lề bộ hành cầu), lan can phía đảo có cổng đi bộ ra lối đá ven bờ
 *   2 .. 8      lối chạy nam 6 m (hai chiều)
 *   8 .. 13     dãy ô S (đầu xe hướng bắc), 2 ô người khuyết tật + lối dắt kẻ chéo ngay trước cổng
 *   13 .. 18    dãy ô N2 (đầu xe hướng nam)
 *   18 .. 24    lối chạy bắc 6 m
 *   24 .. 29    dãy ô sát kè biển (đầu xe hướng bắc), 0.6 m dư cho đầu xe tới lan can
 * Dọc bãi: lối ngang đông 8 m (miệng đường vào, xe quay đầu), dãy kép giữa a 8 .. 43.5, lối ngang tây 6.5 m.
 * Ô đỗ 2.5 × 5.0 m. */
import { ROADS } from './routes-plan.js';

const RP = ROADS.parkHN.pts;
const LST = 3; // đoạn thẳng cuối đường nằm trong bãi
export const LEN = 50,
  WID = 29.6,
  ROAD_B = 6.25, // tim đường vào ở mép đông
  WALK = 2.0, // vỉa hè phía nam
  CURB = 0.16, // gờ vỉa hè trên mặt bãi (mặt bãi = Y + 0.02, mặt hè = Y + 0.18)
  BAY_W = 2.5,
  BAY_D = 5.0,
  AISLE = 6.0;

const [x1, z1, Y] = RP[RP.length - 1],
  [x0, z0] = RP[RP.length - 2],
  dl = Math.hypot(x1 - x0, z1 - z0);
/** trục dọc bãi (hướng tây) và ngang bãi (hướng bắc) */
const ux = (x1 - x0) / dl,
  uz = (z1 - z0) / dl,
  vx = -uz,
  vz = ux;
/** góc đông nam (a = 0, b = 0) */
const OX = x1 - ux * LST - vx * ROAD_B,
  OZ = z1 - uz * LST - vz * ROAD_B;

/** cục bộ -> thế giới */
export function hpW(a, b) {
  return [OX + ux * a + vx * b, OZ + uz * a + vz * b];
}
/** thế giới -> cục bộ [a, b] */
export function hpL(x, z) {
  const dx = x - OX,
    dz = z - OZ;
  return [dx * ux + dz * uz, dx * vx + dz * vz];
}

/** cổng đi bộ phía đảo (giữa lối dắt của 2 ô khuyết tật), vạch qua lối chạy nam */
export const GATE = { a: 11.5, hw: 1.2, out: 9.5 }; // out: lối lát ra khỏi bãi (m, theo −b)

/** ô đỗ: { a0, a1, b0, b1, nose (+1: đầu xe hướng +b), acc (người khuyết tật) }, lối dắt kẻ chéo: HATCH */
export const BAYS = [];
export const HATCH = [];
{
  // dãy S (b 8..13): 2 ô khuyết tật kẹp lối dắt 1.5 m đối diện cổng, rồi ô thường tới lối ngang tây
  let a = GATE.a - 0.75 - BAY_W;
  BAYS.push({ a0: a, a1: a + BAY_W, b0: 8, b1: 13, nose: 1, acc: true });
  HATCH.push({ a0: GATE.a - 0.75, a1: GATE.a + 0.75, b0: 8, b1: 13 });
  a = GATE.a + 0.75;
  BAYS.push({ a0: a, a1: a + BAY_W, b0: 8, b1: 13, nose: 1, acc: true });
  for (a += BAY_W; a + BAY_W <= LEN - 6.5 + 1e-6; a += BAY_W) BAYS.push({ a0: a, a1: a + BAY_W, b0: 8, b1: 13, nose: 1 });
  // dãy N2 (b 13..18): cùng khoảng dãy kép
  for (let a2 = 8.25; a2 + BAY_W <= LEN - 6.5 + 1e-6; a2 += BAY_W) BAYS.push({ a0: a2, a1: a2 + BAY_W, b0: 13, b1: 18, nose: -1 });
  // dãy sát kè (b 24..29): suốt chiều dài
  for (let a3 = 1.25; a3 + BAY_W <= LEN - 0.5 + 1e-6; a3 += BAY_W) BAYS.push({ a0: a3, a1: a3 + BAY_W, b0: 24, b1: 29, nose: 1 });
}

/** cao độ mặt vỉa hè tại a (hạ gờ sát mặt bãi ở cổng / vạch qua đường: dốc 1.2 m hai bên) */
export function walkTop(a) {
  const d = Math.abs(a - GATE.a) - GATE.hw;
  const k = d <= 0 ? 0 : d >= 1.2 ? 1 : d / 1.2;
  return Y + 0.02 + 0.01 + (CURB - 0.01) * k;
}

/** mô tả bãi cho roadnet.js PARKS (hình chữ nhật quay: tâm, góc trục dọc, nửa dài / nửa rộng) */
export const HN_PARK = (() => {
  const [cx, cz] = hpW(LEN / 2, WID / 2);
  return { x: cx, z: cz, y: Y, ang: Math.atan2(uz, ux), hl: LEN / 2, hw: WID / 2 };
})();
export const HP = { ux, uz, vx, vz, Y, OX, OZ };

/** điểm trên đường vào tại s, lệch l (+ trái = phía đảo): [x, z, tx, tz] (polyline ROADS.parkHN) */
export function entryAt(s, l = 0) {
  let acc = 0;
  for (let i = 0; i < RP.length - 1; i++) {
    const [ax, az] = RP[i],
      [bx, bz] = RP[i + 1],
      L = Math.hypot(bx - ax, bz - az);
    if (acc + L >= s || i == RP.length - 2) {
      const t = Math.min(1, Math.max(0, (s - acc) / L)),
        tx = (bx - ax) / L,
        tz = (bz - az) / L;
      return [ax + (bx - ax) * t + tz * l, az + (bz - az) * t - tx * l, tx, tz];
    }
    acc += L;
  }
}
/** vạch đi bộ ngay đầu cầu trên đường vào (s) */
export const ZEBRA_S = [1.6, 4.6];
/** dốc đi bộ (san nền + lối lát): đỉnh (x, z) ở mép hè, hướng xuống (dx, dz), dài L, nửa rộng hw, cao độ đỉnh mặt đất y0 */
export const RAMPS = (() => {
  const [gx, gz] = hpW(GATE.a, 0);
  const sz = (ZEBRA_S[0] + ZEBRA_S[1]) / 2,
    [zx, zz, tx, tz] = entryAt(sz, 4.25 + WALK);
  return [
    { id: 'gate', x: gx, z: gz, dx: -vx, dz: -vz, L: GATE.out, hw: GATE.hw, y0: Y + 0.03 - 0.06 },
    { id: 'zebra', x: zx, z: zz, dx: tz, dz: -tx, L: 4.5, hw: 1.3, y0: Y + 0.03 - 0.06 },
  ];
})();
