/* Bãi tắm (bãi cát dài nhất phía nam đảo chính, có dừa): 8 bộ ghế nằm gỗ teak đệm vải + ô dù vải sọc + bàn nhỏ + khăn tắm.
 * Xếp một hàng hơi so le trên dải cát khô (cao độ ~1.45 m), ghế quay ra biển theo hướng dốc bãi, ô nghiêng nhẹ, vải ô lay theo gió.
 * Texture CC0: Teak Veneer (khung ghế, cán ô), Cotton Jersey (đệm), Stretch Poplin (vân vải ô), Terry Cloth (khăn);
 * model CC0: Side Table 01 (bàn). Hình ghế / ô / khăn dựng bằng code. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hAt, meshH } from './terrain.js';
import { CLEAR_CIRCLES } from './route.js';
import { DRESS_MODELS, DRESS_SPOTS } from './dressing.js';
import { matte, pbr, pbrMat } from './props.js';
import { WIND } from './util.js';
import { mulberry32, rngKit } from './rng.js';

if (!DRESS_MODELS.includes('side_table_01')) DRESS_MODELS.push('side_table_01');

/** Các bộ: tâm (x,z), hướng ra biển (nx,nz), cao độ; tính một lần lúc nạp module */
export const BEACH_SETS = (() => {
  const K = rngKit(mulberry32(2207)),
    out = [];
  for (let i = 0; i < 8; i++) {
    const x = 156 + i * 8 + K.r(-0.8, 0.8);
    // chỗ cát khô ~1.45 m, so le ra / vào 0.7 m
    let z = 150;
    while (z < 185 && hAt(x, z) > 1.45) z += 0.1;
    const e = 0.6,
      gx = (hAt(x + e, z) - hAt(x - e, z)) / (2 * e),
      gz = (hAt(x, z + e) - hAt(x, z - e)) / (2 * e),
      g = Math.hypot(gx, gz) || 1,
      nx = -gx / g,
      nz = -gz / g,
      st = (i % 2 ? 0.7 : -0.5) + K.r(-0.2, 0.2);
    out.push({ x: x + nx * st, z: z + nz * st, nx, nz, seed: 100 + i * 17 });
  }
  return out;
})();
export const BEACH_C = (() => {
  const S = BEACH_SETS;
  return { x: S.reduce((s, p) => s + p.x, 0) / S.length, z: S.reduce((s, p) => s + p.z, 0) / S.length };
})();
// để trống cây / cỏ / đá quanh mỗi bộ (dừa ngoài vòng vẫn giữ)
for (const S of BEACH_SETS) CLEAR_CIRCLES.push({ x: S.x, z: S.z, r: 2.9 });

/** bàn nhỏ: model CC0 đặt qua dressing (đặt ở cao độ mặt cát) */
for (const S of BEACH_SETS) {
  const yaw = Math.atan2(-S.nz, S.nx),
    // bàn giữa hai ghế, phía đầu ghế
    lx = -0.55,
    lz = 0,
    x = S.x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
    z = S.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
  DRESS_SPOTS.push({ id: 'side_table_01', x, y: meshH(x, z) - 0.02, z, rot: yaw + 0.2, s: 1, collide: 0.3 });
}

const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---------- vải ô: sọc theo múi (canvas) ---------- */
function stripeTex(cols, n = 8) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 8;
  const g = c.getContext('2d');
  for (let i = 0; i < n * 2; i++) {
    g.fillStyle = cols[i % cols.length];
    g.fillRect((i / (n * 2)) * 512, 0, 512 / (n * 2) + 1, 8);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** khăn tắm: sọc ngang + viền */
function towelTex(base, band) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 16, 256);
  g.fillStyle = band;
  for (const y of [18, 34, 210, 226]) g.fillRect(0, y, 16, 9);
  g.fillStyle = '#f4efe6';
  for (const y of [50, 190]) g.fillRect(0, y, 16, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- tán ô: 8 múi, gân thẳng, vải võng giữa các gân, diềm rủ ---------- */
const NP = 8,
  RO = 1.45;
function canopyGeo() {
  const NR = 7,
    NF = 6,
    pos = [],
    uv = [],
    idx = [],
    row = NP * NF + 1;
  const pt = (r01, ang) => {
    // múi: mép thẳng giữa 2 đầu gân (đa giác 8 cạnh), vải võng giữa gân
    const pa = (Math.PI * 2) / NP,
      k = ((ang % pa) + pa) % pa,
      f = k / pa,
      rr = (r01 * RO * Math.cos(pa / 2)) / Math.cos(k - pa / 2),
      y = -0.42 * Math.pow(r01, 1.35) - Math.sin(f * Math.PI) * 0.07 * r01 * r01;
    return [Math.cos(ang) * rr, y, Math.sin(ang) * rr, f];
  };
  for (let i = 0; i <= NR; i++)
    for (let j = 0; j < row; j++) {
      const ang = (j / (row - 1)) * Math.PI * 2,
        [x, y, z] = pt(i / NR, ang);
      pos.push(x, y, z);
      uv.push(j / (row - 1), i / NR);
    }
  for (let i = 0; i < NR; i++)
    for (let j = 0; j < row - 1; j++) {
      const a = i * row + j,
        b = a + row;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  // diềm rủ 0.14 m quanh mép
  const base = pos.length / 3;
  for (let j = 0; j < row; j++) {
    const ang = (j / (row - 1)) * Math.PI * 2,
      [x, y, z] = pt(1, ang);
    pos.push(x, y, z, x * 1.005, y - 0.14, z * 1.005);
    uv.push(j / (row - 1), 1, j / (row - 1), 1.08);
  }
  for (let j = 0; j < row - 1; j++) {
    const a = base + j * 2;
    idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** vải lay theo gió: phồng / gợn theo bán kính, pha theo vị trí ô */
function flutter(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND;
    sh.vertexShader =
      'uniform float uTime;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{float r=length(position.xz)/${RO.toFixed(2)},ph=modelMatrix[3].x*.73+modelMatrix[3].z*.41,an=atan(position.z,position.x);
 float g=.6+.4*sin(uTime*.37+ph);
 transformed.y+=r*r*(.035*sin(uTime*2.3+ph+an*2.)+.02*sin(uTime*5.1+an*5.+ph*1.7))*g;
 transformed.xz*=1.+r*r*.012*sin(uTime*3.1+an*3.+ph)*g;}`,
      );
  };
  mat.customProgramCacheKey = () => 'flutter';
  return mat;
}

/* ---------- khăn trải trên ghế: dải theo mặt tựa + mặt nằm, đầu chân rủ xuống ---------- */
function towelGeo(prof, w = 0.56) {
  const pos = [],
    uv = [],
    idx = [];
  let s = 0;
  prof.forEach((p, i) => {
    if (i) s += Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]);
    for (const c of [0, 1]) {
      pos.push(p[0], p[1], (c - 0.5) * w + Math.sin(s * 3 + c) * 0.008);
      uv.push(c, s / 1.7);
    }
    if (i) {
      const a = (i - 1) * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function addBeachSets(scene, { level = 'mid' } = {}) {
  const ts = level == 'low' ? 512 : 1024,
    group = new THREE.Group(),
    segs = [],
    circles = [];
  scene.add(group);
  const woodM = matte(pbrMat('teak_veneer', ts, 1), { sat: 0.85, k: 0.95, rough: 0.6, env: 0.35 });
  const cushM = [
    [0.18, 0.26, 0.45],
    [0.95, 0.9, 0.78],
    [0.78, 0.4, 0.26],
    [0.3, 0.52, 0.5],
  ].map((t) => matte(pbrMat('cotton_jersey', 512, 2), { sat: 0, k: 1.25, rough: 0.92, env: 0.2, tint: t }));
  const pop = pbr('stretch_poplin', 512, 9);
  const canM = [
    ['#2b5d9a', '#f1ede4'],
    ['#c8472f', '#f1ede4'],
    ['#2f8a83', '#f1ede4'],
    ['#e7dcc6', '#e7dcc6'],
  ].map((c) => flutter(new THREE.MeshStandardMaterial({ map: stripeTex(c), normalMap: pop.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.88, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.3 })));
  const terry = pbr('terry_cloth', 512, 4);
  const towM = [
    ['#e9a23b', '#2a5d8f'],
    ['#f2efe7', '#2a7f8a'],
    ['#d65a4a', '#f2efe7'],
    ['#4b8fc4', '#f2efe7'],
  ].map(([a, b]) => new THREE.MeshStandardMaterial({ map: towelTex(a, b), normalMap: terry.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: terry.arm, roughness: 1, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.2 }));
  const steelM = matte(pbrMat('metal027', 512), { sat: 0.2, k: 0.9, rough: 0.45, env: 0.6 });

  /* hình học dùng chung: một ghế (khung gỗ + nan) ở hệ cục bộ, X = hướng chân (ra biển), đầu ghế ở -X */
  const L = 1.95,
    W = 0.68,
    H0 = 0.3,
    HIN = 0.68, // khớp tựa lưng cách đầu ghế
    BACK = 0.72, // dài tựa
    BA = 0.62; // góc tựa (rad)
  const box = (w, h, d, x, y, z, rz = 0, tile = 0.6) => {
    const g = new THREE.BoxGeometry(w, h, d),
      uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (Math.max(w, d) / tile), uv.getY(i) * (h / tile + 0.1));
    g.rotateZ(rz);
    g.translate(x, y, z);
    return g.toNonIndexed();
  };
  const frame = [];
  const x0 = -L / 2,
    xh = x0 + HIN;
  for (const sd of [-1, 1]) {
    frame.push(box(L, 0.075, 0.045, 0, H0, sd * (W / 2 - 0.022), 0, 1.2));
    for (const x of [x0 + 0.08, L / 2 - 0.08]) frame.push(box(0.05, H0, 0.05, x, H0 / 2, sd * (W / 2 - 0.03)));
  }
  for (const x of [x0 + 0.06, L / 2 - 0.06]) frame.push(box(0.05, 0.06, W - 0.06, x, H0 - 0.005, 0));
  // nan phần nằm
  for (let x = xh + 0.04; x < L / 2 - 0.02; x += 0.075) frame.push(box(0.055, 0.016, W - 0.04, x, H0 + 0.045, 0));
  // tựa lưng nghiêng (bản lề ở xh), nan + 2 thanh khung
  const bx = (t) => xh - Math.cos(BA) * t,
    by = (t) => H0 + 0.05 + Math.sin(BA) * t;
  for (let t = 0.04; t < BACK; t += 0.075) frame.push(box(0.055, 0.016, W - 0.06, bx(t), by(t), 0, -BA));
  for (const sd of [-1, 1]) frame.push(box(BACK, 0.05, 0.04, bx(BACK / 2), by(BACK / 2) - 0.03, sd * (W / 2 - 0.05), -BA, 1.2));
  // chống tựa
  for (const sd of [-1, 1]) frame.push(box(0.03, 0.42, 0.03, bx(BACK * 0.75) + 0.12, H0 + 0.2, sd * (W / 2 - 0.09), -0.5));
  const frameG = mergeGeometries(frame);
  // đệm: phần nằm + phần tựa (bo tròn)
  const seatL = L / 2 - xh - 0.04,
    cushSeat = new RoundedBoxGeometry(seatL, 0.065, W - 0.06, 3, 0.03);
  cushSeat.translate(xh + seatL / 2 + 0.01, H0 + 0.09, 0);
  const cushBack = new RoundedBoxGeometry(BACK - 0.02, 0.065, W - 0.06, 3, 0.03);
  cushBack.rotateZ(-BA);
  cushBack.translate(bx(BACK / 2) - 0.02, by(BACK / 2) + 0.045, 0);
  for (const g of [cushSeat, cushBack]) {
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.2, uv.getY(i) * 0.6);
  }
  const cushG = mergeGeometries([cushSeat.index ? cushSeat.toNonIndexed() : cushSeat, cushBack.index ? cushBack.toNonIndexed() : cushBack]);
  // khăn: theo mặt đệm từ đỉnh tựa xuống, rủ qua đầu chân
  const prof = [];
  for (let t = BACK - 0.06; t > 0; t -= 0.08) prof.push([bx(t) + Math.sin(BA) * 0.085 - 0.02, by(t) + Math.cos(BA) * 0.085 + 0.045]);
  for (let x = xh; x < L / 2 - 0.08; x += 0.1) prof.push([x + 0.02, H0 + 0.13 + Math.sin(x * 9) * 0.006]);
  prof.push([L / 2 - 0.02, H0 + 0.115], [L / 2 + 0.035, H0 + 0.05], [L / 2 + 0.045, H0 - 0.08]);
  const towG = towelGeo(prof);
  // ô: cán gỗ 2 đoạn + khớp thép + chóp
  const poleG = mergeGeometries([new THREE.CylinderGeometry(0.022, 0.026, 2.75, 10).translate(0, 1.375, 0).toNonIndexed()]);
  const hubG = mergeGeometries([
    new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10).translate(0, 1.1, 0).toNonIndexed(),
    new THREE.CylinderGeometry(0.035, 0.05, 0.1, 10).translate(0, 2.53, 0).toNonIndexed(),
    new THREE.ConeGeometry(0.05, 0.12, 10).translate(0, 2.8, 0).toNonIndexed(),
    // gân ô (8 nan thép mảnh dưới tán)
    ...Array.from({ length: NP }, (_, i) => {
      const a = (i / NP) * Math.PI * 2;
      return new THREE.CylinderGeometry(0.008, 0.008, RO * 0.98, 4)
        .rotateZ(Math.PI / 2 - 0.26)
        .translate(RO * 0.49 * 0.97, 2.52, 0)
        .rotateY(-a)
        .toNonIndexed();
    }),
  ]);
  const canG = canopyGeo();

  const mk = (g, m, shadow = true) => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = shadow;
    o.receiveShadow = true;
    return o;
  };
  BEACH_SETS.forEach((S, i) => {
    const K = rngKit(mulberry32(S.seed)),
      yaw = Math.atan2(-S.nz, S.nx),
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      toW = (lx, lz) => [S.x + lx * c + lz * s, S.z - lx * s + lz * c],
      setG = new THREE.Group();
    // 2 ghế hai bên bàn, hơi lệch nhau
    for (const sd of [-1, 1]) {
      const lz = sd * (0.62 + K.r(0, 0.08)),
        lx = 0.55 + K.r(-0.15, 0.15),
        ry = K.r(-0.08, 0.08) + sd * 0.04,
        [hx, hz] = toW(lx - L / 2 + 0.1, lz),
        [fx, fz] = toW(lx + L / 2 - 0.1, lz),
        yh = meshH(hx, hz),
        yf = meshH(fx, fz),
        pitch = Math.atan2(yf - yh, L - 0.2),
        ch = new THREE.Group();
      ch.position.set(lx, (yh + yf) / 2 - 0.03 - meshH(S.x, S.z), lz);
      ch.rotation.set(0, ry, pitch, 'YXZ');
      ch.add(mk(frameG, woodM), mk(cushG, cushM[(i + (sd > 0 ? 1 : 0)) % cushM.length]));
      if (K.rng() < 0.75) ch.add(mk(towG, towM[(i * 2 + (sd > 0 ? 1 : 0)) % towM.length], false));
      setG.add(ch);
      // va chạm: thân ghế (đoạn dọc, bán kính nửa bề rộng)
      segs.push({ ax: hx, az: hz, bx: fx, bz: fz, r: 0.36, top: 99 });
    }
    // ô dù giữa / sau hai ghế, nghiêng nhẹ về phía biển và theo gió
    {
      const u = new THREE.Group(),
        lx = 0.25 + K.r(-0.15, 0.15),
        lz = K.r(-0.15, 0.15);
      u.position.set(lx, meshH(...toW(lx, lz)) - meshH(S.x, S.z) - 0.3, lz);
      u.rotation.set(K.r(-0.08, 0.08), K.r(0, 6.28), -0.1 - K.r(0, 0.08), 'YXZ');
      const can = mk(canG, canM[i % canM.length]);
      can.position.y = 2.62;
      u.add(mk(poleG, woodM), mk(hubG, steelM), can);
      setG.add(u);
      const [px, pz] = toW(lx, lz);
      circles.push({ x: px, z: pz, r: 0.1, y: meshH(px, pz) });
    }
    setG.position.set(S.x, meshH(S.x, S.z), S.z);
    setG.rotation.y = yaw;
    group.add(setG);
  });

  return { group, colliders: { segs, circles } };
}
