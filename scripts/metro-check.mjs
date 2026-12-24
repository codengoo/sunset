/* Kiểm tra tàu điện ngầm M1 (metrosite.js / metro.js).
 *
 *   node scripts/metro-check.mjs              — tĩnh: tuyến làm trơn lệch ≤ 0.5 m so với METRO; độ phủ trên đỉnh ống hầm;
 *        khoảng cách 3D tới hầm đi bộ Hòn Ngọc (hnroute.js) và hầm nhánh hải đăng (route.js BRANCH) ≥ 10 m;
 *        kiốt cửa lên không nằm trên lòng đường ô tô; bậc thang ≤ 0.2 m.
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
const { BED_Y, CAR, CONC_H, CONC_Y, HALL_H, KIOSK, LAT_BACK, LAT_WALL, M1, MST, PLAT_Y, SHAFT, STAIR, TUBE_R, TUBE_YC, fW, groundY, kioskW, m1At, m1Lat } = await import('../src/scene/metrosite.js');
const { METRO, ROADS, STD, nearest } = await import('../src/scene/routes-plan.js');
const { HN, hnAt, hnF } = await import('../src/scene/hnroute.js');
const { BRANCH, LH } = await import('../src/scene/route.js');
const { roadQ, XS } = await import('../src/scene/roadnet.js');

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
/* kiốt */
for (const st of MST)
  for (const k of st.exits) {
    let dr = 1e9,
      rn = '';
    for (const [id, R] of Object.entries(ROADS))
      for (let a = KIOSK.a0; a <= KIOSK.a1; a += 0.5)
        for (const b of [-KIOSK.b, 0, KIOSK.b]) {
          const w = kioskW(k, a, b),
            d = Math.abs(nearest(R.pts, w.x, w.z).d);
          if (d < dr) ((dr = d), (rn = id));
        }
    // đường đã dựng (roads.js có thể dời cục bộ so với quy hoạch): mép mặt nhựa, tính cả thềm + bậc trước cửa
    let dq = 1e9;
    const aEnd = KIOSK.a1 + k.apron + k.steps.length * 0.32;
    for (let a = KIOSK.a0; a <= aEnd + 1e-6; a += 0.25)
      for (const b of [-KIOSK.b, 0, KIOSK.b]) {
        const w = kioskW(k, a, b),
          q = roadQ(w.x, w.z);
        if (q) dq = Math.min(dq, q.d - XS.paved);
      }
    const moved = Math.hypot(k.x - k.plan.x, k.z - k.plan.z);
    console.log(`  kiốt ${k.key} (${k.x.toFixed(1)}, ${k.z.toFixed(1)}) sàn +${k.fy.toFixed(2)}, dời ${moved.toFixed(1)} m so với quy hoạch, cách tim đường QH ${dr.toFixed(1)} m (${rn}), cách mép mặt nhựa đã dựng ${dq < 1e8 ? dq.toFixed(1) + ' m' : '> tầm'}, bậc ${k.steps.length}, giếng ${(k.fy - CONC_Y).toFixed(1)} m`);
    if (dr < STD.road.formationW / 2) fail(`kiốt ${k.key} lấn lòng đường quy hoạch`);
    if (dq < 0.3) fail(`kiốt ${k.key} lấn mặt nhựa đường đã dựng`);
    for (let i = 1; i < k.steps.length; i++) if (k.steps[i - 1].y - k.steps[i].y > 0.2) fail(`bậc kiốt ${k.key} > 0.2 m`);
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
  ws.close();
}
console.log(bad ? `✗ ${bad} lỗi` : '✓ đạt');
process.exit(bad ? 1 : 0);
