/* Biểu đồ giờ lặn/mọc cả năm — port từ trang gốc (draw/sel/updRange/tipAt + kéo thả). */
import { MS, cl, dateOf, esc, f1, fmt } from '../astro.js';
import { S, emit, setDay, setRange } from '../state.js';
import { C_CMP, C_DAY, C_GRID, C_INK, C_MUTED, C_NIGHT, C_RISE, C_SET, C_SHADE, C_TWI, G } from './theme.js';

const $ = (id) => document.getElementById(id);
const yy = (m) => G.T + (m / 1440) * (G.B - G.T);
const xd = (d) => G.L + (d - 0.5) * G.cw;

function band(lo, hi, col) {
  const P = [];
  for (let d = 1; d <= 365; d++) {
    const f = cl(lo[d - 1], 0, 1440),
      t = Math.max(f, cl(hi[d - 1], 0, 1440));
    P.push([d == 1 ? G.L : d == 365 ? G.Rr : xd(d), f, t]);
  }
  return `<path fill="${col}" d="M${P.map((p) => f1(p[0]) + ' ' + f1(yy(p[1]))).join('L')}L${P.reverse()
    .map((p) => f1(p[0]) + ' ' + f1(yy(p[2])))
    .join('L')}Z"/>`;
}
const line = (A, col, w, dash) =>
  `<path d="M${A.map((v, i) => f1(xd(i + 1)) + ' ' + f1(yy(cl(v, 0, 1440)))).join('L')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round"${
    dash ? ` stroke-dasharray="${dash}"` : ''
  }/>`;
function marks() {
  const n = S.LAT >= 0 ? ['Xuân phân', 'Hạ chí', 'Thu phân', 'Đông chí'] : ['Thu phân', 'Đông chí', 'Xuân phân', 'Hạ chí'];
  return [
    [3, 20],
    [6, 21],
    [9, 23],
    [12, 21],
  ]
    .map(([mo, da], i) => {
      const d = MS[mo - 1] + da,
        x = Math.round(xd(d)) + 0.5,
        end = x > G.Rr - 90;
      return `<line x1="${x}" x2="${x}" y1="${G.T}" y2="${G.B}" stroke="${C_INK}" stroke-opacity=".4" stroke-dasharray="2 3"/><text x="${end ? x - 4 : x + 4}" y="${
        G.T + 13 + (G.NARROW ? i : i % 2) * 14
      }" text-anchor="${end ? 'end' : 'start'}" font-size="${G.NARROW ? 10 : 11}" fill="rgba(255,255,255,.78)">${n[i]} ${dateOf(d)}</text>`;
    })
    .join('');
}

/** Vẽ lại toàn bộ biểu đồ (đổi dữ liệu, kích thước, bật/tắt lớp). */
export function drawYear() {
  const { D, D2, MK, RISE, CMP, TODAY } = S;
  const cv = $('cv'),
    pw = cv.parentElement.clientWidth;
  if (!pw) return; // bảng đang ẩn: vẽ khi mở
  G.W = Math.max(240, Math.round(pw));
  G.NARROW = G.W < 480;
  G.L = G.NARROW ? 40 : 48;
  G.H = Math.max(300, Math.round(G.W * 0.55));
  G.Rr = G.W - (G.NARROW ? 12 : 10);
  G.B = G.H - 56;
  G.cw = (G.Rr - G.L) / 365;
  const { W, H, L, T, B, Rr } = G;
  cv.setAttribute('viewBox', `0 0 ${W} ${H}`);
  cv.setAttribute('width', W);
  cv.setAttribute('height', H);
  let g = `<rect x="${L}" y="${T}" width="${f1(Rr - L)}" height="${f1(B - T)}" fill="${C_NIGHT}"/>` + band(D.CR, D.AR, C_TWI) + band(D.S, D.CS, C_TWI) + band(D.AR, D.S, C_DAY);
  for (let h = 0; h <= 24; h += 6) {
    const gy = Math.round(yy(h * 60)) + 0.5;
    g += `<line x1="${L}" x2="${f1(Rr)}" y1="${gy}" y2="${gy}" stroke="${C_GRID}" shape-rendering="crispEdges"/><text x="${L - 6}" y="${f1(yy(h * 60) + 4)}" text-anchor="end">${String(h).padStart(2, '0')}:00</text>`;
  }
  MS.forEach((m, i) => (g += `<text x="${f1(L + (m + 15) * G.cw)}" y="${B + 18}" text-anchor="middle">${G.NARROW ? i + 1 : 'T' + (i + 1)}</text>`));
  if (MK) g += marks();
  if (D2) {
    g += line(D2.S, C_CMP, 2.5);
    if (RISE) g += line(D2.AR, C_CMP, 2, '6 4');
  }
  if (RISE) g += line(D.AR, C_RISE, 3);
  g += line(D.S, C_SET, 3.5);
  g += `<rect id="shL" y="${T}" height="${f1(B - T)}" fill="${C_SHADE}" fill-opacity=".62"/><rect id="shR" y="${T}" height="${f1(B - T)}" fill="${C_SHADE}" fill-opacity=".62"/>`;
  const tx = Math.round(xd(TODAY)) + 0.5;
  g += `<line x1="${tx}" x2="${tx}" y1="${T}" y2="${B}" stroke="${C_INK}" stroke-opacity=".4" stroke-dasharray="4 4"/>`;
  g += `<g id="hd" tabindex="0" role="slider" aria-label="Chọn ngày" aria-valuemin="1" aria-valuemax="365"><line y1="${T}" y2="${B}" stroke="transparent" stroke-width="18"/><line y1="${T}" y2="${B}" stroke="${C_INK}" stroke-opacity=".85" stroke-dasharray="4 4"/><circle id="hc" r="6" fill="#fff" stroke="${C_SET}" stroke-width="3"/></g>`;
  const by = B + 38;
  g +=
    `<line x1="${L}" x2="${f1(Rr)}" y1="${by}" y2="${by}" stroke="rgba(255,255,255,.16)" stroke-width="4" stroke-linecap="round"/>` +
    `<line id="rhit" y1="${by}" y2="${by}" stroke="transparent" stroke-width="18" data-g="m"/><line id="rseg" y1="${by}" y2="${by}" stroke="#ff7a3d" stroke-width="4" stroke-linecap="round" data-g="m"/>` +
    `<circle id="ga" cy="${by}" r="${G.NARROW ? 9 : 7}" fill="#fff" stroke="#ff7a3d" stroke-width="3" data-g="a" tabindex="0" role="slider" aria-label="Ngày bắt đầu khoảng"/>` +
    `<circle id="gb" cy="${by}" r="${G.NARROW ? 9 : 7}" fill="#fff" stroke="#ff7a3d" stroke-width="3" data-g="b" tabindex="0" role="slider" aria-label="Ngày kết thúc khoảng"/>`;
  const hadFocus = document.activeElement && cv.contains(document.activeElement) ? document.activeElement.id : null;
  cv.innerHTML = g;
  $('hd').onkeydown = keyDay;
  $('ga').onkeydown = $('gb').onkeydown = keyRange;
  if (hadFocus && $(hadFocus)) $(hadFocus).focus();

  const it = (c, t, ln) => `<span><i style="background:${c}${ln ? ';height:4px' : ''}"></i>${t}</span>`;
  $('leg').innerHTML =
    it(C_DAY, 'Ban ngày') +
    it(C_TWI, 'Chạng vạng') +
    it(C_NIGHT, 'Ban đêm') +
    it(C_SET, 'Giờ lặn', 1) +
    (RISE ? it(C_RISE, 'Giờ mọc', 1) : '') +
    (D2 ? it(C_CMP, esc(CMP.n) + (RISE ? ' (lặn; mọc nét đứt)' : ' (lặn)') + ' · giờ địa phương', 1) : '') +
    (MK ? '<span><i style="background:repeating-linear-gradient(90deg,rgba(255,255,255,.7) 0 2px,transparent 2px 5px);height:2px"></i>Mốc mùa</span>' : '');
  updRange();
  selYear();
}

/** Cập nhật tay nắm ngày đang chọn. */
export function selYear() {
  const hd = $('hd');
  if (!hd) return;
  const d = S.SEL,
    s = S.D.S[d - 1];
  hd.setAttribute('transform', `translate(${f1(xd(d))},0)`);
  $('hc').setAttribute('cy', f1(yy(cl(s, 0, 1440))));
  hd.setAttribute('aria-valuenow', d);
  hd.setAttribute('aria-valuetext', dateOf(d) + ', lặn lúc ' + fmt(s));
}

export function updRange() {
  const { RA, RB, D, Y } = S;
  if (!$('shL')) return;
  const full = RA == 1 && RB == 365,
    a = xd(RA) - G.cw / 2,
    b = xd(RB) + G.cw / 2;
  const sL = $('shL'),
    sR = $('shR');
  sL.setAttribute('x', G.L);
  sL.setAttribute('width', full ? 0 : f1(Math.max(0, a - G.L)));
  sR.setAttribute('x', f1(b));
  sR.setAttribute('width', full ? 0 : f1(Math.max(0, G.Rr - b)));
  ['rseg', 'rhit'].forEach((i) => {
    $(i).setAttribute('x1', f1(xd(RA)));
    $(i).setAttribute('x2', f1(xd(RB)));
  });
  $('ga').setAttribute('cx', f1(xd(RA)));
  $('gb').setAttribute('cx', f1(xd(RB)));
  $('ga').setAttribute('aria-valuenow', RA);
  $('ga').setAttribute('aria-valuetext', dateOf(RA));
  $('gb').setAttribute('aria-valuenow', RB);
  $('gb').setAttribute('aria-valuetext', dateOf(RB));
  const sl = D.S.slice(RA - 1, RB),
    mn = Math.min(...sl),
    mx = Math.max(...sl),
    avg = sl.reduce((s, v) => s + v, 0) / sl.length;
  $('rng').innerHTML = full
    ? `<span><b>Cả năm ${Y}</b></span><span>Kéo hai nút tròn dưới biểu đồ để chọn khoảng ngày</span>`
    : `<span><b>${dateOf(RA)} → ${dateOf(RB)}</b> · ${RB - RA + 1} ngày</span><button class="tg" id="rAll">Xem cả năm</button>`;
  if ($('rAll'))
    $('rAll').onclick = () => {
      S.RA = 1;
      S.RB = 365;
      emit('range');
    };
  $('ystats').innerHTML = [
    ['Lặn sớm nhất', fmt(mn), dateOf(RA + sl.indexOf(mn))],
    ['Lặn muộn nhất', fmt(mx), dateOf(RA + sl.indexOf(mx))],
    ['Trung bình', fmt(avg), 'chênh ' + Math.round(mx - mn) + ' phút'],
  ]
    .map((s) => `<div class="yst">${s[0]}<b>${s[1]}</b><small>${s[2]}</small></div>`)
    .join('');
}

function tipAt(d) {
  const { D, D2, RISE, CMP } = S,
    tip = $('tip'),
    s = D.S[d - 1];
  let h = `<b>${dateOf(d)}</b> · lặn ${fmt(s)}` + (RISE ? ` · mọc ${fmt(D.AR[d - 1])}` : '');
  if (D2) h += `<br>${esc(CMP.n)}: lặn ${fmt(D2.S[d - 1])}` + (RISE ? ` · mọc ${fmt(D2.AR[d - 1])}` : '');
  tip.innerHTML = h;
  tip.style.display = 'block';
  const tw = tip.offsetWidth,
    th = tip.offsetHeight,
    x = xd(d),
    y = yy(cl(s, 0, 1440));
  tip.style.left = (x + 12 + tw > G.W ? x - 12 - tw : x + 12) + 'px';
  tip.style.top = Math.max(0, y - th - 10) + 'px';
}
const hideTip = () => ($('tip').style.display = 'none');
function dayAt(e) {
  const r = $('cv').getBoundingClientRect();
  return cl(Math.floor((e.clientX - r.left - G.L) / G.cw) + 1, 1, 365);
}
const keyStep = (e) => ({ ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageDown: -7, PageUp: 7 })[e.key];
function keyDay(e) {
  const st = keyStep(e);
  let d = S.SEL;
  if (st) d = cl(S.SEL + st, 1, 365);
  else if (e.key == 'Home') d = 1;
  else if (e.key == 'End') d = 365;
  else return;
  e.preventDefault();
  setDay(d);
  tipAt(d);
}
function keyRange(e) {
  const m = e.target.dataset.g,
    v = m == 'a' ? S.RA : S.RB,
    st = keyStep(e);
  let d;
  if (st) d = v + st;
  else if (e.key == 'Home') d = 1;
  else if (e.key == 'End') d = 365;
  else return;
  e.preventDefault();
  setRange(m, d);
}

export function initYearChart() {
  const cv = $('cv');
  let mode = null,
    moff = 0;
  cv.onpointerdown = (e) => {
    const g = e.target.dataset && e.target.dataset.g,
      y = e.clientY - cv.getBoundingClientRect().top,
      d = dayAt(e);
    if (g) {
      mode = g;
      if (g == 'm') moff = d - S.RA;
    } else if (y > G.B + 24) {
      mode = Math.abs(d - S.RA) <= Math.abs(d - S.RB) ? 'a' : 'b';
      setRange(mode, d);
    } else {
      mode = 'd';
      setDay(d);
      tipAt(d);
    }
    try {
      cv.setPointerCapture(e.pointerId);
    } catch (_) {}
    cv.classList.add('drag');
    if (mode != 'd') hideTip();
  };
  cv.onpointermove = (e) => {
    const r = cv.getBoundingClientRect(),
      px = e.clientX - r.left,
      py = e.clientY - r.top,
      d = dayAt(e);
    if (mode == 'd') {
      if (d != S.SEL) setDay(d);
      tipAt(d);
    } else if (mode == 'a' || mode == 'b') setRange(mode, d);
    else if (mode == 'm') {
      const w = S.RB - S.RA;
      S.RA = cl(d - moff, 1, 365 - w);
      S.RB = S.RA + w;
      emit('range');
    } else if (px < G.L || px > G.Rr || py > G.B) hideTip();
    else tipAt(d);
  };
  cv.onpointerup = cv.onpointercancel = () => {
    mode = null;
    cv.classList.remove('drag');
  };
  cv.onpointerleave = () => {
    if (!mode) hideTip();
  };
  cv.ondblclick = (e) => {
    if (e.clientY - cv.getBoundingClientRect().top <= G.B) {
      setDay(S.TODAY);
      hideTip();
    }
  };
}
