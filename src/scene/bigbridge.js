/* Cầu đá vòm lớn nhiều nhịp: từ bãi tây nam đảo chính sang Đảo núi lớn (núi to trên chân trời phía hoàng hôn).
 * Thân cầu đá sa thạch (Large Sandstone Blocks 01), ~30 vòm cung thấp với trụ đá giữa biển có mũi rẽ nước,
 * vành vòm + lan can + gờ mái bằng đá khối cổ (Medieval Blocks 02), mặt đường nhựa (Asphalt 02) + vỉa hè lát đá,
 * đèn đường (Street Lamp 01) hai bên, ban đêm sáng ấm (quầng sáng giả trên mặt cầu, không thêm nguồn sáng thật).
 * Hai đầu có dốc dẫn thoải xuống bãi; đi bộ được (mặt sàn + lan can va chạm), đường mòn hai đầu (route.js), vẽ lên bản đồ nhỏ. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BIG_A, CLEAR_RECTS, landPt } from './route.js';
import { hAt } from './terrain.js';
import { matte, pbrMat } from './props.js';
import { stoneLook } from './paths.js';
import { DRESS_SPOTS } from './dressing.js';

/** Hình học cầu (mặt bằng + cao độ mặt cầu); s = khoảng cách dọc cầu tính từ đầu A (đảo chính) */
export const BIG = (() => {
  const P0 = BIG_A,
    [px, pz] = landPt(40, 0),
    L0 = Math.hypot(px - P0.x, pz - P0.z),
    ux = (px - P0.x) / L0,
    uz = (pz - P0.z) / L0,
    at = (t) => [P0.x + ux * t, P0.z + uz * t],
    h = (t) => hAt(...at(t)),
    DH = 6.8,
    G = 0.075; // dốc dẫn tối đa
  // đầu B: qua hết mặt nước, tới chỗ bãi đáp cao ~2.4m
  let t1 = 60;
  while (t1 < L0 && h(t1) < 0) t1 += 1;
  while (t1 < L0 + 40 && h(t1) < 2.4) t1 += 0.25;
  const [ax, az] = at(0),
    [bx, bz] = at(t1),
    L = t1,
    yA = h(0) + 0.02,
    yB = h(t1) + 0.02;
  // giữa cầu cao DH (vồng nhẹ), hai đầu dốc dẫn ≤ 7.5% xuống tới mặt đất
  const deckY = (s) => {
    s = Math.max(0, Math.min(L, s));
    const u = s / L,
      top = DH + 0.9 * Math.sin(Math.PI * u),
      ra = yA + G * s,
      rb = yB + G * (L - s);
    // min mềm (bo tròn chỗ chuyển dốc)
    const m = Math.min(ra, rb),
      k = 1.2,
      q = Math.max(k - Math.abs(m - top), 0) / k;
    return Math.min(m, top) - q * q * k * 0.25;
  };
  // nhịp vòm: trụ mỗi 19m dọc cầu; nhịp nào đủ cao thì mở vòm (xem addBigBridge)
  const piers = [];
  for (let s = 12; s < L - 8; s += 19) piers.push(s);
  const B = { A: { x: ax, z: az }, B: { x: bx, z: bz }, ux, uz, L, deckY, piers, HW: 3.1, BW: 7.4 };
  // để trống cây / cỏ / đá dưới và quanh cầu
  CLEAR_RECTS.push({ x: (ax + bx) / 2, z: (az + bz) / 2, hx: L / 2 + 1.5, hz: B.BW / 2 + 1.8, rot: Math.atan2(uz, ux) });
  // đèn đường hai bên, mỗi 18m, so le
  B.lamps = [];
  const nx = uz,
    nz = -ux; // pháp tuyến ngang (bên phải theo chiều A→B)
  for (let s = 9, i = 0; s < L - 6; s += 18, i++) {
    for (const sd of [-1, 1]) {
      if ((i + (sd > 0 ? 0 : 1)) % 2) continue;
      const o = sd * (B.HW + 0.28),
        x = ax + ux * s + nx * o,
        z = az + uz * s + nz * o,
        y = deckY(s) + 1.18;
      B.lamps.push({ x, y, z, s, sd });
      DRESS_SPOTS.push({ id: 'street_lamp_01', x, y, z, rot: Math.atan2(ux, uz) + (sd > 0 ? 0 : Math.PI) });
    }
  }
  return B;
})();

/** Dải hình hộp chạy dọc cầu: mặt cắt chữ nhật [w0,w1] × [yb(s), yt(s)], lấy mẫu mỗi `step` m */
function strip(s0, s1, w0, w1, yb, yt, step = 1, uvK = 0.25) {
  const n = Math.max(1, Math.ceil((s1 - s0) / step)),
    pos = [],
    uv = [];
  const quad = (a, b, c, d, ua, ub, uc, ud) => {
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    uv.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
  };
  for (let i = 0; i < n; i++) {
    const sa = s0 + ((s1 - s0) * i) / n,
      sb = s0 + ((s1 - s0) * (i + 1)) / n;
    const ta = yt(sa),
      tb = yt(sb),
      ba = yb(sa),
      bb = yb(sb);
    // trên
    quad([sa, ta, w0], [sa, ta, w1], [sb, tb, w1], [sb, tb, w0], [w0 * uvK, sa * uvK], [w1 * uvK, sa * uvK], [w1 * uvK, sb * uvK], [w0 * uvK, sb * uvK]);
    // hai bên
    quad([sa, ba, w1], [sb, bb, w1], [sb, tb, w1], [sa, ta, w1], [sa * uvK, ba * uvK], [sb * uvK, bb * uvK], [sb * uvK, tb * uvK], [sa * uvK, ta * uvK]);
    quad([sa, ba, w0], [sa, ta, w0], [sb, tb, w0], [sb, bb, w0], [sa * uvK, ba * uvK], [sa * uvK, ta * uvK], [sb * uvK, tb * uvK], [sb * uvK, bb * uvK]);
    // dưới
    quad([sa, ba, w0], [sb, bb, w0], [sb, bb, w1], [sa, ba, w1], [0, 0], [0, 0], [0, 0], [0, 0]);
  }
  // hai đầu
  const e = (s, flip) => {
    const a = [s, yb(s), w0],
      b = [s, yb(s), w1],
      c = [s, yt(s), w1],
      d = [s, yt(s), w0];
    if (flip) quad(a, b, c, d, [0, 0], [1, 0], [1, 1], [0, 1]);
    else quad(a, d, c, b, [0, 0], [0, 1], [1, 1], [1, 0]);
  };
  e(s0, false);
  e(s1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Vết rêu / tảo sẫm quanh mực nước + vệt nước chảy dưới gờ (nối sau stoneLook) */
function wetBase(mat) {
  const prev = mat.onBeforeCompile,
    key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
{float wl=1.-smoothstep(.1,1.5,vTW.y+sin(vTW.x*.7+vTW.z*.5)*.25);
 diffuseColor.rgb*=mix(vec3(1.),vec3(.34,.37,.28),wl);
 float st=smoothstep(.55,1.,sin(vTW.x*3.1+vTW.z*2.3)*.5+.5)*(1.-smoothstep(1.,5.5,vTW.y))*.18;
 diffuseColor.rgb*=1.-st;}`,
    );
  };
  mat.customProgramCacheKey = () => key + 'wet';
  return mat;
}

export function addBigBridge(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group(),
    B = BIG,
    ts = level == 'low' ? 512 : 1024,
    segs = [],
    decks = [];
  const { L, deckY, HW, BW, piers } = B;
  const gnd = (s) => hAt(B.A.x + B.ux * s, B.A.z + B.uz * s);
  const body = [],
    trim = [],
    road = [],
    walk = [];

  /* thân cầu: một đa giác mặt bên (s, y) đùn theo bề ngang, đáy đi theo lòng vòm */
  const SPRING = 0.35;
  // nhịp mở vòm khi lòng đủ cao (chân vòm trên mặt nước / mặt đất)
  const open = [];
  for (let k = 0; k < piers.length - 1; k++) {
    const a = piers[k] + 1.5,
      b = piers[k + 1] - 1.5;
    let g = -9;
    for (let q = a; q <= b; q += 1) g = Math.max(g, gnd(q));
    const sp = Math.max(SPRING, g + 0.4);
    if (deckY((a + b) / 2) - 1.25 - sp > 1.6) open.push([a, b, sp]);
  }
  const arch = (a, b, SPRING) => {
    const c = b - a,
      m = (a + b) / 2,
      r = deckY(m) - 1.25 - SPRING,
      R = (c * c) / 4 / (2 * r) + r / 2,
      cy = SPRING + r - R;
    return { a, b, m, r, R, cy, sp: SPRING, y: (s) => cy + Math.sqrt(Math.max(0, R * R - (s - m) * (s - m))) };
  };
  const arches = open.map(([a, b, sp]) => arch(a, b, sp));
  {
    const top = [],
      bot = [],
      nT = Math.ceil(L);
    for (let i = 0; i <= nT; i++) top.push([(L * i) / nT, deckY((L * i) / nT) - 0.3]);
    // đáy: từ B về A (chôn dưới đất / đáy biển 1.4m), lòng vòm ở các nhịp
    const under = (s) => Math.min(gnd(s) - 1.4, deckY(s) - 1.2);
    let s = L;
    for (const A of [...arches].sort((p, q) => q.a - p.a)) {
      for (; s > A.b; s = Math.max(A.b, s - 1)) bot.push([s, under(s)]);
      bot.push([A.b, under(A.b)], [A.b, A.sp]);
      for (let i = 1; i < 24; i++) {
        const q = A.b - ((A.b - A.a) * i) / 24;
        bot.push([q, A.y(q)]);
      }
      bot.push([A.a, A.sp], [A.a, under(A.a)]);
      s = A.a - 1;
    }
    for (; s > 0; s -= 1) bot.push([s, under(s)]);
    bot.push([0, under(0)]);
    const shape = new THREE.Shape([...top, ...bot].map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: BW, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -BW / 2);
    body.push(g);
  }
  /* trụ: mũi rẽ nước nhọn hai phía + mũ trụ */
  for (let k = 1; k < piers.length - 1; k++) {
    const pc = piers[k],
      nb = arches.filter((A) => Math.abs(A.a - 1.5 - pc) < 0.1 || Math.abs(A.b + 1.5 - pc) < 0.1);
    // mũi rẽ nước chỉ ở trụ đứng trong nước, giữa hai vòm
    if (nb.length < 2 || gnd(pc) > 0.3) continue;
    const top = Math.max(...nb.map((A) => A.sp)) + 1.1;
    const tri = (w, d) => new THREE.Shape([new THREE.Vector2(-w, 0), new THREE.Vector2(w, 0), new THREE.Vector2(0, d)]);
    for (const sd of [-1, 1]) {
      // mặt cắt nằm ngang: x = s, y = ra ngoài; đùn theo chiều đứng (rotateX: y -> z, z -> -y)
      const g = new THREE.ExtrudeGeometry(tri(1.5, 1.9), { depth: top + 3.5, bevelEnabled: false });
      g.rotateX(Math.PI / 2).translate(0, top, 0);
      // phía kia: quay 180° (hình đối xứng) thay vì lật gương để giữ chiều mặt
      if (sd < 0) g.rotateY(Math.PI);
      g.translate(pc, 0, sd * (BW / 2 - 0.02));
      body.push(g);
      // phiến đá mũ trên mũi trụ (nhô ra một chút)
      const cap = new THREE.ExtrudeGeometry(tri(1.65, 2.1), { depth: 0.22, bevelEnabled: false });
      cap.rotateX(Math.PI / 2).translate(0, top + 0.22, 0);
      if (sd < 0) cap.rotateY(Math.PI);
      cap.translate(pc, 0, sd * (BW / 2 - 0.05));
      trim.push(cap);
    }
  }
  /* vành vòm nhô 8cm ở hai mặt */
  for (const A of arches) {
    const a0 = Math.asin(Math.min(1, (A.b - A.m) / A.R)),
      sh = new THREE.Shape();
    const N = 28,
      T = 0.75;
    for (let i = 0; i <= N; i++) {
      const a = -a0 + (2 * a0 * i) / N;
      sh[i ? 'lineTo' : 'moveTo'](A.m + Math.sin(a) * (A.R + T), A.cy + Math.cos(a) * (A.R + T));
    }
    for (let i = N; i >= 0; i--) {
      const a = -a0 + (2 * a0 * i) / N;
      sh.lineTo(A.m + Math.sin(a) * A.R, A.cy + Math.cos(a) * A.R);
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: BW + 0.16, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -BW / 2 - 0.08);
    trim.push(g.toNonIndexed());
  }
  /* gờ mái dưới lan can, lan can đá đặc + đá đỉnh, mặt đường, vỉa hè */
  const PW = 0.5; // dày lan can
  for (const sd of [-1, 1]) {
    const w0 = sd > 0 ? HW : -HW - PW,
      w1 = w0 + PW;
    trim.push(strip(0, L, sd > 0 ? BW / 2 - 0.25 : -BW / 2 - 0.14, sd > 0 ? BW / 2 + 0.14 : -BW / 2 + 0.25, (s) => deckY(s) - 0.62, (s) => deckY(s) - 0.32, 1));
    trim.push(strip(0, L, w0, w1, (s) => deckY(s) - 0.35, (s) => deckY(s) + 1.05, 1));
    trim.push(strip(0, L, w0 - 0.05, w1 + 0.05, (s) => deckY(s) + 1.05, (s) => deckY(s) + 1.18, 1));
    // cột trụ lan can nhô cao ở mỗi đèn / đầu cầu
    // vỉa hè đá
    walk.push(strip(0, L, sd > 0 ? HW - 0.95 : -HW, sd > 0 ? HW : -HW + 0.95, (s) => deckY(s) - 0.3, (s) => deckY(s) + 0.02, 1));
    // va chạm lan can
    for (let s = 0; s < L; s += 4) {
      const e = Math.min(L, s + 4),
        o = sd * (HW + PW / 2);
      segs.push({
        ax: B.A.x + B.ux * s + B.uz * o,
        az: B.A.z + B.uz * s - B.ux * o,
        bx: B.A.x + B.ux * e + B.uz * o,
        bz: B.A.z + B.uz * e - B.ux * o,
        r: PW / 2,
        top: Math.max(deckY(s), deckY(e)) + 1.2,
      });
    }
  }
  // trụ lan can vuông cao hơn ở hai đầu cầu và trên mỗi trụ vòm
  for (const s of [0.4, L - 0.4, ...piers.slice(1, -1)])
    for (const sd of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.75, 1.65, 0.75).toNonIndexed();
      g.translate(s, deckY(s) + 0.5, sd * (HW + PW / 2));
      trim.push(g);
      const c = new THREE.BoxGeometry(0.88, 0.14, 0.88).toNonIndexed();
      c.translate(s, deckY(s) + 1.39, sd * (HW + PW / 2));
      trim.push(c);
    }
  road.push(strip(0, L, -HW + 0.95, HW - 0.95, (s) => deckY(s) - 0.3, (s) => deckY(s) - 0.01, 1, 1 / 5));
  // gờ đá vỉa giữa đường và vỉa hè
  for (const sd of [-1, 1]) trim.push(strip(0, L, sd > 0 ? HW - 1.0 : -HW + 0.95, sd > 0 ? HW - 0.95 : -HW + 1.0, (s) => deckY(s) - 0.05, (s) => deckY(s) + 0.04, 2));

  // đặt vào thế giới: trục cục bộ x = dọc cầu, z = ngang (bên phải theo A→B)
  const rot = Math.atan2(-B.uz, B.ux),
    place = (g) => {
      g = g.index ? g.toNonIndexed() : g;
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.rotateY(rot);
      g.translate(B.A.x, 0, B.A.z);
      return g;
    };
  const mk = (list, mat) => {
    const m = new THREE.Mesh(mergeGeometries(list.map(place)), mat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const sandM = wetBase(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3 }), ts, 0.3, 0.35, 'large_sandstone_blocks_01'));
  sandM.color.setRGB(1.02, 0.98, 0.92);
  const trimM = wetBase(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3 }), ts, 0.42, 0.25, 'medieval_blocks_02'));
  trimM.color.setRGB(0.95, 0.92, 0.86);
  const walkM = stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3 }), ts, 0.6, 0.15, 'medieval_blocks_02');
  walkM.color.setRGB(0.88, 0.85, 0.8);
  const roadM = matte(pbrMat('asphalt_02', ts, 1), { sat: 0.7, k: 0.95, rough: 0.9, env: 0.3 });
  mk(body, sandM);
  mk(trim, trimM);
  mk(walk, walkM);
  mk(road, roadM);

  /* ban đêm: quả cầu sáng trong chao đèn + quầng sáng ấm trên mặt cầu */
  const glowM = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), glowM, B.lamps.length);
  const poolU = { k: { value: 0 } };
  const poolM = new THREE.ShaderMaterial({
    uniforms: poolU,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vU;void main(){vU=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float k;varying vec2 vU;void main(){float d=length(vU);float a=pow(max(0.,1.-d),2.2)*k*.8;gl_FragColor=vec4(vec3(1.,.66,.33)*a,1.);}',
  });
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), poolM, B.lamps.length);
  const _m = new THREE.Matrix4();
  B.lamps.forEach((p, i) => {
    glow.setMatrixAt(i, _m.makeTranslation(p.x, p.y + 3.3, p.z));
    // quầng sáng lệch vào giữa mặt cầu
    const o = -p.sd * 1.6;
    pool.setMatrixAt(i, _m.makeTranslation(p.x + B.uz * o, deckY(p.s) + 0.03, p.z - B.ux * o));
  });
  pool.frustumCulled = glow.frustumCulled = false;
  pool.renderOrder = 2;
  group.add(glow, pool);

  // mặt sàn đi bộ
  decks.push({
    x: (B.A.x + B.B.x) / 2,
    z: (B.A.z + B.B.z) / 2,
    c: B.ux,
    s: B.uz,
    hl: L / 2,
    hw: HW - 0.05,
    rot: Math.atan2(B.ux, B.uz),
    yf: (a) => deckY(a + L / 2) + 0.02,
    surf: 'stone',
  });
  scene.add(group);
  return {
    group,
    colliders: { circles: [], segs, decks },
    setNight(k) {
      glowM.color.setRGB(1, 0.72, 0.4).multiplyScalar(0.15 + k * 12);
      poolU.k.value = k;
      pool.visible = k > 0.01;
    },
  };
}
