/* Chế độ góc nhìn thứ nhất: khóa chuột để nhìn, WASD/mũi tên đi, Shift chạy, Space nhảy.
 * Đi trên mặt đất (hAt) + bậc đá + sàn chòi; va chạm hình tròn (thân cây, hải đăng, cột, đèn đá)
 * và đoạn thẳng (lan can chòi); không lội ra biển quá sâu. Mọi chuyển động tính theo thời gian thực. */
import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { HUT } from './hut.js';
import { LIGHTHOUSE, SUMMIT, routeOf, DIRT } from './route.js';
import { PLAT, hAt } from './terrain.js';

const EYE = 1.7,
  BODY = 0.3, // bán kính người
  WALK = 3.2,
  RUN = 7.5,
  JUMP = 4.6,
  G = 14,
  SEA = -0.45, // cho lội nước nông tới mức này
  CELL = 4;

export function createWalker({ cam, dom, paths, onStep }) {
  const plc = new PointerLockControls(cam, dom);
  plc.pointerSpeed = 0.8;
  const keys = new Set();
  let active = false,
    feet = 0,
    vy = 0,
    grounded = true,
    bob = 0,
    stepPh = 0;

  /* ---- va chạm ---- */
  let circles = [],
    grid = new Map();
  const segs = [];
  const addC = (x, z, r) => circles.push({ x, z, r });
  function rebuildGrid() {
    grid = new Map();
    for (const c of circles) {
      const i0 = Math.floor((c.x - c.r) / CELL),
        i1 = Math.floor((c.x + c.r) / CELL),
        j0 = Math.floor((c.z - c.r) / CELL),
        j1 = Math.floor((c.z + c.r) / CELL);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const k = i + ',' + j;
          (grid.get(k) || grid.set(k, []).get(k)).push(c);
        }
    }
  }
  let staticC = [];
  {
    addC(LIGHTHOUSE.x, LIGHTHOUSE.z, 2.05);
    for (const l of paths.lanterns) addC(l.x, l.z, 0.3);
    for (const p of paths.posts) addC(p.x, p.z, 0.09);
    const { S } = HUT,
      e = S - 0.12;
    // cột chòi
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [1, 0]]) addC(SUMMIT.x + a * e, SUMMIT.z + b * e, 0.13);
    // lan can 3 phía + 2 đoạn bên cửa (-X), giống hut.js
    const X = SUMMIT.x,
      Z = SUMMIT.z;
    for (const [x0, z0, x1, z1] of [
      [-e, -e, e, -e],
      [e, -e, e, e],
      [e, e, -e, e],
      [-e, -e, -e, -0.75],
      [-e, 0.75, -e, e],
    ])
      segs.push({ ax: X + x0, az: Z + z0, bx: X + x1, bz: Z + z1, r: 0.06 });
    staticC = circles.slice();
  }
  /** Cập nhật thân cây theo mức chất lượng đang hiện */
  function setTrees(list) {
    circles = staticC.concat(list);
    rebuildGrid();
  }

  /* bậc đá: hình chữ nhật quay theo yaw, mặt trên ở s.y */
  const stepGrid = new Map();
  for (const s of paths.steps) {
    const k = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL);
    (stepGrid.get(k) || stepGrid.set(k, []).get(k)).push(s);
  }
  /** Độ cao chỗ đặt chân tại (x,z) */
  function groundAt(x, z) {
    let g = hAt(x, z);
    const ci = Math.floor(x / CELL),
      cj = Math.floor(z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) {
        const a = stepGrid.get(i + ',' + j);
        if (a)
          for (const s of a) {
            const dx = x - s.x,
              dz = z - s.z,
              sn = Math.sin(s.yaw),
              cs = Math.cos(s.yaw);
            const along = dx * sn + dz * cs,
              across = dx * cs - dz * sn;
            if (Math.abs(along) < s.depth / 2 && Math.abs(across) < s.w / 2 && s.y > g) g = s.y;
          }
      }
    // sàn chòi + bậc lên ở cửa (-X)
    const hx = x - SUMMIT.x,
      hz = z - SUMMIT.z,
      { S, FL } = HUT;
    if (Math.abs(hx) < S && Math.abs(hz) < S) g = Math.max(g, PLAT + FL + 0.035);
    else if (hx < -S && hx > -S - 1.1 && Math.abs(hz) < 0.65) {
      const i = Math.min(2, Math.floor((-S - hx) / 0.32));
      g = Math.max(g, PLAT + FL - (i + 1) * (FL / 3.4) + 0.03);
    }
    return g;
  }

  function collide(p) {
    for (let it = 0; it < 2; it++) {
      const a = grid.get(Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL));
      if (a)
        for (const c of a) {
          const dx = p.x - c.x,
            dz = p.z - c.z,
            d = Math.hypot(dx, dz),
            m = c.r + BODY;
          if (d < m && d > 1e-4) {
            p.x = c.x + (dx / d) * m;
            p.z = c.z + (dz / d) * m;
          }
        }
      for (const s of segs) {
        const vx = s.bx - s.ax,
          vz = s.bz - s.az,
          t = Math.max(0, Math.min(1, ((p.x - s.ax) * vx + (p.z - s.az) * vz) / (vx * vx + vz * vz))),
          qx = s.ax + vx * t,
          qz = s.az + vz * t,
          dx = p.x - qx,
          dz = p.z - qz,
          d = Math.hypot(dx, dz),
          m = s.r + BODY;
        // lan can cao ~1m: nhảy qua được khi đang ở trên cao
        if (d < m && d > 1e-4 && feet < PLAT + HUT.FL + 0.9) {
          p.x = qx + (dx / d) * m;
          p.z = qz + (dz / d) * m;
        }
      }
    }
  }

  /* ---- vào / ra ---- */
  let saved = null;
  const fwd = new THREE.Vector3(),
    right = new THREE.Vector3(),
    mv = new THREE.Vector3();
  function enter(sunDir, pose) {
    saved = pose;
    active = true;
    // điểm xuất phát: trên đường mòn gần bãi biển, nhìn về hướng mặt trời
    const r = routeOf(DIRT),
      p = r.pts.find((q) => q.s >= 8) || r.pts[0];
    feet = groundAt(p.x, p.z);
    vy = 0;
    grounded = true;
    cam.position.set(p.x, feet + EYE, p.z);
    const d = new THREE.Vector3(sunDir.x, 0, sunDir.z);
    if (d.lengthSq() < 1e-6) d.set(-1, 0, 0);
    d.normalize();
    cam.lookAt(p.x + d.x * 50, feet + EYE + Math.max(0, sunDir.y) * 50 * 0.3, p.z + d.z * 50);
    cam.near = 0.1;
    cam.updateProjectionMatrix();
  }
  function exit() {
    active = false;
    keys.clear();
    if (plc.isLocked) plc.unlock();
    cam.near = 0.5;
    cam.updateProjectionMatrix();
    return saved;
  }

  /* ---- bàn phím ---- */
  const typing = (e) => e.target.closest && e.target.closest('input,select,textarea,[contenteditable]');
  addEventListener('keydown', (e) => {
    if (!active || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
      keys.add(e.code);
      // không cuộn trang / không bấm nút đang focus
      if (e.code == 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    }
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  /** Khóa chuột (trình duyệt có thể từ chối nếu vừa nhấn Esc — bỏ qua, bấm lại là được) */
  function lock() {
    if (!active || plc.isLocked) return;
    try {
      const r = dom.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch (e) {}
  }
  dom.addEventListener('click', lock);

  /* ---- mỗi khung hình (dt: giây) ---- */
  function update(dt) {
    if (!active) return;
    const k = (c) => keys.has(c);
    const f = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0),
      s = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    const run = k('ShiftLeft') || k('ShiftRight');
    cam.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    right.crossVectors(fwd, cam.up).normalize();
    mv.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, s);
    const moving = mv.lengthSq() > 0;
    if (moving) mv.normalize().multiplyScalar((run ? RUN : WALK) * dt);
    const p = { x: cam.position.x + mv.x, z: cam.position.z + mv.z };
    collide(p);
    // không đi ra biển quá mức nước nông; không leo vách quá dốc (> ~1.2m mỗi bước nhỏ)
    const g = groundAt(p.x, p.z);
    const steep = g - feet > Math.max(0.6, 8 * dt) && grounded;
    if (g > SEA && !steep) {
      cam.position.x = p.x;
      cam.position.z = p.z;
    }
    const gHere = groundAt(cam.position.x, cam.position.z);
    // nhảy + trọng lực; bám đất mượt khi lên/xuống dốc, bậc
    if (grounded && k('Space')) {
      vy = JUMP;
      grounded = false;
    }
    if (!grounded) {
      vy -= G * dt;
      feet += vy * dt;
      if (feet <= gHere) {
        feet = gHere;
        vy = 0;
        grounded = true;
      }
    } else {
      // lên: nội suy mượt (bậc, dốc); xuống: rơi nhanh nhưng không giật
      const a = 1 - Math.exp(-dt * (gHere > feet ? 14 : 20));
      feet += (gHere - feet) * a;
      if (gHere < feet - 0.8) grounded = false; // rơi khỏi mép
    }
    // nhún đầu nhẹ khi đi
    const sp = moving && grounded ? (run ? RUN : WALK) : 0;
    bob += ((sp ? 1 : 0) - bob) * (1 - Math.exp(-dt * 8));
    if (sp) {
      const prev = stepPh;
      stepPh += dt * sp * 0.62;
      if (Math.floor(prev / Math.PI) != Math.floor(stepPh / Math.PI) && onStep) onStep(run, gHere < 0.6 ? 'sand' : 'ground');
    }
    cam.position.y = Math.max(feet, SEA) + EYE + Math.sin(stepPh * 2) * 0.035 * bob;
  }

  return {
    enter,
    exit,
    update,
    setTrees,
    groundAt,
    get active() {
      return active;
    },
    get locked() {
      return plc.isLocked;
    },
    lock,
    controls: plc,
  };
}
