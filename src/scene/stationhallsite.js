/* Sảnh Ga Hoàng Hôn (file lá: chỉ dữ liệu + san nền): nhà ga đá xây cắt vào sườn đồi phía nam sân ga, mặt trước mở thẳng ra sân ga,
 * cửa sau nối hầm nhánh đi bộ từ hầm chính (route.js BRANCH kết thúc đúng mặt ngoài tường sau). Toạ độ: tuyến ray đoạn ga chạy thẳng
 * hướng đông (z = −124.88), nên sảnh là hình chữ nhật theo trục x / z.
 *  - HALL: khung tường ngoài, sàn (= mặt sân ga), cao trong nhà, lỗ cửa trước / cửa hầm sau.
 *  - hallGround: hạ mặt đất trong lòng nhà xuống dưới bản sàn (lưới mịn ở HALL_PATCH để mép đất khít chân tường).
 *  - HALL_GAP: quãng s trên tuyến chính chừa trống lan can sân ga (cửa trước sảnh). */
import { BRANCH, CLEAR_RECTS } from './route.js';
import { GROUND_MODS } from './groundmods.js';
import { STN, TRK, Y } from './railsite.js';

const ST = STN.find((s) => s.id == 'hh');
const P0 = TRK.main.at(ST.s0, {});
/** mép ngoài sân ga (lệch 6.6 m về phía nam tim ray) */
const Z_FRONT = P0.z + 6.6;

export const HALL = (() => {
  const x0 = P0.x + 5,
    x1 = P0.x + 19,
    z0 = Z_FRONT, // mặt ngoài tường trước (trùng mép ngoài sân ga)
    z1 = Z_FRONT + 14, // mặt ngoài tường sau
    floor = P0.y + Y.platform,
    T = 0.5; // dày tường
  const door = BRANCH.pts[BRANCH.pts.length - 1]; // tâm cửa hầm (mặt ngoài tường sau)
  return {
    x0,
    x1,
    z0,
    z1,
    T,
    floor,
    inH: 4.6, // cao trong nhà (sàn -> trần)
    slab: 0.4, // dày bản mái
    parapet: 0.55,
    // cửa trước: 3 ô cửa lớn (x tâm, nửa rộng, cao)
    fronts: [-3.4, 0, 3.4].map((dx) => ({ x: (x0 + x1) / 2 + dx, hw: 1.25, h: 3.1 })),
    tunX: door[0], // tâm cửa hầm trên tường sau
    cx: (x0 + x1) / 2,
    cz: (z0 + z1) / 2,
  };
})();
// chừa cây / hoa / đá trong nhà ga và dải 1.5 m quanh tường
CLEAR_RECTS.push({ x: HALL.cx, z: HALL.cz, hx: (HALL.x1 - HALL.x0) / 2 + 1.5, hz: (HALL.z1 - HALL.z0) / 2 + 1.5, rot: 0 });
/** quãng s chừa trống lan can sân ga trước sảnh (rộng hơn dãy cửa 0.2 m mỗi bên) */
export const HALL_GAP = (() => {
  const f = HALL.fronts;
  return [ST.s0 + (f[0].x - f[0].hw - 0.2 - P0.x), ST.s0 + (f[2].x + f[2].hw + 0.2 - P0.x)];
})();
/** ô lưới mịn địa hình quanh chân tường (x0, x1, z0, z1) */
export const HALL_PATCH = [
  [HALL.x0 - 1.2, HALL.x1 + 1.2, HALL.z0 - 0.6, HALL.z0 + 1.2],
  [HALL.x0 - 1.2, HALL.x1 + 1.2, HALL.z1 - 1.2, HALL.z1 + 1.2],
  [HALL.x0 - 1.2, HALL.x0 + 1.2, HALL.z0, HALL.z1],
  [HALL.x1 - 1.2, HALL.x1 + 1.2, HALL.z0, HALL.z1],
];
/** (x,z) trong khung nhà (+pad) — cho cây / hoa / đá chừa chỗ */
export const inHall = (x, z, pad = 0) => x > HALL.x0 - pad && x < HALL.x1 + pad && z > HALL.z0 - pad && z < HALL.z1 + pad;

/** mặt đất trong lòng nhà (lùi vào trong mặt ngoài tường 0.15 m) hạ xuống dưới bản sàn */
export function hallGround(x, z, h) {
  const H = HALL,
    e = 0.15;
  if (x < H.x0 + e || x > H.x1 - e || z < H.z0 + e || z > H.z1 - e) return h;
  return Math.min(h, H.floor - 0.45);
}
GROUND_MODS.push({ id: 'stationHall', isle: 'main', x0: HALL.x0 - 1, z0: HALL.z0 - 1, x1: HALL.x1 + 1, z1: HALL.z1 + 1, fn: hallGround });
