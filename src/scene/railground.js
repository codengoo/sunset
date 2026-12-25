/* San nền tuyến tàu hỏa (groundmods.js): file lá, chỉ dữ liệu tuyến (railsite.js -> routes-plan.js, mtntrails.js).
 *  - 'mtn': nền đào / đắp sườn bắc Núi Mây s 846–1213 (gồm Ga Bản Mây + đường đón gửi): lề phẳng ±7.5 m ở TOR−0.5 (trồng hoa),
 *    taluy đào 1:1, đắp 1:1.5.
 *  - 'main': đảo chính từ mố cầu Mây tới trụ chặn Ga Hoàng Hôn (railGroundMain).
 *  - 'west': đầu cụt Ga Hòn Tây trong nền đào (s < 29.6), hạ đất dưới gầm cầu cạn ga (s 29.6–62, đất thấp hơn đáy dầm),
 *    nền đắp / đào đoạn nhánh hàng chạy trên bờ nam Hòn Tây. */
import { GROUND_MODS } from './groundmods.js';
import { RAIL_GROUND_MAIN, SPUR_SEC, TRK, railGroundMain, railGroundMtn } from './railsite.js';

const sm = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
GROUND_MODS.push({ id: 'railMtn', isle: 'mtn', x0: -1850, z0: 470, x1: -1400, z1: 640, fn: railGroundMtn });
// đảo chính: nền đắp bãi thấp ven biển + nền cắt sườn đồi đoạn Ga Hoàng Hôn (sân ga phía nam san phẳng)
GROUND_MODS.push({ id: 'railMain', isle: 'main', ...RAIL_GROUND_MAIN, fn: railGroundMain });

// Hòn Tây: đầu cụt + gầm ga
GROUND_MODS.push({
  id: 'railHT',
  isle: 'west',
  x0: -2490,
  z0: 30,
  x1: -2370,
  z1: 150,
  fn(x, z, h) {
    const q = TRK.main.near(x, z);
    if (!q || q.s > 70) return h;
    const s = q.s,
      d = q.ad;
    // trước đầu ray (s≈0) vẫn tính như s = 0
    const cut = s < 31 ? q.y - 0.5 : q.y - 3.6,
      W = s < 31 ? 8 : 9.5;
    let hn = d < W ? cut : h > cut ? Math.min(h, cut + (d - W) * 1.0) : s < 31 ? Math.max(h, cut - (d - W) * 0.67) : h;
    if (s >= 31) hn = Math.min(h, hn); // dưới gầm chỉ hạ
    const w = 1 - sm(58, 70, s);
    return h + (hn - h) * w;
  },
});
// nhánh hàng trên bờ nam Hòn Tây (nền đắp / đào), vuốt 10 m hai đầu
GROUND_MODS.push({
  id: 'railSpur',
  isle: 'west',
  x0: -2900,
  z0: -30,
  x1: -2700,
  z1: 240,
  fn(x, z, h) {
    const q = TRK.spur.near(x, z);
    if (!q) return h;
    const [g0, g1] = SPUR_SEC.ground;
    if (q.s < g0 - 10 || q.s > g1 + 10) return h;
    const f = q.y - 0.66,
      W = 3.4,
      d = q.ad;
    let hn = d < W ? f : h > f ? Math.min(h, f + (d - W) * 1.0) : Math.max(h, f - (d - W) * 0.67);
    const w = Math.min(sm(g0 - 10, g0, q.s), 1 - sm(g1, g1 + 10, q.s));
    return h + (hn - h) * w;
  },
});
