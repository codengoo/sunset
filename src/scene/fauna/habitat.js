/* Nơi sống: lưới băm thân cây (bìa rừng), dòng suối, hồ / ruộng khai báo — dùng cho đom đóm, chim, ếch, dế */
import { layoutOf } from '../vegetation.js';
import { STREAM_R } from '../route.js';
import { FAUNA_SPOTS } from './common.js';

const TREE_KEYS = ['oak', 'tall', 'umbrella', 'young', 'spruce', 'pine', 'fir', 'dead', 'palmA', 'palmB', 'palmC'];
export const BROAD_KEYS = ['oak', 'tall', 'umbrella', 'young'];
const CELL = 8;
let HASH = null;
function hash() {
  if (HASH) return HASH;
  HASH = new Map();
  for (const k of TREE_KEYS)
    for (const t of layoutOf(k)) {
      const key = Math.floor(t.x / CELL) + ',' + Math.floor(t.z / CELL);
      (HASH.get(key) || HASH.set(key, []).get(key)).push(t);
    }
  return HASH;
}
/** số cây trong bán kính r + khoảng cách tới cây gần nhất */
export function treesNear(x, z, r) {
  const H = hash(),
    n = Math.ceil(r / CELL),
    ci = Math.floor(x / CELL),
    cj = Math.floor(z / CELL);
  let c = 0,
    near = 1e9;
  for (let j = cj - n; j <= cj + n; j++)
    for (let i = ci - n; i <= ci + n; i++) {
      const a = H.get(i + ',' + j);
      if (a)
        for (const t of a) {
          const d = Math.hypot(t.x - x, t.z - z);
          if (d < r) c++;
          if (d < near) near = d;
        }
    }
  return { c, near };
}
/** khoảng cách tới dòng suối đảo chính */
export function streamDist(x, z) {
  let d = 1e9;
  for (let i = 0; i < STREAM_R.pts.length; i += 2) {
    const p = STREAM_R.pts[i];
    const e = Math.hypot(p.x - x, p.z - z);
    if (e < d) d = e;
  }
  return d;
}
/** chỗ ẩm có ếch: hồ, ruộng, vũng khai báo + các điểm dọc suối */
export function wetSpots() {
  const out = [];
  for (const L of FAUNA_SPOTS.lakes) {
    if (L.frogs === false) continue;
    // vài điểm quanh mép hồ
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 6.283;
      out.push({ x: L.x + Math.cos(a) * L.r, z: L.z + Math.sin(a) * L.r, y: L.y, kind: 'lake' });
    }
  }
  for (const P of FAUNA_SPOTS.paddies) out.push({ x: P.x, z: P.z, y: P.y, kind: 'paddy' });
  for (const P of FAUNA_SPOTS.ponds) out.push({ x: P.x, z: P.z, y: P.y, kind: 'pond' });
  const S = STREAM_R.pts;
  for (let i = 0; i < S.length; i += Math.max(1, Math.floor(S.length / 6))) out.push({ x: S[i].x, z: S[i].z, y: null, kind: 'stream' });
  return out;
}
