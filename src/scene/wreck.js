/* Xác tàu đắm phía tây Hòn Ngọc (~13 m nước): thuyền buồm nhỏ Ship Pinnace (Poly Haven, CC0; đã bỏ buồm + dây chằng),
 * thu nhỏ, nằm nghiêng lún trong cát, gỗ sẫm phủ tảo / tảo vôi, thủng một lỗ mạn trái + một lỗ boong để bơi vào trong.
 * Rương báu (Treasure Chest) trong khoang, 2 khẩu đại bác (Cannon 01) + thùng gỗ (Barrel 01) vương trên cát.
 * Va chạm khi bơi: lưới voxel 0.25 m dựng từ bề mặt tàu (trừ chỗ thủng) -> đẩy người lặn ra khỏi vỏ tàu. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { WRECK, floorAt } from './divesite.js';
import { algae } from './reef.js';
import { mulberry32, rngKit } from './rng.js';

const BASE = import.meta.env.BASE_URL + 'assets/';
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const VOX = 0.25;

/** thuộc tính lượng tử hoá (int16 chuẩn hoá của meshopt) -> float để biến đổi tự do */
function toFloat(g) {
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k];
    if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) continue;
    const f = new Float32Array(a.count * a.itemSize),
      get = ['getX', 'getY', 'getZ', 'getW'];
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a[get[c]](i);
    g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
  }
  return g;
}
async function load(id) {
  const g = await loader.loadAsync(`${BASE}models/${id}.glb`);
  g.scene.updateMatrixWorld(true);
  return g.scene;
}

export async function addWreck(scene, { barrel = null } = {}) {
  const [ship, chest, cannon] = await Promise.all([load('ship_pinnace'), load('treasure_chest'), load('cannon_01')]);
  const group = new THREE.Group();
  group.name = 'wreck';
  const W = WRECK;
  // vị trí: đáy tàu (y gốc -2.41) lún ~1.1 m vào cát
  const y0 = floorAt(W.x, W.z) + 2.41 * W.s - 1.15;
  group.position.set(W.x, y0, W.z);
  group.rotation.set(W.pitch, W.yaw, W.roll, 'YXZ');
  group.scale.setScalar(W.s);
  group.updateMatrixWorld(true);
  // lỗ thủng (toạ độ gốc của model -> thế giới), bán kính theo m thế giới
  const toW = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(group.matrixWorld);
  const H1 = toW(4.4, 1.6, -1.5),
    H2 = toW(0.6, 4.6, 3.5);
  const holes = [new THREE.Vector4(H1.x, H1.y, H1.z, 1.35), new THREE.Vector4(H2.x, H2.y, H2.z, 1.05)];
  const meshes = [];
  ship.traverse((o) => {
    if (!o.isMesh) return;
    const g = toFloat(o.geometry.clone()).applyMatrix4(o.matrixWorld);
    const mat = algae(o.material, { k: 1, dark: 0.62, crust: 0.45, holes, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    m.name = 'wreck_' + o.name;
    group.add(m);
    meshes.push(m);
  });
  scene.add(group);
  group.updateMatrixWorld(true);

  /* ---- voxel va chạm (toạ độ cục bộ của nhóm, đơn vị thế giới: cục bộ × s) ---- */
  const box = new THREE.Box3();
  for (const m of meshes) box.expandByObject(m);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(),
    lb = new THREE.Box3();
  for (const m of meshes) {
    m.geometry.computeBoundingBox();
    lb.union(m.geometry.boundingBox);
  }
  const s = W.s,
    ox = lb.min.x * s - 0.5,
    oy = lb.min.y * s - 0.5,
    oz = lb.min.z * s - 0.5,
    NX = Math.ceil(((lb.max.x - lb.min.x) * s + 1) / VOX),
    NY = Math.ceil(((lb.max.y - lb.min.y) * s + 1) / VOX),
    NZ = Math.ceil(((lb.max.z - lb.min.z) * s + 1) / VOX),
    occ = new Uint8Array(NX * NY * NZ);
  const holeL = holes.map((h) => ({ p: new THREE.Vector3(h.x, h.y, h.z).applyMatrix4(inv).multiplyScalar(s), r: h.w * 0.85 }));
  const mark = (x, y, z) => {
    for (const h of holeL) if (Math.hypot(x - h.p.x, y - h.p.y, z - h.p.z) < h.r) return;
    const i = Math.floor((x - ox) / VOX),
      j = Math.floor((y - oy) / VOX),
      k = Math.floor((z - oz) / VOX);
    if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ) occ[(k * NY + j) * NX + i] = 1;
  };
  const a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  for (const m of meshes) {
    if (/sails|rigging/.test(m.name)) continue;
    const P = m.geometry.attributes.position,
      I = m.geometry.index;
    const n = I ? I.count : P.count;
    for (let t = 0; t < n; t += 3) {
      const ia = I ? I.getX(t) : t,
        ib = I ? I.getX(t + 1) : t + 1,
        ic = I ? I.getX(t + 2) : t + 2;
      a.fromBufferAttribute(P, ia).multiplyScalar(s);
      b.fromBufferAttribute(P, ib).multiplyScalar(s);
      c.fromBufferAttribute(P, ic).multiplyScalar(s);
      const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)),
        st = Math.max(1, Math.ceil(L / (VOX * 0.7)));
      for (let u = 0; u <= st; u++)
        for (let v = 0; v <= st - u; v++) {
          const wa = 1 - (u + v) / st,
            wb = u / st,
            wc = v / st;
          mark(a.x * wa + b.x * wb + c.x * wc, a.y * wa + b.y * wb + c.y * wc, a.z * wa + b.z * wb + c.z * wc);
        }
    }
  }
  const occAt = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ && occ[(k * NY + j) * NX + i];
  const lp = new THREE.Vector3(),
    q = new THREE.Vector3(),
    rot = new THREE.Matrix3().setFromMatrix4(group.matrixWorld).multiplyScalar(1 / s);
  /** Đẩy hình cầu (tâm p thế giới, bán kính r) ra khỏi vỏ tàu. Trả true nếu có chạm */
  function collide(p, r) {
    if (!box.containsPoint(p) && box.distanceToPoint(p) > r) return false;
    lp.copy(p).applyMatrix4(inv).multiplyScalar(s);
    let hit = false;
    for (let it = 0; it < 2; it++) {
      const ci = Math.floor((lp.x - ox) / VOX),
        cj = Math.floor((lp.y - oy) / VOX),
        ck = Math.floor((lp.z - oz) / VOX),
        R = Math.ceil(r / VOX) + 1;
      let px = 0,
        py = 0,
        pz = 0,
        n = 0;
      for (let k = ck - R; k <= ck + R; k++)
        for (let j = cj - R; j <= cj + R; j++)
          for (let i = ci - R; i <= ci + R; i++) {
            if (!occAt(i, j, k)) continue;
            // điểm gần nhất trên ô voxel
            const x0 = ox + i * VOX,
              y0v = oy + j * VOX,
              z0 = oz + k * VOX;
            q.set(Math.max(x0, Math.min(lp.x, x0 + VOX)), Math.max(y0v, Math.min(lp.y, y0v + VOX)), Math.max(z0, Math.min(lp.z, z0 + VOX)));
            const dx = lp.x - q.x,
              dy = lp.y - q.y,
              dz = lp.z - q.z,
              d = Math.hypot(dx, dy, dz);
            if (d < r && d > 1e-5) {
              const push = (r - d) / d;
              px += dx * push;
              py += dy * push;
              pz += dz * push;
              n++;
            }
          }
      if (!n) break;
      hit = true;
      const k2 = 1 / Math.max(1, n * 0.5);
      lp.x += px * k2;
      lp.y += py * k2;
      lp.z += pz * k2;
    }
    if (hit) p.copy(lp).multiplyScalar(1 / s).applyMatrix4(group.matrixWorld);
    return hit;
  }

  /* ---- đồ vật quanh / trong tàu ---- */
  const ray = new THREE.Raycaster();
  /** điểm trên vỏ tàu ngay dưới (x,z) thế giới (bắn tia từ trên xuống) */
  function onShip(x, z, from = 30) {
    ray.set(new THREE.Vector3(x, y0 + from, z), new THREE.Vector3(0, -1, 0));
    ray.far = from + 8;
    const h = ray.intersectObjects(meshes, false)[0];
    return h ? { p: h.point, n: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0) } : null;
  }
  const props = new THREE.Group();
  props.name = 'wreckProps';
  scene.add(props);
  const place = (obj, x, z, { ry = 0, tx = 0, tz = 0, sink = 0, y = null, sc = 1 } = {}) => {
    const o = obj.clone(true);
    o.traverse((m) => {
      if (m.isMesh) {
        m.material = algae(m.material, { k: 0.8, dark: 0.65, crust: 0.8 });
        m.castShadow = m.receiveShadow = true;
      }
    });
    o.scale.setScalar(sc);
    o.position.set(x, (y ?? floorAt(x, z)) - sink, z);
    o.rotation.set(tx, ry, tz, 'YXZ');
    props.add(o);
    return o;
  };
  const K = rngKit(mulberry32(808)),
    fx = Math.sin(W.yaw),
    fz = Math.cos(W.yaw), // mũi tàu
    sx = Math.cos(W.yaw),
    sz = -Math.sin(W.yaw); // mạn (+x của tàu)
  // đại bác rơi khỏi mạn, nằm nghiêng lún cát
  place(cannon, W.x + sx * 4.2 + fx * 1.5, W.z + sz * 4.2 + fz * 1.5, { ry: W.yaw + 1.2, tz: 0.35, sink: 0.18 });
  place(cannon, W.x + sx * 3.4 - fx * 3.2, W.z + sz * 3.4 - fz * 3.2, { ry: W.yaw - 0.6, tx: 0.2, tz: -1.4, sink: 0.25 });
  // rương trong khoang (dưới lỗ boong), hé nắp
  {
    const C = toW(0.4, 0, 3.0);
    const hit = (() => {
      ray.set(new THREE.Vector3(H2.x, H2.y + 0.5, H2.z), new THREE.Vector3(0, -1, 0));
      ray.far = 6;
      const h = ray.intersectObjects(meshes, false).find((h) => h.point.y < H2.y - 0.6);
      return h ? h.point.y : C.y;
    })();
    const o = place(chest, H2.x, H2.z, { ry: W.yaw + 0.4, tz: W.roll * 0.8, y: hit, sink: 0.05 });
    o.traverse((m) => {
      if (/lid/.test(m.name)) m.rotation.x = -0.5;
    });
  }
  if (barrel)
    for (let i = 0; i < 3; i++) {
      const a = K.r(0, 6.283),
        r = K.r(5, 8);
      const g = new THREE.Group();
      for (const p of barrel.parts) g.add(new THREE.Mesh(p.geo, p.mat));
      place(g, W.x + Math.cos(a) * r, W.z + Math.sin(a) * r, { ry: K.r(0, 6), tz: i ? 1.57 : 0.1, sink: i ? -0.28 : 0.2 });
    }

  /* ---- chỗ mọc san hô trên tàu (cho reef.js) ---- */
  const extra = { soft: [], fan: [], sponge: [], stag: [], brain: [], weed: [] };
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 140; i++) {
    const l = K.r(-6.4, 6.4),
      w = K.r(-1.9, 1.9),
      x = W.x + fx * l + sx * w,
      z = W.z + fz * l + sz * w,
      h = onShip(x, z);
    if (!h || h.n.y < 0.35) continue;
    if (holes.some((H) => Math.hypot(h.p.x - H.x, h.p.y - H.y, h.p.z - H.z) < H.w * 1.2)) continue;
    const key = K.pick(['soft', 'soft', 'fan', 'sponge', 'sponge', 'stag', 'brain', 'weed']);
    extra[key].push({ x: h.p.x, y: h.p.y - 0.02, z: h.p.z, s: K.r(0.4, 0.9) * (key == 'fan' ? 0.8 : 1), rot: K.r(0, 6.283), nrm: new THREE.Vector3().lerpVectors(up, h.n, 0.6).normalize() });
  }
  return {
    group,
    props,
    holes,
    extra,
    collide,
    box,
    center: new THREE.Vector3(W.x, y0, W.z),
    dispose() {
      scene.remove(group, props);
    },
  };
}
