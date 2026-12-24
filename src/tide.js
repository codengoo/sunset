/* Thuỷ triều thiên văn (mô hình điều hoà đơn giản, không phụ thuộc three.js).
 *
 * Mực nước biển = Σ f·A·cos(V − g) của 6 sóng triều chính:
 *   M2 (bán nhật mặt trăng), S2 (bán nhật mặt trời), N2 (elip mặt trăng),
 *   K1, O1, P1 (nhật triều theo độ xích vĩ mặt trăng / mặt trời).
 * Góc thiên văn V tính theo kinh độ trung bình mặt trăng (s), mặt trời (h), cận điểm mặt trăng (p) và
 * góc giờ mặt trời trung bình tại kinh độ thành phố → pha phụ thuộc vị trí thật của mặt trăng/mặt trời:
 *   - M2 và S2 cùng pha quanh trăng mới / trăng tròn (nước cường), ngược pha quanh trăng bán nguyệt (nước kém);
 *     S2 trễ hơn M2 ~25° nên cường thật rơi sau sóc/vọng 1–2 ngày (như "tuổi triều" ngoài thực tế).
 *   - Hệ số nút f (chu kỳ 18.6 năm của nút mặt trăng) cho M2, K1, O1.
 * Biên độ chọn cho một bờ biển triều hỗn hợp thiên bán nhật: nước cường ≈ ±0.8–1.2 m (biên độ 1.7–2.0 m), nước kém ≈ ±0.35–0.5 m.
 *
 * API DÙNG CHUNG (worker thuyền, lặn biển, phao… dùng các hàm này, đừng tự tính lại):
 *   getSeaLevel(t?)  → mực nước tĩnh (m, so với mặt biển trung bình y = 0 của cảnh). Chưa gồm sóng.
 *       t bỏ trống: giờ đang xem (thanh trượt Giờ/Ngày, tua nhanh); t < 1441: phút trong ngày đang chọn;
 *       t lớn: mốc thời gian Unix ms.
 *   getTideInfo()    → { level, rate, rising, highs, lows, curve, min, max, range, moonAge, moonPhase, illum,
 *                        springK, spring, next } cho ngày + giờ đang chọn (xem ghi chú ở hàm).
 *   Trong cảnh 3D còn có (src/scene/tide.js): SEA (uniform {value} mực nước đang hiển thị, đã làm mượt),
 *   waterHeightAt(x, z) = mực triều + độ cao sóng Gerstner tại (x, z) → để vật nổi (thuyền, phao) bám mặt nước. */
import { S, arcTime } from './state.js';

const D2R = Math.PI / 180,
  J2000 = Date.UTC(2000, 0, 1, 12);

/* [tên, biên độ m, độ trễ pha g°, hệ số V: (T, h, s, p, hằng số °), kiểu hệ số nút] */
const CONS = [
  ['M2', 0.48, 62, [2, 2, -2, 0, 0], 'M2'],
  ['S2', 0.2, 87, [2, 0, 0, 0, 0], ''],
  ['N2', 0.095, 44, [2, 2, -3, 1, 0], 'M2'],
  ['K1', 0.2, 32, [1, 1, 0, 0, 90], 'K1'],
  ['O1', 0.145, 22, [1, 1, -2, 0, -90], 'O1'],
  ['P1', 0.065, 30, [1, -1, 0, 0, -90], ''],
];

/** Mốc ms (UTC) của phút `m` trong ngày `d` (1..365) năm đang xem, theo múi giờ thành phố */
export function tideMs(m, d = S.SEL) {
  const tz = S.D ? S.D.TZ[d - 1] : 0;
  return Date.UTC(S.Y, 0, d) + (m - tz * 60) * 6e4;
}

/** Mực nước triều (m) tại thời điểm Unix ms `ms`, kinh độ `lon` (mặc định thành phố đang xem) */
export function tideAt(ms, lon = S.LOC.lon) {
  const d = (ms - J2000) / 864e5,
    s = 218.3165 + 13.17639648 * d,
    h = 280.4661 + 0.98564736 * d,
    p = 83.3532 + 0.11140353 * d,
    N = (125.0445 - 0.05295377 * d) * D2R,
    ut = (((ms / 36e5) % 24) + 24) % 24,
    T = 15 * ut + lon - 180, // góc giờ mặt trời trung bình tại kinh độ địa phương
    F = { M2: 1 - 0.037 * Math.cos(N), K1: 1.006 + 0.115 * Math.cos(N), O1: 1.009 + 0.187 * Math.cos(N), '': 1 };
  let z = 0;
  for (const [, A, g, [a, b, c, e, k], f] of CONS) z += F[f] * A * Math.cos((a * T + b * h + c * s + e * p + k - g) * D2R);
  return z;
}

/** Mực nước biển tĩnh (m). Xem ghi chú API ở đầu file. */
export function getSeaLevel(t) {
  if (!S.D) return 0;
  if (t == null) t = arcTime();
  return tideAt(t < 1441 ? tideMs(t) : t);
}

/* ---- thông tin trong ngày (lưu đệm theo ngày + thành phố) ---- */
let cache = null;
function dayInfo() {
  const key = S.Y + '|' + S.SEL + '|' + S.LOC.lon + '|' + (S.D && S.D.TZ[S.SEL - 1]);
  if (cache && cache.key == key) return cache;
  const STEP = 10,
    curve = [],
    at = (m) => getSeaLevel(m);
  for (let m = 0; m <= 1440; m += STEP) curve.push(at(m));
  // đỉnh / chân triều: lấy mẫu 5 phút rồi khớp parabol
  const highs = [],
    lows = [];
  let a = at(-5),
    b = at(0);
  for (let m = 5; m <= 1445; m += 5) {
    const c = at(m),
      mid = m - 5;
    if (mid >= 0 && mid < 1440 && ((b >= a && b > c) || (b <= a && b < c))) {
      const den = a - 2 * b + c,
        off = den ? (2.5 * (a - c)) / den : 0, // = 0.5·(a−c)/den·5
        mm = mid + Math.max(-5, Math.min(5, off)),
        hh = b - ((a - c) * (a - c)) / (8 * den || 1);
      (b > a ? highs : lows).push({ m: mm, h: den ? hh : b });
    }
    a = b;
    b = c;
  }
  let min = Infinity,
    max = -Infinity;
  for (const v of curve) (min = Math.min(min, v)), (max = Math.max(max, v));
  // pha mặt trăng (kinh độ trung bình): 0 = trăng mới, 180 = trăng tròn
  const d = (tideMs(720) - J2000) / 864e5,
    el = (((218.3165 + 13.17639648 * d - (280.4661 + 0.98564736 * d) + 6.289 * Math.sin((134.963 + 13.064993 * d) * D2R)) % 360) + 360) % 360,
    springK = Math.cos(2 * (el - 25) * D2R), // +1 cường (1–2 ngày sau sóc/vọng), −1 kém
    PH = ['Trăng mới', 'Trăng lưỡi liềm đầu tháng', 'Trăng bán nguyệt đầu tháng', 'Trăng khuyết đầu tháng', 'Trăng tròn', 'Trăng khuyết cuối tháng', 'Trăng bán nguyệt cuối tháng', 'Trăng lưỡi liềm cuối tháng'];
  return (cache = {
    key,
    curve,
    step: STEP,
    highs,
    lows,
    min,
    max,
    range: max - min,
    moonAge: (el / 360) * 29.53,
    moonPhase: PH[Math.round(el / 45) % 8],
    illum: (1 - Math.cos(el * D2R)) / 2,
    springK,
    spring: springK > 0.55 ? 'Nước cường' : springK < -0.55 ? 'Nước kém' : Math.sin(2 * (el - 25) * D2R) < 0 ? 'Nước lớn dần' : 'Nước nhỏ dần',
  });
}

/** Thông tin triều cho ngày + giờ đang xem:
 *  level (m, mực hiện tại), rate (m/giờ, dương = đang lên), rising,
 *  highs / lows: [{ m: phút trong ngày, h: m }] các lần nước lớn / nước ròng trong ngày,
 *  curve: mực nước mỗi 10 phút 00:00→24:00 (145 giá trị), min, max, range,
 *  moonAge (ngày), moonPhase (tên), illum (0..1), springK (+1 cường … −1 kém), spring (tên),
 *  next: lần đổi con nước kế tiếp { type: 'high'|'low', m, h } hoặc null. */
export function getTideInfo() {
  const I = dayInfo(),
    t = S.D ? arcTime() : 0,
    level = getSeaLevel(t),
    rate = (getSeaLevel(t + 5) - getSeaLevel(t - 5)) * 6;
  const ev = [...I.highs.map((e) => ({ ...e, type: 'high' })), ...I.lows.map((e) => ({ ...e, type: 'low' }))].sort((a, b) => a.m - b.m);
  return { ...I, level, rate, rising: rate > 0, next: ev.find((e) => e.m > t) || null };
}
