/* Vị trí cầu tàu gỗ cũ (bãi cát phía tây đảo chính, chạy ra biển theo hướng -x) + san bằng bãi cát theo chiều ngang cầu
 * ở đầu bờ (bãi vốn dốc nghiêng ngang cầu: một mép ván vùi trong cát, mép kia hẫng trên cát). */
export const PIER = { x0: 24, x1: -16, z: -12, w: 2.2, deck: 1.35, plat: 6 };

const sm = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Độ cao sau khi san bãi: trong dải ±1.7m quanh trục cầu lấy đúng độ cao trên trục (hb(x, PIER.z)), mềm dần tới ±3.6m */
export function pierFlat(x, z, h, hb) {
  const dz = Math.abs(z - PIER.z);
  if (x < 18.5 || x > 29 || dz > 3.6) return h;
  const w = (1 - sm(1.7, 3.6, dz)) * sm(18.5, 20.5, x) * (1 - sm(27, 29, x));
  return w > 0 ? h + (hb(x, PIER.z) - h) * w : h;
}
