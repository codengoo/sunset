/* Tuyến đường mòn trên đảo (chỉ mặt bằng XZ) + trường khoảng cách để đào rãnh, tô màu đất, tránh cây/cỏ.
 * Không phụ thuộc terrain.js (terrain.js dùng module này để tính độ cao). */
import * as THREE from 'three';

/** Đỉnh đảo: nền phẳng cho chòi */
export const SUMMIT = { x: 150, z: 0, r: 7.5 };
export const LIGHTHOUSE = { x: 60, z: -58 };

/** 1 = đường đất, 2 = đường lát đá */
export const DIRT = 1,
  STONE = 2;
const DEFS = [
  {
    type: DIRT,
    width: 1.7,
    cut: 0.28,
    // từ bãi cát phía tây nam (gần chỗ đứng) vòng lên đỉnh theo sườn nam
    pts: [
      [0, 36], [14, 39], [28, 43], [42, 37], [54, 31], [66, 39], [78, 49], [92, 43],
      [104, 51], [116, 45], [126, 41], [133, 34], [128, 26], [135, 19], [141, 11], [144.5, 3],
    ],
  },
  {
    type: STONE,
    width: 2.1,
    cut: 0.18,
    // từ bãi phía tây bắc, đi ngang hải đăng, rồi bậc đá lên đỉnh
    pts: [
      [18, -48], [28, -54], [40, -55], [50, -50], [58, -48.5], [68, -46], [80, -41], [92, -45],
      [104, -37], [115, -30], [124, -22], [132, -14], [139, -7], [143.5, -2.5],
    ],
  },
];

/** Các tuyến đã lấy mẫu đều: { type, width, cut, pts: [{x,z,tx,tz,s}], len } */
export const ROUTES = DEFS.map((d) => {
  const curve = new THREE.CatmullRomCurve3(
    d.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal'
  );
  const len = curve.getLength(),
    n = Math.ceil(len / 0.25);
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      p = curve.getPointAt(u),
      t = curve.getTangentAt(u);
    const tl = Math.hypot(t.x, t.z) || 1;
    pts.push({ x: p.x, z: p.z, tx: t.x / tl, tz: t.z / tl, s: u * len });
  }
  return { ...d, pts, len };
});

/* ---- Trường khoảng cách (ô 0.5m) phủ cả đảo ---- */
const X0 = -110,
  Z0 = -260,
  CELL = 0.5,
  NX = 1040,
  NZ = 1040,
  RAD = 7;
const DIST = new Float32Array(NX * NZ).fill(99);
const TYPE = new Uint8Array(NX * NZ);
for (const R of ROUTES) {
  const rc = Math.ceil(RAD / CELL);
  for (const p of R.pts) {
    const ci = Math.round((p.x - X0) / CELL),
      cj = Math.round((p.z - Z0) / CELL);
    for (let j = cj - rc; j <= cj + rc; j++) {
      if (j < 0 || j >= NZ) continue;
      for (let i = ci - rc; i <= ci + rc; i++) {
        if (i < 0 || i >= NX) continue;
        const d = Math.hypot(X0 + i * CELL - p.x, Z0 + j * CELL - p.z),
          k = j * NX + i;
        if (d < DIST[k]) {
          DIST[k] = d;
          TYPE[k] = R.type;
        }
      }
    }
  }
}
/** Khoảng cách (m) tới tâm đường gần nhất (nội suy song tuyến), tối đa ~7m */
export function pathDist(x, z) {
  const fx = (x - X0) / CELL,
    fz = (z - Z0) / CELL,
    i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return 99;
  const u = fx - i,
    v = fz - j,
    k = j * NX + i;
  return (DIST[k] * (1 - u) + DIST[k + 1] * u) * (1 - v) + (DIST[k + NX] * (1 - u) + DIST[k + NX + 1] * u) * v;
}
/** Loại đường gần nhất (0 nếu không gần đường nào) */
export function pathType(x, z) {
  const i = Math.round((x - X0) / CELL),
    j = Math.round((z - Z0) / CELL);
  if (i < 0 || j < 0 || i >= NX || j >= NZ) return 0;
  const k = j * NX + i;
  return DIST[k] < RAD ? TYPE[k] : 0;
}
export const routeOf = (type) => ROUTES.find((r) => r.type == type);

/** Độ sâu rãnh đường tại (x,z) */
export function pathCut(x, z) {
  const d = pathDist(x, z);
  if (d > 4) return 0;
  const R = routeOf(pathType(x, z));
  if (!R) return 0;
  const a = R.width * 0.5,
    t = Math.min(1, Math.max(0, (d - a) / 1.4));
  return R.cut * (1 - t * t * (3 - 2 * t));
}

/** Có nên để trống (không cây/cỏ) tại (x,z)? `pad`: khoảng đệm thêm (m) ngoài mép đường */
export function isClear(x, z, pad = 0.6) {
  const d = pathDist(x, z);
  if (d < 99) {
    const R = routeOf(pathType(x, z));
    if (R && d < R.width * 0.5 + pad) return true;
  }
  if (Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < SUMMIT.r + 2 + pad) return true;
  if (Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) < 4 + pad) return true;
  return false;
}
