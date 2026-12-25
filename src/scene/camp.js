/* Khu cắm trại ven hồ Núi Mây (vị trí + san nền: campsite.js):
 * - 4 lều: lều bạt chữ A có vách (đi vào được: sàn trải bạt, túi ngủ, đệm, đèn bão trên thùng gỗ) + 3 lều vòm 2 người
 *   các màu (vải Fabric 030 nhuộm màu, cọc nhôm cong, dây căng Rope 001 + cọc ghim), chân vải lấm đất
 * - lửa trại: vòng đá (Poly Haven Stone Fire Pit), củi cháy + than hồng (vết nứt sáng), ngọn lửa động (shader nhiễu),
 *   tàn lửa bay, khói; ánh lửa bập bùng (đèn điểm) chiếu lên lều, ghế; vệt ánh lửa trên mặt hồ; tiếng lửa tí tách (campfireSound.js)
 * - đồ đạc: 4 ghế xếp khung nhôm vải bố (Fabric 039), 2 khúc gỗ ngồi (Bark Brown 02), bàn gấp mặt gỗ (Old Wood Floor) khung nhôm,
 *   bếp ga mini (Metal 027 + nhựa đen Plastic 006) + nồi men (Pot Enamel 01), đèn bão (Lantern 01), bình giữ nhiệt (Modified Thermos),
 *   thùng đá (Plastic 010 nhuộm xanh), bình gas (Small LPG Tank), củi khô (Dry Branches Medium 01), rìu (Hatchet), ghế gỗ xếp (Folding Wooden Stool)
 * - võng vải sọc (Fabric 066) căng giữa 2 cây thông, dây đèn LED (bóng sáng ban đêm) từ lều tới cột gỗ tới cây võng
 * - bến câu nhỏ (Weathered Planks, cọc Bark Willow 02), 2 cần câu cắm giá, dây câu + phao dập dềnh
 * - xe bán tải đỗ cạnh lối vào: thân sơn (Painted Metal 004), lốp cao su (Rubber 004), mâm + cản (Metal 032), nhựa đen (Plastic 006), kính
 * - va chạm: lều (vách + cửa), cọc dây, ghế, bàn, lửa, khúc gỗ, xe; sàn lều + sàn bến đi được (bậc ≤ 0.2 m)
 * - LOD: xa > 260 m ẩn đồ nhỏ + hiệu ứng lửa (chỉ còn đèn); xa > 900 m ẩn cả trại */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CLEAR_FNS } from './route.js';
import { LAKE_DECKS, lakeCarve } from './lakesite.js';
import { mtnH, natural } from './mtnpatch.js';
import { addSpeciesArea, layoutOf } from './vegetation.js';
import { CAMP, COOLER, FIRE, FOOTBRIDGE, HAMMOCK_TREES, LIGHT_POST, PIER, TABLE, TENTS, TRUCK, campClear, cL, cW } from './campsite.js';
import { instanced, loadModels, pbr, pbrMat } from './props.js';
import { logGeo } from './hut.js';
import { addGrime, skirtCircle, skirtRect } from './groundgrime.js';
import { mulberry32, rngKit } from './rng.js';

CLEAR_FNS.push(campClear);
/* 2 cây thông buộc võng: đúng 2 chỗ (mọi mức chất lượng: n lớn nhưng chỉ có 2 điểm hợp lệ) */
{
  let k = 0;
  addSpeciesArea([
    {
      base: 'pine',
      key: 'campPine',
      n: 4,
      band: [60, 220],
      lod: true,
      pos: () => cW(...HAMMOCK_TREES[k++ % 2]),
    },
  ]);
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const _q = new THREE.Quaternion(),
  _v = new THREE.Vector3();
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** mặt đất tại toạ độ cục bộ */
const gY = (a, b) => mtnH(...cW(a, b));

/* bến câu: gốc ở chỗ bờ sỏi nhìn thấy (lớp sỏi của hồ phủ trên địa hình) thấp hơn mặt sàn 0.12 m; tính ngay khi nạp module
 * để hồ (lake.js) để trống lau sậy / súng quanh bến và không chặn nước sâu dưới sàn */
const visY = (a, b) => {
  const [x, z] = cW(a, b);
  return Math.max(mtnH(x, z), lakeCarve(x, z, natural(x, z), true, false));
};
let a0 = 8;
for (let a = 4; a < 30; a += 0.2)
  if (visY(a, PIER.b) < PIER.y - 0.12) {
    a0 = a - 0.2;
    break;
  }
const pa1 = a0 + PIER.len;
function onPier(x, z, pad = 0) {
  const [px0, pz0] = cW(a0, PIER.b),
    dx = x - px0,
    dz = z - pz0,
    s = dx * CAMP.ux + dz * CAMP.uz,
    l = dx * CAMP.vx + dz * CAMP.vz;
  return s > -0.05 - pad && s < pa1 - a0 + pad && Math.abs(l) < PIER.w / 2 + pad;
}
LAKE_DECKS.push((x, z, pad = 0.05) => onPier(x, z, pad));

/* ---------------- tiện ích hình học ---------------- */
/** chuẩn hoá: không chỉ mục, có uv + color (để gộp) */
function prep(g, col = null) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.color) {
    const c = new Float32Array(n * 3);
    const [r, gg, b] = col || [1, 1, 1];
    for (let i = 0; i < n; i++) ((c[i * 3] = r), (c[i * 3 + 1] = gg), (c[i * 3 + 2] = b));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  return g;
}
/** ống tròn nối a -> b (UV: u quanh chu vi, v theo mét dọc ống / tile) */
function tube(a, b, r, seg = 8, tile = 0.5, r2 = r) {
  const L = a.distanceTo(b),
    g = new THREE.CylinderGeometry(r2, r, L, seg, 1, false);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 2 * Math.PI * r) / tile, (uv.getY(i) * L) / tile);
  _q.setFromUnitVectors(UP, _v.copy(b).sub(a).normalize());
  g.applyQuaternion(_q);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
/** ống theo đường cong (dây thừng, dây đèn, cọc lều cong) */
function curveTube(pts, r, seg = 5, tile = 0.4) {
  const c = new THREE.CatmullRomCurve3(pts),
    L = c.getLength(),
    n = Math.max(4, Math.ceil(L / 0.12)),
    g = new THREE.TubeGeometry(c, n, r, seg, false);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * L) / tile, (uv.getY(i) * 2 * Math.PI * r) / tile);
  return g;
}
/** dây võng: a -> b, võng xuống `sag` m ở giữa */
function sagPts(a, b, sag, n = 12) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push(a.clone().lerp(b, t).addScaledVector(UP, -4 * sag * t * (1 - t)));
  }
  return out;
}
/** hộp có UV theo mét (texture lặp theo kích thước thật) */
function boxM(w, h, d, tile = 1, round = 0) {
  const g = round > 0 ? new RoundedBoxGeometry(w, h, d, 2, round) : new THREE.BoxGeometry(w, h, d);
  return planarUV(g, tile);
}
/** UV chiếu hộp (theo mét) */
function planarUV(g, tile = 1) {
  g = g.index ? g.toNonIndexed() : g;
  g.computeVertexNormals();
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    let u, v;
    if (ax >= ay && ax >= az) ((u = p.getZ(i)), (v = p.getY(i)));
    else if (ay >= az) ((u = p.getX(i)), (v = p.getZ(i)));
    else ((u = p.getX(i)), (v = p.getY(i)));
    uv[i * 2] = u / tile;
    uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** lưới tham số (u, v) -> điểm; UV theo độ dài thật; màu theo hàm */
function paramGeo(nu, nv, fn, colFn = null, tile = 0.8, close = false) {
  const P = [],
    C = [];
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const p = fn(i / nu, j / nv);
      P.push(p);
      C.push(colFn ? colFn(i / nu, j / nv, p) : [1, 1, 1]);
    }
  // UV: độ dài cung theo hàng (u) và cột (v)
  const U = new Float32Array(P.length * 2),
    W = nu + 1;
  for (let j = 0; j <= nv; j++) {
    let s = 0;
    for (let i = 0; i <= nu; i++) {
      if (i) s += P[j * W + i].distanceTo(P[j * W + i - 1]);
      U[(j * W + i) * 2] = s / tile;
    }
  }
  for (let i = 0; i <= nu; i++) {
    let s = 0;
    for (let j = 0; j <= nv; j++) {
      if (j) s += P[j * W + i].distanceTo(P[(j - 1) * W + i]);
      U[(j * W + i) * 2 + 1] = s / tile;
    }
  }
  const pos = new Float32Array(P.length * 3),
    col = new Float32Array(P.length * 3);
  P.forEach((p, k) => {
    pos[k * 3] = p.x;
    pos[k * 3 + 1] = p.y;
    pos[k * 3 + 2] = p.z;
    col.set(C[k], k * 3);
  });
  const idx = [];
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * W + i,
        b = a + 1,
        c = a + W,
        d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (close) {
    // nối pháp tuyến đường may (u = 0 và u = 1 trùng nhau)
    const n = g.attributes.normal;
    for (let j = 0; j <= nv; j++) {
      const a = j * W,
        b = a + nu;
      const x = n.getX(a) + n.getX(b),
        y = n.getY(a) + n.getY(b),
        z = n.getZ(a) + n.getZ(b),
        l = Math.hypot(x, y, z) || 1;
      n.setXYZ(a, x / l, y / l, z / l);
      n.setXYZ(b, x / l, y / l, z / l);
    }
  }
  return g;
}
/** áp ma trận (quay yaw quanh trục đứng + dời) vào hình học */
const _m4 = new THREE.Matrix4();
function xf(g, x, y, z, yaw = 0, tiltX = 0, tiltZ = 0) {
  _m4.makeRotationFromEuler(new THREE.Euler(tiltX, yaw, tiltZ, 'YXZ'));
  g.applyMatrix4(_m4);
  g.translate(x, y, z);
  return g;
}
/** điểm trong khung một vật (yaw, gốc a, b, y) -> khung trại */
const loc = (o, x, y, z) => {
  const c = Math.cos(o.yaw),
    s = Math.sin(o.yaw);
  return V(o.a + x * c + z * s, (o.y || 0) + y, o.b - x * s + z * c);
};

/* gom hình học theo vật liệu rồi gộp một lần */
class Bins {
  constructor() {
    this.m = new Map();
  }
  add(k, g, col) {
    (this.m.get(k) || this.m.set(k, []).get(k)).push(prep(g, col));
  }
  build(mats, group, { shadow = true } = {}) {
    const out = {};
    for (const [k, list] of this.m) {
      const g = mergeGeometries(list);
      const m = new THREE.Mesh(g, mats[k]);
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.name = 'camp-' + k;
      group.add(m);
      out[k] = m;
    }
    return out;
  }
}

/* ---------------- vật liệu ---------------- */
function mats(size) {
  const P = (id, extra = {}) => pbrMat(id, size, 1, { vertexColors: true, ...extra });
  const tint = (m, c) => (m.color.setRGB(...c), m);
  const M = {
    canvas: tint(P('fabric030', { side: THREE.DoubleSide }), TENTS[0].col),
    floor: tint(P('fabric039'), [2.0, 1.67, 1.2]),
    pole: P('metal032', { metalness: 0.85, roughness: 0.55, color: 0x8a8d90 }),
    darkPole: tint(P('metal032', { metalness: 0.7 }), [0.22, 0.23, 0.25]),
    rope: tint(P('rope001'), [0.85, 0.8, 0.7]),
    wood: P('raw_plank_wall'),
    bark: P('bark_brown_02'),
    willow: P('bark_willow_02'),
    endgrain: tint(P('old_wood_floor'), [0.85, 0.72, 0.55]),
    chair: tint(P('fabric039', { side: THREE.DoubleSide }), [1, 1, 1]),
    hammock: tint(P('fabric066', { side: THREE.DoubleSide }), [1, 1, 1]), // màu sọc theo đỉnh
    tabletop: P('old_wood_floor'),
    steel: P('metal027', { metalness: 0.9 }),
    black: tint(P('plastic006'), [0.5, 0.5, 0.5]),
    coolerBody: tint(P('plastic010'), [0.06, 0.42, 1.35]),
    coolerLid: tint(P('plastic010'), [2.2, 2.2, 2.1]),
    planks: P('weathered_planks'),
    bag: tint(P('fabric039', { side: THREE.DoubleSide }), [1, 1, 1]),
    // xe: sơn đỏ thật của Painted Metal 004 (sẫm lại chút), phủ bóng
    paint: new THREE.MeshPhysicalMaterial({
      map: pbr('painted_metal004', size).map,
      normalMap: pbr('painted_metal004', size).normalMap,
      roughnessMap: pbr('painted_metal004', size).arm,
      color: new THREE.Color(0.62, 0.66, 0.66),
      roughness: 0.75,
      metalness: 0.25,
      clearcoat: 0.7,
      clearcoatRoughness: 0.22,
      vertexColors: true,
    }),
    tire: tint(P('rubber004'), [1, 1, 1.0]),
    rim: P('metal032', { metalness: 0.9, roughness: 0.4 }),
    trim: tint(P('plastic006'), [0.35, 0.35, 0.36]),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x1b2328, roughness: 0.05, metalness: 0.1, clearcoat: 1, envMapIntensity: 1.2, transparent: true, opacity: 0.82, vertexColors: true }),
    lampF: new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.15, metalness: 0.4, emissive: 0xfff3da, emissiveIntensity: 0, vertexColors: true }),
    lampR: new THREE.MeshStandardMaterial({ color: 0x8a0f12, roughness: 0.2, metalness: 0.1, emissive: 0x900000, emissiveIntensity: 0.05, vertexColors: true }),
  };
  // vải bạt mỗi lều một màu
  TENTS.forEach((t, i) => {
    M['tent' + i] = tint(P('fabric030', { side: THREE.DoubleSide }), t.col);
  });
  M.pine = M.bark;
  return M;
}

/* ================= lều ================= */
/** lều bạt có vách (khung trong): mặt trước +x có cửa cuộn; trả về danh sách va chạm (khung lều) */
function cabinTent(B, t, K, key, segs, circles, zones) {
  const { W, L, hs, H } = t,
    hw = W / 2,
    hl = L / 2,
    y0 = t.y;
  const dirt = (p) => {
    const k = ss(0, 0.45, p.y - y0);
    return [0.55 + 0.45 * k, 0.5 + 0.5 * k, 0.42 + 0.58 * k];
  };
  const T = (g) => xf(g, t.a, 0, t.b, t.yaw);
  // vách hai bên (hơi võng vào giữa các cột)
  for (const s of [-1, 1])
    B.add(
      key,
      T(
        paramGeo(
          16,
          6,
          (u, v) => {
            const x = -hl + u * L,
              y = y0 + v * hs,
              bow = 0.035 * Math.sin(u * Math.PI * 2) ** 2 * Math.sin(v * Math.PI);
            return V(x, y, s * (hw - bow));
          },
          (u, v, p) => dirt(p),
        ),
      ),
    );
  // mái hai bên (chìa ra 0.18 m qua vách, võng nhẹ giữa các vì)
  for (const s of [-1, 1])
    B.add(
      key,
      T(
        paramGeo(16, 8, (u, v) => {
          const x = -hl - 0.12 + u * (L + 0.24),
            zz = s * (hw + 0.18) * (1 - v),
            y = y0 + hs - 0.1 + v * (H - hs + 0.1) - 0.05 * Math.sin(u * Math.PI * 2) ** 2 * Math.sin(v * Math.PI);
          return V(x, y, zz);
        }),
      ),
    );
  // vách hậu (ngũ giác) + vách trước có cửa
  const wallShape = (door) => {
    const S = new THREE.Shape();
    S.moveTo(-hw, 0);
    if (door) {
      S.lineTo(-0.56, 0);
      S.lineTo(-0.56, 1.72);
      S.quadraticCurveTo(-0.56, 1.95, 0, 1.97);
      S.quadraticCurveTo(0.56, 1.95, 0.56, 1.72);
      S.lineTo(0.56, 0);
    }
    S.lineTo(hw, 0);
    S.lineTo(hw, hs);
    S.lineTo(0, H);
    S.lineTo(-hw, hs);
    S.lineTo(-hw, 0);
    const g = new THREE.ShapeGeometry(S, 12);
    // (x hình = z lều, y hình = độ cao) -> mặt phẳng x = ±hl
    const p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const zz = p.getX(i),
        yy = p.getY(i);
      uv.setXY(i, zz / 0.8, yy / 0.8);
      p.setXYZ(i, 0, y0 + yy, -zz);
    }
    g.computeVertexNormals();
    const c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) c.set(dirt({ y: p.getY(i) }), i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  B.add(key, T(wallShape(false).translate(-hl, 0, 0)));
  B.add(key, T(wallShape(true).translate(hl, 0, 0)));
  // cửa cuộn lên trên khung cửa + 2 dây buộc
  B.add(key, T(tube(V(hl + 0.07, y0 + 2.0, -0.62), V(hl + 0.07, y0 + 2.0, 0.62), 0.075, 10, 0.8)));
  for (const z of [-0.38, 0.38]) B.add('rope', T(tube(V(hl + 0.02, y0 + 2.13, z), V(hl + 0.155, y0 + 1.93, z), 0.008, 4)));
  // khung: cột hai đầu + xà nóc + cột vách (gỗ), lộ ra qua cửa
  B.add('wood', T(tube(V(hl - 0.05, y0, 0), V(hl - 0.05, y0 + H + 0.12, 0), 0.03, 8)));
  B.add('wood', T(tube(V(-hl + 0.05, y0, 0), V(-hl + 0.05, y0 + H + 0.12, 0), 0.03, 8)));
  B.add('wood', T(tube(V(-hl - 0.02, y0 + H - 0.05, 0), V(hl + 0.02, y0 + H - 0.05, 0), 0.028, 8)));
  for (const x of [-hl + 0.05, 0, hl - 0.05])
    for (const s of [-1, 1]) {
      B.add('wood', T(tube(V(x, y0, s * (hw - 0.05)), V(x, y0 + hs, s * (hw - 0.05)), 0.022, 6)));
      B.add('wood', T(tube(V(x, y0 + hs - 0.03, s * (hw - 0.05)), V(x, y0 + H - 0.08, 0), 0.02, 6)));
    }
  // sàn bạt
  B.add('floor', T(paramGeo(4, 4, (u, v) => V(-hl + 0.04 + u * (L - 0.08), y0 + 0.025, -hw + 0.04 + v * (W - 0.08)), null, 1)));
  // dây căng: mép mái ở 3 vì mỗi bên + nóc phía sau -> cọc gỗ
  for (const x of [-hl, 0, hl])
    for (const s of [-1, 1]) {
      const a = V(x, y0 + hs - 0.08, s * (hw + 0.18)),
        st = V(x * 1.05, 0, s * (hw + 1.35));
      peg(B, T, st, t, K, segs, circles, a);
    }
  peg(B, T, V(-hl - 1.6, 0, 0), t, K, segs, circles, V(-hl - 0.12, y0 + H - 0.03, 0));
  // va chạm: vách lùi vào trong 0.55 m (đầu người không xuyên mái dốc), cửa rộng 1.1 m
  const inset = 0.55,
    e = hw - inset,
    f = hl - 0.35;
  const Wp = (x, z) => {
    const p = loc(t, x, 0, z);
    return cW(p.x, p.z);
  };
  const seg = (x0, z0, x1, z1, r = 0.05) => {
    const [ax, az] = Wp(x0, z0),
      [bx, bz] = Wp(x1, z1);
    segs.push({ ax, az, bx, bz, r, top: y0 + H });
  };
  // ngoài: vách thật (chặn từ ngoài vào)
  seg(-hl, -hw, hl, -hw, 0.04);
  seg(-hl, hw, hl, hw, 0.04);
  seg(-hl, -hw, -hl, hw, 0.04);
  seg(hl, -hw, hl, -0.56, 0.04);
  seg(hl, 0.56, hl, hw, 0.04);
  // trong: giữ đầu cách vách dốc
  seg(-f, -e, f, -e, 0.0);
  seg(-f, e, f, e, 0.0);
  seg(-f, -e, -f, e, 0.0);
  // cột giữa hai đầu
  for (const x of [hl - 0.05, -hl + 0.05]) {
    const [cx, cz] = Wp(x, 0);
    circles.push({ x: cx, z: cz, r: 0.05, y: y0 });
  }
  // sàn lều (bạt dày): bậc 0.025 m
  const [tx, tz] = cW(t.a, t.b);
  const c = Math.cos(t.yaw + CAMP.rot),
    sn = Math.sin(t.yaw + CAMP.rot);
  zones.push({
    floor(x, z) {
      const dx = x - tx,
        dz = z - tz,
        lx = dx * c - dz * sn,
        lz = dx * sn + dz * c;
      return Math.abs(lx) < hl - 0.04 && Math.abs(lz) < hw - 0.04 ? y0 + 0.03 : null;
    },
    ceil: () => 1e9,
    surf(x, z) {
      const dx = x - tx,
        dz = z - tz;
      return Math.abs(dx * c - dz * sn) < hl && Math.abs(dx * sn + dz * c) < hw ? 'grass' : null;
    },
  });
  // bên trong: 2 đệm + túi ngủ, ba lô
  const R = (g) => T(g);
  for (const [z, col] of [
    [-0.7, [5.3, 0.4, 0.22]],
    [0.35, [0.35, 1.05, 3.4]],
  ]) {
    B.add('black', R(xf(boxM(1.9, 0.03, 0.56, 0.5, 0.012), -0.45, y0 + 0.045, z)));
    // túi ngủ: thân tròn dẹt, đầu túi cuộn mép
    B.add(
      'bag',
      R(
        paramGeo(
          18,
          10,
          (u, v) => {
            const x = -1.3 + u * 1.75,
              ang = v * Math.PI,
              taper = 1 - 0.25 * u * u,
              r = 0.27 * taper,
              h = 0.13 * taper * (1 + 0.15 * Math.sin(u * 23));
            return V(x, y0 + 0.06 + Math.sin(ang) * h, z - 0.04 + Math.cos(ang) * r);
          },
          () => col,
          0.6,
        ),
      ),
    );
  }
  B.add('bag', R(xf(boxM(0.36, 0.55, 0.24, 0.5, 0.08), -1.65, y0 + 0.3, 1.1, 0.2)), [1.3, 1.67, 0.6]);
}
/** cọc ghim (gỗ / nhôm) tại điểm st (khung lều, y = 0 -> mặt đất) + dây căng tới `from` */
function peg(B, T, st, t, K, segs, circles, from, metal = false) {
  const p = loc(t, st.x, 0, st.z),
    gy = gY(p.x, p.z) - t.y;
  const top = V(st.x, t.y + gy + 0.1, st.z);
  if (metal) B.add('pole', T(tube(V(st.x, t.y + gy - 0.12, st.z), top, 0.006, 5)));
  else B.add('wood', T(xf(boxM(0.035, 0.26, 0.035, 0.4), st.x, t.y + gy + 0.0, st.z, K.r(0, 3), 0.25, 0)));
  if (from) B.add('rope', T(curveTube(sagPts(from, V(st.x, t.y + gy + 0.06, st.z), 0.03, 6), 0.0055, 4)));
  const [cx, cz] = cW(p.x, p.z);
  circles.push({ x: cx, z: cz, r: 0.06, y: t.y });
}
/** lều vòm 2 người (vải nhuộm màu, cửa hình chữ D lưới tối, 2 cọc cong chéo) */
function domeTent(B, t, K, key, circles) {
  const a = t.L / 2,
    b = t.W / 2,
    H = t.H,
    y0 = t.y;
  const T = (g) => xf(g, t.a, 0, t.b, t.yaw);
  const e = 0.72;
  const sp = (c) => Math.sign(c) * Math.abs(c) ** e;
  const P = (phi, th, out = 1) => {
    const rho = Math.sin(th) ** 0.85,
      sag = 1 - 0.075 * Math.cos(2 * phi) ** 2 * Math.sin(th) ** 1.5;
    return V(a * sp(Math.cos(phi)) * rho * sag * out, y0 + H * Math.cos(th) ** 1.15 * (out > 1 ? 1.02 : 1), b * sp(Math.sin(phi)) * rho * sag * out);
  };
  B.add(
    key,
    T(
      paramGeo(
        48,
        14,
        (u, v) => P(u * Math.PI * 2, (v * Math.PI) / 2),
        (u, v, p) => {
          const phi = u * Math.PI * 2,
            th = (v * Math.PI) / 2,
            df = Math.min(phi, Math.PI * 2 - phi);
          // cửa chữ D (mặt +x): lưới tối; viền khoá kéo sáng hơn; lấm đất ở chân
          const inDoor = df < 0.62 && th > 0.42 && th < 1.48,
            rim = df < 0.68 && th > 0.36 && th < 1.52 && !inDoor;
          const k = ss(0, 0.3, p.y - y0);
          const g = [0.6 + 0.4 * k, 0.56 + 0.44 * k, 0.5 + 0.5 * k];
          if (inDoor) return [0.16, 0.16, 0.17];
          if (rim) return [0.45, 0.45, 0.45];
          // dải gia cố dọc đường cọc
          const pole = Math.abs(Math.cos(2 * phi)) < 0.06 ? 0.78 : 1;
          return g.map((x) => x * pole);
        },
        0.6,
        true,
      ),
    ),
  );
  // cọc cong chéo (2 vòng)
  for (const p0 of [Math.PI / 4, (3 * Math.PI) / 4]) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const s = -1 + (2 * i) / 16,
        th = (Math.abs(s) * Math.PI) / 2;
      pts.push(P(s < 0 ? p0 + Math.PI : p0, Math.max(0.02, th), 1.012));
    }
    B.add('darkPole', T(curveTube(pts, 0.007, 5)));
  }
  // dây căng 4 góc + cọc nhôm
  for (const p0 of [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4]) {
    const from = P(p0, 0.75, 1.01),
      d = V(Math.cos(p0) * a, 0, Math.sin(p0) * b).multiplyScalar(1.9);
    peg(B, T, d, t, K, [], circles, from, true);
  }
  const [cx, cz] = cW(t.a, t.b);
  circles.push({ x: cx, z: cz, r: Math.min(a, b) * 0.95, y: y0 }, ...[-1, 1].map((s) => {
    const p = loc(t, s * a * 0.55, 0, 0),
      [x, z] = cW(p.x, p.z);
    return { x, z, r: Math.min(a, b) * 0.8, y: y0 };
  }));
}

/* ================= đồ đạc ================= */
/** ghế xếp du lịch khung nhôm, mặt + lưng vải bố, tay vịn, khay để cốc; mặt trước +x */
function chair(B, o, col) {
  const T = (g) => xf(g, o.a, o.y, o.b, o.yaw);
  const w = 0.28,
    fz = 0.24,
    bz = -0.24,
    sh = 0.44;
  // khung (x = trước): chân trước, chân sau kéo lên làm cột lưng
  const legs = [];
  for (const s of [-1, 1]) {
    legs.push([V(fz, 0, s * w), V(fz, 0.64, s * w)]);
    legs.push([V(bz, 0, s * w), V(bz - 0.12, 0.98, s * w)]);
    legs.push([V(fz, 0.64, s * w), V(bz - 0.05, 0.64, s * w)]); // tay vịn
    legs.push([V(fz, 0.08, s * w), V(bz, 0.42, s * w)]); // chéo hông
    legs.push([V(bz, 0.08, s * w), V(fz, 0.42, s * w)]);
  }
  legs.push([V(fz, 0.08, -w), V(fz, 0.4, w)], [V(fz, 0.08, w), V(fz, 0.4, -w)]); // chéo trước
  legs.push([V(bz, 0.08, -w), V(bz - 0.02, 0.4, w)], [V(bz, 0.08, w), V(bz - 0.02, 0.4, -w)]);
  for (const [p, q] of legs) B.add('darkPole', T(tube(p, q, 0.0095, 6)));
  for (const s of [-1, 1]) for (const x of [fz, bz]) B.add('black', T(xf(new THREE.CylinderGeometry(0.018, 0.02, 0.025, 8), x, 0.012, s * w)));
  // mặt ngồi võng
  B.add(
    'chair',
    T(paramGeo(6, 6, (u, v) => V(fz - u * (fz - bz + 0.02), sh - 0.04 * u - 0.07 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), -w + v * 2 * w), () => col, 0.5)),
  );
  // lưng
  B.add(
    'chair',
    T(paramGeo(6, 6, (u, v) => V(bz - 0.02 - 0.11 * u - 0.03 * Math.sin(v * Math.PI), 0.46 + u * 0.5, -w + v * 2 * w), () => col, 0.5)),
  );
  // tay vịn vải + khay cốc
  for (const s of [-1, 1]) B.add('chair', T(xf(boxM(0.42, 0.012, 0.07, 0.4), (fz + bz) / 2, 0.652, s * w)), col);
  B.add('black', T(xf(new THREE.CylinderGeometry(0.045, 0.04, 0.09, 12, 1, true), fz - 0.02, 0.62, w + 0.06)));
}
/** khúc gỗ ngồi nằm ngang (vỏ cây + mặt cắt vân gỗ) */
function seatLog(B, o, K, len = 1.7, r = 0.21) {
  const T = (g) => xf(g, o.a, o.y + r * 0.85, o.b, o.yaw);
  B.add('bark', T(logGeo(r, len, K, 0.9).rotateZ(Math.PI / 2)));
  for (const s of [-1, 1]) {
    const c = new THREE.CircleGeometry(r * 0.97, 14).rotateY((s * Math.PI) / 2).translate((s * len) / 2 + s * 0.002, 0, 0);
    const uv = c.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.6 + K.r(0, 1), uv.getY(i) * 0.6);
    B.add('endgrain', T(c));
  }
}
/** bàn gấp: mặt nan gỗ, khung nhôm chân chữ X */
function table(B, o, K) {
  const T = (g) => xf(g, o.a, o.y, o.b, o.yaw);
  const L = 1.0,
    D = 0.62,
    h = 0.68;
  for (let i = 0; i < 9; i++) {
    const z = -D / 2 + (i + 0.5) * (D / 9);
    B.add('tabletop', T(xf(boxM(L, 0.018, D / 9 - 0.006, 0.6), 0, h, z)), [0.9 + K.r(-0.08, 0.08), 0.85, 0.78]);
  }
  for (const s of [-1, 1]) B.add('pole', T(tube(V(-L / 2 + 0.02, h - 0.025, s * (D / 2 - 0.03)), V(L / 2 - 0.02, h - 0.025, s * (D / 2 - 0.03)), 0.012, 6)));
  for (const x of [-L / 2 + 0.12, L / 2 - 0.12]) {
    for (const s of [-1, 1]) B.add('pole', T(tube(V(x, 0, s * (D / 2 - 0.04)), V(x, h - 0.03, -s * (D / 2 - 0.04)), 0.012, 6)));
    B.add('pole', T(tube(V(x, 0.01, -D / 2 + 0.04), V(x, 0.01, D / 2 - 0.04), 0.011, 6)));
  }
  return h + 0.009;
}
/** bếp ga mini (hộp thép, mặt kiềng gang, núm vặn) */
function stove(B, o) {
  const T = (g) => xf(g, o.a, o.y, o.b, o.yaw);
  B.add('steel', T(xf(boxM(0.34, 0.085, 0.27, 0.3, 0.008), 0, 0.0425, 0)));
  B.add('black', T(xf(boxM(0.2, 0.004, 0.2, 0.3), -0.04, 0.087, 0)));
  B.add('black', T(xf(new THREE.TorusGeometry(0.045, 0.008, 6, 20).rotateX(Math.PI / 2), -0.04, 0.095, 0)));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    B.add('black', T(xf(boxM(0.09, 0.02, 0.012, 0.2), -0.04 + Math.cos(a) * 0.08, 0.1, Math.sin(a) * 0.08, -a)));
  }
  B.add('black', T(xf(new THREE.CylinderGeometry(0.018, 0.02, 0.025, 12).rotateZ(Math.PI / 2), 0.175, 0.045, 0.07)));
  B.add('black', T(xf(boxM(0.05, 0.035, 0.12, 0.2), 0.15, 0.06, -0.06)));
  return 0.112;
}
/** thùng đá: thân nhựa xanh bo tròn, nắp trắng, quai xách */
function cooler(B, o) {
  const T = (g) => xf(g, o.a, o.y, o.b, o.yaw);
  B.add('coolerBody', T(xf(boxM(0.62, 0.36, 0.4, 0.4, 0.035), 0, 0.18, 0)));
  B.add('coolerLid', T(xf(boxM(0.64, 0.07, 0.42, 0.4, 0.03), 0, 0.39, 0)));
  for (const s of [-1, 1]) {
    B.add('black', T(xf(boxM(0.03, 0.05, 0.16, 0.2, 0.01), s * 0.325, 0.3, 0)));
    B.add('black', T(xf(boxM(0.04, 0.025, 0.05, 0.2), s * 0.2, 0.43, 0.15)));
  }
  B.add('black', T(xf(boxM(0.06, 0.03, 0.03, 0.2), 0, 0.33, 0.212)));
}
/** võng vải sọc căng giữa 2 cây (a, b: tâm thân cây, khung trại, y = mặt đất) */
function hammock(B, A, Bp, rA, rB) {
  const d = V(Bp.x - A.x, 0, Bp.z - A.z),
    L = d.length();
  d.normalize();
  const side = V(-d.z, 0, d.x);
  const yA = A.y + 1.75,
    yB = Bp.y + 1.75;
  const pA = V(A.x + d.x * rA, yA, A.z + d.z * rA),
    pB = V(Bp.x - d.x * rB, yB, Bp.z - d.z * rB);
  // đai quanh thân cây
  for (const [c, r, y] of [
    [A, rA, yA],
    [Bp, rB, yB],
  ])
    B.add('rope', new THREE.TorusGeometry(r + 0.012, 0.012, 5, 18).rotateX(Math.PI / 2).translate(c.x, y, c.z));
  // dây treo -> đầu võng
  const span = pA.distanceTo(pB),
    e0 = 0.55,
    q0 = pA.clone().lerp(pB, e0 / span).addScaledVector(UP, -0.35),
    q1 = pB.clone().lerp(pA, e0 / span).addScaledVector(UP, -0.35);
  for (const s of [-1, 0, 1]) {
    B.add('rope', tube(pA, q0.clone().addScaledVector(side, s * 0.03), 0.006, 4));
    B.add('rope', tube(pB, q1.clone().addScaledVector(side, s * 0.03), 0.006, 4));
  }
  // thân võng: dải vải võng sâu ~0.9 m giữa, mép cuộn lên, sọc đỏ - kem - xanh
  // sọc kem - đỏ - kem - xanh (nhân tuyến tính lên Fabric 066 ~0.23)
  const stripes = [
    [3.2, 3.0, 2.6],
    [2.4, 0.25, 0.2],
    [3.2, 3.0, 2.6],
    [0.4, 1.3, 1.6],
  ];
  B.add(
    'hammock',
    paramGeo(
      24,
      12,
      (u, v) => {
        const p = q0.clone().lerp(q1, u),
          wv = Math.sin(u * Math.PI) ** 0.7 * 0.62 + 0.02,
          s = (v - 0.5) * 2;
        p.addScaledVector(side, s * wv);
        p.y -= 0.95 * Math.sin(u * Math.PI) ** 1.2 - 0.28 * s * s * Math.sin(u * Math.PI);
        return p;
      },
      (u, v) => stripes[Math.floor(v * 12) % 4],
      0.6,
    ),
  );
}
/** dây đèn LED: trả về vị trí các bóng (khung trại) */
function ledString(B, pts, sag) {
  const bulbs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const S = sagPts(pts[i], pts[i + 1], sag, 16);
    B.add('black', curveTube(S, 0.003, 4));
    const c = new THREE.CatmullRomCurve3(S),
      L = c.getLength(),
      n = Math.floor(L / 0.32);
    for (let k = 1; k < n; k++) bulbs.push(c.getPointAt(k / n).addScaledVector(UP, -0.035));
  }
  return bulbs;
}

/* ================= xe bán tải ================= */
function pickup(B, o, segs) {
  const T = (g) => xf(g, o.a, o.y, o.b, o.yaw);
  const W = 1.86,
    hw = W / 2,
    WR = 0.39, // bán kính bánh
    WB = [1.62, -1.58]; // trục trước / sau (x)
  // thân dưới: biên dạng hông (x dài, y cao) có hốc bánh, đùn theo bề ngang
  const side = new THREE.Shape();
  const arch = (xc, dir) => {
    const r = WR + 0.07;
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI - (i / 12) * Math.PI;
      const x = xc + Math.cos(a) * r * dir,
        y = 0.36 + Math.sin(a) * r * 0.95;
      side.lineTo(x, y);
    }
  };
  side.moveTo(-2.64, 0.5);
  side.lineTo(-2.66, 0.98); // đuôi
  side.lineTo(-1.08, 0.98); // thành thùng
  side.lineTo(-1.06, 1.06); // vai cabin
  side.lineTo(0.72, 1.08); // chân kính trước
  side.lineTo(2.35, 0.98); // nắp ca-pô
  side.quadraticCurveTo(2.62, 0.95, 2.66, 0.78);
  side.lineTo(2.68, 0.46);
  side.lineTo(2.18, 0.36);
  arch(WB[0], -1);
  side.lineTo(-1.05, 0.36);
  arch(WB[1], -1);
  side.lineTo(-2.64, 0.5);
  const ext = (shape, depth, bevel = 0.03) =>
    new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -depth / 2);
  const body = planarUV(ext(side, W - 0.06), 0.8);
  // khoét lòng thùng: ép các đỉnh trong thùng xuống sàn thùng (giữ 2 thành bên)
  {
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      if (x < -1.12 && x > -2.6 && y > 0.9 && Math.abs(z) < hw - 0.09) p.setY(i, 0.72);
    }
    body.computeVertexNormals();
  }
  B.add('paint', T(body));
  // lòng thùng: sàn + thành trong
  B.add('trim', T(xf(boxM(1.5, 0.02, W - 0.2, 0.5), -1.86, 0.72, 0)));
  for (const s of [-1, 1]) B.add('paint', T(xf(boxM(1.56, 0.3, 0.05, 0.6), -1.86, 0.86, s * (hw - 0.07))));
  B.add('paint', T(xf(boxM(0.05, 0.3, W - 0.14, 0.6), -1.1, 0.86, 0)));
  B.add('paint', T(xf(boxM(0.05, 0.42, W - 0.14, 0.6), -2.62, 0.78, 0)));
  B.add('trim', T(xf(boxM(1.58, 0.03, 0.09, 0.4), -1.86, 1.02, -(hw - 0.07))));
  B.add('trim', T(xf(boxM(1.58, 0.03, 0.09, 0.4), -1.86, 1.02, hw - 0.07)));
  // cabin: kính (khối thu hẹp) + mui + cột
  const cab = new THREE.Shape();
  cab.moveTo(-1.02, 1.06);
  cab.lineTo(0.7, 1.08);
  cab.lineTo(-0.08, 1.74);
  cab.lineTo(-0.96, 1.75);
  cab.lineTo(-1.04, 1.06);
  const g = ext(cab, W - 0.22, 0.02);
  // thu hẹp phía trên (vai xe)
  {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = (p.getY(i) - 1.06) / 0.7;
      p.setZ(i, p.getZ(i) * (1 - 0.07 * k));
    }
    g.computeVertexNormals();
  }
  B.add('glass', T(planarUV(g, 1)));
  // mui sơn
  B.add('paint', T(xf(boxM(0.92, 0.04, W - 0.3, 0.6, 0.02), -0.52, 1.765, 0)));
  // cột A, B, C (hai bên)
  for (const s of [-1, 1]) {
    const zz = s * (hw - 0.1 - 0.04);
    B.add('paint', T(tube(V(0.7, 1.07, s * (hw - 0.1)), V(-0.08, 1.745, zz), 0.035, 6)));
    B.add('paint', T(tube(V(-0.35, 1.07, s * (hw - 0.1)), V(-0.37, 1.745, zz), 0.04, 6)));
    B.add('paint', T(tube(V(-1.03, 1.07, s * (hw - 0.1)), V(-0.97, 1.745, zz), 0.05, 6)));
    // gương chiếu hậu
    B.add('trim', T(xf(boxM(0.06, 0.14, 0.22, 0.2, 0.02), 0.56, 1.18, s * (hw + 0.1))));
    // tay nắm cửa
    B.add('trim', T(xf(boxM(0.14, 0.03, 0.02, 0.2), -0.05, 0.98, s * (hw - 0.01))));
    B.add('trim', T(xf(boxM(0.14, 0.03, 0.02, 0.2), -0.82, 0.98, s * (hw - 0.01))));
    // khe cửa (vạch tối)
    for (const x of [0.66, -0.36, -1.05]) B.add('trim', T(xf(boxM(0.008, 0.62, 0.006, 0.2), x, 0.73, s * (hw - 0.005))));
    // ốp hốc bánh nhựa đen
    for (const xc of WB) B.add('trim', T(xf(new THREE.TorusGeometry(WR + 0.09, 0.025, 6, 16, Math.PI), xc, 0.36, s * (hw - 0.0))));
    // bậc lên xuống
    B.add('trim', T(xf(boxM(1.4, 0.04, 0.12, 0.3), -0.35, 0.36, s * (hw + 0.02))));
  }
  // cản trước / sau, lưới tản nhiệt, đèn
  B.add('rim', T(xf(boxM(0.16, 0.2, W + 0.02, 0.4, 0.04), 2.7, 0.44, 0)));
  B.add('rim', T(xf(boxM(0.14, 0.16, W, 0.4, 0.04), -2.7, 0.45, 0)));
  B.add('trim', T(xf(boxM(0.05, 0.26, 1.0, 0.3, 0.02), 2.66, 0.72, 0)));
  for (let i = 0; i < 4; i++) B.add('rim', T(xf(boxM(0.02, 0.012, 0.98, 0.3), 2.69, 0.62 + i * 0.065, 0)));
  for (const s of [-1, 1]) {
    B.add('lampF', T(xf(boxM(0.06, 0.12, 0.3, 0.2, 0.03), 2.62, 0.76, s * 0.7)));
    B.add('lampR', T(xf(boxM(0.04, 0.26, 0.1, 0.2, 0.02), -2.66, 0.82, s * (hw - 0.08))));
  }
  // bánh xe: lốp (tiện tròn) + mâm
  for (const x of WB)
    for (const s of [-1, 1]) {
      const prof = [];
      for (let i = 0; i <= 14; i++) {
        const a = -Math.PI / 2 + (i / 14) * Math.PI;
        prof.push(new THREE.Vector2(WR - 0.11 + Math.cos(a) * 0.11, Math.sin(a) * 0.13));
      }
      const tire = new THREE.LatheGeometry(prof, 28).rotateX(Math.PI / 2);
      const uv = tire.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 0.6);
      B.add('tire', T(xf(tire, x, WR, s * (hw - 0.12))));
      B.add('rim', T(xf(new THREE.CylinderGeometry(WR - 0.12, WR - 0.12, 0.2, 20).rotateX(Math.PI / 2), x, WR, s * (hw - 0.12))));
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        B.add('trim', T(xf(boxM(0.05, 0.08, 0.01, 0.1), x + Math.cos(a) * 0.17, WR + Math.sin(a) * 0.17, s * (hw - 0.012), 0, 0, a)));
      }
    }
  // gầm tối (che khoảng trống dưới thân)
  B.add('trim', T(xf(boxM(4.6, 0.16, W - 0.3, 0.5), 0, 0.4, 0)));
  // va chạm: chữ nhật quanh thân
  const C = [
    [2.78, hw + 0.04],
    [-2.74, hw + 0.04],
    [-2.74, -hw - 0.04],
    [2.78, -hw - 0.04],
  ].map(([x, z]) => {
    const p = loc(o, x, 0, z);
    return cW(p.x, p.z);
  });
  for (let i = 0; i < 4; i++) {
    const [ax, az] = C[i],
      [bx, bz] = C[(i + 1) % 4];
    segs.push({ ax, az, bx, bz, r: 0.05, top: o.y + 1.8 });
  }
}

/* ================= lửa trại ================= */
const FLAME_VS = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const FLAME_FS = `uniform float t;uniform float seed;uniform float k;varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}
void main(){vec2 uv=vUv;float y=uv.y;
 float nz=fb(vec2(uv.x*3.+seed,y*2.2-t*2.6))*1.0+fb(vec2(uv.x*7.-seed,y*5.-t*4.3))*.45;
 float x=(uv.x-.5)*2.+(nz-.7)*.55*y;
 float w=mix(.95,.05,pow(y,.75));
 float m=1.-smoothstep(w*.55,w,abs(x));
 m*=smoothstep(0.,.08,y)*(1.-smoothstep(.55+.35*nz,1.,y));
 m=clamp(m*1.6-(1.-nz)*.6*y,0.,1.);
 if(m<.01)discard;
 vec3 c=mix(vec3(1.,.28,.04),vec3(1.,.62,.18),smoothstep(.15,.7,m));c=mix(c,vec3(1.,.93,.7),smoothstep(.75,1.,m)*(1.-y));
 gl_FragColor=vec4(c*m*(.75+2.6*k),m*(.8+.2*k));}`;
const EMBER_VS = `uniform float t;uniform float scale;attribute vec4 sd;varying float vA;
void main(){float life=fract(t/sd.w+sd.x);vec3 p=position;
 p.y+=life*(2.2+sd.y*2.6);p.x+=sin(t*1.7+sd.z*20.)*.25*life+(sd.y-.5)*life*1.2;p.z+=cos(t*1.3+sd.x*17.)*.25*life+(sd.z-.5)*life*1.2;
 vA=(1.-life)*smoothstep(0.,.08,life)*(.6+.4*sin(t*20.+sd.z*50.));
 vec4 mv=modelViewMatrix*vec4(p,1.);gl_PointSize=scale*(.035+.03*sd.y)/-mv.z;gl_Position=projectionMatrix*mv;}`;
const EMBER_FS = `uniform float k;varying float vA;void main(){vec2 d=gl_PointCoord-.5;float a=1.-smoothstep(.2,.5,length(d));gl_FragColor=vec4(vec3(1.,.55,.15)*(2.+4.*k)*a*vA,a*vA);}`;
const SMOKE_VS = `uniform float t;uniform float scale;attribute vec4 sd;varying float vA;varying float vR;
void main(){float life=fract(t/sd.w+sd.x);vec3 p=position;
 p.y+=.5+life*(4.5+sd.y*2.);p.x+=life*life*(1.6+sd.z)+sin(t*.6+sd.x*9.)*.3*life;p.z+=life*life*.8*(sd.y-.3);
 vA=smoothstep(0.,.15,life)*(1.-smoothstep(.45,1.,life));vR=sd.z*6.28+t*.2*(sd.y-.5);
 vec4 mv=modelViewMatrix*vec4(p,1.);gl_PointSize=scale*(.5+life*2.4)/-mv.z;gl_Position=projectionMatrix*mv;}`;
const SMOKE_FS = `uniform float op;uniform vec3 col;varying float vA;varying float vR;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec2 d=gl_PointCoord-.5;float c=cos(vR),s=sin(vR);d=mat2(c,-s,s,c)*d;float r=length(d);
 float a=(1.-smoothstep(.15,.5,r))*(.55+.45*n(d*6.+vR));gl_FragColor=vec4(col,a*vA*op);}`;

function fireFx(scene, base, cam) {
  const group = new THREE.Group();
  group.position.copy(base);
  scene.add(group);
  moving(group);
  // ngọn lửa: 5 tấm xoay theo máy quay (trục đứng), mỗi tấm pha nhiễu riêng
  const flames = [];
  const fl = [
    [0, 0, 0.8, 1.0, 0.1],
    [0.12, 0.08, 0.6, 0.75, 3.7],
    [-0.14, -0.05, 0.62, 0.8, 7.3],
    [0.05, -0.15, 0.45, 0.6, 11.1],
    [-0.06, 0.16, 0.5, 0.66, 5.9],
  ];
  for (const [x, z, w, h, seed] of fl) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, seed: { value: seed }, k: { value: 0 } },
      vertexShader: FLAME_VS,
      fragmentShader: FLAME_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2 - 0.02, 0), mat);
    m.position.set(x, 0.12, z);
    m.renderOrder = 3;
    m.frustumCulled = false;
    group.add(m);
    flames.push(m);
  }
  // tàn lửa
  const NE = 70,
    R = rngKit(mulberry32(515));
  const ep = new Float32Array(NE * 3),
    es = new Float32Array(NE * 4);
  for (let i = 0; i < NE; i++) {
    ep.set([R.r(-0.25, 0.25), 0.25, R.r(-0.25, 0.25)], i * 3);
    es.set([R.r(0, 1), R.r(0, 1), R.r(0, 1), R.r(1.4, 3.2)], i * 4);
  }
  const eg = new THREE.BufferGeometry();
  eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
  eg.setAttribute('sd', new THREE.BufferAttribute(es, 4));
  const emat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, scale: { value: 800 }, k: { value: 0 } },
    vertexShader: EMBER_VS,
    fragmentShader: EMBER_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const embers = new THREE.Points(eg, emat);
  embers.frustumCulled = false;
  embers.renderOrder = 4;
  group.add(embers);
  // khói
  const NS = 26;
  const sp = new Float32Array(NS * 3),
    sd = new Float32Array(NS * 4);
  for (let i = 0; i < NS; i++) {
    sp.set([R.r(-0.15, 0.15), 0.2, R.r(-0.15, 0.15)], i * 3);
    sd.set([i / NS, R.r(0, 1), R.r(0, 1), R.r(6, 8)], i * 4);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('sd', new THREE.BufferAttribute(sd, 4));
  const smat = new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, scale: { value: 800 }, op: { value: 0.28 }, col: { value: new THREE.Color(0.55, 0.55, 0.56) } },
    vertexShader: SMOKE_VS,
    fragmentShader: SMOKE_FS,
    transparent: true,
    depthWrite: false,
  });
  const smoke = new THREE.Points(sg, smat);
  smoke.frustumCulled = false;
  smoke.renderOrder = 2;
  group.add(smoke);
  const _w = new THREE.Vector3();
  return {
    group,
    update(t, night, camPos, h) {
      group.getWorldPosition(_w);
      const ang = Math.atan2(camPos.x - _w.x, camPos.z - _w.z);
      for (const m of flames) {
        m.rotation.y = ang;
        m.material.uniforms.t.value = t;
        m.material.uniforms.k.value = night;
      }
      emat.uniforms.t.value = t;
      emat.uniforms.k.value = night;
      emat.uniforms.scale.value = h * 0.5;
      smat.uniforms.t.value = t;
      smat.uniforms.scale.value = h * 0.5;
      // khói: ban ngày xám sáng, ban đêm tối + mờ hơn (ánh lửa hắt đỏ chân khói)
      smat.uniforms.col.value.setRGB(0.6 - 0.45 * night, 0.58 - 0.45 * night, 0.57 - 0.44 * night);
      smat.uniforms.op.value = 0.3 - 0.12 * night;
    },
  };
}
/** texture than hồng: nền đen + vết nứt cam (emissive) */
function coalTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  const R = rngKit(mulberry32(91));
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(255,${R.i(60, 150)},${R.i(0, 30)},${R.r(0.4, 1)})`;
    g.lineWidth = R.r(0.8, 3.2);
    g.beginPath();
    let x = R.r(0, 256),
      y = R.r(0, 256);
    g.moveTo(x, y);
    for (let k = 0; k < 4; k++) g.lineTo((x += R.r(-18, 18)), (y += R.r(-18, 18)));
    g.stroke();
  }
  for (let i = 0; i < 90; i++) {
    const x = R.r(0, 256),
      y = R.r(0, 256),
      r = R.r(3, 12),
      gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,170,60,.9)');
    gr.addColorStop(1, 'rgba(255,60,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/* ================= cầu gỗ nhỏ qua suối (đường mòn tới trại) — toạ độ thế giới ================= */
function footbridge(Bw, K, segs, zones) {
  const [ax, az] = FOOTBRIDGE.A,
    [bx, bz] = FOOTBRIDGE.B,
    L = Math.hypot(bx - ax, bz - az),
    ux = (bx - ax) / L,
    uz = (bz - az) / L,
    nx = -uz,
    nz = ux,
    hw = FOOTBRIDGE.w / 2;
  const yA = mtnH(ax, az) + 0.05,
    yB = mtnH(bx, bz) + 0.05;
  const line = (s) => yA + (yB - yA) * s;
  // nâng giữa nhịp nếu mặt đất (bờ suối) cao sát mặt cầu
  let lift = 0;
  for (let s = 0.15; s <= 0.85; s += 0.05) {
    const g = Math.max(mtnH(ax + ux * L * s + nx * hw, az + uz * L * s + nz * hw), mtnH(ax + ux * L * s - nx * hw, az + uz * L * s - nz * hw));
    lift = Math.max(lift, (g + 0.14 - line(s)) / Math.sin(Math.PI * s));
  }
  const yf = (s) => line(Math.max(0, Math.min(1, s))) + lift * Math.sin(Math.PI * Math.max(0, Math.min(1, s)));
  const P = (s, l, dy = 0) => V(ax + ux * L * s + nx * l, yf(s) + dy, az + uz * L * s + nz * l);
  const yaw = Math.atan2(-uz, ux);
  // ván ngang
  for (let d = 0.08; d < L - 0.05; d += 0.17) {
    const s = d / L,
      p = P(s, 0, -0.02),
      slope = Math.atan((yf(s + 0.01) - yf(s - 0.01)) / (0.02 * L));
    Bw.add('planks', xf(boxM(0.15, 0.04, FOOTBRIDGE.w + K.r(-0.04, 0.04), 0.9), p.x, p.y, p.z, yaw, 0, slope), [0.9 + K.r(-0.08, 0.06), 0.88, 0.85]);
  }
  // 2 dầm gỗ tròn dưới ván (gối lên bờ)
  for (const l of [-hw + 0.18, hw - 0.18]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) pts.push(P(-0.06 + (1.12 * i) / 8, l, -0.12));
    Bw.add('willow', curveTube(pts, 0.09, 8, 0.8));
  }
  // lan can: 3 cột mỗi bên + tay vịn
  for (const sd of [-1, 1]) {
    const l = sd * (hw + 0.03);
    for (const s of [0.04, 0.5, 0.96]) {
      const b = P(s, l, -0.25),
        t = P(s, l, 0.95);
      Bw.add('willow', tube(b, t, 0.045, 8, 0.8));
    }
    const rail = [];
    for (let i = 0; i <= 8; i++) rail.push(P(0.02 + (0.96 * i) / 8, l, 0.92));
    Bw.add('willow', curveTube(rail, 0.04, 8, 0.8));
    const mid = [];
    for (let i = 0; i <= 8; i++) mid.push(P(0.04 + (0.92 * i) / 8, l, 0.48));
    Bw.add('willow', curveTube(mid, 0.03, 6, 0.8));
    const a = P(0.02, l),
      b = P(0.98, l);
    segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.05, top: Math.max(yA, yB) + lift + 0.95 });
  }
  zones.push({
    floor(x, z, f) {
      const dx = x - ax,
        dz = z - az,
        s = (dx * ux + dz * uz) / L,
        l = dx * nx + dz * nz;
      if (s < 0 || s > 1 || Math.abs(l) > hw) return null;
      const y = yf(s) + 0.0;
      return f > y - 0.8 ? y : null;
    },
    ceil: () => 1e9,
    surf(x, z) {
      const dx = x - ax,
        dz = z - az,
        s = (dx * ux + dz * uz) / L;
      return s >= 0 && s <= 1 && Math.abs(dx * nx + dz * nz) <= hw ? 'wood' : null;
    },
  });
}

/* ================= dựng trại ================= */
export function addCamp(scene, { level = 'mid' } = {}) {
  const size = level == 'low' ? 512 : 1024;
  const M = mats(size);
  const K = rngKit(mulberry32(2412));
  const root = new THREE.Group();
  root.name = 'camp';
  root.position.set(CAMP.x, 0, CAMP.z);
  root.rotation.y = CAMP.rot;
  scene.add(root);
  const near = new THREE.Group(); // đồ nhỏ: ẩn khi xa
  root.add(near);
  const B = new Bins(),
    Bn = new Bins();
  const segs = [],
    circles = [],
    zones = [];
  const at = (a, b, yaw = 0) => ({ a, b, y: gY(a, b), yaw });

  // lều
  TENTS.forEach((t, i) => {
    // sàn lều: thấp nhất trong 4 góc + tâm (mép vải chạm đất, không hở)
    let y = gY(t.a, t.b);
    for (const s of [-1, 1])
      for (const r of [-1, 1]) {
        const p = loc({ a: t.a, b: t.b, yaw: t.yaw }, s * t.L * 0.5, 0, r * t.W * 0.5);
        y = Math.min(y, gY(p.x, p.z));
      }
    t.y = y - 0.02;
    if (t.kind == 'cabin') cabinTent(B, t, K, 'tent' + i, segs, circles, zones);
    else domeTent(B, t, K, 'tent' + i, circles);
  });

  // ghế quanh lửa + khúc gỗ ngồi
  // màu vải bố (nhân tuyến tính lên Fabric 039, trung bình ~0.076): xanh rêu, đỏ, xanh than, xám
  const chairCols = [
    [0.6, 1.3, 0.6],
    [4, 0.28, 0.17],
    [0.28, 0.6, 1.67],
    [1.67, 1.5, 1.3],
  ];
  const seats = [
    [2.6, -2.3, chairCols[0]],
    [2.6, -0.4, chairCols[1]],
    [2.6, 2.0, chairCols[2]],
    [2.7, 3.3, chairCols[3]],
  ];
  seats.forEach(([r, ang, col]) => {
    const a = FIRE.a + Math.cos(ang) * r,
      b = FIRE.b + Math.sin(ang) * r,
      yaw = Math.atan2(-(FIRE.b - b), FIRE.a - a);
    chair(Bn, at(a, b, yaw), col);
    const [x, z] = cW(a, b);
    circles.push({ x, z, r: 0.38, y: gY(a, b) });
  });
  for (const [r, ang, len] of [
    [2.5, 1.15, 1.8],
    [2.55, 4.45, 1.6],
  ]) {
    const a = FIRE.a + Math.cos(ang) * r,
      b = FIRE.b + Math.sin(ang) * r,
      yaw = Math.atan2(-(FIRE.b - b), FIRE.a - a) + Math.PI / 2;
    seatLog(B, at(a, b, yaw), K, len);
    for (const s of [-0.5, 0, 0.5]) {
      const p = loc({ a, b, yaw }, s * len * 0.8, 0, 0),
        [x, z] = cW(p.x, p.z);
      circles.push({ x, z, r: 0.24, y: gY(a, b) });
    }
  }

  // bàn + bếp + thùng đá
  const tb = at(TABLE.a, TABLE.b, TABLE.yaw);
  const top = table(Bn, tb, K);
  const st = { a: 0, b: 0, yaw: 0 };
  {
    const p = loc(tb, -0.18, 0, 0.04);
    Object.assign(st, { a: p.x, b: p.z, y: tb.y + top, yaw: TABLE.yaw + 0.1 });
    stove(Bn, st);
  }
  {
    const [x, z] = cW(TABLE.a, TABLE.b);
    circles.push({ x, z, r: 0.55, y: tb.y });
    const p = loc(tb, 0.35, 0, 0),
      [x2, z2] = cW(p.x, p.z);
    circles.push({ x: x2, z: z2, r: 0.4, y: tb.y });
    const q = loc(tb, -0.35, 0, 0),
      [x3, z3] = cW(q.x, q.z);
    circles.push({ x: x3, z: z3, r: 0.4, y: tb.y });
  }
  const co = at(COOLER.a, COOLER.b, COOLER.yaw);
  cooler(Bn, co);
  {
    const [x, z] = cW(COOLER.a, COOLER.b);
    circles.push({ x, z, r: 0.38, y: co.y });
  }

  // võng + dây đèn LED (cần vị trí 2 cây thông thật từ vegetation)
  const pines = layoutOf('campPine')
    .map((p) => {
      const [a, b] = cL(p.x, p.z);
      return { a, b, y: p.y, r: Math.max(0.12, 0.26 * p.s * p.w) };
    })
    .sort((p, q) => p.b - q.b);
  let bulbs = [];
  {
    const tp = pines.length >= 2 ? pines : HAMMOCK_TREES.map(([a, b]) => ({ a, b, y: gY(a, b), r: 0.2 }));
    if (pines.length >= 2) hammock(Bn, V(tp[0].a, tp[0].y, tp[0].b), V(tp[1].a, tp[1].y, tp[1].b), tp[0].r * 0.9, tp[1].r * 0.9);
    // cột gỗ treo dây đèn
    const lp = at(LIGHT_POST.a, LIGHT_POST.b);
    B.add('willow', xf(logGeo(0.05, 2.7, K, 0.8), lp.a, lp.y + 1.25, lp.b));
    {
      const [x, z] = cW(lp.a, lp.b);
      circles.push({ x, z, r: 0.08, y: lp.y });
    }
    const cab = TENTS[0];
    const tentTop = loc(cab, cab.L / 2 + 0.02, cab.H + 0.08, 0);
    const pts = [tentTop, V(lp.a, lp.y + 2.5, lp.b)];
    if (pines.length >= 2) pts.push(V(tp[0].a, tp[0].y + 2.55, tp[0].b));
    bulbs = ledString(Bn, pts, 0.35);
    if (pines.length >= 2) B.add('rope', new THREE.TorusGeometry(tp[0].r + 0.01, 0.01, 5, 18).rotateX(Math.PI / 2).translate(tp[0].a, tp[0].y + 2.55, tp[0].b));
  }

  // bến câu (gốc a0 .. đầu pa1: tính ở mức module)
  {
    const T = (g) => g;
    const y = PIER.y,
      hw = PIER.w / 2;
    for (let a = a0; a < pa1; a += 0.165)
      B.add('planks', T(xf(boxM(0.15, 0.035, PIER.w, 0.9), a + 0.08, y - 0.0175, PIER.b, K.r(-0.01, 0.01))), [0.9 + K.r(-0.1, 0.06), 0.9, 0.88]);
    for (const s of [-1, 1]) B.add('planks', T(xf(boxM(pa1 - a0, 0.12, 0.06, 0.9), (a0 + pa1) / 2, y - 0.095, PIER.b + s * (hw - 0.12))));
    for (let a = a0 + 0.3; a <= pa1; a += (pa1 - a0 - 0.3) / 4)
      for (const s of [-1, 1]) {
        const bb = PIER.b + s * (hw + 0.02),
          g0 = gY(a, bb) - 0.4;
        B.add('willow', T(xf(logGeo(0.075, y + 0.25 - g0, K, 0.8), a, (y + 0.25 + g0) / 2, bb)));
        const [x, z] = cW(a, bb);
        circles.push({ x, z, r: 0.09, y: y - 0.5 });
      }
    // 2 cần câu cắm giá ở đầu bến + dây câu xuống phao
    for (const [s, yawO] of [
      [-1, -0.35],
      [1, 0.3],
    ]) {
      const base = V(pa1 - 0.25, y + 0.02, PIER.b + s * (hw - 0.08));
      Bn.add('steel', tube(base, base.clone().add(V(0, 0.35, 0)), 0.02, 8));
      const dir = V(Math.cos(yawO), 0, -Math.sin(yawO)),
        tip = base.clone().add(V(0, 0.1, 0)).addScaledVector(dir, 2.4).add(V(0, 1.45, 0));
      const butt = base.clone().add(V(0, 0.1, 0)).addScaledVector(dir, -0.45).add(V(0, -0.28, 0));
      Bn.add('black', tube(butt, tip, 0.0035, 6, 0.4, 0.014));
      const reel = butt.clone().lerp(tip, 0.13);
      Bn.add('steel', xf(new THREE.CylinderGeometry(0.035, 0.035, 0.045, 14).rotateZ(Math.PI / 2), reel.x, reel.y - 0.05, reel.z, Math.atan2(-dir.z, dir.x) + Math.PI / 2));
      const bob = tip.clone().addScaledVector(dir, 2.2);
      bob.y = PIER.y - 0.5 + 0.02;
      Bn.add('rope', curveTube(sagPts(tip, bob, 0.25, 10), 0.0012, 3));
      Bn.add('lampR', new THREE.SphereGeometry(0.025, 10, 8).translate(bob.x, bob.y + 0.01, bob.z));
    }
    zones.push({
      floor(x, z, f) {
        return onPier(x, z) && f > y - 0.7 ? y : null;
      },
      ceil: () => 1e9,
      surf: (x, z, g) => (onPier(x, z) && g > y - 0.05 ? 'wood' : null),
    });
    // mép bến: chặn bước hụt xuống nước ở đầu bến (hai bên vẫn nhảy xuống được chỗ nông)
    {
      const e0 = cW(pa1, PIER.b - hw),
        e1 = cW(pa1, PIER.b + hw);
      segs.push({ ax: e0[0], az: e0[1], bx: e1[0], bz: e1[1], r: 0.05, top: y + 0.9 });
    }
  }

  // xe bán tải
  const tr = at(TRUCK.a, TRUCK.b, TRUCK.yaw);
  tr.y = Math.min(...[-2.4, 2.4].flatMap((x) => [-0.8, 0.8].map((z) => {
    const p = loc(tr, x, 0, z);
    return gY(p.x, p.z);
  }))) - 0.02;
  pickup(B, tr, segs);

  // lửa: vòng đá (model) + củi cháy
  const fy = gY(FIRE.a, FIRE.b);
  {
    const [x, z] = cW(FIRE.a, FIRE.b);
    circles.push({ x, z, r: 0.78, y: fy });
  }
  const coal = coalTex();
  const logMat = new THREE.MeshStandardMaterial({
    map: pbr('bark_brown_02', size).map,
    normalMap: pbr('bark_brown_02', size).normalMap,
    color: new THREE.Color(0.18, 0.15, 0.13),
    roughness: 1,
    emissive: new THREE.Color(1, 0.42, 0.12),
    emissiveMap: coal,
    emissiveIntensity: 1,
  });
  const fireLogs = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    fireLogs.push(xf(logGeo(0.045, 0.62, K, 0.5), Math.cos(a) * 0.17, 0.22, Math.sin(a) * 0.17, -a, 0, 0.75).rotateY(0));
  }
  for (const [x, z, yaw] of [
    [0.05, -0.12, 0.3],
    [-0.1, 0.1, 1.9],
  ])
    fireLogs.push(xf(logGeo(0.05, 0.7, K, 0.5).rotateZ(Math.PI / 2), x, 0.08, z, yaw));
  const logsMesh = new THREE.Mesh(mergeGeometries(fireLogs.map((g) => prep(g))), logMat);
  logsMesh.castShadow = true;
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x0d0b0a, roughness: 1, emissive: 0xff6a20, emissiveMap: coal, emissiveIntensity: 1.5 });
  const coalBed = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2), coalMat);
  coalBed.position.y = 0.06;
  const fireG = new THREE.Group();
  fireG.position.set(FIRE.a, fy, FIRE.b);
  fireG.add(logsMesh, coalBed);
  near.add(fireG);
  // ánh lửa
  // ánh lửa: 1 đèn điểm (không đổ bóng) ở cấp cảnh, chỉ bật khi đêm + máy quay trong 150 m
  // (mỗi đèn điểm làm nặng mọi shader cả cảnh; bật/tắt có trễ để ít phải dịch lại shader)
  const fireLight = new THREE.PointLight(0xff8a3c, 0, 24, 1.6);
  const [flx, flz] = cW(FIRE.a, FIRE.b);
  fireLight.position.set(flx, fy + 0.9, flz);
  fireLight.visible = false;
  scene.add(fireLight);
  moving(fireLight);
  // vệt ánh lửa hắt trên mặt hồ (dải sáng dọc hướng nhìn, chỉ ban đêm)
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { k: { value: 0 }, t: { value: 0 } },
    vertexShader: `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `uniform float k;uniform float t;varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){float x=abs(vUv.x-.5)*2.;float w=smoothstep(1.,.1,x)*smoothstep(0.,.15,vUv.y)*smoothstep(1.,.3,vUv.y);
 float r=n(vec2(vUv.x*14.,vUv.y*40.-t*1.3))*n(vec2(vUv.x*31.+3.,vUv.y*90.+t*.7));
 gl_FragColor=vec4(vec3(1.,.45,.12)*w*smoothstep(.15,.6,r)*k*1.4,1.);}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 14).rotateX(-Math.PI / 2), glowMat);
  glow.position.set(0, 139.2 + 0.03, 0);
  glow.renderOrder = 5;
  glow.frustumCulled = false;
  scene.add(glow);
  moving(glow);

  // cầu gỗ qua suối trên đường mòn tới trại (toạ độ thế giới)
  const Bw = new Bins(),
    world = new THREE.Group();
  world.name = 'camp-bridge';
  footbridge(Bw, K, segs, zones);
  Bw.build(M, world);
  scene.add(world);
  // dựng mesh gộp
  B.build(M, root);
  Bn.build(M, near);
  // chân bẩn / ẩm / rêu: vách lều, bánh xe, cọc bến (mạnh hơn sát nước), cầu gỗ; dải đất + cỏ dại ôm chân lều, quanh vòng đá
  addGrime(root, { k: 0.8 });
  addGrime(world, { k: 1.2 });
  TENTS.forEach((t, i) => {
    const [x, z] = cW(t.a, t.b);
    if (t.kind == 'cabin') skirtRect('camp-tent' + i, x, z, t.L / 2, t.W / 2, CAMP.rot + t.yaw, { w: 0.35 });
    else skirtCircle('camp-tent' + i, x, z, Math.min(t.L, t.W) * 0.5, { w: 0.3 });
  });
  skirtCircle('camp-fire', ...cW(FIRE.a, FIRE.b), 0.78, { w: 0.4 });
  // bóng đèn LED
  const ledMat = new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffc46b, emissiveIntensity: 0, roughness: 0.3 });
  let leds = null;
  if (bulbs.length) {
    leds = new THREE.InstancedMesh(new THREE.SphereGeometry(0.028, 8, 6).scale(1, 1.3, 1), ledMat, bulbs.length);
    bulbs.forEach((p, i) => leds.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
    near.add(leds);
  }

  // model CC0 (nạp bất đồng bộ)
  let lantern = null;
  loadModels(['stone_fire_pit', 'Lantern_01', 'pot_enamel_01', 'small_lpg_tank', 'folding_wooden_stool', 'modified_thermos', 'hatchet', 'dry_branches_medium_01', 'wooden_crate_01', 'metal_jerrycan', 'tree_stump_01']).then((md) => {
    const put = (id, list, g = near) => {
      const m = md[id];
      if (!m) return null;
      const r = instanced(m, list);
      g.add(r.group);
      return r;
    };
    const pit = put('stone_fire_pit', [{ x: FIRE.a, y: fy - 0.08, z: FIRE.b, rot: 0.4, sx: 0.95, sy: 1, sz: 0.95 }], root);
    if (pit) addGrime(pit.group, { k: 1 });
    // trên bàn: đèn bão, bình giữ nhiệt; nồi trên bếp
    const tp = (x, z) => loc(tb, x, top, z);
    const l1 = tp(0.32, -0.12),
      th = tp(0.2, 0.18);
    lantern = put('Lantern_01', [{ x: l1.x, y: l1.y, z: l1.z, rot: 0.6, sx: 1.25, sy: 1.25, sz: 1.25 }]);
    put('modified_thermos', [{ x: th.x, y: th.y, z: th.z, rot: 2.1, sx: 1, sy: 1, sz: 1 }]);
    const pot = loc(st, -0.04, 0.115, 0);
    put('pot_enamel_01', [{ x: pot.x, y: pot.y, z: pot.z, rot: 1.2, sx: 1.1, sy: 1.1, sz: 1.1 }]);
    // bình gas cạnh lều bạt, can xăng sau xe
    const g1 = loc(TENTS[0], 1.0, 0, -TENTS[0].W / 2 - 0.45);
    put('small_lpg_tank', [{ x: g1.x, y: gY(g1.x, g1.z), z: g1.z, rot: 0.3, sx: 0.8, sy: 0.8, sz: 0.8 }]);
    const jc = loc(tr, -2.0, 0.73, 0.4);
    put('metal_jerrycan', [{ x: jc.x, y: tr.y + 0.73, z: jc.z, rot: TRUCK.yaw + 1.57, sx: 1, sy: 1, sz: 1 }]);
    // củi: đống cành khô + gốc chặt củi có rìu bổ
    const wp = { a: FIRE.a - 1.6, b: FIRE.b + 2.9 };
    put('dry_branches_medium_01', [{ x: wp.a, y: gY(wp.a, wp.b), z: wp.b, rot: 1.0, sx: 1, sy: 1, sz: 1 }]);
    const sp = { a: FIRE.a - 2.6, b: FIRE.b + 2.2 };
    const stump = put('tree_stump_01', [{ x: sp.a, y: gY(sp.a, sp.b) - 0.05, z: sp.b, rot: 0.2, sx: 0.55, sy: 0.4, sz: 0.55 }]);
    const stTop = stump ? md.tree_stump_01.size.y * 0.4 - 0.08 : 0.3;
    put('hatchet', [{ x: sp.a + 0.05, y: gY(sp.a, sp.b) + stTop, z: sp.b, rot: 0.8, tx: 0.35, tz: 0, sx: 1.6, sy: 1.6, sz: 1.6 }]);
    {
      const [x, z] = cW(sp.a, sp.b);
      circles.push({ x, z, r: 0.35, y: gY(sp.a, sp.b) });
    }
    // trong lều bạt: thùng gỗ làm bàn đầu giường + đèn bão nhỏ
    const cab = TENTS[0];
    const cr = loc(cab, -1.65, 0.03, -1.15);
    put('wooden_crate_01', [{ x: cr.x, y: cr.y, z: cr.z, rot: cab.yaw, sx: 0.55, sy: 0.55, sz: 0.55 }]);
    const ch = md.wooden_crate_01 ? md.wooden_crate_01.size.y * 0.55 : 0.4;
    put('Lantern_01', [{ x: cr.x, y: cr.y + ch, z: cr.z, rot: 0.2, sx: 1, sy: 1, sz: 1 }]);
    // ghế gỗ xếp trên bến câu
    const sb = V(pa1 - 0.9, PIER.y, PIER.b - 0.1);
    put('folding_wooden_stool', [{ x: sb.x, y: sb.y, z: sb.z, rot: 0.3, sx: 0.9, sy: 0.9, sz: 0.9 }]);
    // kính đèn bão (cả 2 đèn dùng chung vật liệu model): phát sáng ban đêm (bloom), không thêm đèn điểm
    if (md.Lantern_01) for (const p of md.Lantern_01.parts) if (/glass/i.test(p.mat.name)) glassMats.push(p.mat);
    camp.setNight(night);
  });
  const glassMats = [];

  // đèn xe: tắt (xe đỗ)
  let night = 0;
  const camW = new THREE.Vector3();
  const fireW = new THREE.Vector3();
  let fx = null;
  const camp = {
    group: root,
    colliders: { segs, circles },
    zones,
    setNight(k) {
      night = k;
      ledMat.emissiveIntensity = 0.15 + 5.5 * k;
      for (const m of glassMats) {
        if (m.emissive) m.emissive.setRGB(1, 0.62, 0.3);
        m.emissiveIntensity = 0.05 + 4 * k;
      }
    },
    /** t: giây; cam: máy quay; h: chiều cao khung vẽ (px) cho cỡ hạt */
    update(t, cam, h = 900) {
      camW.copy(cam.position);
      {
        const [x, z] = cW(FIRE.a, FIRE.b);
        fireW.set(x, fy + 0.1, z);
      }
      const d = Math.hypot(camW.x - fireW.x, camW.z - fireW.z);
      root.visible = d < 900;
      world.visible = d < 700;
      near.visible = d < 260;
      if (!root.visible) {
        glow.visible = false;
        return;
      }
      if (!fx && d < 300) fx = fireFx(scene, fireW, cam);
      if (fx) fx.group.visible = d < 300;
      // bập bùng: tổng vài sóng + nhiễu
      const fl = 0.75 + 0.12 * Math.sin(t * 7.3) + 0.08 * Math.sin(t * 13.1 + 1.3) + 0.06 * Math.sin(t * 23.7 + 0.4) + 0.05 * Math.sin(t * 3.1);
      fireLight.visible = night > (fireLight.visible ? 0.02 : 0.05) && d < (fireLight.visible ? 170 : 150);
      fireLight.intensity = 60 * night * fl;
      fireLight.position.set(fireW.x + 0.06 * Math.sin(t * 5.1), fy + 0.85 + 0.08 * Math.sin(t * 6.7), fireW.z + 0.06 * Math.cos(t * 4.3));
      logMat.emissiveIntensity = (0.25 + 0.75 * night) * (0.6 + 1.6 * fl);
      coalMat.emissiveIntensity = (0.3 + 0.7 * night) * (1 + 2 * fl);
      if (fx && fx.group.visible) fx.update(t, night, camW, h);
      // vệt sáng trên mặt hồ: đặt từ bờ gần lửa kéo ra theo hướng từ máy quay tới lửa (phản chiếu)
      glow.visible = night > 0.05 && d < 220;
      if (glow.visible) {
        const dx = fireW.x - camW.x,
          dz = fireW.z - camW.z,
          l = Math.hypot(dx, dz) || 1;
        const [sx, sz] = cW(a0 + 2, PIER.b - 2.4);
        glow.position.set(sx + (dx / l) * 7, glow.position.y, sz + (dz / l) * 7);
        glow.rotation.y = Math.atan2(dx, dz);
        glowMat.uniforms.k.value = night * fl;
        glowMat.uniforms.t.value = t;
      }
    },
    /** âm thanh lửa trại: vị trí đống lửa */
    audio: fireW,
  };
  return camp;
}
