/* Nhà máy điện hạt nhân Hòn Tây (bờ tây Hòn Tây, nền +7 lấn biển / đào sườn):
 * 2 nhà lò vỏ bê tông vòm, nhà phụ trợ + ống thông gió, nhà nhiên liệu, nhà tua-bin vách tôn, 3 máy biến áp + tường ngăn cháy,
 * trạm cắt 220 kV ngoài trời (cột cổng 1), 2 tháp giải nhiệt phụ có hơi nước bốc (billboard tính trong shader, không tốn CPU),
 * trạm bơm + kênh lấy nước biển, cầu ống xả, tường kè / tường chắn quanh nền, hàng rào song thép + 2 cổng, đường nội bộ,
 * đèn đêm, biển cảnh báo, nhà hành chính, chốt bảo vệ, ga hàng (sân hàng + kho) cạnh bãi ray hàng của worker ray.
 * Toạ độ: powersite.js (suy từ routes-plan.js POWER.plant). */
import * as THREE from 'three';
import { ISLETS, ISLET_H, isletH } from './terrain.js';
import { WIND } from './util.js';
import { LAYOUT as L, PAD_Y, PLANT_SLAB, PLANT_WALL, polyDist, growPoly, attach, TOWERS } from './powersite.js';
import { makeKit, mat, signMesh, boxGeo } from './powerkit.js';

const Y = PAD_Y;
const WEST = ISLETS.find((I) => I.id == 'west');
/** mặt đất tự nhiên Hòn Tây (trước khi san nền) */
const nat = (x, z) => (ISLET_H.west ? ISLET_H.west(x, z) : isletH(WEST, x, z));
const V = (x, y, z) => ({ x, y, z });

/* ================= tháp giải nhiệt ================= */
/** bán kính vỏ hyperboloid tại cao độ y (so với chân vỏ) */
function towerR(T, y) {
  const y0 = 4, // vỏ bắt đầu trên hàng cột chéo
    yth = T.h * 0.76,
    b = (yth - y0) / Math.sqrt((T.r / T.throat) ** 2 - 1);
  return T.throat * Math.sqrt(1 + ((y - yth) / b) ** 2);
}
function coolingTower(K, T) {
  const prof = [],
    inner = [],
    N = 22;
  for (let i = 0; i <= N; i++) {
    const y = 4 + ((T.h - 4) * i) / N;
    prof.push([towerR(T, y), Y + y]);
  }
  for (let i = N; i >= 0; i--) inner.push([prof[i][0] - 0.35, prof[i][1]]);
  K.lathe('shell', T.x, 0, T.z, prof, 64);
  K.lathe('shell', T.x, 0, T.z, inner, 64);
  // gờ miệng tháp + gờ chân vỏ
  K.lathe('conc', T.x, 0, T.z, [
    [prof[N][0] - 0.4, Y + T.h],
    [prof[N][0] + 0.25, Y + T.h],
    [prof[N][0] + 0.25, Y + T.h - 0.9],
    [prof[N][0] - 0.02, Y + T.h - 1.2],
  ], 64);
  K.lathe('conc', T.x, 0, T.z, [
    [T.r - 0.6, Y + 3.6],
    [T.r + 0.35, Y + 3.6],
    [T.r + 0.35, Y + 4.4],
    [T.r - 0.2, Y + 4.6],
  ], 64);
  // hàng cột chéo chữ X (chân vỏ), bể nước
  const NC = 36;
  for (let i = 0; i < NC; i++) {
    const a0 = (i / NC) * Math.PI * 2,
      a1 = ((i + 1) / NC) * Math.PI * 2,
      R = T.r - 0.1;
    const p = (a, y) => V(T.x + Math.cos(a) * R, Y + y, T.z + Math.sin(a) * R);
    K.beam('conc', p(a0, 0.3), p(a1, 3.9), 0.45);
    K.beam('conc', p(a1, 0.3), p(a0, 3.9), 0.45);
  }
  K.lathe('conc', T.x, 0, T.z, [
    [T.r + 0.4, Y - 0.2],
    [T.r + 0.4, Y + 1.1],
    [T.r + 1.0, Y + 1.1],
    [T.r + 1.0, Y - 0.2],
  ], 64);
  // khối đệm (fill) nhìn thấy qua khe chân + mặt nước bể
  K.lathe('clad', T.x, 0, T.z, [
    [0.01, Y + 4.6],
    [T.r - 0.8, Y + 4.6],
    [T.r - 0.8, Y + 3.2],
    [0.01, Y + 3.2],
  ], 40);
  // thang + lồng thang ngoài vỏ (phía đông) tới miệng
  const a = 0;
  for (let i = 0; i < 26; i++) {
    const y = 4.5 + ((T.h - 4.8) * i) / 25,
      r = towerR(T, y) + 0.5;
    K.box('steelD', T.x + Math.cos(a) * r, Y + y, T.z + Math.sin(a) * r, 0.08, 0.08, 0.7);
  }
  for (const s of [-0.35, 0.35]) {
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const y = 4.5 + ((T.h - 4.8) * i) / 12,
        r = towerR(T, y) + 0.5;
      pts.push(V(T.x + r, Y + y, T.z + s));
    }
    for (let i = 1; i < pts.length; i++) K.beam('steelD', pts[i - 1], pts[i], 0.06);
  }
}
/** hơi nước bốc từ miệng tháp: billboard instanced, tuổi + vị trí tính trong shader theo thời gian */
let PUFF = null;
function puffTex() {
  if (PUFF) return PUFF;
  const S = 128,
    c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'),
    img = g.createImageData(S, S);
  // đám hơi: nhiễu nhiều tầng trong vòng tròn mờ dần
  const h = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const vn = (x, y) => {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      fx = x - ix,
      fy = y - iy,
      u = fx * fx * (3 - 2 * fx),
      v = fy * fy * (3 - 2 * fy);
    return (h(ix, iy) * (1 - u) + h(ix + 1, iy) * u) * (1 - v) + (h(ix, iy + 1) * (1 - u) + h(ix + 1, iy + 1) * u) * v;
  };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = x / S - 0.5,
        dy = y / S - 0.5,
        r = Math.hypot(dx, dy) * 2;
      let n = 0,
        a = 0.5,
        f = 4;
      for (let o = 0; o < 4; o++) (n += vn(x / (S / f), y / (S / f)) * a), (a *= 0.5), (f *= 2);
      const v = Math.max(0, 1 - r * (1.05 - 0.45 * n)) ** 1.6;
      const o = (y * S + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = 255 * (0.78 + 0.22 * n);
      img.data[o + 3] = 255 * Math.min(1, v * 1.3);
    }
  g.putImageData(img, 0, 0);
  PUFF = new THREE.CanvasTexture(c);
  return PUFF;
}
function steamPlume(T, N = 90) {
  const base = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.attributes.position);
  g.setAttribute('uv', base.attributes.uv);
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2,
      r = Math.sqrt(Math.random()) * T.top * 0.8;
    seed[i * 4] = Math.cos(a) * r;
    seed[i * 4 + 1] = Math.sin(a) * r;
    seed[i * 4 + 2] = i / N; // pha tuổi
    seed[i * 4 + 3] = Math.random();
  }
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = N;
  const U = {
    map: { value: puffTex() },
    t: { value: 0 },
    life: { value: 16 },
    lit: { value: new THREE.Color(1, 1, 1) },
    shade: { value: new THREE.Color(0.6, 0.64, 0.7) },
    wind: { value: new THREE.Vector2(0.8, 0.35) },
    fogC: { value: new THREE.Color() },
    fogD: { value: 0.00032 },
  };
  const m = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 seed; uniform float t, life; uniform vec2 wind;
      varying vec2 vUv; varying float vA, vH, vFog;
      void main(){
        float age = fract(t / life + seed.z);
        float rise = 22.0 * age + 34.0 * age * age;           // bốc nhanh rồi chậm dần (cộng thêm do giãn nở)
        vec3 c = vec3(seed.x * (1.0 + age * 1.6), rise, seed.y * (1.0 + age * 1.6));
        c.xz += wind * (age * age * 70.0 + age * 8.0);
        c.x += sin(t * 0.3 + seed.w * 6.0) * age * 4.0;
        float size = mix(7.0, 34.0, sqrt(age)) * (0.8 + 0.4 * seed.w);
        vec4 mv = modelViewMatrix * vec4(c, 1.0);
        float r = seed.w * 6.283 + t * 0.05 * (seed.w - 0.5);
        vec2 q = mat2(cos(r), -sin(r), sin(r), cos(r)) * position.xy;
        mv.xy += q * size;
        gl_Position = projectionMatrix * mv;
        vUv = uv; vH = age;
        vA = smoothstep(0.0, 0.08, age) * (1.0 - smoothstep(0.45, 1.0, age));
        vFog = length(mv.xyz);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map; uniform vec3 lit, shade, fogC; uniform float fogD;
      varying vec2 vUv; varying float vA, vH, vFog;
      void main(){
        vec4 s = texture2D(map, vUv);
        vec3 col = mix(lit, shade, (1.0 - vUv.y) * 0.55 + vH * 0.15) * s.r;
        float f = 1.0 - exp(-pow(fogD * vFog, 2.0));
        col = mix(col, fogC, f);
        gl_FragColor = vec4(col, s.a * vA * 0.5);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(T.x, Y + T.h - 2, T.z);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.name = 'power-steam';
  return { mesh, U };
}

/* ================= nhà lò ================= */
function reactor(K, D, i) {
  const { x, z, r, h } = D,
    wallTop = h - 19;
  // bệ móng + tường trụ + vòm (elip)
  K.lathe('conc', x, 0, z, [
    [0.01, Y + 3],
    [r + 1.6, Y + 3],
    [r + 1.6, Y - 0.6],
  ], 72);
  const prof = [[r, Y + 3]];
  prof.push([r, Y + wallTop]);
  for (let k = 1; k <= 14; k++) {
    const a = (k / 14) * (Math.PI / 2);
    prof.push([Math.max(0.01, r * Math.cos(a)), Y + wallTop + (h - wallTop) * Math.sin(a)]);
  }
  K.lathe('dome', x, 0, z, prof, 72);
  // vành gờ chân vòm + vành chân tường
  K.lathe('conc', x, 0, z, [
    [r - 0.1, Y + wallTop - 1.4],
    [r + 0.45, Y + wallTop - 1.2],
    [r + 0.45, Y + wallTop + 0.3],
    [r - 0.1, Y + wallTop + 0.6],
  ], 72);
  // 3 trụ đỡ căng cáp (buttress)
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + 0.5;
    K.box('conc', x + Math.cos(a) * (r + 0.55), Y + 3 + (wallTop - 4.4) / 2, z + Math.sin(a) * (r + 0.55), 1.2, wallTop - 4.4, 3, -a);
  }
  // cửa thiết bị (equipment hatch) quay ra ngoài cụm (lò 1 hướng bắc, lò 2 hướng nam) + khoá người
  const ha = i ? Math.PI / 2 : -Math.PI / 2,
    radial = (rr, y, len, rad, key, a = ha) => {
      const g = new THREE.CylinderGeometry(rad, rad, len, 32, 1);
      const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a), 0, Math.sin(a))));
      m.setPosition(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr);
      K.add(key, g, m);
    };
  radial(r + 0.25, Y + 17, 0.8, 5.2, 'conc');
  radial(r + 0.75, Y + 17, 1.2, 4.2, 'steelD');
  radial(r + 0.9, Y + 6.5, 2.2, 1.4, 'steelD', ha + (i ? 0.45 : -0.45));
  // tháp thang bộ ốp tôn sát vỏ lò (góc tây bắc / tây nam, tránh nhà nhiên liệu)
  {
    const sa = ha + (i ? 0.75 : -0.75),
      sx = x + Math.cos(sa) * (r + 2.6),
      sz = z + Math.sin(sa) * (r + 2.6);
    K.box('cladW', sx, Y + (wallTop + 2) / 2, sz, 5.5, wallTop + 2, 6, -sa);
    K.box('conc', sx, Y + wallTop + 2.3, sz, 6.1, 0.6, 6.6, -sa);
    for (let f = 1; f < 9; f++) K.box('win', sx + Math.cos(sa) * 2.78, Y + f * 5 + 0.8, sz + Math.sin(sa) * 2.78, 0.12, 1.6, 2, -sa);
  }
  // đèn báo không trên đỉnh vòm
  K.cyl('steelD', x, Y + h - 0.1, z, 0.25, 0.3, 1.6, 10);
  K.cyl('beacon', x, Y + h + 1.5, z, 0.32, 0.32, 0.45, 12);
}
/** nhà hộp: bệ bê tông + vách (tôn / bê tông) + mái phẳng có tường chắn mái, dải cửa sổ */
function block(K, b, o = {}) {
  const { x0, x1, z0, z1, h } = b;
  const base = o.base ?? 4,
    wallK = o.wall || 'cladW';
  K.boxAt('conc', x0, x1, Y - 0.5, Y + base, z0, z1);
  K.boxAt(wallK, x0 + 0.15, x1 - 0.15, Y + base, Y + h, z0 + 0.15, z1 - 0.15);
  // mái + tường chắn mái
  K.boxAt('conc', x0, x1, Y + h, Y + h + 0.35, z0, z1);
  for (const [a0, a1, c0, c1] of [
    [x0, x1, z0, z0 + 0.3],
    [x0, x1, z1 - 0.3, z1],
    [x0, x0 + 0.3, z0, z1],
    [x1 - 0.3, x1, z0, z1],
  ])
    K.boxAt('conc', a0, a1, Y + h + 0.35, Y + h + 1.2, c0, c1);
  // trụ thép đứng (chia ô vách)
  if (o.ribs !== false)
    for (const [ax, az, bx, bz] of [
      [x0, z0, x1, z0],
      [x0, z1, x1, z1],
      [x0, z0, x0, z1],
      [x1, z0, x1, z1],
    ]) {
      const Ls = Math.hypot(bx - ax, bz - az),
        n = Math.max(1, Math.round(Ls / 7.5));
      for (let k = 0; k <= n; k++) {
        const px = ax + ((bx - ax) * k) / n,
          pz = az + ((bz - az) * k) / n;
        K.boxAt('steelD', px - 0.2, px + 0.2, Y + base, Y + h, pz - 0.2, pz + 0.2);
      }
    }
  // dải cửa sổ
  if (o.win)
    for (const wy of o.win) {
      K.boxAt('win', x0 + 1, x1 - 1, Y + wy, Y + wy + 1.5, z0 - 0.05, z0 + 0.3);
      K.boxAt('win', x0 + 1, x1 - 1, Y + wy, Y + wy + 1.5, z1 - 0.3, z1 + 0.05);
      K.boxAt('win', x0 - 0.05, x0 + 0.3, Y + wy, Y + wy + 1.5, z0 + 1, z1 - 1);
      K.boxAt('win', x1 - 0.3, x1 + 0.05, Y + wy, Y + wy + 1.5, z0 + 1, z1 - 1);
    }
  // khối máy điều hoà trên mái
  if (o.hvac)
    for (let k = 0; k < o.hvac; k++) {
      const cx = x0 + ((k + 1) * (x1 - x0)) / (o.hvac + 1),
        cz = (z0 + z1) / 2;
      K.boxAt('steel', cx - 1.6, cx + 1.6, Y + h + 0.35, Y + h + 2.2, cz - 1.2, cz + 1.2);
      K.cyl('steelD', cx, Y + h + 2.2, cz, 0.7, 0.7, 0.25, 16);
    }
}
function turbineHall(K) {
  const t = L.turbine,
    { x0, x1, z0, z1, h } = t;
  block(K, t, { wall: 'clad', base: 5, win: [h - 8], hvac: 0 });
  // mái dốc 2 bên (tôn) trên mái phẳng + cửa trời
  const xm = (x0 + x1) / 2,
    rise = 2.4;
  for (const sd of [-1, 1]) {
    const w = (x1 - x0) / 2 + 0.6,
      ang = Math.atan2(rise, w);
    const g = boxGeo(Math.hypot(w, rise), 0.25, z1 - z0 + 1.2, 3);
    const m = new THREE.Matrix4().makeRotationZ(sd * -ang);
    m.setPosition(xm + (sd * w) / 2, Y + h + 1.3 + rise / 2, (z0 + z1) / 2);
    K.add('clad', g, m);
  }
  for (let zz = z0 + 8; zz < z1 - 6; zz += 12) K.boxAt('steel', xm - 1.5, xm + 1.5, Y + h + 1.3 + rise, Y + h + 2.6 + rise, zz, zz + 6);
  // cửa cuốn đầu hồi nam + bắc
  for (const zz of [z1, z0]) {
    const sz = zz == z1 ? 1 : -1;
    K.boxAt('steelD', xm - 5, xm + 5, Y, Y + 10, zz - 0.1 * sz, zz + 0.25 * sz);
    K.boxAt('conc', xm - 5.6, xm + 5.6, Y + 10, Y + 10.8, zz - 0.1, zz + 0.45 * sz);
  }
  // ống hơi chính từ nhà hơi -> tua-bin (trên mái nhà nối)
  for (const lk of L.link) {
    const cz = (lk.z0 + lk.z1) / 2;
    for (const dz of [-3, 3]) K.rod('steelD', V(lk.x0 - 2, Y + lk.h + 1.6, cz + dz), V(x0 + 0.5, Y + lk.h + 1.6, cz + dz), 0.7, 14);
  }
}
/** máy biến áp lực: thùng, cánh tản nhiệt, bình dầu phụ, sứ xuyên cao / hạ áp, bể dầu sự cố, tường ngăn cháy */
export function transformer(K, x, z, big, Y = PAD_Y) {
  const s = big ? 1 : 0.7;
  K.boxAt('conc', x - 5.5 * s, x + 5.5 * s, Y - 0.3, Y + 0.45, z - 4.5 * s, z + 4.5 * s);
  K.boxAt('gravel', x - 5.2 * s, x + 5.2 * s, Y + 0.3, Y + 0.38, z - 4.2 * s, z + 4.2 * s);
  K.boxAt('conc', x - 1.8 * s, x + 1.8 * s, Y + 0.3, Y + 0.9, z - 1.5 * s, z + 1.5 * s);
  const tw = 4.2 * s,
    td = 3.0 * s,
    th = 3.6 * s,
    yb = Y + 0.9;
  K.boxAt('tank', x - tw / 2, x + tw / 2, yb, yb + th, z - td / 2, z + td / 2);
  K.boxAt('tank', x - tw / 2 - 0.1, x + tw / 2 + 0.1, yb + th, yb + th + 0.18, z - td / 2 - 0.1, z + td / 2 + 0.1);
  // cánh tản nhiệt 2 bên dọc z
  for (const sd of [-1, 1])
    for (let k = 0; k < 9; k++) {
      const fx = x - tw / 2 + 0.3 + (k * (tw - 0.6)) / 8;
      K.boxAt('tank', fx - 0.05, fx + 0.05, yb + 0.4, yb + th - 0.3, z + sd * (td / 2 + 0.1), z + sd * (td / 2 + 1.3 * s));
    }
  for (const sd of [-1, 1]) K.boxAt('tank', x - tw / 2 + 0.2, x + tw / 2 - 0.2, yb + th - 0.55, yb + th - 0.35, z + sd * (td / 2 + 0.1), z + sd * (td / 2 + 1.3 * s));
  // bình dầu phụ (nằm ngang) trên giá
  const cy = yb + th + 1.3 * s;
  K.add('tank', new THREE.CylinderGeometry(0.45 * s, 0.45 * s, tw * 0.8, 16), new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, cy, z - td / 2 + 0.4));
  for (const dx of [-tw * 0.3, tw * 0.3]) K.boxAt('steelD', x + dx - 0.06, x + dx + 0.06, yb + th, cy, z - td / 2 + 0.34, z - td / 2 + 0.46);
  // sứ xuyên cao áp (3) + hạ áp (3)
  const bush = (bx, bz, hh, rr) => {
    K.cyl('tank', bx, yb + th + 0.18, bz, rr * 1.4, rr * 1.6, 0.4, 12);
    const n = Math.round(hh / 0.28);
    for (let k = 0; k < n; k++) K.cyl('glass', bx, yb + th + 0.58 + k * 0.28, bz, rr * 1.9, rr * 2.1, 0.08, 12), K.cyl('glass', bx, yb + th + 0.66 + k * 0.28, bz, rr, rr, 0.2, 10, true);
    K.cyl('steel', bx, yb + th + 0.58 + n * 0.28, bz, rr * 0.9, rr * 1.2, 0.25, 10);
    return V(bx, yb + th + 0.83 + n * 0.28, bz);
  };
  const hv = [],
    lv = [];
  for (let k = -1; k <= 1; k++) hv.push(bush(x + k * 1.2 * s, z + td * 0.2, big ? 2.6 : 1.6, 0.13));
  for (let k = -1; k <= 1; k++) lv.push(bush(x + k * 1.1 * s, z - td * 0.35, 0.9, 0.16));
  return { hv, lv, top: yb + th };
}

/* ================= trạm cắt 220 kV ================= */
/** cột thép ống + xà (giá thiết bị) */
export function stand(K, x, z, y, hgt) {
  K.boxAt('conc', x - 0.45, x + 0.45, y - 0.3, y + 0.35, z - 0.45, z + 0.45);
  K.cyl('steel', x, y + 0.35, z, 0.16, 0.2, hgt - 0.35, 10);
  K.boxAt('steel', x - 0.35, x + 0.35, y + hgt - 0.12, y + hgt, z - 0.35, z + 0.35);
}
/** trụ sứ cách điện đứng (các thiết bị: máy cắt, dao cách ly, biến dòng) */
export function postIns(K, x, y, z, hh, r = 0.11) {
  const n = Math.round(hh / 0.22);
  K.cyl('glass', x, y, z, r, r, hh, 10, true);
  for (let k = 0; k < n; k++) K.cyl('glass', x, y + 0.05 + k * 0.22, z, r * 2.1, r * 2.3, 0.06, 12);
  K.cyl('steel', x, y + hh, z, r * 1.3, r * 1.3, 0.12, 10);
  return y + hh + 0.12;
}
/** cổng thép giàn (2 cột + dầm) — trục dầm dọc z, từ z0 tới z1 ở x, cao hgt */
export function latticeGantry(K, x, z0, z1, y, hgt, col = 1.2) {
  const legs = (cz) => {
    const pts = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    const P = (k, yy) => V(x + pts[k][0] * col * 0.5, yy, cz + pts[k][1] * col * 0.5);
    for (let k = 0; k < 4; k++) {
      K.beam('steel', P(k, y), P(k, y + hgt), 0.14);
      K.boxAt('conc', x + pts[k][0] * col * 0.5 - 0.35, x + pts[k][0] * col * 0.5 + 0.35, y - 0.4, y + 0.3, cz + pts[k][1] * col * 0.5 - 0.35, cz + pts[k][1] * col * 0.5 + 0.35);
    }
    const n = Math.max(2, Math.round(hgt / 1.6));
    for (let j = 0; j < n; j++) {
      const ya = y + (hgt * j) / n,
        yb = y + (hgt * (j + 1)) / n;
      for (let k = 0; k < 4; k++) {
        K.beam('steel', P(k, ya), P((k + 1) % 4, yb), 0.07);
        K.beam('steel', P(k, yb), P((k + 1) % 4, yb), 0.07);
      }
    }
  };
  legs(z0);
  legs(z1);
  // dầm giàn tam giác
  const n = Math.max(3, Math.round(Math.abs(z1 - z0) / 1.5)),
    yt = y + hgt,
    bw = 0.5 * col;
  const B = (k, zz) => [V(x - bw, yt - 1.1, zz), V(x + bw, yt - 1.1, zz), V(x, yt, zz)][k];
  for (let k = 0; k < 3; k++) K.beam('steel', B(k, z0), B(k, z1), 0.12);
  for (let j = 0; j <= n; j++) {
    const za = z0 + ((z1 - z0) * j) / n,
      zb = z0 + ((z1 - z0) * Math.min(n, j + 1)) / n;
    for (let k = 0; k < 3; k++) K.beam('steel', B(k, za), B((k + 1) % 3, za), 0.06);
    if (j < n) for (let k = 0; k < 3; k++) K.beam('steel', B(k, za), B((k + 1) % 3, zb), 0.06);
  }
  // đỉnh chống sét 2 đầu
  for (const zz of [z0, z1]) K.beam('steel', V(x, yt, zz), V(x, yt + 3.2, zz), 0.1);
}
function switchyard(K, wires, hv) {
  const yd = L.yard;
  K.flat('gravel', [
    [yd.x0, yd.z0],
    [yd.x1, yd.z0],
    [yd.x1, yd.z1],
    [yd.x0, yd.z1],
  ], Y + 0.09);
  const T1 = TOWERS[0];
  // cổng vào (phía tây) cao 14 m + thiết bị theo 6 pha
  latticeGantry(K, yd.x0 + 2, T1.z - 9.5, T1.z + 9.5, Y, 14);
  const phases = [];
  for (const sd of [-1, 1]) for (let lv = 0; lv < 3; lv++) phases.push({ z: T1.z + sd * (1.5 + 3 * lv), sd, lv });
  for (const p of phases) {
    // dao cách ly (2 trụ sứ + lưỡi), máy cắt (trụ sứ cao + buồng dập hồ quang), biến dòng
    const xs = [yd.x0 + 6, yd.x0 + 10, yd.x0 + 14];
    stand(K, xs[0], p.z, Y, 2.6);
    const a = postIns(K, xs[0] - 0.7, Y + 2.6, p.z, 2.1),
      b = postIns(K, xs[0] + 0.7, Y + 2.6, p.z, 2.1);
    K.beam('steel', V(xs[0] - 0.7, a, p.z), V(xs[0] + 0.7, b + 0.1, p.z), 0.08);
    stand(K, xs[1], p.z, Y, 2.4);
    const cb = postIns(K, xs[1], Y + 2.4, p.z, 3.4, 0.16);
    K.cyl('tank', xs[1], cb, p.z, 0.32, 0.32, 0.9, 12);
    K.boxAt('tank', xs[1] - 0.4, xs[1] + 0.4, Y + 0.35, Y + 1.6, p.z - 0.4, p.z + 0.4);
    stand(K, xs[2], p.z, Y, 2.4);
    const ct = postIns(K, xs[2], Y + 2.4, p.z, 2.6, 0.14);
    K.cyl('tank', xs[2], ct, p.z, 0.36, 0.28, 0.8, 12);
    // dây nối mềm giữa thiết bị (võng nhẹ)
    const g0 = V(yd.x0 + 2, Y + 13.5 - p.lv * 0.0, p.z),
      p1 = V(xs[0] - 0.7, a + 0.1, p.z),
      p2 = V(xs[1], cb + 0.9, p.z),
      p3 = V(xs[2], ct + 0.8, p.z),
      t1 = attach(T1, p.sd, p.lv, Y);
    wires.push([g0, p1, 0.4], [V(xs[0] + 0.7, b + 0.1, p.z), p2, 0.15], [p2, p3, 0.12], [p3, t1, 1.2]);
  }
  // hàng rào lưới riêng quanh trạm + biển
  // dây từ sứ cao áp máy biến áp chính lên cổng vào
  hv.forEach((set, i) => {
    set.forEach((b, k) => {
      const lv = k,
        sd = i == 0 ? -1 : 1;
      wires.push([b, V(yd.x0 + 2, Y + 13.5, T1.z + sd * (1.5 + 3 * lv)), 1.5]);
    });
  });
}

/* ================= nền, tường kè, tường chắn ================= */
function padEdges(K, colliders) {
  const S = PLANT_SLAB,
    n = S.length;
  const pts = S.concat([S[0]]);
  // nền bê tông (mặt) + viền
  K.flat('slab', S, Y + 0.03);
  // tường quanh mép: đào (đất cao hơn nền) -> tường chắn tới +5 m; đắp / biển -> tường kè từ đáy lên lan can +1.1
  const out = (x, z) => {
    // điểm ngay ngoài mép (0.8 m) theo pháp tuyến gần nhất: dùng đất tự nhiên
    return nat(x, z);
  };
  const yb = (x, z) => {
    const h = out(x, z);
    return h > Y ? Y - 0.6 : Math.min(h, Y) - 1.5;
  };
  const yt = (x, z) => {
    if (inGap(x, z)) return yb(x, z); // chừa lối đường + ray
    const h = out(x, z);
    return h > Y ? Math.min(h, Y + PLANT_WALL) + 0.35 : Y + 1.1;
  };
  K.wall('conc', pts, yb, yt, 0.9, 2.5);
  // kè đá hộc chắn sóng ở chân tường phía biển (mái nghiêng từ +2.6 xuống đáy, rộng 7 m)
  for (let i = 0; i < n; i++) {
    const a = S[i],
      b = S[(i + 1) % n],
      Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
      tx = (b[0] - a[0]) / Ls,
      tz = (b[1] - a[1]) / Ls,
      nx = tz,
      nz = -tx; // pháp tuyến ra ngoài (đa giác theo chiều kim đồng hồ khi z nam)
    const m = Math.ceil(Ls / 4);
    const pos = [],
      uv = [];
    for (let k = 0; k < m; k++) {
      const s0 = (k / m) * Ls,
        s1 = ((k + 1) / m) * Ls;
      const P0 = [a[0] + tx * s0, a[1] + tz * s0],
        P1 = [a[0] + tx * s1, a[1] + tz * s1];
      const h0 = nat(P0[0] + nx * 4, P0[1] + nz * 4),
        h1 = nat(P1[0] + nx * 4, P1[1] + nz * 4);
      if (h0 > 2 && h1 > 2) continue;
      const q = (P, d, y) => [P[0] + nx * d, y, P[1] + nz * d];
      const A0 = q(P0, 0.5, Y - 4.4),
        A1 = q(P1, 0.5, Y - 4.4),
        B0 = q(P0, 8, Math.min(-3, h0)),
        B1 = q(P1, 8, Math.min(-3, h1));
      for (const v of [A0, B1, B0, A0, A1, B1]) pos.push(...v), uv.push((v[0] * tx + v[2] * tz) / 5, (v[1] + Math.hypot(v[0] - A0[0], v[2] - A0[2])) / 5);
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      K.add('rock', g);
    }
  }
  // va chạm mép nền (tường kè / tường chắn)
  for (let i = 0; i < n; i++) {
    const a = S[i],
      b = S[(i + 1) % n],
      Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
      m = Math.ceil(Ls / 2);
    let run = null;
    for (let k = 0; k <= m; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / m,
        z = a[1] + ((b[1] - a[1]) * k) / m,
        g = inGap(x, z) || k == m;
      if (!g && !run) run = [x, z];
      if (g && run) {
        colliders.segs.push({ ax: run[0], az: run[1], bx: x, bz: z, r: 0.45 });
        run = null;
      }
    }
  }
}
/** lối vào nền (cổng chính, cổng ray): không dựng tường mép */
const inGap = (x, z) => [L.gate, L.railGate].some((G) => Math.abs(x - G.x) < 6.5 && Math.abs(z - G.z) < 9);

/* ================= hàng rào song thép ================= */
export function palisade(group, F, y, colliders, gaps = []) {
  const pales = [],
    posts = [],
    rails = [];
  const n = F.length;
  for (let i = 0; i < n; i++) {
    const a = F[i],
      b = F[(i + 1) % n],
      Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
      tx = (b[0] - a[0]) / Ls,
      tz = (b[1] - a[1]) / Ls;
    let open = false,
      runA = null;
    const flush = (s) => {
      if (runA == null) return;
      rails.push([a[0] + tx * runA, a[1] + tz * runA, a[0] + tx * s, a[1] + tz * s]);
      runA = null;
    };
    for (let s = 0; s <= Ls; s += 0.2) {
      const x = a[0] + tx * s,
        z = a[1] + tz * s;
      const g = gaps.some((G) => Math.abs(x - G.x) < G.hw && Math.abs(z - G.z) < 6.5); // rào chạy cách tâm cổng 4.2 m (z −58.8): trước chắn ngang lối vào đường Hòn Tây
      if (g) {
        flush(s);
        open = true;
        continue;
      }
      if (runA == null) runA = s;
      pales.push([x, z, Math.atan2(tz, tx)]);
      if (Math.round(s / 0.2) % 13 == 0) posts.push([x, z]);
    }
    flush(Ls);
  }
  // song thép (instanced): thanh dẹt 70 x 20 mm, đầu nhọn 3 chạc (đơn giản hoá bằng đầu vát)
  const pg = boxGeo(0.07, 2.4, 0.022, 1);
  pg.translate(0, 1.2, 0);
  const im = new THREE.InstancedMesh(pg, mat('steel'), pales.length);
  const m4 = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0);
  pales.forEach(([x, z, a], i) => {
    q.setFromAxisAngle(up, -a);
    m4.compose(new THREE.Vector3(x, typeof y == 'function' ? y(x, z) : y, z), q, new THREE.Vector3(1, 0.97 + ((i * 7919) % 13) * 0.004, 1));
    im.setMatrixAt(i, m4);
  });
  im.castShadow = false;
  im.receiveShadow = true;
  im.name = 'power-fence';
  group.add(im);
  const K = makeKit();
  const yy = (x, z) => (typeof y == 'function' ? y(x, z) : y);
  for (const [x, z] of posts) K.boxAt('steelD', x - 0.05, x + 0.05, yy(x, z) - 0.1, yy(x, z) + 2.55, z - 0.05, z + 0.05);
  for (const [ax, az, bx, bz] of rails) {
    for (const h of [0.35, 2.05]) K.beam('steelD', V(ax, yy(ax, az) + h, az), V(bx, yy(bx, bz) + h, bz), 0.05, 0.05);
    colliders.segs.push({ ax, az, bx, bz, r: 0.1 });
  }
  K.build(group, { shadow: false });
}

/* ================= kênh lấy nước + cầu ống xả ================= */
function seaWorks(K, colliders) {
  const { a, b, w } = L.intake;
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    Ls = Math.hypot(dx, dz),
    tx = dx / Ls,
    tz = dz / Ls,
    nx = -tz,
    nz = tx;
  const x0 = a[0] - tx * 3; // bắt đầu từ mép nền
  // hai tường kênh (đỉnh +3.6), lối đi trên tường bắc + lan can
  for (const sd of [-1, 1]) {
    const p0 = [x0 + nx * sd * (w / 2), a[1] + nz * sd * (w / 2)],
      p1 = [b[0] + nx * sd * (w / 2), b[1] + nz * sd * (w / 2)];
    K.wall('conc', [p0, p1], (x, z) => Math.min(-2, nat(x, z)) - 1, () => 3.6, 1.6, 4);
    for (const s of [0, 0.4]) K.beam('steelD', V(p0[0], 3.6 + 0.6 + s * 1.2, p0[1] + sd * 0.6), V(p1[0], 3.6 + 0.6 + s * 1.2, p1[1] + sd * 0.6), 0.05);
    for (let k = 0; k <= Ls; k += 2.5) K.boxAt('steelD', p0[0] + tx * k - 0.03, p0[0] + tx * k + 0.03, 3.6, 4.7, p0[1] + sd * 0.6 - 0.03, p0[1] + sd * 0.6 + 0.03);
    colliders.segs.push({ ax: p0[0], az: p0[1], bx: p1[0], bz: p1[1], r: 0.8 });
  }
  // đầu thu nước: khung bê tông + song chắn rác + cầu trục nhỏ
  const hx = b[0],
    hz = b[1];
  K.boxAt('conc', hx - 1.5, hx + 1.5, -6, 4.6, hz - w / 2 - 1.5, hz + w / 2 + 1.5);
  for (let k = -w / 2 + 0.4; k < w / 2; k += 0.35) K.boxAt('steelD', hx - 1.7, hx - 1.55, -5, 3.4, hz + k - 0.03, hz + k + 0.03);
  K.boxAt('conc', hx - 1.5, hx + 1.5, 4.6, 5.2, hz - w / 2 - 1.5, hz + w / 2 + 1.5);
  for (const sd of [-1, 1]) K.boxAt('steel', hx - 0.2, hx + 0.2, 5.2, 9.5, hz + sd * (w / 2 + 0.6) - 0.2, hz + sd * (w / 2 + 0.6) + 0.2);
  K.boxAt('steel', hx - 0.35, hx + 0.35, 9.5, 10.2, hz - w / 2 - 1, hz + w / 2 + 1);
  K.boxAt('tank', hx - 0.6, hx + 0.6, 8.6, 9.5, hz - 1, hz + 1);
  // cầu ống xả: cọc, dầm, 2 ống thép, đầu xả
  {
    const { a: A, b: B } = L.outfall;
    const ox = B[0] - A[0],
      oz = B[1] - A[1],
      OL = Math.hypot(ox, oz),
      ux = ox / OL,
      uz = oz / OL,
      px = -uz,
      pz = ux;
    const s0 = -3;
    for (let s = s0 + 6; s <= OL; s += 9)
      for (const sd of [-1, 1]) {
        const x = A[0] + ux * s + px * sd * 2.4,
          z = A[1] + uz * s + pz * sd * 2.4;
        K.cyl('conc', x, Math.min(-2, nat(x, z)) - 1, z, 0.45, 0.45, 3.6 - Math.min(-2, nat(x, z)) + 1, 14);
      }
    const P = (s, d, y) => V(A[0] + ux * s + px * d, y, A[1] + uz * s + pz * d);
    for (let s = s0; s < OL; s += 9) K.beam('conc', P(s + 3, -3, 3.4), P(s + 3, 3, 3.4), 0.6, 0.6);
    for (const sd of [-1, 1]) K.beam('conc', P(s0, sd * 2.4, 3.9), P(OL, sd * 2.4, 3.9), 0.7, 0.5);
    for (const sd of [-1, 1]) K.rod('steelD', P(s0, sd * 1.1, 4.9), P(OL - 1, sd * 1.1, 4.9), 0.85, 16);
    for (const sd of [-1, 1]) K.rod('steelD', P(OL - 1, sd * 1.1, 4.9), P(OL + 2, sd * 1.1, -2), 0.85, 16);
    K.boxAt('conc', B[0] - 3, B[0] + 3, -4, 1.2, B[1] - 3, B[1] + 3);
  }
}

/* ================= đường nội bộ, đèn, biển ================= */
function roads(K) {
  for (const r of L.roads) {
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
        tx = (b[0] - a[0]) / Ls,
        tz = (b[1] - a[1]) / Ls,
        nx = -tz,
        nz = tx,
        h = r.w / 2,
        e = h; // kéo dài qua nút
      const p = (s, d) => [a[0] + tx * s + nx * d, a[1] + tz * s + nz * d];
      K.flat('asph', [p(-e * (i == 1 ? 0 : 1), -h), p(Ls + e, -h), p(Ls + e, h), p(-e * (i == 1 ? 0 : 1), h)], Y + 0.09);
      // vạch giữa đứt + vạch mép
      for (let s = 2; s < Ls - 2; s += 6) K.flat('white', [p(s, -0.07), p(s + 3, -0.07), p(s + 3, 0.07), p(s, 0.07)], Y + 0.115, 1);
      for (const d of [-h + 0.35, h - 0.35]) K.flat('white', [p(0, d - 0.06), p(Ls, d - 0.06), p(Ls, d + 0.06), p(0, d + 0.06)], Y + 0.115, 1);
    }
  }
}
export function lampPole(K, x, z, yaw, hgt = 9, y0 = Y) {
  K.boxAt('conc', x - 0.3, x + 0.3, y0 - 0.2, y0 + 0.45, z - 0.3, z + 0.3);
  K.cyl('steelD', x, y0 + 0.45, z, 0.07, 0.11, hgt - 0.45, 10);
  const ax = Math.cos(yaw) * 1.4,
    az = Math.sin(yaw) * 1.4;
  K.beam('steelD', V(x, y0 + hgt - 0.2, z), V(x + ax, y0 + hgt + 0.15, z + az), 0.07);
  K.box('steelD', x + ax, y0 + hgt + 0.1, z + az, 0.7, 0.16, 0.32, -yaw);
  K.box('lamp', x + ax, y0 + hgt + 0.0, z + az, 0.6, 0.05, 0.26, -yaw);
}

/* ================= dựng toàn nhà máy ================= */
export function buildPlant() {
  const group = new THREE.Group(),
    detail = new THREE.Group(),
    colliders = { segs: [], circles: [] },
    wires = [],
    lights = [],
    lampPts = [];
  group.name = 'power-plant';
  detail.name = 'power-plant-detail';
  const K = makeKit(), // khối lớn (đổ bóng)
    D = makeKit(); // chi tiết nhỏ (chỉ hiện khi gần)
  padEdges(K, colliders);
  L.domes.forEach((d, i) => {
    reactor(K, d, i);
    colliders.circles.push({ x: d.x, z: d.z, r: d.r + 1.6, y: Y + d.h });
  });
  // nhà phụ trợ + ống thông gió (cao 75 m, sọc đỏ trắng phần đỉnh, đèn báo không)
  block(K, L.aux, { wall: 'conc', base: 2, win: [6, 12, 18], hvac: 3, ribs: false });
  {
    const sx = (L.aux.x0 + L.aux.x1) / 2 + 6,
      sz = (L.aux.z0 + L.aux.z1) / 2,
      y0 = Y + L.aux.h + 0.35,
      top = Y + 75;
    K.cyl('steel', sx, y0, sz, 1.5, 1.7, top - 12 - y0, 24);
    for (let k = 0; k < 4; k++) K.cyl(k % 2 ? 'white' : 'red', sx, top - 12 + k * 3, sz, 1.5, 1.5, 3, 24);
    K.cyl('steelD', sx, top, sz, 1.62, 1.62, 0.4, 24);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      K.beam('steel', V(sx + Math.cos(a) * 6, y0, sz + Math.sin(a) * 6), V(sx + Math.cos(a) * 1.6, top - 20, sz + Math.sin(a) * 1.6), 0.25);
      K.cyl('beacon', sx + Math.cos(a) * 1.7, top - 0.6, sz + Math.sin(a) * 1.7, 0.18, 0.18, 0.35, 10);
    }
    colliders.circles.push({ x: sx, z: sz, r: 1.8, y: top });
  }
  for (const f of L.fuel) block(K, f, { wall: 'cladW', base: 6, win: [14], hvac: 1 });
  for (const lk of L.link) block(K, lk, { wall: 'conc', base: 2, win: [5, 11], ribs: false });
  turbineHall(K);
  {
    const t = L.turbine;


    group.add(signMesh('name', 'NHÀ MÁY ĐIỆN HẠT NHÂN HÒN TÂY', 26, 3.2, (t.x0 + t.x1) / 2, Y + t.h - 3.5, t.z1 + 0.32, 0));
  }
  // máy biến áp chính + tự dùng, tường ngăn cháy, thanh dẫn kín từ nhà tua-bin
  const hvSets = [];
  L.xfmr.forEach((x, i) => {
    const r = transformer(D, x.x, x.z, x.main);
    if (x.main) hvSets.push(r.hv);
    colliders.segs.push({ ax: x.x - 4, az: x.z - 3, bx: x.x + 4, bz: x.z - 3, r: 0.5 }, { ax: x.x - 4, az: x.z + 3, bx: x.x + 4, bz: x.z + 3, r: 0.5 });
    // thanh dẫn pha cách ly (3 ống tròn) vượt đường nội bộ
    for (let k = -1; k <= 1; k++) {
      const px = x.x + k * 1.1 * (x.main ? 1 : 0.7);
      const ya = Y + 12.5;
      D.rod('steelD', V(px, ya, L.turbine.z1), V(px, ya, x.z - 2.5), 0.42, 14);
      D.rod('steelD', V(px, ya, x.z - 2.5), V(px, r.lv[k + 1].y + 0.2, x.z - 2.5), 0.42, 14);
      D.rod('steelD', V(px, r.lv[k + 1].y + 0.2, x.z - 2.5), r.lv[k + 1], 0.3, 12);
    }
    for (const zz of [L.turbine.z1 + 4, x.z - 8.5]) {
      D.boxAt('steel', x.x - 2.6, x.x - 2.3, Y, Y + 12.1, zz - 0.15, zz + 0.15);
      D.boxAt('steel', x.x + 2.3, x.x + 2.6, Y, Y + 12.1, zz - 0.15, zz + 0.15);
      D.boxAt('steel', x.x - 2.6, x.x + 2.6, Y + 11.8, Y + 12.1, zz - 0.15, zz + 0.15);
    }
    if (i < L.xfmr.length - 1) {
      const wx = (x.x + L.xfmr[i + 1].x) / 2;
      K.boxAt('conc', wx - 0.2, wx + 0.2, Y, Y + 9, x.z - 5, x.z + 5);
      colliders.segs.push({ ax: wx, az: x.z - 5, bx: wx, bz: x.z + 5, r: 0.3 });
    }
  });
  switchyard(D, wires, hvSets);
  // tháp giải nhiệt + hơi
  const steam = [];
  for (const T of L.towers) {
    coolingTower(K, T);
    colliders.circles.push({ x: T.x, z: T.z, r: T.r + 1, y: Y + T.h });
    const s = steamPlume(T);
    group.add(s.mesh);
    steam.push(s);
  }
  // nhà hành chính (3 tầng, cửa kính) + mái sảnh
  {
    const a = L.admin;
    block(K, a, { wall: 'conc', base: 1, win: [1.6, 5.6, 9.6], hvac: 2, ribs: false });
    K.boxAt('conc', a.x1 - 14, a.x1 - 4, Y + 4, Y + 4.4, a.z1, a.z1 + 4.5);
    for (const xx of [a.x1 - 13.6, a.x1 - 4.4]) K.cyl('steelD', xx, Y, a.z1 + 4.1, 0.15, 0.15, 4, 10);
    group.add(signMesh('name', 'TOÀ NHÀ ĐIỀU HÀNH', 9, 1.2, a.x1 - 9, Y + 5.2, a.z1 + 4.52, 0));
  }
  // chốt bảo vệ + barie ở cổng chính
  {
    const g = L.guard;
    K.boxAt('conc', g.x - 2.5, g.x + 2.5, Y, Y + 0.4, g.z - 2, g.z + 2);
    K.boxAt('cladW', g.x - 2.2, g.x + 2.2, Y + 0.4, Y + 3.2, g.z - 1.7, g.z + 1.7);
    K.boxAt('win', g.x - 2.25, g.x + 2.25, Y + 1.5, Y + 2.6, g.z - 1.2, g.z + 1.2);
    K.boxAt('roofM', g.x - 3, g.x + 3, Y + 3.2, Y + 3.45, g.z - 2.5, g.z + 2.5);
    D.boxAt('steelD', g.x - 3.6, g.x - 3.2, Y, Y + 1.1, L.gate.z - 0.2, L.gate.z + 0.2);
    for (let k = 0; k < 6; k++) D.boxAt(k % 2 ? 'white' : 'red', g.x - 3.4 - (k + 1) * 1.15, g.x - 3.4 - k * 1.15, Y + 0.95, Y + 1.05, L.gate.z - 0.05, L.gate.z + 0.05);
    colliders.segs.push({ ax: g.x - 2.5, az: g.z - 2, bx: g.x + 2.5, bz: g.z - 2, r: 0.2 }, { ax: g.x - 2.5, az: g.z + 2, bx: g.x + 2.5, bz: g.z + 2, r: 0.2 }, { ax: g.x - 2.5, az: g.z - 2, bx: g.x - 2.5, bz: g.z + 2, r: 0.2 }, { ax: g.x + 2.5, az: g.z - 2, bx: g.x + 2.5, bz: g.z + 2, r: 0.2 });
  }
  // trạm bơm nước làm mát
  block(K, L.pump, { wall: 'cladW', base: 3, win: [5], hvac: 0 });
  // ga hàng: sân hàng cao 1.1 m, mái che, kho, dốc lên ở đầu nam, biển ga
  {
    const f = L.freight,
      yt = Y + f.deck;
    K.boxAt('conc', f.x1 - 7, f.x1, Y - 0.3, yt - 0.06, f.z0, f.z1);
    K.boxAt('slab', f.x1 - 7, f.x1, yt - 0.06, yt, f.z0, f.z1);
    K.boxAt('white', f.x1 - 0.5, f.x1 - 0.2, yt, yt + 0.005, f.z0, f.z1);
    // dốc ở đầu nam (z1 -> z1 + 6)
    {
      const g = boxGeo(7, 0.2, Math.hypot(6, f.deck), 4);
      const m = new THREE.Matrix4().makeRotationX(Math.atan2(f.deck, 6));
      m.setPosition(f.x1 - 3.5, Y + f.deck / 2 - 0.05, f.z1 + 3);
      K.add('slab', g, m);
    }
    // mái che sân hàng
    for (let zz = f.z0 + 3; zz <= f.z1 - 3; zz += 9) {
      K.cyl('steelD', f.x1 - 5.8, yt, zz, 0.16, 0.16, 5.6, 10);
      K.beam('steelD', V(f.x1 - 6.2, yt + 5.6, zz), V(f.x1 + 1.5, yt + 6.0, zz), 0.25, 0.4);
    }
    K.boxAt('roofM', f.x1 - 6.6, f.x1 + 1.6, yt + 6.05, yt + 6.2, f.z0 + 1, f.z1 - 1);
    // kho hàng phía tây sân
    const k0 = f.x1 - 7;
    K.boxAt('conc', k0 - 16, k0, Y - 0.3, yt, f.z0 + 8, f.z1 - 14);
    K.boxAt('cladW', k0 - 15.8, k0 - 0.2, yt, yt + 8, f.z0 + 8.2, f.z1 - 14.2);
    {
      const w = 8.6,
        rise = 1.6,
        ang = Math.atan2(rise, w);
      for (const sd of [-1, 1]) {
        const g = boxGeo(Math.hypot(w, rise), 0.2, f.z1 - f.z0 - 21, 3),
          m = new THREE.Matrix4().makeRotationZ(sd * -ang);
        m.setPosition(k0 - 8 + (sd * w) / 2, yt + 8 + rise / 2, (f.z0 + 8 + f.z1 - 14) / 2);
        K.add('roofM', g, m);
      }
    }
    for (let zz = f.z0 + 14; zz < f.z1 - 18; zz += 10) K.boxAt('steelD', k0 - 0.1, k0 + 0.08, yt, yt + 4.2, zz, zz + 4);
    group.add(signMesh('sub', 'GA HÀNG NHÀ MÁY ĐIỆN HÒN TÂY', 10, 1.3, f.x1 - 2, yt + 5.0, f.z1 - 2.95, 0));
    // thùng chở hàng nặng trên sân (khung + bồn)
    for (const zz of [f.z0 + 12, f.z0 + 22]) {
      D.boxAt('steelD', f.x1 - 5.6, f.x1 - 2.2, yt, yt + 0.35, zz - 2.6, zz + 2.6);
      D.add('tank', new THREE.CylinderGeometry(1.2, 1.2, 4.6, 20), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(f.x1 - 3.9, yt + 1.55, zz));
    }
    colliders.segs.push({ ax: k0 - 16, az: f.z0 + 8, bx: k0 - 16, bz: f.z1 - 14, r: 0.3 }, { ax: k0 - 16, az: f.z0 + 8, bx: k0, bz: f.z0 + 8, r: 0.3 }, { ax: k0 - 16, az: f.z1 - 14, bx: k0, bz: f.z1 - 14, r: 0.3 });
  }
  seaWorks(K, colliders);
  roads(K);
  // va chạm khối nhà (tường ngoài)
  for (const b of [L.turbine, L.aux, ...L.fuel, ...L.link, L.admin, L.pump]) {
    const c = [
      [b.x0, b.z0],
      [b.x1, b.z0],
      [b.x1, b.z1],
      [b.x0, b.z1],
    ];
    for (let i = 0; i < 4; i++) colliders.segs.push({ ax: c[i][0], az: c[i][1], bx: c[(i + 1) % 4][0], bz: c[(i + 1) % 4][1], r: 0.3 });
  }
  // đèn đường nội bộ + đèn quanh rào
  for (const r of L.roads)
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1],
        b = r.pts[i],
        Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
        tx = (b[0] - a[0]) / Ls,
        tz = (b[1] - a[1]) / Ls;
      for (let s = 10; s < Ls; s += 24) {
        const x = a[0] + tx * s - tz * (r.w / 2 + 0.9),
          z = a[1] + tz * s + tx * (r.w / 2 + 0.9);
        lampPole(D, x, z, Math.atan2(tx, -tz));
        lampPts.push([x, z]);
        colliders.circles.push({ x, z, r: 0.2, y: Y + 9 });
      }
    }
  {
    const F = growPoly(PLANT_SLAB, -3);
    for (let i = 0; i < F.length; i++) {
      const a = F[i],
        b = F[(i + 1) % F.length],
        Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
        tx = (b[0] - a[0]) / Ls,
        tz = (b[1] - a[1]) / Ls;
      for (let s = 15; s < Ls - 5; s += 32) {
        const x = a[0] + tx * s,
          z = a[1] + tz * s;
        if (Math.abs(x - L.gate.x) < 8 && Math.abs(z - L.gate.z) < 8) continue;
        lampPole(D, x, z, Math.atan2(tz, tx) + Math.PI / 2, 8);
      }
    }
  }
  // đèn chiếu thật (bể đèn lightpool tự nhận): cổng, trạm cắt, ga hàng, máy biến áp
  for (const [x, y, z, c] of [
    [L.gate.x + 4, Y + 8, L.gate.z - 4, 0xffd7a0],
    [(L.yard.x0 + L.yard.x1) / 2, Y + 10, (L.yard.z0 + L.yard.z1) / 2, 0xe8f0ff],
    [L.freight.x1 - 3, Y + 7, (L.freight.z0 + L.freight.z1) / 2, 0xffd7a0],
    [-2926, Y + 9, -114, 0xe8f0ff],
  ]) {
    const pl = new THREE.PointLight(c, 0, 38, 2);
    pl.position.set(x, y, z);
    group.add(pl);
    lights.push(pl);
  }
  // biển cảnh báo: phóng xạ ở cổng + dọc rào; điện cao thế ở trạm cắt / máy biến áp
  {
    const F = growPoly(PLANT_SLAB, -1.75);
    for (let i = 0; i < F.length; i++) {
      const a = F[i],
        b = F[(i + 1) % F.length],
        Ls = Math.hypot(b[0] - a[0], b[1] - a[1]),
        tx = (b[0] - a[0]) / Ls,
        tz = (b[1] - a[1]) / Ls;
      for (let s = 30; s < Ls - 10; s += 55) {
        const x = a[0] + tx * s,
          z = a[1] + tz * s;
        if (Math.abs(x - L.gate.x) < 10 && Math.abs(z - L.gate.z) < 10) continue;
        // mặt biển hướng ra ngoài rào
        detail.add(signMesh('rad', '', 0.9, 0.68, x + tz * 0.08, Y + 1.5, z - tx * 0.08, Math.atan2(tz, -tx)));
      }
    }
    const g = L.gate;
    group.add(signMesh('rad', '', 1.6, 1.2, g.x + 6.5, Y + 2.2, g.z + 3.2, 0));
    group.add(signMesh('name', 'NHÀ MÁY ĐIỆN HẠT NHÂN HÒN TÂY', 7, 0.9, g.x - 7.5, Y + 3.4, g.z + 3.2, 0));
    for (const xx of [g.x - 10.8, g.x - 4.2]) D.cyl('steelD', xx, Y, g.z + 3.15, 0.08, 0.08, 3.9, 10);
    D.cyl('steelD', g.x + 6.5, Y, g.z + 3.15, 0.06, 0.06, 2.9, 10);
    detail.add(signMesh('hv', '', 1, 0.75, L.yard.x1 + 0.3, Y + 1.6, (L.yard.z0 + L.yard.z1) / 2, Math.PI / 2));
    detail.add(signMesh('hv', 'ĐIỆN CAO THẾ 22 kV', 1, 0.75, -2926, Y + 1.6, -99.4, 0));
  }
  // hàng rào song thép quanh nền (chừa cổng chính + cổng ray)
  palisade(detail, growPoly(PLANT_SLAB, -1.8), Y, colliders, [
    { x: L.gate.x, z: L.gate.z, hw: 6 },
    { x: L.railGate.x, z: L.railGate.z, hw: 6.5 },
  ]);
  // cổng trượt (mở) cạnh 2 lối
  for (const G of [L.gate, L.railGate]) {
    const x = G.x + (G === L.gate ? -7 : 7);
    for (const xx of [x - 6, x + 6]) D.boxAt('steelD', xx - 0.1, xx + 0.1, Y, Y + 2.6, G.z - 2.8, G.z - 2.6);
    D.beam('steelD', V(x - 6, Y + 2.4, G.z - 2.7), V(x + 6, Y + 2.4, G.z - 2.7), 0.08);
    D.beam('steelD', V(x - 6, Y + 0.3, G.z - 2.7), V(x + 6, Y + 0.3, G.z - 2.7), 0.08);
    for (let k = -5.8; k <= 5.8; k += 0.25) D.boxAt('steel', x + k - 0.02, x + k + 0.02, Y + 0.3, Y + 2.4, G.z - 2.72, G.z - 2.68);
  }
  const big = K.build(group);
  D.build(detail, { shadow: true, noShadow: ['glass', 'white', 'lamp'] });
  group.add(detail);
  return { group, detail, colliders, wires, steam, lights, lampPts, big };
}

/** bóng gộp thô (ở xa): vỏ lò, tháp giải nhiệt, khối nhà — 1 draw */
export function plantProxy() {
  const K = makeKit();
  for (const d of L.domes) {
    const prof = [[d.r, Y]];
    for (let k = 0; k <= 6; k++) {
      const a = (k / 6) * (Math.PI / 2);
      prof.push([Math.max(0.01, d.r * Math.cos(a)), Y + d.h - 19 + 19 * Math.sin(a)]);
    }
    K.lathe('shell', d.x, 0, d.z, prof, 20);
  }
  for (const T of L.towers) {
    const prof = [];
    for (let i = 0; i <= 6; i++) {
      const y = 4 + ((T.h - 4) * i) / 6;
      prof.push([towerR(T, y), Y + y]);
    }
    K.lathe('shell', T.x, 0, T.z, prof, 20);
  }
  for (const b of [L.turbine, L.aux, ...L.fuel, ...L.link, L.admin, L.pump]) K.boxAt('shell', b.x0, b.x1, Y, Y + b.h + 1, b.z0, b.z1);
  const g = new THREE.Group();
  K.build(g, { shadow: false });
  return g;
}
/** cập nhật hơi nước (gió, ánh sáng theo mặt trời / sương) */
export function updateSteam(steam, t, day, fog) {
  for (const s of steam) {
    s.U.t.value = t;
    s.U.lit.value.setRGB(0.25 + 0.85 * day, 0.27 + 0.85 * day, 0.32 + 0.82 * day);
    s.U.shade.value.setRGB(0.12 + 0.5 * day, 0.13 + 0.53 * day, 0.17 + 0.56 * day);
    if (fog) {
      s.U.fogC.value.copy(fog.color);
      s.U.fogD.value = fog.density;
    }
    const w = 0.55 + 0.25 * Math.sin(WIND.value * 0.05);
    s.U.wind.value.set(w, 0.3 + 0.1 * Math.sin(WIND.value * 0.031));
  }
}
export { polyDist };
