/* Sinh vật: cá heo, cá nhảy, cua, đom đóm (đêm), bướm (ngày), chim rừng + hiệu ứng nước dùng chung.
 * Mọi loài dựng bằng code, vẽ bằng InstancedMesh (2 mức chi tiết), chỉ mô phỏng quanh máy quay.
 * Mức chất lượng Thấp giảm số con; Vừa / Cao giữ đủ. Âm thanh: sự kiện (tóe nước, phụt hơi, chim bay, hót) +
 * điểm định vị 3D cho ếch / côn trùng ban đêm — xử lý ở src/audio/faunaSound.js. */
import * as THREE from 'three';
import { createSplash } from './splash.js';
import { createDolphins } from './dolphins.js';
import { createFish } from './fish.js';
import { createCrabs } from './crabs.js';
import { createFireflies } from './fireflies.js';
import { createButterflies } from './butterflies.js';
import { createSongbirds } from './songbirds.js';
import { treesNear, wetSpots } from './habitat.js';
import { hAt } from '../terrain.js';
import { FAUNA_SPOTS as SPOTS, ss } from './common.js';
import { LAKE, lakeQ } from '../lakesite.js';
import { TERRACE, TF } from '../terracesite.js';

// Hồ Núi Mây: cá nhảy trên mặt hồ, đom đóm ven hồ (tiếng ếch / côn trùng ven hồ đã có ở lakeSound.js)
SPOTS.lakes.push({ x: LAKE.x, z: LAKE.z, r: LAKE.R * 1.2, y: LAKE.L, inside: (x, z) => lakeQ(x, z).e < -3, dep: (x, z) => LAKE.D * Math.pow(Math.max(0, 1 - lakeQ(x, z).p ** 2), 1.5), frogs: false });
// Ruộng bậc thang Bản Mây: đom đóm trên ruộng, ếch nhái + côn trùng ban đêm (vài điểm dọc trục ruộng)
for (const k of [-60, -30, 0, 30, 60]) SPOTS.paddies.push({ x: TERRACE.x + TF.ax * k, z: TERRACE.z + TF.az * k, r: 32, y: null });
export { FAUNA_SPOTS } from './common.js';

export function addFauna(scene, { getVeg }) {
  const events = [];
  const fx = createSplash(scene);
  const dolphins = createDolphins(scene, fx, events);
  const fish = createFish(scene, fx, events);
  const crabs = createCrabs(scene, events);
  const fireflies = createFireflies(scene);
  const butterflies = createButterflies(scene);
  const birds = createSongbirds(scene, events, getVeg);
  let level = 'mid',
    alt = 20,
    day = 1,
    night = 0,
    dawn = 0,
    clock = 0;
  const light = new THREE.Color();
  let WET = null;

  function setSun(a, sunX = 0) {
    alt = a;
    day = ss(-4, 8, a);
    night = 1 - ss(-7, -1, a);
    // bình minh: mặt trời phía đông, thấp
    dawn = sunX > 0 ? ss(-7, -2, a) * (1 - ss(14, 24, a)) : 0;
    // tia nước / bọt: sáng theo trời (ban đêm xanh tối)
    light.setRGB(0.05, 0.07, 0.11).lerp(new THREE.Color(2.4, 2.35, 2.25), ss(-6, 12, a));
    fx.setLight(light);
  }
  setSun(20);

  /** dt (s), tw (giây đồng hồ gió), cam (Vector3), run (đang chạy), vh (cao khung nhìn px / (2 tan(fov/2))) */
  let frozen = false;
  const last = new THREE.Vector3(1e9, 0, 0);
  let spd = 0;
  function update(dt, tw, cam, { px = 600 } = {}) {
    if (frozen) dt = 0;
    clock += dt;
    // tốc độ người đi (chạy thì chim / cua sợ từ xa hơn)
    const mv = Math.hypot(cam.x - last.x, cam.z - last.z);
    spd += ((mv < 50 ? mv / Math.max(dt, 1e-3) : 0) - spd) * Math.min(1, dt * 4);
    last.copy(cam);
    const run = spd > 4.2;
    dt = Math.min(dt, 0.1);
    fx.setPx(px);
    fireflies.setPx(px);
    dolphins.update(dt, tw, cam);
    fish.update(dt, tw, cam, true);
    crabs.update(dt, cam, run, level);
    fireflies.update(tw, cam, night, level);
    butterflies.update(dt, cam, day * ss(6, 14, alt), level);
    birds.update(dt, tw, cam, run, day, dawn, level);
    fx.update(dt, tw);
    for (const e of events) if (e.at == null) e.at = clock;
    if (events.length > 40) events.splice(0, events.length - 40);
  }

  /* điểm âm thanh nền: dế / côn trùng ở các nút lưới 24 m quanh máy quay có cỏ cây; ếch ở chỗ ẩm gần nhất */
  const _ins = [];
  let insKey = '';
  function insects(cam) {
    const G = 24,
      ci = Math.round(cam.x / G),
      cj = Math.round(cam.z / G),
      key = ci + ',' + cj;
    if (key == insKey) return _ins;
    insKey = key;
    _ins.length = 0;
    for (let j = cj - 2; j <= cj + 2; j++)
      for (let i = ci - 2; i <= ci + 2; i++) {
        const x = i * G + ((i * 7 + j * 13) % 5),
          z = j * G + ((i * 11 + j * 3) % 5),
          h = hAt(x, z);
        if (h < 2.5) continue;
        const T = treesNear(x, z, 16);
        _ins.push({ x, y: h + 0.3, z, d: Math.hypot(x - cam.x, z - cam.z), k: T.c > 0 ? 1 : 0.6 });
      }
    _ins.sort((a, b) => a.d - b.d);
    _ins.length = Math.min(_ins.length, 4);
    return _ins;
  }
  function frogs(cam) {
    WET ||= wetSpots();
    const out = [];
    for (const w of WET) {
      const d = Math.hypot(w.x - cam.x, w.z - cam.z);
      if (d < 180) out.push({ x: w.x, y: w.y != null ? w.y : hAt(w.x, w.z), z: w.z, d, kind: w.kind });
    }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, 3);
  }
  const AS = { events: [], night: 0, day: 1, dawn: 0, frogs: [], insects: [], dolphin: null };
  /** trạng thái cho âm thanh (lấy hết sự kiện mới) */
  function audio(cam) {
    AS.events.length = 0;
    for (const e of events) if (clock - e.at < 0.5) AS.events.push(e);
    events.length = 0;
    AS.night = night;
    AS.day = day;
    AS.dawn = dawn;
    AS.frogs = night > 0.05 ? frogs(cam) : [];
    AS.insects = night > 0.05 ? insects(cam) : [];
    AS.dolphin = dolphins.nearest(cam);
    return AS;
  }

  return {
    setSun,
    /** dừng hình sinh vật (chụp ảnh) */
    freeze(v = true) {
      frozen = v;
    },
    setLevel(q) {
      level = q;
    },
    update,
    audio,
    dolphins,
    fish,
    crabs,
    fireflies,
    butterflies,
    birds,
    fx,
  };
}
