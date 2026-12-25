/* Thứ tự một khung hình — nơi DUY NHẤT gọi vẽ cảnh mỗi khung:
 *
 *   (index.js) cập nhật module -> frame.render(): ma trận một lần -> bóng -> phản chiếu -> lượt chính -> hậu kỳ
 *
 * Không lượt nào vẽ lồng trong lượt khác. Trước đây gương nước vẽ trong onBeforeRender của mặt nước, tức là giữa lượt chính:
 * three giữ hai trạng thái đèn khác nhau cho hai tầng lồng nhau và tính lại khoá chương trình cho ~40 % lệnh vẽ mỗi khung.
 *
 * ================================ VẬT CHUYỂN ĐỘNG ================================
 * three KHÔNG còn tự duyệt cả cảnh (~3 900 vật) để tính lại ma trận ở mỗi lượt vẽ. Vật nào đổi position / rotation / scale /
 * quaternion sau khi dựng phải KHAI BÁO, nếu không sẽ đứng yên trên màn hình:
 *     import { moving } from './frame.js';
 *     moving(rotor, tailRotor);              // cả nhánh con được tính lại mỗi khung
 *     moving.self(boatRoot);                 // module tự gọi updateMatrixWorld(true) mỗi khi dời
 *     touch();                               // đổi vị trí MỘT lần (dời đồ, đổi cấu hình): tính lại cả cảnh ở khung kế tiếp
 * Khai báo ở nút trên cùng của phần chuyển động; con của nó không cần khai báo lại. Gắn thêm vật (`add`) tự được tính lại,
 * không phải làm gì. Chuyển động trong shader hoặc instanceMatrix không liên quan tới danh sách này.
 * Kiểm tra: mở trang với ?debug, chạy phần chuyển động rồi gọi __sx.frame.audit() -> các vật đã đổi chỗ mà chưa khai báo (phải rỗng).
 *
 * ================================ GƯƠNG NƯỚC ================================
 *     frame.mirror(water, { when: () => boolean, hide: () => [vật không vẽ trong gương], cull: () => hàm hoàn tác });
 * `water` là Water của three; onBeforeRender của nó được chuyển sang bước "phản chiếu", chỉ chạy khi mặt nước lọt khung nhìn. */
import * as THREE from 'three';

const movers = new Map(); // vật -> đã từng nằm trong cảnh
let dirty = true;

/** Khai báo vật chuyển động (xem đầu file) */
export function moving(...objs) {
  for (const o of objs) if (o && !movers.has(o)) movers.set(o, false);
  return objs[0];
}
/** Vật chuyển động mà module tự gọi updateMatrixWorld(true): không tính lại ở đây, chỉ ghi nhận cho người đọc */
moving.self = (...objs) => {
  for (const o of objs) if (o) o.userData.selfMoving = true;
  return objs[0];
};
/** Tính lại ma trận cả cảnh ở khung kế tiếp */
export function touch() {
  dirty = true;
}

// gắn thêm vật ở bất cứ đâu -> khung kế tiếp tính lại cả cảnh một lần (chỉ xảy ra khi nạp / dựng lại)
const add0 = THREE.Object3D.prototype.add;
THREE.Object3D.prototype.add = function (...objs) {
  dirty = true;
  return add0.apply(this, objs);
};

function attached(o, scene) {
  let p = o;
  while (p.parent) p = p.parent;
  return p === scene;
}

export function createFrame({ renderer, scene, cam, composer }) {
  const mirrors = [];
  const stats = { movers: 0, full: 0, frames: 0, mirrors: 0 };
  scene.matrixWorldAutoUpdate = false;

  /* ---- 1. ma trận ---- */
  function matrices() {
    if (dirty) {
      dirty = false;
      stats.full++;
      scene.updateMatrixWorld();
      // dọn vật đã bị gỡ khỏi cảnh (dựng lại theo mức chất lượng)
      for (const [o, was] of movers)
        if (attached(o, scene)) movers.set(o, true);
        else if (was) movers.delete(o);
      stats.movers = movers.size;
    } else for (const o of movers.keys()) o.updateMatrixWorld();
    cam.updateMatrixWorld();
  }

  /* ---- 2. bóng: three vẽ bản đồ bóng ở đầu lượt vẽ cảnh đầu tiên của khung (needsUpdate), các lượt sau dùng lại.
   * Nếu lượt đầu là gương: danh sách vẽ của gương đã lập xong, trả lại các vật ẩn khỏi gương để chúng vẫn đổ bóng ---- */
  const sm = renderer.shadowMap,
    shadow0 = sm.render;
  let unhide = null;
  sm.autoUpdate = false;
  sm.render = function (...a) {
    if (sm.needsUpdate && unhide) unhide();
    return shadow0.apply(this, a);
  };

  /* ---- 3. gương nước ---- */
  const fr = new THREE.Frustum(),
    M = new THREE.Matrix4();
  function shown(o) {
    if (!o.layers.test(cam.layers)) return false;
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return !o.frustumCulled || fr.intersectsObject(o);
  }
  function mirror(mesh, { when = null, hide = null, cull = null } = {}) {
    const draw = mesh.onBeforeRender;
    mesh.onBeforeRender = () => {};
    mirrors.push({ mesh, draw, when, hide, cull });
  }
  function reflections() {
    stats.mirrors = 0;
    fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const m of mirrors) {
      if (!attached(m.mesh, scene) || !shown(m.mesh) || (m.when && !m.when())) continue;
      const hid = (m.hide ? m.hide() : []).filter((o) => o && o.visible),
        undo = m.cull && m.cull();
      for (const o of hid) o.visible = false;
      unhide = () => {
        unhide = null;
        for (const o of hid) o.visible = true;
        if (undo) undo();
      };
      try {
        m.draw.call(m.mesh, renderer, scene, cam);
      } finally {
        if (unhide) unhide();
      }
      stats.mirrors++;
    }
  }

  /** một khung: gọi sau khi mọi module đã cập nhật */
  function render() {
    stats.frames++;
    matrices();
    sm.needsUpdate = true;
    reflections();
    composer.render(); // lượt chính (RenderPass) + hậu kỳ
    sm.needsUpdate = false; // lượt vẽ phụ trong bước cập nhật (môi trường, bản đồ che mưa) không vẽ lại bóng
  }

  /** ?debug: vật đã đổi chỗ mà không khai báo (ma trận trên màn hình khác position / rotation / scale hiện tại) */
  function audit() {
    const L = new THREE.Matrix4(),
      W = new THREE.Matrix4(),
      out = [];
    const off = (a, b) => a.elements.some((v, i) => Math.abs(v - b.elements[i]) > 1e-4 * Math.max(1, Math.abs(v)));
    const name = (o) => (o.name || o.type + (o.geometry ? '<' + o.geometry.type + '>' : '')) + '[' + o.parent.children.indexOf(o) + ']';
    const visit = (o) => {
      if (o !== scene) {
        if (o.matrixAutoUpdate) L.compose(o.position, o.quaternion, o.scale);
        else L.copy(o.matrix);
        W.multiplyMatrices(o.parent.matrixWorld, L);
        if (off(W, o.matrixWorld)) {
          const p = [];
          for (let q = o; q !== scene; q = q.parent) p.unshift(name(q));
          out.push(p.join('/'));
          return; // con của nó sai theo, không liệt kê
        }
      }
      for (const c of o.children) visit(c);
    };
    if (!dirty) visit(scene);
    return out;
  }

  return { render, mirror, audit, stats: () => ({ ...stats }) };
}
