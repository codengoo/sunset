/* Bướm ban ngày quanh bãi hoa (mật độ hoa từ flowers.js) và vườn đào cạnh nhà kho.
 * 4 loài thường gặp ở Việt Nam, cánh vẽ bằng canvas: bướm hổ (cam, gân đen, chóp cánh đen chấm trắng),
 * bướm vàng chanh, bướm cải trắng (chóp đen), bướm mắt công xanh (cánh sau xanh có đốm mắt cam).
 * Bay chập chờn (vỗ cánh ~9 lần/s, chao lên xuống theo nhịp vỗ, có lúc lượn), đậu lên hoa phơi cánh mở – khép chậm.
 * Vỗ cánh trong vertex shader (gập quanh trục thân). Sinh theo ô 20 m trong 60 m; LOD: < 22 m đủ thân + râu, xa hơn chỉ cánh. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hAt, slope } from '../terrain.js';
import { mulberry32 } from '../rng.js';
import { density } from '../flowers.js';
import { PEACH } from '../barnsite.js';
import { FAUNA_SPOTS, eachCell, patchVS, setInst } from './common.js';
import { tex } from '../util.js';

/* ---- atlas 512x512: 2x2 ô 256, mỗi ô nửa phải đôi cánh (trái = gương); góc trên trái ô (0..24px) = màu thân ---- */
function wingAtlas() {
  return tex(512, 512, (g) => {
    g.clearRect(0, 0, 512, 512);
    const SP = [
      // nền cánh trước, nền cánh sau, gân, chóp, chấm chóp, thân
      { fw: '#e0751c', hw: '#e88426', vein: '#1b120c', tip: '#17110d', dots: '#f4f0e6', body: '#2a1d16', kind: 'tiger' },
      { fw: '#e9e27a', hw: '#ece79a', vein: '#b8ae4a', tip: null, dots: null, body: '#8c8a5a', kind: 'lemon' },
      { fw: '#f1efe8', hw: '#f3f1ea', vein: '#c9c6bc', tip: '#262626', dots: '#262626', body: '#3a3a36', kind: 'white' },
      { fw: '#231c17', hw: '#2a4fa8', vein: '#141010', tip: '#1b1512', dots: '#f2efe8', body: '#1e1915', kind: 'pansy' },
    ];
    SP.forEach((S, k) => {
      const ox = (k % 2) * 256,
        oy = Math.floor(k / 2) * 256;
      g.save();
      g.translate(ox, oy);
      g.fillStyle = S.body;
      g.fillRect(0, 0, 22, 22);
      // gốc cánh ở x≈8, trục thân dọc theo y (đầu ở trên)
      const fore = new Path2D();
      fore.moveTo(8, 70);
      fore.bezierCurveTo(60, 30, 170, 18, 236, 30);
      fore.bezierCurveTo(232, 70, 214, 110, 190, 130);
      fore.bezierCurveTo(130, 140, 60, 140, 8, 134);
      fore.closePath();
      const hind = new Path2D();
      hind.moveTo(8, 120);
      hind.bezierCurveTo(80, 118, 170, 132, 196, 160);
      hind.bezierCurveTo(198, 200, 160, 236, 110, 246);
      hind.bezierCurveTo(60, 250, 26, 230, 8, 200);
      hind.closePath();
      // cánh sau
      g.fillStyle = S.hw;
      g.fill(hind);
      g.save();
      g.clip(hind);
      if (S.kind == 'pansy') {
        // đốm mắt cam viền đen
        for (const [x, y, r] of [
          [118, 212, 15],
          [70, 200, 10],
        ]) {
          g.fillStyle = '#e46a1e';
          g.beginPath();
          g.arc(x, y, r, 0, 6.283);
          g.fill();
          g.fillStyle = '#120d0a';
          g.beginPath();
          g.arc(x, y, r * 0.45, 0, 6.283);
          g.fill();
        }
        g.fillStyle = 'rgba(20,14,10,.9)';
        g.fillRect(0, 120, 60, 40);
      }
      if (S.kind == 'tiger') {
        g.strokeStyle = S.tip;
        g.lineWidth = 10;
        g.stroke(hind);
        g.fillStyle = S.dots;
        for (let i = 0; i < 10; i++) {
          const a = 0.2 + i * 0.15;
          g.beginPath();
          g.arc(8 + Math.cos(a) * 196, 120 + Math.sin(a) * 118, 2.5, 0, 6.283);
          g.fill();
        }
      }
      g.strokeStyle = S.vein;
      g.lineWidth = S.kind == 'tiger' ? 3.2 : 1.2;
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.moveTo(8, 128);
        g.quadraticCurveTo(70 + i * 12, 150 + i * 10, 80 + i * 26 - i * i * 2, 160 + i * 18);
        g.lineTo(100 + i * 18, 250);
        g.stroke();
      }
      g.restore();
      // cánh trước
      g.fillStyle = S.fw;
      g.fill(fore);
      g.save();
      g.clip(fore);
      if (S.tip) {
        // chóp cánh tối
        g.fillStyle = S.tip;
        g.beginPath();
        if (S.kind == 'pansy') g.rect(0, 0, 256, 256);
        else {
          g.moveTo(150, 0);
          g.bezierCurveTo(150, 60, 190, 120, 256, 140);
          g.lineTo(256, 0);
        }
        g.fill();
        if (S.kind == 'pansy') {
          // dải trắng chéo + đốm cam nhỏ
          g.fillStyle = '#ece6da';
          g.beginPath();
          g.moveTo(150, 30);
          g.lineTo(190, 34);
          g.lineTo(168, 110);
          g.lineTo(130, 104);
          g.fill();
          g.fillStyle = '#d0601c';
          g.beginPath();
          g.arc(110, 110, 8, 0, 6.283);
          g.fill();
        }
        g.fillStyle = S.dots;
        const n = S.kind == 'white' ? 1 : 7;
        for (let i = 0; i < n; i++) {
          g.beginPath();
          if (S.kind == 'white') g.arc(150, 86, 9, 0, 6.283);
          else g.arc(176 + (i % 3) * 16, 40 + Math.floor(i / 3) * 22 + (i % 3) * 6, 4 + (i == 3 ? 3 : 0), 0, 6.283);
          g.fill();
        }
      }
      g.strokeStyle = S.vein;
      g.lineWidth = S.kind == 'tiger' ? 3.5 : 1.2;
      for (let i = 0; i < 7; i++) {
        g.beginPath();
        g.moveTo(8, 72 + i * 4);
        g.quadraticCurveTo(90, 60 + i * 12, 230 - i * 10, 32 + i * 16);
        g.stroke();
      }
      g.lineWidth = S.kind == 'tiger' ? 6 : 2;
      g.stroke(fore);
      g.restore();
      // lông tơ gốc cánh tối hơn
      const rg = g.createRadialGradient(8, 128, 2, 8, 128, 70);
      rg.addColorStop(0, 'rgba(30,22,16,.55)');
      rg.addColorStop(1, 'rgba(30,22,16,0)');
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = rg;
      g.fillRect(0, 40, 120, 180);
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = S.body;
      g.fillRect(0, 0, 22, 22);
      g.restore();
    });
  });
}

/* hình học: cánh phải = mặt phẳng x 0..0.048, z +0.026 (đầu) .. -0.03; cánh trái = gương; thân + râu */
const SPAN = 0.048,
  ZH = 0.026,
  ZT = -0.03;
function wingGeo() {
  const parts = [];
  for (const sd of [1, -1]) {
    const g = new THREE.PlaneGeometry(SPAN, ZH - ZT, 3, 1).rotateX(-Math.PI / 2);
    g.translate((sd * SPAN) / 2, 0, (ZH + ZT) / 2);
    const p = g.attributes.position,
      uv = g.attributes.uv,
      s = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)),
        z = p.getZ(i);
      // ô atlas: u 8/256..1 theo sải, v theo dọc thân (đầu = trên ảnh)
      uv.setXY(i, (8 + (x / SPAN) * 240) / 512, 1 - (8 + ((ZH - z) / (ZH - ZT)) * 244) / 512);
      s[i] = sd;
    }
    g.setAttribute('aSide', new THREE.BufferAttribute(s, 1));
    parts.push(g);
  }
  return parts;
}
function bodyGeo() {
  const parts = [];
  const add = (g) => {
    const p = g.attributes.position,
      uv = new Float32Array(p.count * 2).fill(10 / 512);
    for (let i = 0; i < p.count; i++) uv[i * 2 + 1] = 1 - 10 / 512;
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(p.count), 1));
    parts.push(g);
  };
  const body = new THREE.CapsuleGeometry(0.0032, 0.034, 3, 6).rotateX(Math.PI / 2);
  body.translate(0, -0.002, -0.004);
  add(body);
  const head = new THREE.SphereGeometry(0.0038, 6, 4).translate(0, -0.001, 0.02);
  add(head);
  for (const sd of [-1, 1]) {
    const a = new THREE.CylinderGeometry(0.0006, 0.0006, 0.022, 3);
    a.translate(0, 0.011, 0);
    a.rotateX(0.9);
    a.rotateZ(-sd * 0.35);
    a.translate(sd * 0.0015, 0.001, 0.022);
    add(a);
    const club = new THREE.SphereGeometry(0.0012, 4, 3).translate(sd * 0.0055, 0.014, 0.036);
    add(club);
  }
  return parts;
}
const clean = (g) => {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aSide'].includes(k)) g.deleteAttribute(k);
  return g;
};

const C = 20,
  RR = 60;
export function createButterflies(scene) {
  const map = wingAtlas();
  const mat = patchVS(
    new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.7, metalness: 0 }),
    {
      key: 'butterfly',
      decl: 'attribute float aSide;attribute vec2 aBf;',
      // aBf.x góc vỗ (0 = mở phẳng, ~1.4 = khép đứng), aBf.y loài (ô atlas)
      body: `{float sp=aBf.y;vMapUv=vMapUv+vec2(mod(sp,2.),-floor(sp/2.))*.5;
        if(aSide!=0.){float a=aBf.x;float x=abs(transformed.x);
         // cánh sau gập trễ hơn cánh trước một chút
         float lag=transformed.z<-.004?.12:0.;a=max(-.4,a-lag);
         transformed.x=aSide*x*cos(a);transformed.y+=x*sin(a);
         objectNormal=vec3(-aSide*sin(a),cos(a),0.);}}`,
    },
  );
  // map: ô loài 0 ở góc trên trái (v gần 1) -> dịch xuống theo hàng
  const geoHi = mergeGeometries([...wingGeo(), ...bodyGeo()].map(clean)),
    geoLo = mergeGeometries(wingGeo().map(clean));
  const MAX = 90;
  const mk = (g, name) => {
    const a = new Float32Array(MAX * 2),
      ia = new THREE.InstancedBufferAttribute(a, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aBf', ia);
    const m = new THREE.InstancedMesh(g, mat, MAX);
    m.count = 0;
    m.frustumCulled = true;
    m.castShadow = false; // nhỏ: bóng không đáng kể
    m.name = name;
    scene.add(m);
    return { m, a, ia };
  };
  const HI = mk(geoHi, 'butterflyHi'),
    LO = mk(geoLo, 'butterflyLo');

  /* đàn theo ô: tâm bãi hoa + vài con */
  const cells = new Map();
  const mkB = (r, cx, cz, top, sp) => ({
    cx,
    cz,
    top, // trần bay trên mặt đất
    sp,
    x: cx + (r() - 0.5) * 4,
    z: cz + (r() - 0.5) * 4,
    y: hAt(cx, cz) + 0.6,
    vx: 0,
    vy: 0,
    vz: 0,
    tx: cx,
    ty: 0,
    tz: cz,
    st: 'fly',
    t: 0,
    D: 2 + r() * 3,
    ph: r() * 6,
    yaw: r() * 6.28,
    fl: 0,
    s: 0.8 + r() * 0.45,
    glide: 0,
  });
  function cell(ci, cj) {
    const key = ci + ',' + cj;
    let L = cells.get(key);
    if (L) return L;
    const r = mulberry32((ci * 92821) ^ (cj * 31337) ^ 0xb0f),
      out = [];
    let best = 0,
      bx = 0,
      bz = 0;
    for (let k = 0; k < 10; k++) {
      const x = (ci + r()) * C,
        z = (cj + r()) * C,
        h = hAt(x, z);
      if (h < 2.8 || slope(x, z, h) > 1.4) continue;
      const d = density(x, z, h);
      if (d > best) {
        best = d;
        bx = x;
        bz = z;
      }
    }
    for (const M of FAUNA_SPOTS.meadows)
      if (M.x > ci * C && M.x < (ci + 1) * C && M.z > cj * C && M.z < (cj + 1) * C) {
        best = 6;
        bx = M.x;
        bz = M.z;
      }
    // bãi hoa dày -> 2–4 con (cùng loài hay khác loài)
    if (best > 2.2) {
      const n = 2 + Math.floor(r() * 3),
        sp0 = Math.floor(r() * 4);
      for (let i = 0; i < n; i++) out.push(mkB(r, bx, bz, 1.6, r() < 0.6 ? sp0 : Math.floor(r() * 4)));
    }
    cells.set(key, out);
    return out;
  }
  // vườn đào: bay cao quanh tán hoa
  const PEACH_B = [];
  {
    const r = mulberry32(0xbeac4);
    for (let i = 0; i < 7; i++) {
      const p = PEACH[i % PEACH.length];
      PEACH_B.push(mkB(r, p[0], p[1], 3.6, Math.floor(r() * 4)));
    }
  }

  const live = [];
  function sim(b, dt, cam) {
    b.t += dt;
    const gy = hAt(b.x, b.z);
    if (b.st == 'fly') {
      if (b.t > b.D || Math.hypot(b.tx - b.x, b.tz - b.z) < 0.3) {
        b.t = 0;
        b.D = 1.5 + Math.random() * 3;
        // đậu xuống hoa / lá đôi lúc (gần đất thì dễ đậu)
        if (Math.random() < 0.28 && b.top < 3) {
          b.st = 'land';
          b.D = 2 + Math.random() * 6;
          b.ty = gy + 0.36 + Math.random() * 0.16;
        } else {
          const a = Math.random() * 6.283,
            r = Math.random() * 5;
          b.tx = b.cx + Math.cos(a) * r;
          b.tz = b.cz + Math.sin(a) * r;
          b.ty = 0.35 + Math.random() * (b.top - 0.35);
        }
        b.glide = Math.random() < 0.25 ? 0.6 : 0;
      }
      // lái về đích + nhiễu chập chờn
      const dx = b.tx - b.x,
        dz = b.tz - b.z,
        dy = gy + (b.st == 'fly' ? b.ty : 0.5) - b.y,
        d = Math.hypot(dx, dz) || 1;
      const sp = 0.9 + 0.5 * Math.sin(b.ph * 0.13);
      b.vx += ((dx / d) * sp - b.vx) * dt * 2.2 + Math.sin(b.ph * 0.31 + b.s * 9) * dt * 2.5;
      b.vz += ((dz / d) * sp - b.vz) * dt * 2.2 + Math.cos(b.ph * 0.27 + b.s * 7) * dt * 2.5;
      b.vy += (dy * 1.2 - b.vy) * dt * 3;
      // tránh người: lách ra khi máy quay sát
      const cx = b.x - cam.x,
        cz = b.z - cam.z,
        cd = Math.hypot(cx, cz);
      if (cd < 1.5 && Math.abs(b.y - cam.y) < 1.5) {
        b.vx += (cx / cd) * dt * 6;
        b.vz += (cz / cd) * dt * 6;
        b.vy += dt * 3;
      }
      b.ph += dt * (b.glide > 0 ? 3 : 56);
      b.glide = Math.max(0, b.glide - dt);
      // chao lên khi vỗ xuống
      const flap = b.glide > 0 ? 0.15 + 0.1 * Math.sin(b.ph) : 0.55 + 0.85 * Math.sin(b.ph);
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.y += (b.vy + (b.glide > 0 ? -0.15 : 0.35 * Math.cos(b.ph))) * dt;
      if (b.y < gy + 0.18) b.y = gy + 0.18;
      b.yaw = Math.atan2(b.vx, b.vz);
      b.fl = flap;
      b.pitch = -0.25 - 0.15 * Math.cos(b.ph);
    } else if (b.st == 'land') {
      // hạ xuống hoa rồi phơi cánh
      const dy = b.ty - b.y;
      b.y += dy * Math.min(1, dt * 3);
      b.x += b.vx * dt * Math.max(0, 1 - b.t);
      b.z += b.vz * dt * Math.max(0, 1 - b.t);
      b.ph += dt * (b.t < 0.6 ? 40 : 1.4);
      b.fl = b.t < 0.6 ? 0.55 + 0.8 * Math.sin(b.ph) : 0.75 + 0.6 * Math.sin(b.ph);
      b.pitch = 0;
      const cd = Math.hypot(b.x - cam.x, b.y - cam.y, b.z - cam.z);
      if (b.t > b.D || cd < 1.6) {
        b.st = 'fly';
        b.t = 0;
        b.vy = 1.2;
      }
    }
  }

  function update(dt, cam, day, level) {
    const on = day > 0.35 && cam.y - Math.max(0, hAt(cam.x, cam.z)) < 60;
    if (!on) {
      HI.m.visible = LO.m.visible = false;
      return;
    }
    const cap = level == 'low' ? 40 : MAX;
    live.length = 0;
    eachCell(cam.x, cam.z, RR, C, (i, j) => {
      for (const b of cell(i, j)) if (live.length < cap) live.push(b);
    });
    for (const b of PEACH_B) if (Math.hypot(b.cx - cam.x, b.cz - cam.z) < RR && live.length < cap) live.push(b);
    if (cells.size > 300) cells.clear();
    let nh = 0,
      nl = 0;
    for (const b of live) {
      const dist = Math.hypot(cam.x - b.x, cam.y - b.y, cam.z - b.z);
      if (dt > 0) sim(b, Math.min(dt, 0.05), cam);
      const L = dist < 22 ? HI : dist < RR ? LO : null;
      if (!L) continue;
      const i = L == HI ? nh++ : nl++;
      setInst(L.m, i, b.x, b.y, b.z, b.yaw, b.pitch || 0, 0, b.s * 1.15);
      L.a[i * 2] = b.fl;
      L.a[i * 2 + 1] = b.sp;
    }
    for (const [L, n] of [
      [HI, nh],
      [LO, nl],
    ]) {
      L.m.count = n;
      L.m.visible = n > 0;
      if (n) {
        L.m.instanceMatrix.needsUpdate = true;
        L.ia.needsUpdate = true;
        L.m.computeBoundingSphere(); // khung bao theo vị trí con vật: lượt bóng / phản chiếu tự loại khi ngoài tầm
      }
    }
  }
  return { update, live };
}
