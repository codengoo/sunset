/* Kiểm tra móng chân cột cáp treo (cablefoot.js / cablecar.js) có chạm đất không.
 *
 *   node scripts/cablefoot-check.mjs
 *
 * Duyệt mọi móng: 4 trụ móng chân cột dàn trên đảo nhỏ tây nam, 3 giếng chìm giữa biển, các móng cột thép ngoài mũi 2 ga.
 * Lấy mẫu đất lưới 5 cm dưới toàn bộ đáy từng móng (giếng chìm: lưới 25 cm trong đáy tròn), báo:
 *   khe hở  = đáy móng cao hơn điểm đất thấp nhất bao nhiêu (phải 0)
 *   cắm sâu = đất thấp nhất − đáy móng (phải ≥ 0.3 m)
 *   nhô     = mặt móng − đất cao nhất dưới móng (phải > 0, mặt móng thấy được)
 * Thoát mã 1 nếu có lỗi. Trong trang (?debug) chạy __sx.cable.footCheck() để kiểm tra chính các móng đã dựng. */
import { COL_FOOT, LEN, PIER, SA, TOWERS, U, checkFootings, colFoot, towerPlan } from '../src/scene/cablefoot.js';

// khớp cablecar.js: cột ngoài mũi ga ở colX > xEdge (3.5), lệch ngang ±(W + 0.25); tháp giữa biển: mặt giếng 3.2, sâu 12.2
const NOSE_X = [10, 17, 24.5],
  ZC = 7.5 + 0.25;
const A = { x: SA.x, z: SA.z, ux: U.x, uz: U.z },
  B = { x: SA.x + U.x * LEN, z: SA.z + U.z * LEN, ux: -U.x, uz: -U.z };

const list = [];
TOWERS.forEach((T, i) => {
  const P = towerPlan(T);
  if (T.foot == 'islet')
    P.legs.forEach((L, j) =>
      list.push({
        name: `cột ${i + 1} chân ${j + 1}`,
        cx: P.x,
        cz: P.z,
        ux: U.x,
        uz: U.z,
        lx: L.lx,
        lz: L.lz,
        h: PIER,
        bot: L.bot,
        top: L.top,
      }),
    );
  else {
    const b0 = Math.max(3.2, (T.y - 0.75 - 3.2) * 0.11),
      r = b0 + 2.2;
    list.push({
      name: `cột ${i + 1} (giếng chìm)`,
      cx: P.x,
      cz: P.z,
      ux: U.x,
      uz: U.z,
      lx: 0,
      lz: 0,
      h: r,
      r,
      bot: 3.2 - 12.2,
      top: 3.2,
    });
  }
});
for (const [nm, S] of [
  ['ga A', A],
  ['ga B', B],
])
  for (const cx of NOSE_X)
    for (const sd of [-1, 1]) {
      const F = colFoot(S, cx, sd * ZC);
      list.push({
        name: `${nm} cột mũi x${cx} ${sd < 0 ? 'trái' : 'phải'}`,
        cx: S.x,
        cz: S.z,
        ux: S.ux,
        uz: S.uz,
        lx: cx,
        lz: sd * ZC,
        h: COL_FOOT,
        bot: F.bot,
        top: F.top,
      });
    }

const r = checkFootings(list, 0.05);
let bad = 0;
for (const o of r.rows) {
  const err = o.gap > 0 || o.embed < 0.3 || o.reveal <= 0;
  if (err) bad++;
  console.log(
    `${err ? '✗' : '✓'} ${o.name.padEnd(30)} đáy ${o.bot.toFixed(2).padStart(7)}  đất ${o.gmin.toFixed(2).padStart(7)}..${o.gmax.toFixed(2).padStart(6)}  mặt ${o.top.toFixed(2).padStart(6)}  khe hở ${o.gap.toFixed(3)}  cắm sâu ${o.embed.toFixed(2)}  nhô ${o.reveal.toFixed(2)}`,
  );
}
console.log(
  `\n${r.rows.length} móng — khe hở lớn nhất ${r.maxGap.toFixed(3)} m, cắm sâu nhỏ nhất ${r.minEmbed.toFixed(2)} m, nhô nhỏ nhất ${r.minReveal.toFixed(2)} m`,
);
if (bad) {
  console.log(`${bad} móng lỗi`);
  process.exit(1);
}
