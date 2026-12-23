/* Thiên văn + múi giờ — port nguyên văn từ trang gốc (public/legacy.html)
 * để số liệu khớp chính xác với sunset.nghiacn.cloud. */

export const CITIES = [
  { k: 'hanoi', n: 'Hà Nội', lat: 21.03, lon: 105.85, tz: 'Asia/Ho_Chi_Minh' },
  { k: 'hcm', n: 'TP.HCM', lat: 10.82, lon: 106.63, tz: 'Asia/Ho_Chi_Minh' },
  { k: 'tokyo', n: 'Tokyo', lat: 35.68, lon: 139.69, tz: 'Asia/Tokyo' },
  { k: 'london', n: 'London', lat: 51.51, lon: -0.13, tz: 'Europe/London' },
  { k: 'reykjavik', n: 'Reykjavík', lat: 64.15, lon: -21.94, tz: 'Atlantic/Reykjavik' },
  { k: 'sydney', n: 'Sydney', lat: -33.87, lon: 151.21, tz: 'Australia/Sydney' },
];

export const R = Math.PI / 180;
export const MS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

export const cl = (v, a, b) => Math.max(a, Math.min(b, v));
export const f1 = (v) => Math.round(v * 10) / 10;
export const fmt = (m) => {
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
};
export const dur = (m) => {
  m = Math.round(Math.abs(m));
  const h = Math.floor(m / 60);
  return (h ? h + ' giờ ' : '') + (m % 60) + ' phút';
};
/** Độ dài ngắn gọn (dùng trong ô thống kê 3D): "13g 05p" */
export const durShort = (m) => {
  m = Math.round(Math.abs(m));
  return Math.floor(m / 60) + 'g ' + String(m % 60).padStart(2, '0') + 'p';
};
export const dateOf = (d) => {
  let i = 11;
  while (MS[i] >= d) i--;
  return d - MS[i] + '/' + (i + 1);
};
export const esc = (s) =>
  String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* ---- Múi giờ (có giờ mùa hè) ---- */
const DTF = {},
  OFF = {};
export function parts(tz, ms) {
  const f =
    DTF[tz] ||
    (DTF[tz] = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
    }));
  const p = {};
  f.formatToParts(ms).forEach((x) => {
    if (x.type != 'literal') p[x.type] = +x.value;
  });
  p.hour %= 24;
  return p;
}
export function okTz(tz) {
  try {
    if (!tz) return false;
    parts(tz, Date.now());
    return true;
  } catch (e) {
    return false;
  }
}
export const DEV_TZ = (() => {
  const t = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return okTz(t) ? t : 'UTC';
})();
/** Độ lệch múi giờ (giờ) của từng ngày 1..365 trong năm Y, lấy mẫu lúc giữa trưa mặt trời. */
export function offsets(tz, lon, Y) {
  const k = tz + '|' + lon + '|' + Y;
  if (OFF[k]) return OFF[k];
  const o = [];
  for (let d = 1; d <= 365; d++) {
    const ms = Date.UTC(Y, 0, d, 12) - (lon / 15) * 36e5,
      p = parts(tz, ms);
    o.push((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 6e4) * 6e4) / 36e5);
  }
  return (OFF[k] = o);
}
export const gmt = (h) => {
  const s = h < 0 ? '-' : '+',
    a = Math.abs(h),
    m = Math.round((a % 1) * 60);
  return 'GMT' + s + Math.floor(a) + (m ? ':' + String(m).padStart(2, '0') : '');
};

/* ---- Thiên văn ---- */
export function decl(d) {
  const g = ((2 * Math.PI) / 365) * (d - 1);
  return {
    eq: 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g)),
    de:
      0.006918 -
      0.399912 * Math.cos(g) +
      0.070257 * Math.sin(g) -
      0.006758 * Math.cos(2 * g) +
      0.000907 * Math.sin(2 * g) -
      0.002697 * Math.cos(3 * g) +
      0.00148 * Math.sin(3 * g),
  };
}
/** Giờ mọc/lặn (phút địa phương) cho góc thiên đỉnh zen (mặc định 90.833° = mọc/lặn chuẩn). */
export function sun(lat, lon, tz, d, zen) {
  const { eq, de } = decl(d),
    c = Math.cos((zen || 90.833) * R) / (Math.cos(lat * R) * Math.cos(de)) - Math.tan(lat * R) * Math.tan(de);
  const noon = 720 - 4 * lon - eq + tz * 60;
  if (c > 1) return { rise: noon, set: noon, p: 'night' };
  if (c < -1) return { rise: noon - 720, set: noon + 720, p: 'day' };
  const ha = Math.acos(c) / R;
  return { rise: noon - 4 * ha, set: noon + 4 * ha, p: '' };
}
/** Độ cao (el) và phương vị (az, từ Bắc theo chiều kim đồng hồ) tại phút `min` giờ địa phương. */
export function pos(lat, lon, tz, d, min) {
  const { eq, de } = decl(d),
    ha = ((min + eq + 4 * lon - 60 * tz) / 4 - 180) * R,
    la = lat * R;
  const el = Math.asin(Math.sin(la) * Math.sin(de) + Math.cos(la) * Math.cos(de) * Math.cos(ha)) / R;
  const az = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(la) - Math.tan(de) * Math.cos(la)) / R + 540) % 360;
  return { el, az };
}
export const DIRS = ['Bắc', 'Đông Bắc', 'Đông', 'Đông Nam', 'Nam', 'Tây Nam', 'Tây', 'Tây Bắc'];
export const dir = (a) => DIRS[Math.round(a / 45) % 8];

export function series(loc, lat) {
  const Y = parts(loc.tz, Date.now()).year,
    TZ = offsets(loc.tz, loc.lon, Y),
    o = { TZ, S: [], AR: [], CR: [], CS: [], P: [] };
  for (let d = 1; d <= 365; d++) {
    const a = sun(lat, loc.lon, TZ[d - 1], d),
      c = sun(lat, loc.lon, TZ[d - 1], d, 96);
    o.S.push(a.set);
    o.AR.push(a.rise);
    o.CR.push(c.rise);
    o.CS.push(c.set);
    o.P.push(a.p);
  }
  return o;
}

/** Vector hướng mặt trời trong cảnh 3D: x = Đông, y = lên, -z = Bắc. */
export function sunDir(el, az) {
  const e = el * R,
    a = az * R,
    c = Math.cos(e);
  return { x: Math.sin(a) * c, y: Math.sin(e), z: -Math.cos(a) * c };
}
