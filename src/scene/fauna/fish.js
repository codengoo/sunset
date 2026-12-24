/* Cá nhảy (dựng bằng code: cá đối / cá chép nhỏ ~25–35 cm, thân thoi dẹt bên, vây lưng, vây đuôi chẻ, lưng xanh xám bụng bạc).
 * Thỉnh thoảng một con vọt khỏi mặt nước thành vòng cung (cá đối hay nhảy 2–3 lần liền), quẫy đuôi trên không,
 * tóe nước nhỏ + gợn tròn loang khi lên / xuống. Mặt hồ khai báo trong FAUNA_SPOTS.lakes (Núi Mây) + mặt biển sát bờ.
 * Chỉ sinh cá trong 75 m quanh máy quay (khi máy quay thấp, gần mặt nước). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FAUNA_SPOTS, fin, loftBody, paint, patchVS, setInst, ss, waterAt } from './common.js';
import { hAt } from '../terrain.js';

const PROF = [
  [0.15, 0.004, 0.006, -0.004],
  [0.14, 0.012, 0.018, -0.004],
  [0.12, 0.02, 0.03, -0.002],
  [0.09, 0.027, 0.04, 0],
  [0.04, 0.031, 0.047, 0.002],
  [-0.02, 0.029, 0.044, 0.002],
  [-0.07, 0.022, 0.034, 0.001],
  [-0.11, 0.012, 0.02, 0],
  [-0.135, 0.006, 0.012, 0],
  [-0.15, 0.003, 0.008, 0],
];
const strip = (g) => {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k != 'position' && k != 'normal') g.deleteAttribute(k);
  return g;
};
const C_BACK = new THREE.Color('#3d4f4c'),
  C_SIDE = new THREE.Color('#a9b3b3'),
  C_BELLY = new THREE.Color('#e9ebe6'),
  C_FIN = new THREE.Color('#58625f');

function fishGeo(seg) {
  const body = paint(strip(loftBody(PROF, seg)), (x, y, z, nx, ny) => {
    const c = C_BELLY.clone().lerp(C_SIDE, ss(-0.5, 0, ny)).lerp(C_BACK, ss(0.15, 0.6, ny));
    // vệt sọc dọc mảnh (cá đối) trên hông
    if (ny > -0.1 && ny < 0.5) c.multiplyScalar(0.92 + 0.08 * Math.cos(y * 520));
    const de = Math.hypot(Math.abs(x) - 0.017, y - 0.008, z - 0.112);
    if (de < 0.008) c.setRGB(0.02, 0.02, 0.02);
    return [c.r, c.g, c.b];
  });
  const fc = () => [C_FIN.r, C_FIN.g, C_FIN.b];
  const m = (rx, ry, tx, ty, tz) => new THREE.Matrix4().makeRotationY(ry).premultiply(new THREE.Matrix4().makeTranslation(tx, ty, tz));
  // vây đuôi chẻ (mặt phẳng đứng YZ)
  const tail = paint(
    strip(
      fin(
        [
          [0, -0.004],
          [0.03, -0.03],
          [0.07, -0.05],
          [0.05, -0.02],
          [0.045, 0],
          [0.05, 0.02],
          [0.07, 0.05],
          [0.03, 0.03],
          [0, 0.004],
        ],
        0.003,
        m(0, Math.PI / 2, 0, 0, -0.135),
      ),
    ),
    fc,
  );
  const dorsal = paint(
    strip(
      fin(
        [
          [-0.02, 0],
          [0.0, 0.028],
          [0.02, 0.02],
          [0.03, 0],
        ],
        0.003,
        m(0, Math.PI / 2, 0, 0.04, 0.02),
      ),
    ),
    fc,
  );
  const g = mergeGeometries([body, tail, dorsal]);
  g.computeBoundingSphere();
  return g;
}

const N = 10;
export function createFish(scene, fx, events) {
  const mat = patchVS(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.25, envMapIntensity: 1.2 }), {
    key: 'fishJump',
    decl: 'attribute vec2 aSw;',
    // quẫy ngang: cong thân theo trục x, mạnh dần về đuôi
    body: `{float s=clamp((.05-position.z)/.2,0.,1.);transformed.x+=aSw.y*s*s*sin(aSw.x-3.*s);}`,
  });
  const mk = (g) => {
    const a = new Float32Array(N * 2),
      ia = new THREE.InstancedBufferAttribute(a, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSw', ia);
    const m = new THREE.InstancedMesh(g, mat, N);
    m.count = 0;
    m.frustumCulled = true;
    m.castShadow = false; // nhỏ: bóng không đáng kể
    m.name = 'fishJump';
    scene.add(m);
    return { m, a, ia };
  };
  const HI = mk(fishGeo(12)),
    LO = mk(fishGeo(6));
  const F = Array.from({ length: N }, () => ({ on: false }));
  let next = 1;

  /** tìm chỗ nước cho cá nhảy quanh máy quay: hồ khai báo trước, rồi biển sát bờ (sâu 0.8–8 m) */
  function spot(cam, tw) {
    for (let k = 0; k < 14; k++) {
      let x, z;
      const lakes = FAUNA_SPOTS.lakes.filter((L) => Math.hypot(L.x - cam.x, L.z - cam.z) < L.r + 90);
      if (lakes.length && Math.random() < 0.75) {
        const L = lakes[Math.floor(Math.random() * lakes.length)],
          a = Math.random() * 6.283,
          r = L.r * Math.sqrt(Math.random()) * 0.85;
        x = L.x + Math.cos(a) * r;
        z = L.z + Math.sin(a) * r;
      } else {
        const a = Math.random() * 6.283,
          r = 8 + Math.random() * 65;
        x = cam.x + Math.cos(a) * r;
        z = cam.z + Math.sin(a) * r;
      }
      const w = waterAt(x, z, tw);
      if (!w) continue;
      if (w.lake ? w.dep < 0.3 : w.dep < 0.8 || w.dep > 9) continue;
      return { x, z, w };
    }
    return null;
  }
  function launch(f, x, z, w, yaw) {
    Object.assign(f, {
      on: true,
      x0: x,
      z0: z,
      lake: w.lake,
      wy: w.y,
      yaw,
      L: 0.5 + Math.random() * 1.4, // quãng ngang
      H: 0.25 + Math.random() * 0.8, // độ cao
      t: 0,
      s: 0.8 + Math.random() * 0.6,
      ph: Math.random() * 6,
      roll: (Math.random() - 0.5) * 0.9,
      out: false,
    });
    f.D = Math.sqrt((8 * (f.H + 0.15)) / 9.81);
  }

  function update(dt, tw, cam, active) {
    next -= dt;
    // gần mặt nước / gần hồ mới cho cá nhảy
    const low = cam.y < 45 || FAUNA_SPOTS.lakes.some((L) => Math.hypot(L.x - cam.x, L.z - cam.z) < L.r + 60 && cam.y - L.y < 45);
    if (active && low && next <= 0) {
      next = 1.2 + Math.random() * 4;
      const f = F.find((q) => !q.on);
      const p = f && spot(cam, tw);
      if (p) {
        launch(f, p.x, p.z, p.w, Math.random() * 6.283);
        f.skips = Math.random() < 0.3 ? 1 + Math.floor(Math.random() * 2) : 0;
      }
    }
    let nh = 0,
      nl = 0;
    for (const f of F) {
      if (!f.on) continue;
      f.t += dt;
      const u = Math.min(1, f.t / f.D),
        fx0 = Math.sin(f.yaw),
        fz0 = Math.cos(f.yaw);
      const x = f.x0 + fx0 * f.L * u,
        z = f.z0 + fz0 * f.L * u,
        yr = -0.15 + (f.H + 0.15) * 4 * u * (1 - u);
      const vy = (f.H + 0.15) * 4 * (1 - 2 * u),
        pitch = -Math.atan2(vy, f.L) * 0.9;
      const y = f.wy + yr;
      if (!f.out && yr > 0) {
        f.out = true;
        fx.spray(x, f.wy + 0.02, z, 12 * f.s, 0.5, 2.2, 0.035, 0.05, [fx0, 0, fz0]);
        fx.ring(x, f.wy, z, 0.9 * f.s, 2.4, 0, !f.lake);
        events.push({ k: 'fish', x, y: f.wy, z, s: 0.3 * f.s });
      }
      if (u >= 1) {
        fx.spray(x, f.wy + 0.02, z, 18 * f.s, 0.7, 2.4, 0.04, 0.06);
        fx.ring(x, f.wy, z, 1.4 * f.s, 3.2, 0, !f.lake);
        events.push({ k: 'fish', x, y: f.wy, z, s: 0.5 * f.s });
        if (f.skips > 0) {
          f.skips--;
          const w = { y: f.wy, lake: f.lake };
          const sk = f.skips;
          launch(f, x, z, w, f.yaw + (Math.random() - 0.5) * 0.4);
          f.skips = sk;
          f.H *= 0.7;
          f.D = Math.sqrt((8 * (f.H + 0.15)) / 9.81);
        } else f.on = false;
        continue;
      }
      const dist = Math.hypot(cam.x - x, cam.y - y, cam.z - z),
        L = dist < 25 ? HI : dist < 140 ? LO : null;
      if (!L) continue;
      const i = L == HI ? nh++ : nl++;
      setInst(L.m, i, x, y, z, f.yaw, pitch, f.roll * Math.sin(Math.PI * u), f.s);
      f.ph += dt * 26;
      L.a[i * 2] = f.ph;
      L.a[i * 2 + 1] = 0.03;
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
  /** nhảy ngay một con tại (x,z) (debug / chụp ảnh) */
  function jumpAt(x, z, tw = 0) {
    const f = F.find((q) => !q.on),
      w = waterAt(x, z, tw) || { y: 0, lake: false };
    if (f) launch(f, x, z, w, Math.random() * 6.283);
    return !!f;
  }
  return { update, jumpAt, hAt };
}
