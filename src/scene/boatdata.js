/* Dữ liệu tĩnh cho thuyền du lịch (dùng chung: cảnh, bản đồ nhỏ, va chạm): bến gỗ bên bờ đông Đảo núi lớn
 * (dưới ga cáp treo B, nối đường mòn ven biển), vị trí neo từng thuyền. Không import three để bản đồ nạp nhẹ. */
import { hAt } from './terrain.js';

/** Bến gỗ: chạy từ bờ ra biển theo +x, mặt sàn y, nửa bề rộng hw; đầu bến hình chữ T */
export const BOAT_PIER = (() => {
  const z = 856,
    y = 1.6;
  let x0 = -1092;
  while (x0 < -1050 && hAt(x0, z) > y + 0.08) x0 += 0.25;
  const x1 = -1024; // đầu bến
  return { x0, x1, z, y, hw: 1.5, tx0: x1 - 4, tz0: z - 11, tz1: z + 11, name: 'Bến thuyền du lịch' };
})();

/** Chỗ neo: tâm (x,z), hướng mũi (yaw: 0 = +x), mạn áp bến (side: +1 mạn phải / -1 mạn trái) */
const P = BOAT_PIER;
export const MOORINGS = [
  { id: 'yacht', x: P.x1 - 22, z: P.z - P.hw - 0.45 - 3.25, yaw: 0, side: 1 },
  { id: 'junk', x: P.x1 - 21, z: P.z + P.hw + 0.45 + 3.3, yaw: 0, side: -1 },
  // tàu chạy tuyến: đỗ dọc mặt đông đầu bến chữ T, mũi hướng bắc (-z)
  { id: 'tour', x: P.x1 + 0.45 + 3.25, z: P.z, yaw: Math.PI / 2, side: -1 },
];
