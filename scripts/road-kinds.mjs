/* Lấy mẫu độ cao tự nhiên dọc tim các tuyến đường (roadnet.js) để chọn cấu tạo nền / kè / cầu cạn.
 *   node scripts/road-kinds.mjs   — in các đoạn đất thấp hơn cao độ thiết kế > 3.5 m (cần kè hoặc cầu cạn) và đoạn đào > 4 m */
import { WAYS, wayAt } from '../src/scene/roadnet.js';
import { hAt } from '../src/scene/terrain.js';
await import('../src/scene/mtnpatch.js');
for (const w of WAYS) {
  let runs = [], cur = null;
  for (let s = 0; s <= w.L; s += 2) {
    const p = wayAt(w, s), g = hAt(p.x, p.z), d = g - p.y, t = d < -3.5 ? 'low' : d > 4 ? 'cut' : 'ok';
    if (!cur || cur.t != t) { if (cur) runs.push(cur); cur = { t, s0: s, s1: s, min: d, max: d }; }
    cur.s1 = s; cur.min = Math.min(cur.min, d); cur.max = Math.max(cur.max, d);
  }
  runs.push(cur);
  console.log(w.id, w.L.toFixed(1), 'kinds', w.kinds.map((k) => `${k.k}:${k.s0.toFixed(0)}-${k.s1.toFixed(0)}`).join(' '));
  console.log('   ', runs.map((r) => `${r.t}[${r.s0}-${r.s1}] ${r.min.toFixed(1)}..${r.max.toFixed(1)}`).join(' | '));
}
const q = (process.argv[2] || '').split(',').map(Number);
if (q.length == 2) for (const w of WAYS) { let b = 1e9, bs = 0; for (let s = 0; s <= w.L; s += 0.5) { const p = wayAt(w, s), d = Math.hypot(p.x - q[0], p.z - q[1]); if (d < b) (b = d), (bs = s); } if (b < 30) console.log('near', w.id, 's=', bs, 'd=', b.toFixed(1)); }
