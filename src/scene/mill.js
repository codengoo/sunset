/* Nội thất nhà cối nước — trạm phát điện nhỏ:
 * - sàn ván (Old Wood Floor), xà ngang + kèo + ván lót mái, hố bánh răng sát tường phía suối có lan can
 * - trục guồng xuyên tường vào hố: bánh răng gỗ lớn (40 răng) quay cùng guồng, ăn khớp bánh răng lồng đèn (8 song)
 *   trên trục trung gian; puli gang + dây đai vải bố truyền lên máy phát
 * - máy phát kiểu cổ (hai chân cuộn dây đồng đứng, gông gang Green Metal Rust, phần ứng quấn đồng Metal 035, cổ góp + chổi than)
 * - cáp bọc vải chạy dọc sàn lên tường tới bảng điện (2 đồng hồ đo kim rung theo tốc độ, cầu dao), rồi lên xà tới bóng đèn
 * - bóng đèn Lightbulb 01 treo giữa nhà: đèn điểm ấm có bóng đổ riêng (chỉ nhà + đồ trong nhà đổ bóng -> rẻ), hắt ra cửa
 * - bàn gỗ (Wooden Table 01) dưới cửa sổ, ê-tô, mỏ lết, búa, cưa treo tường, thùng gỗ, can dầu
 * Trả về va chạm, update (theo góc guồng), trạng thái cho âm thanh. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MILL } from './stream.js';
import { WEATHERED, boxUV, bulbGlass, instanced, matte, pbr, pbrMat, timberBox } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { tex } from './util.js';
import { addGrime } from './groundgrime.js';
import { loadTex } from './texload.js';

const BASE = import.meta.env.BASE_URL + 'assets/';
/** lớp riêng cho bóng đổ của đèn trong nhà: chỉ vật bật lớp này mới đổ bóng vào shadow map của đèn */
const SH_LAYER = 7;

const M = MILL,
  W = M.wheel,
  P = M.pit,
  FY = M.FY;
/** lòng nhà (mặt trong tường) */
export const MILL_ROOM = { x0: M.x0 + M.T, x1: M.x1 - M.T, z0: M.z0 + M.T, z1: M.z1 - M.T, y: FY };
/** đang đứng trong nhà (x, z, cao độ chân) */
export const inMill = (x, z, feet) =>
  x > MILL_ROOM.x0 - 0.05 && x < MILL_ROOM.x1 + 0.05 && z > MILL_ROOM.z0 - 0.05 && z < MILL_ROOM.z1 + 0.25 && feet > FY - 1.2 && feet < FY + 2.2;

const R = MILL_ROOM,
  GR = 1.25, // bán kính vòng chia bánh răng lớn
  PR = 0.25, // bán kính vòng chia bánh răng lồng đèn
  NG = 40,
  NPN = 8,
  GX = P.x0 + 0.3, // mặt phẳng bánh răng lớn + lồng đèn
  LY = W.y + GR + PR, // cao độ trục trung gian (~1m trên sàn)
  BX = R.x0 + 1.15, // mặt phẳng dây đai
  POSTX = R.x0 + 1.62, // cột đỡ ổ trục trung gian
  PA = 0.4, // puli lớn (trục trung gian)
  PB = 0.12, // puli nhỏ (máy phát)
  GEN = { x: BX + 0.6, y: FY + 0.5, z: W.z - 1.85 },
  PANEL = { x: R.x0 + 2.55, y: FY + 1.45, z: R.z0, w: 0.72, h: 0.9 },
  BULB = { x: R.x0 + 2.3, z: M.z, y: FY + 2.02 },
  TABLE = { x: R.x1 - 0.36, z: M.z, sx: 0.85, sy: 1.45, sz: 1 },
  VICE = { rot: 0 },
  BEAMS = [M.z - 1.5, M.z, M.z + 1.5],
  RAILX = P.x1 + 0.08;

/* ---- vật liệu ---- */
/** texture riêng (không dùng bộ đệm chung) để cuộn UV dây đai mà không ảnh hưởng vật khác */
function ownTex(id, kind, size, srgb) {
  const t = loadTex(`${BASE}textures/${id}_${kind}_${size}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function makeMats(size) {
  const wood = matte(pbrMat('raw_plank_wall', size, 1), WEATHERED);
  wood.color.setRGB(0.9, 0.8, 0.68);
  const beam = matte(pbrMat('raw_plank_wall', size, 1), { ...WEATHERED, sat: 0.45 });
  beam.color.setRGB(0.62, 0.52, 0.42);
  const gear = matte(pbrMat('raw_plank_wall', size, 1), { sat: 0.55, k: 0.85, rough: 0.75, env: 0.35 });
  gear.color.setRGB(0.55, 0.43, 0.32); // gỗ thấm dầu mỡ
  const floor = pbrMat('old_wood_floor', size, 1, { envMapIntensity: 0.4 });
  const sark = matte(pbrMat('weathered_planks', size, 1), { sat: 0.45, k: 0.7, rough: 0.9, env: 0.2 });
  const iron = pbrMat('green_metal_rust', size, 1, { envMapIntensity: 0.55 });
  const ca = pbr('copper_metal035', size).arm;
  const copper = pbrMat('copper_metal035', size, 1, { metalness: 1, metalnessMap: ca, envMapIntensity: 1 });
  const sa = pbr('rusty_metal_02', 512).arm;
  const steel = pbrMat('rusty_metal_02', 512, 1, { metalness: 0.5, metalnessMap: sa, envMapIntensity: 0.6 });
  steel.color.setRGB(0.12, 0.115, 0.11); // thép đen dầu mỡ
  // cáp bọc vải tẩm nhựa đen
  const cable = matte(pbrMat('burlap_fabric061', 512, 4), { sat: 0.2, k: 1, rough: 0.8, env: 0.2 });
  cable.color.setRGB(0.09, 0.08, 0.07);
  // dây đai vải bố tẩm dầu: texture riêng để cuộn theo chiều chạy
  const belt = new THREE.MeshStandardMaterial({
    map: ownTex('burlap_fabric061', 'diffuse', size, true),
    normalMap: ownTex('burlap_fabric061', 'nor_gl', size, false),
    roughnessMap: ownTex('burlap_fabric061', 'arm', size, false),
    color: new THREE.Color(0.55, 0.4, 0.27),
    roughness: 1,
    envMapIntensity: 0.3,
  });
  const board = matte(pbrMat('raw_plank_wall', size, 1), { sat: 0.6, k: 1, rough: 0.6, env: 0.4 });
  board.color.setRGB(0.42, 0.27, 0.17); // ván bảng điện sơn dầu nâu
  return { wood, beam, gear, floor, sark, iron, copper, steel, cable, belt, board };
}

/* ---- hình học ---- */
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
const cylX = (r0, r1, len, seg = 16) => new THREE.CylinderGeometry(r0, r1, len, seg).rotateZ(Math.PI / 2);
/** vòng (puli, bích) quanh trục x: mặt cắt chữ nhật bán kính a..b, bề rộng w */
function ringX(a, b, w, seg = 32) {
  const pts = [new THREE.Vector2(a, -w / 2), new THREE.Vector2(b, -w / 2), new THREE.Vector2(b, w / 2), new THREE.Vector2(a, w / 2), new THREE.Vector2(a, -w / 2)];
  return new THREE.LatheGeometry(pts, seg).rotateZ(-Math.PI / 2);
}
/** lõi cuộn dây đồng: trụ đứng có gợn từng vòng dây */
function coil(r, h, wire = 0.011, seg = 28) {
  const pts = [new THREE.Vector2(0.001, 0)],
    n = Math.round(h / wire) * 4;
  for (let i = 0; i <= n; i++) {
    const y = (i / n) * h,
      ph = (y / wire) * Math.PI;
    pts.push(new THREE.Vector2(r + wire * 0.45 * Math.abs(Math.sin(ph)), y));
  }
  pts.push(new THREE.Vector2(0.001, h));
  return new THREE.LatheGeometry(pts, seg);
}
/** phần ứng: trụ trục x có rãnh dọc (thanh dẫn đồng) */
function armature(r, len, slots = 24) {
  const g = new THREE.CylinderGeometry(r, r, len, slots * 4, 1).rotateZ(Math.PI / 2),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      z = p.getZ(i),
      rr = Math.hypot(y, z);
    if (rr < r * 0.9) continue;
    const a = Math.atan2(z, y),
      k = 1 - 0.06 * Math.pow(Math.abs(Math.cos((a * slots) / 2)), 6);
    p.setY(i, y * k);
    p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}
/** dây đai hở quanh 2 puli trong mặt phẳng x = BX (u = z, v = y), dải phẳng dày t, rộng w; uv.x = quãng đường (m) / 0.5 */
function beltGeo(A, rA, B, rB, w, t) {
  const du = B.u - A.u,
    dv = B.v - A.v,
    d = Math.hypot(du, dv),
    th = Math.atan2(dv, du),
    be = Math.acos((rA - rB) / d),
    path = [];
  const arc = (C, r, a0, a1, n) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      path.push({ u: C.u + Math.cos(a) * r, v: C.v + Math.sin(a) * r, nu: Math.cos(a), nv: Math.sin(a) });
    }
  };
  const line = (p0, p1, a, n) => {
    for (let i = 1; i < n; i++) {
      const k = i / n;
      path.push({ u: p0.u + (p1.u - p0.u) * k, v: p0.v + (p1.v - p0.v) * k, nu: Math.cos(a), nv: Math.sin(a) });
    }
  };
  const pt = (C, r, a) => ({ u: C.u + Math.cos(a) * r, v: C.v + Math.sin(a) * r });
  // A (θ-β+2π -> θ+β, qua phía xa B), thẳng sang B, B (θ+β -> θ-β), thẳng về A
  arc(A, rA, th - be + Math.PI * 2, th + be, 48);
  line(pt(A, rA, th + be), pt(B, rB, th + be), th + be, 24);
  arc(B, rB, th + be, th - be, 16);
  line(pt(B, rB, th - be), pt(A, rA, th - be), th - be, 24);
  path.push(path[0]);
  const n = path.length,
    pos = [],
    nor = [],
    uv = [],
    idx = [];
  let s = 0;
  const ring = [];
  for (let i = 0; i < n; i++) {
    if (i) s += Math.hypot(path[i].u - path[i - 1].u, path[i].v - path[i - 1].v);
    ring.push({ q: path[i], s });
  }
  const push = (x, off, nx, nn, q, ss, vv) => {
    pos.push(x, q.v + q.nv * off, q.u + q.nu * off);
    nor.push(nx, q.nv * nn, q.nu * nn);
    uv.push(ss / 0.5, vv);
  };
  // 4 mặt (ngoài, trong, 2 mép): [x đầu, lệch pháp tuyến đầu, x cuối, lệch cuối, nx, dấu pháp tuyến]; thứ tự đỉnh khớp pháp tuyến
  const quads = [
    [-w / 2, t / 2, w / 2, t / 2, 0, 1],
    [w / 2, -t / 2, -w / 2, -t / 2, 0, -1],
    [w / 2, t / 2, w / 2, -t / 2, 1, 0],
    [-w / 2, -t / 2, -w / 2, t / 2, -1, 0],
  ];
  for (const [xa, oa, xb, ob, nx, nn] of quads) {
    const b0 = pos.length / 3;
    for (const { q, s: ss } of ring) {
      push(BX + xa, oa, nx, nn, q, ss, 0);
      push(BX + xb, ob, nx, nn, q, ss, 0.16);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = b0 + i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
/** ống cáp theo các điểm (Catmull-Rom) */
const tube = (pts, r = 0.011, seg) => {
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  return new THREE.TubeGeometry(c, seg || Math.max(8, Math.round(c.getLength() * 30)), r, 6, false);
};

/* ---- mặt đồng hồ (vẽ canvas): thang chia cung, chữ số, đơn vị ---- */
function dialTex(unit, max) {
  return tex(256, 256, (c, w, h) => {
    const g = c.createRadialGradient(128, 118, 10, 128, 128, 140);
    g.addColorStop(0, '#efe6cf');
    g.addColorStop(1, '#cfc2a0');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // ố vàng loang
    for (let i = 0; i < 40; i++) {
      c.fillStyle = `rgba(120,90,40,${Math.random() * 0.05})`;
      c.beginPath();
      c.arc(Math.random() * w, Math.random() * h, 5 + Math.random() * 30, 0, 7);
      c.fill();
    }
    const cx = 128,
      cy = 208,
      rr = 150;
    c.strokeStyle = '#1b1712';
    c.fillStyle = '#1b1712';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, rr - 18, -Math.PI / 2 - 0.87, -Math.PI / 2 + 0.87);
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 15px Georgia, serif';
    for (let i = 0; i <= 30; i++) {
      const a = -Math.PI / 2 - 0.87 + (i / 30) * 1.74,
        L = i % 5 == 0 ? 16 : 8,
        ca = Math.cos(a),
        sa = Math.sin(a);
      c.lineWidth = i % 5 == 0 ? 2.2 : 1.2;
      c.beginPath();
      c.moveTo(cx + ca * (rr - 18), cy + sa * (rr - 18));
      c.lineTo(cx + ca * (rr - 18 - L), cy + sa * (rr - 18 - L));
      c.stroke();
      if (i % 10 == 0) c.fillText(String((max * i) / 30), cx + ca * (rr - 48), cy + sa * (rr - 48));
    }
    // vạch đỏ định mức
    c.strokeStyle = '#8c1d12';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(cx, cy, rr - 12, -Math.PI / 2 + 0.25, -Math.PI / 2 + 0.38);
    c.stroke();
    c.fillStyle = '#1b1712';
    c.font = 'bold 22px Georgia, serif';
    c.fillText(unit, 128, 150);
    c.font = 'italic 11px Georgia, serif';
    c.fillText('DYNAMO WORKS', 128, 172);
    c.beginPath();
    c.arc(cx, cy - 4, 7, 0, 7);
    c.fill();
  });
}

export function addMillInterior(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group(),
    size = level == 'low' ? 512 : 1024,
    mat = makeMats(size),
    K = rngKit(mulberry32(4242)),
    G = {}, // hình học tĩnh theo vật liệu
    circles = [],
    segs = [];
  group.name = 'millInterior';
  const add = (k, g) => (G[k] || (G[k] = [])).push(nonIdx(g));
  const tb = (k, w, h, d, x, y, z) => add(k, timberBox(w, h, d, K).translate(x, y, z));

  /* --- sàn ván: chừa ô hố bánh răng; lớp ván dày 5cm trên nền đá --- */
  {
    const fb = (ax, az, bx, bz) => add('floor', boxUV(new THREE.BoxGeometry(bx - ax, 0.05, bz - az).translate((ax + bx) / 2, FY - 0.025, (az + bz) / 2), 1.6));
    fb(P.x1, R.z0, R.x1, R.z1);
    fb(R.x0, R.z0, P.x1, P.z0);
    fb(R.x0, P.z1, P.x1, R.z1);
    // ngưỡng cửa
    fb(M.dX - 0.5, R.z1, M.dX + 0.5, M.z1 + 0.02);
    // gờ gỗ quanh miệng hố
    tb('beam', 0.12, 0.08, P.z1 - P.z0 + 0.24, P.x1 + 0.06, FY + 0.02, (P.z0 + P.z1) / 2);
    tb('beam', P.x1 - P.x0, 0.08, 0.12, (P.x0 + P.x1) / 2, FY + 0.02, P.z0 - 0.06);
    tb('beam', P.x1 - P.x0, 0.08, 0.12, (P.x0 + P.x1) / 2, FY + 0.02, P.z1 + 0.06);
    // lan can quanh hố: cột + 2 thanh ngang
    const zA = P.z0 - 0.1,
      zB = P.z1 + 0.1,
      cols = [
        [RAILX, zA],
        [RAILX, (zA + zB) / 2],
        [RAILX, zB],
      ];
    for (const [x, z] of cols) tb('wood', 0.09, 0.95, 0.09, x, FY + 0.475, z);
    for (const y of [0.5, 0.9]) {
      tb('wood', 0.06, 0.07, zB - zA, RAILX, FY + y, (zA + zB) / 2);
      tb('wood', RAILX - R.x0, 0.07, 0.06, (RAILX + R.x0) / 2, FY + y, zA);
      tb('wood', RAILX - R.x0, 0.07, 0.06, (RAILX + R.x0) / 2, FY + y, zB);
    }
    const top = FY + 1.0;
    segs.push(
      { ax: RAILX, az: zA, bx: RAILX, bz: zB, r: 0.06, top },
      { ax: R.x0 - 0.2, az: zA, bx: RAILX, bz: zA, r: 0.06, top },
      { ax: R.x0 - 0.2, az: zB, bx: RAILX, bz: zB, r: 0.06, top },
    );
  }

  /* --- xà ngang, kèo, xà nóc, ván lót mái (nhìn từ trong không thấy mặt dưới đá phiến) --- */
  {
    const yT = FY + M.WH, // đỉnh tường
      yE = yT + 0.2,
      RH = 1.7,
      hw = M.w / 2 + 0.45,
      al = Math.atan2(RH, hw),
      off = 0.06 / Math.cos(al); // nửa bề dày mái theo phương đứng
    for (const z of BEAMS) tb('beam', M.w - 0.1, 0.2, 0.16, M.x, yT + 0.1, z);
    // mặt phẳng giữa tấm mái phía sd: y(x) tại x
    const roofY = (sd, x) => yE + RH - 0.05 - (Math.abs(x - M.x) * RH) / hw;
    for (const sd of [-1, 1]) {
      // ván lót: tấm mỏng song song mái, từ mép tường tới nóc
      const xa = M.x - sd * (M.w / 2 - 0.05),
        xb = M.x,
        len = Math.abs(xb - xa) / Math.cos(al),
        yc = (roofY(sd, xa) + roofY(sd, xb)) / 2 - off - 0.012,
        g = new THREE.BoxGeometry(len, 0.02, M.l - 0.42);
      g.rotateZ(sd * al).translate((xa + xb) / 2, yc, M.z);
      add('sark', boxUV(g, 1.5));
      // kèo: dưới ván lót, mỗi 0.75m
      for (let z = M.z0 + 0.3; z <= M.z1 - 0.29; z += (M.l - 0.6) / 7) {
        const k = timberBox(len, 0.12, 0.08, K);
        k.rotateZ(sd * al).translate((xa + xb) / 2, yc - 0.07, z);
        add('beam', k);
      }
    }
    tb('beam', 0.14, 0.18, M.l - 0.4, M.x, yE + RH - 0.05 - off - 0.2, M.z);
    // cột vua: xà giữa lên xà nóc
    tb('beam', 0.12, yE + RH - 0.35 - (yT + 0.2), 0.12, M.x, (yE + RH - 0.35 + yT + 0.2) / 2, M.z);
  }

  /* --- bánh răng lớn (trên trục guồng, trong hố) --- */
  const pit = new THREE.Group();
  pit.position.set(GX, W.y, W.z);
  {
    const wp = [],
      Kg = rngKit(mulberry32(808));
    const rr = GR - 0.14;
    for (let i = 0; i < 24; i++) {
      const a = ((i + 0.5) / 24) * Math.PI * 2,
        L = 2 * rr * Math.tan(Math.PI / 24) + 0.03;
      wp.push(timberBox(0.15, 0.16, L, Kg).translate(0, rr, 0).rotateX(a));
    }
    for (let i = 0; i < NG; i++) wp.push(timberBox(0.12, 0.13, 0.075, Kg).translate(0, GR + 0.0, 0).rotateX((i / NG) * Math.PI * 2));
    // 4 cánh tay chéo kiểu “khung #” (2 cặp thanh song song) — kiểu bánh răng cối xay cổ
    for (const a0 of [0, Math.PI / 2])
      for (const o of [-0.17, 0.17]) wp.push(timberBox(0.11, 2 * rr, 0.11, Kg).translate(0, 0, o).rotateX(a0));
    pit.add(new THREE.Mesh(mergeGeometries(wp.map(nonIdx)), mat.gear));
    const hub = mergeGeometries([cylX(0.13, 0.13, 0.3, 16), ringX(0.12, 0.15, 0.04, 20).translate(0.12, 0, 0), ringX(0.12, 0.15, 0.04, 20).translate(-0.12, 0, 0)].map(nonIdx));
    pit.add(new THREE.Mesh(hub, mat.steel));
  }
  group.add(pit);
  moving(pit);

  /* --- trục trung gian: bánh răng lồng đèn + puli lớn --- */
  const lay = new THREE.Group();
  lay.position.set(GX, LY, W.z);
  {
    const wp = [],
      ip = [];
    for (const sx of [-0.09, 0.09]) wp.push(cylX(PR + 0.06, PR + 0.06, 0.04, 24).translate(sx, 0, 0));
    for (let j = 0; j < NPN; j++) ip.push(cylX(0.026, 0.026, 0.2, 8).translate(0, PR, 0).rotateX((j / NPN) * Math.PI * 2));
    const x0 = R.x0 - 0.2 - GX,
      x1 = POSTX + 0.14 - GX;
    ip.push(cylX(0.04, 0.04, x1 - x0, 12).translate((x0 + x1) / 2, 0, 0));
    // puli gang: vành + 6 nan + moay-ơ
    const bx = BX - GX,
      pp = [ringX(PA - 0.03, PA, 0.11, 40).translate(bx, 0, 0), cylX(0.07, 0.07, 0.13, 14).translate(bx, 0, 0)];
    for (let i = 0; i < 6; i++) pp.push(new THREE.BoxGeometry(0.03, PA - 0.08, 0.035).translate(bx, (PA - 0.08) / 2 + 0.05, 0).rotateX((i / 6) * Math.PI * 2));
    lay.add(new THREE.Mesh(mergeGeometries(wp.map(nonIdx)), mat.gear));
    lay.add(new THREE.Mesh(mergeGeometries(ip.map(nonIdx)), mat.steel));
    lay.add(new THREE.Mesh(mergeGeometries(pp.map(nonIdx)), mat.iron));
  }
  group.add(lay);
  moving(lay);
  // ổ trục: tấm gang trên tường + cột gỗ có gối đỡ
  {
    add('iron', new THREE.BoxGeometry(0.04, 0.3, 0.3).translate(R.x0 + 0.02, LY, W.z));
    tb('wood', 0.16, LY - FY - 0.09, 0.16, POSTX, (LY - 0.09 + FY) / 2, W.z);
    tb('wood', 0.3, 0.08, 0.5, POSTX, FY + 0.04, W.z); // đế cột
    add('iron', new THREE.BoxGeometry(0.14, 0.07, 0.26).translate(POSTX, LY - 0.055, W.z));
    add('iron', cylX(0.065, 0.065, 0.12, 14).translate(POSTX, LY, W.z));
    add('steel', new THREE.CylinderGeometry(0.012, 0.012, 0.06, 6).translate(POSTX, LY + 0.08, W.z)); // vú mỡ
    circles.push({ x: POSTX, z: W.z, r: 0.14, y: FY });
    segs.push({ ax: RAILX, az: W.z, bx: POSTX, bz: W.z, r: 0.06, top: LY + 0.1 });
  }

  /* --- máy phát điện kiểu cổ --- */
  const gen = new THREE.Group(),
    rotor = new THREE.Group();
  gen.position.set(GEN.x, FY, GEN.z);
  rotor.position.set(0, 0.5, 0);
  {
    const L = (k, g) => add(k, g.translate(GEN.x, FY, GEN.z));
    const Kq = rngKit(mulberry32(1234));
    for (const z of [-0.26, 0.26]) add('wood', timberBox(1.3, 0.08, 0.13, Kq).translate(GEN.x - 0.05, FY + 0.04, GEN.z + z));
    L('iron', new THREE.BoxGeometry(1.22, 0.08, 0.72).translate(-0.05, 0.12, 0));
    // bulông chân
    for (const x of [-0.6, 0.5]) for (const z of [-0.3, 0.3]) L('steel', new THREE.CylinderGeometry(0.018, 0.018, 0.03, 6).translate(x, 0.175, z));
    L('iron', new THREE.BoxGeometry(0.44, 0.18, 0.5).translate(0, 0.25, 0));
    // má cực từ ôm phần ứng
    for (const z of [-0.205, 0.205]) L('iron', new THREE.BoxGeometry(0.42, 0.36, 0.13).translate(0, 0.52, z));
    // hai chân cuộn dây đồng + bích gang
    for (const z of [-0.2, 0.2]) {
      L('copper', coil(0.1, 0.6).translate(0, 0.71, z));
      L('iron', new THREE.CylinderGeometry(0.125, 0.125, 0.025, 24).translate(0, 0.71, z));
      L('iron', new THREE.CylinderGeometry(0.125, 0.125, 0.025, 24).translate(0, 1.31, z));
    }
    // gông trên
    L('iron', new THREE.BoxGeometry(0.42, 0.15, 0.66).translate(0, 1.395, 0));
    // gối trục hai đầu
    for (const x of [-0.42, 0.45]) {
      L('iron', new THREE.BoxGeometry(0.1, 0.3, 0.2).translate(x, 0.31, 0));
      L('iron', cylX(0.065, 0.065, 0.12, 16).translate(x, 0.5, 0));
      L('steel', new THREE.CylinderGeometry(0.012, 0.012, 0.07, 6).translate(x, 0.58, 0));
    }
    // giá chổi than + chổi than đồng ép lên cổ góp
    L('steel', cylX(0.012, 0.012, 0.08, 6).translate(0.3, 0.6, 0));
    L('steel', new THREE.BoxGeometry(0.02, 0.2, 0.02).translate(0.34, 0.5, 0.11));
    for (const s of [-1, 1]) {
      L('copper', new THREE.BoxGeometry(0.05, 0.04, 0.03).translate(0.3, 0.5 + s * 0.095, 0));
      L('steel', new THREE.BoxGeometry(0.02, 0.02, 0.12).translate(0.3, 0.5 + s * 0.12, 0.06));
    }
    // bảng cực đấu dây (gỗ) + 2 cọc đồng phía tường -z
    L('board', new THREE.BoxGeometry(0.2, 0.03, 0.12).translate(0.47, 0.175, -0.31));
    for (const x of [0.42, 0.52]) L('copper', new THREE.CylinderGeometry(0.014, 0.014, 0.06, 10).translate(x, 0.215, -0.31));
    // phần quay: trục, phần ứng (đồng), lá thép hai đầu, cổ góp, puli nhỏ
    const rs = [cylX(0.025, 0.025, 1.2, 10).translate(-0.06, 0, 0)],
      rc = [armature(0.125, 0.34), cylX(0.06, 0.06, 0.1, 24).translate(0.3, 0, 0)],
      ri = [ringX(0.0, 0.127, 0.02, 32).translate(0.18, 0, 0), ringX(0.0, 0.127, 0.02, 32).translate(-0.18, 0, 0)],
      px = BX - GEN.x;
    ri.push(ringX(PB - 0.025, PB, 0.11, 28).translate(px, 0, 0), cylX(PB - 0.02, PB - 0.02, 0.03, 24).translate(px, 0, 0), cylX(0.04, 0.04, 0.12, 12).translate(px, 0, 0));
    rotor.add(new THREE.Mesh(mergeGeometries(rs.map(nonIdx)), mat.steel));
    rotor.add(new THREE.Mesh(mergeGeometries(rc.map(nonIdx)), mat.copper));
    rotor.add(new THREE.Mesh(mergeGeometries(ri.map(nonIdx)), mat.iron));
    gen.add(rotor);
    moving(rotor);
    segs.push({ ax: GEN.x - 0.62, az: GEN.z, bx: GEN.x + 0.58, bz: GEN.z, r: 0.37, top: FY + 1.5 });
  }
  group.add(gen);

  /* --- dây đai --- */
  const beltMesh = new THREE.Mesh(beltGeo({ u: W.z, v: LY }, PA + 0.004, { u: GEN.z, v: GEN.y }, PB + 0.004, 0.085, 0.007), mat.belt);
  group.add(beltMesh);
  segs.push({ ax: BX, az: W.z + 0.3, bx: BX, bz: GEN.z, r: 0.08, top: LY + 0.5 });

  /* --- bảng điện trên tường -z: ván, 2 đồng hồ (Vôn, Ampe), cầu dao, cọc đấu --- */
  const needles = [];
  {
    const zf = PANEL.z + 0.035; // mặt trước ván
    add('board', boxUV(new THREE.BoxGeometry(PANEL.w, PANEL.h, 0.035).translate(PANEL.x, PANEL.y, PANEL.z + 0.0175), 1));
    // nẹp viền
    tb('beam', PANEL.w + 0.06, 0.05, 0.03, PANEL.x, PANEL.y + PANEL.h / 2 + 0.02, zf);
    tb('beam', PANEL.w + 0.06, 0.05, 0.03, PANEL.x, PANEL.y - PANEL.h / 2 - 0.02, zf);
    const glass = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.05, metalness: 0, envMapIntensity: 1.2, depthWrite: false });
    const needleMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
    [
      ['VOLTS', 150, -0.18, 0.64],
      ['AMPERES', 30, 0.18, 0.42],
    ].forEach(([u, mx, dx, v0]) => {
      const cx = PANEL.x + dx,
        cy = PANEL.y + 0.2;
      add('copper', new THREE.CylinderGeometry(0.105, 0.11, 0.055, 40).rotateX(Math.PI / 2).translate(cx, cy, zf + 0.0275));
      add('copper', new THREE.TorusGeometry(0.098, 0.009, 8, 40).translate(cx, cy, zf + 0.058));
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.093, 40), new THREE.MeshStandardMaterial({ map: dialTex(u, mx), roughness: 0.7 }));
      face.position.set(cx, cy, zf + 0.056);
      group.add(face);
      const gl = new THREE.Mesh(new THREE.CircleGeometry(0.095, 40), glass);
      gl.position.set(cx, cy, zf + 0.064);
      gl.renderOrder = 3;
      gl.userData.noShadow = true;
      group.add(gl);
      const nd = new THREE.Group(),
        nm = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.085, 0.0015).translate(0, 0.045, 0), needleMat);
      nd.add(nm);
      nd.position.set(cx, cy - 0.0615, zf + 0.06);
      group.add(nd);
      needles.push({ g: nd, v0, ph: Math.random() * 6 });
      moving(nd);
      // cọc đấu dây dưới đồng hồ
      for (const s of [-1, 1]) add('copper', new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8).rotateX(Math.PI / 2).translate(cx + s * 0.04, cy - 0.14, zf + 0.015));
    });
    // cầu dao: đế ván, 2 má kẹp + 2 lưỡi đồng đóng, tay cầm gỗ
    const sy = PANEL.y - 0.2,
      Kb = rngKit(mulberry32(31));
    add('board', boxUV(new THREE.BoxGeometry(0.2, 0.26, 0.025).translate(PANEL.x, sy, zf + 0.0125), 1));
    for (const s of [-1, 1]) {
      add('copper', new THREE.BoxGeometry(0.02, 0.03, 0.03).translate(PANEL.x + s * 0.045, sy + 0.1, zf + 0.04));
      add('copper', new THREE.BoxGeometry(0.02, 0.03, 0.03).translate(PANEL.x + s * 0.045, sy - 0.1, zf + 0.04));
      add('copper', new THREE.BoxGeometry(0.012, 0.2, 0.006).translate(PANEL.x + s * 0.045, sy, zf + 0.05));
    }
    add('steel', new THREE.BoxGeometry(0.11, 0.012, 0.012).translate(PANEL.x, sy + 0.08, zf + 0.055));
    add('wood', timberBox(0.025, 0.025, 0.09, Kb).translate(PANEL.x, sy + 0.08, zf + 0.1));
    // cầu chì sứ? -> 2 nắp cầu chì đồng
    for (const s of [-1, 1]) add('copper', new THREE.CylinderGeometry(0.015, 0.015, 0.06, 12).rotateX(Math.PI / 2).translate(PANEL.x + s * 0.26, sy, zf + 0.03));
  }

  /* --- cáp: máy phát -> dọc sàn -> lên tường -> bảng điện; bảng điện -> lên xà -> bóng đèn --- */
  {
    const zw = R.z0 + 0.016,
      V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const [i, xc] of [
      [0, GEN.x + 0.42],
      [1, GEN.x + 0.52],
    ]) {
      const xw = PANEL.x - 0.2 + i * 0.05;
      add(
        'cable',
        tube([
          V(xc, FY + 0.24, GEN.z - 0.31),
          V(xc, FY + 0.17, GEN.z - 0.4),
          V(xc + 0.02, FY + 0.012, GEN.z - 0.5),
          V((xc + xw) / 2, FY + 0.012, (GEN.z - 0.5 + zw) / 2 - 0.05),
          V(xw, FY + 0.012, zw + 0.12),
          V(xw, FY + 0.07, zw),
          V(xw, FY + 0.5, zw),
          V(xw, PANEL.y - PANEL.h / 2 + 0.02, zw),
        ]),
      );
      // kẹp gỗ giữ cáp trên tường
      for (const y of [0.25, 0.6]) add('wood', timberBox(0.03, 0.03, 0.025, K).translate(xw, FY + y, zw + 0.004));
    }
    // ra đèn
    const xl = PANEL.x - 0.15,
      yb = FY + M.WH - 0.025;
    add(
      'cable',
      tube([
        V(xl, PANEL.y + PANEL.h / 2 - 0.02, zw),
        V(xl, PANEL.y + PANEL.h / 2 + 0.2, zw),
        V(xl, yb - 0.02, zw + 0.02),
        V((xl + BULB.x) / 2, yb - 0.05, (zw + BEAMS[0]) / 2),
        V(BULB.x, yb, BEAMS[0]),
        V(BULB.x, yb - 0.06, (BEAMS[0] + BULB.z) / 2),
        V(BULB.x, yb, BULB.z - 0.05),
        V(BULB.x, yb, BULB.z),
      ]),
    );
    // hoa trần + dây treo
    add('wood', new THREE.CylinderGeometry(0.04, 0.05, 0.03, 16).translate(BULB.x, yb + 0.01, BULB.z));
    add('cable', new THREE.CylinderGeometry(0.005, 0.005, yb - (BULB.y + 0.15), 6).translate(BULB.x, (yb + BULB.y + 0.15) / 2, BULB.z));
    add('copper', new THREE.CylinderGeometry(0.019, 0.021, 0.06, 16).translate(BULB.x, BULB.y + 0.145, BULB.z));
  }

  /* --- đèn: ánh sáng ấm, bóng đổ riêng nhà --- */
  const light = new THREE.PointLight(0xffc68c, 40, 16, 2);
  light.position.set(BULB.x, BULB.y + 0.02, BULB.z);
  light.castShadow = level != 'low';
  light.shadow.mapSize.set(level == 'high' ? 1024 : 512, level == 'high' ? 1024 : 512);
  light.shadow.camera.near = 0.08;
  light.shadow.camera.far = 14;
  light.shadow.bias = -0.003;
  light.shadow.normalBias = 0.03;
  light.shadow.radius = 3;
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true;
  light.shadow.camera.layers.set(SH_LAYER);
  group.add(light);
  // quầng sáng mờ quanh bóng (sprite cộng màu)
  const halo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: tex(64, 64, (c) => {
        const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, 'rgba(255,210,150,1)');
        g.addColorStop(0.25, 'rgba(255,170,90,.35)');
        g.addColorStop(1, 'rgba(255,150,60,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
      }),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  halo.scale.setScalar(0.5);
  halo.position.copy(light.position);
  group.add(halo);

  /* --- gộp hình tĩnh theo vật liệu --- */
  for (const [k, list] of Object.entries(G)) {
    const m = new THREE.Mesh(mergeGeometries(list), mat[k]);
    m.name = 'mill_' + k;
    group.add(m);
  }
  group.traverse((o) => {
    if (!o.isMesh || o.userData.noShadow) return;
    o.castShadow = o.receiveShadow = true;
    o.layers.enable(SH_LAYER);
  });
  scene.add(group);
  addGrime(group);

  /* va chạm thêm: bàn, thùng, can */
  const CRATE = { x: R.x0 + 0.38, z: R.z1 - 0.26 },
    CAN = { x: PANEL.x + 0.28, z: R.z0 + 0.22 };
  segs.push({ ax: TABLE.x, az: TABLE.z - 0.72, bx: TABLE.x, bz: TABLE.z + 0.72, r: 0.33, top: FY + 0.85 });
  segs.push({ ax: CRATE.x - 0.2, az: CRATE.z, bx: CRATE.x + 0.2, bz: CRATE.z, r: 0.17, top: FY + 0.4 });
  circles.push({ x: CAN.x, z: CAN.z, r: 0.18, y: FY });

  /* --- model CC0: bàn, ê-tô, dụng cụ, bóng đèn, thùng, can --- */
  let modelsSet = false,
    disposed = false;
  const bulbMats = [],
    shared = new Set(); // lưới dùng chung hình học model (không hủy khi dựng lại)
  function setModels(MD) {
    if (modelsSet || !MD) return;
    modelsSet = true;
    const fit = (id, target) => {
      const s = MD[id].size;
      return target / Math.max(s.x, s.y, s.z);
    };
    const one = (id, a, opt = {}) => {
      if (!MD[id]) return;
      const r = instanced(MD[id], [{ sx: 1, sy: 1, sz: 1, ...a }], opt);
      for (const m of r.meshes) {
        m.layers.enable(SH_LAYER);
        shared.add(m);
      }
      group.add(r.group);
    };
    const topY = FY + (MD.WoodenTable_01 ? MD.WoodenTable_01.size.y * TABLE.sy : 0.8);
    one('WoodenTable_01', { x: TABLE.x, y: FY, z: TABLE.z, rot: Math.PI / 2, sx: TABLE.sx, sy: TABLE.sy, sz: TABLE.sz });
    // ê-tô: model có khung xương (skinned) -> nạp nguyên cảnh glTF, đặt theo hộp bao sau khi skin
    new GLTFLoader()
      .setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(BASE + 'models/bench_vice_01.glb')
      .then((g) => {
        if (disposed) return;
        const o = g.scene;
        o.updateMatrixWorld(true);
        const bb = new THREE.Box3().setFromObject(o),
          sz = bb.getSize(new THREE.Vector3()),
          s = 0.34 / Math.max(sz.x, sz.z);
        const wrap = new THREE.Group();
        o.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
        wrap.add(o);
        wrap.scale.setScalar(s);
        wrap.rotation.y = VICE.rot;
        wrap.position.set(TABLE.x - 0.24, topY, TABLE.z + 0.5);
        o.traverse((m) => {
          if (!m.isMesh) return;
          m.castShadow = m.receiveShadow = true;
          m.layers.enable(SH_LAYER);
          m.frustumCulled = false;
        });
        wrap.userData.size = sz.toArray();
        wrap.name = 'vice';
        group.add(wrap);
        light.shadow.needsUpdate = true;
      })
      .catch((e) => console.warn('[mill] không tải được ê-tô', e));
    one('cross_pein_hammer', { x: TABLE.x + 0.02, y: topY + 0.015, z: TABLE.z - 0.38, rot: 0.5, tx: Math.PI / 2 }, { shadow: false });
    one('adjustable_wrench', { x: TABLE.x - 0.12, y: topY + 0.016, z: TABLE.z - 0.05, rot: -0.35, tx: Math.PI / 2 }, { shadow: false });
    // cưa treo trên tường +x cạnh bàn, lưỡi áp tường
    one('handsaw_wood', { x: R.x1 - 0.03, y: FY + 1.3, z: TABLE.z + 1.05, tx: Math.PI / 2 }, { shadow: false });
    if (MD.wooden_crate_01) {
      const s = fit('wooden_crate_01', 0.68);
      one('wooden_crate_01', { x: CRATE.x, y: FY, z: CRATE.z, rot: 0.05, sx: s, sy: s, sz: s });
    }
    if (MD.metal_jerrycan) {
      const s = fit('metal_jerrycan', 0.42);
      one('metal_jerrycan', { x: CAN.x, y: FY, z: CAN.z, rot: 0.15, sx: s, sy: s, sz: s });
    }
    // bóng đèn: vật liệu riêng có phát sáng; đui lên trên
    const B = MD.lightbulb_01;
    if (B) {
      const s = 1.5,
        bg = new THREE.Group();
      for (const p of B.parts) {
        const { geo, mat: m } = /glass/.test(p.name) ? bulbGlass(p) : { geo: p.geo, mat: p.mat.clone() };
        m.emissive = new THREE.Color(1, 0.62, 0.3);
        m.emissiveIntensity = /glass/.test(p.name) ? 2.2 : 1.2;
        if (/glass/.test(p.name)) {
          m.opacity = Math.max(m.opacity, 0.85);
        }
        bulbMats.push(m);
        const mesh = new THREE.Mesh(geo, m);
        shared.add(mesh);
        bg.add(mesh);
      }
      bg.scale.setScalar(s);
      bg.rotation.x = Math.PI; // đui (gốc ở chân model) quay lên
      bg.position.set(BULB.x, BULB.y + 0.12, BULB.z);
      group.add(bg);
    }
    light.shadow.needsUpdate = true;
  }

  /** bật lớp đổ bóng của đèn cho tường / mái / guồng nhà (trong group của suối) */
  function castInto(g) {
    const c = new THREE.Vector3(M.x, FY, M.z),
      v = new THREE.Vector3();
    g.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      v.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
      if (v.distanceTo(c) < 9 && o.geometry.boundingSphere.radius < 12) o.layers.enable(SH_LAYER);
    });
    light.shadow.needsUpdate = true;
  }

  /* --- chuyển động --- */
  const fz = M.fz;
  let lastA = null,
    lastT = null,
    w = 0,
    genA = 0,
    frame = 0;
  const audio = { pos: new THREE.Vector3(GEN.x, GEN.y + 0.3, GEN.z), gear: new THREE.Vector3(GX, LY, W.z), inside: false, w: 0, gearA: 0, genA: 0, beltS: 0 };
  /** t: giây, wheelAngle: góc guồng (stream), cam: vị trí máy quay */
  function update(t, wheelAngle, cam) {
    const dt = lastT == null ? 0 : Math.min(0.1, t - lastT);
    lastT = t;
    const ag = -fz * wheelAngle; // góc bánh răng lớn (cùng trục guồng)
    if (lastA != null && dt > 0) w += ((Math.abs(wheelAngle - lastA) / dt) - w) * Math.min(1, dt * 3);
    lastA = wheelAngle;
    pit.rotation.x = ag;
    const ap = -(GR / PR) * ag + Math.PI / NPN; // ăn khớp: vận tốc dài ở điểm tiếp xúc bằng nhau, ngược chiều
    lay.rotation.x = ap;
    genA = ap * (PA / PB);
    rotor.rotation.x = genA;
    const bs = PA * ap; // quãng đường dây đai đã chạy
    mat.belt.map.offset.x = mat.belt.normalMap.offset.x = mat.belt.roughnessMap.offset.x = -bs / 0.5;
    // kim đồng hồ: lệch theo tốc độ máy phát, rung theo vòng quay phần ứng + nhiễu nhỏ
    const wg = (w * GR) / PR * (PA / PB), // rad/s máy phát
      k = Math.min(1, wg / 9);
    for (const n of needles) {
      const v = n.v0 * k + 0.012 * Math.sin(genA * 2 + n.ph) + 0.006 * Math.sin(t * 23 + n.ph) + 0.004 * Math.sin(t * 61.3 + n.ph * 2);
      n.g.rotation.z = (0.5 - v) * 1.74;
    }
    // đèn: sáng theo tốc độ, chập chờn nhẹ theo cổ góp
    const fl = 0.94 + 0.04 * Math.sin(genA * 2) + 0.02 * Math.sin(t * 17.7);
    light.intensity = 40 * k * fl;
    for (const m of bulbMats) m.userData.base == null && (m.userData.base = m.emissiveIntensity);
    for (const m of bulbMats) m.emissiveIntensity = m.userData.base * k * fl;
    halo.material.opacity = 0.75 * k * fl;
    // bóng đổ của đèn: cập nhật khi ở gần (bánh răng, dây đai quay) — 15 lần/giây
    frame++;
    const d = cam ? Math.hypot(cam.x - M.x, cam.z - M.z) : 1e9;
    if (light.castShadow && d < 45 && frame % 4 == 0) light.shadow.needsUpdate = true;
    audio.inside = cam ? inMill(cam.x, cam.z, cam.y - 1.7) : false;
    audio.w = wg;
    audio.gearA = ag;
    audio.genA = genA;
    audio.beltS = bs;
  }
  function dispose() {
    disposed = true;
    scene.remove(group);
    group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.isMesh && !shared.has(o)) o.geometry.dispose();
    });
    if (light.shadow.map) light.shadow.map.dispose();
  }
  return { group, colliders: { circles, segs }, update, setModels, castInto, dispose, audio, light };
}
