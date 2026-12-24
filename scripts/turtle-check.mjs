/* Kiểm tra rùa biển chỉ bơi trong nước đủ sâu (seaswim.js + sealife.js).
 *
 *   node scripts/turtle-check.mjs [phút=8]
 *
 * Dựng lại đáy giống trong game (lưới floorGrid 2 m của reef.js + đáy thật floorAt), tạo 3 con rùa như sealife.js
 * (2 con Hòn Ngọc, 1 con bãi lặn nam), mô phỏng mỗi con `phút` phút ở từng kịch bản mực nước:
 *   ròng thấp nhất (−1.3 m), giữa (0), cường (+1.3 m), triều chạy nhanh (dao động −1.3..+1.3 chu kỳ 4 phút),
 *   và có người lặn đuổi theo rùa (rùa dạt đi).
 * Báo: độ sâu nhỏ nhất dưới rùa (mực nước − đáy) — phải ≥ MIN_D (1.0 m, ngưỡng việc là 0.8 m),
 *      khe mai rùa → mặt nước nhỏ nhất (phải > 0: không lộ thân), khe bụng → đáy nhỏ nhất (phải ≥ 0).
 * Thoát mã 1 nếu có lỗi. Trong trang (?debug): __sx.dive.parts.life.depthCheck(180) kiểm tra cả cá + sứa + rùa đã dựng. */
import { DIVE_SITES, floorAt } from '../src/scene/divesite.js';
import { MIN_D, turtleBrain } from '../src/scene/seaswim.js';
import { mulberry32, rngKit } from '../src/scene/rng.js';

const MIN = Number(process.argv[2] || 8),
  DT = 0.05,
  N = Math.round((MIN * 60) / DT),
  NEED = 0.8;

// = floorGrid() trong reef.js (không import được reef.js trong node vì json ktx2)
function floorGrid(S, pad = 50) {
  const R = S.r + pad,
    c = 2,
    n = Math.ceil((2 * R) / c) + 1,
    x0 = S.x - R,
    z0 = S.z - R,
    h = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = floorAt(x0 + i * c, z0 + j * c);
  return {
    at(x, z) {
      const fx = Math.min(n - 1.001, Math.max(0, (x - x0) / c)),
        fz = Math.min(n - 1.001, Math.max(0, (z - z0) / c)),
        i = Math.floor(fx),
        j = Math.floor(fz),
        u = fx - i,
        v = fz - j,
        k = j * n + i;
      return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v;
    },
  };
}
const grids = Object.fromEntries(DIVE_SITES.map((S) => [S.id, floorGrid(S)]));
const ground = (G) => (x, z) => Math.max(G.at(x, z), floorAt(x, z)); // = turtleGround() trong sealife.js
// rùa có ~0.23·sc phần mai trên tâm, ~0.08·sc bụng / vây dưới tâm (sealife.js makeTurtle)
const SHELL_TOP = 0.23,
  BELLY = 0.1;

const SCEN = [
  ['ròng −1.3', () => -1.3, false],
  ['giữa 0', () => 0, false],
  ['cường +1.3', () => 1.3, false],
  ['triều chạy', (t) => 1.3 * Math.sin((t / 240) * 6.283), false],
  ['người lặn đuổi', (t) => 1.3 * Math.sin((t / 300) * 6.283 + 2), true],
];
let fail = 0;
for (const [name, seaF, chase] of SCEN) {
  const K = rngKit(mulberry32(31337));
  const T = [0, 1, 2].map((idx) => {
    const H = idx < 2 ? DIVE_SITES[0] : DIVE_SITES[1],
      sc = 1.1 + idx * 0.1,
      R = H.id == 'honngoc' ? 34 : 18,
      cx = H.x + (H.id == 'honngoc' ? -20 + idx * 30 : 0),
      cz = H.z + (H.id == 'honngoc' ? idx * 25 - 12 : 0),
      g = ground(grids[H.id]);
    return { idx, sc, g, B: turtleBrain(g, () => K.r(0, 1), { x: cx, z: cz, R }, sc), minD: 1e9, minTop: 1e9, minBot: 1e9, path: 0, stuck: 0 };
  });
  const diver = { x: 0, y: 999, z: 0 };
  for (let s = 0; s < N; s++) {
    const t = s * DT,
      sea = seaF(t);
    for (const o of T) {
      const p = o.B.p,
        ox = p.x,
        oz = p.z;
      if (chase) {
        // người lặn bám sau rùa 2 m, lệch dần từ các phía
        const a = t * 0.3;
        diver.x = p.x + Math.cos(a) * 2;
        diver.y = p.y;
        diver.z = p.z + Math.sin(a) * 2;
      }
      o.B.step(DT, diver, sea);
      const fy = o.g(p.x, p.z);
      o.minD = Math.min(o.minD, sea - fy);
      o.minTop = Math.min(o.minTop, sea - (p.y + SHELL_TOP * o.sc));
      o.minBot = Math.min(o.minBot, p.y - BELLY * o.sc - fy);
      const m = Math.hypot(p.x - ox, p.z - oz);
      o.path += m;
      if (m < 1e-6) o.stuck++;
    }
  }
  console.log(`\n[${name}] ${MIN} phút`);
  for (const o of T) {
    const bad = o.minD < NEED || o.minD < MIN_D - 1e-6 || o.minTop <= 0 || o.minBot < 0;
    if (bad) fail++;
    console.log(
      `  rùa ${o.idx + 1}: sâu nhỏ nhất ${o.minD.toFixed(2)} m · mai→mặt nước ${o.minTop.toFixed(2)} m · bụng→đáy ${o.minBot.toFixed(2)} m · quãng bơi ${o.path.toFixed(0)} m · đứng yên ${((o.stuck / N) * 100).toFixed(1)}%  ${bad ? 'LỖI' : 'ok'}`,
    );
  }
}
console.log(fail ? `\n${fail} lỗi` : `\nTất cả ok (ngưỡng ${NEED} m, giới hạn trong code ${MIN_D} m)`);
process.exit(fail ? 1 : 0);
