/* Thuyền du lịch quanh các đảo: 3 chiếc neo ở bến gỗ bờ đông Đảo núi lớn (dưới ga cáp treo B).
 *  - Nổi theo sóng: lấy độ cao mặt sóng Gerstner (đúng công thức shader nước, water.js) ở mũi / lái / hai mạn
 *    -> nhấp nhô, chúi, chòng chành (lò xo giảm chấn); khi chạy mũi ngóc lên, nghiêng vào khúc cua.
 *  - Lên thuyền: đi bộ qua cầu ván ở bến; trên thuyền đi lại trong khung toạ độ của thuyền (boong, cabin, cầu thang,
 *    boong trên, lan can chặn), thuyền chạy thì người đi theo. Đứng ở buồng lái nhấn E để cầm lái:
 *    W/S tăng / giảm ga (qua 0 là số lùi), A/D bẻ lái, Space về số 0, C đổi camera (sau tàu / buồng lái / trên cao),
 *    H còi, E nhả lái. Có quán tính, quay đầu chậm, tối đa ~18 hải lý.
 *  - Không chạy lên cạn (độ sâu < 1.5 m), va chạm trụ cầu đá / cầu gỗ / móng cột cáp treo / cầu tàu / bến;
 *    gầm vòm cầu đá: qua được nếu tĩnh không đủ, thấp thì chặn. Module khác thêm vật cản qua BOAT_OBSTACLES.
 *  - Vệt sóng chữ V + bọt sau lái, nước tóe ở mũi; đèn hành trình, đèn cabin, đèn pha ban đêm.
 *  - Tàu thứ ba chạy tuyến vòng quanh các đảo khi không ai lái (đỗ chờ khách ở đầu bến chữ T).
 *  - Thuyền ở xa dùng bản đơn giản (LOD). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildJunk, buildYacht, boatMats } from './boatmodels.js';
import { BOAT_PIER, MOORINGS } from './boatdata.js';
import { hAt, seabedAt } from './terrain.js';
import { NOISE_GLSL, WIND } from './util.js';
import { SEA } from './sealevel.js';
import { BIG } from './bigbridge.js';
import { BRIDGES } from './bridges.js';
import { PIER, pbr, boxUV } from './props.js';
import { CC } from './cablecar.js';
import { HB, BW, BWC, toL, bwNear } from './harborsite.js';

/** Vật cản cho thuyền do module khác thêm (bến cảng, đê chắn sóng...):
 *  { type:'seg', ax, az, bx, bz, r } | { type:'circle', x, z, r } | { type:'rect', x, z, hx, hz, rot } | { test(x, z, air) -> bool } */
export const BOAT_OBSTACLES = [];

const KN = 1.943844; // m/s -> hải lý/giờ
const EYE = 1.7,
  BODY = 0.3;
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------------- mặt sóng (CPU, khớp shader nước) ---------------- */
function waveSampler(water) {
  const U = water.material.uniforms;
  const maps = [
    [U.gHM, U.gOrg, U.gSpan],
    [U.gHM2, U.gOrg2, U.gSpan2],
  ];
  const dd = [8, 8];
  function dep2(x, z) {
    for (const [t, o, s] of maps) {
      const tex = t.value,
        img = tex && tex.image;
      if (!img || !img.data) continue;
      const N = img.width,
        u = (x - o.value.x) / s.value + 0.5,
        v = (z - o.value.z) / s.value + 0.5;
      if (u <= 0 || v <= 0 || u >= 1 || v >= 1) continue;
      const fx = u * N - 0.5,
        fy = v * N - 0.5,
        i = clamp(Math.floor(fx), 0, N - 2),
        j = clamp(Math.floor(fy), 0, N - 2),
        a = clamp(fx - i, 0, 1),
        b = clamp(fy - j, 0, 1),
        D = img.data;
      for (let c = 0; c < 2; c++) {
        const k00 = (j * N + i) * 4 + c,
          k10 = k00 + 4,
          k01 = k00 + N * 4,
          k11 = k01 + 4;
        const val = (D[k00] * (1 - a) + D[k10] * a) * (1 - b) + (D[k01] * (1 - a) + D[k11] * a) * b;
        dd[c] = 8 - (val / 255) * 12 + SEA.value;
      }
      return dd;
    }
    dd[0] = dd[1] = 8 + SEA.value;
    return dd;
  }
  const out = { x: 0, y: 0, z: 0 };
  function gerst(px, pz, f) {
    const n = U.gCount.value,
      t = WIND.value,
      W = U.gW.value,
      Q = U.gQ.value;
    let dx = 0,
      dy = 0,
      dz = 0;
    for (let i = 0; i < n; i++) {
      const w = W[i],
        A = w.w * f,
        q = Q[i].x,
        ph = w.z * (w.x * px + w.y * pz - Q[i].y * t),
        c = Math.cos(ph),
        s = Math.sin(ph);
      dx += q * A * w.x * c;
      dz += q * A * w.y * c;
      dy += A * s;
    }
    out.x = dx;
    out.y = dy;
    out.z = dz;
    return out;
  }
  function fade(x, z) {
    const d = dep2(x, z),
      cam = U.gCam.value;
    return U.gAmp.value * ss(0.3, 6, d[0]) * ss(0.2, 2.5, d[1]) * (1 - ss(500, 3500, Math.hypot(x - cam.x, z - cam.z)));
  }
  /** độ cao mặt nước tại (x,z) thế giới (lặp điểm bất động: sóng Gerstner dời đỉnh theo phương ngang) */
  function height(x, z) {
    const f = fade(x, z);
    if (f <= 1e-4) return SEA.value;
    let px = x,
      pz = z;
    for (let k = 0; k < 2; k++) {
      const d = gerst(px, pz, f);
      px = x - d.x;
      pz = z - d.z;
    }
    return SEA.value + gerst(px, pz, f).y;
  }
  return { height, dep2 };
}

/* ---------------- vật cản cho thuyền ---------------- */
function bridgeArches() {
  // dựng lại các vòm của cầu đá (cùng công thức bigbridge.js) để biết tĩnh không từng nhịp
  const B = BIG,
    gnd = (s) => hAt(B.A.x + B.ux * s, B.A.z + B.uz * s),
    SPRING = 0.35,
    arches = [];
  for (let k = 0; k < B.piers.length - 1; k++) {
    const a = B.piers[k] + 1.5,
      b = B.piers[k + 1] - 1.5;
    let g = -9;
    for (let q = a; q <= b; q += 1) g = Math.max(g, gnd(q));
    const sp = Math.max(SPRING, g + 0.4);
    if (B.deckY((a + b) / 2) - 1.25 - sp > 1.6) {
      const c = b - a,
        m = (a + b) / 2,
        r = B.deckY(m) - 1.25 - sp,
        R = (c * c) / 4 / (2 * r) + r / 2,
        cy = sp + r - R;
      arches.push({ a, b, y: (s) => cy + Math.sqrt(Math.max(0, R * R - (s - m) * (s - m))) });
    }
  }
  return arches;
}
function makeObstacles() {
  const L = [];
  // cầu đá vòm: trong dải cầu, ngoài lòng vòm là trụ / mố; trong vòm cần tĩnh không > chiều cao thuyền
  {
    const B = BIG,
      arches = bridgeArches(),
      hw = B.BW / 2 + 0.6;
    L.push({
      name: 'cầu đá',
      test(x, z, air) {
        const dx = x - B.A.x,
          dz = z - B.A.z,
          s = dx * B.ux + dz * B.uz,
          l = Math.abs(-dx * B.uz + dz * B.ux);
        if (s < -3 || s > B.L + 3 || l > hw) return false;
        const A = arches.find((q) => s > q.a + 0.6 && s < q.b - 0.6);
        return !A || A.y(s) - 0.5 < air;
      },
      arches,
    });
  }
  // cầu gỗ sang đảo nhỏ: cọc dày, mặt cầu thấp -> chặn
  for (const b of BRIDGES) L.push({ name: 'cầu gỗ', type: 'seg', ax: b.A.x, az: b.A.z, bx: b.B.x, bz: b.B.z, r: 3 });
  // móng cột cáp treo giữa biển
  for (const T of CC.towers) if (T.foot != 'islet') L.push({ name: 'móng cột cáp treo', type: 'circle', x: T.x, z: T.z, r: 7.5 });
  // cầu tàu đảo chính
  L.push({ name: 'cầu tàu', type: 'rect', x: (PIER.x0 + PIER.x1) / 2 - 1, z: PIER.z, hx: (PIER.x0 - PIER.x1) / 2 + 4, hz: PIER.plat / 2 + 1, rot: 0 });
  // bến cảng bờ đông nam: cầu tàu bê tông, cầu gỗ tàu cá, hai cánh đê chắn sóng (kể cả chân mái đá dưới nước)
  L.push({
    name: 'bến cảng',
    test(x, z) {
      if (Math.hypot(x - HB.x, z - HB.z) > 140) return false;
      const [a, b] = toL(x, z),
        P = HB.pier,
        J = HB.jetty;
      if (a > P.a0 - 1 && a < P.a1 + 0.6 && Math.abs(b - P.b) < P.hw + 0.6) return true;
      if (a > J.a0 - 1 && a < J.a1 + 0.6 && Math.abs(b - J.b) < J.hw + 0.6) return true;
      for (const B of BW) if (bwNear(B, a, b).d < BWC.topHW + 3) return true;
      return false;
    },
  });
  // bến thuyền du lịch
  const P = BOAT_PIER;
  L.push({ name: 'bến', type: 'rect', x: (P.x0 + P.x1) / 2, z: P.z, hx: (P.x1 - P.x0) / 2, hz: P.hw + 0.25, rot: 0 });
  L.push({ name: 'bến', type: 'rect', x: P.tx0 + 2, z: P.z, hx: 2.25, hz: (P.tz1 - P.tz0) / 2 + 0.25, rot: 0 });
  return L;
}
function hitObstacle(o, x, z, air) {
  if (o.test) return o.test(x, z, air);
  if (o.type == 'circle') return Math.hypot(x - o.x, z - o.z) < o.r;
  if (o.type == 'seg') {
    const vx = o.bx - o.ax,
      vz = o.bz - o.az,
      t = clamp(((x - o.ax) * vx + (z - o.az) * vz) / (vx * vx + vz * vz), 0, 1);
    return Math.hypot(x - o.ax - vx * t, z - o.az - vz * t) < o.r;
  }
  if (o.type == 'rect') {
    const c = Math.cos(o.rot || 0),
      s = Math.sin(o.rot || 0),
      dx = x - o.x,
      dz = z - o.z;
    return Math.abs(dx * c + dz * s) < o.hx && Math.abs(-dx * s + dz * c) < o.hz;
  }
  return false;
}

/* ---------------- bến gỗ ---------------- */
function buildPier(scene, size) {
  const M = boatMats(size),
    P = BOAT_PIER,
    grp = new THREE.Group(),
    deck = new THREE.MeshStandardMaterial({ ...pbrOf('weathered_planks', size, 0.5), color: 0xd9c8b0, roughness: 1 });
  const geos = { deck: [], post: [], rail: [], dark: [], lamp: [] };
  const box = (k, w, h, d, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    geos[k].push(boxUV(g, 1));
  };
  const cyl = (k, r, y0, y1, x, z) => {
    const g = new THREE.CylinderGeometry(r, r * 1.05, y1 - y0, 10);
    g.translate(x, (y0 + y1) / 2, z);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r, uv.getY(i) * (y1 - y0));
    geos[k].push(g.toNonIndexed());
  };
  const Y = P.y;
  // ván sàn từng tấm (dọc theo bề ngang), dầm, cọc
  const plank = (x0, x1, z0, z1, alongX) => {
    if (alongX) for (let z = z0; z < z1 - 0.01; z += 0.25) box('deck', x1 - x0, 0.06, 0.23, (x0 + x1) / 2, Y - 0.03, z + 0.125);
    else for (let x = x0; x < x1 - 0.01; x += 0.25) box('deck', 0.23, 0.06, z1 - z0, x + 0.125, Y - 0.03, (z0 + z1) / 2);
  };
  plank(P.x0, P.tx0, P.z - P.hw, P.z + P.hw, false);
  plank(P.tx0, P.x1, P.tz0, P.tz1, true);
  const piles = [];
  for (let x = P.x0 + 1.5; x < P.tx0; x += 3) for (const sd of [-1, 1]) piles.push([x, P.z + sd * (P.hw - 0.15)]);
  for (let z = P.tz0 + 0.3; z <= P.tz1 - 0.2; z += 3) for (const x of [P.tx0 + 0.2, P.x1 - 0.2]) piles.push([x, z]);
  for (const [x, z] of piles) {
    const g = hAt(x, z);
    cyl('post', 0.16, Math.min(g, -1) - 1.5, Y + 0.0, x, z);
  }
  box('post', P.tx0 - P.x0, 0.2, 0.2, (P.x0 + P.tx0) / 2, Y - 0.18, P.z - P.hw + 0.15);
  box('post', P.tx0 - P.x0, 0.2, 0.2, (P.x0 + P.tx0) / 2, Y - 0.18, P.z + P.hw - 0.15);
  // cửa lên thuyền: tâm cầu ván theo mỗi chỗ neo (cắt lan can ở đó)
  const gates = MOORINGS.map((m) => {
    const c = Math.cos(m.yaw),
      s = Math.sin(m.yaw),
      gx = m.id == 'junk' ? -8.8 : -8.9,
      gz = m.side * (m.id == 'junk' ? 3.25 : 3.15) + m.side * 0.9;
    return { x: m.x + gx * c + gz * s, z: m.z - gx * s + gz * c };
  });
  const segs = [],
    circles = [];
  const railLine = (ax, az, bx, bz) => {
    const L = Math.hypot(bx - ax, bz - az),
      n = Math.ceil(L / 2);
    for (let i = 0; i < n; i++) {
      const t0 = i / n,
        t1 = (i + 1) / n,
        x0 = ax + (bx - ax) * t0,
        z0 = az + (bz - az) * t0,
        x1 = ax + (bx - ax) * t1,
        z1 = az + (bz - az) * t1,
        mx = (x0 + x1) / 2,
        mz = (z0 + z1) / 2;
      if (gates.some((g) => Math.hypot(g.x - mx, g.z - mz) < 1.4)) continue;
      const ry = Math.atan2(-(z1 - z0), x1 - x0),
        g = new THREE.BoxGeometry(L / n + 0.05, 0.07, 0.09);
      g.rotateY(ry);
      g.translate(mx, Y + 1.0, mz);
      geos.rail.push(boxUV(g, 0.6));
      const g2 = new THREE.BoxGeometry(L / n, 0.05, 0.05);
      g2.rotateY(ry);
      g2.translate(mx, Y + 0.5, mz);
      geos.rail.push(boxUV(g2, 0.6));
      box('rail', 0.1, 1.05, 0.1, x0, Y + 0.52, z0);
      box('rail', 0.1, 1.05, 0.1, x1, Y + 0.52, z1);
      segs.push({ ax: x0, az: z0, bx: x1, bz: z1, r: 0.06, top: Y + 1.05 });
    }
  };
  railLine(P.x0 + 0.5, P.z - P.hw + 0.05, P.tx0, P.z - P.hw + 0.05);
  railLine(P.x0 + 0.5, P.z + P.hw - 0.05, P.tx0, P.z + P.hw - 0.05);
  railLine(P.tx0, P.tz0 + 0.05, P.x1 - 0.05, P.tz0 + 0.05);
  railLine(P.tx0, P.tz1 - 0.05, P.x1 - 0.05, P.tz1 - 0.05);
  railLine(P.x1 - 0.05, P.tz0 + 0.05, P.x1 - 0.05, P.tz1 - 0.05);
  railLine(P.tx0 + 0.05, P.tz0 + 0.05, P.tx0 + 0.05, P.z - P.hw);
  railLine(P.tx0 + 0.05, P.z + P.hw, P.tx0 + 0.05, P.tz1 - 0.05);
  // cọc buộc dây (gang sơn đen) + đèn cột
  const lamps = [];
  for (const [x, z] of [
    [P.x0 + 8, P.z - P.hw + 0.35],
    [P.x0 + 26, P.z + P.hw - 0.35],
    [P.x1 - 0.5, P.tz0 + 0.5],
    [P.x1 - 0.5, P.tz1 - 0.5],
  ]) {
    cyl('dark', 0.06, Y, Y + 2.9, x, z);
    box('dark', 0.34, 0.06, 0.34, x, Y + 2.92, z);
    box('lamp', 0.24, 0.36, 0.24, x, Y + 2.7, z);
    lamps.push(new THREE.Vector3(x, Y + 2.7, z));
    circles.push({ x, z, r: 0.12 });
  }
  for (const m of MOORINGS)
    for (const o of [-6, 6]) {
      const c = Math.cos(m.yaw),
        s = Math.sin(m.yaw),
        lz = m.side * 4.15;
      const x = m.x + o * c + lz * s,
        z = m.z - o * s + lz * c;
      cyl('dark', 0.12, Y, Y + 0.45, x, z);
      circles.push({ x, z, r: 0.15 });
    }
  const mats = { deck, post: M.mastW, rail: M.trimW, dark: M.dark, lamp: M.lamp };
  for (const k in geos) {
    if (!geos[k].length) continue;
    const gs = geos[k].map((g) => {
      for (const n of Object.keys(g.attributes)) if (n != 'position' && n != 'normal' && n != 'uv') g.deleteAttribute(n);
      return g.index ? g.toNonIndexed() : g;
    });
    const mesh = new THREE.Mesh(mergeG(gs), mats[k]);
    mesh.castShadow = mesh.receiveShadow = true;
    grp.add(mesh);
  }
  scene.add(grp);
  const inPier = (x, z) => (x > P.x0 - 0.3 && x < P.tx0 && Math.abs(z - P.z) < P.hw) || (x >= P.tx0 && x < P.x1 && z > P.tz0 && z < P.tz1);
  const zone = {
    floor: (x, z) => (inPier(x, z) ? Y : null),
    ceil: () => 1e9,
  };
  return { group: grp, colliders: { segs, circles }, zone, lamps };
}
function mergeG(gs) {
  return mergeGeometries(gs, false);
}
function pbrOf(id, size, rep) {
  const t = pbr(id, size, rep);
  return { map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, aoMap: t.arm };
}

/* ---------------- vệt sóng sau tàu + nước tóe ---------------- */
const WAKE_N = 110; // số điểm lịch sử mũi tàu
const WAKE_ACROSS = [-1.08, -1, -0.86, -0.55, -0.25, 0, 0.25, 0.55, 0.86, 1, 1.08];
function makeWake(scene) {
  const NA = WAKE_ACROSS.length,
    pos = new Float32Array(WAKE_N * NA * 3),
    dat = new Float32Array(WAKE_N * NA * 4),
    idx = [];
  for (let i = 0; i < WAKE_N - 1; i++)
    for (let j = 0; j < NA - 1; j++) {
      const a = i * NA + j,
        b = a + NA;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aD', new THREE.BufferAttribute(dat, 4).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const U = { uT: WIND, col: { value: new THREE.Color(1, 1, 1) } };
  const m = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `attribute vec4 aD;varying vec4 vD;varying vec3 vW;void main(){vD=aD;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    // aD: x = vị trí ngang (-1..1 = hai cánh sóng chữ V), y = khoảng cách từ mũi (m), z = tuổi 0..1, w = cường độ (tốc độ lúc tạo)
    fragmentShader: `uniform float uT,vLen;uniform vec3 col;varying vec4 vD;varying vec3 vW;${NOISE_GLSL}
 void main(){float v=abs(vD.x),d=vD.y,age=vD.z,k=vD.w;
  float n=fb(vW.xz*.55+uT*.15),n2=fb(vW.xz*2.1-uT*.3);
  // hai cánh sóng chữ V (gờ bọt mảnh, đứt đoạn)
  float arm=smoothstep(.8,.97,v)*(1.-smoothstep(1.,1.07,v))*smoothstep(.3,.65,n*.7+n2*.45)*pow(1.-age,1.3);
  // vệt bọt trắng xoáy sau chân vịt (bắt đầu từ đuôi tàu)
  float c=(1.-smoothstep(.0,.42,v))*smoothstep(vLen,vLen+4.,d)*pow(1.-age,1.6)*smoothstep(.25,.62,n*.65+n2*.5+.1);
  // ren bọt loang giữa hai cánh
  float lace=(1.-smoothstep(.3,.9,v))*smoothstep(vLen,vLen+6.,d)*smoothstep(.55,.75,n2)*.35*pow(1.-age,2.);
  float a=max(max(arm,c),lace)*k;if(a<.02)discard;gl_FragColor=vec4(col,clamp(a,0.,.92));}`,
  });
  U.vLen = { value: 24 };
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
  return { mesh, g, U };
}
function makeSpray(scene, N = 500) {
  const pos = new Float32Array(N * 3),
    life = new Float32Array(N),
    g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aL', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const U = { col: { value: new THREE.Color(1, 1, 1) }, scale: { value: 600 } };
  const m = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float aL;uniform float scale;varying float vL;void main(){vL=aL;vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=aL<=0.?0.:scale*(0.25+0.55*(1.-aL))/-mv.z;}`,
    fragmentShader: `uniform vec3 col;varying float vL;void main(){if(vL<=0.)discard;vec2 c=gl_PointCoord-.5;float r=dot(c,c)*4.;float a=(1.-r)*smoothstep(0.,.15,vL)*.55;if(a<.01)discard;gl_FragColor=vec4(col,a);}`,
  });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 2;
  scene.add(pts);
  const P = [];
  for (let i = 0; i < N; i++) P.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, t: 0, T: 1 });
  let head = 0;
  return {
    U,
    emit(x, y, z, vx, vy, vz, T) {
      const p = P[head];
      head = (head + 1) % N;
      Object.assign(p, { x, y, z, vx, vy, vz, t: 0, T });
    },
    update(dt) {
      for (let i = 0; i < N; i++) {
        const p = P[i];
        if (p.t >= p.T) {
          life[i] = 0;
          continue;
        }
        p.t += dt;
        p.vy -= 9.8 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        // trôi chậm lại (lực cản không khí)
        const k = Math.exp(-dt * 1.2);
        p.vx *= k;
        p.vz *= k;
        pos[i * 3] = p.x;
        pos[i * 3 + 1] = p.y;
        pos[i * 3 + 2] = p.z;
        life[i] = Math.max(0, 1 - p.t / p.T);
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.aL.needsUpdate = true;
    },
  };
}

/* ---------------- tuyến tàu chạy vòng quanh các đảo ---------------- */
function tourRoute(dock) {
  const W = [
    [dock.x, dock.z],
    [dock.x, dock.z - 70],
    [-930, 735],
    [-760, 690],
    [-520, 565],
    [-300, 425],
    [-135, 305],
    [60, 290],
    [230, 300],
    [350, 290],
    [440, 230],
    [420, 300],
    [190, 430],
    [-200, 540],
    [-560, 790],
    [-850, 950],
    [-985, 975],
    [dock.x, dock.z + 70],
  ];
  const curve = new THREE.CatmullRomCurve3(
    W.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    true,
    'centripetal',
  );
  const len = curve.getLength();
  return { curve, len, W };
}

/* ================================================================== */
export function addBoats(scene, { water, hud = document.body } = {}) {
  const size = 1024;
  const waves = waveSampler(water);
  const obstacles = makeObstacles();
  const pier = buildPier(scene, size);
  const M = boatMats(size);

  const defs = [
    { id: 'yacht', make: () => buildYacht({ size, variant: 'A', name: 'Hoàng Hôn' }) },
    { id: 'junk', make: () => buildJunk({ size, name: 'Mây Chiều' }) },
    { id: 'tour', make: () => buildYacht({ size, variant: 'B', name: 'Ngọc Biển' }) },
  ];
  const boats = defs.map((d) => {
    const model = d.make(),
      moor = MOORINGS.find((m) => m.id == d.id);
    const root = new THREE.Group();
    root.name = 'boat_' + d.id;
    const lod = new THREE.LOD();
    lod.addLevel(model.group, 0);
    lod.addLevel(model.lod, 420);
    model.lod.castShadow = false;
    root.add(lod);
    // cầu ván: tấm gỗ + tay vịn dây, đặt ở cửa mạn áp bến
    const gang = new THREE.Group();
    {
      const w = model.walk,
        bd = w.halfDeck(w.gangX),
        len = 1.9,
        plank = new THREE.Mesh(boxUV(new THREE.BoxGeometry(w.gangW - 0.1, 0.07, len), 1), M.teak);
      plank.position.set(w.gangX, w.deckY + 0.02, bd + len / 2 - 0.15);
      plank.castShadow = plank.receiveShadow = true;
      gang.add(plank);
      for (const o of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6), M.steel);
        post.position.set(w.gangX + o * (w.gangW / 2 - 0.08), w.deckY + 0.5, bd + len - 0.3);
        gang.add(post);
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, len, 5), M.rope);
        rope.rotation.x = Math.PI / 2;
        rope.position.set(w.gangX + o * (w.gangW / 2 - 0.08), w.deckY + 0.95, bd + len / 2 - 0.2);
        gang.add(rope);
      }
      gang.scale.z = moor.side;
      model.group.add(gang);
    }
    scene.add(root);
    moving(model.flag); // thân: compose() tự tính ma trận
    moving.self(root);
    const b = {
      id: d.id,
      model,
      root,
      lod,
      gang,
      moor,
      name: model.name,
      x: moor.x,
      z: moor.z,
      yaw: moor.yaw,
      u: 0, // tốc độ dọc thân (m/s)
      r: 0, // tốc độ quay (rad/s)
      thr: 0, // ga -0.45..1
      rud: 0, // bánh lái -1..1
      heave: 0,
      hv: 0,
      pitch: 0,
      pv: 0,
      roll: 0,
      rv: 0,
      mode: d.id == 'tour' ? 'auto' : 'moored', // moored | drive | free | anchor | auto
      gangOpen: true,
      wake: [],
      wakeD: 0,
      prevBow: null,
      spray: 0,
      phase: Math.random() * 100,
    };
    b.samples = hullSamples(model);
    return b;
  });
  /** điểm kiểm tra va chạm quanh chu vi thân (toạ độ thuyền) */
  function hullSamples(model) {
    const H = model.H,
      pts = [];
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const x = H.xs + 0.2 + ((H.xb - 0.25 - H.xs - 0.2) * i) / n,
        b = Math.max(0.05, H.half(x) - 0.05);
      pts.push([x, b], [x, -b]);
    }
    pts.push([H.xb + 0.3, 0], [H.xs - 0.6, 0], [0, 0]);
    return pts;
  }

  /* ---- tuyến tàu chạy ---- */
  const tour = boats.find((b) => b.id == 'tour');
  const route = tourRoute({ x: tour.moor.x, z: tour.moor.z });
  const AUTO = { s: 0, wait: 25, v: 0, cruise: 6.6, len: route.len };
  const _rp = new THREE.Vector3(),
    _rt = new THREE.Vector3();

  /* ---- hiệu ứng ---- */
  const wake = makeWake(scene);
  const spray = makeSpray(scene);

  /* ---- đèn ---- */
  const cabinL = new THREE.PointLight(0xffc68a, 0, 14, 1.6);
  scene.add(cabinL);
  const headL = new THREE.SpotLight(0xfff1dc, 0, 160, 0.32, 0.55, 1.4);
  headL.castShadow = false;
  scene.add(headL, headL.target);
  const pierL = new THREE.PointLight(0xffd8a8, 0, 22, 1.7);
  scene.add(pierL);
  moving(cabinL, headL, headL.target, pierL);
  let night = 0;

  /* ---- bàn phím ---- */
  const keys = new Set();
  let wantE = false,
    wantC = false,
    horn = 0,
    bump = 0;
  const typing = (e) => e.target.closest && e.target.closest('input,select,textarea,[contenteditable]');
  addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.code);
    if (!ride) return;
    if (e.code == 'KeyE' && !e.repeat) wantE = true;
    if (e.code == 'KeyC' && !e.repeat) wantC = true;
    if (e.code == 'KeyH' && !e.repeat) horn++;
    if (ride.drive && (e.code == 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const key = (...c) => c.some((k) => keys.has(k));

  /* ---- HUD ---- */
  const hint = document.createElement('div');
  hint.className = 'walkhint glass';
  hint.style.top = '172px';
  hint.hidden = true;
  hud.appendChild(hint);
  let hintTxt = '';
  const setHint = (t) => {
    if (t == hintTxt) return;
    hintTxt = t;
    hint.hidden = !t;
    hint.textContent = t;
  };
  const panel = document.createElement('div');
  panel.className = 'glass boathud';
  Object.assign(panel.style, {
    position: 'fixed',
    left: '50%',
    bottom: '22px',
    transform: 'translateX(-50%)',
    zIndex: 21,
    padding: '10px 16px 9px',
    display: 'none',
    gap: '18px',
    alignItems: 'center',
    pointerEvents: 'none',
    color: '#fff',
    fontVariantNumeric: 'tabular-nums',
    fontSize: '12px',
  });
  panel.innerHTML = `<div style="text-align:center;min-width:76px"><div data-b="spd" style="font-size:30px;font-weight:700;line-height:1">0.0</div><div style="opacity:.75">hải lý/giờ</div></div>
<div style="display:flex;flex-direction:column;gap:5px;min-width:120px"><div style="display:flex;justify-content:space-between"><span>Ga</span><b data-b="gear">N</b></div>
<div style="position:relative;height:8px;border-radius:4px;background:rgba(255,255,255,.15)"><div data-b="thr" style="position:absolute;top:0;bottom:0;left:30.7%;width:0;border-radius:4px;background:#ffb27a"></div><div style="position:absolute;left:30.7%;top:-2px;bottom:-2px;width:1px;background:#fff8"></div></div>
<div style="display:flex;justify-content:space-between"><span>Lái</span><span data-b="rud">0°</span></div>
<div style="position:relative;height:6px;border-radius:3px;background:rgba(255,255,255,.15)"><div data-b="rudb" style="position:absolute;top:-1px;bottom:-1px;left:50%;width:4px;margin-left:-2px;border-radius:2px;background:#9ad0ff"></div></div></div>
<div style="opacity:.8;line-height:1.45;max-width:190px"><b data-b="name"></b><br><span data-b="cam"></span><br><span data-b="warn" style="color:#ffb27a"></span></div>`;
  hud.appendChild(panel);
  const $b = (k) => panel.querySelector(`[data-b=${k}]`);
  const hudEl = { spd: $b('spd'), gear: $b('gear'), thr: $b('thr'), rud: $b('rud'), rudb: $b('rudb'), name: $b('name'), cam: $b('cam'), warn: $b('warn') };
  const CAMS = ['chase', 'helm', 'top'],
    CAM_NAME = { chase: 'Camera: sau tàu', helm: 'Camera: buồng lái', top: 'Camera: trên cao' };
  let camMode = 'chase';

  /* ---- trạng thái người trên thuyền ---- */
  let ride = null; // { b, lx, lz, feet, fs (chân làm mượt), drive, lastYaw }
  let cooldown = 0;
  const _v = new THREE.Vector3(),
    _v2 = new THREE.Vector3(),
    _q = new THREE.Quaternion(),
    _Y = new THREE.Vector3(0, 1, 0),
    _Z = new THREE.Vector3(0, 0, 1),
    _X = new THREE.Vector3(1, 0, 0),
    _qp = new THREE.Quaternion(),
    _qr = new THREE.Quaternion(),
    _m = new THREE.Matrix4(),
    _e = new THREE.Euler();
  const toLocal = (b, x, z) => {
    const dx = x - b.x,
      dz = z - b.z,
      c = Math.cos(b.yaw),
      s = Math.sin(b.yaw);
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const toWorld = (b, lx, lz) => {
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw);
    return [b.x + lx * c + lz * s, b.z - lx * s + lz * c];
  };
  const gangSide = (b) => (b.gangOpen ? b.moor.side : 0);
  /** sàn tại (lx,lz) trên thuyền b với chân đang ở độ cao feet (toạ độ thuyền) */
  function floorAt(b, lx, lz, feet) {
    const W = b.model.walk;
    let best = null,
      low = null;
    const consider = (y) => {
      if (low == null || y < low) low = y;
      if (y <= feet + 0.45 && (best == null || y > best)) best = y;
    };
    for (const f of W.floors) {
      if (lx < f.x0 || lx > f.x1 || lz < f.z0 || lz > f.z1) continue;
      if (f.inside && !f.inside(lx, lz)) continue;
      consider(f.yf ? f.yf(lx, lz) : f.y);
    }
    // cầu ván (khi áp bến)
    const sd = gangSide(b);
    if (sd && Math.abs(lx - W.gangX) < W.gangW / 2 - 0.05) {
      const bd = W.halfDeck(W.gangX);
      if (sd * lz > bd - 0.4 && sd * lz < bd + 1.75) consider(W.deckY);
    }
    return best != null ? best : low;
  }
  function collideLocal(b, p, feet) {
    const W = b.model.walk,
      sd = gangSide(b);
    for (let it = 0; it < 2; it++) {
      for (const s of W.segs) {
        if (!(feet > s.bot && feet < s.top)) continue;
        pushSeg(p, s);
      }
      // cửa mạn đóng khi không áp bến
      for (const g of W.gates) {
        if (g.side == sd) continue;
        const bd = W.halfDeck((g.x0 + g.x1) / 2) - 0.12;
        if (feet < W.LO) pushSeg(p, { ax: g.x0, az: g.side * bd, bx: g.x1, bz: g.side * bd, r: 0.05 });
      }
    }
  }
  function pushSeg(p, s) {
    const vx = s.bx - s.ax,
      vz = s.bz - s.az,
      t = clamp(((p.x - s.ax) * vx + (p.z - s.az) * vz) / (vx * vx + vz * vz || 1), 0, 1),
      qx = s.ax + vx * t,
      qz = s.az + vz * t,
      dx = p.x - qx,
      dz = p.z - qz,
      d = Math.hypot(dx, dz),
      m = s.r + BODY;
    if (d < m && d > 1e-5) {
      p.x = qx + (dx / d) * m;
      p.z = qz + (dz / d) * m;
    }
  }
  /** người đang đi bộ ngoài bến bước lên cầu ván? */
  function tryBoard(cam, walker) {
    const feetW = cam.position.y - EYE;
    for (const b of boats) {
      const sd = gangSide(b);
      if (!sd) continue;
      if (Math.hypot(cam.position.x - b.x, cam.position.z - b.z) > 30) continue;
      const W = b.model.walk,
        [lx, lz] = toLocal(b, cam.position.x, cam.position.z),
        bd = W.halfDeck(W.gangX);
      if (Math.abs(lx - W.gangX) < W.gangW / 2 - 0.05 && sd * lz > bd - 0.3 && sd * lz < bd + 1.2 && Math.abs(feetW - (b.heave + W.deckY)) < 1.4) {
        ride = { b, lx, lz, feet: W.deckY, fs: feetW - b.heave, drive: false, lastYaw: b.yaw, bob: 0, ph: 0 };
        return true;
      }
    }
    return false;
  }
  function leave(cam, walker, wx, wz, gy) {
    walker.teleport(wx, wz, gy + 0.3);
    ride = null;
    cooldown = 1.2;
  }

  /* ---- động lực học ---- */
  const AMAX = 2.2, // m/s² ở ga tối đa
    C1 = 0.05,
    C2 = (AMAX - C1 * 9.3) / (9.3 * 9.3); // tối đa ~9.3 m/s = 18 hải lý
  function blockedAt(b, x, z, yaw) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      air = b.model.air + b.heave;
    let shallow = false;
    for (let i = 0; i < b.samples.length; i++) {
      const [lx, lz] = b.samples[i],
        wx = x + lx * c + lz * s,
        wz = z - lx * s + lz * c;
      if (i % 2 == 0 || i >= b.samples.length - 3) {
        const h = seabedAt(wx, wz);
        if (h != null && h > SEA.value - 1.5) return 'Cạn — độ sâu dưới 1,5 m';
        if (h != null && h > SEA.value - 3) shallow = true;
      }
      for (const o of obstacles) if (hitObstacle(o, wx, wz, air)) return 'Va vào ' + o.name;
      for (const o of BOAT_OBSTACLES) if (hitObstacle(o, wx, wz, air)) return 'Va chạm';
      for (const q of boats) {
        if (q == b) continue;
        if (Math.abs(wx - q.x) > 20 || Math.abs(wz - q.z) > 20) continue;
        const [qx, qz] = toLocal(q, wx, wz);
        if (qx > q.model.H.xs - 0.5 && qx < q.model.H.xb + 0.3 && Math.abs(qz) < q.model.H.half(clamp(qx, q.model.H.xs, q.model.H.xb)) + 0.3) return 'Va vào tàu ' + q.name;
      }
    }
    b.shallow = shallow;
    return null;
  }
  let lastHit = '',
    hitT = 0;
  function drivePhysics(b, dt, input) {
    // ga + bánh lái
    if (input) {
      const up = key('KeyW', 'ArrowUp'),
        dn = key('KeyS', 'ArrowDown');
      if (key('Space')) b.thr += (0 - b.thr) * Math.min(1, dt * 6);
      else if (up) b.thr = Math.min(1, b.thr + dt * 0.55);
      else if (dn) b.thr = Math.max(-0.45, b.thr - dt * 0.55);
      if (Math.abs(b.thr) < 0.025 && !up && !dn) b.thr = 0;
      const st = (key('KeyA', 'ArrowLeft') ? 1 : 0) - (key('KeyD', 'ArrowRight') ? 1 : 0);
      if (st) b.rud = clamp(b.rud + st * dt * 1.4, -1, 1);
      else b.rud += (0 - b.rud) * Math.min(1, dt * 1.6);
    } else {
      b.thr += (0 - b.thr) * Math.min(1, dt * 2);
      b.rud += (0 - b.rud) * Math.min(1, dt * 1.5);
    }
    // lực đẩy - cản (lùi yếu hơn)
    const thrust = b.thr * AMAX * (b.thr < 0 ? 0.75 : 1);
    const drag = C1 * b.u + C2 * b.u * Math.abs(b.u) + (Math.abs(b.u) < 0.4 && !b.thr ? b.u * 0.6 : 0);
    b.u += (thrust - drag) * dt;
    // bánh lái hiệu quả theo dòng nước qua bánh (cả khi ga lớn mà còn chậm), quán tính quay
    const flow = clamp(Math.abs(b.u) / 3.5, 0, 1.6) * Math.sign(b.u || 1) + b.thr * 0.35;
    const rT = b.rud * 0.13 * flow;
    b.r += (rT - b.r) * Math.min(1, dt / 1.6);
    // thử bước
    const nyaw = b.yaw + b.r * dt,
      fx = Math.cos(nyaw),
      fz = -Math.sin(nyaw),
      // trượt ngang nhẹ ra ngoài khúc cua
      side = b.r * b.u * 0.12,
      nx = b.x + (fx * b.u + Math.sin(nyaw) * side) * dt,
      nz = b.z + (fz * b.u + Math.cos(nyaw) * side) * dt;
    const hit = blockedAt(b, nx, nz, nyaw);
    if (!hit) {
      b.x = nx;
      b.z = nz;
      b.yaw = nyaw;
    } else {
      // thử chỉ quay / chỉ trôi
      if (!blockedAt(b, b.x, b.z, nyaw)) b.yaw = nyaw;
      if (Math.abs(b.u) > 1.2) {
        bump++;
        b.hv += Math.min(0.6, Math.abs(b.u) * 0.08);
        b.pv -= Math.sign(b.u) * Math.min(0.08, Math.abs(b.u) * 0.012);
      }
      b.u = -b.u * 0.25;
      b.r *= 0.3;
      lastHit = hit;
      hitT = 2.5;
    }
  }
  /** nổi theo sóng: độ cao mặt sóng ở mũi, lái, hai mạn -> nhấp nhô / chúi / chòng chành (lò xo giảm chấn) */
  function float(b, dt) {
    const H = b.model.H,
      c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      xa = H.xb * 0.62,
      xs = H.xs * 0.75,
      bz = b.model.B * 0.85;
    const at = (lx, lz) => waves.height(b.x + lx * c + lz * s, b.z - lx * s + lz * c);
    const hb = at(xa, 0),
      hs = at(xs, 0),
      hp = at(0, -bz),
      hst = at(0, bz),
      hc = at(0, 0);
    const sp = Math.abs(b.u);
    const tHeave = (hb + hs + hp + hst + 2 * hc) / 6 + 0.04 * Math.min(1, sp / 6);
    let tPitch = Math.atan2(hb - hs, xa - xs) * 0.85 + 0.03 * ss(1, 8, b.u) - 0.02 * ss(-1, -4, b.u);
    let tRoll = Math.atan2(hp - hst, 2 * bz) * 0.8 - clamp(b.r * b.u * 0.05, -0.1, 0.1);
    // dập dềnh nhẹ khi đứng yên (gió + sóng nhỏ ngoài lưới sóng)
    const t = WIND.value + b.phase;
    tRoll += 0.012 * Math.sin(t * 0.9) + 0.006 * Math.sin(t * 2.1);
    tPitch += 0.005 * Math.sin(t * 0.7 + 1);
    const spring = (p, v, target, w, z) => {
      for (let k = dt; k > 0; k -= 1 / 120) {
        const h = Math.min(k, 1 / 120),
          a = w * w * (target - b[p]) - 2 * z * w * b[v];
        b[v] += a * h;
        b[p] += b[v] * h;
      }
    };
    spring('heave', 'hv', tHeave, 2.2, 0.75);
    spring('pitch', 'pv', tPitch, 1.9, 0.6);
    spring('roll', 'rv', tRoll, 1.5, 0.28);
  }
  function compose(b) {
    b.root.position.set(b.x, b.heave, b.z);
    _q.setFromAxisAngle(_Y, b.yaw);
    b.root.quaternion.copy(_q).multiply(_qp.setFromAxisAngle(_Z, b.pitch)).multiply(_qr.setFromAxisAngle(_X, b.roll));
    b.root.updateMatrixWorld(true);
  }
  /** tàu chạy tuyến: theo đường cong kín, chậm dần khi vào bến, đỗ chờ khách */
  function autoStep(b, dt) {
    const A = AUTO;
    if (A.wait > 0) {
      A.wait -= dt;
      A.v = 0;
      b.gangOpen = true;
    } else {
      b.gangOpen = false;
      const toDock = A.len - A.s,
        vT = Math.min(A.cruise, 0.6 + Math.min(A.s, toDock) * 0.09);
      A.v += clamp(vT - A.v, -0.6 * dt, 0.45 * dt);
      const prev = A.s;
      A.s += A.v * dt;
      if (A.s >= A.len) {
        A.s = 0;
        A.wait = 50;
      }
      // dừng nếu có vật cản (thuyền khác) chắn đường phía trước
      route.curve.getPointAt(((A.s % A.len) + A.len) % A.len / A.len, _rp);
      route.curve.getTangentAt(((A.s % A.len) + A.len) % A.len / A.len, _rt);
      const nyaw = Math.atan2(-_rt.z, _rt.x);
      if (blockedAt(b, _rp.x, _rp.z, nyaw) && A.s > 40 && A.s < A.len - 40) {
        A.s = prev;
        A.v = 0;
      } else {
        b.x = _rp.x;
        b.z = _rp.z;
        b.yaw = nyaw;
      }
    }
    b.u = A.v;
    b.r = 0;
  }

  /* ---- hiệu ứng: vệt sóng + nước tóe (cho thuyền chạy nhanh nhất gần máy quay) ---- */
  let wakeBoat = null;
  function updateWake(dt, cam) {
    // chọn thuyền đang chạy gần nhất
    let best = null,
      bd = 1e9;
    for (const b of boats) {
      if (Math.abs(b.u) < 0.4 && !(b.wake.length && b == wakeBoat)) continue;
      const d = Math.hypot(b.x - cam.position.x, b.z - cam.position.z);
      if (d < bd && d < 1400) ((bd = d), (best = b));
    }
    if (best != wakeBoat) {
      if (wakeBoat) wakeBoat.wake.length = 0;
      wakeBoat = best;
    }
    const pos = wake.g.attributes.position.array,
      dat = wake.g.attributes.aD.array,
      NA = WAKE_ACROSS.length;
    if (!best) {
      wake.mesh.visible = false;
      return;
    }
    wake.mesh.visible = true;
    const b = best,
      H = b.model.H,
      c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      bx = b.x + (H.xb - 1.2) * c,
      bz = b.z - (H.xb - 1.2) * s;
    const W = b.wake;
    const k = ss(0.5, 7, Math.abs(b.u));
    if (!W.length || Math.hypot(bx - W[0].x, bz - W[0].z) > 1.6) {
      W.unshift({ x: bx, z: bz, t: 0, k, yaw: b.yaw });
      if (W.length > WAKE_N) W.pop();
    } else {
      W[0].x = bx;
      W[0].z = bz;
      W[0].k = Math.max(W[0].k, k);
    }
    for (const p of W) p.t += dt;
    const LIFE = 38;
    while (W.length && W[W.length - 1].t > LIFE) W.pop();
    if (!W.length) {
      // thuyền đứng yên quá lâu: vệt sóng đã tan hết
      wake.mesh.visible = false;
      wakeBoat = null;
      return;
    }
    wake.U.vLen.value = H.xb - H.xs - 1.5;
    let dist = 0;
    for (let i = 0; i < WAKE_N; i++) {
      const p = W[Math.min(i, W.length - 1)],
        q = W[Math.min(i + 1, W.length - 1)];
      if (i > 0 && i < W.length) dist += Math.hypot(p.x - W[i - 1].x, p.z - W[i - 1].z);
      // pháp tuyến ngang theo hướng đi
      let tx = i < W.length - 1 ? p.x - q.x : Math.cos(p.yaw),
        tz = i < W.length - 1 ? p.z - q.z : -Math.sin(p.yaw);
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const nx = -tz,
        nz = tx;
      // cánh sóng chữ V mở góc ~19.5° (Kelvin); bám thân ở đoạn đầu
      const hw = Math.max(1.0 + dist * 0.354, dist < H.xb - H.xs ? b.model.B * 0.95 * Math.min(1, 0.35 + dist / 6) + 0.5 : 0);
      const age = i < W.length ? clamp(p.t / LIFE, 0, 1) : 1;
      for (let j = 0; j < NA; j++) {
        const a = WAKE_ACROSS[j],
          x = p.x + nx * a * hw,
          z = p.z + nz * a * hw,
          o = (i * NA + j) * 3;
        pos[o] = x;
        pos[o + 1] = waves.height(x, z) + 0.06;
        pos[o + 2] = z;
        const d = (i * NA + j) * 4;
        dat[d] = a;
        dat[d + 1] = dist;
        dat[d + 2] = age;
        dat[d + 3] = i < W.length ? p.k : 0;
      }
    }
    wake.g.attributes.position.needsUpdate = true;
    wake.g.attributes.aD.needsUpdate = true;
    // nước tóe ở mũi + sủi bọt sau chân vịt
    const sp = Math.abs(b.u);
    b.spray += dt * (sp > 1.5 ? sp * 9 : 0);
    while (b.spray > 1) {
      b.spray -= 1;
      const sd = Math.random() < 0.5 ? -1 : 1,
        lx = H.xb * (0.55 + Math.random() * 0.3),
        lz = sd * (H.half(lx) + 0.1),
        wx = b.x + lx * c + lz * s,
        wz = b.z - lx * s + lz * c,
        out = 1 + Math.random() * 2.2,
        vx = b.u * c * 0.75 + (sd * s) * out,
        vz = -b.u * s * 0.75 + (sd * c) * out;
      spray.emit(wx, waves.height(wx, wz) + 0.2, wz, vx, 1.2 + Math.random() * 2.4 * Math.min(1, sp / 7), vz, 0.6 + Math.random() * 0.7);
    }
    if (sp > 0.8 && Math.random() < dt * (6 + sp * 3)) {
      const lx = H.xs - 0.8,
        lz = (Math.random() - 0.5) * 2,
        wx = b.x + lx * c + lz * s,
        wz = b.z - lx * s + lz * c;
      spray.emit(wx, waves.height(wx, wz) + 0.05, wz, -b.u * c * 0.2 + (Math.random() - 0.5), 0.6 + Math.random() * 1.2, b.u * s * 0.2 + (Math.random() - 0.5), 0.5 + Math.random() * 0.5);
    }
  }

  /* ---- máy quay khi lái ---- */
  const camPos = new THREE.Vector3(),
    camLook = new THREE.Vector3();
  let camInit = false;
  function driveCam(b, dt, cam) {
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      L = b.model.L;
    if (camMode == 'helm') {
      _v.copy(b.model.walk.helm.eye).applyMatrix4(b.root.matrixWorld);
      cam.position.copy(_v);
      return;
    }
    let back, up, ahead;
    if (camMode == 'chase') ((back = L * 0.95 + 8), (up = 8.5), (ahead = 14));
    else ((back = 22), (up = 58), (ahead = 26));
    const tx = b.x - c * back,
      tz = b.z + s * back,
      ty = b.heave + up;
    const a = camInit ? 1 - Math.exp(-dt * (camMode == 'top' ? 2.5 : 3.5)) : 1;
    camPos.x += (tx - camPos.x) * a;
    camPos.z += (tz - camPos.z) * a;
    camPos.y += (ty - camPos.y) * a;
    const g = Math.max(hAt(camPos.x, camPos.z), waves.height(camPos.x, camPos.z)) + 1.5;
    if (camPos.y < g) camPos.y = g;
    camLook.set(b.x + c * ahead, b.heave + 2.2, b.z - s * ahead);
    camInit = true;
    cam.position.copy(camPos);
    cam.lookAt(camLook);
  }
  function faceForward(cam, b) {
    _e.set(-0.06, b.yaw - Math.PI / 2, 0, 'YXZ');
    cam.quaternion.setFromEuler(_e);
  }

  /* ---- mỗi khung hình ---- */
  function update(dt, cam, walker, busy = false) {
    dt = Math.min(dt, 0.1);
    cooldown = Math.max(0, cooldown - dt);
    hitT = Math.max(0, hitT - dt);
    const E = wantE,
      C = wantC;
    wantE = wantC = false;
    if (ride && !walker.active) abort();
    /* thuyền */
    for (const b of boats) {
      const drivenHere = ride && ride.b == b && ride.drive;
      if (b.mode == 'auto') {
        if (drivenHere) b.mode = 'drive';
        else autoStep(b, dt);
      }
      if (b.mode == 'drive' || b.mode == 'free') {
        drivePhysics(b, dt, drivenHere);
        if (!drivenHere && b.mode == 'drive') b.mode = 'free';
        if (b.mode == 'free' && Math.abs(b.u) < 0.05 && Math.abs(b.r) < 0.003) {
          b.u = b.r = 0;
          // gần chỗ neo cũ: tự kéo vào bến (không có ai đang lái)
          const dm = Math.hypot(b.x - b.moor.x, b.z - b.moor.z);
          b.mode = dm < 18 ? 'dock' : 'anchor';
          b.dockT = 0;
        }
      }
      if (b.mode == 'dock') {
        if (drivenHere) b.mode = 'drive';
        else {
          b.dockT += dt;
          const a = Math.min(1, dt * 0.35);
          b.x += (b.moor.x - b.x) * a;
          b.z += (b.moor.z - b.z) * a;
          b.yaw += wrapA(b.moor.yaw - b.yaw) * a;
          if (Math.hypot(b.x - b.moor.x, b.z - b.moor.z) < 0.05 && Math.abs(wrapA(b.moor.yaw - b.yaw)) < 0.002) {
            b.x = b.moor.x;
            b.z = b.moor.z;
            b.yaw = b.moor.yaw;
            if (b.id == 'tour') {
              b.mode = 'auto';
              AUTO.s = 0;
              AUTO.wait = 40;
            } else b.mode = 'moored';
          }
        }
      }
      if (b.mode == 'moored' || b.mode == 'anchor') {
        if (drivenHere) b.mode = 'drive';
        b.u = b.r = 0;
        b.thr = b.rud = 0;
      }
      b.gangOpen = b.mode == 'moored' || (b.mode == 'auto' && AUTO.wait > 0);
      b.gang.visible = b.gangOpen;
      // thuyền rất xa máy quay: không cần tính sóng chi tiết
      if (Math.hypot(b.x - cam.position.x, b.z - cam.position.z) < 2500) float(b, dt);
      compose(b);
      // cờ bay
      const fl = b.model.flag;
      if (fl) {
        fl.rotation.y = Math.sin(WIND.value * 1.7 + b.phase) * 0.25 + (b.u > 1 ? 0 : 0.3);
        fl.scale.y = 1 + Math.sin(WIND.value * 7 + b.phase) * 0.04;
      }
    }
    /* người */
    let onBoard = false;
    if (walker.active && !busy) {
      if (!ride && cooldown <= 0) tryBoard(cam, walker);
      if (ride) {
        onBoard = true;
        rideStep(dt, cam, walker, E, C);
      } else {
        // gợi ý khi đứng trên bến gần cầu ván
        let t = '';
        for (const b of boats)
          if (gangSide(b) && Math.hypot(cam.position.x - b.x, cam.position.z - b.z) < 22) t = `Tàu ${b.name} — đi qua cầu ván để lên tàu`;
        setHint(t);
      }
    } else if (!walker.active) setHint('');
    panel.style.display = ride && ride.drive ? 'flex' : 'none';
    updateWake(dt, cam);
    spray.update(dt);
    lights(cam);
    return onBoard;
  }

  function rideStep(dt, cam, walker, E, C) {
    const b = ride.b,
      W = b.model.walk;
    // xoay hướng nhìn theo thuyền
    const dYaw = wrapA(b.yaw - ride.lastYaw);
    ride.lastYaw = b.yaw;
    if (ride.drive) {
      if (C) {
        camMode = CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length];
        camInit = false;
        if (camMode == 'helm') faceForward(cam, b);
      }
      if (E) {
        ride.drive = false;
        faceForward(cam, b);
      } else {
        if (camMode == 'helm') {
          _q.setFromAxisAngle(_Y, dYaw);
          cam.quaternion.premultiply(_q);
        }
        driveCam(b, dt, cam);
        hudStep(b);
        setHint('');
        return;
      }
    }
    _q.setFromAxisAngle(_Y, dYaw);
    cam.quaternion.premultiply(_q);
    // đi bộ trong khung thuyền
    const f = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0),
      sv = (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0),
      run = key('ShiftLeft', 'ShiftRight');
    cam.getWorldDirection(_v);
    _v.y = 0;
    _v.normalize();
    // hướng nhìn -> toạ độ thuyền
    const c = Math.cos(b.yaw),
      s = Math.sin(b.yaw),
      fx = _v.x * c - _v.z * s,
      fz = _v.x * s + _v.z * c,
      rx = -fz,
      rz = fx;
    let mx = fx * f + rx * sv,
      mz = fz * f + rz * sv;
    const ml = Math.hypot(mx, mz);
    const moving = ml > 0;
    if (moving) {
      const sp = (run ? 6.0 : 3.0) * dt;
      mx = (mx / ml) * sp;
      mz = (mz / ml) * sp;
    }
    const n = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.08));
    let exited = false;
    for (let k = 0; k < n && !exited; k++) {
      const p = { x: ride.lx + mx / n, z: ride.lz + mz / n };
      collideLocal(b, p, ride.feet);
      // bước ra khỏi cầu ván xuống bến / bờ
      const sd = gangSide(b),
        bd = W.halfDeck(W.gangX);
      if (sd && Math.abs(p.x - W.gangX) < W.gangW / 2 && sd * p.z > bd + 1.25) {
        const [wx, wz] = toWorld(b, p.x, p.z),
          feetW = b.heave + ride.feet,
          g = walker.groundAt(wx, wz);
        if (Math.abs(g - feetW) < 1.5) {
          leave(cam, walker, wx, wz, g);
          exited = true;
          break;
        }
        continue;
      }
      const fy = floorAt(b, p.x, p.z, ride.feet);
      if (fy == null || fy - ride.feet > 0.45) continue;
      ride.lx = p.x;
      ride.lz = p.z;
      ride.feet = fy;
    }
    if (exited) {
      setHint('');
      return;
    }
    // chân làm mượt (bậc thang) + nhún nhẹ khi đi
    ride.fs += (ride.feet - ride.fs) * (1 - Math.exp(-dt * (ride.feet > ride.fs ? 14 : 18)));
    ride.bob += ((moving ? 1 : 0) - ride.bob) * (1 - Math.exp(-dt * 6));
    if (moving) ride.ph += dt * (run ? 8.8 : 6);
    const by = -0.035 * ride.bob * Math.cos(2 * ride.ph);
    _v2.set(ride.lx, ride.fs + EYE + by, ride.lz).applyMatrix4(b.root.matrixWorld);
    cam.position.copy(_v2);
    // gần buồng lái: E cầm lái
    const H = W.helm,
      nearHelm = Math.hypot(ride.lx - H.x, ride.lz - H.z) < 1.1 && Math.abs(ride.feet - H.y) < 0.3;
    if (nearHelm && E) {
      ride.drive = true;
      ride.lx = H.x;
      ride.lz = H.z;
      ride.feet = H.y;
      if (b.mode == 'auto' || b.mode == 'moored' || b.mode == 'anchor' || b.mode == 'dock') b.mode = 'drive';
      camInit = false;
      if (camMode == 'helm') faceForward(cam, b);
      setHint('');
      return;
    }
    const sd = gangSide(b);
    let t = `Trên tàu ${b.name}`;
    if (nearHelm) t = 'Buồng lái — nhấn E để cầm lái';
    else if (b.mode == 'auto' && AUTO.wait > 0) t = `Tàu ${b.name} chạy tuyến quanh các đảo — rời bến sau ${Math.ceil(AUTO.wait)} giây`;
    else if (b.mode == 'auto') t = `Tàu ${b.name} đang chạy tuyến quanh các đảo · H: còi`;
    else if (sd) t = `Trên tàu ${b.name} — buồng lái ở trong cabin phía trước · ra cầu ván để lên bờ`;
    setHint(t);
  }

  function hudStep(b) {
    const kn = b.u * KN;
    hudEl.spd.textContent = Math.abs(kn).toFixed(1);
    hudEl.gear.textContent = b.thr > 0.02 ? 'Tiến ' + Math.round(b.thr * 100) + '%' : b.thr < -0.02 ? 'Lùi ' + Math.round((-b.thr / 0.45) * 100) + '%' : 'N (số 0)';
    // thanh ga: 0 ở 30.7% (lùi bên trái)
    const z0 = 30.7;
    if (b.thr >= 0) Object.assign(hudEl.thr.style, { left: z0 + '%', width: b.thr * (100 - z0) + '%', background: '#ffb27a' });
    else Object.assign(hudEl.thr.style, { left: z0 + (b.thr / 0.45) * z0 + '%', width: (-b.thr / 0.45) * z0 + '%', background: '#9ad0ff' });
    hudEl.rud.textContent = Math.round(-b.rud * 35) + '°';
    hudEl.rudb.style.left = 50 - b.rud * 48 + '%';
    const deg = ((90 - (b.yaw * 180) / Math.PI) % 360 + 360) % 360;
    hudEl.name.textContent = 'Tàu ' + b.name + ' · ' + Math.round(deg) + '°';
    hudEl.cam.textContent = CAM_NAME[camMode] + ' (C) · E nhả lái · H còi';
    hudEl.warn.textContent = hitT > 0 ? lastHit : b.shallow ? 'Nước nông — giảm ga' : '';
  }

  /* ---- đèn ---- */
  function lights(cam) {
    // tàu gần máy quay nhất: đèn cabin; tàu đang lái / chạy tuyến: đèn pha
    let near = null,
      nd = 1e9;
    for (const b of boats) {
      const d = Math.hypot(b.x - cam.position.x, b.z - cam.position.z);
      if (d < nd) ((nd = d), (near = b));
    }
    if (near && nd < 260) {
      _v.copy(near.model.lights.cabin).applyMatrix4(near.root.matrixWorld);
      cabinL.position.copy(_v);
      cabinL.intensity = 70 * night;
    } else cabinL.intensity = 0;
    const hb = ride && ride.drive ? ride.b : boats.find((b) => b.mode == 'auto' && AUTO.wait <= 0);
    if (hb && night > 0.05) {
      _v.copy(hb.model.lights.head).applyMatrix4(hb.root.matrixWorld);
      headL.position.copy(_v);
      _v2.set(hb.model.lights.head.x + 40, -1.5, 0).applyMatrix4(hb.root.matrixWorld);
      headL.target.position.copy(_v2);
      headL.target.updateMatrixWorld();
      headL.intensity = 2600 * night;
    } else headL.intensity = 0;
    const lp = pier.lamps[0],
      pd = Math.hypot(lp.x - cam.position.x, lp.z - cam.position.z);
    pierL.position.set(BOAT_PIER.x0 + 20, BOAT_PIER.y + 2.6, BOAT_PIER.z);
    pierL.intensity = pd < 300 ? 60 * night : 0;
  }
  function setNight(k) {
    night = k;
    M.red.emissiveIntensity = 0.6 + 7 * k;
    M.green.emissiveIntensity = 0.6 + 7 * k;
    M.white.emissiveIntensity = 0.4 + 6 * k;
    M.glassD.emissiveIntensity = 0.32 * k;
    M.glassW.emissiveIntensity = 0.45 * k;
    M.lamp.emissiveIntensity = 5 * k;
    M.lantern.emissiveIntensity = 0.2 + 3.5 * k;
    const day = 1 - k;
    wake.U.col.value.setRGB(0.25 + 0.75 * day, 0.27 + 0.73 * day, 0.32 + 0.68 * day);
    spray.U.col.value.copy(wake.U.col.value);
  }
  function abort() {
    ride = null;
    setHint('');
    panel.style.display = 'none';
  }

  return {
    group: pier.group,
    colliders: pier.colliders,
    zones: [pier.zone],
    update,
    setNight,
    abort,
    get riding() {
      return !!ride;
    },
    get driving() {
      return !!(ride && ride.drive);
    },
    /** cho bản đồ nhỏ: vị trí + hướng từng thuyền, thuyền đang lái */
    list: () => boats.map((b) => ({ x: b.x, z: b.z, yaw: b.yaw, name: b.name, driven: !!(ride && ride.drive && ride.b == b), mine: !!(ride && ride.b == b) })),
    pose() {
      if (!(ride && ride.drive)) return null;
      const b = ride.b;
      return { x: b.x, y: b.heave + 3, z: b.z, dx: Math.cos(b.yaw), dy: 0, dz: -Math.sin(b.yaw) };
    },
    /** âm thanh: máy tàu gần nhất, đang trên tàu, tốc độ, còi, va */
    audio(cam) {
      let best = null,
        bd = 1e9;
      for (const b of boats) {
        const d = Math.hypot(b.x - cam.position.x, b.heave - cam.position.y, b.z - cam.position.z);
        const w = d - (Math.abs(b.u) > 0.2 || b.mode == 'drive' ? 40 : 0);
        if (w < bd) ((bd = w), (best = b));
      }
      if (!best) return null;
      const d = Math.hypot(best.x - cam.position.x, best.heave - cam.position.y, best.z - cam.position.z);
      const running = best.mode == 'drive' || best.mode == 'free' || (best.mode == 'auto' && AUTO.wait <= 0);
      return {
        d,
        x: best.x,
        y: best.heave + 1,
        z: best.z,
        on: ride && ride.b == best ? 1 : 0,
        rpm: running ? clamp(0.18 + Math.abs(best.thr) * 0.82 + (best.mode == 'auto' ? Math.abs(best.u) / 9 : 0), 0, 1) : 0,
        speed: Math.abs(best.u),
        horn,
        bump,
      };
    },
    /** (debug) */
    boats,
    auto: AUTO,
    route,
    checkRoute(step = 10) {
      let worst = 0,
        at = null;
      for (let s = 0; s < route.len; s += step) {
        const p = route.curve.getPointAt(s / route.len);
        const h = seabedAt(p.x, p.z);
        if (h != null && h > worst - 99 && (at == null || h > worst)) ((worst = h), (at = [Math.round(p.x), Math.round(p.z), Math.round(s)]));
        for (const o of obstacles) if (hitObstacle(o, p.x, p.z, 8)) return { hit: o.name, at: [p.x, p.z] };
      }
      return { len: route.len, shallowest: worst, at };
    },
    /** (debug) lên tàu i ngay (đứng cạnh buồng lái) */
    board(i, walker, cam) {
      const b = boats[i],
        H = b.model.walk.helm;
      ride = { b, lx: H.x - 0.6, lz: H.z, feet: H.y, fs: H.y, drive: false, lastYaw: b.yaw, bob: 0, ph: 0 };
      faceForward(cam, b);
    },
    drive(i, walker, cam) {
      this.board(i, walker, cam);
      ride.drive = true;
      ride.lx = ride.b.model.walk.helm.x;
      ride.b.mode = 'drive';
      camInit = false;
    },
    setCam: (m) => ((camMode = m), (camInit = false)),
    _dbg: { float, rideStep, updateWake, lights, compose, get ride() { return ride; } },
    keys,
  };
}
