/* Bến cảng bờ đông nam đảo chính (vị trí, kè, nền: harborsite.js):
 * - bãi bê tông + tường kè đứng, cầu tàu bê tông 57 m (cọc, dầm mũ, cọc gỗ chắn va, đà gỗ, lốp chắn va, cột neo gang)
 * - cầu gỗ nhỏ cho tàu cá (dốc xuống 0.65 m), tàu cá gỗ neo đậu dập dềnh, dây neo
 * - 2 cánh kè đá hộc (thân đá + khối đá phủ mái + tường mũ bê tông, tường chắn sóng phía biển), đèn hiệu đỏ / xanh đầu đê
 * - kho bãi: container 20ft, pallet gỗ, thùng gỗ, thùng phi, két nhựa cá, cuộn dây thừng, phao cứu sinh
 * - đèn cảng (Street Lamp 01) ban đêm, đường nhựa có vạch sơn lên vòng đường mòn ngoài
 * Texture / model CC0: xem public/assets/CREDITS.md (mục Bến cảng). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BW, BWC, CONTAINERS, HB, ROAD, bwH, crestY, toL, toW } from './harborsite.js';
import { meshH } from './terrain.js';
import { WEATHERED, matte, pbrMat } from './props.js';
import { stoneLook } from './paths.js';
import { DRESS_MODELS, DRESS_SPOTS } from './dressing.js';
import { mulberry32, rngKit } from './rng.js';
import { SEA } from './sealevel.js';
import { addGrime, skirtRect } from './groundgrime.js';

const { ux, uz } = HB;
const TH = Math.atan2(-uz, ux); // quay nhóm cục bộ: +X -> hướng ra biển (a), +Z -> dọc bờ (b)
const Y = HB.Y;
const P = HB.pier,
  J = HB.jetty,
  YD = HB.yard;

/* model CC0 thêm cho cảng (nạp chung với đồ đặt sẵn của dressing.js) */
for (const id of ['old_tyre', 'lifebuoy', 'plastic_crate_01']) if (!DRESS_MODELS.includes(id)) DRESS_MODELS.push(id);

/** đèn cảng (vị trí cục bộ a, b; chân đèn đặt trên mặt bê tông) */
const LAMPS = [
  [14, P.b + P.hw - 0.45],
  [30, P.b - P.hw + 0.45],
  [46, P.b + P.hw - 0.45],
  [59, P.b - P.hw + 0.45],
  [-12, -22],
  [-12, -2],
  [-4, 20],
  [-2, -26.5],
  [J.a0 - 1.2, J.b + J.hw + 0.6],
];

/* ---------- đồ đặt sẵn (model CC0) ---------- */
const spot = (id, a, b, y, rot = 0, s = 1, extra = {}) => {
  const [x, z] = toW(a, b);
  DRESS_SPOTS.push({ id, x, y, z, rot: rot + TH, s, ...extra });
};
{
  const K = rngKit(mulberry32(5150));
  // đèn cảng
  for (const [a, b] of LAMPS) spot('street_lamp_01', a, b, Y + 0.02, b > P.b ? Math.PI / 2 : -Math.PI / 2, 1, { collide: 0.16 });
  // lốp chắn va treo dọc mạn cầu tàu phía tàu lớn (+b) và đầu cầu, mặt kè đứng
  const tyre = (a, b, yc, faceB) => {
    // trục lốp nằm ngang, vuông góc mặt kè (lốp áp sát mặt)
    const [x, z] = toW(a, b),
      dx = faceB ? HB.vx : ux,
      dz = faceB ? HB.vz : uz;
    DRESS_SPOTS.push({ id: 'old_tyre', x, y: yc, z, rot: Math.atan2(dx, dz), tx: Math.PI / 2, s: 1.65 });
  };
  for (let a = P.a0 + 5; a < P.a1 - 1; a += 6) {
    tyre(a, P.b + P.hw + 0.62, 0.95, true);
    tyre(a + 3, P.b - P.hw - 0.62, 0.95, true);
  }
  for (const b of [P.b - 2, P.b + 2]) tyre(P.a1 + 0.62, b, 0.95, false);
  for (let b = YD.b0 + 9; b < YD.b1 - 1; b += 7) if (Math.abs(b - P.b) > P.hw + 1.5 && Math.abs(b - J.b) > J.hw + 1.5) tyre(YD.a1 + 0.3, b, 0.7, false);
  // thùng gỗ, thùng phi, can, két nhựa cá, phao cứu sinh
  const crates = [
    ['wooden_crate_01', -13.6, 4.2, 0.1],
    ['wooden_crate_01', -13.4, 5.4, 0.5],
    ['wooden_crate_02', -12.2, 4.5, 1.2],
    ['wooden_crate_02', -6.5, -12.2, 0.3],
    ['wooden_crate_01', -5.6, -13.4, 2.1],
    ['wooden_crate_01', 0.2, -20.3, 0.7],
  ];
  for (const [id, a, b, r] of crates) spot(id, a, b, Y + 0.02, r, 1, { collide: 0.45 });
  spot('wooden_crate_02', -13.5, 4.8, Y + 0.02 + 0.62, 0.9, 0.95);
  for (const [id, a, b] of [
    ['Barrel_01', -8.2, 12.5],
    ['Barrel_01', -7.4, 13.1],
    ['barrel_03', -8.0, 13.8],
    ['barrel_03', -2.2, -24.8],
    ['Barrel_01', -1.4, -25.6],
  ])
    spot(id, a, b, Y + 0.02, K.r(0, 6.28), 1, { collide: 0.36 });
  spot('metal_jerrycan', -1.0, -23.9, Y + 0.02, 0.4);
  spot('metal_jerrycan', 0.4, -16.4, Y + 0.02, 2.0);
  // két nhựa cá xếp chồng cạnh cầu gỗ
  let i = 0;
  for (const [a, b, n] of [
    [-1.2, -14.2, 3],
    [-1.2, -13.8 + 0.35, 2],
    [-0.4, -14.5, 1],
    [-2.0, -14.6, 2],
  ]) {
    for (let k = 0; k < n; k++) spot('plastic_crate_01', a, b, Y + 0.02 + k * 0.405, (i++ % 2) * 0.05 + 0.02, 1, k ? {} : { collide: 0.3 });
  }
  // phao cứu sinh dựng trên giá ở đầu cầu tàu và mép bãi (model nằm ngang -> dựng đứng)
  for (const [a, b] of [
    [P.a1 - 2.5, P.b],
    [YD.a1 - 0.6, P.b - P.hw - 2.2],
  ]) {
    const [x, z] = toW(a, b);
    DRESS_SPOTS.push({ id: 'lifebuoy', x, y: Y + 0.75, z, rot: TH + Math.PI / 2, tx: Math.PI / 2, s: 1 });
  }
}

/* ---------- tiện ích hình học ---------- */
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _v = new THREE.Vector3(),
  _s = new THREE.Vector3(1, 1, 1);
/** hộp có UV theo mét (tile: m mỗi lần lặp texture) */
function boxUV(w, h, d, tile = 1, ou = 0, ov = 0) {
  const g = new THREE.BoxGeometry(w, h, d),
    uv = g.attributes.uv,
    dims = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ];
  for (let f = 0; f < 6; f++)
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * (dims[f][0] / tile) + ou, uv.getY(i) * (dims[f][1] / tile) + ov);
    }
  return g;
}
/** gom hình học theo vật liệu, gộp thành một mesh mỗi vật liệu */
function Bins() {
  const map = new Map();
  return {
    add(mat, g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
      _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
      g.applyMatrix4(_m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)));
      if (g.index) g = g.toNonIndexed();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      (map.get(mat) || map.set(mat, []).get(mat)).push(g);
    },
    build(group, shadow = true) {
      for (const [mat, gs] of map) {
        const m = new THREE.Mesh(mergeGeometries(gs), mat);
        m.castShadow = shadow;
        m.receiveShadow = true;
        group.add(m);
        gs.forEach((g) => g.dispose());
      }
      map.clear();
    },
  };
}
const lerp = (a, b, t) => a + (b - a) * t;
const inYard = (a, b, m = 0) => a < YD.a1 + m && a > YD.a0 - m && b > YD.b0 - m && b < YD.b1 + m;

/* ---------- cột neo gang (lathe) ---------- */
function bollardGeo() {
  const pts = [
    [0, 0],
    [0.3, 0],
    [0.3, 0.05],
    [0.22, 0.08],
    [0.16, 0.12],
    [0.145, 0.3],
    [0.15, 0.46],
    [0.18, 0.52],
    [0.25, 0.56],
    [0.25, 0.64],
    [0.2, 0.68],
    [0, 0.7],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(pts, 20);
}
/* ---------- cuộn dây thừng xếp tròn trên mặt cầu ---------- */
function coilGeo(K) {
  const pts = [];
  let r = 0.12;
  for (let t = 0; t < 6.3 * 3.2; t += 0.18) {
    r = 0.12 + t * 0.016;
    pts.push(new THREE.Vector3(Math.cos(t) * r, 0.03 + (t > 6.3 * 2.4 ? 0.05 : 0) + Math.sin(t * 3) * 0.004, Math.sin(t) * r));
  }
  // đầu dây thả ra
  const L = pts[pts.length - 1];
  pts.push(new THREE.Vector3(L.x + 0.3, 0.03, L.z + 0.25), new THREE.Vector3(L.x + 0.7, 0.03, L.z + K.r(0.2, 0.6)));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 3, 0.03, 6, false);
}
/* ---------- pallet gỗ 1.2 x 1.0 x 0.144 m ---------- */
function palletGeo(K) {
  const gs = [],
    put = (g, x, y, z) => {
      g.translate(x, y, z);
      gs.push(g.index ? g.toNonIndexed() : g);
    };
  for (const z of [-0.43, 0, 0.43]) put(boxUV(1.2, 0.022, 0.14, 1, K.r(0, 1), K.r(0, 1)), 0, 0.011, z); // ván đáy
  for (const x of [-0.53, 0, 0.53]) for (const z of [-0.43, 0, 0.43]) put(boxUV(0.14, 0.078, 0.14, 1, K.r(0, 1)), x, 0.061, z); // chân gỗ khối
  for (const x of [-0.53, 0, 0.53]) put(boxUV(0.14, 0.022, 1.0, 1, K.r(0, 1)), x, 0.111, 0); // thanh giằng
  for (let i = 0; i < 7; i++) put(boxUV(1.2, 0.022, 0.1, 1, K.r(0, 1), K.r(0, 1)), 0, 0.133, -0.45 + i * 0.15); // ván mặt
  const g = mergeGeometries(gs);
  return g;
}

/* ---------- tàu cá gỗ (dài 11 m, rộng 3.6 m) ---------- */
function boatHull() {
  const L = 11,
    B = 3.6,
    NS = 44,
    NR = 18;
  const w = (t) => (t > 0.42 ? (B / 2) * Math.pow(Math.max(0, 1 - ((t - 0.42) / 0.58) ** 2), 0.6) : (B / 2) * (0.8 + 0.2 * Math.sin((t / 0.42) * Math.PI * 0.5)));
  const sheer = (t) => 1.05 + 0.6 * Math.pow(t, 2.4);
  const keel = (t) => -1.0 + 0.95 * Math.pow(Math.max(0, (t - 0.72) / 0.28), 1.6) + 0.25 * Math.max(0, (0.1 - t) / 0.1);
  const pos = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= NS; i++) {
    const t = i / NS,
      x = -L / 2 + t * L,
      hw = w(t),
      y0 = keel(t),
      y1 = sheer(t);
    for (let j = 0; j <= NR * 2; j++) {
      // j: 0 = mép boong trái, NR = sống đáy, 2NR = mép boong phải
      const side = j < NR ? -1 : 1,
        f = Math.abs(j - NR) / NR,
        z = side * hw * Math.pow(Math.sin((f * Math.PI) / 2), 0.5),
        y = y0 + (y1 - y0) * Math.pow(1 - Math.cos((f * Math.PI) / 2), 0.85);
      pos.push(x, y, z);
      uv.push(x / 2.2, (j / NR) * 1.4);
    }
  }
  const R = NR * 2 + 1;
  for (let i = 0; i < NS; i++)
    for (let j = 0; j < R - 1; j++) {
      const a = i * R + j,
        b = a + R;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  // vách đuôi (transom) phẳng
  const base = pos.length / 3;
  for (let j = 0; j < R; j++) {
    pos.push(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
    uv.push(pos[j * 3 + 2] / 2.2, pos[j * 3 + 1] / 2.2);
  }
  pos.push(-L / 2, sheer(0), 0);
  uv.push(0, sheer(0) / 2.2);
  const c = base + R;
  for (let j = 0; j < R - 1; j++) idx.push(c, base + j + 1, base + j);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return { g, w, sheer, keel, L, B };
}
/** vỏ tàu sơn: chống hà đỏ dưới nước, vạch trắng đường nước, thân xanh, nẹp vàng mép boong (theo cao độ cục bộ) */
function hullPaint(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vBP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBP=position;');
    sh.fragmentShader =
      'varying vec3 vBP;\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11))*1.7;float y=vBP.y,t=(vBP.x+5.5)/11.;float sh=1.05+.6*pow(clamp(t,0.,1.),2.4);
vec3 c=vec3(.13,.3,.55);
c=mix(c,vec3(.48,.1,.07),step(y,.08));
c=mix(c,vec3(.86,.86,.82),step(.08,y)*step(y,.24));
c=mix(c,vec3(.86,.68,.16),step(sh-.16,y));
diffuseColor.rgb=c*l;}`,
      );
  };
  mat.customProgramCacheKey = () => 'hullPaint';
  return mat;
}

export function addHarbor(scene, { level = 'mid' } = {}) {
  const ts = level == 'low' ? 512 : 1024,
    K = rngKit(mulberry32(7310)),
    root = new THREE.Group(),
    G = new THREE.Group(); // hệ cục bộ: x = a, z = b
  G.position.set(HB.x, 0, HB.z);
  G.rotation.y = TH;
  root.add(G);
  scene.add(root);
  const segs = [],
    circles = [],
    decks = [];
  const segL = (a0, b0, a1, b1, r = 0.12, extra = {}) => {
    const [ax, az] = toW(a0, b0),
      [bx, bz] = toW(a1, b1);
    segs.push({ ax, az, bx, bz, r, top: 99, ...extra });
  };
  const deckL = (a0, a1, b, hw, y, surf = 'stone', yf = null) => {
    const [x, z] = toW((a0 + a1) / 2, b);
    decks.push({ x, z, c: ux, s: uz, hl: (a1 - a0) / 2, hw, rot: TH, y, yf, surf });
  };

  /* vật liệu */
  const floorM = matte(pbrMat('concrete_floor_worn_001', ts), { sat: 0.5, k: 1.85, moss: 0.04, rough: 0.9, env: 0.3, tint: [1.02, 1, 0.95] });
  const wallM = matte(pbrMat('concrete_wall_008', ts), { sat: 0.5, k: 0.9, moss: 0.18, rough: 0.92, env: 0.28 });
  const capM = matte(pbrMat('concrete_wall_008', ts), { sat: 0.45, k: 1.0, moss: 0.06, rough: 0.92, env: 0.28 });
  const timberM = matte(pbrMat('raw_plank_wall', ts), { ...WEATHERED, k: 0.62, moss: 0.2 });
  const deckWoodM = matte(pbrMat('weathered_planks', ts), { ...WEATHERED, k: 0.9 });
  const ironM = matte(pbrMat('green_metal_rust', ts), { sat: 0.15, k: 0.28, rough: 0.6, env: 0.5 });
  const ropeM = matte(pbrMat('rope001', 512), { sat: 0.6, k: 1.1, rough: 0.95, env: 0.2 });
  const palletM = matte(pbrMat('raw_plank_wall', 512), { sat: 0.7, k: 1.15, rough: 0.95, env: 0.25, tint: [1.05, 0.98, 0.88] });
  const asphaltM = matte(pbrMat('asphalt_02', ts), { sat: 0.7, k: 0.92, rough: 0.9, env: 0.3 });
  asphaltM.polygonOffset = true;
  asphaltM.polygonOffsetFactor = -2;
  asphaltM.polygonOffsetUnits = -2;
  const paintM = new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.75, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const yellowM = new THREE.MeshStandardMaterial({ color: 0xd8a51c, roughness: 0.7, metalness: 0 });
  const rockM = stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3 }), ts, 0.32, 0.25, 'rock_face_03');
  rockM.color.setRGB(0.5, 0.48, 0.45);
  const armourM = stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3 }), ts, 0.45, 0.3, 'rock_face_03');
  armourM.color.setRGB(0.56, 0.54, 0.51);
  const bins = Bins();

  /* ---- bãi bê tông: khối tường kè + mặt sàn ---- */
  {
    const la = YD.a1 - YD.a0,
      lb = YD.b1 - YD.b0,
      ca = (YD.a0 + YD.a1) / 2,
      cb = (YD.b0 + YD.b1) / 2;
    bins.add(wallM, boxUV(la, Y - 0.1 + 3.4, lb, 2.2), ca, (Y - 0.1 - 3.4) / 2, cb);
    bins.add(floorM, boxUV(la, 0.14, lb, 3.2, 0.3, 0.7), ca, Y - 0.05, cb);
    // gờ bê tông mép kè, sơn vàng cảnh báo
    bins.add(capM, boxUV(0.45, 0.16, lb, 1.6), YD.a1 - 0.23, Y + 0.08, cb);
    for (let b = YD.b0 + 0.3; b < YD.b1 - 0.6; b += 1.2) bins.add(yellowM, boxUV(0.46, 0.012, 0.6, 1), YD.a1 - 0.23, Y + 0.166, b + 0.3);
    // vạch sơn trắng: lối đi, ô để container
    for (const [a0, a1, b0, b1] of [
      [-23, -14, 4.8, 4.9],
      [-23, -14, 14.6, 14.7],
      [-23, -23.1, 4.8, 14.7],
    ])
      bins.add(paintM, boxUV(Math.max(0.1, a1 - a0), 0.01, Math.max(0.1, b1 - b0), 1), (a0 + a1) / 2, Y + 0.025, (b0 + b1) / 2);
    // mép kè: chặn rơi xuống nước (trừ lối ra cầu tàu / cầu gỗ)
    const gaps = [
      [P.b - P.hw, P.b + P.hw],
      [J.b - J.hw, J.b + J.hw],
    ].sort((p, q) => p[0] - q[0]);
    let b = -29;
    for (const [g0, g1] of gaps) {
      segL(YD.a1 - 0.2, b, YD.a1 - 0.2, g0, 0.15);
      b = g1;
    }
    segL(YD.a1 - 0.2, b, YD.a1 - 0.2, YD.b1 + 0.5, 0.15);
  }

  /* ---- cầu tàu bê tông ---- */
  {
    const la = P.a1 - P.a0,
      ca = (P.a0 + P.a1) / 2;
    bins.add(floorM, boxUV(la, 0.44, P.hw * 2, 3.2, 0.1, 0.4), ca, Y - 0.2, P.b);
    // dầm biên + dầm mũ cọc + cọc
    for (const sd of [-1, 1]) bins.add(wallM, boxUV(la, 0.6, 0.5, 2), ca, Y - 0.72, P.b + sd * (P.hw - 0.3));
    for (let a = P.a0 + 2.5; a < P.a1; a += 5) {
      bins.add(wallM, boxUV(0.8, 0.6, P.hw * 2 - 0.2, 2), a, Y - 0.72, P.b);
      for (const o of [-3.2, 0, 3.2]) bins.add(wallM, new THREE.CylinderGeometry(0.32, 0.34, 6.6, 14), a, Y - 1.02 - 3.3, P.b + o);
    }
    bins.add(wallM, boxUV(0.6, 0.6, P.hw * 2, 2), P.a1 - 0.3, Y - 0.72, P.b);
    // cọc gỗ chắn va + đà gỗ dọc hai mạn và đầu cầu
    for (const sd of [-1, 1]) {
      const bb = P.b + sd * (P.hw + 0.17);
      for (let a = P.a0 + 1.5; a < P.a1; a += 3) bins.add(timberM, boxUV(0.3, 4.4, 0.3, 1.6, K.r(0, 1)), a, Y - 0.05 - 2.2, bb, 0, 0, K.r(-0.01, 0.01));
      for (const y of [Y - 0.35, 0.45]) bins.add(timberM, boxUV(la, 0.24, 0.22, 1.6, K.r(0, 1)), ca, y, bb + sd * 0.25);
    }
    for (let b = P.b - P.hw + 0.6; b < P.b + P.hw; b += 2.3) bins.add(timberM, boxUV(0.3, 4.4, 0.3, 1.6, K.r(0, 1)), P.a1 + 0.17, Y - 0.05 - 2.2, b);
    bins.add(timberM, boxUV(0.22, 0.24, P.hw * 2 + 0.8, 1.6), P.a1 + 0.42, Y - 0.35, P.b);
    // gờ chắn bánh xe hai mép (bê tông sơn vàng/đen)
    for (const sd of [-1, 1]) {
      bins.add(capM, boxUV(la, 0.16, 0.3, 1.6), ca, Y + 0.08, P.b + sd * (P.hw - 0.15));
      for (let a = P.a0 + 0.3; a < P.a1 - 0.6; a += 1.2) bins.add(yellowM, boxUV(0.6, 0.012, 0.31, 1), a + 0.3, Y + 0.166, P.b + sd * (P.hw - 0.15));
    }
    // vạch sơn giữa cầu
    for (let a = P.a0 + 2; a < P.a1 - 2; a += 3) bins.add(paintM, boxUV(1.6, 0.01, 0.12, 1), a + 0.8, Y + 0.025, P.b);
    deckL(P.a0 - 0.2, P.a1, P.b, P.hw - 0.05, Y + 0.0, 'stone');
    for (const sd of [-1, 1]) segL(P.a0, P.b + sd * (P.hw - 0.12), P.a1 - 0.1, P.b + sd * (P.hw - 0.12), 0.15);
    segL(P.a1 - 0.12, P.b - P.hw, P.a1 - 0.12, P.b + P.hw, 0.15);
  }

  /* ---- cầu gỗ nhỏ cho tàu cá: dốc 4 m đầu, sàn ván rời, cọc gỗ tròn ---- */
  const jy = (a) => (a < J.a0 + 4 ? lerp(Y, J.y, Math.max(0, (a - J.a0) / 4)) : J.y);
  {
    for (let a = J.a0 + 4.05; a < J.a1 - 0.1; a += 0.24) bins.add(deckWoodM, boxUV(0.21, 0.06, J.hw * 2, 1.4, K.r(0, 1), K.r(0, 1)), a + 0.11, J.y - 0.03, J.b);
    // dầm dọc + cọc gỗ tròn + giằng
    for (const sd of [-1, 0, 1]) {
      const b = J.b + sd * (J.hw - 0.2);
      const L0 = 4.1,
        L1 = J.a1 - J.a0 - 4;
      bins.add(timberM, boxUV(L1, 0.22, 0.16, 1.6, K.r(0, 1)), J.a0 + 4 + L1 / 2, J.y - 0.17, b);
      bins.add(timberM, boxUV(L0, 0.22, 0.16, 1.6, K.r(0, 1)), J.a0 + 2, (Y + J.y) / 2 - 0.17, b, 0, 0, Math.atan2(Y - J.y, 4) * -1);
    }
    for (let a = J.a0 + 3; a <= J.a1; a += 3)
      for (const sd of [-1, 1]) {
        const top = jy(a) + (sd > 0 ? 0.9 : 0.12),
          bot = -4.6;
        bins.add(timberM, new THREE.CylinderGeometry(0.15, 0.17, top - bot, 10), Math.min(a, J.a1 - 0.15), (top + bot) / 2, J.b + sd * (J.hw + 0.05));
      }
    // gờ gỗ mép cầu
    for (const sd of [-1, 1]) bins.add(timberM, boxUV(J.a1 - J.a0 - 4, 0.12, 0.14, 1.6), J.a0 + 4 + (J.a1 - J.a0 - 4) / 2, J.y + 0.06, J.b + sd * (J.hw - 0.07));
    deckL(J.a0 - 0.3, J.a1, J.b, J.hw - 0.08, J.y, 'wood', (t) => jy((J.a0 - 0.3 + J.a1) / 2 + t));
    for (const sd of [-1, 1]) segL(J.a0, J.b + sd * (J.hw - 0.05), J.a1 - 0.05, J.b + sd * (J.hw - 0.05), 0.12);
    segL(J.a1 - 0.05, J.b - J.hw, J.a1 - 0.05, J.b + J.hw, 0.12);
  }
  // ván dốc đầu cầu gỗ: thay bằng một tấm nghiêng liền (ván đã đặt ở cao độ trung bình, thêm mặt nghiêng phủ cho kín)
  {
    const g = boxUV(4.05, 0.06, J.hw * 2, 1.4);
    bins.add(deckWoodM, g, J.a0 + 2, (Y + J.y) / 2 - 0.02, J.b, 0, 0, -Math.atan2(Y - J.y, 4));
  }

  /* ---- cột neo gang ---- */
  const bol = bollardGeo();
  const bollards = [];
  for (let a = P.a0 + 4; a < P.a1; a += 9) for (const sd of [-1, 1]) bollards.push([a, P.b + sd * (P.hw - 0.55), Y + 0.02]);
  bollards.push([P.a1 - 0.7, P.b - 2.4, Y + 0.02], [P.a1 - 0.7, P.b + 2.4, Y + 0.02]);
  for (let b = YD.b0 + 6; b < YD.b1; b += 8) if (Math.abs(b - P.b) > P.hw + 1 && Math.abs(b - J.b) > J.hw + 1) bollards.push([YD.a1 - 0.75, b, Y + 0.02]);
  for (const a of [J.a0 + 7, J.a0 + 15, J.a1 - 1]) bollards.push([a, J.b - J.hw + 0.3, J.y, 0.6]);
  for (const [a, b, y, s = 1] of bollards) {
    bins.add(ironM, bol.clone(), a, y, b, K.r(0, 6), 0, 0, s, s, s);
    const [x, z] = toW(a, b);
    circles.push({ x, z, r: 0.3 * s, y });
  }

  /* ---- cột gỗ treo phao cứu sinh ---- */
  for (const [a, b] of [
    [P.a1 - 2.5, P.b],
    [YD.a1 - 0.6, P.b - P.hw - 2.2],
  ]) {
    bins.add(timberM, boxUV(0.12, 1.55, 0.12, 1.6), a + 0.14, Y + 0.78, b);
    const [x, z] = toW(a, b);
    circles.push({ x, z, r: 0.45, y: Y });
  }

  /* ---- cuộn dây thừng, pallet ---- */
  for (const [a, b, y] of [
    [P.a0 + 13.2, P.b + P.hw - 1.3, Y + 0.02],
    [P.a0 + 31, P.b - P.hw + 1.3, Y + 0.02],
    [J.a0 + 8.5, J.b + 0.3, J.y],
    [-3.2, -15.6, Y + 0.02],
  ])
    bins.add(ropeM, coilGeo(K), a, y, b, K.r(0, 6));
  {
    const pg = palletGeo(K);
    for (const [a, b, n, r] of [
      [-14.2, -6.5, 8, 0.05],
      [-14.2, -5.2, 6, 0.02],
      [-12.8, -6.4, 3, 0.3],
      [-6, 8, 4, 1.57],
      [-9.8, 4.6, 1, 0.1],
    ]) {
      for (let k = 0; k < n; k++) bins.add(palletM, pg.clone(), a + K.r(-0.03, 0.03), Y + 0.02 + k * 0.145, b + K.r(-0.03, 0.03), r + K.r(-0.04, 0.04));
      const [x, z] = toW(a, b);
      circles.push({ x, z, r: 0.75, y: Y });
    }
    // thùng gỗ trên pallet
    spot2(-9.8, 4.6, Y + 0.02 + 0.145, 0.1);
  }
  function spot2(a, b, y, r) {
    const [x, z] = toW(a, b);
    DRESS_SPOTS.push({ id: 'wooden_crate_02', x, y, z, rot: TH + r, s: 1 });
  }

  /* ---- container 20ft ---- */
  {
    const cm = matte(pbrMat('container_side', ts), { sat: 0, k: 1.5, rough: 0.7, env: 0.4 });
    const frameM = matte(pbrMat('metal032', 512), { sat: 0.1, k: 0.35, rough: 0.6, env: 0.4 });
    const CL = 6.06,
      CW = 2.44,
      CH = 2.59;
    const body = boxUV(CL - 0.06, CH - 0.1, CW - 0.06, 2.6);
    const inst = new THREE.InstancedMesh(body, cm, CONTAINERS.length);
    CONTAINERS.forEach((C, i) => {
      const y0 = Y + 0.02 + C.lv * CH,
        ry = C.r ? Math.PI / 2 : 0;
      _q.setFromEuler(_e.set(0, ry, 0));
      inst.setMatrixAt(i, _m.compose(_v.set(C.a, y0 + CH / 2, C.b), _q, _s.set(1, 1, 1)));
      inst.setColorAt(i, new THREE.Color(...C.col));
      // khung: dầm dọc trên/dưới, cột góc; tay khoá cửa ở đầu +X
      const add = (g, x, y, z) => bins.add(frameM, g, ...rot(C, x, y, z, ry));
      for (const y of [0.08, CH - 0.08]) for (const z of [-CW / 2 + 0.06, CW / 2 - 0.06]) add(boxUV(CL - 0.3, 0.16, 0.14, 1), 0, y0 + y, z);
      for (const x of [-CL / 2 + 0.08, CL / 2 - 0.08]) for (const z of [-CW / 2 + 0.08, CW / 2 - 0.08]) add(boxUV(0.16, CH, 0.16, 1), x, y0 + CH / 2, z);
      for (const z of [-0.85, -0.35, 0.35, 0.85]) add(new THREE.CylinderGeometry(0.025, 0.025, CH - 0.3, 6), CL / 2 + 0.02, y0 + CH / 2, z);
      const ca = C.a,
        cb = C.b,
        ha = C.r ? CW / 2 : CL / 2,
        hb = C.r ? CL / 2 : CW / 2;
      if (!C.lv) {
        segL(ca - ha, cb - hb, ca + ha, cb - hb, 0.05);
        segL(ca + ha, cb - hb, ca + ha, cb + hb, 0.05);
        segL(ca + ha, cb + hb, ca - ha, cb + hb, 0.05);
        segL(ca - ha, cb + hb, ca - ha, cb - hb, 0.05);
      }
    });
    function rot(C, x, y, z, ry) {
      const c = Math.cos(ry),
        s = Math.sin(ry);
      return [C.a + x * c + z * s, y, C.b - x * s + z * c, ry];
    }
    inst.castShadow = inst.receiveShadow = true;
    G.add(inst);
  }

  /* ---- kè chắn sóng: thân đá (lưới theo hàm bwH), khối đá phủ, tường mũ + tường chắn sóng ---- */
  {
    // thân đá: lưới đều trong hệ cục bộ, chỉ giữ ô gần tim đê
    const S = 0.7,
      pos = [],
      idx = [],
      vid = new Map();
    for (const B of BW) {
      let a0 = 1e9,
        a1 = -1e9,
        b0 = 1e9,
        b1 = -1e9;
      for (const p of B.P) {
        a0 = Math.min(a0, p.a);
        a1 = Math.max(a1, p.a);
        b0 = Math.min(b0, p.b);
        b1 = Math.max(b1, p.b);
      }
      const near = (a, b) => {
        let best = null;
        for (const Q of BW) {
          const q = nearOf(Q, a, b);
          if (!best || q.h > best.h) best = q;
        }
        return best;
      };
      const vert = (i, j) => {
        const k = i + ',' + j;
        if (vid.has(k)) return vid.get(k);
        const a = i * S,
          b = j * S,
          q = near(a, b),
          y = Math.max(-5.4, q.h) + 0.06;
        pos.push(a, y, b);
        vid.set(k, pos.length / 3 - 1);
        return pos.length / 3 - 1;
      };
      for (let i = Math.floor((a0 - 14) / S); i <= Math.ceil((a1 + 14) / S); i++)
        for (let j = Math.floor((b0 - 14) / S); j <= Math.ceil((b1 + 14) / S); j++) {
          const q = nearOf(B, (i + 0.5) * S, (j + 0.5) * S);
          if (q.d > 12.5 || q.d < BWC.capHW - 0.6 || inYard((i + 0.5) * S, (j + 0.5) * S, -0.3)) continue;
          const v00 = vert(i, j),
            v10 = vert(i + 1, j),
            v01 = vert(i, j + 1),
            v11 = vert(i + 1, j + 1);
          idx.push(v00, v01, v10, v10, v01, v11);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const core = new THREE.Mesh(g, rockM);
    core.receiveShadow = true;
    core.castShadow = true;
    G.add(core);

    // khối đá phủ mái (đá hộc góc cạnh): vài dạng icosa méo, rải theo hàng dọc hai mái + quanh đầu đê
    const KR = rngKit(mulberry32(4242));
    const shapes = [0, 1, 2, 3].map((n) => {
      const ge = new THREE.IcosahedronGeometry(0.5, 1),
        p = ge.attributes.position;
      const pl = Array.from({ length: 5 }, () => new THREE.Vector3(KR.r(-1, 1), KR.r(-1, 1), KR.r(-1, 1)).normalize());
      for (let i = 0; i < p.count; i++) {
        _v.fromBufferAttribute(p, i);
        // vạt phẳng vài mặt (đá chẻ)
        for (const n of pl) {
          const d = _v.dot(n);
          if (d > 0.34) _v.addScaledVector(n, -(d - 0.34) * 0.9);
        }
        _v.multiplyScalar(1 + KR.r(-0.06, 0.06));
        p.setXYZ(i, _v.x, _v.y, _v.z);
      }
      ge.computeVertexNormals();
      return { ge, list: [] };
    });
    for (const B of BW) {
      const end = B.P[B.P.length - 1],
        pre = B.P[B.P.length - 2],
        ea = end.a - pre.a,
        eb = end.b - pre.b,
        el = Math.hypot(ea, eb);
      const put = (a, b, d, s, big) => {
        if (inYard(a, b, 0.5)) return;
        const h = bwH(d, s);
        if (h < -1.3) return;
        const sz = big ? KR.r(1.5, 2.4) : KR.r(1.0, 1.6);
        shapes[KR.i(0, 3)].list.push({ a, b, y: h - sz * 0.22, sz, r: [KR.r(0, 6.3), KR.r(-0.5, 0.5), KR.r(-0.5, 0.5)], f: [KR.r(0.8, 1.2), KR.r(0.6, 0.85), KR.r(0.75, 1.1)] });
      };
      for (let s = 1; s < B.len; s += 1.9) {
        // điểm và tiếp tuyến trên tim đê
        let i = 1;
        while (i < B.P.length - 1 && B.P[i].s < s) i++;
        const p = B.P[i - 1],
          q = B.P[i],
          t = (s - p.s) / (q.s - p.s),
          ca = lerp(p.a, q.a, t),
          cb = lerp(p.b, q.b, t),
          ta = (q.a - p.a) / (q.s - p.s),
          tb = (q.b - p.b) / (q.s - p.s);
        for (const sd of [-1, 1]) {
          const sea = sd == B.sea;
          for (let d = BWC.topHW + 0.4; d < 10.5; d += sea ? 1.75 : 1.45) {
            const dd = d + KR.r(-0.3, 0.3),
              ss = s + KR.r(-0.5, 0.5);
            put(ca + -tb * sd * dd + ta * (ss - s), cb + ta * sd * dd + tb * (ss - s), dd, ss, sea);
          }
        }
      }
      // đầu đê: vòng đá quanh mũi
      for (let ang = -Math.PI / 2; ang <= Math.PI / 2; ang += 0.32)
        for (let d = BWC.topHW + 0.4; d < 10.5; d += 1.7) {
          const ca = Math.cos(ang),
            sa = Math.sin(ang),
            da = (ea / el) * ca - (eb / el) * sa,
            db = (eb / el) * ca + (ea / el) * sa;
          put(end.a + da * d, end.b + db * d, d, B.len, true);
        }
    }
    for (const S2 of shapes) {
      const m = new THREE.InstancedMesh(S2.ge, armourM, S2.list.length);
      S2.list.forEach((o, i) => {
        _q.setFromEuler(_e.set(o.r[1], o.r[0], o.r[2], 'YXZ'));
        m.setMatrixAt(i, _m.compose(_v.set(o.a, o.y, o.b), _q, _s.set(o.sz * o.f[0], o.sz * o.f[1], o.sz * o.f[2])));
      });
      m.castShadow = m.receiveShadow = true;
      m.computeBoundingSphere();
      G.add(m);
    }

    // tường mũ bê tông + tường chắn sóng phía biển, theo từng đoạn 1.5 m
    for (const B of BW) {
      const step = 1.5;
      for (let s = 0; s < B.len - 0.01; s += step) {
        const s1 = Math.min(B.len, s + step),
          A0 = ptAt(B, s),
          A1 = ptAt(B, s1),
          la = Math.hypot(A1.a - A0.a, A1.b - A0.b),
          ry = -Math.atan2(A1.b - A0.b, A1.a - A0.a),
          y0 = crestY(s),
          y1 = crestY(s1),
          pitch = Math.atan2(y1 - y0, la),
          ma = (A0.a + A1.a) / 2,
          mb = (A0.b + A1.b) / 2,
          ym = (y0 + y1) / 2,
          na = -(A1.b - A0.b) / la,
          nb = (A1.a - A0.a) / la;
        bins.add(capM, boxUV(la + 0.12, 1.0, BWC.capHW * 2, 2.4, s * 0.37), ma, ym + 0.1 - 0.5, mb, ry, 0, pitch);
        // tường chắn sóng (cao 1.1 m) bên phía biển, bắt đầu sau đoạn dốc
        if (s1 > BWC.ramp - 1) {
          const o = B.sea * (BWC.capHW - 0.35);
          bins.add(wallM, boxUV(la + 0.1, 1.2, 0.7, 2.2, s * 0.41), ma + na * o, ym + 0.1 + 0.55, mb + nb * o, ry, 0, pitch);
        }
        // va chạm: tường phía biển + gờ phía trong (không bước xuống mái đá)
        if (s1 > 2.5 && ma > YD.a1 - 1) {
          for (const sd of [-1, 1]) {
            const o = sd * (BWC.capHW - (sd == B.sea ? 0.6 : 0.05));
            segL(A0.a + na * o, A0.b + nb * o, A1.a + na * o, A1.b + nb * o, 0.12);
          }
        }
      }
      // gờ bậc + chặn đầu đê
      const E = ptAt(B, B.len),
        E0 = ptAt(B, B.len - 1),
        ta = E.a - E0.a,
        tb = E.b - E0.b;
      segL(E.a - tb * BWC.capHW, E.b + ta * BWC.capHW, E.a + tb * BWC.capHW, E.b - ta * BWC.capHW, 0.3);
    }
  }

  /* ---- đèn hiệu đầu đê (trụ thép sơn đỏ / xanh trên bệ bê tông, đèn chớp) ---- */
  const beacons = [];
  {
    const redM = matte(pbrMat('painted_metal004', 512), { sat: 1, k: 1.0, rough: 0.55, env: 0.45 });
    const greenM = matte(pbrMat('painted_metal004', 512), { sat: 0, k: 1.0, rough: 0.55, env: 0.45, tint: [0.25, 0.85, 0.38] });
    const whiteM = matte(pbrMat('metal016', 512), { sat: 0.2, k: 1.1, rough: 0.6, env: 0.4 });
    for (const B of BW) {
      const E = B.P[B.P.length - 1],
        y = crestY(B.len) + 0.1,
        pm = B.light == 'red' ? redM : greenM,
        ea = E.a - B.P[B.P.length - 2].a,
        eb = E.b - B.P[B.P.length - 2].b,
        el = Math.hypot(ea, eb),
        ca = E.a - (ea / el) * 1.2,
        cb = E.b - (eb / el) * 1.2;
      bins.add(wallM, new THREE.CylinderGeometry(1.25, 1.4, 1.0, 20), ca, y + 0.5, cb);
      bins.add(pm, new THREE.CylinderGeometry(0.42, 0.5, 4.2, 16), ca, y + 1.0 + 2.1, cb);
      bins.add(whiteM, new THREE.CylinderGeometry(0.7, 0.7, 0.08, 20), ca, y + 5.24, cb); // sàn công tác
      bins.add(whiteM, new THREE.TorusGeometry(0.68, 0.025, 6, 24).rotateX(Math.PI / 2), ca, y + 5.95, cb); // lan can
      for (let k = 0; k < 6; k++) bins.add(whiteM, new THREE.CylinderGeometry(0.02, 0.02, 0.7, 5), ca + Math.cos(k) * 0.68, y + 5.6, cb + Math.sin(k) * 0.68);
      bins.add(pm, new THREE.CylinderGeometry(0.2, 0.24, 0.35, 12), ca, y + 5.46, cb);
      bins.add(whiteM, new THREE.ConeGeometry(0.26, 0.22, 12), ca, y + 6.25, cb);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 14), new THREE.MeshStandardMaterial({ color: B.light == 'red' ? 0x7a1510 : 0x135a22, roughness: 0.15, metalness: 0, emissive: B.light == 'red' ? 0xff2a12 : 0x1aff5a, emissiveIntensity: 0, transparent: true, opacity: 0.92 }));
      lens.position.set(ca, y + 5.84, cb);
      G.add(lens);
      const [wx, wz] = toW(ca, cb);
      circles.push({ x: wx, z: wz, r: 1.35, y });
      beacons.push({ lens, color: B.light == 'red' ? new THREE.Color(1, 0.16, 0.08) : new THREE.Color(0.12, 1, 0.35), period: B.light == 'red' ? 4 : 3, wx, wz, wy: y + 5.84 });
    }
  }

  /* ---- tàu cá gỗ neo cạnh cầu gỗ ---- */
  const boat = new THREE.Group();
  let moor = null,
    moorAt = null,
    moorSea = 0;
  {
    const H = boatHull();
    const hullM = hullPaint(matte(pbrMat('weathered_planks', ts), { sat: 0.25, k: 1, rough: 0.8, env: 0.35 }));
    hullM.side = THREE.DoubleSide;
    const hull = new THREE.Mesh(H.g, hullM);
    hull.castShadow = hull.receiveShadow = true;
    boat.add(hull);
    const bb = Bins();
    // boong ván
    const deckY = 0.72,
      outline = [];
    for (let i = 0; i <= 30; i++) {
      const t = i / 30;
      outline.push(new THREE.Vector2(-H.L / 2 + 0.05 + t * (H.L - 0.4), H.w(t) * 0.93));
    }
    for (let i = 30; i >= 0; i--) {
      const t = i / 30;
      outline.push(new THREE.Vector2(-H.L / 2 + 0.05 + t * (H.L - 0.4), -H.w(t) * 0.93));
    }
    const dg = new THREE.ShapeGeometry(new THREE.Shape(outline));
    dg.rotateX(-Math.PI / 2);
    {
      const uv = dg.attributes.uv,
        p = dg.attributes.position;
      for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 1.4, p.getZ(i) / 1.4);
    }
    bb.add(deckWoodM, dg, 0, deckY, 0);
    // cabin lái
    const cabM = matte(pbrMat('weathered_plank_siding', 512), { sat: 0, k: 2.5, rough: 0.8, env: 0.35, tint: [1, 1, 0.97] });
    const roofM = matte(pbrMat('painted_metal004', 512), { sat: 0.55, k: 0.55, rough: 0.7, env: 0.3 });
    const glassM = new THREE.MeshStandardMaterial({ color: 0x1b252b, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.2 });
    const cx = -1.7,
      cw = 2.3,
      cl = 2.4,
      ch = 1.95;
    bb.add(cabM, boxUV(cl, ch, cw, 1.4), cx, deckY + ch / 2, 0);
    bb.add(roofM, boxUV(cl + 0.4, 0.1, cw + 0.3, 2), cx + 0.1, deckY + ch + 0.05, 0);
    for (const z of [-0.72, 0, 0.72]) bb.add(glassM, boxUV(0.03, 0.62, 0.6, 1), cx + cl / 2 + 0.01, deckY + ch - 0.55, z);
    for (const sd of [-1, 1]) for (const x of [-0.5, 0.45]) bb.add(glassM, boxUV(0.7, 0.55, 0.03, 1), cx + x, deckY + ch - 0.55, sd * (cw / 2 + 0.01));
    bb.add(glassM, boxUV(0.03, 1.5, 0.7, 1), cx - cl / 2 - 0.01, deckY + 0.85, 0.4); // cửa sau
    const steelM = matte(pbrMat('metal032', 512), { sat: 0.2, k: 0.8, rough: 0.5, env: 0.5 });
    // ống khói, cột buồm, cần, đèn hành trình
    bb.add(steelM, new THREE.CylinderGeometry(0.09, 0.09, 1.0, 10), cx - 0.8, deckY + ch + 0.55, 0.7);
    bb.add(steelM, new THREE.CylinderGeometry(0.07, 0.09, 5.2, 10), 1.3, deckY + 2.6, 0);
    bb.add(steelM, new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8), 1.3, deckY + 4.1, 0, 0, Math.PI / 2);
    bb.add(steelM, new THREE.CylinderGeometry(0.05, 0.06, 3.6, 8), 2.6, deckY + 1.6, 0, 0, 0, -0.78);
    bb.add(steelM, new THREE.CylinderGeometry(0.03, 0.03, 1.2, 6), cx + 0.3, deckY + ch + 0.65, -0.3);
    bb.add(roofM, boxUV(0.5, 0.18, 0.5, 1), cx, deckY + ch + 0.2, -0.3); // ăng ten radar
    // mạn gỗ (nẹp mép boong), cọc buộc dây
    const railPts = (sd) => {
      const a = [];
      for (let i = 0; i <= 24; i++) {
        const t = i / 24;
        a.push(new THREE.Vector3(-H.L / 2 + t * H.L, H.sheer(t) + 0.04, sd * H.w(t)));
      }
      return a;
    };
    for (const sd of [-1, 1]) bb.add(timberM, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts(sd)), 48, 0.07, 6, false));
    for (const [x, z] of [
      [4.3, 0.35],
      [4.3, -0.35],
      [-5.0, 1.2],
      [-5.0, -1.2],
    ])
      bb.add(steelM, new THREE.CylinderGeometry(0.07, 0.08, 0.4, 8), x, deckY + 0.2 + (x > 0 ? 0.45 : 0), z);
    // lưới cá + phao cam ở đuôi, thùng cá
    const net = new THREE.SphereGeometry(0.75, 14, 10),
      np = net.attributes.position;
    for (let i = 0; i < np.count; i++) np.setXYZ(i, np.getX(i) * 1.3, Math.max(0, np.getY(i)) * 0.55, np.getZ(i) * (1 + 0.15 * Math.sin(np.getX(i) * 4)));
    net.computeVertexNormals();
    const netM = matte(pbrMat('rope001', 512, 3), { sat: 0, k: 0.6, rough: 0.95, env: 0.2, tint: [0.35, 0.6, 0.45] });
    bb.add(netM, net, -3.9, deckY, 0.2);
    const floatM = new THREE.MeshStandardMaterial({ color: 0xe0601a, roughness: 0.55 });
    for (let k = 0; k < 7; k++) bb.add(floatM, new THREE.SphereGeometry(0.11, 10, 8), -4.4 + k * 0.17, deckY + 0.42 + Math.sin(k) * 0.06, -0.5 + (k % 3) * 0.25);
    // đệm chắn va treo mạn phải (phía cầu gỗ)
    for (const x of [-3, 0, 3]) bb.add(floatM, new THREE.CylinderGeometry(0.14, 0.14, 0.6, 10), x, 0.45, H.w((x + 5.5) / 11) + 0.12);
    bb.build(boat);
    boat.position.set(J.a0 + 12, 0, J.b - J.hw - 0.35 - H.B / 2);
    G.add(boat);
    moving(boat);
    // dây neo mũi / đuôi tới cột neo cầu gỗ: dựng lại khi mực triều đổi (tàu nổi theo triều, dây chùng / căng)
    const bx = boat.position.x,
      bz = boat.position.z;
    const rope = (p0, p1, sag) => {
      const pts = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        pts.push(new THREE.Vector3(lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t) - Math.sin(t * Math.PI) * sag, lerp(p0[2], p1[2], t)));
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.025, 5, false).toNonIndexed();
    };
    moor = new THREE.Mesh(new THREE.BufferGeometry(), ropeM);
    moor.castShadow = true;
    G.add(moor);
    moorAt = (sea) => {
      const y = sea,
        sag = (d) => Math.max(0.05, d);
      moor.geometry.dispose();
      moor.geometry = mergeGeometries([
        rope([bx + 4.3, y + deckY + 0.6, bz + 0.35], [J.a0 + 15, J.y + 0.35, J.b - J.hw + 0.3], sag(0.5 + y * 0.35)),
        rope([bx - 5.0, y + deckY + 0.35, bz + 1.2], [J.a0 + 7, J.y + 0.35, J.b - J.hw + 0.3], sag(0.45 + y * 0.35)),
      ]);
    };
    moorAt(0);
  }

  /* ---- đường nhựa lên vòng đường mòn: mặt nhựa + vạch sơn mép / tim đường ---- */
  {
    const pts = ROAD.pts.filter((p) => toL(p.x, p.z)[0] < YD.a0 + 0.2);
    const ribbon = (o0, o1, lift, dash = 0) => {
      const pos = [],
        uv = [],
        idx = [],
        C = Math.max(2, Math.round((o1 - o0) / 0.8) + 1);
      let n = 0,
        prevOn = false;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i],
          on = !dash || Math.floor(p.s / dash) % 2 == 0;
        for (let c = 0; c < C; c++) {
          const o = lerp(o0, o1, c / (C - 1)),
            x = p.x - p.tz * o,
            z = p.z + p.tx * o;
          pos.push(x, meshH(x, z) + lift, z);
          uv.push(o / 4, p.s / 4);
        }
        if (i && on && prevOn)
          for (let c = 0; c < C - 1; c++) {
            const a = (i - 1) * C + c,
              b = a + C;
            idx.push(a, a + 1, b, a + 1, b + 1, b);
          }
        prevOn = on;
        n++;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    const road = new THREE.Mesh(ribbon(-ROAD.HW, ROAD.HW, 0.05), asphaltM);
    road.receiveShadow = true;
    root.add(road);
    const lines = mergeGeometries([ribbon(-ROAD.HW + 0.25, -ROAD.HW + 0.37, 0.07).toNonIndexed(), ribbon(ROAD.HW - 0.37, ROAD.HW - 0.25, 0.07).toNonIndexed(), ribbon(-0.06, 0.06, 0.07, 3).toNonIndexed()]);
    const lm = new THREE.Mesh(lines, paintM);
    lm.receiveShadow = true;
    root.add(lm);
  }

  bins.build(G);
  // chân tường kè, cọc, trụ: ẩm tối, rêu tảo + hà ở mép nước; dải sỏi cỏ dại quanh chân bãi
  addGrime(G, { k: 1.2 });
  {
    const [x, z] = toW((YD.a0 + YD.a1) / 2, (YD.b0 + YD.b1) / 2);
    skirtRect('harbor-yard', x, z, (YD.a1 - YD.a0) / 2 + 0.1, (YD.b1 - YD.b0) / 2 + 0.1, TH);
  }

  /* ---- ban đêm: bóng đèn sáng + quầng sáng trên mặt bê tông (không thêm nguồn sáng thật) ---- */
  const glowM = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 10, 8), glowM, LAMPS.length);
  const poolU = { k: { value: 0 } };
  const poolM = new THREE.ShaderMaterial({
    uniforms: poolU,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
    vertexShader: 'varying vec2 vU;void main(){vU=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float k;varying vec2 vU;void main(){float d=length(vU);float a=pow(max(0.,1.-d),2.2)*k*.75;gl_FragColor=vec4(vec3(1.,.7,.4)*a,1.);}',
  });
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), poolM, LAMPS.length);
  LAMPS.forEach(([a, b], i) => {
    glow.setMatrixAt(i, _m.makeTranslation(a, Y + 0.02 + 3.3, b));
    const y = a > J.a0 && Math.abs(b - J.b) < J.hw + 1 ? J.y : Y;
    pool.setMatrixAt(i, _m.makeTranslation(a, y + 0.19, b));
  });
  glow.frustumCulled = pool.frustumCulled = false;
  pool.renderOrder = 2;
  G.add(glow, pool);
  // ánh đèn hiệu đầu đê: quầng màu (sprite cộng sáng)
  const haloTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d'),
      gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.25, 'rgba(255,255,255,.45)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  for (const bc of beacons) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: bc.color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    sp.scale.set(3.2, 3.2, 1);
    sp.position.set(bc.wx, bc.wy, bc.wz);
    root.add(sp);
    bc.sprite = sp;
  }

  let night = 0;
  return {
    group: root,
    colliders: { segs, circles, decks },
    setNight(k) {
      night = k;
      glowM.color.setRGB(1, 0.74, 0.45).multiplyScalar(0.15 + k * 12);
      poolU.k.value = k;
      pool.visible = k > 0.01;
    },
    /** t: giây (đồng hồ gió) — tàu dập dềnh nhẹ trong cảng lặng, đèn hiệu chớp */
    update(t) {
      if (Math.abs(SEA.value - moorSea) > 0.03) moorAt((moorSea = SEA.value));
      boat.position.y = SEA.value + 0.05 * Math.sin(t * 0.9) + 0.025 * Math.sin(t * 2.1 + 1.3);
      boat.rotation.x = 0.022 * Math.sin(t * 0.75 + 0.4);
      boat.rotation.z = 0.01 * Math.sin(t * 1.05 + 2.0);
      boat.rotation.y = 0.012 * Math.sin(t * 0.21);
      for (const bc of beacons) {
        // chớp 0.8 s mỗi chu kỳ (đỏ 4 s, xanh 3 s); ban ngày vẫn chớp nhưng mờ
        const ph = (t % bc.period) / bc.period,
          on = ph < 0.8 / bc.period ? 1 : 0,
          k = on * (0.25 + 0.75 * night);
        bc.lens.material.emissiveIntensity = k * (2 + 10 * night);
        bc.sprite.material.opacity = k * night;
      }
    },
  };

  /* điểm trên tim đê tại chiều dài s */
  function ptAt(B, s) {
    let i = 1;
    while (i < B.P.length - 1 && B.P[i].s < s) i++;
    const p = B.P[i - 1],
      q = B.P[i],
      t = Math.min(1, Math.max(0, (s - p.s) / (q.s - p.s)));
    return { a: lerp(p.a, q.a, t), b: lerp(p.b, q.b, t) };
  }
  /* độ cao kè tại (a,b) theo một cánh đê (h) + khoảng cách d */
  function nearOf(B, a, b) {
    let best = null;
    for (let i = 1; i < B.P.length; i++) {
      const p = B.P[i - 1],
        q = B.P[i],
        ta = q.a - p.a,
        tb = q.b - p.b,
        L = Math.hypot(ta, tb),
        t = Math.max(0, Math.min(1, ((a - p.a) * ta + (b - p.b) * tb) / (L * L))),
        d = Math.hypot(a - p.a - ta * t, b - p.b - tb * t);
      if (!best || d < best.d) best = { d, s: p.s + L * t };
    }
    best.h = bwH(best.d, best.s);
    return best;
  }
}
