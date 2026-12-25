/* BẢN THỬ (giai đoạn 0) — chữa đứng hình lúc đổi giờ, không đổi hình:
 *  1. giữ chương trình 'PMREM.Background' (three huỷ rồi biên dịch lại ở MỖI lần fromScene);
 *  2. texture môi trường giữ nguyên danh tính (chỉ thay handle GL) -> three không tính lại khoá chương trình của ~600 vật liệu. */
(() => {
  const r = __sx.renderer, scene = __sx.scene, P = r.info.programs, push = P.push;
  P.push = function (...a) { for (const p of a) if (p.name == 'PMREM.Background') p.usedTimes++; return push.apply(this, a); };
  const T0 = scene.environment; let cur = T0;
  Object.defineProperty(scene, 'environment', { configurable: true, get: () => T0, set(t) { if (t === cur) return; cur = t; const a = r.properties.get(T0), b = r.properties.get(t); a.__webglTexture = b.__webglTexture; a.__webglInit = true; } });
  return 'ok';
})();
