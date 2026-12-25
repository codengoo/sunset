/* Tàu hỏa Hòn Tây – Bản Mây – Hoàng Hôn: dữ liệu + hình học thuần (không three), đọc từ routes-plan.js.
 *  - TRK.main (RAIL 2 982 m), TRK.spur (ghi rẽ trên Cầu Tây + RAIL_SPUR 987 m tới bãi ray hàng nhà máy),
 *    TRK.loop (đường đón gửi thứ hai ở Ga Bản Mây), TRK.freight (đường chạy của tàu hàng: bãi hàng -> nhánh -> ghi -> đường lánh trên Cầu Tây).
 *  - Phân đoạn tuyến (cầu cạn / cầu dây văng / nền đào-đắp / cầu vòm + dầm hộp / kè) theo s, trụ cầu cạn, khung toạ độ Cầu Tây và Cầu Mây.
 *  - Lịch chạy: vị trí tàu là hàm thuần của đồng hồ chung (paxAt / freightAt) — vùng 'train' cập nhật thưa vẫn đúng chỗ.
 * Quy ước: y của polyline là mặt ray (TOR). d > 0 = bên trái hướng đi (n = (tz, -tx)): Cầu Tây = phía đông bắc (ô tô), Cầu Mây = phía bắc (ray). */
import { RAIL, RAIL_SPUR, ROADS, STATIONS, BRIDGES, cumLen } from './routes-plan.js';
import { COAST_LOOP } from './mtntrails.js';

/** Cao độ theo mặt ray (TOR) */
export const Y = {
  sleeper: -0.172, // mặt tà vẹt (ray UIC60 cao 172 mm)
  ballast: -0.2, // mặt đá ba lát / lối đi trên cầu
  deck: -0.75, // mặt bản dầm (đáy máng ba lát)
  platform: 0.95, // mặt sân ga (bậc lên toa 0.15 m)
  floor: 1.1, // sàn toa
};
export const GAUGE = 1.435;

/* ---------------- tuyến ---------------- */
function mkTrack(P, id) {
  const S = cumLen(P),
    L = S[S.length - 1],
    n = P.length;
  const at = (s, o = {}) => {
    s = Math.max(0, Math.min(L, s));
    let lo = 1,
      hi = n - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (S[m] < s) lo = m + 1;
      else hi = m;
    }
    const a = P[lo - 1],
      b = P[lo],
      l = S[lo] - S[lo - 1] || 1,
      k = (s - S[lo - 1]) / l;
    o.x = a[0] + (b[0] - a[0]) * k;
    o.z = a[1] + (b[1] - a[1]) * k;
    o.y = a[2] + (b[2] - a[2]) * k;
    o.tx = (b[0] - a[0]) / l;
    o.tz = (b[1] - a[1]) / l;
    o.g = (b[2] - a[2]) / l; // dốc
    o.i = lo;
    return o;
  };
  // lưới tra gần nhất (ô 24 m)
  const C = 24,
    G = new Map();
  for (let i = 1; i < n; i++) {
    const a = P[i - 1],
      b = P[i],
      i0 = Math.floor((Math.min(a[0], b[0]) - 14) / C),
      i1 = Math.floor((Math.max(a[0], b[0]) + 14) / C),
      j0 = Math.floor((Math.min(a[1], b[1]) - 14) / C),
      j1 = Math.floor((Math.max(a[1], b[1]) + 14) / C);
    for (let ii = i0; ii <= i1; ii++)
      for (let jj = j0; jj <= j1; jj++) {
        const k = ii * 100003 + jj;
        (G.get(k) || G.set(k, []).get(k)).push(i);
      }
  }
  const _q = { s: 0, d: 0, y: 0, ad: 1e9 };
  /** gần nhất trong 14 m: { s, d (có dấu, + bên trái), y, ad } hoặc null (đối tượng dùng lại) */
  const near = (x, z) => {
    const L2 = G.get(Math.floor(x / C) * 100003 + Math.floor(z / C));
    if (!L2) return null;
    let best = 1e9;
    for (const i of L2) {
      const a = P[i - 1],
        b = P[i],
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        l2 = dx * dx + dz * dz || 1,
        t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)),
        ex = x - a[0] - dx * t,
        ez = z - a[1] - dz * t,
        d = Math.hypot(ex, ez);
      if (d < best) {
        best = d;
        const l = Math.sqrt(l2);
        _q.s = S[i - 1] + t * l;
        // trái = n = (tz, -tx)
        _q.d = (ex * dz - ez * dx) / l >= 0 ? d : -d;
        _q.y = a[2] + (b[2] - a[2]) * t;
      }
    }
    if (best > 14) return null;
    _q.ad = best;
    return _q;
  };
  return { id, P, S, L, at, near };
}
const lerp = (a, b, k) => a + (b - a) * k;
const sm = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const main = mkTrack(RAIL, 'main');

/* Ghi rẽ nhánh hàng trên Cầu Tây: nhánh RAIL_SPUR bắt đầu ở s(cầu) = 330, lệch tây nam 4.5 m, chạy NGƯỢC về phía Hòn Tây.
 * Họng ghi C = giao của tim ray chính với đường kéo dài của đoạn đầu nhánh; nối bằng cung Bézier bậc hai (chân 30 m). */
const SPUR_JOIN = (() => {
  const a = RAIL_SPUR[0],
    b = RAIL_SPUR[1],
    ul = Math.hypot(b[0] - a[0], b[1] - a[1]),
    ux = (b[0] - a[0]) / ul,
    uz = (b[1] - a[1]) / ul;
  const q = main.near(a[0], a[1]);
  const p = main.at(q.s);
  // giao: p + t*(tx,tz) = a - k*(ux,uz)
  const det = p.tx * -uz - p.tz * -ux,
    rx = a[0] - p.x,
    rz = a[1] - p.z,
    t = (rx * -uz - rz * -ux) / det;
  const sC = q.s + t,
    C = main.at(sC);
  return { sC, C: [C.x, C.z], ux, uz, leg: 30 };
})();
/** đỉnh ray tối thiểu trong bãi ray nhà máy điện */
const YARD_TOR = 7.15;
const spurPts = (() => {
  const { sC, C, ux, uz, leg } = SPUR_JOIN,
    P0 = main.at(sC + leg),
    P2 = [C[0] + ux * leg, C[1] + uz * leg],
    out = [];
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      a = (1 - t) * (1 - t),
      b = 2 * t * (1 - t),
      c = t * t;
    out.push([a * P0.x + b * C[0] + c * P2[0], a * P0.z + b * C[1] + c * P2[1], 30.5]);
  }
  // nối vào RAIL_SPUR từ điểm 1 (P2 nằm trên đoạn 0–1); cao độ: theo RAIL_SPUR (đoạn đầu 30.5 -> 29.5)
  const a0 = RAIL_SPUR[0],
    a1 = RAIL_SPUR[1],
    l01 = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]),
    k = Math.max(0, ((P2[0] - a0[0]) * (a1[0] - a0[0]) + (P2[1] - a0[1]) * (a1[1] - a0[1])) / (l01 * l01));
  out[out.length - 1][2] = lerp(a0[2], a1[2], k);
  // trong bãi nhà máy (z < −60) đỉnh ray ≥ 7.15: ray chìm trong tấm bê tông nhô trên mặt nền +7.03 (nâng ≤ 0.15 m so với quy hoạch)
  for (let i = 1; i < RAIL_SPUR.length; i++) {
    const p = RAIL_SPUR[i].slice();
    if (p[1] < -58) p[2] = Math.max(p[2], YARD_TOR);
    out.push(p);
  }
  return out;
})();
const spur = mkTrack(spurPts, 'spur');

/* Ga Bản Mây (ga đi qua): đường đón gửi thứ hai phía nam (phía núi), lệch 4.6 m, hai ghi ở hai đầu */
const LOOP = { s0: 1058, s1: 1100, s2: 1172, s3: 1210, off: -4.6 };
const loopPts = (() => {
  const out = [];
  for (let s = LOOP.s0; s <= LOOP.s3 + 0.01; s += 2) {
    const p = main.at(s),
      k = s < LOOP.s1 ? sm(LOOP.s0, LOOP.s1, s) : s > LOOP.s2 ? 1 - sm(LOOP.s2, LOOP.s3, s) : 1,
      d = LOOP.off * k;
    out.push([p.x + p.tz * d, p.z - p.tx * d, p.y]);
  }
  return out;
})();
const loop = mkTrack(loopPts, 'loop');

/* Bãi ray nhà máy điện (nền +7 từ z = −60, khung bãi x −2972…−2952 của powersite.js LAYOUT.railYard):
 * đường cuối nhánh giữ đúng RAIL_SPUR (tới −2960, −125, dồn toa / đỗ); thêm đường dạt áp sân ga hàng (mép sân x = −2973, mặt sân +8.1):
 * tim x = −2971.3 (mép sân cách tim 1.7 m), rẽ khỏi nhánh ở s = YARD.sB bằng Bézier bậc ba, thẳng tới z = −123. Tàu hàng xếp dỡ ở đường dạt. */
const YARD = (() => {
  let sIn = 0;
  for (let s = spur.L - 80; s < spur.L; s += 0.25)
    if (spur.at(s).z <= -60.5) {
      sIn = s;
      break;
    }
  return { sIn, sB: sIn + 2, x: -2971.3, zS: -96, zE: -123 };
})();
const yardPts = (() => {
  const p0 = spur.at(YARD.sB),
    P0 = [p0.x, p0.z],
    P3 = [YARD.x, YARD.zS],
    P1 = [P0[0] + p0.tx * 15, P0[1] + p0.tz * 15],
    P2 = [P3[0], P3[1] + 15],
    out = [];
  const N = 20;
  for (let i = 0; i <= N; i++) {
    const t = i / N,
      a = (1 - t) ** 3,
      b = 3 * t * (1 - t) ** 2,
      c = 3 * t * t * (1 - t),
      d = t ** 3;
    out.push([a * P0[0] + b * P1[0] + c * P2[0] + d * P3[0], a * P0[1] + b * P1[1] + c * P2[1] + d * P3[1], lerp(p0.y, YARD_TOR, t)]);
  }
  for (let z = YARD.zS - 3; z >= YARD.zE - 0.01; z -= 3) out.push([YARD.x, z, YARD_TOR]);
  return out;
})();
const yard = mkTrack(yardPts, 'yard');
YARD.L = yard.L;
export { YARD };

/* Đường chạy tàu hàng: đường dạt ga hàng -> nhánh -> ghi -> tuyến chính tới đường lánh trên Cầu Tây (s = 455) */
const FREIGHT_HEAD = 455;
const freightPts = (() => {
  const out = yardPts.slice().reverse();
  for (let s = YARD.sB - 3; s > 0.5; s -= 3) {
    const p = spur.at(s);
    out.push([p.x, p.z, p.y]);
  }
  out.push(spurPts[0].slice());
  // spurPts[0] = P0 trên tuyến chính (s = sC + 30) -> tiếp tuyến chính về phía Núi Mây
  for (let s = SPUR_JOIN.sC + SPUR_JOIN.leg + 5; s <= FREIGHT_HEAD + 0.01; s += 5) {
    const p = main.at(s);
    out.push([p.x, p.z, p.y]);
  }
  return out;
})();
const freight = mkTrack(freightPts, 'freight');

export const TRK = { main, spur, loop, freight, yard };
export { SPUR_JOIN, LOOP };

/* ---------------- ga ---------------- */
const stOf = (id) => STATIONS.rail.find((s) => s.id == id);
/** s0..s1 trên tuyến chính; side: +1 = sân ga bên trái hướng đi (d > 0), -1 = bên phải */
export const STN = [
  { id: 'ht', name: stOf('ht').name, s0: 29.6, s1: 113.3, side: 1, end: 'start' },
  { id: 'bm', name: stOf('bm').name, s0: 1111.4, s1: 1207.2, side: 1 },
  // Hoàng Hôn: sân ga 66 m kết thúc 4 m trước trụ chặn cuối tuyến (đoạn thẳng nền cắt sau đường ven biển)
  { id: 'hh', name: stOf('hh').name, s0: main.L - 70, s1: main.L - 4, side: -1, end: 'end' },
];
for (const st of STN) st.mid = (st.s0 + st.s1) / 2;
/** sân ga: mép trong (sát ray) / mép ngoài (lệch ngang tính từ tim ray) */
export const PLAT = { inner: 1.72, outer: 6.6 };

/* ---------------- phân đoạn tuyến chính ---------------- */
const BW = BRIDGES[0],
  BMB = BRIDGES[1];
/** Cầu Tây: trục thẳng A -> B; sb = khoảng cách từ A; tim ray ở lệch 0 */
export const CW = (() => {
  const [ax, az] = BW.A,
    [bx, bz] = BW.B,
    L = Math.hypot(bx - ax, bz - az),
    ux = (bx - ax) / L,
    uz = (bz - az) / L;
  return {
    A: [ax, az],
    L,
    ux,
    uz,
    nx: uz, // trái = đông bắc
    nz: -ux,
    s0: main.near(ax, az).s, // s tuyến chính tại A (29.6)
    y: BW.deckY,
    cs: [75, 755], // phần dây văng (nhịp biên 180 + giữa 320 + biên 180)
    pylons: BW.pylonS, // 255, 575
    pylonTop: BW.pylonH, // đỉnh tháp +95
    road: [300, 640], // ô tô trên cầu (nhập ở 300, tách ở 640): mặt cầu đủ 17 m
    sw: -3.3, // mép tây nam (phía ray)
    neRail: 3.6, // mép đông bắc khi chỉ có ray (cầu dẫn ô tô riêng của worker đường bắt đầu từ +4.0)
    ne: 14.5, // mép đông bắc khi có ô tô
    roadC: 9.4, // tim phần xe chạy ô tô (lệch)
    median: [4.4, 5.2], // dải phân cách (worker đường dựng segs + rào)
    turnout: [310, 380, 392], // mở rộng mép tây nam cho ghi rẽ (6 m), vuốt về 380 -> 392
    swWide: -9.6,
    legs: [-5.6, 17.3], // tim hai chân tháp chữ H (mặt trong chân đông bắc ở +15.8, ngoài cầu dẫn ô tô)
  };
})();
/** toạ độ cầu Tây -> thế giới */
export const cwW = (sb, off) => [CW.A[0] + CW.ux * sb + CW.nx * off, CW.A[1] + CW.uz * sb + CW.nz * off];
export const cwLocal = (x, z) => {
  const dx = x - CW.A[0],
    dz = z - CW.A[1];
  return [dx * CW.ux + dz * CW.uz, dx * CW.nx + dz * CW.nz];
};
/** mép mặt cầu Tây tại sb: [tây nam, đông bắc] */
export function cwEdges(sb) {
  let sw = CW.sw,
    ne = CW.neRail;
  const [t0, t1, t2] = CW.turnout;
  if (sb >= t0 && sb <= t2) sw = sb <= t1 ? CW.swWide : lerp(CW.swWide, CW.sw, (sb - t1) / (t2 - t1));
  if (sb >= CW.road[0] && sb <= CW.road[1]) ne = CW.ne;
  return [sw, ne];
}

/** Cầu Mây đoạn chung: trục từ M (sa = 530) tới mố đảo chính B (sa = 1370.6); ray ở +4.5 (bắc), ô tô −3.5 (nam) */
export const CM = (() => {
  const [mx, mz] = BMB.M,
    [bx, bz] = BMB.B,
    L = Math.hypot(bx - mx, bz - mz),
    ux = (bx - mx) / L,
    uz = (bz - mz) / L;
  return {
    M: [mx, mz],
    L,
    ux,
    uz,
    nx: uz, // trái = bắc (phía ray)
    nz: -ux,
    sa0: BMB.axisS.merge, // 530
    sa1: BMB.axisS.merge + L, // 1370.6
    arch: BMB.axisS.arch, // 530..830
    channel: BMB.axisS.channel,
    rise: BMB.archRise, // 48 m trên mặt cầu
    flatTo: 690,
    yTop: 30.5,
    yEnd: 6.7,
    half: BMB.width.shared / 2, // 8.5
    railC: 4.5,
    roadC: -3.5,
    median: [0.1, 0.9], // dải phân cách 0.8 m (worker đường)
    spans: 11, // dầm hộp sau vòm
  };
})();
export const cmW = (sa, off) => {
  const t = sa - CM.sa0;
  return [CM.M[0] + CM.ux * t + CM.nx * off, CM.M[1] + CM.uz * t + CM.nz * off];
};
export const cmLocal = (x, z) => {
  const dx = x - CM.M[0],
    dz = z - CM.M[1];
  return [CM.sa0 + dx * CM.ux + dz * CM.uz, dx * CM.nx + dz * CM.nz];
};
/** cao độ mặt ray thiết kế theo trục cầu Mây */
export const cmY = (sa) => (sa <= CM.flatTo ? CM.yTop : lerp(CM.yTop, CM.yEnd, (sa - CM.flatTo) / (CM.sa1 - CM.flatTo)));
/** lệch của tim ray so với trục cầu Mây tại sa (đoạn nhập 530–580 ray còn đang lượn vào) */
export function cmRailOff(sa) {
  const [x, z] = cmW(sa, CM.railC),
    q = main.near(x, z);
  if (!q) return CM.railC;
  const p = main.at(q.s),
    dx = p.x - CM.M[0],
    dz = p.z - CM.M[1];
  return dx * CM.nx + dz * CM.nz;
}
/** mép mặt cầu Mây: [nam, bắc] (đoạn nhập mở rộng phía bắc cho ray đang lượn) */
export const cmEdges = (sa) => [-CM.half, Math.max(CM.half, cmRailOff(sa) + 3.1)];
/** vòm: cao độ tim sườn vòm tại sa (chân vòm +12 ở 530 / 830, đỉnh = mặt cầu + 48) */
export const ARCH = { yFoot: 12, off0: 11.2, off1: 7.4 };
ARCH.yCrown = CM.yTop + CM.rise;
export function archY(sa) {
  const [a, b] = CM.arch,
    c = (a + b) / 2,
    h = (b - a) / 2,
    u = (sa - c) / h;
  return ARCH.yFoot + (ARCH.yCrown - ARCH.yFoot) * (1 - u * u);
}
/** lệch ngang của sườn vòm (nghiêng vào trong khi lên cao) */
export const archOff = (y) => lerp(ARCH.off0, ARCH.off1, Math.max(0, Math.min(1, (y - ARCH.yFoot) / (ARCH.yCrown - ARCH.yFoot))));

/** s tuyến chính tại các mốc */
const sAtCM = (sa) => main.near(...cmW(sa, cmRailOff(sa))).s;
export const S_MAIN = {
  cutHT: [0, CW.s0], // đầu cụt trong nền đào Hòn Tây
  cwStart: CW.s0,
  csStart: CW.s0 + CW.cs[0], // bắt đầu phần dây văng
  csEnd: CW.s0 + CW.cs[1],
  groundMtn: [846, 1213], // nền đào / đắp sườn bắc Núi Mây (gồm Ga Bản Mây)
  cmStart: sAtCM(CM.sa0 + 0.01), // M
  cmEnd: main.near(...cmW(CM.sa1 - 0.01, CM.railC)).s, // mố đảo chính
  groundMain: [0, main.L], // (điền dưới) nền đắp / nền cắt đảo chính từ mố cầu Mây tới trụ chặn cuối tuyến
};
S_MAIN.groundMain = [S_MAIN.cmEnd, main.L];
/** sa (trục cầu Mây) tại s tuyến chính (đoạn chung) */
export function cmSaOfS(s) {
  const p = main.at(s);
  return cmLocal(p.x, p.z)[0];
}

/** loại kết cấu tại s tuyến chính: 'cut' | 'via' | 'cw' | 'ground' | 'cm' */
export function secAt(s) {
  if (s < S_MAIN.cwStart) return 'cut';
  if (s < S_MAIN.csStart) return 'via';
  if (s < S_MAIN.csEnd) return 'cw';
  if (s < S_MAIN.groundMtn[0]) return 'via';
  if (s < S_MAIN.groundMtn[1]) return 'ground';
  if (s < S_MAIN.cmStart) return 'via';
  if (s < S_MAIN.cmEnd) return 'cm';
  return 'ground';
}

/* ---------------- trụ cầu cạn ray riêng ---------------- */
/** khoảng cách tới đường mòn ven biển Núi Mây (trụ phải lệch ≥ 3 m) */
function trailDist(x, z) {
  let b = 1e9;
  for (let i = 1; i < COAST_LOOP.length; i++) {
    const a = COAST_LOOP[i - 1],
      c = COAST_LOOP[i],
      dx = c[0] - a[0],
      dz = c[1] - a[1],
      l2 = dx * dx + dz * dz || 1,
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    b = Math.min(b, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return b;
}
/* Trụ không đứng trên đường ô tô: bệ trụ (4.2 dọc × 5.2 ngang) cách tim tuyến đường quy hoạch (ROADS, cao độ thấp hơn đỉnh trụ)
 * ≥ nửa mặt nhựa 4.25 + bó vỉa / hộ lan 0.55 + khe hở 1.0 + dư 0.6 (tuyến dựng lệch quy hoạch ít; scripts/piers-check.mjs đo trên
 * mạng đường đã dựng). Đường cao ngang mặt ray (mặt cầu chung) không tính. */
const ROAD_PTS = (() => {
  const out = [];
  for (const r of Object.values(ROADS)) {
    const P = r.pts;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i],
        b = P[i + 1],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
      for (let j = 0; j <= n; j++) out.push([a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n, a[2] + ((b[2] - a[2]) * j) / n]);
    }
  }
  return out;
})();
const PIER_HL = 2.1,
  PIER_HW = 2.6,
  ROAD_CLEAR = 4.25 + 0.55 + 1.0 + 0.6;
/** true nếu trụ ray tại s của tuyến T lấn hành lang đường ô tô */
export function pierOnRoad(T, s) {
  const p = T.at(s),
    top = p.y - 4;
  for (const [x, z, y] of ROAD_PTS) {
    const dx = x - p.x,
      dz = z - p.z;
    if (Math.abs(dx) > 14 || Math.abs(dz) > 14 || y > top - 0.3) continue;
    const u = Math.max(0, Math.abs(dx * p.tx + dz * p.tz) - PIER_HL),
      v = Math.max(0, Math.abs(-dx * p.tz + dz * p.tx) - PIER_HW);
    if (Math.hypot(u, v) < ROAD_CLEAR) return true;
  }
  return false;
}
/** các trụ trong [s0, s1] nhịp ~span (né đường mòn ven biển + điểm tránh + đường ô tô: trụ giữa dời dọc tuyến ≤ 0.4 nhịp) */
function piers(T, s0, s1, span, avoid = []) {
  const n = Math.max(1, Math.round((s1 - s0) / span)),
    out = [],
    free = (s) => {
      const p = T.at(s);
      return trailDist(p.x, p.z) > 4.5 && !avoid.some((a) => Math.hypot(p.x - a[0], p.z - a[1]) < a[2]);
    };
  for (let i = 0; i <= n; i++) {
    let s = lerp(s0, s1, i / n);
    for (let it = 0; it < 6; it++) {
      if (free(s)) break;
      s += i == n ? -2 : 2;
    }
    if (i > 0 && i < n && pierOnRoad(T, s)) {
      const s00 = lerp(s0, s1, i / n),
        lim = ((s1 - s0) / n) * 0.4;
      for (let d = 1; d <= lim; d++) {
        const c = [s00 + d, s00 - d].find((v) => free(v) && !pierOnRoad(T, v));
        if (c != null) {
          s = c;
          break;
        }
      }
    }
    out.push(s);
  }
  return out;
}
/** trụ cầu cạn tuyến chính (ngoài cầu dây văng / cầu vòm): s; đầu mút là mố */
export const PIERS = {
  // Ga Hòn Tây + cầu dẫn: mố ở A (29.6), trụ chung với đầu phần dây văng (104.6)
  west: piers(main, CW.s0, S_MAIN.csStart, 37),
  // cầu dẫn phía Núi Mây
  mtnW: piers(main, S_MAIN.csEnd, S_MAIN.groundMtn[0], 31),
  // cầu cạn ray riêng Bản Mây -> M (né đường mòn đầu tây Bản Mây và kè đường vòng (-1345, 457))
  ne: piers(main, S_MAIN.groundMtn[1], S_MAIN.cmStart, 39, [[-1345, 457, 9]]),
};
/** nhánh hàng: đoạn trên cầu (s nhánh) — phần nền đất 748–862 cần nền đắp Hòn Tây (groundmods) */
export const SPUR_SEC = (() => {
  // điểm nhánh rời mặt cầu Tây mở rộng (mép tây nam -9.6)
  let sLeave = 0;
  for (let s = 0; s < 120; s += 0.5) {
    const p = spur.at(s),
      [, off] = cwLocal(p.x, p.z);
    if (off < CW.swWide + 2.9) {
      sLeave = s;
      break;
    }
  }
  const off = spur.L - RAIL_SPUR.length; // (không dùng)
  void off;
  // s nhánh của các mốc trong RAIL_SPUR (theo khoảng cách dọc RAIL_SPUR, cộng bù phần ghi)
  const base = cumLen(RAIL_SPUR),
    shift = spur.L - base[base.length - 1];
  return { sLeave, ground: [748 + shift, 862 + shift], shift };
})();
export const PIERS_SPUR = piers(spur, SPUR_SEC.sLeave, spur.L - 3, 36);

/* ---------------- lịch chạy ---------------- */
/** chạy một đoạn d mét: tăng tốc a, vmax, hãm b (hình thang); trả hàm t -> quãng đã đi + thời gian tổng */
function run(d, vmax, a, b) {
  let v = vmax,
    ta = v / a,
    tb = v / b,
    da = (v * v) / (2 * a),
    db = (v * v) / (2 * b);
  if (da + db > d) {
    v = Math.sqrt((2 * d * a * b) / (a + b));
    ta = v / a;
    tb = v / b;
    da = (v * v) / (2 * a);
    db = (v * v) / (2 * b);
  }
  const tc = (d - da - db) / v,
    T = ta + tc + tb;
  const pos = (t) => {
    if (t <= 0) return [0, 0];
    if (t < ta) return [0.5 * a * t * t, a * t];
    if (t < ta + tc) return [da + v * (t - ta), v];
    if (t < T) {
      const u = T - t;
      return [d - 0.5 * b * u * u, b * u];
    }
    return [d, 0];
  };
  return { T, pos };
}
/** tàu khách: 3 toa, chiều dài toa (tâm-tâm) */
export const PAX = { cars: 3, carL: 20.4, body: 19.8, bogie: 7.0, vmax: 16.7, acc: 0.55, dec: 0.6 };
PAX.len = PAX.cars * PAX.carL;
export const FRT = { cars: 3, lens: [17.2, 14.6, 14.6], bogie: [5.2, 4.6, 4.6], vmax: 7.5, acc: 0.25, dec: 0.3 };
FRT.len = FRT.lens.reduce((a, b) => a + b, 0);

/* tàu khách: dừng tâm đoàn tàu ở giữa sân ga; HT & HH là ga đầu cuối, BM ga đi qua */
const STOP = STN.map((s) => s.mid);
const DWELL = { end: 50, mid: 30 };
const LEGS = (() => {
  const L = [];
  // [kiểu, tham số]: 'dwell' ở ga i | 'run' từ ga i -> j
  const seq = [
    ['dwell', 0, DWELL.end],
    ['run', 0, 1],
    ['dwell', 1, DWELL.mid],
    ['run', 1, 2],
    ['dwell', 2, DWELL.end],
    ['run', 2, 1],
    ['dwell', 1, DWELL.mid],
    ['run', 1, 0],
  ];
  let t = 0;
  for (const [k, a, b] of seq) {
    if (k == 'dwell') {
      L.push({ k, st: a, t0: t, T: b });
      t += b;
    } else {
      const r = run(Math.abs(STOP[b] - STOP[a]), PAX.vmax, PAX.acc, PAX.dec);
      L.push({ k, a, b, t0: t, T: r.T, r });
      t += r.T;
    }
  }
  return { L, T: t };
})();
export const PAX_CYCLE = LEGS.T;
/** trạng thái tàu khách tại thời điểm T (giây, đồng hồ chung):
 *  { s (tâm đoàn tàu trên tuyến chính), v (m/s, có dấu), dir (+1 về Hoàng Hôn), st (id ga đang đỗ | null), doors (0..1 mở), left (giây còn lại khi đỗ), next (ga kế), leg } */
export function paxAt(T, o = {}) {
  const t = ((T % LEGS.T) + LEGS.T) % LEGS.T;
  let leg = LEGS.L[0];
  for (const l of LEGS.L) if (t >= l.t0) leg = l;
  const u = t - leg.t0;
  if (leg.k == 'dwell') {
    o.s = STOP[leg.st];
    o.v = 0;
    o.st = STN[leg.st].id;
    o.left = leg.T - u;
    // cửa: mở sau 2 s, đóng 4 s trước khi chạy (chuyển động 1.2 s)
    o.doors = Math.min(sm(1.5, 2.7, u), 1 - sm(leg.T - 4.2, leg.T - 3, u));
    const nx = LEGS.L[(LEGS.L.indexOf(leg) + 1) % LEGS.L.length];
    o.dir = nx.k == 'run' ? Math.sign(STOP[nx.b] - STOP[nx.a]) : 1;
    o.next = nx.k == 'run' ? STN[nx.b].id : null;
    o.from = STN[leg.st].id;
  } else {
    const [d, v] = leg.r.pos(u),
      sg = Math.sign(STOP[leg.b] - STOP[leg.a]);
    o.s = STOP[leg.a] + sg * d;
    o.v = sg * v;
    o.dir = sg;
    o.st = null;
    o.left = leg.T - u;
    o.doors = 0;
    o.next = STN[leg.b].id;
    o.from = STN[leg.a].id;
  }
  o.leg = leg;
  o.t = t;
  return o;
}

/* tàu hàng: đỗ ở bãi hàng (đuôi đoàn sát cuối nhánh), chạy ra đường lánh trên Cầu Tây khi tàu khách không ở đoạn 360–500 */
const F_PARK = FRT.len / 2 + 6, // tâm đoàn tàu khi đỗ bãi (s trên TRK.freight)
  F_HEAD = freight.L - FRT.len / 2 - 2; // tâm đoàn tàu khi đỗ đường lánh
const FRUN = run(F_HEAD - F_PARK, FRT.vmax, FRT.acc, FRT.dec);
/** khung giờ tàu hàng ra tuyến chính (trong chu kỳ tàu khách): lúc tàu khách không chạy qua Cầu Tây đoạn ghi */
const F_T0 = 150;
const F_DWELL = Math.max(10, PAX_CYCLE - 2 * F_T0 - 2 * FRUN.T - 200);
export function freightAt(T, o = {}) {
  const t = ((T % LEGS.T) + LEGS.T) % LEGS.T,
    a = F_T0,
    b = a + FRUN.T,
    c = b + Math.min(40, F_DWELL),
    e = c + FRUN.T;
  if (t < a || t >= e) {
    o.s = F_PARK;
    o.v = 0;
    o.mode = 'yard';
    o.left = (t < a ? a - t : LEGS.T - t + a);
  } else if (t < b) {
    const [d, v] = FRUN.pos(t - a);
    o.s = F_PARK + d;
    o.v = v;
    o.mode = 'out';
    o.left = b - t;
  } else if (t < c) {
    o.s = F_HEAD;
    o.v = 0;
    o.mode = 'head';
    o.left = c - t;
  } else {
    const [d, v] = FRUN.pos(t - c);
    o.s = F_HEAD - d;
    o.v = -v;
    o.mode = 'back';
    o.left = e - t;
  }
  return o;
}

/* ---------------- sửa địa hình (nền đào / đắp) ---------------- */
/** mặt đất thiết kế quanh tuyến chính trên sườn Núi Mây: lề phẳng ±7.5 m (trồng hoa) ở TOR−0.5, taluy đào 1:1, đắp 1:1.5;
 *  vuốt 10 m ở hai đầu. Áp dụng cho h (mặt đất tự nhiên) -> h mới */
export function railGroundMtn(x, z, h) {
  const [g0, g1] = S_MAIN.groundMtn;
  if (x < -1850 || x > -1400 || z < 470 || z > 640) return h;
  const q = main.near(x, z);
  if (!q || q.s < g0 - 12 || q.s > g1 + 12) return h;
  let d = q.ad;
  // đường đón gửi (phía nam, d âm) mở rộng lề
  if (q.s > LOOP.s0 - 5 && q.s < LOOP.s3 + 5 && q.d < 0) d = Math.max(0, d - 4.6 * (q.s < LOOP.s1 ? sm(LOOP.s0, LOOP.s1, q.s) : q.s > LOOP.s2 ? 1 - sm(LOOP.s2, LOOP.s3, q.s) : 1));
  const yV = q.y - 0.5,
    W = 7.5;
  let hn = h;
  if (d < W) hn = yV;
  else if (h > yV) hn = Math.min(h, yV + (d - W) * 1.0);
  else hn = Math.max(h, yV - (d - W) * 0.67);
  const w = Math.min(sm(g0 - 12, g0, q.s), 1 - sm(g1, g1 + 12, q.s));
  return h + (hn - h) * w;
}
/** Nền ray đảo chính (mố cầu Mây -> trụ chặn Ga Hoàng Hôn): lề phẳng ±4.2 m ở TOR−0.68 (dưới đáy ba lát), đắp 1:1.5 trên bãi thấp
 *  ven biển, đào 1:1 khi vào sườn đồi (đoạn ga). Sân ga Hoàng Hôn (phía nam, d < 0): san phẳng tới 11 m tính từ tim ở mặt sân −0.13
 *  (thân sân ga phủ lên, sảnh ga đứng trên) rồi mới lên taluy. Tra gần nhất trên riêng đoạn đuôi (tầm 30 m, near() chỉ 14 m). */
const TAIL_K = Math.max(0, main.at(S_MAIN.cmEnd, {}).i - 2),
  TAIL = main.P.slice(TAIL_K);
function tailNear(x, z) {
  let best = 1e9,
    o = null;
  for (let i = 1; i < TAIL.length; i++) {
    const a = TAIL[i - 1],
      b = TAIL[i],
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      l2 = dx * dx + dz * dz || 1,
      t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)),
      ex = x - a[0] - dx * t,
      ez = z - a[1] - dz * t,
      d = Math.hypot(ex, ez);
    if (d < best) {
      best = d;
      o = { i, t, d: ex * dz - ez * dx >= 0 ? d : -d, y: a[2] + (b[2] - a[2]) * t, ad: d, end: i == TAIL.length - 1 && t >= 1 };
    }
  }
  return o;
}
/** Đường ngang (ray chính × đường bắc ô tô): s trên tuyến, điểm giao, góc giữa hai tim (rad), hướng đường (đơn vị) */
export const XING = (() => {
  const R = ROADS.roadMain.pts;
  for (let j = 1; j < R.length; j++)
    for (let i = 1; i < TAIL.length; i++) {
      const [ax, az] = TAIL[i - 1],
        [bx, bz] = TAIL[i],
        [cx, cz] = R[j - 1],
        [dx, dz] = R[j];
      const e = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx);
      if (Math.abs(e) < 1e-9) continue;
      const u = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / e,
        v = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / e;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const s = main.S[TAIL_K + i - 1] + u * (main.S[TAIL_K + i] - main.S[TAIL_K + i - 1]),
        p = main.at(s, {}),
        rl = Math.hypot(dx - cx, dz - cz),
        ux = (dx - cx) / rl,
        uz = (dz - cz) / rl;
      return { s, x: p.x, z: p.z, y: p.y, ux, uz, ang: Math.acos(Math.abs(ux * p.tx + uz * p.tz)) };
    }
  return null;
})();
export const RAIL_GROUND_MAIN = { x0: 0, z0: -165, x1: 190, z1: -75 };
export function railGroundMain(x, z, h) {
  const B = RAIL_GROUND_MAIN;
  if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) return h;
  const q = tailNear(x, z);
  if (!q || q.ad > 30) return h;
  const sq = main.S[TAIL_K + q.i - 1] + q.t * (main.S[TAIL_K + q.i] - main.S[TAIL_K + q.i - 1]);
  const g0 = S_MAIN.cmEnd;
  const yF = q.y - 0.68,
    W = 4.2,
    d = q.ad;
  let hn = d < W ? yF : h > yF ? Math.min(h, yF + (d - W) * 1.0) : Math.max(h, yF - (d - W) * 0.67);
  const st = STN.find((e) => e.id == 'hh');
  const wS = q.d < 0 && !q.end ? Math.min(sm(st.s0 - 9, st.s0 - 1, sq), 1 - sm(st.s1 + 1.5, st.s1 + 3.5, sq)) : 0;
  if (wS > 0) {
    const yP = q.y + Y.platform - 0.13,
      WP = 11;
    const hp = d < 3.4 ? yF : d < WP ? yP : h > yP ? Math.min(h, yP + (d - WP) * 1.0) : Math.max(h, yP - (d - WP) * 0.67);
    hn += (hp - hn) * wS;
  }
  // từ mố cầu tới hết đường ngang: chỉ đắp, không hạ (mặt nút đầu Cầu Mây, mặt đường ngang do roadground san trước)
  if (XING && sq < XING.s + 16) hn = hn + (Math.max(h, hn) - hn) * (1 - sm(XING.s + 10, XING.s + 16, sq));
  const w = sm(g0 - 4, g0 + 2, sq) * (1 - sm(26, 30, d));
  return h + (hn - h) * w;
}
/** dải hoa / chừa cây: true nếu (x,z) nằm trong hành lang tuyến (lề + taluy) */
export function railClear(x, z, pad = 0) {
  if (x < -3000 || x > 250 || z < -320 || z > 700) return false;
  for (const T of [main, spur, loop, yard]) {
    const q = T.near(x, z);
    if (q && q.ad < 8.5 + pad) return true;
  }
  return false;
}
