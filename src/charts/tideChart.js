/* Biểu đồ thuỷ triều trong ngày (bảng biểu đồ) + dòng mực nước dưới đồng hồ.
 * Số liệu từ src/tide.js (mô hình M2/S2/N2/K1/O1/P1 theo mặt trăng / mặt trời). Kéo / bấm trên biểu đồ để đổi giờ. */
import { dateOf, f1, fmt } from '../astro.js';
import { S, arcTime, on, setTime } from '../state.js';
import { getTideInfo } from '../tide.js';
import { C_GRID, C_INK, C_MUTED, G } from './theme.js';

const $ = (id) => document.getElementById(id);
const TT = 14,
  TB = 120,
  YM = 1.5; // trục dọc ±1.5 m
const ty = (h) => TT + ((YM - h) / (2 * YM)) * (TB - TT);
const sg = (v) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(2) + ' m';
const C_SEA = '#4cc3d9',
  C_HI = '#7fe3f0',
  C_LO = '#d9b77a';

export function drawTide() {
  const a = $('tideC');
  if (!a || !S.D) return;
  renderTideNow();
  if ($('panel').hidden || !a.parentElement.clientWidth) return;
  const I = getTideInfo(),
    W = G.W,
    L = G.L,
    ax = (m) => L + (m / 1440) * (W - 10 - L),
    h = TB + 24;
  a.setAttribute('viewBox', `0 0 ${W} ${h}`);
  a.setAttribute('width', W);
  a.setAttribute('height', h);
  let g = '';
  for (const v of [1, -1]) {
    const y = f1(ty(v));
    g += `<line x1="${L}" x2="${W - 10}" y1="${y}" y2="${y}" stroke="${C_GRID}"/><text x="${L - 6}" y="${y + 4}" text-anchor="end">${v > 0 ? '+1 m' : '−1 m'}</text>`;
  }
  const y0 = f1(ty(0));
  g += `<line x1="${L}" x2="${W - 10}" y1="${y0}" y2="${y0}" stroke="rgba(255,255,255,.35)" stroke-dasharray="2 3"/><text x="${L - 6}" y="${+y0 + 4}" text-anchor="end">0</text>`;
  for (let hh = 0; hh <= 24; hh += 6)
    g += `<text x="${f1(ax(hh * 60))}" y="${TB + 17}" text-anchor="${hh == 24 ? 'end' : hh == 0 ? 'start' : 'middle'}">${String(hh).padStart(2, '0')}:00</text>`;
  // vùng nước (tô dưới đường cong) + đường cong
  const pts = I.curve.map((v, i) => f1(ax(i * I.step)) + ' ' + f1(ty(v)));
  g += `<path d="M${f1(ax(0))} ${TB}L${pts.join('L')}L${f1(ax(1440))} ${TB}Z" fill="${C_SEA}" fill-opacity=".18"/>`;
  g += `<path d="M${pts.join('L')}" fill="none" stroke="${C_SEA}" stroke-width="2.2" stroke-linejoin="round"/>`;
  for (const e of I.highs)
    g += `<circle cx="${f1(ax(e.m))}" cy="${f1(ty(e.h))}" r="3" fill="${C_HI}"/><text x="${f1(ax(e.m))}" y="${f1(ty(e.h) - 7)}" text-anchor="middle" font-size="10.5" fill="${C_MUTED}">${fmt(e.m)}</text>`;
  for (const e of I.lows)
    g += `<circle cx="${f1(ax(e.m))}" cy="${f1(ty(e.h))}" r="3" fill="${C_LO}"/><text x="${f1(ax(e.m))}" y="${f1(ty(e.h) + 15)}" text-anchor="middle" font-size="10.5" fill="${C_MUTED}">${fmt(e.m)}</text>`;
  const t = arcTime(),
    x = f1(ax(t));
  g += `<line x1="${x}" x2="${x}" y1="${TT}" y2="${TB}" stroke="${C_INK}" stroke-opacity=".35" stroke-dasharray="3 3"/><circle cx="${x}" cy="${f1(ty(I.level))}" r="6" fill="${C_SEA}" stroke="#fff" stroke-width="2"/>`;
  a.innerHTML = g;
  $('tidet').textContent = 'Thuỷ triều ' + (S.SEL == S.TODAY ? 'hôm nay' : 'ngày ' + dateOf(S.SEL));
  $('tidei').textContent =
    `${fmt(t)} · mực nước ${sg(I.level)} · ${I.rising ? 'đang lên' : 'đang xuống'} ${Math.abs(I.rate * 100).toFixed(0)} cm/giờ` +
    (I.next ? ` · ${I.next.type == 'high' ? 'nước lớn' : 'nước ròng'} lúc ${fmt(I.next.m)}` : '');
  $('tidel').innerHTML =
    `<span><i style="background:${C_HI}"></i>Nước lớn: ${I.highs.map((e) => `<b>${fmt(e.m)}</b> (${sg(e.h)})`).join(', ') || '—'}</span>` +
    `<span><i style="background:${C_LO}"></i>Nước ròng: ${I.lows.map((e) => `<b>${fmt(e.m)}</b> (${sg(e.h)})`).join(', ') || '—'}</span>` +
    `<span>${I.spring} · ${I.moonPhase} (${Math.round(I.illum * 100)}% sáng) · biên độ ${I.range.toFixed(2)} m</span>`;
}

/** Dòng nhỏ dưới đồng hồ: mực nước + xu hướng */
function renderTideNow() {
  const el = $('tideNow');
  if (!el) return;
  const I = getTideInfo();
  el.textContent = `Triều ${sg(I.level)} ${I.rising ? '↑ lên' : '↓ xuống'} · ${I.spring.toLowerCase()}`;
}

/* kéo / bấm trên biểu đồ để đổi giờ */
function initTide() {
  const a = $('tideC');
  if (!a) return;
  let drag = false;
  const at = (e) => {
    const r = a.getBoundingClientRect(),
      L = (G.L / G.W) * r.width,
      R = ((G.W - 10) / G.W) * r.width,
      m = ((e.clientX - r.left - L) / (R - L)) * 1440;
    setTime(Math.max(0, Math.min(1439, m)));
  };
  a.addEventListener('pointerdown', (e) => {
    drag = true;
    a.setPointerCapture(e.pointerId);
    a.classList.add('drag');
    at(e);
  });
  a.addEventListener('pointermove', (e) => drag && at(e));
  const end = () => {
    drag = false;
    a.classList.remove('drag');
  };
  a.addEventListener('pointerup', end);
  a.addEventListener('pointercancel', end);
  new ResizeObserver(() => requestAnimationFrame(drawTide)).observe(a.parentElement);
}

initTide();
on((kind) => kind != 'range' && drawTide());
