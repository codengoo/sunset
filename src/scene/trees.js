/* Bộ sinh cây thủ tục: thân -> cành -> nhánh con, cụm lá gắn ở đầu nhánh.
 * Mỗi loài trả về { wood, leaf } (BufferGeometry, gốc tại 0,0,0, trục +Y). Dùng cho InstancedMesh. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, rngKit } from './rng.js';
import { tex } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(),
  _q2 = new THREE.Quaternion(),
  _v = new THREE.Vector3();

function colorize(g, c) {
  const n = g.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
/** UV vỏ cây theo mét: quanh thân lặp theo chu vi, dọc thân lặp theo chiều dài (texture ~0.9m) */
const BARK_TILE = 0.9;
function barkUV(g, r, len) {
  const uv = g.attributes.uv,
    ku = Math.max(1, Math.round((2 * Math.PI * r) / BARK_TILE)),
    kv = len / BARK_TILE;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ku, uv.getY(i) * kv);
}
/** Đoạn thân/cành hình nón cụt từ a tới b */
function seg(a, b, ra, rb, radial, col) {
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(rb, ra, len, radial, 1, true);
  barkUV(g, (ra + rb) / 2, len);
  g.translate(0, len / 2, 0);
  _q.setFromUnitVectors(UP, _v.copy(b).sub(a).normalize());
  g.applyQuaternion(_q);
  g.translate(a.x, a.y, a.z);
  return colorize(g.toNonIndexed(), col);
}
/** Màu đỉnh vỏ cây: chỉ giữ sắc độ của màu loài (pha 30% vào trắng) để texture vỏ không bị nhân tối */
function barkTint(hex) {
  const c = new THREE.Color(hex),
    m = Math.max(c.r, c.g, c.b, 1e-4);
  c.multiplyScalar(1 / m);
  return new THREE.Color(1, 1, 1).lerp(c, 0.3);
}
/** Ống liên tục qua các điểm `pts` (bán kính `rads`): mỗi điểm một vòng đỉnh, hai đoạn kề nhau dùng chung vòng nên
 * không hở ở chỗ gập. Hệ trục vòng chuyển song song dọc ống (không xoắn). `bump(i, ang)` (tuỳ chọn) nhân bán kính
 * (gốc loe / rễ nổi). UV: u quanh thân lặp theo chu vi thật, v theo chiều dài cung (mét / tile). */
function tube(pts, rads, radial, col, tile, bump) {
  const n = pts.length,
    T = [],
    N = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)],
      b = pts[Math.min(n - 1, i + 1)];
    T.push(new THREE.Vector3().subVectors(b, a).normalize());
  }
  N.push(perp(T[0], 0));
  for (let i = 1; i < n; i++) {
    const v = N[i - 1].clone().addScaledVector(T[i], -N[i - 1].dot(T[i]));
    N.push(v.lengthSq() > 1e-8 ? v.normalize() : perp(T[i], 0));
  }
  let rAvg = 0;
  for (const r of rads) rAvg += r / n;
  const ku = Math.max(1, Math.round((2 * Math.PI * rAvg) / tile)),
    pos = [],
    uv = [],
    idx = [];
  let s = 0;
  const B = new THREE.Vector3(),
    q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    if (i) s += pts[i].distanceTo(pts[i - 1]);
    B.crossVectors(T[i], N[i]);
    for (let j = 0; j <= radial; j++) {
      const ang = (j / radial) * Math.PI * 2,
        r = rads[i] * (bump ? bump(i, ang) : 1);
      q.copy(pts[i])
        .addScaledVector(N[i], Math.cos(ang) * r)
        .addScaledVector(B, Math.sin(ang) * r);
      pos.push(q.x, q.y, q.z);
      uv.push((j / radial) * ku, s / tile);
    }
  }
  const W = radial + 1;
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * W + j,
        b = a + 1,
        c = a + W,
        d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // nối mượt pháp tuyến ở đường may (đỉnh j=0 và j=radial trùng chỗ)
  const nr = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    const a = i * W,
      b = a + radial;
    q.set(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
    nr.setXYZ(a, q.x, q.y, q.z);
    nr.setXYZ(b, q.x, q.y, q.z);
  }
  return colorize(g.toNonIndexed(), col);
}
/** Thẻ lá: gốc ở `base`, trải theo trục `axis` (thân nhánh của thẻ là trục Y hoặc X của texture) */
function card(base, axis, roll, w, h, alongX, col) {
  const g = new THREE.PlaneGeometry(alongX ? h : w, alongX ? w : h);
  if (alongX) g.translate(h / 2, 0, 0);
  else g.translate(0, h / 2, 0);
  _q.setFromUnitVectors(alongX ? new THREE.Vector3(1, 0, 0) : UP, axis);
  _q2.setFromAxisAngle(axis, roll);
  g.applyQuaternion(_q2.multiply(_q));
  g.translate(base.x, base.y, base.z);
  return colorize(g, col);
}
/** Pháp tuyến "tán cầu" cho thẻ lá: sáng mềm như một khối, tối dần vào trong (AO giả) */
function crownNormals(g, c, R, upBias = 0.35) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    col = g.attributes.color;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i).sub(c).divideScalar(R);
    const d = Math.min(1, _v.length());
    _v.y = _v.y * 0.6 + upBias;
    _v.normalize();
    n.setXYZ(i, _v.x, _v.y, _v.z);
    if (col) {
      const k = 0.55 + 0.45 * d;
      col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
    }
  }
}
function perp(d, az) {
  const a = Math.abs(d.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0);
  const p1 = new THREE.Vector3().crossVectors(d, a).normalize(),
    p2 = new THREE.Vector3().crossVectors(d, p1).normalize();
  return p1.multiplyScalar(Math.cos(az)).addScaledVector(p2, Math.sin(az));
}

/* ---------- Texture ---------- */
let TEX = null;
export function treeTextures() {
  if (TEX) return TEX;
  const K = rngKit(mulberry32(91));
  // nhánh lá rộng: cuống ở đáy giữa, lá mọc so le hai bên, lá ngọn
  const sprig = (small) =>
    tex(128, 256, (g) => {
      g.lineCap = 'round';
      g.strokeStyle = '#4a3a22';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(64, 256);
      g.quadraticCurveTo(60, 140, 64, 24);
      g.stroke();
      const N = small ? 22 : 13;
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1),
          y = 236 - t * 206,
          side = i % 2 ? 1 : -1,
          L = (small ? 20 : 34) * (0.55 + 0.6 * Math.sin(Math.PI * (0.15 + t * 0.8))),
          a = side * (0.9 - t * 0.5) - Math.PI / 2;
        for (let k = 0; k < (small ? 2 : 1); k++) {
          g.save();
          g.translate(64 + side * 3, y - k * 6);
          g.rotate(a + K.r(-0.25, 0.25) + Math.PI / 2);
          g.fillStyle = `hsl(${K.r(84, 116)},${K.r(38, 62)}%,${K.r(22, 40)}%)`;
          g.beginPath();
          g.ellipse(0, -L * 0.5, L * 0.38, L * 0.62, 0, 0, 6.283);
          g.fill();
          g.strokeStyle = 'rgba(255,255,210,.22)';
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(0, -L * 1.05);
          g.stroke();
          g.restore();
        }
      }
      g.fillStyle = `hsl(100,50%,30%)`;
      g.beginPath();
      g.ellipse(64, 24, small ? 9 : 14, small ? 14 : 22, 0, 0, 6.283);
      g.fill();
    });
  // cành kim: cuống chạy theo trục X từ mép trái
  // cành kim: cuống chính theo trục X, nhiều nhánh con xòe hình bầu dục, kim ngắn dày
  const needles = tex(256, 128, (g) => {
    g.lineCap = 'round';
    const needle = (x, y, a, L) => {
      g.strokeStyle = `hsl(${K.r(92, 130)},${K.r(28, 48)}%,${K.r(13, 30)}%)`;
      g.lineWidth = K.r(1.2, 2);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
      g.stroke();
    };
    const stem = [];
    for (let x = 0; x <= 246; x += 2) stem.push([x, 64 + Math.sin(x * 0.02) * 3]);
    // nền mờ hình bầu dục (nhiều chấm nhỏ, mép lởm chởm): giữ độ phủ khi texture thu nhỏ ở xa
    for (let i = 0; i < 900; i++) {
      const x = K.r(4, 244),
        t = x / 248,
        half = 52 * Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))) + 4,
        y = 64 + K.r(-1, 1) * half * 0.85;
      g.fillStyle = `hsl(${K.r(100, 125)},${K.r(28, 42)}%,${K.r(10, 18)}%)`;
      g.beginPath();
      g.arc(x, y, K.r(2, 4.5), 0, 6.283);
      g.fill();
    }
    // nhánh con
    for (let i = 0; i < 22; i++) {
      const t = K.r(0.05, 0.95),
        [sx, sy] = stem[Math.floor(t * (stem.length - 1))],
        side = i % 2 ? 1 : -1,
        half = 50 * Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 1, 2))) + 6, // biên bầu dục
        a = side * K.r(0.5, 0.95),
        L = half * K.r(0.75, 1.05);
      g.strokeStyle = '#3d2c1c';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(sx, sy);
      g.lineTo(sx + Math.cos(a) * L, sy + Math.sin(a) * L);
      g.stroke();
      for (let u = 0; u < L; u += 2.2) {
        const px = sx + Math.cos(a) * u,
          py = sy + Math.sin(a) * u,
          nl = 9 * (1 - (u / L) * 0.5);
        needle(px, py, a + 0.9 + K.r(-0.2, 0.2), nl);
        needle(px, py, a - 0.9 + K.r(-0.2, 0.2), nl);
      }
    }
    g.strokeStyle = '#3b2a1c';
    g.lineWidth = 2.6;
    g.beginPath();
    stem.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    for (const [x, y] of stem) if (x % 4 == 0) {
      needle(x, y, -1.2 + K.r(-0.3, 0.3), 11);
      needle(x, y, 1.2 + K.r(-0.3, 0.3), 11);
    }
  });
  const frond = tex(128, 512, (g) => {
    for (let y = 8; y < 500; y += 7) {
      const L = (1 - Math.abs(y / 512 - 0.42) * 1.55) * 58 + 4;
      for (const s of [-1, 1]) {
        g.strokeStyle = `hsl(${K.r(80, 100)},${K.r(40, 58)}%,${K.r(20, 34)}%)`;
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(64, y);
        g.quadraticCurveTo(64 + s * L * 0.45, y + 5, 64 + s * L, y + 26);
        g.stroke();
      }
    }
    g.strokeStyle = '#6b7a3a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(64, 0);
    g.lineTo(64, 510);
    g.stroke();
  });
  TEX = { sprig: sprig(false), small: sprig(true), needles, frond };
  return TEX;
}

/* ---------- Cây lá rộng (đệ quy phân nhánh) ----------
 * P: { trunk, r0, depth, kids:[[min,max]..], spread:[rad..], ratio, radRatio, up, bend, trunkFrom,
 *      leaf, cards, leafUp, bark, stems?, noLeaves? } */
export function broadleaf(P, q, seed) {
  const K = rngKit(mulberry32(seed)),
    wood = [],
    tips = [];
  // số cạnh quanh ống theo cấp cành (thân nhiều cạnh nhất để vân vỏ và rễ tròn trịa khi nhìn gần)
  const RADIAL = [
      [6, 4, 3, 3],
      [10, 6, 4, 3],
      [14, 8, 5, 4],
    ][q],
    bark = barkTint(P.bark || 0x4a3626);
  const extraKids = q == 2 ? 1 : 0,
    fewer = q == 0 ? 1 : 0,
    tile = P.barkTile || 1.5; // Japanese Camphor Bark: mẫu ~1.8m, lặp 1.5m cho vân rõ
  function grow(start, dir, len, rad, depth, sunk = 0) {
    const last = depth == P.depth,
      nSeg = depth == 0 ? 4 : last ? 1 : 2,
      ground = start.y < 0.01; // thân mọc từ đất: gốc loe + rễ nổi
    let p = start.clone(),
      r = rad;
    const d = dir.clone().normalize(),
      d0 = d.clone(),
      pts = [p.clone()],
      rads = [r];
    for (let i = 0; i < nSeg; i++) {
      d.x += K.r(-1, 1) * P.bend;
      d.z += K.r(-1, 1) * P.bend;
      d.y += K.r(-0.5, 0.5) * P.bend + (depth ? P.up : 0.05);
      d.normalize();
      const np = p.clone().addScaledVector(d, len / nSeg),
        nr = Math.max(0.012, rad * (1 - ((i + 1) / nSeg) * 0.55));
      p = np;
      r = nr;
      pts.push(p.clone());
      rads.push(r);
    }
    // ống liền: làm mượt đường tâm (Catmull-Rom) để chỗ gập không gãy khúc
    const sub = depth == 0 ? 3 : last ? 1 : 2,
      curve = new THREE.CatmullRomCurve3(pts),
      tp = [],
      tr = [];
    const m = nSeg * sub;
    for (let i = 0; i <= m; i++) {
      const f = (i / m) * nSeg,
        i0 = Math.min(nSeg - 1, Math.floor(f));
      tp.push(curve.getPoint(i / m));
      tr.push(rads[i0] + (rads[i0 + 1] - rads[i0]) * (f - i0));
    }
    // gốc cành: thêm một vòng nhỏ chôn trong lõi cành mẹ, để chỗ tách liền mà vòng không lòi ra ngoài
    if (sunk) {
      tp.unshift(tp[0].clone().addScaledVector(d0, -sunk));
      tr.unshift(rad * 0.45);
    }
    let bump = null;
    if (ground) {
      // vài vòng dày ở gốc: loe theo hàm mũ, cắm xuống đất 0.35m để không hở chân
      const r0 = rad,
        hs = [0.12, 0.3, 0.6, 1.0, 1.6].map((k) => k * r0).filter((h) => h < tp[1].y * 0.9);
      const extra = hs.map((h) => {
        const k = h / tp[1].y;
        return tp[0].clone().lerp(tp[1], k);
      });
      tp.splice(1, 0, ...extra);
      tr.splice(1, 0, ...extra.map(() => r0));
      tp.unshift(tp[0].clone().add(new THREE.Vector3(0, -0.35, 0)));
      tr.unshift(r0);
      const nRoot = K.i(4, 6),
        ph = K.r(0, 6.283),
        flare = tp.map((v) => Math.exp(-Math.max(0, v.y) / (r0 * 0.9))),
        rootW = Array.from({ length: nRoot }, () => K.r(0.6, 1.2));
      for (let i = 0; i < tr.length; i++) tr[i] *= 1 + 0.5 * flare[i];
      bump = (i, ang) => {
        const f = flare[i];
        if (f < 0.02) return 1;
        const a = ((ang + ph) / 6.283) * nRoot,
          k = Math.floor(a),
          c = Math.cos((a - k - 0.5) * Math.PI); // 1 ở giữa mỗi rễ, 0 ở khe giữa hai rễ
        return 1 + f * (0.65 * rootW[k % nRoot] * Math.pow(Math.max(0, c), 3) - 0.12);
      };
    }
    // đầu cành khép lại thành chóp nhỏ (không hở miệng ống)
    if (last) {
      tp.push(p.clone().addScaledVector(d, r * 1.5));
      tr.push(r * 0.15);
    }
    wood.push(tube(tp, tr, RADIAL[Math.min(3, depth)], bark, tile, bump));
    if (last) {
      tips.push({ p, d: d.clone() });
      return;
    }
    const [k0, k1] = P.kids[depth],
      n = Math.max(1, K.i(k0, k1) + (depth == P.depth - 1 ? extraKids - fewer : 0));
    for (let k = 0; k < n; k++) {
      const t = depth == 0 ? K.r(P.trunkFrom, 1) : K.r(0.35, 1),
        fi = t * nSeg,
        i0 = Math.min(nSeg - 1, Math.floor(fi)),
        f = fi - i0;
      const at = pts[i0].clone().lerp(pts[i0 + 1], f),
        rAt = rads[i0] + (rads[i0 + 1] - rads[i0]) * f;
      const az = (k / n) * 6.283 + K.r(-0.5, 0.5) + depth * 1.3,
        ang = P.spread[depth] * K.r(0.75, 1.25);
      const cd = d.clone().multiplyScalar(Math.cos(ang)).add(perp(d, az).multiplyScalar(Math.sin(ang)));
      cd.y += P.up * 0.5;
      cd.normalize();
      const clen = len * P.ratio * K.r(0.75, 1.2) * (depth == 0 ? 1.25 - 0.45 * (t - P.trunkFrom) / (1 - P.trunkFrom) : 1);
      // gốc cành bắt đầu ở trục cành mẹ (bán kính nhỏ hơn cành mẹ nên nằm gọn bên trong), thêm vòng chôn sâu hơn
      grow(at, cd, clen, Math.min(rAt * 0.85, rad * P.radRatio), depth + 1, rAt * 0.6);
    }
    // ngọn chính (cây dáng cao): tiếp tục thân
    if (depth == 0 && P.leader) grow(p, d, len * P.leader, r, 1);
  }
  const stems = P.stems || 1;
  for (let s = 0; s < stems; s++) {
    const d = stems > 1 ? perp(UP, (s / stems) * 6.283 + K.r(-0.3, 0.3)).multiplyScalar(K.r(0.35, 0.7)).add(UP) : new THREE.Vector3(K.r(-0.08, 0.08), 1, K.r(-0.08, 0.08));
    grow(new THREE.Vector3(), d, P.trunk * (stems > 1 ? K.r(0.7, 1.1) : 1), P.r0, stems > 1 ? 1 : 0);
  }
  const out = { wood: mergeGeometries(wood), leaf: null, height: 0 };
  out.wood.computeBoundingBox();
  out.height = out.wood.boundingBox.max.y;
  if (P.noLeaves || !tips.length) return out;

  // cụm lá gắn ở đầu nhánh
  const leaves = [],
    c = new THREE.Vector3();
  tips.forEach((t) => c.add(t.p));
  c.divideScalar(tips.length);
  let R = 0;
  tips.forEach((t) => (R = Math.max(R, t.p.distanceTo(c))));
  c.y -= R * 0.15;
  const cards = P.cards + (q == 2 ? 2 : q == 0 ? -1 : 0),
    sz = P.leaf * (q == 2 ? 0.85 : q == 0 ? 1.15 : 1);
  const lc = new THREE.Color();
  for (const t of tips) {
    for (let k = 0; k < cards; k++) {
      const ax = t.d
        .clone()
        .multiplyScalar(0.9)
        .add(new THREE.Vector3(K.r(-0.9, 0.9), K.r(-0.6, 0.7) + P.leafUp, K.r(-0.9, 0.9)))
        .normalize();
      const s = sz * K.r(0.8, 1.2),
        b = K.r(0.82, 1.08);
      lc.setRGB(b, b, b * K.r(0.92, 1.02));
      leaves.push(card(t.p.clone().addScaledVector(ax, -0.06 * s), ax, K.r(0, 6.283), s * 0.55, s, false, lc));
    }
  }
  out.leaf = mergeGeometries(leaves);
  crownNormals(out.leaf, c, R + sz);
  out.leaf.computeBoundingBox();
  out.height = Math.max(out.height, out.leaf.boundingBox.max.y);
  return out;
}

/* ---------- Cây lá kim: thân thẳng, cành mọc vòng dày đặc, lõi nón tối lấp khoảng trống ----------
 * P: { H, base, R, gap, per, droop, shape, r0, card, core } */
export function conifer(P, q, seed) {
  const K = rngKit(mulberry32(seed)),
    wood = [],
    leaves = [];
  const bark = new THREE.Color(0x3e2b1e),
    coreC = new THREE.Color(0.025, 0.06, 0.03),
    lc = new THREE.Color();
  const H = P.H,
    yb = H * P.base;
  // thân
  const tp = [0, 0.35, 0.7, 1].map((u) => new THREE.Vector3(K.r(-0.04, 0.04) * u, u * H, K.r(-0.04, 0.04) * u));
  tp.unshift(new THREE.Vector3(0, -0.3, 0));
  wood.push(tube(tp, [P.r0, P.r0, P.r0 * 0.7 + 0.02, P.r0 * 0.4 + 0.02, P.r0 * 0.1 + 0.02], [5, 6, 8][q], bark, BARK_TILE));
  // lõi nón (đặc, màu tối) để tán liền mạch, không thủng
  if (P.core) {
    const hc = (H - yb) * 0.94,
      g = new THREE.ConeGeometry(P.R * 0.42, hc, [6, 8, 12][q], 1, true);
    g.translate(0, yb + hc / 2 + 0.1, 0);
    wood.push(colorize(g.index ? g.toNonIndexed() : g, coreC));
  }
  const gap = P.gap * [1.35, 1, 0.75][q],
    per = Math.round(P.per * [0.8, 1, 1.25][q]),
    cross = 2;
  let w = 0;
  for (let y = yb; y < H - 0.3; y += gap * K.r(0.85, 1.15), w++) {
    const u = (y - yb) / (H - yb),
      rr = P.R * Math.pow(1 - u, P.shape) + 0.25;
    for (let j = 0; j < per; j++) {
      const az = (j / per) * 6.283 + w * 2.4 + K.r(-0.25, 0.25),
        droop = P.droop * (1 - u * 0.5) * K.r(0.7, 1.3);
      const dir = new THREE.Vector3(Math.cos(az), -droop, Math.sin(az)).normalize(),
        len = rr * K.r(0.85, 1.12);
      const base = new THREE.Vector3(0, y, 0),
        tip = base.clone().addScaledVector(dir, len);
      // cành gỗ chỉ dựng ở mức Cao (thẻ kim đã vẽ sẵn cuống), và ngắn hơn lớp kim để không lòi ra
      if (q == 2) wood.push(seg(base, base.clone().addScaledVector(dir, len * 0.7), 0.03 + 0.035 * (rr / P.R), 0.01, 3, bark));
      // thẻ kim dọc cành: mỗi vị trí 2 thẻ chéo nhau -> nhìn ngang hay từ trên đều kín
      const m = Math.max(1, Math.round(len / (P.card * [1.05, 0.9, 0.65][q])));
      for (let k = 0; k < m; k++) {
        const t = (k / m) * 0.85,
          at = base.clone().addScaledVector(dir, len * t),
          L = Math.min(P.card * K.r(0.85, 1.15), len * (1 - t) + 0.35);
        const ax = dir
          .clone()
          .add(new THREE.Vector3(K.r(-0.25, 0.25), -K.r(0.05, 0.3), K.r(-0.25, 0.25)))
          .normalize();
        for (const roll of cross == 2 ? [K.r(-0.3, 0.3), Math.PI / 2 + K.r(-0.4, 0.4)] : [K.r(-0.7, 0.7)]) {
          const b = K.r(0.85, 1.08);
          lc.setRGB(b, b, b);
          leaves.push(card(at, ax, roll, L * 0.55, L, true, lc));
        }
      }
    }
  }
  // ngọn
  for (let k = 0; k < 3; k++) {
    lc.setRGB(1, 1, 1);
    leaves.push(card(new THREE.Vector3(0, H - 1.1, 0), new THREE.Vector3(K.r(-0.08, 0.08), 1, K.r(-0.08, 0.08)).normalize(), (k / 3) * Math.PI, 0.6, 1.4, true, lc));
  }
  const leaf = mergeGeometries(leaves);
  // pháp tuyến hình nón hướng ra ngoài
  const p = leaf.attributes.position,
    n = leaf.attributes.normal,
    col = leaf.attributes.color;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      r = Math.hypot(x, z),
      u = Math.min(1, Math.max(0, (y - yb) / (H - yb))),
      rr = P.R * Math.pow(1 - u, P.shape) + 0.25;
    _v.set(x, 0.55 * r + 0.3, z).normalize();
    n.setXYZ(i, _v.x, _v.y, _v.z);
    const k = 0.5 + 0.5 * Math.min(1, r / rr);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
  return { wood: mergeGeometries(wood), leaf, height: H + 0.4 };
}

/* ---------- Dừa: thân cong, tàu lá rủ ---------- */
export function palm(P, q, seed) {
  const K = rngKit(mulberry32(seed));
  const H = P.H,
    top = new THREE.Vector3(P.lean, H, 0);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(P.lean * P.bow, H * 0.55, 0), top);
  const tr = new THREE.TubeGeometry(curve, [14, 24, 36][q], 0.24, [6, 8, 10][q], false);
  // UV thân dừa: dọc thân (u) lặp mỗi ~0.8m để thấy các vòng, quanh thân 1 lần
  {
    const uv = tr.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (H / 0.8), uv.getY(i));
  }
  const p = tr.attributes.position,
    c = [];
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, p.getY(i) / H)),
      pt = curve.getPoint(t),
      v = new THREE.Vector3().fromBufferAttribute(p, i);
    v.sub(pt)
      .multiplyScalar(1.15 - 0.5 * t)
      .add(pt);
    p.setXYZ(i, v.x, v.y, v.z);
    const b = 0.75 + 0.25 * Math.sin(v.y * 11);
    c.push(0.33 * b, 0.25 * b, 0.17 * b);
  }
  tr.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  tr.computeVertexNormals();
  const fr = [],
    n = P.fronds + (q == 2 ? 3 : q == 0 ? -2 : 0);
  for (let i = 0; i < n; i++) {
    const L = K.r(P.frond * 0.85, P.frond * 1.1),
      g = new THREE.PlaneGeometry(1.5, L, 2, [8, 12, 18][q]);
    const qq = g.attributes.position;
    const lift = K.r(0.2, 0.65);
    for (let j = 0; j < qq.count; j++) {
      const x = qq.getX(j),
        a = qq.getY(j) + L / 2,
        u = a / L;
      qq.setXYZ(j, x * (1 - u * 0.35), a * lift - u * u * L * 0.85 + Math.abs(x) * 0.35, a);
    }
    g.computeVertexNormals();
    g.rotateY((i / n) * 6.283 + K.r(-0.2, 0.2));
    g.translate(top.x, top.y, top.z);
    fr.push(g);
  }
  // cuống/búp ở ngọn che chỗ nối tàu lá
  const crown = new THREE.SphereGeometry(0.42, 8, 6);
  crown.scale(1, 0.8, 1);
  crown.translate(top.x, top.y - 0.15, top.z);
  colorize(crown, new THREE.Color(0.3, 0.27, 0.14));
  return { wood: mergeGeometries([tr, crown]), leaf: mergeGeometries(fr), height: H + 1 };
}
