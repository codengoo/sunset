/* Giao diện kính: chip thành phố, ô tiêu đề, đếm ngược, bảng điều khiển 3D, công cụ biểu đồ */
import { CITIES, DEV_TZ, dateOf, dur, durShort, fmt, gmt, sun } from '../astro.js';
import { S, emit, pickCity, recompute, setDay, setLat, setTime, urlNow } from '../state.js';

const $ = (id) => document.getElementById(id);

let mt;
export function msg(s) {
  $('msg').textContent = s;
  clearTimeout(mt);
  mt = setTimeout(() => ($('msg').textContent = ''), 4000);
}

/** Phần phụ thuộc thành phố/vĩ độ/lớp hiển thị */
export function renderControls() {
  const { LOC, LAT, CMP, RISE, MK } = S;
  $('chips').innerHTML =
    CITIES.map((c, i) => `<button class="chip ${LOC === c && LAT == c.lat ? 'on' : ''}" data-i="${i}" aria-pressed="${LOC === c && LAT == c.lat}">${c.n}</button>`).join('') +
    `<button class="chip ${LOC.my ? 'on' : ''}" id="me" aria-pressed="${!!LOC.my}">📍 Vị trí của tôi</button>`;
  $('tRise').setAttribute('aria-pressed', RISE);
  $('tMk').setAttribute('aria-pressed', MK);
  $('cmp').innerHTML =
    '<option value="">— không —</option>' +
    CITIES.filter((c) => c !== LOC)
      .map((c) => `<option value="${c.k}" ${c === CMP ? 'selected' : ''}>${c.n}</option>`)
      .join('');
  for (const [id, v] of [
    ['lat', 'latv'],
    ['lat2', 'latv2'],
  ]) {
    if (document.activeElement !== $(id)) $(id).value = LAT;
    $(v).textContent = LAT.toFixed(1) + '°';
  }
  cd();
}

/** Phần phụ thuộc ngày đang chọn (ô tiêu đề như #lbl/#today/#sub của bản gốc + thống kê 3D) */
export function renderDay() {
  const { D, D2, SEL: d, TODAY, LOC, LAT, CMP } = S,
    s = D.S[d - 1],
    p = D.P[d - 1],
    len = p == 'day' ? 1440 : p == 'night' ? 0 : Math.round(s - D.AR[d - 1]);
  $('lbl').textContent = (d == TODAY ? 'Hôm nay' : 'Ngày ' + dateOf(d)) + ' mặt trời lặn lúc';
  $('today').textContent = p == 'day' ? 'Không lặn' : p == 'night' ? 'Không mọc' : fmt(s);
  const nm = LOC.n + (LOC.k ? '' : ` (${LOC.lat.toFixed(2)}°, ${LOC.lon.toFixed(2)}°)`) + (LAT != LOC.lat ? ' · vĩ độ tùy chỉnh ' + LAT.toFixed(1) + '°' : '');
  $('sub').textContent =
    nm +
    ' · ' +
    gmt(D.TZ[d - 1]) +
    (p ? '' : ' · mọc ' + fmt(D.AR[d - 1])) +
    ' · ngày dài ' +
    Math.floor(len / 60) +
    ' giờ ' +
    (len % 60) +
    ' phút' +
    (D2 ? ' · ' + CMP.n + ' lặn ' + fmt(D2.S[d - 1]) : '') +
    (d == TODAY ? '' : ' · nhấn đúp biểu đồ để về hôm nay');

  // 5 ô thống kê của cảnh 3D (cùng công thức sun() của bản gốc)
  const tz = D.TZ[d - 1],
    lon = LOC.lon,
    g6 = sun(LAT, lon, tz, d, 84),
    b6 = sun(LAT, lon, tz, d, 96),
    noon = (D.AR[d - 1] + s) / 2;
  const has = !p;
  $('stats').innerHTML = [
    ['Mặt trời mọc', has && fmt(D.AR[d - 1])],
    ['Giữa trưa', fmt(noon)],
    ['Độ dài ngày', durShort(len)],
    ['Giờ vàng chiều', has && !g6.p ? fmt(g6.set) + '–' + fmt(s) : '—', 'gold'],
    ['Giờ xanh', has && !b6.p ? fmt(s) + '–' + fmt(b6.set) : '—', 'blue'],
  ]
    .map(([a, b, c]) => `<div class="st ${c || ''}">${a}<b>${b || '—'}</b></div>`)
    .join('');
  if (document.activeElement !== $('day')) $('day').value = d;
  $('dayv').textContent = dateOf(d);
}

/** Đếm ngược (chip 🕒) */
export function cd() {
  const { D, TODAY, NOWM, LOC } = S,
    i = TODAY - 1,
    r = D.AR[i],
    s = D.S[i],
    p = D.P[i];
  let t;
  if (p == 'day') t = 'Hôm nay mặt trời không lặn';
  else if (p == 'night') t = 'Hôm nay mặt trời không mọc';
  else if (NOWM < r) t = `Mặt trời mọc sau ${dur(r - NOWM)} (lúc ${fmt(r)})`;
  else if (NOWM < s) t = `Còn ${dur(s - NOWM)} nữa mặt trời lặn`;
  else t = `Mặt trời đã lặn ${dur(NOWM - s)} trước`;
  $('cd').textContent = `🕒 ${fmt(NOWM)} tại ${LOC.n} · ${t}`;
}

export function renderTime(t, alt, phase) {
  if (document.activeElement !== $('time')) $('time').value = t;
  $('timev').textContent = fmt(t);
  $('clk').textContent = fmt(t);
  $('alt').textContent = `Mặt trời ${alt >= 0 ? 'cao' : 'dưới chân trời'} ${Math.abs(alt).toFixed(1)}° · ${phase}`;
}

function myLoc() {
  if (!navigator.geolocation) {
    msg('Trình duyệt không hỗ trợ định vị');
    return;
  }
  $('me').textContent = '📍 Đang lấy vị trí…';
  navigator.geolocation.getCurrentPosition(
    (p) => {
      S.LOC = { k: null, my: true, n: 'Vị trí của tôi', lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3), tz: DEV_TZ };
      S.LAT = S.LOC.lat;
      recompute();
      emit('all');
    },
    (e) => {
      msg(e.code == 1 ? 'Bạn đã từ chối quyền truy cập vị trí' : 'Không lấy được vị trí');
      renderControls();
    },
    { timeout: 10000, maximumAge: 6e5 }
  );
}

/** Gắn sự kiện. `scene` cung cấp lookSun/jump; `panel` mở/đóng bảng biểu đồ. */
export function initControls({ jump, lookSun, togglePlay, togglePath, setQuality, quality, openPanel }) {
  $('chips').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id == 'me') return myLoc();
    pickCity(CITIES[+b.dataset.i]);
    lookSun();
  };
  $('lat').oninput = $('lat2').oninput = (e) => setLat(e.target.value);
  $('day').oninput = (e) => setDay(+e.target.value);
  $('time').oninput = (e) => setTime(+e.target.value);
  $('bRise').onclick = () => jump('rise');
  $('bSet').onclick = () => jump('set');
  $('bPlay').onclick = (e) => {
    const on = togglePlay();
    e.currentTarget.setAttribute('aria-pressed', on);
    e.currentTarget.textContent = on ? '⏸ Dừng' : '▶ Tua nhanh';
  };
  $('bPath').onclick = (e) => e.currentTarget.setAttribute('aria-pressed', togglePath());
  $('bLook').onclick = () => lookSun();
  $('bMini').onclick = (e) => {
    const m = $('bot').classList.toggle('mini');
    e.currentTarget.textContent = m ? '▴' : '▾';
    e.currentTarget.setAttribute('aria-expanded', !m);
    e.currentTarget.title = m ? 'Mở rộng' : 'Thu gọn';
  };
  const qSel = $('qSel');
  qSel.value = quality;
  // dựng lại cây cối mất một lúc: đổi chữ trước, dựng ở khung hình sau
  qSel.onchange = () => {
    qSel.disabled = true;
    requestAnimationFrame(() =>
      setTimeout(() => {
        setQuality(qSel.value);
        qSel.disabled = false;
      }, 20)
    );
  };

  // công cụ biểu đồ (như bản gốc)
  $('tRise').onclick = () => {
    S.RISE = !S.RISE;
    emit('all');
  };
  $('tMk').onclick = () => {
    S.MK = !S.MK;
    emit('all');
  };
  $('cmp').onchange = (e) => {
    S.CMP = CITIES.find((c) => c.k == e.target.value) || null;
    recompute();
    emit('all');
  };
  $('share').onclick = async () => {
    urlNow();
    try {
      await navigator.clipboard.writeText(location.href);
      msg('Đã chép liên kết');
    } catch (e) {
      prompt('Chép liên kết này:', location.href);
    }
  };

  // bảng biểu đồ
  $('bPanel').onclick = () => openPanel($('panel').hidden);
  $('pClose').onclick = () => openPanel(false);
  $('panel').addEventListener('keydown', (e) => {
    if (e.key == 'Escape') {
      e.stopPropagation();
      openPanel(false);
    }
  });
}
