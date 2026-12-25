/* Đường ngang có rào chắn: ray chính × đường bắc đảo chính (railsite.js XING, góc ~47°), ngay sau ngã ba đầu Cầu Mây.
 *  - Mặt đường ngang: tấm cao su đúc (Rubber Tiles) lát giữa hai ray và hai bên ray, chừa khe ray; mặt nhựa đường thấp hơn
 *    đỉnh ray 1 cm (roadnet.js vuốt cao độ) nên ray nằm phẳng với mặt đường.
 *  - Mỗi chiều xe một cần chắn (sọc đỏ – trắng, cột sơn vàng đen + đối trọng) đặt bên phải đường, cách tim ray đủ xa để cần hạ
 *    không chạm khổ tàu; cột đèn đỏ nhấp nháy luân phiên (đèn tự phát sáng), vạch dừng trắng trên làn; biển báo "Giao nhau với
 *    đường sắt có rào chắn" phía đông.
 *  - Hoạt động theo tàu khách (rail.trains.state()): tàu tới gần (≤ 170 m, đang chạy về phía đường ngang) hoặc đang chiếm đường
 *    ngang, hoặc đỗ ở Ga Hoàng Hôn sắp chạy -> đèn nháy, sau 4 s cần hạ (≈ 6 s); tàu qua hết -> cần nâng, tắt đèn. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAUGE, PAX, TRK, XING } from './railsite.js';
import { WAY, XS, wayAt } from './roadnet.js';
import { hAt } from './terrain.js';
import { boxUV, matte, pbrMat } from './props.js';
import { registerRegion } from './regions.js';
import { EXTRA_MARKS } from './mapextra.js';

const LB = 9.6, // chiều dài cần chắn (m)
  A_GATE = 9.6, // cách điểm giao dọc tim đường (m): cần hạ cách tim ray ≥ 3.5 m trên cả bề rộng đường
  L_POST = XS.paved + 1.4, // cột cách tim đường (mép nhựa + 1.4 m)
  UP = 1.48; // góc cần khi nâng (rad)

function stripeGeo(len, h, d) {
  // cần chắn: hộp dài theo +x, đổi màu đỏ / trắng mỗi 0.5 m (màu đỉnh)
  const gs = [];
  const n = Math.round(len / 0.5);
  for (let i = 0; i < n; i++) {
    const g = new THREE.BoxGeometry(len / n, h * (1 - (0.35 * i) / n), d * (1 - (0.3 * i) / n)).translate(((i + 0.5) * len) / n, 0, 0).toNonIndexed();
    const red = i % 2 == 0;
    const c = new Float32Array(g.attributes.position.count * 3);
    for (let k = 0; k < c.length; k += 3) c.set(red ? [0.72, 0.06, 0.05] : [0.93, 0.92, 0.88], k);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    gs.push(g);
  }
  return mergeGeometries(gs);
}
function warnTex(size) {
  // biển W.210: tam giác vàng viền đỏ, hình hàng rào chắn đen
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d'),
    s = size;
  g.clearRect(0, 0, s, s);
  const tri = (k, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(s / 2, s * (0.06 + k));
    g.lineTo(s * (0.97 - k * 1.15), s * (0.92 - k * 0.6));
    g.lineTo(s * (0.03 + k * 1.15), s * (0.92 - k * 0.6));
    g.closePath();
    g.fill();
  };
  tri(0, '#c8161d');
  tri(0.1, '#f5c400');
  g.fillStyle = '#111';
  const y0 = s * 0.56,
    w = s * 0.42;
  g.fillRect(s / 2 - w / 2, y0, w, s * 0.05);
  g.fillRect(s / 2 - w / 2, y0 + s * 0.12, w, s * 0.05);
  for (const f of [-0.42, -0.14, 0.14, 0.42]) g.fillRect(s / 2 + f * w - s * 0.02, y0 - s * 0.06, s * 0.04, s * 0.3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function addLevelCrossing(scene, { walker = null } = {}) {
  const group = new THREE.Group();
  group.name = 'levelCrossing';
  if (!XING) return { group, setNight() {}, update() {} };
  const w = WAY.main,
    sX = w.sXing,
    r = TRK.main.at(XING.s, {}),
    rt = [r.tx, r.tz],
    rm = [r.tz, -r.tx], // pháp tuyến trái của ray
    pr = wayAt(w, sX),
    u = [pr.tx, pr.tz],
    nR = [u[1], -u[0]], // pháp tuyến trái của đường
    yRoad = pr.y;
  const at = (a, l) => {
    const q = wayAt(w, sX + a);
    return { x: q.x + q.tz * l, z: q.z - q.tx * l, y: q.y, tx: q.tx, tz: q.tz };
  };
  const parts = { rubber: [], post: [], steel: [], paint: [] };

  /* tấm cao su đường ngang: dải theo phương ray, cắt bởi hai mép đường (|l| ≤ mép nhựa + bó vỉa) */
  {
    const rn = rt[0] * nR[0] + rt[1] * nR[1],
      mn = rm[0] * nR[0] + rm[1] * nR[1],
      E = XS.paved + 0.2,
      H = GAUGE / 2,
      y = XING.y - 0.004;
    const strips = [
      [-H + 0.075, H - 0.075],
      [H + 0.075, H + 0.75],
      [-H - 0.75, -H - 0.075],
    ];
    const pos = [],
      uv = [];
    for (const [d0, d1] of strips) {
      const P = (d, l) => {
        const s = (l - d * mn) / rn;
        return [XING.x + rt[0] * s + rm[0] * d, XING.z + rt[1] * s + rm[1] * d, s];
      };
      const a = P(d0, -E),
        b = P(d1, -E),
        c = P(d1, E),
        d = P(d0, E);
      const q = [a, b, c, a, c, d],
        dd = [d0, d1, d1, d0, d1, d0];
      q.forEach((p, i) => {
        pos.push(p[0], y, p[1]);
        uv.push(p[2] * 0.8, dd[i] * 0.8);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    // hướng mặt lên
    const nrm = g.attributes.normal;
    for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) for (let k = 0; k < 3; k++) nrm.setY(i, Math.abs(nrm.getY(i)));
    parts.rubber.push(g);
  }
  /* vạch dừng (sơn trắng) trên làn phải mỗi chiều, cách điểm giao 12.5 m */
  for (const sd of [-1, 1]) {
    const a0 = sd * (A_GATE + 2.9),
      l0 = -sd * 0.15,
      l1 = -sd * (XS.lane + 0.1);
    const A = at(a0 - 0.2, l0),
      B = at(a0 - 0.2, l1),
      C = at(a0 + 0.2, l1),
      D = at(a0 + 0.2, l0);
    const g = new THREE.BufferGeometry();
    const y = (p) => p.y + 0.012;
    g.setAttribute('position', new THREE.Float32BufferAttribute([A.x, y(A), A.z, B.x, y(B), B.z, C.x, y(C), C.z, A.x, y(A), A.z, C.x, y(C), C.z, D.x, y(D), D.z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    g.computeVertexNormals();
    const nrm = g.attributes.normal;
    for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
    parts.paint.push(g);
  }

  /* cần chắn + cột đèn: sd = -1 cho xe đi theo +u (đặt trước điểm giao, bên phải = −n), sd = +1 cho chiều ngược lại */
  const gates = [],
    lamps = [],
    circles = [];
  const lampMatOn = new THREE.MeshStandardMaterial({ color: 0x3a0503, emissive: 0xff1a08, emissiveIntensity: 0, roughness: 0.35, metalness: 0 });
  const lampMatOn2 = lampMatOn.clone();
  const boomMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1 });
  for (const sd of [-1, 1]) {
    const a = sd * A_GATE,
      l = sd < 0 ? -L_POST : L_POST, // bên phải chiều đi
      P = at(a, l),
      g0 = hAt(P.x, P.z),
      base = Math.min(g0, P.y - 0.15) - 0.25;
    // hướng cần: từ cột vào giữa đường (về phía l = 0)
    const toward = l < 0 ? [nR[0], nR[1]] : [-nR[0], -nR[1]],
      yaw = Math.atan2(-toward[1], toward[0]);
    // cột cần chắn (sơn vàng – đen) + bệ bê tông
    const yP = P.y + 1.05;
    parts.post.push(boxUV(new THREE.BoxGeometry(0.62, P.y + 0.12 - base, 0.62).translate(P.x, (base + P.y + 0.12) / 2, P.z), 1));
    const cab = new THREE.BoxGeometry(0.34, 0.95, 0.34).translate(0, 0.475, 0).rotateY(yaw).translate(P.x, P.y + 0.12, P.z);
    parts.steel.push(boxUV(cab, 1));
    // cần (nhóm quay quanh trục ngang theo hướng đường)
    const piv = new THREE.Group();
    piv.position.set(P.x, yP, P.z);
    piv.rotation.y = yaw;
    const arm = new THREE.Group();
    piv.add(arm);
    moving(arm);
    const boom = new THREE.Mesh(stripeGeo(LB, 0.13, 0.09).translate(0.25, 0, 0), boomMat);
    boom.castShadow = true;
    arm.add(boom);
    const cw = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.32, 0.22).translate(-0.45, 0, 0), new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.3 }));
    cw.castShadow = true;
    arm.add(cw);
    // đèn nhỏ đỏ trên cần
    for (const k of [0.35, 0.65, 0.95]) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), k == 0.65 ? lampMatOn2 : lampMatOn);
      m.position.set(0.25 + LB * k, 0.1, 0);
      arm.add(m);
    }
    arm.rotation.z = UP;
    group.add(piv);
    gates.push({ arm, ang: UP });
    circles.push({ x: P.x, z: P.z, r: 0.36, y: P.y });
    // cột đèn tín hiệu (sau cần 1.1 m, cùng phía): cột thép + xà ngang 2 đèn đỏ quay về xe tới + tấm nền đen
    {
      const Q = at(a + sd * 1.1, l + (l < 0 ? -0.25 : 0.25)),
        gq = Math.min(hAt(Q.x, Q.z), Q.y - 0.15) - 0.3,
        top = Q.y + 3.3,
        face = Math.atan2(sd * Q.tx, sd * Q.tz); // mặt đèn nhìn về phía xe tới (−chiều đi)
      parts.steel.push(boxUV(new THREE.CylinderGeometry(0.07, 0.08, top - gq, 10).translate(Q.x, (top + gq) / 2, Q.z), 1));
      const bar = new THREE.BoxGeometry(1.25, 0.1, 0.08).rotateY(face).translate(Q.x, Q.y + 2.75, Q.z);
      parts.steel.push(boxUV(bar, 1));
      for (const e of [-0.42, 0.42]) {
        const ox = Math.cos(face) * e,
          oz = -Math.sin(face) * e;
        const back = new THREE.CylinderGeometry(0.26, 0.26, 0.04, 20).rotateX(Math.PI / 2).rotateY(face).translate(Q.x + ox, Q.y + 2.75, Q.z + oz);
        parts.steel.push(boxUV(back, 1));
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 16).rotateX(Math.PI / 2), e < 0 ? lampMatOn : lampMatOn2);
        lens.rotation.y = face;
        lens.position.set(Q.x + ox + Math.sin(face) * 0.04, Q.y + 2.75, Q.z + oz + Math.cos(face) * 0.04);
        group.add(lens);
        // mái che đèn
        const hood = new THREE.BoxGeometry(0.28, 0.03, 0.18).translate(0, 0.14, 0.09).rotateY(face).translate(Q.x + ox, Q.y + 2.75, Q.z + oz);
        parts.steel.push(boxUV(hood, 1));
      }
      lamps.push(Q);
      circles.push({ x: Q.x, z: Q.z, r: 0.12, y: Q.y });
    }
  }
  /* biển báo W.210 phía đông (chiều xe xuống từ đường ven biển), cách điểm giao 40 m, bên phải chiều đi */
  {
    const Q = at(40, XS.paved + 1.0),
      g0 = Math.min(hAt(Q.x, Q.z), Q.y - 0.1) - 0.3,
      face = Math.atan2(Q.tx, Q.tz),
      top = Q.y + 2.6;
    parts.steel.push(boxUV(new THREE.CylinderGeometry(0.04, 0.04, top - g0, 8).translate(Q.x, (top + g0) / 2, Q.z), 1));
    circles.push({ x: Q.x, z: Q.z, r: 0.08, y: Q.y });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshStandardMaterial({ map: warnTex(256), transparent: true, alphaTest: 0.5, roughness: 0.5, metalness: 0, side: THREE.DoubleSide, forceSinglePass: true }));
    m.position.set(Q.x + Math.sin(face) * 0.05, top - 0.2, Q.z + Math.cos(face) * 0.05);
    m.rotation.y = face;
    group.add(m);
  }

  /* vật liệu */
  const M = {
    rubber: matte(pbrMat('rubber_tiles', 512, 1, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { sat: 0.3, k: 0.55, rough: 0.9, env: 0.2 }),
    post: matte(pbrMat('concrete_wall_008', 512, 1), { sat: 0.4, k: 1, rough: 0.9, env: 0.2 }),
    steel: matte(pbrMat('painted_metal004', 512, 1), { sat: 0.8, k: 1, rough: 0.55, env: 0.35, tint: [1, 1, 1] }),
    paint: new THREE.MeshStandardMaterial({ color: 0xe8e6de, roughness: 0.65, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
  };
  M.steel.color.setRGB(0.95, 0.78, 0.12); // sơn vàng
  for (const k of Object.keys(parts)) {
    if (!parts[k].length) continue;
    const m = new THREE.Mesh(mergeGeometries(parts[k].map((g) => (g.index ? g.toNonIndexed() : g))), M[k]);
    m.name = 'xing-' + k;
    m.receiveShadow = true;
    m.castShadow = k == 'post' || k == 'steel';
    group.add(m);
  }
  scene.add(group);
  if (walker) walker.addStatic({ circles });
  registerRegion({ name: 'levelCrossing', center: { x: XING.x, z: XING.z }, radius: 45, top: yRoad + 5, bottom: yRoad - 3, objects: [group], near: 320 });
  EXTRA_MARKS.push({ x: XING.x, z: XING.z, ic: 'road-sign', name: 'Đường ngang (rào chắn)', small: true });

  let tOn = 0,
    tF = 0,
    night = 0;
  const HL = PAX.len / 2;
  return {
    group,
    /** trạng thái (kiểm thử) */
    get state() {
      return { tOn, ang: gates.map((g) => g.ang) };
    },
    setNight(k) {
      night = k;
    },
    update(dt, trains) {
      let active = false;
      const st = trains && trains.state ? trains.state().pax : null;
      if (st && typeof st.s == 'number') {
        const v = st.v || 0,
          front = st.s + HL,
          rear = st.s - HL,
          dist = Math.max(0, XING.s - front, rear - XING.s),
          toward = (v > 0.05 && front < XING.s) || (v < -0.05 && rear > XING.s);
        active = dist == 0 || (toward && dist < 170) || (Math.abs(v) <= 0.05 && dist < 70 && (st.left ?? 99) < 15);
      }
      tOn = active ? tOn + dt : 0;
      const target = active && tOn > 4 ? 0 : UP;
      let moving = false;
      for (const g of gates) {
        const d = target - g.ang,
          step = 0.26 * dt;
        g.ang += Math.abs(d) < step ? d : Math.sign(d) * step;
        if (Math.abs(target - g.ang) > 1e-3 || g.ang < UP - 1e-3) moving = true;
        g.arm.rotation.z = g.ang;
      }
      const flash = active || moving;
      tF += dt;
      const ph = Math.floor(tF * 1.6) % 2;
      const I = 2.2 + 2.5 * night;
      lampMatOn.emissiveIntensity = flash ? (ph ? I : 0.05) : 0;
      lampMatOn2.emissiveIntensity = flash ? (ph ? 0.05 : I) : 0;
    },
  };
}
