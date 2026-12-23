/* Biểu đồ "Đường đi của mặt trời" trong ngày — port từ trang gốc (arc/minAt/keyArc). */
import { cl, dateOf, dir, f1, fmt, pos } from '../astro.js';
import { S, arcTime, setTime, urlSoon } from '../state.js';
import { C_GRID, C_INK, C_MUTED, C_RISE, C_SET, G } from './theme.js';

const $ = (id) => document.getElementById(id);
const AT = 12,
  AB = 150,
  ay = (el) => AT + ((90 - el) / 180) * (AB - AT);
let AW = 760;

export function drawArc() {
  const a = $('arc');
  if (!a.parentElement.clientWidth) return;
  const { D, SEL: d, LOC, LAT, TODAY, TM } = S,
    L = G.L,
    tz = D.TZ[d - 1],
    lon = LOC.lon,
    ax = (m) => L + (m / 1440) * (AW - 10 - L);
  AW = G.W;
  const h = AB + 26;
  a.setAttribute('viewBox', `0 0 ${AW} ${h}`);
  a.setAttribute('width', AW);
  a.setAttribute('height', h);
  const pts = [];
  for (let m = 0; m <= 1440; m += 10) pts.push(f1(ax(m)) + ' ' + f1(ay(pos(LAT, lon, tz, d, m).el)));
  const t = arcTime(),
    p = pos(LAT, lon, tz, d, t),
    hy = Math.round(ay(0)) + 0.5,
    x = f1(ax(t));
  let g = `<rect x="${L}" y="${AT}" width="${f1(AW - 10 - L)}" height="${f1(hy - AT)}" fill="rgba(255,214,140,.16)"/><rect x="${L}" y="${hy}" width="${f1(AW - 10 - L)}" height="${f1(AB - hy)}" fill="rgba(90,110,200,.2)"/>`;
  [45, -45].forEach((e) => {
    const gy = Math.round(ay(e)) + 0.5;
    g += `<line x1="${L}" x2="${AW - 10}" y1="${gy}" y2="${gy}" stroke="${C_GRID}"/><text x="${L - 6}" y="${gy + 4}" text-anchor="end">${e}°</text>`;
  });
  g += `<line x1="${L}" x2="${AW - 10}" y1="${hy}" y2="${hy}" stroke="rgba(255,255,255,.45)"/><text x="${L - 6}" y="${hy + 4}" text-anchor="end">0°</text>`;
  for (let hh = 0; hh <= 24; hh += 6)
    g += `<text x="${f1(ax(hh * 60))}" y="${AB + 18}" text-anchor="${hh == 24 ? 'end' : hh == 0 ? 'start' : 'middle'}">${String(hh).padStart(2, '0')}:00</text>`;
  g += `<path d="M${pts.join('L')}" fill="none" stroke="#ff9a3d" stroke-width="2.5" stroke-linejoin="round"/>`;
  if (!D.P[d - 1])
    [
      ['mọc', D.AR[d - 1]],
      ['lặn', D.S[d - 1]],
    ].forEach(([n, m]) => {
      const tx = f1(ax(cl(m, 0, 1440)));
      g += `<circle cx="${tx}" cy="${hy}" r="3" fill="${n == 'mọc' ? C_RISE : C_SET}"/><text x="${tx}" y="${hy + 24}" text-anchor="middle" font-size="11" fill="${C_MUTED}">${n} ${fmt(m)}</text>`;
    });
  g +=
    `<line x1="${x}" x2="${x}" y1="${AT}" y2="${AB}" stroke="${C_INK}" stroke-opacity=".35" stroke-dasharray="3 3"/>` +
    `<circle id="sd" cx="${x}" cy="${f1(ay(p.el))}" r="9" fill="${p.el >= 0 ? '#ffc21f' : '#9aa8c2'}" stroke="${p.el >= 0 ? C_SET : '#5b6b88'}" stroke-width="2.5" tabindex="0" role="slider" aria-label="Giờ trong ngày" aria-valuemin="0" aria-valuemax="1439" aria-valuenow="${Math.round(t)}" aria-valuetext="${fmt(t)}" data-s="1"/>`;
  const hadFocus = document.activeElement && document.activeElement.id == 'sd';
  a.innerHTML = g;
  $('sd').onkeydown = keyArc;
  if (hadFocus) $('sd').focus();
  $('arct').textContent = 'Đường đi của mặt trời ' + (d == TODAY ? 'hôm nay' : 'ngày ' + dateOf(d));
  $('arci').textContent =
    `${fmt(t)}${TM == null && d == TODAY ? ' (bây giờ)' : ''} · ` +
    (p.el >= 0 ? `độ cao ${Math.round(p.el)}°` : `dưới chân trời ${Math.round(-p.el)}°`) +
    ` · hướng ${dir(p.az)} (${Math.round(p.az)}°) · kéo mặt trời để đổi giờ`;
  $('arcr').hidden = TM == null;
}

function minAt(e) {
  const r = $('arc').getBoundingClientRect();
  return cl(Math.round((((e.clientX - r.left - G.L) / (AW - 10 - G.L)) * 1440) / 5) * 5, 0, 1435);
}
function keyArc(e) {
  const st = { ArrowLeft: -15, ArrowRight: 15, ArrowDown: -15, ArrowUp: 15, PageDown: -60, PageUp: 60 }[e.key];
  if (!st) return;
  e.preventDefault();
  setTime(cl(Math.round(arcTime()) + st, 0, 1435));
  $('sd').focus();
}

export function initArcChart() {
  const ac = $('arc');
  let adrag = false;
  ac.onpointerdown = (e) => {
    adrag = true;
    try {
      ac.setPointerCapture(e.pointerId);
    } catch (_) {}
    ac.classList.add('drag');
    setTime(minAt(e));
  };
  ac.onpointermove = (e) => {
    if (adrag) {
      const m = minAt(e);
      if (m != S.TM) setTime(m);
    }
  };
  ac.onpointerup = ac.onpointercancel = () => {
    adrag = false;
    ac.classList.remove('drag');
    urlSoon();
  };
  $('arcr').onclick = () => setTime(null);
}
