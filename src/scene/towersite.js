/* Tháp canh Núi Mây: vị trí, hệ toạ độ cục bộ, nền cắt vào sườn núi, đường mòn đá nhánh từ đường lên đỉnh.
 * Chỉ là hàm / dữ liệu thuần (không three.js) để mtnpatch.js gọi lúc dựng độ cao + đường mòn; dựng hình ở watchtower.js.
 * Hệ cục bộ: +x = hướng mặt trước tháp (quay về đảo chính, sàn đua chìa ra phía này), +z = bên phải khi nhìn ra;
 * cửa tháp ở mặt -z (phía đường mòn tới). */
const TH = 0.4724; // góc quay quanh trục Y (rad): +x cục bộ -> hướng đảo chính
export const TOWER = {
  x: -1418,
  z: 800,
  yG: 156, // mặt sân đá quanh chân tháp
  th: TH,
  fx: Math.cos(TH),
  fz: -Math.sin(TH),
  nx: Math.sin(TH),
  nz: Math.cos(TH),
  R: 9.5, // bán kính nền cắt bằng (m)
  BLEND: 12, // m: dải hoà nền cắt vào sườn
  name: 'Tháp canh Núi Mây',
};
/** cục bộ -> thế giới */
export function towerW(lx, lz) {
  const T = TOWER;
  return [T.x + T.fx * lx + T.nx * lz, T.z + T.fz * lx + T.nz * lz];
}
/** thế giới -> cục bộ */
export function towerL(x, z) {
  const T = TOWER,
    dx = x - T.x,
    dz = z - T.z;
  return [dx * T.fx + dz * T.fz, dx * T.nx + dz * T.nz];
}
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** nền tháp: chỉ hạ đất cao hơn mặt sân (sườn phía trên bị cắt bằng, sườn phía dưới giữ nguyên để lộ chân bệ đá) */
export function towerCut(x, z, h) {
  if (h <= TOWER.yG) return h;
  const d = Math.hypot(x - TOWER.x, z - TOWER.z);
  if (d > TOWER.R + TOWER.BLEND) return h;
  return TOWER.yG + (h - TOWER.yG) * ss(TOWER.R, TOWER.R + TOWER.BLEND, d);
}
/** chừa trống cây / cỏ / đá quanh tháp */
export function towerClear(x, z, pad = 0) {
  return Math.hypot(x - TOWER.x, z - TOWER.z) < TOWER.R + 2 + pad;
}
/** đường mòn đá nhánh: từ khúc quanh đường lên đỉnh (sườn tây nam, ~115 m) men theo sườn, một khúc gấp,
 * lên tới sân đá trước cửa tháp (~156 m), dốc trung bình ~15% (tìm bằng A* theo độ dốc) */
export const TOWER_TRAIL = [
  [-1603.5, 678.3],
  [-1596, 698],
  [-1580, 710],
  [-1558, 709],
  [-1538, 707],
  [-1520, 703],
  [-1503, 699],
  [-1488, 705],
  [-1479, 713],
  [-1487, 721],
  [-1477, 729],
  [-1466, 738],
  [-1457, 748],
  [-1453, 760],
  [-1456, 770],
  [-1448, 778],
  [-1436, 778],
  [-1427, 783],
  towerW(-0.5, -12.5),
  towerW(0, -6.6),
];
