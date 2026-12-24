/* Màn hình sạch: mặc định chỉ thấy cảnh 3D (+ la bàn độ, bản đồ nhỏ khi đi bộ).
 * Các bảng thông tin (chip thành phố, ô giờ lặn, dòng giờ/thuỷ triều, thanh điều khiển dưới, bảng biểu đồ)
 * ẩn hẳn khi tải trang — kể cả profile mới, không tự mở ở màn hình rộng, không nhớ giữa các lần tải.
 * Mở lại bằng nút icon nhỏ ở góc trên phải hoặc phím H. */
import { icon } from './icons.js';

export function initCleanView({ stage, onChange }) {
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'bUi';
  b.className = 'uitg glass';
  b.setAttribute('aria-controls', 'bot');
  stage.appendChild(b);
  let shown = null;

  function set(v) {
    v = !!v;
    if (v === shown) return shown;
    shown = v;
    stage.classList.toggle('clean', !v);
    b.setAttribute('aria-expanded', v);
    b.innerHTML = icon(v ? 'layout-off' : 'layout-dashboard');
    b.title = (v ? 'Ẩn' : 'Hiện') + ' bảng thông tin (phím H)';
    b.setAttribute('aria-label', b.title);
    onChange && onChange(v);
    return shown;
  }
  b.onclick = (e) => {
    e.stopPropagation();
    set(!shown);
    b.blur();
  };
  addEventListener('keydown', (e) => {
    if (e.code != 'KeyH' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && t.closest && t.closest('input:not([type=range]),select,textarea,[contenteditable]')) return;
    e.preventDefault();
    set(!shown);
  });
  set(false);
  return {
    set,
    toggle: () => set(!shown),
    get shown() {
      return shown;
    },
  };
}

/** Dòng gợi ý phím: hiện rõ khi nội dung đổi, tự mờ đi sau `ms` mili giây */
const fadeT = new WeakMap();
export function fadeHint(el, key, ms = 5000) {
  if (el.dataset.hk === key) return;
  el.dataset.hk = key;
  el.classList.remove('fade');
  clearTimeout(fadeT.get(el));
  fadeT.set(
    el,
    setTimeout(() => el.classList.add('fade'), ms)
  );
}
