/* Uốn khúc tự nhiên cho suối (hàm thuần, không phụ thuộc three.js).
 * Từ đường tâm "gốc" (thường là hướng dốc nhất / tuyến vẽ tay), dời ngang theo pháp tuyến một độ lệch o(s):
 * - chuỗi thùy nửa sóng xen kẽ hai bên, mỗi thùy dài / biên độ ngẫu nhiên có seed (mulberry32), dạng sine-generated
 *   lệch nhẹ xuôi dòng (khúc cua trôi về hạ lưu như suối thật);
 * - biên độ giảm ở chỗ dốc (suối dốc chảy thẳng hơn), bán kính cong tối thiểu ~Rmin;
 * - ôm theo đường đồng mức: không dời sang chỗ mặt đất cao hơn tim gốc quá maxClimb (rãnh khắc không thành hào sâu);
 * - giữ nguyên các điểm neo (cầu, cối nước, bậc đá, thác, hồ...): độ lệch = 0 quanh neo, mở dần ra ngoài;
 * - tránh vật cản (đường mòn chạy dọc bờ, nhà...): hàm ok(x, z) -> false thì không dời tim suối tới đó.
 * Trả về điểm mới (1:1 với điểm lấy mẫu đều của đường gốc), kèm ex = độ cao đất phải khắc thêm so với tim gốc. */
import { mulberry32 } from './rng.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** lấy mẫu đều polyline [[x,z],...] bước `step` m: [{x,z,s,nx,nz}] (n = pháp tuyến trái của hướng chảy) */
export function resample(pts, step = 1) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = L[L.length - 1],
    n = Math.max(2, Math.round(len / step)),
    out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * len;
    while (k < pts.length - 2 && L[k + 1] < s) k++;
    const t = (s - L[k]) / Math.max(1e-6, L[k + 1] - L[k]);
    out.push({ x: pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, z: pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t, s });
  }
  // tiếp tuyến trơn (sai phân ±3 mẫu)
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - 3)],
      b = out[Math.min(out.length - 1, i + 3)],
      l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.tx = (b.x - a.x) / l;
    p.tz = (b.z - a.z) / l;
    p.nx = -p.tz;
    p.nz = p.tx;
  });
  return out;
}

function smooth(a, r) {
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    let s = 0,
      w = 0;
    for (let k = -r; k <= r; k++) {
      const j = i + k;
      if (j < 0 || j >= a.length) continue;
      const q = 1 - Math.abs(k) / (r + 1);
      s += a[j] * q;
      w += q;
    }
    out[i] = s / w;
  }
  return out;
}

/**
 * @param pts  đường gốc [[x,z],...] theo chiều chảy
 * @param o.seed      seed ngẫu nhiên
 * @param o.amp       biên độ tối đa (m) hoặc hàm (p, i) -> m
 * @param o.lobe      [min, max] độ dài một thùy (nửa bước sóng, m)
 * @param o.rmin      bán kính cong tối thiểu (m)
 * @param o.pins      [{x, z, r, ramp}] neo: |s - s_neo| < r thì độ lệch 0, mở dần trong ramp m
 * @param o.pinStart  đoạn đầu giữ nguyên (m); o.pinEnd: đoạn cuối giữ nguyên (m)
 * @param o.h         hàm độ cao (x, z) (để ôm đồng mức + giảm biên độ chỗ dốc); o.maxClimb (m)
 * @param o.ok        hàm (x, z) -> true nếu tim suối được phép ở đó
 * @param o.step      bước lấy mẫu (m)
 * @returns { pts: [[x, z, ex]], base, off }
 */
export function meander(pts, o = {}) {
  const { seed = 1, amp = 3, lobe = [10, 17], rmin = 4, pins = [], pinStart = 0, pinEnd = 0, h = null, maxClimb = 0.9, ok = null, step = 1 } = o;
  const B = resample(pts, step),
    N = B.length,
    len = B[N - 1].s,
    rng = mulberry32(seed),
    r = (a, b) => a + (b - a) * rng(),
    Amax = typeof amp == 'number' ? amp : 4;

  /* 1) bao biên độ: neo, đầu / cuối (0 trong vùng neo, mở dần trong ramp m) */
  const sPin = pins.map((p) => {
    let bi = 0,
      bd = 1e9;
    B.forEach((q, i) => {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    return { s: B[bi].s, r: p.r ?? 4, ramp: p.ramp ?? 7 };
  });
  const env = new Float32Array(N),
    free = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const s = B[i].s;
    let e = ss(pinStart, pinStart + 8, s) * ss(pinEnd, pinEnd + 8, len - s);
    let f = s > pinStart && len - s > pinEnd;
    for (const q of sPin) {
      e *= ss(q.r, q.r + q.ramp, Math.abs(s - q.s));
      if (Math.abs(s - q.s) < q.r) f = false;
    }
    env[i] = e;
    free[i] = f ? 1 : 0;
  }

  /* 2) thùy nửa sóng xen kẽ hai bên, xếp vừa khít từng đoạn tự do giữa các neo */
  const raw = new Float32Array(N);
  let sg = rng() < 0.5 ? 1 : -1;
  for (let i = 0; i < N; ) {
    if (!free[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < N - 1 && free[j + 1]) j++;
    const a0 = B[i].s,
      Lf = B[j].s - a0,
      n = Math.max(1, Math.round(Lf / r(lobe[0], lobe[1]))),
      cuts = [0];
    for (let k = 1; k < n; k++) cuts.push((k + r(-0.18, 0.18)) * (Lf / n));
    cuts.push(Lf);
    for (let k = 0; k < n; k++) {
      const L = cuts[k + 1] - cuts[k],
        aMax = (L * L) / (Math.PI * Math.PI * rmin), // giới hạn độ cong ở đỉnh thùy
        a = Math.min(1, aMax / Amax) * r(0.6, 1),
        sk = r(0.1, 0.3); // lệch xuôi dòng
      for (let q = i; q <= j; q++) {
        const u = (B[q].s - a0 - cuts[k]) / L;
        if (u < 0 || u > 1) continue;
        const v = u + sk * Math.sin(Math.PI * u) * (u - 0.5) * 2; // dồn đỉnh thùy về hạ lưu
        raw[q] = sg * a * Math.sin(Math.PI * Math.max(0, Math.min(1, v)));
      }
      sg = -sg;
    }
    i = j + 1;
  }

  /* 3) giới hạn mỗi bên: dò ra ngoài từng 0.25 m tới khi gặp vật cản / đất cao quá maxClimb */
  const lim = [new Float32Array(N), new Float32Array(N)]; // [trái (+n), phải (-n)]
  const hb = h ? B.map((p) => h(p.x, p.z)) : null;
  for (let i = 0; i < N; i++) {
    const p = B[i];
    for (let side = 0; side < 2; side++) {
      const g = side ? -1 : 1;
      let d = 0;
      while (d < Amax + 1.5) {
        const dn = d + 0.25,
          x = p.x + p.nx * dn * g,
          z = p.z + p.nz * dn * g;
        if (ok && !ok(x, z)) break;
        if (h && h(x, z) - hb[i] > maxClimb) break;
        d = dn;
      }
      lim[side][i] = d;
    }
  }
  const clampOff = (v, i) => (v >= 0 ? Math.min(v, lim[0][i]) : -Math.min(-v, lim[1][i]));

  /* 4) biên độ theo độ dốc + trục lệch khỏi bên bị chặn (đường mòn dọc bờ...) để thùy hai bên đều có chỗ uốn */
  const bias = smooth(
    Float32Array.from({ length: N }, (_, i) => Math.max(-1.6, Math.min(1.6, (lim[0][i] - lim[1][i]) * 0.4))),
    6,
  );
  const tgt = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let A = typeof amp == 'number' ? amp : amp(B[i], i);
    if (h) {
      // suối dốc: thẳng hơn (lòng đá, ghềnh); thoải: uốn mạnh
      const a = B[Math.max(0, i - 4)],
        b = B[Math.min(N - 1, i + 4)],
        sl = Math.abs(h(a.x, a.z) - h(b.x, b.z)) / Math.max(1, b.s - a.s);
      A *= 1 - 0.5 * ss(0.2, 0.6, sl);
    }
    tgt[i] = (raw[i] * A + bias[i] * Math.abs(raw[i])) * env[i];
  }

  /* 5) kẹp rồi làm mượt vài lượt (độ cong liên tục, không gãy khúc) */
  let off = Float32Array.from(tgt, clampOff);
  const rs = Math.max(1, Math.round(2 / step));
  for (let it = 0; it < 3; it++) off = Float32Array.from(smooth(off, rs), clampOff);
  off = smooth(off, Math.max(1, Math.round(1.5 / step)));
  for (let i = 0; i < N; i++) off[i] = clampOff(off[i], i);

  const out = B.map((p, i) => {
    const x = p.x + p.nx * off[i],
      z = p.z + p.nz * off[i];
    return [x, z, h ? Math.max(0, h(x, z) - hb[i]) : 0];
  });
  return { pts: out, base: B, off };
}

/** độ cong có dấu (1/m) của chuỗi điểm {x,z,tx,tz,s} tại chỉ số i (dương = rẽ trái, về phía pháp tuyến n = (-tz, tx)) */
export function curvatureAt(P, i, w = 4) {
  const a = P[Math.max(0, i - w)],
    b = P[Math.min(P.length - 1, i + w)];
  let da = Math.atan2(b.tz, b.tx) - Math.atan2(a.tz, a.tx);
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  // n = (-tz, tx) là t quay +90° (từ +x sang +z): rẽ về phía n thì atan2(tz, tx) tăng
  return da / Math.max(0.1, b.s - a.s);
}

/** gắn độ cong k (có dấu, làm mượt) + độ gắt khúc cua b (0..1, 1 ~ bán kính <= rFull m) cho chuỗi điểm */
export function tagBends(P, rFull = 6, w = 4) {
  const k = P.map((_, i) => curvatureAt(P, i, w));
  const n = P.length,
    r = w;
  for (let i = 0; i < n; i++) {
    let s = 0,
      c = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) {
      s += k[j];
      c++;
    }
    P[i].k = s / c;
    P[i].b = Math.min(1, Math.abs(P[i].k) * rFull);
  }
  return P;
}
