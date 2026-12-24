/* Cụm đào đỏ cạnh nhà kho: thân xù xì, cành uốn lượn dựng bằng code (vỏ Sakura Bark, Poly Haven CC0),
 * tán dày hoa đỏ thẫm ít lá (thẻ hoa alpha vẽ canvas: hoa 5 cánh, cánh có khía, nhị vàng), lay theo gió
 * (thân, cành, hoa cùng một trường gió nên hoa không rời cành), cánh hoa rơi bay theo gió (shader, không tốn CPU)
 * và lớp cánh rụng đỏ trên mặt đất quanh gốc. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PEACH } from './barnsite.js';
import { mulberry32, rngKit } from './rng.js';
import { matte, pbrMat } from './props.js';
import { meshH } from './terrain.js';
import { WIND, foliage, tex } from './util.js';

/** Va chạm thân đào (đi bộ) */
export const PEACH_TRUNKS = PEACH.map(([x, z]) => ({ x, z, r: 0.2 }));
const WIND_DIR = new THREE.Vector2(1, 0.45).normalize();

/* ---------- texture vẽ canvas ---------- */
/** Một bông 5 cánh: cánh tròn có khía ở đầu, chuyển màu từ gốc thẫm ra mép, gân mảnh, nhị vàng */
function flower(c, x, y, R, rot, open, tone, tilt = 1) {
  // bông đào 5 cánh: cánh tròn rộng (gần như tròn, đầu hơi lõm), chồng mép lên nhau, gân tỏa từ gốc,
  // mép cánh mềm (viền sáng mờ), lòng hoa thẫm, chùm nhị dài chỉ hồng trắng đầu bao phấn vàng.
  // tilt < 1: bông nghiêng (ép theo một trục) để chùm hoa có chiều sâu
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(1, tilt);
  const [r0, g0, b0] = tone;
  const col = (k, a = 1) => `rgba(${Math.min(255, Math.round(r0 * k))},${Math.min(255, Math.round(g0 * k))},${Math.min(255, Math.round(b0 * k))},${a})`;
  const a0 = Math.random() * 6.28;
  for (let i = 0; i < 5; i++) {
    c.save();
    c.rotate(a0 + (i / 5) * Math.PI * 2 + (Math.random() - 0.5) * 0.18);
    const L = R * (0.9 + Math.random() * 0.14) * open,
      W = L * (0.86 + Math.random() * 0.1);
    // cánh tròn: móng hẹp ở gốc, phình tròn, đầu lõm nhẹ
    const petal = () => {
      c.beginPath();
      c.moveTo(0, -L * 0.06);
      c.bezierCurveTo(-W * 0.2, -L * 0.18, -W * 0.62, -L * 0.36, -W * 0.56, -L * 0.72);
      c.bezierCurveTo(-W * 0.5, -L * 0.98, -W * 0.14, -L * 1.04, 0, -L * 0.95);
      c.bezierCurveTo(W * 0.14, -L * 1.04, W * 0.5, -L * 0.98, W * 0.56, -L * 0.72);
      c.bezierCurveTo(W * 0.62, -L * 0.36, W * 0.2, -L * 0.18, 0, -L * 0.06);
      c.closePath();
    };
    // mép mềm: lớp viền mờ ngoài
    petal();
    c.shadowColor = col(0.9, 0.55);
    c.shadowBlur = R * 0.08;
    const g = c.createRadialGradient(0, -L * 0.05, 0, 0, -L * 0.55, L * 0.62);
    g.addColorStop(0, col(0.42));
    g.addColorStop(0.28, col(0.78));
    g.addColorStop(0.7, col(1.02));
    g.addColorStop(1, col(1.16));
    c.fillStyle = g;
    c.fill();
    c.shadowBlur = 0;
    // gân cánh: nhiều gân mảnh tỏa quạt
    c.save();
    petal();
    c.clip();
    c.strokeStyle = col(0.62, 0.32);
    c.lineWidth = Math.max(0.5, R * 0.012);
    for (let k = -4; k <= 4; k++) {
      const a = k / 4;
      c.beginPath();
      c.moveTo(0, -L * 0.1);
      c.quadraticCurveTo(a * W * 0.32, -L * 0.5, a * W * 0.52, -L * 0.95);
      c.stroke();
    }
    // ánh sáng nhẹ trên mặt cánh
    const hl = c.createRadialGradient(-W * 0.12, -L * 0.7, 0, -W * 0.12, -L * 0.7, L * 0.4);
    hl.addColorStop(0, 'rgba(255,170,180,.22)');
    hl.addColorStop(1, 'rgba(255,170,180,0)');
    c.fillStyle = hl;
    c.fillRect(-W, -L * 1.1, W * 2, L * 1.1);
    c.restore();
    c.restore();
  }
  // lòng hoa thẫm
  const g = c.createRadialGradient(0, 0, 0, 0, 0, R * 0.34);
  g.addColorStop(0, 'rgba(70,4,16,1)');
  g.addColorStop(0.6, 'rgba(120,10,30,.7)');
  g.addColorStop(1, 'rgba(140,12,34,0)');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, R * 0.34, 0, Math.PI * 2);
  c.fill();
  if (open > 0.6) {
    // nhị: 25-35 chỉ nhị dài, đầu bao phấn vàng
    const n = 25 + Math.floor(Math.random() * 10);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2,
        l = R * (0.3 + Math.random() * 0.28),
        ex = Math.cos(a) * l,
        ey = Math.sin(a) * l;
      c.strokeStyle = 'rgba(250,205,200,.9)';
      c.lineWidth = Math.max(0.6, R * 0.014);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(ex * 0.5 + (Math.random() - 0.5) * R * 0.05, ey * 0.5, ex, ey);
      c.stroke();
      c.fillStyle = Math.random() < 0.75 ? '#f7d34a' : '#e8a22c';
      c.beginPath();
      c.arc(ex, ey, Math.max(1.1, R * 0.04), 0, Math.PI * 2);
      c.fill();
    }
    // nhụy giữa
    c.fillStyle = '#c9d46a';
    c.beginPath();
    c.arc(0, 0, Math.max(1.2, R * 0.04), 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
/** Nụ hoa: nụ tròn căng đỏ thẫm, đài nâu tím ôm gốc; nụ hé thấy mép cánh */
function bud(c, x, y, R, rot) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  const g = c.createRadialGradient(-R * 0.25, -R * 0.35, R * 0.1, 0, -R * 0.1, R * 0.85);
  g.addColorStop(0, '#f0506a');
  g.addColorStop(0.55, '#c0122e');
  g.addColorStop(1, '#6a0614');
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(0, -R * 0.15, R * 0.62, R * 0.78, 0, 0, Math.PI * 2);
  c.fill();
  // đường khép cánh
  c.strokeStyle = 'rgba(90,6,20,.6)';
  c.lineWidth = Math.max(0.7, R * 0.05);
  for (const a of [-0.5, 0.15, 0.7]) {
    c.beginPath();
    c.moveTo(0, R * 0.4);
    c.quadraticCurveTo(a * R * 0.7, -R * 0.2, a * R * 0.25, -R * 0.9);
    c.stroke();
  }
  // đài
  c.fillStyle = '#4a2418';
  c.beginPath();
  c.moveTo(-R * 0.5, R * 0.35);
  c.quadraticCurveTo(0, R * 1.0, R * 0.5, R * 0.35);
  c.quadraticCurveTo(0, R * 0.6, -R * 0.5, R * 0.35);
  c.fill();
  c.restore();
}
/** Lá non: hình mác, gân giữa */
function leaf(c, x, y, L, rot) {
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(L * 0.22, -L * 0.45, 0, -L);
  c.quadraticCurveTo(-L * 0.22, -L * 0.45, 0, 0);
  const g = c.createLinearGradient(0, 0, 0, -L);
  g.addColorStop(0, '#3f6a1c');
  g.addColorStop(1, '#7fa83a');
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = 'rgba(30,50,10,.6)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(0, -L * 0.95);
  c.stroke();
  c.restore();
}
/** Bảng màu đỏ thắm của đào bích: mỗi bông một tông (đỏ son, đỏ thắm, đỏ thẫm, vài bông hồng đỏ) */
const TONES = [
  [214, 20, 44],
  [198, 12, 36],
  [226, 30, 54],
  [184, 8, 30],
  [234, 46, 68],
  [238, 66, 86],
];
const tone = () => TONES[Math.floor(Math.random() * TONES.length)];
let ATLAS = null,
  PETAL = null,
  LITTER = null;
/** Atlas 4x4 ô vuông (256x256): mỗi ô là một chùm 4-7 bông chen sát nhau quanh tâm (bông chính diện + bông nghiêng),
 * nụ xen kẽ ở rìa; ô 14-15 có thêm lá non xanh. Thẻ vuông đặt sát cành, ba thẻ hình sao quanh cành. */
function atlas() {
  if (ATLAS) return ATLAS;
  ATLAS = tex(1024, 1024, (c) => {
    for (let k = 0; k < 16; k++) {
      const ox = (k % 4) * 256 + 128,
        oy = Math.floor(k / 4) * 256 + 128,
        leafy = k >= 14;
      c.save();
      c.beginPath();
      c.rect(ox - 126, oy - 126, 252, 252);
      c.clip();
      if (leafy) for (let i = 0; i < 2; i++) leaf(c, ox + (Math.random() - 0.5) * 60, oy + 40 + Math.random() * 40, 80 + Math.random() * 30, (i ? -1 : 1) * (0.6 + Math.random() * 0.6) + Math.PI);
      const items = [],
        n = 4 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2,
          r = i == 0 ? 0 : 34 + Math.random() * 46;
        items.push({ x: ox + Math.cos(a) * r, y: oy + Math.sin(a) * r, R: 40 + Math.random() * 16, o: Math.random() < 0.12 ? 0.62 : 1, t: i && Math.random() < 0.45 ? 0.5 + Math.random() * 0.35 : 1 });
      }
      for (let i = 0; i < (leafy ? 4 : 2 + Math.floor(Math.random() * 2)); i++) {
        const a = Math.random() * Math.PI * 2;
        bud(c, ox + Math.cos(a) * 92, oy + Math.sin(a) * 92, 13 + Math.random() * 6, a + Math.PI / 2);
      }
      items.sort((p, q) => p.t - q.t || p.R - q.R);
      for (const f of items) flower(c, f.x, f.y, f.R, Math.random() * 6.28, f.o, tone(), f.t);
      c.restore();
    }
  });
  return ATLAS;
}
/** Một cánh hoa rời (rơi) */
function petalTex() {
  if (PETAL) return PETAL;
  PETAL = tex(128, 128, (c) => {
    c.translate(64, 118);
    const L = 108,
      W = 70;
    c.beginPath();
    c.moveTo(0, 0);
    c.bezierCurveTo(-W * 0.55, -L * 0.25, -W, -L * 0.75, -W * 0.42, -L * 0.98);
    c.quadraticCurveTo(-W * 0.12, -L * 1.02, 0, -L * 0.9);
    c.quadraticCurveTo(W * 0.12, -L * 1.02, W * 0.42, -L * 0.98);
    c.bezierCurveTo(W, -L * 0.75, W * 0.55, -L * 0.25, 0, 0);
    const g = c.createLinearGradient(0, 0, 0, -L);
    g.addColorStop(0, '#6a0712');
    g.addColorStop(0.35, '#b80f2a');
    g.addColorStop(1, '#de3448');
    c.fillStyle = g;
    c.fill();
  });
  return PETAL;
}
/** Lớp cánh rụng trên đất: nhiều cánh rời xoay ngẫu nhiên, có cánh đã héo nâu, thưa dần ra mép */
function litterTex() {
  if (LITTER) return LITTER;
  LITTER = tex(512, 512, (c) => {
    for (let i = 0; i < 220; i++) {
      const a = Math.random() * Math.PI * 2,
        r = Math.pow(Math.random(), 0.7) * 230,
        x = 256 + Math.cos(a) * r,
        y = 256 + Math.sin(a) * r,
        L = 14 + Math.random() * 10,
        W = L * 0.7,
        old = Math.random(),
        k = 0.75 + Math.random() * 0.35;
      c.save();
      c.translate(x, y);
      c.rotate(Math.random() * 6.28);
      c.beginPath();
      c.moveTo(0, 0);
      c.bezierCurveTo(-W * 0.55, -L * 0.25, -W, -L * 0.75, -W * 0.42, -L * 0.98);
      c.quadraticCurveTo(0, -L * 1.05, W * 0.42, -L * 0.98);
      c.bezierCurveTo(W, -L * 0.75, W * 0.55, -L * 0.25, 0, 0);
      c.fillStyle = old < 0.18 ? `rgb(${120 * k | 0},${50 * k | 0},${36 * k | 0})` : old < 0.35 ? `rgb(${150 * k | 0},${20 * k | 0},${34 * k | 0})` : `rgb(${205 * k | 0},${24 * k | 0},${46 * k | 0})`;
      c.fill();
      c.restore();
    }
  });
  return LITTER;
}

/* ---------- gió: cùng một trường dịch chuyển cho vỏ cây và hoa (theo độ cao + độ vươn xa thân) ---------- */
function treeWind(mat, { amp = 0.07, flutter = 0, H = 4 } = {}) {
  const prev = mat.onBeforeCompile,
    prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uTime = WIND;
    sh.vertexShader =
      'uniform float uTime;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
{vec3 tp=modelMatrix[3].xyz;
 float hn=max(position.y-.6,0.)/${H.toFixed(2)};float rx=length(position.xz)/${(H * 0.6).toFixed(2)};
 float kk=(hn*hn*.8+rx*rx*.6)*${amp.toFixed(4)};
 float gw=sin(uTime*1.1+tp.x*.13+tp.z*.11)*.6+sin(uTime*2.3+tp.x*.37+position.x*.6)*.28+sin(uTime*5.1+position.x*2.1+position.z*1.7)*.12*rx;
 float gs=.75+.25*sin(uTime*.23+tp.x*.05);
 transformed.x+=gw*kk*gs*${WIND_DIR.x.toFixed(3)}+kk*.35;transformed.z+=gw*kk*gs*${WIND_DIR.y.toFixed(3)}+kk*.15;
 transformed.y-=abs(gw)*kk*.15;
 ${flutter ? `float fh=fract(sin(dot(floor(position*7.),vec3(12.9,78.2,37.7)))*4375.5);transformed+=vec3(sin(uTime*7.3+fh*40.),sin(uTime*6.1+fh*23.)*.6,cos(uTime*8.2+fh*31.))*${flutter.toFixed(4)}*(.4+rx);` : ''}}`,
      );
  };
  mat.customProgramCacheKey = () => prevKey + '_tw' + amp + flutter + H;
  return mat;
}
/** Giữ thẻ hoa không "tan" ở xa: tăng alpha theo mức mipmap */
function alphaKeep(mat, size = 1024) {
  const prev = mat.onBeforeCompile,
    prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `#ifdef USE_MAP
{vec2 du=dFdx(vMapUv*${size.toFixed(1)}),dv=dFdy(vMapUv*${size.toFixed(1)});float md=max(0.,.5*log2(max(dot(du,du),dot(dv,dv))));diffuseColor.a*=1.+md*.3;}
#endif
#include <alphatest_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => prevKey + '_ak';
  return mat;
}

/* ---------- hình học cây ---------- */
/** Ống vỏ cây theo đường gấp khúc: khung vận chuyển song song, bán kính thon dần + u nần (thân) */
function tube(pts, rads, seg, gnarl, K, out) {
  const n = pts.length,
    pos = [],
    nor = [],
    uv = [],
    idx = [];
  const T = new THREE.Vector3(),
    N = new THREE.Vector3(),
    B = new THREE.Vector3(),
    v = new THREE.Vector3(),
    ph = K.r(0, 6.28);
  // pháp tuyến ban đầu vuông góc tiếp tuyến đầu
  T.subVectors(pts[1], pts[0]).normalize();
  N.set(0, 1, 0);
  if (Math.abs(T.y) > 0.9) N.set(1, 0, 0);
  N.sub(v.copy(T).multiplyScalar(N.dot(T))).normalize();
  const circ = 2 * Math.PI * rads[0],
    ku = Math.max(0.2, circ / 0.9);
  let len = K.r(0, 3);
  for (let i = 0; i < n; i++) {
    if (i > 0) len += pts[i].distanceTo(pts[i - 1]);
    T.subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    N.sub(v.copy(T).multiplyScalar(N.dot(T))).normalize();
    B.crossVectors(T, N);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2,
        ca = Math.cos(a),
        sa = Math.sin(a);
      let r = rads[i];
      if (gnarl) r *= gnarl(a, i / (n - 1), len, ph);
      v.copy(N).multiplyScalar(ca).addScaledVector(B, sa);
      nor.push(v.x, v.y, v.z);
      pos.push(pts[i].x + v.x * r, pts[i].y + v.y * r, pts[i].z + v.z * r);
      uv.push((j / seg) * ku, len / 0.9);
    }
  }
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j,
        b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b); // mặt ngoài hướng ra (CCW nhìn từ ngoài)
    }
  // bịt đầu ngọn (chóp tròn nhỏ): không lộ lòng ống ở chạc cành
  {
    const c = pos.length / 3,
      e = pts[n - 1].clone().addScaledVector(T, rads[n - 1] * 0.7),
      l0 = (n - 1) * (seg + 1);
    pos.push(e.x, e.y, e.z);
    nor.push(T.x, T.y, T.z);
    uv.push(0.5 * ku, len / 0.9 + 0.05);
    for (let j = 0; j < seg; j++) idx.push(c, l0 + j, l0 + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  if (gnarl) g.computeVertexNormals();
  out.push(g);
}

/** Dựng một cây cao 4-6m: thân xù xì cong rõ, 3-4 cành chính xòe rộng và thưa, cành nhỏ khẳng khiu;
 * hoa thành chùm dọc theo cành (thẻ đặt dọc theo cành, hai thẻ chéo nhau). Mỗi hạt giống một dáng.
 * Trả về { bark, cards, tips (điểm có hoa, cho cánh rơi), H, R (bán kính tán) } */
function buildTree(seed, low) {
  const K = rngKit(mulberry32(seed));
  const S = K.r(0.85, 1.15); // tỉ lệ chung (cây cao 4-6m)
  const spread = K.r(0.85, 1.25); // độ xòe
  const branches = [];
  const up = new THREE.Vector3(0, 1, 0);
  const _d = new THREE.Vector3();
  /** mọc một cành: đường gấp khúc uốn lượn (nhiễu hướng có quán tính + hướng sáng + cành dài hơi rủ) */
  function grow(p0, dir, len, r0, r1, depth, o = {}) {
    const step = [0.12, 0.14, 0.1, 0.07][depth],
      n = Math.max(3, Math.round(len / step)),
      pts = [p0.clone()],
      rads = [r0],
      d = dir.clone().normalize(),
      wig = o.wig ?? [0.34, 0.22, 0.26, 0.3][depth],
      trop = o.trop ?? [0.05, 0.028, 0.03, 0.025][depth],
      droop = o.droop ?? [0, 0.012, 0.025, 0.02][depth];
    let p = p0.clone();
    const turn = new THREE.Vector3();
    for (let i = 1; i <= n; i++) {
      turn.multiplyScalar(0.72).add(_d.set(K.r(-1, 1), K.r(-0.6, 0.6), K.r(-1, 1)).multiplyScalar(wig * 0.42));
      d.add(turn).addScaledVector(up, trop).addScaledVector(up, -droop * (i / n)).normalize();
      p = p.clone().addScaledVector(d, len / n);
      pts.push(p);
      rads.push(r0 + (r1 - r0) * Math.pow(i / n, 0.75));
    }
    const B = { pts, rads, depth, len };
    branches.push(B);
    return B;
  }
  const radAt = (B, t) => B.rads[Math.min(B.rads.length - 1, Math.floor(t * (B.rads.length - 1)))];
  const ptAt = (B, t) => B.pts[Math.round(t * (B.pts.length - 1))];
  const dirAt = (B, t) => {
    const i = Math.max(1, Math.round(t * (B.pts.length - 1)));
    return _d.subVectors(B.pts[i], B.pts[i - 1]).normalize().clone();
  };
  /** hướng cành con: lệch góc ang so với cành mẹ, quay az quanh cành mẹ */
  const childDir = (pd, ang, az) => {
    const a = new THREE.Vector3(1, 0, 0);
    if (Math.abs(pd.x) > 0.9) a.set(0, 0, 1);
    const n1 = a.cross(pd).normalize(),
      n2 = pd.clone().cross(n1);
    return pd.clone().multiplyScalar(Math.cos(ang)).addScaledVector(n1, Math.sin(ang) * Math.cos(az)).addScaledVector(n2, Math.sin(ang) * Math.sin(az)).normalize();
  };
  // thân: nghiêng + cong chữ S (nhiễu hướng mạnh), chân bạnh
  const la = K.r(0, 6.28),
    lean = K.r(0.12, 0.45);
  const trunk = grow(new THREE.Vector3(0, -0.25, 0), new THREE.Vector3(Math.cos(la) * lean, 1, Math.sin(la) * lean), K.r(1.5, 2.2) * S, K.r(0.17, 0.23) * S, K.r(0.1, 0.13) * S, 0, { trop: 0.035 });
  // cành chính: 3-4 cành từ phần trên thân, xòe rộng (40-68° so với phương đứng), dài, ngọn hơi vươn lên
  const nL = K.i(3, 4),
    az0 = K.r(0, 6.28);
  for (let i = 0; i < nL; i++) {
    const t = i == 0 ? 1 : K.r(0.62, 0.95),
      az = az0 + (i / nL) * Math.PI * 2 + K.r(-0.45, 0.45),
      el = K.r(0.7, 1.18) * spread,
      d = new THREE.Vector3(Math.cos(az) * Math.sin(el), Math.cos(el), Math.sin(az) * Math.sin(el)),
      r = radAt(trunk, t) * K.r(0.62, 0.78),
      L1 = grow(ptAt(trunk, t), d, K.r(2.3, 3.3) * S, r, 0.028, 1, { trop: K.r(0.02, 0.04) });
    // cành cấp 2: thưa, dài, mảnh
    const n2 = K.i(5, 7);
    for (let j = 0; j < n2; j++) {
      const t2 = K.r(0.18, 0.97),
        r2 = Math.max(0.012, radAt(L1, t2) * K.r(0.5, 0.66)),
        L2 = grow(ptAt(L1, t2), childDir(dirAt(L1, t2), K.r(0.45, 1.0), K.r(0, 6.28)), K.r(0.9, 1.7) * S * (1.15 - t2 * 0.45), r2, 0.006, 2);
      // cành tăm khẳng khiu (mang hoa)
      const n3 = K.i(6, 9);
      for (let k = 0; k < n3; k++) {
        const t3 = K.r(0.12, 1);
        grow(ptAt(L2, t3), childDir(dirAt(L2, t3), K.r(0.45, 1.05), K.r(0, 6.28)), K.r(0.3, 0.75) * S, Math.max(0.0055, radAt(L2, t3) * 0.6), 0.0025, 3);
      }
    }
    // cành tăm mọc thẳng trên nửa ngoài cành chính
    for (let k = 0, n = K.i(3, 5); k < n; k++) {
      const t3 = K.r(0.45, 1);
      grow(ptAt(L1, t3), childDir(dirAt(L1, t3), K.r(0.5, 1.1), K.r(0, 6.28)), K.r(0.3, 0.6) * S, 0.007, 0.0025, 3);
    }
  }
  // hình học vỏ
  const parts = [];
  const gnarlTrunk = (a, t, l, ph) => {
    const flare = 1 + 0.8 * Math.exp(-(t * 1.6) / 0.1) * (0.72 + 0.28 * Math.sin(a * 5 + ph));
    return flare * (1 + 0.12 * Math.sin(a * 3 + l * 4 + ph) + 0.07 * Math.sin(a * 7 - l * 11 + ph * 2) + 0.06 * Math.sin(l * 19 + ph) + 0.04 * Math.sin(a * 13 + l * 31));
  };
  const gnarlLimb = (a, t, l, ph) => 1 + 0.08 * Math.sin(a * 3 + l * 6 + ph) + 0.05 * Math.sin(a * 5 - l * 13) + 0.04 * Math.sin(l * 23 + ph);
  let H = 0,
    R = 0;
  for (const B of branches) {
    const seg = [14, 9, 5, 3][B.depth];
    tube(B.pts, B.rads, seg, B.depth == 0 ? gnarlTrunk : B.depth == 1 ? gnarlLimb : null, K, parts);
    for (const p of B.pts) {
      H = Math.max(H, p.y);
      R = Math.max(R, Math.hypot(p.x, p.z));
    }
  }
  const bark = mergeGeometries(parts);
  // chùm hoa dọc cành: thẻ (dài theo cành) cách quãng không đều; cành tăm dày nhất, cành cấp 2 phía ngoài, ít trên cành chính
  const pos = [],
    nor = [],
    uvs = [],
    col = [],
    tips = [];
  const cc = new THREE.Vector3(0, H * 0.6, 0),
    tg = new THREE.Vector3(),
    ax = new THREE.Vector3(),
    nr = new THREE.Vector3(),
    o = new THREE.Vector3(),
    tmp = new THREE.Vector3();
  const card = (c, t, ang, L, W, cell, colr) => {
    // trục dọc thẻ = hướng cành; trục ngang quay quanh cành
    ax.set(0, 1, 0).cross(t);
    if (ax.lengthSq() < 1e-4) ax.set(1, 0, 0).cross(t);
    ax.normalize();
    ax.applyAxisAngle(t, ang);
    nr.crossVectors(ax, t).normalize();
    // pháp tuyến chiếu sáng: lệch ra ngoài tán
    tmp.subVectors(c, cc).normalize();
    if (nr.dot(tmp) < 0) nr.negate();
    const u0 = (cell % 4) * 0.25,
      v0 = 0.75 - Math.floor(cell / 4) * 0.25;
    const P = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([x, y]) => c.clone().addScaledVector(ax, x * W * 0.5).addScaledVector(t, y * L * 0.5));
    const UV = [
      [u0, v0],
      [u0 + 0.25, v0],
      [u0 + 0.25, v0 + 0.25],
      [u0, v0 + 0.25],
    ];
    for (const q of [0, 1, 2, 0, 2, 3]) {
      pos.push(P[q].x, P[q].y, P[q].z);
      nor.push(nr.x, nr.y, nr.z);
      uvs.push(UV[q][0], UV[q][1]);
      col.push(...colr);
    }
  };
  for (const B of branches) {
    if (B.depth == 0) continue;
    const pDen = B.depth == 3 ? 1 : B.depth == 2 ? 1 : 0.8,
      tMin = B.depth == 3 ? 0.02 : B.depth == 2 ? 0.2 : 0.5;
    let s = K.r(0, 0.15);
    const n = B.pts.length;
    while (s < B.len) {
      const t = s / B.len,
        L = K.r(0.15, 0.22) * (B.depth == 1 ? 1.15 : 1);
      s += L * K.r(0.42, 0.75);
      if (t < tMin || K.rng() > pDen * (low ? 0.75 : 1)) continue;
      const i = Math.min(n - 1, Math.round(t * (n - 1)));
      tg.subVectors(B.pts[Math.min(n - 1, i + 1)], B.pts[Math.max(0, i - 1)]).normalize();
      o.copy(B.pts[i]);
      const cell = K.rng() < 0.1 ? 14 + K.i(0, 1) : K.i(0, 13),
        k = K.r(0.92, 1.1),
        colr = [k * K.r(0.93, 1.03), k * K.r(0.85, 1.05), k * K.r(0.9, 1.1)],
        a0 = K.r(0, 3.14);
      card(o, tg, a0, L, L, cell, colr);
      card(o, tg, a0 + 2.09 + K.r(-0.2, 0.2), L, L, (cell + 5) % 14, colr);
      if (!low) card(o, tg, a0 + 4.19 + K.r(-0.2, 0.2), L, L, (cell + 9) % 14, colr);
      if (K.rng() < 0.3) tips.push(o.clone());
    }
  }
  const cards = new THREE.BufferGeometry();
  cards.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cards.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  cards.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  cards.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return { bark, cards, tips, H, R };
}
/* ---------- vật liệu dùng chung ---------- */
let MATS = null;
function mats() {
  if (MATS) return MATS;
  const H = 5;
  const bark = treeWind(matte(pbrMat('sakura_bark', 1024, 1), { sat: 0.75, k: 1, moss: 0.12, rough: 0.88, env: 0.3 }), { amp: 0.09, H });
  bark.color.setRGB(1.05, 0.95, 0.9);
  const blossom = new THREE.MeshStandardMaterial({ map: atlas(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62, metalness: 0, vertexColors: true, envMapIntensity: 0.4 });
  alphaKeep(foliage(treeWind(blossom, { amp: 0.09, flutter: 0.01, H }), { H, bend: 0.3, trans: 0.62, lift: 1.15 }));
  // bóng đổ khớp với tán đang lay
  const depthOf = (m, o) => treeWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, ...o }), m);
  MATS = {
    bark,
    blossom,
    barkDepth: depthOf({ amp: 0.09, H }),
    blossomDepth: depthOf({ amp: 0.09, flutter: 0.01, H }, { map: atlas(), alphaTest: 0.42 }),
    litter: new THREE.MeshStandardMaterial({ map: litterTex(), color: 0xc8b8b8, alphaTest: 0.4, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, envMapIntensity: 0.3 }),
  };
  return MATS;
}

/* ---------- cánh rơi: InstancedMesh, toàn bộ chuyển động trong shader ---------- */
function fallingPetals(spawn, count, K) {
  const g = new THREE.PlaneGeometry(0.034, 0.03);
  const A = new Float32Array(count * 4),
    B = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const s = spawn[Math.floor(K.rng() * spawn.length)],
      drift = K.r(1.5, 6),
      lx = s.x + WIND_DIR.x * drift,
      lz = s.z + WIND_DIR.y * drift;
    A.set([s.x, s.y, s.z, K.rng()], i * 4);
    B.set([meshH(lx, lz) + 0.012, drift, K.r(7, 13), K.r(2, 6)], i * 4);
  }
  g.setAttribute('aA', new THREE.InstancedBufferAttribute(A, 4));
  g.setAttribute('aB', new THREE.InstancedBufferAttribute(B, 4));
  const mat = new THREE.MeshStandardMaterial({ map: petalTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0, envMapIntensity: 0.4 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND;
    sh.vertexShader =
      `uniform float uTime;attribute vec4 aA;attribute vec4 aB;
mat3 rotAx(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k);}
float h1(float n){return fract(sin(n)*43758.5453);}
` +
      sh.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `float ct=uTime/aB.z+aA.w;float fr=fract(ct);float cy=floor(ct);
float r1=h1(cy*12.99+aA.w*78.2),r2=h1(cy*39.35+aA.w*11.1),r3=h1(cy*7.77+aA.w*51.7);
float fall=clamp(fr/.72,0.,1.);bool landed=fr>.72;
vec3 ax=normalize(vec3(r1,r2,r3)-.5+1e-3);
mat3 R=landed?mat3(1.,0.,0.,0.,0.,-1.,0.,1.,0.)*rotAx(vec3(0.,0.,1.),r1*6.28):rotAx(ax,uTime*aB.w+r2*6.28);
vec3 objectNormal=R*normal;
#ifdef USE_TANGENT
vec3 objectTangent=vec3(tangent.xyz);
#endif`,
        )
        .replace(
          '#include <begin_vertex>',
          `float sc=smoothstep(0.,.03,fr)*(1.-smoothstep(.9,1.,fr));
vec3 transformed=R*position*sc;
vec3 P=aA.xyz+vec3((r1-.5)*.7,(r3-.5)*.5,(r2-.5)*.7);
float dd=aB.y*fall;
P.xz+=vec2(${WIND_DIR.x.toFixed(3)},${WIND_DIR.y.toFixed(3)})*dd+vec2(sin(ct*19.+r1*6.),cos(ct*15.+r2*6.))*.22*fall;
P.y=max(mix(P.y,aB.x,fall)+sin(ct*23.+r3*6.)*.06*fall*(1.-fall),aB.x);
transformed+=P;`,
        );
  };
  mat.customProgramCacheKey = () => 'peachFall';
  const m = new THREE.InstancedMesh(g, mat, count);
  m.frustumCulled = false;
  m.castShadow = false;
  m.receiveShadow = true;
  m.name = 'peach-petals';
  return m;
}

/** Cụm đào: level 'low' | 'mid' | 'high' (Vừa/Cao như nhau, Thấp ít thẻ hoa + ít cánh rơi) */
export function addPeach(scene, level = 'mid') {
  const low = level == 'low',
    M = mats(),
    K = rngKit(mulberry32(5150)),
    group = new THREE.Group(),
    spawn = [],
    litter = [];
  group.name = 'peach';
  PEACH.forEach(([x, z], i) => {
    const T = buildTree(9000 + i * 17, low);
    const y = meshH(x, z),
      ry = K.r(0, 6.28);
    T.bark.rotateY(ry);
    T.cards.rotateY(ry);
    const bark = new THREE.Mesh(T.bark, M.bark),
      cards = new THREE.Mesh(T.cards, M.blossom);
    bark.customDepthMaterial = M.barkDepth;
    cards.customDepthMaterial = M.blossomDepth;
    for (const m of [bark, cards]) {
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    }
    bark.name = 'peach-bark';
    cards.name = 'peach-blossom';
    cards.updateMatrixWorld(true);
    for (const p of T.tips) spawn.push(p.applyMatrix4(cards.matrixWorld));
    // lớp cánh rụng: thẻ nằm theo mặt đất, dày ở dưới tán, lệch về hướng gió
    const nL = low ? 22 : 40;
    for (let k = 0; k < nL; k++) {
      const a = K.r(0, 6.28),
        r = Math.pow(K.rng(), 0.7) * T.R * 1.1,
        px = x + Math.cos(a) * r + WIND_DIR.x * K.r(0, 1.2),
        pz = z + Math.sin(a) * r + WIND_DIR.y * K.r(0, 1.2),
        s = K.r(0.32, 0.62),
        e = 0.3,
        h = meshH(px, pz),
        n = new THREE.Vector3(meshH(px - e, pz) - meshH(px + e, pz), 2 * e, meshH(px, pz - e) - meshH(px, pz + e)).normalize(),
        q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n),
        g = new THREE.PlaneGeometry(s * 2, s * 2).rotateX(-Math.PI / 2).rotateY(K.r(0, 6.28)).applyQuaternion(q).translate(px, h + 0.03, pz);
      litter.push(g);
    }
  });
  const lm = new THREE.Mesh(mergeGeometries(litter), M.litter);
  lm.receiveShadow = true;
  lm.name = 'peach-litter';
  group.add(lm);
  group.add(fallingPetals(spawn, low ? 160 : 420, K));
  scene.add(group);
  return {
    group,
    dispose() {
      scene.remove(group);
      group.traverse((o) => o.isMesh && o.geometry.dispose());
    },
  };
}
