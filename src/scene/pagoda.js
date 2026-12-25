/* Chùa Vân Sơn trên sườn tây bắc Đảo núi lớn (~152 m, dưới đỉnh 228 m, cách đỉnh ~65 m):
 * cổng tam quan mái cong (cột gỗ lim sơn son, trụ biểu xây, hoành phi), sân đá trước cổng nối đường mòn lên đỉnh,
 * bậc đá dài dốc 3 đợt (bậc ≤ 0.18 m) có thành bậc + cột đèn lồng đỏ, sân lát gạch Bát Tràng, lan can gạch rêu,
 * chính điện 5 gian mái cong lợp ngói mũi (âm dương) đầu đao uốn, bờ nóc lưỡng long chầu nguyệt, cột lim sơn son,
 * hoành phi câu đối thếp vàng, trong điện tượng Phật ngồi toà sen trên bệ ba cấp + nến (ánh nến lung linh) + bát hương,
 * tháp chuông hai tầng mái có chuông đồng (đứng gần nhấn E để thỉnh: chày gỗ đánh, chuông đung đưa, tiếng ngân),
 * cây bồ đề (bồn đá tròn) + hai cây đại hoa trắng, lư hương đồng có khói nhang, bể nước + hòn non bộ,
 * ban đêm đèn lồng đỏ dọc bậc và quanh sân.
 * Địa hình: san mềm (sân trước cổng, hành lang bậc, nền sân) qua MTN_MODS, giữ nguyên đường mòn.
 * Texture CC0 Poly Haven (xem CREDITS): Ceramic Roof 01, Roof Tiles, Lacquered Cherry Wood, Rosewood Veneer 1,
 * Yellow Plaster, Worn Mossy Plasterwall, Mossy Brick, Sandstone Blocks 05, Red Sandstone Pavement,
 * Terracotta Floor Tiles, Chinese Hackberry Bark, Bark Platanus; + Old Wood Floor, Metal 035 (ambientCG) đã có. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CLEAR_CIRCLES, CLEAR_FNS } from './route.js';
import { MTN_MODS, TRAILS, trailQ } from './mtnpatch.js';
import { MOSSY, instanced, matte, pbrMat } from './props.js';
import { addGrime, skirtRect } from './groundgrime.js';
import { broadleaf } from './trees.js';
import { WIND, foliage, windy } from './util.js';
import { mulberry32, rngKit } from './rng.js';
import { bellGeo, bodhiTex, boxUVp, buddhaGeo, censerGeo, frangipaniTex, grime, lanternGeo, nonIdx, plaqueTex, roofGeo, roofTrim, smokeTex, taperTube } from './pagodaparts.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---------------- vị trí + trục ---------------- */
// điểm trên đường mòn lên đỉnh (khúc tây bắc) nơi cổng chùa mở ra; trục chùa hướng lên dốc về phía đông
const T_REF = { x: -1659.7, z: 755.1 },
  C_REF = { x: -1618, z: 760 };
const TP = (() => {
  const tr = TRAILS.find((t) => t.name == 'summit');
  let best = null,
    bd = 1e9;
  for (const p of tr ? tr.pts : []) {
    const d = Math.hypot(p.x - T_REF.x, p.z - T_REF.z);
    if (d < bd) ((bd = d), (best = p));
  }
  return best || { x: T_REF.x, z: T_REF.z, y: 137 };
})();
const UX = (() => {
  const dx = C_REF.x - TP.x,
    dz = C_REF.z - TP.z,
    l = Math.hypot(dx, dz);
  return { x: dx / l, z: dz / l };
})();
const VX = { x: -UX.z, z: UX.x };
/** cục bộ (s dọc trục lên chùa, v ngang) -> thế giới */
const toW = (s, v) => [TP.x + UX.x * s + VX.x * v, TP.z + UX.z * s + VX.z * v];
const toL = (x, z) => {
  const dx = x - TP.x,
    dz = z - TP.z;
  return [dx * UX.x + dz * UX.z, dx * VX.x + dz * VX.z];
};
const ROT = Math.atan2(-UX.z, UX.x); // quay nhóm: +x cục bộ -> trục s, +z cục bộ -> trục v

/* ---------------- kích thước ---------------- */
const TY = TP.y - 0.06, // mặt đường mòn
  Y0 = TY + 0.18, // sân đá trước cổng
  Y = 152.4, // mặt sân chùa
  S0 = 10.2, // chân bậc
  FW = 6.5, // nửa rộng sân trước cổng
  SW = 1.6, // nửa rộng mặt bậc
  CW = 0.45, // dày thành bậc
  TREAD = 0.3,
  LAND = 1.6;
// bậc: N bậc chia 3 đợt, 2 chiếu nghỉ
const STEPS = (() => {
  const N = Math.ceil((Y - Y0) / 0.18),
    r = (Y - Y0) / N,
    f1 = Math.round(N / 3),
    f2 = Math.round(N / 3),
    out = [];
  let s = S0;
  for (let i = 1; i <= N; i++) {
    const land = i == f1 || i == f1 + f2;
    out.push({ s0: s, y: Y0 + i * r, land });
    s += land ? LAND : TREAD;
  }
  return { N, r, list: out, f1, f2 };
})();
const S1 = STEPS.list[STEPS.N - 1].s0, // mép sân chùa (bậc cuối = mặt sân)
  PD = 29, // sâu nền sân
  PW = 13; // nửa rộng nền sân
/** mặt bậc tại s */
function stepTop(s) {
  if (s < S0) return Y0;
  if (s >= S1) return Y;
  const L = STEPS.list;
  let lo = 0,
    hi = L.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (L[m].s0 <= s) lo = m;
    else hi = m - 1;
  }
  return L[lo].y;
}
/** đường mũi bậc (tuyến dốc qua mép các bậc, phẳng ở chiếu nghỉ) — cho thành bậc */
const NOSE = (() => {
  const L = STEPS.list,
    P = [[S0 - 0.6, Y0]];
  P.push([S0, Y0]);
  for (let i = 0; i < L.length; i++) {
    if (L[i].land || i == L.length - 1) {
      P.push([L[i].s0, L[i].y]);
      if (L[i].land) P.push([L[i].s0 + LAND, L[i].y]);
    }
  }
  P.push([S1 + 0.8, Y]);
  return P;
})();
const noseY = (s) => {
  for (let i = 1; i < NOSE.length; i++)
    if (s <= NOSE[i][0]) {
      const [a, ya] = NOSE[i - 1],
        [b, yb] = NOSE[i];
      return ya + ((yb - ya) * (s - a)) / Math.max(1e-6, b - a);
    }
  return Y;
};
// chính điện
const P0 = S1 + 18.2,
  P1 = S1 + 28.0,
  HC = (P0 + P1) / 2,
  HV = 8.3, // nửa rộng nền điện
  PL = 0.66, // cao nền điện (4 bậc 0.165)
  YH = Y + PL,
  COLV = [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5],
  ROWS = [HC - 3.6, HC - 1.2, HC + 1.2, HC + 3.6];
// tháp chuông
const BT = { s: S1 + 6.6, v: 8.4, h: 2.2, y: Y + PL };
// cổng
const GS = 5.6;
// cây, lư hương, bể nước
const BODHI = { s: S1 + 5.4, v: -8.4, r: 1.6 },
  FRANG = [
    { s: S1 + 16.0, v: 5.9 },
    { s: S1 + 16.0, v: -5.9 },
  ],
  CENSER = { s: S1 + 11, v: 0 },
  BASIN = { s: S1 + 12.6, v: -9.0, ls: 1.5, lv: 1.0, h: 0.75 };

export const PAGODA = (() => {
  const [x, z] = toW(S1 + PD / 2, 0),
    [gx, gz] = toW(GS, 0),
    [bx, bz] = toW(BT.s, BT.v);
  const rect = (s0, s1, v0, v1, fill) => ({ fill, pts: [toW(s0, v0), toW(s1, v0), toW(s1, v1), toW(s0, v1)] });
  // mặt bằng cho bản đồ (toạ độ thế giới): sân trước cổng, bậc, sân chùa, chính điện, tháp chuông, cổng
  const plan = [
    rect(1.0, S0, -FW, FW, '#a59a8c'),
    rect(S0, S1, -SW - CW, SW + CW, '#9c9184'),
    rect(S1, S1 + PD, -PW, PW, '#b88a6a'),
    rect(HC - 5.1, HC + 5.1, -9.0, 9.0, '#6e4a3a'),
    rect(BT.s - 2.75, BT.s + 2.75, BT.v - 2.75, BT.v + 2.75, '#7a5444'),
    rect(GS - 2.25, GS + 2.25, -4.6, 4.6, '#7a5444'),
  ];
  /** vị trí (x, z) có thuộc khuôn viên chùa không: 'hall' | 'yard' | 'stair' | 'gate' | null */
  const where = (wx, wz) => {
    const [s, v] = toL(wx, wz);
    if (s >= P0 && s <= P1 && Math.abs(v) <= HV) return 'hall';
    if (s >= S1 && s <= S1 + PD && Math.abs(v) <= PW) return 'yard';
    if (s >= S0 && s < S1 && Math.abs(v) <= SW + CW) return 'stair';
    if (s >= 1.0 && s < S0 && Math.abs(v) <= FW) return 'gate';
    return null;
  };
  return { x, z, y: Y, gate: { x: gx, z: gz }, bell: { x: bx, z: bz }, name: 'Chùa Vân Sơn', S1, PD, PW, toL, toW, plan, where };
})();

/* ---------------- san địa hình (mềm, không chạm đường mòn) ---------------- */
const REG = [
  { s0: 1.0, s1: S0 + 0.3, v: FW, t: () => Y0 - 0.1, m: 1.2 },
  { s0: S0, s1: S1, v: SW + CW, t: (s) => stepTop(Math.max(S0, Math.min(S1 - 0.01, s))) - 0.3, m: 1.8 },
  { s0: S1, s1: S1 + PD, v: PW, t: () => Y - 0.1, m: 1.8 },
];
MTN_MODS.push((x, z, h) => {
  const [s, v] = toL(x, z);
  if (s < -8 || s > S1 + PD + 22 || Math.abs(v) > PW + 22) return h;
  let bw = 0,
    bt = h,
    inside = false;
  for (const R of REG) {
    const ds = Math.max(R.s0 - s, 0, s - R.s1),
      dv = Math.max(Math.abs(v) - R.v, 0),
      d = Math.hypot(ds, dv),
      tg = R.t(s);
    const B = Math.min(16, 4 + 0.8 * Math.abs(h - tg));
    const w = d <= R.m ? 1 : 1 - ss(R.m, R.m + B, d);
    if (d <= 0.4) inside = true;
    if (w > bw + 1e-6) ((bw = w), (bt = tg));
  }
  if (bw <= 0) return h;
  // giữ nguyên đường mòn
  const t = trailQ(x, z);
  if (t && !inside) bw *= ss(0.95, 2.2, t.d);
  return h + (bt - h) * bw;
});
// chừa cây / cỏ / hoa / đá
CLEAR_FNS.push((x, z, pad) => {
  const [s, v] = toL(x, z);
  for (const R of REG) {
    const ds = Math.max(R.s0 - s, 0, s - R.s1),
      dv = Math.max(Math.abs(v) - R.v, 0);
    if (Math.hypot(ds, dv) < R.m + 1.5 + pad) return true;
  }
  return false;
});
{
  const add = (s, v, r) => {
    const [x, z] = toW(s, v);
    CLEAR_CIRCLES.push({ x, z, r });
  };
  add(5.5, 0, 9);
  for (let s = S0; s < S1; s += 4) add(s, 0, 4.6);
  for (let s = S1 + 6; s < S1 + PD; s += 9) for (const v of [-8, 0, 8]) add(s, v, 8.6);
}

/* ---------------- dựng ---------------- */
export function addPagoda(scene, { hud = document.body } = {}) {
  const K = rngKit(mulberry32(1688));
  const G = {}; // key -> [geometry] (toạ độ cục bộ)
  const put = (k, g) => (G[k] ||= []).push(g);
  const box = (k, ls, h, lv, s, y, v, ry = 0) => put(k, new THREE.BoxGeometry(ls, h, lv).rotateY(ry).translate(s, y, v));
  /** khối 2 đầu (thành bậc / lan can dốc): từ (sa, ya) tới (sb, yb) trên đỉnh, dày theo v [v0, v1], đáy thấp hơn đỉnh `dep` */
  const slab = (k, sa, ya, sb, yb, v0, v1, dep) => {
    const p = [
      [sa, ya - dep, v0],
      [sb, yb - dep, v0],
      [sb, yb, v0],
      [sa, ya, v0],
      [sa, ya - dep, v1],
      [sb, yb - dep, v1],
      [sb, yb, v1],
      [sa, ya, v1],
    ];
    const F = [
      [0, 1, 2, 3],
      [5, 4, 7, 6],
      [3, 2, 6, 7],
      [4, 5, 1, 0],
      [4, 0, 3, 7],
      [1, 5, 6, 2],
    ];
    const pos = [];
    for (const [a, b, c, d] of F) for (const i of [a, c, b, a, d, c]) pos.push(...p[i]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    put(k, g);
  };
  const cyl = (k, rt, rb, h, s, y, v, n = 14) => put(k, new THREE.CylinderGeometry(rt, rb, h, n).translate(s, y + h / 2, v));
  const segs = [],
    circles = [];
  const W = (s, v) => toW(s, v);
  const seg = (sa, va, sb, vb, r, top, bot) => {
    const [ax, az] = W(sa, va),
      [bx, bz] = W(sb, vb);
    segs.push({ ax, az, bx, bz, r, top, bot });
  };
  const circ = (s, v, r, y) => {
    const [x, z] = W(s, v);
    circles.push({ x, z, r, y });
  };
  const rectSegs = (s0, s1, v0, v1, top, r = 0.08) => {
    seg(s0, v0, s1, v0, r, top);
    seg(s1, v0, s1, v1, r, top);
    seg(s1, v1, s0, v1, r, top);
    seg(s0, v1, s0, v0, r, top);
  };

  /* ===== sân đá trước cổng + bậc nối đường mòn ===== */
  box('step', 0.62, 0.3, 6.4, 1.3, TY + 0.09 - 0.15, 0);
  box('step', S0 - 1.6, 0.3, FW * 2, (1.6 + S0) / 2, Y0 - 0.15, 0);
  // bó vỉa đá quanh sân trước cổng
  for (const sd of [-1, 1]) box('stone', S0 - 1.4, 0.5, 0.3, (1.5 + S0) / 2, Y0 - 0.2, sd * (FW + 0.15));

  /* ===== bậc đá + thành bậc ===== */
  {
    const L = STEPS.list;
    for (let i = 0; i < L.length - 1; i++) {
      const a = L[i],
        b = L[i + 1],
        d = b.s0 - a.s0,
        base = noseY(a.s0) - 1.4;
      // khối bậc: mặt + mũi bậc (đá liền khối), đáy chôn xuống
      box('step', d + 0.03, a.y - base, SW * 2, a.s0 + d / 2, (a.y + base) / 2, 0);
      // gờ mũi bậc hơi nhô
      box('step', 0.06, 0.05, SW * 2 - 0.04, a.s0 + 0.01, a.y - 0.025, 0);
    }
    // bậc đầu tiên (từ sân cổng)
    // thành bậc: khối dốc theo mũi bậc, cao 0.62 trên mặt bậc
    for (const sd of [-1, 1]) {
      for (let k = 1; k < NOSE.length; k++) {
        const [a, ya] = NOSE[k - 1],
          [b, yb] = NOSE[k];
        if (b - a < 1e-3) continue;
        const v0 = sd * SW,
          v1 = sd * (SW + CW);
        slab('stone', a, ya + 0.62, b, yb + 0.62, Math.min(v0, v1), Math.max(v0, v1), 2.2);
        // gờ đỉnh thành bậc (đá phiến rộng hơn)
        slab('cope', a, ya + 0.7, b, yb + 0.7, Math.min(v0, v1) - 0.05, Math.max(v0, v1) + 0.05, 0.08);
      }
      seg(S0 - 0.6, sd * (SW + CW / 2), S1 + 0.8, sd * (SW + CW / 2), CW / 2, Y + 0.7);
    }
  }

  /* ===== nền sân chùa: lát gạch, lan can gạch, tường chắn ===== */
  box('pave', PD, 0.3, PW * 2, S1 + PD / 2, Y - 0.15, 0);
  {
    const parapet = (sa, va, sb, vb) => {
      const len = Math.hypot(sb - sa, vb - va),
        ry = -Math.atan2(vb - va, sb - sa),
        cs = (sa + sb) / 2,
        cv = (va + vb) / 2;
      put('brick', new THREE.BoxGeometry(len, 1.3, 0.34).rotateY(ry).translate(cs, Y - 0.6 + 0.65 - 0.0, cv)); // đáy chôn 0.6
      put('cope', new THREE.BoxGeometry(len + 0.06, 0.1, 0.46).rotateY(ry).translate(cs, Y + 0.75, cv));
      // trụ lan can mỗi ~3 m
      const n = Math.max(1, Math.round(len / 3));
      for (let i = 0; i <= n; i++) {
        const t = i / n,
          s = sa + (sb - sa) * t,
          v = va + (vb - va) * t;
        box('stone', 0.44, 1.05, 0.44, s, Y + 0.45, v);
        box('cope', 0.54, 0.1, 0.54, s, Y + 1.0, v);
        put('cope', new THREE.SphereGeometry(0.13, 10, 8).scale(1, 1.3, 1).translate(s, Y + 1.17, v));
      }
      const [ax, az] = W(sa, va),
        [bx, bz] = W(sb, vb);
      segs.push({ ax, az, bx, bz, r: 0.22, top: Y + 0.78 });
    };
    const e = 0.17;
    // mặt trước (chừa lối bậc), hai bên, phía sau
    parapet(S1 + e, SW + CW + 0.2, S1 + e, PW - e);
    parapet(S1 + e, -(SW + CW + 0.2), S1 + e, -(PW - e));
    parapet(S1 + e, PW - e, S1 + PD - e, PW - e);
    parapet(S1 + e, -(PW - e), S1 + PD - e, -(PW - e));
    parapet(S1 + PD - e, -(PW - e), S1 + PD - e, PW - e);
    // tường chắn phía ngoài mép trước (che nền khi nhìn từ dưới bậc)
    for (const sd of [-1, 1]) box('brick', 0.3, 2.2, PW - SW - CW, S1 - 0.02, Y - 1.1, sd * (SW + CW + (PW - SW - CW) / 2));
    // trụ đầu bậc (hai trụ cao có đèn) trên sân
    for (const sd of [-1, 1]) {
      box('stone', 0.6, 1.9, 0.6, S1 + 0.2, Y + 0.95 - 0.2, sd * (SW + CW + 0.25));
      box('cope', 0.72, 0.12, 0.72, S1 + 0.2, Y + 1.8, sd * (SW + CW + 0.25));
      circ(S1 + 0.2, sd * (SW + CW + 0.25), 0.36, Y);
    }
  }

  /* ===== chính điện ===== */
  const hall = { roof: null };
  {
    // nền điện: khối đá xếp + bậc lên 4 cấp (giữa)
    box('stone', P1 - P0, PL + 0.4, HV * 2, (P0 + P1) / 2, Y + PL / 2 - 0.2, 0);
    box('cope', P1 - P0 + 0.1, 0.08, HV * 2 + 0.1, (P0 + P1) / 2, YH - 0.04, 0);
    box('pave', P1 - P0 - 0.1, 0.04, HV * 2 - 0.1, (P0 + P1) / 2, YH + 0.0, 0);
    for (let k = 0; k < 4; k++) box('step', 0.32, PL / 4 * (k + 1) + 0.1, 7.6, P0 - 1.2 + 0.3 * k + 0.15, Y + (PL / 4) * (k + 1) / 2 - 0.05, 0);
    // má bậc (rồng đá giản lược: khối dốc)
    for (const sd of [-1, 1]) slab('stone', P0 - 1.35, Y + 0.18, P0, YH + 0.25, sd * 3.8, sd * 3.8 + sd * 0.36, 0.6);
    // mái
    const R = roofGeo({ hw: 9.0, hd: 5.1, rise: 4.3, lift: 1.0, lr: 3.4, tile: 2.2, nu: 34, nt: 14 });
    hall.roof = R;
    const EY = YH + 3.25;
    const tr = (g) => g.rotateY(0).translate(HC, EY, 0);
    // trục dài nhà theo v -> quay mái 90°
    const rr = (g) => tr(g.rotateY(Math.PI / 2));
    put('roofHall', rr(R.top));
    put('under', rr(R.under));
    put('fascia', rr(R.fascia));
    put('trim', rr(roofTrim(R, { ridgeH: 0.42, ridgeW: 0.32, hipR: 0.12, dao: 0.9, dragons: true })));
    // độ cao mặt dưới mái tại (s, v)
    const underAt = (s, v) => {
      const x = v,
        z = -(s - HC); // cục bộ mái (sau khi quay)
      const ax = Math.abs(x),
        az = Math.abs(z),
        long = 5.1 - az <= 9.0 - ax,
        t = Math.max(0, Math.min(1, (long ? 5.1 - az : 9.0 - ax) / 5.1)),
        dc = long ? 9.0 - 5.1 + az - ax : 5.1 - 9.0 + ax - az;
      return EY + R.Y(t, Math.max(0, dc)) - 0.18;
    };
    hall.underAt = underAt;
    // cột lim sơn son + chân tảng đá
    for (const s of ROWS)
      for (const v of COLV) {
        const top = underAt(s, v),
          inner = s > ROWS[0] + 0.1 && s < ROWS[3] - 0.1 && Math.abs(v) < 7,
          r = inner ? 0.2 : 0.17;
        cyl('stone', r + 0.1, r + 0.14, 0.22, s, YH, v, 12);
        cyl('col', r * 0.92, r, top - YH - 0.22, s, YH + 0.22, v, 16);
        circ(s, v, r + 0.06, YH);
      }
    // xà ngang + xà dọc đầu cột (gỗ)
    for (const s of ROWS) {
      const y = Math.min(...COLV.map((v) => underAt(s, v))) - 0.25;
      box('timber', 0.22, 0.32, 15.4, s, y, 0);
    }
    for (const v of COLV) {
      const y = Math.min(...ROWS.map((s) => underAt(s, v))) - 0.25;
      box('timber', ROWS[3] - ROWS[0] + 0.4, 0.3, 0.2, HC, y, v);
    }
    // tường hồi + tường hậu: trát vàng, chân gạch rêu; trên tường diềm ván gỗ (bậc theo mặt dưới mái, kín tới mái)
    const WT = 0.32,
      wallTop = YH + 3.0;
    /** diềm ván dọc tường từ (sa, va) tới (sb, vb): mỗi đoạn cao tới mặt dưới mái tại đoạn đó */
    const frieze = (sa, va, sb, vb, th, y0, n = 12) => {
      for (let i = 0; i < n; i++) {
        const a = i / n,
          b = (i + 1) / n,
          s0 = sa + (sb - sa) * a,
          s1 = sa + (sb - sa) * b,
          v0 = va + (vb - va) * a,
          v1 = va + (vb - va) * b;
        const top = Math.min(hall.underAt(s0, v0), hall.underAt(s1, v1), hall.underAt((s0 + s1) / 2, (v0 + v1) / 2)) + 0.06;
        if (top <= y0) continue;
        const ls = Math.abs(s1 - s0) + (sa == sb ? th : 0.02),
          lv = Math.abs(v1 - v0) + (va == vb ? th : 0.02);
        box('timber', ls, top - y0, lv, (s0 + s1) / 2, (top + y0) / 2, (v0 + v1) / 2);
      }
    };
    box('plaster', WT, wallTop - YH, 15.0 + WT, ROWS[3] + 0.02, (wallTop + YH) / 2, 0);
    for (const sd of [-1, 1]) box('plaster', ROWS[3] - ROWS[1], wallTop - YH, WT, (ROWS[1] + ROWS[3]) / 2, (wallTop + YH) / 2, sd * 7.5);
    box('brick', 0.4, 0.5, 15.0 + WT + 0.08, ROWS[3] + 0.02, YH + 0.25, 0);
    for (const sd of [-1, 1]) box('brick', ROWS[3] - ROWS[1], 0.5, WT + 0.08, (ROWS[1] + ROWS[3]) / 2, YH + 0.25, sd * 7.5);
    box('timber', WT + 0.06, 0.16, 15.0 + WT + 0.06, ROWS[3] + 0.02, wallTop + 0.08, 0);
    for (const sd of [-1, 1]) box('timber', ROWS[3] - ROWS[1], 0.16, WT + 0.06, (ROWS[1] + ROWS[3]) / 2, wallTop + 0.08, sd * 7.5);
    frieze(ROWS[3] + 0.02, -7.6, ROWS[3] + 0.02, 7.6, 0.2, wallTop + 0.16, 16);
    for (const sd of [-1, 1]) frieze(ROWS[1], sd * 7.5, ROWS[3], sd * 7.5, 0.2, wallTop + 0.16, 8);
    // mặt tiền: 3 gian giữa cửa bức bàn mở (ngưỡng, cánh cửa xoay vào áp hai bên), 2 gian bên vách song tiện, trên là ván bưng tới mái
    const fs = ROWS[1],
      lin = YH + 2.45;
    box('timber', 0.16, 0.2, 15.0, fs, lin, 0); // xà cửa
    frieze(fs, -7.5, fs, 7.5, 0.12, lin + 0.1, 20);
    for (const [v0, v1] of [
      [-4.5, -1.5],
      [-1.5, 1.5],
      [1.5, 4.5],
    ]) {
      box('timber', 0.18, 0.12, v1 - v0 - 0.3, fs, YH + 0.06, (v0 + v1) / 2); // ngưỡng
      for (const sd of [-1, 1]) {
        const hv = (v1 - v0 - 0.3) / 4,
          vv = sd > 0 ? v1 - 0.22 : v0 + 0.22,
          dh = lin - 0.1 - (YH + 0.12);
        box('timber', hv * 2 - 0.02, dh, 0.06, fs + hv + 0.05, YH + 0.12 + dh / 2, vv);
        // ô song trên cánh cửa
        box('timber', hv * 2 - 0.1, 0.05, 0.08, fs + hv + 0.05, YH + 1.1, vv);
        seg(fs, vv, fs + hv * 2 + 0.05, vv, 0.05, YH + 6);
      }
    }
    for (const sd of [-1, 1]) {
      const v0 = sd * 4.5,
        v1 = sd * 7.5,
        cv = (v0 + v1) / 2,
        w = 2.7;
      // vách lửng dưới (ván) + song tiện trên
      box('timber', 0.1, 1.0, w, fs, YH + 0.5, cv);
      box('timber', 0.14, 0.1, w, fs, YH + 1.05, cv);
      for (let k = 0; k < 15; k++) box('timber', 0.05, lin - 0.1 - (YH + 1.1), 0.05, fs, (lin - 0.1 + YH + 1.1) / 2, v0 + sd * (0.12 + k * 0.18));
      seg(fs, v0, fs, v1, 0.1, YH + 6);
    }
    // va chạm tường
    seg(ROWS[3], -7.6, ROWS[3], 7.6, WT / 2 + 0.02, YH + 6);
    for (const sd of [-1, 1]) seg(ROWS[1], sd * 7.5, ROWS[3], sd * 7.5, WT / 2 + 0.02, YH + 6);
    // bệ thờ 3 cấp (sơn son thếp vàng) + tượng Phật toà sen + hương án, bát hương, đôi nến
    const AS = ROWS[3] - 1.2;
    box('lacq', 1.6, 0.7, 4.6, AS, YH + 0.35, 0);
    box('lacq', 1.25, 0.35, 3.4, AS + 0.12, YH + 0.875, 0);
    box('lacq', 0.95, 0.25, 2.3, AS + 0.22, YH + 1.175, 0);
    for (const [ls, y, lv, o] of [
      [1.64, YH + 0.7, 4.64, 0],
      [1.29, YH + 1.05, 3.44, 0.12],
      [0.99, YH + 1.3, 2.34, 0.22],
    ])
      box('gilt', ls, 0.04, lv, AS + o, y, 0);
    put('gold', buddhaGeo().rotateY(Math.PI).scale(1.1, 1.1, 1.1).translate(AS + 0.22, YH + 1.32, 0));
    rectSegs(AS - 0.8, AS + 0.8, -2.3, 2.3, YH + 6, 0.05);
    // hương án
    const HA = AS - 1.55;
    box('lacq', 0.7, 0.85, 1.8, HA, YH + 0.425, 0);
    box('gilt', 0.74, 0.04, 1.84, HA, YH + 0.87, 0);
    rectSegs(HA - 0.35, HA + 0.35, -0.9, 0.9, YH + 6, 0.05);
    put('bronze', new THREE.CylinderGeometry(0.16, 0.12, 0.16, 18).translate(HA, YH + 0.97, 0));
    for (const sd of [-1, 1]) {
      put('bronze', new THREE.CylinderGeometry(0.06, 0.09, 0.32, 10).translate(HA, YH + 1.05, sd * 0.6));
      put('wax', new THREE.CylinderGeometry(0.035, 0.035, 0.24, 10).translate(HA, YH + 1.33, sd * 0.6));
    }
    for (let k = 0; k < 7; k++) {
      const a = K.r(0, 6.28),
        r = K.r(0, 0.08);
      put('stick', new THREE.CylinderGeometry(0.004, 0.004, 0.32, 3).rotateZ(K.r(-0.08, 0.08)).translate(HA + Math.cos(a) * r, YH + 1.2, Math.sin(a) * r));
    }
    // hoành phi: trên cửa giữa (ngoài), dưới xà trong (trước tượng); câu đối trên hai cột hiên giữa
    const xa2 = Math.min(...COLV.map((v) => underAt(ROWS[2], v))) - 0.25;
    hall.plaques = [
      { tex: plaqueTex('大雄寶殿', { w: 1024, h: 288 }), w: 2.8, h: 0.8, s: fs - 0.13, y: YH + 3.0, v: 0 },
      { tex: plaqueTex('慈悲喜捨', { w: 1024, h: 288 }), w: 2.0, h: 0.56, s: ROWS[2] - 0.16, y: xa2 - 0.05, v: 0 },
      { tex: plaqueTex('佛日增輝千載照', { vertical: true, w: 192, h: 1024 }), w: 0.3, h: 2.1, s: ROWS[0] - 0.25, y: YH + 1.75, v: 1.5 },
      { tex: plaqueTex('法輪常轉萬年春', { vertical: true, w: 192, h: 1024 }), w: 0.3, h: 2.1, s: ROWS[0] - 0.25, y: YH + 1.75, v: -1.5 },
    ];
    hall.candle = [HA, YH + 1.5];
  }

  /* ===== tháp chuông (gác chuông hai tầng mái) ===== */
  const bell = {};
  {
    const { s, v, h } = BT,
      yb = BT.y;
    box('stone', h * 2, PL + 0.4, h * 2, s, Y + PL / 2 - 0.2, v);
    box('cope', h * 2 + 0.1, 0.08, h * 2 + 0.1, s, yb - 0.04, v);
    box('pave', h * 2 - 0.1, 0.04, h * 2 - 0.1, s, yb, v);
    // bậc phía trong sân (-v)
    for (let k = 0; k < 4; k++) box('step', 2.2, (PL / 4) * (k + 1) + 0.1, 0.32, s, Y + ((PL / 4) * (k + 1)) / 2 - 0.05, v - h - 1.2 + 0.3 * k + 0.15);
    const R1 = roofGeo({ hw: 2.75, hd: 2.75, rise: 1.5, lift: 0.5, lr: 1.6, t0: 0, t1: 0.42, tile: 2.2, nu: 16, nt: 6 }),
      R2 = roofGeo({ hw: 2.05, hd: 2.05, rise: 1.8, lift: 0.55, lr: 1.3, tile: 2.2, nu: 16, nt: 10 });
    const E1 = yb + 2.55,
      E2 = yb + 4.05;
    for (const [R, E, trim] of [
      [R1, E1, { ridge: false, hipR: 0.07, dao: 0.5 }],
      [R2, E2, { ridgeH: 0.2, ridgeW: 0.2, hipR: 0.08, dao: 0.6 }],
    ]) {
      const t = (g) => g.translate(s, E, v);
      put('roofSmall', t(R.top));
      put('under', t(R.under));
      put('fascia', t(R.fascia));
      put('trim', t(roofTrim(R, trim)));
    }
    // bầu nóc (chóp hồ lô)
    put('trim', new THREE.SphereGeometry(0.16, 12, 10).translate(s, E2 + 1.8 + 0.15, v));
    put('trim', new THREE.ConeGeometry(0.08, 0.4, 10).translate(s, E2 + 1.8 + 0.45, v));
    // 4 cột cái tới mái trên + 8 cột quân đỡ mái dưới
    const top2 = E2 + R2.Y(0.55 / 2.05, 99) - 0.18;
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        cyl('stone', 0.24, 0.28, 0.2, s + a * 1.5, yb, v + b * 1.5, 10);
        cyl('col', 0.15, 0.16, top2 - yb - 0.2, s + a * 1.5, yb + 0.2, v + b * 1.5, 14);
        circ(s + a * 1.5, v + b * 1.5, 0.2, yb);
        cyl('col', 0.11, 0.12, E1 + R1.Y(0.7 / 2.75, 99) - 0.16 - yb - 0.2, s + a * 2.05, yb + 0.2, v + b * 2.05, 10);
        cyl('stone', 0.18, 0.2, 0.2, s + a * 2.05, yb, v + b * 2.05, 10);
        circ(s + a * 2.05, v + b * 2.05, 0.14, yb);
      }
    // xà + lan can tầng gác (dải song gỗ giữa hai tầng mái)
    for (const a of [-1, 1]) {
      box('timber', 3.3, 0.24, 0.18, s, E1 + 0.42, v + a * 1.5);
      box('timber', 0.18, 0.24, 3.3, s + a * 1.5, E1 + 0.42, v);
      box('timber', 3.3, 0.2, 0.16, s, top2 - 0.2, v + a * 1.5);
      box('timber', 0.16, 0.2, 3.3, s + a * 1.5, top2 - 0.2, v);
      for (let k = 0; k < 13; k++) {
        const o = -1.3 + k * 0.217;
        box('timber', 0.04, top2 - 0.3 - (E1 + 0.54), 0.04, s + o, (top2 - 0.3 + E1 + 0.54) / 2, v + a * 1.5);
        box('timber', 0.04, top2 - 0.3 - (E1 + 0.54), 0.04, s + a * 1.5, (top2 - 0.3 + E1 + 0.54) / 2, v + o);
      }
    }
    // xà treo chuông (dọc s) + giá
    const beamY = yb + 3.05;
    box('timber', 3.2, 0.26, 0.24, s, beamY, v);
    // chuông + chày: nhóm riêng để đung đưa
    bell.beamY = beamY;
    bell.pos = { s, v };
  }

  /* ===== cổng tam quan ===== */
  {
    const gy = Y0;
    const RC = roofGeo({ hw: 2.65, hd: 2.25, rise: 2.0, lift: 0.6, lr: 1.6, tile: 2.2, nu: 18, nt: 10 }),
      RS = roofGeo({ hw: 1.75, hd: 1.6, rise: 1.4, lift: 0.5, lr: 1.3, tile: 2.2, nu: 14, nt: 9 });
    const EC = gy + 3.55,
      ES = gy + 2.75;
    const place = (R, E, cv, trim) => {
      const t = (g) => g.clone().rotateY(Math.PI / 2).translate(GS, E, cv);
      put('roofSmall', t(R.top));
      put('under', t(R.under));
      put('fascia', t(R.fascia));
      put('trim', t(roofTrim(R, trim)));
    };
    place(RC, EC, 0, { ridgeH: 0.3, ridgeW: 0.24, hipR: 0.09, dao: 0.65, dragons: false });
    for (const sd of [-1, 1]) place(RS, ES, sd * 2.85, { ridgeH: 0.22, ridgeW: 0.2, hipR: 0.075, dao: 0.5 });
    // mặt nguyệt nhỏ giữa bờ nóc cổng
    put('trim', new THREE.CylinderGeometry(0.2, 0.2, 0.06, 18).rotateZ(Math.PI / 2).translate(GS, EC + RC.Y(1, 99) + 0.6, 0));
    const gu = (R, E, ds, dv) => E + R.Y(Math.min(1, Math.min(R === RC ? 2.65 - Math.abs(dv) : 1.75 - Math.abs(dv), (R === RC ? 2.25 : 1.6) - Math.abs(ds)) / (R === RC ? 2.25 : 1.6)), 99) - 0.17;
    // cột: giữa (±1.6) đỡ mái giữa; biên (±4.0) đỡ mái bên
    for (const ds of [-1.1, 1.1]) {
      for (const sd of [-1, 1]) {
        const tc = gu(RC, EC, ds, 1.6);
        cyl('stone', 0.26, 0.3, 0.22, GS + ds, gy, sd * 1.6, 12);
        cyl('col', 0.17, 0.18, tc - gy - 0.22, GS + ds, gy + 0.22, sd * 1.6, 16);
        circ(GS + ds, sd * 1.6, 0.24, gy);
        const to = gu(RS, ES, ds, 1.2);
        cyl('stone', 0.22, 0.26, 0.2, GS + ds, gy, sd * 4.0, 12);
        cyl('col', 0.14, 0.15, to - gy - 0.2, GS + ds, gy + 0.2, sd * 4.0, 14);
        circ(GS + ds, sd * 4.0, 0.2, gy);
      }
    }
    // xà
    for (const ds of [-1.1, 1.1]) {
      box('timber', 0.2, 0.3, 3.6, GS + ds, gu(RC, EC, ds, 1.6) - 0.2, 0);
      for (const sd of [-1, 1]) box('timber', 0.18, 0.26, 2.6, GS + ds, gu(RS, ES, ds, 1.2) - 0.18, sd * 2.8);
    }
    for (const v of [-4, -1.6, 1.6, 4]) box('timber', 2.6, 0.26, 0.18, GS, (Math.abs(v) < 2 ? gu(RC, EC, 0, 1.6) : gu(RS, ES, 0, 1.2)) - 0.2, v);
    // trụ biểu xây hai bên (thân vuông, mũ, lồng đèn, búp sen)
    for (const sd of [-1, 1]) {
      const v = sd * 4.85;
      box('masonry', 0.8, 4.0, 0.8, GS, gy + 2.0, v);
      box('cope', 0.95, 0.14, 0.95, GS, gy + 4.05, v);
      box('masonry', 0.62, 0.55, 0.62, GS, gy + 4.4, v);
      box('cope', 0.8, 0.12, 0.8, GS, gy + 4.73, v);
      put('cope', new THREE.SphereGeometry(0.26, 12, 10).scale(1, 1.4, 1).translate(GS, gy + 5.1, v));
      put('cope', new THREE.ConeGeometry(0.12, 0.35, 10).translate(GS, gy + 5.55, v));
      box('cope', 0.9, 0.2, 0.9, GS, gy + 0.1, v);
      circ(GS, v, 0.5, gy);
      // tường bao thấp nối ra hai bên
      box('masonry', 0.42, 1.7, FW - 5.25, GS, gy + 0.85 - 0.0, sd * (5.25 + (FW - 5.25) / 2));
      box('roofSmall', 0.8, 0.12, FW - 5.25 + 0.1, GS, gy + 1.76, sd * (5.25 + (FW - 5.25) / 2));
      seg(GS, sd * 5.25, GS, sd * FW, 0.24, gy + 2.2);
    }
    // ngưỡng đá ba lối
    for (const [v, w] of [
      [0, 3.0],
      [-2.8, 2.1],
      [2.8, 2.1],
    ])
      box('cope', 0.3, 0.1, w, GS, gy + 0.05, v);
    hall.gatePlaque = { tex: plaqueTex('雲山寺', { sub: 'CHÙA VÂN SƠN', w: 1024, h: 340 }), w: 2.5, h: 0.83, s: GS - 1.32, y: gu(RC, EC, -1.1, 1.6) - 0.75, v: 0, face: -1 };
  }

  /* ===== lư hương, bể nước + non bộ, bồn cây ===== */
  {
    const { s, v } = CENSER;
    box('stone', 1.0, 0.75, 1.0, s, Y + 0.375, v);
    box('cope', 1.12, 0.08, 1.12, s, Y + 0.79, v);
    put('bronze', censerGeo().scale(1.1, 1.1, 1.1).translate(s, Y + 0.83, v));
    circ(s, v, 0.68, Y);
    for (let k = 0; k < 12; k++) {
      const a = K.r(0, 6.28),
        r = K.r(0, 0.22);
      put('stick', new THREE.CylinderGeometry(0.005, 0.005, 0.42, 3).rotateZ(K.r(-0.15, 0.15)).rotateX(K.r(-0.15, 0.15)).translate(s + Math.cos(a) * r, Y + 1.72, v + Math.sin(a) * r));
    }
  }
  {
    const { s, v, ls, lv, h } = BASIN,
      t = 0.24;
    box('stone', ls * 2, h, t, s, Y + h / 2, v - lv + t / 2);
    box('stone', ls * 2, h, t, s, Y + h / 2, v + lv - t / 2);
    box('stone', t, h, lv * 2 - 2 * t, s - ls + t / 2, Y + h / 2, v);
    box('stone', t, h, lv * 2 - 2 * t, s + ls - t / 2, Y + h / 2, v);
    box('cope', ls * 2 + 0.1, 0.07, lv * 2 + 0.1, s, Y + h + 0.01, v);
    rectSegs(s - ls, s + ls, v - lv, v + lv, Y + h + 0.3, 0.12);
  }
  {
    // bồn cây bồ đề: vành đá tròn
    const { s, v, r } = BODHI;
    const ring = new THREE.CylinderGeometry(r, r + 0.05, 0.5, 32, 1, true).translate(s, Y + 0.25, v);
    put('stone', ring);
    put('stone', new THREE.CylinderGeometry(r - 0.22, r - 0.22, 0.5, 32, 1, true).translate(s, Y + 0.25, v));
    put('cope', new THREE.RingGeometry(r - 0.24, r + 0.08, 32).rotateX(-Math.PI / 2).translate(s, Y + 0.51, v));
    put('soil', new THREE.CircleGeometry(r - 0.22, 28).rotateX(-Math.PI / 2).translate(s, Y + 0.38, v));
    circ(s, v, r + 0.05, Y);
    for (const f of FRANG) {
      box('stone', 1.5, 0.42, 1.5, f.s, Y + 0.21, f.v);
      box('cope', 1.6, 0.06, 1.6, f.s, Y + 0.44, f.v);
      put('soil', new THREE.PlaneGeometry(1.2, 1.2).rotateX(-Math.PI / 2).translate(f.s, Y + 0.38, f.v));
      circ(f.s, f.v, 0.85, Y);
    }
  }

  /* ===== đèn lồng: dọc bậc (cột đá trên thành bậc), quanh sân, hiên điện, cổng ===== */
  const LAMP = [];
  {
    const L = lanternGeo(0.2, 0.42),
      post = (s, v, y0, h = 1.35, arm = 1) => {
        box('stone', 0.22, h, 0.22, s, y0 + h / 2, v);
        box('cope', 0.3, 0.07, 0.3, s, y0 + h + 0.035, v);
        // cánh tay gỗ vươn vào phía lối đi + đèn treo
        const dv = -Math.sign(v) * 0.42 * arm;
        box('timber', 0.06, 0.06, Math.abs(dv) + 0.1, s, y0 + h - 0.1, v + dv / 2);
        LAMP.push([s, y0 + h - 0.55, v + dv]);
      };
    // bậc: đầu + cuối mỗi đợt, và giữa đợt
    const Ls = STEPS.list;
    const marks = [0, Math.floor(STEPS.f1 / 2), STEPS.f1 - 1, STEPS.f1 + Math.floor(STEPS.f2 / 2), STEPS.f1 + STEPS.f2 - 1, STEPS.f1 + STEPS.f2 + Math.floor((STEPS.N - STEPS.f1 - STEPS.f2) / 2), STEPS.N - 2];
    for (const i of marks) {
      const st = Ls[Math.max(0, i)],
        s = st.s0 + (st.land ? 0.8 : 0.15);
      for (const sd of [-1, 1]) post(s, sd * (SW + CW / 2), noseY(s) + 0.7, 1.3, -1);
    }
    // sân cổng
    for (const sd of [-1, 1]) post(S0 - 0.8, sd * (FW - 0.5), Y0, 2.2, 1);
    // quanh sân chùa (cột đá đứng trên lan can)
    for (const s of [S1 + 6, S1 + 12.5, S1 + 19, S1 + 25]) for (const sd of [-1, 1]) post(s, sd * (PW - 0.17), Y + 0.8, 1.5);
    // hiên chính điện: treo dưới xà hiên
    for (const v of [-6, -3, 3, 6]) LAMP.push([ROWS[0], hall.underAt(ROWS[0], v) - 1.05, v, 0.75]);
    // cổng: hai đèn trước lối giữa
    for (const sd of [-1, 1]) LAMP.push([GS - 1.1, Y0 + 2.5, sd * 0.95, 0.4]);
    // tháp chuông: 4 góc
    for (const a of [-1, 1]) LAMP.push([BT.s + a * 2.05, BT.y + 2.0, BT.v, 0.12], [BT.s, BT.y + 2.0, BT.v + a * 2.05, 0.12]);
    for (const [s, y, v, cord = 0.3] of LAMP) {
      put('silk', L.silk.clone().translate(s, y, v));
      put('cap', L.cap.clone().translate(s, y, v));
      put('cap', new THREE.CylinderGeometry(0.006, 0.006, cord, 3).translate(s, y + 0.25 + cord / 2, v));
    }
  }

  /* ===== vật liệu ===== */
  const look = { sat: 0.85, k: 1, moss: 0, rough: 0.82, env: 0.35 };
  const M = {
    roofHall: matte(pbrMat('ceramic_roof_01', 1024), { sat: 0.85, k: 1, moss: 0.25, rough: 0.78, env: 0.35 }),
    roofSmall: matte(pbrMat('roof_tiles', 1024), { sat: 0.8, k: 1, moss: 0.3, rough: 0.8, env: 0.35 }),
    under: matte(pbrMat('old_wood_floor', 1024), { ...look, sat: 0.7 }),
    fascia: matte(pbrMat('rosewood_veneer1', 1024), { ...look, sat: 0.8 }),
    trim: matte(pbrMat('worn_mossy_plasterwall', 1024), { sat: 0.6, k: 1, moss: 0.45, rough: 0.9, env: 0.3 }),
    col: matte(pbrMat('lacquered_cherry_wood', 1024), { sat: 0.55, k: 1, rough: 0.6, env: 0.45, tint: [1.0, 0.32, 0.22] }),
    timber: matte(pbrMat('rosewood_veneer1', 1024), { ...look, sat: 0.85 }),
    lacq: matte(pbrMat('lacquered_cherry_wood', 1024), { sat: 0.5, k: 1, rough: 0.55, env: 0.5, tint: [0.9, 0.22, 0.15] }),
    plaster: grime(matte(pbrMat('yellow_plaster', 1024), { sat: 0.9, k: 1, rough: 0.9, env: 0.3 }), YH + 0.4, 1.1, 0.6),
    masonry: matte(pbrMat('worn_mossy_plasterwall', 1024), { sat: 0.7, k: 1, moss: 0.3, rough: 0.9, env: 0.3 }),
    brick: matte(pbrMat('mossy_brick', 1024), { sat: 0.75, k: 1, moss: 0.3, rough: 0.9, env: 0.3 }),
    stone: matte(pbrMat('sandstone_blocks_05', 1024), { ...MOSSY, sat: 0.55, k: 1, moss: 0.4 }),
    cope: matte(pbrMat('sandstone_blocks_05', 1024), { sat: 0.5, k: 1, moss: 0.5, rough: 0.88, env: 0.3 }),
    step: matte(pbrMat('red_sandstone_pavement', 1024), { sat: 0.6, k: 1, moss: 0.25, rough: 0.85, env: 0.3 }),
    pave: matte(pbrMat('terracotta_floor_tiles', 1024), { sat: 0.62, k: 1, moss: 0.12, rough: 0.82, env: 0.3 }),
    soil: new THREE.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 1 }),
    bronze: pbrMat('copper_metal035', 1024, 1, { metalness: 0.75, roughness: 0.55, envMapIntensity: 0.7 }),
    gilt: pbrMat('copper_metal035', 1024, 1, { metalness: 0.85, roughness: 0.4, envMapIntensity: 0.9 }),
    gold: pbrMat('copper_metal035', 1024, 1, { metalness: 0.65, roughness: 0.6, envMapIntensity: 0.6 }),
    wax: new THREE.MeshStandardMaterial({ color: 0xc8302a, roughness: 0.6 }),
    stick: new THREE.MeshStandardMaterial({ color: 0x9c2a20, roughness: 0.8, emissive: 0x000000 }),
    silk: new THREE.MeshStandardMaterial({ color: 0xb01c14, roughness: 0.75, emissive: 0xff3a12, emissiveIntensity: 0, side: THREE.DoubleSide }),
    cap: new THREE.MeshStandardMaterial({ color: 0x6b4a1c, roughness: 0.5, metalness: 0.4 }),
  };
  M.roofHall.color.setRGB(1.0, 0.92, 0.85);
  M.roofSmall.color.setRGB(0.95, 0.85, 0.78);
  M.under.color.setRGB(0.55, 0.4, 0.3);
  M.fascia.color.setRGB(0.7, 0.42, 0.3);
  M.col.color.setRGB(2.4, 0.9, 0.7);
  M.lacq.color.setRGB(2.0, 0.75, 0.55);
  M.timber.color.setRGB(1.1, 0.72, 0.55);
  M.trim.color.setRGB(0.85, 0.85, 0.82);
  M.masonry.color.setRGB(0.95, 0.93, 0.88);
  M.stone.color.setRGB(0.95, 0.92, 0.86);
  M.cope.color.setRGB(0.85, 0.83, 0.78);
  M.step.color.setRGB(0.95, 0.92, 0.88);
  M.pave.color.setRGB(1.3, 1.22, 1.12);
  M.bronze.color.setRGB(0.42, 0.33, 0.22);
  M.gilt.color.setRGB(1.0, 0.72, 0.3);
  // tượng thếp vàng: bỏ màu đồng đỏ của texture, giữ normal/độ nhám
  M.gold.map = null;
  M.gold.color.setRGB(1.0, 0.68, 0.26);
  // UV hộp (mét) theo cỡ mẫu texture
  const UVS = { trim: 0.8, col: 1.2, timber: 1.4, lacq: 1.2, plaster: 2.5, masonry: 2.2, brick: 1.6, stone: 2.2, cope: 1.6, step: 1.8, pave: 2.2, bronze: 0.8, gilt: 0.6, gold: 0.7, soil: 1 };

  const root = new THREE.Group();
  root.name = 'pagoda';
  root.position.set(TP.x, 0, TP.z);
  root.rotation.y = ROT;
  const near = new THREE.Group(); // chi tiết gần (trong điện, khói, cây, biển chữ)
  root.add(near);
  const meshes = {};
  for (const k in G) {
    if (!M[k]) continue;
    const arr = nonIdx(G[k]).map((g) => {
      if (UVS[k] != null || !g.attributes.uv) g = boxUVp(g, UVS[k] || 1);
      if (!g.attributes.normal) g.computeVertexNormals();
      for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
      return g;
    });
    const m = new THREE.Mesh(mergeGeometries(arr), M[k]);
    m.castShadow = !['silk', 'stick', 'wax', 'soil'].includes(k);
    m.receiveShadow = true;
    m.name = 'pagoda-' + k;
    (['gold', 'lacq', 'gilt', 'wax', 'stick', 'soil'].includes(k) ? near : root).add(m);
    meshes[k] = m;
  }

  // biển chữ (hoành phi / câu đối): tấm gỗ + mặt chữ
  for (const p of [...hall.plaques, hall.gatePlaque]) {
    const bd = new THREE.Mesh(boxUVp(new THREE.BoxGeometry(0.06, p.h + 0.08, p.w + 0.08), 1.2), M.lacq);
    bd.position.set(p.s + 0.035, p.y, p.v);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshStandardMaterial({ map: p.tex, roughness: 0.55, metalness: 0.15 }));
    face.rotation.y = -Math.PI / 2;
    face.position.set(p.s - 0.0, p.y, p.v);
    bd.castShadow = true;
    near.add(bd, face);
  }

  /* ---- chuông + chày (đung đưa) ---- */
  const bellPivot = new THREE.Group();
  {
    const { s, v } = bell.pos,
      bh = 1.15;
    bellPivot.position.set(s, bell.beamY - 0.13, v);
    const body = new THREE.Mesh(boxUVp(bellGeo(0.42, bh), 0.6), M.bronze);
    body.position.y = -0.2 - bh;
    body.castShadow = body.receiveShadow = true;
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.22, 6), M.cap);
    hook.position.y = -0.1;
    bellPivot.add(body, hook);
    root.add(bellPivot);
    moving(bellPivot);
    circ(s, v, 0.45, BT.y);
  }
  const striker = new THREE.Group();
  {
    const { s, v } = bell.pos;
    striker.position.set(s, bell.beamY - 0.13, v - 0.95);
    const log = new THREE.Mesh(boxUVp(new THREE.CylinderGeometry(0.085, 0.09, 1.1, 12).rotateX(Math.PI / 2), 1.2), M.timber);
    log.position.set(0, -1.0, -0.1);
    log.castShadow = true;
    const ropeG = mergeGeometries(nonIdx([-0.35, 0.35].map((o) => new THREE.CylinderGeometry(0.012, 0.012, 1.0, 4).translate(0, -0.5, o))));
    const rope = new THREE.Mesh(boxUVp(ropeG, 1), M.cap);
    log.rotation.y = 0;
    striker.add(log, rope);
    striker.rotation.y = 0;
    root.add(striker);
    moving(striker);
  }
  // chày dọc trục v (đánh vào hông chuông theo phương v): đặt chày theo phương v
  striker.children[0].rotation.set(0, 0, 0);

  /* ---- cây: bồ đề + hai cây đại ---- */
  const trees = new THREE.Group();
  near.add(trees);
  {
    const bodhiP = {
      trunk: 3.0,
      r0: 0.42,
      depth: 4,
      kids: [
        [4, 5],
        [3, 3],
        [2, 3],
        [2, 2],
      ],
      spread: [1.0, 0.8, 0.6, 0.5],
      ratio: 0.72,
      radRatio: 0.58,
      up: 0.07,
      bend: 0.22,
      trunkFrom: 0.5,
      leaf: 1.5,
      cards: 5,
      leafUp: 0.4,
      bark: 0x7a7468,
      barkTile: 1.4,
    };
    const frP = {
      trunk: 1.3,
      r0: 0.16,
      depth: 3,
      kids: [
        [2, 3],
        [2, 3],
        [2, 2],
      ],
      spread: [0.7, 0.55, 0.45],
      ratio: 0.85,
      radRatio: 0.75,
      up: 0.18,
      bend: 0.2,
      trunkFrom: 0.75,
      leaf: 1.05,
      cards: 3,
      leafUp: 1.1,
      bark: 0x8a8478,
      barkTile: 1.0,
    };
    const mk = (P, seed, barkId, leafTex, at, scale, rot) => {
      const g = broadleaf(P, 2, seed);
      const amp = 0.1 / Math.pow(g.height, 2);
      const bt = pbrMat(barkId, 1024);
      const wood = windy(bt, amp * 0.5, 2);
      wood.vertexColors = true;
      const leafMat = windy(new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.75, vertexColors: true }), amp, 2);
      foliage(leafMat, { H: g.height, trans: 0.6, lift: 1.35 });
      leafMat.color.setRGB(1.1, 1.12, 1.05);
      const w = new THREE.Mesh(g.wood, wood),
        l = new THREE.Mesh(g.leaf, leafMat);
      for (const m of [w, l]) {
        m.position.set(at[0], at[1], at[2]);
        m.scale.setScalar(scale);
        m.rotation.y = rot;
        m.castShadow = m.receiveShadow = true;
        trees.add(m);
      }
    };
    const bt = bodhiTex(),
      ft = frangipaniTex();
    mk(bodhiP, 811, 'bark_platanus', bt, [BODHI.s, Y + 0.3, BODHI.v], 0.9, 0.4);
    FRANG.forEach((f, i) => mk(frP, 905 + i * 7, 'chinese_hackberry_bark', ft, [f.s, Y + 0.3, f.v], 1.0, i * 2.1));
    circ(BODHI.s, BODHI.v, 0.5, Y);
  }

  /* ---- nước bể + non bộ (model đá CC0 thêm khi nạp xong) ---- */
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(BASIN.ls * 2 - 0.48, BASIN.lv * 2 - 0.48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1d3a36, roughness: 0.06, metalness: 0.1, envMapIntensity: 1.1, transparent: true, opacity: 0.92 }),
  );
  water.position.set(BASIN.s, Y + BASIN.h - 0.12, BASIN.v);
  near.add(water);

  /* ---- khói nhang (hạt mềm bay lên, uốn theo gió) ---- */
  const smokeU = { t: WIND, col: { value: new THREE.Color(0.85, 0.85, 0.85) }, op: { value: 1 } };
  const smoke = (() => {
    const src = [
      [CENSER.s, Y + 1.92, CENSER.v, 70, 3.2, 0.35],
      [hall.candle[0], YH + 1.38, 0, 30, 1.6, 0.18],
    ];
    const pos = [],
      sd = [];
    for (const [s, y, v, n, H, w] of src)
      for (let i = 0; i < n; i++) {
        pos.push(s + K.r(-0.08, 0.08), y, v + K.r(-0.08, 0.08));
        sd.push(K.r(0, 1), H, w, K.r(0, 6.28));
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 4));
    const m = new THREE.ShaderMaterial({
      uniforms: { uT: smokeU.t, uCol: smokeU.col, uOp: smokeU.op, uMap: { value: smokeTex() }, uPx: { value: 900 } },
      vertexShader: `attribute vec4 sd;uniform float uT;uniform float uPx;varying float vA;
void main(){float a=fract(sd.x+uT*.11*(3.2/sd.y));vec3 p=position;
p.y+=a*sd.y;float w=sd.z*a;p.x+=sin(a*7.+sd.w+uT*.7)*w*.6+a*a*sd.y*.25;p.z+=cos(a*5.+sd.w*1.3+uT*.5)*w*.6+a*a*sd.y*.12;
vec4 mv=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mv;
gl_PointSize=uPx*(0.05+a*sd.z*0.9)/-mv.z;vA=smoothstep(0.,.08,a)*(1.-a)*(1.-a);}`,
      fragmentShader: `uniform vec3 uCol;uniform float uOp;uniform sampler2D uMap;varying float vA;
void main(){float t=texture2D(uMap,gl_PointCoord).a;gl_FragColor=vec4(uCol,t*vA*.32*uOp);}`,
      transparent: true,
      depthWrite: false,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    return p;
  })();
  near.add(smoke);

  /* ---- ánh sáng: nến trong điện (lung linh) + đèn sân ban đêm ---- */
  const candle = new THREE.PointLight(0xffa04a, 0, 13, 2);
  candle.position.set(hall.candle[0] - 0.3, hall.candle[1] + 0.2, 0);
  const flames = new THREE.Mesh(
    mergeGeometries([-0.6, 0.6].map((o) => new THREE.SphereGeometry(0.03, 8, 6).scale(0.7, 1.8, 0.7).translate(hall.candle[0], YH + 1.5, o))),
    new THREE.MeshStandardMaterial({ color: 0xffd090, emissive: 0xffa040, emissiveIntensity: 6 }),
  );
  const yardL = new THREE.PointLight(0xffa060, 0, 42, 1.6);
  yardL.position.set(S1 + 10, Y + 3.2, 0);
  // thêm vài đèn ấm ban đêm: hiên chính điện, cổng tam quan, giữa bậc đá (đèn lồng tự nó không chiếu sáng)
  const extraL = [
    [P0 - 1.2, 0, YH + 2.4, 90, 26],
    [S0 + 0.5, 0, Y0 + 3.0, 80, 24],
    [(S0 + S1) / 2, 0, stepTop((S0 + S1) / 2) + 2.6, 60, 22],
  ].map(([s, v, y, k, r]) => {
    const L = new THREE.PointLight(0xff9450, 0, r, 1.6);
    L.position.set(s, y, v);
    L.userData.k = k;
    return L;
  });
  near.add(candle, flames, yardL, ...extraL);
  moving(flames);
  scene.add(root);
  root.updateMatrixWorld(true);
  const nearW = new THREE.Group(); // chi tiết gần, toạ độ thế giới (non bộ)
  scene.add(nearW);
  // chân tường ẩm tối, rêu (groundgrime) + dải đất sỏi, cỏ dại ôm chân tường nền sân / thành bậc / tường cổng
  addGrime(root);
  {
    const sk = (key, s, v, hs, hv) => {
      const [x, z] = toW(s, v);
      skirtRect(key, x, z, hs, hv, ROT);
    };
    sk('pagoda-yard', S1 + PD / 2, 0, PD / 2 + 0.05, PW + 0.05);
    sk('pagoda-gate', 1.3 + (S0 - 1.3) / 2, 0, (S0 - 1.3) / 2, FW + 0.32);
  }

  /* ---- vùng sàn đi bộ ---- */
  const zone = {
    floor(x, z) {
      const [s, v] = toL(x, z);
      if (s < 0.95 || s > S1 + PD || Math.abs(v) > PW) return null;
      if (s < 1.6) return Math.abs(v) <= 3.2 ? TY + 0.09 : null;
      if (s < S0) return Math.abs(v) <= FW ? Y0 : null;
      if (s < S1) return Math.abs(v) <= SW + 0.02 ? stepTop(s) : null;
      // nền sân
      if (s >= P0 && s <= P1 && Math.abs(v) <= HV) return YH;
      if (s >= P0 - 1.2 && s < P0 && Math.abs(v) <= 3.8) return Y + (PL / 4) * Math.min(4, Math.floor((s - (P0 - 1.2)) / 0.3) + 1);
      const bs = s - BT.s,
        bv = v - BT.v;
      if (Math.abs(bs) <= BT.h && Math.abs(bv) <= BT.h) return BT.y;
      if (Math.abs(bs) <= 1.1 && bv < -BT.h && bv >= -BT.h - 1.2) return Y + (PL / 4) * Math.min(4, Math.floor((bv + BT.h + 1.2) / 0.3) + 1);
      return Y;
    },
    ceil: () => 1e9,
  };

  /* ---- thỉnh chuông (phím E khi đứng gần) ---- */
  const hudEl = document.createElement('div');
  hudEl.className = 'walkhint glass';
  hudEl.style.top = '128px';
  hudEl.hidden = true;
  hud.appendChild(hudEl);
  let hintOn = false,
    wantE = false,
    hits = 0,
    hitT = -1, // thời điểm bắt đầu cú thỉnh (giây WIND)
    struck = false, // cú thỉnh hiện tại đã chạm chuông chưa
    sway = 0,
    swayV = 0,
    lastT = WIND.value;
  addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input,select,textarea,[contenteditable]')) return;
    if (e.code == 'KeyE' && !e.repeat && hintOn) wantE = true;
  });
  const bellW = (() => {
    const [x, z] = toW(bell.pos.s, bell.pos.v);
    return new THREE.Vector3(x, bell.beamY - 0.9, z);
  })();
  const hallW = (() => {
    const [x, z] = toW(HC + 1.5, 0);
    return new THREE.Vector3(x, YH + 1.2, z);
  })();
  const chimes = [
    [ROWS[0] - 1.3, -9.6],
    [ROWS[0] - 1.3, 9.6],
    [ROWS[3] + 1.3, -9.6],
    [ROWS[3] + 1.3, 9.6],
  ].map(([s, v]) => {
    const [x, z] = toW(s, v);
    return new THREE.Vector3(x, YH + 3.6, z);
  });
  const ctr = new THREE.Vector3(PAGODA.x, Y + 2, PAGODA.z);
  const candleW = new THREE.Vector3();
  candle.getWorldPosition(candleW);

  let night = 0,
    curNear = false;
  function setNight(k) {
    night = k;
    M.silk.emissiveIntensity = 0.25 + 5.5 * k;
    M.stick.emissive.setRGB(0.6 * k + 0.25, 0.08 * k + 0.03, 0);
    smokeU.col.value.setRGB(0.85 - 0.55 * k, 0.85 - 0.55 * k, 0.86 - 0.5 * k);
  }
  function update(cam, nearIsland, walker) {
    const t = WIND.value,
      dt = Math.min(0.1, Math.max(0, t - lastT));
    lastT = t;
    root.visible = nearIsland;
    const d = cam.position.distanceTo(ctr);
    curNear = nearIsland && d < 320;
    near.visible = nearW.visible = curNear;
    trees.visible = nearIsland && d < 650;
    // ánh nến lung linh; đèn sân chỉ khi lại gần
    const fl = 0.75 + 0.15 * Math.sin(t * 13.1) + 0.1 * Math.sin(t * 29.7 + 1.3);
    candle.intensity = curNear && d < 120 ? 5.5 * fl * (0.55 + 0.45 * night) : 0;
    flames.scale.y = 0.9 + 0.12 * Math.sin(t * 17.3);
    yardL.intensity = curNear && d < 200 && night > 0.02 ? 110 * night : 0;
    for (const L of extraL) L.intensity = curNear && d < 200 && night > 0.02 ? L.userData.k * night : 0;
    // gợi ý + thỉnh chuông
    const p = cam.position,
      hd = Math.hypot(p.x - bellW.x, p.z - bellW.z),
      on = !!(walker && walker.active && hd < 3.6 && Math.abs(p.y - (BT.y + 1.6)) < 1.5);
    if (on != hintOn) {
      hintOn = on;
      hudEl.hidden = !on;
      hudEl.textContent = on ? 'E: Thỉnh chuông' : '';
    }
    if (wantE) {
      wantE = false;
      if (hitT < 0 || t - hitT > 1.6) {
        hitT = t;
        struck = false;
      }
    }
    // chày: kéo lùi 0.5 s rồi thả đánh vào chuông, bật lại
    let sa = 0;
    if (hitT >= 0) {
      const a = t - hitT;
      if (a < 0.55) sa = -0.55 * ss(0, 0.55, a);
      else if (a < 0.68) {
        sa = -0.55 + 0.62 * ((a - 0.55) / 0.13);
      } else {
        if (!struck) {
          struck = true;
          hits++;
          swayV += 0.09;
        }
        sa = 0.07 * Math.exp(-(a - 0.68) * 4) * Math.cos((a - 0.68) * 9);
        if (a > 3) hitT = -1;
      }
    }
    striker.rotation.x = -sa;
    // chuông đung đưa (con lắc tắt dần)
    swayV += (-sway * 9 - swayV * 0.9) * dt;
    sway += swayV * dt * 3;
    bellPivot.rotation.x = -sway * 0.6;
  }

  /** model CC0 (đá non bộ) */
  function addModels(Mo) {
    const rk = Mo && Mo.rock_07,
      bo = Mo && Mo.namaqualand_boulder_02;
    if (!rk) return;
    const [x, z] = toW(BASIN.s, BASIN.v),
      y = Y + 0.25;
    const list = [
      { x, y, z, rot: 0.6, sx: 0.32, sy: 0.55, sz: 0.3 },
      { x: x + 0.35, y, z: z + 0.25, rot: 2.1, sx: 0.2, sy: 0.32, sz: 0.2 },
      { x: x - 0.4, y, z: z - 0.2, rot: 4.0, sx: 0.18, sy: 0.26, sz: 0.18 },
    ];
    const g = instanced(rk, list, { look: MOSSY }).group;
    nearW.add(g);
    g.name = 'pagoda-nonbo';
    if (bo) {
      const l2 = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28;
        l2.push({ x: x + Math.cos(a) * 0.95, y: Y + BASIN.h - 0.2, z: z + Math.sin(a) * 0.5, rot: a, sx: 0.12, sy: 0.1, sz: 0.12 });
      }
      nearW.add(instanced(bo, l2, { look: MOSSY }).group);
    }
    nonbo = g;
  }
  let nonbo = null;

  return {
    group: root,
    colliders: { segs, circles },
    zones: [zone],
    setNight,
    update,
    addModels,
    get nonbo() {
      return nonbo;
    },
    /** trạng thái âm thanh: chuông (vị trí, số lần thỉnh), chính điện (mõ), chuông gió ở 4 góc mái */
    audio(cam) {
      return { bell: bellW, hits, hall: hallW, chimes, d: cam.position.distanceTo(ctr), night };
    },
  };
}
