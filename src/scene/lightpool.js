/* Bể đèn điểm: three vẽ forward — MỌI điểm ảnh của MỌI vật liệu có ánh sáng lặp qua MỌI PointLight trong cảnh
 * (kể cả đèn tắt ban ngày, đèn ở đảo khác). Cảnh có ~18 đèn điểm của các module (chùa, cắm trại, quán, thuyền, tháp…).
 *
 * Cách làm: đèn của module vẫn nguyên (module cứ đặt intensity / màu / visible như cũ) nhưng bị gỡ khỏi lượt vẽ (bit layer riêng);
 * một bể K đèn cố định (số đèn không đổi -> không biên dịch lại shader) được chép thông số mỗi khung từ K đèn "liên quan" nhất:
 * đang bật (visible cả chuỗi cha, intensity > 0), quả cầu tầm chiếu giao frustum máy quay, ưu tiên gần + sáng.
 * Đèn có tầm chiếu ngoài khung nhìn không chiếu sáng điểm ảnh nào thấy được -> bỏ không đổi hình. Đèn đổ bóng (castShadow) giữ nguyên.
 * Module mới: cứ thêm PointLight như thường, bể tự nhận (quét lại mỗi 2 s). Muốn đèn luôn vẽ riêng: light.userData.noPool = true. */
import * as THREE from 'three';
import { moving } from './frame.js';

const HIDE = 1 << 30;

export function createLightPool(scene, cam, K = 8) {
  const pool = [];
  for (let i = 0; i < K; i++) {
    const L = new THREE.PointLight(0xffffff, 0, 1, 2);
    L.userData.pool = true;
    L.position.set(0, -1e4, 0);
    pool.push(L);
    scene.add(L);
    moving(L);
  }
  let src = [],
    t = -1e9;
  const fr = new THREE.Frustum(),
    M = new THREE.Matrix4(),
    sp = new THREE.Sphere(),
    wp = new THREE.Vector3();
  function refresh() {
    src = [];
    scene.traverse((o) => {
      if (!o.isPointLight || o.userData.pool || o.userData.noPool || o.castShadow) return;
      if (o.layers.mask !== HIDE) {
        o.userData._lmPool = o.layers.mask;
        o.layers.mask = HIDE;
      }
      src.push(o);
    });
  }
  function on(o) {
    if (!(o.intensity > 0) || o.color.r + o.color.g + o.color.b <= 0) return false;
    let p = o;
    for (; p.parent; p = p.parent) if (!p.visible) return false;
    return p === scene; // còn gắn trong cảnh
  }
  const cand = [];
  function update() {
    const now = performance.now();
    if (now - t > 2000) {
      t = now;
      refresh();
    }
    cam.updateMatrixWorld();
    fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    cand.length = 0;
    for (const o of src) {
      if (!on(o)) continue;
      o.getWorldPosition(wp);
      const r = o.distance > 0 ? o.distance : 1e6;
      sp.center.copy(wp);
      sp.radius = r;
      if (!fr.intersectsSphere(sp)) continue;
      const dEdge = Math.max(0, wp.distanceTo(cam.position) - r),
        lum = (o.color.r + o.color.g + o.color.b) * o.intensity;
      cand.push({ o, s: (lum * (1 + Math.min(r, 200))) / (1 + dEdge * dEdge), x: wp.x, y: wp.y, z: wp.z });
    }
    cand.sort((a, b) => b.s - a.s);
    for (let i = 0; i < K; i++) {
      const L = pool[i],
        c = cand[i];
      if (!c) {
        L.intensity = 0;
        continue;
      }
      L.position.set(c.x, c.y, c.z);
      L.color.copy(c.o.color);
      L.intensity = c.o.intensity;
      L.distance = c.o.distance;
      L.decay = c.o.decay;
    }
    stats.active = cand.length;
  }
  const stats = { pool: K, sources: 0, active: 0 };
  return {
    update,
    /** gỡ ngay đèn module khỏi lượt vẽ (trước khi biên dịch shader: số đèn phải đúng như lúc vẽ) */
    refresh,
    stats: () => ({ ...stats, sources: src.length }),
  };
}
