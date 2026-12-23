import '@fontsource/be-vietnam-pro/300.css';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './style.css';
import { pos, sunDir } from './astro.js';
import { drawArc, initArcChart } from './charts/arcChart.js';
import { drawYear, initYearChart, selYear, updRange } from './charts/yearChart.js';
import { S, arcTime, emit, now, on, recompute, setTime } from './state.js';
import { cd, initControls, renderControls, renderDay, renderTime } from './ui/controls.js';

const $ = (id) => document.getElementById(id);
// ?debug: đọc ngay lúc tải (URL sẽ được viết lại theo trạng thái)
const DEBUG = new URLSearchParams(location.search).has('debug');
const stage = $('stage');
const store = {
  get: (k, d) => {
    try {
      return localStorage.getItem(k) ?? d;
    } catch (e) {
      return d;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  },
};

const phase = (a) => (a > 6 ? 'Ban ngày' : a > -0.833 ? 'Giờ vàng' : a > -6 ? 'Giờ xanh' : a > -12 ? 'Hoàng hôn hàng hải' : a > -18 ? 'Chạng vạng thiên văn' : 'Đêm');

/** Hướng mặt trời {x,y,z} cho ngày đang chọn tại phút `m` */
function vecAt(m) {
  const p = pos(S.LAT, S.LOC.lon, S.D.TZ[S.SEL - 1], S.SEL, m);
  return sunDir(p.el, p.az);
}

let scene = null,
  play = false,
  showPath = false,
  quality = (() => {
    // ?q=low|mid|high (để thử) > lựa chọn đã lưu > mặc định "Vừa"; khóa cũ 'sunset.q' chỉ có low/high(=mặc định cũ)
    const u = new URLSearchParams(location.search).get('q');
    if (['low', 'mid', 'high'].includes(u)) return u;
    const s = store.get('sunset.q2', null);
    if (['low', 'mid', 'high'].includes(s)) return s;
    return store.get('sunset.q', '') == 'low' ? 'low' : 'mid';
  })();

function updateScene(dayChanged) {
  const t = arcTime(),
    v = vecAt(t);
  const alt = Math.asin(Math.max(-1, Math.min(1, v.y))) / (Math.PI / 180);
  renderTime(t, alt, phase(alt));
  if (!scene) return;
  scene.setSun(v, S.SEL);
  if (dayChanged) showPath ? scene.buildPath(vecAt) : scene.clearPath();
}

/* ---- Đồng bộ mọi phần theo trạng thái ---- */
on((kind) => {
  if (kind == 'all') {
    renderControls();
    drawYear();
    renderDay();
    drawArc();
    updateScene(true);
  } else if (kind == 'day') {
    selYear();
    renderDay();
    drawArc();
    updateScene(true);
  } else if (kind == 'time') {
    drawArc();
    updateScene(false);
  } else if (kind == 'range') updRange();
});

/* ---- Bảng biểu đồ ---- */
function openPanel(open, focus = true) {
  const p = $('panel');
  p.hidden = !open;
  stage.classList.toggle('has-panel', open);
  $('bPanel').setAttribute('aria-expanded', open);
  store.set('sunset.panel', open ? '1' : '0');
  syncInset();
  if (open) {
    drawYear();
    drawArc();
    if (focus) $('pClose').focus();
  } else if (focus) $('bPanel').focus();
}
/** Bảng nằm bên phải (màn hình rộng) thì báo cho cảnh 3D phần bị che */
function syncInset() {
  if (!scene) return;
  const p = $('panel'),
    side = !p.hidden && p.offsetWidth < stage.clientWidth - 200;
  scene.setInset(side ? p.offsetWidth + 16 : 0);
}
let rz;
new ResizeObserver(() => {
  syncInset();
  cancelAnimationFrame(rz);
  rz = requestAnimationFrame(() => {
    if (!$('panel').hidden) {
      drawYear();
      drawArc();
    }
  });
}).observe($('panel'));

/* ---- Hành động của cảnh 3D ---- */
function lookSun(smooth = true) {
  if (scene) scene.lookSun(vecAt(arcTime()), smooth);
}
function jump(which) {
  const { D, SEL: d } = S;
  let t = D.P[d - 1] ? (D.AR[d - 1] + D.S[d - 1]) / 2 : which == 'rise' ? D.AR[d - 1] + 7 : D.S[d - 1] - 7;
  t = ((Math.round(t) % 1440) + 1440) % 1440;
  setTime(t);
  lookSun();
}

recompute();
initYearChart();
initArcChart();
initControls({
  jump,
  lookSun,
  togglePlay: () => (play = !play),
  togglePath: () => {
    showPath = !showPath;
    updateScene(true);
    return showPath;
  },
  setQuality: (q) => {
    quality = q;
    store.set('sunset.q2', quality);
    if (scene) {
      const st = scene.setQuality(quality);
      console.info('[chất lượng]', st);
    }
    return quality;
  },
  quality,
  openPanel,
});
openPanel(store.get('sunset.panel', innerWidth >= 1100 ? '1' : '0') == '1', false);
emit('all');

/* Cập nhật giờ hiện tại mỗi 30 giây (như bản gốc) */
setInterval(() => {
  const pd = S.TODAY;
  now();
  if (S.TODAY != pd) {
    if (S.SEL == pd) S.SEL = S.TODAY;
    recompute();
    emit('all');
  } else {
    cd();
    if (S.SEL == S.TODAY && S.TM == null) emit('time');
  }
}, 30000);

/* Dựng cảnh 3D sau khi giao diện đã hiện (để chữ "Đang dựng bầu trời…" kịp vẽ) */
requestAnimationFrame(() =>
  setTimeout(async () => {
    try {
      const { createScene } = await import('./scene/index.js');
      scene = createScene(stage, {
        onFrame(dt) {
          if (play) setTime((arcTime() + dt * 0.04) % 1440);
        },
      });
      scene.setQuality(quality);
      if (DEBUG) window.__sx = scene.debug;
      syncInset();
      updateScene(true);
      lookSun(false);
      scene.start();
      $('load').remove();
    } catch (e) {
      console.error(e);
      $('load').textContent = 'Không khởi tạo được WebGL — vẫn dùng được bảng biểu đồ.';
      openPanel(true, false);
    }
  }, 30)
);
