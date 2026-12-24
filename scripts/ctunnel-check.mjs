/* Kiểm tra hầm nhánh tới ga cáp treo A (cableroute.js / cabletunnel.js).
 *
 *   node scripts/ctunnel-check.mjs                 — độ phủ đất: lấy mẫu mỗi 0.5m dọc tuyến, so đỉnh trần với mặt địa hình phía trên
 *   node scripts/ctunnel-check.mjs --cdp=9302      — thêm: dò lỗ hở trong trang đang chạy (?debug) qua Chrome DevTools:
 *        bắn tia từ lòng hầm lên mọi hướng nửa trên; tia nào ra tới mặt địa hình (nhìn từ dưới lên) hoặc không chạm gì = lỗ hở trần;
 *        rồi cho người đi bộ thật (walker.update) hết tuyến hai chiều, báo kẹt / rơi.
 * Thoát mã 1 nếu có lỗi. */
import { CAB, CAB_HW, CAB_J, CAB_TP, cabAt, cabF } from '../src/scene/cableroute.js';
import { hAt } from '../src/scene/terrain.js';

const ARCH_TOP = 2.2 + CAB_HW, // đỉnh vòm trên sàn
  SHELL = 0.6, // bề dày vỏ đá tối thiểu phía trên vòm (kể cả gần cửa)
  COVER = 4, // độ phủ yêu cầu ngoài đoạn gần cửa
  NEAR = 10; // đoạn gần cửa vòm (m) được nông dần
let bad = 0,
  min = 1e9,
  minT = 0,
  minFar = 1e9;
for (let t = 0; t <= CAB_TP - 0.5; t += 0.5) {
  const p = cabAt(t),
    F = cabF(t);
  let g = 1e9;
  for (let l = -CAB_HW - 1; l <= CAB_HW + 1; l += 0.25) g = Math.min(g, hAt(p.x + p.nx * l, p.z + p.nz * l));
  const c = g - F - ARCH_TOP;
  if (c < min) (min = c), (minT = t);
  if (t < CAB_TP - NEAR) minFar = Math.min(minFar, c);
  const need = t < CAB_TP - NEAR ? COVER : SHELL;
  if (c < need) {
    bad++;
    console.log(`  ✗ t=${t.toFixed(1)} (${p.x.toFixed(1)}, ${p.z.toFixed(1)}): trần ${(F + ARCH_TOP).toFixed(2)}, đất ${g.toFixed(2)}, phủ ${c.toFixed(2)} < ${need}`);
  }
}
console.log(`độ phủ đất trên trần: nhỏ nhất ${min.toFixed(2)} m (t=${minT}), ngoài ${NEAR} m gần cửa: ${minFar.toFixed(2)} m; dài ${CAB.L.toFixed(1)} m, cửa vòm t=${CAB_TP.toFixed(1)}`);

const cdp = process.argv.find((a) => a.startsWith('--cdp='));
if (cdp) {
  const port = cdp.slice(6),
    tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json(),
    tab = tabs.find((t) => t.type == 'page' && /debug|localhost/.test(t.url)),
    ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pend = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (pend.has(d.id)) pend.get(d.id)(d), pend.delete(d.id);
  };
  const run = (expression) =>
    new Promise((r) => {
      pend.set(++id, r);
      ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    }).then((d) => {
      if (d.result.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description || 'lỗi trong trang');
      return d.result.result.value;
    });
  const S = [];
  for (let t = 0; t <= CAB_TP - 4; t += t < 10 ? 0.5 : 2) {
    const p = cabAt(t);
    S.push([+t.toFixed(2), p.x, cabF(t), p.z, p.nx, p.nz]);
  }
  // mẫu thêm trong lòng hầm hải đăng ngay trước lỗ rẽ (nhìn lên lỗ)
  for (const k of [0.8, 0.3, -0.3, -0.8]) S.push([-1, CAB_J.x + CAB_J.dx * k, CAB_J.F, CAB_J.z + CAB_J.dz * k, CAB_J.dz, -CAB_J.dx]);
  // dò tia chỉ vào các mesh của nhóm đường hầm (vỏ đá, sàn, vòng cuốn...): tia ngửa ≥ 29° từ lòng hầm phải chạm vỏ trong 12 m,
  // không chạm gì = lọt ra ngoài vỏ (trong cảnh thật sẽ thấy mặt dưới địa hình / trời). Raycaster nạp động từ dev server (vite).
  const res = await run(`(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    if (typeof __sx == 'undefined') return { err: 'trang chưa mở với ?debug' };
    const sc = __sx.scene, S = ${JSON.stringify(S)};
    sc.updateMatrixWorld(true);
    // nhóm đường hầm = cha của mesh chạm đầu tiên khi bắn thẳng lên từ giữa tuyến
    const all = [];
    sc.traverse((o) => o.isMesh && !o.isInstancedMesh && all.push(o));
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();
    const m0 = S[Math.floor(S.length / 2)];
    rc.set(o.set(m0[1], m0[2] + 1.7, m0[3]), d.set(0, 1, 0));
    rc.far = 6;
    const h0 = rc.intersectObjects(all, false)[0];
    if (!h0) return { err: 'không thấy vỏ hầm giữa tuyến' };
    const cand = [];
    h0.object.parent.traverse((m) => {
      if (!m.isMesh) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      cand.push({ m, b: m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld) });
    });
    rc.far = 12;
    const leaks = []; let n = 0;
    for (const [t, x, F, z, nx, nz] of S) {
      // mesh có hộp bao trong 12 m quanh mẫu
      const near = cand.filter(({ b }) => b.min.x < x + 12 && b.max.x > x - 12 && b.min.z < z + 12 && b.max.z > z - 12 && b.max.y > F).map((c) => c.m);
      for (const lat of [-0.9, 0.9]) for (const hy of [1.4, 2.6]) {
        o.set(x + nx * lat, F + hy, z + nz * lat);
        for (let e = 0; e < 4; e++) for (let a = 0; a < 16; a++) {
          const el = 0.5 + (e / 3) * 1.0, az = (a / 16) * Math.PI * 2;
          d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
          rc.set(o, d); n++;
          if (!rc.intersectObjects(near, false).length) leaks.push([t, lat, hy, +el.toFixed(2), +az.toFixed(2)]);
        }
      }
    }
    return { rays: n, cand: cand.length, leaks: leaks.slice(0, 40), nLeak: leaks.length };
  })()`);
  if (res.err) throw new Error(res.err);
  console.log(`dò lỗ hở trần: ${res.rays} tia, ${res.cand} mesh ứng viên, ${res.nLeak} tia lọt ra ngoài`);
  for (const l of res.leaks) console.log('  ✗ lọt', JSON.stringify(l));
  if (res.nLeak) bad += res.nLeak;

  // đi bộ thử hai chiều: giữ phím W, quay mặt theo đường tâm, mô phỏng 60 khung/giây
  const P = [];
  for (let t = 0.3; t <= CAB.L; t += 1) {
    const p = cabAt(t);
    P.push([+t.toFixed(1), p.x, p.z]);
  }
  P.unshift([-2, CAB_J.x - CAB_J.dx * 0.8, CAB_J.z - CAB_J.dz * 0.8]); // trong hầm hải đăng
  const walk = await run(`(() => {
    const W = __sx.walker, cam = __sx.camera, P = ${JSON.stringify(P)};
    const out = [];
    for (const dir of [1, -1]) {
      const pts = dir > 0 ? P : [...P].reverse();
      __sx.tp(pts[0][1], pts[0][2], dir > 0 ? ${CAB_J.F + 0.2} : 30, pts[1][1], 0, pts[1][2]); // vào chế độ đi bộ + dịch chuyển
      const key = (type) => dispatchEvent(new KeyboardEvent(type, { code: 'KeyW' }));
      key('keydown');
      let maxStuck = 0, minY = 1e9, maxDrop = 0, last = cam.position.clone(), stuck = 0, frames = 0, k = 1;
      const rescues0 = W.rescues || 0;
      while (k < pts.length && frames < 60 * 300) {
        const [t, x, z] = pts[k];
        cam.lookAt(x, cam.position.y, z);
        const y0 = cam.position.y;
        W.update(1 / 60); frames++;
        maxDrop = Math.max(maxDrop, y0 - cam.position.y);
        if (Math.hypot(cam.position.x - x, cam.position.z - z) < 0.6) k++;
        if (cam.position.distanceTo(last) < 0.002) stuck++; else stuck = 0;
        maxStuck = Math.max(maxStuck, stuck);
        last.copy(cam.position);
        if (stuck > 120) break;
      }
      key('keyup');
      out.push({ dir, reached: k >= pts.length, at: pts[Math.min(k, pts.length - 1)][0], frames, maxStuck, maxDrop: +maxDrop.toFixed(3), rescues: (W.rescues || 0) - rescues0, end: cam.position.toArray().map((v) => +v.toFixed(2)) });
    }
    return out;
  })()`);
  for (const w of walk) {
    const ok = w.reached && w.rescues == 0 && w.maxDrop < 0.5;
    console.log(`đi bộ ${w.dir > 0 ? 'ngã ba → ga' : 'ga → ngã ba'}: ${ok ? 'OK' : '✗'} ${JSON.stringify(w)}`);
    if (!ok) bad++;
  }
  ws.close();
}
console.log(bad ? `✗ ${bad} lỗi` : '✓ đạt');
process.exit(bad ? 1 : 0);
