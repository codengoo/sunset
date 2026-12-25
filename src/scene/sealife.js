/* Sinh vật dưới nước (dựng bằng code — không có model cá / rùa / sứa CC0 rigged phù hợp):
 *  - đàn cá nhỏ nhiều loài (boids: bám đàn + giữ vị trí trong đàn + đi theo đích của đàn), cá lẻ to (cá mó, cá mú,
 *    đàn cá nhồng), cá hề quanh hải quỳ — tất cả trong 1 InstancedMesh, vây đuôi quẫy trong shader theo tốc độ
 *  - cá tránh người lặn (cá thể né + cả đàn đổi đích ra xa)
 *  - rùa biển bơi chậm (mai có vảy, chân chèo vỗ), sứa trong suốt phát sáng nhẹ (sáng rõ ban đêm)
 *  Chỉ cập nhật khi máy quay ở dưới nước / gần điểm lặn. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { DIVE_SITES, floorAt, seaLevel } from './divesite.js';
import { SEA_LOW, turtleBrain } from './seaswim.js';
import { mulberry32, rngKit } from './rng.js';
import { WIND } from './util.js';

/* ---------------- atlas hoa văn cá (canvas): mỗi loài 1 hàng, u: đuôi -> đầu, v: lưng -> bụng ---------------- */
const SPECIES = [
  'blueTang',
  'yellowTang',
  'sergeant',
  'clown',
  'anthias',
  'chromis',
  'butterfly',
  'parrot',
  'grouper',
  'barracuda',
  'snapper',
  'humbug',
];
const NS = SPECIES.length,
  RW = 256,
  RH = 64;
function fishAtlas() {
  const c = document.createElement('canvas');
  c.width = RW;
  c.height = RH * NS;
  const g = c.getContext('2d'),
    K = rngKit(mulberry32(5));
  const row = (i, fn) => {
    g.save();
    g.translate(0, i * RH);
    g.beginPath();
    g.rect(0, 0, RW, RH);
    g.clip();
    fn();
    g.restore();
  };
  const grad = (top, mid, bot) => {
    const l = g.createLinearGradient(0, 0, 0, RH);
    l.addColorStop(0, top);
    l.addColorStop(0.5, mid);
    l.addColorStop(1, bot);
    g.fillStyle = l;
    g.fillRect(0, 0, RW, RH);
  };
  const bar = (u, w, col) => {
    g.fillStyle = col;
    g.fillRect(u * RW - (w * RW) / 2, 0, w * RW, RH);
  };
  const scales = (a = 0.08) => {
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(${K.r(0, 1) < 0.5 ? '255,255,255' : '0,0,0'},${K.r(0, a)})`;
      g.beginPath();
      g.arc(K.r(0, RW), K.r(0, RH), K.r(1, 3), 0, 6.283);
      g.fill();
    }
  };
  const eye = () => {
    g.fillStyle = '#f4efe0';
    g.beginPath();
    g.arc(RW * 0.86, RH * 0.42, 4.2, 0, 6.283);
    g.fill();
    g.fillStyle = '#080808';
    g.beginPath();
    g.arc(RW * 0.865, RH * 0.42, 2.8, 0, 6.283);
    g.fill();
  };
  const tail = (col) => {
    g.fillStyle = col;
    g.fillRect(0, 0, RW * 0.18, RH);
  };
  // 0 cá đuôi gai xanh (blue tang)
  row(0, () => {
    grad('#1d3fb8', '#2a5fe0', '#3c6ee8');
    g.fillStyle = '#0a0f2a';
    g.beginPath();
    g.moveTo(RW * 0.2, RH * 0.3);
    g.quadraticCurveTo(RW * 0.55, RH * 0.05, RW * 0.82, RH * 0.28);
    g.quadraticCurveTo(RW * 0.55, RH * 0.45, RW * 0.35, RH * 0.55);
    g.quadraticCurveTo(RW * 0.25, RH * 0.5, RW * 0.2, RH * 0.3);
    g.fill();
    tail('#f2c21a');
    scales(0.05);
    eye();
  });
  // 1 cá đuôi gai vàng
  row(1, () => {
    grad('#f0c814', '#f6d82a', '#f2d040');
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillRect(RW * 0.2, RH * 0.48, RW * 0.04, RH * 0.08);
    scales(0.06);
    eye();
  });
  // 2 cá thia sọc (sergeant major)
  row(2, () => {
    grad('#c8c070', '#d8dcc0', '#eef0ee');
    for (let k = 0; k < 5; k++) bar(0.3 + k * 0.12, 0.045, 'rgba(15,15,20,.85)');
    scales(0.05);
    eye();
  });
  // 3 cá hề
  row(3, () => {
    grad('#e05a08', '#f2700f', '#f08020');
    for (const u of [0.24, 0.52, 0.8]) {
      bar(u, 0.095, '#101010');
      bar(u, 0.07, '#fbfbf5');
    }
    g.fillStyle = '#101010';
    g.fillRect(0, 0, RW * 0.04, RH);
    eye();
  });
  // 4 cá anthias (hồng cam)
  row(4, () => {
    grad('#f06070', '#f58a6a', '#f6a48a');
    g.strokeStyle = 'rgba(200,120,240,.8)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(RW * 0.95, RH * 0.5);
    g.lineTo(RW * 0.6, RH * 0.65);
    g.stroke();
    scales(0.06);
    eye();
  });
  // 5 cá chromis (xanh lam ngọc)
  row(5, () => {
    grad('#2a8fa8', '#4ac0c8', '#8ad8d8');
    scales(0.07);
    eye();
  });
  // 6 cá bướm (trắng-vàng, sọc đen qua mắt)
  row(6, () => {
    grad('#f6f2e8', '#f8f4ea', '#f2e8c8');
    g.fillStyle = '#f4c614';
    g.fillRect(0, 0, RW * 0.42, RH);
    g.strokeStyle = 'rgba(60,60,60,.35)';
    g.lineWidth = 1.5;
    for (let k = 0; k < 9; k++) {
      g.beginPath();
      g.moveTo(RW * (0.4 + k * 0.06), 0);
      g.lineTo(RW * (0.3 + k * 0.06), RH);
      g.stroke();
    }
    bar(0.86, 0.06, '#151515');
    g.fillStyle = '#151515';
    g.beginPath();
    g.arc(RW * 0.32, RH * 0.3, 5, 0, 6.283);
    g.fill();
  });
  // 7 cá mó (parrotfish)
  row(7, () => {
    grad('#1f8f7a', '#2fb09a', '#68c8b0');
    for (let y = 0; y < RH; y += 7)
      for (let x = (y / 7) % 2 ? 4 : 0; x < RW; x += 9) {
        g.strokeStyle = 'rgba(240,120,170,.45)';
        g.beginPath();
        g.arc(x, y, 4, 0, 3.1);
        g.stroke();
      }
    tail('#3a6fd0');
    g.fillStyle = '#e9a0c0';
    g.fillRect(RW * 0.9, RH * 0.45, RW * 0.1, RH * 0.2);
    eye();
  });
  // 8 cá mú (grouper): nâu, đốm
  row(8, () => {
    grad('#5a4230', '#7a5a3e', '#9a7a5a');
    for (let k = 0; k < 7; k++) {
      g.fillStyle = 'rgba(40,25,15,.45)';
      g.beginPath();
      g.ellipse(RW * (0.2 + k * 0.11), RH * K.r(0.3, 0.6), 10, 16, 0, 0, 6.283);
      g.fill();
    }
    for (let k = 0; k < 160; k++) {
      g.fillStyle = 'rgba(230,210,170,.6)';
      g.beginPath();
      g.arc(K.r(0, RW), K.r(0, RH), 1.2, 0, 6.283);
      g.fill();
    }
    eye();
  });
  // 9 cá nhồng (barracuda): bạc, lưng sẫm, vệt chéo mờ
  row(9, () => {
    grad('#3a4650', '#a8b8c0', '#e8eef0');
    for (let k = 0; k < 16; k++) {
      g.fillStyle = 'rgba(30,40,50,.3)';
      g.fillRect(RW * (0.15 + k * 0.045), RH * 0.15, 4, RH * 0.3);
    }
    tail('#40505a');
    eye();
  });
  // 10 cá hồng sọc xanh (bluestripe snapper): vàng + 4 sọc lam
  row(10, () => {
    grad('#e8b818', '#f2c830', '#f6e8a8');
    g.strokeStyle = '#3a7ae0';
    g.lineWidth = 2.5;
    for (let k = 0; k < 4; k++) {
      g.beginPath();
      g.moveTo(RW * 0.15, RH * (0.22 + k * 0.1));
      g.lineTo(RW, RH * (0.18 + k * 0.11));
      g.stroke();
    }
    eye();
  });
  // 11 cá thia đen trắng (humbug)
  row(11, () => {
    grad('#f4f4f0', '#f8f8f4', '#ffffff');
    for (const u of [0.25, 0.55, 0.85]) bar(u, 0.12, '#0d0d10');
    tail('#0d0d10');
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 4;
  return t;
}

/** Thân cá: dọc trục +z (đầu +z), dẹt ngang; đuôi chẻ, vây lưng, vây ngực. uv theo hình chiếu bên */
function fishGeo(NZ = 12, NR = 10) {
  const pos = [],
    uv = [],
    idx = [];
  const z0 = -0.42,
    z1 = 0.5;
  const prof = (u) => 0.21 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * Math.pow(u, 0.72))), 0.75) + 0.018;
  const U = (z) => (z + 0.75) / 1.27,
    V = (y) => 0.5 - y / 0.62;
  for (let j = 0; j <= NZ; j++) {
    const u = j / NZ,
      z = z0 + (z1 - z0) * u,
      h = prof(u),
      w = h * 0.36 * (u > 0.85 ? 1 - (u - 0.85) * 2 : 1);
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * Math.PI * 2,
        y = Math.sin(a) * h + 0.02 * Math.sin(u * Math.PI),
        x = Math.cos(a) * w;
      pos.push(x, y, z);
      uv.push(U(z), V(y));
    }
  }
  for (let j = 0; j < NZ; j++)
    for (let i = 0; i < NR; i++) {
      const a = j * NR + i,
        b = j * NR + ((i + 1) % NR),
        c = a + NR,
        d = b + NR;
      idx.push(a, b, c, b, d, c);
    }
  const add = (pts) => {
    const b = pos.length / 3;
    for (const [x, y, z] of pts) {
      pos.push(x, y, z);
      uv.push(U(z), V(y));
    }
    return b;
  };
  // mũi
  {
    const tip = add([[0, 0.02, z1 + 0.02]]),
      last = NZ * NR;
    for (let i = 0; i < NR; i++) idx.push(last + i, last + ((i + 1) % NR), tip);
  }
  // đuôi chẻ (2 mặt)
  {
    const b = add([
      [0, 0.05, z0 + 0.02],
      [0, -0.05, z0 + 0.02],
      [0, 0.2, -0.74],
      [0, 0, -0.6],
      [0, -0.2, -0.74],
    ]);
    const T = [
      [0, 2, 3],
      [0, 3, 1],
      [1, 3, 4],
    ];
    for (const [a, c, d] of T) idx.push(b + a, b + c, b + d, b + a, b + d, b + c);
  }
  // vây lưng + vây hậu môn
  for (const sg of [1, -1]) {
    const b = add([
      [0, sg * prof(0.2), -0.24],
      [0, sg * prof(0.62), 0.15],
      [0, sg * (prof(0.3) + 0.1), -0.32],
    ]);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 1);
  }
  // vây ngực
  for (const sx of [1, -1]) {
    const b = add([
      [sx * 0.07, -0.02, 0.22],
      [sx * 0.07, -0.07, 0.2],
      [sx * 0.16, -0.08, 0.06],
    ]);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ---------------- cấu hình đàn ---------------- */
// [loài, số con, cỡ (m), dẹt cao sy, dài sz, bán kính đàn, tốc độ, kiểu]
const SCHOOLS_A = [
  ['sergeant', 42, 0.16, 1.15, 1, 2.2, 1.0],
  ['sergeant', 36, 0.16, 1.15, 1, 2.0, 1.0],
  ['sergeant', 30, 0.17, 1.15, 1, 1.8, 1.0],
  ['chromis', 70, 0.1, 1, 1, 2.6, 1.1],
  ['chromis', 60, 0.1, 1, 1, 2.4, 1.1],
  ['anthias', 60, 0.11, 0.95, 1.05, 2.2, 1.1],
  ['anthias', 50, 0.11, 0.95, 1.05, 2.0, 1.1],
  ['blueTang', 26, 0.24, 1.35, 1, 2.6, 0.9],
  ['yellowTang', 30, 0.2, 1.5, 0.95, 2.2, 0.9],
  ['snapper', 36, 0.26, 0.95, 1.1, 2.8, 1.0],
  ['snapper', 30, 0.26, 0.95, 1.1, 2.6, 1.0],
  ['barracuda', 9, 0.9, 0.42, 1.9, 4.5, 0.7],
];
const SCHOOLS_B = [
  ['sergeant', 30, 0.16, 1.15, 1, 2.0, 1.0],
  ['chromis', 50, 0.1, 1, 1, 2.2, 1.1],
  ['yellowTang', 18, 0.2, 1.5, 0.95, 2.0, 0.9],
  ['snapper', 24, 0.26, 0.95, 1.1, 2.4, 1.0],
];

export function addSealife(scene, reef, { quality = 'mid', wreck = null } = {}) {
  const k = quality == 'low' ? 0.5 : 1;
  const group = new THREE.Group();
  group.name = 'sealife';
  scene.add(group);
  const K = rngKit(mulberry32(31337));
  const sites = DIVE_SITES.map((S) => ({ S, G: reef.grids[S.id] }));
  /* ---- dựng danh sách cá ---- */
  const schools = [],
    fish = [];
  const spotIn = (si, dMin = 2.5) => {
    const { S, G } = sites[si],
      bs = reef.bommies.filter((b) => b.site == S.id && SEA_LOW - b.y > dMin);
    // ưu tiên quanh gò san hô
    if (bs.length && K.r(0, 1) < 0.85) {
      const b = K.pick(bs),
        a = K.r(0, 6.283);
      return { x: b.x + Math.cos(a) * b.R * 1.4, z: b.z + Math.sin(a) * b.R * 1.4, y: b.y };
    }
    // (độ sâu tính theo mực nước ròng thấp nhất; không đạt thì lấy chỗ sâu nhất đã thử — không đặt đàn lên cạn)
    let best = null;
    for (let t = 0; t < 200; t++) {
      const a = K.r(0, 6.283),
        r = Math.sqrt(K.r(0, 1)) * (S.r - 8),
        x = S.x + Math.cos(a) * r,
        z = S.z + Math.sin(a) * r,
        y = G.at(x, z);
      if (SEA_LOW - y > dMin) return { x, z, y };
      if (!best || y < best.y) best = { x, z, y };
    }
    return best;
  };
  const addSchool = (si, [sp, n, size, sy, sz, rad, spd], kind = 'school', home = null) => {
    const h = home || spotIn(si, kind == 'school' ? 3.5 : 1.5),
      s = {
        si,
        kind,
        home: h,
        homeR: kind == 'school' ? 11 : kind == 'pair' ? 6 : kind == 'clown' ? 0.35 : kind == 'big' ? 30 : 2,
        rad,
        spd,
        i0: fish.length,
        n: Math.max(1, Math.round(n * (kind == 'school' ? k : 1))),
        C: new THREE.Vector3(h.x, h.y + 1.5, h.z),
        A: new THREE.Vector3(),
        T: new THREE.Vector3(h.x, h.y + 1.5, h.z),
        tT: 0,
      };
    for (let i = 0; i < s.n; i++) {
      const sc = size * K.r(0.85, 1.15);
      fish.push({
        s: schools.length,
        sp: SPECIES.indexOf(sp),
        sx: sc,
        sy: sc * sy,
        sz: sc * sz,
        o: new THREE.Vector3(K.r(-1, 1), K.r(-0.5, 0.5), K.r(-1, 1)).multiplyScalar(rad),
        p: new THREE.Vector3(h.x + K.r(-rad, rad), h.y + 1.2 + K.r(0, 1.5), h.z + K.r(-rad, rad)),
        v: new THREE.Vector3(K.r(-1, 1), 0, K.r(-1, 1)).multiplyScalar(0.3),
        ph: K.r(0, 6.283),
        f: (kind == 'big' ? 4 : 9) * K.r(0.85, 1.2),
      });
    }
    schools.push(s);
  };
  SCHOOLS_A.forEach((c) => addSchool(0, c));
  SCHOOLS_B.forEach((c) => addSchool(1, c));
  // đàn cá quanh xác tàu
  if (wreck) {
    const c = wreck.center;
    addSchool(0, ['snapper', 44, 0.25, 0.95, 1.1, 2.6, 0.9], 'school', { x: c.x, y: c.y - 1, z: c.z });
    schools[schools.length - 1].homeR = 9;
    addSchool(0, ['anthias', 40, 0.11, 0.95, 1.05, 1.8, 1.0], 'school', { x: c.x + 4, y: c.y - 1, z: c.z - 3 });
    schools[schools.length - 1].homeR = 7;
  }
  for (let i = 0; i < 14; i++) addSchool(0, ['butterfly', 2, 0.15, 1.5, 0.9, 0.5, 0.8], 'pair');
  for (let i = 0; i < 4; i++) addSchool(1, ['butterfly', 2, 0.15, 1.5, 0.9, 0.5, 0.8], 'pair');
  for (let i = 0; i < 10; i++) addSchool(i < 7 ? 0 : 1, ['humbug', 7, 0.08, 1.4, 0.9, 0.5, 0.7], 'reef');
  // cá hề: 2 con mỗi hải quỳ
  // (rạn rải tới r + 22 quanh Hòn Ngọc; lấy điểm lặn gần nhất để tra đúng lưới đáy — trước lấy theo r nên hải quỳ ở vành ngoài
  //  tra nhầm lưới bãi nam (bị kẹp ở mép lưới) -> độ sâu sai)
  const nearSite = (x, z) => (Math.hypot(x - DIVE_SITES[0].x, z - DIVE_SITES[0].z) - DIVE_SITES[0].r < Math.hypot(x - DIVE_SITES[1].x, z - DIVE_SITES[1].z) - DIVE_SITES[1].r ? 0 : 1);
  for (const a of reef.anemones) addSchool(nearSite(a.x, a.z), ['clown', 2, 0.09, 1.25, 0.95, 0.15, 0.5], 'clown', { x: a.x, y: a.y - 0.25, z: a.z });
  // cá to lẻ: cá mó, cá mú
  for (let i = 0; i < 7; i++) addSchool(i < 6 ? 0 : 1, ['parrot', 1, K.r(0.5, 0.7), 0.95, 1.05, 0, 0.6], 'big');
  for (let i = 0; i < 3; i++) addSchool(0, ['grouper', 1, K.r(0.7, 1.0), 1, 1.05, 0, 0.45], 'big');

  const N = fish.length;
  const geo = fishGeo(),
    mat = new THREE.MeshStandardMaterial({ map: fishAtlas(), roughness: 0.42, metalness: 0.18, side: THREE.DoubleSide });
  const aPh = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
  aPh.setUsage(THREE.DynamicDrawUsage);
  const aSp = new THREE.InstancedBufferAttribute(new Float32Array(fish.map((f) => f.sp)), 1);
  geo.setAttribute('aPh', aPh);
  geo.setAttribute('aSp', aSp);
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aPh;attribute float aSp;`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 {float zz=position.z,w=smoothstep(.45,-.75,zz);transformed.x+=sin(aPh.x-zz*4.5)*aPh.y*(.03+.16*w*w);}`,
      )
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv.y=(aSp+clamp(vMapUv.y,.01,.99))/${NS}.;`);
  };
  mat.customProgramCacheKey = () => 'fishAtlas';
  const mesh = new THREE.InstancedMesh(geo, mat, N);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);

  /* ---- rùa biển ---- */
  const turtles = [0, 1, 2].map((i) => makeTurtle(group, i, i < 2 ? sites[0] : sites[1], K));
  /* ---- sứa ---- */
  const jelly = makeJellies(group, sites[0], K, quality);

  /* ---- mô phỏng ---- */
  const tmp = new THREE.Vector3(),
    acc = new THREE.Vector3(),
    arr = mesh.instanceMatrix.array,
    ph = aPh.array;
  function update(dt, diver, under, nightK) {
    dt = Math.min(dt, 0.05);
    const sea = seaLevel();
    // đàn: trọng tâm, vận tốc TB, đích
    for (const s of schools) {
      const G = sites[s.si].G;
      s.C.set(0, 0, 0);
      s.A.set(0, 0, 0);
      for (let i = s.i0; i < s.i0 + s.n; i++) {
        s.C.add(fish[i].p);
        s.A.add(fish[i].v);
      }
      s.C.multiplyScalar(1 / s.n);
      s.A.multiplyScalar(1 / s.n);
      s.tT -= dt;
      const dD = s.C.distanceTo(diver),
        scared = dD < (s.kind == 'big' ? 4 : 6);
      if (s.tT <= 0 || s.C.distanceTo(s.T) < 1.2 || scared) {
        s.tT = K.r(5, 12);
        let x, z;
        if (scared && s.kind != 'clown') {
          tmp.subVectors(s.C, diver).setY(0).normalize();
          x = s.C.x + tmp.x * 9 + K.r(-3, 3);
          z = s.C.z + tmp.z * 9 + K.r(-3, 3);
          const hx = x - s.home.x,
            hz = z - s.home.z,
            hl = Math.hypot(hx, hz);
          if (hl > s.homeR * 1.5) {
            x = s.home.x + (hx / hl) * s.homeR * 1.5;
            z = s.home.z + (hz / hl) * s.homeR * 1.5;
          }
          s.tT = 3;
          if (sea - G.at(x, z) < FISH_PLAN_D) {
            x = s.C.x;
            z = s.C.z;
          }
        } else {
          // bốc đích trong vùng nhà, bỏ chỗ nông (theo mực nước ròng thấp nhất); hết lượt thì về nhà
          x = s.home.x;
          z = s.home.z;
          for (let k = 0; k < 12; k++) {
            const a = K.r(0, 6.283),
              r = K.r(0, s.homeR),
              qx = s.home.x + Math.cos(a) * r,
              qz = s.home.z + Math.sin(a) * r;
            if (Math.min(sea, SEA_LOW) - G.at(qx, qz) >= FISH_PLAN_D) {
              x = qx;
              z = qz;
              break;
            }
          }
        }
        const fy = G.at(x, z),
          top = sea - 1.2,
          lo = fy + (s.kind == 'reef' || s.kind == 'clown' ? 0.3 : 0.9),
          hi = Math.min(top, fy + (s.kind == 'school' ? 6 : s.kind == 'big' ? 4 : 1.2));
        s.T.set(x, lo + K.r(0, 1) * Math.max(0, hi - lo), z);
        if (s.kind == 'clown') s.T.set(s.home.x + K.r(-0.3, 0.3), s.home.y + K.r(0.15, 0.45), s.home.z + K.r(-0.3, 0.3));
      }
    }
    for (let i = 0; i < N; i++) {
      const f = fish[i],
        s = schools[f.s],
        G = sites[s.si].G,
        p = f.p,
        v = f.v;
      acc.set(0, 0, 0);
      const vmax = s.spd * (s.kind == 'big' ? 0.9 : 1.5);
      // đi theo đích của đàn + giữ chỗ trong đàn + cùng hướng
      tmp.subVectors(s.T, s.C);
      const tl = tmp.length();
      if (tl > 0.01) acc.addScaledVector(tmp, Math.min(1, tl / 3) * 0.9 / tl);
      if (s.n > 1) {
        tmp.copy(s.C).add(f.o).sub(p);
        acc.addScaledVector(tmp, 0.9);
        acc.addScaledVector(tmp.subVectors(s.A, v), 0.6);
      } else {
        tmp.subVectors(s.T, p);
        acc.addScaledVector(tmp, 0.5 / Math.max(1, tmp.length()));
      }
      // né người lặn
      tmp.subVectors(p, diver);
      const dd = tmp.length(),
        R = s.kind == 'big' ? 3.2 : s.kind == 'clown' ? 0.9 : 2.6;
      let flee = 0;
      if (dd < R && dd > 1e-3) {
        flee = 1 - dd / R;
        acc.addScaledVector(tmp, (flee * 14) / dd);
      }
      // đáy + mặt nước
      const fy = G.at(p.x, p.z) + 0.25;
      if (p.y < fy + 0.3) acc.y += (fy + 0.3 - p.y) * 10;
      if (p.y > sea - 0.7) acc.y -= (p.y - sea + 0.7) * 10;
      // ra khỏi vùng đàn quá xa: quay về
      tmp.set(p.x - s.home.x, 0, p.z - s.home.z);
      const hd = tmp.length();
      if (hd > s.homeR + 8) acc.addScaledVector(tmp, -0.4 / hd);
      v.addScaledVector(acc, dt);
      v.y *= 1 - 1.6 * dt;
      const sp = v.length(),
        top = vmax * (1 + flee * 2.4),
        mn = s.kind == 'clown' ? 0.05 : 0.18;
      if (sp > top) v.multiplyScalar(top / sp);
      else if (sp < mn) v.multiplyScalar(mn / Math.max(sp, 1e-4));
      const ox = p.x,
        oz = p.z,
        d0 = sea - fy + 0.25;
      p.addScaledVector(v, dt);
      const d1 = sea - G.at(p.x, p.z);
      if (d1 < FISH_MIN_D && d1 < d0) {
        // chạm bờ / bãi cạn: đứng lại, quay đầu về nhà
        p.x = ox;
        p.z = oz;
        const vh = Math.hypot(v.x, v.z);
        tmp.set(s.home.x - p.x, 0, s.home.z - p.z).normalize();
        v.x = tmp.x * vh;
        v.z = tmp.z * vh;
      }
      const fy2 = G.at(p.x, p.z) + 0.25;
      if (p.y < fy2) p.y = fy2;
      if (p.y > sea - 0.25) p.y = Math.max(fy2, sea - 0.25);
      // quẫy đuôi theo tốc độ
      const sn = v.length() / vmax;
      f.ph += dt * f.f * (0.6 + 1.6 * sn);
      ph[i * 2] = f.ph;
      ph[i * 2 + 1] = 0.35 + 0.9 * Math.min(1.5, sn);
      // ma trận: trục z theo hướng bơi (giới hạn ngóc / chúc)
      let fx = v.x,
        fz = v.z,
        fyy = v.y;
      const hl = Math.hypot(fx, fz) || 1e-4;
      fyy = Math.max(-0.6 * hl, Math.min(0.6 * hl, fyy));
      const L = Math.hypot(fx, fyy, fz);
      fx /= L;
      fyy /= L;
      fz /= L;
      let rx = fz,
        rz = -fx;
      const rl = Math.hypot(rx, rz) || 1;
      rx /= rl;
      rz /= rl;
      const ux = fyy * rz - 0,
        uy = fz * rx - fx * rz,
        uz = 0 - fyy * rx;
      const o = i * 16;
      arr[o] = rx * f.sx;
      arr[o + 1] = 0;
      arr[o + 2] = rz * f.sx;
      arr[o + 3] = 0;
      arr[o + 4] = ux * f.sy;
      arr[o + 5] = uy * f.sy;
      arr[o + 6] = uz * f.sy;
      arr[o + 7] = 0;
      arr[o + 8] = fx * f.sz;
      arr[o + 9] = fyy * f.sz;
      arr[o + 10] = fz * f.sz;
      arr[o + 11] = 0;
      arr[o + 12] = p.x;
      arr[o + 13] = p.y;
      arr[o + 14] = p.z;
      arr[o + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
    aPh.needsUpdate = true;
    for (const t of turtles) t.update(dt, diver, sea);
    jelly.update(dt, diver, sea, nightK);
  }
  // khởi động trước vài giây để đàn đã thành hình khi người chơi tới
  const D0 = new THREE.Vector3(0, 999, 0);
  for (let i = 0; i < 60; i++) update(0.05, D0, true, 0);
  return {
    group,
    count: N,
    schools, // gỡ lỗi / chụp ảnh
    fish,
    turtles,
    /** (kiểm thử ?debug) mô phỏng `sec` giây (người lặn ở xa), báo độ sâu nhỏ nhất dưới rùa / cá / sứa theo mực nước hiện tại */
    depthCheck(sec = 180) {
      const sea = seaLevel(),
        R = { sea, turtle: 1e9, turtleTop: 1e9, fish: 1e9, fishTop: 1e9, jelly: 1e9 };
      for (let s = 0; s < sec * 20; s++) {
        update(0.05, D0, true, 0);
        for (const t of turtles) {
          const p = t.brain.p;
          R.turtle = Math.min(R.turtle, sea - t.ground(p.x, p.z));
          R.turtleTop = Math.min(R.turtleTop, sea - (p.y + 0.23 * t.root.scale.x));
        }
        if (s % 10 == 0)
          for (const f of fish) {
            const G = sites[schools[f.s].si].G;
            R.fish = Math.min(R.fish, sea - G.at(f.p.x, f.p.z));
            R.fishTop = Math.min(R.fishTop, sea - f.p.y);
          }
        for (const j of jelly.J) R.jelly = Math.min(R.jelly, sea - sites[0].G.at(j.hx, j.hz));
      }
      for (const k in R) R[k] = +R[k].toFixed(2);
      return R;
    },
    update(dt, diver, under, near, nightK) {
      group.visible = near;
      if (near) update(dt, diver, under, nightK);
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        if (o.geometry) o.geometry.dispose();
      });
    },
  };
}

/** cá: độ sâu nhỏ nhất dưới cá (m, mực nước hiện tại) / khi chọn đích (m, mực nước ròng) */
const FISH_MIN_D = 0.7,
  FISH_PLAN_D = 1.6;
/* ---------------- rùa biển ---------------- */
/** đáy cho rùa: max(lưới rạn 2 m, đáy thật) — lưới nội suy có thể thấp hơn bờ dốc thật */
export const turtleGround = (G) => (x, z) => Math.max(G.at(x, z), floorAt(x, z));
let turtleTex = null;
function turtleTextures() {
  if (turtleTex) return turtleTex;
  const K = rngKit(mulberry32(99));
  const mk = (w, h, draw) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  // mai: các tấm vảy (5 giữa, 4 mỗi bên, viền nhỏ), vân tỏa nâu-hổ phách
  const shell = mk(512, 512, (g, W, H) => {
    g.fillStyle = '#3a2a16';
    g.fillRect(0, 0, W, H);
    const plate = (pts, cx, cy) => {
      const gr = g.createRadialGradient(cx, cy, 4, cx, cy, 90);
      gr.addColorStop(0, '#8a6430');
      gr.addColorStop(0.6, '#6a4a22');
      gr.addColorStop(1, '#3e2c14');
      g.fillStyle = gr;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(230,200,140,.35)';
      for (let k = 0; k < 18; k++) {
        const a = K.r(0, 6.283);
        g.lineWidth = K.r(1, 3);
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(a) * 70, cy + Math.sin(a) * 70);
        g.stroke();
      }
      g.strokeStyle = '#1e140a';
      g.lineWidth = 5;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.stroke();
    };
    const cy = [70, 155, 250, 345, 430];
    for (let i = 0; i < 5; i++) {
      const y0 = cy[i] - 45,
        y1 = cy[i] + 45;
      plate([[W / 2 - 50, y0], [W / 2 + 50, y0], [W / 2 + 62, (y0 + y1) / 2], [W / 2 + 50, y1], [W / 2 - 50, y1], [W / 2 - 62, (y0 + y1) / 2]], W / 2, cy[i]);
    }
    for (const sd of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const y0 = 90 + i * 90,
          x0 = W / 2 + sd * 62,
          x1 = W / 2 + sd * 190;
        plate([[x0, y0], [x1, y0 + 10], [x1 + sd * 20, y0 + 50], [x1, y0 + 95], [x0, y0 + 90]], (x0 + x1) / 2, y0 + 48);
      }
  });
  // da: vảy đa giác xám lục viền vàng
  const skin = mk(256, 256, (g, W, H) => {
    g.fillStyle = '#d8c890';
    g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 16)
      for (let x = (y / 16) % 2 ? 8 : 0; x < W; x += 16) {
        g.fillStyle = `rgb(${70 + K.r(0, 30)},${80 + K.r(0, 30)},${60 + K.r(0, 20)})`;
        g.beginPath();
        g.ellipse(x, y, 6.5, 6, K.r(0, 3), 0, 6.283);
        g.fill();
      }
  });
  return (turtleTex = { shell, skin });
}
function makeTurtle(group, idx, site, K) {
  const T = turtleTextures(),
    root = new THREE.Group(),
    body = new THREE.Group();
  root.add(body);
  const shellM = new THREE.MeshStandardMaterial({ map: T.shell, roughness: 0.55 }),
    skinM = new THREE.MeshStandardMaterial({ map: T.skin, roughness: 0.7 }),
    belly = new THREE.MeshStandardMaterial({ color: 0xd8c898, roughness: 0.8 });
  const shellG = new THREE.SphereGeometry(0.5, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  {
    const p = shellG.attributes.position,
      uv = shellG.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      p.setXYZ(i, x * 0.86, y * 0.36 + Math.max(0, z) * 0.0, z * 1.1 - 0.02 * y);
      uv.setXY(i, 0.5 + x * 0.98, 0.5 - z * 0.96);
    }
    shellG.computeVertexNormals();
  }
  const shell = new THREE.Mesh(shellG, shellM),
    plas = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), belly);
  plas.scale.set(0.8, 0.1, 1.02);
  body.add(shell, plas);
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), skinM);
  head.scale.set(0.1, 0.085, 0.15);
  head.position.set(0, 0.03, 0.66);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.16, 12), skinM);
  neck.rotation.x = Math.PI / 2;
  neck.position.set(0, 0.02, 0.53);
  body.add(head, neck);
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), new THREE.MeshStandardMaterial({ color: 0x080808, roughness: 0.2 }));
    eye.position.set(sx * 0.07, 0.06, 0.72);
    body.add(eye);
  }
  const flip = (len, wid, x, z) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, -0.02, z);
    const g = new THREE.SphereGeometry(1, 16, 8);
    g.scale(len / 2, 0.018, wid / 2);
    g.translate((Math.sign(x) * len) / 2, 0, -wid * 0.25);
    const m = new THREE.Mesh(g, skinM);
    pivot.add(m);
    body.add(pivot);
    return pivot;
  };
  const fl = [flip(0.55, 0.17, -0.3, 0.3), flip(0.55, 0.17, 0.3, 0.3), flip(0.2, 0.12, -0.24, -0.42), flip(0.2, 0.12, 0.24, -0.42)];
  fl[0].rotation.y = 0.5;
  fl[1].rotation.y = -0.5;
  root.traverse((o) => o.isMesh && (o.castShadow = true));
  const sc = 1.1 + idx * 0.1;
  root.scale.setScalar(sc);
  group.add(root);
  moving(root);
  const H = site.S,
    G = site.G,
    R = H.id == 'honngoc' ? 34 : 18,
    cx = H.x + (H.id == 'honngoc' ? -20 + idx * 30 : 0),
    cz = H.z + (H.id == 'honngoc' ? idx * 25 - 12 : 0);
  // não bơi: chỉ đi trong nước đủ sâu (seaswim.js)
  const B = turtleBrain(turtleGround(G), () => K.r(0, 1), { x: cx, z: cz, R }, sc),
    p = B.p,
    dir = B.dir;
  let yaw = 0,
    flapPh = 0,
    lastYaw = 0;
  return {
    root,
    brain: B,
    ground: turtleGround(G),
    update(dt, diver, sea) {
      B.step(dt, diver, sea);
      yaw = Math.atan2(dir.x, dir.z);
      let dy = yaw - lastYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      lastYaw = yaw;
      root.position.set(p.x, p.y, p.z);
      root.rotation.set(-Math.asin(Math.max(-0.4, Math.min(0.4, dir.y))), yaw, 0, 'YXZ');
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, Math.max(-0.4, Math.min(0.4, (-dy / Math.max(dt, 1e-3)) * 1.5)), Math.min(1, dt * 2));
      flapPh += dt * 1.25;
      const s = Math.sin(flapPh),
        c = Math.cos(flapPh);
      fl[0].rotation.z = -0.15 + 0.55 * s;
      fl[1].rotation.z = 0.15 - 0.55 * s;
      fl[0].rotation.y = 0.45 + 0.35 * c;
      fl[1].rotation.y = -0.45 - 0.35 * c;
      fl[2].rotation.z = 0.15 * Math.sin(flapPh * 2);
      fl[3].rotation.z = -0.15 * Math.sin(flapPh * 2);
      body.position.y = -0.03 * s;
    },
  };
}

/* ---------------- sứa (chuông trong suốt + xúc tu + tua miệng), sáng nhẹ ---------------- */
function makeJellies(group, site, K, quality) {
  const NJ = quality == 'low' ? 8 : 14,
    S = site.S,
    G = site.G;
  const J = [];
  for (let i = 0; i < NJ; i++) {
    // tụ ở phía tây (nước sâu, quanh xác tàu)
    let x, z, fy;
    for (let k = 0; k < 40; k++) {
      const a = K.r(2.2, 4.2),
        r = K.r(40, S.r - 6);
      x = S.x + Math.cos(a) * r;
      z = S.z + Math.sin(a) * r;
      fy = G.at(x, z);
      if (SEA_LOW - fy >= 4) break; // đủ chỗ cho chuông + xúc tu dưới mặt nước kể cả triều ròng
    }
    J.push({ hx: x, hz: z, fy, y: Math.min(-2, fy + K.r(2, 6)), ph: K.r(0, 6.283), s: K.r(0.7, 1.3), dx: K.r(-1, 1), dz: K.r(-1, 1) });
  }
  const U = { uT: WIND, uJ: { value: J.map(() => new THREE.Vector4()) }, uGlow: { value: 0.2 } };
  // chuông: lathe (vòm + mép loe)
  const prof = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      a = t * Math.PI * 0.5;
    prof.push(new THREE.Vector2(Math.sin(a) * 0.2 * (1 + 0.12 * t * t), Math.cos(a) * 0.13 - 0.02 * t * t));
  }
  const bell1 = new THREE.LatheGeometry(prof, 28);
  const parts = [],
    jidx = [];
  const merge = (g, j) => {
    g = g.index ? g.toNonIndexed() : g;
    parts.push(g);
    jidx.push(...new Array(g.attributes.position.count).fill(j));
  };
  J.forEach((_, j) => merge(bell1.clone(), j));
  const bellGeo = mergeSimple(parts);
  bellGeo.setAttribute('aJ', new THREE.Float32BufferAttribute(jidx, 1));
  const VS_J = `uniform float uT;uniform vec4 uJ[${NJ}];attribute float aJ;`;
  const bellMat = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: `${VS_J}varying vec3 vN,vV,vL;
 void main(){vec4 J=uJ[int(aJ)];float ph=uT*1.7+J.w,pu=sin(ph);vec3 p=position;float h=clamp(1.-p.y/.13,0.,1.);
  p.xz*=1.+.13*pu*h;p.y*=1.-.1*pu;vL=p;
  vec4 mv=viewMatrix*vec4(J.xyz+p,1.);vN=normalize(normalMatrix*normal);vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uGlow;varying vec3 vN,vV,vL;
 void main(){float fr=1.-abs(dot(normalize(vN),normalize(vV)));float a=atan(vL.z,vL.x),r=length(vL.xz);
  float gon=smoothstep(.02,0.,abs(r-.06-.015*cos(a*4.)))*step(.04,vL.y)*(.5+.5*cos(a*4.));
  vec3 c=vec3(.75,.85,1.)*(.25+fr*.9)+vec3(.9,.5,.85)*gon*.8;
  float al=.1+fr*.45+gon*.5+.05*smoothstep(.08,.0,vL.y);
  gl_FragColor=vec4(c*(.6+uGlow*1.8),al);}`,
  });
  const bells = new THREE.Mesh(bellGeo, bellMat);
  bells.frustumCulled = false;
  bells.renderOrder = 3;
  group.add(bells);
  // xúc tu: đoạn thẳng mảnh treo từ mép chuông, uốn theo nhịp bơi
  const tp = [],
    tj = [],
    tt = [];
  const NT = 24,
    SEG = 10;
  J.forEach((_, j) =>
    {
      for (let k = 0; k < NT; k++) {
        const a = (k / NT) * 6.283,
          L = 0.5 + ((k * 37) % 11) / 11 * 0.5;
        for (let s = 0; s < SEG; s++) {
          for (const q of [s, s + 1]) {
            const t = q / SEG;
            tp.push(Math.cos(a) * 0.205, -0.02 - t * L, Math.sin(a) * 0.205);
            tj.push(j);
            tt.push(t);
          }
        }
      }
      // tua miệng (4 dải xoăn)
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * 6.283 + 0.4;
        for (let s = 0; s < 14; s++)
          for (const q of [s, s + 1]) {
            const t = q / 14;
            tp.push(Math.cos(a) * 0.03 + Math.cos(t * 12 + k) * 0.02, -0.01 - t * 0.32, Math.sin(a) * 0.03 + Math.sin(t * 12 + k) * 0.02);
            tj.push(j);
            tt.push(t * 0.6);
          }
      }
    });
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(tp, 3));
  tg.setAttribute('aJ', new THREE.Float32BufferAttribute(tj, 1));
  tg.setAttribute('aT', new THREE.Float32BufferAttribute(tt, 1));
  const tmat = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    vertexShader: `${VS_J}attribute float aT;varying float vT;
 void main(){vec4 J=uJ[int(aJ)];float ph=uT*1.7+J.w;vec3 p=position;vT=aT;
  float pu=sin(ph);p.xz*=1.+.13*pu*(1.-aT);p.x+=sin(uT*.9+aT*5.+J.w)*.08*aT;p.z+=cos(uT*.7+aT*4.+J.w)*.08*aT;p.y+=aT*aT*.08*pu;
  gl_Position=projectionMatrix*viewMatrix*vec4(J.xyz+p,1.);}`,
    fragmentShader: `uniform float uGlow;varying float vT;void main(){gl_FragColor=vec4(vec3(.8,.85,1.)*(.7+uGlow*1.5),.35*(1.-vT*.7));}`,
  });
  const tents = new THREE.LineSegments(tg, tmat);
  tents.frustumCulled = false;
  tents.renderOrder = 3;
  group.add(tents);
  return {
    J,
    update(dt, diver, sea, nightK) {
      U.uGlow.value = 0.15 + 0.85 * nightK;
      const t = WIND.value;
      J.forEach((j, i) => {
        // trôi chậm theo dòng + nhấp lên theo nhịp co chuông, chìm dần
        const pu = Math.sin(t * 1.7 + j.ph);
        j.y += (Math.max(0, pu) * 0.12 - 0.035) * dt;
        const fy = G.at(j.hx, j.hz);
        if (j.y < fy + 1.2) j.y = fy + 1.2;
        if (j.y > sea - 1.0) j.y = sea - 1.0;
        const nx = j.hx + j.dx * 0.03 * dt,
          nz = j.hz + j.dz * 0.03 * dt;
        if (Math.min(sea, SEA_LOW) - G.at(nx, nz) < 3) {
          // trôi tới chỗ nông: quay ngược dòng
          j.dx = -j.dx;
          j.dz = -j.dz;
        } else {
          j.hx = nx;
          j.hz = nz;
        }
        // tránh người lặn (dạt nhẹ)
        const dx = j.hx - diver.x,
          dz = j.hz - diver.z,
          d = Math.hypot(dx, dz, j.y - diver.y);
        if (d < 1.5) {
          j.hx += (dx / d) * 0.3 * dt;
          j.hz += (dz / d) * 0.3 * dt;
        }
        U.uJ.value[i].set(j.hx, j.y, j.hz, j.ph);
      });
    },
  };
}
function mergeSimple(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3),
    Nn = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    P.set(g.attributes.position.array, o * 3);
    Nn.set(g.attributes.normal.array, o * 3);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  return g;
}
