/* Hải đăng leo được: thân bê tông rỗng sơn trắng / đỏ (Concrete Layers 02), lòng tháp trát vữa lộ đá (Plaster Stone Wall 01),
 * cầu thang xoắn bậc đá (Grey Stone Path) quanh cột giữa từ sàn trệt lên phòng đèn, vài ô cửa sổ hắt sáng,
 * phòng đèn kính + ban công lan can sắt gỉ (Rusty Metal 02), đèn quay về đêm.
 * Đứng trên đỉnh núi đảo chính: sân lát đá (Grey Stone Path) quanh chân, bó vỉa đá khối (Large Sandstone Blocks 01) + tường móng đá phiến (Castle Wall Slates)
 * xuống tới điểm thấp nhất của mặt đất dưới mép sân, lan can sắt gỉ chừa ba lối (miệng bậc hầm phía đông, hai đường mòn phía tây).
 * Kích thước / góc dùng chung trong route.js (LH) để va chạm, đường hầm và đường mòn khớp nhau. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LH, lhStep } from './route.js';
import { hAt } from './terrain.js';
import { stoneLook } from './paths.js';
import { WEATHERED, matte, pbrMat } from './props.js';
import { tunnelLight } from './tunnel.js';
import { natStoneMat, stepSlabs, stoneTint } from './natstone.js';
import { mulberry32, rngKit } from './rng.js';
import { addGrime, skirtCircle } from './groundgrime.js';
import { addLighthouseBeam } from './lhbeam.js';

const TAU = Math.PI * 2;
const { x: CX, z: CZ, yb, yt, yD, yS, RI, RC, R0, R1, RG, RB, RT, rise, dA, a0, N } = LH;
const wrap = (a) => ((a % TAU) + TAU) % TAU;
/** số bậc đá ngoài cửa (mỗi bậc 0.12 m) xuống mặt sân / mặt đất */
const OUT_STEPS = LH.yS != null ? Math.max(0, Math.round((yD - LH.yS) / 0.12)) : 3;
/** bán kính ngoài theo độ cao (thon dần lên đỉnh) */
const rOut = (y) => R0 + (R1 - R0) * THREE.MathUtils.clamp((y - yD) / (yt - yD), 0, 1);
/** khoảng cách ngang (theo tiếp tuyến) từ tia góc c tới điểm ở góc a bán kính r; âm/dương không quan trọng */
const tang = (a, c, r) => r * Math.sin(a - c);
const ahead = (a, c) => Math.cos(a - c) > 0;

/** Mặt trụ (không chỉ mục) qua danh sách góc `as` và độ cao `ys`; bỏ ô có tâm nằm trong lỗ `skip(a,y)`. */
function shell(rFn, as, ys, inward, skip, colFn, uvK) {
  const pos = [],
    uv = [],
    col = [],
    nor = [];
  const P = (a, y) => {
    const r = rFn(y);
    return [CX + Math.cos(a) * r, y, CZ + Math.sin(a) * r];
  };
  for (let j = 0; j < ys.length - 1; j++)
    for (let i = 0; i < as.length - 1; i++) {
      const a1 = as[i],
        a2 = as[i + 1],
        y1 = ys[j],
        y2 = ys[j + 1];
      if (skip && skip((a1 + a2) / 2, (y1 + y2) / 2)) continue;
      const q = [P(a1, y1), P(a2, y1), P(a2, y2), P(a1, y2)],
        u = [a1, a2, a2, a1].map((a) => (a * rFn((y1 + y2) / 2)) / uvK),
        v = [y1, y1, y2, y2].map((y) => y / uvK);
      const tri = inward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      const c = colFn ? colFn((y1 + y2) / 2) : [1, 1, 1];
      const aa = [a1, a2, a2, a1],
        sg = inward ? -1 : 1;
      for (const t of tri) {
        pos.push(...q[t]);
        uv.push(u[t], v[t]);
        col.push(...c);
        nor.push(sg * Math.cos(aa[t]), 0, sg * Math.sin(aa[t]));
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
/** Hình vành khuyên (mặt ngang hướng lên) từ góc aS dài aL */
function annulus(r0, r1, aS, aL, y, n, down = false) {
  const pos = [],
    uv = [];
  for (let i = 0; i < n; i++) {
    const b1 = aS + (aL * i) / n,
      b2 = aS + (aL * (i + 1)) / n;
    const q = [
      [r0, b1],
      [r1, b1],
      [r1, b2],
      [r0, b2],
    ].map(([r, a]) => [CX + Math.cos(a) * r, y, CZ + Math.sin(a) * r]);
    const tri = down ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const t of tri) {
      pos.push(...q[t]);
      uv.push(q[t][0] / 1.5, q[t][2] / 1.5);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
const fix = (g) => (g.index ? g.toNonIndexed() : g);
/** đặt hình học cục bộ (x ngang, y lên, z hướng ra ngoài tâm) tại góc a, bán kính r, độ cao y */
function atAngle(g, a, r, y) {
  g.rotateY(Math.PI / 2 - a);
  g.translate(CX + Math.cos(a) * r, y, CZ + Math.sin(a) * r);
  return fix(g);
}

export function addLighthouse(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group(),
    texSize = level == 'low' ? 512 : 1024;
  const segs = [],
    circles = [];

  /* ---- mặt ngoài: bê tông sơn trắng, 2 vành đỏ; lỗ cửa ra vào ---- */
  let yBase = 1e9;
  for (let a = 0; a < TAU; a += 0.2) yBase = Math.min(yBase, hAt(CX + Math.cos(a) * (R0 + 0.3), CZ + Math.sin(a) * (R0 + 0.3)));
  yBase -= 0.5;
  const { aDoor, doorW, doorH, aTun, aBal } = LH;
  const H = yt - yD;
  const bands = [
    [yD + H * 0.34, yD + H * 0.51],
    [yD + H * 0.71, yD + H * 0.82],
  ];
  // góc: lưới đều + mép cửa chính xác
  const angles = (r, edges) => {
    const as = [];
    for (let i = 0; i <= 64; i++) as.push((i / 64) * TAU);
    for (const [c, w] of edges) {
      const d = Math.asin(Math.min(0.99, w / r));
      as.push(wrap(c - d), wrap(c + d));
    }
    return [...new Set(as.map((a) => +a.toFixed(5)))].sort((p, q) => p - q);
  };
  const rows = (y0, y1, step, extra) => {
    const ys = [];
    for (let y = y0; y < y1; y += step) ys.push(y);
    ys.push(y1, ...extra.filter((y) => y > y0 && y < y1));
    return [...new Set(ys.map((y) => +y.toFixed(4)))].sort((p, q) => p - q);
  };
  const paint = { sat: 0.12, k: 1, moss: 0.05, rough: 0.8, env: 0.35 };
  const outerMat = matte(pbrMat('concrete_layers_02', texSize, 1, { vertexColors: true }), paint);
  outerMat.color.setRGB(3.2, 3.15, 3.0);
  const RED = [2.2 / 3.2, 0.2 / 3.15, 0.13 / 3.0];
  const doorSkip = (r) => (a, y) => y > yD - 0.01 && y < yD + doorH && Math.abs(tang(a, aDoor, r)) < doorW / 2 && ahead(a, aDoor);
  const outer = shell(
    rOut,
    angles(R0, [[aDoor, doorW / 2]]),
    rows(yBase, yt, 0.6, [yD, yD + doorH, ...bands.flat()]),
    false,
    doorSkip(R0),
    (y) => (bands.some(([p, q]) => y > p && y < q) ? RED : [1, 1, 1]),
    2,
  );
  const outerM = new THREE.Mesh(outer, outerMat);
  outerM.castShadow = outerM.receiveShadow = true;
  group.add(outerM);

  /* ---- lòng tháp: vữa trát lộ đá; lỗ cửa ra vào + lỗ hầm vòm ở tầng hầm ---- */
  const HW = 1.6,
    WALL_H = 2.2;
  const plaster = tunnelLight(
    matte(pbrMat('plaster_stone_wall_01', texSize, 1, { side: THREE.DoubleSide, color: 0xdfe3e6 }), { sat: 0.3, k: 1.2, rough: 0.9, env: 0.3 }),
    0.72,
  );
  const tunSkip = (a, y) => {
    if (!LH.tun || !ahead(a, aTun)) return false;
    const l = tang(a, aTun, RI);
    if (Math.abs(l) > HW + 0.02) return false;
    return y < yb + WALL_H + Math.sqrt(Math.max(0, HW * HW - l * l)) + 0.05;
  };
  const inner = shell(
    () => RI,
    angles(
      RI,
      LH.tun
        ? [
            [aDoor, doorW / 2],
            [aTun, HW],
          ]
        : [[aDoor, doorW / 2]],
    ),
    rows(yb - 0.5, yt, 0.4, [yD, yD + doorH, yb + WALL_H]),
    true,
    (a, y) => doorSkip(RI)(a, y) || tunSkip(a, y),
    null,
    1.6,
  );
  inner.deleteAttribute('color');
  const innerM = new THREE.Mesh(inner, plaster);
  innerM.receiveShadow = true;
  group.add(innerM);

  /* ---- lối cửa xuyên tường: hai má, lanh tô (vữa), sàn đá + bậc ngoài; cánh cửa gỗ mở vào trong ---- */
  const passage = [];
  {
    const len = R0 - RI + 0.25,
      mid = (RI + R0 + 0.25) / 2;
    for (const sd of [-1, 1]) passage.push(atAngle(new THREE.BoxGeometry(0.08, doorH + 0.1, len).translate(sd * (doorW / 2 + 0.04), doorH / 2, 0), aDoor, mid, yD));
    passage.push(atAngle(new THREE.BoxGeometry(doorW + 0.2, 0.12, len).translate(0, doorH + 0.06, 0), aDoor, mid, yD));
  }
  const pm = new THREE.Mesh(mergeGeometries(passage), plaster);
  group.add(pm);

  let tunFloor = null;
  /* ---- lối hầm nhánh xuyên tường (tầng hầm): ống vòm trát vữa từ mặt tường trong tới đầu ống hầm nhánh
   * (ống đá dừng ở 2.2m từ tâm, mặt tường trong cong nên hai bên chân vòm hở ~0.4m) + sàn đá liền ---- */
  if (LH.tun) {
    const TE = 2.3, // vượt đầu ống hầm (2.2m) một chút, lọt trong ống
      ux = Math.cos(aTun),
      uz = Math.sin(aTun),
      prof = [[HW, -0.05]];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      prof.push([Math.cos(a) * HW, WALL_H + Math.sin(a) * HW]);
    }
    prof.push([-HW, -0.05]);
    const per = [0];
    for (let i = 1; i < prof.length; i++) per.push(per[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
    const pos = [],
      uv = [],
      P = (al, l, h) => [CX + ux * al - uz * l, yb + h, CZ + uz * al + ux * l];
    for (let i = 0; i < prof.length - 1; i++) {
      const v = [i, i + 1].map((k) => {
        const [l, h] = prof[k],
          lk = l * 0.994, // lùi vào trong ống đá vài mm: không nhấp nháy chỗ chồng
          a0 = Math.min(TE, Math.sqrt(Math.max(0, RI * RI - l * l)) - 0.03);
        return { lk, h: h * 0.997, a0, p: per[k] };
      });
      if (v[0].a0 >= TE - 1e-3 && v[1].a0 >= TE - 1e-3) continue;
      const q = [P(v[0].a0, v[0].lk, v[0].h), P(TE, v[0].lk, v[0].h), P(TE, v[1].lk, v[1].h), P(v[1].a0, v[1].lk, v[1].h)],
        t = [
          [v[0].a0 / 1.6, v[0].p / 1.6],
          [TE / 1.6, v[0].p / 1.6],
          [TE / 1.6, v[1].p / 1.6],
          [v[1].a0 / 1.6, v[1].p / 1.6],
        ];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(...q[k]);
        uv.push(...t[k]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const sl = new THREE.Mesh(g, plaster);
    sl.receiveShadow = true;
    group.add(sl);
    tunFloor = atAngle(new THREE.BoxGeometry(2 * HW, 0.3, TE - (RI - 0.6)).translate(0, -0.154, 0), aTun, (TE + RI - 0.6) / 2, yb);
  }

  /* ---- bậc thang xoắn + sàn hầm + cột giữa: đá ---- */
  const stoneM = tunnelLight(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.35 }), texSize, 0.55, 0.45), 0.72);
  {
    // một bậc: lăng trụ hình quạt từ cột tới tường, dày 0.26m, góc dA (+ chồng 1.5°)
    const wedge = (() => {
      const r0 = RC - 0.02,
        r1 = RI + 0.02,
        d = dA + 0.026,
        n = 4,
        th = 0.26,
        pos = [];
      const pt = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
      const quad = (p, q, s, t) => pos.push(...p, ...q, ...s, ...p, ...s, ...t);
      for (let i = 0; i < n; i++) {
        const b1 = (d * i) / n,
          b2 = (d * (i + 1)) / n;
        quad(pt(r0, b1, 0), pt(r0, b2, 0), pt(r1, b2, 0), pt(r1, b1, 0)); // mặt trên
        quad(pt(r0, b1, -th), pt(r1, b1, -th), pt(r1, b2, -th), pt(r0, b2, -th)); // mặt dưới
        quad(pt(r1, b1, 0), pt(r1, b2, 0), pt(r1, b2, -th), pt(r1, b1, -th)); // sát tường
      }
      // mặt đứng (cổ bậc) ở đầu bậc
      quad(pt(r0, 0, 0), pt(r1, 0, 0), pt(r1, 0, -th), pt(r0, 0, -th));
      quad(pt(r0, d, -th), pt(r1, d, -th), pt(r1, d, 0), pt(r0, d, 0));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      return g;
    })();
    const steps = new THREE.InstancedMesh(wedge, stoneM, N),
      _m = new THREE.Matrix4(),
      _c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const a = a0 + i * dA;
      // hình quạt dựng theo góc +a (x=cos, z=sin) -> quay quanh Y một góc -a
      _m.makeRotationY(-a).setPosition(CX, lhStep(i), CZ);
      steps.setMatrixAt(i, _m);
      steps.setColorAt(i, _c.setHSL(0.08, 0.05, 0.66 + ((i * 37) % 10) / 50, THREE.SRGBColorSpace));
    }
    steps.castShadow = steps.receiveShadow = true;
    group.add(steps);
    const parts = [
      new THREE.CylinderGeometry(RC, RC + 0.05, yt + 1.0 - (yb - 0.3), 14).translate(CX, (yt + 1.0 + yb - 0.3) / 2, CZ),
      annulus(0, RI + 0.05, 0, TAU, yb, 24),
    ].map(fix);
    const sm = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.deleteAttribute('uv'), g.deleteAttribute('normal'), g.computeVertexNormals(), g))), stoneM);
    sm.receiveShadow = sm.castShadow = true;
    group.add(sm);
  }

  /* ---- sàn lối cửa + bậc ngoài cửa (đá) ---- */
  {
    const len = R0 - RI + 0.9,
      mid = (RI + R0 + 0.9) / 2 - 0.05;
    const g = [atAngle(new THREE.BoxGeometry(doorW + 0.9, 0.3, len).translate(0, -0.15, 0), aDoor, mid, yD), tunFloor].filter(Boolean);
    const m = new THREE.Mesh(mergeGeometries(g), stoneM);
    m.receiveShadow = true;
    group.add(m);
    // ba bậc đá ngoài cửa (mỗi bậc thấp 0.12m) xuống mặt đường mòn: mỗi bậc 2-3 phiến đá tự nhiên (natstone.js)
    const KN = rngKit(mulberry32(6061)),
      st = [];
    for (let k = 1; k <= OUT_STEPS; k++)
      for (const sg of stepSlabs(KN, { x: 0, z: 0, yaw: 0, w: doorW + 0.9, dep: 0.5, top: 0, th: 0.45, moss: 0.6, wear: 0.25, tint: stoneTint(KN, 0.64, 0.78) }))
        st.push(atAngle(sg, aDoor, R0 + 0.62 + 0.45 * k, yD - 0.12 * k));
    const sm = new THREE.Mesh(mergeGeometries(st), natStoneMat(texSize));
    sm.receiveShadow = sm.castShadow = true;
    group.add(sm);
  }

  /* ---- sắt gỉ: sàn phòng đèn + ban công, lan can, khung kính, mái, khung cửa sổ ---- */
  const iron = matte(pbrMat('rusty_metal_02', 512, 1, { side: THREE.DoubleSide }), { sat: 0.3, k: 0.42, rough: 0.6, env: 0.35 });
  const ironParts = [];
  const aHoleS = a0 + (N - LH.hole) * dA,
    aHoleE = a0 + N * dA;
  {
    // sàn: phần trong lòng tháp chừa lỗ cầu thang, vành ngoài tới mép ban công
    ironParts.push(annulus(RC, RI + 0.02, aHoleE, TAU - (aHoleE - aHoleS), yt, 40));
    ironParts.push(annulus(RI, RB, 0, TAU, yt, 64));
    ironParts.push(annulus(R1 - 0.05, RB, 0, TAU, yt - 0.2, 64, true));
    ironParts.push(new THREE.CylinderGeometry(RB, RB, 0.2, 64, 1, true).translate(CX, yt - 0.1, CZ));
    // lan can ban công: cột + 2 tay vịn
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      ironParts.push(new THREE.CylinderGeometry(0.03, 0.03, 1.05, 5).translate(CX + Math.cos(a) * (RB - 0.08), yt + 0.52, CZ + Math.sin(a) * (RB - 0.08)));
    }
    for (const [y, t] of [
      [yt + 1.05, 0.045],
      [yt + 0.55, 0.025],
    ])
      ironParts.push(new THREE.TorusGeometry(RB - 0.08, t, 6, 72).rotateX(Math.PI / 2).translate(CX, y, CZ));
    // giằng đỡ ban công dưới sàn
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      ironParts.push(atAngle(new THREE.BoxGeometry(0.08, 0.08, 1.25).rotateX(-0.7).translate(0, -0.55, 0), a, R1 + 0.4, yt));
    }
    // khung kính phòng đèn: cột, vòng trên / dưới, khung cửa ban công
    for (let i = 0; i < 12; i++) {
      const a = aBal + (i / 12) * TAU + TAU / 24;
      ironParts.push(new THREE.BoxGeometry(0.07, 2.4, 0.07).translate(CX + Math.cos(a) * RG, yt + 1.2, CZ + Math.sin(a) * RG));
    }
    for (const sd of [-1, 1]) ironParts.push(atAngle(new THREE.BoxGeometry(0.09, 2.4, 0.09).translate(sd * 0.48, 1.2, 0), aBal, RG, yt));
    for (const y of [yt + 0.05, yt + 2.4]) ironParts.push(new THREE.TorusGeometry(RG, 0.05, 6, 48).rotateX(Math.PI / 2).translate(CX, y, CZ));
    ironParts.push(new THREE.ConeGeometry(RG + 0.35, 1.8, 24, 1, true).translate(CX, yt + 2.4 + 0.9, CZ));
    ironParts.push(new THREE.CylinderGeometry(0.22, 0.3, 0.5, 10).translate(CX, yt + 4.4, CZ));
    ironParts.push(new THREE.SphereGeometry(0.28, 12, 8).translate(CX, yt + 4.85, CZ));
  }

  /* ---- tay vịn sắt xoắn dọc tường trong (cao 0.9m trên mũi bậc) + giá đỡ mỗi 4 bậc ---- */
  {
    const rr = RI - 0.09,
      pts = [];
    for (let i = 0; i <= (N - 1) * 3; i++) {
      const u = i / 3,
        a = a0 + (u + 0.5) * dA;
      pts.push(new THREE.Vector3(CX + Math.cos(a) * rr, lhStep(0) + u * LH.rise + 0.92, CZ + Math.sin(a) * rr));
    }
    ironParts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), (N - 1) * 3, 0.025, 6, false));
    for (let i = 0; i < N; i += 4) {
      const a = a0 + (i + 0.5) * dA;
      ironParts.push(atAngle(new THREE.BoxGeometry(0.03, 0.03, 0.12), a, RI - 0.04, lhStep(i) + 0.92));
    }
  }

  /* ---- cửa sổ: khung sắt; trong: ô sáng (ánh trời), ngoài: kính tối ---- */
  const winIn = [],
    winOut = [];
  const windows = [];
  for (let t = 1.5; t < N / LH.per - 1; t += 1.5) {
    const a = a0 + t * TAU,
      i = Math.round(t * LH.per),
      y = lhStep(Math.min(N - 1, i)) + 1.45;
    if (Math.abs(Math.sin((a - aDoor) / 2)) < 0.25) continue;
    windows.push({ a, y });
    winIn.push(atAngle(new THREE.PlaneGeometry(0.5, 0.95).rotateY(Math.PI), a, RI - 0.015, y));
    const ro = rOut(y);
    winOut.push(atAngle(new THREE.PlaneGeometry(0.55, 1.0), a, ro + 0.02, y));
    for (const r of [RI - 0.03, ro + 0.04]) {
      const fr = [
        new THREE.BoxGeometry(0.06, 1.05, 0.05).translate(-0.29, 0, 0),
        new THREE.BoxGeometry(0.06, 1.05, 0.05).translate(0.29, 0, 0),
        new THREE.BoxGeometry(0.64, 0.06, 0.05).translate(0, 0.5, 0),
        new THREE.BoxGeometry(0.7, 0.08, 0.12).translate(0, -0.52, 0),
        new THREE.BoxGeometry(0.04, 1.0, 0.04),
      ];
      for (const g of fr) ironParts.push(atAngle(g, a, r, y));
    }
  }
  const im = new THREE.Mesh(
    mergeGeometries(
      ironParts.map((g) => {
        g = fix(g);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        return g;
      }),
    ),
    iron,
  );
  im.castShadow = true;
  im.receiveShadow = true;
  group.add(im);
  const winInM = new THREE.Mesh(mergeGeometries(winIn), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.9, 0.95), fog: false }));
  const winOutMat = new THREE.MeshStandardMaterial({ color: 0x1c2630, roughness: 0.15, metalness: 0.4, emissive: 0xffc070, emissiveIntensity: 0 });
  const winOutM = new THREE.Mesh(mergeGeometries(winOut), winOutMat);
  group.add(winInM, winOutM);

  /* ---- cánh cửa gỗ (Raw Plank Wall) mở hé vào trong + bản lề ---- */
  {
    const doorMat = matte(pbrMat('raw_plank_wall', texSize, 1), { ...WEATHERED, sat: 0.45 });
    doorMat.color.setRGB(0.75, 0.55, 0.4);
    const dg = new THREE.BoxGeometry(doorW - 0.08, doorH - 0.06, 0.08),
      duv = dg.attributes.uv;
    for (let i = 0; i < duv.count; i++) duv.setXY(i, duv.getX(i) * 0.6, duv.getY(i) * 1.1);
    // bản lề ở mép trái (nhìn từ ngoài), cánh mở 100° áp vào má cửa phía trong
    dg.translate((doorW - 0.08) / 2, (doorH - 0.06) / 2, 0);
    dg.rotateY(-1.75);
    dg.translate(-doorW / 2 + 0.05, 0, 0);
    const door = new THREE.Mesh(atAngle(dg, aDoor, RI + 0.08, yD), doorMat);
    door.castShadow = true;
    group.add(door);
  }

  /* ---- kính phòng đèn (chừa cửa ra ban công) ---- */
  {
    const gap = Math.asin(0.5 / RG);
    const g = new THREE.CylinderGeometry(RG, RG, 2.35, 48, 1, true, Math.PI / 2 - aBal - TAU + gap, TAU - 2 * gap).translate(CX, yt + 1.2, CZ);
    const glass = new THREE.MeshStandardMaterial({ color: 0xbfd6e0, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.22, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false });
    group.add(new THREE.Mesh(g, glass));
  }

  /* ---- đèn: thân đèn trên cột giữa + cụm thấu kính quay, hai chùm sáng (về đêm) ---- */
  const lampMat = new THREE.MeshStandardMaterial({ color: 0x333, emissive: 0xffd27a, emissiveIntensity: 0 });
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.8, 16).translate(CX, yt + 1.45, CZ), lampMat);
  group.add(lamp);
  const rot = new THREE.Group();
  rot.position.set(CX, yt + 1.45, CZ);
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x8aa0a8, roughness: 0.1, metalness: 0.6, emissive: 0xffe0a0, emissiveIntensity: 0 });
  for (const sd of [-1, 1]) {
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.7, 0.62), lensMat);
    lens.position.x = sd * 0.52;
    rot.add(lens);
  }
  group.add(rot);
  moving(rot);
  // chùm sáng thể tích + vệt trên biển + loé (lhbeam.js)
  const beamFx = addLighthouseBeam(rot, group, { tower: { x: CX, z: CZ, r: R0 + 0.3, yTop: yt }, level });
  const beam = new THREE.PointLight(0xffc47a, 0, 140, 1.6);
  beam.position.set(CX, yt + 1.45, CZ);
  group.add(beam);

  /* ---- sân đá quanh chân tháp + tường móng + lan can ---- */
  const terrace = buildTerrace(group, texSize, iron, segs);

  scene.add(group);
  addGrime(group);
  skirtCircle('lighthouse', CX, CZ, RT + 0.05);

  /* ---- va chạm ---- */
  const ring = (r, n, fn) => {
    for (let i = 0; i < n; i++) {
      const a1 = (i / n) * TAU,
        a2 = ((i + 1) / n) * TAU,
        am = (a1 + a2) / 2;
      for (const o of fn(am))
        segs.push({ ax: CX + Math.cos(a1) * r, az: CZ + Math.sin(a1) * r, bx: CX + Math.cos(a2) * r, bz: CZ + Math.sin(a2) * r, r: 0.05, ...o });
    }
  };
  const near = (a, c, r, w) => Math.abs(tang(a, c, r)) < w && ahead(a, c);
  // vách trong: chừa cửa (ở tầng cửa) và hầm (ở tầng hầm); trên cùng mở cho phòng đèn
  ring(RI + 0.05, 40, (a) =>
    near(a, aDoor, RI, doorW / 2 + 0.1)
      ? [{ top: yD - 0.4 }, { bot: yD + 0.4, top: yt - 0.45 }]
      : LH.tun && near(a, aTun, RI, HW + 0.1)
        ? [{ bot: yb + 0.4, top: yt - 0.45 }]
        : [{ top: yt - 0.45 }],
  );
  // vách ngoài: chừa cửa ở mặt đất và lối hầm nhánh ở tầng hầm (hầm nhánh có vách riêng)
  ring(R0 + 0.08, 40, (a) =>
    near(a, aDoor, R0, doorW / 2 + 0.1)
      ? [{ top: yD - 0.4 }, { bot: yD + 0.6, top: yt - 1 }]
      : LH.tun && near(a, aTun, R0, HW + 0.1)
        ? [{ bot: yb + 2.6, top: yt - 1 }]
        : [{ top: yt - 1 }],
  );
  // vách kính phòng đèn: cung kín, chừa đúng cửa ban công rộng 1m
  {
    const gap = Math.asin(0.5 / RG),
      n = 40;
    for (let i = 0; i < n; i++) {
      const a1 = aBal + gap + ((TAU - 2 * gap) * i) / n,
        a2 = aBal + gap + ((TAU - 2 * gap) * (i + 1)) / n;
      segs.push({ ax: CX + Math.cos(a1) * RG, az: CZ + Math.sin(a1) * RG, bx: CX + Math.cos(a2) * RG, bz: CZ + Math.sin(a2) * RG, r: 0.05, bot: yt - 0.5, top: yt + 4 });
    }
  }
  // lan can ban công (cao 1.05m: không nhảy qua được)
  ring(RB - 0.08, 64, () => [{ bot: yt - 0.5, top: yt + 4 }]);
  // hai má lối cửa
  for (const sd of [-1, 1]) {
    const px = Math.cos(aDoor),
      pz = Math.sin(aDoor),
      qx = -pz * sd * (doorW / 2),
      qz = px * sd * (doorW / 2);
    segs.push({ ax: CX + px * RI + qx, az: CZ + pz * RI + qz, bx: CX + px * (R0 + 0.15) + qx, bz: CZ + pz * (R0 + 0.15) + qz, r: 0.05, top: yD + 2.3 });
  }
  circles.push({ x: CX, z: CZ, r: RC + 0.04 });

  /* ---- sàn khi đi bộ: bậc xoắn / sàn hầm / phòng đèn / ban công / lối cửa ---- */
  const zone = {
    floor(x, z, feet) {
      const dx = x - CX,
        dz = z - CZ,
        r = Math.hypot(dx, dz);
      if (r > RT + 2.2) return null;
      const a = Math.atan2(dz, dx);
      // lối cửa xuyên tường
      if (r > RI - 0.1 && r < R0 + 2.1 && Math.abs(tang(a, aDoor, r)) < (r > R0 + 0.3 ? doorW / 2 + 0.45 : doorW / 2 + 0.05) && ahead(a, aDoor) && Math.abs(feet - yD) < 1.2)
        return yD - 0.12 * THREE.MathUtils.clamp(Math.ceil((r - R0 - 0.84) / 0.45), 0, OUT_STEPS);
      // lối hầm nhánh xuyên tường ở tầng hầm: sàn liền bằng sàn tầng hầm (không lộ hố khoét địa hình)
      if (LH.tun && r > RI - 0.2 && r < R0 + 0.6 && feet < yb + 2.2 && ahead(a, aTun) && Math.abs(tang(a, aTun, r)) < HW + 0.1) return yb;
      // sân đá quanh chân tháp (+ bó vỉa mép sân, bậc đá ở các lối)
      if (r >= R0 - 0.05) {
        const t = terrace.floor(r, a, feet);
        if (t != null) return t;
      }
      if (r > RB + 0.1) return null;
      if (r > RI + 0.05) return feet > yt - 1 ? yt : null; // ban công (trong bề dày tường: va chạm chặn)
      const lim = feet + 0.4,
        u = wrap(a - a0) / dA,
        base = Math.floor(u);
      let best = yb;
      for (let i = base; i < N; i += LH.per) {
        const y = lhStep(i);
        if (y <= lim && y > best) best = y;
      }
      const inHole = wrap(a - aHoleS) < aHoleE - aHoleS;
      if (!inHole && yt <= lim) best = yt;
      return best;
    },
    ceil() {
      return 1e9;
    },
    /** khối đặc: bề dày tường tháp (trừ lối cửa, lối hầm), cột giữa, ngoài lan can ban công */
    block(x, z, feet) {
      const dx = x - CX,
        dz = z - CZ,
        r = Math.hypot(dx, dz);
      if (r > R0 + 0.3) return false;
      if (r < RC + 0.05) return feet < yt + 3;
      if (feet > yt - 0.6) return r > RB - 0.12 && r < RB + 0.4;
      if (feet < yb - 1.5 || r <= RI + 0.06 || r >= R0 - 0.05) return false;
      const a = Math.atan2(dz, dx);
      if (ahead(a, aDoor) && Math.abs(tang(a, aDoor, r)) < doorW / 2 && Math.abs(feet - yD) < 1.2) return false;
      if (LH.tun && ahead(a, aTun) && Math.abs(tang(a, aTun, r)) < HW && feet < yb + 2.2) return false;
      return true;
    },
  };

  let ang = 0;
  /** cam, wx (weather.params) không bắt buộc: thiếu cam thì bỏ qua chùm thể tích */
  function update(dt, night, cam, wx) {
    ang += dt * 0.55;
    rot.rotation.y = ang;
    const face = cam ? beamFx.update(dt, night, cam, wx) : 0;
    lampMat.emissiveIntensity = night * (6 + 10 * face);
    lensMat.emissiveIntensity = night * (3 + 6 * face);
    beam.intensity = night * 1800;
    winOutMat.emissiveIntensity = night * 0.6;
  }
  return { group, lamp, beam, colliders: { segs, circles }, zone, update, windows };
}

/* ---------------- sân đá quanh chân tháp ----------------
 * Mặt sân yS (cao hơn nền đỉnh 0.12 m), lát Grey Stone Path; bó vỉa đá rộng 0.3 m nhô +0.1 ở mép; tường móng đá phiến từ mặt sân xuống dưới
 * điểm thấp nhất của mặt đất quanh mép (móng bám địa hình). Ba lối ra (không bó vỉa, không lan can): miệng bậc đá lên từ hầm chính (đông)
 * và hai đường mòn lên đỉnh (sườn nam / tây bắc); lối nào đất thấp hơn sân > 0.18 m thì thêm bậc đá tự nhiên. */
const OPEN = [
  { a: 0, w: 1.75 }, // miệng rãnh bậc hầm chính (s0 = 4.6, rộng 3.2 m)
  { a: Math.atan2(5.2, 142.4 - 147.5), w: 1.15 }, // đường mòn đất (sườn nam)
  { a: Math.atan2(-3.9, 141.6 - 147.5), w: 1.25 }, // đường lát đá (sườn tây bắc)
];
const inOpen = (a, pad = 0) => OPEN.find((o) => Math.abs(tang(a, o.a, RT)) < o.w + pad && ahead(a, o.a));
function buildTerrace(group, texSize, iron, segs) {
  const CURB = 0.3,
    CY = 0.1, // bó vỉa: rộng, nhô
    NA = 144;
  const gEdge = (a) => {
    let g = 1e9;
    for (const r of [RT - 0.1, RT + 0.15, RT + 0.45]) g = Math.min(g, hAt(CX + Math.cos(a) * r, CZ + Math.sin(a) * r));
    return g;
  };
  let yLow = 1e9;
  for (let i = 0; i < NA; i++) yLow = Math.min(yLow, gEdge((i / NA) * TAU));
  const P = { pos: [], uv: [] },
    C = { pos: [], uv: [] },
    Wl = { pos: [], uv: [] };
  const quad = (D, q, uvq, flip) => {
    for (const t of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) D.pos.push(...q[t]), D.uv.push(...uvq[t]);
  };
  const W3 = (r, y, a) => [CX + Math.cos(a) * r, y, CZ + Math.sin(a) * r];
  const flat = (D, r0, r1, y, a1, a2) => {
    const q = [W3(r0, y, a1), W3(r1, y, a1), W3(r1, y, a2), W3(r0, y, a2)];
    quad(
      D,
      q,
      q.map((v) => [v[0] / 2.0, v[2] / 2.0]),
      true,
    );
  };
  for (let i = 0; i < NA; i++) {
    const a1 = (i / NA) * TAU,
      a2 = ((i + 1) / NA) * TAU,
      open = inOpen((a1 + a2) / 2);
    flat(P, R0 - 0.05, open ? RT : RT - CURB, yS, a1, a2);
    if (!open) {
      flat(C, RT - CURB, RT, yS + CY, a1, a2);
      const q = [W3(RT - CURB, yS, a1), W3(RT - CURB, yS, a2), W3(RT - CURB, yS + CY, a2), W3(RT - CURB, yS + CY, a1)];
      quad(
        C,
        q,
        q.map((v, k) => [((k == 1 || k == 2 ? a2 : a1) * RT) / 1.5, v[1] / 1.5]),
        true,
      );
    }
    // tường móng ngoài: từ mặt sân / bó vỉa xuống dưới mặt đất (đáy theo từng góc, không cao hơn đất − 0.45)
    const top = open ? yS : yS + CY,
      b1 = Math.max(yLow - 0.4, gEdge(a1) - 0.45),
      b2 = Math.max(yLow - 0.4, gEdge(a2) - 0.45);
    const u = (a) => (a * RT) / 1.6;
    quad(
      Wl,
      [W3(RT, b1, a1), W3(RT, b2, a2), W3(RT, top, a2), W3(RT, top, a1)],
      [
        [u(a1), b1 / 1.6],
        [u(a2), b2 / 1.6],
        [u(a2), top / 1.6],
        [u(a1), top / 1.6],
      ],
      true,
    );
  }
  const mk = (D) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(D.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(D.uv, 2));
    g.computeVertexNormals();
    return g;
  };
  const paveMat = matte(pbrMat('grey_stone_path', texSize, 1), { sat: 0.3, k: 1.05, moss: 0.12, rough: 0.92, env: 0.3 });
  const curbMat = matte(pbrMat('large_sandstone_blocks_01', texSize, 1), { sat: 0.3, k: 0.9, moss: 0.2, rough: 0.95, env: 0.25 });
  const wallMat = matte(pbrMat('castle_wall_slates', texSize, 1), { sat: 0.35, k: 0.9, moss: 0.25, rough: 0.95, env: 0.25 });
  for (const [D, m] of [
    [P, paveMat],
    [C, curbMat],
    [Wl, wallMat],
  ]) {
    const mesh = new THREE.Mesh(mk(D), m);
    mesh.receiveShadow = true;
    mesh.castShadow = D == Wl;
    group.add(mesh);
  }

  /* bậc đá ở lối ra: nếu đất ngoài mép thấp hơn mặt sân > 0.18 m */
  const KN = rngKit(mulberry32(7717)),
    st = [],
    stepsAt = [];
  for (const o of OPEN) {
    const g = hAt(CX + Math.cos(o.a) * (RT + 1.0), CZ + Math.sin(o.a) * (RT + 1.0)),
      drop = yS - g,
      n = drop > 0.18 ? Math.min(4, Math.ceil(drop / 0.17) - 1) : 0,
      rise = n ? drop / (n + 1) : 0;
    stepsAt.push({ o, n, rise });
    for (let k = 1; k <= n; k++)
      for (const sg of stepSlabs(KN, { x: 0, z: 0, yaw: 0, w: 2 * o.w + 0.2, dep: 0.42, top: 0, th: 0.4, moss: 0.6, wear: 0.3, tint: stoneTint(KN, 0.62, 0.76) }))
        st.push(atAngle(sg, o.a, RT + 0.21 + 0.42 * (k - 1), yS - rise * k));
  }
  if (st.length) {
    const sm = new THREE.Mesh(mergeGeometries(st), natStoneMat(texSize));
    sm.receiveShadow = sm.castShadow = true;
    group.add(sm);
  }

  /* lan can sắt: cột mỗi ~1.3 m trên bó vỉa + tay vịn trên (1.0 m) và giữa (0.5 m); ngắt ở các lối ra */
  const ironParts = [],
    rr = RT - CURB / 2,
    runs = [];
  {
    const isOpen = (a) => !!inOpen(a, 0.05);
    let start = 0;
    while (isOpen(start)) start += 0.002;
    let cur = null;
    for (let t = 0; t <= TAU + 1e-6; t += 0.002) {
      const b = start + t;
      if (!isOpen(b)) {
        if (!cur) cur = [b, b];
        cur[1] = b;
      } else if (cur) {
        runs.push(cur);
        cur = null;
      }
    }
    if (cur) runs.push(cur);
  }
  for (const [a1, a2] of runs) {
    const L = (a2 - a1) * rr,
      n = Math.max(1, Math.round(L / 1.3));
    for (let i = 0; i <= n; i++) {
      const a = a1 + ((a2 - a1) * i) / n,
        end = i == 0 || i == n;
      ironParts.push(new THREE.BoxGeometry(end ? 0.07 : 0.05, 1.0, end ? 0.07 : 0.05).translate(CX + Math.cos(a) * rr, yS + CY + 0.5, CZ + Math.sin(a) * rr));
    }
    for (const [h, t] of [
      [1.0, 0.035],
      [0.5, 0.018],
    ])
      ironParts.push(
        new THREE.TorusGeometry(rr, t, 6, Math.max(4, Math.round(L / 0.5)), a2 - a1)
          .rotateX(Math.PI / 2)
          .rotateY(-a1)
          .translate(CX, yS + CY + h, CZ),
      );
    // va chạm: các đoạn ~1 m dọc cung
    const m = Math.max(1, Math.ceil(L / 1.0));
    for (let i = 0; i < m; i++) {
      const b1 = a1 + ((a2 - a1) * i) / m,
        b2 = a1 + ((a2 - a1) * (i + 1)) / m;
      segs.push({ ax: CX + Math.cos(b1) * rr, az: CZ + Math.sin(b1) * rr, bx: CX + Math.cos(b2) * rr, bz: CZ + Math.sin(b2) * rr, r: 0.06, bot: yS - 1.2, top: yS + CY + 1.05 });
    }
  }
  const im = new THREE.Mesh(mergeGeometries(ironParts.map((g) => (g.index ? g.toNonIndexed() : g))), iron);
  im.castShadow = im.receiveShadow = true;
  group.add(im);

  return {
    yLow,
    /** mặt đi trên sân (r: khoảng cách tới tâm tháp, a: góc) — null nếu ngoài sân */
    floor(r, a, feet) {
      if (feet < yS - 1.6 || feet > yS + 1.4) return null;
      if (r <= RT - CURB) return yS;
      const o = inOpen(a);
      if (r <= RT) return o ? yS : yS + CY;
      if (!o) return null;
      const S = stepsAt.find((q) => q.o == o);
      if (!S || !S.n) return null;
      const k = Math.floor((r - RT) / 0.42) + 1;
      return k > S.n ? null : yS - S.rise * k;
    },
  };
}
