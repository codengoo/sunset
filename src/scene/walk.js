/* Chế độ góc nhìn thứ nhất: khóa chuột để nhìn, WASD/mũi tên đi, Shift chạy, Space nhảy.
 * Đi trên mặt đất (hAt) + bậc đá + sàn chòi; va chạm hình tròn (thân cây, hải đăng, cột, đèn đá)
 * và đoạn thẳng (lan can chòi); không lội ra biển quá sâu. Mọi chuyển động tính theo thời gian thực. */
import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { HUT } from './hut.js';
import { STONE, STREAM, SUMMIT, routeOf, DIRT, pathDist, pathType } from './route.js';
import { PLAT, hAt } from './terrain.js';
import { SEA as SEA_LV } from './sealevel.js';

const EYE = 1.7,
  BODY = 0.3, // bán kính người
  WALK = 3.2,
  RUN = 7.5,
  JUMP = 4.6,
  G = 14,
  SEA = -0.45, // cho lội nước nông tới mức này (dưới mực triều hiện tại)
  CELL = 4;

export function createWalker({ cam, dom, paths, onStep, onLand }) {
  const plc = new PointerLockControls(cam, dom);
  plc.pointerSpeed = 0.8;
  const keys = new Set();
  let active = false,
    feet = 0,
    vy = 0,
    grounded = true,
    bob = 0,
    stepPh = 0,
    speedK = 1, // hệ số tốc độ 0.5..3
    bobK = 1, // độ nhún đầu 0 (tắt)..2
    surf = 'grass',
    dipP = 0,
    dipV = 0,
    sup = 0; // độ cao mặt đỡ thật dưới chân khi đang đứng (feet chỉ là giá trị làm mượt cho máy quay)
  /** độ cao chân dùng để chọn tầng (bậc xoắn, hầm dưới núi, sàn cầu): đứng -> mặt đỡ thật, đang bay -> chân */
  let ffo = null; // độ cao chân đặt tạm khi truy vấn cho vật khác (xe)
  const qf = () => (ffo != null ? ffo : grounded ? sup : feet);
  let swim = null; // bơi / lặn (dive.js): ra nước sâu trong vùng lặn thì giao máy quay cho bộ bơi
  const off = new THREE.Vector3(), // độ lệch nhún đầu đã cộng vào máy quay (trừ ra trước mỗi khung)
    eul = new THREE.Euler(0, 0, 0, 'YXZ');

  /* ---- va chạm ---- */
  let circles = [],
    grid = new Map();
  const segs = [];
  const addC = (x, z, r) => circles.push({ x, z, r });
  function rebuildGrid() {
    grid = new Map();
    for (const c of circles) {
      // cao độ chân vật cản (mặc định = mặt đất tại tâm): dưới hầm sâu hơn 2.5m thì không bị chặn bởi đá / cây trên mặt đất
      if (c.y == null) c.y = hAt(c.x, c.z);
      // chèn vào mọi ô mà vùng va chạm (bán kính + thân người) chạm tới
      const m = c.r + BODY + 0.05,
        i0 = Math.floor((c.x - m) / CELL),
        i1 = Math.floor((c.x + m) / CELL),
        j0 = Math.floor((c.z - m) / CELL),
        j1 = Math.floor((c.z + m) / CELL);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const k = i + ',' + j;
          (grid.get(k) || grid.set(k, []).get(k)).push(c);
        }
    }
  }
  let staticC = [],
    propC = [],
    treeC = [];
  const decks = [];
  {
    // hải đăng: va chạm thân tháp (vòng tường + cửa) thêm qua addStatic từ lighthouse.js
    for (const l of paths.lanterns) addC(l.x, l.z, 0.3);
    for (const p of paths.posts) addC(p.x, p.z, 0.09);
    const { S } = HUT,
      e = S - 0.12;
    // cột chòi
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
      [0, -1],
      [0, 1],
      [1, 0],
    ])
      addC(SUMMIT.x + a * e, SUMMIT.z + b * e, 0.13);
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
  let nHutSegs = segs.length;
  /** Cập nhật thân cây theo mức chất lượng đang hiện */
  function setTrees(list) {
    treeC = list;
    circles = staticC.concat(propC, treeC);
    rebuildGrid();
  }
  /* vùng đặc biệt (đường hầm: sàn + trần riêng khi ở dưới mặt núi), va chạm tĩnh thêm (vách hầm, cầu dài) */
  const zones = [];
  /* circle: { x, z, r, y (chân), top? (chân ≥ top thì không chặn — vd. cột ga ngầm nằm dưới mặt đường) } */
  function addStatic({ segs: s = [], zones: z = [], circles: c = [] }) {
    segs.splice(nHutSegs, 0, ...s);
    nHutSegs += s.length;
    zones.push(...z);
    staticC.push(...c);
    setTrees(treeC);
  }
  /** Va chạm của vật dựng thêm (model CC0, cầu gỗ, đá...): hình tròn, đoạn thẳng (có độ cao), mặt sàn đi được */
  function setProps({ circles: c = [], segs: s = [], decks: d = [] }) {
    propC = c;
    segs.length = nHutSegs;
    segs.push(...s);
    decks.length = 0;
    decks.push(...d);
    setTrees(treeC);
  }

  /* bậc đá: hình chữ nhật quay theo yaw, mặt trên ở s.y */
  const stepGrid = new Map();
  for (const s of paths.steps) {
    const k = Math.floor(s.x / CELL) + ',' + Math.floor(s.z / CELL);
    (stepGrid.get(k) || stepGrid.set(k, []).get(k)).push(s);
  }
  /** Độ cao chỗ đặt chân tại (x,z); ff: độ cao chân dùng để chọn tầng (mặc định: người đi) */
  function groundAt(x, z, ff) {
    ffo = ff == null ? null : ff;
    const g = groundAt0(x, z);
    ffo = null;
    return g;
  }
  function groundAt0(x, z) {
    let g = hAt(x, z),
      sf = null,
      dry = false;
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
            if (Math.abs(along) < s.depth / 2 && Math.abs(across) < s.w / 2 && s.y > g) {
              g = s.y;
              sf = 'stone';
            }
          }
      }
    // sàn gỗ (cầu ra biển, cầu dài sang đảo: hình chữ nhật quay, mặt sàn có thể dốc theo chiều dài)
    for (const d of decks) {
      let y;
      if (d.rot == null) {
        if (!(x > d.x0 && x < d.x1 && z > d.z0 && z < d.z1)) continue;
        y = d.y;
      } else {
        const dx = x - d.x,
          dz = z - d.z,
          a = dx * d.c + dz * d.s,
          b = -dx * d.s + dz * d.c;
        if (Math.abs(a) > d.hl || Math.abs(b) > d.hw) continue;
        y = d.yf ? d.yf(a) : d.y;
      }
      if (y > g - 0.4 || (d.over && qf() > y - 0.6)) {
        g = y;
        sf = d.surf;
      }
    }
    // đường hầm: sàn hầm khi đang ở dưới mặt núi
    for (const zn of zones) {
      const f = zn.floor(x, z, qf());
      if (f != null) {
        g = f;
        sf = 'stone';
        dry = !!zn.dry; // sàn khô dưới mực nước biển (hầm dưới đáy biển)
      }
    }
    // sàn chòi + bậc lên ở cửa (-X)
    const hx = x - SUMMIT.x,
      hz = z - SUMMIT.z,
      { S, FL } = HUT;
    if (Math.abs(hx) < S && Math.abs(hz) < S) {
      g = Math.max(g, PLAT + FL + 0.035);
      sf = 'wood';
    } else if (hx < -S && hx > -S - 1.1 && Math.abs(hz) < 0.65) {
      const i = Math.min(2, Math.floor((-S - hx) / 0.32));
      g = Math.max(g, PLAT + FL - (i + 1) * (FL / 3.4) + 0.03);
      sf = 'wood';
    }
    // vùng tự chọn mặt bước (hồ: nước / sỏi / ván bến)
    for (const zn of zones)
      if (zn.surf) {
        const s = zn.surf(x, z, g);
        if (s) sf = s;
      }
    if (!sf) {
      const t = pathType(x, z);
      sf = t == DIRT ? 'dirt' : t == STONE ? 'stone' : (t == STREAM && pathDist(x, z) < 0.8) || g < SEA_LV.value + 0.15 ? 'water' : g < 2.7 ? 'sand' : 'grass';
    }
    groundAt.surf = sf;
    groundAt.dry = dry;
    return g;
  }

  /** vị trí nằm trong khối đặc (bề dày tường tháp...) theo các vùng đặc biệt */
  const blocked = (x, z) => zones.some((zn) => zn.block && zn.block(x, z, qf()));
  function collide(p) {
    for (let it = 0; it < 2; it++) {
      const a = grid.get(Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL));
      if (a)
        for (const c of a) {
          const dx = p.x - c.x,
            dz = p.z - c.z,
            d = Math.hypot(dx, dz),
            m = c.r + BODY;
          if (d < m && d > 1e-4 && qf() > c.y - 2.5 && (c.top == null || qf() < c.top)) {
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
        const ff = qf();
        if (d < m && d > 1e-4 && ff < (s.top != null ? s.top : PLAT + HUT.FL + 0.9) && (s.bot == null || ff > s.bot)) {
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
    grounded = false;
    feet = 1e9;
    feet = sup = groundAt(p.x, p.z);
    vy = 0;
    grounded = true;
    off.set(0, 0, 0);
    dipP = dipV = bob = 0;
    safe.length = 0;
    stuckT = airT = 0;
    cam.position.set(p.x, feet + EYE, p.z);
    const d = new THREE.Vector3(sunDir.x, 0, sunDir.z);
    if (d.lengthSq() < 1e-6) d.set(-1, 0, 0);
    d.normalize();
    cam.lookAt(p.x + d.x * 50, feet + EYE + Math.max(0, sunDir.y) * 50 * 0.3, p.z + d.z * 50);
    cam.near = 0.1;
    cam.updateProjectionMatrix();
  }
  function exit() {
    if (swim && swim.active) swim.stop();
    active = false;
    cam.position.sub(off);
    off.set(0, 0, 0);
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

  /* ---- an toàn: nhớ các điểm đứng hợp lệ; kẹt trong hố / khối đặc > 2s hoặc rơi quá lâu -> về điểm an toàn gần nhất ---- */
  const safe = [];
  let stuckT = 0,
    airT = 0,
    safeT = 0,
    pitT = 0,
    inPit = false;
  function pit(x, z) {
    // bị vây: mọi hướng quanh đều cao hơn > 0.6m hoặc là khối đặc
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2,
        px = x + Math.cos(a) * 0.7,
        pz = z + Math.sin(a) * 0.7;
      if (!blocked(px, pz) && groundAt(px, pz) - sup <= 0.6) return false;
    }
    return true;
  }
  function rescue() {
    while (safe.length) {
      const s = safe.pop();
      if (Math.hypot(s.x - cam.position.x, s.z - cam.position.z) < 0.3 && safe.length) continue;
      grounded = false;
      feet = s.f + 0.3;
      sup = feet = groundAt(s.x, s.z);
      grounded = true;
      vy = 0;
      cam.position.set(s.x, feet + EYE, s.z);
      stuckT = airT = 0;
      walker.rescues = (walker.rescues || 0) + 1;
      return true;
    }
    return false;
  }
  function safety(dt, moving) {
    const x = cam.position.x,
      z = cam.position.z;
    pitT += dt;
    if (pitT > 0.25) {
      pitT = 0;
      inPit = grounded && pit(x, z);
    }
    const bad = blocked(x, z) || inPit;
    airT = grounded ? 0 : airT + dt;
    stuckT = bad ? stuckT + dt : 0;
    if (grounded && !bad) {
      safeT += dt;
      if (safeT > 0.4) {
        safeT = 0;
        const l = safe[safe.length - 1];
        if (!l || Math.hypot(l.x - x, l.z - z) > 0.8 || Math.abs(l.f - sup) > 0.5) {
          safe.push({ x, z, f: sup });
          if (safe.length > 24) safe.shift();
        }
      }
    }
    if (stuckT > 2 || airT > 3.5) rescue();
  }

  /* ---- mỗi khung hình (dt: giây) ---- */
  function update(dt) {
    if (!active) return;
    // bỏ phần nhún đầu của khung trước để vị trí/hướng gốc không bị trôi
    cam.position.sub(off);
    off.set(0, 0, 0);
    if (swim && swim.active) return; // đang bơi: dive.js điều khiển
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
    if (moving) mv.normalize().multiplyScalar((run ? RUN : WALK) * speedK * dt);
    // chia nhỏ bước (≤ 0.1m): chạy nhanh / FPS thấp cũng không xuyên tường, không trượt qua bậc
    const nSub = Math.max(1, Math.ceil(Math.hypot(mv.x, mv.z) / 0.1));
    for (let k = 0; k < nSub; k++) {
      const p = { x: cam.position.x + mv.x / nSub, z: cam.position.z + mv.z / nSub };
      collide(p);
      if (blocked(p.x, p.z)) continue;
      // không đi ra biển quá mức nước nông; không leo vách cao quá 0.6m mỗi bước nhỏ
      const g = groundAt(p.x, p.z),
        wet = !groundAt.dry && g <= SEA_LV.value + SEA;
      if (wet && swim && swim.tryEnter(p.x, p.z)) {
        eul.setFromQuaternion(cam.quaternion);
        eul.z = 0;
        cam.quaternion.setFromEuler(eul);
        return;
      }
      if (wet || (grounded && g - sup > 0.6)) continue;
      cam.position.x = p.x;
      cam.position.z = p.z;
      if (grounded) {
        if (g < sup - 0.8) {
          // hụt chân khỏi mép: bắt đầu rơi từ độ cao hiện tại
          grounded = false;
          vy = 0;
          feet = Math.max(feet, sup);
        } else sup = g;
      }
    }
    const gHere = groundAt(cam.position.x, cam.position.z),
      dryHere = groundAt.dry;
    surf = groundAt.surf;
    // nhảy + trọng lực; bám đất mượt khi lên/xuống dốc, bậc
    if (grounded && k('Space')) {
      vy = JUMP;
      grounded = false;
    }
    if (!grounded) {
      vy -= G * dt;
      feet += vy * dt;
      // trần hầm
      for (const zn of zones) {
        const c = zn.ceil(cam.position.x, cam.position.z) - EYE - 0.1;
        if (feet > c && feet - vy * dt <= c + 0.05) {
          feet = c;
          vy = Math.min(vy, 0);
        }
      }
      if (feet <= gHere) {
        // tiếp đất: hụt đầu xuống rồi nảy lại (lò xo giảm chấn), tiếng "bịch"
        const impact = Math.min(1, Math.abs(vy) / 9);
        dipV -= (0.6 + 1.6 * impact) * Math.max(bobK, 0.25);
        if (onLand) onLand(impact, surf);
        feet = sup = gHere;
        vy = 0;
        grounded = true;
      }
    } else {
      sup = gHere;
      // lên: nội suy mượt (bậc, dốc); xuống: rơi nhanh nhưng không giật; không để máy quay trễ quá xa mặt đỡ
      const a = 1 - Math.exp(-dt * (gHere > feet ? 14 : 20));
      feet += (gHere - feet) * a;
      feet = Math.min(Math.max(feet, sup - 0.3), sup + 0.5);
    }
    safety(dt, moving);
    // nhún đầu: lên xuống (thấp nhất lúc chân chạm đất) + lắc ngang + nghiêng nhẹ; chạy mạnh hơn; dừng thì êm dần
    const goingFast = moving && grounded;
    bob += ((goingFast ? (run ? 1.6 : 1) : 0) - bob) * (1 - Math.exp(-dt * (goingFast ? 6 : 4)));
    if (goingFast) {
      const prev = stepPh;
      stepPh += dt * (run ? 8.8 : 6) * Math.sqrt(speedK);
      if (Math.floor(prev / Math.PI) != Math.floor(stepPh / Math.PI) && onStep) onStep(run, surf, speedK);
    } else if (bob < 0.02) stepPh = Math.round(stepPh / Math.PI) * Math.PI; // về tư thế đứng
    // lò xo giảm chấn tích phân bước nhỏ (ổn định cả khi FPS thấp)
    for (let t = dt; t > 0; t -= 1 / 240) {
      const h = Math.min(t, 1 / 240);
      dipV += (-90 * dipP - 19 * dipV) * h;
      dipP += dipV * h;
    }
    dipP = Math.max(-0.45, Math.min(0.2, dipP));
    const A = bobK * bob,
      sy = -0.04 * A * Math.cos(2 * stepPh),
      sx = Math.sin(stepPh) * 0.03 * A;
    cam.position.y = (dryHere ? feet : Math.max(feet, SEA)) + EYE;
    off.copy(right).multiplyScalar(sx);
    off.y = sy + dipP;
    cam.position.add(off);
    eul.setFromQuaternion(cam.quaternion);
    eul.z = Math.sin(stepPh) * 0.009 * A;
    cam.quaternion.setFromEuler(eul);
  }

  /** Va chạm hình tròn bán kính r (vd. thân xe) ở độ cao chân ff: đẩy p ra khỏi thân cây / cột / tường; trả về true nếu bị đẩy */
  let stamp = 0;
  function collideR(p, r, ff) {
    let hit = false;
    stamp++;
    const ci = Math.floor(p.x / CELL),
      cj = Math.floor(p.z / CELL);
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++) {
        const a = grid.get(i + ',' + j);
        if (a)
          for (const c of a) {
            if (c._st == stamp || c.car) continue;
            c._st = stamp;
            const dx = p.x - c.x,
              dz = p.z - c.z,
              d = Math.hypot(dx, dz),
              m = c.r + r;
            if (d < m && d > 1e-4 && ff > c.y - 2.5 && (c.top == null || ff < c.top)) {
              p.x = c.x + (dx / d) * m;
              p.z = c.z + (dz / d) * m;
              hit = true;
            }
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
        m = s.r + r;
      if (d < m && d > 1e-4 && ff < (s.top != null ? s.top : PLAT + HUT.FL + 0.9) && (s.bot == null || ff > s.bot - 1)) {
        p.x = qx + (dx / d) * m;
        p.z = qz + (dz / d) * m;
        hit = true;
      }
    }
    return hit;
  }

  /** (kiểm thử) các vật cản (hình tròn / đoạn) chặn hình tròn bán kính r ở độ cao chân ff tại (x, z) — không đẩy */
  function hitsAt(x, z, r, ff) {
    const out = [],
      ci = Math.floor(x / CELL),
      cj = Math.floor(z / CELL),
      seen = new Set();
    for (let i = ci - 1; i <= ci + 1; i++)
      for (let j = cj - 1; j <= cj + 1; j++)
        for (const c of grid.get(i + ',' + j) || []) {
          if (seen.has(c) || c.car) continue;
          seen.add(c);
          if (Math.hypot(x - c.x, z - c.z) < c.r + r && ff > c.y - 2.5 && (c.top == null || ff < c.top)) out.push(c);
        }
    for (const s of segs) {
      const vx = s.bx - s.ax,
        vz = s.bz - s.az,
        t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / (vx * vx + vz * vz)));
      if (Math.hypot(x - s.ax - vx * t, z - s.az - vz * t) < s.r + r && ff < (s.top != null ? s.top : PLAT + HUT.FL + 0.9) && (s.bot == null || ff > s.bot - 1)) out.push(s);
    }
    return out;
  }

  const walker = {
    collideR,
    hitsAt,
    /** vùng đặc biệt (hầm, tháp, kho, ga) — xe không được vào */
    get zones() {
      return zones;
    },
    setSpeed: (k) => (speedK = Math.max(0.5, Math.min(3, k))),
    get speed() {
      return speedK;
    },
    setBob: (k) => (bobK = Math.max(0, Math.min(2, k))),
    enter,
    exit,
    update,
    setTrees,
    setProps,
    addStatic,
    /** bộ bơi: { tryEnter(x,z) -> bool, stop(), active } */
    setSwim: (s) => (swim = s),
    /** (kiểm thử) dịch chuyển tới (x,z); y: độ cao chân gần đúng (để chọn tầng: trong hầm / trên mặt núi) */
    teleport(x, z, y = 1e9) {
      grounded = false;
      feet = y;
      feet = sup = groundAt(x, z);
      safe.length = 0;
      stuckT = airT = 0;
      vy = 0;
      grounded = true;
      off.set(0, 0, 0);
      cam.position.set(x, feet + EYE, z);
    },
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
  return walker;
}
