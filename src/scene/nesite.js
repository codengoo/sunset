/* Đảo Vọng Hải (ISLETS 'ne', đông bắc) bổ đôi: số liệu + hàm độ cao (không dựng mesh; nesplit.js dựng).
 * - Hẻm vực sâu xẻ ngang núi theo hướng gần song song cầu đá vòm (nhìn từ đầu cầu đảo chính thấy rõ khe giữa 2 khối),
 *   đáy là eo biển hẹp ~30 m, vách dốc đứng có gờ (bậc thềm đá không đều), mép trên sắc.
 * - Nửa tây (có bãi đáp cầu đá + đỉnh cũ ~159 m), nửa đông nâng thành núi riêng (đỉnh ~135 m).
 * - Hai thềm đá khoét vào vách vực ở độ cao cầu treo (đầu cầu), cửa hầm ở vách sau mỗi thềm.
 * - Hầm mỗi nửa: nửa tây từ đường mòn sườn nam lên thềm tây; nửa đông từ thềm đông xuống sườn đông.
 * - Đường mòn đá (rãnh khoét nhẹ + bậc đá chỗ dốc): nối bãi đáp, cửa hầm, đỉnh mỗi nửa, bãi biển xa, mỏm bãi trực thăng. */
import * as THREE from 'three';
import { fbm } from './util.js';
import { ISLETS, ISLET_H, ISLET_SHAPE, isletH } from './terrain.js';

export const NE_I = ISLETS.find((q) => q.id == 'ne');
/** khung lưới chi tiết của đảo */
export const NE = { x0: NE_I.x - 1.2 * NE_I.r, z0: NE_I.z - 1.2 * NE_I.r, size: 2.4 * NE_I.r, name: 'Đảo Vọng Hải' };
NE.x1 = NE.x0 + NE.size;
NE.z1 = NE.z0 + NE.size;

export const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash1 = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/* ---------------- đường tâm hẻm vực ---------------- */
const CP = [
  [418, -405],
  [440, -470],
  [470, -560],
  [503, -650],
  [528, -740],
  [543, -830],
  [548, -920],
  [544, -1030],
];
function sampled(pts, step = 1) {
  const c = new THREE.CatmullRomCurve3(
    pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  );
  c.arcLengthDivisions = pts.length * 40;
  const L = c.getLength(),
    n = Math.ceil(L / step),
    P = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n,
      p = c.getPointAt(u),
      t = c.getTangentAt(u),
      l = Math.hypot(t.x, t.z);
    P.push({ x: p.x, z: p.z, tx: t.x / l, tz: t.z / l, nx: -t.z / l, nz: t.x / l, t: u * L });
  }
  return { pts: P, L };
}
/** đường tâm: t = khoảng cách từ đầu nam; pháp tuyến n = (-tz, tx) chỉ sang nửa đông (lat > 0) */
export const CANYON = sampled(CP, 1);
/* băm ô 8 m: mỗi ô giữ các mẫu trong tầm 90 m */
const HC = 8,
  HR = 90,
  HN = Math.ceil(NE.size / HC),
  CH = new Array(HN * HN);
CANYON.pts.forEach((p, k) => {
  const i0 = Math.max(0, Math.floor((p.x - HR - NE.x0) / HC)),
    i1 = Math.min(HN - 1, Math.floor((p.x + HR - NE.x0) / HC)),
    j0 = Math.max(0, Math.floor((p.z - HR - NE.z0) / HC)),
    j1 = Math.min(HN - 1, Math.floor((p.z + HR - NE.z0) / HC));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (CH[j * HN + i] ||= []).push(k);
});
const _cq = { t: 0, lat: 0 };
/** toạ độ theo vực: { t dọc, lat ngang (+ đông) } hoặc null nếu xa > 90 m */
export function canyonQ(x, z) {
  const i = Math.floor((x - NE.x0) / HC),
    j = Math.floor((z - NE.z0) / HC);
  if (i < 0 || j < 0 || i >= HN || j >= HN) return null;
  const L = CH[j * HN + i];
  if (!L) return null;
  let bk = -1,
    bd = 1e18;
  for (let q = 0; q < L.length; q += 3) {
    const p = CANYON.pts[L[q]],
      d = (x - p.x) ** 2 + (z - p.z) ** 2;
    if (d < bd) ((bd = d), (bk = L[q]));
  }
  // tinh chỉnh quanh mẫu thô
  for (let k = Math.max(0, bk - 3); k <= Math.min(CANYON.pts.length - 1, bk + 3); k++) {
    const p = CANYON.pts[k],
      d = (x - p.x) ** 2 + (z - p.z) ** 2;
    if (d < bd) ((bd = d), (bk = k));
  }
  const p = CANYON.pts[bk],
    dx = x - p.x,
    dz = z - p.z;
  _cq.t = p.t + dx * p.tx + dz * p.tz;
  _cq.lat = dx * p.nx + dz * p.nz;
  return _cq;
}
/** điểm thế giới từ (t, lat) theo vực */
export function canyonPt(t, lat) {
  const P = CANYON.pts,
    k = Math.max(0, Math.min(P.length - 1, Math.round(t))),
    p = P[k],
    e = t - p.t;
  return { x: p.x + p.tx * e + p.nx * lat, z: p.z + p.tz * e + p.nz * lat, tx: p.tx, tz: p.tz, nx: p.nx, nz: p.nz };
}

/* ---------------- mặt cắt vực ---------------- */
/** nửa bề rộng eo biển ở mực nước (m) theo t */
export const floorW = (t) => 12.5 + 3.5 * fbm(t * 0.011 + 3.3, 1.7);
const WALL_K = 0.12; // m ngang mỗi m cao (vách ~83°, gờ làm trung bình ~76°)
/** độ cao vách vực tại khoảng cách |lat| (sd: bên), chưa giới hạn bởi núi tự nhiên */
function wallY(t, a, sd) {
  const w0 = floorW(t) + (fbm(t * 0.03 + sd * 7.1, 2.2) - 0.5) * 4;
  if (a < w0 - 6) return -7.5;
  if (a < w0) return -7.5 + 5.3 * ss(w0 - 6, w0, a); // đáy dốc lên chân vách (-2.2)
  // vách có gờ: mỗi tầng cao P (~11–16 m) lùi vào thêm L (0.8–2.7 m) theo nhiễu từng tầng
  let r = a - w0 + (fbm(t * 0.09 + sd * 3.7, a * 0.05) - 0.5) * 3.2,
    y = -2.2;
  for (let i = 0; i < 30; i++) {
    const h = hash1(i * 7.3 + sd * 13 + Math.floor(t / 38)),
      P = 11 + 5 * h,
      L = 0.8 + 1.9 * hash1(i * 3.1 + sd * 5 + Math.floor((t + 19) / 41)),
      run = WALL_K * P;
    if (r < run) return y + (r / run) * P;
    y += P;
    r -= run;
    if (r < L) return y + 0.6 * ss(0, L, r) * (r / L); // gờ hơi nghiêng ra ngoài
    r -= L;
  }
  return y;
}
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/* ---------------- núi hai nửa ---------------- */
const EAST_PK = { x: 612, z: -742 };
/** núi tự nhiên (chưa khoét vực): hình đảo gốc + nâng nửa đông thành núi riêng */
export function natural(x, z) {
  let h = isletH(NE_I, x, z);
  const q = canyonQ(x, z),
    lat = q ? q.lat : x > 520 ? 99 : -99;
  // nửa đông: gò núi (đỉnh ~135 m), chỉ cộng trên cạn và phía đông vực
  const d = Math.hypot((x - EAST_PK.x) / 1.0, (z - EAST_PK.z) / 1.25);
  if (h > -4 && lat > 0) {
    const k = ss(-4, 8, h) * ss(0, 30, lat);
    h += k * (76 * Math.exp(-((d / 88) ** 2)) + 14 * (fbm(x * 0.02 + 4, z * 0.02 - 1) - 0.5) * Math.exp(-((d / 140) ** 2)));
  }
  return h;
}
/** độ cao sau khi khoét vực (chưa có thềm cầu / đường mòn) */
export function carved(x, z) {
  const h = natural(x, z);
  const q = canyonQ(x, z);
  if (!q) return h;
  const t = q.t,
    a = Math.abs(q.lat),
    sd = q.lat > 0 ? 1 : -1;
  if (t < -40 || t > CANYON.L + 40) return h;
  const w = wallY(t, a, sd);
  return w >= h + 2 ? h : smin(h, w, 2.5);
}

/* ---------------- cầu treo + hai thềm đầu cầu ---------------- */
/** cầu treo: vắt ngang vực tại t = BR.t, mặt cầu ở độ cao BR.Y (giữa nhịp võng thêm BR.sag) */
export const BR = (() => {
  const t = 340,
    Y = 84;
  // mép thềm mỗi bên: chỗ vách vực vừa cao tới Y (lấy xa nhất trong bề ngang thềm -> mép thẳng, cả thềm phẳng)
  const edge = (sd) => {
    let e = 0;
    for (let dt = -8; dt <= 8; dt += 2) {
      let a = 10;
      while (a < 90) {
        const p = canyonPt(t + dt, sd * a);
        if (carved(p.x, p.z) >= Y) break;
        a += 0.25;
      }
      e = Math.max(e, a);
    }
    return e;
  };
  const eW = edge(-1),
    eE = edge(1),
    c = canyonPt(t, 0);
  return { t, Y, eW, eE, depth: 13, half: 7.5, sag: 0.9, ux: c.nx, uz: c.nz, cx: c.x, cz: c.z };
})();
/** thềm sd (-1 tây, +1 đông): mép ngoài |lat| = a0, vách sau |lat| = a1 */
export const SHELF = [-1, 1].map((sd) => {
  const a0 = sd < 0 ? BR.eW : BR.eE;
  return { sd, a0, a1: a0 + BR.depth, t0: BR.t - BR.half, t1: BR.t + BR.half, Y: BR.Y };
});
function shelfH(q, h) {
  for (const S of SHELF) {
    if (Math.sign(q.lat) != S.sd) continue;
    const a = Math.abs(q.lat);
    if (a < S.a0 - 3.5 || q.t < S.t0 - 3 || q.t > S.t1 + 3 || a > S.a1 + 3) continue;
    // dải mép vực ngay trước mép thềm: hạ xuống bằng mặt thềm (không để gờ đất cao chắn đầu cầu)
    if (a < S.a0) {
      if (q.t > S.t0 - 2 && q.t < S.t1 + 2) h = Math.min(h, S.Y - 0.05);
      continue;
    }
    // sát cửa hầm: dựng đứng 6 m (tường cửa đá xây che kín) rồi nghiêng ~67°; xa cửa nghiêng ~67° từ chân
    // (vách đứng cao trên lưới 1 m sẽ thành răng cưa tam giác lớn)
    const out = Math.max(q.t - S.t1, S.t0 - q.t, a - S.a1, 0),
      near = 1 - ss(3.6, 5.5, Math.abs(q.t - BR.t)),
      v = near * Math.min(out * 8, 6 + Math.max(0, out - 0.75) * 2.4) + (1 - near) * out * 2.4;
    h = Math.min(h, S.Y + v);
  }
  return h;
}

/* ---------------- cửa hầm (sân trước cửa khoét vào sườn) ---------------- */
/** cửa hầm: (x,z) giữa cửa, (ux,uz) hướng vào lòng núi, F mặt sàn, apron: dài sân trước cửa, hw nửa bề rộng sân */
function portal(x, z, ux, uz, F, apron, hw) {
  const l = Math.hypot(ux, uz);
  return { x, z, ux: ux / l, uz: uz / l, F, apron, hw };
}
const HW_T = 1.6; // nửa bề rộng lòng hầm (như hầm đảo chính: 3.2 m)
export const TUN_HW = HW_T;
export const PORTALS = {};
{
  // cửa thềm tây / đông: giữa vách sau thềm, hướng vào núi (ra xa vực)
  for (const S of SHELF) {
    const p = canyonPt(BR.t, S.sd * S.a1);
    PORTALS[S.sd < 0 ? 'W2' : 'E1'] = portal(p.x, p.z, p.nx * S.sd, p.nz * S.sd, BR.Y, 0, 0);
  }
  // cửa dưới nửa tây: chân dốc sườn nam, sàn theo mặt đất trước sân
  PORTALS.W1 = portal(414, -566, -0.1, -1, 0, 9, HW_T + 0.7);
  // cửa dưới nửa đông: sườn đông nam
  PORTALS.E2 = portal(606, -650, -0.42, -0.91, 0, 9, HW_T + 0.7);
  for (const k of ['W1', 'E2']) {
    const P = PORTALS[k];
    P.F = Math.round(natural(P.x - P.ux * P.apron, P.z - P.uz * P.apron) * 10) / 10;
  }
}
/** toạ độ theo cửa: along (+ vào núi), lat */
export const portalL = (P, x, z) => [(x - P.x) * P.ux + (z - P.z) * P.uz, -(x - P.x) * P.uz + (z - P.z) * P.ux];
function portalH(x, z, h) {
  for (const P of [PORTALS.W1, PORTALS.E2]) {
    const [al, la] = portalL(P, x, z);
    if (al < -P.apron - 6 || al > 4 || Math.abs(la) > P.hw + 6) continue;
    // sân phẳng ở F, vách hai bên + vách sau dựng đứng; phía trước hoà dần vào sườn (đắp/khoét nhẹ)
    const out = Math.max(Math.abs(la) - P.hw, al, 0),
      front = ss(-P.apron - 5, -P.apron, al);
    const cut = P.F + out * 6;
    h = out > 0 ? Math.min(h, cut) : h + (P.F - h) * front;
  }
  return h;
}

/* ---------------- mỏm phẳng cho bãi trực thăng (nửa đông, nhìn ra biển đông) ---------------- */
export const HELI = { x: 642, z: -640, y: 50, r: 15 };
function heliH(x, z, h) {
  const d = Math.hypot(x - HELI.x, z - HELI.z);
  if (d > HELI.r + 14) return h;
  if (d <= HELI.r) return HELI.y;
  // vành: phía cao khoét thành vách đá, phía thấp đắp thành gờ đá dốc xuống sườn
  const e = d - HELI.r,
    n = (fbm(x * 0.15, z * 0.15) - 0.5) * 3;
  if (h > HELI.y) return Math.min(h, HELI.y + Math.max(0, e - 0.5 + n * 0.3) * 4);
  return Math.max(h, HELI.y - Math.max(0, e - 0.3 + n * 0.3) * 3.2);
}

/* ---------------- bãi biển xa (bờ đông nam nửa đông): cát bồi thành bãi thoải ~16% ra biển ---------------- */
export const BEACH = { x: 646, z: -548, r: 40, ux: 0.62, uz: 0.78, x0: 622, z0: -572 };
function beachH(x, z, h) {
  const d = Math.hypot(x - BEACH.x, z - BEACH.z);
  if (d > BEACH.r + 34 || h > 14) return h;
  const s = (x - BEACH.x0) * BEACH.ux + (z - BEACH.z0) * BEACH.uz,
    n = (fbm(x * 0.05 + 2, z * 0.05) - 0.5) * 1.2,
    B = 4.6 - 0.16 * s + n;
  if (B <= h) return h;
  return h + (B - h) * (1 - ss(BEACH.r, BEACH.r + 34, d));
}

/** mặt đất trước khi khoét đường mòn: vực + thềm cầu + sân cửa hầm + mỏm trực thăng + bãi biển xa */
export function baseH(x, z) {
  let h = beachH(x, z, carved(x, z));
  const q = canyonQ(x, z);
  if (q) h = shelfH(q, h);
  h = portalH(x, z, h);
  return heliH(x, z, h);
}

/* ---------------- hầm ---------------- */
/** đường tâm hầm (mẫu 0.5 m) + sàn: phẳng hai đầu, giữa là các đợt bậc đá (cao ≤ 0.17 m, sâu 0.3 m) xen chiếu nghỉ */
function makeTunnel(name, A, B, mid) {
  const pts = [
    [A.x, A.z],
    [A.x + A.ux * 5, A.z + A.uz * 5],
    ...mid,
    [B.x + B.ux * 8, B.z + B.uz * 8],
    [B.x, B.z],
  ];
  const S = sampled(pts, 0.5);
  const L = S.L,
    rise = B.F - A.F,
    n = Math.ceil(Math.abs(rise) / 0.17),
    r = rise / n, // cao mỗi bậc (có dấu)
    RUN = 0.3,
    flat0 = 7,
    flat1 = 9,
    avail = L - flat0 - flat1,
    per = 16, // bậc mỗi đợt
    nf = Math.ceil(n / per),
    land = Math.max(1.2, (avail - n * RUN) / Math.max(1, nf - 1));
  if (avail < n * RUN + 1) console.warn('[nesite] hầm quá ngắn cho số bậc', name, L, n);
  // các đợt bậc: [tBắtĐầu, sốBậc]
  const flights = [];
  let t = flat0,
    left = n;
  for (let f = 0; f < nf; f++) {
    const k = Math.min(per, left);
    flights.push([t, k]);
    t += k * RUN + land;
    left -= k;
  }
  /** sàn tại t (mặt bậc) */
  const F = (s) => {
    let y = A.F;
    for (const [t0, k] of flights) {
      if (s <= t0) break;
      y += r * Math.min(k, Math.ceil((s - t0) / RUN - 1e-6));
    }
    return y;
  };
  /** sàn liền (dốc đều theo bậc) — để đặt trần vòm */
  const Fs = (s) => {
    let y = A.F;
    for (const [t0, k] of flights) {
      if (s <= t0) break;
      y += r * Math.min(k, (s - t0) / RUN);
    }
    return y;
  };
  return { name, A, B, pts: S.pts, L, F, Fs, flights, run: RUN, rise: r, HW: HW_T };
}
export const TUNNELS = [
  makeTunnel('Hầm Vọng Hải tây', PORTALS.W1, PORTALS.W2, [
    [419, -610],
    [436, -650],
    [450, -690],
  ]),
  makeTunnel('Hầm Vọng Hải đông', PORTALS.E1, PORTALS.E2, [
    [594, -697],
    [600, -677],
  ]),
];
/* tra hầm gần nhất: băm ô 4 m */
const TG = new Map();
TUNNELS.forEach((T, ti) =>
  T.pts.forEach((p, i) => {
    const k = Math.floor(p.x / 4) + ',' + Math.floor(p.z / 4);
    (TG.get(k) || TG.set(k, []).get(k)).push(ti * 100000 + i);
  }),
);
/** { T, t, lat, along } của hầm gần nhất trong 6 m, hoặc null */
export function tunnelQ(x, z) {
  const ci = Math.floor(x / 4),
    cj = Math.floor(z / 4);
  let best = -1,
    bd = 36;
  for (let i = ci - 1; i <= ci + 1; i++)
    for (let j = cj - 1; j <= cj + 1; j++) {
      const a = TG.get(i + ',' + j);
      if (a)
        for (const k of a) {
          const p = TUNNELS[Math.floor(k / 100000)].pts[k % 100000],
            d = (x - p.x) ** 2 + (z - p.z) ** 2;
          if (d < bd) ((bd = d), (best = k));
        }
    }
  if (best < 0) return null;
  const T = TUNNELS[Math.floor(best / 100000)],
    p = T.pts[best % 100000],
    dx = x - p.x,
    dz = z - p.z,
    along = dx * p.tx + dz * p.tz;
  return { T, p, t: p.t + along, lat: dx * p.nx + dz * p.nz, along };
}

/* ---------------- đường mòn đá (tuyến vạch bằng tìm đường A* theo độ dốc, .tmp ngoài repo; toạ độ cố định) ---------------- */
const TRAIL_DEFS = {
  // từ đường đá bãi đáp (route.js) sang cửa hầm tây dưới
  wA: [[358.6,-531.2],[374,-548],[390,-556],[415,-556]],
  // từ cuối đường đá bãi đáp (mép cao nguyên) lên đỉnh nửa tây
  wS: [[394.5,-605.3],[388,-614],[364,-626],[362,-630],[346,-632],[340,-642],[348,-648],[344,-658],[352,-678],[358,-666],[370,-658],[366,-668],[372,-690],[364,-698],[354,-722],[368,-722],[376,-726],[406,-712],[406,-704],[392,-698]],
  // cửa hầm đông dưới -> mỏm bãi trực thăng
  eH: [[610.2,-640.9],[596,-628],[590,-614],[612,-624],[620,-624],[632,-630],[631.5,-650.5]],
  // cửa hầm đông dưới -> đỉnh nửa đông
  eS: [[610.2,-640.9],[615.5,-640],[622,-664],[594,-650],[614,-690],[612,-698],[604,-706],[614,-728],[604,-734],[588,-730],[578,-738]],
  // rẽ nhánh từ đường mòn lên mỏm trực thăng (eH) -> xuống bờ nam -> bãi cát đông nam
  eB: [[620,-624],[608,-594],[608,-578],[604,-570],[578,-544],[558,-534],[552,-526],[590,-526],[642,-552],[650,-567]],
};
export const TRAIL_W = 1.8; // bề rộng mặt đường
export const NE_TRAILS = [];
/** cao độ mặt đường của tuyến đã dựng tại (x, z) nếu điểm nằm trên tuyến đó (chỗ rẽ nhánh) */
function onTrailY(x, z) {
  for (const T of NE_TRAILS)
    for (let i = 0; i < T.pts.length - 1; i++) {
      const a = T.pts[i],
        b = T.pts[i + 1],
        dx = b.x - a.x,
        dz = b.z - a.z,
        l2 = dx * dx + dz * dz,
        t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
      if (Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < 1.2) return a.y + (b.y - a.y) * t;
    }
  return null;
}
for (const [id, pts] of Object.entries(TRAIL_DEFS)) NE_TRAILS.push(buildTrail(id, pts));
function buildTrail(id, pts) {
  const S = sampled(pts, 1),
    P = S.pts,
    m = P.length,
    raw = P.map((p) => baseH(p.x, p.z));
  // mặt đường: trung bình trượt ±7 m của mặt đất dọc tuyến; hai đầu khớp đúng mặt đất (sân cửa hầm, mỏm, đường cũ)
  // bằng một đoạn bù mượt dài 16 m (không bám theo bờ dốc sát đầu tuyến)
  const avg = P.map((p, i) => {
    let s = 0,
      w = 0;
    for (let k = -7; k <= 7; k++) {
      const j = Math.max(0, Math.min(m - 1, i + k)),
        c = 1 - Math.abs(k) / 8;
      s += raw[j] * c;
      w += c;
    }
    return s / w;
  });
  const yA = onTrailY(P[0].x, P[0].z),
    yB = onTrailY(P[m - 1].x, P[m - 1].z),
    cA = (yA ?? raw[0]) - avg[0],
    cB = (yB ?? raw[m - 1]) - avg[m - 1];
  P.forEach((p, i) => (p.y = avg[i] + cA * (1 - ss(0, 16, i)) + cB * (1 - ss(0, 16, m - 1 - i))));
  return { id, pts: P, L: S.L };
}
/* băm đoạn đường mòn theo ô 8 m */
const TC = 8,
  TN = Math.ceil(NE.size / TC),
  TR = TRAIL_W / 2 + 3.4,
  THASH = new Array(TN * TN),
  TSEG = [];
for (const T of NE_TRAILS)
  for (let i = 0; i < T.pts.length - 1; i++) {
    const a = T.pts[i],
      b = T.pts[i + 1],
      k = TSEG.length;
    TSEG.push([a.x, a.z, a.y, b.x, b.z, b.y]);
    const i0 = Math.floor((Math.min(a.x, b.x) - TR - NE.x0) / TC),
      i1 = Math.floor((Math.max(a.x, b.x) + TR - NE.x0) / TC),
      j0 = Math.floor((Math.min(a.z, b.z) - TR - NE.z0) / TC),
      j1 = Math.floor((Math.max(a.z, b.z) + TR - NE.z0) / TC);
    for (let j = Math.max(0, j0); j <= Math.min(TN - 1, j1); j++) for (let ii = Math.max(0, i0); ii <= Math.min(TN - 1, i1); ii++) (THASH[j * TN + ii] ||= []).push(k);
  }
const _tq = { d: 0, y: 0 };
/** đường mòn gần nhất { d, y } hoặc null nếu xa hơn tầm ảnh hưởng */
export function neTrailQ(x, z) {
  const ci = Math.floor((x - NE.x0) / TC),
    cj = Math.floor((z - NE.z0) / TC);
  if (ci < 0 || cj < 0 || ci >= TN || cj >= TN) return null;
  const L = THASH[cj * TN + ci];
  if (!L) return null;
  let best = TR;
  for (const k of L) {
    const [ax, az, ay, bx, bz, by] = TSEG[k],
      dx = bx - ax,
      dz = bz - az,
      l2 = dx * dx + dz * dz,
      t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0,
      d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) {
      best = d;
      _tq.y = ay + (by - ay) * t;
    }
  }
  if (best >= TR) return null;
  _tq.d = best;
  return _tq;
}

/* bậc đá trên đoạn dốc (> 22%): mỗi bậc cao ≤ 0.18 m, mặt bậc nằm ngang; người đi đặt chân đúng mặt bậc (nesplit.js) */
export const NE_STEPS = [];
for (const T of NE_TRAILS) {
  const P = T.pts;
  let i = 0;
  while (i < P.length - 1) {
    const g = (j) => (P[Math.min(P.length - 1, j + 2)].y - P[Math.max(0, j - 2)].y) / 4;
    if (Math.abs(g(i)) < 0.22) {
      i++;
      continue;
    }
    // một đợt: chạy tới khi hết dốc
    let j = i;
    while (j < P.length - 1 && Math.abs(g(j)) >= 0.18) j++;
    // bậc bám đúng mặt cắt dọc: chia đợt theo các mức cao đều nhau (≤ 0.18 m), mép bậc đặt ở chỗ mặt đường cắt qua mức đó
    const y0 = P[i].y,
      y1 = P[j].y,
      n = Math.max(1, Math.ceil(Math.abs(y1 - y0) / 0.18)),
      r = (y1 - y0) / n,
      at = (u) => {
        const i0 = Math.min(P.length - 2, Math.floor(u)),
          f = u - i0;
        return { x: P[i0].x + (P[i0 + 1].x - P[i0].x) * f, z: P[i0].z + (P[i0 + 1].z - P[i0].z) * f };
      },
      yAt = (u) => {
        const i0 = Math.min(P.length - 2, Math.floor(u));
        return P[i0].y + (P[i0 + 1].y - P[i0].y) * (u - i0);
      };
    // u tại đó mặt đường (đơn điệu hoá theo hướng đợt) lần đầu vượt mức y0 + k*r
    const cross = [i];
    {
      let u = i,
        best = 0;
      for (let k = 1; k < n; k++) {
        const lv = k * Math.abs(r);
        while (u < j && best < lv) {
          u = Math.min(j, u + 0.05);
          best = Math.max(best, (yAt(u) - y0) * Math.sign(r));
        }
        cross.push(u);
      }
      cross.push(j);
    }
    // bậc quá nông (< 0.3 m) gộp: dời mép để mỗi bậc sâu tối thiểu 0.3 m
    for (let k = 1; k < cross.length; k++) cross[k] = Math.max(cross[k], cross[k - 1] + 0.3);
    if (cross[n] > j + 0.5) {
      // dồn lại đều nếu bị đẩy quá cuối đợt
      for (let k = 0; k <= n; k++) cross[k] = i + ((j - i) * k) / n;
    }
    for (let k = 0; k < n; k++) {
      // bậc k phủ [cross[k], cross[k+1]]; mặt bậc = mức phía cao hơn
      const pa = at(cross[k]),
        pb = at(cross[k + 1]),
        ym = y0 + r * (k + (r > 0 ? 1 : 0)),
        mx = (pa.x + pb.x) / 2,
        mz = (pa.z + pb.z) / 2;
      NE_STEPS.push({ x: mx, z: mz, y: ym, yaw: Math.atan2(pb.x - pa.x, pb.z - pa.z), depth: Math.hypot(pb.x - pa.x, pb.z - pa.z) + 0.06, w: TRAIL_W * 0.9 });
    }
    i = j;
  }
}

/** độ cao cuối (trước khi lấy mẫu lưới): mặt đất + rãnh đường mòn */
export function detailH(x, z) {
  let h = baseH(x, z);
  const t = neTrailQ(x, z);
  if (t) {
    const w = 1 - ss(TRAIL_W * 0.5 + 0.3, TRAIL_W * 0.5 + 3.2, t.d),
      ty = t.y - 0.08 * (1 - ss(0, TRAIL_W * 0.5, t.d));
    h += (ty - h) * w;
  }
  return h;
}

/* ---------------- lưới độ cao chi tiết 1 m (tính dần khi cần) ---------------- */
export const NE_GS = 1;
export const NE_NG = Math.round(NE.size / NE_GS);
const GN = NE_NG + 1,
  GH = new Float32Array(GN * GN).fill(NaN);
export function neHv(i, j) {
  const k = j * GN + i;
  let h = GH[k];
  if (h !== h) GH[k] = h = detailH(NE.x0 + i * NE_GS, NE.z0 + j * NE_GS);
  return h;
}
export const inNE = (x, z) => x > NE.x0 && x < NE.x1 && z > NE.z0 && z < NE.z1;
/** độ cao đúng trên lưới tam giác mịn (-99 ngoài khung đảo) */
export function neH(x, z) {
  if (!inNE(x, z)) return -99;
  const fx = (x - NE.x0) / NE_GS,
    fz = (z - NE.z0) / NE_GS,
    i = Math.min(NE_NG - 1, Math.floor(fx)),
    j = Math.min(NE_NG - 1, Math.floor(fz)),
    u = fx - i,
    v = fz - j;
  const ha = neHv(i, j),
    hb = neHv(i, j + 1),
    hc = neHv(i + 1, j + 1),
    hd = neHv(i + 1, j);
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}

// mặt đất đi bộ / cây / cỏ / hoa (hAt) theo lưới mịn; đáy biển (bọt sóng, màu nước) theo hình đảo mới
ISLET_H.ne = neH;
ISLET_SHAPE.ne = baseH;

/* ---------------- cầu treo: hình học mặt bằng ---------------- */
/** s: dọc cầu từ đầu tây (trên thềm tây), c: ngang (+ phía nam/ngược chiều t) ; mặt ván deckY(s) */
export const BRG = (() => {
  const s0 = BR.eW + 4.5,
    s1 = BR.eE + 4.5,
    A = canyonPt(BR.t, -s0),
    L = s0 + s1,
    ux = A.nx,
    uz = A.nz,
    cx = -uz,
    cz = ux;
  const B = {
    A: { x: A.x, z: A.z },
    L,
    ux,
    uz,
    cx,
    cz,
    Y: BR.Y,
    HW: 1.15, // nửa bề rộng lối đi (mép trong lan can)
    FW: 1.6, // nửa bề rộng khung thép (đầu dầm ngang, mặt phẳng cáp)
    sag: BR.sag,
    tower: [s0 - BR.eW - 2.3, L - (s1 - BR.eE - 2.3)], // s của hai cặp tháp (cách mép thềm 2.3 m)
    towerH: 9.5,
    anchor: [-(BR.depth - 4.5 - 2.2), L + (BR.depth - 4.5 - 2.2)], // khối neo cáp gần vách sau thềm
    anchorC: 5,
    cableLow: 1.45, // điểm thấp nhất của cáp chính so với Y
  };
  B.deckY = (s) => B.Y + 0.15 - B.sag * Math.sin(Math.PI * Math.max(0, Math.min(1, s / L)));
  B.at = (s, c = 0) => ({ x: B.A.x + ux * s + cx * c, z: B.A.z + uz * s + cz * c });
  B.local = (x, z) => [(x - B.A.x) * ux + (z - B.A.z) * uz, (x - B.A.x) * cx + (z - B.A.z) * cz];
  // cáp chính: parabol giữa hai đỉnh tháp
  const [t0, t1] = B.tower,
    yT = B.Y + B.towerH,
    yL = B.Y + B.cableLow;
  B.cableY = (s) => {
    if (s <= t0) return B.Y + 1.2 + ((yT - B.Y - 1.2) * (s - B.anchor[0])) / (t0 - B.anchor[0]);
    if (s >= t1) return B.Y + 1.2 + ((yT - B.Y - 1.2) * (B.anchor[1] - s)) / (B.anchor[1] - t1);
    const u = (s - t0) / (t1 - t0);
    return yT - 4 * (yT - yL) * u * (1 - u);
  };
  return B;
})();
/** đung đưa mặt cầu: { y, c } dịch chuyển tại s; amp: hệ số (gió + người đi), tm: thời gian (giây) */
export function bridgeSway(s, tm, amp) {
  const w = Math.sin(Math.PI * Math.max(0, Math.min(1, s / BRG.L)));
  return {
    y: w * amp * (0.05 * Math.sin(tm * 1.31) + 0.03 * Math.sin(tm * 2.17 + 1.1)),
    c: w * amp * (0.07 * Math.sin(tm * 0.83 + 0.4) + 0.02 * Math.sin(tm * 1.9)),
  };
}

/** vùng bị khoét (vực) — để chặn người đi bước ra khỏi mép vực / thềm */
export function inCut(x, z) {
  const q = canyonQ(x, z);
  if (!q || q.t < -20 || q.t > CANYON.L + 20) return false;
  const a = Math.abs(q.lat);
  if (a > 75) return false;
  for (const S of SHELF) if (Math.sign(q.lat) == S.sd && a > S.a0 + 0.35 && q.t > S.t0 - 0.5 && q.t < S.t1 + 0.5) return false;
  return carved(x, z) < natural(x, z) - 1.0;
}

/* ---------------- bản đồ (minimap + bản đồ toàn cảnh) ---------------- */
/** mốc trên bản đồ nhỏ */
export const NE_MARKS = [
  { x: BRG.A.x + BRG.ux * (BRG.L / 2), z: BRG.A.z + BRG.uz * (BRG.L / 2), ic: 'building-bridge-2', name: 'Cầu treo' },
  ...Object.entries(PORTALS).map(([k, P]) => ({ x: P.x, z: P.z, ic: 'building-tunnel', name: 'Cửa hầm' + { W1: ' tây (dưới)', W2: ' tây (đầu cầu treo)', E1: ' đông (đầu cầu treo)', E2: ' đông (dưới)' }[k] })),
  { x: HELI.x, z: HELI.z, ic: 'helicopter-landing', name: 'Bãi đáp trực thăng' },
];
/** vẽ lên canvas theo mét thế giới (ctx đã đặt transform: 1 đơn vị = 1 m); k: hệ số nét (bản đồ toàn cảnh to hơn tỉ lệ) */
export function drawNeMap(c, k = 1) {
  const line = (pts, col, w, dash = null) => {
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p.x, p.z) : c.moveTo(p.x, p.z)));
    c.setLineDash(dash ? dash.map((d) => d * k) : []);
    c.strokeStyle = col;
    c.lineWidth = w * k;
    c.stroke();
  };
  c.save();
  c.lineCap = c.lineJoin = 'round';
  // đường mòn đá
  for (const T of NE_TRAILS) {
    const P = T.pts.filter((_, i) => i % 3 == 0 || i == T.pts.length - 1);
    line(P, 'rgba(40,30,20,.35)', TRAIL_W + 0.8);
    line(P, '#d9d3c6', Math.max(2, TRAIL_W));
  }
  // hầm ngầm: nét đứt
  for (const T of TUNNELS) {
    const P = T.pts.filter((_, i) => i % 4 == 0 || i == T.pts.length - 1);
    line(P, 'rgba(20,16,12,.55)', HW_T * 2 + 0.6);
    line(P, '#f2e6c8', 1.3, [3.2, 2.4]);
  }
  // thềm đầu cầu, mỏm trực thăng (nền sỏi)
  c.setLineDash([]);
  c.fillStyle = '#b8b0a2';
  for (const S of SHELF) {
    c.beginPath();
    for (const [t, a] of [
      [S.t0, S.a0],
      [S.t1, S.a0],
      [S.t1, S.a1],
      [S.t0, S.a1],
    ]) {
      const p = canyonPt(t, S.sd * a);
      c.lineTo(p.x, p.z);
    }
    c.closePath();
    c.fill();
  }
  c.beginPath();
  c.arc(HELI.x, HELI.z, HELI.r, 0, Math.PI * 2);
  c.fill();
  // bãi đáp trực thăng (helipad.js): sàn bê tông, viền vàng, chữ H
  c.beginPath();
  c.arc(HELI.x, HELI.z, 12.5, 0, Math.PI * 2);
  c.fillStyle = '#9d9a94';
  c.fill();
  c.strokeStyle = '#e2b21c';
  c.lineWidth = 1.2 * k;
  c.stroke();
  c.strokeStyle = '#f4f2ea';
  c.lineWidth = 1.1 * k;
  c.beginPath();
  c.moveTo(HELI.x - 2.6, HELI.z - 1.4);
  c.lineTo(HELI.x + 2.6, HELI.z - 1.4);
  c.moveTo(HELI.x - 2.6, HELI.z + 1.4);
  c.lineTo(HELI.x + 2.6, HELI.z + 1.4);
  c.moveTo(HELI.x, HELI.z - 1.4);
  c.lineTo(HELI.x, HELI.z + 1.4);
  c.stroke();
  // cầu treo: ván gỗ + cáp hai bên + tháp
  const a = BRG.at(0),
    b = BRG.at(BRG.L);
  line([a, b], 'rgba(30,20,12,.7)', BRG.FW * 2 + 1.2);
  line([a, b], '#a57a4e', BRG.HW * 2);
  for (const sd of [-1, 1]) line([BRG.at(BRG.anchor[0], sd * BRG.anchorC), BRG.at(BRG.tower[0], sd * BRG.FW), BRG.at(BRG.tower[1], sd * BRG.FW), BRG.at(BRG.anchor[1], sd * BRG.anchorC)], '#5c6268', 0.6);
  c.fillStyle = '#4a5056';
  for (const s of BRG.tower)
    for (const sd of [-1, 1]) {
      const p = BRG.at(s, sd * BRG.FW);
      c.fillRect(p.x - 0.6 * k, p.z - 0.6 * k, 1.2 * k, 1.2 * k);
    }
  c.restore();
}
/** tên khu vực khi đứng trên Đảo Vọng Hải (null nếu không thuộc khu riêng) */
export function neArea(x, z, feet) {
  if (!inNE(x, z)) return null;
  const [s, cc] = BRG.local(x, z);
  if (s > -0.5 && s < BRG.L + 0.5 && Math.abs(cc) < BRG.HW + 0.6 && feet > BRG.Y - 3) return 'Cầu treo';
  const q = tunnelQ(x, z);
  if (q && Math.abs(q.lat) < HW_T + 0.4 && q.t > 0 && q.t < q.T.L && feet < q.T.F(q.t) + 2.6) return q.T.name;
  const c = canyonQ(x, z);
  if (c) for (const S of SHELF) if (Math.sign(c.lat) == S.sd && Math.abs(c.lat) > S.a0 - 1 && Math.abs(c.lat) < S.a1 + 1 && c.t > S.t0 - 1 && c.t < S.t1 + 1 && Math.abs(feet - S.Y) < 3) return 'Đầu cầu treo';
  if (Math.hypot(x - HELI.x, z - HELI.z) < HELI.r + 2) return 'Bãi đáp trực thăng Vọng Hải';
  const t = neTrailQ(x, z);
  if (t && t.d < TRAIL_W / 2 + 1.2) return 'Đường mòn đá';
  return null;
}
