/* Kiểm tra trụ cầu cạn (ray + ô tô), chân / móng cột điện 220 kV, cột cáp treo, mặt kè ray và va chạm so với mạng đường ô tô ĐÃ DỰNG
 * (roadnet.js: mặt nhựa + lề bộ hành + bó vỉa / gờ / hộ lan 0.55 m; nút giao; bãi đỗ).
 *
 *   node scripts/piers-check.mjs --cdp=9353   — qua Chrome DevTools trang đang chạy (?debug), Vite dev:
 *     1. hình học: lấy mẫu dày (≤ 0.35 m) mọi tam giác của mesh trụ cầu cạn ray (rail:pier), trụ cầu ô tô (road-piers-*),
 *        cột + móng đường dây 220 kV (power-* thuộc power-hv-*), cột cáp treo, tháp cầu Đông Bắc trong tầm đường; điểm nào cao độ
 *        nằm trong [mặt đường − 0.3, mặt đường + 4.8] thì đo khoảng hở ngang tới mép công trình đường (mặt nhựa + lề bộ hành
 *        + bó vỉa / gờ / hộ lan 0.55 m, nút, bãi đỗ): nhỏ nhất phải ≥ 1.0 m;
 *     2. kết cấu của chính cầu mang đường (vòm Cầu Mây rail:arch, tháp Cầu Tây rail:pylon): không lấn mặt nhựa + lề bộ hành;
 *     3. mặt kè ray (rail:ke, nếu còn) + nền đất (rail:soil): không điểm nào trồi lên trên mặt nhựa / lề bộ hành (> +0.03 m);
 *     4. va chạm (walker.hitsAt, r 0.05): mặt nhựa mọi tuyến (bước 0.75 m dọc, 0.5 m ngang, tới cách mép nhựa 0.3 m) + mặt nút /
 *        bãi đỗ (tới cách mép 1.0 m, trừ đảo giữa vòng xuyến): số điểm bị chặn phải = 0;
 *     5. va chạm thân xe (r 0.95 như car.js) ở |l| 1.0, 1.6, 2.2 (tim làn ±0.6 m), ngoài nút: số điểm bị chặn phải = 0;
 *     6. gờ / hố trên mặt nhựa (vệt bánh |l| ≤ 3.55): cao độ mặt đi (walker.groundAt) lệch mặt đường > +0.12 / −0.3 m: số điểm phải = 0.
 *   Tuyến không khép vòng: quét s 0.5..L − 0.5 (mặt cắt đầu mút giáp mố cầu / tuyến khác không tính).
 * Thoát mã 1 nếu có lỗi. */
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
  const N = await import('/src/scene/roadnet.js');
  if (!__sx.walker || !__sx.rail) return { err: 'trang chưa dựng xong' };
  const GUARD = 0.55, MIN = 1.0;
  /** khoảng hở ngang (m) từ (x, z) tới mép công trình đường gần nhất có cao độ mặt đường trong [y − 4.8, y + 0.3]; kèm mặt đường */
  function clear(x, z, y) {
    let best = { c: 1e9 };
    const q = N.roadQ(x, z);
    if (q && y > q.y - 0.3 && y < q.y + 4.8) {
      const X = N.xsOf(q.w, q.k), e = q.l > 0 ? X.pl + X.wl : X.pr + X.wr;
      // đầu mút tuyến không kéo dài (roadQ đã bỏ), dải trong nút do nút tính
      best = { c: q.d - e - GUARD, top: q.d - e, way: q.w.id, s: +q.s.toFixed(1), l: +q.l.toFixed(2), ry: q.y };
    }
    const a = N.padsNear(x, z);
    if (a) for (const p of a) {
      if (!(y > p.y - 0.3 && y < p.y + 4.8)) continue;
      const d = N.padDist(p, x, z);
      if (p.island && Math.hypot(x - p.x, z - p.z) < p.island) continue; // đảo giữa vòng xuyến
      if (d - GUARD < best.c) best = { c: d - GUARD, top: d, way: 'pad:' + p.id, ry: p.y };
    }
    return best;
  }
  let sc = __sx.walker && __sx.rail.group;
  while (sc.parent) sc = sc.parent;
  sc.updateMatrixWorld(true);
  const isHV = (o) => { for (let p = o; p; p = p.parent) if (/^power-hv-/.test(p.name)) return true; return false; };
  const PIER = /^(rail:pier|road-piers-|cable-tower|ne-bridge-tower)/, DECK = /^rail:(pylon|arch)$/, POW = /^power-(red|white|steel|steelD|conc)$/, KE = /^rail:(ke|soil)$/;
  const V = sc.position.constructor, a = new V(), b = new V(), c = new V(), m4 = sc.matrixWorld.clone();
  const res = { piers: { pts: 0, min: 1e9, at: null, bad: [] }, deck: { pts: 0, n: 0, min: 1e9, at: null, bad: [] }, ke: { pts: 0, n: 0, bad: [] }, meshes: 0 };
  const badKey = new Set();
  sc.traverse((o) => {
    if (!o.isMesh && !o.isInstancedMesh) return;
    const kind = PIER.test(o.name) || (POW.test(o.name) && isHV(o)) ? 'piers' : DECK.test(o.name) ? 'deck' : KE.test(o.name) ? 'ke' : null;
    if (!kind) return;
    res.meshes++;
    (res.names ||= {})[o.name] = (res.names[o.name] || 0) + 1;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, nt = (idx ? idx.count : pos.count) / 3;
    const inst = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < inst; k++) {
      if (o.isInstancedMesh) { o.getMatrixAt(k, m4); m4.premultiply(o.matrixWorld); } else m4.copy(o.matrixWorld);
      for (let t = 0; t < nt; t++) {
        const i0 = idx ? idx.getX(3 * t) : 3 * t, i1 = idx ? idx.getX(3 * t + 1) : 3 * t + 1, i2 = idx ? idx.getX(3 * t + 2) : 3 * t + 2;
        a.fromBufferAttribute(pos, i0).applyMatrix4(m4);
        b.fromBufferAttribute(pos, i1).applyMatrix4(m4);
        c.fromBufferAttribute(pos, i2).applyMatrix4(m4);
        const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
        const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        if (L < 26 && !N.roadQ(cx, cz) && !N.padsNear(cx, cz) && !N.roadQ(a.x, a.z) && !N.roadQ(b.x, b.z) && !N.roadQ(c.x, c.z)) continue;
        const n = Math.min(400, Math.max(1, Math.ceil(L / 0.35)));
        for (let u = 0; u <= n; u++)
          for (let v = 0; v <= n - u; v++) {
            const w = n - u - v, x = (a.x * u + b.x * v + c.x * w) / n, y = (a.y * u + b.y * v + c.y * w) / n, z = (a.z * u + b.z * v + c.z * w) / n;
            const r = clear(x, z, y);
            if (r.c > 50) continue;
            if (kind == 'piers') {
              res.piers.pts++;
              if (r.c < res.piers.min) { res.piers.min = r.c; res.piers.at = { mesh: o.name, x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), ...r }; }
              if (r.c < MIN) {
                const key = o.name + ':' + Math.round(x / 4) + ',' + Math.round(z / 4);
                if (!badKey.has(key) && res.piers.bad.length < 60) { badKey.add(key); res.piers.bad.push({ mesh: o.name, x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), c: +r.c.toFixed(2), way: r.way, s: r.s, l: r.l }); }
              }
            } else if (kind == 'deck') {
              res.deck.pts++;
              if (r.top < res.deck.min) { res.deck.min = r.top; res.deck.at = { mesh: o.name, x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), way: r.way, s: r.s, l: r.l }; }
              if (r.top < 0) { res.deck.n++; if (res.deck.bad.length < 20) res.deck.bad.push({ mesh: o.name, x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1), way: r.way, s: r.s, l: r.l }); }
            } else {
              res.ke.pts++;
              if (r.top < 0 && y > r.ry + 0.03) {
                res.ke.n++;
                const key = Math.round(x / 2) + ',' + Math.round(z / 2);
                if (!badKey.has(key) && res.ke.bad.length < 40) { badKey.add(key); res.ke.bad.push({ mesh: o.name, x: +x.toFixed(1), y: +y.toFixed(2), z: +z.toFixed(1), dy: +(y - r.ry).toFixed(2), way: r.way, s: r.s, l: r.l }); }
              }
            }
          }
      }
    }
  });
  const nm = Object.keys(res.names || {});
  for (const need of ['rail:pier', 'road-piers-', 'power-', 'rail:soil']) if (!nm.some((k) => k.startsWith(need))) return { err: 'chưa dựng xong mesh ' + need + '* (đợi tải hết rồi chạy lại)' };
  // va chạm: mặt nhựa (r 0.05) + thân xe ở tim làn (r 0.95)
  const W = __sx.walker, isl = N.PADS.filter((p) => p.island);
  const desc = (h) => (h.ax != null ? 'đoạn ' + [h.ax, h.az, h.bx, h.bz].map((v) => v.toFixed(1)).join(',') + ' r' + h.r : 'tròn ' + h.x.toFixed(1) + ',' + h.z.toFixed(1) + ' r' + (+h.r).toFixed(2));
  const col = { pts: 0, n: 0, bad: {} }, car = { pts: 0, n: 0, bad: {} }, bump = { pts: 0, n: 0, bad: {} };
  const inPad = (x, z, m) => { const a = N.padsNear(x, z); return !!a && a.some((p) => N.padDist(p, x, z) < m); };
  const probe = (R, x, z, y, r, tag) => {
    R.pts++;
    const h = W.hitsAt(x, z, r, y + 0.3);
    if (!h.length) return;
    R.n++;
    const k = desc(h[0]);
    const o = (R.bad[k] ||= { n: 0, at: tag });
    o.n++;
  };
  for (const w of N.WAYS)
    for (let s = w.loop ? 0 : 0.5; s <= w.L - (w.loop ? 0 : 0.5); s += 0.75) {
      const p = N.wayAt(w, s), X = N.xsOf(w, p.k);
      const ok = (x, z) => !isl.some((q) => Math.hypot(x - q.x, z - q.z) < q.island + 0.6);
      for (let l = -(X.pr - 0.3); l <= X.pl - 0.3 + 1e-6; l += 0.5) {
        const x = p.x + p.tz * l, z = p.z - p.tx * l;
        if (!ok(x, z)) continue;
        probe(col, x, z, p.y, 0.05, w.id + ' s' + s.toFixed(1) + ' l' + l.toFixed(2));
        if (inPad(x, z, 0.5) || Math.abs(l) > 3.55) continue; // mặt nút phẳng theo cao độ nút; vệt bánh xe |l| ≤ 3.55
        bump.pts++;
        const q = N.roadQ(x, z), ry = q && q.w === w ? q.y : p.y; // cao độ mặt đường tại điểm (trong cua lệch s so với tim)
        const g = W.groundAt(x, z, ry + 0.5), dy = g - ry;
        if (dy > 0.12 || dy < -0.3) {
          bump.n++;
          const k = w.id + ' s' + Math.round(s / 5) * 5;
          const o = (bump.bad[k] ||= { n: 0, at: 's' + s.toFixed(1) + ' l' + l.toFixed(2) + ' (' + x.toFixed(1) + ',' + z.toFixed(1) + ') Δ' + dy.toFixed(2) });
          o.n++;
        }
      }
      for (const l of [-2.2, -1.6, -1.0, 1.0, 1.6, 2.2]) {
        const x = p.x + p.tz * l, z = p.z - p.tx * l;
        if (ok(x, z) && !inPad(x, z, 0)) probe(car, x, z, p.y, 0.95, w.id + ' s' + s.toFixed(1) + ' l' + l.toFixed(2));
      }
    }
  for (const p of [...N.PADS, ...N.PARKS]) {
    const r = p.r || Math.hypot(p.hl, p.hw);
    for (let x = p.x - r; x <= p.x + r; x += 0.5)
      for (let z = p.z - r; z <= p.z + r; z += 0.5) {
        if (N.padDist(p, x, z) > -1.0) continue;
        if (p.island && Math.hypot(x - p.x, z - p.z) < p.island + 0.6) continue;
        probe(col, x, z, p.y, 0.05, 'nút ' + p.id + ' ' + x.toFixed(1) + ',' + z.toFixed(1));
      }
  }
  res.col = col;
  res.car = car;
  res.bump = bump;
  return res;
})()`);
ws.close();
if (R.err) {
  console.log('✗ ' + R.err);
  process.exit(1);
}
let bad = 0;
const P = R.piers;
console.log(`${P.min >= 1 ? '✓' : '✗'} trụ cầu cạn / cột điện / cột cáp treo (${R.meshes} mesh, ${P.pts} điểm mẫu trong tầm đường): khoảng hở nhỏ nhất tới mép công trình đường ${P.min.toFixed(2)} m (chuẩn ≥ 1.0) tại ${JSON.stringify(P.at)}`);
if (P.min < 1) bad++;
for (const b of P.bad) console.log('   ✗ ' + JSON.stringify(b));
console.log('   mesh: ' + Object.entries(R.names).map(([k, v]) => k + ' ×' + v).join(', '));
const D = R.deck;
console.log(`${D.n ? '✗' : '✓'} vòm / tháp của cầu mang đường (${D.pts} điểm): lấn mặt nhựa + lề ${D.n}, khoảng hở nhỏ nhất tới mép lề ${D.min.toFixed(2)} m tại ${JSON.stringify(D.at)}`);
for (const b of D.bad) console.log('   ✗ ' + JSON.stringify(b));
bad += D.n;
console.log(`${R.ke.n ? '✗' : '✓'} mặt kè / nền đất ray: ${R.ke.pts} điểm mẫu, trồi lên mặt đường ${R.ke.n}`);
for (const b of R.ke.bad) console.log('   ✗ ' + JSON.stringify(b));
bad += R.ke.n;
for (const [k, name] of [
  ['col', 'va chạm trên mặt nhựa + nút / bãi đỗ (r 0.05)'],
  ['car', 'va chạm thân xe ở tim làn ±0.6 (l ±1.0..2.2, r 0.95)'],
  ['bump', 'gờ / hố trên mặt nhựa (mặt đi lệch > +0.12 / −0.3 m)'],
]) {
  const r = R[k];
  console.log(`${r.n ? '✗' : '✓'} ${name}: ${r.pts} điểm, bị chặn ${r.n}`);
  for (const [d, o] of Object.entries(r.bad)) console.log(`   ✗ ${d} ×${o.n} (vd. ${o.at})`);
  bad += r.n;
}
process.exit(bad ? 1 : 0);
