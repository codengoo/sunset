/* Cua ma (Ocypode, dựng bằng code): mai vuông bo tròn màu cát lốm đốm, 8 chân 2 đốt, đôi càng (một càng to),
 * mắt trên cuống dài. Chạy ngang trên bãi cát theo từng đợt, dừng, đổi hướng; người lại gần (≤ 5–8 m) thì chạy
 * về lỗ của mình và chui xuống, nấp một lúc rồi thò mắt lên, bò ra. Lỗ cua có ụ cát quanh miệng.
 * Chân bước kiểu so le trong vertex shader. Sinh theo ô 12 m trong 42 m quanh máy quay; LOD < 9 m / < 42 m. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { meshH, slope } from '../terrain.js';
import { mulberry32 } from '../rng.js';
import { constAttr, eachCell, patchVS, setInst, ss } from './common.js';
import { tex } from '../util.js';
import { SEA } from '../sealevel.js';

const C_SHELL = new THREE.Color('#c9b48a'),
  C_SHELL2 = new THREE.Color('#9e8a66'),
  C_LEG = new THREE.Color('#dccaa3'),
  C_CLAW = new THREE.Color('#efe6d2'),
  C_EYE = new THREE.Color('#1a1714');

const prep = (g, col, leg = 0, wfn = null) => {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k != 'position' && k != 'normal') g.deleteAttribute(k);
  const p = g.attributes.position,
    c = new Float32Array(p.count * 3),
    w = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const cc = typeof col == 'function' ? col(p.getX(i), p.getY(i), p.getZ(i)) : col;
    c[i * 3] = cc.r;
    c[i * 3 + 1] = cc.g;
    c[i * 3 + 2] = cc.b;
    w[i] = wfn ? wfn(p.getX(i), p.getY(i), p.getZ(i)) : 0;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setAttribute('aW', new THREE.BufferAttribute(w, 1));
  return constAttr(g, 'aLeg', leg);
};
/** ống thon nối a -> b (bán kính r0 -> r1) */
function limb(a, b, r0, r1, seg) {
  const A = new THREE.Vector3(...a),
    B = new THREE.Vector3(...b),
    L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, false);
  g.translate(0, L / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  g.translate(A.x, A.y, A.z);
  return g;
}
function blob(c, s, seg) {
  const g = new THREE.SphereGeometry(1, seg, Math.max(3, seg - 2));
  g.scale(...s);
  g.translate(...c);
  return g;
}

function crabGeo(hi) {
  const sg = hi ? 6 : 3,
    parts = [];
  // mai: hơi vuông, lưng phồng, lốm đốm
  const shell = blob([0, 0.03, 0], [0.03, 0.013, 0.025], hi ? 14 : 7);
  {
    const p = shell.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i),
        y = p.getY(i);
      // vuông hoá
      const k = 1 + 0.18 * (Math.abs(x) / 0.03) * (Math.abs(z) / 0.025);
      p.setXYZ(i, x * k, y < 0.03 ? 0.03 - (0.03 - y) * 0.7 : y, z * k);
    }
    shell.computeVertexNormals();
  }
  parts.push(
    prep(shell, (x, y, z) => {
      const n = Math.sin(x * 900) * Math.sin(z * 1100) + Math.sin((x + z) * 600);
      return C_SHELL.clone().lerp(C_SHELL2, ss(0.4, 1.4, n) * 0.6 + (y < 0.028 ? 0.25 : 0));
    }),
  );
  if (hi) {
    // mặt bụng sáng
    parts.push(prep(blob([0, 0.024, 0], [0.026, 0.006, 0.021], 8), C_CLAW));
  }
  // 8 chân: 4 mỗi bên, đốt đùi lên gối rồi cẳng xuống đất
  const LZ = [0.014, 0.003, -0.009, -0.019];
  for (const sd of [-1, 1])
    LZ.forEach((z, k) => {
      const root = [sd * 0.027, 0.03, z],
        spread = 1 + 0.12 * Math.abs(k - 1.5),
        knee = [sd * 0.058 * spread, 0.052, z * 1.6 + (k - 1.5) * 0.006],
        tip = [sd * 0.08 * spread, 0.0, z * 2.2 + (k - 1.5) * 0.012];
      const id = sd * (k + 1);
      const W = (x) => Math.min(1, Math.abs(x - root[0]) / Math.abs(tip[0] - root[0]));
      parts.push(prep(limb(root, knee, 0.0045, 0.0035, sg), C_LEG, id, W));
      parts.push(prep(limb(knee, tip, 0.0035, 0.0012, sg), C_LEG, id, W));
    });
  // càng: phải to, trái nhỏ
  for (const sd of [-1, 1]) {
    const big = sd > 0 ? 1.35 : 0.85;
    const a = [sd * 0.018, 0.028, 0.02],
      b = [sd * 0.03, 0.03, 0.036],
      c = [sd * 0.024, 0.024, 0.048];
    parts.push(prep(limb(a, b, 0.004, 0.0035, sg), C_LEG, 9 * sd));
    parts.push(prep(blob(c, [0.009 * big, 0.007 * big, 0.012 * big], hi ? 8 : 4), C_CLAW, 9 * sd));
  }
  // mắt trên cuống dài (cua ma)
  if (hi)
    for (const sd of [-1, 1]) {
      parts.push(prep(limb([sd * 0.01, 0.038, 0.02], [sd * 0.014, 0.056, 0.026], 0.0022, 0.002, 4), C_SHELL, 10));
      parts.push(prep(blob([sd * 0.0145, 0.058, 0.027], [0.0035, 0.007, 0.0035], 6), C_EYE, 10));
    }
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

function holeTex() {
  return tex(128, 128, (g, W, H) => {
    const cx = W / 2,
      cy = H / 2;
    g.clearRect(0, 0, W, H);
    // ụ cát ẩm quanh miệng lỗ + vài viên cát vón
    const rg = g.createRadialGradient(cx, cy, 6, cx, cy, 62);
    rg.addColorStop(0, 'rgba(20,16,10,1)');
    rg.addColorStop(0.2, 'rgba(48,38,24,0.95)');
    rg.addColorStop(0.32, 'rgba(150,128,92,0.85)');
    rg.addColorStop(0.55, 'rgba(176,152,110,0.5)');
    rg.addColorStop(1, 'rgba(176,152,110,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * 6.283,
        r = 18 + Math.random() * 40;
      g.fillStyle = `rgba(${120 + Math.random() * 50},${100 + Math.random() * 40},${70 + Math.random() * 30},${0.4 + Math.random() * 0.4})`;
      g.beginPath();
      g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9, 1 + Math.random() * 2.2, 0, 6.283);
      g.fill();
    }
  });
}

const C = 12;
const sandy = (x, z) => {
  const h = meshH(x, z);
  // bãi cát khô trên mép nước (theo mực thuỷ triều đang hiển thị)
  return h > Math.max(0.35, SEA.value + 0.3) && h < 2.3 && slope(x, z, h) < 0.45 ? h : null;
};

export function createCrabs(scene, events) {
  const mat = patchVS(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 }), {
    key: 'crab',
    decl: 'attribute float aLeg,aW;attribute vec3 aCr;',
    // aCr: x pha bước, y biên độ (0 đứng yên), z cụp mắt (0..1)
    body: `{float lg=abs(aLeg);if(lg>.5&&lg<4.5){float sd=sign(aLeg);float ph=aCr.x+mod(lg,2.)*3.1416+(sd>0.?1.57:0.);
       float w=aW*aCr.y;transformed.x+=sin(ph)*.014*w;transformed.y+=max(0.,cos(ph))*.012*w;}
      if(lg>8.5&&lg<9.5){transformed.y+=.003*sin(aCr.x*.5)*aCr.y;}
      if(lg>9.5){transformed.y-=aCr.z*(transformed.y-.034)*.85;}}`,
  });
  const MAX = 80;
  const mk = (g, name) => {
    const a = new Float32Array(MAX * 3),
      ia = new THREE.InstancedBufferAttribute(a, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aCr', ia);
    const m = new THREE.InstancedMesh(g, mat, MAX);
    m.count = 0;
    m.frustumCulled = true;
    m.castShadow = true;
    m.receiveShadow = true;
    m.name = name;
    scene.add(m);
    return { m, a, ia };
  };
  const HI = mk(crabGeo(true), 'crabHi'),
    LO = mk(crabGeo(false), 'crabLo');
  const holeMat = new THREE.MeshStandardMaterial({ map: holeTex(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4 });
  const holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.22, 0.22).rotateX(-Math.PI / 2), holeMat, MAX);
  holes.count = 0;
  holes.frustumCulled = true;
  holes.receiveShadow = true;
  holes.name = 'crabHoles';
  scene.add(holes);

  const cells = new Map();
  let cap = MAX;
  function cell(ci, cj) {
    const key = ci + ',' + cj;
    let L = cells.get(key);
    if (L) return L;
    const r = mulberry32((ci * 48271) ^ (cj * 69621) ^ 0x5eed),
      out = [];
    for (let k = 0; k < 18 && out.length < 3; k++) {
      const x = (ci + r()) * C,
        z = (cj + r()) * C;
      const h = sandy(x, z);
      if (h == null || r() < 0.35) continue;
      out.push({
        hx: x,
        hz: z,
        hy: h,
        x,
        z,
        y: h,
        yaw: r() * 6.283,
        st: 'idle',
        t: r() * 2,
        D: 0.5 + r() * 2,
        tx: x,
        tz: z,
        sp: 0,
        ph: r() * 6,
        sink: 0,
        s: 1 + r() * 0.6,
      });
    }
    cells.set(key, out);
    return out;
  }
  const live = [];
  let gc = 0;

  function think(c, cam, run, dt) {
    const dp = Math.hypot(cam.x - c.x, cam.z - c.z),
      dy = cam.y - c.y,
      scare = dy < 6 && dp < (run ? 8 : 5.5);
    c.t += dt;
    switch (c.st) {
      case 'idle':
      case 'walk':
        if (scare) {
          c.st = 'flee';
          c.tx = c.hx;
          c.tz = c.hz;
          c.sp = 2.6 + Math.random();
          events.push({ k: 'crab', x: c.x, y: c.y, z: c.z });
          break;
        }
        if (c.t > c.D) {
          c.t = 0;
          if (c.st == 'idle') {
            // chạy ngang tới điểm mới quanh lỗ (trên cát)
            for (let k = 0; k < 6; k++) {
              const a = Math.random() * 6.283,
                r = Math.random() * 3.5,
                x = c.hx + Math.cos(a) * r,
                z = c.hz + Math.sin(a) * r;
              if (sandy(x, z) != null) {
                c.tx = x;
                c.tz = z;
                break;
              }
            }
            c.st = 'walk';
            c.sp = 0.35 + Math.random() * 0.8;
            c.D = 4;
          } else {
            c.st = 'idle';
            c.D = 0.6 + Math.random() * 3;
          }
        }
        break;
      case 'flee':
        if (Math.hypot(c.x - c.hx, c.z - c.hz) < 0.05) {
          c.st = 'sink';
          c.t = 0;
        }
        break;
      case 'sink':
        c.sink = Math.min(1, c.t / 0.35);
        if (c.sink >= 1) {
          c.st = 'hidden';
          c.t = 0;
          c.D = 4 + Math.random() * 8;
        }
        break;
      case 'hidden':
        if (scare) c.t = 0;
        if (c.t > c.D) {
          c.st = 'peek';
          c.t = 0;
        }
        break;
      case 'peek': // thò mắt lên quan sát rồi mới bò ra
        c.sink = 1 - 0.35 * ss(0, 1, c.t);
        if (scare) {
          c.st = 'sink';
          c.t = 0.35 * (1 - c.sink);
        } else if (c.t > 2.2) {
          c.sink = Math.max(0, 1 - (c.t - 2.2) / 0.6) * 0.65;
          if (c.t > 2.8) {
            c.sink = 0;
            c.st = 'idle';
            c.t = 0;
            c.D = 1 + Math.random() * 2;
          }
        }
        break;
    }
    // di chuyển ngang: trục x của cua hướng về đích
    if (c.st == 'walk' || c.st == 'flee') {
      const dx = c.tx - c.x,
        dz = c.tz - c.z,
        d = Math.hypot(dx, dz);
      if (d < 0.05) {
        if (c.st == 'walk') {
          c.st = 'idle';
          c.t = 0;
          c.D = 0.6 + Math.random() * 2.5;
        }
        c.x = c.tx;
        c.z = c.tz;
      } else {
        const st = Math.min(d, c.sp * dt);
        c.x += (dx / d) * st;
        c.z += (dz / d) * st;
        // hướng: trục +x hoặc -x của cua trùng hướng chạy (giữ bên gần hướng đang có)
        let want = Math.atan2(-dz, dx);
        let diff = ((want - c.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        if (Math.abs(diff) > Math.PI / 2) diff = diff > 0 ? diff - Math.PI : diff + Math.PI;
        c.yaw += diff * Math.min(1, dt * 8);
        c.ph += st * 95 * (1 / c.s);
      }
      c.y = meshH(c.x, c.z);
    }
  }

  function update(dt, cam, run, level) {
    cap = level == 'low' ? 40 : MAX;
    // chỉ khi máy quay gần mặt đất
    const gy = meshH(cam.x, cam.z);
    if (cam.y - gy > 30) {
      HI.m.visible = LO.m.visible = holes.visible = false;
      return;
    }
    live.length = 0;
    eachCell(cam.x, cam.z, 42, C, (i, j) => {
      for (const c of cell(i, j)) if (live.length < cap) live.push(c);
    });
    if (++gc % 120 == 0)
      for (const k of cells.keys()) {
        const [i, j] = k.split(',').map(Number);
        if (Math.hypot((i + 0.5) * C - cam.x, (j + 0.5) * C - cam.z) > 90) cells.delete(k);
      }
    let nh = 0,
      nl = 0,
      no = 0;
    const _m = new THREE.Matrix4();
    for (const c of live) {
      const dist = Math.hypot(cam.x - c.x, cam.y - c.y, cam.z - c.z);
      if (dist < 30 && dt > 0) think(c, cam, run, dt);
      _m.makeScale(c.s, 1, c.s).setPosition(c.hx, c.hy + 0.004, c.hz);
      holes.setMatrixAt(no++, _m);
      if (c.st == 'hidden') continue;
      const L = dist < 9 ? HI : dist < 42 ? LO : null;
      if (!L) continue;
      const i = L == HI ? nh++ : nl++;
      setInst(L.m, i, c.x, c.y - c.sink * 0.075 * c.s, c.z, c.yaw, 0, 0, c.s);
      L.a[i * 3] = c.ph;
      L.a[i * 3 + 1] = c.st == 'walk' || c.st == 'flee' ? 1 : 0;
      L.a[i * 3 + 2] = c.st == 'peek' ? 0 : c.sink;
    }
    holes.count = no;
    holes.visible = no > 0;
    holes.instanceMatrix.needsUpdate = true;
    if (no) holes.computeBoundingSphere();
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
  return { update, live };
}
