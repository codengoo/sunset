/* Hòn Ngọc: quán "Cà phê Hoàng Hôn" trên cọc ở mép tây (hướng mặt trời lặn) + 4 bungalow gỗ mái lá dưới hàng dừa,
 * lối đá lát nối đầu cầu gỗ / quán / các căn, võng giữa hai cây dừa, ghế bố trên cát. Bố cục: honngocsite.js.
 * Mỗi bộ phận một texture CC0 riêng (Poly Haven / ambientCG, xem CREDITS.md):
 *   sàn hiên — Weathered Planks; khung, xà, lan can, bậc, bàn ghế gỗ — Raw Plank Wall; vách quán — Weathered Plank Siding;
 *   vách bungalow + mặt quầy bar — Bamboo Wall; mái lá — Reed Roof 03; cọc / cột nhà sàn — Bark Willow 02 (chân ẩm, rêu tảo: groundgrime);
 *   cột quán — Bark Brown 02; sàn trong bungalow — Wood Floor Worn; mặt bàn, mặt quầy — Old Wood Floor; ghế mây, xích đu trứng,
 *   thảm — Tatami Mat (đan cói); đệm, ghế bố, võng — Gingham Check; ghế lười — Fabric 061; chăn ga, gối, màn, rèm, chụp đèn — Rough Linen;
 *   dây xích đu, dây võng — Rope 001; máy pha cà phê — Metal 027 + Copper Metal 035; móc treo, cột dây đèn — Rusty Metal 02;
 *   đá lát lối đi — Rock Face 03; cốc sứ — Surface Imperfections 003.
 * Model CC0: bàn ghế gấp quán (Outdoor Table Chair Set 01), ghế bar (Bar Chair Round 01), bảng phấn đứng (Standing Chalkboard 01),
 *   chậu cây (Potted Plant 01, Potted Plant 04, Planter Pot Clay), gối tựa (Throw Pillows 01), giỏ mây (Wicker Basket 01),
 *   ấm điện (Vintage Electric Kettle), đèn lồng bàn (Wooden Lantern 01). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hAt } from './terrain.js';
import { boxUV, instanced, loadModels, matte, pbr, pbrMat } from './props.js';
import { beamBetween, logGeo } from './hut.js';
import { mulberry32, rngKit } from './rng.js';
import { addSpeciesArea } from './vegetation.js';
import { addGrime } from './groundgrime.js';
import { addSwimPole } from './swimcols.js';
import { BG, BUNGALOWS, CAFE, DECKCHAIRS, HAMMOCKS, PALMS, PATHS } from './honngocsite.js';

export { CAFE, BUNGALOWS };
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ss = THREE.MathUtils.smoothstep;

// dừa trồng thêm (4 cây đầu giữ võng): cùng hình cây dừa thấp của đảo chính
{
  let i = 0;
  addSpeciesArea([
    {
      base: 'palmC',
      key: 'palmHN',
      n: PALMS.length,
      band: [0.3, 9],
      pos: () => {
        const p = PALMS[i++ % PALMS.length];
        return [p.x, p.z];
      },
    },
  ]);
}

/* ---------------- hình học ---------------- */
/** Chuẩn hoá để gộp: không chỉ số, chỉ position/normal/uv */
function prep(g) {
  if (g.index) g = g.toNonIndexed();
  for (const n of Object.keys(g.attributes)) if (n != 'position' && n != 'normal' && n != 'uv') g.deleteAttribute(n);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}
const matOf = (F) => new THREE.Matrix4().makeRotationY(F.yaw).setPosition(F.cx, 0, F.cz);
/** Gom hình theo vật liệu (toạ độ cục bộ của một khung -> thế giới), cuối cùng gộp mỗi vật liệu một mesh */
class Kit {
  constructor() {
    this.g = {};
    this.m = new THREE.Matrix4();
  }
  at(F) {
    this.m = F ? matOf(F) : new THREE.Matrix4();
    return this;
  }
  add(k, g) {
    g = prep(g).applyMatrix4(this.m);
    (this.g[k] ||= []).push(g);
    return this;
  }
  build(M, group) {
    for (const [k, list] of Object.entries(this.g)) {
      const g = mergeGeometries(list);
      const m = new THREE.Mesh(g, M[k]);
      m.castShadow = !M[k].transparent && k != 'bulb';
      m.receiveShadow = true;
      m.name = 'honngoc-' + k;
      group.add(m);
    }
  }
}
/** Hộp tâm (x,y,z), UV theo mét (tile m mỗi lần lặp texture); hs: số đoạn chia theo chiều cao */
const box = (w, h, d, x, y, z, tile = 1.5, hs = 1) => boxUV(new THREE.BoxGeometry(w, h, d, 1, hs, 1), tile).translate(x, y, z);
/** Cột gỗ tròn từ y0 lên y1 */
const log = (r, x, z, y0, y1, K, tile) => logGeo(r, y1 - y0, K, tile).translate(x, (y0 + y1) / 2, z);
/** Thanh gỗ xẻ giữa hai điểm */
const beam = (a, b, w, h, K) => beamBetween(a, b, w, h, K);
/** Ống tròn giữa hai điểm */
function rod(a, b, r, seg = 6) {
  const l = a.distanceTo(b),
    g = new THREE.CylinderGeometry(r, r, l, seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
/** Đa giác phẳng lồi (mặt mái): UV u dọc cạnh đầu, v theo chiều dốc (mét / tile); dày `t` (mặt dưới riêng) */
function slab(pts, tile, t, top, under, kit) {
  const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
  if (n.y < 0) pts = [...pts].reverse();
  n.subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize();
  const e1 = new THREE.Vector3().subVectors(pts[1], pts[0]).normalize(),
    e2 = new THREE.Vector3().crossVectors(n, e1);
  const mk = (P, flip, dy) => {
    const pos = [],
      uv = [];
    for (let i = 1; i < P.length - 1; i++) {
      const tri = flip ? [P[0], P[i + 1], P[i]] : [P[0], P[i], P[i + 1]];
      for (const p of tri) {
        pos.push(p.x, p.y + dy, p.z);
        uv.push(p.dot(e1) / tile, p.dot(e2) / tile);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  kit.add(top, mk(pts, false, 0));
  kit.add(under, mk(pts, true, -t));
  // mép mái: dải đứng dày t ở các cạnh thấp (mép giọt gianh)
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    if (Math.abs(a.y - b.y) > 0.01 || a.y > pts.reduce((m, p) => Math.min(m, p.y), 1e9) + 0.01) continue;
    const l = a.distanceTo(b),
      g = new THREE.PlaneGeometry(l, t * 1.15);
    const ux = (b.x - a.x) / l,
      uz = (b.z - a.z) / l,
      c = pts.reduce((q, p) => q.add(p), new THREE.Vector3()).divideScalar(pts.length);
    // pháp tuyến dải hướng ra ngoài (xa tâm đa giác)
    let nx = uz,
      nz = -ux;
    if (nx * ((a.x + b.x) / 2 - c.x) + nz * ((a.z + b.z) / 2 - c.z) < 0) ((nx = -nx), (nz = -nz));
    const pa = g.attributes.uv;
    for (let k = 0; k < pa.count; k++) pa.setXY(k, (pa.getX(k) * l) / tile, (pa.getY(k) * t) / tile);
    g.rotateY(Math.atan2(nx, nz));
    g.translate((a.x + b.x) / 2, a.y - t * 0.5, (a.z + b.z) / 2);
    kit.add(top, g);
  }
}
/** Mái lá bốn mái (sống mái theo trục dài) trên hình chữ nhật chân mái [x0,x1]x[z0,z1] ở độ cao yE, cao thêm `rise` */
function hipRoof(kit, x0, x1, z0, z1, yE, rise, K, M = { top: 'roof', under: 'roofIn', ridge: 'roof' }) {
  const alongX = x1 - x0 >= z1 - z0,
    d = (alongX ? z1 - z0 : x1 - x0) / 2,
    yR = yE + rise,
    xc = (x0 + x1) / 2,
    zc = (z0 + z1) / 2;
  const P = (x, y, z) => V(x, y, z);
  let faces, ridgeA, ridgeB;
  if (alongX) {
    ridgeA = P(x0 + d, yR, zc);
    ridgeB = P(x1 - d, yR, zc);
    faces = [
      [P(x0, yE, z1), P(x1, yE, z1), ridgeB, ridgeA],
      [P(x1, yE, z0), P(x0, yE, z0), ridgeA, ridgeB],
      [P(x0, yE, z0), P(x0, yE, z1), ridgeA],
      [P(x1, yE, z1), P(x1, yE, z0), ridgeB],
    ];
  } else {
    ridgeA = P(xc, yR, z0 + d);
    ridgeB = P(xc, yR, z1 - d);
    faces = [
      [P(x1, yE, z0), P(x1, yE, z1), ridgeB, ridgeA],
      [P(x0, yE, z1), P(x0, yE, z0), ridgeA, ridgeB],
      [P(x0, yE, z0), P(x1, yE, z0), ridgeA],
      [P(x1, yE, z1), P(x0, yE, z1), ridgeB],
    ];
  }
  for (const f of faces) slab(f, 2.2, 0.32, M.top, M.under, kit);
  // bó lá phủ sống mái + 4 đường nóc góc
  kit.add(M.ridge, rod(ridgeA.clone().add(V(0, 0.06, 0)), ridgeB.clone().add(V(0, 0.06, 0)), 0.2, 10));
  for (const [c, r] of [
    [P(x0, yE, z0), ridgeA],
    [P(x1, yE, z0), alongX ? ridgeB : ridgeA],
    [P(x0, yE, z1), alongX ? ridgeA : ridgeB],
    [P(x1, yE, z1), ridgeB],
  ])
    kit.add(M.ridge, rod(c.clone().add(V(0, 0.04, 0)), r.clone().add(V(0, 0.06, 0)), 0.13, 8));
  return { yR, ridgeA, ridgeB };
}
/** Tường dọc trục x (từ x0 tới x1, tâm bề dày ở z), y0..y1, có các lỗ { a0, a1, b0, b1 } (khoảng x, khoảng y) */
function wallX(kit, k, x0, x1, z, y0, y1, holes, t, tile) {
  const xs = [x0, x1, ...holes.flatMap((h) => [h.a0, h.a1])].sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i],
      b = xs[i + 1];
    if (b - a < 1e-3) continue;
    const m = (a + b) / 2,
      h = holes.find((q) => m > q.a0 && m < q.a1);
    const spans = h ? [[y0, h.b0], [h.b1, y1]] : [[y0, y1]];
    for (const [p, q] of spans) if (q - p > 1e-3) kit.add(k, box(b - a, q - p, t, m, (p + q) / 2, z, tile));
  }
}
/** Tường dọc trục z (z0..z1, tâm bề dày ở x) — dựng như wallX rồi quay */
function wallZ(kit, k, z0, z1, x, y0, y1, holes, t, tile) {
  const sub = new Kit();
  wallX(sub, k, -z1, -z0, 0, y0, y1, holes.map((h) => ({ ...h, a0: -h.a1, a1: -h.a0 })), t, tile);
  for (const g of sub.g[k] || []) kit.add(k, g.rotateY(Math.PI / 2).translate(x, 0, 0));
}
/** Dây đèn: đường võng (catenary gần đúng) giữa a, b; trả về các điểm bóng đèn */
function strand(kit, a, b, sag, step, bulbs) {
  const n = Math.max(2, Math.ceil(a.distanceTo(b) / 0.25)),
    P = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    P.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t), 0)));
  }
  kit.add('wire', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), n * 2, 0.007, 4));
  const L = a.distanceTo(b),
    m = Math.max(1, Math.round(L / step));
  for (let i = 1; i < m; i++) {
    const t = i / m;
    bulbs.push(a.clone().lerp(b, t).add(V(0, -sag * 4 * t * (1 - t) - 0.07, 0)));
  }
}

/* ---------------- vật liệu ---------------- */
function metal(id, size, o = {}) {
  const t = pbr(id, size);
  return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, metalnessMap: t.arm, roughness: 1, metalness: 1, envMapIntensity: 1, ...o });
}

/* ---------------- canvas: bảng menu, biển tên ---------------- */
function chalkMenu() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 704;
  const c = cv.getContext('2d'),
    R = mulberry32(77);
  const draw = () => {
    c.fillStyle = '#1d2321';
    c.fillRect(0, 0, 1024, 704);
    // vệt phấn lau
    for (let i = 0; i < 70; i++) {
      c.fillStyle = `rgba(255,255,255,${0.012 + R() * 0.03})`;
      c.beginPath();
      c.ellipse(R() * 1024, R() * 704, 60 + R() * 180, 12 + R() * 40, R() * 3, 0, 6.3);
      c.fill();
    }
    const F = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    const txt = (s, x, y, px, col = 'rgba(245,242,230,.93)', al = 'left', w = 600) => {
      c.font = `${w} ${px}px ${F}`;
      c.textAlign = al;
      c.textBaseline = 'middle';
      c.fillStyle = col;
      c.fillText(s, x, y);
    };
    txt('Cà phê Hoàng Hôn', 512, 70, 62, 'rgba(255,214,140,.95)', 'center', 700);
    c.strokeStyle = 'rgba(245,242,230,.6)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(250, 118);
    c.lineTo(774, 118);
    c.stroke();
    const L = [
      ['Cà phê đen đá', '25k'],
      ['Cà phê sữa đá', '29k'],
      ['Bạc xỉu', '32k'],
      ['Cà phê muối', '35k'],
      ['Cà phê trứng', '39k'],
      ['Ca cao nóng', '35k'],
    ];
    const Rr = [
      ['Trà đào cam sả', '39k'],
      ['Nước dừa tươi', '30k'],
      ['Sinh tố bơ', '45k'],
      ['Nước ép dưa hấu', '35k'],
      ['Bánh flan', '20k'],
      ['Bánh mì bơ tỏi', '25k'],
    ];
    txt('CÀ PHÊ', 70, 160, 30, 'rgba(160,220,200,.9)', 'left', 700);
    txt('ĐỒ UỐNG & BÁNH', 545, 160, 30, 'rgba(240,170,170,.9)', 'left', 700);
    L.forEach(([a, b], i) => {
      txt(a, 70, 212 + i * 62, 34);
      txt(b, 470, 212 + i * 62, 34, 'rgba(245,242,230,.93)', 'right');
    });
    Rr.forEach(([a, b], i) => {
      txt(a, 545, 212 + i * 62, 34);
      txt(b, 960, 212 + i * 62, 34, 'rgba(245,242,230,.93)', 'right');
    });
    txt('Giờ vàng hoàng hôn: giảm 10% mọi món', 512, 640, 32, 'rgba(255,214,140,.9)', 'center', 600);
    // phấn: lỗ chỗ
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = `rgba(0,0,0,${R() * 0.5})`;
      c.fillRect(R() * 1024, R() * 704, 1.5, 1.5);
    }
    c.globalCompositeOperation = 'destination-over';
    c.fillStyle = '#1d2321';
    c.fillRect(0, 0, 1024, 704);
    c.globalCompositeOperation = 'source-over';
  };
  draw();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (document.fonts && document.fonts.load)
    document.fonts.load('600 34px "Be Vietnam Pro"').then(() => {
      draw();
      t.needsUpdate = true;
    });
  return t;
}
function signTex(text, sub) {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 256;
  const c = cv.getContext('2d');
  const draw = () => {
    c.clearRect(0, 0, 1024, 256);
    const F = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `800 104px ${F}`;
    c.fillStyle = 'rgba(255,236,205,.35)';
    c.fillText(text, 512, 106);
    c.fillStyle = 'rgba(40,22,10,.95)';
    c.fillText(text, 512, 102);
    if (sub) {
      c.font = `600 44px ${F}`;
      c.fillStyle = 'rgba(40,22,10,.85)';
      c.fillText(sub, 512, 200);
    }
  };
  draw();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (document.fonts && document.fonts.load)
    document.fonts.load('800 104px "Be Vietnam Pro"').then(() => {
      draw();
      t.needsUpdate = true;
    });
  return t;
}

/* ---------------- đồ đạc dựng bằng code ---------------- */
/** Ghế mây kiểu papasan: lòng chảo đan + chân vòng + đệm vải; (x,z) cục bộ, quay `ry`, y = mặt sàn */
function rattanChair(kit, x, y, z, ry) {
  const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
  const bowl = new THREE.SphereGeometry(0.52, 22, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.36);
  bowl.scale(1, 0.75, 1).rotateX(-0.42).translate(0, 0.78, 0.04);
  const uv = bowl.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 1.6);
  kit.add('rattan', bowl.applyMatrix4(m));
  kit.add('rattan', new THREE.TorusGeometry(0.5, 0.028, 6, 26).rotateX(-Math.PI / 2 - 0.42).translate(0, 0.79, 0.03).applyMatrix4(m));
  kit.add('rattan', new THREE.TorusGeometry(0.3, 0.035, 6, 20).rotateX(Math.PI / 2).translate(0, 0.04, 0).applyMatrix4(m));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    kit.add('rattan', rod(V(Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3), V(Math.cos(a) * 0.16, 0.5, Math.sin(a) * 0.16), 0.022).applyMatrix4(m));
  }
  const cush = new THREE.CylinderGeometry(0.4, 0.42, 0.12, 20, 1);
  cush.scale(1, 1, 1).rotateX(-0.36).translate(0, 0.52, 0.06);
  const cu = cush.attributes.uv;
  for (let i = 0; i < cu.count; i++) cu.setXY(i, cu.getX(i) * 2, cu.getY(i) * 0.4);
  kit.add('gingham', cush.applyMatrix4(m));
}
/** Xích đu trứng treo (vỏ đan mây hở phía trước + đệm), gốc toạ độ = điểm treo; trả về nhóm geometry để lắc */
function eggSwing(K) {
  const k = new Kit();
  const shell = new THREE.SphereGeometry(0.5, 26, 16, Math.PI * 0.5 + 0.95, Math.PI * 2 - 1.9, 0.15, Math.PI - 0.3);
  shell.scale(1, 1.3, 0.95).translate(0, -1.55, 0);
  const uv = shell.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 3);
  k.add('rattan', shell);
  const seat = new THREE.CylinderGeometry(0.4, 0.42, 0.13, 22);
  seat.translate(0, -1.95, 0.05);
  k.add('gingham', seat);
  k.add('rope', rod(V(0, 0, 0), V(0, -0.82, 0), 0.016));
  k.add('rusty', new THREE.TorusGeometry(0.05, 0.012, 6, 12).translate(0, -0.84, 0));
  k.add('rusty', new THREE.TorusGeometry(0.035, 0.01, 6, 10).translate(0, 0.0, 0));
  return k;
}
/** Ghế lười (túi đậu): khối cầu bẹt, đáy phẳng, lõm chỗ ngồi */
function beanBag(r) {
  const g = new THREE.SphereGeometry(r, 22, 14),
    p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    y *= 0.62;
    if (y < -r * 0.38) y = -r * 0.38 - (y + r * 0.38) * 0.05;
    const top = Math.max(0, y) / (r * 0.62),
      dz = z / r;
    y -= top * top * 0.18 * r * (1 - Math.abs(dz - 0.2));
    x *= 1 + 0.06 * Math.sin(z * 9);
    p.setXYZ(i, x, y + r * 0.38, z);
  }
  g.computeVertexNormals();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 11, uv.getY(i) * 5.5);
  return g;
}
/** Cốc sứ có quai (gốc = đáy) */
function cupGeo() {
  const pts = [V(0, 0, 0), V(0.032, 0, 0), V(0.035, 0.005, 0), V(0.04, 0.07, 0), V(0.037, 0.072, 0), V(0.033, 0.01, 0), V(0, 0.01, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  const g = new THREE.LatheGeometry(pts, 14),
    h = new THREE.TorusGeometry(0.02, 0.005, 5, 10, Math.PI).rotateZ(-Math.PI / 2).translate(0.041, 0.038, 0);
  return mergeGeometries([prep(g), prep(h)]);
}
/** Ly thuỷ tinh (gốc = đáy) */
function glassGeo() {
  const pts = [[0, 0], [0.03, 0], [0.032, 0.012], [0.038, 0.11], [0.035, 0.11], [0.029, 0.014], [0, 0.014]].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 14);
}
/** Máy pha espresso kiểu cần gạt, thân thép, đỉnh đồng (gốc = tâm đáy, mặt trước +z) */
function espresso(kit, x, y, z, ry, K) {
  const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z),
    A = (k, g) => kit.add(k, g.applyMatrix4(m));
  A('steel', box(0.62, 0.36, 0.44, 0, 0.18, 0, 0.6));
  A('steel', box(0.6, 0.03, 0.18, 0, 0.02, 0.29, 0.6)); // khay giọt
  A('copper', new THREE.CylinderGeometry(0.17, 0.2, 0.24, 20).translate(0, 0.48, -0.02));
  A('copper', new THREE.SphereGeometry(0.17, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.6, -0.02));
  A('steel', new THREE.SphereGeometry(0.035, 10, 6).translate(0, 0.78, -0.02));
  for (const s of [-0.15, 0.15]) {
    A('copper', new THREE.CylinderGeometry(0.045, 0.05, 0.12, 14).translate(s, 0.26, 0.25));
    A('steel', new THREE.CylinderGeometry(0.04, 0.04, 0.03, 14).translate(s, 0.19, 0.27));
    A('top', rod(V(s, 0.185, 0.29), V(s, 0.17, 0.46), 0.014)); // tay cầm tay pha
    A('steel', rod(V(s, 0.32, 0.27), V(s, 0.62, 0.4), 0.012)); // cần gạt
    A('top', new THREE.SphereGeometry(0.03, 10, 6).translate(s, 0.64, 0.41));
  }
  A('steel', rod(V(0.3, 0.3, 0.12), V(0.36, 0.08, 0.26), 0.007)); // vòi đánh sữa
  A('ceramic', new THREE.CylinderGeometry(0.045, 0.045, 0.012, 16).rotateX(Math.PI / 2).translate(0, 0.27, 0.225)); // mặt đồng hồ
  // máy xay hạt
  A('steel', box(0.18, 0.32, 0.22, 0.48, 0.16, -0.02, 0.4));
  A('glass', new THREE.CylinderGeometry(0.1, 0.05, 0.2, 14, 1, true).translate(0.48, 0.42, -0.02));
  A('beans', new THREE.CylinderGeometry(0.075, 0.05, 0.1, 14).translate(0.48, 0.37, -0.02));
}

/* ---------------- dựng cảnh ---------------- */
export function addHonNgoc(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group();
  group.name = 'honngoc';
  const ts = level == 'low' ? 512 : 1024,
    K = rngKit(mulberry32(911));
  const look = { sat: 0.72, k: 0.92, moss: 0.04, rough: 0.82, env: 0.3 };
  const linenT = pbr('rough_linen', ts);
  const M = {
    deck: matte(pbrMat('weathered_planks', ts), { ...look, sat: 0.6, k: 1 }),
    frame: matte(pbrMat('raw_plank_wall', ts), look),
    siding: matte(pbrMat('weathered_plank_siding', ts), { ...look, sat: 0.75, k: 1 }),
    bamboo: matte(pbrMat('bamboo_wall', ts), { ...look, sat: 0.85, k: 1 }),
    roof: matte(pbrMat('reed_roof_03', ts), { sat: 0.72, k: 0.95, moss: 0.12, rough: 0.92, env: 0.22 }),
    roofIn: matte(pbrMat('reed_roof_03', ts), { sat: 0.6, k: 0.55, rough: 0.95, env: 0.15 }),
    pile: matte(pbrMat('bark_willow_02', ts), { ...look, sat: 0.62 }),
    post: matte(pbrMat('bark_brown_02', ts), { ...look, sat: 0.7, k: 1.1 }),
    floorIn: matte(pbrMat('wood_floor_worn', ts), { ...look, sat: 0.85, k: 1 }),
    top: matte(pbrMat('old_wood_floor', ts), { ...look, sat: 0.85, k: 0.95 }),
    rattan: matte(pbrMat('tatami_mat', ts, 1, { side: THREE.DoubleSide }), { sat: 0.15, k: 1.1, rough: 0.85, env: 0.25, tint: [1.25, 0.92, 0.55] }),
    gingham: matte(pbrMat('gingham_check', ts), { sat: 0.9, k: 1, rough: 0.92, env: 0.2 }),
    burlap: matte(pbrMat('burlap_fabric061', ts), { sat: 0.85, k: 1.05, rough: 0.95, env: 0.2 }),
    linen: matte(pbrMat('rough_linen', ts), { sat: 0.4, k: 1.2, rough: 0.92, env: 0.2 }),
    rope: matte(pbrMat('rope001', 512), { sat: 0.55, k: 1.1, rough: 0.9, env: 0.2 }),
    stone: matte(pbrMat('rock_face_03', 512), { sat: 0.35, k: 1.15, moss: 0.25, rough: 0.9, env: 0.25 }),
    rusty: matte(pbrMat('rusty_metal_02', 512), { sat: 0.8, k: 0.9, rough: 0.72, env: 0.4 }),
    steel: metal('metal027', 512, { color: 0xd8dadc }),
    copper: metal('copper_metal035', 512),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.4, roughnessMap: pbr('surface_imperfections003', 512).arm, envMapIntensity: 0.7 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xe6efec, transparent: true, opacity: 0.32, roughness: 0.06, envMapIntensity: 1.3, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    beans: new THREE.MeshStandardMaterial({ color: 0x3a2214, roughness: 0.55 }),
    net: new THREE.MeshStandardMaterial({ map: linenT.map, color: 0xd8d0c2, transparent: true, opacity: 0.2, roughness: 1, envMapIntensity: 0.15, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }),
    curtain: matte(pbrMat('rough_linen', ts, 1, { emissive: new THREE.Color(1, 0.62, 0.3), emissiveMap: linenT.map, emissiveIntensity: 0, side: THREE.DoubleSide }), { sat: 0.5, k: 1.1, rough: 0.95, env: 0.15, tint: [1.05, 0.98, 0.88] }),
    shade: matte(pbrMat('rough_linen', 512, 1, { emissive: new THREE.Color(1, 0.66, 0.34), emissiveMap: linenT.map, emissiveIntensity: 0, side: THREE.DoubleSide }), { sat: 0.5, k: 1.1, rough: 0.95, env: 0.15 }),
    bulb: new THREE.MeshStandardMaterial({ color: 0x3a3024, emissive: new THREE.Color(1, 0.66, 0.3), emissiveIntensity: 0, roughness: 0.3 }),
    wire: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 }),
    board: new THREE.MeshStandardMaterial({ map: chalkMenu(), roughness: 0.95, envMapIntensity: 0.2 }),
    sign: new THREE.MeshStandardMaterial({ map: signTex('Cà phê Hoàng Hôn', 'Ngắm hoàng hôn trên biển'), transparent: true, roughness: 0.9, depthWrite: false }),
  };
  M.deck.color.setRGB(1.25, 1.1, 0.95);
  M.post.color.setRGB(0.95, 0.85, 0.75);
  M.siding.color.setRGB(1.05, 0.95, 0.85);
  const kit = new Kit();
  const segs = [],
    circles = [],
    zoneGroups = [];
  const SEG = (F, x0, z0, x1, z1, r, top) => {
    const [ax, az] = F.toW(x0, z0),
      [bx, bz] = F.toW(x1, z1);
    segs.push({ ax, az, bx, bz, r, top });
  };
  const CIRC = (F, x, z, r, y) => {
    const [wx, wz] = F.toW(x, z);
    circles.push({ x: wx, z: wz, r, y });
  };
  const models = []; // { id, F, x, y, z, ry, h (cao mong muốn) | s }
  const lanterns = [];
  const bulbs = [];
  const swings = [];

  /* ======================= QUÁN CÀ PHÊ ======================= */
  {
    const C = CAFE,
      F = C.F,
      E = C.E,
      HX = C.HX;
    kit.at(C);
    // --- sàn ván + nẹp mép + dầm dưới sàn ---
    kit.add('deck', box(2 * HX, 0.08, C.Z1 - C.Z0, 0, F - 0.04, (C.Z0 + C.Z1) / 2, 2.0));
    kit.add('deck', box(2 * C.DW, 0.08, C.Z0 - C.LZ, 0, F - 0.04, (C.Z0 + C.LZ) / 2, 2.0));
    for (const [x0, x1, z0, z1] of [
      [-HX, HX, C.Z1, C.Z1],
      [-HX, -HX, C.Z0, C.Z1],
      [HX, HX, C.Z0, C.Z1],
    ])
      kit.add('frame', beam(V(x0, F - 0.13, z0), V(x1, F - 0.13, z1), 0.05, 0.18, K));
    for (let z = C.Z0 + 0.5; z < C.Z1; z += 1.0) kit.add('frame', beam(V(-HX + 0.05, F - 0.17, z), V(HX - 0.05, F - 0.17, z), 0.07, 0.16, K));
    const PX = [-6.85, -3.4, 0, 3.4, 6.85],
      PZ = [-7.85, -5.2, -2.6, 0, 2.6, 5.2, 7.85];
    for (const x of PX) kit.add('frame', beam(V(x, F - 0.33, C.Z0 + 0.1), V(x, F - 0.33, C.Z1 - 0.1), 0.14, 0.16, K));
    // --- cọc gỗ tròn xuống đáy biển + giằng chéo ngoài cùng ---
    const pileTop = F - 0.4;
    const pileBot = (x, z) => {
      const [wx, wz] = C.toW(x, z);
      return hAt(wx, wz) - 0.4;
    };
    for (const x of PX)
      for (const z of PZ) {
        const y0 = pileBot(x, z);
        if (y0 > pileTop - 0.3) continue;
        kit.add('pile', log(0.13, x, z, y0, pileTop, K, 1.4));
        addSwimPole(...C.toW(x, z), 0.15, y0, F);
      }
    for (const z of [-10.4, C.LZ + 0.25])
      for (const x of [-0.85, 0.85]) {
        kit.add('pile', log(0.11, x, z, pileBot(x, z), pileTop, K, 1.4));
        addSwimPole(...C.toW(x, z), 0.13, pileBot(x, z), F);
      }
    for (const x of [-0.85, 0.85]) kit.add('frame', beam(V(x, F - 0.25, C.Z0), V(x, F - 0.25, C.LZ + 0.1), 0.1, 0.14, K));
    for (const [xa, xb, za, zb] of [
      [-6.85, -3.4, C.Z1 - 0.15, C.Z1 - 0.15],
      [3.4, 6.85, C.Z1 - 0.15, C.Z1 - 0.15],
      [-HX + 0.15, -HX + 0.15, 2.6, 5.2],
      [HX - 0.15, HX - 0.15, 2.6, 5.2],
      [-HX + 0.15, -HX + 0.15, -2.6, 0],
      [HX - 0.15, HX - 0.15, -2.6, 0],
    ]) {
      const yb = Math.max(pileBot(xa, za), pileBot(xb, zb)) + 0.6;
      kit.add('frame', beam(V(xa, yb, za), V(xb, F - 0.45, zb), 0.06, 0.12, K));
    }
    // --- cột gỗ tròn + xà đỉnh + kèo ngang ---
    const posts = [];
    for (const x of [-6.9, -3.45, 0, 3.45, 6.9]) posts.push([x, C.ZR]);
    for (const x of [-6.9, -3.45, -1.05, 1.05, 3.45, 6.9]) posts.push([x, C.Z0 + 0.06]);
    for (const z of [-4.6, -1.5]) posts.push([-6.9, z], [6.9, z]);
    for (const [x, z] of posts) kit.add('post', log(0.12, x, z, F, E, K, 1.2));
    for (const [x, z] of posts.filter((p) => p[1] == C.ZR)) CIRC(C, x, z, 0.14, F);
    kit.add('frame', beam(V(-7, E - 0.08, C.ZR), V(7, E - 0.08, C.ZR), 0.14, 0.2, K));
    kit.add('frame', beam(V(-7, E - 0.08, C.Z0 + 0.06), V(7, E - 0.08, C.Z0 + 0.06), 0.14, 0.2, K));
    for (const x of [-6.9, 6.9]) kit.add('frame', beam(V(x, E - 0.08, C.Z0), V(x, E - 0.08, C.ZR), 0.14, 0.2, K));
    for (const x of [-3.45, 0, 3.45]) kit.add('frame', beam(V(x, E - 0.02, C.Z0), V(x, E - 0.02, C.ZR + 1.1), 0.12, 0.18, K));
    // --- mái lá bốn mái ---
    const roof = hipRoof(kit, -8.0, 8.0, C.Z0 - 1.0, C.ZR + 1.25, E - 0.12, 4.0, K);
    // vì kèo dưới mái (thấy từ trong quán)
    for (const x of [-3.45, 0, 3.45]) {
      kit.add('frame', beam(V(x, E, C.Z0 + 0.2), V(x, roof.yR - 0.45, (C.Z0 + C.ZR) / 2 - 0.4), 0.08, 0.12, K));
      kit.add('frame', beam(V(x, E, C.ZR - 0.1), V(x, roof.yR - 0.45, (C.Z0 + C.ZR) / 2 + 0.4), 0.08, 0.12, K));
      kit.add('post', log(0.07, x, (C.Z0 + C.ZR) / 2, E, roof.yR - 0.35, K, 1));
    }
    // --- vách: hai bên nửa vách + cửa sổ trống; vách sau cao có cửa ra vào ---
    for (const x of [-6.97, 6.97]) {
      wallZ(kit, 'siding', C.Z0 + 0.1, C.ZR - 0.1, x, F, E - 0.18, [{ a0: -7.2, a1: -5.0, b0: F + 1.0, b1: F + 2.15 }, { a0: -4.2, a1: -1.9, b0: F + 1.0, b1: F + 2.15 }, { a0: -1.1, a1: 1.2, b0: F + 1.0, b1: F + 2.15 }], 0.07, 2.0);
      kit.add('frame', box(0.16, 0.05, C.ZR - C.Z0 - 0.2, x, F + 1.0, (C.Z0 + C.ZR) / 2, 1.5)); // bậu cửa sổ
    }
    wallX(kit, 'siding', -6.9, 6.9, C.Z0 + 0.03, F, E - 0.18, [{ a0: -C.DW, a1: C.DW, b0: F - 0.1, b1: F + 2.2 }, { a0: 3.9, a1: 5.6, b0: F + 1.25, b1: F + 2.0 }], 0.07, 2.0);
    kit.add('frame', box(2 * C.DW + 0.2, 0.14, 0.16, 0, F + 2.27, C.Z0 + 0.03, 1.5)); // lanh tô cửa
    for (const x of [-C.DW - 0.05, C.DW + 0.05]) kit.add('frame', box(0.1, 2.2, 0.16, x, F + 1.1, C.Z0 + 0.03, 1.5));
    // biển tên trên cửa (mặt ngoài)
    kit.add('frame', box(3.2, 0.62, 0.05, 0, F + 2.62, C.Z0 - 0.06, 1.4));
    {
      const g = new THREE.PlaneGeometry(3.0, 0.75).rotateY(Math.PI).translate(0, F + 2.62, C.Z0 - 0.09);
      kit.add('sign', g);
    }
    // --- lan can hiên + chiếu nghỉ ---
    const rail = (x0, z0, x1, z1, posts = true) => {
      for (const y of [F + 0.95, F + 0.5]) kit.add('frame', beam(V(x0, y, z0), V(x1, y, z1), 0.06, y > F + 0.9 ? 0.11 : 0.07, K));
      kit.add('top', beam(V(x0, F + 1.02, z0), V(x1, F + 1.02, z1), 0.14, 0.04, K));
      if (posts) {
        const L = Math.hypot(x1 - x0, z1 - z0),
          n = Math.max(1, Math.round(L / 1.3));
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          kit.add('frame', box(0.1, 1.0, 0.1, x0 + (x1 - x0) * t, F + 0.5, z0 + (z1 - z0) * t, 1.2));
        }
      }
      // song chắn dọc
      const L = Math.hypot(x1 - x0, z1 - z0),
        m = Math.round(L / 0.16);
      for (let i = 1; i < m; i++) {
        const t = i / m;
        kit.add('frame', box(0.035, 0.42, 0.035, x0 + (x1 - x0) * t, F + 0.73, z0 + (z1 - z0) * t, 1.2));
      }
      SEG(C, x0, z0, x1, z1, 0.07, F + 1.05);
    };
    rail(-HX + 0.05, C.ZR + 0.1, -HX + 0.05, C.Z1 - 0.05);
    rail(-HX + 0.05, C.Z1 - 0.05, HX - 0.05, C.Z1 - 0.05);
    rail(HX - 0.05, C.Z1 - 0.05, HX - 0.05, C.ZR + 0.1);
    rail(-C.DW + 0.05, C.Z0 - 0.1, -C.DW + 0.05, C.LZ + 1.4);
    rail(C.DW - 0.05, C.Z0 - 0.1, C.DW - 0.05, C.LZ + 1.4);
    // va chạm vách
    SEG(C, -6.97, C.Z0, -C.DW, C.Z0, 0.08, F + 3);
    SEG(C, C.DW, C.Z0, 6.97, C.Z0, 0.08, F + 3);
    SEG(C, -6.97, C.Z0, -6.97, C.ZR, 0.08, F + 3);
    SEG(C, 6.97, C.Z0, 6.97, C.ZR, 0.08, F + 3);
    // cột dây đèn ở 3 góc / giữa mép hiên (cao hơn lan can)
    const PL = [
      [-HX + 0.05, C.Z1 - 0.05],
      [0, C.Z1 - 0.05],
      [HX - 0.05, C.Z1 - 0.05],
    ];
    for (const [x, z] of PL) {
      kit.add('post', log(0.06, x, z, F + 1.0, F + 2.75, K, 1));
      kit.add('rusty', box(0.05, 0.05, 0.2, x, F + 2.7, z - 0.08, 0.4));
    }
    // dây đèn bóng tròn: từ mép mái ra cột hiên, chạy ngang mép hiên, dọc mép trước mái
    {
      const top = (x) => V(x, E - 0.25, C.ZR + 0.05);
      const pt = ([x, z]) => V(x, F + 2.68, z - 0.12);
      const kitB = new Kit().at(C);
      strand(kitB, top(-6.9), pt(PL[0]), 0.35, 0.5, bulbs);
      strand(kitB, top(0), pt(PL[1]), 0.4, 0.5, bulbs);
      strand(kitB, top(6.9), pt(PL[2]), 0.35, 0.5, bulbs);
      strand(kitB, pt(PL[0]), pt(PL[1]), 0.3, 0.5, bulbs);
      strand(kitB, pt(PL[1]), pt(PL[2]), 0.3, 0.5, bulbs);
      strand(kitB, top(-3.45), pt(PL[1]), 0.45, 0.5, bulbs);
      strand(kitB, top(3.45), pt(PL[1]), 0.45, 0.5, bulbs);
      strand(kitB, top(-6.9).add(V(0, 0.05, 0.05)), top(6.9).add(V(0, 0.05, 0.05)), 0.12, 0.45, bulbs);
      for (const g of kitB.g.wire) kit.g.wire = [...(kit.g.wire || []), g];
    }
    // --- quầy bar (mặt quầy tre + mặt gỗ), quầy sau, kệ ly, máy pha cà phê ---
    {
      const x0 = 2.3,
        x1 = 6.6,
        zq = -5.0;
      kit.add('bamboo', box(x1 - x0, 1.0, 0.08, (x0 + x1) / 2, F + 0.5, zq + 0.26, 1.2));
      kit.add('bamboo', box(0.08, 1.0, 0.6, x0 + 0.04, F + 0.5, zq, 1.2));
      kit.add('frame', box(x1 - x0, 0.9, 0.5, (x0 + x1) / 2, F + 0.45, zq - 0.05, 1.5));
      kit.add('top', box(x1 - x0 + 0.1, 0.06, 0.72, (x0 + x1) / 2 - 0.05, F + 1.04, zq + 0.02, 1.6));
      kit.add('frame', box(x1 - x0, 0.06, 0.1, (x0 + x1) / 2, F + 0.22, zq + 0.36, 1.5)); // gác chân
      SEG(C, x0 - 0.05, zq, x1 + 0.3, zq, 0.36, F + 1.15);
      // quầy sau sát vách
      const zb = C.Z0 + 0.35;
      kit.add('frame', box(x1 - 1.8 + 0.4, 0.86, 0.56, (1.8 + x1 + 0.4) / 2, F + 0.43, zb, 1.5));
      kit.add('top', box(x1 - 1.8 + 0.4, 0.05, 0.6, (1.8 + x1 + 0.4) / 2, F + 0.885, zb, 1.6));
      SEG(C, 1.8, zb, x1 + 0.3, zb, 0.32, F + 1.0);
      espresso(kit, 4.6, F + 0.91, zb - 0.02, 0, K);
      // kệ ly treo vách (2 tầng)
      const cups = [],
        glasses = [];
      for (const y of [F + 1.45, F + 1.88]) {
        kit.add('top', box(2.9, 0.04, 0.26, 3.75, y, C.Z0 + 0.2, 1.4));
        for (const x of [2.4, 3.75, 5.1]) kit.add('rusty', box(0.03, 0.18, 0.2, x, y - 0.1, C.Z0 + 0.17, 0.4));
        for (let x = 2.45; x < 5.1; x += 0.13) (y < F + 1.6 ? cups : glasses).push([x + K.r(-0.02, 0.02), y + 0.02, C.Z0 + 0.2 + K.r(-0.03, 0.03)]);
      }
      // cốc úp trên quầy sau + ly trên quầy
      for (let i = 0; i < 6; i++) cups.push([2.3 + i * 0.12, F + 0.91, zb + 0.1]);
      for (const [x, z] of [[3.1, zq + 0.05], [5.6, zq + 0.1], [6.2, zq - 0.05]]) glasses.push([x, F + 1.07, z]);
      const cg = cupGeo(),
        gg = glassGeo();
      for (const [x, y, z] of cups) kit.add('ceramic', cg.clone().rotateY(K.r(0, 6.28)).translate(x, y, z));
      for (const [x, y, z] of glasses) kit.add('glass', gg.clone().translate(x, y, z));
      // cốc + đĩa trên các bàn khách đặt sau (theo vị trí bàn)
      models.push({ id: 'vintage_electric_kettle', F: C, x: 2.6, y: F + 0.91, z: zb, ry: 0.4, h: 0.26 });
      models.push({ id: 'wicker_basket_01', F: C, x: 6.2, y: F + 0.91, z: zb, ry: 0.1, h: 0.2 });
      models.push({ id: 'potted_plant_04', F: C, x: 2.55, y: F + 1.07, z: zq, ry: 0.3, h: 0.2 });
      for (const [i, x] of [2.9, 4.2, 5.5].entries()) {
        models.push({ id: 'bar_chair_round_01', F: C, x, y: F, z: zq + 0.85, ry: K.r(0, 6.28) + i, h: 0.78 });
        CIRC(C, x, zq + 0.85, 0.24, F);
      }
    }
    // --- bảng menu phấn trên vách sau (bên trái cửa) ---
    {
      const x = -4.0,
        y = F + 1.65,
        z = C.Z0 + 0.1;
      kit.add('frame', box(2.62, 1.82, 0.05, x, y, z, 1.2));
      kit.add('board', new THREE.PlaneGeometry(2.45, 1.68).translate(x, y, z + 0.03));
      kit.add('frame', box(2.62, 0.05, 0.1, x, y - 0.93, z + 0.04, 1.2)); // máng phấn
    }
    // --- bàn ghế: trong phòng (bộ bàn gấp gỗ), góc ghế mây, hiên (bàn + ghế lười + gối) ---
    const tables = [
      [-5.0, -5.6, 0.2],
      [-5.0, -2.4, -0.15],
      [-2.4, -4.0, 0.5],
      [-4.4, 4.2, 0.1],
      [4.3, 4.4, -0.3],
      [0.2, 5.3, 0.35],
    ];
    for (const [x, z, ry] of tables) {
      models.push({ id: 'outdoor_table_chair_set_01', F: C, x, y: F, z, ry, s: 1 });
      CIRC(C, x, z, 0.62, F);
      lanterns.push({ F: C, x: x + 0.05, y: F + 0.74, z: z + 0.05 });
    }
    // góc ghế mây + bàn trà gỗ thấp
    rattanChair(kit, 3.2, F, -1.3, Math.PI * 0.85);
    rattanChair(kit, 5.4, F, -1.0, -Math.PI * 0.8);
    rattanChair(kit, 4.4, F, 0.6, Math.PI * 0.05);
    for (const [x, z] of [[3.2, -1.3], [5.4, -1.0], [4.4, 0.6]]) CIRC(C, x, z, 0.5, F);
    kit.add('top', new THREE.CylinderGeometry(0.42, 0.42, 0.05, 24).translate(4.35, F + 0.42, -0.6));
    kit.add('frame', new THREE.CylinderGeometry(0.06, 0.12, 0.4, 10).translate(4.35, F + 0.2, -0.6));
    CIRC(C, 4.35, -0.6, 0.44, F);
    lanterns.push({ F: C, x: 4.35, y: F + 0.445, z: -0.6 });
    // ghế lười + gối trên hiên (sát lan can, nhìn ra biển)
    for (const [x, z, k] of [
      [-2.6, 7.0, 'burlap'],
      [-1.5, 7.15, 'gingham'],
      [2.0, 7.1, 'burlap'],
      [5.6, 6.9, 'gingham'],
    ]) {
      kit.add(k, beanBag(0.46).rotateY(Math.PI + K.r(-0.3, 0.3)).translate(x, F, z));
      CIRC(C, x, z, 0.42, F);
    }
    models.push({ id: 'throw_pillows_01', F: C, x: -2.0, y: F + 0.02, z: 6.55, ry: 0.4, h: 0.3 });
    models.push({ id: 'throw_pillows_01', F: C, x: 3.0, y: F + 0.02, z: 6.6, ry: -0.6, h: 0.3 });
    // xích đu trứng treo dưới mép mái trước (nhìn ra biển)
    for (const x of [-5.3, 5.3]) {
      const pv = V(x, E - 0.1, C.ZR + 0.75);
      kit.add('frame', beam(V(x - 0.7, E - 0.02, C.ZR), V(x - 0.7, E - 0.02, C.ZR + 1.15), 0.1, 0.14, K));
      kit.add('frame', beam(V(x + 0.7, E - 0.02, C.ZR), V(x + 0.7, E - 0.02, C.ZR + 1.15), 0.1, 0.14, K));
      kit.add('frame', beam(V(x - 0.75, E - 0.1, C.ZR + 0.75), V(x + 0.75, E - 0.1, C.ZR + 0.75), 0.1, 0.12, K));
      swings.push({ F: C, p: pv, ry: K.r(-0.15, 0.15), ph: K.r(0, 6) });
      CIRC(C, x, C.ZR + 0.75, 0.6, F);
    }
    // chậu cây lớn ở góc phòng / góc hiên / cạnh cửa
    for (const [x, z] of [
      [-6.3, C.ZR - 0.5],
      [6.3, 1.0],
      [-6.3, C.Z1 - 0.6],
      [6.3, C.Z1 - 0.6],
      [-1.7, C.Z0 + 0.5],
    ]) {
      models.push({ id: 'potted_plant_01', F: C, x, y: F, z, ry: K.r(0, 6.28), h: 1.05 });
      CIRC(C, x, z, 0.32, F);
    }
    for (const [x, z] of tables.slice(0, 2).map((t) => [t[0] - 0.3, t[1] + 0.25])) models.push({ id: 'potted_plant_04', F: C, x, y: F + 0.735, z, ry: K.r(0, 6), h: 0.16 });
    // bảng phấn đứng ngoài cửa (trên đất cạnh lối đi)
    {
      const [wx, wz] = C.toW(1.9, C.LZ - 0.4);
      models.push({ id: 'standing_chalkboard_01', F: null, x: wx, y: hAt(wx, wz), z: wz, ry: C.yaw + Math.PI + 0.5, h: 1.0 });
      circles.push({ x: wx, z: wz, r: 0.4, y: hAt(wx, wz) });
      const [px, pz] = C.toW(-1.8, C.LZ - 0.2);
      models.push({ id: 'planter_pot_clay', F: null, x: px, y: hAt(px, pz), z: pz, ry: 0, h: 0.42 });
      models.push({ id: 'potted_plant_04', F: null, x: px, y: hAt(px, pz) + 0.3, z: pz, ry: 1, h: 0.22 });
      circles.push({ x: px, z: pz, r: 0.3, y: hAt(px, pz) });
    }
    zoneGroups.push({
      F: C,
      r: 20,
      rects: [
        { x0: -HX, x1: HX, z0: C.Z0, z1: C.Z1, y: F },
        { x0: -C.DW, x1: C.DW, z0: C.LZ, z1: C.Z0 + 0.01, y: F },
      ],
    });
  }

  /* ======================= BUNGALOW ======================= */
  for (const B of BUNGALOWS) {
    const F = B.F,
      E = F + BG.H,
      { RW, RD, PZ, SX } = BG;
    const Kb = rngKit(mulberry32(300 + B.i * 17));
    kit.at(B);
    // sàn: trong phòng gỗ trong nhà; hiên + lối bên ván hiên
    kit.add('floorIn', box(2 * RW, 0.08, 2 * RD, 0, F - 0.04, 0, 1.6));
    kit.add('deck', box(RW - SX, 0.08, PZ - RD, (SX + RW) / 2, F - 0.04, (RD + PZ) / 2, 2.0));
    kit.add('deck', box(-RW - SX, 0.08, 2 * RD, (SX - RW) / 2, F - 0.04, 0, 2.0));
    for (const z of [-RD + 0.1, 0, RD, PZ - 0.1]) kit.add('frame', beam(V(SX + 0.05, F - 0.18, z), V(RW - 0.05, F - 0.18, z), 0.12, 0.18, Kb));
    for (const x of [SX + 0.1, -RW, 0, RW - 0.1]) kit.add('frame', beam(V(x, F - 0.32, -RD), V(x, F - 0.32, PZ), 0.12, 0.14, Kb));
    // cột nhà sàn (chân ẩm)
    for (const x of [SX + 0.12, -RW, 0, RW - 0.1])
      for (const z of [-RD + 0.1, 0, RD, PZ - 0.12]) {
        const [wx, wz] = B.toW(x, z),
          y0 = hAt(wx, wz) - 0.3;
        if (y0 > F - 0.6) continue;
        kit.add('pile', log(0.1, x, z, y0, F - 0.36, Kb, 1.3));
        addSwimPole(wx, wz, 0.12, y0, F);
      }
    // giằng chéo phía biển
    for (const [x0, x1] of [[-RW, 0], [0, RW - 0.1]]) {
      const [wx, wz] = B.toW(x0, PZ - 0.12),
        y0 = hAt(wx, wz) + 0.3;
      if (F - y0 > 1.2) kit.add('frame', beam(V(x0, y0, PZ - 0.12), V(x1, F - 0.45, PZ - 0.12), 0.05, 0.1, Kb));
    }
    // vách tre (cửa chính giữa mặt trước, cửa sổ ba mặt)
    const winY = [F + 0.95, F + 1.85];
    wallX(kit, 'bamboo', -RW, RW, RD, F, E, [{ a0: -0.45, a1: 0.45, b0: F - 0.1, b1: F + 2.05 }, { a0: 0.85, a1: 1.6, b0: winY[0], b1: winY[1] }, { a0: -1.6, a1: -0.85, b0: winY[0], b1: winY[1] }], 0.07, 1.4);
    wallX(kit, 'bamboo', -RW, RW, -RD, F, E, [{ a0: -0.5, a1: 0.5, b0: winY[0], b1: winY[1] }], 0.07, 1.4);
    for (const x of [-RW, RW]) wallZ(kit, 'bamboo', -RD, RD, x, F, E, [{ a0: -0.4, a1: 0.8, b0: winY[0], b1: winY[1] }], 0.07, 1.4);
    // khung cửa sổ + rèm vải (sáng ấm ban đêm)
    const winFrame = (cx, cz, w, h, along) => {
      const g = [];
      for (const s of [-1, 1]) g.push(along ? box(0.06, h + 0.1, 0.11, cx + (s * w) / 2, (winY[0] + winY[1]) / 2, cz, 1.2) : box(0.11, h + 0.1, 0.06, cx, (winY[0] + winY[1]) / 2, cz + (s * w) / 2, 1.2));
      for (const y of winY) g.push(along ? box(w + 0.12, 0.06, 0.12, cx, y, cz, 1.2) : box(0.12, 0.06, w + 0.12, cx, y, cz, 1.2));
      for (const q of g) kit.add('frame', q);
      const p = new THREE.PlaneGeometry(along ? w : w, h);
      if (!along) p.rotateY(Math.PI / 2);
      kit.add('curtain', p.translate(cx, (winY[0] + winY[1]) / 2, cz));
    };
    winFrame(1.225, RD - 0.02, 0.75, 0.9, true);
    winFrame(-1.225, RD - 0.02, 0.75, 0.9, true);
    winFrame(0, -RD + 0.02, 1.0, 0.9, true);
    for (const x of [-RW, RW]) winFrame(x, -0.2, 1.2, 0.9, false);
    // khung cửa + cánh cửa mở vào trong
    for (const x of [-0.5, 0.5]) kit.add('frame', box(0.08, 2.1, 0.12, x, F + 1.05, RD, 1.2));
    kit.add('frame', box(1.08, 0.1, 0.12, 0, F + 2.1, RD, 1.2));
    {
      const door = box(0.88, 2.0, 0.04, -0.44, 0, 0, 1.2);
      door.rotateY(-1.75).translate(0.45, F + 1.01, RD - 0.06);
      kit.add('frame', door);
      kit.add('rusty', new THREE.SphereGeometry(0.025, 8, 6).translate(-0.8, 0, 0.03).rotateY(-1.75).translate(0.45, F + 0.98, RD - 0.06));
    }
    // mái lá hai mái (sống mái chạy ra biển), phủ cả hiên; đầu hồi vách tre
    {
      const hw = RW + 0.75,
        yE = E - 0.25,
        yR = E + 2.0,
        z0 = -RD - 0.6,
        z1 = PZ + 0.45;
      const P = (x, y, z) => V(x, y, z);
      slab([P(-hw, yE, z1), P(-hw, yE, z0), P(0, yR, z0), P(0, yR, z1)], 2.2, 0.3, 'roof', 'roofIn', kit);
      slab([P(hw, yE, z0), P(hw, yE, z1), P(0, yR, z1), P(0, yR, z0)], 2.2, 0.3, 'roof', 'roofIn', kit);
      kit.add('roof', rod(P(0, yR + 0.05, z0 - 0.05), P(0, yR + 0.05, z1 + 0.05), 0.17, 10));
      const ry = (x) => yE + (1 - Math.abs(x) / hw) * (yR - yE) - 0.32;
      for (const z of [RD, -RD]) {
        const s = new THREE.Shape();
        s.moveTo(-RW, E);
        s.lineTo(RW, E);
        s.lineTo(RW, ry(RW));
        s.lineTo(0, ry(0));
        s.lineTo(-RW, ry(RW));
        s.closePath();
        const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false }).translate(0, 0, z - 0.035);
        kit.add('bamboo', boxUV(g, 1.4));
      }
      // xà nóc, xà đầu cột, cột hiên
      kit.add('frame', beam(V(0, yR - 0.35, z0 + 0.1), V(0, yR - 0.35, z1 - 0.1), 0.1, 0.14, Kb));
      for (const x of [-RW, RW]) kit.add('frame', beam(V(x, E + 0.02, -RD), V(x, E + 0.02, PZ - 0.1), 0.12, 0.14, Kb));
      kit.add('frame', beam(V(-RW - 0.1, E + 0.02, PZ - 0.1), V(RW + 0.1, E + 0.02, PZ - 0.1), 0.12, 0.14, Kb));
      for (const x of [-RW + 0.05, RW - 0.05]) {
        kit.add('post', log(0.08, x, PZ - 0.1, F, E + 0.02, Kb, 1));
        CIRC(B, x, PZ - 0.1, 0.1, F);
      }
      for (const z of [-0.9, 0.9]) kit.add('frame', beam(V(-RW, E, z), V(RW, E, z), 0.08, 0.12, Kb)); // kèo ngang trong phòng
    }
    // lan can hiên trước, bên phải hiên, mép ngoài lối bên
    const rail = (x0, z0, x1, z1) => {
      kit.add('top', beam(V(x0, F + 0.98, z0), V(x1, F + 0.98, z1), 0.1, 0.04, Kb));
      kit.add('frame', beam(V(x0, F + 0.5, z0), V(x1, F + 0.5, z1), 0.05, 0.07, Kb));
      const L = Math.hypot(x1 - x0, z1 - z0),
        n = Math.max(1, Math.round(L / 1.2)),
        m = Math.round(L / 0.2);
      for (let i = 0; i <= n; i++) kit.add('frame', box(0.08, 0.98, 0.08, x0 + ((x1 - x0) * i) / n, F + 0.49, z0 + ((z1 - z0) * i) / n, 1.2));
      for (let i = 1; i < m; i++) kit.add('frame', box(0.03, 0.4, 0.03, x0 + ((x1 - x0) * i) / m, F + 0.74, z0 + ((z1 - z0) * i) / m, 1.2));
      SEG(B, x0, z0, x1, z1, 0.07, F + 1.05);
    };
    rail(SX + 0.04, PZ - 0.04, RW - 0.04, PZ - 0.04);
    rail(RW - 0.04, PZ - 0.04, RW - 0.04, RD + 0.05);
    rail(SX + 0.04, -RD + 0.02, SX + 0.04, PZ - 0.04);
    // bậc gỗ xuống phía sau lối bên
    {
      const x0 = SX + 0.04,
        x1 = -RW,
        cx = (x0 + x1) / 2,
        w = x1 - x0;
      for (const s of B.steps) {
        kit.add('frame', box(w, 0.05, BG.tread + 0.02, cx, s.y - 0.025, (s.z0 + s.z1) / 2, 1.2));
        const [wx, wz] = B.toW(cx, (s.z0 + s.z1) / 2);
        kit.add('frame', box(w, Math.max(0.05, s.y - 0.05 - hAt(wx, wz) + 0.1), 0.04, cx, (s.y - 0.05 + hAt(wx, wz) - 0.1) / 2, s.z0 + 0.02, 1.2));
      }
      const zl = B.steps[B.steps.length - 1].z0;
      for (const x of [x0 + 0.03, x1 - 0.03]) kit.add('frame', beam(V(x, F - 0.05, -RD), V(x, F - B.rise * (B.steps.length + 1), zl), 0.05, 0.16, Kb));
    }
    // va chạm vách (chừa cửa)
    SEG(B, -RW, RD, -0.48, RD, 0.07, F + 3);
    SEG(B, 0.48, RD, RW, RD, 0.07, F + 3);
    SEG(B, -RW, -RD, RW, -RD, 0.07, F + 3);
    SEG(B, -RW, -RD, -RW, RD, 0.07, F + 3);
    SEG(B, RW, -RD, RW, RD, 0.07, F + 3);
    // ---- nội thất: giường + màn, tủ đầu giường + đèn ngủ, thảm cói, ghế mây, giỏ mây ----
    {
      const bz0 = -RD + 0.06,
        bz1 = bz0 + 2.05,
        bw = 0.82;
      kit.add('frame', box(2 * bw + 0.08, 0.28, bz1 - bz0, 0, F + 0.18, (bz0 + bz1) / 2, 1.4));
      kit.add('frame', box(2 * bw + 0.12, 0.9, 0.08, 0, F + 0.45, bz0 + 0.04, 1.4)); // đầu giường
      for (const x of [-bw, bw]) for (const z of [bz0 + 0.05, bz1 - 0.05]) kit.add('frame', box(0.08, 0.12, 0.08, x, F + 0.06, z, 1));
      kit.add('linen', box(2 * bw - 0.04, 0.2, bz1 - bz0 - 0.1, 0, F + 0.42, (bz0 + bz1) / 2 + 0.02, 1.0)); // nệm + ga
      kit.add('gingham', box(2 * bw + 0.02, 0.06, 0.75, 0, F + 0.54, bz1 - 0.42, 0.3)); // chăn gấp cuối giường
      for (const x of [-0.42, 0.42]) {
        const p = new THREE.SphereGeometry(0.3, 14, 8).scale(1, 0.28, 0.6).translate(x, F + 0.6, bz0 + 0.32);
        kit.add('linen', p);
      }
      models.push({ id: 'throw_pillows_01', F: B, x: 0, y: F + 0.52, z: bz0 + 0.55, ry: Kb.r(-0.3, 0.3), h: 0.26 });
      SEG(B, 0, bz0 + 0.1, 0, bz1 - 0.05, bw + 0.05, F + 0.75);
      // màn: khung treo trần + 4 mặt lưới (mặt trước vén hai bên)
      const ny = E - 0.2,
        nb = F + 0.36;
      kit.add('rusty', rod(V(-bw - 0.05, ny, bz0), V(bw + 0.05, ny, bz0), 0.01));
      kit.add('rusty', rod(V(-bw - 0.05, ny, bz1 + 0.1), V(bw + 0.05, ny, bz1 + 0.1), 0.01));
      for (const x of [-bw - 0.05, bw + 0.05]) kit.add('rusty', rod(V(x, ny, bz0), V(x, ny, bz1 + 0.1), 0.01));
      const netS = (w, h) => {
        const g = new THREE.PlaneGeometry(w, h, Math.ceil(w * 6), 4),
          p = g.attributes.position,
          uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
          const yy = (p.getY(i) + h / 2) / h;
          p.setZ(i, 0.03 * Math.sin(p.getX(i) * 14) * (1 - yy));
          uv.setXY(i, (uv.getX(i) * w) / 0.6, (uv.getY(i) * h) / 0.6);
        }
        g.computeVertexNormals();
        return g;
      };
      const nh = ny - nb;
      kit.add('net', netS(bz1 + 0.1 - bz0, nh).rotateY(Math.PI / 2).translate(-bw - 0.05, nb + nh / 2, (bz0 + bz1 + 0.1) / 2));
      kit.add('net', netS(bz1 + 0.1 - bz0, nh).rotateY(Math.PI / 2).translate(bw + 0.05, nb + nh / 2, (bz0 + bz1 + 0.1) / 2));
      kit.add('net', netS(2 * bw + 0.1, nh).translate(0, nb + nh / 2, bz0 + 0.02));
      kit.add('net', new THREE.PlaneGeometry(2 * bw + 0.1, bz1 + 0.1 - bz0).rotateX(-Math.PI / 2).translate(0, ny, (bz0 + bz1 + 0.1) / 2));
      for (const s of [-1, 1]) {
        // vén gọn hai bên phía trước
        const g = new THREE.CylinderGeometry(0.04, 0.09, nh, 10, 3, true).translate(s * (bw - 0.05), nb + nh / 2, bz1 + 0.1);
        kit.add('net', g);
      }
      // tủ đầu giường + đèn ngủ (đế sứ + chụp vải lanh)
      for (const s of [-1, 1]) {
        const x = s * (bw + 0.38),
          z = bz0 + 0.3;
        kit.add('top', box(0.44, 0.48, 0.4, x, F + 0.24, z, 1.0));
        kit.add('ceramic', new THREE.CylinderGeometry(0.05, 0.075, 0.2, 14).translate(x, F + 0.58, z));
        kit.add('shade', new THREE.CylinderGeometry(0.09, 0.14, 0.17, 18, 1, true).translate(x, F + 0.76, z));
        CIRC(B, x, z, 0.24, F);
      }
      // thảm cói trước giường
      kit.add('rattan', box(1.7, 0.012, 1.0, 0, F + 0.006, bz1 + 0.65, 0.8));
      // ghế mây góc phòng + giỏ mây
      rattanChair(kit, 1.25, F, 1.35, Math.PI * 1.15);
      CIRC(B, 1.25, 1.35, 0.45, F);
      // giỏ ~0.85 x 0.65 m (cao 0.26) đặt sát góc vách trái-trước, cạnh song song vách (trước: quay 0.5 rad -> cắm xuyên vách tre)
      models.push({ id: 'wicker_basket_01', F: B, x: -1.42, y: F, z: 1.71, ry: 0.04, h: 0.26 });
      SEG(B, -1.62, 1.71, -1.22, 1.71, 0.33, F + 0.27);
    }
    // hiên: ghế mây + bàn nhỏ bên phải cửa, ghế băng gỗ dọc lan can trước (chừa lối từ lối bên vào cửa)
    rattanChair(kit, 1.25, F, PZ - 0.75, -0.25);
    CIRC(B, 1.25, PZ - 0.75, 0.45, F);
    kit.add('top', new THREE.CylinderGeometry(0.24, 0.24, 0.04, 18).translate(0.5, F + 0.46, PZ - 0.42));
    kit.add('frame', new THREE.CylinderGeometry(0.05, 0.1, 0.44, 8).translate(0.5, F + 0.22, PZ - 0.42));
    CIRC(B, 0.5, PZ - 0.42, 0.26, F);
    lanterns.push({ F: B, x: 0.5, y: F + 0.48, z: PZ - 0.42 });
    {
      const x0 = SX + 0.35,
        x1 = -0.75,
        zb = PZ - 0.32;
      kit.add('top', box(x1 - x0, 0.05, 0.38, (x0 + x1) / 2, F + 0.44, zb, 1.4));
      for (const x of [x0 + 0.1, (x0 + x1) / 2, x1 - 0.1]) kit.add('frame', box(0.06, 0.42, 0.32, x, F + 0.21, zb, 1));
      kit.add('gingham', box(0.9, 0.08, 0.34, x0 + 0.6, F + 0.505, zb, 0.3));
      SEG(B, x0, zb, x1, zb, 0.2, F + 0.5);
    }
    models.push({ id: 'potted_plant_01', F: B, x: RW - 0.32, y: F, z: RD + 0.35, ry: Kb.r(0, 6), h: 0.85 });
    CIRC(B, RW - 0.32, RD + 0.35, 0.26, F);
    // vùng sàn đi bộ
    zoneGroups.push({
      F: B,
      r: 9,
      rects: [
        { x0: -RW, x1: RW, z0: -RD, z1: RD, y: F },
        { x0: SX, x1: RW, z0: RD - 0.01, z1: PZ, y: F },
        { x0: SX, x1: -RW + 0.01, z0: -RD, z1: RD, y: F },
        ...B.steps.map((s) => ({ x0: SX, x1: -RW, z0: s.z0, z1: s.z1 + 0.001, y: s.y, step: true })),
      ],
    });
  }

  /* ======================= LỐI ĐÁ, VÕNG, GHẾ BỐ ======================= */
  kit.at(null);
  {
    // đá lát: phiến tròn méo, bám mặt đất, cách ~0.75 m, bỏ qua chỗ nằm dưới sàn quán / bungalow
    const Kp = rngKit(mulberry32(4242)),
      base = new THREE.CylinderGeometry(1, 0.92, 1, 9, 1);
    {
      const p = base.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getZ(i), p.getX(i)),
          k = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.07 * Math.sin(a * 5);
        p.setX(i, p.getX(i) * k);
        p.setZ(i, p.getZ(i) * k);
      }
    }
    const under = (x, z) =>
      zoneGroups.some((g) => {
        const [lx, lz] = g.F.toL(x, z);
        return g.rects.some((r) => lx > r.x0 - 0.3 && lx < r.x1 + 0.3 && lz > r.z0 - 0.3 && lz < r.z1 + 0.3);
      });
    for (const P of PATHS) {
      let acc = 0;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1],
          b = P[i],
          l = Math.hypot(b.x - a.x, b.z - a.z);
        acc += l;
        if (acc < 0.75) continue;
        acc = 0;
        const ux = (b.x - a.x) / l,
          uz = (b.z - a.z) / l;
        for (const side of Kp.rng() < 0.35 ? [-0.32, 0.32] : [Kp.r(-0.12, 0.12)]) {
          const x = b.x - uz * side + Kp.r(-0.05, 0.05),
            z = b.z + ux * side + Kp.r(-0.05, 0.05);
          if (under(x, z)) continue;
          const r = Kp.r(0.24, 0.34) * (Math.abs(side) > 0.2 ? 0.8 : 1),
            y = hAt(x, z),
            nx = hAt(x - 0.3, z) - hAt(x + 0.3, z),
            nz = hAt(x, z - 0.3) - hAt(x, z + 0.3);
          const g = base.clone().scale(r, 0.09, r * Kp.r(0.75, 1));
          g.rotateY(Kp.r(0, 6.28));
          g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(nx, 0.6, nz).normalize()));
          kit.add('stone', boxUV(g.translate(x, y + 0.015, z), 0.8));
        }
      }
    }
    // võng: vải ca-rô võng xuống giữa hai cây dừa, dây thừng buộc vòng quanh thân
    for (const [a, b] of HAMMOCKS) {
      const ya = hAt(a.x, a.z) + 1.45,
        yb = hAt(b.x, b.z) + 1.45,
        A = V(a.x, ya, a.z),
        Bv = V(b.x, yb, b.z),
        L = A.distanceTo(Bv),
        u = Bv.clone().sub(A).normalize(),
        side = V(-u.z, 0, u.x).normalize();
      const nU = 24,
        nV = 8,
        pos = [],
        uv = [],
        idx = [];
      const t0 = 0.17,
        t1 = 0.83,
        W2 = 0.55;
      for (let i = 0; i <= nU; i++) {
        const t = t0 + ((t1 - t0) * i) / nU,
          s = (t - t0) / (t1 - t0),
          drop = 0.95 * Math.sin(Math.PI * s) ** 0.8,
          w = W2 * Math.sin(Math.PI * s) ** 0.5 + 0.04;
        for (let j = 0; j <= nV; j++) {
          const v = j / nV - 0.5,
            p = A.clone().lerp(Bv, t).addScaledVector(side, v * 2 * w);
          p.y -= drop + 0.18 * Math.sin(Math.PI * s) * (1 - (2 * v) ** 2);
          pos.push(p.x, p.y, p.z);
          uv.push((t * L) / 0.6, ((v + 0.5) * 2 * W2) / 0.6);
        }
      }
      for (let i = 0; i < nU; i++)
        for (let j = 0; j < nV; j++) {
          const q = i * (nV + 1) + j;
          idx.push(q, q + nV + 1, q + 1, q + 1, q + nV + 1, q + nV + 2);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const gs = g.clone();
      gs.setIndex(idx.slice().reverse());
      gs.computeVertexNormals();
      kit.add('gingham', g);
      kit.add('gingham', gs);
      // dây treo: từ thân cây tới mép vải (quạt dây) + gậy căng đầu võng + vòng dây quanh thân
      for (const [P, t, sgn] of [
        [A, t0, 1],
        [Bv, t1, -1],
      ]) {
        const e = A.clone().lerp(Bv, t),
          s0 = A.clone().lerp(Bv, t + sgn * 0.02);
        s0.y -= 0.06;
        kit.add('frame', rod(s0.clone().addScaledVector(side, -0.08), s0.clone().addScaledVector(side, 0.08), 0.02));
        for (let j = -2; j <= 2; j++) kit.add('rope', rod(P.clone().addScaledVector(u, sgn * 0.2), e.clone().addScaledVector(side, (j / 2) * 0.1).add(V(0, -0.05, 0)), 0.008, 4));
        kit.add('rope', new THREE.TorusGeometry(0.22, 0.018, 5, 16).rotateX(Math.PI / 2).translate(P.x, P.y, P.z));
      }
      segs.push({ ax: a.x + u.x * 0.6, az: a.z + u.z * 0.6, bx: b.x - u.x * 0.6, bz: b.z - u.z * 0.6, r: 0.45, top: Math.max(ya, yb) - 0.3 });
    }
    // ghế bố gỗ + vải ca-rô
    for (const c of DECKCHAIRS) {
      const m = new THREE.Matrix4().makeRotationY(c.yaw).setPosition(c.x, c.y, c.z);
      const A = (k, g) => kit.add(k, g.applyMatrix4(m));
      for (const s of [-0.29, 0.29]) {
        A('frame', beam(V(s, 0.02, 0.62), V(s, 0.75, -0.42), 0.035, 0.05, K)); // khung tựa
        A('frame', beam(V(s, 0.02, -0.5), V(s, 0.42, 0.25), 0.035, 0.05, K)); // chân sau
        A('frame', beam(V(s, 0.36, 0.55), V(s, 0.36, -0.05), 0.035, 0.05, K)); // tay
      }
      A('frame', box(0.62, 0.03, 0.03, 0, 0.75, -0.42, 1));
      A('frame', box(0.62, 0.03, 0.03, 0, 0.12, 0.5, 1));
      // vải võng xuống giữa khung
      const cur = new THREE.CatmullRomCurve3([V(0, 0.75, -0.42), V(0, 0.38, -0.05), V(0, 0.2, 0.3), V(0, 0.14, 0.5)]),
        pts = cur.getPoints(14),
        pos = [],
        uv = [],
        idx = [];
      pts.forEach((p, i) => {
        for (const [j, x] of [-0.27, 0.27].entries()) {
          pos.push(x, p.y, p.z);
          uv.push(j * 1.2, i * 0.08);
        }
      });
      for (let i = 0; i < pts.length - 1; i++) {
        const q = i * 2;
        idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const g2 = g.clone();
      g2.setIndex(idx.slice().reverse());
      g2.computeVertexNormals();
      A('gingham', g);
      A('gingham', g2);
      circles.push({ x: c.x, z: c.z, r: 0.5, y: c.y });
    }
  }

  /* ---- bóng đèn dây + đui ---- */
  {
    const sg = new THREE.SphereGeometry(0.045, 10, 8),
      cg = new THREE.CylinderGeometry(0.018, 0.022, 0.05, 8);
    kit.at(CAFE);
    for (const p of bulbs) {
      kit.add('bulb', sg.clone().translate(p.x, p.y, p.z));
      kit.add('wire', cg.clone().translate(p.x, p.y + 0.055, p.z));
    }
  }

  kit.build(M, group);
  // bóng đèn dây: không đổ bóng
  group.traverse((o) => {
    if (o.isMesh && /bulb|wire|net|curtain|sign|board/.test(o.name)) o.castShadow = false;
  });

  /* ---- xích đu trứng (lắc nhẹ) ---- */
  const swingObjs = [];
  for (const s of swings) {
    const k = eggSwing(K),
      g = new THREE.Group();
    k.build(M, g);
    const piv = new THREE.Group();
    const [wx, wz] = s.F.toW(s.p.x, s.p.z);
    piv.position.set(wx, s.p.y, wz);
    piv.rotation.y = s.F.yaw + s.ry;
    piv.add(g);
    group.add(piv);
    swingObjs.push({ piv, ph: s.ph });
    moving(piv);
  }

  /* ---- đèn điểm: trong quán, trên hiên, bungalow gần nhất ---- */
  const lights = [];
  const mkLight = (F, x, y, z, I, d) => {
    const L = new THREE.PointLight(0xffb36b, 0, d, 2),
      [wx, wz] = F.toW(x, z);
    L.position.set(wx, y, wz);
    group.add(L);
    lights.push({ L, I });
    return L;
  };
  mkLight(CAFE, 0, CAFE.E - 0.5, -3.4, 60, 18);
  mkLight(CAFE, 0, CAFE.F + 2.3, 5.0, 45, 16);
  const bgLight = new THREE.PointLight(0xffb878, 0, 9, 2);
  group.add(bgLight);
  moving(bgLight);

  scene.add(group);
  // chân cọc / cột nhà sàn / bậc / vách sát đất: ẩm, rêu tảo, vệt bẩn (groundgrime: mạnh hơn ở cọc sát nước)
  for (const m of [...group.children]) if (m.isMesh) addGrime(m, { k: m.name == 'honngoc-pile' ? 1.3 : 0.8 });

  /* ---- model CC0: nạp nền, đặt khi xong ---- */
  const ids = [...new Set(models.map((m) => m.id)), 'wooden_lantern_01'];
  let lanternMeshes = [];
  const ready = loadModels(ids)
    .then((MD) => {
      const byId = {};
      for (const m of models) (byId[m.id] ||= []).push(m);
      for (const [id, list] of Object.entries(byId)) {
        const md = MD[id],
          inst = list.map((m) => {
            const s = m.h ? m.h / md.size.y : m.s || 1,
              [x, z] = m.F ? m.F.toW(m.x, m.z) : [m.x, m.z];
            return { x, y: m.y, z, rot: (m.F ? m.F.yaw : 0) + m.ry, sx: s, sy: s, sz: s };
          });
        const { group: g } = instanced(md, inst, { look: { sat: 0.85, k: 1, rough: 0.6, env: 0.35 } });
        g.name = 'honngoc-' + id;
        group.add(g);
      }
      // đèn lồng trên bàn: kính phát sáng ban đêm
      const lm = MD.wooden_lantern_01,
        s = 0.3 / lm.size.y,
        _m = new THREE.Matrix4();
      for (const p of lm.parts) {
        const glass = /glass/i.test(p.name),
          mat = p.mat.clone();
        if (glass) {
          mat.emissive = new THREE.Color(1, 0.6, 0.26);
          mat.emissiveIntensity = 0.2;
          mat.transparent = false;
        }
        const im = new THREE.InstancedMesh(p.geo, mat, lanterns.length);
        lanterns.forEach((L, i) => {
          const [x, z] = L.F.toW(L.x, L.z);
          _m.makeRotationY(K.r(0, 6.28)).scale(V(s, s, s)).setPosition(x, L.y, z);
          im.setMatrixAt(i, _m);
        });
        im.castShadow = !glass;
        im.receiveShadow = true;
        group.add(im);
        if (glass) lanternMeshes.push(im);
      }
      applyNight();
      return true;
    })
    .catch((e) => {
      console.warn('[honngoc] không tải được model CC0 (bàn ghế, chậu cây, đèn lồng)', e);
      return false;
    });

  /* ---- vùng sàn đi bộ (quán, chiếu nghỉ, bungalow, bậc) ---- */
  const zone = {
    /** mặt bước: ván gỗ khi đang đứng trên sàn quán / bungalow / bậc */
    surf(x, z, g) {
      const f = zone.floor(x, z);
      return f != null && Math.abs(f - g) < 0.05 ? 'wood' : null;
    },
    floor(x, z) {
      let best = null;
      for (const g of zoneGroups) {
        if (Math.abs(x - g.F.cx) > g.r || Math.abs(z - g.F.cz) > g.r) continue;
        const [lx, lz] = g.F.toL(x, z);
        for (const r of g.rects)
          if (lx > r.x0 && lx < r.x1 && lz > r.z0 && lz < r.z1) {
            const y = r.step ? Math.max(r.y, hAt(x, z)) : r.y;
            if (best == null || y > best) best = y;
          }
      }
      return best;
    },
    ceil: () => 1e9,
  };

  /* ---- ngày / đêm ---- */
  let night = 0,
    lit = 0;
  function applyNight() {
    M.bulb.emissiveIntensity = 9 * lit;
    M.bulb.color.setRGB(0.23 + 0.5 * lit, 0.19 + 0.35 * lit, 0.14 + 0.15 * lit);
    M.curtain.emissiveIntensity = 2.2 * night;
    M.shade.emissiveIntensity = 3.2 * night;
    for (const m of lanternMeshes) m.material.emissiveIntensity = 0.2 + 4 * lit;
  }
  const camP = new THREE.Vector3();
  let t = 0;
  return {
    group,
    ready,
    colliders: { segs, circles },
    zones: [zone],
    /** alt: độ cao mặt trời (độ). Dây đèn + đèn lồng tự bật khi mặt trời xuống sát chân trời; cửa sổ sáng khi trời tối */
    setSun(alt) {
      lit = 1 - ss(alt, -3, 4);
      night = 1 - ss(alt, -7, 0);
      applyNight();
    },
    update(cam, dt) {
      t += dt;
      camP.copy(cam.position);
      // xích đu lắc nhẹ theo gió
      for (const s of swingObjs) {
        s.piv.rotation.x = 0.045 * Math.sin(t * 1.3 + s.ph) + 0.015 * Math.sin(t * 2.9 + s.ph * 2);
        s.piv.rotation.z = 0.02 * Math.sin(t * 0.9 + s.ph);
      }
      const dc = Math.hypot(camP.x - CAFE.cx, camP.z - CAFE.cz),
        on = dc < 260;
      for (const { L, I } of lights) L.intensity = on ? I * lit : 0;
      // đèn trong bungalow gần nhất
      let best = null,
        bd = 1e9;
      for (const B of BUNGALOWS) {
        const d = Math.hypot(camP.x - B.cx, camP.z - B.cz);
        if (d < bd) ((bd = d), (best = B));
      }
      const [bx, bz] = best.toW(0, -0.6);
      bgLight.position.set(bx, best.F + 1.9, bz);
      bgLight.intensity = bd < 120 ? 2.2 + 7 * night : 0;
    },
    /** cho âm thanh: vị trí quán, độ "ở trong quán" (0..1), đêm */
    audio(p) {
      const [lx, lz] = CAFE.toL(p.x, p.z),
        onDeck = Math.abs(lx) < CAFE.HX + 0.5 && lz > CAFE.LZ && lz < CAFE.Z1 + 0.5 && p.y > CAFE.F + 0.8;
      const [cx, cz] = CAFE.toW(0, -3);
      const d = Math.hypot(p.x - cx, p.z - cz);
      return {
        pos: { x: cx, y: CAFE.F + 1.6, z: cz },
        inside: onDeck ? (lz < CAFE.ZR ? 1 : 0.75) : Math.max(0, 1 - d / 30) * 0.4,
        d,
        lit,
      };
    },
  };
}
