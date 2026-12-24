import '@fontsource/be-vietnam-pro/300.css';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import '@fontsource/be-vietnam-pro/600.css';
import '@fontsource/be-vietnam-pro/700.css';
import './style.css';
import { pos, sunDir } from './astro.js';
import { drawArc, initArcChart } from './charts/arcChart.js';
import { drawTide } from './charts/tideChart.js';
import { drawYear, initYearChart, selYear, updRange } from './charts/yearChart.js';
import { S, arcTime, emit, now, on, recompute, setTime } from './state.js';
import { hydrateIcons, icon, setIconLabel } from './ui/icons.js';
import { initQuality } from './ui/quality.js';
import { initWeatherUI } from './ui/weather.js';
import { createMinimap } from './ui/minimap.js';
import { createBigMap } from './ui/bigmap.js';
import { initCleanView, fadeHint } from './ui/cleanview.js';
import { createCompass } from './ui/compass.js';
import { cd, initControls, renderControls, renderDay, renderTime } from './ui/controls.js';
import { preloadMain } from './scene/preload.js';

// tải trước asset đảo chính (song song với JS + dựng cảnh)
preloadMain();

const $ = (id) => document.getElementById(id);
// ?debug: đọc ngay lúc tải (URL sẽ được viết lại theo trạng thái)
const DEBUG = new URLSearchParams(location.search).has('debug');
// ?perf: overlay hiệu năng (scene/perf.js đọc cờ này vì URL bị viết lại trước khi cảnh dựng xong)
if (new URLSearchParams(location.search).has('perf')) window.__perfOn = true;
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
  curAlt = 0;
const MODES = ['auto', 'low', 'mid', 'high'];
// ?q=auto|low|mid|high (để thử) > lựa chọn đã lưu > khóa cũ 'sunset.q'=low > "Tự động" (GPU thường -> Vừa = giao diện mặc định)
const initialMode = (() => {
  const u = new URLSearchParams(location.search).get('q');
  if (MODES.includes(u)) return u;
  const s = store.get('sunset.q2', null);
  if (MODES.includes(s)) return s;
  return store.get('sunset.q', '') == 'low' ? 'low' : 'auto';
})();
const quality = initQuality({
  store,
  initialMode,
  apply(level, why) {
    if (!scene) return;
    // dựng lại cây cối mất một lúc: để giao diện cập nhật trước
    const run = () => {
      const st = scene.setQuality(level);
      console.info('[chất lượng]', level, why, st);
    };
    why == 'init' ? run() : requestAnimationFrame(() => setTimeout(run, 20));
  },
});
quality.render();
const wxUI = initWeatherUI({ store });

/* ---- Âm thanh: chỉ nạp module khi người dùng bật ---- */
let sound = null,
  soundOn = false;
const vol = $('vol');
vol.value = store.get('sunset.vol', '0.7');
function renderSnd() {
  const b = $('bSnd');
  b.setAttribute('aria-pressed', soundOn);
  setIconLabel(b, soundOn ? 'volume' : 'volume-off', 'Âm thanh');
  vol.hidden = !soundOn;
}
async function setSound(v) {
  soundOn = v;
  store.set('sunset.sound', v ? '1' : '0');
  renderSnd();
  if (v) {
    if (!sound) {
      const { createSound } = await import('./audio/sound.js');
      sound = createSound();
      sound.setVolume(+vol.value);
    }
    if (soundOn) await sound.start();
  } else if (sound) sound.stop();
}
$('bSnd').onclick = () => setSound(!soundOn);
vol.oninput = () => {
  store.set('sunset.vol', vol.value);
  if (sound) sound.setVolume(+vol.value);
};
// đã bật lần trước: trình duyệt chỉ cho phát sau thao tác đầu tiên của người dùng
if (store.get('sunset.sound', '0') == '1') {
  soundOn = true;
  renderSnd();
  const first = (e) => {
    removeEventListener('pointerdown', first, true);
    removeEventListener('keydown', first, true);
    if (soundOn && !e.target.closest?.('#bSnd')) setSound(true);
  };
  addEventListener('pointerdown', first, true);
  addEventListener('keydown', first, true);
}
// tiếng click nhỏ cho nút / chip / thanh trượt
document.addEventListener('click', (e) => {
  if (sound && e.target.closest('button,.chip')) sound.click('btn');
});
let lastTick = 0;
document.addEventListener('input', (e) => {
  if (!sound || e.target.type != 'range') return;
  const n = performance.now();
  if (n - lastTick > 70) {
    lastTick = n;
    sound.click('tick');
  }
});

/* ---- Góc nhìn thứ nhất (nút "Đi bộ" / phím F) ---- */
let autoMini = false,
  minimap = null,
  bigmap = null,
  compass = null;
/* gợi ý phím góc nhìn quỹ đạo: hiện khi vào chế độ quỹ đạo, tự ẩn sau ~12 giây */
let orbitHintUntil = 0,
  orbitHintT;
const ORBIT_KEYS = ['main', 'sw', 'ne', 'mtn', 'west'];
function showOrbitHint() {
  orbitHintUntil = performance.now() + 12000;
  clearTimeout(orbitHintT);
  orbitHintT = setTimeout(walkHint, 12100);
  walkHint();
}
function walkHint() {
  const h = $('walkHint'),
    w = scene && scene.walk;
  if (w && !w.active) {
    h.hidden = performance.now() > orbitHintUntil || (bigmap && bigmap.open);
    if (h.hidden) return void (h.dataset.hk = '');
    const c = $('hudCmp');
    h.style.top = c && !c.hidden && c.offsetParent ? Math.round(c.getBoundingClientRect().bottom + 10) + 'px' : '';
    h.innerHTML =
      icon('orbit') +
      '<span>Kéo xoay · chuột phải / Shift + kéo, WASD / mũi tên hoặc kéo hai ngón để di chuyển · lăn chuột phóng to / thu xa · 1–5 bay tới đảo · 0 toàn cảnh · Giữ Tab: bản đồ · H bảng thông tin · F đi bộ</span>';
    fadeHint(h, 'orbit');
    return;
  }
  h.hidden = !(w && w.active);
  if (h.hidden) return void (h.dataset.hk = '');
  // ngay dưới la bàn (không che dòng giờ / la bàn)
  const c = $('hudCmp');
  h.style.top = c && !c.hidden && c.offsetParent ? Math.round(c.getBoundingClientRect().bottom + 10) + 'px' : '';
  h.innerHTML = w.locked
    ? icon('walk') + '<span>WASD di chuyển · Shift chạy · Space nhảy · lăn chuột / + − đổi tốc độ · M bản đồ nhỏ · Giữ Tab: bản đồ · H bảng thông tin · Esc thoát chuột · F về góc nhìn quỹ đạo</span>'
    : icon('mouse') + '<span>Bấm vào cảnh để nhìn bằng chuột · WASD di chuyển · Giữ Tab: bản đồ · H bảng thông tin · F về góc nhìn quỹ đạo</span>';
  fadeHint(h, w.locked ? 'walk' : 'walk-free');
}
function toggleWalk() {
  if (!scene) return;
  const on = scene.walk.set(!scene.walk.active);
  stage.classList.toggle('walking', on);
  $('bWalk').setAttribute('aria-pressed', on);
  if (minimap) minimap.setWalking(on);
  // gọn bảng điều khiển khi đi bộ (vẫn mở lại được bằng nút thu gọn)
  const mini = $('bot').classList.contains('mini');
  if (on && !mini) {
    $('bMini').click();
    autoMini = true;
  } else if (!on && autoMini) {
    if (mini) $('bMini').click();
    autoMini = false;
  }
  if (on) {
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
    scene.walk.lock();
    // vào chế độ đi bộ là một thao tác của người dùng -> bật âm thanh để nghe bước chân (trừ khi đã chủ động tắt)
    if (!soundOn && store.get('sunset.sound', '') !== '0') setSound(true);
    walkHint();
  } else {
    $('wPop').hidden = true;
    showOrbitHint();
  }
}
/** Bay góc nhìn quỹ đạo tới một đảo (id trong ISLE_NAMES) hoặc 'all' (toàn cảnh); đang đi bộ thì ra quỹ đạo trước */
function flyIsle(id) {
  if (!scene || !scene.orbit) return;
  if (scene.walk.active) toggleWalk();
  if (!scene.orbit.flyTo(id)) return;
  const I = scene.orbit.isles.find((q) => q.id == id);
  toast(icon(id == 'all' ? 'world' : 'map-pin') + '<span>' + (I ? 'Bay tới ' + I.name : 'Toàn cảnh cụm đảo') + '</span>');
}
/* phím 1–5: bay tới từng đảo; 0: toàn cảnh cụm đảo */
addEventListener('keydown', (e) => {
  if (!scene || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input,select,textarea,[contenteditable],[role=slider]')) return;
  const m = /^(?:Digit|Numpad)([0-5])$/.exec(e.code);
  if (!m) return;
  e.preventDefault();
  flyIsle(m[1] == '0' ? 'all' : ORBIT_KEYS[+m[1] - 1]);
});

/* Cài đặt đi bộ: tốc độ (0.5×–3×) và độ nhún đầu (0 = tắt), nhớ lựa chọn */
const wSpeed = $('wSpeed'),
  wBob = $('wBob');
wSpeed.value = store.get('sunset.walkSpeed', '1');
wBob.value = store.get('sunset.walkBob', '1');
function applyWalkCfg() {
  $('wSpeedV').textContent = '×' + (+wSpeed.value).toFixed(1);
  $('wBobV').textContent = +wBob.value == 0 ? 'Tắt' : (+wBob.value).toFixed(1);
  if (!scene) return;
  scene.walk.setSpeed(+wSpeed.value);
  scene.walk.setBob(+wBob.value);
}
applyWalkCfg();
wSpeed.oninput = () => {
  store.set('sunset.walkSpeed', wSpeed.value);
  applyWalkCfg();
};
wBob.oninput = () => {
  store.set('sunset.walkBob', wBob.value);
  applyWalkCfg();
};
$('bWalkCfg').onclick = (e) => {
  e.stopPropagation();
  const p = $('wPop');
  p.hidden = !p.hidden;
  $('bWalkCfg').setAttribute('aria-expanded', !p.hidden);
  if (!p.hidden) wSpeed.focus();
};
$('wPop').onclick = (e) => e.stopPropagation();
document.addEventListener('click', () => ($('wPop').hidden = true));
let toastT;
function toast(html) {
  const t = $('walkToast');
  t.innerHTML = html;
  t.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => (t.hidden = true), 1200);
}
function nudgeSpeed(d) {
  const v = Math.round(Math.max(0.5, Math.min(3, +wSpeed.value + d)) * 10) / 10;
  wSpeed.value = v;
  store.set('sunset.walkSpeed', v);
  applyWalkCfg();
  toast(icon('gauge') + '<span>Tốc độ ×' + v.toFixed(1) + '</span>');
}
stage.addEventListener(
  'wheel',
  (e) => {
    if (!scene || !scene.walk.active || e.target.closest('.bot,.panel,.qpop')) return;
    e.preventDefault();
    nudgeSpeed(e.deltaY < 0 ? 0.1 : -0.1);
  },
  { passive: false }
);
addEventListener('keydown', (e) => {
  if (!scene || !scene.walk.active || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input,select,textarea,[contenteditable]')) return;
  if (e.code == 'Equal' || e.code == 'NumpadAdd') nudgeSpeed(0.1);
  else if (e.code == 'Minus' || e.code == 'NumpadSubtract') nudgeSpeed(-0.1);
});
$('bWalk').onclick = toggleWalk;
/* nút Bản đồ (thanh dưới, bấm bật/tắt) / giữ phím Tab: bản đồ lớn, dùng được cả ở góc nhìn quỹ đạo */
$('bMap').onclick = (e) => {
  e.stopPropagation();
  if (bigmap) bigmap.toggle();
};
/* phím M: bật/tắt bản đồ nhỏ (chỉ khi đang đi bộ) */
addEventListener('keydown', (e) => {
  if (e.code != 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !minimap || !scene || !scene.walk.active) return;
  if (e.target.closest && e.target.closest('input,select,textarea,[contenteditable]')) return;
  const on = minimap.toggle();
  toast(icon('map-pin') + '<span>Bản đồ nhỏ: ' + (on ? 'bật' : 'tắt') + ' (M)</span>');
});
addEventListener('keydown', (e) => {
  if (e.code != 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest && e.target.closest('input,select,textarea,[contenteditable]')) return;
  e.preventDefault();
  toggleWalk();
});

/* ---- ?debug: lớp FPS/GPU ---- */
const dbg = DEBUG ? $('dbg') : null;
if (dbg) dbg.hidden = false;
let dbgT = 0,
  dbgN = 0;
function debugFrame(now) {
  dbgN++;
  if (!dbgT) dbgT = now;
  if (now - dbgT < 500 || dbgN < 3) return;
  const fps = ((dbgN - 1) * 1000) / (now - dbgT),
    inf = scene.info(),
    g = quality.gpu;
  dbg.textContent =
    `FPS ${fps.toFixed(1)}  (${(1000 / fps).toFixed(1)} ms, đo 2s: ${quality.fps.toFixed(1)})
` +
    `GPU ${g.name || '?'}
loại ${g.cls}  mức ${quality.mode}/${quality.level}
` +
    `draw calls ${inf.calls}  tam giác ${(inf.tris / 1e6).toFixed(2)}M  pixelRatio ${inf.pr}`;
  dbgT = now;
  dbgN = 0;
}

function updateScene(dayChanged) {
  const t = arcTime(),
    v = vecAt(t);
  const alt = Math.asin(Math.max(-1, Math.min(1, v.y))) / (Math.PI / 180);
  curAlt = alt;
  renderTime(t, alt, phase(alt));
  if (!scene) return;
  scene.weather.clock(t, S.SEL, S.Y);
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
    drawTide();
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

hydrateIcons();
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
  openPanel,
});
/* màn hình sạch: mọi bảng ẩn khi tải trang; nút góc trên phải / phím H để hiện (ẩn thì đóng cả bảng biểu đồ) */
const cleanView = initCleanView({ stage, onChange: (v) => !v && !$('panel').hidden && openPanel(false, false) });
openPanel(false, false);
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
          const n = performance.now();
          quality.frame(n);
          if (dbg) debugFrame(n);
          if (sound && soundOn) sound.update({ ...scene.audioState(), alt: curAlt, play });
          if (minimap) minimap.frame();
          if (compass) compass.frame();
          if (bigmap) bigmap.frame();
          wxUI.frame();
        },
      });
      quality.attach(scene.gpu);
      wxUI.attach(scene.weather);
      bigmap = createBigMap({
        scene,
        onToggle(open) {
          $('bMap').setAttribute('aria-pressed', open);
          walkHint();
        },
        onIsle: flyIsle,
      });
      minimap = createMinimap({ root: $('mmap'), store, scene, onOpen: () => bigmap.setOpen(true) });
      $('hudCmp').hidden = false;
      compass = createCompass({ root: $('hudCmp'), scene });
      scene.walk.on('lock', () => {
        stage.classList.add('locked');
        walkHint();
      });
      scene.walk.on('unlock', () => {
        stage.classList.remove('locked');
        walkHint();
      });
      scene.walk.onStep((run, ground, k) => sound && soundOn && sound.step(run, ground, k));
      scene.walk.onLand((k, ground) => sound && soundOn && sound.land(k, ground));
      applyWalkCfg();
      if (DEBUG) window.__sx = scene.debug;
      syncInset();
      updateScene(true);
      lookSun(false);
      scene.start();
      $('load').remove();
      showOrbitHint();
    } catch (e) {
      console.error(e);
      $('load').textContent = 'Không khởi tạo được WebGL — vẫn dùng được bảng biểu đồ.';
      cleanView.set(true);
      openPanel(true, false);
    }
  }, 30)
);
