/* BẢN THỬ (giai đoạn 0) — bốn sửa đổi KHÔNG đổi hình, bật/tắt lúc chạy trên trang ?debug (chèn sau thư viện đo __ab):
 *  Q.trans   vật liệu transmission (4 bóng đèn / đèn bão nhỏ) không kéo theo lượt vẽ lại cả cảnh khi ở xa
 *  Q.single  vật trong suốt 2 mặt: 1 lượt, không needsUpdate mỗi khung
 *  Q.hoist   phản chiếu mặt biển vẽ TRƯỚC lượt chính (không lồng) -> cùng một trạng thái đèn, không tính lại chương trình
 *  Q.matrix  cảnh chỉ cập nhật ma trận 1 lần / khung; nhóm gốc đứng yên bỏ qua hẳn */
window.__quick = async function () {
  const r = __sx.renderer, scene = __sx.scene, Q = (window.Q = { hoist: false, matrix: false });
  const TR = [], FS = new Set(), pos = new Map();
  scene.traverse((o) => { for (const m of [].concat(o.material || [])) { if (m.transmission > 0) TR.push([o, m, m.transmission]); if (m.transparent && m.side === 2 && !m.forceSinglePass) FS.add(m); } if (o.isMesh || o.isGroup) pos.set(o, o.matrixWorld.elements.slice()); });
  await __bench.wait(3000);
  const moving = new Set();
  for (const [o, e] of pos) { const c = o.matrixWorld.elements; if (e.some((v, i) => v !== c[i])) for (let p = o; p; p = p.parent) moving.add(p); }
  const still = scene.children.filter((o) => !o.isLight && !moving.has(o) && !(o.isMesh && o.material.uniforms));
  const water = scene.children.find((o) => o.isMesh && o.material.uniforms && o.material.uniforms.gCount), wr = water.onBeforeRender;
  let pre = false;
  water.onBeforeRender = function (...a) { if (!Q.hoist || pre) return wr.apply(this, a); };
  const r0 = r.render;
  r.render = function (s, c) {
    if (s === scene && c === __sx.camera && !pre) {
      if (Q.matrix) { scene.matrixWorldAutoUpdate = true; scene.updateMatrixWorld(); scene.matrixWorldAutoUpdate = false; }
      if (Q.hoist && water.visible) { c.updateMatrixWorld(); pre = true; try { water.onBeforeRender(r, scene, c); } finally { pre = false; } }
    }
    return r0.apply(this, arguments);
  };
  Q.set = (o) => {
    if ('trans' in o) for (const [, m, t] of TR) { m.transmission = o.trans ? 0 : t; m.transparent = !!o.trans; m.opacity = o.trans ? 0.35 : 1; m.needsUpdate = true; }
    if ('single' in o) for (const m of FS) { m.forceSinglePass = o.single; m.needsUpdate = true; }
    if ('hoist' in o) Q.hoist = o.hoist;
    if ('matrix' in o) { Q.matrix = o.matrix; scene.matrixWorldAutoUpdate = true; for (const g of still) g.matrixWorldAutoUpdate = !o.matrix; }
  };
  return { transmission: TR.length, doubleSide: FS.size, still: still.length, roots: scene.children.length };
};
