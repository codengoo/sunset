/* Chòi gỗ trên đỉnh đảo: sàn trên cột, cột góc, lan can, mái sậy hai tầng, ghế, bậc lên.
 * Mỗi phần một vật liệu CC0 riêng (Poly Haven), đều mờ:
 *   mái: Reed Roof 03 (mặt dưới sẫm + rui / mè), xà / lan can / ghế / bậc: Raw Plank Wall (gỗ xẻ, vân theo chiều dài),
 *   cột: gỗ tròn còn vỏ Bark Willow 02 trên chân đá Grey Stone Path, sàn: Weathered Planks tông nâu ấm. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SUMMIT } from './route.js';
import { PLAT, meshH } from './terrain.js';
import { mulberry32, rngKit } from './rng.js';
import { boxUV, matte, pbrMat, timberGeo } from './props.js';
import { addGrime, skirtRect } from './groundgrime.js';

/** Kích thước chòi (dùng cho va chạm khi đi bộ): nửa cạnh sàn, độ cao sàn */
export const HUT = { S: 2.6, FL: 0.75 };

const X = new THREE.Vector3(1, 0, 0),
  _q = new THREE.Quaternion(),
  _v = new THREE.Vector3();

/** Thanh gỗ nối hai điểm (mặt cắt w x h) */
export function beamBetween(a, b, w, h, K) {
  const len = a.distanceTo(b),
    g = timberGeo(len, h, w, K);
  _q.setFromUnitVectors(X, _v.copy(b).sub(a).normalize());
  g.applyQuaternion(_q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
/** Cột gỗ tròn còn vỏ: UV vòng quanh theo chu vi, dọc theo chiều cao (texture ~1.2m) */
export function logGeo(r, h, K, tile = 1.2) {
  const g = new THREE.CylinderGeometry(r * 0.94, r * 1.06, h, 10, Math.max(1, Math.round(h / 0.6))),
    uv = g.attributes.uv,
    ku = Math.max(1, Math.round((2 * Math.PI * r) / tile)),
    ov = K.r(0, 3);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ku, (uv.getY(i) * h) / tile + ov);
  // hơi cong / không đều
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / h + 0.5,
      k = 1 + 0.04 * Math.sin(t * 9 + ov * 3);
    p.setXYZ(i, p.getX(i) * k + 0.02 * Math.sin(t * 3.1 + ov), p.getY(i), p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}
/** Nhân UV (lặp texture theo kích thước thật) */
export function scaleUV(g, ku, kv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ku, uv.getY(i) * kv);
  return g;
}

/** Diềm mái dày, mép dưới lởm chởm: hai lớp sậy (ngoài + trong) treo quanh mép một tầng mái vuông nửa cạnh `a` ở độ cao `y` */
function fringe(a, y, drop, K) {
  const out = [],
    N = Math.round(a * 9);
  for (let side = 0; side < 4; side++)
    for (const [off, dy] of [[0.05, 0], [-0.1, 0.12]]) {
      const pos = [],
        uv = [],
        idx = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N,
          z = (t * 2 - 1) * (a + off),
          d = drop * K.r(0.65, 1.15) + (i % 3 == 0 ? K.r(0, 0.08) : 0);
        // trên: sát mái; dưới: chìa ra ngoài một chút
        pos.push(a + off, y + dy, z, a + off + 0.07, y + dy - d, z * (1 + 0.07 / a));
        uv.push(t * a * 0.9, 0.62, t * a * 0.9, 0.62 - d / 2.2);
        if (i) {
          const b = (i - 1) * 2;
          idx.push(b, b + 1, b + 2, b + 2, b + 1, b + 3);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.rotateY((side * Math.PI) / 2);
      out.push(g.toNonIndexed());
    }
  const g = mergeGeometries(out);
  g.computeVertexNormals();
  return g;
}

/** Rui (dọc mái) + mè (ngang) + rui góc dưới một tầng mái vuông: nửa cạnh a0 ở y0 (trên) tới a1 ở y1 (mép) */
function rafters(a0, y0, a1, y1, K, nR, nB) {
  const out = [],
    P = (t, z) => new THREE.Vector3(a0 + (a1 - a0) * t, y0 + (y1 - y0) * t, z);
  for (let side = 0; side < 4; side++) {
    const part = [];
    // rui song song, từ mép mái lên tới đường sống góc
    for (let i = 1; i < nR; i++) {
      const z = ((i / nR) * 2 - 1) * a1 * 0.92,
        t0 = Math.max(0, (Math.abs(z) - a0) / (a1 - a0));
      part.push(beamBetween(P(t0, z).add(_v.set(0, -0.12, 0)), P(1.03, z).add(_v.set(0, -0.12, 0)), 0.07, 0.09, K));
    }
    // rui góc
    part.push(beamBetween(new THREE.Vector3(a0, y0 - 0.12, a0), new THREE.Vector3(a1 * 1.03, y1 - 0.14, a1 * 1.03), 0.1, 0.12, K));
    // mè ngang (nằm trên rui, sát lớp sậy)
    for (let j = 1; j <= nB; j++) {
      const t = j / (nB + 0.5),
        a = a0 + (a1 - a0) * t;
      part.push(beamBetween(P(t, -a).add(_v.set(-0.02, -0.06, 0)), P(t, a).add(_v.set(-0.02, -0.06, 0)), 0.045, 0.035, K));
    }
    for (const g of part) out.push(g.rotateY((side * Math.PI) / 2));
  }
  return out;
}

export function addHut(scene) {
  const K = rngKit(mulberry32(77));
  const floor = [],
    timber = [],
    logs = [],
    stones = [];
  const box = (arr, w, h, d, x, y, z, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    arr.push(g);
  };
  // thanh gỗ xẻ đặt theo trục: dài len theo hướng ry (0 = trục X)
  const beam = (len, h, d, x, y, z, ry = 0) => timber.push(timberGeo(len, h, d, K).rotateY(ry).translate(x, y, z));
  const post = (h, d, x, y, z) => timber.push(timberGeo(h, d, d, K).rotateZ(Math.PI / 2).translate(x, y + h / 2, z));

  const S = HUT.S, // nửa cạnh sàn
    FL = HUT.FL, // độ cao sàn so với nền
    PH = 2.55; // chiều cao cột trên sàn
  // cột chống dưới sàn (3x3): gỗ tròn trên chân đá
  for (const a of [-1, 0, 1])
    for (const b of [-1, 0, 1]) {
      const x = a * (S - 0.2),
        z = b * (S - 0.2),
        g = meshH(SUMMIT.x + x, SUMMIT.z + z) - PLAT;
      const st = new THREE.BoxGeometry(0.42, 0.34, 0.42, 2, 1, 2),
        sp = st.attributes.position;
      for (let i = 0; i < sp.count; i++) sp.setXYZ(i, sp.getX(i) * K.r(0.85, 1.1), sp.getY(i) + (sp.getY(i) > 0 ? K.r(-0.03, 0.02) : 0), sp.getZ(i) * K.r(0.85, 1.1));
      st.rotateY(K.r(0, 1.5)).translate(x, g + 0.08, z);
      stones.push(st);
      const h = FL - 0.12 - (g + 0.22);
      logs.push(logGeo(0.12, h, K).translate(x, g + 0.22 + h / 2, z));
    }
  // dầm đỡ sàn + ván sàn
  for (const b of [-1, 0, 1]) beam(S * 2 + 0.2, 0.18, 0.16, 0, FL - 0.12, b * (S - 0.2));
  for (let i = 0, n = 17; i < n; i++) {
    const z = -S + ((i + 0.5) / n) * 2 * S;
    box(floor, S * 2 + K.r(-0.04, 0.04), 0.07, (2 * S) / n - 0.025, K.r(-0.03, 0.03), FL, z);
  }
  // cột góc + cột giữa cạnh: gỗ tròn còn vỏ
  for (const [x, z] of [
    [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0],
  ])
    logs.push(logGeo(0.12, PH + 0.1, K).translate(x * (S - 0.12), FL + (PH + 0.1) / 2, z * (S - 0.12)));
  // xà đỉnh cột
  const TOP = FL + PH;
  beam(S * 2 + 0.3, 0.16, 0.16, 0, TOP, -(S - 0.12));
  beam(S * 2 + 0.3, 0.16, 0.16, 0, TOP, S - 0.12);
  beam(S * 2 + 0.3, 0.16, 0.16, -(S - 0.12), TOP, 0, Math.PI / 2);
  beam(S * 2 + 0.3, 0.16, 0.16, S - 0.12, TOP, 0, Math.PI / 2);
  // lan can 3 phía + 2 đoạn ngắn phía cửa (-X)
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0),
      ry = -Math.atan2(z1 - z0, x1 - x0),
      cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    beam(len, 0.07, 0.09, cx, FL + 0.95, cz, ry);
    beam(len, 0.05, 0.06, cx, FL + 0.5, cz, ry);
    const n = Math.round(len / 0.32);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      post(0.9, 0.045, x0 + (x1 - x0) * t, FL + 0.03, z0 + (z1 - z0) * t);
    }
  };
  const e = S - 0.12;
  rail(-e, -e, e, -e);
  rail(e, -e, e, e);
  rail(e, e, -e, e);
  rail(-e, -e, -e, -0.75);
  rail(-e, 0.75, -e, e);
  // ghế dọc cạnh +X
  beam(S * 1.5, 0.06, 0.42, e - 0.35, FL + 0.45, 0, Math.PI / 2);
  for (const z of [-S * 0.6, 0, S * 0.6]) post(0.42, 0.08, e - 0.35, FL + 0.01, z);
  // bậc lên ở cửa (-X)
  for (let i = 0; i < 3; i++) {
    const x = -S - 0.3 - i * 0.32,
      y = FL - (i + 1) * (FL / 3.4);
    beam(1.3, 0.06, 0.34, x, y, 0, Math.PI / 2);
    for (const z of [-0.6, 0.6]) post(y + 0.27, 0.08, x, -0.3, z);
  }

  // mái sậy hai tầng (kiểu chòi Việt): tầng dưới vươn rộng, tầng trên nhỏ có khe thông gió
  const R1 = { a0: 1.25 * Math.SQRT1_2, y0: TOP + 1.6, a1: 4.2 * Math.SQRT1_2, y1: TOP + 0.1 },
    R2 = { a1: 1.75 * Math.SQRT1_2, y1: TOP + 1.375 };
  const roof1 = new THREE.CylinderGeometry(1.25, 4.2, 1.5, 4, 3, true);
  roof1.rotateY(Math.PI / 4).translate(0, TOP + 0.85, 0);
  scaleUV(roof1, 9, 1.1);
  const roof2 = new THREE.ConeGeometry(1.75, 1.55, 4, 2, true);
  roof2.rotateY(Math.PI / 4).translate(0, TOP + 2.15, 0);
  scaleUV(roof2, 4, 0.85);
  const fr = [fringe(R1.a1, R1.y1, 0.38, K), fringe(R2.a1, R2.y1, 0.26, K)];
  // mặt dưới mái: lớp sậy nhìn từ trong (sẫm, lặp dày hơn) + rui, mè
  const under1 = roof1.clone().scale(0.985, 1, 0.985).translate(0, -0.05, 0),
    under2 = roof2.clone().scale(0.97, 1, 0.97).translate(0, -0.05, 0);
  scaleUV(under1, 1.6, 1.8);
  scaleUV(under2, 1.6, 1.8);
  timber.push(...rafters(R1.a0, R1.y0, R1.a1, R1.y1, K, 9, 6), ...rafters(0.05, TOP + 2.9, R2.a1, R2.y1, K, 4, 3));
  // chóp + cột đỡ tầng mái trên
  logs.push(logGeo(0.08, 0.7, K).translate(0, TOP + 3.1, 0));
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) logs.push(logGeo(0.06, 0.9, K).translate(x * 0.85, TOP + 1.7, z * 0.85));

  // vật liệu: mờ, không bóng; màu nhân lên texture để ra tông ấm của đảo
  const size = 1024,
    look = { sat: 0.85, k: 1, moss: 0, rough: 0.82, env: 0.3 };
  const roofMat = matte(pbrMat('reed_roof_03', size, 1), { ...look, sat: 0.9 }),
    underMat = matte(pbrMat('reed_roof_03', size, 1, { side: THREE.BackSide }), { ...look, sat: 0.7 }),
    fringeMat = matte(pbrMat('reed_roof_03', size, 1, { side: THREE.DoubleSide }), { ...look, sat: 0.9 }),
    timberMat = matte(pbrMat('raw_plank_wall', size, 1), look),
    logMat = matte(pbrMat('bark_willow_02', size, 1), { ...look, sat: 0.7 }),
    floorMat = matte(pbrMat('weathered_planks', size, 1), { ...look, sat: 0.75 }),
    stoneMat = matte(pbrMat('grey_stone_path', size, 1), { ...look, sat: 0.6, moss: 0.4 });
  roofMat.color.setRGB(1.35, 1.12, 0.82);
  fringeMat.color.setRGB(1.25, 1.04, 0.76);
  underMat.color.setRGB(0.55, 0.45, 0.34);
  timberMat.color.setRGB(0.95, 0.68, 0.46);
  logMat.color.setRGB(1.25, 1.12, 0.98);
  floorMat.color.setRGB(1.9, 1.55, 1.2);
  stoneMat.color.setRGB(1.3, 1.28, 1.22);

  const group = new THREE.Group();
  const meshes = [
    new THREE.Mesh(mergeGeometries([roof1, roof2]), roofMat),
    new THREE.Mesh(mergeGeometries([under1, under2]), underMat),
    new THREE.Mesh(mergeGeometries(fr), fringeMat),
    new THREE.Mesh(mergeGeometries(timber.map((g) => g.index ? g.toNonIndexed() : g)), timberMat),
    new THREE.Mesh(mergeGeometries(logs.map((g) => g.index ? g.toNonIndexed() : g)), logMat),
    new THREE.Mesh(mergeGeometries(floor.map((g) => boxUV(g, 1.4))), floorMat),
    new THREE.Mesh(mergeGeometries(stones.map((g) => boxUV(g, 0.9))), stoneMat),
  ];
  for (const m of meshes) {
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  group.position.set(SUMMIT.x, PLAT, SUMMIT.z);
  scene.add(group);
  addGrime(group);
  skirtRect('hut', SUMMIT.x, SUMMIT.z, HUT.S, HUT.S);
  return group;
}
