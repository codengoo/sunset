/* Góc nhìn quỹ đạo di chuyển được khắp cụm đảo:
 * - pan: kéo chuột phải / Shift + kéo trái (OrbitControls), WASD / mũi tên, kéo hai ngón trên cảm ứng;
 *   tâm nhìn trượt trên mặt phẳng ngang, bám độ cao địa hình (không chui xuống đất), giới hạn trong khung bao các đảo + lề;
 * - zoom xa tới ~5 km (thấy cả cụm đảo), máy quay giữ dưới tầng mây;
 * - bay mượt tới một đảo (bản đồ lớn, phím 1–5, 0 = toàn cảnh), tới nơi thì xoay quanh đảo đó;
 * - khoảng cách xa không vỡ ảnh: mặt phẳng gần (near) theo khoảng cách, sương mù (đã nhân hệ số thời tiết) loãng dần khi lùi xa,
 *   khung bóng đổ fit theo tâm nhìn mới, điểm LOD (cây / cỏ / ô địa hình) đặt giữa máy quay và tâm nhìn. */
import * as THREE from 'three';
import { IC, ISLETS, hAt, isletH } from './terrain.js';
import { ISLE_NAMES } from './islenames.js';

/** Các đảo (thứ tự phím 1–5): tâm, bán kính (m), khoảng cách xoay quanh khi bay tới */
export const ORBIT_ISLES = [
  { id: 'main', x: IC.x, z: IC.y, r: 200 },
  ...['sw', 'ne', 'mtn', 'west'].map((id) => {
    const I = ISLETS.find((q) => q.id == id);
    return { id, x: I.x, z: I.z, r: I.r };
  }),
].map((o) => ({ ...o, name: ISLE_NAMES[o.id] || o.id, dist: Math.max(170, Math.min(1250, o.r * 2.3)) }));

/** Độ cao mặt đất mọi đảo (đảo chính + đảo nối cầu + Núi Mây trong hAt; Hòn Tây tính riêng) */
const FAR_ISLETS = ISLETS.filter((I) => !I.walk && I.id != 'mtn');
export function groundH(x, z) {
  let h = hAt(x, z);
  for (const I of FAR_ISLETS) if (Math.abs(x - I.x) < I.r * 1.2 && Math.abs(z - I.z) < I.r * 1.2) h = Math.max(h, isletH(I, x, z));
  return h;
}

/** Khung bao cụm đảo + lề (giới hạn vùng pan) */
const PAD = 700;
const BOX = (() => {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const I of ORBIT_ISLES) {
    const r = I.r * 1.2;
    x0 = Math.min(x0, I.x - r);
    x1 = Math.max(x1, I.x + r);
    z0 = Math.min(z0, I.z - r);
    z1 = Math.max(z1, I.z + r);
  }
  return { x0: x0 - PAD, x1: x1 + PAD, z0: z0 - PAD, z1: z1 + PAD, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
})();
export const ORBIT_BOX = BOX;

const MAX_D = 5200, // zoom xa tối đa (m)
  CAM_TOP = 1900; // máy quay luôn dưới tầng mây (mây ở 2300 m)
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createOrbitPan({ cam, ctl, dom, scene }) {
  ctl.enablePan = true;
  ctl.screenSpacePanning = false; // kéo = trượt trên mặt phẳng ngang (mặt biển)
  ctl.panSpeed = 1;
  ctl.maxDistance = MAX_D;
  ctl.zoomSpeed = 1.15;
  ctl.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  ctl.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  dom.addEventListener('contextmenu', (e) => e.preventDefault());

  const keys = new Set();
  let enabled = true, // false khi đang đi bộ
    fly = null,
    auto = false,
    sync = true, // khung đầu / vừa đổi chế độ: chưa có tâm nhìn trước để so

    onUser = null;
  const focus = new THREE.Vector3().copy(cam.position),
    off = new THREE.Vector3(),
    prevT = new THREE.Vector3(),
    sph = new THREE.Spherical(),
    fwd = new THREE.Vector3(),
    right = new THREE.Vector3();

  // người dùng tự xoay / kéo: hủy chuyến bay đang chạy
  ctl.addEventListener('start', () => {
    fly = null;
    onUser && onUser();
  });

  const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
  let shift = false;
  const blocked = (e) => {
    const t = e.target;
    if (!t || !t.closest) return false;
    // ô nhập, thanh trượt, biểu đồ có phím mũi tên riêng: để nguyên
    return !!t.closest('input,select,textarea,[contenteditable],[role=slider],[role=listbox],[role=menu],.panel,.qpop');
  };
  addEventListener('keydown', (e) => {
    shift = e.shiftKey;
    if (!enabled || e.ctrlKey || e.metaKey || e.altKey || !KEYS.includes(e.code) || blocked(e)) return;
    keys.add(e.code);
    fly = null;
    onUser && onUser();
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    shift = e.shiftKey;
    keys.delete(e.code);
  });
  addEventListener('blur', () => keys.clear());

  /** Bay tới đảo (id) hoặc 'all' (toàn cảnh); pose: {tgt, d, polar, az} tùy chọn */
  function flyTo(id, pose = {}) {
    let tx, tz, d, polar, az;
    if (id == 'all') {
      tx = BOX.cx;
      tz = BOX.cz;
      d = Math.min(MAX_D - 200, Math.max(BOX.w, BOX.d) * 1.05);
      polar = 1.15;
      az = 0.3; // nhìn từ phía nam lên: cả dải đảo đông – tây nằm ngang khung hình
    } else {
      const I = ORBIT_ISLES.find((q) => q.id == id);
      if (!I) return false;
      tx = I.x;
      tz = I.z;
      d = I.dist;
      polar = 1.08;
    }
    off.copy(cam.position).sub(ctl.target);
    sph.setFromVector3(off);
    const azT = pose.az ?? az ?? sph.theta;
    // tâm nhìn: giữa thân đảo (nửa độ cao), lệch nhẹ về phía máy quay để cả đảo nằm giữa phần khung hình còn thấy (trên thanh điều khiển)
    const tgt = pose.tgt ? pose.tgt.clone() : new THREE.Vector3(tx, Math.max(0, groundH(tx, tz)) * 0.45 + 2, tz);
    if (!pose.tgt && id != 'all') {
      const I = ORBIT_ISLES.find((q) => q.id == id);
      tgt.x += Math.sin(azT) * I.r * 0.3;
      tgt.z += Math.cos(azT) * I.r * 0.3;
    }
    const p0 = ctl.target.clone(),
      L = Math.hypot(tgt.x - p0.x, tgt.z - p0.z);
    fly = {
      t: 0,
      dur: Math.min(4.2, 1.3 + L / 1400),
      p0,
      p1: tgt,
      d0: Math.max(4, sph.radius),
      d1: pose.d || d,
      // bay xa: lùi lên cao giữa đường để thấy đường bay
      bump: Math.log(1 + L / Math.max(300, sph.radius)) * 0.55,
      pol0: sph.phi,
      pol1: pose.polar ?? polar,
      az0: sph.theta,
      az1: azT,
    };
    // quay ngắn nhất
    let da = fly.az1 - fly.az0;
    da = ((da + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    fly.az1 = fly.az0 + da;
    return true;
  }

  /** Trước ctl.update(): phím pan, chuyến bay */
  function pre(dt) {
    if (!enabled) return;
    auto = !!fly;
    if (fly) {
      fly.t = Math.min(1, fly.t + dt / fly.dur);
      const e = ease(fly.t),
        lnd = THREE.MathUtils.lerp(Math.log(fly.d0), Math.log(fly.d1), e) + fly.bump * Math.sin(Math.PI * e);
      ctl.target.lerpVectors(fly.p0, fly.p1, e);
      sph.set(Math.exp(lnd), THREE.MathUtils.lerp(fly.pol0, fly.pol1, e), THREE.MathUtils.lerp(fly.az0, fly.az1, e));
      cam.position.setFromSpherical(sph).add(ctl.target);
      if (fly.t >= 1) fly = null;
      return;
    }
    if (!keys.size) return;
    const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
    const f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'),
      s = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    const d = cam.position.distanceTo(ctl.target);
    if (f || s) {
      cam.getWorldDirection(fwd).setY(0);
      if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
      fwd.normalize();
      right.set(-fwd.z, 0, fwd.x);
      // tốc độ theo khoảng cách nhìn: gần đi chậm, xa lướt nhanh
      const v = Math.max(8, d * 0.9) * dt * (shift ? 2.5 : 1);
      off.set(0, 0, 0).addScaledVector(fwd, f * v).addScaledVector(right, s * v);
      ctl.target.add(off);
      cam.position.add(off);
    }
  }

  /** Sau ctl.update(): giới hạn vùng, bám địa hình, trần mây, mặt đất; near/fog; điểm LOD */
  function post(dt, hold = false) {
    if (!enabled) {
      focus.copy(cam.position);
      setFog(1);
      return focus;
    }
    const T = ctl.target,
      P = cam.position;
    // 1) giới hạn tâm nhìn trong khung bao cụm đảo (dời cả máy quay theo)
    const cx = THREE.MathUtils.clamp(T.x, BOX.x0, BOX.x1),
      cz = THREE.MathUtils.clamp(T.z, BOX.z0, BOX.z1);
    if (cx != T.x || cz != T.z) {
      P.x += cx - T.x;
      P.z += cz - T.z;
      T.x = cx;
      T.z = cz;
    }
    // 2) tâm nhìn bám độ cao địa hình khi trượt ngang (đứng yên thì giữ nguyên độ cao người dùng đang nhìn)
    const dT = P.distanceTo(T),
      g = Math.max(0, groundH(T.x, T.z)),
      // nhìn xa: tâm ở lưng chừng thân đảo (khung hình cân); gần: sát mặt đất
      gF = g * THREE.MathUtils.clamp(1 - (dT - 150) / 400, 0.45, 1),
      moved = Math.hypot(T.x - prevT.x, T.z - prevT.z);
    let ty = T.y;
    if (moved > 0.02 && moved < 400 && !auto && !hold && !sync) {
      const a = 1 - Math.pow(0.0025, dt); // ~0.4 s
      ty += (gF + 2 - ty) * a;
    }
    // không để tâm chìm trong đất khi nhìn gần (xa thì tâm trong lòng núi không sao: máy quay vẫn ở ngoài)
    if (dT < 60) ty = Math.max(ty, g + 0.3);
    else if (dT < 350 && ty < g + 0.3) ty += (g + 0.3 - ty) * (1 - Math.pow(0.02, dt));
    if (ty != T.y) {
      P.y += ty - T.y;
      T.y = ty;
    }
    // 3) trần: máy quay dưới tầng mây (giữ khoảng cách, nghiêng thấp hơn)
    off.copy(P).sub(T);
    const d = off.length();
    if (P.y > CAM_TOP && d > 1) {
      const h = CAM_TOP - T.y,
        hz = Math.sqrt(Math.max(1, d * d - h * h)),
        cur = Math.hypot(off.x, off.z) || 1;
      off.x *= hz / cur;
      off.z *= hz / cur;
      off.y = h;
      P.copy(T).add(off);
    }
    // 4) không chui xuống đất / biển
    const gh = Math.max(groundH(P.x, P.z), 0) + 1.2;
    if (P.y < gh) P.y = gh;
    // 5) mặt phẳng gần theo khoảng cách (tránh nhiễu độ sâu khi nhìn từ km xa)
    const near = THREE.MathUtils.clamp(d * 0.004, 0.5, 10);
    if (Math.abs(near - cam.near) > cam.near * 0.08) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    // 6) sương mù (đã nhân hệ số thời tiết) loãng dần khi lùi xa (thấy được cả cụm đảo, gần thì như cũ)
    setFog(THREE.MathUtils.clamp(1150 / Math.max(d, 1), 0.2, 1));
    // 7) điểm LOD: tối đa 220 m từ tâm nhìn về phía máy quay (đảo đang nhìn có đủ cây / ô địa hình mịn)
    const kf = Math.min(1, 220 / Math.max(d, 1));
    focus.copy(T).addScaledVector(off.copy(P).sub(T), kf);
    prevT.copy(T);
    auto = sync = false;
    return focus;
  }

  /* sương mù: nhân hệ số lên mật độ nền (thời tiết / mặc định ghi giá trị tuyệt đối khi đổi: nhận ra và lấy làm nền mới) */
  let fogBase = scene.fog.density,
    fogSet = scene.fog.density;
  function setFog(k) {
    const F = scene.fog;
    if (F.density != fogSet) fogBase = F.density;
    F.density = fogSet = fogBase * k;
  }

  /** Khung bóng đổ fit theo tâm nhìn: gần đảo chính giữ khung cũ (±220 m quanh tâm đảo) */
  const sh = { half: 220, x: IC.x, z: IC.y };
  function fitShadow(sunL, walking) {
    const T = ctl.target,
      P = cam.position;
    let half = 220,
      x,
      z;
    if (walking || !enabled) {
      const far = Math.hypot(P.x - IC.x, P.z - IC.y) > 240;
      x = far ? P.x : IC.x;
      z = far ? P.z : IC.y;
    } else {
      const d = P.distanceTo(T);
      half = THREE.MathUtils.clamp(d * 0.75, 220, 2000);
      // tâm khung: giữa tâm nhìn và máy quay (phần nhìn thấy nằm quanh đó)
      x = T.x + (P.x - T.x) * 0.25;
      z = T.z + (P.z - T.z) * 0.25;
      if (half <= 240 && Math.hypot(x - IC.x, z - IC.y) < 240) {
        x = IC.x;
        z = IC.y;
      }
    }
    // lượng tử hoá: ít cập nhật chiếu, khung bóng không rung
    half = half <= 240 ? 220 : Math.pow(1.12, Math.round(Math.log(half) / Math.log(1.12)));
    const snap = Math.max(16, half / 16);
    x = Math.round(x / snap) * snap;
    z = Math.round(z / snap) * snap;
    if (half == 220 && Math.abs(x - IC.x) < 1 && Math.abs(z - IC.y) < 1) {
      x = IC.x;
      z = IC.y;
    }
    const C = sunL.shadow.camera,
      Tg = sunL.target.position;
    if (half != sh.half) {
      sh.half = half;
      C.left = C.bottom = -half;
      C.right = C.top = half;
      C.far = Math.max(1200, half * 3.2);
      C.updateProjectionMatrix();
    }
    // khoảng cách đèn tới tâm: đủ xa để khung bóng lớn không cắt địa hình
    const dist = Math.max(600, half * 1.5);
    off.copy(sunL.position).sub(Tg);
    const cur = off.length();
    if (x != Tg.x || z != Tg.z || Math.abs(cur - dist) > 0.5) {
      if (cur > 1e-6) off.multiplyScalar(dist / cur);
      Tg.set(x, 0, z);
      sunL.position.copy(Tg).add(off);
      sunL.target.updateMatrixWorld();
    }
    return dist;
  }

  return {
    pre,
    post,
    flyTo,
    fitShadow,
    focus,
    get flying() {
      return !!fly;
    },
    cancel() {
      fly = null;
    },
    setEnabled(v) {
      enabled = v;
      sync = true;
      if (!v) {
        fly = null;
        keys.clear();
      }
    },
    onUser: (fn) => (onUser = fn),
    /** tâm nhìn có quanh đảo chính không (để F trả về đúng góc nhìn đảo chính) */
    nearMain: (p) => Math.hypot(p.x - IC.x, p.z - IC.y) < 260,
    isles: ORBIT_ISLES,
  };
}
