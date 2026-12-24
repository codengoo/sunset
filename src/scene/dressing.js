/* Vật trang trí dùng model CC0 (Poly Haven), dựng lại theo mức chất lượng cùng addProps:
 * - bãi biển: cụm đá cuội nhỏ (Sand Rocks Small 01) + vỏ ốc (Lambis Shell) rải trên cát
 * - các khu khác (cầu lớn, nhà cối xay, nhà kho) thêm đồ qua DRESS_SPOTS do các module đó khai báo */
import * as THREE from 'three';
import { ISLETS, hAt } from './terrain.js';
import { IC } from './terrain.js';
import { instanced } from './props.js';
import { isClear, pathDist } from './route.js';
import { mulberry32, rngKit } from './rng.js';

/** Các module khác đăng ký đồ đặt sẵn: { id (model), x, y, z, rot, s, tx, tz, collide: r } */
export const DRESS_SPOTS = [];
export const DRESS_MODELS = [
  'sand_rocks_small_01',
  'lambis_shell',
  'street_lamp_01',
  'WoodenTable_01',
  'bench_vice_01',
  'adjustable_wrench',
  'cross_pein_hammer',
  'handsaw_wood',
  'lightbulb_01',
  'wooden_crate_01',
  'wooden_crate_02',
  'barrel_03',
  'Barrel_01',
  'metal_jerrycan',
  'rusted_spade_01',
  'wooden_axe',
  'wooden_broom',
  'wooden_ladder',
];
const N_BEACH = { low: [14, 40], mid: [34, 110], high: [60, 200] }; // [cụm cuội, vỏ ốc]

export function addDressing(scene, M, level) {
  const group = new THREE.Group(),
    circles = [],
    K = rngKit(mulberry32(1709)),
    lists = {};
  const put = (id, a) => M[id] && (lists[id] || (lists[id] = [])).push(a);

  /* bãi biển: điểm ngẫu nhiên trên dải cát 0.25–2.1m, tránh đường mòn và chỗ dốc */
  const [nR, nS] = N_BEACH[level] || N_BEACH.mid;
  const isles = [
    { x: IC.x, z: IC.y, r: 175 },
    ...ISLETS.filter((I) => I.walk).map((I) => ({ x: I.x, z: I.z, r: I.r * 1.15 })),
  ];
  const beachPt = (lo, hi) => {
    for (let k = 0; k < 400; k++) {
      const I = isles[Math.floor(K.rng() * isles.length)],
        a = K.r(0, 6.283),
        r = K.r(0.3, 1) * I.r,
        x = I.x + Math.cos(a) * r,
        z = I.z + Math.sin(a) * r,
        h = hAt(x, z);
      if (h < lo || h > hi) continue;
      if (Math.abs(hAt(x + 1, z) - h) + Math.abs(hAt(x, z + 1) - h) > 0.5) continue;
      if (pathDist(x, z) < 1.5 || !isClear(x, z, 0.4, false)) continue;
      return { x, z, h };
    }
    return null;
  };
  for (let i = 0; i < nR; i++) {
    const p = beachPt(0.3, 2.0);
    if (!p) continue;
    const s = K.r(0.28, 0.55);
    put('sand_rocks_small_01', { x: p.x, y: p.h - 0.03, z: p.z, rot: K.r(0, 6.28), sx: s, sy: s * K.r(0.8, 1.2), sz: s });
  }
  for (let i = 0; i < nS; i++) {
    const p = beachPt(0.15, 1.9);
    if (!p) continue;
    const s = K.r(0.7, 1.4);
    put('lambis_shell', { x: p.x, y: p.h - 0.01, z: p.z, rot: K.r(0, 6.28), tx: K.r(-0.25, 0.25), tz: K.r(-0.3, 0.3), sx: s, sy: s, sz: s });
  }

  /* đồ đặt sẵn của các khu */
  for (const d of DRESS_SPOTS) {
    const s = d.s || 1;
    put(d.id, { x: d.x, y: d.y, z: d.z, rot: d.rot || 0, tx: d.tx || 0, tz: d.tz || 0, sx: s, sy: s, sz: s });
    if (d.collide) circles.push({ x: d.x, z: d.z, r: d.collide, y: d.y });
  }

  let inst = 0;
  for (const [id, list] of Object.entries(lists)) {
    const small = /shell|wrench|hammer|saw|bulb|axe|spade/.test(id);
    const r = instanced(M[id], list, { shadow: !small, look: id == 'lambis_shell' ? null : undefined });
    group.add(r.group);
    inst += list.length;
  }
  scene.add(group);
  return { group, colliders: { circles }, stats: { dressing: inst } };
}
