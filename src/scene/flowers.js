/* Hoa dại CC0 (Poly Haven: Empodium, Gazania, Heliophila, Stinkkruid, Ursinia, Dandelion, Periwinkle):
 * dày trên đỉnh núi quanh chòi, vài bãi hoa trên sườn và trên hai đảo nối cầu. Mỗi bãi chủ yếu một loài.
 * Chỉ dựng hoa trong bán kính quanh máy quay (theo mức chất lượng), co nhỏ dần ở rìa; lay theo gió. */
import * as THREE from 'three';
import { LH, SUMMIT, isClear } from './route.js';
import { ISLETS, hAt, meshH, slope } from './terrain.js';
import { loadParts } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm, windy } from './util.js';
import { grassFade } from './vegetation.js';

const SP = [
  // id, tỉ lệ cỡ [min,max], nghiêng màu
  ['flower_empodium', [1.3, 1.9]],
  ['flower_gazania', [0.6, 0.9]],
  ['flower_heliophila', [1.0, 1.5]],
  ['flower_stinkkruid', [1.4, 2.0]],
  ['flower_ursinia', [1.3, 1.9]],
  ['dandelion_01', [1.6, 2.3]],
  ['periwinkle_plant', [1.0, 1.5]],
];
const RAD = { low: 30, mid: 52, high: 76 },
  LVL = { low: 0.5, mid: 0.78, high: 1 }, // phần hoa giữ lại theo mức (Cao dày nhất)
  CH = 12;
const WALK = ISLETS.filter((I) => I.walk);
/** mật độ hoa (cây/m²) tại (x,z,h): đỉnh núi dày, bãi hoa rải rác trên sườn và đảo */
export function density(x, z, h) {
  const ds = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
  const patch = fbm(x * 0.045 + 3.3, z * 0.045 - 1.7);
  if (ds < 36) return (ds < 5.4 ? 0 : 6) * (0.55 + Math.max(0, patch - 0.3) * 2.4);
  if (h < 2.8 || h > (x < -800 ? 170 : 52)) return 0; // Đảo núi lớn (x < -800) cao hơn nhiều
  // bãi hoa trên sườn / đảo (rộng, dày) + hoa lẻ rải khắp bãi cỏ
  const isle = x < -20 || z < -300 ? 1.35 : 1;
  return (Math.max(0, patch - 0.47) * 22 + 0.22) * isle;
}
/** trên đỉnh: chừa chòi + bậc lên chòi và cụm đá tảng (hoa được mọc sát quanh chòi) */
function summitBusy(x, z) {
  const dx = x - SUMMIT.x,
    dz = z - SUMMIT.z;
  return Math.hypot(dx, dz) < 5.4 || Math.hypot(dx - 8.2, dz - 4.5) < 3.2 || Math.hypot(x - LH.x, z - LH.z) < LH.RT + 0.35;
}
const CHUNKS = new Map();
export function chunk(ci, cj) {
  const key = ci + ',' + cj;
  let C = CHUNKS.get(key);
  if (C) return C;
  const K = rngKit(mulberry32((ci * 92821) ^ (cj * 68917) ^ 777)),
    out = [];
  for (let i = 0; i < CH * CH * 8; i++) {
    const x = ci * CH + K.rng() * CH,
      z = cj * CH + K.rng() * CH,
      keep = K.rng(),
      rot = K.r(0, 6.283),
      sc = K.rng(),
      v = K.rng();
    const h = hAt(x, z);
    if (keep > density(x, z, h) / 8 || h < 2.8 || slope(x, z, h) > 1.4 || isClear(x, z, 0.25, false) || summitBusy(x, z)) continue;
    // loài theo bãi (nhiễu tần số thấp), thỉnh thoảng lẫn loài khác
    const f = fbm(x * 0.06 - 7, z * 0.06 + 2.5) * 2.2 + (v < 0.12 ? v * 8 : 0);
    const s = Math.floor((((f % 1) + 1) % 1) * SP.length);
    out.push([x, meshH(x, z), z, rot, sc, s, v < 0.5 ? 0 : 1, K.rng(), K.rng()]);
  }
  CHUNKS.set(key, out);
  return out;
}

export function addFlowers(scene, level = 'mid') {
  const group = new THREE.Group(),
    R = RAD[level] || RAD.mid,
    lk = LVL[level] || LVL.mid,
    meshes = [];
  let ready = false;
  const loader = new THREE.TextureLoader(),
    base = (import.meta.env ? import.meta.env.BASE_URL : '/') + 'assets/';
  const cap = Math.ceil(Math.PI * R * R * 2.6 * lk) + 1500;
  loadParts('flowers').then((parts) => {
    SP.forEach(([id], si) => {
      const t = loader.load(`${base}textures/${id}_diffuse_512.webp`);
      t.colorSpace = THREE.SRGBColorSpace;
      t.flipY = false; // UV glTF
      t.anisotropy = 4;
      const mat = grassFade(
        windy(
          new THREE.MeshStandardMaterial({
            map: t,
            side: THREE.DoubleSide,
            roughness: 0.8,
            metalness: 0,
            envMapIntensity: 0.5,
          }),
          0.9,
          1.6,
        ),
        R,
      );
      for (const v of ['a', 'b']) {
        const g = parts[id + '_' + v];
        if (!g) continue;
        const m = new THREE.InstancedMesh(g, mat, Math.ceil(cap / 4));
        m.count = 0;
        m.frustumCulled = false;
        m.receiveShadow = true;
        m.userData.k = [si, v == 'a' ? 0 : 1];
        group.add(m);
        meshes.push(m);
      }
    });
    ready = true;
    lastX = 1e9;
  });
  scene.add(group);
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _p = new THREE.Vector3(),
    _s = new THREE.Vector3(),
    UP = new THREE.Vector3(0, 1, 0);
  let lastX = 1e9,
    lastZ = 1e9,
    total = 0;
  function update(cp) {
    if (!ready || Math.hypot(cp.x - lastX, cp.z - lastZ) < 5) return;
    lastX = cp.x;
    lastZ = cp.z;
    for (const m of meshes) m.count = 0;
    const n = Math.ceil(R / CH) + 1,
      c0 = Math.floor(cp.x / CH),
      c1 = Math.floor(cp.z / CH);
    const byKey = new Map(meshes.map((m) => [m.userData.k.join(), m]));
    // ô gần máy quay trước (để khi đầy bộ đệm thì chỉ mất hoa ở xa)
    const cells = [];
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const cx = (c0 + i) * CH + CH / 2,
          cz = (c1 + j) * CH + CH / 2,
          d = Math.hypot(cx - cp.x, cz - cp.z);
        if (d <= R + CH) cells.push([d, i, j, cx, cz]);
      }
    cells.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, cx, cz] of cells) {
      // chỉ trên đảo chính quanh núi + hai đảo nối cầu
      if (Math.hypot(cx - 150, cz) > 200 && !WALK.some((I) => Math.hypot(cx - I.x, cz - I.z) < I.r * 1.1)) continue;
      for (const f of chunk(c0 + i, c1 + j)) {
        const d = Math.hypot(f[0] - cp.x, f[2] - cp.z);
        // xa thì thưa nhanh (hoa nhỏ, xa không thấy rõ): giữ 100% trong 12m, còn ~4% ở rìa
        const fa = Math.min(1, Math.max(0, (d - 12) / (R - 12)));
        if (d > R || f[8] > lk || f[7] > 0.04 + 0.96 * (1 - fa) ** 3) continue;
        const m = byKey.get(f[5] + ',' + f[6]);
        if (!m || m.count >= m.instanceMatrix.count) continue;
        const [lo, hi] = SP[f[5]][1],
          k = lo + (hi - lo) * f[4];
        _q.setFromAxisAngle(UP, f[3]);
        _m.compose(_p.set(f[0], f[1] - 0.02, f[2]), _q, _s.set(k, k * (0.9 + f[4] * 0.2), k));
        m.setMatrixAt(m.count++, _m);
      }
    }
    total = 0;
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      total += m.count;
    }
  }
  return {
    group,
    update,
    get count() {
      return total;
    },
    dispose() {
      scene.remove(group);
      for (const m of meshes) m.dispose();
    },
  };
}
