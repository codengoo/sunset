/* Khu lặn: dữ liệu + hình học thuần (không dựng mesh) để đi bộ / bản đồ / rạn san hô dùng chung.
 *  - Vùng cho phép bơi: quanh Hòn Ngọc (rạn san hô + xác tàu phía tây) và một bãi lặn nông phía nam đảo chính.
 *  - Đáy biển phía tây Hòn Ngọc: trước chưa có lưới (biển "sâu" chỉ là màu nước) -> thêm sườn đáy dốc dần
 *    từ mép lưới cũ (-3..-4.5 m) xuống ~-15 m, có gò đá ngầm; nối liền với lưới đảo chính / lưới Hòn Ngọc.
 *  - Mực nước: dùng getSeaLevel() nếu module thủy triều đã có (water.js), không thì 0. */
import { SEA } from './sealevel.js';
import { IC, ISLETS, seabedAt } from './terrain.js';
import { fbm } from './util.js';

/** Mực nước biển hiện tại (thủy triều nếu có) */
export const seaLevel = () => SEA.value; // mực triều đang hiển thị (sealevel.js, cập nhật bởi tide.js)

/** Các điểm lặn: tâm + bán kính vùng bơi; mark: chỗ đặt mốc "Điểm lặn" trên bản đồ */
export const DIVE_SITES = [
  { id: 'honngoc', x: -168, z: 168, r: 132, name: 'Rạn san hô Hòn Ngọc', mark: { x: -214, z: 150 } },
  { id: 'nam', x: 118, z: 214, r: 44, name: 'Bãi lặn nam đảo chính', mark: { x: 118, z: 214 } },
];
/** Xác tàu đắm: tâm, hướng mũi (rad), độ nghiêng */
export const WRECK = { x: -250, z: 176, yaw: 2.35, roll: 0.3, pitch: -0.07, s: 0.42 };
/** Độ sâu tối đa được lặn (m dưới mặt nước) */
export const MAX_DEPTH = 20;

/** Điểm lặn chứa (x,z), null nếu ngoài */
export function diveSiteAt(x, z, pad = 0) {
  for (const S of DIVE_SITES) if (Math.hypot(x - S.x, z - S.z) < S.r + pad) return S;
  return null;
}

/* ---- đáy biển ---- */
const SW = ISLETS.find((I) => I.id == 'sw');
/** Các ô vuông đã có lưới đáy biển: lưới đảo chính (520 m quanh tâm) + lưới vuông Hòn Ngọc */
const COVER = [
  { x0: IC.x - 260, x1: IC.x + 260, z0: IC.y - 260, z1: IC.y + 260 },
  { x0: SW.x - SW.r * 1.2, x1: SW.x + SW.r * 1.2, z0: SW.z - SW.r * 1.2, z1: SW.z + SW.r * 1.2 },
];
export const inCover = (x, z, m = 0) => COVER.some((R) => x > R.x0 + m && x < R.x1 - m && z > R.z0 + m && z < R.z1 - m);
/** Vùng lưới đáy biển mới (phía tây / bắc / nam Hòn Ngọc) */
export const REEF_GRID = { x0: -344, x1: -20, z0: -14, z1: 346, cell: 2 };

const sm = (a, b, t) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
/** Độ cao đáy mới tại (x,z) ngoài vùng lưới cũ: nối liền mép lưới cũ, dốc dần xuống, gò đá ngầm */
function newFloor(x, z) {
  let dMin = 1e9,
    sw = 0,
    se = 0;
  for (const R of COVER) {
    const dx = Math.max(R.x0 - x, 0, x - R.x1),
      dz = Math.max(R.z0 - z, 0, z - R.z1),
      d = Math.hypot(dx, dz);
    // độ cao mép lưới cũ gần nhất (lấy lùi vào trong 0.6 m)
    const cx = Math.min(R.x1 - 0.6, Math.max(R.x0 + 0.6, x)),
      cz = Math.min(R.z1 - 0.6, Math.max(R.z0 + 0.6, z)),
      e = Math.min(-1.2, seabedAt(cx, cz) ?? -4),
      w = 1 / ((d + 4) * (d + 4));
    se += e * w;
    sw += w;
    dMin = Math.min(dMin, d);
  }
  const e = se / sw,
    d = dMin;
  // sườn dốc: nhanh ở 30 m đầu rồi thoải dần; gò đá ngầm + gợn lớn; thêm một rãnh cát giữa các gò
  const drop = 10.8 * (1 - Math.exp(-d / 30)) + Math.max(0, d - 70) * 0.012;
  const k = sm(0, 14, d),
    mound = (fbm(x * 0.045 + 3.1, z * 0.045 - 1.7) - 0.5) * 4.2 * k,
    fine = (fbm(x * 0.21, z * 0.21) - 0.5) * 0.7 * k;
  return e - 0.12 - drop + mound + fine;
}
/** Độ cao đáy biển thật (lưới cũ hoặc lưới mới) — dùng cho va chạm khi bơi, đặt san hô */
export function floorAt(x, z) {
  if (inCover(x, z)) {
    const h = seabedAt(x, z);
    if (h != null) return h;
  }
  return newFloor(x, z);
}
/** Độ cao đỉnh lưới đáy mới (đỉnh nằm trong vùng lưới cũ: hạ dưới mặt lưới cũ 0.15 m để bị che) */
export function reefMeshH(x, z) {
  if (inCover(x, z)) {
    const h = seabedAt(x, z);
    if (h != null) return h - 0.15;
  }
  return newFloor(x, z);
}

/* ---- sóng (CPU): độ cao mặt nước tại (x,z) để người bơi nhấp nhô theo sóng ---- */
/** h(x,z,t) xấp xỉ tổng sóng Gerstner (bỏ dịch ngang) theo các uniform sóng của mặt biển */
export function waveY(u, x, z, depth = 8) {
  const t = u.gT.value,
    n = Math.min(u.gCount.value, 4),
    f = u.gAmp.value * sm(0.3, 6, depth) * sm(0.2, 2.5, depth);
  let y = 0;
  for (let i = 0; i < n; i++) {
    const w = u.gW.value[i],
      q = u.gQ.value[i];
    y += w.w * f * Math.sin(w.z * (w.x * x + w.y * z - q.y * t));
  }
  return seaLevel() + y;
}
