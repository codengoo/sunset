/* Kiểm tra hầm đi bộ dưới đáy biển đảo chính <-> Hòn Ngọc (hnroute.js / hntunnel.js).
 *
 *   node scripts/hntunnel-check.mjs              — độ phủ dọc tuyến (mỗi 0.5 m, ngang 9 điểm qua bề rộng vòm):
 *        dưới biển: đỉnh vòm (kể cả phần lồi của vách đá) phải nằm dưới đáy biển (mặt lưới thấp nhất trong các lưới đáy) ≥ 3 m;
 *        dưới đất liền: ≥ 1.5 m; 9 m sát mỗi cửa: ≥ 0.5 m. Thêm: rãnh hở / lối đá không chạm quán cà phê, bungalow, dừa, võng.
 *   node scripts/hntunnel-check.mjs --cdp=9305   — thêm, qua Chrome DevTools trang đang chạy (?debug):
 *        bắn tia từ lòng hầm lên mọi hướng nửa trên (ngửa 29°..86°): tia không chạm vỏ hầm trong 12 m = lỗ hở trần;
 *        đi bộ thật (walker.update, giữ W, 60 khung/s) hết tuyến hai chiều (cả chạy nhanh): báo kẹt / rơi / cứu hộ;
 *        mặt biển ẩn khi ở sâu trong hầm, hiện lại khi ra ngoài.
 * Thoát mã 1 nếu có lỗi. */
import { HN, HN_ARCH, HN_HW, HN_LINK_HN, HN_LINK_M, HN_PH, HN_PM, HN_TUBE, hnAt, hnF, hnFref } from '../src/scene/hnroute.js';
import { hAt } from '../src/scene/terrain.js';
import { floorAt, reefMeshH, DIVE_SITES } from '../src/scene/divesite.js';
import { BG, BUNGALOWS, CAFE, HAMMOCKS, PALMS } from '../src/scene/honngocsite.js';

const [T0, T1] = HN_TUBE,
  BUMP = 0.35, // vách đá lồi ra ngoài tối đa (hntunnel.js: fbm-0.32 ≤ 0.68 × 0.5)
  NEAR = 9;
let bad = 0;
const mins = { sea: 1e9, land: 1e9, near: 1e9 },
  at = {};
for (let t = T0; t <= T1; t += 0.5) {
  const p = hnAt(t),
    crown = hnFref(t) + HN_ARCH + BUMP * Math.max(0, Math.min(1, (t - T0) / 2.2, (T1 - t) / 2.2));
  let g = 1e9,
    sb = 1e9;
  for (let l = -HN_HW - 0.6; l <= HN_HW + 0.6; l += (HN_HW * 2 + 1.2) / 8) {
    const x = p.x + p.nx * l,
      z = p.z + p.nz * l;
    g = Math.min(g, hAt(x, z));
    sb = Math.min(sb, hAt(x, z), floorAt(x, z), reefMeshH(x, z));
  }
  const nearP = t < T0 + NEAR || t > T1 - NEAR,
    sea = g < 0.3,
    c = (sea ? sb : g) - crown,
    kind = nearP ? 'near' : sea ? 'sea' : 'land',
    need = nearP ? 0.5 : sea ? 3 : 1.5;
  if (c < mins[kind]) (mins[kind] = c), (at[kind] = t);
  if (c < need) {
    bad++;
    console.log(`  ✗ t=${t.toFixed(1)} (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) ${kind}: đỉnh vòm ${crown.toFixed(2)}, ${sea ? 'đáy biển' : 'mặt đất'} ${(sea ? sb : g).toFixed(2)}, phủ ${c.toFixed(2)} < ${need}`);
  }
}
console.log(
  `độ phủ trên đỉnh vòm: dưới biển nhỏ nhất ${mins.sea.toFixed(2)} m (t=${at.sea?.toFixed(1)}), dưới đất ${mins.land.toFixed(2)} m (t=${at.land?.toFixed(1)}), sát cửa ${mins.near.toFixed(2)} m; ` +
    `tuyến dài ${HN.L.toFixed(1)} m, đoạn có trần ${(T1 - T0).toFixed(1)} m, sàn cửa Hòn Ngọc ${HN_PH}, cửa đảo chính ${HN_PM}, sàn sâu nhất ${Math.min(...HN.pts.map((p) => hnF(p.t))).toFixed(2)}`,
);
// bậc ≤ 0.2 m
{
  let mx = 0;
  for (let t = 0; t < HN.L; t += 0.05) mx = Math.max(mx, Math.abs(hnF(t + 0.05) - hnF(t)));
  console.log(`bậc cao nhất ${mx.toFixed(3)} m`);
  if (mx > 0.2) bad++, console.log('  ✗ bậc > 0.2 m');
}
// rãnh hở + lối đá: khoảng cách tới quán / bungalow / dừa / võng (vùng chân + 0.5 m)
{
  const open = HN.pts.filter((p) => p.t < T0 || p.t > T1).concat(HN_LINK_HN, HN_LINK_M);
  let dCafe = 1e9,
    dBg = 1e9,
    dPalm = 1e9;
  for (const p of open) {
    for (const l of [-HN_HW - 0.85, 0, HN_HW + 0.85]) {
      const x = p.x + (p.nx || 0) * l,
        z = p.z + (p.nz || 0) * l;
      const [lx, lz] = CAFE.toL(x, z);
      // quán: sàn + cọc trong lx∈[-HX, HX], lz∈[Z0, Z1]; chiếu nghỉ tới LZ (lối đá được phép chạm chiếu nghỉ)
      dCafe = Math.min(dCafe, Math.hypot(Math.max(0, Math.abs(lx) - CAFE.HX), Math.max(0, CAFE.Z0 - lz, lz - CAFE.Z1)));
      for (const B of BUNGALOWS) {
        const [bx, bz] = B.toL(x, z);
        dBg = Math.min(dBg, Math.hypot(Math.max(0, BG.SX - bx, bx - BG.RW), Math.max(0, -BG.RD - B.steps.length * BG.tread - bz, bz - BG.PZ)));
      }
      for (const q of [...PALMS, ...HAMMOCKS.flat()]) dPalm = Math.min(dPalm, Math.hypot(x - q.x, z - q.z));
    }
  }
  console.log(`rãnh / lối đá cách: quán ${dCafe.toFixed(2)} m, bungalow ${dBg.toFixed(2)} m, dừa / võng ${dPalm.toFixed(2)} m`);
  if (dCafe < 0.5 || dBg < 0.5 || dPalm < 1) bad++, console.log('  ✗ quá gần công trình Hòn Ngọc');
  // khu lặn: rãnh hở / cửa không nằm dưới nước
  const wet = open.filter((p) => hAt(p.x, p.z) < 1.5);
  if (wet.length) bad++, console.log(`  ✗ ${wet.length} điểm rãnh / lối đá thấp dưới 1.5 m (chạm nước / khu lặn)`);
  void DIVE_SITES;
}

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
  // mẫu trong lòng hầm (bỏ 1 m sát mỗi cửa: lỗ vòm cửa là chỗ hở có chủ đích)
  const S = [];
  for (let t = T0 + 1.2; t <= T1 - 1.2; t += 1.5) {
    const p = hnAt(t);
    S.push([+t.toFixed(2), p.x, hnFref(t), p.z, p.nx, p.nz]);
  }
  const res = await run(`(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const RT = await import('/src/scene/hnroute.js');
    // điểm còn trong lòng ống (tia chạy dọc theo cầu thang / hành lang mà chưa chạm vách): không phải lỗ hở
    const inLumen = (q) => { const e = RT.hnNear(q.x, q.z); if (!e || Math.abs(e.lat) > RT.HN_HW - 0.05 || e.t < RT.HN_TUBE[0] || e.t > RT.HN_TUBE[1]) return false; const F = RT.hnFref(e.t); return q.y > F - 0.3 && q.y < F + RT.HN_ARCH - 0.05; };
    const e12 = new THREE.Vector3();
    // tia đi ra qua lỗ vòm cửa (chỗ hở có chủ đích)
    const viaPortal = (o, d) => RT.HN_PORTALS.some((P) => { const nx = P.tx * P.out, nz = P.tz * P.out, dn = d.x * nx + d.z * nz; if (dn <= 1e-4) return false; const s = ((P.x - o.x) * nx + (P.z - o.z) * nz) / dn; if (s < 0 || s > 16) return false; const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s, l = (x - P.x) * P.nx + (z - P.z) * P.nz, F = P.y - 2; return Math.abs(l) < RT.HN_HW && y < F + RT.HN_ARCH; });
    if (typeof __sx == 'undefined' || !__sx.hnTunnel) return { err: 'trang chưa mở với ?debug' };
    const G = __sx.hnTunnel.group, S = ${JSON.stringify(S)};
    G.updateMatrixWorld(true);
    for (const c of G.children) c.visible = true;
    G.traverse((o) => { if (o.isGroup) o.visible = true; });
    const cand = [];
    G.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || m.material.colorWrite === false) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      cand.push({ m, b: m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld) });
    });
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();
    rc.far = 20;
    const leaks = []; let n = 0;
    for (const [t, x, F, z, nx, nz] of S) {
      const near = cand.filter(({ b }) => b.min.x < x + 20 && b.max.x > x - 20 && b.min.z < z + 20 && b.max.z > z - 20 && b.max.y > F).map((c) => c.m);
      for (const lat of [-0.9, 0.9]) for (const hy of [1.4, 2.6]) {
        o.set(x + nx * lat, F + hy, z + nz * lat);
        for (let e = 0; e < 4; e++) for (let a = 0; a < 16; a++) {
          const el = 0.5 + (e / 3) * 1.0, az = (a / 16) * Math.PI * 2;
          d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
          rc.set(o, d); n++;
          if (!rc.intersectObjects(near, false).length && !inLumen(e12.copy(o).addScaledVector(d, 20)) && !viaPortal(o, d)) leaks.push([t, lat, hy, +el.toFixed(2), +az.toFixed(2)]);
        }
      }
    }
    return { rays: n, cand: cand.length, leaks: leaks.slice(0, 40), nLeak: leaks.length };
  })()`);
  if (res.err) throw new Error(res.err);
  console.log(`dò lỗ hở trần: ${res.rays} tia, ${res.cand} mesh ứng viên, ${res.nLeak} tia lọt ra ngoài`);
  for (const l of res.leaks) console.log('  ✗ lọt', JSON.stringify(l));
  if (res.nLeak) bad += res.nLeak;

  // đi bộ / chạy thử hai chiều: giữ phím W (+Shift), quay mặt theo đường tâm, mô phỏng 60 khung/giây
  const Pt = [];
  Pt.push([-3, HN_LINK_HN[2].x, HN_LINK_HN[2].z]); // chiếu nghỉ quán
  for (let t = 0.3; t <= HN.L; t += 1) {
    const p = hnAt(t);
    Pt.push([+t.toFixed(1), p.x, p.z]);
  }
  Pt.push([HN.L + 3, HN_LINK_M[HN_LINK_M.length - 1].x, HN_LINK_M[HN_LINK_M.length - 1].z]); // đường mòn đảo chính
  const walk = await run(`(() => {
    const W = __sx.walker, cam = __sx.camera, P = ${JSON.stringify(Pt)}, T = __sx.hnTunnel;
    const out = [];
    for (const run of [false, true]) for (const dir of [1, -1]) {
      const pts = dir > 0 ? P : [...P].reverse();
      __sx.tp(pts[0][1], pts[0][2], 30, pts[1][1], 0, pts[1][2]);
      const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code }));
      key('keydown', 'KeyW');
      if (run) key('keydown', 'ShiftLeft');
      let maxStuck = 0, maxDrop = 0, last = cam.position.clone(), stuck = 0, frames = 0, k = 1, minY = 1e9, hid = 0, inside = 0, headHit = 0;
      const rescues0 = W.rescues || 0;
      while (k < pts.length && frames < 60 * 400) {
        const [t, x, z] = pts[k];
        cam.lookAt(x, cam.position.y, z);
        const y0 = cam.position.y;
        W.update(1 / 60); frames++;
        T.update(1 / 60, cam, true);
        if (T.inside) inside++;
        if (T.hideWater) hid++;
        minY = Math.min(minY, cam.position.y);
        maxDrop = Math.max(maxDrop, y0 - cam.position.y);
        if (Math.hypot(cam.position.x - x, cam.position.z - z) < 0.7) k++;
        if (cam.position.distanceTo(last) < 0.002) stuck++; else stuck = 0;
        maxStuck = Math.max(maxStuck, stuck);
        last.copy(cam.position);
        if (stuck > 120) break;
      }
      key('keyup', 'KeyW');
      key('keyup', 'ShiftLeft');
      T.update(1 / 60, cam, true);
      out.push({ run, dir, reached: k >= pts.length, at: pts[Math.min(k, pts.length - 1)][0], frames, maxStuck, maxDrop: +maxDrop.toFixed(3), rescues: (W.rescues || 0) - rescues0, minEye: +minY.toFixed(2), inside, hid, hideAtEnd: T.hideWater, end: cam.position.toArray().map((v) => +v.toFixed(2)) });
    }
    return out;
  })()`);
  for (const w of walk) {
    const ok = w.reached && w.rescues == 0 && w.maxDrop < 0.5 && w.minEye < -7 && w.hid > 0 && !w.hideAtEnd;
    console.log(`${w.run ? 'chạy' : 'đi bộ'} ${w.dir > 0 ? 'Hòn Ngọc → đảo chính' : 'đảo chính → Hòn Ngọc'}: ${ok ? 'OK' : '✗'} ${JSON.stringify(w)}`);
    if (!ok) bad++;
  }
  ws.close();
}
console.log(bad ? `✗ ${bad} lỗi` : '✓ đạt');
process.exit(bad ? 1 : 0);
