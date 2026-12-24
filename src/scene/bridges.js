/* Cầu gỗ dài (kiểu cầu giàn trên cọc) nối đảo chính với đảo nhỏ phía tây nam.
 * Mặt cầu hơi vồng ở giữa (~4.5m trên mặt biển), hai đầu chạm đất; cọc đôi mỗi 4.5m có giằng chéo, dầm dọc,
 * ván sàn (Weathered Planks), lan can (Raw Plank Wall dãi nắng). Đi bộ được từ đầu này sang đầu kia. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLEAR_CIRCLES } from './route.js';
import { ISLETS, hAt } from './terrain.js';
import { WEATHERED, matte, pbrMat, timberBox } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { addBigBridge } from './bigbridge.js';
import { addGrime } from './groundgrime.js';

/** Tìm hai đầu cầu: từ đầu đường mòn (sx,sz) hướng về tâm đảo I */
function span(sx, sz, I) {
  const dx = I.x - sx,
    dz = I.z - sz,
    l = Math.hypot(dx, dz),
    ux = dx / l,
    uz = dz / l;
  let t = -8;
  while (t < l && hAt(sx + ux * t, sz + uz * t) > 1.0) t += 0.5;
  const tA = t - 4; // bắt đầu trên bờ (đất cao ~1.5m+)
  while (t < l && hAt(sx + ux * t, sz + uz * t) < 1.8) t += 0.5;
  const tB = t + 3;
  const A = { x: sx + ux * tA, z: sz + uz * tA },
    B = { x: sx + ux * tB, z: sz + uz * tB };
  return { A, B, ux, uz, L: tB - tA };
}
export const BRIDGES = [span(8, 60.5, ISLETS.find((q) => q.id == 'sw'))].map((b, i) => {
  const yA = hAt(b.A.x, b.A.z) + 0.12,
    yB = hAt(b.B.x, b.B.z) + 0.12,
    mid = 4.6;
  // mặt cầu: nội suy hai đầu + vồng, nối êm vào đất (độ dốc 0 ở hai đầu không cần: bậc nhỏ ở đầu cầu)
  const deckY = (t) => {
    const u = Math.max(0, Math.min(1, t / b.L)),
      base = yA + (yB - yA) * u,
      bow = Math.sin(Math.PI * u);
    return base + Math.max(0, mid - (yA + yB) / 2) * Math.pow(bow, 0.6);
  };
  CLEAR_CIRCLES.push({ x: b.A.x, z: b.A.z, r: 3 }, { x: b.B.x, z: b.B.z, r: 3.5 });
  return { ...b, deckY, seed: 41 + i };
});

export function addBridges(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group(),
    texSize = level == 'low' ? 512 : 1024,
    segs = [],
    decks = [];
  const deckMat = matte(pbrMat('weathered_planks', texSize, 1, { vertexColors: true }), { ...WEATHERED, sat: 0.35 });
  deckMat.color.setRGB(1.55, 1.3, 1.05);
  const woodMat = matte(pbrMat('raw_plank_wall', texSize, 1, { vertexColors: true }), { ...WEATHERED, sat: 0.28 });
  woodMat.color.setRGB(0.95, 0.9, 0.84);
  const HW = 1.05; // nửa bề rộng mặt cầu

  for (const B of BRIDGES) {
    const K = rngKit(mulberry32(B.seed)),
      yaw = Math.atan2(B.ux, B.uz), // trục cầu = +z cục bộ
      planks = [],
      frame = [];
    const P = (t, o, y) => [B.A.x + B.ux * t + B.uz * o, y, B.A.z + B.uz * t - B.ux * o];
    // màu từng thanh (đỉnh): sáng tối khác nhau; cọc: rêu tảo sẫm gần mặt nước
    const tone = (g, k, algae = false) => {
      const p = g.attributes.position,
        c = [];
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i),
          a = algae ? Math.max(0, Math.min(1, (0.9 - y) / 0.8)) : 0;
        c.push(k * (1 - a * 0.65), k * (1 - a * 0.5), k * (1 - a * 0.7));
      }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      return g;
    };
    const put = (g, t, o, y, arr, k, rotY = 0, algae = false) => {
      g = g.index ? g.toNonIndexed() : g;
      g.rotateY(yaw + rotY);
      const [x, , z] = P(t, o, 0);
      g.translate(x, y, z);
      arr.push(tone(g, k, algae));
    };
    // ván sàn ngang (dọc x cục bộ), mỗi 0.3m
    for (let t = 0.15; t < B.L; t += 0.3) {
      const y = B.deckY(t),
        g = timberBox(HW * 2 + K.r(-0.06, 0.06), 0.06, 0.27, K, 1.6);
      // dốc theo mặt cầu
      const dy = B.deckY(t + 0.15) - B.deckY(t - 0.15);
      g.rotateX(-Math.atan2(dy, 0.3));
      put(g, t, K.r(-0.03, 0.03), y - 0.03, planks, K.r(0.7, 1.05), K.r(-0.015, 0.015));
    }
    // khung: mỗi 4.5m một vì cọc đôi + xà ngang + giằng chéo; dầm dọc dưới sàn; cột lan can mỗi 2.25m + 2 thanh vịn
    const BENT = 4.5;
    for (let t = 1.2; t < B.L - 0.5; t += BENT) {
      const y = B.deckY(t),
        gnd = hAt(...[P(t, 0, 0)[0], P(t, 0, 0)[2]]);
      const bot = Math.min(gnd, -2.5) - 0.3,
        h = y - 0.12 - bot;
      if (y - gnd > 0.5) {
        for (const sd of [-1, 1]) {
          const g = new THREE.CylinderGeometry(0.13, 0.15, h, 7).translate(0, bot + h / 2, 0);
          g.rotateZ(sd * 0.04);
          put(boxishUV(g), t, sd * (HW - 0.05), 0, frame, K.r(0.6, 0.85), 0, true);
        }
        put(timberBox(HW * 2 + 0.5, 0.2, 0.2, K), t, 0, y - 0.22, frame, K.r(0.7, 0.9));
        // giằng chéo X (chỉ phần trên mặt nước)
        const top = y - 0.35,
          low = Math.max(gnd + 0.2, Math.max(0.2, y - 3.2));
        if (top - low > 0.8) {
          const len = Math.hypot(HW * 2, top - low),
            ang = Math.atan2(top - low, HW * 2);
          for (const sd of [-1, 1]) {
            const g = timberBox(len, 0.12, 0.08, K);
            g.rotateZ(sd * ang);
            put(g, t, 0, (top + low) / 2, frame, K.r(0.65, 0.85));
          }
        }
      }
    }
    for (let t = 0; t < B.L; t += BENT) {
      const e = Math.min(B.L, t + BENT),
        m = (t + e) / 2,
        y = B.deckY(m) - 0.14,
        dy = B.deckY(e) - B.deckY(t);
      for (const o of [-HW + 0.1, 0, HW - 0.1]) {
        const g = timberBox(0.14, 0.18, Math.hypot(e - t, dy) + 0.05, K);
        g.rotateX(-Math.atan2(dy, e - t));
        put(g, m, o, y, frame, K.r(0.6, 0.8));
      }
    }
    // lan can
    const POST = 2.25;
    for (let t = 0.4; t < B.L - 0.2; t += POST) {
      for (const sd of [-1, 1]) {
        const y = B.deckY(t);
        put(timberBox(0.1, 1.05, 0.1, K), t, sd * (HW - 0.02), y + 0.5, frame, K.r(0.7, 0.95), K.r(-0.03, 0.03));
        const e = Math.min(B.L - 0.2, t + POST);
        if (e - t < 0.5) continue;
        const ym = B.deckY((t + e) / 2),
          dy = B.deckY(e) - y;
        for (const hh of [1.0, 0.55]) {
          const g = timberBox(0.07, hh > 0.9 ? 0.09 : 0.06, Math.hypot(e - t, dy), K);
          g.rotateX(-Math.atan2(dy, e - t));
          put(g, (t + e) / 2, sd * (HW - 0.02), ym + hh, frame, K.r(0.75, 1));
        }
        // va chạm lan can
        const [ax, , az] = P(t, sd * (HW - 0.02), 0),
          [bx, , bz] = P(e, sd * (HW - 0.02), 0);
        segs.push({
          ax,
          az,
          bx,
          bz,
          r: 0.06,
          top: Math.max(y, B.deckY(e)) + 1.0,
        });
      }
    }
    const pm = new THREE.Mesh(mergeGeometries(planks), deckMat),
      fm = new THREE.Mesh(mergeGeometries(frame), woodMat);
    pm.castShadow = pm.receiveShadow = fm.castShadow = fm.receiveShadow = true;
    group.add(pm, fm);
    // mặt sàn đi bộ: một hình chữ nhật quay, độ cao theo vị trí dọc cầu
    const cx = B.A.x + (B.ux * B.L) / 2,
      cz = B.A.z + (B.uz * B.L) / 2;
    decks.push({
      x: cx,
      z: cz,
      c: B.ux,
      s: B.uz,
      hl: B.L / 2,
      hw: HW - 0.1,
      rot: yaw,
      yf: (a) => B.deckY(a + B.L / 2),
      surf: 'wood',
    });
  }
  // cầu đá vòm lớn sang Đảo đông bắc
  const big = addBigBridge(scene, { level });
  scene.remove(big.group);
  group.add(big.group);
  segs.push(...big.colliders.segs);
  decks.push(...big.colliders.decks);
  scene.add(group);
  addGrime(group);
  return { group, colliders: { circles: [], segs, decks }, setNight: big.setNight };
}

/** UV theo mét cho cọc tròn (u quanh thân, v dọc thân) */
function boxishUV(g) {
  const p = g.attributes.position,
    uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, p.getY(i) / 1.87);
  return g;
}
