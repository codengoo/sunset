/* Vật cản thẳng đứng dưới nước cho chế độ bơi / lặn (dive.js): cọc quán cà phê + cột nhà sàn bungalow Hòn Ngọc...
 * Mỗi cọc là trụ tròn đứng { x, z, r, y0 (chân), y1 (đỉnh) } toạ độ thế giới. Module dựng cảnh tự đẩy cọc vào đây. */
export const SWIM_POLES = [];
const BOX = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };

export function addSwimPole(x, z, r, y0, y1) {
  SWIM_POLES.push({ x, z, r, y0, y1 });
  BOX.x0 = Math.min(BOX.x0, x - r);
  BOX.x1 = Math.max(BOX.x1, x + r);
  BOX.z0 = Math.min(BOX.z0, z - r);
  BOX.z1 = Math.max(BOX.z1, z + r);
}

/** đẩy điểm p (Vector3, tâm người bơi) ra khỏi các cọc, bán kính thân body */
export function swimCollide(p, body) {
  if (p.x < BOX.x0 - body || p.x > BOX.x1 + body || p.z < BOX.z0 - body || p.z > BOX.z1 + body) return;
  for (const c of SWIM_POLES) {
    const m = c.r + body,
      dx = p.x - c.x,
      dz = p.z - c.z;
    if (Math.abs(dx) > m || Math.abs(dz) > m || p.y < c.y0 - body || p.y > c.y1 + body) continue;
    const l = Math.hypot(dx, dz);
    if (l >= m) continue;
    if (l < 1e-4) p.x += m;
    else {
      p.x = c.x + (dx / l) * m;
      p.z = c.z + (dz / l) * m;
    }
  }
}
