/* Đảo chính, các đảo xa và ngọn hải đăng */
import * as THREE from 'three';
import { fbm } from './util.js';

export const IC = new THREE.Vector2(150, 0); // tâm đảo chính
export function hAt(x, z) {
  const d = Math.hypot(x - IC.x, z - IC.y);
  const base = Math.pow(Math.max(0, 1 - d / 190), 1.4) * 55;
  return base + (fbm(x * 0.012, z * 0.012) - 0.45) * 28 * Math.min(1, base / 6 + 0.25) - 3.2;
}
export const slope = (x, z, h) => Math.abs(hAt(x + 1, z) - h) + Math.abs(hAt(x, z + 1) - h);

/** Chỗ người xem đứng */
export const CAM0 = new THREE.Vector3(32, 0, 6);
CAM0.y = hAt(CAM0.x, CAM0.z) + 2.2;

export function addTerrain(scene) {
  const tg = new THREE.PlaneGeometry(520, 520, 220, 220);
  tg.rotateX(-Math.PI / 2);
  tg.translate(IC.x, 0, IC.y);
  const P = tg.attributes.position,
    cols = [],
    cS = new THREE.Color(0xd8c39a),
    cWet = new THREE.Color(0x8c7a5c),
    cG = new THREE.Color(0x4f6b32),
    cG2 = new THREE.Color(0x2f4a23),
    cR = new THREE.Color(0x6f6a62),
    tmp = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i),
      z = P.getZ(i),
      h = hAt(x, z);
    P.setY(i, h);
    const n = fbm(x * 0.05, z * 0.05);
    if (h < 0.4) tmp.copy(cWet).lerp(cS, Math.max(0, (h + 1.5) / 1.9));
    else if (h < 2.2) tmp.copy(cS);
    else if (h < 30) tmp.copy(cG).lerp(cG2, n).lerp(cS, Math.max(0, (3.2 - h) / 1));
    else tmp.copy(cG2).lerp(cR, Math.min(1, (h - 30) / 10));
    tmp.multiplyScalar(0.9 + n * 0.2);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  tg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  tg.computeVertexNormals();
  const terrain = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  terrain.receiveShadow = terrain.castShadow = true;
  scene.add(terrain);
  return terrain;
}

/** Đảo xa (bóng núi trên mặt biển) */
function islet(scene, cx, cz, r, H, seed, seg = 96) {
  const g = new THREE.PlaneGeometry(r * 2.4, r * 2.4, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  const p = g.attributes.position,
    cl = [],
    c1 = new THREE.Color(0x3d5530),
    c2 = new THREE.Color(0x5d5a52),
    c3 = new THREE.Color(0xb9a27a),
    t = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i),
      d = Math.hypot(x - cx, z - cz) / r;
    const n = fbm((x / r) * 2.2 + seed, (z / r) * 2.2 - seed),
      rid = 1 - Math.abs(fbm((x / r) * 4 - seed, (z / r) * 4 + seed) * 2 - 1);
    const dd = Math.min(1, d * (0.85 + 0.4 * fbm(x / r + seed * 2, z / r)));
    const h = Math.pow(Math.max(0, 1 - dd * dd), 1.6) * H * (0.35 + 0.8 * n + 0.35 * rid) - H * 0.05;
    p.setY(i, h);
    t.copy(h < H * 0.02 ? c3 : c1).lerp(c2, Math.min(1, Math.max(0, h / H - 0.35) * 2));
    cl.push(t.r, t.g, t.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false }));
  scene.add(m);
  return m;
}
export function addIslets(scene) {
  islet(scene, -900, -650, 330, 120, 3.1);
  islet(scene, -1500, 900, 520, 190, 7.7);
  islet(scene, -260, 320, 70, 16, 1.3, 64);
  islet(scene, -2600, -80, 380, 110, 5.2);
  islet(scene, 500, -900, 300, 90, 9.4);
}

/** Hải đăng: trả về { lamp, beam } để bật đèn ban đêm */
export function addLighthouse(scene) {
  const LH = new THREE.Group(),
    lhx = 60,
    lhz = -58,
    lhy = hAt(lhx, lhz);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2, 14, 24), new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.6 }));
  tower.position.y = 7;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.62, 1.75, 2.4, 24), new THREE.MeshStandardMaterial({ color: 0xb2352a, roughness: 0.6 }));
  band.position.y = 6;
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1.6, 16), new THREE.MeshStandardMaterial({ color: 0x222, emissive: 0xffd27a, emissiveIntensity: 0 }));
  lamp.position.y = 14.8;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.4, 1.4, 16), new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.5, metalness: 0.4 }));
  cap.position.y = 16.3;
  [tower, band, lamp, cap].forEach((m) => {
    m.castShadow = true;
    LH.add(m);
  });
  LH.position.set(lhx, lhy - 0.5, lhz);
  scene.add(LH);
  const beam = new THREE.PointLight(0xffc47a, 0, 140, 1.6);
  beam.position.set(lhx, lhy + 14.8, lhz);
  scene.add(beam);
  return { lamp, beam };
}
