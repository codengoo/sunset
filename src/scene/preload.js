/* Tải trước asset của đảo chính ngay khi trang mở (song song với JS + dựng cảnh), độ ưu tiên thấp để không tranh với JS.
 * Khi module cảnh gọi TextureLoader / KTX2Loader / GLTFLoader, file đã nằm trong bộ đệm.
 * Danh sách: preload-main.json = asset được yêu cầu trước mốc "đảo chính hiện" (sx-main). Sinh lại khi đổi nhiều asset:
 *   mở ?debug, đợi __sxLoad.main, rồi chạy trong console:
 *   copy(JSON.stringify([...new Set(performance.getEntriesByType('resource').filter(e => /\/assets\/(textures|models)\//.test(e.name) && e.startTime < __sxLoad.main).map(e => new URL(e.name).pathname.slice(1)))]))
 * File sai / thừa chỉ tốn băng thông, không làm hỏng cảnh. */
import LIST from './preload-main.json';
import KTX from './ktx2-list.json';

export function preloadMain() {
  if (!document.head || new URLSearchParams(location.search).get('preload') === '0') return;
  const base = import.meta.env.BASE_URL;
  const ktx = typeof WebAssembly == 'object' && new URLSearchParams(location.search).get('ktx') !== '0' ? new Set(KTX) : new Set();
  const frag = document.createDocumentFragment();
  for (let u of LIST) {
    // texload.js tải bản .ktx2 thay cho .webp khi có (cùng danh sách) — preload đúng file sẽ dùng
    const m = /textures\/([^/]+)\.webp$/.exec(u);
    if (m && ktx.has(m[1])) u = 'assets/textures/ktx2/' + m[1] + '.ktx2';
    const l = document.createElement('link');
    l.rel = 'preload';
    l.href = base + u;
    l.as = /\.(webp|png|jpe?g)$/.test(u) ? 'image' : 'fetch';
    l.crossOrigin = 'anonymous';
    l.setAttribute('fetchpriority', 'low');
    frag.appendChild(l);
  }
  document.head.appendChild(frag);
}
