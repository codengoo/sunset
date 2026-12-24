/* Kiểm tra hoa / cỏ rải không mọc trên mặt đường ô tô đã dựng (roadkeep.js roadSurf: mặt nhựa + vỉa hè + bó vỉa / hộ lan,
 * nút giao, bãi đỗ, + 0.5 m; bỏ qua vật rải lệch cao độ mặt đường > 3.5 m).
 *
 *   node scripts/flowers-check.mjs --cdp=9311   — qua Chrome DevTools trang đang chạy (?debug), Vite dev:
 *     1. hoa ven ray (rail.js, toàn tuyến + nhánh hàng): mọi điểm trồng;
 *     2. hoa rải (flowers.js) + cỏ (vegetation.js) theo ô, mọi ô phủ mạng đường (tuyến ±14 m, nút, bãi đỗ) và tuyến ray (±10 m);
 *     3. các cây đang dựng (InstancedMesh hoa ven ray / hoa / cỏ) quanh máy quay hiện tại.
 *   Số cây trên mặt đường phải = 0. Thoát mã 1 nếu có lỗi. */
const cdp = process.argv.find((a) => a.startsWith('--cdp='));
if (!cdp) {
  console.log('cần --cdp=<cổng> (Chrome chạy trang ?debug)');
  process.exit(2);
}
const port = cdp.slice(6),
  tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(),
  tab = tabs.find((t) => t.type == 'page' && /^https?:\/\/(localhost|127\.)/.test(t.url)),
  ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const pend = new Map();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (pend.has(d.id)) (pend.get(d.id)(d), pend.delete(d.id));
};
const run = (expression) =>
  new Promise((r) => {
    pend.set(++id, r);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  }).then((d) => {
    if (d.result.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description || 'lỗi trong trang');
    return d.result.result.value;
  });

const R = await run(`(async () => {
  const K = await import('/src/scene/roadkeep.js');
  const N = await import('/src/scene/roadnet.js');
  const F = await import('/src/scene/flowers.js');
  const V = await import('/src/scene/vegetation.js');
  const S = await import('/src/scene/railsite.js');
  const rail = __sx.rail;
  if (!rail) return { err: 'trang chưa dựng xong rail (__sx.rail)' };
  const out = {};
  // 1. hoa ven ray
  const sp = [];
  for (const reg in rail.flowerSpots) for (const v of rail.flowerSpots[reg]) sp.push(v);
  out.rail = { total: sp.length, ...K.countOnRoad(sp) };
  // 2. ô phủ mạng đường + tuyến ray
  const cells = (CH) => {
    const set = new Set();
    const add = (x, z, r) => {
      for (let i = Math.floor((x - r) / CH); i <= Math.floor((x + r) / CH); i++)
        for (let j = Math.floor((z - r) / CH); j <= Math.floor((z + r) / CH); j++) set.add(i + ',' + j);
    };
    for (const w of N.WAYS) for (let s = 0; s < w.L; s += 4) { const p = N.wayAt(w, s); add(p.x, p.z, 14); }
    for (const p of [...N.PADS, ...N.PARKS]) add(p.x, p.z, (p.r || Math.hypot(p.hl, p.hw)) + 4);
    for (const T of [S.TRK.main, S.TRK.spur]) for (let s = 0; s < T.L; s += 4) { const p = T.at(s); add(p.x, p.z, 10); }
    return [...set].map((k) => k.split(',').map(Number));
  };
  const fl = [];
  for (const [i, j] of cells(12)) for (const v of F.chunk(i, j)) fl.push(v);
  out.flowers = { total: fl.length, ...K.countOnRoad(fl) };
  const gr = [];
  for (const [i, j] of cells(16)) { const c = V.chunkData(i, j); for (let k = 0; k < c.length; k += 9) gr.push([c[k], c[k + 1], c[k + 2]]); }
  out.grass = { total: gr.length, ...K.countOnRoad(gr) };
  // 3. cây đang dựng quanh máy quay
  const live = [];
  const m4 = new (__sx.camera.matrix.constructor)();
  let sc = rail.group;
  while (sc.parent) sc = sc.parent;
  sc.updateMatrixWorld(true);
  sc.traverse((o) => {
    if (!o.isInstancedMesh || o.name != 'rail:flowers') return;
    for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, m4); m4.premultiply(o.matrixWorld); live.push([m4.elements[12], m4.elements[13], m4.elements[14]]); }
  });
  out.live = { cam: __sx.camPos(), total: live.length, ...K.countOnRoad(live) };
  return out;
})()`);
ws.close();
if (R.err) {
  console.log('✗ ' + R.err);
  process.exit(1);
}
let bad = 0;
for (const [k, name] of [
  ['rail', 'hoa ven ray (toàn tuyến)'],
  ['flowers', 'hoa rải flowers.js (ô phủ đường + ray)'],
  ['grass', 'cỏ vegetation.js (ô phủ đường + ray)'],
  ['live', 'hoa ven ray đang dựng quanh máy quay'],
]) {
  const r = R[k];
  console.log(`${r.n ? '✗' : '✓'} ${name}: ${r.total} cây, trên mặt đường ${r.n}${r.n ? ' ' + JSON.stringify(r.bad) : ''}`);
  bad += r.n;
}
process.exit(bad ? 1 : 0);
