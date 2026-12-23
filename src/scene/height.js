/* Độ cao "gốc" của đảo chính (chưa có đường mòn / suối / đường hầm): dùng chung cho route.js và terrain.js */
import { fbm } from './util.js';

export const IC = { x: 150, y: 0 }; // tâm đảo chính
/** Đỉnh đảo: nền phẳng cho chòi */
export const SUMMIT = { x: 150, z: 0, r: 7.5 };
export function hRaw(x, z) {
  const d = Math.hypot(x - IC.x, z - IC.y);
  const base = Math.pow(Math.max(0, 1 - d / 190), 1.4) * 55;
  return base + (fbm(x * 0.012, z * 0.012) - 0.45) * 28 * Math.min(1, base / 6 + 0.25) - 3.2;
}
/** Độ cao nền phẳng trên đỉnh (chỗ đặt chòi) */
export const PLAT = (() => {
  let s = 0;
  for (let i = 0; i < 16; i++) s += hRaw(SUMMIT.x + Math.cos(i * 0.3927) * SUMMIT.r, SUMMIT.z + Math.sin(i * 0.3927) * SUMMIT.r);
  return s / 16;
})();
/** Núi + san phẳng đỉnh */
export function hBase(x, z) {
  let h = hRaw(x, z);
  const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
  if (ds < SUMMIT.r + 7) {
    const t = Math.min(1, Math.max(0, (ds - SUMMIT.r) / 7)),
      s = t * t * (3 - 2 * t);
    h = PLAT * (1 - s) + h * s;
  }
  return h;
}
