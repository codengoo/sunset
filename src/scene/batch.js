/* Gộp draw call cho vật tĩnh — dùng khi dựng module (tàu hỏa, đường ô tô, cột điện cao thế, nhà máy…).
 *
 *   import { instanceRepeats, mergeStatic } from './batch.js';
 *   // 1) vật lặp (đèn, ghế, cọc, cột, đá): mọi Mesh thường trong `root` cùng geometry + vật liệu (≥ min bản)
 *   //    -> một InstancedMesh (giữ castShadow / receiveShadow / tên). Trả về số draw call bớt được.
 *   instanceRepeats(root, { min: 4, filter: (m) => !m.userData.dynamic });
 *   // 2) hình tĩnh khác nhau nhưng cùng vật liệu (tường, sàn, lan can…): gộp geometry theo vật liệu (toạ độ của root)
 *   mergeStatic(root, { filter: (m) => !m.userData.dynamic });
 *
 * Chỉ áp cho vật KHÔNG còn bị module giữ tham chiếu để di chuyển / đổi vật liệu / ẩn riêng lẻ (đánh dấu userData.dynamic = true
 * để loại). Gọi sau khi đã đặt xong vị trí. Mesh nhiều vật liệu (mảng), SkinnedMesh, morph: bỏ qua.
 * Đi kèm regions.js: InstancedMesh nặng ở xa tự giản lược hình (LOD) theo bản gần nhất. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const ok = (o, filter) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.children.length && !(o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) && (!filter || filter(o));

export function instanceRepeats(root, { min = 4, filter } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const by = new Map();
  root.traverse((o) => {
    if (o === root || !ok(o, filter)) return;
    const k = o.geometry.uuid + '|' + o.material.uuid;
    (by.get(k) || by.set(k, []).get(k)).push(o);
  });
  let saved = 0;
  const m = new THREE.Matrix4();
  for (const list of by.values()) {
    if (list.length < min) continue;
    const a = list[0];
    const im = new THREE.InstancedMesh(a.geometry, a.material, list.length);
    im.name = (a.name || 'inst') + '×' + list.length;
    im.castShadow = list.some((o) => o.castShadow);
    im.receiveShadow = list.some((o) => o.receiveShadow);
    list.forEach((o, i) => im.setMatrixAt(i, m.multiplyMatrices(inv, o.matrixWorld)));
    im.computeBoundingSphere();
    for (const o of list) o.parent.remove(o);
    root.add(im);
    saved += list.length - 1;
  }
  return saved;
}

export function mergeStatic(root, { filter, min = 2 } = {}) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const by = new Map();
  root.traverse((o) => {
    if (o === root || !ok(o, filter)) return;
    (by.get(o.material) || by.set(o.material, []).get(o.material)).push(o);
  });
  let saved = 0;
  const m = new THREE.Matrix4();
  for (const [mat, list] of by) {
    if (list.length < min) continue;
    // cùng bộ thuộc tính mới gộp được
    const key = (g) => Object.keys(g.attributes).sort().join(',') + (g.index ? '|i' : '');
    const groups = new Map();
    for (const o of list) (groups.get(key(o.geometry)) || groups.set(key(o.geometry), []).get(key(o.geometry))).push(o);
    for (const L of groups.values()) {
      if (L.length < min) continue;
      const geos = L.map((o) => o.geometry.clone().applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
      const g = mergeGeometries(geos, false);
      geos.forEach((q) => q.dispose());
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = (L[0].name || 'merged') + '+' + L.length;
      mesh.castShadow = L.some((o) => o.castShadow);
      mesh.receiveShadow = L.some((o) => o.receiveShadow);
      for (const o of L) o.parent.remove(o);
      root.add(mesh);
      saved += L.length - 1;
    }
  }
  return saved;
}
