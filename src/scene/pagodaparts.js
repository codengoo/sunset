/* Chùa Vân Sơn (Đảo núi lớn): các bộ phận dựng bằng code, dùng chung cho pagoda.js
 *  - mái cong kiểu Việt (mái chảy + đầu đao uốn cong lên ở 4 góc), lợp ngói: một mặt cong liên tục theo hàm độ cao
 *    (bốn mặt mái dựng riêng nhưng khít nhau ở đường bờ dải), mặt dưới lót ván, diềm mái, bờ nóc, bờ dải, đầu đao, kìm nóc
 *  - chuông đồng (tiện tròn, đai, núm gõ, quai bồ lao), chày gỗ treo
 *  - lư hương (đỉnh đồng ba chân), đèn lồng lụa đỏ, tượng Phật ngồi toà sen, hoành phi / câu đối (chữ Hán thếp vàng vẽ canvas)
 *  - chân tường ẩm tối, loang rêu (shader theo độ cao thế giới)
 *  - thẻ lá cây đại (hoa sứ trắng nhị vàng) + lá bồ đề (hình tim, đuôi nhọn) vẽ canvas */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { tex } from './util.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const nonIdx = (arr) => arr.map((g) => (g.index ? g.toNonIndexed() : g));

/* ---------------- mái cong ---------------- */
/** Mái chảy bốn mặt (hip) cong kiểu Việt. Toạ độ cục bộ: x theo chiều dài nhà (±hw tới mép mái), z theo chiều sâu (±hd),
 * y = 0 ở mép mái giữa cạnh dài. rise: cao bờ nóc so với mép mái; lift: độ vểnh đầu đao; t0..t1: phần mái (t = 0 mép, 1 nóc)
 * Trả { top, under, fascia, ridge: [x0, x1, y], hips: [[Vector3...] x4], corners: [{p, out}] , yAt(x, z) } */
export function roofGeo({ hw, hd, rise, lift = 0.6, lr = 3.2, t0 = 0, t1 = 1, thick = 0.16, tile = 1.1, plank = 1.6, nu = 26, nt = 12 }) {
  const Y = (t, dc) => rise * (0.4 * t + 0.6 * t * t) + lift * Math.pow(1 - t, 2.2) * Math.pow(1 - ss(0, lr, dc), 2);
  const top = [],
    under = [],
    fascia = [];
  // mặt +z (dài) và +x (đầu hồi tam giác); quay 180° cho mặt đối diện
  const face = (long) => {
    const nU = long ? nu : Math.max(6, Math.round(nu * (hd / hw))),
      P = [],
      PU = [],
      UV = [],
      UVU = [];
    for (let j = 0; j <= nt; j++) {
      const t = t0 + ((t1 - t0) * j) / nt;
      const half = long ? hw - hd * t : hd * (1 - t);
      for (let i = 0; i <= nU; i++) {
        const u = (i / nU) * 2 - 1,
          a = u * half,
          dc = (1 - Math.abs(u)) * half,
          y = Y(t, dc);
        const x = long ? a : hw - hd * t,
          z = long ? hd * (1 - t) : -a;
        P.push(x, y, z);
        PU.push(x, y - thick, z);
        const sl = (hd * t * 1.18) / tile;
        UV.push((long ? x : z) / tile, sl);
        UVU.push((long ? x : z) / plank, (hd * t * 1.18) / plank);
      }
    }
    const idx = [],
      idxU = [],
      W = nU + 1;
    for (let j = 0; j < nt; j++)
      for (let i = 0; i < nU; i++) {
        const a = j * W + i,
          b = a + 1,
          c = a + W,
          d = c + 1;
        idx.push(a, b, c, b, d, c);
        idxU.push(a, c, b, b, c, d);
      }
    const mk = (pos, uv, ix) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(ix);
      g.computeVertexNormals();
      return g;
    };
    const gt = mk(P, UV, idx),
      gu = mk(PU, UVU, idxU);
    // diềm mép mái (dải đứng nối mặt trên và mặt dưới)
    const F = [],
      FU = [];
    for (let i = 0; i <= nU; i++) {
      F.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], PU[i * 3], PU[i * 3 + 1], PU[i * 3 + 2]);
      const s = (long ? P[i * 3] : P[i * 3 + 2]) / plank;
      FU.push(s, 0, s, thick / plank);
    }
    const fi = [];
    for (let i = 0; i < nU; i++) {
      const a = i * 2;
      fi.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const gf = mk(F, FU, fi);
    // nóc cắt cụt (mái tầng dưới): bịt mép trên bằng dải đứng
    let gtop = null;
    if (t1 < 0.999) {
      const o = nt * W,
        T = [],
        TU = [],
        ti = [];
      for (let i = 0; i <= nU; i++) {
        const k = (o + i) * 3;
        T.push(P[k], P[k + 1], P[k + 2], PU[k], PU[k + 1] - 0.02, PU[k + 2]);
        const s = (long ? P[k] : P[k + 2]) / plank;
        TU.push(s, 0, s, thick / plank);
      }
      for (let i = 0; i < nU; i++) {
        const a = i * 2;
        ti.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
      }
      gtop = mk(T, TU, ti);
    }
    return [gt, gu, gf, gtop];
  };
  for (const long of [true, false])
    for (const r of [0, Math.PI]) {
      const [a, b, c, d] = face(long);
      top.push(a.rotateY(r));
      under.push(b.rotateY(r));
      fascia.push(c.rotateY(r));
      if (d) fascia.push(d.rotateY(r));
    }
  // đường bờ dải (4 góc), từ mép tới nóc
  const hips = [];
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 14; k++) {
        const t = t0 + ((t1 - t0) * k) / 14;
        pts.push(new THREE.Vector3(sx * (hw - hd * t), Y(t, 0), sz * hd * (1 - t)));
      }
      hips.push(pts);
    }
  const corners = hips.map((h) => ({ p: h[0].clone(), out: new THREE.Vector3(h[0].x, 0, h[0].z).normalize() }));
  return {
    top: mergeGeometries(nonIdx(top)),
    under: mergeGeometries(nonIdx(under)),
    fascia: mergeGeometries(nonIdx(fascia)),
    ridge: [-(hw - hd), hw - hd, Y(1, 99)],
    hips,
    corners,
    Y,
  };
}

/** Ống thon dọc đường cong (bờ dải, đầu đao, kìm nóc, rồng): bán kính r0 -> r1 */
export function taperTube(pts, r0, r1, radial = 8, seg = null) {
  const c = new THREE.CatmullRomCurve3(pts),
    n = seg || Math.max(6, pts.length * 3),
    g = new THREE.TubeGeometry(c, n, 1, radial, false),
    p = g.attributes.position,
    v = new THREE.Vector3();
  // co bán kính theo chiều dài (TubeGeometry bán kính 1: dời từng vòng về tâm)
  const fr = c.computeFrenetFrames(n, false);
  for (let i = 0; i <= n; i++) {
    const ctr = c.getPointAt(i / n),
      r = r0 + (r1 - r0) * (i / n);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(ctr).multiplyScalar(r).add(ctr);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  void fr;
  g.computeVertexNormals();
  return g;
}

/** Bộ trang trí mái: bờ nóc + kìm nóc 2 đầu, bờ dải 4 góc, đầu đao uốn cong, (tuỳ chọn) lưỡng long chầu nguyệt */
export function roofTrim(R, { ridgeH = 0.34, ridgeW = 0.26, hipR = 0.11, dao = 1.1, dragons = false, ridge = true }) {
  const out = [];
  const [x0, x1, yr] = R.ridge;
  if (ridge) {
    if (x1 - x0 > 0.05) {
      const b = new THREE.BoxGeometry(x1 - x0 + 0.1, ridgeH, ridgeW).translate(0, yr + ridgeH / 2 - 0.04, 0);
      out.push(b);
      // gờ chỉ trên bờ nóc
      out.push(new THREE.BoxGeometry(x1 - x0 + 0.2, 0.06, ridgeW + 0.08).translate(0, yr + ridgeH, 0));
    }
    // kìm nóc: hai đầu bờ nóc cong vút lên, cuộn vào trong
    for (const s of [-1, 1]) {
      const bx = s > 0 ? x1 : x0,
        h = ridgeH * 2.6;
      const pts = [
        new THREE.Vector3(bx - s * 0.25, yr + ridgeH * 0.5, 0),
        new THREE.Vector3(bx + s * 0.15, yr + ridgeH * 0.8, 0),
        new THREE.Vector3(bx + s * 0.35, yr + h * 0.75, 0),
        new THREE.Vector3(bx + s * 0.2, yr + h, 0),
        new THREE.Vector3(bx - s * 0.02, yr + h * 0.9, 0),
      ];
      out.push(taperTube(pts, ridgeW * 0.55, 0.035, 8, 18));
    }
  }
  for (const h of R.hips) {
    const pts = h.map((p) => p.clone().add(new THREE.Vector3(0, hipR * 0.6, 0)));
    out.push(taperTube(pts, hipR, hipR * 0.85, 7, 20));
  }
  // đầu đao: từ góc mái vươn ra, cong vút lên rồi cuộn lại (hình đuôi rồng / lá lật)
  for (const c of R.corners) {
    const o = c.out,
      p = c.p.clone().add(new THREE.Vector3(0, hipR * 0.6, 0)),
      L = dao;
    const pts = [
      p.clone().addScaledVector(o, -0.5).add(new THREE.Vector3(0, 0.12, 0)),
      p.clone(),
      p.clone().addScaledVector(o, L * 0.4).add(new THREE.Vector3(0, L * 0.2, 0)),
      p.clone().addScaledVector(o, L * 0.6).add(new THREE.Vector3(0, L * 0.62, 0)),
      p.clone().addScaledVector(o, L * 0.5).add(new THREE.Vector3(0, L * 0.88, 0)),
      p.clone().addScaledVector(o, L * 0.36).add(new THREE.Vector3(0, L * 0.8, 0)),
    ];
    out.push(taperTube(pts, hipR * 1.25, 0.03, 8, 24));
    // vây nhỏ dọc lưng đao
    for (let k = 0; k < 3; k++) {
      const q = p.clone().addScaledVector(o, L * (0.2 + k * 0.12)).add(new THREE.Vector3(0, L * (0.12 + k * 0.17) + 0.08, 0));
      out.push(new THREE.ConeGeometry(0.05, 0.22, 5).rotateZ(-0.5).rotateY(-Math.atan2(o.z, o.x)).translate(q.x, q.y, q.z));
    }
  }
  if (dragons) {
    // lưỡng long chầu nguyệt: mặt nguyệt (đĩa + ngọn lửa) giữa bờ nóc, hai rồng uốn khúc hai bên hướng vào
    const y = yr + ridgeH;
    out.push(new THREE.CylinderGeometry(0.32, 0.32, 0.08, 20).rotateX(Math.PI / 2).translate(0, y + 0.5, 0));
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      out.push(new THREE.ConeGeometry(0.07, 0.26, 4).rotateZ(-a).translate(Math.sin(a) * 0.4, y + 0.5 + Math.cos(a) * 0.4, 0));
    }
    out.push(new THREE.CylinderGeometry(0.05, 0.08, 0.3, 6).translate(0, y + 0.12, 0));
    for (const s of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 16; k++) {
        const t = k / 16,
          x = s * (2.3 - t * 1.85);
        pts.push(new THREE.Vector3(x, y + 0.12 + Math.sin(t * Math.PI * 2.2) * 0.2 + t * 0.32, Math.sin(t * Math.PI * 3) * 0.05));
      }
      out.push(taperTube(pts, 0.06, 0.12, 7, 40));
      // đầu rồng + râu, đuôi vểnh
      const hp = pts[16];
      out.push(new THREE.SphereGeometry(0.15, 10, 8).scale(1.5, 1, 0.9).translate(hp.x + s * -0.05, hp.y + 0.05, 0));
      out.push(taperTube([hp.clone(), hp.clone().add(new THREE.Vector3(-s * 0.15, 0.25, 0)), hp.clone().add(new THREE.Vector3(s * 0.1, 0.42, 0))], 0.035, 0.012, 5, 10));
      out.push(taperTube([pts[0].clone(), pts[0].clone().add(new THREE.Vector3(s * 0.2, 0.25, 0)), pts[0].clone().add(new THREE.Vector3(s * 0.1, 0.5, 0))], 0.06, 0.015, 6, 10));
    }
  }
  return mergeGeometries(nonIdx(out).map((g) => boxUVp(g, 0.6)));
}

/** UV hình chiếu hộp (mét) cho hình bất kỳ */
export function boxUVp(g, s = 1) {
  g = g.index ? g.toNonIndexed() : g;
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) ((u = p.getX(i)), (v = p.getZ(i)));
    else if (ax >= az) ((u = p.getZ(i)), (v = p.getY(i)));
    else ((u = p.getX(i)), (v = p.getY(i)));
    uv[i * 2] = u / s;
    uv[i * 2 + 1] = v / s;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/* ---------------- chuông đồng ---------------- */
/** Chuông: miệng ở y = 0, cao ~H; trả geometry thân (tiện tròn, dày, có đai) + núm gõ + quai */
export function bellGeo(R = 0.42, H = 1.15) {
  const o = [
    [0.0, H],
    [R * 0.55, H - 0.01],
    [R * 0.82, H - 0.05],
    [R * 0.9, H - 0.12],
    [R * 0.92, H - 0.16],
    [R * 0.95, H - 0.17],
    [R * 0.95, H - 0.2],
    [R * 0.9, H - 0.22],
    [R * 0.9, H * 0.72],
    [R * 0.95, H * 0.72 - 0.01],
    [R * 0.95, H * 0.72 - 0.05],
    [R * 0.91, H * 0.72 - 0.06],
    [R * 0.92, H * 0.38],
    [R * 0.97, H * 0.38 - 0.01],
    [R * 0.97, H * 0.38 - 0.05],
    [R * 0.93, H * 0.38 - 0.06],
    [R * 0.96, 0.16],
    [R * 1.02, 0.12],
    [R * 1.06, 0.07],
    [R * 1.06, 0.0],
    [R * 0.96, 0.0],
    [R * 0.9, 0.08],
    [R * 0.86, H * 0.5],
    [R * 0.78, H - 0.1],
    [0.0, H - 0.06],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const body = new THREE.LatheGeometry(o, 40);
  const parts = [body];
  // núm gõ (hình hoa sen tròn) hai bên
  for (const s of [-1, 1]) {
    parts.push(new THREE.CylinderGeometry(0.085, 0.1, 0.05, 16).rotateZ(Math.PI / 2).translate(s * R * 0.96, H * 0.3, 0));
    parts.push(new THREE.SphereGeometry(0.045, 10, 8).translate(s * (R * 0.96 + 0.03), H * 0.3, 0));
  }
  // dải chia ô dọc (4 dải) giữa hai đai
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    parts.push(new THREE.BoxGeometry(0.05, H * 0.32, 0.03).translate(0, H * 0.55, R * 0.92).rotateY(a));
  }
  // quai bồ lao: hai thân rồng uốn vòng
  parts.push(new THREE.TorusGeometry(0.13, 0.045, 8, 20, Math.PI).translate(0, H + 0.0, 0));
  parts.push(new THREE.TorusGeometry(0.13, 0.045, 8, 20, Math.PI).rotateY(Math.PI / 2).translate(0, H + 0.0, 0));
  parts.push(new THREE.SphereGeometry(0.07, 10, 8).translate(0, H + 0.14, 0));
  return mergeGeometries(nonIdx(parts));
}

/* ---------------- lư hương (đỉnh đồng ba chân) ---------------- */
export function censerGeo() {
  const parts = [];
  const bowl = [
    [0.0, 0.0],
    [0.3, 0.0],
    [0.42, 0.06],
    [0.47, 0.2],
    [0.46, 0.34],
    [0.42, 0.4],
    [0.44, 0.42],
    [0.44, 0.46],
    [0.38, 0.46],
    [0.36, 0.42],
    [0.0, 0.4],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  parts.push(new THREE.LatheGeometry(bowl, 32).translate(0, 0.42, 0));
  // ba chân hình móng thú
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const pts = [new THREE.Vector3(0.3, 0.5, 0), new THREE.Vector3(0.38, 0.25, 0), new THREE.Vector3(0.36, 0.05, 0), new THREE.Vector3(0.42, 0.0, 0)];
    parts.push(taperTube(pts, 0.07, 0.06, 8, 10).rotateY(a));
  }
  // hai quai đứng trên miệng
  for (const s of [-1, 1]) {
    parts.push(new THREE.TorusGeometry(0.11, 0.028, 6, 14, Math.PI).translate(s * 0.36, 0.9, 0));
  }
  // lớp tro nhang trong lòng đỉnh
  parts.push(new THREE.CircleGeometry(0.4, 24).rotateX(-Math.PI / 2).translate(0, 0.82, 0));
  return mergeGeometries(nonIdx(parts));
}

/* ---------------- đèn lồng lụa đỏ ---------------- */
/** Một đèn lồng (tâm ở 0,0,0): thân lụa (gân dọc) + nắp / đáy gỗ thếp + tua; trả { silk, cap } */
export function lanternGeo(r = 0.2, h = 0.42) {
  const prof = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12,
      y = (t - 0.5) * h,
      rr = r * (0.42 + 0.58 * Math.sin(Math.PI * t));
    prof.push(new THREE.Vector2(rr, y));
  }
  const silk = new THREE.LatheGeometry(prof, 16);
  // gân: đẩy nhẹ các đỉnh theo cạnh lathe (16 gân)
  const p = silk.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)),
      k = 1 - 0.06 * Math.pow(Math.abs(Math.cos(a * 8)), 6);
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  silk.computeVertexNormals();
  const cap = [
    new THREE.CylinderGeometry(r * 0.46, r * 0.46, 0.05, 12).translate(0, h / 2 + 0.02, 0),
    new THREE.CylinderGeometry(r * 0.46, r * 0.46, 0.05, 12).translate(0, -h / 2 - 0.02, 0),
    new THREE.CylinderGeometry(0.012, 0.012, 0.12, 4).translate(0, h / 2 + 0.1, 0),
    new THREE.CylinderGeometry(0.03, 0.006, 0.22, 6).translate(0, -h / 2 - 0.16, 0),
  ];
  return { silk, cap: mergeGeometries(nonIdx(cap)) };
}

/* ---------------- tượng Phật ngồi toà sen ---------------- */
/** Tượng Phật Thích Ca ngồi kiết già, tay ấn thiền định, trên toà sen; gốc ở mặt bệ, nhìn về +x. Cao ~ 1.9 m (toà sen 0.45) */
export function buddhaGeo() {
  const P = [];
  const add = (g) => P.push(g);
  // toà sen: đế tròn + hai vòng cánh sen
  add(new THREE.CylinderGeometry(0.62, 0.7, 0.16, 28).translate(0, 0.08, 0));
  for (const [n, r, y, tilt, s] of [
    [16, 0.6, 0.2, 0.9, 0.2],
    [14, 0.52, 0.32, 0.55, 0.2],
  ])
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + (r < 0.55 ? 0.2 : 0);
      const g = new THREE.SphereGeometry(s, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.55, 1.0, 0.25);
      g.translate(0, -0.02, 0).rotateZ(-tilt * 0.5).translate(r, y, 0).rotateY(a);
      add(g);
    }
  add(new THREE.CylinderGeometry(0.5, 0.56, 0.12, 28).translate(0, 0.4, 0));
  const B = 0.46; // mặt ngồi
  // chân xếp bằng (kiết già) + vạt áo phủ gối
  add(new THREE.SphereGeometry(0.5, 24, 12).scale(0.62, 0.3, 1).translate(0.06, B + 0.11, 0));
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.13, 12, 8).scale(1.2, 0.8, 1).translate(0.22, B + 0.17, s * 0.36));
  // thân: tiện tròn, dẹt theo chiều trước sau
  const torso = new THREE.LatheGeometry(
    [
      [0.0, 0.0],
      [0.3, 0.0],
      [0.32, 0.12],
      [0.3, 0.3],
      [0.31, 0.45],
      [0.33, 0.56],
      [0.3, 0.64],
      [0.16, 0.7],
      [0.09, 0.74],
      [0.09, 0.8],
      [0.0, 0.8],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    24,
  );
  add(torso.scale(0.7, 1, 1).translate(-0.02, B + 0.12, 0));
  // vai + cánh tay (áo cà sa phủ), bàn tay đặt lòng (ấn thiền)
  for (const s of [-1, 1]) {
    const sh = new THREE.Vector3(-0.02, B + 0.72, s * 0.31);
    add(new THREE.SphereGeometry(0.1, 10, 8).translate(sh.x, sh.y, sh.z));
    add(taperTube([sh, new THREE.Vector3(0.02, B + 0.45, s * 0.36), new THREE.Vector3(0.12, B + 0.28, s * 0.3), new THREE.Vector3(0.24, B + 0.26, s * 0.12)], 0.1, 0.07, 10, 14));
  }
  add(new THREE.SphereGeometry(0.1, 12, 8).scale(1.1, 0.45, 1.5).translate(0.25, B + 0.26, 0));
  // cổ + đầu (tóc xoắn ốc, nhục kế), tai dài
  add(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 12).translate(-0.02, B + 0.95, 0));
  const head = new THREE.SphereGeometry(0.17, 20, 16).scale(1, 1.18, 0.95).translate(0, B + 1.14, 0);
  add(head);
  add(new THREE.SphereGeometry(0.075, 12, 8).translate(-0.02, B + 1.36, 0));
  for (let i = 0; i < 70; i++) {
    const u = (i * 0.618) % 1,
      v = i / 70;
    const th = u * Math.PI * 2,
      ph = 0.15 + v * 1.05,
      r = 0.172;
    const x = Math.sin(ph) * Math.cos(th) * r,
      z = Math.sin(ph) * Math.sin(th) * r * 0.95,
      y = Math.cos(ph) * r * 1.18;
    if (x > 0.1 && y < 0.1) continue; // chừa trán
    add(new THREE.SphereGeometry(0.022, 5, 4).translate(x, B + 1.14 + y, z));
  }
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.05, 8, 6).scale(0.4, 1.6, 0.7).translate(-0.02, B + 1.08, s * 0.165));
  // mũi + mi mắt (gờ nổi nhẹ)
  add(new THREE.ConeGeometry(0.024, 0.07, 6).rotateZ(-Math.PI / 2 + 0.2).translate(0.17, B + 1.12, 0));
  for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.03, 8, 5).scale(0.5, 0.3, 1.2).translate(0.155, B + 1.165, s * 0.06));
  // vầng hào quang sau đầu + quang bối sau thân (hình ngọn lửa)
  const halo = new THREE.RingGeometry(0.2, 0.34, 32).rotateY(Math.PI / 2).translate(-0.2, B + 1.16, 0);
  add(halo);
  const sh = new THREE.Shape();
  sh.moveTo(0, -0.9);
  sh.bezierCurveTo(0.75, -0.9, 0.8, 0.2, 0.55, 0.55);
  sh.bezierCurveTo(0.35, 0.85, 0.1, 1.0, 0, 1.25);
  sh.bezierCurveTo(-0.1, 1.0, -0.35, 0.85, -0.55, 0.55);
  sh.bezierCurveTo(-0.8, 0.2, -0.75, -0.9, 0, -0.9);
  const man = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false, curveSegments: 16 });
  add(man.rotateY(Math.PI / 2).translate(-0.34, B + 0.9, 0));
  return mergeGeometries(nonIdx(P));
}

/* ---------------- hoành phi / câu đối: chữ Hán thếp vàng trên nền sơn then ---------------- */
const CJK = '"KaiTi","STKaiti","Kaiti SC","BiauKai","DFKai-SB","SimSun","Songti SC","Noto Serif CJK SC","Microsoft YaHei",serif';
/** text: chuỗi chữ; vertical: câu đối dọc. Trả CanvasTexture (nền sơn then đỏ thẫm, viền thếp vàng hoa văn) */
export function plaqueTex(text, { vertical = false, sub = null, w = 1024, h = 256, bg = '#3a0d08' } = {}) {
  return tex(w, h, (c) => {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, bg);
    g.addColorStop(0.5, '#561510');
    g.addColorStop(1, bg);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // vân gỗ / sơn rạn mờ
    for (let i = 0; i < 260; i++) {
      c.strokeStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.06})`;
      c.lineWidth = 1 + Math.random() * 2;
      c.beginPath();
      const y = Math.random() * (vertical ? w : h);
      if (vertical) {
        c.moveTo(y, 0);
        c.lineTo(y + Math.random() * 6 - 3, h);
      } else {
        c.moveTo(0, y);
        c.lineTo(w, y + Math.random() * 6 - 3);
      }
      c.stroke();
    }
    // viền thếp vàng 2 lớp + hoa văn góc
    const gold = c.createLinearGradient(0, 0, w, h);
    gold.addColorStop(0, '#b8862f');
    gold.addColorStop(0.35, '#f2d27a');
    gold.addColorStop(0.6, '#c39235');
    gold.addColorStop(1, '#f0cf73');
    const m = Math.min(w, h) * 0.06;
    c.strokeStyle = gold;
    c.lineWidth = m * 0.55;
    c.strokeRect(m * 0.5, m * 0.5, w - m, h - m);
    c.lineWidth = m * 0.18;
    c.strokeRect(m * 1.25, m * 1.25, w - m * 2.5, h - m * 2.5);
    c.fillStyle = gold;
    for (const [x, y] of [
      [m * 1.25, m * 1.25],
      [w - m * 1.25, m * 1.25],
      [m * 1.25, h - m * 1.25],
      [w - m * 1.25, h - m * 1.25],
    ]) {
      c.beginPath();
      c.arc(x, y, m * 0.45, 0, Math.PI * 2);
      c.fill();
    }
    // chữ: đổ bóng tối + vàng chuyển sắc
    const chars = [...text],
      n = chars.length;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const step = vertical ? (h - m * 4) / n : (w - m * 4) / n,
      fs = Math.min(step * 0.86, (vertical ? w : h) * (sub ? 0.56 : 0.7));
    c.font = `700 ${fs}px ${CJK}`;
    chars.forEach((ch, i) => {
      const x = vertical ? w / 2 : m * 2 + step * (i + 0.5),
        y = vertical ? m * 2 + step * (i + 0.5) : sub ? h * 0.42 : h / 2;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillText(ch, x + fs * 0.03, y + fs * 0.04);
      c.fillStyle = gold;
      c.fillText(ch, x, y);
    });
    if (sub) {
      c.font = `700 ${h * 0.15}px "Be Vietnam Pro","Segoe UI",Arial,sans-serif`;
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillText(sub, w / 2 + 2, h * 0.8 + 2);
      c.fillStyle = gold;
      c.fillText(sub, w / 2, h * 0.8);
    }
  });
}

/* ---------------- chân tường ẩm tối, loang rêu ---------------- */
/** Tối + ngả xanh rêu phần thấp (theo độ cao thế giới y0..y0+h), mép loang theo nhiễu. Nối chuỗi onBeforeCompile */
export function grime(mat, y0, h = 0.7, k = 0.55) {
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  const f = (v) => (+v).toFixed(3);
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGw=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGw;').replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{float n=sin(vGw.x*2.7+sin(vGw.z*1.9))*.5+sin(vGw.z*4.3+vGw.x*1.3)*.3+sin((vGw.x+vGw.z)*9.1)*.12;
float g=1.-smoothstep(${f(y0)},${f(y0 + h)},vGw.y+n*${f(h * 0.35)});
float m=g*smoothstep(.0,.6,n+.4);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.5,.52,.44),g*${f(k)});
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.06,.08,.035)+diffuseColor.rgb*vec3(.3,.42,.22),m*${f(k * 0.6)});}`,
    );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'gr' + f(y0) + f(h) + f(k);
  mat.needsUpdate = true;
  return mat;
}

/* ---------------- thẻ lá ---------------- */
/** Cây đại (hoa sứ): cụm lá dài thuôn xoè tròn ở đầu cành + chùm hoa trắng 5 cánh xoắn, lòng vàng */
export function frangipaniTex() {
  return tex(256, 256, (c) => {
    const cx = 128,
      cy = 236;
    // cuống
    c.strokeStyle = '#5d6a3a';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(cx, 256);
    c.lineTo(cx, 150);
    c.stroke();
    // lá dài thuôn, gân giữa sáng
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.33 + (Math.random() - 0.5) * 0.12,
        L = 105 + Math.random() * 25;
      c.save();
      c.translate(cx, cy - 70);
      c.rotate(a + Math.PI / 2);
      const grd = c.createLinearGradient(0, 0, 0, -L);
      grd.addColorStop(0, `hsl(${92 + Math.random() * 10},45%,22%)`);
      grd.addColorStop(1, `hsl(${96 + Math.random() * 12},50%,${30 + Math.random() * 8}%)`);
      c.fillStyle = grd;
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(-L * 0.2, -L * 0.25, -L * 0.17, -L * 0.85, 0, -L);
      c.bezierCurveTo(L * 0.17, -L * 0.85, L * 0.2, -L * 0.25, 0, 0);
      c.fill();
      c.strokeStyle = 'rgba(230,240,190,.45)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -L * 0.95);
      c.stroke();
      c.strokeStyle = 'rgba(230,240,190,.18)';
      c.lineWidth = 1;
      for (let k = 1; k < 9; k++) {
        const y = -L * (k / 10);
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(-L * 0.14, y - L * 0.06);
        c.moveTo(0, y);
        c.lineTo(L * 0.14, y - L * 0.06);
        c.stroke();
      }
      c.restore();
    }
    // chùm hoa
    const fl = (x, y, R, rot) => {
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      for (let k = 0; k < 5; k++) {
        c.save();
        c.rotate((k / 5) * Math.PI * 2);
        const grd = c.createRadialGradient(0, 0, 0, R * 0.2, -R * 0.6, R);
        grd.addColorStop(0, '#f4c43a');
        grd.addColorStop(0.28, '#fbe7a4');
        grd.addColorStop(0.5, '#fffaf0');
        grd.addColorStop(1, '#ffffff');
        c.fillStyle = grd;
        c.beginPath();
        c.moveTo(0, 0);
        c.bezierCurveTo(R * 0.55, -R * 0.15, R * 0.75, -R * 0.85, R * 0.2, -R);
        c.bezierCurveTo(-R * 0.2, -R * 0.95, -R * 0.15, -R * 0.4, 0, 0);
        c.fill();
        c.strokeStyle = 'rgba(180,170,140,.35)';
        c.lineWidth = 0.8;
        c.stroke();
        c.restore();
      }
      c.fillStyle = '#e8a920';
      c.beginPath();
      c.arc(0, 0, R * 0.12, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    const fc = [
      [128, 112, 24],
      [100, 124, 21],
      [156, 122, 22],
      [116, 92, 20],
      [143, 94, 19],
      [130, 136, 18],
      [88, 102, 16],
      [170, 104, 16],
    ];
    for (const [x, y, R] of fc) fl(x, y, R, Math.random() * 6.28);
  });
}
/** Bồ đề: cành nhỏ, lá hình tim đuôi nhọn dài, xanh bóng, gân trắng mảnh */
export function bodhiTex() {
  return tex(128, 256, (c) => {
    c.lineCap = 'round';
    c.strokeStyle = '#5a4a30';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(64, 256);
    c.quadraticCurveTo(58, 140, 64, 20);
    c.stroke();
    const N = 11;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1),
        y = 236 - t * 210,
        side = i % 2 ? 1 : -1,
        L = 38 * (0.65 + 0.45 * Math.sin(Math.PI * (0.2 + t * 0.7)));
      c.save();
      c.translate(64 + side * 3, y);
      c.rotate(side * (1.1 - t * 0.5) + (Math.random() - 0.5) * 0.3);
      // cuống dài mảnh
      c.strokeStyle = '#6a7a3a';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -L * 0.35);
      c.stroke();
      c.translate(0, -L * 0.35);
      c.fillStyle = `hsl(${92 + Math.random() * 18},${45 + Math.random() * 15}%,${20 + Math.random() * 14}%)`;
      c.beginPath();
      // tim: hai thuỳ tròn ở gốc, đuôi nhọn dài
      c.moveTo(0, 0);
      c.bezierCurveTo(-L * 0.5, L * 0.12, -L * 0.6, -L * 0.45, -L * 0.18, -L * 0.75);
      c.quadraticCurveTo(-L * 0.04, -L * 0.9, 0, -L * 1.25);
      c.quadraticCurveTo(L * 0.04, -L * 0.9, L * 0.18, -L * 0.75);
      c.bezierCurveTo(L * 0.6, -L * 0.45, L * 0.5, L * 0.12, 0, 0);
      c.fill();
      c.strokeStyle = 'rgba(240,245,200,.35)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(0, -L * 1.1);
      for (let k = 1; k < 5; k++) {
        c.moveTo(0, -L * 0.18 * k);
        c.lineTo(-L * 0.3, -L * 0.18 * k - L * 0.12);
        c.moveTo(0, -L * 0.18 * k);
        c.lineTo(L * 0.3, -L * 0.18 * k - L * 0.12);
      }
      c.stroke();
      c.restore();
    }
  });
}
/** Hạt khói mềm (tròn mờ) */
export function smokeTex() {
  return tex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });
}
