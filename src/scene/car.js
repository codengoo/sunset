/* Ô tô điện SUV phong cách VinFast VF 8 (dựng bằng code, không có model CC-BY/CC0 tải được) — lái được.
 * Thân: mặt cong lofted (siêu elip) sơn đỏ kim loại phủ bóng; nhà kính kính tối, trụ A/B/C/D + mui đen bóng (mui nổi),
 * nẹp crôm; đầu xe: dải LED chữ V chạy từ hai góc vào logo V giữa, đèn pha đặt thấp ở cản, lưới tản nhiệt dưới;
 * đuôi xe: dải đèn hậu đỏ liền ngang, chữ VINFAST; ốp hốc bánh + ốp sườn nhựa đen; gương, tay nắm cửa ẩn, đường cửa.
 * Nội thất: taplo bọc da (Leather 037), ghế da nâu (Brown Leather), trần nỉ (Fabric 048), vô lăng quay theo lái,
 * màn hình giữa 15.6" + HUD hiện tốc độ. Bánh xe: lốp cao su (Rubber 004), lazăng hợp kim 5 chấu kép, đĩa phanh, kẹp phanh.
 * Lái: W/S ga · phanh/lùi, A/D lái, Space phanh tay, C đổi camera (sau xe / cabin / nắp capo), E lên / xuống xe.
 * Vật lý động học (mô hình xe đạp): bám mặt đất / mặt cầu (walker.groundAt), nghiêng theo dốc, giảm xóc, không xuống nước,
 * không vào hầm / tháp / nhà; va chạm thân cây, lan can, tường bằng 3 hình tròn dọc thân xe (trượt dọc vật cản). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbr } from './props.js';
import { BIG } from './bigbridge.js';
import { SEA as SEA_LV } from './sealevel.js';

const V3 = THREE.Vector3;
const L2 = 2.375, // nửa dài
  W2 = 0.967, // nửa rộng
  AX = 1.475, // nửa chiều dài cơ sở
  WB = AX * 2,
  TR = 0.83, // nửa vệt bánh
  RW = 0.368, // bán kính bánh (lốp 255/45 R20)
  AR = 0.44, // bán kính hốc bánh
  M_B = 7, // số mũ siêu elip mặt cắt thân
  M_G = 4; // ... góc mui
const pw = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
const clamp = THREE.MathUtils.clamp;

/** Nội suy bậc ba đơn điệu (Fritsch–Carlson) qua các điểm [x, y] tăng dần theo x */
function mono(pts) {
  const n = pts.length,
    xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]),
    d = [],
    m = [];
  for (let i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] == 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i],
      b = m[i + 1] / d[i],
      s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i],
      t = (x - xs[i]) / h,
      t2 = t * t,
      t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/* ---------------- hình dáng thân (toạ độ xe: +x tiến, +y lên, +z bên phải, mặt đất y = 0) ---------------- */
/** nửa rộng theo mặt bằng: mũi tròn hơn, đuôi vuông hơn */
const hw = (x) => {
  const n = x > 0 ? 10 : 8,
    u = Math.min(1, Math.abs(x) / L2);
  return W2 * Math.pow(Math.max(0, 1 - Math.pow(u, n)), 1 / n);
};
/** mép dưới thân: ngưỡng cửa 0.27; cản trước / sau vểnh lên; hốc bánh */
function yBot(x) {
  let y = 0.27;
  if (x > 1.92) y = 0.27 + ((x - 1.92) / (L2 - 1.92)) * 0.1;
  if (x < -1.92) y = 0.27 + ((-1.92 - x) / (L2 - 1.92)) * 0.18;
  for (const ax of [AX, -AX]) {
    const dx = x - ax;
    if (Math.abs(dx) < AR) y = Math.max(y, RW + Math.sqrt(AR * AR - dx * dx));
  }
  return y;
}
/** mép trên thân: nắp capo dốc xuống mũi, đường vai (beltline) dâng nhẹ về sau */
const yTop = mono([
  [-L2, 1.03],
  [-2.3, 1.11],
  [-2.1, 1.145],
  [-1.0, 1.13],
  [0.0, 1.11],
  [0.95, 1.09],
  [1.6, 1.045],
  [2.05, 1.0],
  [2.25, 0.955],
  [L2, 0.86],
]);
/** đường mui (đỉnh nhà kính): kính lái nghiêng ~30°, mui phẳng, kính hậu dựng đứng */
const roofY = mono([
  [-2.345, 1.02],
  [-2.29, 1.24],
  [-2.17, 1.44],
  [-2.0, 1.54],
  [-1.6, 1.61],
  [-1.0, 1.65],
  [-0.2, 1.662],
  [0.1, 1.64],
  [0.4, 1.55],
  [0.75, 1.38],
  [1.08, 1.14],
  [1.16, 1.0],
]);
function sec(x) {
  const yb = yBot(x),
    yt = yTop(x);
  return { yb, yt, yc: (yb + yt) / 2, hh: Math.max(1e-3, (yt - yb) / 2), w: hw(x) };
}
/** điểm trên thân: th = góc quanh mặt cắt (0 = phải, π/2 = trên, π = trái) */
function bodyP(x, th, o) {
  const s = sec(x);
  return o.set(x, s.yc + s.hh * pw(Math.sin(th), 2 / M_B), s.w * pw(Math.cos(th), 2 / M_B));
}
/** nửa rộng thân tại độ cao y của mặt cắt x (0 nếu ngoài) */
function latAt(x, y) {
  const s = sec(x),
    v = Math.abs((y - s.yc) / s.hh);
  return v >= 1 ? 0 : s.w * Math.pow(1 - Math.pow(v, M_B), 1 / M_B);
}
/** độ cao mặt trên thân tại (x, z) */
function topAt(x, z) {
  const s = sec(x),
    r = Math.min(1, Math.abs(z) / s.w);
  return s.yc + s.hh * Math.pow(Math.max(0, 1 - Math.pow(r, M_B)), 1 / M_B);
}
const gA = (x) => Math.max(0.02, (hw(x) * 0.93 - 0.05) * (1 - 0.07 * THREE.MathUtils.smoothstep(-x, 1.2, 2.3)));
const gBase = (x) => topAt(x, gA(x)) - 0.004;
/** điểm trên nhà kính: p = -1 (trái, mép dưới) .. 0 (đỉnh) .. 1 (phải, mép dưới) */
const HC = 0.8, // phần hông (theo chiều cao nhà kính), phần còn lại là góc bo + mui
  TB = 0.14; // độ nghiêng vào của hông kính
function glassP(x, p, o) {
  const A = gA(x),
    y0 = gBase(x),
    B = Math.max(0, roofY(x) - y0),
    q = Math.abs(p),
    sd = Math.sign(p);
  if (q >= 0.5) {
    const h = (1 - q) / 0.5;
    return o.set(x, y0 + HC * B * h, sd * A * (1 - TB * h));
  }
  const t = (q / 0.5) * (Math.PI / 2);
  return o.set(x, y0 + HC * B + (1 - HC) * B * Math.pow(Math.cos(t), 2 / M_G), sd * A * (1 - TB) * Math.pow(Math.sin(t), 2 / M_G));
}
/** mặt trước: x của bề mặt đầu xe tại độ cao y, ngang z */
function noseX(y, z) {
  let a = 1.3,
    b = L2;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (latAt(m, y) >= Math.abs(z)) a = m;
    else b = m;
  }
  return a;
}
function tailX(y, z) {
  let a = -1.3,
    b = -L2;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (latAt(m, y) >= Math.abs(z)) a = m;
    else b = m;
  }
  return a;
}

/** Lưới bề mặt tham số P(u, v) -> điểm; off: đẩy ra theo pháp tuyến; ctr(p): điểm "trong" để định hướng pháp tuyến ra ngoài */
function grid(P, u0, u1, nu, v0, v1, nv, { off = 0, ctr, wrap = false, uvK = [1, 1] } = {}) {
  const NV = wrap ? nv : nv + 1,
    pos = new Float32Array((nu + 1) * NV * 3),
    uv = new Float32Array((nu + 1) * NV * 2),
    idx = [];
  const p = new V3(),
    a = new V3(),
    b = new V3(),
    n = new V3(),
    c = new V3(),
    e = 1e-3;
  for (let i = 0; i <= nu; i++) {
    const u = u0 + ((u1 - u0) * i) / nu;
    for (let j = 0; j < NV; j++) {
      const v = v0 + ((v1 - v0) * j) / nv;
      P(u, v, p);
      if (off) {
        P(u + e, v, a);
        P(u - e, v, b);
        a.sub(b);
        P(u, v + e, b);
        P(u, v - e, n);
        b.sub(n);
        n.crossVectors(a, b);
        ctr(p, c);
        c.subVectors(p, c);
        if (n.lengthSq() < 1e-14) n.copy(c);
        n.normalize();
        if (n.dot(c) < 0) n.negate();
        p.addScaledVector(n, off);
      }
      const k = i * NV + j;
      pos.set([p.x, p.y, p.z], k * 3);
      uv.set([u * uvK[0], v * uvK[1]], k * 2);
    }
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const A = i * NV + j,
        B = i * NV + ((j + 1) % NV),
        C = (i + 1) * NV + j,
        D = (i + 1) * NV + ((j + 1) % NV);
      idx.push(A, C, B, B, C, D);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // định hướng mặt ra ngoài
  const N = g.attributes.normal;
  let s = 0;
  for (let k = 0; k < N.count; k += 7) {
    p.fromBufferAttribute(g.attributes.position, k);
    ctr(p, c);
    s += n.fromBufferAttribute(N, k).dot(c.subVectors(p, c));
  }
  if (s < 0) {
    const I = g.index.array;
    for (let k = 0; k < I.length; k += 3) [I[k + 1], I[k + 2]] = [I[k + 2], I[k + 1]];
    g.computeVertexNormals();
  }
  return g;
}
const bodyCtr = (p, o) => o.set(p.x * 0.5, 0.7, 0);
const glassCtr = (p, o) => o.set(p.x * 0.6, 1.0, 0);
/** lưới bám sườn xe: (x, y) -> mặt bên (side = ±1), off: ra ngoài */
const sideGrid = (side, x0, x1, nx, y0, y1, ny, off = 0.003, uvK) =>
  grid((x, y, o) => o.set(x, y, side * (latAt(x, y) + off)), x0, x1, nx, y0, y1, ny, { ctr: (p, o) => o.set(p.x, p.y, 0), uvK });
/** lưới bám mặt trước / sau: (z, y) */
const frontGrid = (z0, z1, nz, y0, y1, ny, off = 0.004) => grid((z, y, o) => o.set(noseX(y, z) + off, y, z), z0, z1, nz, y0, y1, ny, { ctr: (p, o) => o.set(0, p.y, p.z) });
const rearGrid = (z0, z1, nz, y0, y1, ny, off = 0.004) => grid((z, y, o) => o.set(tailX(y, z) - off, y, z), z0, z1, nz, y0, y1, ny, { ctr: (p, o) => o.set(0, p.y, p.z) });

/** Logo chữ V cách điệu (hai nửa vát, khe giữa): rộng w, đặt mặt phẳng YZ nhìn về +x */
function vLogo(w, depth = 0.012) {
  const parts = [];
  for (const sd of [-1, 1]) {
    const s = new THREE.Shape();
    // nửa phải: thanh vát từ đáy giữa lên góc trên ngoài, có "cánh" gập ở đỉnh
    const P = [
      [0.025, 0],
      [0.13, 0],
      [0.5, 0.6],
      [0.5, 0.64],
      [0.33, 0.64],
      [0.36, 0.57],
      [0.025, 0.06],
    ].map(([u, v]) => [sd * u * w, v * w]);
    s.moveTo(P[0][0], P[0][1]);
    for (const q of P.slice(1)) s.lineTo(q[0], q[1]);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.0015, bevelSegments: 1 });
    if (sd < 0) {
      // lật mặt khi đối xứng (giữ chiều tam giác)
      const I = g.index ? g.index.array : null;
      if (I) for (let k = 0; k < I.length; k += 3) [I[k + 1], I[k + 2]] = [I[k + 2], I[k + 1]];
      else {
        const p = g.attributes.position.array,
          nn = g.attributes.normal.array,
          uv = g.attributes.uv.array;
        for (let k = 0; k < p.length; k += 9) {
          for (const arr of [p, nn]) for (let c = 0; c < 3; c++) [arr[k + 3 + c], arr[k + 6 + c]] = [arr[k + 6 + c], arr[k + 3 + c]];
          const u = (k / 9) * 6;
          for (let c = 0; c < 2; c++) [uv[u + 2 + c], uv[u + 4 + c]] = [uv[u + 4 + c], uv[u + 2 + c]];
        }
      }
    }
    g.computeVertexNormals();
    parts.push(g);
  }
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  // shape trong mặt XY, đùn theo +Z -> quay để nhìn về +X, giữa theo chiều cao
  g.translate(0, -0.32 * w, 0);
  g.rotateY(Math.PI / 2);
  return g;
}

/** Ảnh canvas: biển số, chữ VINFAST, màn hình */
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ---------------- vật liệu ---------------- */
function materials(ts) {
  const rub = pbr('rubber004', ts),
    lea = pbr('leather037', ts),
    brl = pbr('brown_leather', ts),
    fab = pbr('fabric048', ts),
    dirt = pbr('surface_imperfections003', ts);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    paint: new THREE.MeshPhysicalMaterial({ color: 0x7a0710, metalness: 0.55, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.25 }),
    black: new THREE.MeshPhysicalMaterial({ color: 0x060708, metalness: 0.2, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.06, side: THREE.DoubleSide, envMapIntensity: 1.1 }),
    plastic: std({ color: 0x18191b, roughness: 0.78, metalness: 0, normalMap: rub.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.4 }),
    chrome: std({ color: 0xe4e6ea, roughness: 0.1, metalness: 1, envMapIntensity: 1.4 }),
    satin: std({ color: 0xb9bcc2, roughness: 0.3, metalness: 1, envMapIntensity: 1.1 }),
    glassF: std({ color: 0x1b252c, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, envMapIntensity: 1.6, roughnessMap: dirt.map }),
    glassR: std({ color: 0x0b1014, roughness: 0.03, metalness: 0.15, transparent: true, opacity: 0.86, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, envMapIntensity: 1.6 }),
    drl: std({ color: 0xffffff, emissive: 0xf2f6ff, emissiveIntensity: 0.4, roughness: 0.2 }),
    head: std({ color: 0x0c0e12, emissive: 0xfff4e0, emissiveIntensity: 0, roughness: 0.05, metalness: 0.5, envMapIntensity: 1.5 }),
    proj: std({ color: 0x9aa4b0, emissive: 0xfff6e8, emissiveIntensity: 0, roughness: 0.15, metalness: 1 }),
    tail: std({ color: 0x3a0306, emissive: 0xff1a12, emissiveIntensity: 0.15, roughness: 0.08, metalness: 0.2, envMapIntensity: 1.2 }),
    rev: std({ color: 0x8a8e94, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.1, metalness: 0.3 }),
    liner: std({ color: 0x0e0f10, roughness: 0.95, metalness: 0, side: THREE.BackSide, normalMap: rub.normalMap }),
    dash: std({ map: lea.map, normalMap: lea.normalMap, roughnessMap: lea.arm, color: 0x2a2826, roughness: 1, envMapIntensity: 0.5 }),
    dashIn: std({ map: lea.map, normalMap: lea.normalMap, roughnessMap: lea.arm, color: 0x2a2826, roughness: 1, envMapIntensity: 0.5, side: THREE.BackSide }),
    seat: std({ map: brl.map, normalMap: brl.normalMap, roughnessMap: brl.arm, aoMap: brl.arm, color: 0xb07a55, roughness: 1, envMapIntensity: 0.5 }),
    roofIn: std({ map: fab.map, normalMap: fab.normalMap, roughnessMap: fab.arm, color: 0xcfcac2, roughness: 1, side: THREE.BackSide, envMapIntensity: 0.3 }),
    carpet: std({ map: fab.map, normalMap: fab.normalMap, color: 0x232323, roughness: 1, envMapIntensity: 0.2 }),
    tire: std({ map: rub.map, normalMap: rub.normalMap, roughnessMap: rub.arm, color: 0x3a3a3a, roughness: 1, envMapIntensity: 0.35 }),
    rim: std({ color: 0xc8ccd2, roughness: 0.26, metalness: 1, envMapIntensity: 1.2 }),
    rimDark: std({ color: 0x2b2e33, roughness: 0.42, metalness: 0.85, envMapIntensity: 0.9 }),
    disc: std({ color: 0x6e6f72, roughness: 0.48, metalness: 1, envMapIntensity: 0.8 }),
    caliper: std({ color: 0x1d1f22, roughness: 0.45, metalness: 0.3 }),
    mirror: std({ color: 0xffffff, roughness: 0.02, metalness: 1, envMapIntensity: 1.6 }),
  };
  for (const k of ['dash', 'dashIn', 'seat', 'roofIn', 'carpet']) M[k].map.repeat.set(1, 1);
  return M;
}

/* ---------------- dựng xe ---------------- */
function buildCar(ts) {
  const M = materials(ts);
  const parts = {};
  const add = (k, g) => {
    g = g.index ? g.toNonIndexed() : g;
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    (parts[k] || (parts[k] = [])).push(g);
  };
  const box = (k, sx, sy, sz, x, y, z, rz = 0, ry = 0) => {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    add(k, g);
    return g;
  };
  const S = [-1, 1];
  const TH = Math.PI * 2;

  /* thân dưới (vỏ kín) */
  {
    const g = grid((x, t, o) => bodyP(x, t, o), -L2, L2, 220, 0, TH, 64, { wrap: true, ctr: bodyCtr });
    // bỏ phần "nắp" trên của vỏ trong vùng cabin (nhìn vào trong qua kính)
    const P = g.attributes.position,
      I = g.index.array,
      keep = [];
    for (let k = 0; k < I.length; k += 3) {
      let x = 0,
        y = 0,
        z = 0;
      for (let c = 0; c < 3; c++) ((x += P.getX(I[k + c]) / 3), (y += P.getY(I[k + c]) / 3), (z += P.getZ(I[k + c]) / 3));
      if (x > -2.3 && x < 1.08 && y > sec(x).yc && Math.abs(z) < gA(x) - 0.004) continue;
      keep.push(I[k], I[k + 1], I[k + 2]);
    }
    g.setIndex(keep);
    add('paint', g);
  }
  /* nhà kính: trước (kính lái + kính cửa trước) sáng hơn, sau tối (kính riêng tư) */
  add('glassF', grid(glassP, -0.56, 1.16, 80, -1, 1, 48, { ctr: glassCtr }));
  add('glassR', grid(glassP, -2.345, -0.56, 80, -1, 1, 48, { ctr: glassCtr }));
  const gp = (x0, x1, nx, p0, p1, np, off, k) => add(k, grid(glassP, x0, x1, nx, p0, p1, np, { off, ctr: glassCtr }));
  // mui nổi đen bóng + viền mui (thành trụ A khi xuống kính lái) + nẹp crôm cửa sổ
  gp(-2.1, 0.12, 80, -0.42, 0.42, 24, 0.007, 'black');
  for (const sd of S) {
    const [a, b] = sd > 0 ? [0.4, 0.545] : [-0.545, -0.4];
    gp(-2.26, 1.13, 130, a, b, 4, 0.008, 'black');
    const [c, d] = sd > 0 ? [0.545, 0.565] : [-0.565, -0.545];
    gp(-2.2, 1.09, 130, c, d, 2, 0.008, 'chrome');
    const [e, f] = sd > 0 ? [0.955, 1] : [-1, -0.955];
    gp(-2.05, 1.08, 130, e, f, 2, 0.006, 'chrome');
    // trụ B, C, D đen
    const [g0, g1] = sd > 0 ? [0.5, 0.97] : [-0.97, -0.5];
    gp(-0.64, -0.5, 4, g0, g1, 12, 0.007, 'black');
    gp(-1.66, -1.52, 4, g0, g1, 12, 0.007, 'black');
    gp(-2.33, -2.02, 14, g0, g1, 12, 0.007, 'black');
  }
  // cánh gió mui sau
  gp(-2.2, -2.06, 8, -0.48, 0.48, 16, 0.018, 'black');
  // trần nỉ bên trong
  add('roofIn', grid(glassP, -2.15, 0.15, 40, -0.52, 0.52, 20, { off: -0.018, ctr: glassCtr, uvK: [1.2, 1.2] }));

  /* ốp hốc bánh + lót hốc + ốp sườn đen */
  for (const ax of [AX, -AX])
    for (const sd of S) {
      // dải ốp quanh mép hốc (trên mặt sườn)
      const P = (a, w, o) => {
        const r = AR + w,
          x = ax + r * Math.cos(a),
          y = RW + r * Math.sin(a);
        return o.set(x, y, sd * (latAt(x, Math.max(y, yBot(x) + 0.01)) + 0.012));
      };
      add('plastic', grid((a, w, o) => P(a, w, o), 0.02, Math.PI - 0.02, 40, -0.005, 0.075, 3, { ctr: (p, o) => o.set(ax, RW, 0) }));
      // mép cuộn vào trong hốc
      add(
        'plastic',
        grid(
          (a, l, o) => {
            const x = ax + AR * Math.cos(a),
              y = RW + AR * Math.sin(a),
              L = latAt(x, Math.max(y, yBot(x) + 0.01));
            return o.set(x, y, sd * (L + 0.012 - l));
          },
          0.02,
          Math.PI - 0.02,
          40,
          0,
          0.16,
          2,
          { ctr: (p, o) => o.set(ax, RW + 2, p.z) },
        ),
      );
      // lót hốc (nửa trụ, nhìn từ trong)
      const lg = new THREE.CylinderGeometry(AR - 0.01, AR - 0.01, 0.5, 28, 1, true, Math.PI / 2, Math.PI);
      lg.rotateX(Math.PI / 2); // trục theo z (ngang xe), nửa trên
      lg.translate(ax, RW, sd * (W2 - 0.3));
      add('liner', lg);
    }
  for (const sd of S) {
    // ốp sườn dưới (giữa hai hốc) + nẹp crôm mảnh
    add('plastic', sideGrid(sd, -AX + AR + 0.06, AX - AR - 0.06, 40, 0.275, 0.4, 4, 0.012));
    add('chrome', sideGrid(sd, -AX + AR + 0.1, AX - AR - 0.1, 40, 0.395, 0.405, 1, 0.014));
    // đường cửa (khe tối)
    for (const [x, y0] of [
      [1.0, 0.4],
      [-0.56, 0.4],
      [-1.56, 0.83],
    ])
      add('plastic', sideGrid(sd, x, x + 0.006, 1, y0, gBase(x) - 0.01, 12, 0.0015));
    // tay nắm cửa ẩn
    add('satin', sideGrid(sd, 0.16, 0.36, 8, 0.965, 0.985, 1, 0.006));
    add('satin', sideGrid(sd, -1.0, -0.8, 8, 0.975, 0.995, 1, 0.006));
    // gương chiếu hậu: vỏ sơn + chân đen + mặt gương
    const mx = 0.94,
      my = 1.16,
      mz = sd * (hw(0.94) + 0.09);
    const hs = new THREE.CapsuleGeometry(0.05, 0.12, 6, 16);
    hs.rotateX(Math.PI / 2);
    hs.scale(0.85, 1.25, 1);
    hs.translate(mx, my, mz);
    add('paint', hs);
    box('black', 0.08, 0.03, 0.12, mx + 0.03, my - 0.04, sd * (hw(0.94) + 0.0));
    const mg = new THREE.CircleGeometry(1, 20);
    mg.scale(0.05, 0.048, 1);
    mg.rotateY(-Math.PI / 2);
    mg.translate(mx - 0.044, my, mz);
    add('mirror', mg);
  }

  /* đầu xe */
  {
    // dải LED chữ V: từ hai góc trên đèn vào logo giữa
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const z = -0.86 + (1.72 * i) / 60,
        u = Math.abs(z) / 0.86,
        y = 0.885 + 0.045 * Math.pow(u, 1.4) - 0.05 * Math.max(0, 1 - Math.abs(z) / 0.17);
      pts.push(new V3(noseX(y, z) + 0.006, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    add('black', new THREE.TubeGeometry(curve, 120, 0.016, 8));
    add('drl', new THREE.TubeGeometry(curve, 120, 0.0085, 8).translate(0.008, 0, 0));
    // logo V crôm giữa
    const lg = vLogo(0.2);
    lg.translate(noseX(0.86, 0) + 0.004, 0.86, 0);
    add('chrome', lg);
    // nẹp crôm mảnh dưới mép capo
    // đèn pha (đặt thấp ở cản): kính khói + 3 bóng chiếu
    for (const sd of S) {
      const z0 = sd > 0 ? 0.56 : -0.86,
        z1 = sd > 0 ? 0.86 : -0.56;
      add('head', frontGrid(z0, z1, 12, 0.6, 0.7, 4, 0.006));
      for (let k = 0; k < 3; k++) {
        const z = sd * (0.62 + k * 0.085),
          y = 0.65,
          d = new THREE.CircleGeometry(0.024, 16);
        d.rotateY(Math.PI / 2);
        d.translate(noseX(y, z) + 0.012, y, z);
        add('proj', d);
      }
      // xi nhan / đèn sương mù góc cản
      add('drl', frontGrid(sd > 0 ? 0.66 : -0.8, sd > 0 ? 0.8 : -0.66, 6, 0.46, 0.475, 1, 0.008));
    }
    // lưới tản nhiệt dưới (hình thang) + viền
    add('plastic', frontGrid(-0.52, 0.52, 30, 0.36, 0.56, 6, 0.004));
    for (let k = 0; k < 4; k++) {
      const y = 0.39 + k * 0.045;
      add('satin', frontGrid(-0.48 + k * 0.01, 0.48 - k * 0.01, 30, y, y + 0.006, 1, 0.008));
    }
    // cản dưới đen
    add('plastic', frontGrid(-0.9, 0.9, 30, 0.3, 0.36, 2, 0.006));
  }
  /* đuôi xe */
  {
    const pts = [];
    for (let i = 0; i <= 60; i++) {
      const z = -0.9 + (1.8 * i) / 60,
        y = 1.05 - 0.035 * Math.max(0, 1 - Math.abs(z) / 0.2);
      pts.push(new V3(tailX(y, z) - 0.006, y, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    add('black', new THREE.TubeGeometry(curve, 120, 0.024, 8));
    add('tail', new THREE.TubeGeometry(curve, 120, 0.011, 8).translate(-0.012, 0, 0));
    for (const sd of S) {
      add('tail', rearGrid(sd > 0 ? 0.64 : -0.9, sd > 0 ? 0.9 : -0.64, 8, 0.9, 1.02, 4, 0.006));
      add('rev', rearGrid(sd > 0 ? 0.6 : -0.76, sd > 0 ? 0.76 : -0.6, 6, 0.5, 0.535, 1, 0.008));
    }
    const lg = vLogo(0.16);
    lg.rotateY(Math.PI);
    lg.translate(tailX(0.94, 0) - 0.004, 0.94, 0);
    add('chrome', lg);
    add('plastic', rearGrid(-0.92, 0.92, 30, 0.42, 0.56, 3, 0.006));
  }

  /* nội thất */
  {
    box('carpet', 3.1, 0.04, 1.72, -0.7, 0.4, 0);
    // taplo: mặt cắt ngang đùn theo chiều rộng
    const sh = new THREE.Shape();
    sh.moveTo(1.1, 1.05);
    sh.lineTo(1.07, 1.085);
    sh.quadraticCurveTo(0.65, 1.1, 0.44, 1.08);
    sh.quadraticCurveTo(0.31, 1.06, 0.32, 0.97);
    sh.lineTo(0.35, 0.76);
    sh.lineTo(0.57, 0.5);
    sh.lineTo(1.05, 0.44);
    sh.closePath();
    const dg = new THREE.ExtrudeGeometry(sh, { depth: 1.62, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
    dg.translate(0, 0, -0.81);
    add('dash', dg);
    box('satin', 0.01, 0.012, 1.5, 0.315, 0.9, 0);
    box('plastic', 0.012, 0.022, 1.2, 0.312, 0.95, 0);
    // bệ trung tâm + tỳ tay
    box('dash', 1.2, 0.3, 0.26, -0.3, 0.57, 0);
    box('seat', 0.42, 0.06, 0.24, -0.72, 0.75, 0);
    // ghế trước
    for (const z of [-0.4, 0.4]) {
      box('seat', 0.52, 0.13, 0.52, -0.6, 0.6, z);
      box('seat', 0.5, 0.06, 0.1, -0.6, 0.68, z - 0.22);
      box('seat', 0.5, 0.06, 0.1, -0.6, 0.68, z + 0.22);
      box('seat', 0.13, 0.72, 0.5, -0.92, 1.0, z, 0.22);
      box('seat', 0.1, 0.2, 0.27, -1.03, 1.47, z, 0.22);
    }
    // ghế sau
    box('seat', 0.5, 0.13, 1.5, -1.5, 0.62, 0);
    box('seat', 0.13, 0.62, 1.5, -1.82, 1.0, 0, 0.2);
    // ốp cửa trong
    for (const sd of S) {
      add('dashIn', grid((x, v, o) => { const y = 0.42 + (gBase(x) - 0.012 - 0.42) * v; return o.set(x, y, sd * (latAt(x, y) - 0.05)); }, -2.0, 1.08, 40, 0, 1, 10, { ctr: (p, o) => o.set(p.x, p.y, 0), uvK: [1.5, 1.5] }));
      add('dash', grid((x, l, o) => o.set(x, gBase(x) - 0.006, sd * (gA(x) - 0.065 + l * 0.07)), -2.25, 1.08, 60, 0, 1, 1, { ctr: (p, o) => o.set(p.x, p.y - 1, p.z) }));
    }
    // gương trong
    box('black', 0.03, 0.07, 0.26, 0.12, 1.5, 0);
    box('black', 0.02, 0.06, 0.02, 0.14, 1.56, 0);
  }

  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  moving(group); // thân, bánh, vô lăng
  for (const [k, list] of Object.entries(parts)) {
    const m = new THREE.Mesh(mergeGeometries(list), M[k]);
    m.name = 'car_' + k;
    m.castShadow = !/glass|drl|tail|rev|proj|head|liner|roofIn|dashIn/.test(k);
    m.receiveShadow = true;
    if (/glass/.test(k)) m.renderOrder = 3;
    body.add(m);
  }

  /* biển số */
  const plate = canvasTex(520, 110, (c, w, h) => {
    c.fillStyle = '#f4f4f0';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#111';
    c.lineWidth = 6;
    c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#111';
    c.font = '700 84px "Be Vietnam Pro", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('30K-888.88', w / 2, h / 2 + 4);
  });
  const plM = new THREE.MeshStandardMaterial({ map: plate, roughness: 0.45, metalness: 0.1 });
  for (const [x, y, ry] of [
    [noseX(0.46, 0) + 0.012, 0.46, Math.PI / 2],
    [tailX(0.7, 0) - 0.012, 0.7, -Math.PI / 2],
  ]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.11), plM);
    p.rotation.y = ry;
    p.position.set(x, y, 0);
    body.add(p);
  }
  /* chữ VINFAST crôm trên cửa hậu */
  const word = canvasTex(1024, 128, (c, w, h) => {
    c.fillStyle = '#000';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff';
    c.font = '600 96px "Be Vietnam Pro", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (c.letterSpacing !== undefined) c.letterSpacing = '28px';
    c.fillText('VINFAST', w / 2, h / 2 + 4);
  });
  word.colorSpace = THREE.NoColorSpace;
  const wd = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.0775), new THREE.MeshStandardMaterial({ color: 0xe6e8ec, metalness: 1, roughness: 0.15, alphaMap: word, alphaTest: 0.5, envMapIntensity: 1.4 }));
  wd.rotation.y = -Math.PI / 2;
  wd.position.set(tailX(0.86, 0) - 0.008, 0.86, 0);
  body.add(wd);

  /* màn hình giữa + HUD kính lái (vẽ lại khi tốc độ đổi) */
  const scr = document.createElement('canvas');
  scr.width = 512;
  scr.height = 288;
  const scrT = new THREE.CanvasTexture(scr);
  scrT.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.197), new THREE.MeshBasicMaterial({ map: scrT, toneMapped: true }));
  screen.rotation.set(0, -Math.PI / 2, 0, 'YXZ');
  screen.rotateX(-0.22);
  screen.position.set(0.37, 1.2, 0.02);
  const bez = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.21, 0.365), M.black);
  bez.position.set(0.38, 1.2, 0.02);
  bez.rotation.z = -0.22;
  body.add(screen, bez);
  const hudC = document.createElement('canvas');
  hudC.width = 256;
  hudC.height = 96;
  const hudT = new THREE.CanvasTexture(hudC);
  const hudP = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.06), new THREE.MeshBasicMaterial({ map: hudT, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  hudP.rotation.y = -Math.PI / 2;
  hudP.position.set(0.86, 1.2, -0.38);
  hudP.renderOrder = 4;
  body.add(hudP);
  let lastScr = '';
  function drawScreens(kmh, gear, on) {
    const key = kmh + gear + on;
    if (key == lastScr) return;
    lastScr = key;
    const c = scr.getContext('2d'),
      w = scr.width,
      h = scr.height;
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, on ? '#0b1a2b' : '#040506');
    g.addColorStop(1, on ? '#13283e' : '#050607');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    if (on) {
      c.fillStyle = '#e8eef6';
      c.font = '600 22px "Be Vietnam Pro", Arial';
      c.fillText('VinFast', 22, 38);
      c.fillStyle = '#8fb3d9';
      c.font = '16px "Be Vietnam Pro", Arial';
      c.fillText('Pin 82% · 371 km', 22, 64);
      c.fillStyle = '#fff';
      c.font = '700 96px "Be Vietnam Pro", Arial';
      c.textAlign = 'right';
      c.fillText(kmh, 300, 190);
      c.textAlign = 'left';
      c.font = '20px "Be Vietnam Pro", Arial';
      c.fillStyle = '#8fb3d9';
      c.fillText('km/h', 310, 190);
      c.font = '700 30px "Be Vietnam Pro", Arial';
      ['P', 'R', 'N', 'D'].forEach((q, i) => {
        c.fillStyle = q == gear ? '#4fc3ff' : '#4a5a6c';
        c.fillText(q, 30 + i * 36, 250);
      });
      // bản đồ giả: đường + mũi tên
      c.strokeStyle = '#2f5e8a';
      c.lineWidth = 10;
      c.beginPath();
      c.moveTo(400, 280);
      c.quadraticCurveTo(420, 160, 470, 40);
      c.stroke();
      c.fillStyle = '#4fc3ff';
      c.beginPath();
      c.moveTo(410, 200);
      c.lineTo(424, 236);
      c.lineTo(396, 236);
      c.fill();
    }
    scrT.needsUpdate = true;
    const d = hudC.getContext('2d');
    d.clearRect(0, 0, 256, 96);
    if (on) {
      d.fillStyle = 'rgba(120,230,255,0.9)';
      d.font = '700 58px "Be Vietnam Pro", Arial';
      d.textAlign = 'center';
      d.fillText(kmh, 110, 66);
      d.font = '20px "Be Vietnam Pro", Arial';
      d.fillText('km/h', 205, 66);
    }
    hudT.needsUpdate = true;
  }
  drawScreens(0, 'P', false);

  /* vô lăng: vành bọc da, 3 chấu, đệm giữa + logo */
  const swPivot = new THREE.Group();
  swPivot.position.set(0.02, 0.96, -0.38);
  swPivot.lookAt(new V3(0.02 - Math.cos(0.42), 0.96 + Math.sin(0.42), -0.38));
  const sw = new THREE.Group();
  swPivot.add(sw);
  {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.019, 12, 56), M.dash);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 0.05, 24).rotateX(Math.PI / 2), M.dash);
    const sp = [];
    for (const a of [0, Math.PI, -Math.PI / 2]) {
      const g = new THREE.BoxGeometry(0.13, 0.03, 0.018);
      g.translate(0.11, 0, 0);
      g.rotateZ(a);
      sp.push(g);
    }
    const spokes = new THREE.Mesh(mergeGeometries(sp), M.dash);
    const sl = vLogo(0.045, 0.004);
    sl.rotateY(-Math.PI / 2);
    const logo = new THREE.Mesh(sl, M.chrome);
    logo.position.z = 0.027;
    sw.add(ring, pad, spokes, logo);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.32, 12).rotateX(Math.PI / 2).translate(0, 0, -0.18), M.dash);
    swPivot.add(col);
  }
  body.add(swPivot);

  /* bánh xe: trụ đánh lái (pivot) -> lật trái/phải (flip) -> quay (spin) */
  const wheelGeo = (() => {
    const prof = [
      [0.252, -0.112],
      [0.27, -0.124],
      [0.31, -0.128],
      [0.345, -0.124],
      [0.36, -0.112],
      [0.367, -0.095],
      [0.368, -0.07],
      [0.36, -0.066],
      [0.36, -0.052],
      [0.368, -0.048],
      [0.368, 0.048],
      [0.36, 0.052],
      [0.36, 0.066],
      [0.368, 0.07],
      [0.367, 0.095],
      [0.36, 0.112],
      [0.345, 0.124],
      [0.31, 0.128],
      [0.27, 0.124],
      [0.252, 0.112],
    ].map(([r, y]) => new THREE.Vector2(r, y));
    const tire = new THREE.LatheGeometry(prof, 72);
    const uv = tire.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 22, uv.getY(i) * 1.2);
    tire.rotateX(Math.PI / 2); // trục bánh theo z
    // lazăng: lòng mâm + vành ngoài + 5 chấu kép + moay-ơ
    const dark = [],
      silver = [];
    const barrel = new THREE.CylinderGeometry(0.252, 0.252, 0.22, 48, 1, true);
    barrel.rotateX(Math.PI / 2);
    dark.push(barrel);
    const lip = new THREE.TorusGeometry(0.247, 0.009, 8, 64);
    lip.translate(0, 0, 0.1);
    silver.push(lip);
    const back = new THREE.CircleGeometry(0.25, 32);
    back.translate(0, 0, -0.02);
    dark.push(back);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (i % 2 ? 0.13 : -0.13) + Math.floor(i / 2) * 0;
      const s = new THREE.Shape();
      s.moveTo(0.06, -0.016);
      s.lineTo(0.242, -0.02);
      s.lineTo(0.242, 0.02);
      s.lineTo(0.06, 0.012);
      s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
      // lòng chảo: chấu nghiêng vào trong ở mép ngoài
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const r = Math.hypot(p.getX(k), p.getY(k));
        p.setZ(k, p.getZ(k) + 0.065 - (r - 0.06) * 0.12);
      }
      g.rotateZ(a + (Math.floor(i / 2) * Math.PI * 2) / 5 - (i / 10) * Math.PI * 2);
      silver.push(g);
    }
    const hub = new THREE.CylinderGeometry(0.068, 0.072, 0.03, 32);
    hub.rotateX(Math.PI / 2);
    hub.translate(0, 0, 0.078);
    silver.push(hub);
    const cap = new THREE.CircleGeometry(0.04, 24);
    cap.translate(0, 0, 0.0935);
    dark.push(cap);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.PI / 5,
        n = new THREE.CylinderGeometry(0.009, 0.009, 0.02, 6);
      n.rotateX(Math.PI / 2);
      n.translate(Math.cos(a) * 0.054, Math.sin(a) * 0.054, 0.095);
      dark.push(n);
    }
    const nm = (l) => mergeGeometries(l.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => (g.deleteAttribute('uv'), g)));
    const disc = new THREE.CylinderGeometry(0.19, 0.19, 0.028, 40);
    disc.rotateX(Math.PI / 2);
    disc.translate(0, 0, -0.005);
    const cal = new THREE.CylinderGeometry(0.205, 0.205, 0.06, 16, 1, false, 0, 0.9);
    cal.rotateX(Math.PI / 2);
    cal.rotateZ(Math.PI * 0.55);
    cal.translate(0, 0, 0.0);
    return { tire, silver: nm(silver), dark: nm(dark), disc, cal };
  })();
  const wheels = [];
  for (const [ax, sd] of [
    [AX, -1],
    [AX, 1],
    [-AX, -1],
    [-AX, 1],
  ]) {
    const pivot = new THREE.Group(),
      flip = new THREE.Group(),
      spin = new THREE.Group();
    pivot.position.set(ax, RW, sd * TR);
    flip.rotation.y = sd > 0 ? 0 : Math.PI;
    pivot.add(flip);
    flip.add(spin);
    const mk = (g, m) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      o.receiveShadow = true;
      return o;
    };
    spin.add(mk(wheelGeo.tire, M.tire), mk(wheelGeo.silver, M.rim), mk(wheelGeo.dark, M.rimDark), mk(wheelGeo.disc, M.disc));
    flip.add(mk(wheelGeo.cal, M.caliper));
    group.add(pivot);
    wheels.push({ pivot, spin, front: ax > 0, sd, ax, susp: 0 });
  }

  /* đèn pha thật (SpotLight) + mục tiêu */
  const lights = [];
  for (const sd of S) {
    const L = new THREE.SpotLight(0xfff3e2, 0, 80, 0.44, 0.6, 1.3);
    L.position.set(noseX(0.65, sd * 0.7) + 0.05, 0.66, sd * 0.7);
    L.target.position.set(22, -1.2, sd * 1.8);
    L.castShadow = false;
    body.add(L, L.target);
    lights.push(L);
  }
  // ánh hậu đỏ hắt xuống mặt đường phía sau (đèn điểm nhỏ)
  const tailGlow = new THREE.PointLight(0xff2010, 0, 7, 2);
  tailGlow.position.set(-L2 - 0.3, 0.8, 0);
  body.add(tailGlow);

  return { group, body, M, wheels, sw, lights, tailGlow, drawScreens };
}

/* ---------------- HUD (DOM) ---------------- */
const CSS = `
.carhud{position:fixed;left:50%;bottom:104px;transform:translateX(-50%);z-index:20;display:flex;align-items:center;gap:16px;padding:10px 18px;border-radius:18px;pointer-events:none;font-variant-numeric:tabular-nums}
.carhud[hidden]{display:none}
.carhud .g{position:relative;width:96px;height:96px}
.carhud .g svg{position:absolute;inset:0}
.carhud .g b{position:absolute;left:0;right:0;top:27px;text-align:center;font-size:30px;font-weight:700;line-height:1}
.carhud .g small{position:absolute;left:0;right:0;top:60px;text-align:center;font-size:11px;opacity:.75}
.carhud .gear{display:flex;gap:6px;font-weight:700;font-size:15px}
.carhud .gear span{opacity:.35}.carhud .gear span.on{opacity:1;color:#6fd0ff}
.carhud .hb{font-size:11px;font-weight:700;color:#ff6b5a;border:1.5px solid currentColor;border-radius:10px;padding:1px 7px;opacity:0}
.carhud .hb.on{opacity:1}
.carhud .k{font-size:12px;line-height:1.55;opacity:.85;max-width:330px}
.carhud .k kbd{display:inline-block;min-width:16px;padding:0 4px;border-radius:4px;background:rgba(255,255,255,.16);font:600 11px system-ui;text-align:center}
.walking.driving::after{display:none}
body.driving #walkHint{display:none!important}
`;

export const CAR_PARK = (() => {
  // trên mặt đường cầu đá, cách đầu cầu (phía đảo chính) 10m, làn bên phải, hướng sang đảo
  const s = 10,
    x0 = BIG.A.x + BIG.ux * s,
    z0 = BIG.A.z + BIG.uz * s;
  // bên phải theo hướng (ux, uz) trong mặt xz (y lên): (-uz, ux)
  return { x: x0 - BIG.uz * 1.05, z: z0 + BIG.ux * 1.05, yaw: Math.atan2(-BIG.uz, BIG.ux) };
})();

/** Thêm xe vào cảnh. walker: bộ đi bộ (mặt đất, va chạm). hud: phần tử chứa giao diện. */
export function addCar(scene, { walker, dom, hud = document.body, level = 'mid' } = {}) {
  const ts = level == 'low' ? 512 : 1024;
  const car = buildCar(ts);
  const { group, body, M, wheels, sw, lights, tailGlow, drawScreens } = car;
  group.rotation.order = 'YZX';
  scene.add(group);

  const st = { x: CAR_PARK.x, z: CAR_PARK.z, yaw: CAR_PARK.yaw, v: 0, steer: 0, y: 0, pitch: 0, roll: 0, spin: 0 };
  const wh = [0, 0, 0, 0]; // độ cao mặt đất dưới 4 bánh (FL, FR, RL, RR)
  let driving = false,
    camMode = 0,
    night = 0,
    brakeK = 0,
    hb = true,
    gear = 'P',
    surf = 'stone',
    revHold = 0,
    bodyOff = 0,
    bodyV = 0,
    dynP = 0,
    dynPV = 0,
    dynR = 0,
    dynRV = 0,
    lastA = 0,
    lastYawRate = 0,
    bump = 0,
    door = 0,
    trans = null,
    yawOff = 0,
    pitchOff = 0,
    lookT = 0,
    camYaw = st.yaw,
    snap = true,
    throttle = 0;
  const camPos = new V3();

  /* ---- va chạm cho người đi bộ: 5 hình tròn dọc thân (đặt lại khi xe dừng hẳn) ---- */
  const pedC = [-1.62, -0.81, 0, 0.81, 1.62].map(() => ({ x: 1e6, z: 1e6, r: 0.86, car: true }));
  walker.addStatic({ circles: pedC });
  function placePed(on) {
    const c = Math.cos(st.yaw),
      s = -Math.sin(st.yaw);
    [-1.62, -0.81, 0, 0.81, 1.62].forEach((o, i) => {
      pedC[i].x = on ? st.x + c * o : 1e6;
      pedC[i].z = on ? st.z + s * o : 1e6;
      pedC[i].y = on ? st.y : null;
    });
    walker.addStatic({}); // dựng lại lưới va chạm
  }

  /* ---- mặt đất + chặn ---- */
  const fwdX = (y) => Math.cos(y),
    fwdZ = (y) => -Math.sin(y);
  const WP = [
    [AX, -TR],
    [AX, TR],
    [-AX, -TR],
    [-AX, TR],
  ];
  // điểm kiểm tra chặn (nước, hầm, nhà): gần 4 góc, giữa mũi / đuôi, giữa hai sườn — nằm trong vỏ va chạm 3 hình tròn
  // (để khi tì vào lan can, góc xe không "thò" ra ngoài mặt cầu)
  const BP = [
    [2.12, -0.56],
    [2.12, 0.56],
    [-2.12, -0.56],
    [-2.12, 0.56],
    [2.34, 0],
    [-2.34, 0],
    [0, -0.84],
    [0, 0.84],
  ];
  const wpt = (x, z, yaw, lx, lz) => [x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, z - Math.sin(yaw) * lx + Math.cos(yaw) * lz];
  const onRoad = (x, z, y) => walker.zones.some((zn) => zn.drive && zn.floor(x, z, y + 0.3) != null);
  function zoneHit(x, z, y) {
    if (onRoad(x, z, y)) return false; // trên mặt đường ô tô (kể cả đoạn trùng sàn dầm cầu chung của ray)
    for (const zn of walker.zones) {
      if (zn.drive) continue; // mặt đường / cầu ô tô (roads.js): xe chạy được
      if (zn.ceil(x, z) < 1e8) return true;
      if (zn.floor(x, z, y + 0.3) != null) return true;
      if (zn.block && zn.block(x, z, y + 0.3)) return true;
    }
    return false;
  }
  /** cao độ dưới 4 bánh tại tư thế (x,z,yaw); null nếu bị chặn */
  const tmpH = [0, 0, 0, 0];
  function probe(x, z, yaw, y) {
    for (let i = 0; i < 4; i++) {
      const [px, pz] = wpt(x, z, yaw, WP[i][0], WP[i][1]);
      const g = walker.groundAt(px, pz, y + 0.5);
      if ((walker.groundAt.surf == 'water' && !onRoad(px, pz, g)) || g < SEA_LV.value + 0.12) return ((blk = 'water' + i), null);
      tmpH[i] = g;
    }
    for (const [lx, lz] of BP) {
      const [px, pz] = wpt(x, z, yaw, lx, lz);
      const g = walker.groundAt(px, pz, y + 0.5);
      if ((walker.groundAt.surf == 'water' && !onRoad(px, pz, g)) || g < SEA_LV.value + 0.1) return ((blk = 'water'), null);
      if (zoneHit(px, pz, y)) return ((blk = 'zone'), null);
    }
    return tmpH;
  }
  let settled = false,
    blk = '';
  function settle() {
    const h = probe(st.x, st.z, st.yaw, 50) || probe(st.x, st.z, st.yaw, 0);
    settled = !!h;
    if (h) for (let i = 0; i < 4; i++) wh[i] = h[i];
    st.y = (wh[0] + wh[1] + wh[2] + wh[3]) / 4;
    st.pitch = Math.atan2((wh[0] + wh[1] - wh[2] - wh[3]) / 2, WB);
    st.roll = Math.atan2((wh[0] + wh[2] - wh[1] - wh[3]) / 2, 2 * TR);
  }
  // va chạm thân xe: 3 hình tròn dọc trục
  const CC = [-1.42, 0, 1.42];
  function collideBody(p, yaw, y) {
    let hit = false;
    const x0 = p.x,
      z0 = p.z;
    for (let it = 0; it < 2; it++)
      for (const o of CC) {
        const q = { x: p.x + Math.cos(yaw) * o, z: p.z - Math.sin(yaw) * o };
        const ox = q.x,
          oz = q.z;
        if (walker.collideR(q, 0.95, y + 0.3)) {
          p.x += q.x - ox;
          p.z += q.z - oz;
          hit = true;
        }
      }
    return hit ? { x: p.x - x0, z: p.z - z0 } : null;
  }

  /* ---- phím ---- */
  const keys = new Set();
  let wantE = false,
    wantC = false;
  const typing = (e) => e.target.closest && e.target.closest('input,select,textarea,[contenteditable]');
  addEventListener('keydown', (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.code);
    if (e.code == 'KeyE' && !e.repeat) wantE = true;
    if (e.code == 'KeyC' && !e.repeat && driving) wantC = true;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  document.addEventListener('mousemove', (e) => {
    if (!driving || document.pointerLockElement !== dom) return;
    yawOff -= e.movementX * 0.0024;
    pitchOff = clamp(pitchOff - e.movementY * 0.0024, -0.6, 0.5);
    yawOff = camMode == 0 ? yawOff : clamp(yawOff, -2.2, 2.2);
    lookT = 1.6;
  });

  /* ---- HUD ---- */
  if (!document.getElementById('carhud-css')) {
    const s = document.createElement('style');
    s.id = 'carhud-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  const hint = document.createElement('div');
  hint.className = 'walkhint glass';
  hint.style.top = '128px';
  hint.hidden = true;
  hud.appendChild(hint);
  const hudEl = document.createElement('div');
  hudEl.className = 'carhud glass';
  hudEl.hidden = true;
  const R0 = 40,
    ARC = Math.PI * 1.5,
    CIRC = R0 * ARC;
  hudEl.innerHTML = `<div class="g"><svg viewBox="0 0 96 96"><path d="${arcPath(48, 48, R0, Math.PI * 0.75, Math.PI * 2.25)}" fill="none" stroke="rgba(255,255,255,.18)" stroke-width="6" stroke-linecap="round"/><path class="sp" d="${arcPath(48, 48, R0, Math.PI * 0.75, Math.PI * 2.25)}" fill="none" stroke="#6fd0ff" stroke-width="6" stroke-linecap="round" stroke-dasharray="0 ${CIRC + 10}"/></svg><b>0</b><small>km/h</small></div>
<div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start"><div class="gear"><span>P</span><span>R</span><span>N</span><span>D</span></div><div class="hb">PHANH TAY</div></div>
<div class="k"><kbd>W</kbd>/<kbd>S</kbd> ga · phanh, lùi · <kbd>A</kbd>/<kbd>D</kbd> lái · <kbd>Space</kbd> phanh tay<br><kbd>C</kbd> camera: <span class="cm">sau xe</span> · <kbd>E</kbd> xuống xe · chuột nhìn quanh</div>`;
  hud.appendChild(hudEl);
  const hudSpd = hudEl.querySelector('b'),
    hudArc = hudEl.querySelector('.sp'),
    hudGear = [...hudEl.querySelectorAll('.gear span')],
    hudHb = hudEl.querySelector('.hb'),
    hudCm = hudEl.querySelector('.cm');
  const CAM_NAMES = ['sau xe', 'trong cabin', 'nắp capo'];
  let hintTxt = '';
  const setHint = (t) => {
    if (t == hintTxt) return;
    hintTxt = t;
    hint.hidden = !t;
    hint.textContent = t;
  };
  let lastHud = '';
  function updHud() {
    const kmh = Math.round(Math.abs(st.v) * 3.6),
      key = kmh + gear + hb + camMode;
    if (key == lastHud) return;
    lastHud = key;
    hudSpd.textContent = kmh;
    hudArc.setAttribute('stroke-dasharray', `${(Math.min(kmh, 120) / 120) * CIRC} ${CIRC + 10}`);
    hudGear.forEach((s) => s.classList.toggle('on', s.textContent == gear));
    hudHb.classList.toggle('on', hb);
    hudCm.textContent = CAM_NAMES[camMode];
  }

  /* ---- lên / xuống ---- */
  function enter(cam) {
    driving = true;
    hb = false;
    st.v = 0;
    camMode = 0;
    yawOff = pitchOff = 0;
    camYaw = st.yaw;
    snap = true;
    trans = { t: 0, from: cam.position.clone(), q: cam.quaternion.clone() };
    placePed(false);
    door++;
    setHint('');
    hudEl.hidden = false;
    lastHud = '';
    hud.classList && hud.classList.add('driving');
    document.body.classList.add('driving');
  }
  function exit(cam) {
    // chỗ đứng: cạnh cửa lái (bên trái), không được thì bên phải / sau / trước
    const cands = [
      [-0.35, -(W2 + 0.65)],
      [-0.35, W2 + 0.65],
      [-(L2 + 0.8), 0],
      [L2 + 0.8, 0],
      [-0.35, -(W2 + 1.6)],
      [-0.35, W2 + 1.6],
    ];
    let spot = null;
    for (const [lx, lz] of cands) {
      const [px, pz] = wpt(st.x, st.z, st.yaw, lx, lz);
      const g = walker.groundAt(px, pz, st.y + 0.5);
      if (walker.groundAt.surf == 'water' || g < SEA_LV.value + 0.05 || Math.abs(g - st.y) > 1.2 || zoneHit(px, pz, st.y)) continue;
      const q = { x: px, z: pz };
      if (walker.collideR(q, 0.3, g + 0.1)) continue;
      spot = [px, pz, g];
      break;
    }
    if (!spot) return false; // không có chỗ xuống
    if (Math.abs(st.v) > 1.5) return false;
    st.v = 0;
    driving = false;
    hb = true;
    trans = null;
    walker.teleport(spot[0], spot[1], spot[2] + 0.4);
    cam.lookAt(spot[0] + Math.cos(st.yaw) * 30, spot[2] + 1.6, spot[1] - Math.sin(st.yaw) * 30);
    cam.near = 0.1;
    cam.updateProjectionMatrix();
    placePed(true);
    door++;
    hudEl.hidden = true;
    hud.classList && hud.classList.remove('driving');
    document.body.classList.remove('driving');
    return true;
  }

  /* ---- mỗi khung ---- */
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _q2 = new THREE.Quaternion(),
    _e = new THREE.Euler(),
    _v = new V3(),
    _t = new V3();
  const VMAX = { stone: 22.2, wood: 11, dirt: 15, grass: 11, sand: 8 },
    RR = { stone: 0.12, wood: 0.25, dirt: 0.35, grass: 0.6, sand: 1.0 };
  function physics(dt) {
    const k = (c) => keys.has(c);
    const fw = k('KeyW') || k('ArrowUp'),
      bk = k('KeyS') || k('ArrowDown'),
      steerIn = (k('KeyA') || k('ArrowLeft') ? 1 : 0) - (k('KeyD') || k('ArrowRight') ? 1 : 0);
    hb = k('Space');
    const vmax = VMAX[surf] || 11,
      rr = RR[surf] || 0.4;
    let a = 0,
      v = st.v;
    revHold = Math.max(0, revHold - dt);
    blk = '';
    brakeK = 0;
    throttle = 0;
    if (fw) {
      if (v < -0.3) ((a += 9), (brakeK = 1));
      else ((a += 5.2 * (1 - Math.pow(Math.min(1, Math.max(0, v) / vmax), 3))), (throttle = 1));
    }
    if (bk) {
      if (v > 0.3) ((a -= 9), (brakeK = 1));
      else if (revHold <= 0) ((a -= v > -5.5 ? 3.2 : 0), (throttle = 0.6));
    }
    // dốc: trọng lực theo chiều xe
    a -= 9.81 * Math.sin(st.pitch);
    const sg = Math.sign(v);
    a -= sg * (rr + 0.0011 * v * v + (fw || bk ? 0 : 0.7));
    if (v > vmax) a -= (v - vmax) * 1.5;
    if (hb) ((a -= sg * 7), (brakeK = 1));
    let nv = v + a * dt;
    // không đổi chiều do phanh / ma sát
    if (v > 0 && nv < 0 && !(bk && revHold <= 0 && v < 0.3)) ((nv = 0), bk && (revHold = 0.3));
    if (v < 0 && nv > 0 && !(fw && v > -0.3)) nv = 0;
    // giữ xe khi đứng yên không đạp ga (auto hold)
    if (Math.abs(nv) < 0.15 && !fw && !(bk && revHold <= 0)) nv = 0;
    if (hb && Math.abs(nv) < 0.5) nv = 0;
    st.v = nv;
    // lái: góc tối đa giảm theo tốc độ (gia tốc ngang ≤ 8 m/s²)
    const maxS = Math.min(0.6, Math.atan((WB * 8) / Math.max(nv * nv, 1e-3)));
    const tgt = steerIn * maxS,
      rate = steerIn ? 1.9 : 3.2;
    st.steer += clamp(tgt - st.steer, -rate * dt, rate * dt);
    lastA = a;
    // di chuyển: chia bước nhỏ ≤ 0.15m, va chạm + chặn từng bước
    const dist = st.v * dt,
      n = Math.max(1, Math.ceil(Math.abs(dist) / 0.15)),
      ds = dist / n,
      slide = hb && Math.abs(st.v) > 3 ? 1.35 : 1;
    let yr = 0;
    for (let i = 0; i < n && st.v != 0; i++) {
      const yawN = st.yaw + (ds / WB) * Math.tan(st.steer) * slide,
        ym = (st.yaw + yawN) / 2;
      const p = { x: st.x + Math.cos(ym) * ds, z: st.z - Math.sin(ym) * ds };
      const hit = collideBody(p, yawN, st.y);
      let h = probe(p.x, p.z, yawN, st.y);
      // bậc / vách: bánh nào bị nâng / hụt quá nhiều trong một bước nhỏ -> chặn
      if (h)
        for (let j = 0; j < 4; j++)
          if (h[j] - wh[j] > 0.16 || wh[j] - h[j] > 0.8) {
            blk = 'step' + j + ':' + (h[j] - wh[j]).toFixed(2);
            h = null;
            break;
          }
      if (!h) {
        bump = Math.max(bump, Math.min(1, Math.abs(st.v) / 8));
        st.v = 0;
        break;
      }
      // bị lồng vào vật cản (vd. vừa đặt xe chồng lên bụi cây): đẩy ra, giảm tốc
      const embed = hit && Math.hypot(p.x - st.x, p.z - st.z) > Math.abs(ds) * 2.5;
      let yawF = yawN;
      if (hit) {
        // va chạm: đâm thẳng -> dừng; chéo -> mất tốc độ theo góc và xoay dọc theo vật cản (trượt dọc tường / lan can)
        const pl = Math.hypot(hit.x, hit.z) || 1,
          nx = hit.x / pl,
          nz = hit.z / pl,
          sg = Math.sign(st.v),
          hx = Math.cos(yawN) * sg,
          hz = -Math.sin(yawN) * sg,
          into = -(hx * nx + hz * nz);
        if (into > 0.8 && !embed) {
          bump = Math.max(bump, Math.min(1, Math.abs(st.v) / 8));
          st.v = 0;
          break;
        }
        if (into > 0.02) {
          const tx = hx + into * nx,
            tz = hz + into * nz,
            tgt = Math.atan2(-tz * sg, tx * sg);
          let d = tgt - yawN;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          yawF = yawN + d * 0.3;
          const loss = into * into * 0.6 + into * 0.06 + 0.004;
          if (loss > 0.05) bump = Math.max(bump, Math.min(1, (Math.abs(st.v) * loss) / 2));
          st.v *= 1 - loss;
        }
      }
      yr += yawF - st.yaw;
      st.x = p.x;
      st.z = p.z;
      st.yaw = yawF;
      for (let j = 0; j < 4; j++) wh[j] = h[j];
    }
    lastYawRate = yr / Math.max(dt, 1e-4);
    st.spin += (st.v * dt) / RW;
    // mặt nền dưới tâm xe (tốc độ tối đa, tiếng lốp)
    walker.groundAt(st.x, st.z, st.y + 0.5);
    surf = walker.groundAt.surf;
    gear = hb && st.v == 0 ? 'P' : st.v < -0.05 || (bk && st.v <= 0.3 && !fw) ? 'R' : 'D';
  }
  function pose(dt) {
    // mặt phẳng tựa 4 bánh (làm mượt), giảm xóc thân: lò xo theo thay đổi độ cao + gia tốc dọc / ngang
    const y = (wh[0] + wh[1] + wh[2] + wh[3]) / 4,
      pt = Math.atan2((wh[0] + wh[1] - wh[2] - wh[3]) / 2, WB),
      rl = Math.atan2((wh[0] + wh[2] - wh[1] - wh[3]) / 2, 2 * TR);
    const a = 1 - Math.exp(-dt * 22);
    const dy = (y - st.y) * a;
    st.y += dy;
    st.pitch += (pt - st.pitch) * a;
    st.roll += (rl - st.roll) * a;
    bodyOff -= dy * 0.6;
    for (let t = dt; t > 0; t -= 1 / 240) {
      const h = Math.min(t, 1 / 240);
      bodyV += (-160 * bodyOff - 14 * bodyV) * h;
      bodyOff += bodyV * h;
      const tp = clamp(lastA * 0.007, -0.05, 0.035),
        tr = clamp(st.v * lastYawRate * 0.006, -0.05, 0.05);
      dynPV += (-110 * (dynP - tp) - 13 * dynPV) * h;
      dynP += dynPV * h;
      dynRV += (-110 * (dynR - tr) - 13 * dynRV) * h;
      dynR += dynRV * h;
    }
    bodyOff = clamp(bodyOff, -0.07, 0.07);
    group.position.set(st.x, st.y, st.z);
    group.rotation.set(st.roll, st.yaw, st.pitch);
    body.position.y = bodyOff;
    body.rotation.set(dynR, 0, dynP);
    // bánh: quay + đánh lái + hành trình treo theo mặt đất từng bánh
    const tp = Math.tan(st.pitch),
      tr = Math.tan(st.roll);
    wheels.forEach((w, i) => {
      const plane = st.y + tp * w.ax - tr * w.sd * TR;
      w.susp += (clamp(wh[i] - plane, -0.07, 0.07) - w.susp) * a;
      w.pivot.position.y = RW + w.susp - bodyOff * 0.15;
      w.pivot.rotation.y = w.front ? st.steer : 0;
      w.spin.rotation.z = w.sd > 0 ? -st.spin : st.spin;
    });
    sw.rotation.z = -st.steer * 7.5;
  }
  function lightsUpd() {
    const on = driving,
      nk = night;
    M.drl.emissiveIntensity = on ? 2.2 + 3 * nk : 0.0;
    M.head.emissiveIntensity = on ? 0.15 + 2.5 * nk : 0;
    M.proj.emissiveIntensity = on ? 0.3 + 4 * nk : 0;
    M.tail.emissiveIntensity = on ? (0.6 + 2.2 * nk) * (brakeK ? 2.6 : 1) : 0.05;
    M.rev.emissiveIntensity = on && gear == 'R' ? 3 : 0;
    const hl = on && nk > 0.05 ? 260 * nk : 0;
    for (const L of lights) L.intensity = hl;
    tailGlow.intensity = on ? (0.4 + (brakeK ? 1.6 : 0)) * nk : 0;
  }
  const EYE = [
    new V3(-0.5, 1.23, -0.38), // cabin (ghế lái)
    new V3(1.0, 1.3, 0), // nắp capo
  ];
  function camera(dt, cam) {
    group.updateMatrixWorld(true);
    lookT = Math.max(0, lookT - dt);
    if (lookT <= 0 && Math.abs(st.v) > 1) {
      const d = 1 - Math.exp(-dt * 2.2);
      yawOff -= yawOff * d;
      pitchOff -= pitchOff * d;
    }
    if (camMode == 0) {
      // góc thứ ba sau xe: máy quay trễ theo hướng xe, giữ trên mặt đất
      let dy = st.yaw - camYaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      camYaw += dy * (1 - Math.exp(-dt * 4));
      const ang = camYaw + yawOff,
        dist = 6.4,
        h = 2.25 + pitchOff * 3;
      _v.set(st.x - Math.cos(ang) * dist, st.y + h, st.z + Math.sin(ang) * dist);
      if (snap) camPos.copy(_v);
      else camPos.lerp(_v, 1 - Math.exp(-dt * 10));
      snap = false;
      const g = walker.groundAt(camPos.x, camPos.z, st.y + 2) + 0.6;
      if (camPos.y < g) camPos.y = g;
      _t.set(st.x + Math.cos(st.yaw) * 1.2, st.y + 1.25, st.z - Math.sin(st.yaw) * 1.2);
      _m.lookAt(camPos, _t, THREE.Object3D.DEFAULT_UP);
      _q.setFromRotationMatrix(_m);
      _v.copy(camPos);
    } else {
      body.updateMatrixWorld(true);
      _v.copy(EYE[camMode - 1]).applyMatrix4(body.matrixWorld);
      body.getWorldQuaternion(_q2);
      _e.set(pitchOff + (camMode == 2 ? -0.1 : -0.06), -Math.PI / 2 + yawOff, 0, 'YXZ');
      _q.setFromEuler(_e);
      _q.premultiply(_q2);
      camPos.copy(_v);
    }
    const near = camMode == 0 ? 0.1 : 0.03;
    if (cam.near != near) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    if (trans) {
      trans.t += dt / 0.7;
      const f = THREE.MathUtils.smootherstep(Math.min(1, trans.t), 0, 1);
      cam.position.lerpVectors(trans.from, _v, f);
      cam.quaternion.slerpQuaternions(trans.q, _q, f);
      if (trans.t >= 1) trans = null;
    } else {
      cam.position.copy(_v);
      cam.quaternion.copy(_q);
    }
  }

  settle();
  pose(0);
  placePed(true);
  lightsUpd();

  /** mỗi khung hình; trả về true nếu đang lái (khi đó không cập nhật người đi bộ) */
  function update(dt, cam, busy) {
    const E = wantE,
      C = wantC;
    wantE = wantC = false;
    // mặt cầu (sàn đi bộ) chỉ có sau khi dựng vật dựng thêm: đặt xe lên khi đã có
    if (!settled && !driving) {
      settle();
      if (settled) {
        pose(0);
        placePed(true);
      }
    }
    if (!walker.active) {
      if (driving) abort(cam);
      setHint('');
      return false;
    }
    if (!driving) {
      // người đi bộ lại gần xe?
      const dx = cam.position.x - st.x,
        dz = cam.position.z - st.z,
        lx = dx * Math.cos(st.yaw) - dz * Math.sin(st.yaw),
        lz = dx * Math.sin(st.yaw) + dz * Math.cos(st.yaw),
        near = !busy && Math.abs(lx) < L2 + 1.4 && Math.abs(lz) < W2 + 1.5 && Math.abs(cam.position.y - 1.7 - st.y) < 1.6;
      setHint(near ? 'Nhấn E để lên xe VinFast' : '');
      if (near && E) enter(cam);
      else return false;
    }
    if (E && !trans) {
      if (exit(cam)) return false;
      setHint(Math.abs(st.v) > 1.5 ? 'Dừng xe để xuống' : 'Không có chỗ xuống xe ở đây');
      setTimeout(() => setHint(''), 1200);
    }
    if (C) {
      camMode = (camMode + 1) % 3;
      yawOff = pitchOff = 0;
      snap = true;
    }
    // FPS thấp: chia nhỏ bước vật lý (≤ 1/30 s) để vẫn đúng thời gian thực
    for (let r = Math.min(dt, 0.25); r > 1e-5; r -= 1 / 30) physics(Math.min(r, 1 / 30));
    pose(dt);
    lightsUpd();
    camera(dt, cam);
    updHud();
    drawScreens(Math.round(Math.abs(st.v) * 3.6), gear, true);
    bump *= Math.exp(-dt * 6);
    return true;
  }
  function abort(cam) {
    driving = false;
    hb = true;
    st.v = 0;
    trans = null;
    hudEl.hidden = true;
    hud.classList && hud.classList.remove('driving');
    document.body.classList.remove('driving');
    placePed(true);
    lightsUpd();
    drawScreens(0, 'P', false);
    if (cam) {
      cam.near = 0.5;
      cam.updateProjectionMatrix();
    }
  }

  return {
    group,
    update,
    abort: () => abort(null),
    setNight(k) {
      night = k;
      lightsUpd();
    },
    get driving() {
      return driving;
    },
    /** cho bản đồ nhỏ */
    pose: () => ({ x: st.x, y: st.y + 1.7, z: st.z, dx: Math.cos(st.yaw), dz: -Math.sin(st.yaw) }),
    marker: () => ({ x: st.x, z: st.z, yaw: st.yaw }),
    /** cho âm thanh */
    audio: () => ({ on: driving ? 1 : 0, speed: Math.abs(st.v), throttle, brake: brakeK, surf, bump, door, hb: hb ? 1 : 0 }),
    /** (debug) */
    state: () => ({ ...st, driving, camMode, surf, gear, blk, wh: [...wh] }),
    teleport(x, z, yaw = st.yaw) {
      st.x = x;
      st.z = z;
      st.yaw = yaw;
      st.v = 0;
      settle();
      pose(0);
      if (!driving) placePed(true);
    },
    setCam: (m) => (camMode = m),
    keys,
  };
}

function arcPath(cx, cy, r, a0, a1) {
  const p = (a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0, y0] = p(a0),
    [x1, y1] = p(a1);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 1 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}
