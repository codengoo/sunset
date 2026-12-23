/* Chòi gỗ trên đỉnh đảo: sàn trên cột, cột góc, lan can, mái lá hai tầng, ghế, bậc lên */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SUMMIT } from './route.js';
import { PLAT, meshH } from './terrain.js';
import { mulberry32, rngKit } from './rng.js';
import { tex } from './util.js';

function thatchTex() {
  const K = rngKit(mulberry32(12));
  return tex(256, 256, (g, w, h) => {
    g.fillStyle = '#8a7044';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) {
      const x = K.r(0, w),
        y = K.r(-20, h),
        l = K.r(18, 46);
      g.strokeStyle = `hsl(${K.r(32, 46)},${K.r(30, 55)}%,${K.r(26, 58)}%)`;
      g.lineWidth = K.r(0.8, 2);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + K.r(-3, 3), y + l);
      g.stroke();
    }
    // các lớp lợp ngang
    for (let y = 0; y < h; y += 32) {
      g.fillStyle = 'rgba(40,28,12,.35)';
      g.fillRect(0, y, w, 3);
    }
  });
}

/** Kích thước chòi (dùng cho va chạm khi đi bộ): nửa cạnh sàn, độ cao sàn */
export const HUT = { S: 2.6, FL: 0.75 };
import { boxUV, pbrMat } from './props.js';

export function addHut(scene) {
  const K = rngKit(mulberry32(77));
  const wood = [],
    dark = [];
  const box = (arr, w, h, d, x, y, z, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    arr.push(g);
  };
  const cyl = (arr, r, h, x, y, z) => arr.push(new THREE.CylinderGeometry(r, r * 1.08, h, 8).translate(x, y + h / 2, z));

  const S = HUT.S, // nửa cạnh sàn
    FL = HUT.FL, // độ cao sàn so với nền
    PH = 2.55; // chiều cao cột trên sàn
  // cột chống dưới sàn (3x3), chôn xuống đất
  for (const a of [-1, 0, 1])
    for (const b of [-1, 0, 1]) {
      const x = a * (S - 0.2),
        z = b * (S - 0.2),
        g = meshH(SUMMIT.x + x, SUMMIT.z + z) - PLAT;
      box(dark, 0.2, FL - g + 0.4, 0.2, x, (FL + g - 0.4) / 2, z);
    }
  // dầm + ván sàn
  for (const b of [-1, 0, 1]) box(dark, S * 2 + 0.2, 0.18, 0.16, 0, FL - 0.12, b * (S - 0.2));
  for (let i = 0, n = 17; i < n; i++) {
    const z = -S + ((i + 0.5) / n) * 2 * S;
    box(wood, S * 2 + K.r(-0.04, 0.04), 0.07, (2 * S) / n - 0.025, K.r(-0.03, 0.03), FL, z);
  }
  // cột góc + cột giữa cạnh
  for (const [x, z] of [
    [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0],
  ])
    cyl(dark, 0.11, PH + 0.1, x * (S - 0.12), FL, z * (S - 0.12));
  // xà đỉnh cột
  const TOP = FL + PH;
  box(dark, S * 2 + 0.3, 0.16, 0.16, 0, TOP, -(S - 0.12));
  box(dark, S * 2 + 0.3, 0.16, 0.16, 0, TOP, S - 0.12);
  box(dark, 0.16, 0.16, S * 2 + 0.3, -(S - 0.12), TOP, 0);
  box(dark, 0.16, 0.16, S * 2 + 0.3, S - 0.12, TOP, 0);
  // lan can 3 phía + 2 đoạn ngắn phía cửa (-X)
  const rail = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0),
      ry = Math.atan2(z1 - z0, x1 - x0),
      cx = (x0 + x1) / 2,
      cz = (z0 + z1) / 2;
    box(wood, len, 0.07, 0.09, cx, FL + 0.95, cz, -ry);
    box(wood, len, 0.05, 0.06, cx, FL + 0.5, cz, -ry);
    const n = Math.round(len / 0.32);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      box(wood, 0.045, 0.9, 0.045, x0 + (x1 - x0) * t, FL + 0.48, z0 + (z1 - z0) * t);
    }
  };
  const e = S - 0.12;
  rail(-e, -e, e, -e);
  rail(e, -e, e, e);
  rail(e, e, -e, e);
  rail(-e, -e, -e, -0.75);
  rail(-e, 0.75, -e, e);
  // ghế dọc cạnh +X
  box(wood, 0.42, 0.06, S * 1.5, e - 0.35, FL + 0.45, 0);
  for (const z of [-S * 0.6, 0, S * 0.6]) box(dark, 0.08, 0.42, 0.08, e - 0.35, FL + 0.22, z);
  // bậc lên ở cửa (-X)
  for (let i = 0; i < 3; i++) {
    const x = -S - 0.3 - i * 0.32,
      y = FL - (i + 1) * (FL / 3.4);
    box(wood, 0.34, 0.06, 1.3, x, y, 0);
    box(dark, 0.08, y + 0.3, 0.08, x, (y - 0.3) / 2, -0.6);
    box(dark, 0.08, y + 0.3, 0.08, x, (y - 0.3) / 2, 0.6);
  }
  // texture CC0: ván gỗ cho sàn/lan can/ghế, vỏ cây cho cột/dầm, lá lợp cho mái
  const woodMat = pbrMat('weathered_planks', 1024, 1, { color: 0xd8c2a8 }),
    darkMat = pbrMat('bark_brown_02', 1024, 1);
  const group = new THREE.Group();
  const mw = new THREE.Mesh(mergeGeometries(wood.map((g) => boxUV(g, 1.4))), woodMat),
    md = new THREE.Mesh(mergeGeometries(dark.map((g) => boxUV(g, 1.2))), darkMat);

  // mái lá hai tầng (kiểu chòi Việt): tầng dưới vươn rộng, tầng trên nhỏ có khe thông gió
  const roofMat = pbrMat('thatch_roof_angled', 1024, 3, { side: THREE.DoubleSide });
  const roof1 = new THREE.CylinderGeometry(1.25, 4.2, 1.5, 4, 3, true);
  roof1.rotateY(Math.PI / 4);
  roof1.translate(0, TOP + 0.85, 0);
  const roof2 = new THREE.ConeGeometry(1.75, 1.55, 4, 2, true);
  roof2.rotateY(Math.PI / 4);
  roof2.translate(0, TOP + 2.15, 0);
  // vành mép mái (độ dày)
  const eave = new THREE.CylinderGeometry(4.2, 4.25, 0.14, 4, 1, true);
  eave.rotateY(Math.PI / 4);
  eave.translate(0, TOP + 0.05, 0);
  const mr = new THREE.Mesh(mergeGeometries([roof1, roof2, eave]), roofMat);
  // chóp + cột đỡ tầng mái trên
  const finial = [new THREE.CylinderGeometry(0.06, 0.1, 0.7, 6).translate(0, TOP + 3.1, 0), new THREE.SphereGeometry(0.12, 8, 6).translate(0, TOP + 3.5, 0)];
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) finial.push(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6).translate(x * 0.85, TOP + 1.7, z * 0.85));
  const mf = new THREE.Mesh(mergeGeometries(finial.map((g) => boxUV(g, 1))), darkMat);

  for (const m of [mw, md, mr, mf]) {
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  group.position.set(SUMMIT.x, PLAT, SUMMIT.z);
  scene.add(group);
  return group;
}
