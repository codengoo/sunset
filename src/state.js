/* Trạng thái dùng chung giữa cảnh 3D, biểu đồ và giao diện.
 * Đọc/ghi URL giống hệt trang gốc (c, ll, tz, lat, d, r, cmp, rise, mk, t). */
import { CITIES, DEV_TZ, MS, cl, fmt, okTz, parts, series } from './astro.js';

export const S = {
  LOC: CITIES[0],
  LAT: CITIES[0].lat,
  CMP: null,
  RISE: false,
  MK: true,
  SEL: null,
  RA: 1,
  RB: 365,
  TM: null, // phút trong ngày do người dùng chọn; null = theo giờ hiện tại / giờ lặn
  TODAY: 1,
  NOWM: 0,
  Y: 2026,
  D: null, // series của LOC tại LAT
  D2: null, // series của thành phố so sánh
};

/* ---- Đọc URL ---- */
(function () {
  const q = new URLSearchParams(location.search),
    c = CITIES.find((x) => x.k == q.get('c'));
  if (c) S.LOC = c;
  else {
    const ll = (q.get('ll') || '').split(',').map(Number);
    if (ll.length == 2 && ll.every(isFinite) && Math.abs(ll[0]) <= 89 && Math.abs(ll[1]) <= 180) {
      const tz = q.get('tz');
      S.LOC = { k: null, n: 'Vị trí được chia sẻ', lat: ll[0], lon: ll[1], tz: okTz(tz) ? tz : DEV_TZ };
    }
  }
  S.LAT = S.LOC.lat;
  const la = parseFloat(q.get('lat'));
  if (isFinite(la)) S.LAT = cl(la, -66, 66);
  const d = parseInt(q.get('d'), 10);
  if (d >= 1 && d <= 365) S.SEL = d;
  const r = (q.get('r') || '').split('-').map(Number);
  if (r.length == 2 && r[0] >= 1 && r[1] <= 365 && r[0] <= r[1]) {
    S.RA = r[0];
    S.RB = r[1];
  }
  S.CMP = CITIES.find((x) => x.k == q.get('cmp') && x !== S.LOC) || null;
  S.RISE = q.get('rise') == '1';
  S.MK = q.get('mk') != '0';
  const t = /^(\d\d):(\d\d)$/.exec(q.get('t') || '');
  if (t) S.TM = cl(+t[1] * 60 + +t[2], 0, 1439);
})();

/* ---- Ghi URL (trễ 250ms) ---- */
let ut;
export function urlSoon() {
  clearTimeout(ut);
  ut = setTimeout(writeUrl, 250);
}
export function urlNow() {
  clearTimeout(ut);
  writeUrl();
}
function writeUrl() {
  const { LOC, LAT, SEL, TODAY, RA, RB, CMP, RISE, MK, TM } = S,
    q = new URLSearchParams();
  if (LOC.k) q.set('c', LOC.k);
  else {
    q.set('ll', LOC.lat.toFixed(3) + ',' + LOC.lon.toFixed(3));
    q.set('tz', LOC.tz);
  }
  if (LAT != LOC.lat) q.set('lat', LAT);
  if (SEL != TODAY) q.set('d', SEL);
  if (RA != 1 || RB != 365) q.set('r', RA + '-' + RB);
  if (CMP) q.set('cmp', CMP.k);
  if (RISE) q.set('rise', '1');
  if (!MK) q.set('mk', '0');
  if (TM != null) q.set('t', fmt(Math.round(TM)));
  try {
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
  } catch (e) {}
}

export function now() {
  const p = parts(S.LOC.tz, Date.now());
  S.Y = p.year;
  S.TODAY = Math.min(365, MS[p.month - 1] + p.day);
  S.NOWM = p.hour * 60 + p.minute;
}

/** Tính lại chuỗi số liệu cả năm (gọi khi đổi thành phố / vĩ độ / so sánh). */
export function recompute() {
  const prev = S.TODAY;
  now();
  if (S.SEL == null || S.SEL == prev) S.SEL = S.TODAY;
  S.D = series(S.LOC, S.LAT);
  S.D2 = S.CMP ? series(S.CMP, S.CMP.lat) : null;
}

/** Giờ đang xem: giờ người dùng chọn, hoặc bây giờ (hôm nay), hoặc giờ lặn (ngày khác). */
export function arcTime() {
  const { TM, SEL, TODAY, NOWM, D } = S;
  return TM != null ? TM : SEL == TODAY ? NOWM : D.P[SEL - 1] ? 720 : Math.round(D.S[SEL - 1]);
}

/* ---- Pub/sub: 'all' (dữ liệu đổi), 'day', 'time', 'range' ---- */
const subs = [];
export function on(fn) {
  subs.push(fn);
}
export function emit(kind) {
  for (const fn of subs) fn(kind);
  urlSoon();
}

/* ---- Hành động ---- */
export function setDay(d) {
  S.SEL = cl(d, 1, 365);
  emit('day');
}
export function setTime(m) {
  S.TM = m == null ? null : cl(m, 0, 1439.99);
  emit('time');
}
export function setLat(v) {
  S.LAT = +v;
  recompute();
  emit('all');
}
export function pickCity(c) {
  S.LOC = c;
  S.LAT = c.lat;
  if (S.CMP === c) S.CMP = null;
  recompute();
  emit('all');
}
export function setRange(m, d) {
  if (m == 'a') S.RA = cl(d, 1, S.RB);
  else S.RB = cl(d, S.RA, 365);
  emit('range');
}
