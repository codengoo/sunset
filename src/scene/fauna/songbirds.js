/* Chim rừng (dựng bằng code, ~15–20 cm): chào mào (lưng nâu, bụng trắng, mào đen, má đỏ, lông đuôi dưới đỏ),
 * sẻ (đỉnh đầu nâu hạt dẻ, má trắng chấm đen), chích chòe than (đen ánh xanh, bụng + vệt cánh trắng),
 * vành khuyên (xanh ô liu, họng vàng, vòng mắt trắng). Màu từng phần theo loài trong shader (một lưới chung).
 * Đậu trên cành thật của cây (tia dò xuống lưới gỗ của cây gần máy quay), ngó nghiêng, vẫy đuôi, nhảy xoay;
 * người lại gần (≤ 9 m, chạy ≤ 14 m) thì vụt bay lên, bay nhấp nhô kiểu chim sẻ (vỗ – khép) sang cây khác xa hơn.
 * Hót: rộn rã lúc bình minh, lác đác ban ngày, im ban đêm (sự kiện cho âm thanh định vị 3D).
 * LOD: < 30 m lưới đủ, < 90 m lưới thô; chỉ mô phỏng trong 90 m quanh máy quay. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { layoutOf } from '../vegetation.js';
import { hAt } from '../terrain.js';
import { constAttr, fin, loftBody, patchVS, setInst } from './common.js';
import { BROAD_KEYS } from './habitat.js';

/* phần thân: 0 lưng, 1 bụng, 2 đỉnh đầu, 3 má / mặt, 4 mỏ, 5 cánh, 6 đuôi, 7 mắt, 8 dưới đuôi, 9 họng, 10 vệt cánh */
const hex = (h) => new THREE.Color(h);
const PAL = [
  // chào mào
  ['#6b5844', '#ebe6dc', '#141210', '#c42a1c', '#151312', '#5f4d3b', '#4f4030', '#0a0a0a', '#c5301f', '#f0ece4', '#5f4d3b'],
  // sẻ
  ['#7b5a3a', '#cfc5b3', '#7a4526', '#ece8de', '#3b3630', '#6e5134', '#5f4a34', '#0a0a0a', '#bfb5a3', '#191714', '#e6dfd0'],
  // chích chòe than
  ['#16191f', '#eeece6', '#16191f', '#16191f', '#0e0e0e', '#14161b', '#121418', '#0a0a0a', '#e9e7e0', '#16191f', '#efede6'],
  // vành khuyên
  ['#7f8f35', '#d9d8c4', '#869a37', '#8d9e3a', '#2a2a26', '#728230', '#6b7a2e', '#0a0a0a', '#e0d66c', '#e8d443', '#728230'],
].map((s) => s.map(hex));

function birdGeo(hi) {
  const seg = hi ? 10 : 5,
    parts = [];
  const add = (g, part, wing = 0) => {
    g = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g.attributes)) if (k != 'position' && k != 'normal') g.deleteAttribute(k);
    const p = g.attributes.position,
      pa = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) pa[i] = typeof part == 'function' ? part(p.getX(i), p.getY(i), p.getZ(i)) : part;
    g.setAttribute('aPart', new THREE.BufferAttribute(pa, 1));
    constAttr(g, 'aWing', wing);
    constAttr(g, 'color', [1, 1, 1], 3);
    parts.push(g);
  };
  // thân: trục +z, ngực ở trước
  const body = loftBody(
    [
      [0.05, 0.002, 0.002, 0.012],
      [0.045, 0.016, 0.018, 0.008],
      [0.03, 0.024, 0.026, 0.004],
      [0.005, 0.026, 0.028, 0.002],
      [-0.025, 0.022, 0.022, 0.004],
      [-0.05, 0.012, 0.012, 0.008],
      [-0.062, 0.004, 0.005, 0.01],
    ],
    seg + 2,
  );
  add(body, (x, y, z) => (y < -0.012 && z < -0.03 ? 8 : y < -0.004 ? 1 : 0));
  // đầu
  const head = new THREE.SphereGeometry(0.019, seg + 2, seg).translate(0, 0.028, 0.052);
  add(head, (x, y, z) => {
    if (Math.hypot(Math.abs(x) - 0.013, y - 0.032, z - 0.062) < 0.0055) return 7;
    if (y > 0.036) return 2;
    if (y < 0.02 && z > 0.05) return 9;
    if (Math.abs(x) > 0.012 && y < 0.03) return 3;
    return 2;
  });
  if (hi) {
    // mắt lồi nhỏ
    for (const sd of [-1, 1]) add(new THREE.SphereGeometry(0.0042, 6, 4).translate(sd * 0.0142, 0.032, 0.062), 7);
    // mào (chào mào): chóp nhọn trên đỉnh đầu, loài khác thu nhỏ trong shader
    add(new THREE.ConeGeometry(0.008, 0.026, 5).rotateX(-0.35).translate(0, 0.054, 0.05), 11);
  }
  // mỏ
  add(new THREE.ConeGeometry(0.0055, 0.022, hi ? 6 : 4).rotateX(Math.PI / 2).translate(0, 0.025, 0.077), 4);
  // đuôi: tấm thon vểnh nhẹ
  add(
    fin(
      [
        [-0.012, 0],
        [0.012, 0],
        [0.018, 0.075],
        [0, 0.08],
        [-0.018, 0.075],
      ],
      0.003,
      new THREE.Matrix4().makeRotationX(-Math.PI / 2 - 0.25).premultiply(new THREE.Matrix4().makeTranslation(0, 0.012, -0.045)),
    ),
    (x, y, z) => (z < -0.11 ? 6 : 6),
  );
  // cánh: mặt phẳng sải 0..0.1 theo x (vai ở x = ±0.016, z = 0.02), dây cánh theo -z; vệt trắng giữa cánh
  for (const sd of [1, -1]) {
    const g = fin(
      [
        [0, 0.012],
        [0.035, 0.016],
        [0.07, 0.012],
        [0.098, -0.002],
        [0.09, -0.02],
        [0.06, -0.034],
        [0.03, -0.045],
        [0, -0.04],
      ],
      0.003,
      new THREE.Matrix4().makeRotationX(Math.PI / 2),
    );
    // sau xoay: x sải, z = -y gốc (dây cánh), y bề dày; dời về vai
    g.scale(sd, 1, 1);
    const p = g.attributes.position;
    if (sd < 0) {
      // lật gương -> đảo chiều tam giác
      const a = p.array;
      for (let i = 0; i < p.count; i += 3)
        for (let c = 0; c < 3; c++) {
          const t = a[(i + 1) * 3 + c];
          a[(i + 1) * 3 + c] = a[(i + 2) * 3 + c];
          a[(i + 2) * 3 + c] = t;
        }
    }
    g.computeVertexNormals();
    g.translate(sd * 0.016, 0.018, 0.02);
    add(g, (x, y, z) => (Math.abs(x) > 0.045 && Math.abs(x) < 0.06 && z > -0.005 ? 10 : 5), sd);
  }
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

function birdMat() {
  const pal = PAL.flat();
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  return patchVS(m, {
    key: 'songbird',
    uniforms: { uPal: { value: pal } },
    decl: 'attribute float aPart,aWing;attribute vec4 aB;uniform vec3 uPal[44];',
    // aB: x góc vỗ, y gập cánh (1 = khép sát thân), z loài, w quay đầu
    body: `{int sp=int(aB.z+.5);int pt=int(aPart+.5);
      if(pt==11){vColor=uPal[sp*11+2];if(sp!=0)transformed=mix(vec3(0.,.04,.05),transformed,.25);}
      else vColor=uPal[sp*11+pt];
      if(pt==2||pt==3||pt==4||pt==7||pt==9||pt==11){vec3 q=transformed-vec3(0.,.02,.04);float c=cos(aB.w),s=sin(aB.w);
        transformed=vec3(q.x*c+q.z*s,q.y,-q.x*s+q.z*c)+vec3(0.,.02,.04);}
      if(aWing!=0.){vec3 w=transformed-vec3(aWing*.016,.018,.02);float sp2=abs(w.x),ch=w.z;
        float a=aB.x;vec3 ext=vec3(aWing*sp2*cos(a),sp2*sin(a)+w.y,ch);
        vec3 fold=vec3(aWing*(.007+.002*sp2/.1),-.004+ch*.25+w.y,-sp2*.72+ch*.35);
        transformed=mix(ext,fold,aB.y)+vec3(aWing*.016,.018,.02);
        objectNormal=normalize(mix(vec3(-aWing*sin(a),cos(a),0.),vec3(aWing,.2,0.),aB.y));}}`,
  });
}

const SCAN_R = 75,
  SIM_R = 90;
export function createSongbirds(scene, events, getVeg) {
  const mat = birdMat();
  const MAX = 24;
  const mk = (g, name) => {
    const a = new Float32Array(MAX * 4),
      ia = new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aB', ia);
    const m = new THREE.InstancedMesh(g, mat, MAX);
    m.count = 0;
    m.frustumCulled = true;
    m.castShadow = false; // nhỏ: bóng không đáng kể
    m.name = name;
    scene.add(m);
    return { m, a, ia };
  };
  const HI = mk(birdGeo(true), 'songbirdHi'),
    LO = mk(birdGeo(false), 'songbirdLo');

  /* chỗ đậu: tia dò thẳng xuống lưới gỗ (cành) của cây gần, lấy mặt trên cành (pháp tuyến hướng lên) */
  const perchCache = new Map();
  const rc = new THREE.Raycaster();
  rc.far = 60;
  let woods = null,
    vegRef = null;
  function woodMeshes() {
    const g = getVeg();
    if (!g) return null;
    if (g !== vegRef) {
      vegRef = g;
      perchCache.clear();
      woods = [];
      g.traverse((o) => {
        if (o.isInstancedMesh && o.material && !o.material.alphaTest && o.material.normalMap && o.count > 0) woods.push(o);
      });
    }
    return woods;
  }
  const _o = new THREE.Vector3(),
    _d = new THREE.Vector3(0, -1, 0),
    _n = new THREE.Vector3();
  function perches(t) {
    const key = t.x.toFixed(1) + ',' + t.z.toFixed(1);
    let P = perchCache.get(key);
    if (P) return P;
    P = [];
    const W = woodMeshes();
    if (!W) return P;
    for (let k = 0; k < 18 && P.length < 5; k++) {
      const a = Math.random() * 6.283,
        r = 0.5 + Math.random() * 3.2;
      _o.set(t.x + Math.cos(a) * r, t.y + 40, t.z + Math.sin(a) * r);
      rc.set(_o, _d);
      const hit = rc.intersectObjects(W, false)[0];
      if (!hit || !hit.face) continue;
      _n.copy(hit.face.normal);
      if (hit.point.y < t.y + 2.2) continue;
      // cành nằm ngang-ish, không phải mặt bên thân cây
      if (_n.y < 0.2 && Math.abs(_n.y) < 0.2) continue;
      P.push({ x: hit.point.x, y: hit.point.y + 0.004, z: hit.point.z });
    }
    perchCache.set(key, P);
    return P;
  }
  let treeList = null;
  const trees = () => (treeList ||= BROAD_KEYS.flatMap((k) => layoutOf(k)));

  const birds = Array.from({ length: MAX }, (_, i) => ({ i, on: false }));
  let scanAt = { x: 1e9, z: 1e9 },
    near = [];
  function rescan(cam) {
    scanAt = { x: cam.x, z: cam.z };
    near = trees().filter((t) => Math.hypot(t.x - cam.x, t.z - cam.z) < SCAN_R);
  }
  /** chỗ đậu ngẫu nhiên trên cây gần (cách xa điểm tránh ≥ minD) */
  function pickPerch(cam, avoid, minD = 0, maxD = SCAN_R) {
    for (let k = 0; k < 10 && near.length; k++) {
      const t = near[Math.floor(Math.random() * near.length)];
      const dc = Math.hypot(t.x - cam.x, t.z - cam.z);
      if (dc > maxD) continue;
      if (avoid && Math.hypot(t.x - avoid.x, t.z - avoid.z) < minD) continue;
      const P = perches(t).filter((q) => !birds.some((b) => b.on && Math.hypot(b.px - q.x, b.py - q.y, b.pz - q.z) < 0.5 && b.st == 'perch'));
      if (P.length) return P[Math.floor(Math.random() * P.length)];
    }
    return null;
  }
  function perchBird(b, p) {
    Object.assign(b, { on: true, st: 'perch', x: p.x, y: p.y, z: p.z, px: p.x, py: p.y, pz: p.z, yaw: Math.random() * 6.28, t: 0, D: 1 + Math.random() * 3, head: 0, headT: 0, nextSong: Math.random() * 6, tail: 0 });
  }
  function flush(b, cam, run) {
    // bay khỏi người: đích ở cây khác xa hơn, hoặc ra khỏi tầm nhìn
    const away = { x: b.x + (b.x - cam.x) * 3, z: b.z + (b.z - cam.z) * 3 };
    let p = pickPerch(cam, cam, run ? 30 : 22);
    if (p && Math.hypot(p.x - away.x, p.z - away.z) > Math.hypot(b.x - away.x, b.z - away.z) + 20) p = null;
    const dx = b.x - cam.x,
      dz = b.z - cam.z,
      dl = Math.hypot(dx, dz) || 1;
    const to = p || { x: b.x + (dx / dl) * 70, y: b.y + 14, z: b.z + (dz / dl) * 70, gone: true };
    b.st = 'fly';
    b.t = 0;
    b.from = { x: b.x, y: b.y, z: b.z };
    b.to = to;
    const L = Math.hypot(to.x - b.x, to.z - b.z);
    b.D = Math.max(1.2, L / 9);
    // điểm kiểm soát: vọt lên rồi lượn tới
    b.c1 = { x: b.x + (dx / dl) * 3, y: b.y + 3 + Math.random() * 2, z: b.z + (dz / dl) * 3 };
    b.c2 = { x: to.x, y: Math.max(to.y, b.y) + 4, z: to.z };
    b.ph = 0;
    events.push({ k: 'flush', x: b.x, y: b.y, z: b.z, sp: b.sp });
  }
  const bez = (a, b, c, d, t) => {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  };

  let cap = MAX;
  function update(dt, tw, cam, run, day, dawn, level) {
    cap = level == 'low' ? 10 : MAX;
    const dScan = Math.hypot(cam.x - scanAt.x, cam.z - scanAt.z);
    if (dScan > 20) rescan(cam);
    const camLow = cam.y - Math.max(0, hAt(cam.x, cam.z)) < 50;
    let nh = 0,
      nl = 0;
    let budget = 1; // mỗi khung tối đa một lần dò chỗ đậu mới (tia dò lưới cây)
    for (const b of birds) {
      if (b.i >= cap) {
        b.on = false;
        continue;
      }
      if (!b.on) {
        if (!camLow || day < 0.05 || budget-- <= 0) continue;
        const p = pickPerch(cam, null);
        if (!p) continue;
        b.sp = Math.floor(Math.random() * 4);
        b.s = 0.95 + Math.random() * 0.2;
        perchBird(b, p);
      }
      const dist = Math.hypot(cam.x - b.x, cam.y - b.y, cam.z - b.z);
      if (dist > SIM_R + 15 && b.st != 'fly') {
        b.on = false;
        continue;
      }
      b.t += dt;
      if (b.st == 'perch') {
        // ngó nghiêng từng cú giật, vẫy đuôi, thỉnh thoảng nhảy xoay
        b.headT -= dt;
        if (b.headT <= 0) {
          b.headT = 0.25 + Math.random() * 1.2;
          b.headGoal = (Math.random() - 0.5) * 1.8;
        }
        b.head += ((b.headGoal || 0) - b.head) * Math.min(1, dt * 25);
        b.tail = Math.max(0, b.tail - dt * 4);
        if (Math.random() < dt * 0.4) b.tail = 1;
        if (b.t > b.D) {
          b.t = 0;
          b.D = 1 + Math.random() * 4;
          b.hop = 0.2;
          b.yaw += (Math.random() - 0.5) * 2.5;
        }
        b.hop = Math.max(0, (b.hop || 0) - dt);
        b.y = b.py + (b.hop > 0 ? Math.sin((b.hop / 0.2) * Math.PI) * 0.03 : 0);
        b.flap = b.hop > 0 ? 0.6 : 0;
        b.fold = b.hop > 0 ? 0.4 : 1;
        // hót (sáng sớm dày, ngày thưa, đêm im)
        b.nextSong -= dt;
        if (b.nextSong <= 0) {
          b.nextSong = dawn > 0.5 ? 2.5 + Math.random() * 6 : 10 + Math.random() * 30;
          if (day > 0.15 && dist < 70) events.push({ k: 'song', x: b.x, y: b.y + 0.05, z: b.z, sp: b.sp });
        }
        const scare = dist < (run ? 14 : 9) || (cam.y - b.y < 3 && dist < 11);
        if (scare && dt > 0) flush(b, cam, run);
      } else if (b.st == 'fly') {
        const u = Math.min(1, b.t / b.D);
        const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u); // tăng tốc / hãm
        const x = bez(b.from.x, b.c1.x, b.c2.x, b.to.x, e),
          y = bez(b.from.y, b.c1.y, b.c2.y, b.to.y, e),
          z = bez(b.from.z, b.c1.z, b.c2.z, b.to.z, e);
        const vx = x - b.x,
          vz = z - b.z;
        if (Math.abs(vx) + Math.abs(vz) > 1e-5) b.yaw = Math.atan2(vx, vz);
        b.pitch = -Math.atan2(y - b.y, Math.hypot(vx, vz) + 1e-4) * 0.6;
        // bay nhấp nhô: vỗ 0.3 s rồi khép 0.15 s (cất cánh / hạ cánh vỗ liên tục)
        const cyc = (b.t % 0.45) / 0.45,
          flapping = u < 0.2 || u > 0.85 || cyc < 0.66;
        b.ph += dt * 95;
        b.flap = flapping ? 0.25 + 0.95 * Math.sin(b.ph) : 0;
        b.fold = flapping ? 0 : 0.85;
        b.x = x;
        b.y = y + (flapping ? 0 : -0.15 * Math.sin(cyc * Math.PI));
        b.z = z;
        b.head = 0;
        if (u >= 1) {
          if (b.to.gone) b.on = false;
          else perchBird(b, b.to);
          b.pitch = 0;
        }
      }
      if (!b.on) continue;
      const L = dist < 30 ? HI : dist < SIM_R ? LO : null;
      if (!L) continue;
      const i = L == HI ? nh++ : nl++;
      setInst(L.m, i, b.x, b.y, b.z, b.yaw, (b.st == 'perch' ? -0.35 - 0.25 * b.tail : 0) + (b.pitch || 0), 0, b.s);
      L.a[i * 4] = b.flap;
      L.a[i * 4 + 1] = b.fold;
      L.a[i * 4 + 2] = b.sp;
      L.a[i * 4 + 3] = b.head;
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
  return {
    update,
    birds,
    /** chim đang đậu gần nhất (cho âm thanh nền) */
    nearestPerched(cam) {
      let best = null,
        bd = 1e9;
      for (const b of birds)
        if (b.on && b.st == 'perch') {
          const d = Math.hypot(cam.x - b.x, cam.z - b.z);
          if (d < bd) {
            bd = d;
            best = b;
          }
        }
      return best;
    },
  };
}
