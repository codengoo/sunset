/* Kiểm tra tàu điện ngầm M1 (metrosite.js / metro.js).
 *
 *   node scripts/metro-check.mjs              — tĩnh: tuyến làm trơn lệch ≤ 0.5 m so với METRO; độ phủ trên đỉnh ống hầm;
 *        khoảng cách 3D tới hầm đi bộ Hòn Ngọc (hnroute.js) và hầm nhánh hải đăng (route.js BRANCH) ≥ 10 m;
 *        kiốt cửa lên (vách + mái + biển + thềm + bậc) cách mép công trình đường ô tô ĐÃ DỰNG (nhựa + bó vỉa + rãnh, nút, bãi đỗ) ≥ 1.5 m,
 *        hành lang ngầm từ giếng thang máy nối tới sảnh, giếng đúng ô; bậc thang ≤ 0.2 m.
 *   node scripts/metro-check.mjs --cdp=9309   — thêm, qua Chrome DevTools trang đang chạy (?debug):
 *        bắn tia từ trong sảnh ray / sân ga / sảnh trên / hành lang / giếng thang máy / kiốt lên mọi hướng nửa trên:
 *        tia không chạm vỏ công trình trong 60 m = lỗ hở trần (kiốt: chỉ tia dốc > 50°, cửa kiốt là chỗ hở có chủ đích);
 *        đi bộ thật (walker.update 60 khung/s): kiốt -> thang máy xuống -> hành lang -> sảnh -> thang bộ -> sân ga,
 *        lên tàu khi cửa mở, đi theo tàu tới ga sau, xuống tàu.
 * Thoát mã 1 nếu có lỗi. */
import { register } from 'node:module';
// chạy module của Vite trong Node: texload.js nhập ktx2-list.json không kèm `with { type: 'json' }` và dùng import.meta.env
const HOOK = `export async function load(u, c, n) {
  const r = await n(u, u.endsWith('.json') ? { ...c, importAttributes: { type: 'json' } } : c);
  if (r.format == 'module' && r.source && /\\/src\\//.test(u)) {
    const s = String(r.source);
    if (s.includes('import.meta.env')) return { ...r, source: s.replaceAll('import.meta.env', '({ BASE_URL: "/", DEV: false, PROD: true })') };
  }
  return r;
}`;
register('data:text/javascript,' + encodeURIComponent(HOOK));
await import('../src/scene/mtnpatch.js');
const { BED_Y, CAR, CELL, CONC_H, CONC_Y, HALL_H, KIOSK, KIOSK_GAP, LAT_BACK, LAT_WALL, LOBBY, M1, MST, PLAT_Y, ROAD_EDGE, SHAFT, STAIR, TUBE_R, TUBE_YC, cellAt, fL, fW, groundY, kioskBox, kioskW, m1At, m1Lat } = await import('../src/scene/metrosite.js');
const { METRO, STD, nearest } = await import('../src/scene/routes-plan.js');
const { HN, hnAt, hnF } = await import('../src/scene/hnroute.js');
const { BRANCH, LH } = await import('../src/scene/route.js');
const { PADS, PARKS, WAYS, XS, padDist } = await import('../src/scene/roadnet.js');

let bad = 0;
const fail = (m) => (bad++, console.log('  ✗ ' + m));

/* tuyến */
{
  let mx = 0;
  for (const p of M1.pts) mx = Math.max(mx, Math.abs(nearest(METRO.pts, p.x, p.z).d));
  console.log(`tuyến M1 làm trơn: dài ${M1.L.toFixed(1)} m, lệch lớn nhất so với quy hoạch ${mx.toFixed(2)} m`);
  if (mx > 0.5) fail('lệch tuyến > 0.5 m');
}
/* độ phủ trên đỉnh ống (ngoài ga) */
{
  let mn = 1e9,
    at = 0;
  const crown = TUBE_YC + TUBE_R;
  for (let s = 0; s < M1.L; s += 4) {
    const p = m1At(s);
    let g = 1e9;
    for (const l of [-4, 0, 4]) g = Math.min(g, groundY(p.x + p.nx * l, p.z + p.nz * l));
    if (g - crown < mn) ((mn = g - crown), (at = s));
  }
  console.log(`độ phủ nhỏ nhất trên đỉnh ống hầm: ${mn.toFixed(1)} m (s=${at.toFixed(0)}); chuẩn ${STD.metro.minCover} m`);
  if (mn < STD.metro.minCover) fail('phủ < chuẩn');
}
/* khối công trình ngầm (điểm mẫu 3D) */
const P3 = [];
for (let s = 0; s < M1.L; s += 2) {
  const p = m1At(s);
  for (const l of [-TUBE_R, 0, TUBE_R]) for (const y of [BED_Y - 0.5, TUBE_YC + TUBE_R + 0.5]) P3.push([p.x + p.nx * l, y, p.z + p.nz * l, 'hầm ray']);
}
for (const st of MST) {
  for (let s = st.sA; s <= st.sB; s += 2) {
    const p = m1At(s);
    for (const l of [LAT_WALL, LAT_BACK]) for (const y of [BED_Y, PLAT_Y + HALL_H]) P3.push([p.x + p.nx * l, y, p.z + p.nz * l, 'sảnh ' + st.id]);
  }
  const G = st.G;
  for (let j = 0; j < G.nv; j += 2)
    for (let i = 0; i < G.nu; i += 2) {
      if (!G.c[j * G.nu + i]) continue;
      const w = fW(st.F, G.u0 + (i + 0.5) * 0.5, G.v0 + (j + 0.5) * 0.5);
      P3.push([w.x, CONC_Y - 0.5, w.z, 'sảnh trên ' + st.id], [w.x, CONC_Y + CONC_H + 0.5, w.z, 'sảnh trên ' + st.id]);
    }
  for (const k of st.exits) for (let y = CONC_Y; y < k.fy; y += 2) P3.push([k.x, y, k.z, 'giếng ' + k.key]);
}
{
  const hn = [];
  for (let t = 0; t <= HN.L; t += 1) {
    const p = hnAt(t);
    hn.push([p.x, hnF(t) + 1.5, p.z]);
  }
  const br = [];
  for (let i = 1; i < BRANCH.pts.length; i++) {
    const [ax, az] = BRANCH.pts[i - 1],
      [bx, bz] = BRANCH.pts[i];
    for (let k = 0; k <= 10; k++) br.push([ax + ((bx - ax) * k) / 10, LH.yb + 1.5, az + ((bz - az) * k) / 10]);
  }
  for (const [name, L] of [
    ['hầm đi bộ Hòn Ngọc', hn],
    ['hầm nhánh hải đăng', br],
  ]) {
    let mn = 1e9,
      who = '';
    for (const q of P3)
      for (const r of L) {
        const d = Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]);
        if (d < mn) ((mn = d), (who = q[3]));
      }
    console.log(`cách ${name}: ${mn.toFixed(1)} m (gần nhất: ${who})`);
    if (mn < 10) fail('quá gần ' + name);
  }
}
/* kiốt: khoảng hở tới đường ô tô ĐÃ DỰNG (roadnet WAYS + nút / bãi đỗ), độc lập với roadQ (quét mọi đoạn tuyến, không giới hạn tầm lưới).
 * Vết kiốt = vách + mái chìa + biển trên mái + thềm + bậc + gờ bậc (kioskBox). Mép công trình đường = ROAD_EDGE (nhựa + bó vỉa + rãnh). */
{
  const segD = (P, x, z) => {
    let b = 1e9;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i],
        c = P[i + 1],
        dx = c.x - a.x,
        dz = c.z - a.z,
        t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
      b = Math.min(b, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
    }
    return b;
  };
  let worst = { d: 1e9 };
  console.log(`kiốt: mép công trình đường = tim ± ${ROAD_EDGE.toFixed(2)} m (mặt nhựa ± ${XS.paved}), khoảng hở tối thiểu ${KIOSK_GAP} m`);
  for (const st of MST)
    for (const k of st.exits) {
      const B = kioskBox(k);
      let dEdge = 1e9,
        dPaved = 1e9,
        who = '';
      for (let a = B.a0; a <= B.a1 + 1e-6; a += 0.1)
        for (let b = -B.b; b <= B.b + 1e-6; b += 0.1) {
          const w = kioskW(k, a, b);
          for (const W of WAYS) {
            const d = segD(W.P, w.x, w.z);
            if (d - ROAD_EDGE < dEdge) ((dEdge = d - ROAD_EDGE), (dPaved = d - XS.paved), (who = W.id));
          }
          for (const p of [...PADS, ...PARKS]) {
            const d = padDist(p, w.x, w.z) - 0.35;
            if (d < dEdge) ((dEdge = d), (dPaved = d + 0.35), (who = 'nút/bãi ' + (p.id || '')));
          }
        }
      // hành lang ngầm: từ sảnh chờ thang máy tới lỗ cầu thang qua ô sàn (BFS lưới sảnh trên)
      const G = st.G,
        idx = (u, v) => [Math.floor((u - G.u0) / CELL), Math.floor((v - G.v0) / CELL)],
        lob = { u: k.u + k.fu * (LOBBY.a0 + 1.0), v: k.v + k.fv * (LOBBY.a0 + 1.0) },
        [i0, j0] = idx(lob.u, lob.v),
        seen = new Uint8Array(G.nu * G.nv),
        q = [];
      let ok = false;
      if (cellAt(G, lob.u, lob.v) == 1) (q.push([i0, j0]), (seen[j0 * G.nu + i0] = 1));
      while (q.length && !ok) {
        const [i, j] = q.shift();
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di,
            b = j + dj;
          if (a < 0 || b < 0 || a >= G.nu || b >= G.nv || seen[b * G.nu + a]) continue;
          const c = G.c[b * G.nu + a];
          if (c == 2) ok = true;
          if (c != 1) continue;
          seen[b * G.nu + a] = 1;
          q.push([a, b]);
        }
      }
      // giếng thẳng đứng dưới kiốt: tâm cabin (khung kiốt) trùng ô giếng (3) ở sảnh trên
      const cab = kioskW(k, (SHAFT.a0 + SHAFT.a1) / 2, 0),
        cl = fL(st.F, cab.x, cab.z),
        shaftOk = cellAt(G, cl.u, cl.v) == 3;
      const moved = Math.hypot(k.x - k.plan.x, k.z - k.plan.z);
      console.log(
        `  kiốt ${k.key} (${k.x.toFixed(1)}, ${k.z.toFixed(1)}) sàn +${k.fy.toFixed(2)}, dời ${moved.toFixed(1)} m, bậc ${k.steps.length}, giếng ${(k.fy - CONC_Y).toFixed(1)} m · ` +
          (dEdge < 1e8 ? `hở tới mép đường ${dEdge.toFixed(2)} m (mép nhựa ${dPaved.toFixed(2)} m, ${who})` : 'không có đường trong tầm') +
          ` · hành lang ngầm ${ok ? 'nối' : 'ĐỨT'} · giếng ${shaftOk ? 'đúng ô' : 'LỆCH'}`,
      );
      if (dEdge < worst.d) worst = { d: dEdge, key: k.key, who };
      if (dEdge < KIOSK_GAP) fail(`kiốt ${k.key} cách mép đường ${who} ${dEdge.toFixed(2)} m < ${KIOSK_GAP} m`);
      if (!ok) fail(`kiốt ${k.key}: hành lang ngầm không nối tới sảnh`);
      if (!shaftOk) fail(`kiốt ${k.key}: giếng thang máy lệch ô giếng sảnh trên`);
      for (let i = 1; i < k.steps.length; i++) if (k.steps[i - 1].y - k.steps[i].y > 0.2) fail(`bậc kiốt ${k.key} > 0.2 m`);
      if (k.steps.length && k.fy - k.steps[0].y > 0.2) fail(`bậc đầu kiốt ${k.key} > 0.2 m`);
    }
  console.log(`=> khoảng hở NHỎ NHẤT kiốt–đường: ${worst.d.toFixed(2)} m (${worst.key}, ${worst.who}); yêu cầu ≥ ${KIOSK_GAP} m`);
}
console.log(`thang bộ: ${STAIR.n1 + STAIR.n2} bậc cao ${STAIR.rise.toFixed(3)} m`);
if (STAIR.rise > 0.2) fail('bậc thang > 0.2 m');
void CAR;
void SHAFT;
void m1Lat;

const cdp = process.argv.find((a) => a.startsWith('--cdp='));
if (cdp) {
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
  /* ---- tia lọt ---- */
  const rays = await run(`(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const S = await import('/src/scene/metrosite.js');
    const M = __sx.metro;
    if (!M) return { err: 'trang chưa có __sx.metro' };
    const roots = [M.group, ...M.kiosks];
    const vis = [];
    for (const r of roots) r.traverse((o) => { vis.push([o, o.visible]); o.visible = true; });
    // đóng cửa tàu / thang máy không ảnh hưởng: chỉ xét vỏ tĩnh (bỏ tàu)
    const train = M.group.getObjectByName('metroTrain');
    const cand = [];
    for (const r of roots) { r.updateMatrixWorld(true); r.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh) return;
      let p = m; while (p) { if (p === train) return; p = p.parent; }
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      cand.push({ m, b: m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld) });
    }); }
    const pts = []; // [x, y, z, label, minElev]
    for (const st of S.MST) {
      for (let s = st.pA + 2; s < st.pB; s += 6) for (const l of [2.4, 4.0, 7.0]) {
        const p = S.m1At(s); pts.push([p.x + p.nx * l, S.PLAT_Y + 1.6, p.z + p.nz * l, 'sân ga ' + st.id, 0.25]);
      }
      for (let s = st.sA + 2; s < st.sB; s += 9) { const p = S.m1At(s); pts.push([p.x, S.PLAT_Y + 0.8, p.z, 'đường ray ' + st.id, 0.25]); }
      const G = st.G;
      for (let j = 1; j < G.nv; j += 4) for (let i = 1; i < G.nu; i += 4) {
        const u = G.u0 + (i + 0.5) * 0.5, v = G.v0 + (j + 0.5) * 0.5;
        if (S.cellAt(G, u, v) != 1) continue;
        const w = S.fW(st.F, u, v); pts.push([w.x, S.CONC_Y + 1.6, w.z, 'sảnh trên ' + st.id, 0.25]);
      }
      for (const k of st.exits) {
        for (let y = S.CONC_Y + 1.5; y < k.fy; y += 6) { const w = S.kioskW(k, (S.SHAFT.a0 + S.SHAFT.a1) / 2, 0); pts.push([w.x, y, w.z, 'giếng ' + k.key, 0.25]); }
        const w = S.kioskW(k, 1.2, 0); pts.push([w.x, k.fy + 1.6, w.z, 'kiốt ' + k.key, 0.9]);
      }
    }
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();
    rc.far = 60;
    rc.layers.enableAll(); // regions.js ẩn vật xa bằng bit layer: vẫn phải bắn trúng
    const leaks = []; let n = 0;
    for (const [x, y, z, lab, e0] of pts) {
      const near = cand.filter(({ b }) => b.min.x < x + 60 && b.max.x > x - 60 && b.min.z < z + 60 && b.max.z > z - 60 && b.max.y > y).map((c) => c.m);
      o.set(x, y, z);
      for (let e = 0; e < 4; e++) for (let a = 0; a < 16; a++) {
        const el = e0 + (e / 3) * (1.5 - e0), az = (a / 16) * Math.PI * 2 + e * 0.2;
        d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
        rc.set(o, d); n++;
        if (!rc.intersectObjects(near, false).length) leaks.push([lab, +x.toFixed(1), +y.toFixed(1), +z.toFixed(1), +el.toFixed(2), +az.toFixed(2)]);
      }
    }
    for (const [ob, v] of vis) ob.visible = v;
    return { pts: pts.length, rays: n, cand: cand.length, nLeak: leaks.length, leaks: leaks.slice(0, 30), by: leaks.reduce((a, l) => ((a[l[0]] = (a[l[0]] || 0) + 1), a), {}) };
  })()`);
  if (rays.err) throw new Error(rays.err);
  console.log(`dò lỗ hở trần: ${rays.pts} điểm, ${rays.rays} tia, ${rays.cand} mesh, ${rays.nLeak} tia lọt`);
  console.log('  theo vị trí:', JSON.stringify(rays.by));
  for (const l of rays.leaks) console.log('  ✗ lọt', JSON.stringify(l));
  bad += rays.nLeak;

  /* ---- hành trình đi bộ + đi tàu ---- */
  const trip = await run(`(async () => {
    const S = await import('/src/scene/metrosite.js');
    const W = __sx.walker || null, cam = __sx.camera, M = __sx.metro;
    const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code }));
    const st = S.MST[3], k = st.exits[0];
    const log = [];
    let frames = 0, rescues0 = 0;
    const step = (n = 1) => { for (let i = 0; i < n; i++) { __sx.walker.update(1 / 60); M.update(1 / 60); frames++; } };
    const goTo = (x, z, y, maxF = 60 * 60) => {
      key('keydown', 'KeyW'); key('keydown', 'ShiftLeft'); let f = 0, best = 1e9, still = 0; // chạy nhanh: kiểm tra không xuyên tường
      while (f++ < maxF) {
        cam.lookAt(x, cam.position.y, z);
        step();
        const d = Math.hypot(cam.position.x - x, cam.position.z - z);
        if (d < 0.6 && (y == null || Math.abs(cam.position.y - 1.7 - y) < 0.4)) break;
        if (d < best - 0.01) { best = d; still = 0; } else if (++still > 240) break;
      }
      key('keyup', 'KeyW'); key('keyup', 'ShiftLeft');
      return { at: __sx.camPos(), ok: Math.hypot(cam.position.x - x, cam.position.z - z) < 0.8 };
    };
    const wait = (cond, maxF) => { let f = 0; while (!cond() && f++ < maxF) step(); return f < maxF; };
    // 1. trước cửa kiốt -> vào kiốt -> cabin
    const out = S.kioskW(k, S.KIOSK.a1 + 1.6 + k.apron + k.steps.length * 0.32, 0), inK = S.kioskW(k, 1.2, 0), cabC = S.kioskW(k, (S.SHAFT.a0 + S.SHAFT.a1) / 2, 0);
    __sx.tp(out.x, out.z, k.fy + 5, inK.x, k.fy + 1.6, inK.z);
    step(30);
    log.push(['ngoài kiốt', __sx.camPos()]);
    log.push(['vào kiốt', goTo(inK.x, inK.z)]);
    const E = M.elevs.find((e) => e.k.key === k.key); // so khoá: sau HMR trang có thể nạp metrosite.js?t=... khác bản import ở đây
    log.push(['chờ cửa thang máy', wait(() => E.door > 0.95, 60 * 20)]);
    log.push(['vào cabin', goTo(cabC.x, cabC.z)]);
    log.push(['xuống tới sảnh dưới', wait(() => E.at == 0 && E.door > 0.95, 60 * 40), __sx.camPos()]);
    // 2. ra hành lang -> sảnh -> cổng -> đầu thang -> chân thang -> sân ga
    const corr = st.corr[0].path;
    for (let i = 0; i < corr.length; i++) { const w = S.fW(st.F, corr[i].u, corr[i].v); log.push(['hành lang ' + i, goTo(w.x, w.z)]); }
    const g1 = S.fW(st.F, S.GATES.u + 2, (S.PAID.v0 + S.PAID.v1) / 2 + 0.1), g2 = S.fW(st.F, S.GATES.u - 1.5, (S.PAID.v0 + S.PAID.v1) / 2 + 0.1);
    log.push(['trước cổng', goTo(g1.x, g1.z)]);
    log.push(['qua cổng', goTo(g2.x, g2.z)]);
    const vm = (S.STAIR.lat0 + S.STAIR.lat1) / 2, top = S.fW(st.F, S.STAIR.len / 2 - 0.2, vm), foot = S.fW(st.F, -S.STAIR.len / 2 - 1.5, vm);
    log.push(['đầu thang', goTo(top.x, top.z)]);
    log.push(['chân thang (sân ga)', goTo(foot.x, foot.z, S.PLAT_Y)]);
    // 3. đợi tàu đỗ ở ga này, lên tàu qua cửa giữa toa giữa
    const T = M.train.T;
    M.setClock(S.TIMETABLE.ph.find((p) => p.kind == 'dwell' && p.st == 3).t0 - 5);
    log.push(['tàu vào ga + mở cửa', wait(() => T.phase.kind == 'dwell' && T.st == 3 && T.door > 0.95, 60 * 30)]);
    const dp = S.m1At(st.sc + 0), pl = S.m1At(st.sc);
    const side = S.fW(st.F, -S.STAIR.len / 2 - 1.5, 2.6); // ra mép sân ga cạnh chân thang, rồi dọc sân ga tới cửa
    log.push(['ra mép sân ga', goTo(side.x, side.z)]);
    log.push(['trước cửa', goTo(pl.x + pl.nx * 2.6, pl.z + pl.nz * 2.6)]);
    log.push(['bước lên tàu', goTo(dp.x + dp.nx * 0.2, dp.z + dp.nz * 0.2)]);
    log.push(['trong tàu', M.train.playerIn]);
    // 4. đi theo tàu tới ga kế (Bến Mây), xuống
    log.push(['tàu chạy', wait(() => T.phase.kind == 'move', 60 * 60)]);
    const okRide = wait(() => T.phase.kind == 'dwell' && T.st == 2 && T.door > 0.95 || !M.train.playerIn, 60 * 240);
    log.push(['tới Bến Mây, vẫn trong tàu', okRide && M.train.playerIn, __sx.camPos()]);
    const st2 = S.MST[2], q = S.m1At(st2.sc);
    log.push(['xuống tàu', goTo(q.x + q.nx * 3.2, q.z + q.nz * 3.2)]);
    log.push(['trên sân ga Bến Mây', !M.train.playerIn && Math.abs(cam.position.y - 1.7 - S.PLAT_Y) < 0.3]);
    // 5. chạy thẳng vào tường sau sân ga, rồi (tàu đã đi) vào cửa chắn: không được xuyên
    const sprint = (lat, sec) => {
      const t = S.m1At(st2.sc + 16); // ngoài khu thang bộ
      goTo(t.x + t.nx * 3, t.z + t.nz * 3);
      key('keydown', 'KeyW'); key('keydown', 'ShiftLeft');
      for (let i = 0; i < sec * 60; i++) { cam.lookAt(t.x + t.nx * lat, cam.position.y, t.z + t.nz * lat); step(); }
      key('keyup', 'KeyW'); key('keyup', 'ShiftLeft');
      return S.m1Lat(cam.position.x, cam.position.z, st2.sA, st2.sB).lat;
    };
    const lw = sprint(40, 3);
    log.push(['chạy vào tường sau: lat ' + lw.toFixed(2), lw < S.LAT_BACK - 0.15]);
    wait(() => T.phase.kind == 'move', 60 * 60);
    const lp = sprint(-10, 3);
    log.push(['chạy vào cửa chắn: lat ' + lp.toFixed(2), lp > S.LAT_PSD + 0.1 && Math.abs(cam.position.y - 1.7 - S.PLAT_Y) < 0.3]);
    // 6. sảnh trên ga Hoàng Hôn: chạy 8 hướng vào tường, thân người (r 0.25) phải còn trên ô sàn
    for (let a = 0; a < 8; a++) {
      const c = S.fW(st.F, -12, 0), ang = (a / 8) * Math.PI * 2;
      __sx.tp(c.x, c.z, S.CONC_Y, c.x + Math.cos(ang), S.CONC_Y + 1.7, c.z + Math.sin(ang));
      step(5);
      key('keydown', 'KeyW'); key('keydown', 'ShiftLeft');
      for (let i = 0; i < 240; i++) { cam.lookAt(c.x + Math.cos(ang) * 50, cam.position.y, c.z + Math.sin(ang) * 50); step(); }
      key('keyup', 'KeyW'); key('keyup', 'ShiftLeft');
      const L = S.fL(st.F, cam.position.x, cam.position.z);
      let ok = Math.abs(cam.position.y - 1.7 - S.CONC_Y) < 0.3;
      for (let k = 0; k < 8; k++) if (S.cellAt(st.G, L.u + Math.cos(k * 0.785) * 0.25, L.v + Math.sin(k * 0.785) * 0.25) != 1) ok = false;
      log.push(['sảnh trên: chạy hướng ' + a * 45 + '° dừng ở u ' + L.u.toFixed(2) + ' v ' + L.v.toFixed(2), ok]);
    }
    return { log, frames, rescues: W ? W.rescues || 0 : 0 };
  })()`);
  let okAll = true;
  for (const l of trip.log) {
    const v = l[1],
      ok = v === true || (v && v.ok !== false && typeof v == 'object') || (Array.isArray(v) && v.length);
    if (!ok) okAll = false;
    console.log(`${ok ? '  ✓' : '  ✗'} ${l[0]} ${JSON.stringify(v)}${l[2] ? ' ' + JSON.stringify(l[2]) : ''}`);
  }
  console.log(`hành trình: ${trip.frames} khung, cứu hộ ${trip.rescues}`);
  if (!okAll) bad++;
  /* ---- va chạm công trình ngầm không chặn mặt đường phía trên: quét mặt nhựa mọi tuyến trong 90 m quanh ga, thân xe r 0.95, cách mép nhựa ≥ 0.05 m ---- */
  const surf = await run(`(async () => {
    const S = await import('/src/scene/metrosite.js');
    const RN = await import('/src/scene/roadnet.js');
    const W = __sx.walker, M = __sx.metro, out = { n: 0, hits: [], other: [], circ: 0, circBad: [] };
    // va chạm riêng của metro (cùng luật walk.js collideR: circle chặn khi y − 2.5 < chân < top; seg khi bot − 1 < chân < top)
    const mHit = (x, z, r, ff) => {
      for (const c of M.colliders.circles) if (Math.hypot(x - c.x, z - c.z) < c.r + r && ff > c.y - 2.5 && (c.top == null || ff < c.top)) return true;
      for (const g of M.colliders.segs) {
        const vx = g.bx - g.ax, vz = g.bz - g.az, t = Math.max(0, Math.min(1, ((x - g.ax) * vx + (z - g.az) * vz) / (vx * vx + vz * vz || 1e-9)));
        if (Math.hypot(x - g.ax - vx * t, z - g.az - vz * t) < g.r + r && ff < g.top && (g.bot == null || ff > g.bot - 1)) return true;
      }
      return false;
    };
    for (const c of M.colliders.circles) {
      out.circ++;
      if (c.top == null || c.top > S.groundY(c.x, c.z) - 2) out.circBad.push([+c.x.toFixed(1), +c.z.toFixed(1), c.y, c.top]);
    }
    for (const st of S.MST)
      for (const w of RN.WAYS)
        for (let s = 0; s <= w.L; s += 1) {
          const p = RN.wayAt(w, s);
          if (Math.hypot(p.x - st.F.ox, p.z - st.F.oz) > 90) continue;
          const X = RN.xsOf(w, p.k), e = Math.min(X.pl, X.pr) - 1.0;
          for (const l of [-e, -1.6, 0, 1.6, e]) {
            const x = p.x + p.tz * l, z = p.z - p.tx * l, q = { x, z };
            out.n++;
            if (mHit(x, z, 0.95, p.y + 0.3)) out.hits.push([w.id, +s.toFixed(0), l, +x.toFixed(1), +z.toFixed(1)]);
            else if (W.collideR(q, 0.95, p.y + 0.3) && Math.hypot(q.x - x, q.z - z) > 1e-3) out.other.push([w.id, +s.toFixed(0), l, +x.toFixed(1), +z.toFixed(1)]);
          }
        }
    return out;
  })()`);
  console.log(`cột / ghế / tủ ngầm: ${surf.circ} hình tròn va chạm, ${surf.circBad.length} chặn tới mặt đất; mặt đường trên các ga: ${surf.n} điểm, ${surf.hits.length} điểm bị va chạm metro chặn`);
  if (surf.other.length) console.log(`  (thông tin: ${surf.other.length} điểm bị vật của module khác chặn, không thuộc metro: ${JSON.stringify(surf.other.slice(0, 6))})`);
  if (surf.circBad.length) (bad++, console.log('  ✗ ' + JSON.stringify(surf.circBad.slice(0, 5))));
  if (surf.hits.length) (bad++, console.log('  ✗ ' + JSON.stringify(surf.hits.slice(0, 8))));
  ws.close();
}
console.log(bad ? `✗ ${bad} lỗi` : '✓ đạt');
process.exit(bad ? 1 : 0);
