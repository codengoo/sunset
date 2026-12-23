/* Menu chất lượng: Tự động / Thấp / Vừa / Cao, kèm tên GPU, gợi ý, đo FPS.
 * Tự động: phần mềm -> Thấp; tích hợp/không rõ -> Vừa; card rời -> Vừa rồi thử Cao nếu FPS giữ được.
 * Chỉ ở chế độ Tự động mới tự hạ mức khi FPS < 45 (card rời: không bao giờ hạ dưới Vừa).
 * Lựa chọn do người dùng chọn tay không bao giờ bị đổi. */
import { GPU_LABEL, classifyGpu, shortGpuName } from '../gpu.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const NAME = { low: 'Thấp', mid: 'Vừa', high: 'Cao' };
const ORDER = ['low', 'mid', 'high'];

export function initQuality({ store, apply, initialMode }) {
  let mode = initialMode, // 'auto' | 'low' | 'mid' | 'high'
    level = null, // mức đang chạy
    gpu = '',
    cls = 'unknown',
    probed = false,
    lockHigh = false,
    fps = 0,
    lowWins = 0,
    skipUntil = 0;
  const btn = $('bQ'),
    pop = $('qPop');

  const autoBase = () => (cls == 'software' ? 'low' : 'mid');
  const floor = () => (cls == 'discrete' ? 'mid' : 'low');
  function setLevel(l, why) {
    if (l == level) return;
    level = l;
    skipUntil = performance.now() + 2500; // bỏ qua khựng do dựng lại cây cỏ / biên dịch shader
    apply(l, why);
    render();
  }
  function render() {
    const lv = level || (mode == 'auto' ? autoBase() : mode);
    btn.innerHTML = icon('adjustments-horizontal') + `<span>Chất lượng: ${mode == 'auto' ? 'Tự động · ' + NAME[lv] : NAME[lv]}</span>`;
    const opts = [
      ['auto', 'Tự động', 'Theo GPU và FPS đo được (khuyên dùng)'],
      ['low', 'Thấp', 'Ít cây và cỏ, không bóng đổ, không bloom'],
      ['mid', 'Vừa', 'Như bản gốc: cây vừa, 36k ngọn cỏ, bóng 2048'],
      ['high', 'Cao', 'Cây chi tiết, 90k ngọn cỏ, bóng 4096'],
    ];
    const hint =
      cls == 'software'
        ? 'Trình duyệt đang vẽ bằng CPU (không dùng GPU). Hãy bật “Sử dụng tăng tốc phần cứng” trong cài đặt Chrome/Edge rồi mở lại trình duyệt.'
        : cls == 'integrated'
          ? 'Đang chạy trên GPU tích hợp. Nếu máy có card rời: Windows → Cài đặt › Hệ thống › Màn hình › Đồ họa, chọn trình duyệt và đặt “Hiệu năng cao”, rồi mở lại trình duyệt.'
          : '';
    pop.innerHTML =
      `<div class="qh">${icon('adjustments-horizontal')}<b>Chất lượng hình ảnh</b></div>` +
      opts
        .map(
          ([v, t, d]) =>
            `<button class="qo${mode == v ? ' on' : ''}" role="menuitemradio" aria-checked="${mode == v}" data-v="${v}"><b>${t}${v == 'auto' && mode == 'auto' ? ' · ' + NAME[lv] : ''}</b><small>${d}</small></button>`
        )
        .join('') +
      `<div class="qg">${icon('cpu')}<span><b>${shortGpuName(gpu) || 'Chưa xác định'}</b><small>${GPU_LABEL[cls]}${fps ? ' · ' + Math.round(fps) + ' FPS' : ''}</small></span></div>` +
      (hint ? `<div class="qhint">${hint}</div>` : '');
  }
  function open(v) {
    pop.hidden = !v;
    btn.setAttribute('aria-expanded', v);
    if (v) {
      render();
      const f = pop.querySelector('.qo.on') || pop.querySelector('.qo');
      f && f.focus();
    }
  }
  btn.onclick = (e) => {
    e.stopPropagation();
    open(pop.hidden);
  };
  pop.onclick = (e) => {
    e.stopPropagation();
    const b = e.target.closest('.qo');
    if (!b) return;
    mode = b.dataset.v;
    store.set('sunset.q2', mode);
    probed = lockHigh = false;
    lowWins = 0;
    setLevel(mode == 'auto' ? autoBase() : mode, 'user');
    render();
    open(false);
    btn.focus();
  };
  pop.onkeydown = (e) => {
    if (e.key == 'Escape') {
      open(false);
      btn.focus();
    }
    if (e.key == 'ArrowDown' || e.key == 'ArrowUp') {
      e.preventDefault();
      const all = [...pop.querySelectorAll('.qo')],
        i = all.indexOf(document.activeElement);
      all[(i + (e.key == 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    }
  };
  document.addEventListener('click', () => pop.hidden || open(false));

  /* Đo FPS: cửa sổ 2 giây, bỏ qua lúc tab ẩn / khựng do dựng lại */
  let t0 = 0,
    frames = 0,
    started = 0,
    last = 0;
  function frame(now) {
    if (!started) started = now;
    // tab ẩn / khựng > 0.5s / vừa đổi mức: bắt đầu lại cửa sổ đo
    if (!t0 || now - last > 500 || now < skipUntil || document.hidden) {
      t0 = now;
      frames = 0;
    }
    last = now;
    frames++;
    const span = now - t0;
    if (span < 2000) return;
    fps = (frames - 1) / (span / 1000);
    t0 = now;
    frames = 0;
    if (!pop.hidden) render();
    if (mode != 'auto' || now - started < 3000) return; // chờ shader biên dịch xong
    if (fps < 45) {
      lowWins++;
      if (lowWins >= 2) {
        lowWins = 0;
        if (level == 'high') {
          lockHigh = true;
          setLevel('mid', 'fps');
        } else if (ORDER.indexOf(level) > ORDER.indexOf(floor())) setLevel(ORDER[ORDER.indexOf(level) - 1], 'fps');
      }
    } else {
      lowWins = 0;
      if (cls == 'discrete' && level == 'mid' && !probed && !lockHigh && fps >= 55) {
        probed = true;
        setLevel('high', 'probe');
      }
    }
  }
  return {
    /** Gọi khi cảnh 3D sẵn sàng (biết tên GPU) */
    attach(gpuName) {
      gpu = gpuName;
      cls = classifyGpu(gpuName);
      setLevel(mode == 'auto' ? autoBase() : mode, 'init');
    },
    frame,
    get level() {
      return level || (mode == 'auto' ? autoBase() : mode);
    },
    get mode() {
      return mode;
    },
    get fps() {
      return fps;
    },
    get gpu() {
      return { name: gpu, cls };
    },
    render,
  };
}
