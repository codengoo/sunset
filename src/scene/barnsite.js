/* Vị trí nhà kho + cụm đào đỏ (sườn tây nam đảo chính, cạnh đường ra cầu đảo nhỏ) và nền san phẳng nhỏ.
 * Chỉ phụ thuộc height.js để route.js / terrain.js dùng được mà không vòng lặp import. */
import { hBase } from './height.js';

/** Nhà kho: tâm (x,z), dài L theo trục X, rộng W theo Z; cửa lớn ở đầu hồi phía tây (-X) */
export const BARN = (() => {
  const x = 26.5,
    z = 63.5,
    L = 9,
    W = 6.5;
  // độ cao nền: trung bình địa hình gốc trong chân nhà
  let s = 0,
    n = 0;
  for (let i = -4; i <= 4; i++)
    for (let j = -3; j <= 3; j++) {
      s += hBase(x + (i / 4) * (L / 2), z + (j / 3) * (W / 2));
      n++;
    }
  const pad = s / n;
  return {
    x,
    z,
    L,
    W,
    pad, // mặt nền đất đã san
    floor: pad + 0.18, // mặt sàn gỗ (bậc 0.18m từ nền vào)
    wallH: 3.2, // tường tới mép mái (trên sàn)
    doorW: 3.2,
    doorH: 2.9,
    // san phẳng: nửa cạnh vùng phẳng + dải chuyển 3.5m (thêm sân trước cửa về phía tây)
    fx0: x - L / 2 - 3.6,
    fx1: x + L / 2 + 1.3,
    fz0: z - W / 2 - 1.3,
    fz1: z + W / 2 + 1.3,
    blend: 3.5,
  };
})();

/** Cụm đào đỏ phía đông / đông nam nhà kho (gốc cây) */
export const PEACH = [
  [36.2, 59.4],
  [40.1, 64.2],
  [36.6, 69.3],
  [43.4, 58.8],
  [47.6, 55.2],
  [32.6, 73.6],
  [47.4, 63.6],
];

/** Lối đất từ đường ra cầu đảo nhỏ tới cửa nhà kho */
export const BARN_PATH = [
  [18.4, 52.4],
  [19.3, 56.6],
  [19.6, 60.6],
  [20.6, 63.3],
  [21.8, 63.5],
];

/** Độ cao sau khi san nền nhà kho (h: độ cao gốc tại x,z) */
export function barnFlat(x, z, h) {
  const B = BARN,
    dx = Math.max(B.fx0 - x, 0, x - B.fx1),
    dz = Math.max(B.fz0 - z, 0, z - B.fz1),
    d = Math.hypot(dx, dz);
  if (d >= B.blend) return h;
  const t = d / B.blend,
    s = t * t * (3 - 2 * t);
  return B.pad * (1 - s) + h * s;
}
