/* Kiểm tra hầm đi bộ dưới đáy biển Hòn Ngọc <-> mạng hầm đảo chính (hnroute.js / hntunnel.js; ngã ba trên hầm ga cáp treo).
 *
 *   node scripts/hntunnel-check.mjs              — độ phủ dọc tuyến (mỗi 0.5 m, ngang 9 điểm qua bề rộng vòm):
 *        dưới biển: đỉnh vòm (kể cả phần lồi của vách đá) phải nằm dưới đáy biển (mặt lưới thấp nhất trong các lưới đáy) ≥ 3 m;
 *        dưới đất liền: ≥ 1.5 m; 9 m sát cửa Hòn Ngọc: ≥ 0.5 m. Bậc ≤ 0.2 m, dốc đoạn dốc ≤ 8 %, sàn đầu ống khớp sàn hầm cáp;
 *        hầm nhánh nối cách các hầm khác (hầm chính, hầm hải đăng, hầm ra suối, hầm cáp ngoài ngã ba) ≥ 6 m (vỏ không chạm);
 *        không còn cửa / rãnh / lối đá nào trên mặt đất đảo chính. Rãnh hở / lối đá Hòn Ngọc không chạm quán, bungalow, dừa, võng.
 *   node scripts/hntunnel-check.mjs --cdp=9305   — thêm, qua Chrome DevTools trang đang chạy (?debug):
 *        bắn tia từ lòng hầm (cả lòng hầm ga cáp treo quanh ngã ba) theo mọi hướng (cúi 11° .. ngửa 86°): tia không chạm vỏ
 *        hầm (mesh hầm Hòn Ngọc + mesh mạng hầm chính) trong 40 m, không còn trong lòng một ống và không ra qua lỗ cửa vòm = khe hở;
 *        đi bộ thật (walker.update, giữ W, 60 khung/s) từ trong hầm ga cáp treo (gần ngã ba hầm hải đăng, mạng hầm chính)
 *        qua ngã ba, hết hầm nhánh, dưới biển, lên cửa Hòn Ngọc tới chiếu nghỉ quán, và chiều ngược lại (cả chạy nhanh):
 *        báo kẹt / rơi / cứu hộ / bậc lớn nhất dưới chân; mặt biển ẩn khi ở sâu trong hầm, hiện lại khi ra ngoài.
 * Thoát mã 1 nếu có lỗi. */
import * as THREE from 'three';
import { register } from 'node:module';
// chạy module của Vite trong Node (như metro-check): texload.js nhập ktx2-list.json không kèm `with { type: 'json' }` và dùng import.meta.env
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
const { CAB_T_HN, HN, HN_ARCH, HN_HW, HN_J, HN_LINK_HN, HN_PH, HN_STAIRS, HN_TUBE, hnAt, hnF, hnFref } = await import('../src/scene/hnroute.js');
const { CAB, cabAt, cabF } = await import('../src/scene/cableroute.js');
const { EXIT, EXIT_TP, exitF } = await import('../src/scene/exitroute.js');
const { BRANCH, LH, SUMMIT, TUNNEL } = await import('../src/scene/route.js');
const { hAt } = await import('../src/scene/terrain.js');
const { floorAt, reefMeshH } = await import('../src/scene/divesite.js');
const { BG, BUNGALOWS, CAFE, HAMMOCKS, PALMS } = await import('../src/scene/honngocsite.js');

const [T0, T1] = HN_TUBE,
  BUMP = 0.35, // vách đá lồi ra ngoài tối đa (hntunnel.js: fbm-0.32 ≤ 0.68 × 0.5)
  NEAR = 9;
let bad = 0;
const mins = { sea: 1e9, land: 1e9, near: 1e9 },
  at = {};
for (let t = T0; t <= T1; t += 0.5) {
  const p = hnAt(t),
    crown = hnFref(t) + HN_ARCH + BUMP * Math.max(0, Math.min(1, (t - T0) / 2.2, (T1 - t) / 2.6));
  let g = 1e9,
    sb = 1e9;
  for (let l = -HN_HW - 0.6; l <= HN_HW + 0.6; l += (HN_HW * 2 + 1.2) / 8) {
    const x = p.x + p.nx * l,
      z = p.z + p.nz * l;
    g = Math.min(g, hAt(x, z));
    sb = Math.min(sb, hAt(x, z), floorAt(x, z), reefMeshH(x, z));
  }
  const nearP = t < T0 + NEAR,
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
const LK = HN_STAIRS.link;
console.log(
  `độ phủ trên đỉnh vòm: dưới biển nhỏ nhất ${mins.sea.toFixed(2)} m (t=${at.sea?.toFixed(1)}), dưới đất ${mins.land.toFixed(2)} m (t=${at.land?.toFixed(1)}), sát cửa Hòn Ngọc ${mins.near.toFixed(2)} m; ` +
    `tuyến dài ${HN.L.toFixed(1)} m (ống có trần ${(T1 - T0).toFixed(1)} m), hầm nhánh nối ${(HN.L - HN.tStairM).toFixed(1)} m từ đỉnh cầu thang đảo chính tới ngã ba ` +
    `(${HN_J.x.toFixed(1)}, ${HN_J.z.toFixed(1)}) trên hầm ga cáp treo t=${CAB_T_HN}; sàn cửa Hòn Ngọc ${HN_PH}, sàn ngã ba ${HN_J.F.toFixed(2)}, sàn sâu nhất ${Math.min(...HN.pts.map((p) => hnF(p.t))).toFixed(2)}`,
);
// bậc ≤ 0.2 m; dốc đoạn dốc ≤ 8 % (mỗi 0.05 m: chênh > 2 cm là bậc, còn lại là dốc)
{
  let mx = 0,
    slope = 0;
  for (let t = 0; t < HN.L - 0.05; t += 0.05) {
    const d = Math.abs(hnF(t + 0.05) - hnF(t));
    mx = Math.max(mx, d);
    if (d < 0.02) slope = Math.max(slope, d / 0.05);
  }
  console.log(`bậc cao nhất ${mx.toFixed(3)} m; dốc lớn nhất ${(slope * 100).toFixed(1)} %; hầm nhánh nối: dốc ${(LK.s * 100).toFixed(1)} % + ${LK.nF} bậc × ${LK.rise} m`);
  if (mx > 0.2) bad++, console.log('  ✗ bậc > 0.2 m');
  if (slope > 0.08) bad++, console.log('  ✗ dốc > 8 %');
  // sàn đầu ống so với sàn hầm cáp dưới mép lỗ (hai bên lỗ và giữa)
  let dj = 0;
  for (const l of [-HN_HW, 0, HN_HW]) dj = Math.max(dj, Math.abs(hnF(HN.L) + HN_J.sC * HN_J.side * l - cabF(CAB_T_HN + HN_J.side * l)));
  console.log(`sàn đầu ống lệch sàn hầm cáp ${dj.toFixed(3)} m`);
  if (dj > 0.05) bad++, console.log('  ✗ sàn ngã ba lệch > 5 cm');
}
// hầm nhánh nối cách các hầm khác ≥ 6 m (tâm - tâm 3D; vỏ ống ~ HW + 0.5 mỗi bên)
{
  const lk = HN.pts.filter((p) => p.t >= HN.tStairM - 2 && p.t < HN.L - 9).map((p) => [p.x, hnF(p.t) + 1.9, p.z]);
  const others = [];
  for (let s = TUNNEL.sP1; s <= TUNNEL.sP2; s += 1) others.push(['hầm chính', SUMMIT.x + s, 20, SUMMIT.z]);
  const bc = new THREE.CatmullRomCurve3(BRANCH.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  for (const v of bc.getSpacedPoints(200)) others.push(['hầm hải đăng', v.x, LH.yb + 4, v.z]);
  for (const p of EXIT.pts) if (p.t <= EXIT_TP) others.push(['hầm ra suối', p.x, exitF(p.t) + 1.9, p.z]);
  for (let t = 0; t <= CAB.tP; t += 0.5) if (Math.abs(t - CAB_T_HN) > 9) others.push(['hầm cáp (ngoài ngã ba)', cabAt(t).x, cabF(t) + 1.9, cabAt(t).z]);
  let best = [1e9, ''];
  for (const a of lk) for (const [nm, x, y, z] of others) {
    const d = Math.hypot(a[0] - x, (a[1] - y) * (nm == 'hầm chính' || nm == 'hầm hải đăng' ? 0 : 1), a[2] - z);
    if (d < best[0]) best = [d, nm];
  }
  console.log(`hầm nhánh nối cách hầm khác gần nhất ${best[0].toFixed(1)} m (${best[1]})`);
  if (best[0] < 6) bad++, console.log('  ✗ hầm nhánh nối quá gần hầm khác');
}
// rãnh hở + lối đá Hòn Ngọc: khoảng cách tới quán / bungalow / dừa / võng (vùng chân + 0.5 m); đảo chính không còn rãnh / cửa
{
  const open = HN.pts.filter((p) => p.t < T0).concat(HN_LINK_HN);
  const mainOpen = HN.pts.filter((p) => p.t > T0 && hAt(p.x, p.z) - (hnF(p.t) + HN_ARCH) < 1.5 && p.t > HN.L / 2);
  if (mainOpen.length) bad++, console.log(`  ✗ ${mainOpen.length} mẫu ống phía đảo chính nhô gần mặt đất (< 1.5 m)`);
  let dCafe = 1e9,
    dBg = 1e9,
    dPalm = 1e9;
  for (const p of open) {
    for (const l of [-HN_HW - 0.85, 0, HN_HW + 0.85]) {
      const x = p.x + (p.nx || 0) * l,
        z = p.z + (p.nz || 0) * l;
      const [lx, lz] = CAFE.toL(x, z);
      dCafe = Math.min(dCafe, Math.hypot(Math.max(0, Math.abs(lx) - CAFE.HX), Math.max(0, CAFE.Z0 - lz, lz - CAFE.Z1)));
      for (const B of BUNGALOWS) {
        const [bx, bz] = B.toL(x, z);
        dBg = Math.min(dBg, Math.hypot(Math.max(0, BG.SX - bx, bx - BG.RW), Math.max(0, -BG.RD - B.steps.length * BG.tread - bz, bz - BG.PZ)));
      }
      for (const q of [...PALMS, ...HAMMOCKS.flat()]) dPalm = Math.min(dPalm, Math.hypot(x - q.x, z - q.z));
    }
  }
  console.log(`rãnh / lối đá Hòn Ngọc cách: quán ${dCafe.toFixed(2)} m, bungalow ${dBg.toFixed(2)} m, dừa / võng ${dPalm.toFixed(2)} m`);
  if (dCafe < 0.5 || dBg < 0.5 || dPalm < 1) bad++, console.log('  ✗ quá gần công trình Hòn Ngọc');
  const wet = open.filter((p) => hAt(p.x, p.z) < 1.5);
  if (wet.length) bad++, console.log(`  ✗ ${wet.length} điểm rãnh / lối đá thấp dưới 1.5 m (chạm nước / khu lặn)`);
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
  // mẫu: lòng ống Hòn Ngọc (bỏ 1.2 m sát cửa Hòn Ngọc: lỗ vòm cửa là chỗ hở có chủ đích) tới hết ống; lòng hầm cáp quanh ngã ba
  const S = [];
  for (let t = T0 + 1.2; t <= HN.L - 0.3; t += t > HN.L - 14 ? 0.5 : 1.5) {
    const p = hnAt(t);
    S.push([+t.toFixed(2), p.x, hnFref(t), p.z, p.nx, p.nz]);
  }
  for (let t = CAB_T_HN - 6; t <= CAB_T_HN + 6; t += 0.5) {
    const c = cabAt(t);
    S.push([-t, c.x, cabF(t), c.z, c.nx, c.nz]);
  }
  const res = await run(`(async () => {
    const THREE = await import('/node_modules/.vite/deps/three.js');
    const RT = await import('/src/scene/hnroute.js');
    const CR = await import('/src/scene/cableroute.js');
    if (typeof __sx == 'undefined' || !__sx.hnTunnel) return { err: 'trang chưa mở với ?debug' };
    // điểm còn trong lòng một ống (tia chạy dọc theo hầm mà chưa chạm vách): không phải lỗ hở
    const inHN = (q) => { const e = RT.hnNear(q.x, q.z); if (!e || Math.abs(e.lat) > RT.HN_HW - 0.05 || e.t < RT.HN_TUBE[0] || Math.abs(e.along) > 0.6) return false; const F = RT.hnFref(e.t); return q.y > F - 0.3 && q.y < F + RT.HN_ARCH - 0.05; };
    const inCab = (q) => { const e = CR.cabNear(q.x, q.z); if (!e || Math.abs(e.lat) > RT.HN_HW - 0.05 || e.t > CR.CAB_TP - 1 || Math.abs(e.along) > 0.6) return false; const F = CR.cabF(e.t); return q.y > F - 0.3 && q.y < F + RT.HN_ARCH - 0.05; };
    // tia đi ra qua lỗ vòm cửa Hòn Ngọc / cửa vòm hầm ga cáp treo (chỗ hở có chủ đích)
    const CP = CR.cabAt(CR.CAB_TP), PORT = [...RT.HN_PORTALS, { ...CP, y: CR.cabF(CR.CAB_TP) + 2, out: 1 }];
    const viaPortal = (o, d) => PORT.some((P) => { const nx = P.tx * P.out, nz = P.tz * P.out, dn = d.x * nx + d.z * nz; if (dn <= 1e-4) return false; const s = ((P.x - o.x) * nx + (P.z - o.z) * nz) / dn; if (s < 0 || s > 40) return false; const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s, l = (x - P.x) * P.nx + (z - P.z) * P.nz, F = P.y - 2; return Math.abs(l) < RT.HN_HW && y < F + RT.HN_ARCH; });
    const G = __sx.hnTunnel.group, scene = G.parent, J = RT.HN_J, jp = new THREE.Vector3(J.x, J.F + 2, J.z);
    scene.updateMatrixWorld(true);
    // vỏ mạng hầm chính: nhóm gốc có mesh nhỏ (cao < 40 m) bao tâm ngã ba
    const roots = [G];
    for (const r of scene.children) {
      if (r === G || !r.isGroup) continue;
      let hit = false;
      r.traverse((m) => { if (hit || !m.isMesh || m.isInstancedMesh) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld); if (b.max.y - b.min.y < 40 && b.containsPoint(jp)) hit = true; });
      if (hit) roots.push(r);
    }
    for (const c of G.children) c.visible = true;
    G.traverse((o) => { if (o.isGroup) o.visible = true; });
    const cand = [];
    for (const R of roots) R.traverse((m) => {
      if (!m.isMesh || m.isInstancedMesh || m.material.colorWrite === false || m.material.transparent) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      cand.push({ m, b: m.geometry.boundingBox.clone().applyMatrix4(m.matrixWorld) });
    });
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(), e20 = new THREE.Vector3();
    rc.far = 40; // tia dọc lòng ống chạm vách cuối khúc cong ở ~20-30 m; tia lọt qua khe không chạm vỏ hầm nào
    const S = ${JSON.stringify(S)}, leaks = []; let n = 0;
    for (const [t, x, F, z, nx, nz] of S) {
      const near = cand.filter(({ b }) => b.min.x < x + 42 && b.max.x > x - 42 && b.min.z < z + 42 && b.max.z > z - 42 && b.max.y > F - 6 && b.min.y < F + 30).map((c) => c.m);
      for (const lat of [-1.0, 0, 1.0]) for (const hy of [0.9, 2.0, 3.0]) {
        o.set(x + nx * lat, F + hy, z + nz * lat);
        for (let e = 0; e < 6; e++) for (let a = 0; a < 24; a++) {
          const el = -0.2 + (e / 5) * 1.7, az = (a / 24) * Math.PI * 2;
          d.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
          rc.set(o, d); n++;
          if (rc.intersectObjects(near, false).length) continue;
          e20.copy(o).addScaledVector(d, 40);
          if (inHN(e20) || inCab(e20) || viaPortal(o, d)) continue;
          leaks.push([t, lat, hy, +el.toFixed(2), +az.toFixed(2)]);
        }
      }
    }
    return { rays: n, roots: roots.length, cand: cand.length, leaks: leaks.slice(0, 40), nLeak: leaks.length };
  })()`);
  if (res.err) throw new Error(res.err);
  console.log(`dò khe hở vỏ hầm (ống Hòn Ngọc + ngã ba hầm cáp): ${res.rays} tia, ${res.roots} nhóm gốc, ${res.cand} mesh ứng viên, ${res.nLeak} tia lọt ra ngoài`);
  for (const l of res.leaks) console.log('  ✗ lọt (t<0: quãng trên hầm cáp)', JSON.stringify(l));
  if (res.nLeak) bad += res.nLeak;

  // đi bộ / chạy thử hai chiều: từ hầm ga cáp treo (t = 8, sát ngã ba hầm hải đăng) -> ngã ba -> hết tuyến -> chiếu nghỉ quán
  const Pt = [];
  for (let t = 8; t < CAB_T_HN; t += 1) Pt.push([-t, cabAt(t).x, cabAt(t).z]);
  Pt.push([-CAB_T_HN, HN_J.x, HN_J.z]);
  for (let t = HN.L - 0.3; t >= 0.3; t -= 1) {
    const p = hnAt(t);
    Pt.push([+t.toFixed(1), p.x, p.z]);
  }
  Pt.push([-1000, HN_LINK_HN[2].x, HN_LINK_HN[2].z]); // chiếu nghỉ quán Hòn Ngọc
  const y0 = { a: cabF(8) + 0.4, b: 30 };
  const walk = await run(`(() => {
    const W = __sx.walker, cam = __sx.camera, P = ${JSON.stringify(Pt)}, T = __sx.hnTunnel, Y = ${JSON.stringify(y0)};
    const out = [];
    for (const run of [false, true]) for (const dir of [1, -1]) {
      const pts = dir > 0 ? P : [...P].reverse();
      __sx.tp(pts[0][1], pts[0][2], dir > 0 ? Y.a : Y.b, pts[1][1], 0, pts[1][2]);
      const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code }));
      key('keydown', 'KeyW');
      if (run) key('keydown', 'ShiftLeft');
      let maxStuck = 0, maxDrop = 0, maxRise = 0, last = cam.position.clone(), stuck = 0, frames = 0, k = 1, minY = 1e9, hid = 0, inside = 0, gPrev = null, stepAt = null;
      const rescues0 = W.rescues || 0;
      while (k < pts.length && frames < 60 * 500) {
        const [t, x, z] = pts[k];
        cam.lookAt(x, cam.position.y, z);
        const y0 = cam.position.y;
        W.update(1 / 60); frames++;
        T.update(1 / 60, cam, true);
        // bậc dưới chân: chênh mặt bước giữa hai khung liên tiếp
        const g = W.groundAt(cam.position.x, cam.position.z);
        if (gPrev != null && Math.abs(g - gPrev) > maxRise) (maxRise = Math.abs(g - gPrev)), (stepAt = [+cam.position.x.toFixed(2), +cam.position.z.toFixed(2), +gPrev.toFixed(2), +g.toFixed(2), t]);
        gPrev = g;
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
      out.push({ run, dir, reached: k >= pts.length, at: pts[Math.min(k, pts.length - 1)][0], frames, maxStuck, maxDrop: +maxDrop.toFixed(3), maxStep: +maxRise.toFixed(3), stepAt, rescues: (W.rescues || 0) - rescues0, minEye: +minY.toFixed(2), inside, hid, hideAtEnd: T.hideWater, end: cam.position.toArray().map((v) => +v.toFixed(2)) });
    }
    return out;
  })()`);
  for (const w of walk) {
    const ok = w.reached && w.rescues == 0 && w.maxDrop < 0.5 && w.maxStep <= 0.2 && w.minEye < -7 && w.hid > 0 && !w.hideAtEnd;
    console.log(`${w.run ? 'chạy' : 'đi bộ'} ${w.dir > 0 ? 'hầm ga cáp treo → ngã ba → Hòn Ngọc' : 'Hòn Ngọc → ngã ba → hầm ga cáp treo'}: ${ok ? 'OK' : '✗'} ${JSON.stringify(w)}`);
    if (!ok) bad++;
  }
  ws.close();
}
console.log(bad ? `✗ ${bad} lỗi` : '✓ đạt');
process.exit(bad ? 1 : 0);
