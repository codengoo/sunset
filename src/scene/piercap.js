/* Trụ cầu cạn kiểu thật (dùng chung cho cầu cạn ray, cầu cạn ô tô, cầu Mây, cầu Tây):
 *  - xà mũ (pier cap) bè rộng = bề rộng dầm + 0.3 m mỗi bên;
 *      'T'   : một thân cột lớn + xà mũ chìa (đáy xà vát từ mép cột ra đầu xà, đầu xà mỏng hơn),
 *      'twin': hai cột + xà ngang (vát hai góc dưới) khi dầm rộng;
 *  - gối cầu (bệ kê bê tông + gối cao su bản thép) giữa xà mũ và đáy dầm, dưới mỗi sườn dầm;
 *  - thân cột tiết diện chữ nhật bo góc (hoặc ô van khi bo = nửa cạnh), trụ cao: thân to hơn + loe nhẹ xuống chân.
 * Toạ độ cục bộ như boxG (railgeo.js): x dọc tuyến (cos yaw, −sin yaw), z ngang tuyến (sin yaw, cos yaw).
 * Trả về { conc: [BufferGeometry], pad: [BufferGeometry], segs: [va chạm walker {ax, az, bx, bz, r, bot, top}] } (toạ độ thế giới,
 * UV theo mét / tile): mỗi thân cột một đoạn theo bề ngang, xà mũ một đoạn suốt bề rộng. */
import * as THREE from 'three';

/** chiều cao gối (bệ kê 0.13 + gối cao su 0.12) */
export const BEARING_H = 0.25;

const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _v = new THREE.Vector3(),
  _one = new THREE.Vector3(1, 1, 1);

/** khối lồi từ hai vòng điểm cùng số đỉnh (đáy, đỉnh) [x, y, z]; pháp tuyến phẳng hướng ra ngoài; UV chiếu hộp / tile */
function solid(A, B, tile) {
  const n = A.length,
    tris = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tris.push([A[i], A[j], B[j]], [A[i], B[j], B[i]]);
  }
  for (let i = 1; i < n - 1; i++) tris.push([A[0], A[i], A[i + 1]], [B[0], B[i], B[i + 1]]);
  const c = [0, 0, 0];
  for (const p of A.concat(B)) for (let k = 0; k < 3; k++) c[k] += p[k] / (2 * n);
  const pos = [],
    nor = [],
    uv = [];
  for (let [a, b, d] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const L = Math.hypot(...N);
    if (L < 1e-9) continue;
    N = N.map((q) => q / L);
    const m = [(a[0] + b[0] + d[0]) / 3 - c[0], (a[1] + b[1] + d[1]) / 3 - c[1], (a[2] + b[2] + d[2]) / 3 - c[2]];
    if (N[0] * m[0] + N[1] * m[1] + N[2] * m[2] < 0) ([b, d] = [d, b]), (N = N.map((q) => -q));
    const ax = Math.abs(N[0]),
      ay = Math.abs(N[1]),
      az = Math.abs(N[2]);
    for (const p of [a, b, d]) {
      pos.push(...p);
      nor.push(...N);
      if (ay >= ax && ay >= az) uv.push(p[0] / tile, p[2] / tile);
      else if (ax >= az) uv.push(p[2] / tile, p[1] / tile);
      else uv.push(p[0] / tile, p[1] / tile);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
/** lăng trụ: mặt cắt lồi [z, y] kéo dọc x từ −L/2..L/2 */
const prismX = (P, L, tile) =>
  solid(
    P.map(([z, y]) => [-L / 2, y, z]),
    P.map(([z, y]) => [L / 2, y, z]),
    tile,
  );
/** tiết diện chữ nhật bo góc (dọc lx × ngang lz, bán kính r), tâm (0, oz) */
function rrect(lx, lz, r, oz = 0, seg = 4) {
  r = Math.min(r, lx / 2, lz / 2);
  const out = [];
  const C = [
    [lx / 2 - r, lz / 2 - r, 0],
    [-lx / 2 + r, lz / 2 - r, Math.PI / 2],
    [-lx / 2 + r, -lz / 2 + r, Math.PI],
    [lx / 2 - r, -lz / 2 + r, (3 * Math.PI) / 2],
  ];
  for (const [cx, cz, a0] of C)
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((Math.PI / 2) * i) / seg;
      out.push([cx + Math.cos(a) * r, cz + oz + Math.sin(a) * r]);
    }
  // bỏ đỉnh trùng (r = 0 hoặc r = nửa cạnh)
  return out.filter((p, i) => {
    const q = out[(i + 1) % out.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4;
  });
}
/** cột: tiết diện P [x, z] ở đỉnh, đáy phóng k lần (loe), từ y0 tới y1 */
const column = (P, y0, y1, k, tile) =>
  solid(
    P.map(([x, z]) => [x * k, y0, z * k]),
    P.map(([x, z]) => [x, y1, z]),
    tile,
  );
/** hộp tâm (x, y, z), cạnh lx × ly × lz (trục cục bộ) */
const box = (x, y, z, lx, ly, lz, tile) =>
  prismX(
    [
      [z - lz / 2, y - ly / 2],
      [z + lz / 2, y - ly / 2],
      [z + lz / 2, y + ly / 2],
      [z - lz / 2, y + ly / 2],
    ],
    lx,
    tile,
  ).translate(x, 0, 0);

/**
 * @param o.x,o.z,o.yaw  tâm trụ, hướng tuyến (như boxG)
 * @param o.ySoffit      cao độ đáy dầm tại trụ (đỉnh gối)
 * @param o.g            cao độ chân thân cột (đỉnh bệ / trong đất)
 * @param o.deckW        bề rộng dầm (ngang, đầy đủ cả cánh hẫng); xà mũ = deckW + 0.6
 * @param o.oz           lệch tâm dầm theo z cục bộ
 * @param o.along        bề dày xà mũ dọc tuyến
 * @param o.bearings     vị trí gối theo z cục bộ (dưới các sườn dầm), tương đối tâm dầm
 * @param o.type         'T' | 'twin'
 * @param o.col          [dọc, ngang] tiết diện thân cột (twin: mỗi cột)
 * @param o.colR         bán kính bo góc thân
 * @param o.twin         khoảng lệch hai cột (twin) theo z, tương đối tâm dầm (hoặc mảng [z0, z1])
 * @param o.depth        chiều cao xà tại thân cột; đầu xà (T) = max(0.8, depth/2)
 */
export function pierParts(o) {
  const { x, z, yaw, ySoffit, g, deckW, oz = 0, along = 2.6, bearings = [], type = 'T', colR = 0.3, depth = 1.8, tile = 3.5 } = o;
  let [cL, cW] = o.col || [2.0, 3.0];
  const conc = [],
    pad = [],
    segs = [];
  // đoạn va chạm theo trục z cục bộ (z0..z1) tại x cục bộ 0, bán kính r
  const sz = Math.sin(yaw),
    cz = Math.cos(yaw),
    seg = (z0, z1, r, bot, top) => segs.push({ ax: x + sz * z0, az: z + cz * z0, bx: x + sz * z1, bz: z + cz * z1, r, bot, top });
  const W = deckW + 0.6,
    yc = ySoffit - BEARING_H,
    H = yc - depth - g;
  // trụ cao: thân to hơn (cân đối) + loe nhẹ về chân
  const big = H > 22 ? Math.min(1.3, 1 + (H - 22) * 0.012) : 1,
    flare = H > 12 ? 1 + Math.min(0.12, H * 0.0025) : 1;
  cL *= big;
  cW *= big;
  /* xà mũ */
  if (type == 'T') {
    const he = Math.max(0.8, depth / 2),
      c = Math.min(W / 2 - 0.3, cW / 2 + 0.25);
    conc.push(
      prismX(
        [
          [oz - W / 2, yc],
          [oz - W / 2, yc - he],
          [oz - c, yc - depth],
          [oz + c, yc - depth],
          [oz + W / 2, yc - he],
          [oz + W / 2, yc],
        ],
        along,
        tile,
      ),
    );
    seg(oz - W / 2 + along / 2, oz + W / 2 - along / 2, along / 2, yc - depth, yc + BEARING_H);
  } else {
    const ch = Math.min(0.5, depth * 0.3);
    conc.push(
      prismX(
        [
          [oz - W / 2, yc],
          [oz - W / 2, yc - depth + ch],
          [oz - W / 2 + ch, yc - depth],
          [oz + W / 2 - ch, yc - depth],
          [oz + W / 2, yc - depth + ch],
          [oz + W / 2, yc],
        ],
        along,
        tile,
      ),
    );
    seg(oz - W / 2 + along / 2, oz + W / 2 - along / 2, along / 2, yc - depth, yc + BEARING_H);
  }
  /* thân cột */
  const top = yc - depth + 0.05;
  if (top - g > 0.2) {
    const zs = type == 'twin' ? (Array.isArray(o.twin) ? o.twin : [-o.twin, o.twin]).map((q) => oz + q) : [oz];
    for (const zc of zs) {
      conc.push(column(rrect(cL, cW, colR, zc), g, top, flare, tile));
      const r = (Math.min(cL, cW) / 2) * flare,
        h = Math.max(0, (Math.max(cL, cW) - Math.min(cL, cW)) / 2) * flare;
      seg(zc - (cW >= cL ? h : 0), zc + (cW >= cL ? h : 0), cW >= cL ? r : (cL / 2) * flare, g, top);
    }
  }
  /* gối cầu: bệ kê bê tông + gối cao su (hai hàng dọc khi xà đủ dày) */
  const xs = along >= 2.4 ? [-along / 2 + 0.6, along / 2 - 0.6] : [0];
  for (const bz of bearings)
    for (const bx of xs) {
      conc.push(box(bx, yc + 0.065, oz + bz, 0.8, 0.13, 0.8, tile));
      pad.push(box(bx, yc + 0.13 + 0.06, oz + bz, 0.6, 0.12, 0.6, 0.5));
    }
  _e.set(0, yaw, 0, 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_v.set(x, 0, z), _q, _one);
  for (const q of conc) q.applyMatrix4(_m);
  for (const q of pad) q.applyMatrix4(_m);
  return { conc, pad, segs };
}
