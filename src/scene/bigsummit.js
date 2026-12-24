/* Đảo núi lớn: chòi ngắm cảnh trên đỉnh 228 m + biển chỉ đường bằng gỗ trên các đường mòn.
 * Chòi: nền đá xếp (Castle Wall Slates) + bậc đá, sàn ván (Weathered Planks), cột gỗ tròn còn vỏ (Bark Willow 02)
 *   trên chân đá, xà / thanh chống / lan can / ghế (Raw Plank Wall), mái chóp bốn mái lợp ngói đá (Roof Slates 02)
 *   mặt dưới lót ván + rui, 3 đèn lồng (sáng ban đêm + 1 đèn điểm), bàn định hướng (mặt gỗ Old Wood Floor khắc
 *   la bàn + mũi tên chỉ đúng hướng thật tới các đảo), ống nhòm gắn trụ (Metal 027 / Rusty Metal 02) quay về đảo chính.
 * Biển chỉ đường: cột gỗ còn vỏ + tấm bảng mũi tên (gỗ Raw Plank Wall), chữ khắc tiếng Việt (vẽ canvas, 2 mặt),
 *   ghi khoảng cách + thời gian đi ước tính (tính theo độ dài + độ cao lên / xuống dọc đường mòn). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLEAR_CIRCLES, LIGHTHOUSE } from './route.js';
import { ISLETS } from './terrain.js';
import { IC } from './height.js';
import { ISLE_NAMES } from './islenames.js';
import { CC, stW } from './cablecar.js';
import { MTN, PEAK, TRAILS, mtnH } from './mtnpatch.js';
import { mulberry32, rngKit } from './rng.js';
import { boxUV, matte, pbrMat, timberGeo } from './props.js';
import { beamBetween, logGeo } from './hut.js';
import { addGrime, skirtCircle, skirtRect } from './groundgrime.js';

/** Chòi đỉnh: tâm (lệch 1 m về đông so với tâm nền đỉnh để cửa khớp đường mòn), nửa cạnh sàn, độ cao sàn trên nền.
 * Cửa + bậc đá ở phía nam (+z), đường mòn từ ga lên tới đây. */
export const HUT2 = { x: PEAK.x + 1, z: PEAK.z, S: 3.0, FL: 0.45, y: PEAK.y, name: 'Chòi đỉnh ' + ISLE_NAMES.mtn };
const F = HUT2.y + HUT2.FL; // mặt sàn
const TOP = F + 2.7; // đỉnh cột (đáy xà)
const B = CC.B;

/* ---------------- thời gian đi bộ ước tính ---------------- */
const trail = (n) => TRAILS.find((t) => t.name == n);
/** độ dài + thời gian (s) đi theo dãy điểm: 1.25 m/s đường bằng, +6 s mỗi mét lên dốc, +1.2 s mỗi mét xuống */
function cost(pts) {
  let d = 0,
    t = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      ds = Math.hypot(b.x - a.x, b.z - a.z),
      dy = b.y - a.y;
    d += ds;
    t += ds / 1.25 + (dy > 0 ? dy * 6 : -dy * 1.2);
  }
  return { d, t };
}
const add = (...c) => c.reduce((s, q) => ({ d: s.d + q.d, t: s.t + q.t }), { d: 0, t: 0 });
const fmtD = (d) => {
  if (d < 1000) return `${Math.max(10, Math.round(d / 10) * 10)} m`;
  const r = String(Math.round(d / 10) * 10);
  return `${r.slice(0, -3)}.${r.slice(-3)} m`;
};
const fmtT = (t) => {
  let m = t / 60;
  m = m < 20 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5;
  if (m < 60) return `~${m} phút`;
  const h = Math.floor(m / 60),
    mm = m % 60;
  return mm ? `~${h} giờ ${mm} phút` : `~${h} giờ`;
};
const fmt = (c) => `${fmtD(c.d)} · ${fmtT(c.t)}`;
const COMPASS = ['bắc', 'đông bắc', 'đông', 'đông nam', 'nam', 'tây nam', 'tây', 'tây bắc'];
/** hướng la bàn (bắc = -z) của vector (dx, dz) */
const compassOf = (dx, dz) => COMPASS[Math.round(((Math.atan2(dx, -dz) / (Math.PI * 2)) * 8 + 8)) % 8];

/* ---------------- vị trí biển chỉ đường (tính một lần khi nạp module) ---------------- */
function signDefs() {
  const tS = trail('summit'),
    tSt = trail('station'),
    tC = trail('coast');
  if (!tS || !tSt || !tC) return [];
  const S = tS.pts,
    St = tSt.pts,
    C = tC.pts;
  const up = cost(S), // ga -> đỉnh
    down = cost([...S].reverse()),
    stOut = cost(St), // ga -> vòng ven biển
    stIn = cost([...St].reverse()),
    loop = cost([...C, C[0]]);
  const dirTo = (p, q) => [q.x - p.x, q.z - p.z];
  const out = [];
  // 1) ga B: ngã ba ngay sau ga (đường lên đỉnh / đường xuống vòng ven biển)
  {
    const m = { x: (S[0].x + St[0].x) / 2 - B.ux * 1.5, z: (S[0].z + St[0].z) / 2 - B.uz * 1.5 },
      [gx, gz] = stW(B, -16, 0);
    out.push({
      x: m.x,
      z: m.z,
      name: 'Biển chỉ đường ga cáp treo',
      arms: [
        { dir: dirTo(m, S[14]), t1: 'Đỉnh núi · Chòi ngắm cảnh', t2: fmt(up) },
        { dir: dirTo(m, St[14]), t1: 'Vòng ven biển', t2: `${fmt(stOut)} (cả vòng ${fmtD(loop.d)})` },
        { dir: [gx - m.x, gz - m.z], t1: 'Ga cáp treo', t2: 'Về ' + ISLE_NAMES.main },
      ],
    });
  }
  // 2) ngã ba đường từ ga gặp vòng ven biển (bên kia vòng, phía biển)
  {
    const E = St[St.length - 1];
    let k = 0,
      bd = 1e9;
    C.forEach((q, i) => {
      const d = Math.hypot(q.x - E.x, q.z - E.z);
      if (d < bd) ((bd = d), (k = i));
    });
    const n = C.length,
      c0 = C[k],
      t0 = C[(k + 3) % n],
      t1 = C[(k - 3 + n) % n],
      tl = Math.hypot(t0.x - t1.x, t0.z - t1.z);
    // phía biển của vòng ven biển (pháp tuyến hướng ra xa tâm đảo), cách tim đường 2.2 m
    let nx = -(t0.z - t1.z) / tl,
      nz = (t0.x - t1.x) / tl;
    if (nx * (c0.x - MTN.cx) + nz * (c0.z - MTN.cz) < 0) ((nx = -nx), (nz = -nz));
    const p = { x: c0.x + nx * 2.2, z: c0.z + nz * 2.2 },
      a = C[(k + 14) % n],
      b = C[(k - 14 + n) % n],
      back = St[St.length - 15];
    const [ax, az] = dirTo(p, a),
      [bx, bz] = dirTo(p, b);
    out.push({
      x: p.x,
      z: p.z,
      name: 'Biển chỉ đường ngã ba ven biển',
      arms: [
        { dir: dirTo(p, back), t1: 'Ga cáp treo ' + ISLE_NAMES.mtn, t2: fmt(stIn) },
        { dir: dirTo(p, back), t1: 'Đỉnh núi 228 m (qua ga)', t2: fmt(add(stIn, up)) },
        { dir: [ax, az], t1: `Ven biển, hướng ${compassOf(ax, az)}`, t2: `Cả vòng ${fmt(loop)}` },
        { dir: [bx, bz], t1: `Ven biển, hướng ${compassOf(bx, bz)}`, t2: `Cả vòng ${fmt(loop)}` },
      ],
    });
  }
  // 3) trên đỉnh: cạnh đường mòn, trước cửa chòi
  {
    let i = S.findIndex((q) => Math.hypot(q.x - HUT2.x, q.z - HUT2.z) < 12);
    if (i < 15) i = S.length - 10;
    const q = S[i],
      r = S[i - 6],
      l = Math.hypot(q.x - r.x, q.z - r.z),
      nx = -(q.z - r.z) / l,
      nz = (q.x - r.x) / l;
    let p = { x: q.x + nx * 1.9, z: q.z + nz * 1.9 };
    if (Math.abs(p.x - HUT2.x) < HUT2.S + 1.5 && Math.abs(p.z - HUT2.z) < HUT2.S + 2) p = { x: q.x - nx * 1.9, z: q.z - nz * 1.9 };
    const rest = cost([...S.slice(0, i + 1)].reverse()),
      door = { x: HUT2.x, z: HUT2.z + HUT2.S + 0.7 };
    out.push({
      x: p.x,
      z: p.z,
      name: 'Biển chỉ đường trên đỉnh',
      arms: [
        { dir: dirTo(p, door), t1: 'Chòi ngắm cảnh · Đỉnh 228 m', t2: fmtD(Math.hypot(door.x - p.x, door.z - p.z)) },
        { dir: dirTo(p, S[i - 14]), t1: 'Ga cáp treo ' + ISLE_NAMES.mtn, t2: fmt(rest) },
        { dir: dirTo(p, S[i - 14]), t1: 'Vòng ven biển (qua ga)', t2: fmt(add(rest, stOut)) },
      ],
    });
  }
  for (const s of out) s.y = mtnH(s.x, s.z);
  return out;
}
export const SIGNS = signDefs();
// chừa trống cây / cỏ / đá quanh biển + quanh chòi
for (const s of SIGNS) CLEAR_CIRCLES.push({ x: s.x, z: s.z, r: 1.6 });
CLEAR_CIRCLES.push({ x: HUT2.x, z: HUT2.z, r: HUT2.S * 1.5 + 1.5 });

/** Các đảo trên bàn định hướng: hướng (độ, từ bắc theo chiều kim đồng hồ) + khoảng cách từ tâm chòi */
const isle = (id) => ISLETS.find((q) => q.id == id);
export const VIEW_TARGETS = [
  { name: ISLE_NAMES.main, x: IC.x, z: IC.y },
  { name: 'Hải đăng', x: LIGHTHOUSE.x, z: LIGHTHOUSE.z },
  { name: ISLE_NAMES.ne, x: isle('ne').x, z: isle('ne').z },
  { name: ISLE_NAMES.west, x: isle('west').x, z: isle('west').z },
].map((t) => {
  const dx = t.x - HUT2.x,
    dz = t.z - HUT2.z;
  return { ...t, brg: ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360, dist: Math.hypot(dx, dz) };
});

/* ---------------- canvas: chữ khắc ---------------- */
const INK = 'rgba(38,22,10,0.94)',
  HI = 'rgba(255,236,205,0.32)';
function carvedText(c, txt, x, y, px, weight = 700, align = 'left', maxW = 1e9) {
  let s = px;
  c.font = `${weight} ${s}px "Segoe UI", Roboto, Arial, sans-serif`;
  while (c.measureText(txt).width > maxW && s > 18) c.font = `${weight} ${--s}px "Segoe UI", Roboto, Arial, sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillStyle = HI;
  c.fillText(txt, x, y + Math.max(1.5, s / 28));
  c.fillStyle = INK;
  c.fillText(txt, x, y);
}

/* ---------------- biển chỉ đường ---------------- */
const ARM = { L: 1.5, H: 0.25, T: 0.036, tip: 0.2, back: 0.14, row: 176, cw: 1024 };
function armShape() {
  const { L, H, tip, back } = ARM,
    s = new THREE.Shape();
  s.moveTo(-back, -H / 2);
  s.lineTo(L - tip, -H / 2);
  s.lineTo(L, 0);
  s.lineTo(L - tip, H / 2);
  s.lineTo(-back, H / 2);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: ARM.T, bevelEnabled: false });
  g.translate(0, 0, -ARM.T / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.55, uv.getY(i) * 0.55 + 0.3);
  return g;
}

function buildSigns(K, mats) {
  const boards = [],
    posts = [],
    stones = [],
    texts = [],
    circles = [];
  const shape = armShape();
  for (const s of SIGNS) {
    const n = s.arms.length,
      PH = 2.05 + n * 0.12;
    posts.push(logGeo(0.075, PH + 0.3, K).translate(s.x, s.y - 0.3 + (PH + 0.3) / 2, s.z));
    // nắp chóp đầu cột
    posts.push(new THREE.ConeGeometry(0.105, 0.14, 8).translate(s.x, s.y + PH + 0.07, s.z).toNonIndexed());
    // đá chèn chân cột
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + K.r(0, 1),
        g = new THREE.DodecahedronGeometry(K.r(0.1, 0.16), 0);
      g.scale(1, 0.6, 1).translate(s.x + Math.cos(a) * 0.17, s.y + 0.02, s.z + Math.sin(a) * 0.17);
      stones.push(g);
    }
    circles.push({ x: s.x, z: s.z, r: 0.16, y: s.y });
    // atlas chữ: 2 hàng (mặt trước, mặt sau) mỗi tấm
    const cv = document.createElement('canvas');
    cv.width = ARM.cw;
    cv.height = ARM.row * 2 * n;
    const c = cv.getContext('2d');
    const tg = [];
    s.arms.forEach((A, i) => {
      const y = PH - 0.2 - i * 0.31,
        yaw = Math.atan2(-A.dir[1], A.dir[0]) + K.r(-0.02, 0.02);
      const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(s.x, s.y + y, s.z);
      boards.push(shape.clone().applyMatrix4(new THREE.Matrix4().makeRotationZ(K.r(-0.015, 0.015)).premultiply(M)));
      // chữ: mặt trước (mũi tên bên phải), mặt sau (mũi tên bên trái)
      for (const side of [0, 1]) {
        const row = i * 2 + side,
          y0 = row * ARM.row,
          W = ARM.cw,
          pl = side ? 150 : 105, // phía gốc (cột) chừa chỗ cho thân cột, phía mũi chừa mũi nhọn
          pr = side ? 105 : 150;
        // viền khắc
        c.strokeStyle = INK;
        c.lineWidth = 3;
        c.globalAlpha = 0.55;
        c.strokeRect(18 + (side ? 120 : 0), y0 + 16, W - 156, ARM.row - 32);
        c.globalAlpha = 1;
        carvedText(c, A.t1, side ? W - pr : pl, y0 + 62, 64, 800, side ? 'right' : 'left', W - pl - pr - 40);
        carvedText(c, A.t2, side ? W - pr : pl, y0 + 126, 52, 700, side ? 'right' : 'left', W - pl - pr - 40);
        // mặt phẳng chữ phủ đúng phần thân tấm (x 0..L-tip*0.3)
        const w = ARM.L,
          h = ARM.H,
          g = new THREE.PlaneGeometry(w, h);
        g.translate(w / 2 - 0.02, 0, side ? -ARM.T / 2 - 0.0025 : ARM.T / 2 + 0.0025);
        // mặt sau: nhìn từ phía -z thì bên phải màn hình là -x -> lật u, đảo thứ tự đỉnh để mặt hướng ra -z
        const uv = g.attributes.uv,
          v0 = 1 - (row + 1) / (2 * n),
          v1 = 1 - row / (2 * n);
        for (let k = 0; k < uv.count; k++) uv.setXY(k, side ? 1 - uv.getX(k) : uv.getX(k), v0 + uv.getY(k) * (v1 - v0));
        if (side) {
          const ix = g.index.array;
          for (let k = 0; k < ix.length; k += 3) [ix[k + 1], ix[k + 2]] = [ix[k + 2], ix[k + 1]];
          g.computeVertexNormals();
        }
        tg.push(g.applyMatrix4(M));
      }
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const tm = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });
    texts.push(new THREE.Mesh(mergeGeometries(tg), tm));
  }
  const meshes = [
    new THREE.Mesh(mergeGeometries(boards), mats.board),
    new THREE.Mesh(mergeGeometries(posts.map((g) => (g.index ? g.toNonIndexed() : g))), mats.log),
    new THREE.Mesh(mergeGeometries(stones.map((g) => boxUV(g, 0.9))), mats.stone),
  ];
  return { meshes, texts, circles };
}

/* ---------------- bàn định hướng: mặt gỗ khắc la bàn + mũi tên tới các đảo ---------------- */
function compassCanvas() {
  const N = 1024,
    cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d'),
    o = N / 2;
  const P = (brg, r) => {
    const a = (brg * Math.PI) / 180;
    return [o + Math.sin(a) * r, o - Math.cos(a) * r]; // trên ảnh = bắc
  };
  c.lineCap = 'round';
  const line = (x0, y0, x1, y1, w, col = INK) => {
    for (const [cc, dy, ww] of [[HI, 2, w], [col, 0, w]]) {
      c.strokeStyle = cc;
      c.lineWidth = ww;
      c.beginPath();
      c.moveTo(x0, y0 + dy);
      c.lineTo(x1, y1 + dy);
      c.stroke();
    }
  };
  // vành: 2 vòng + vạch chia 10° (dài mỗi 30°)
  for (const r of [492, 430]) {
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.beginPath();
    c.arc(o, o, r, 0, Math.PI * 2);
    c.stroke();
  }
  for (let b = 0; b < 360; b += 10) {
    const [x0, y0] = P(b, 430),
      [x1, y1] = P(b, b % 30 ? 452 : 470);
    line(x0, y0, x1, y1, b % 90 ? 3 : 6);
  }
  // chữ hướng
  for (const [b, t] of [[0, 'B'], [90, 'Đ'], [180, 'N'], [270, 'T']]) {
    const [x, y] = P(b, 400);
    carvedText(c, t, x, y, 54, 800, 'center');
  }
  // sao hướng bắc
  {
    const [tx, ty] = P(0, 360);
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(tx, ty);
    c.lineTo(o - 26, o - 40);
    c.lineTo(o, o - 70);
    c.lineTo(o + 26, o - 40);
    c.closePath();
    c.globalAlpha = 0.35;
    c.fill();
    c.globalAlpha = 1;
  }
  // tâm
  carvedText(c, 'ĐỈNH NÚI LỚN', o, o - 4, 40, 800, 'center');
  carvedText(c, '228 m', o, o + 40, 34, 700, 'center');
  // mũi tên + số: các đảo gần cùng hướng -> số lùi vào trong để không chồng nhau
  const T = [...VIEW_TARGETS].map((t, i) => ({ ...t, no: i + 1 })).sort((a, b) => a.brg - b.brg);
  let prev = -99,
    rPrev = 0;
  for (const t of T) {
    const r = t.brg - prev < 7 ? rPrev - 70 : 382;
    prev = t.brg;
    rPrev = r;
    const [x0, y0] = P(t.brg, 120),
      [x1, y1] = P(t.brg, r - 30),
      [hx, hy] = P(t.brg, 418);
    line(x0, y0, hx, hy, 5);
    // đầu mũi tên chạm vành trong
    const a = (t.brg * Math.PI) / 180,
      ux = Math.sin(a),
      uy = -Math.cos(a);
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(hx + ux * 12, hy + uy * 12);
    c.lineTo(hx - ux * 22 - uy * 14, hy - uy * 22 + ux * 14);
    c.lineTo(hx - ux * 22 + uy * 14, hy - uy * 22 - ux * 14);
    c.closePath();
    c.fill();
    // huy hiệu số
    const [bx, by] = P(t.brg, r);
    c.fillStyle = 'rgba(245,226,190,0.55)';
    c.beginPath();
    c.arc(bx, by, 25, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.stroke();
    carvedText(c, String(t.no), bx, by + 1, 34, 800, 'center');
    void x1, y1;
  }
  // chú giải ở nửa nam (chỗ trống)
  const L = VIEW_TARGETS;
  L.forEach((t, i) => {
    const y = 585 + i * 72;
    c.fillStyle = 'rgba(245,226,190,0.5)';
    c.beginPath();
    c.arc(222, y, 24, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 3;
    c.stroke();
    carvedText(c, String(i + 1), 222, y + 1, 32, 800, 'center');
    carvedText(c, `${t.name} · ${(t.dist / 1000).toFixed(1).replace('.', ',')} km · ${Math.round(t.brg)}°`, 258, y, 44, 700, 'left', 600);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/* ---------------- chòi ---------------- */
export function addBigSummit(scene) {
  const K = rngKit(mulberry32(228));
  const timber = [],
    logs = [],
    floor = [],
    stones = [],
    roof = [],
    under = [],
    glow = [],
    frame = [];
  const S = HUT2.S,
    e = S - 0.15; // tim cột / lan can
  const box = (arr, w, h, d, x, y, z) => arr.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const beam = (len, h, d, x, y, z, ry = 0) => timber.push(timberGeo(len, h, d, K).rotateY(ry).translate(x, y, z));
  const post = (h, d, x, y, z) => timber.push(timberGeo(h, d, d, K).rotateZ(Math.PI / 2).translate(x, y + h / 2, z));
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // nền đá xếp + bậc đá (cửa: +x cục bộ = phía nam)
  box(stones, S * 2 + 0.12, F - 0.07 - (HUT2.y - 0.6), S * 2 + 0.12, 0, (F - 0.07 + HUT2.y - 0.6) / 2, 0);
  box(stones, 0.34, 0.9, 1.8, S + 0.17, HUT2.y + 0.3 - 0.45, 0);
  box(stones, 0.34, 0.75, 1.8, S + 0.51, HUT2.y + 0.15 - 0.375, 0);
  // ván sàn
  for (let i = 0, n = 21; i < n; i++) {
    const z = -S + ((i + 0.5) / n) * 2 * S;
    const g = timberGeo(S * 2 + K.r(-0.03, 0.03), 0.07, (2 * S) / n - 0.022, K, 2.2).translate(K.r(-0.02, 0.02), F - 0.035, z),
      uv = g.attributes.uv;
    // ván trong texture chạy theo v: đổi u <-> v để thớ / ván chạy dọc theo tấm
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k), uv.getX(k));
    floor.push(g);
  }
  // cột: chân đá + gỗ tròn còn vỏ
  const POSTS = [
    [-e, -e], [e, -e], [e, e], [-e, e], [0, -e], [0, e], [-e, 0], [e, -0.95], [e, 0.95],
  ];
  for (const [x, z] of POSTS) {
    const st = new THREE.BoxGeometry(0.36, 0.42, 0.36, 2, 1, 2),
      sp = st.attributes.position;
    for (let i = 0; i < sp.count; i++) sp.setXYZ(i, sp.getX(i) * K.r(0.88, 1.08), sp.getY(i) + (sp.getY(i) > 0 ? K.r(-0.03, 0.01) : 0), sp.getZ(i) * K.r(0.88, 1.08));
    stones.push(st.rotateY(K.r(-0.1, 0.1)).translate(x, F + 0.21, z));
    const h = TOP - (F + 0.4) + 0.1;
    logs.push(logGeo(0.12, h, K).translate(x, F + 0.4 + h / 2, z));
  }
  // xà đỉnh cột + thanh chống chéo ở góc
  for (const s of [-1, 1]) {
    beam(S * 2 + 0.4, 0.18, 0.16, 0, TOP + 0.09, s * e);
    beam(S * 2 + 0.4, 0.18, 0.16, s * e, TOP + 0.09, 0, Math.PI / 2);
  }
  for (const [x, z] of POSTS.slice(0, 7))
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const tx = x + dx * 0.65,
        tz = z + dz * 0.65;
      if (Math.abs(tx) > e + 0.01 || Math.abs(tz) > e + 0.01) continue;
      if ((dx && Math.abs(z) < e - 0.01) || (dz && Math.abs(x) < e - 0.01)) continue; // chỉ dọc theo cạnh
      timber.push(beamBetween(V(x, TOP - 0.55, z), V(tx, TOP, tz), 0.09, 0.09, K));
    }
  // lan can 3 phía + 2 đoạn ở phía cửa
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0),
      ry = -Math.atan2(z1 - z0, x1 - x0),
      cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    beam(len, 0.08, 0.12, cx, F + 0.98, cz, ry);
    beam(len, 0.06, 0.07, cx, F + 0.52, cz, ry);
    beam(len, 0.05, 0.06, cx, F + 0.1, cz, ry);
    const n = Math.max(2, Math.round(len / 0.3));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      post(0.88, 0.045, x0 + (x1 - x0) * t, F + 0.06, z0 + (z1 - z0) * t);
    }
  };
  rail(-e, -e, e, -e);
  rail(e, e, -e, e);
  rail(-e, -e, -e, e);
  rail(e, -e, e, -0.95);
  rail(e, 0.95, e, e);
  // ghế dài dọc 2 cạnh (đông / tây), lưng tựa là lan can
  const BX0 = -1.6,
    BX1 = 2.1;
  for (const s of [-1, 1]) {
    const z = s * (e - 0.32);
    beam(BX1 - BX0, 0.06, 0.42, (BX0 + BX1) / 2, F + 0.45, z);
    beam(BX1 - BX0, 0.08, 0.07, (BX0 + BX1) / 2, F + 0.38, z - s * 0.12);
    for (const x of [BX0 + 0.2, (BX0 + BX1) / 2, BX1 - 0.2]) post(0.42, 0.08, x, F, z);
  }
  // mái chóp bốn mái lợp ngói đá: mặt trên (ngói), mặt dưới lót ván, diềm, rui, sống mái, chóp
  const a = S + 0.8,
    ye = TOP - 0.46, // mép mái thấp hơn đỉnh cột: mặt dưới mái tựa đúng lên xà
    ya = TOP + 2.9,
    slant = Math.hypot(a, ya - ye),
    tile = 1.35;
  const tri = (arr, pts, uvs) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2));
    g.computeVertexNormals();
    arr.push(g);
  };
  for (let s = 0; s < 4; s++) {
    const rot = (g) => g.rotateY((s * Math.PI) / 2);
    const part = [];
    // mặt +x
    tri(part, [[a, ye, a], [a, ye, -a], [0, ya, 0]], [[a / tile, 0], [-a / tile, 0], [0, slant / tile]]);
    for (const g of part) roof.push(rot(g));
    const pu = [];
    tri(pu, [[a - 0.05, ye - 0.12, -a + 0.05], [a - 0.05, ye - 0.12, a - 0.05], [0, ya - 0.14, 0]], [[-a / 1.6, 0], [a / 1.6, 0], [0, slant / 1.6]]);
    for (const g of pu) under.push(rot(g));
    // diềm mép mái
    timber.push(rot(timberGeo(2 * a + 0.12, 0.2, 0.05, K).rotateY(Math.PI / 2).translate(a + 0.02, ye - 0.06, 0)));
    // rui thường: từ mép mái lên tới đường sống góc
    for (let i = 1; i < 6; i++) {
      const zc = ((i / 6) * 2 - 1) * (a - 0.2),
        t1 = 1 - Math.abs(zc) / a;
      timber.push(rot(beamBetween(V(a - 0.1, ye - 0.2, zc), V(a * (1 - t1) + 0.04, ye + (ya - ye) * t1 - 0.22, zc), 0.07, 0.1, K)));
    }
    // rui góc + sống mái
    timber.push(rot(beamBetween(V(a, ye - 0.2, a), V(0, ya - 0.22, 0), 0.12, 0.14, K)));
    timber.push(rot(beamBetween(V(a + 0.03, ye + 0.06, a + 0.03), V(0, ya + 0.06, 0), 0.13, 0.08, K)));
  }
  logs.push(logGeo(0.09, 0.6, K).translate(0, ya + 0.2, 0));
  logs.push(new THREE.SphereGeometry(0.13, 10, 6).translate(0, ya + 0.55, 0));

  // đèn lồng: khung gỗ + chao giấy (sáng ban đêm)
  const lantern = (x, y, z, hang) => {
    box(frame, 0.012, hang, 0.012, x, y + 0.2 + hang / 2, z); // dây treo
    box(frame, 0.26, 0.04, 0.26, x, y + 0.18, z);
    box(frame, 0.22, 0.03, 0.22, x, y - 0.18, z);
    box(frame, 0.08, 0.05, 0.08, x, y + 0.22, z);
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(frame, 0.022, 0.36, 0.022, x + dx * 0.11, y, z + dz * 0.11);
    const g = new THREE.CylinderGeometry(0.1, 0.12, 0.32, 12, 1);
    glow.push(g.translate(x, y, z));
  };
  lantern(e, TOP - 0.6, -0.55, 0.6);
  lantern(e, TOP - 0.6, 0.55, 0.6);
  const LC = { x: 0, y: TOP - 0.5, z: 0 };
  lantern(LC.x, LC.y, LC.z, TOP + 2.6 - (LC.y + 0.2));

  // vật liệu
  const look = { sat: 0.85, k: 1, moss: 0, rough: 0.82, env: 0.3 };
  const M = {
    roof: matte(pbrMat('roof_slates_02', 512, 1), { sat: 0.7, k: 1, moss: 0.25, rough: 0.8, env: 0.3 }),
    under: matte(pbrMat('raw_plank_wall', 1024, 1), { ...look, sat: 0.7 }),
    timber: matte(pbrMat('raw_plank_wall', 1024, 1), look),
    log: matte(pbrMat('bark_willow_02', 1024, 1), { ...look, sat: 0.7 }),
    floor: matte(pbrMat('weathered_planks', 1024, 1), { ...look, sat: 0.75 }),
    stone: matte(pbrMat('castle_wall_slates', 1024, 1), { ...look, sat: 0.55, moss: 0.35 }),
    board: matte(pbrMat('raw_plank_wall', 1024, 1), { ...look, sat: 0.8 }),
    top: matte(pbrMat('old_wood_floor', 1024, 1), { ...look, sat: 0.8 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x2b1d14, roughness: 0.9 }),
    glow: new THREE.MeshStandardMaterial({ color: 0xe9c48c, emissive: 0xffa04a, emissiveIntensity: 0, roughness: 0.85, side: THREE.DoubleSide }),
    // kim loại sơn (mờ, không phản chiếu trời -> không bị 'tàng hình' trên nền trời)
    scope: matte(pbrMat('metal027', 512, 1), { sat: 0.6, k: 1, rough: 0.55, env: 0.5 }),
    scopePost: matte(pbrMat('rusty_metal_02', 512, 1), { sat: 0.7, k: 1, rough: 0.7, env: 0.4 }),
  };
  M.roof.color.setRGB(1.05, 1.0, 0.95);
  M.under.color.setRGB(0.62, 0.48, 0.36);
  M.timber.color.setRGB(0.8, 0.58, 0.42);
  M.board.color.setRGB(1.0, 0.78, 0.58);
  M.log.color.setRGB(1.25, 1.12, 0.98);
  M.floor.color.setRGB(1.9, 1.55, 1.2);
  M.stone.color.setRGB(1.2, 1.17, 1.1);
  M.top.color.setRGB(2.3, 1.9, 1.5);
  M.scope.color.setRGB(0.55, 0.75, 0.6);
  M.scopePost.color.setRGB(0.6, 0.55, 0.5);

  const group = new THREE.Group(); // gốc tại tâm chòi (y thật)
  group.position.set(HUT2.x, 0, HUT2.z);
  const hut = new THREE.Group();
  hut.rotation.y = -Math.PI / 2; // +x cục bộ (cửa) -> +z thế giới (nam)
  group.add(hut);
  const nonIdx = (arr) => arr.map((g) => (g.index ? g.toNonIndexed() : g));
  const meshes = [
    new THREE.Mesh(mergeGeometries(roof), M.roof),
    new THREE.Mesh(mergeGeometries(under), M.under),
    new THREE.Mesh(mergeGeometries(nonIdx(timber)), M.timber),
    new THREE.Mesh(mergeGeometries(nonIdx(logs)), M.log),
    new THREE.Mesh(mergeGeometries(nonIdx(floor)), M.floor),
    new THREE.Mesh(mergeGeometries(stones.map((g) => boxUV(g, 0.7))), M.stone),
    new THREE.Mesh(mergeGeometries(nonIdx(frame)), M.frame),
  ];
  for (const m of meshes) {
    m.castShadow = m.receiveShadow = true;
    hut.add(m);
  }
  const glowMesh = new THREE.Mesh(mergeGeometries(nonIdx(glow)), M.glow);
  hut.add(glowMesh);

  // bàn định hướng (theo hướng thế giới): trụ đá + mặt gỗ tròn + mặt khắc
  {
    const ped = new THREE.CylinderGeometry(0.2, 0.26, 0.92, 12, 1).translate(0, F + 0.46, 0);
    const cap = new THREE.CylinderGeometry(0.3, 0.24, 0.08, 14, 1).translate(0, F + 0.95, 0);
    const pm = new THREE.Mesh(mergeGeometries([boxUV(ped, 0.8), boxUV(cap, 0.8)]), M.stone);
    const topG = new THREE.CylinderGeometry(0.56, 0.56, 0.07, 40, 1).translate(0, F + 1.02, 0);
    const tm = new THREE.Mesh(boxUV(topG, 0.9), M.top);
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.535, 48).rotateX(-Math.PI / 2).translate(0, F + 1.0575, 0),
      new THREE.MeshStandardMaterial({ map: compassCanvas(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }),
    );
    for (const m of [pm, tm]) m.castShadow = m.receiveShadow = true;
    face.receiveShadow = true;
    group.add(pm, tm, face);
  }
  // ống nhòm gắn trụ ở góc đông bắc, quay về đảo chính
  const scopeAt = { x: S - 0.72, z: -(S - 0.72) };
  {
    const tg = VIEW_TARGETS[0],
      yaw = Math.atan2(-(tg.z - HUT2.z - scopeAt.z), tg.x - HUT2.x - scopeAt.x);
    const post = [
      new THREE.CylinderGeometry(0.17, 0.2, 0.05, 16).translate(0, F + 0.025, 0),
      new THREE.CylinderGeometry(0.045, 0.055, 1.18, 12).translate(0, F + 0.62, 0),
      new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12).translate(0, F + 1.24, 0),
    ];
    const body = [];
    const tube = (r, len, x, y, z) => body.push(new THREE.CylinderGeometry(r, r, len, 16).rotateZ(Math.PI / 2).translate(x, y, z));
    body.push(new THREE.BoxGeometry(0.1, 0.16, 0.36).translate(0, F + 1.34, 0)); // giá chữ U
    for (const z of [-0.085, 0.085]) {
      tube(0.075, 0.34, 0.03, F + 1.45, z); // thân
      tube(0.088, 0.09, 0.22, F + 1.45, z); // loa che nắng trước
      tube(0.04, 0.12, -0.2, F + 1.45, z); // thị kính
    }
    body.push(new THREE.BoxGeometry(0.22, 0.05, 0.1).translate(0.02, F + 1.45, 0));
    const sg = new THREE.Group();
    sg.position.set(scopeAt.x, 0, scopeAt.z);
    sg.rotation.y = yaw;
    const a1 = new THREE.Mesh(mergeGeometries(nonIdx(post)), M.scopePost),
      a2 = new THREE.Mesh(mergeGeometries(nonIdx(body)), M.scope);
    for (const m of [a1, a2]) m.castShadow = m.receiveShadow = true;
    sg.add(a1, a2);
    group.add(sg);
  }
  // đèn điểm ban đêm (dưới mái, trên bàn)
  const light = new THREE.PointLight(0xffc07a, 0, 18, 2);
  light.position.set(0, LC.y - 0.1, 0);
  group.add(light);
  scene.add(group);
  addGrime(group);
  skirtRect('bigsummit', HUT2.x, HUT2.z, HUT2.S + 0.06, HUT2.S + 0.06);

  // biển chỉ đường (toạ độ thế giới)
  const signs = buildSigns(K, { board: M.board, log: M.log, stone: M.stone });
  const signGroup = new THREE.Group();
  for (const m of signs.meshes) {
    m.castShadow = m.receiveShadow = true;
    signGroup.add(m);
  }
  for (const m of signs.texts) signGroup.add(m);
  scene.add(signGroup);
  addGrime(signGroup);
  SIGNS.forEach((s, i) => skirtCircle(`sign${i}`, s.x, s.z, 0.12, { w: 0.5, tufts: 2.5 }));

  /* ---- va chạm (toạ độ thế giới). cục bộ (lx, lz) -> thế giới: x = cx - lz, z = cz + lx ---- */
  const W = (lx, lz) => [HUT2.x - lz, HUT2.z + lx];
  const segs = [],
    circles = [...signs.circles];
  const seg = (x0, z0, x1, z1, r, top) => {
    const [ax, az] = W(x0, z0),
      [bx, bz] = W(x1, z1);
    segs.push({ ax, az, bx, bz, r, top });
  };
  seg(-e, -e, e, -e, 0.08, F + 1.02);
  seg(e, e, -e, e, 0.08, F + 1.02);
  seg(-e, -e, -e, e, 0.08, F + 1.02);
  seg(e, -e, e, -0.95, 0.08, F + 1.02);
  seg(e, 0.95, e, e, 0.08, F + 1.02);
  for (const s of [-1, 1]) seg(BX0 + 0.05, s * (e - 0.3), BX1 - 0.05, s * (e - 0.3), 0.22, F + 0.5);
  for (const [x, z] of POSTS) {
    const [wx, wz] = W(x, z);
    circles.push({ x: wx, z: wz, r: 0.17, y: F });
  }
  circles.push({ x: HUT2.x, z: HUT2.z, r: 0.58, y: F }, { x: HUT2.x + scopeAt.x, z: HUT2.z + scopeAt.z, r: 0.22, y: F });
  // sàn: trong chòi -> mặt sàn; trước cửa -> 2 bậc đá
  const zone = {
    floor(x, z) {
      const lx = z - HUT2.z,
        lz = -(x - HUT2.x);
      if (Math.abs(lz) < S && Math.abs(lx) < S) return F;
      if (Math.abs(lz) < 0.9 && lx >= S && lx < S + 0.68) return lx < S + 0.34 ? HUT2.y + 0.3 : HUT2.y + 0.15;
      return null;
    },
    ceil: () => 1e9,
  };

  const lightPos = new THREE.Vector3(HUT2.x, LC.y, HUT2.z);
  let night = 0;
  return {
    group,
    signGroup,
    colliders: { segs, circles },
    zones: [zone],
    setNight(k) {
      night = k;
      M.glow.emissiveIntensity = 7 * k;
    },
    /** đèn điểm chỉ bật khi lại gần; ẩn cả cụm khi ở xa đảo */
    update(cam, near) {
      group.visible = signGroup.visible = near;
      light.intensity = near && night > 0.02 && cam.position.distanceTo(lightPos) < 220 ? 26 * night : 0;
    },
  };
}
