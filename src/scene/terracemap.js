/* Ruộng bậc thang + Bản Mây trên bản đồ (canvas đang ở toạ độ mét thế giới): ô ruộng theo mùa (nước / mạ xanh / lúa chín),
 * bờ ruộng, lối đi, suối, cầu tre, mái nhà sàn. Dùng cho ảnh nền bản đồ Đảo núi lớn (bakeMtn) + tên chỗ đứng. */
import { BRIDGES_T, BROOK, FIELD_PATHS, HOUSES, MEADOW, TB, TERRACE, VILLAGE, fieldQ } from './terracesite.js';

const COL = { 0: [112, 150, 160], 1: [104, 150, 58], 2: [206, 172, 72] };
export function drawTerraces(c) {
  const g = 1.2;
  for (let z = TB.z0; z < TB.z1; z += g)
    for (let x = TB.x0; x < TB.x1; x += g) {
      const q = fieldQ(x + g / 2, z + g / 2);
      if (q.m < 0.5) continue;
      let col;
      if (q.cls == 3) col = COL[q.st] || COL[1];
      else if (q.cls == 0) col = [92, 104, 60];
      else col = [128, 120, 78];
      c.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
      c.fillRect(x, z, g + 0.05, g + 0.05);
    }
  c.lineCap = c.lineJoin = 'round';
  // suối
  c.beginPath();
  BROOK.pts.forEach((p, i) => (i % 3 ? null : i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
  c.strokeStyle = '#6cc0e6';
  c.lineWidth = 1.5;
  c.stroke();
  // lối đi
  for (const P of FIELD_PATHS) {
    c.beginPath();
    P.pts.forEach((p, i) => (i % 2 ? null : i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
    const e = P.pts[P.pts.length - 1];
    c.lineTo(e.x, e.z);
    c.strokeStyle = '#c9a06a';
    c.lineWidth = Math.max(1, P.w);
    c.stroke();
  }
  // cầu tre
  for (const B of BRIDGES_T) {
    const dx = (Math.cos(B.yaw) * B.L) / 2,
      dz = (Math.sin(B.yaw) * B.L) / 2;
    c.beginPath();
    c.moveTo(B.x - dx, B.z - dz);
    c.lineTo(B.x + dx, B.z + dz);
    c.strokeStyle = '#d8c27a';
    c.lineWidth = 1.3;
    c.stroke();
  }
  // nhà sàn (mái + hiên)
  for (const H of HOUSES) {
    c.save();
    c.translate(H.x, H.z);
    c.rotate(H.yaw);
    c.fillStyle = H.roof ? '#8a4a32' : '#a98d55';
    c.strokeStyle = 'rgba(40,30,20,.7)';
    c.lineWidth = 0.4;
    const a = H.L / 2 + 0.85,
      b = H.W / 2 + 0.85;
    c.fillRect(-a, -b, 2 * a + 2, 2 * b);
    c.strokeRect(-a, -b, 2 * a + 2, 2 * b);
    c.restore();
  }
}
/** tên chỗ đứng trong ruộng / bản (null = không thuộc) */
export function terracePlace(x, z, feet, g) {
  if (x < TB.x0 - 30 || x > TB.x1 + 10 || z < TB.z0 - 40 || z > TB.z1) return null;
  for (const H of HOUSES) {
    const dx = x - H.x,
      dz = z - H.z,
      c = Math.cos(H.yaw),
      s = Math.sin(H.yaw),
      lx = dx * c + dz * s,
      lz = -dx * s + dz * c;
    if (Math.abs(lz) < H.W / 2 + 0.2 && lx > -H.L / 2 - 0.2 && lx < H.L / 2 + 2.2 && feet > H.fl - 0.5) return lx < H.L / 2 ? 'Trong nhà sàn' : 'Hiên nhà sàn';
  }
  for (const B of BRIDGES_T) {
    const dx = x - B.x,
      dz = z - B.z;
    if (Math.abs(dx * Math.cos(B.yaw) + dz * Math.sin(B.yaw)) < B.L / 2 && Math.abs(-dx * Math.sin(B.yaw) + dz * Math.cos(B.yaw)) < 0.8) return 'Cầu tre';
  }
  if (Math.hypot(x - MEADOW.x, z - MEADOW.z) < MEADOW.r) return 'Bãi chăn trâu';
  if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 38) return VILLAGE.name;
  const q = fieldQ(x, z);
  if (q.m > 0.5) return TERRACE.name;
  return null;
}
export const TERRACE_MARKS = [
  { x: TERRACE.x, z: TERRACE.z, ic: 'wheat', name: TERRACE.name },
  { x: VILLAGE.x, z: VILLAGE.z, ic: 'building-cottage', name: VILLAGE.name },
  ...HOUSES.filter((H) => H.enter).map((H) => ({
    x: H.x,
    z: H.z,
    ic: 'home',
    name: 'Nhà sàn (vào được)',
    small: true,
  })),
];
