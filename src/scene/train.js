/* Đoàn tàu: tàu khách 3 toa (DMU 2 đầu lái) Hòn Tây ⇄ Bản Mây ⇄ Hoàng Hôn + tàu hàng (đầu máy diesel + 2 toa container) chạy
 * bãi hàng nhà máy ⇄ đường lánh trên Cầu Tây. Vị trí là hàm thuần của đồng hồ chung (railsite.js paxAt / freightAt).
 *  - Toa khách: vỏ thép trắng (Metal 016) + sọc xanh (Blue Metal Plate), dải kính liền, đầu lái vát có kính chắn gió, đèn pha / đèn đuôi;
 *    trong toa: sàn cao su (Rubber 004), ốp nhựa (Plastic 010), ghế nệm vải (Fabric 030) xếp đối diện 2+2, giá hành lý, tay vịn
 *    (Metal 032), đèn trần; cửa trượt hai bên (mở phía sân ga khi đỗ), hành lang nối toa (cao su xếp nếp); giá chuyển hướng + bánh
 *    xe (Metal 027, Rusty Metal 02) bám theo ray ở từng giá; toa nghiêng theo dốc.
 *  - Người chơi: đứng trên sân ga khi tàu đỗ, nhấn E (hoặc bước qua cửa) để lên tàu; đi lại trong toa / qua toa khác, E cạnh ghế để
 *    ngồi / đứng dậy; máy quay đi theo toa; khi tàu đỗ đi ra cửa (hoặc E cạnh cửa) để xuống sân ga.
 *  - Âm thanh: audio(cam) -> trainSound.js (máy, bánh xe qua mối ray, còi, chuông ga). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { FRT, PAX, PAX_CYCLE, PLAT, STN, TRK, Y, freightAt, paxAt } from './railsite.js';
import { Bin, boxG, glow, lineTrack, mat, sweep, tubeG } from './railgeo.js';
import { registerRegion } from './regions.js';
import { pbr } from './props.js';

const EYE = 1.7,
  EYE_SIT = 1.22,
  BODY = 0.28,
  HB = PAX.body / 2, // nửa thân toa
  HW = 1.475, // nửa bề rộng ngoài
  IW = 1.3, // nửa bề rộng lòng toa (tường trong)
  FL = Y.floor;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------------- vật liệu riêng ---------------- */
let GLASS = null;
function glassMat() {
  if (GLASS) return GLASS;
  const t = pbr('surface_imperfections003', 1024, 2);
  GLASS = new THREE.MeshStandardMaterial({
    color: 0x2b3a46,
    roughness: 0.12,
    roughnessMap: t.arm,
    metalness: 0.35,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    envMapIntensity: 1.4,
  });
  GLASS.name = 'rail_glass';
  return GLASS;
}
const MATOF = (k) => (k == 'glass' ? glassMat() : k.startsWith('glow') ? GL[k] : mat(k));
let GL = null;
const glows = () => GL || (GL = { glowInt: glow(0xfff2dc, 0.55), glowHead: glow(0xffffff, 2.4), glowTail: glow(0xff2a12, 1.6), glowCab: glow(0x9fd0ff, 0.4) });

/* ---------------- mặt cắt thân toa (d = trái = -z cục bộ) ---------------- */
const OUT_LO = [
  [1.4, 0.92],
  [HW, 1.2],
  [HW, 1.86],
];
const OUT_WIN = [
  [HW, 1.86],
  [1.415, 2.78],
];
const OUT_TOP = [
  [1.415, 2.78],
  [1.39, 2.98],
  [1.25, 3.5],
  [0.9, 3.82],
  [0.45, 3.93],
  [0, 3.96],
  [-0.45, 3.93],
  [-0.9, 3.82],
  [-1.25, 3.5],
  [-1.39, 2.98],
  [-1.415, 2.78],
];
const IN_LO = [
  [IW, 1.86],
  [IW, FL],
];
const IN_TOP = [
  [-IW, 2.78],
  [-1.24, 3.2],
  [-0.8, 3.37],
  [0, 3.41],
  [0.8, 3.37],
  [1.24, 3.2],
  [IW, 2.78],
];
const mir = (P) => P.map(([d, y]) => [-d, y]).reverse();
const LT = lineTrack([0, 0], 1, 0, 0, () => 0);
const X = (x0, x1, prof, tile, o = {}) => sweep(LT, x0, x1, prof, { tile, step: 50, ...o });
/** hộp cục bộ (x dọc toa, y, z ngang) */
const B = (x, y, z, w, h, d, tile = 1) => boxG(x, y, z, w, h, d, 0, tile);

/* ---------------- toa khách ---------------- */
function buildPaxCar(cab) {
  const bin = new Bin(),
    ibin = new Bin(); // nội thất (chi tiết gần)
  // cửa: x tâm (2 cửa mỗi bên)
  const doors = cab ? [HB - 3.35, -(HB - 1.55)] : [HB - 1.55, -(HB - 1.55)],
    DW = 1.3;
  const noseX = HB - 2.0, // đầu lái từ đây
    bodyEnd = cab ? noseX : HB,
    cabWall = HB - 2.45; // vách buồng lái
  // các đoạn x có tường (trừ khoang cửa)
  const spans = [];
  {
    let a = -HB;
    for (const dx of doors.slice().sort((p, q) => p - q)) {
      spans.push([a, dx - DW / 2]);
      a = dx + DW / 2;
    }
    spans.push([a, bodyEnd]);
  }
  for (const [a, b] of spans) {
    if (b - a < 0.05) continue;
    for (const P of [OUT_LO, mir(OUT_LO)]) bin.add('tBody', X(a, b, P, 2.5));
    for (const P of [OUT_WIN, mir(OUT_WIN)]) bin.add('glass', X(a, b, P, 2));
    for (const P of [IN_LO, mir(IN_LO)]) ibin.add('tInt', X(a, b, P, 1.5));
    // sọc xanh dưới cửa sổ
    for (const sd of [1, -1])
      bin.add(
        'tStripe',
        X(
          a,
          b,
          sd > 0
            ? [
                [HW + 0.004, 1.5],
                [HW + 0.004, 1.72],
              ]
            : mir([
                [HW + 0.004, 1.5],
                [HW + 0.004, 1.72],
              ]),
          2,
        ),
      );
  }
  bin.add('tBody', X(-HB, bodyEnd, OUT_TOP, 2.5));
  ibin.add('tInt', X(-HB, cab ? cabWall : HB, IN_TOP, 1.5));
  // khung cửa (trên đầu cửa + hai bên) và tấm đáy dưới cửa
  for (const dx of doors)
    for (const sd of [1, -1]) {
      const z = -sd * (HW - 0.03);
      bin.add('tBody', B(dx, 0.92 + 0.09, z, DW + 0.1, 0.18, 0.06, 2.5));
    }
  // trụ cửa sổ (thân) mỗi 2 m
  for (const [a, b] of spans)
    for (let x = Math.ceil(a / 2) * 2; x <= b; x += 2)
      for (const sd of [1, -1]) {
        const z = -sd * 1.448;
        bin.add('tBody', B(x, 2.32, z, 0.12, 0.92, 0.04, 2.5));
      }
  // sàn + gầm
  ibin.add('tFloor', B(0, FL - 0.03, 0, 2 * HB - 0.1, 0.06, 2 * IW, 1));
  bin.add('tBogie', B(0, 0.98, 0, 2 * HB - 0.2, 0.12, 2.8, 1.5));
  // thiết bị gầm giữa hai giá chuyển hướng
  for (const [x, w] of [
    [-3.6, 2.4],
    [-0.4, 2.6],
    [3.1, 2.2],
  ])
    bin.add('tBogie', B(x, 0.6, 0, w, 0.62, 2.3, 1));
  // đầu toa (vách có lỗ hành lang |z| < 0.55, y < 3.05) + hành lang xếp nếp
  const ends = cab ? [-1] : [-1, 1];
  for (const e of ends) {
    const x = e * (HB - 0.04);
    for (const zs of [1, -1]) bin.add('tBody', B(x, 2.43, zs * 1.0, 0.08, 3.0, 0.9, 2.5));
    bin.add('tBody', B(x, 3.5, 0, 0.08, 0.9, 1.1, 2.5));
    ibin.add('tInt', B(x - e * 0.05, 2.08, zsI(1), 0.02, 1.96, 0.75, 1.5));
    ibin.add('tInt', B(x - e * 0.05, 2.08, zsI(-1), 0.02, 1.96, 0.75, 1.5));
    // hành lang cao su (nửa phía toa này)
    const xb = e * (HB + 0.15);
    for (const zs of [1, -1]) bin.add('tBellows', B(xb, 2.1, zs * 0.66, 0.3, 2.1, 0.12, 0.6));
    bin.add('tBellows', B(xb, 3.18, 0, 0.3, 0.12, 1.44, 0.6));
    ibin.add('tFloor', B(xb, FL - 0.02, 0, 0.3, 0.04, 1.1, 1));
    // móc nối
    bin.add('tBogie', B(e * (HB + 0.12), 0.85, 0, 0.3, 0.25, 0.4, 1));
  }
  function zsI(z) {
    return z * 0.92;
  }
  // điều hoà trên mái
  for (const x of [-4.6, 4.2]) bin.add('tFrame', B(x, 4.05, 0, 3.1, 0.32, 1.5, 1));
  /* ghế: các khoang 2 m, hai băng ghế đối diện mỗi bên lối đi */
  const seats = [],
    blocks = [];
  const x0 = -HB + 2.35,
    x1 = cab ? cabWall - 2.0 : HB - 2.35,
    nb = Math.floor((x1 - x0) / 2.0),
    xs = (x0 + x1) / 2 - nb;
  for (let i = 0; i < nb; i++) {
    const a = xs + i * 2,
      b = a + 2;
    for (const [xb, f] of [
      [a + 0.04, 1],
      [b - 0.04, -1],
    ]) {
      for (const sd of [1, -1]) {
        const zc = sd * 0.86,
          cx = xb + f * 0.26;
        ibin.add('tSeat', B(cx, FL + 0.4, zc, 0.5, 0.13, 0.88, 0.6));
        ibin.add('tSeat', B(xb + f * 0.03, FL + 0.82, zc, 0.1, 0.74, 0.88, 0.6));
        ibin.add('tFrame', B(cx, FL + 0.17, zc, 0.36, 0.34, 0.08, 1));
        ibin.add('tFrame', B(xb + f * 0.03, FL + 1.24, sd * 0.43, 0.08, 0.08, 0.06, 1)); // tay nắm
        for (const z of [sd * 0.64, sd * 1.08]) seats.push({ x: xb + f * 0.3, z, f });
        blocks.push({ x0: Math.min(xb - f * 0.05, xb + f * 0.52), x1: Math.max(xb - f * 0.05, xb + f * 0.52), z0: sd > 0 ? 0.4 : -IW, z1: sd > 0 ? IW : -0.4 });
      }
    }
    // đèn trần mỗi khoang + giá hành lý
    for (const sd of [1, -1]) {
      ibin.add('glowInt', B(a + 1, 3.36, sd * 0.5, 1.6, 0.03, 0.16, 1));
      ibin.add('tFrame', B(a + 1, 2.62, sd * 1.05, 1.9, 0.03, 0.5, 1));
    }
  }
  // cột vịn đứng ở khoang cửa
  const poles = [];
  for (const dx of doors) {
    const px = dx + (dx > 0 ? -0.95 : 0.95);
    ibin.add('tFrame', tubeG([px, FL, 0], [px, 3.36, 0], 0.02, 8, 0.02, 1));
    poles.push({ x: px, z: 0 });
    ibin.add('glowInt', B(dx, 3.36, 0, 1.0, 0.03, 0.2, 1));
  }
  /* đầu lái */
  if (cab) nose(bin, ibin, noseX, cabWall);
  return { bin, ibin, doors, DW, seats, blocks, poles, cab, cabWall };
}
/** đầu lái vát: loft 5 mặt cắt + mặt trước có kính chắn gió, đèn pha / đèn đuôi */
function nose(bin, ibin, x0, cabWall) {
  const OUT = [[-1.4, 0.92], [-HW, 1.2], [-HW, 1.86], [-1.415, 2.78], ...OUT_TOP.slice(1, -1).reverse(), [1.415, 2.78], [HW, 1.86], [HW, 1.2], [1.4, 0.92]];
  // OUT đi từ đáy phải (d<0) lên qua mái sang đáy trái — chiều ngược để pháp tuyến ra ngoài khi loft theo +x
  const NS = 6,
    L = 2.0;
  const sec = (t) =>
    OUT.map(([d, y]) => {
      const yy = 0.92 + (y - 0.92) * (1 - 0.3 * Math.pow(t, 1.6)),
        dd = d * (1 - 0.1 * t * t);
      return [x0 + t * L - (yy - 0.92) * 0.3 * t * t, yy, -dd];
    });
  const S = [];
  for (let i = 0; i <= NS; i++) S.push(sec(i / NS));
  const n = OUT.length;
  const glassBand = (j) => j >= 3 && j < 4; // cửa sổ bên buồng lái
  const glassBandR = (j) => j >= n - 5 && j < n - 4;
  const pos = { body: [], glass: [] };
  for (let i = 0; i < NS; i++)
    for (let j = 0; j < n - 1; j++) {
      const k = glassBand(j) || glassBandR(j) ? 'glass' : 'body';
      const a = S[i][j],
        b = S[i][j + 1],
        c = S[i + 1][j + 1],
        d = S[i + 1][j];
      pos[k].push(...a, ...b, ...c, ...a, ...c, ...d);
    }
  // mặt trước: phần dưới (thân) tới y 2.05, phần trên kính chắn gió
  const F = S[NS],
    yCut = 2.05;
  const lower = [],
    upper = [];
  for (let j = 0; j < n; j++) (F[j][1] <= yCut ? lower : upper).push(F[j]);
  // điểm cắt hai bên
  const cut = (p, q) => {
    const k = (yCut - p[1]) / (q[1] - p[1]);
    return [lerp(p[0], q[0], k), yCut, lerp(p[2], q[2], k)];
  };
  let iA = -1,
    iB = -1;
  for (let j = 0; j < n - 1; j++) {
    if (F[j][1] <= yCut && F[j + 1][1] > yCut) iA = j;
    if (F[j][1] > yCut && F[j + 1][1] <= yCut) iB = j;
  }
  const cA = cut(F[iA], F[iA + 1]),
    cB = cut(F[iB], F[iB + 1]);
  const polyL = [...F.slice(0, iA + 1), cA, cB, ...F.slice(iB + 1)],
    polyU = [cA, ...F.slice(iA + 1, iB + 1), cB];
  const fan = (P, out) => {
    const c = P.reduce((s, p) => [s[0] + p[0] / P.length, s[1] + p[1] / P.length, s[2] + p[2] / P.length], [0, 0, 0]);
    for (let j = 0; j < P.length; j++) {
      const a = P[j],
        b = P[(j + 1) % P.length];
      out.push(...c, ...a, ...b);
    }
  };
  fan(polyL, pos.body);
  const front = [];
  fan(polyU, front);
  // khung kính (viền thân quanh kính chắn gió): thu nhỏ kính 8 %
  const cen = polyU.reduce((s, p) => [s[0] + p[0] / polyU.length, s[1] + p[1] / polyU.length, s[2] + p[2] / polyU.length], [0, 0, 0]);
  const shrink = (p) => [cen[0] + (p[0] - cen[0]) * 0.9 + 0.012, cen[1] + (p[1] - cen[1]) * 0.86, cen[2] + (p[2] - cen[2]) * 0.92];
  const win = [];
  fan(polyU.map(shrink), win);
  pos.glass.push(...win);
  fan(polyU, pos.body);
  for (const k of ['body', 'glass']) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos[k], 3));
    // pháp tuyến hướng ra ngoài: đảo tam giác nếu ngược phía tâm
    orientOut(g, [x0 + 0.4, 2.2, 0]);
    g.computeVertexNormals();
    // UV theo mét (chiếu)
    const p = g.attributes.position,
      uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = (p.getX(i) + p.getZ(i)) / 2.5;
      uv[i * 2 + 1] = p.getY(i) / 2.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    bin.add(k == 'body' ? 'tBody' : 'glass', g);
  }
  // đèn pha (trắng) + đèn đuôi (đỏ): x theo độ vát mặt trước
  const fx = (y) => x0 + L - (y - 0.92) * 0.3 + 0.02;
  for (const z of [-0.95, 0.95]) {
    bin.add('glowHead', B(fx(1.45), 1.45, z, 0.06, 0.16, 0.32, 1));
    bin.add('glowTail', B(fx(1.45), 1.45, z * 1.2, 0.06, 0.12, 0.14, 1));
  }
  // sọc xanh quanh mũi
  bin.add('tStripe', B(fx(1.6) - 0.01, 1.6, 0, 0.03, 0.22, 2.5, 2));
  // vách + bàn lái
  ibin.add('tInt', B(cabWall, 2.2, 0, 0.06, 2.2, 2.6, 1.5));
  ibin.add('glowCab', B(cabWall + 1.2, FL + 1.0, 0, 0.5, 0.06, 1.6, 1));
  ibin.add('tBogie', B(cabWall + 1.3, FL + 0.5, 0, 0.6, 1.0, 2.2, 1));
}
function orientOut(g, c) {
  const p = g.attributes.position.array;
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i],
      ay = p[i + 1],
      az = p[i + 2],
      e1 = [p[i + 3] - ax, p[i + 4] - ay, p[i + 5] - az],
      e2 = [p[i + 6] - ax, p[i + 7] - ay, p[i + 8] - az],
      n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]],
      o = [ax - c[0], ay - c[1], az - c[2]];
    if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0)
      for (let k = 0; k < 3; k++) {
        const t = p[i + 3 + k];
        p[i + 3 + k] = p[i + 6 + k];
        p[i + 6 + k] = t;
      }
  }
}

/* ---------------- tàu hàng ---------------- */
function buildLoco() {
  const bin = new Bin(),
    L = FRT.lens[0] - 0.4,
    h = L / 2;
  bin.add('tBogie', B(0, 1.32, 0, L, 0.3, 2.9, 1));
  bin.add('loco', B(-1.9, 2.75, 0, 2 * h - 5.0, 2.55, 2.25, 3)); // mui dài
  bin.add('loco', B(h - 2.55, 3.0, 0, 2.9, 3.1, 2.85, 3)); // buồng lái
  bin.add('loco', B(h - 0.55, 2.25, 0, 1.1, 1.55, 2.25, 3)); // mui ngắn
  bin.add('tBogie', B(h - 2.55, 4.6, 0, 3.0, 0.1, 2.95, 1));
  for (const z of [-1.43, 1.43]) bin.add('glass', B(h - 2.55, 3.45, z, 2.2, 0.85, 0.02, 1));
  bin.add('glass', B(h - 1.09, 3.55, 0, 0.02, 0.8, 2.4, 1));
  bin.add('glass', B(h - 4.01, 3.55, 0, 0.02, 0.8, 2.4, 1));
  // lưới tản nhiệt trên mui
  for (let x = -6.5; x < 2; x += 2.2) bin.add('wagon', B(x, 4.06, 0, 1.8, 0.06, 1.9, 1));
  bin.add('tBogie', B(-0.5, 0.75, 0, 6.0, 0.7, 2.3, 1)); // thùng dầu
  for (const z of [-1.38, 1.38]) bin.add('tFrame', B(-1, 2.45, z, 2 * h - 3, 0.04, 0.04, 1)); // tay vịn
  for (const e of [-1, 1]) bin.add('tBogie', B(e * (h + 0.2), 0.95, 0, 0.4, 0.3, 0.5, 1));
  for (const z of [-0.7, 0.7]) {
    bin.add('glowHead', B(h + 0.01, 2.6, z, 0.04, 0.2, 0.2, 1));
    bin.add('glowHead', B(-h + 0.01, 2.0, z, 0.04, 0.18, 0.18, 1));
  }
  return { bin };
}
function buildWagon(kind) {
  const bin = new Bin(),
    L = FRT.lens[1] - 0.4,
    h = L / 2;
  bin.add('wagon', B(0, 1.16, 0, L, 0.34, 2.8, 2));
  for (const z of [-1.38, 1.38]) bin.add('wagon', B(0, 0.86, z, L, 0.4, 0.12, 2));
  bin.add(kind, B(0, 2.66, 0, 12.19, 2.59, 2.44, 2.6));
  // dầm đầu + chốt khoá container
  for (const e of [-1, 1]) {
    bin.add('tBogie', B(e * (h + 0.2), 0.95, 0, 0.4, 0.3, 0.5, 1));
    bin.add('tFrame', B(e * 6.05, 3.0, 0, 0.06, 2.3, 2.3, 1));
  }
  return { bin };
}

/* ---------------- giá chuyển hướng + bánh ---------------- */
function bogieGeo() {
  const bin = new Bin();
  bin.add('tBogie', B(0, 0.62, 0, 2.7, 0.28, 2.0, 1));
  for (const z of [-1.0, 1.0]) bin.add('tBogie', B(0, 0.5, z, 3.0, 0.34, 0.16, 1));
  for (const x of [-0.6, 0.6]) for (const z of [-0.95, 0.95]) bin.add('tBogie', tubeG([x, 0.66, z], [x, 0.9, z], 0.09, 8, 0.09, 0.5));
  const g = new THREE.Group();
  bin.build(g, { matOf: MATOF, cast: false });
  return g.children[0].geometry;
}
function wheelsetGeo() {
  const parts = [];
  for (const z of [-GAUGE2, GAUGE2]) {
    const w = new THREE.CylinderGeometry(0.43, 0.45, 0.13, 18);
    w.rotateX(Math.PI / 2);
    w.translate(0, 0.43, z);
    parts.push(w.toNonIndexed());
  }
  const ax = new THREE.CylinderGeometry(0.08, 0.08, 1.7, 8);
  ax.rotateX(Math.PI / 2);
  ax.translate(0, 0.43, 0);
  parts.push(ax.toNonIndexed());
  const bin = new Bin();
  for (const p of parts) bin.add('tWheel', p);
  const g = new THREE.Group();
  bin.build(g, { matOf: MATOF, cast: false });
  return g.children[0].geometry;
}
const GAUGE2 = 1.435 / 2 + 0.035;

/* =============================== */
export function addTrains(scene, { walker, hud = document.body, stations, quality = () => 'mid' } = {}) {
  void quality;
  glows();
  const root = new THREE.Group();
  root.name = 'trains';
  scene.add(root);
  /* --- mô hình --- */
  const CAB = buildPaxCar(true),
    MID = buildPaxCar(false);
  const proto = (C) => {
    const g = new THREE.Group(),
      gi = new THREE.Group();
    C.bin.build(g, { matOf: MATOF });
    C.ibin.build(gi, { matOf: MATOF, cast: false });
    return { g, gi };
  };
  const PC = proto(CAB),
    PM = proto(MID);
  const pax = { group: new THREE.Group(), inner: new THREE.Group(), cars: [] };
  for (let i = 0; i < PAX.cars; i++) {
    const P = i == 1 ? PM : PC,
      g = new THREE.Group(),
      gi = new THREE.Group();
    for (const m of P.g.children) g.add(m.clone());
    for (const m of P.gi.children) gi.add(m.clone());
    g.add(gi);
    // toa 0 quay đầu lái về +s, toa 2 quay đầu lái về -s
    pax.cars.push({ g, gi, C: i == 1 ? MID : CAB, dir: i == 2 ? -1 : 1, off: (1 - i) * PAX.carL, pos: new THREE.Vector3(), yaw: 0, pitch: 0, mtx: new THREE.Matrix4(), inv: new THREE.Matrix4() });
    pax.group.add(g);
  }
  root.add(pax.group);
  moving(...pax.cars.map((c) => c.g));
  // cửa (instanced: lá cửa thân + kính)
  const doorList = [];
  for (const c of pax.cars) for (const dx of c.C.doors) for (const sd of [1, -1]) doorList.push({ c, dx, sd });
  const leafBin = new Bin(),
    leafGlass = new Bin();
  leafBin.add('tBody', B(0, 1.5, 0, 1.3, 0.84, 0.05, 2.5));
  leafBin.add('tBody', B(0, 2.71, 0, 1.3, 0.14, 0.05, 2.5));
  for (const x of [-0.6, 0.6]) leafBin.add('tBody', B(x, 2.3, 0, 0.1, 0.8, 0.05, 2.5));
  leafBin.add('tStripe', B(0, 1.61, 0, 1.3, 0.22, 0.056, 2));
  leafGlass.add('glass', B(0, 2.3, 0, 1.1, 0.8, 0.02, 1));
  const mkInst = (bin, n) => {
    const g = new THREE.Group();
    bin.build(g, { matOf: MATOF, cast: false });
    return g.children.map((m) => {
      const im = new THREE.InstancedMesh(m.geometry, m.material, n);
      im.frustumCulled = false;
      return im;
    });
  };
  const doorIM = [...mkInst(leafBin, doorList.length), ...mkInst(leafGlass, doorList.length)];
  for (const im of doorIM) pax.group.add(im);
  // giá chuyển hướng + bánh (khách 6 giá / 12 trục, hàng 6 giá / 12 trục)
  const BG = bogieGeo(),
    WG = wheelsetGeo();
  const bogIM = new THREE.InstancedMesh(BG, mat('tBogie'), 12),
    whIM = new THREE.InstancedMesh(WG, mat('tWheel'), 24);
  bogIM.frustumCulled = whIM.frustumCulled = false;
  root.add(bogIM, whIM);
  // tàu hàng
  const frt = { group: new THREE.Group(), cars: [] };
  {
    const parts = [buildLoco(), buildWagon('contG'), buildWagon('contR')];
    let u = -FRT.len / 2;
    parts.forEach((P, i) => {
      const g = new THREE.Group();
      P.bin.build(g, { matOf: MATOF });
      const L = FRT.lens[i];
      frt.cars.push({ g, off: u + L / 2, bog: FRT.bogie[i], dir: i == 0 ? -1 : 1, pos: new THREE.Vector3(), yaw: 0 });
      u += L;
      frt.group.add(g);
    });
    root.add(frt.group);
    moving(...frt.cars.map((c) => c.g));
  }

  /* --- va chạm thân tàu (đoạn thẳng động hai bên mỗi toa) --- */
  const dynSegs = [];
  for (let i = 0; i < PAX.cars + FRT.cars; i++) for (const sd of [1, -1]) dynSegs.push({ ax: 0, az: 0, bx: 0, bz: 1e-3, r: 0.04, bot: -1e9, top: -1e9, sd, i });
  if (walker) walker.addStatic({ segs: dynSegs });

  /* --- vùng --- */
  registerRegion({ name: 'train', center: () => ({ x: pax.cars[1].pos.x, z: pax.cars[1].pos.z }), radius: 60, top: 40, bottom: 0, objects: [pax.group], detail: pax.cars.map((c) => c.gi), near: 300 });
  registerRegion({ name: 'freight', center: () => ({ x: frt.cars[1].pos.x, z: frt.cars[1].pos.z }), radius: 40, top: 40, bottom: 0, objects: [frt.group], near: 300 });

  /* --- đồng hồ: lúc nạp, tàu khách còn ~25 s nữa vào Ga Hoàng Hôn --- */
  let T = 0;
  {
    let tArr = 0;
    for (let t = 0; t < PAX_CYCLE; t += 0.5) {
      const a = paxAt(t),
        b = paxAt(t + 0.5);
      if (!a.st && b.st == 'hh') {
        tArr = t;
        break;
      }
    }
    T = tArr - 25;
  }
  // các lượt đỗ theo ga (giây trong chu kỳ) cho bảng giờ
  const ARR = {};
  {
    let prev = null;
    for (let t = 0; t < PAX_CYCLE; t += 0.5) {
      const a = paxAt(t);
      if (a.st && a.st != prev) (ARR[a.st] || (ARR[a.st] = [])).push({ t, next: a.next, dir: a.dir });
      prev = a.st;
    }
  }
  const S = {},
    F = {};
  const _p = {},
    _q = {},
    _m = new THREE.Matrix4(),
    _qt = new THREE.Quaternion(),
    _e = new THREE.Euler(0, 0, 0, 'YXZ'),
    _v = new THREE.Vector3(),
    _s1 = new THREE.Vector3(1, 1, 1);
  let wheelRot = 0,
    wheelRotF = 0;
  /** đặt toa theo hai giá chuyển hướng; trả về tâm (x,y,z) */
  function poseCar(Tk, sC, bog, dir, car, bi, wi, wr) {
    Tk.at(sC + bog, _p);
    Tk.at(sC - bog, _q);
    const fx = dir > 0 ? _p.x - _q.x : _q.x - _p.x,
      fz = dir > 0 ? _p.z - _q.z : _q.z - _p.z,
      fy = dir > 0 ? _p.y - _q.y : _q.y - _p.y,
      l = Math.hypot(fx, fz) || 1;
    car.yaw = Math.atan2(-fz, fx);
    car.pitch = Math.atan2(fy, l);
    car.pos.set((_p.x + _q.x) / 2, (_p.y + _q.y) / 2, (_p.z + _q.z) / 2);
    if (car.g) {
      car.g.position.copy(car.pos);
      car.g.rotation.set(0, car.yaw, car.pitch, 'YXZ');
    }
    // giá chuyển hướng (mỗi giá theo tiếp tuyến ray tại chỗ nó)
    for (const P of [_p, _q]) {
      const yaw = Math.atan2(-P.tz, P.tx);
      _qt.setFromEuler(_e.set(0, yaw, 0, 'YXZ'));
      _m.compose(_v.set(P.x, P.y, P.z), _qt, _s1);
      bogIM.setMatrixAt(bi.n++, _m);
      for (const a of [-1.25, 1.25]) {
        _qt.setFromEuler(_e.set(0, yaw, wr, 'YXZ'));
        _m.compose(_v.set(P.x + P.tx * a, P.y, P.z + P.tz * a), _qt, _s1);
        whIM.setMatrixAt(wi.n++, _m);
      }
    }
  }
  function place(dt) {
    paxAt(T, S);
    freightAt(T, F);
    wheelRot -= (S.v * dt) / 0.43;
    wheelRotF -= (F.v * dt) / 0.43;
    const bi = { n: 0 },
      wi = { n: 0 };
    for (const c of pax.cars) poseCar(TRK.main, S.s + c.off, PAX.bogie, c.dir, c, bi, wi, wheelRot);
    for (const c of frt.cars) poseCar(TRK.freight, F.s + c.off, c.bog, c.dir, c, bi, wi, wheelRotF);
    bogIM.count = bi.n;
    whIM.count = wi.n;
    bogIM.instanceMatrix.needsUpdate = whIM.instanceMatrix.needsUpdate = true;
    for (const c of pax.cars) {
      c.g.updateMatrixWorld(true);
      c.mtx.copy(c.g.matrixWorld);
      c.inv.copy(c.mtx).invert();
    }
    // cửa: mở phía sân ga
    const st = S.st ? STN.find((q) => q.id == S.st) : null;
    doorList.forEach((D, i) => {
      const c = D.c,
        // phía trái thế giới của toa (d > 0) ứng với z cục bộ âm khi dir = +1
        dSide = D.sd * c.dir,
        open = st && dSide == st.side ? S.doors : 0,
        slide = -open * 1.25 * Math.sign(D.dx);
      _m.makeTranslation(D.dx + slide, 0, -D.sd * (HW + 0.02 + open * 0.04));
      _m.premultiply(c.mtx);
      for (const im of doorIM) im.setMatrixAt(i, _m);
    });
    for (const im of doorIM) im.instanceMatrix.needsUpdate = true;
    // va chạm thân
    const all = [...pax.cars.map((c) => ({ c, L: PAX.body / 2, W: HW })), ...frt.cars.map((c, i) => ({ c, L: FRT.lens[i] / 2 - 0.2, W: 1.45 }))];
    all.forEach(({ c, L, W }, i) => {
      const fx = Math.cos(c.yaw),
        fz = -Math.sin(c.yaw);
      for (const sd of [1, -1]) {
        const s = dynSegs[i * 2 + (sd > 0 ? 0 : 1)],
          nx = fz * sd,
          nz = -fx * sd,
          // cửa đang mở phía sân ga: bỏ chặn để bước qua
          open = i < PAX.cars && S.doors > 0.5 && S.st && sd == STN.find((q) => q.id == S.st).side;
        s.ax = c.pos.x - fx * L + nx * W;
        s.az = c.pos.z - fz * L + nz * W;
        s.bx = c.pos.x + fx * L + nx * W;
        s.bz = c.pos.z + fz * L + nz * W;
        s.bot = open ? 1e9 : c.pos.y - 1.2;
        s.top = open ? -1e9 : c.pos.y + 4;
      }
    });
  }

  /* --- bàn phím --- */
  const keys = new Set();
  let wantE = false,
    horn = 0,
    bell = 0,
    bellPos = null,
    hornAuto = 0;
  const typing = (e) => e.target.closest && e.target.closest('input,select,textarea,[contenteditable]');
  addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.code);
    if (e.code == 'KeyE' && !e.repeat) wantE = true;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const key = (...c) => c.some((k) => keys.has(k));

  /* --- HUD --- */
  const hint = document.createElement('div');
  hint.className = 'walkhint glass';
  hint.style.top = '214px';
  hint.hidden = true;
  hud.appendChild(hint);
  let hintTxt = '';
  const setHint = (t) => {
    if (t == hintTxt) return;
    hintTxt = t;
    hint.hidden = !t;
    hint.textContent = t;
  };
  const nameOf = (id) => (STN.find((q) => q.id == id) || {}).name || '';
  const mmss = (t) => {
    t = Math.max(0, Math.round(t));
    const m = Math.floor(t / 60),
      s = t % 60;
    return m ? `${m} phút ${String(s).padStart(2, '0')} giây` : `${s} giây`;
  };
  /** tàu tiếp theo đỗ ở ga id: { eta, next } */
  function nextAt(id) {
    const t = ((T % PAX_CYCLE) + PAX_CYCLE) % PAX_CYCLE;
    let best = null;
    for (const a of ARR[id] || []) {
      let d = a.t - t;
      if (d < 0) d += PAX_CYCLE;
      if (!best || d < best.eta) best = { eta: d, next: a.next };
    }
    return best;
  }

  /* --- người trên tàu --- */
  // ride: { u (dọc đoàn tàu, + về phía +s, so với tâm đoàn), d (ngang, + trái), seat, lastYaw, ci }
  let ride = null,
    cooldown = 0;
  const carOfU = (u) => {
    let best = 0,
      bd = 1e9;
    pax.cars.forEach((c, i) => {
      const d = Math.abs(u - c.off);
      if (d < bd) (bd = d), (best = i);
    });
    return best;
  };
  /** (u, d) -> toạ độ cục bộ toa i */
  const toLocal = (i, u, d) => {
    const c = pax.cars[i];
    return [c.dir * (u - c.off), -c.dir * d];
  };
  const toTrain = (i, lx, lz) => {
    const c = pax.cars[i];
    return [c.off + c.dir * lx, -c.dir * lz];
  };
  /** điểm thế giới -> (u, d) theo toa gần nhất (dùng ma trận toa) */
  function worldToTrain(x, y, z) {
    let best = null;
    pax.cars.forEach((c, i) => {
      _v.set(x, y, z).applyMatrix4(c.inv);
      if (Math.abs(_v.x) < HB + 0.4 && (!best || Math.abs(_v.x) < Math.abs(best.lx))) best = { i, lx: _v.x, ly: _v.y, lz: _v.z };
    });
    if (!best) return null;
    const [u, d] = toTrain(best.i, best.lx, best.lz);
    return { ...best, u, d };
  }
  /** có thể đứng ở (lx, lz) trong toa i (người đứng)? */
  function freeAt(i, lx, lz) {
    const C = pax.cars[i].C;
    if (Math.abs(lz) > IW - BODY) {
      return false;
    }
    // đầu toa: qua hành lang sang toa bên cạnh khi |lz| < 0.55
    const endX = C.cab && lx > 0 ? C.cabWall - BODY : HB - 0.08 - BODY;
    if (Math.abs(lx) > endX) {
      if (C.cab && lx > 0) return false;
      if (Math.abs(lz) > 0.55 - BODY) return false;
      // ngoài cùng đoàn (không có toa nối)
      const [u] = toTrain(i, lx, lz);
      if (Math.abs(u) > PAX.len / 2 - 0.3) return false;
    }
    for (const b of C.blocks) if (lx > b.x0 - BODY && lx < b.x1 + BODY && lz > b.z0 - BODY && lz < b.z1 + BODY) return false;
    for (const p of C.poles) if (Math.hypot(lx - p.x, lz - p.z) < BODY + 0.03) return false;
    return true;
  }
  /** cửa gần (lx) trên toa i ở phía sân ga đang mở? trả về {dx, sd} */
  function doorNear(i, lx, lz, need = 0.9) {
    const c = pax.cars[i],
      st = S.st ? STN.find((q) => q.id == S.st) : null;
    if (!st || S.doors < need) return null;
    for (const dx of c.C.doors) {
      if (Math.abs(lx - dx) > c.C.DW / 2 - 0.15) continue;
      // phía sân ga: d > 0 khi side = 1 -> lz = -dir*d
      const sdz = -c.dir * st.side; // dấu lz phía sân ga
      if (lz * sdz > -0.2) return { dx, sdz };
    }
    return null;
  }
  function board(i, lx, lzSide) {
    const [u, d] = toTrain(i, lx, lzSide * (IW - BODY - 0.05));
    ride = { u, d, seat: null, lastYaw: pax.cars[i].yaw, fs: 0, ph: 0, bob: 0 };
    cooldown = 0.6;
  }
  function leave(cam, wx, wz) {
    const g = walker.groundAt(wx, wz, cam.position.y - EYE);
    walker.teleport(wx, wz, g + 0.3);
    ride = null;
    cooldown = 1.5;
  }
  function tryBoard(cam, E) {
    if (!S.st || S.doors < 0.6) return false;
    const w = worldToTrain(cam.position.x, cam.position.y - EYE, cam.position.z);
    if (!w) return false;
    const c = pax.cars[w.i];
    // chân gần mặt sàn toa (từ sân ga bước lên 0.15 m)
    if (Math.abs(w.ly - FL) > 0.7) return false;
    const st = STN.find((q) => q.id == S.st),
      sdz = -c.dir * st.side,
      out = w.lz * sdz;
    if (out < HW - 0.1) return false;
    // E: cửa gần nhất trong 6 m (đo từ mép khung cửa trên sân ga); không E: bước thẳng qua khung cửa
    let bestD = 1e9,
      bestX = 0;
    for (const dx of c.C.doors) {
      const dl = Math.max(0, Math.abs(w.lx - dx) - c.C.DW / 2),
        dn = Math.max(0, out - HW),
        dd = Math.hypot(dl, dn);
      if (dd < bestD) (bestD = dd), (bestX = dx);
      if (!E && Math.abs(w.lx - dx) < c.C.DW / 2 - 0.1 && out < HW + 0.55) {
        board(w.i, clamp(w.lx, dx - 0.4, dx + 0.4), sdz);
        return true;
      }
    }
    if (E && bestD < 6) {
      board(w.i, bestX, sdz);
      return true;
    }
    return false;
  }
  const _f = new THREE.Vector3(),
    _qq = new THREE.Quaternion(),
    _Y = new THREE.Vector3(0, 1, 0);
  function rideStep(dt, cam, E) {
    let i = carOfU(ride.u);
    const c = pax.cars[i];
    // hướng nhìn quay theo toa
    const dYaw = wrapA(c.yaw - ride.lastYaw);
    ride.lastYaw = c.yaw;
    _qq.setFromAxisAngle(_Y, dYaw);
    cam.quaternion.premultiply(_qq);
    let [lx, lz] = toLocal(i, ride.u, ride.d);
    if (ride.seat) {
      const moveKey = key('KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight');
      if (E || moveKey) {
        // đứng dậy ra lối đi
        ride.seat = null;
        lz = Math.sign(lz) * 0.15;
        lx = lx;
        [ride.u, ride.d] = toTrain(i, lx, lz);
      }
    } else {
      // đi bộ trong toa (toạ độ cục bộ toa i)
      const f = (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0),
        sv = (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0),
        run = key('ShiftLeft', 'ShiftRight');
      cam.getWorldDirection(_f);
      _f.y = 0;
      _f.normalize();
      // thế giới -> cục bộ: quay ngược yaw toa
      const cy = Math.cos(c.yaw),
        sy = Math.sin(c.yaw),
        fx = _f.x * cy - _f.z * sy,
        fz = _f.x * sy + _f.z * cy,
        rx = -fz,
        rz = fx;
      let mx = fx * f + rx * sv,
        mz = fz * f + rz * sv;
      const ml = Math.hypot(mx, mz),
        moving = ml > 0;
      if (moving) {
        const sp = (run ? 4.5 : 2.6) * dt;
        mx = (mx / ml) * sp;
        mz = (mz / ml) * sp;
      }
      const n = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.06));
      for (let k = 0; k < n; k++) {
        let nx = lx + mx / n,
          nz = lz + mz / n;
        // ra cửa đang mở -> xuống sân ga
        const dn = doorNear(i, nx, nz);
        if (dn && nz * dn.sdz > IW - BODY - 0.02) {
          if (nz * dn.sdz > IW + 0.05) {
            _v.set(nx, FL, dn.sdz * (HW + 1.1)).applyMatrix4(c.mtx);
            leave(cam, _v.x, _v.z);
            setHint('');
            return;
          }
          lx = nx;
          lz = nz;
          continue;
        }
        if (freeAt(i, nx, nz)) {
          lx = nx;
          lz = nz;
        } else if (freeAt(i, nx, lz)) lx = nx;
        else if (freeAt(i, lx, nz)) lz = nz;
        // sang toa bên cạnh
        [ride.u, ride.d] = toTrain(i, lx, lz);
        const j = carOfU(ride.u);
        if (j != i) {
          i = j;
          [lx, lz] = toLocal(i, ride.u, ride.d);
        }
      }
      [ride.u, ride.d] = toTrain(i, lx, lz);
      ride.bob += ((moving ? 1 : 0) - ride.bob) * (1 - Math.exp(-dt * 6));
      if (moving) ride.ph += dt * (run ? 8.5 : 6);
      // E: ngồi ghế gần / xuống tàu ở cửa
      if (E) {
        const dn = doorNear(i, lx, lz);
        if (dn) {
          _v.set(lx, FL, dn.sdz * (HW + 1.1)).applyMatrix4(pax.cars[i].mtx);
          leave(cam, _v.x, _v.z);
          setHint('');
          return;
        }
        let best = null,
          bd = 1.15;
        for (const s of pax.cars[i].C.seats) {
          const d = Math.hypot(s.x - lx, s.z - lz);
          if (d < bd) (bd = d), (best = s);
        }
        if (!best && S.st && S.doors > 0.6) {
          // đang đỗ ga, không cạnh ghế: xuống ở cửa phía sân ga gần nhất của toa này
          const c = pax.cars[i],
            st = STN.find((q) => q.id == S.st),
            sdz = -c.dir * st.side;
          let dx = c.C.doors[0];
          for (const x of c.C.doors) if (Math.abs(x - lx) < Math.abs(dx - lx)) dx = x;
          _v.set(dx, FL, sdz * (HW + 1.1)).applyMatrix4(c.mtx);
          leave(cam, _v.x, _v.z);
          setHint('');
          return;
        }
        if (best) {
          ride.seat = best;
          lx = best.x;
          lz = best.z;
          [ride.u, ride.d] = toTrain(i, lx, lz);
          // nhìn theo hướng ghế
          const yawW = pax.cars[i].yaw + (best.f > 0 ? 0 : Math.PI);
          _e.set(-0.05, yawW - Math.PI / 2, 0, 'YXZ');
          cam.quaternion.setFromEuler(_e);
        }
      }
    }
    // máy quay
    const cc = pax.cars[i],
      by = ride.seat ? 0 : -0.03 * ride.bob * Math.cos(2 * ride.ph);
    // rung nhẹ khi tàu chạy
    const vib = Math.min(1, Math.abs(S.v) / 16) * 0.006 * Math.sin(T * 37 + Math.sin(T * 13) * 2);
    _v.set(lx, FL + (ride.seat ? EYE_SIT : EYE) + by + vib, lz).applyMatrix4(cc.mtx);
    cam.position.copy(_v);
    // gợi ý
    const st = S.st,
      dn = doorNear(i, lx, lz, 0.5);
    let t;
    if (ride.seat) t = st ? `Đang ngồi — ${nameOf(st)} · E: đứng dậy` : `Đang ngồi — ga kế: ${nameOf(S.next)} (${mmss(S.left)}) · E: đứng dậy`;
    else if (dn && st) t = `${nameOf(st)} — E hoặc bước ra cửa để xuống tàu`;
    else if (st) t = `Tàu đỗ ${nameOf(st)} — rời ga sau ${mmss(S.left - 3)}${S.next ? ' · đi ' + nameOf(S.next) : ''} · ${S.doors > 0.6 ? 'E: xuống tàu (cạnh ghế: ngồi)' : 'E cạnh ghế: ngồi'}`;
    else t = `Tàu Hòn Tây – Hoàng Hôn · ga kế: ${nameOf(S.next)} (${mmss(S.left)}) · ${Math.round(Math.abs(S.v) * 3.6)} km/h · E cạnh ghế: ngồi`;
    setHint(t);
  }

  /* --- mỗi khung --- */
  let prevSt = null,
    prevDoor = 0,
    warned = false,
    last = null;
  function update(dt, cam, busy = false) {
    dt = Math.min(dt, 0.1);
    T += dt;
    cooldown = Math.max(0, cooldown - dt);
    const E = wantE;
    wantE = false;
    place(dt);
    // còi: khi rời ga (cửa đóng xong) + khi còn ~300 m tới ga; chuông khi tàu vào ga
    if (S.st && S.st != prevSt) {
      bell++;
      const st = STN.find((q) => q.id == S.st);
      const p = TRK.main.at(st.mid, {});
      bellPos = { x: p.x, y: p.y + 4, z: p.z };
      warned = false;
    }
    if (!S.st && prevSt) {
      hornAuto++;
      warned = false;
    }
    if (!S.st && !warned && S.left < 28) {
      hornAuto++;
      warned = true;
    }
    if (prevDoor < 0.05 && S.doors > 0.05) bell += 0; // (chuông đã kêu khi vào ga)
    prevSt = S.st;
    prevDoor = S.doors;
    let onBoard = false;
    if (ride && (!walker || !walker.active)) ride = null;
    if (walker && walker.active && !busy) {
      if (!ride && cooldown <= 0) tryBoard(cam, E);
      if (ride) {
        onBoard = true;
        rideStep(dt, cam, ride && E && cooldown <= 0.55 ? E : false);
      } else {
        // trên sân ga: bảng giờ tàu
        const st = stations.at(cam.position.x, cam.position.z, cam.position.y - EYE);
        if (st) {
          if (S.st == st.id && S.doors <= 0.6) setHint(`Tàu ${S.next ? 'đi ' + nameOf(S.next) : ''} đang đỗ — ${S.left > 8 ? 'đang mở cửa' : 'đang đóng cửa'}`);
          else if (S.st == st.id) setHint(`Tàu ${S.next ? 'đi ' + nameOf(S.next) : ''} đang đỗ — E hoặc bước qua cửa để lên tàu (rời ga sau ${mmss(S.left - 3)})`);
          else {
            const n = nextAt(st.id);
            setHint(n ? `${st.name} — tàu tới sau ${mmss(n.eta)}${n.next ? ' · đi ' + nameOf(n.next) : ''}` : st.name);
          }
        } else setHint('');
      }
    } else if (!walker || !walker.active) setHint('');
    last = cam.position;
    return onBoard;
  }

  return {
    update,
    get riding() {
      return !!ride;
    },
    abort() {
      ride = null;
      setHint('');
    },
    setNight(k) {
      // (đèn tự phát sáng dùng chung setGlow)
      void k;
    },
    pose() {
      return null;
    },
    /** dữ liệu cho trainSound.js */
    audio(cam) {
      const p = cam.position;
      const c = pax.cars[1].pos,
        f = frt.cars[0].pos;
      return {
        x: c.x,
        y: c.y + 1,
        z: c.z,
        d: Math.hypot(p.x - c.x, p.z - c.z, p.y - c.y),
        speed: Math.abs(S.v),
        on: ride ? 1 : 0,
        seat: ride && ride.seat ? 1 : 0,
        horn: horn + hornAuto,
        bell,
        bellPos,
        braking: S.v != 0 && S.left < 30 ? 1 : 0,
        doors: S.doors,
        fx: f.x,
        fy: f.y + 1,
        fz: f.z,
        fd: Math.hypot(p.x - f.x, p.z - f.z, p.y - f.y),
        fspeed: Math.abs(F.v),
      };
    },
    /** (kiểm thử) trạng thái + dịch đồng hồ */
    state: () => ({ T, pax: { ...S, leg: undefined }, frt: { ...F }, ride: ride && { ...ride, seat: !!ride.seat } }),
    warp(dtT) {
      T += dtT;
    },
    get cars() {
      return pax.cars;
    },
    get last() {
      return last;
    },
    PLAT,
  };
}
