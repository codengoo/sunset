/* Mô hình thuyền du lịch dựng bằng code (toạ độ thuyền: +x mũi, +y lên, +z mạn phải; mặt nước y = 0).
 *  - Du thuyền hai tầng boong (26 m): thân composite cong (sơn gelcoat trắng, vạch đáy xanh), boong gỗ teak,
 *    phòng khách kính lớn, buồng lái trong phòng khách, cầu thang lên boong trên, mái che vải, cột radar,
 *    lan can inox, ghế da, phao cứu sinh, đèn hành trình đỏ/xanh/trắng, cột cờ.
 *  - Tàu gỗ du lịch vịnh (24 m): thân gỗ nâu mũi lái cong vút, cabin gỗ cửa kính, boong trên lan can gỗ,
 *    hai cột buồm, buồm cánh dơi có nẹp tre, bánh lái gỗ, đèn lồng.
 * Mỗi bộ phận một vật liệu PBR CC0 riêng (xem CREDITS.md). Trả về nhóm chi tiết, bản đơn giản (xa), dữ liệu đi bộ. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { boxUV, pbr } from './props.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/* ---------------- vật liệu ---------------- */
const MATS = {};
function std(id, size, rep, o = {}) {
  const t = pbr(id, size, rep);
  return new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.arm, aoMap: t.arm, roughness: 1, metalness: 0, ...o });
}
/** bề mặt mờ (gỗ boong phơi nắng, vải): bỏ kênh nhám của texture (bản gốc ~0.45, nhìn xiên phản chiếu như mặt nước) */
function matte(m, r) {
  m.roughnessMap = null;
  m.roughness = r;
  return m;
}
/** vạch màu theo độ cao (toạ độ thuyền): dưới y0 màu đáy, dải y0..y1 màu vạch */
function bandHull(m, key, y0, y1, bottom, stripe) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.bBot = { value: new THREE.Color(bottom) };
    sh.uniforms.bStr = { value: new THREE.Color(stripe) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBY=position.y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBY;uniform vec3 bBot,bStr;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{float lum=dot(diffuseColor.rgb,vec3(.333));
 if(vBY<${y0.toFixed(3)})diffuseColor.rgb=bBot*(.55+.6*lum);
 else if(vBY<${y1.toFixed(3)})diffuseColor.rgb=bStr*(.6+.5*lum);}`,
      );
  };
  m.customProgramCacheKey = () => 'bhull' + key;
  return m;
}
function glass(size, tint, op) {
  const t = pbr('surface_imperfections003', size, 0.6);
  const m = new THREE.MeshStandardMaterial({
    color: tint,
    roughness: 0.06,
    metalness: 0.1,
    roughnessMap: t.map,
    transparent: true,
    opacity: op,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    envMapIntensity: 1.6,
    emissive: new THREE.Color(1, 0.72, 0.42),
    emissiveIntensity: 0,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      'float roughnessFactor=roughness;\n#ifdef USE_ROUGHNESSMAP\nfloat dirt=texture2D(roughnessMap,vRoughnessMapUv).g;roughnessFactor=mix(.04,.4,dirt*dirt);\n#endif',
    );
  };
  m.customProgramCacheKey = () => 'boatglass';
  return m;
}
/** Bộ vật liệu dùng chung cho mọi thuyền (theo cỡ texture) */
export function boatMats(size = 1024) {
  if (MATS[size]) return MATS[size];
  const M = {
    // thân du thuyền: gelcoat trắng (Plastic 013B), đáy sơn chống hà xanh thẫm + vạch
    hullA: bandHull(std('plastic013b', size, 0.35, { color: 0xf4f4f0, roughness: 0.55, envMapIntensity: 0.9, side: THREE.DoubleSide }), 'A', 0.18, 0.34, 0x0e1f3d, 0x173a74),
    hullB: bandHull(std('plastic013b', size, 0.35, { color: 0xf4f4f0, roughness: 0.55, envMapIntensity: 0.9, side: THREE.DoubleSide }), 'B', 0.18, 0.34, 0x0d2f33, 0x0f6f73),
    // thượng tầng: composite trắng nhẵn (Plastic 010)
    upper: std('plastic010', size, 0.5, { color: 0xf2f2ee, roughness: 0.6, envMapIntensity: 0.8 }),
    // boong gỗ teak (Wood Floor Deck)
    teak: matte(std('wood_floor_deck', size, 0.42, { color: 0xffffff }), 0.82),
    // kính phòng khách: kính màu khói
    glassD: glass(size, 0x2a3640, 0.62),
    glassW: glass(size, 0x9fb4b8, 0.34),
    // inox lan can, cột (Metal 027)
    steel: std('metal027', size, 1, { color: 0xe6e8ea, metalness: 1, roughness: 0.32, envMapIntensity: 1.3 }),
    // da bọc ghế (Brown Leather), đệm vải trắng / vải mái che (Fabric 032)
    leather: std('brown_leather', size, 1.2, { color: 0xf0e6d8 }),
    cushion: matte(std('fabric032', size, 1.2, { color: 0xeeeae2 }), 0.92),
    canvas: matte(std('fabric032', size, 0.8, { color: 0x24324a, side: THREE.DoubleSide }), 0.92),
    // phao cứu sinh (Plastic 014A cam đỏ)
    buoy: std('plastic014a', size, 2, { color: 0xffffff, roughness: 0.7 }),
    rope: std('rope001', size, 2, { color: 0xf1efe8 }),
    // tàu gỗ: ván thân nâu (Planks Brown 10), boong (Wood Floor Worn), vách cabin (Weathered Plank Siding),
    // khung + lan can gỗ (Old Wood Floor), cột buồm (Bark Brown 02 đã bóc vỏ: dùng Raw Plank Wall), buồm vải nâu cam
    hullW: bandHull(std('planks_brown_10', size, 0.45, { color: 0xb08868, side: THREE.DoubleSide }), 'W', 0.15, 0.22, 0x1a1410, 0x3a2416),
    deckW: std('wood_floor_worn', size, 0.5, { color: 0xd8c4a8 }),
    wallW: std('weathered_plank_siding', size, 0.5, { color: 0xc89a70 }),
    trimW: std('old_wood_floor', size, 0.7, { color: 0x9a6a46 }),
    mastW: std('raw_plank_wall', size, 0.6, { color: 0xa47a54 }),
    sail: matte(std('fabric032', size, 0.5, { color: 0xc8642c, side: THREE.DoubleSide }), 0.95),
    batten: std('bark_brown_02', size, 1, { color: 0x6a4a30 }),
    // chi tiết tối (đế đèn, đệm cao su, bảng điều khiển)
    dark: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, metalness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ color: 0x400606, emissive: 0xff1810, emissiveIntensity: 0.6, roughness: 0.3 }),
    green: new THREE.MeshStandardMaterial({ color: 0x053a10, emissive: 0x10ff40, emissiveIntensity: 0.6, roughness: 0.3 }),
    white: new THREE.MeshStandardMaterial({ color: 0x777777, emissive: 0xfff4e0, emissiveIntensity: 0.4, roughness: 0.3 }),
    lantern: new THREE.MeshStandardMaterial({ color: 0x6a1408, emissive: 0xff5a1c, emissiveIntensity: 0.2, roughness: 0.8, side: THREE.DoubleSide }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xbbbbbb, emissive: 0xffe2b8, emissiveIntensity: 0, roughness: 0.3 }),
  };
  M.buoy.color.setRGB(1, 1, 1);
  return (MATS[size] = M);
}

/* ---------------- dựng hình ---------------- */
function clean(g) {
  if (g.index) g = g.toNonIndexed();
  for (const n of Object.keys(g.attributes)) if (n != 'position' && n != 'normal' && n != 'uv') g.deleteAttribute(n);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}
/** Gom hình theo vật liệu rồi gộp: mỗi vật liệu 1 lượt vẽ */
function kit() {
  const B = {};
  const put = (k, g) => {
    (B[k] || (B[k] = [])).push(clean(g));
    return g;
  };
  const _q = new THREE.Quaternion(),
    _up = V(0, 1, 0);
  return {
    B,
    put,
    /** hộp tâm (x,y,z), quay quanh y rồi nghiêng quanh z; UV chiếu theo mét */
    box(k, w, h, d, x, y, z, ry = 0, uvs = 1, rz = 0, rx = 0) {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx) g.rotateX(rx);
      if (rz) g.rotateZ(rz);
      if (ry) g.rotateY(ry);
      g.translate(x, y, z);
      return put(k, boxUV(g, uvs));
    },
    /** ống từ a tới b bán kính r */
    tube(k, a, b, r, seg = 8, caps = false) {
      const d = new THREE.Vector3().subVectors(b, a),
        L = d.length();
      if (L < 1e-4) return;
      const g = new THREE.CylinderGeometry(r, r, L, seg, 1, !caps);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * Math.PI * r * 2, uv.getY(i) * L);
      _q.setFromUnitVectors(_up, d.normalize());
      g.applyQuaternion(_q);
      g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      return put(k, g);
    },
    /** ống đi qua nhiều điểm */
    path(k, pts, r, seg = 8) {
      for (let i = 1; i < pts.length; i++) this.tube(k, pts[i - 1], pts[i], r, seg);
      // khớp nối tròn
      for (let i = 1; i < pts.length - 1; i++) {
        const s = new THREE.SphereGeometry(r * 1.02, seg, 4);
        s.translate(pts[i].x, pts[i].y, pts[i].z);
        put(k, s);
      }
    },
    geo(k, g, uvs) {
      return put(k, uvs ? boxUV(g, uvs) : g);
    },
    build(M, { shadow = true } = {}) {
      const grp = new THREE.Group();
      for (const k in B) {
        const g = mergeGeometries(B[k], false);
        const m = new THREE.Mesh(g, M[k]);
        m.castShadow = shadow && !M[k].transparent;
        m.receiveShadow = !M[k].transparent;
        if (M[k].transparent) m.renderOrder = 2;
        m.name = 'boat_' + k;
        grp.add(m);
      }
      return grp;
    },
  };
}

/* ---------------- thân tàu ---------------- */
/** Hình thân: nửa rộng theo x, đáy (sống tàu) và mạn trên (be) theo x, mặt cắt siêu elip số mũ e */
function hullShape(P) {
  const xs = -P.L / 2,
    xb = P.L / 2;
  const half = (x) => {
    let b = P.B;
    if (x > P.xm) {
      const u = Math.min(1, (x - P.xm) / (xb - P.xm));
      b *= Math.pow(Math.max(0, 1 - Math.pow(u, P.bowP)), 0.5);
    }
    if (x < xs + P.aftL) b *= 1 - (1 - P.sternK) * ss(xs + P.aftL, xs, x);
    return b;
  };
  const gun = P.gun;
  const keel = (x) => {
    let y = -P.T;
    const kb = ss(P.xk, xb, x);
    y += (gun(xb) - 0.12 + P.T) * Math.pow(kb, 1.7);
    y += (P.sternKeel + P.T) * ss(xs + P.aftL * 1.6, xs, x);
    return y;
  };
  const e = P.e;
  /** điểm mặt cắt tại x, góc phi 0 (sống) .. pi/2 (be); trả [z, y] */
  const sec = (x, phi) => {
    const b = half(x),
      yk = keel(x),
      yg = gun(x),
      s = Math.sin(phi),
      c = Math.cos(phi);
    return [b * Math.pow(s, 2 / e), yk + (yg - yk) * (1 - Math.pow(c, 2 / e))];
  };
  /** nửa rộng thân tại độ cao y */
  const halfAt = (x, y) => {
    const yk = keel(x),
      yg = gun(x);
    if (y <= yk) return 0;
    const t = Math.min(1, (y - yk) / (yg - yk)),
      c = Math.pow(1 - t, e / 2),
      s = Math.sqrt(Math.max(0, 1 - c * c));
    return half(x) * Math.pow(s, 2 / e);
  };
  return { xs, xb, half, gun, keel, sec, halfAt, P };
}
/** Lưới thân tàu (cả hai mạn + vách đuôi) */
function hullGeo(H, NX = 56, NP = 16) {
  const { xs, xb } = H,
    pos = [],
    uv = [],
    idx = [];
  const NC = 2 * NP - 1;
  for (let i = 0; i <= NX; i++) {
    // dày ở mũi
    const u = i / NX,
      x = xs + (xb - xs) * (1 - Math.pow(1 - u, 1.35));
    const col = [];
    for (let j = 0; j < NP; j++) col.push(H.sec(x, (j / (NP - 1)) * (Math.PI / 2)));
    // từ be trái -> sống -> be phải
    const row = [];
    for (let j = NP - 1; j > 0; j--) row.push([-col[j][0], col[j][1]]);
    for (let j = 0; j < NP; j++) row.push([col[j][0], col[j][1]]);
    // UV: u theo x (m), v theo chiều dài cung từ sống
    const arc = [0];
    for (let j = 1; j < NC; j++) arc.push(arc[j - 1] + Math.hypot(row[j][0] - row[j - 1][0], row[j][1] - row[j - 1][1]));
    const mid = arc[NP - 1];
    for (let j = 0; j < NC; j++) {
      pos.push(x, row[j][1], row[j][0]);
      uv.push(x, arc[j] - mid);
    }
  }
  for (let i = 0; i < NX; i++)
    for (let j = 0; j < NC - 1; j++) {
      const a = i * NC + j,
        b = (i + 1) * NC + j,
        c = i * NC + j + 1,
        d = (i + 1) * NC + j + 1;
      idx.push(a, b, c, b, d, c);
    }
  // vách đuôi (transom): quạt từ tâm
  const c0 = pos.length / 3;
  const ym = (H.keel(xs) + H.gun(xs)) / 2;
  pos.push(xs, ym, 0);
  uv.push(0, ym);
  for (let j = 0; j < NC; j++) {
    pos.push(pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]);
    uv.push(pos[j * 3 + 2], pos[j * 3 + 1]);
  }
  for (let j = 0; j < NC - 1; j++) idx.push(c0, c0 + 1 + j + 1, c0 + 1 + j);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Mặt boong ở độ cao y, trong lòng thân (nửa rộng tại y trừ lề); ở mũi sống thuyền vồng lên cao hơn y thì sàn nâng theo sống (không hở lòng mũi) */
function deckGeo(H, y, inset, x0 = H.xs, x1 = H.xb, N = 48) {
  const pos = [],
    uv = [],
    idx = [];
  let n = 0;
  for (let i = 0; i <= N; i++) {
    const x = x0 + ((x1 - x0) * i) / N,
      yy = Math.max(y, H.keel(x) + 0.05),
      b = Math.max(0, H.halfAt(x, yy) - inset);
    pos.push(x, yy, -b, x, yy, b);
    uv.push(x, -b, x, b);
    if (i) idx.push(n - 2, n - 1, n, n - 1, n + 1, n);
    n += 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Gờ mép mạn (nắp be): dải nằm ngang dọc mép trên thân */
function capGeo(H, w, th, N = 60) {
  const pos = [],
    uv = [],
    idx = [];
  let n = 0;
  for (const sd of [-1, 1]) {
    const base = n;
    for (let i = 0; i <= N; i++) {
      const x = H.xs + ((H.xb - H.xs) * i) / N,
        y = H.gun(x),
        b = H.half(x);
      const bi = Math.max(0, b - w);
      pos.push(x, y + th, sd * (b + 0.02), x, y + th, sd * bi, x, y - 0.06, sd * (b + 0.035));
      uv.push(x, 0, x, w, x, -0.1);
      n += 3;
    }
    for (let i = 0; i < N; i++) {
      const a = base + i * 3,
        b = a + 3;
      // mặt trên + mép ngoài (thứ tự đỉnh theo mạn)
      if (sd > 0) idx.push(a, a + 1, b, a + 1, b + 1, b, a + 2, a, b + 2, a, b, b + 2);
      else idx.push(a, b, a + 1, a + 1, b, b + 1, a + 2, b + 2, a, a, b + 2, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ---------------- chi tiết dùng chung ---------------- */
/** Phao cứu sinh: vòng nhựa cam + 4 dải dây trắng quấn; mặt vòng nằm trong mặt phẳng vuông góc với n */
function lifebuoy(K, x, y, z, ry) {
  const g = new THREE.TorusGeometry(0.3, 0.075, 10, 28);
  g.rotateY(ry);
  g.translate(x, y, z);
  K.put('buoy', g);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4,
      w = new THREE.TorusGeometry(0.078, 0.012, 6, 12);
    w.rotateY(Math.PI / 2);
    w.scale(1, 1, 1);
    w.translate(0.3, 0, 0);
    w.rotateZ(a);
    w.rotateY(ry);
    w.translate(x, y, z);
    K.put('rope', w);
  }
}
/** Lan can inox: trụ mỗi ~step m dọc đường đa giác pts (Vector3 ở chân), 2 thanh ngang */
function steelRail(K, pts, h, step = 1.4, r = 0.022) {
  const top = pts.map((p) => V(p.x, p.y + h, p.z)),
    mid = pts.map((p) => V(p.x, p.y + h * 0.5, p.z));
  K.path('steel', top, r, 8);
  K.path('steel', mid, r * 0.8, 6);
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) acc += pts[i].distanceTo(pts[i - 1]);
    if (i == 0 || i == pts.length - 1 || acc >= step) {
      acc = 0;
      K.tube('steel', pts[i], top[i], r * 0.9, 6);
    }
  }
}
/** Lan can gỗ: trụ vuông + tay vịn + song chắn */
function woodRail(K, pts, h, step = 1.2) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1],
      b = pts[i],
      d = a.distanceTo(b),
      ry = Math.atan2(-(b.z - a.z), b.x - a.x),
      mx = (a.x + b.x) / 2,
      mz = (a.z + b.z) / 2,
      my = (a.y + b.y) / 2;
    K.box('trimW', d + 0.08, 0.07, 0.11, mx, my + h, mz, ry, 0.6);
    K.box('trimW', d, 0.05, 0.05, mx, my + h * 0.45, mz, ry, 0.6);
    const n = Math.max(1, Math.round(d / 0.16));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      K.box('trimW', 0.035, h * 0.55, 0.035, a.x + (b.x - a.x) * t, my + h * 0.72 - 0.0, a.z + (b.z - a.z) * t, ry, 0.6);
    }
  }
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i) acc += pts[i].distanceTo(pts[i - 1]);
    if (i == 0 || i == pts.length - 1 || acc >= step) {
      acc = 0;
      K.box('trimW', 0.09, h + 0.04, 0.09, pts[i].x, pts[i].y + h / 2, pts[i].z, 0, 0.6);
    }
  }
}
/** Ghế băng bọc da dọc trục x (hoặc z nếu rot): mặt ngồi + tựa lưng phía 'back' (±1 theo trục vuông góc) */
function bench(K, x0, x1, z, y, depth, back, mat = 'leather', alongZ = false) {
  const L = x1 - x0,
    c = (x0 + x1) / 2;
  if (!alongZ) {
    K.box('upper', L, 0.36, depth, c, y + 0.18, z, 0, 0.6);
    K.box(mat, L, 0.12, depth - 0.04, c, y + 0.42, z, 0, 0.5);
    if (back) K.box(mat, L, 0.5, 0.14, c, y + 0.72, z + back * (depth / 2 - 0.07), 0, 0.5, 0, back * 0.12);
  } else {
    K.box('upper', depth, 0.36, L, z, y + 0.18, c, 0, 0.6);
    K.box(mat, depth - 0.04, 0.12, L, z, y + 0.42, c, 0, 0.5);
    if (back) K.box(mat, 0.14, 0.5, L, z + back * (depth / 2 - 0.07), y + 0.72, c, 0, 0.5, -back * 0.12);
  }
}
/** Lá cờ đỏ sao vàng (vẽ canvas) */
let FLAG_TEX = null;
function flagTex() {
  if (FLAG_TEX) return FLAG_TEX;
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#d8241c';
  g.fillRect(0, 0, 96, 64);
  g.fillStyle = '#ffd629';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5,
      r = i % 2 ? 8.5 : 21;
    g.lineTo(48 + Math.cos(a) * r, 33 + Math.sin(a) * r);
  }
  g.fill();
  FLAG_TEX = new THREE.CanvasTexture(c);
  FLAG_TEX.colorSpace = THREE.SRGBColorSpace;
  return FLAG_TEX;
}
/** Bảng tên thuyền ở vách đuôi */
function nameTex(name, fg, bg) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 96);
  g.fillStyle = fg;
  g.font = '600 50px "Be Vietnam Pro", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 256, 50);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function flagMesh(x, y, z) {
  const g = new THREE.PlaneGeometry(0.9, 0.6, 8, 1);
  g.translate(-0.45, 0, 0);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: flagTex(), side: THREE.DoubleSide, roughness: 0.9 }));
  m.position.set(x, y, z);
  m.name = 'flag';
  return m;
}

/* ---------------- dữ liệu đi bộ ---------------- */
/* floors: { x0,x1,z0,z1, y | yf(x,z), inside?(x,z) }; segs: { ax,az,bx,bz,r, bot, top } chặn khi bot < chân < top;
 * gates: { side, x0, x1, seg } (lối lên cầu ván, đóng khi không áp bến); helm: chỗ đứng cầm lái + mắt nhìn */
function railSegs(H, yDeck, inset, gates, x0, x1, N = 40) {
  const segs = [];
  for (const sd of [-1, 1]) {
    let prev = null;
    for (let i = 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N,
        b = Math.max(0.05, H.halfAt(x, yDeck) - inset),
        p = [x, sd * b];
      if (prev) {
        const g = gates.find((q) => q.side == sd && Math.max(prev[0], q.x0) < Math.min(p[0], q.x1));
        if (!g) segs.push({ ax: prev[0], az: prev[1], bx: p[0], bz: p[1], r: 0.05, bot: -9, top: yDeck + 1.6 });
        else {
          // cắt đoạn quanh cửa
          if (prev[0] < g.x0) segs.push({ ax: prev[0], az: prev[1], bx: g.x0, bz: p[1], r: 0.05, bot: -9, top: yDeck + 1.6 });
          if (p[0] > g.x1) segs.push({ ax: g.x1, az: prev[1], bx: p[0], bz: p[1], r: 0.05, bot: -9, top: yDeck + 1.6 });
        }
      }
      prev = p;
    }
  }
  // vách đuôi + mũi
  const bs = Math.max(0.05, H.halfAt(x0, yDeck) - inset);
  segs.push({ ax: x0, az: -bs, bx: x0, bz: bs, r: 0.05, bot: -9, top: yDeck + 1.6 });
  return segs;
}
const seg = (ax, az, bx, bz, bot, top, r = 0.06) => ({ ax, az, bx, bz, r, bot, top });
/** 4 cạnh hộp (vật cản: ghế, bàn, bảng lái) */
function boxSegs(out, x0, x1, z0, z1, bot, top) {
  out.push(seg(x0, z0, x1, z0, bot, top, 0.02), seg(x1, z0, x1, z1, bot, top, 0.02), seg(x1, z1, x0, z1, bot, top, 0.02), seg(x0, z1, x0, z0, bot, top, 0.02));
}

/* ================= DU THUYỀN HAI TẦNG ================= */
export function buildYacht({ size = 1024, variant = 'A', name = 'Hoàng Hôn' } = {}) {
  const M = boatMats(size);
  const hullKey = variant == 'B' ? 'hullB' : 'hullA';
  const accent = variant == 'B' ? '#0f6f73' : '#173a74';
  const P = {
    L: 26,
    B: 3.25,
    T: 1.15,
    xm: -1,
    bowP: 2.0,
    aftL: 4,
    sternK: 0.92,
    xk: 4,
    sternKeel: -0.42,
    e: 2.6,
    gun: (x) => 1.62 + 0.85 * Math.pow(ss(0, 13, x), 1.6) - 0.06 * ss(-8, -13, x),
  };
  const H = hullShape(P);
  const DY = 1.45, // boong chính
    UY = 3.85, // boong trên
    SX0 = -5.0, // vách sau phòng khách
    SX1 = 4.6, // vách trước (đỉnh) — chân vách trước ở 5.6
    SXF = 5.6,
    SZ = 2.15, // nửa rộng phòng khách
    RY = 3.7, // trần phòng khách
    UX0 = -6.8,
    UX1 = 5.0,
    UZ = 2.35,
    STZ0 = -2.25,
    STZ1 = -1.45, // cầu thang (mạn trái)
    STX0 = -9.2,
    STX1 = UX0;
  const K = kit();
  /* thân + boong + nắp be */
  K.put(hullKey, hullGeo(H));
  K.put('teak', deckGeo(H, DY, 0.06, H.xs + 0.05, H.xb - 0.4));
  K.put('teak', capGeo(H, 0.14, 0.04));
  // bệ bơi sau đuôi (gỗ teak trên khung trắng)
  K.box('upper', 1.0, 0.2, 5.4, H.xs - 0.45, 0.42, 0, 0, 0.6);
  K.box('teak', 1.0, 0.04, 5.4, H.xs - 0.45, 0.54, 0, 0, 0.6);
  // cửa sổ thân (khoang ngủ dưới boong): dải kính dài sát mạn
  for (const sd of [-1, 1])
    for (const [x0, x1] of [
      [-6.5, -3.2],
      [-1.8, 1.8],
      [3.2, 6.2],
    ]) {
      const xm = (x0 + x1) / 2,
        b = H.halfAt(xm, 0.95);
      K.box('glassD', x1 - x0, 0.26, 0.04, xm, 0.95, sd * (b + 0.012), sd * -Math.atan2(H.halfAt(x1, 0.95) - H.halfAt(x0, 0.95), x1 - x0), 1);
    }
  /* phòng khách */
  const wall = (x0, x1, z0, z1, y0, y1) => K.box('upper', Math.abs(x1 - x0) || 0.08, y1 - y0, Math.abs(z1 - z0) || 0.08, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 1);
  for (const sd of [-1, 1]) {
    const z = sd * SZ;
    // tường dưới cửa sổ, dải trên, cột kính
    wall(SX0, SXF - 0.2, z, z, DY, 2.4);
    wall(SX0, SX1 + 0.3, z, z, 3.35, RY);
    for (let x = SX0; x <= SX1 + 0.01; x += (SX1 - SX0) / 6) K.box('dark', 0.06, 0.95, 0.1, x, 2.875, z, 0, 1);
    K.box('glassD', SX1 + 0.3 - SX0, 0.95, 0.03, (SX0 + SX1 + 0.3) / 2, 2.875, z, 0, 1);
    // vách sau hai bên cửa: kính sát sàn
    const zc = sd * ((SZ + 0.65) / 2);
    K.box('glassD', 0.03, 1.75, SZ - 0.65, SX0, 2.475, zc, 0, 1);
    K.box('steel', 0.06, 1.95, 0.06, SX0, DY + 0.97, sd * 0.65, 0, 1);
    K.box('steel', 0.06, 1.95, 0.06, SX0, DY + 0.97, z, 0, 1);
    K.box('upper', 0.08, 0.15, SZ - 0.65, SX0, DY + 0.075, zc, 0, 1);
  }
  K.box('upper', 0.08, RY - 3.4, 2 * SZ, SX0, (3.4 + RY) / 2, 0, 0, 1);
  // cửa kính trượt (mở sang trái, nằm sau tấm kính trái)
  K.box('glassD', 0.03, 1.9, 1.2, SX0 - 0.06, DY + 0.98, -1.2, 0, 1);
  // vách trước nghiêng + kính chắn gió
  {
    const ang = Math.atan2(SXF - SX1, RY - DY); // nghiêng về sau
    const len = Math.hypot(SXF - SX1, RY - DY);
    const g = new THREE.BoxGeometry(0.08, len * 0.42, 2 * SZ);
    g.rotateZ(ang);
    g.translate(SXF - (SXF - SX1) * 0.21, DY + (RY - DY) * 0.21, 0);
    K.put('upper', boxUV(g, 1));
    const gg = new THREE.BoxGeometry(0.03, len * 0.5, 2 * SZ - 0.1);
    gg.rotateZ(ang);
    gg.translate(SXF - (SXF - SX1) * 0.67, DY + (RY - DY) * 0.67, 0);
    K.put('glassD', boxUV(gg, 1));
    for (const z of [-SZ + 0.05, -0.7, 0.7, SZ - 0.05]) {
      const m = new THREE.BoxGeometry(0.07, len * 0.5, 0.07);
      m.rotateZ(ang);
      m.translate(SXF - (SXF - SX1) * 0.67, DY + (RY - DY) * 0.67, z);
      K.put('dark', m);
    }
    // hai tam giác nối vách bên với vách nghiêng
    for (const sd of [-1, 1]) {
      const s = new THREE.Shape([new THREE.Vector2(SX1 + 0.3, 0), new THREE.Vector2(SXF, 0), new THREE.Vector2(SX1 + 0.3, RY - DY)]);
      const t = new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false });
      t.translate(0, DY, sd * SZ - 0.04);
      K.put('upper', boxUV(t, 1));
    }
  }
  // mái phòng khách = sàn boong trên (nhô ra sau trên 2 cột)
  K.box('upper', UX1 - UX0, 0.15, 2 * UZ, (UX0 + UX1) / 2, RY + 0.075, 0, 0, 1);
  K.box('teak', UX1 - UX0 - 0.1, 0.02, 2 * UZ - 0.1, (UX0 + UX1) / 2, UY - 0.01, 0, 0, 1);
  K.box('upper', 0.6, 0.15, 2 * UZ - 0.2, UX1 + 0.25, RY + 0.06, 0, 0, 1, -0.25);
  for (const sd of [-1, 1]) K.tube('steel', V(UX0 + 0.15, DY, sd * (UZ - 0.08)), V(UX0 + 0.15, RY, sd * (UZ - 0.08)), 0.05, 10);
  // trần trong (đèn âm trần)
  for (const x of [-3.5, -1, 1.5, 3.4]) for (const z of [-1, 1]) K.box('lamp', 0.22, 0.02, 0.22, x, RY - 0.005, z, 0, 1);
  // nội thất: sofa chữ L (mạn trái), bàn, bảng lái + vô lăng + ghế lái (mạn phải phía trước)
  bench(K, -4.6, 0.6, -SZ + 0.33, DY, 0.62, -1);
  bench(K, -4.6, -3.0, -1.55 + 0.33, DY, 0.62, 0, 'leather', true);
  K.box('teak', 2.2, 0.05, 0.85, -2.0, DY + 0.72, -1.1, 0, 0.6);
  K.tube('steel', V(-2.0, DY, -1.1), V(-2.0, DY + 0.7, -1.1), 0.05, 10);
  // sofa phải + kệ
  bench(K, -4.6, -1.4, SZ - 0.33, DY, 0.62, 1);
  // bảng lái
  K.box('upper', 1.0, 1.0, 1.6, 3.9, DY + 0.5, 1.15, 0, 0.6);
  K.box('dark', 0.7, 0.04, 1.5, 3.62, DY + 1.08, 1.15, 0, 0.6, 0.45);
  K.box('glassD', 0.02, 0.22, 0.34, 3.5, DY + 1.18, 0.75, 0, 1, 0.45);
  K.box('glassD', 0.02, 0.22, 0.34, 3.5, DY + 1.18, 1.55, 0, 1, 0.45);
  // vô lăng inox: vành + 3 nan
  const WH = V(3.28, DY + 1.12, 1.15);
  {
    const r = new THREE.TorusGeometry(0.24, 0.018, 8, 28);
    r.rotateY(Math.PI / 2);
    r.rotateZ(0.45);
    r.translate(WH.x, WH.y, WH.z);
    K.put('steel', r);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2,
        e = V(0, Math.cos(a) * 0.24, Math.sin(a) * 0.24).applyAxisAngle(V(0, 0, 1), 0.45).add(WH);
      K.tube('steel', WH, e, 0.012, 5);
    }
    K.tube('steel', WH, V(WH.x + 0.18, WH.y - 0.08, WH.z), 0.03, 8);
  }
  // ghế lái
  K.tube('steel', V(2.45, DY, 1.15), V(2.45, DY + 0.6, 1.15), 0.05, 10);
  K.box('leather', 0.55, 0.14, 0.55, 2.45, DY + 0.66, 1.15, 0, 0.5);
  K.box('leather', 0.12, 0.55, 0.55, 2.15, DY + 0.98, 1.15, 0, 0.5, -0.12);
  /* boong trước: đệm nằm tắm nắng, tời neo, lan can */
  K.box('upper', 2.6, 0.3, 2.6, 7.8, DY + 0.15, 0, 0, 0.6);
  K.box('cushion', 2.5, 0.16, 2.5, 7.8, DY + 0.38, 0, 0, 0.6);
  K.box('steel', 0.4, 0.25, 0.3, 11.2, H.gun(11.2) - 0.05, 0, 0, 1);
  K.tube('steel', V(12.4, H.gun(12.4) - 0.1, 0), V(13.15, H.gun(12.4) + 0.05, 0), 0.08, 8);
  /* buồng lái ngoài trời phía sau: ghế băng ngang đuôi, bàn */
  bench(K, -2.2, 2.2, -12.35, DY, 0.62, -1, 'leather', true);
  K.box('teak', 1.0, 0.05, 1.4, -10.9, DY + 0.72, 1.0, 0, 0.6);
  K.tube('steel', V(-10.9, DY, 1.0), V(-10.9, DY + 0.7, 1.0), 0.05, 10);
  /* cầu thang lên boong trên (mạn trái, lên về phía mũi) */
  {
    const n = 12,
      run = (STX1 - STX0) / n,
      rise = (UY - DY) / n;
    for (let k = 1; k <= n; k++) {
      const x = STX0 + run * (k - 0.5);
      K.box('teak', run + 0.04, 0.04, STZ1 - STZ0 - 0.06, x, DY + rise * k - 0.02, (STZ0 + STZ1) / 2, 0, 0.6);
    }
    for (const z of [STZ0, STZ1]) {
      // dầm thang + tay vịn
      const g = new THREE.BoxGeometry(Math.hypot(STX1 - STX0, UY - DY) + 0.1, 0.22, 0.04);
      g.rotateZ(Math.atan2(UY - DY, STX1 - STX0));
      g.translate((STX0 + STX1) / 2, (DY + UY) / 2 - 0.08, z);
      K.put('upper', boxUV(g, 1));
      K.path('steel', [V(STX0, DY + 0.95, z), V(STX1, UY + 0.95, z), V(STX1 + 0.4, UY + 0.95, z)], 0.02);
      K.tube('steel', V(STX0, DY, z), V(STX0, DY + 0.95, z), 0.022);
    }
  }
  /* boong trên: lan can, ghế, ghế tắm nắng, mái che vải, cột radar */
  steelRail(K, [V(UX0, UY, STZ1), V(UX0, UY, UZ - 0.05), V(UX1 - 0.1, UY, UZ - 0.05), V(UX1 - 0.1, UY, -UZ + 0.05), V(UX0, UY, -UZ + 0.05)], 0.95, 1.3);
  bench(K, -4.3, -1.2, UZ - 0.4, UY, 0.62, 1);
  K.box('teak', 2.2, 0.05, 0.7, -2.75, UY + 0.7, 1.35, 0, 0.6);
  K.tube('steel', V(-2.75, UY, 1.35), V(-2.75, UY + 0.68, 1.35), 0.05, 10);
  for (const z of [-1.0, 0.0]) {
    K.box('upper', 1.9, 0.25, 0.75, 3.3, UY + 0.125, z - 0.1, 0, 0.6);
    K.box('cushion', 1.9, 0.12, 0.72, 3.3, UY + 0.31, z - 0.1, 0, 0.6);
    K.box('cushion', 0.6, 0.12, 0.72, 2.25, UY + 0.45, z - 0.1, 0, 0.6, -0.5);
  }
  // mái che vải trên 4 cột inox (khung cong nhẹ)
  {
    const cx0 = -6.2,
      cx1 = 0.7,
      ch = UY + 2.15;
    for (const x of [cx0, cx1]) for (const sd of [-1, 1]) K.tube('steel', V(x, UY, sd * (UZ - 0.1)), V(x, ch, sd * (UZ - 0.1)), 0.035, 8);
    const g = new THREE.PlaneGeometry(cx1 - cx0 + 0.5, 2 * UZ + 0.2, 10, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i);
      p.setXYZ(i, x + (cx0 + cx1) / 2, ch + 0.08 + 0.12 * (1 - (y / (UZ + 0.1)) ** 2) - 0.03 * Math.cos(x * 2.2), y);
    }
    g.rotateX(0);
    // PlaneGeometry nằm trong XY: đã đổi y -> z ở trên, giờ lật pháp tuyến lên
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i),
        z = pos.getZ(i);
      pos.setXYZ(i, pos.getX(i), y, z);
    }
    g.computeVertexNormals();
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (cx1 - cx0), uv.getY(i) * 2 * UZ);
    K.put('canvas', g);
    K.path('steel', [V(cx0, ch, -UZ + 0.1), V(cx0, ch + 0.15, 0), V(cx0, ch, UZ - 0.1)], 0.03);
    K.path('steel', [V(cx1, ch, -UZ + 0.1), V(cx1, ch + 0.15, 0), V(cx1, ch, UZ - 0.1)], 0.03);
  }
  // cột radar (vòm inox) + đèn cột + vòm radar + ăng ten
  const ARCH = 1.6,
    AH = UY + 2.55;
  for (const sd of [-1, 1]) K.path('steel', [V(ARCH, UY, sd * 1.9), V(ARCH - 0.25, UY + 1.6, sd * 1.6), V(ARCH - 0.4, AH, sd * 1.1)], 0.07, 10);
  K.box('upper', 0.5, 0.18, 2.4, ARCH - 0.4, AH + 0.05, 0, 0, 1);
  K.tube('dark', V(ARCH - 0.4, AH + 0.14, 0.5), V(ARCH - 0.4, AH + 0.45, 0.5), 0.3, 18, true);
  K.tube('steel', V(ARCH - 0.4, AH + 0.14, -0.7), V(ARCH - 0.4, AH + 1.4, -0.7), 0.02);
  K.tube('steel', V(ARCH - 0.4, AH + 0.14, -0.3), V(ARCH - 0.4, AH + 0.9, -0.3), 0.025);
  /* lan can boong chính quanh mạn (cửa lên xuống ở hai mạn) */
  const gates = [-1, 1].map((sd) => ({ side: sd, x0: -9.4, x1: -8.4 }));
  for (const sd of [-1, 1]) {
    const seq = [];
    let cur = [];
    for (let i = 0; i <= 50; i++) {
      const x = H.xs + 0.25 + ((H.xb - 0.55 - H.xs - 0.25) * i) / 50;
      if (x > gates[0].x0 && x < gates[0].x1) {
        if (cur.length) seq.push(cur);
        cur = [];
        continue;
      }
      cur.push(V(x, H.gun(x), sd * (H.half(x) - 0.07)));
    }
    if (cur.length) seq.push(cur);
    for (const s of seq) if (s.length > 1) steelRail(K, s, x0h(s), 1.5);
  }
  function x0h(s) {
    // lan can thấp dần ở mũi (be mũi cao)
    return Math.max(0.45, 0.95 - (s[s.length - 1].y - 1.62) * 0.6);
  }
  steelRail(K, [V(H.xs + 0.25, H.gun(H.xs) , -H.half(H.xs + 0.25) + 0.08), V(H.xs + 0.25, H.gun(H.xs), -0.6)], 0.9, 2);
  steelRail(K, [V(H.xs + 0.25, H.gun(H.xs), 0.6), V(H.xs + 0.25, H.gun(H.xs), H.half(H.xs + 0.25) - 0.08)], 0.9, 2);
  // phao cứu sinh: 2 trên lan can đuôi, 1 vách sau phòng khách
  lifebuoy(K, H.xs + 0.2, DY + 0.85, -1.6, Math.PI / 2);
  lifebuoy(K, H.xs + 0.2, DY + 0.85, 1.6, Math.PI / 2);
  lifebuoy(K, SX0 - 0.09, 3.0, 1.75, Math.PI / 2);
  /* đèn hành trình: đỏ mạn trái, xanh mạn phải (hai bên vách trước), trắng đuôi + trắng đỉnh cột */
  for (const sd of [-1, 1]) {
    K.box('dark', 0.35, 0.16, 0.08, SX1 + 0.55, 3.3, sd * (SZ + 0.05), 0, 1);
    K.box(sd < 0 ? 'red' : 'green', 0.22, 0.1, 0.03, SX1 + 0.6, 3.3, sd * (SZ + 0.1), 0, 1);
  }
  K.box('white', 0.1, 0.12, 0.1, ARCH - 0.4, AH + 1.48, -0.7, 0, 1);
  K.box('white', 0.06, 0.1, 0.14, H.xs - 0.02, H.gun(H.xs) - 0.1, 0, 0, 1);
  // đèn pha mũi (vỏ inox + kính)
  K.tube('steel', V(SX1 + 0.1, RY + 0.25, 0), V(SX1 + 0.4, RY + 0.25, 0), 0.11, 14, true);
  K.box('lamp', 0.02, 0.18, 0.18, SX1 + 0.41, RY + 0.25, 0, 0, 1);
  // cột cờ đuôi
  K.tube('steel', V(H.xs - 0.05, H.gun(H.xs), 0.9), V(H.xs - 0.35, H.gun(H.xs) + 2.1, 0.9), 0.025);
  const group = K.build(M);
  const flag = flagMesh(H.xs - 0.36, H.gun(H.xs) + 1.82, 0.9);
  group.add(flag);
  // bảng tên ở vách đuôi
  {
    const t = nameTex(name, accent, '#f4f4f0');
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.48), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.y = -Math.PI / 2;
    m.position.set(H.xs - 0.012, 1.05, 0);
    group.add(m);
  }

  /* dữ liệu đi bộ */
  const insideDeck = (x, z) => x > H.xs + 0.1 && x < H.xb - 0.5 && Math.abs(z) < H.halfAt(x, DY) - 0.05;
  const floors = [
    { x0: H.xs, x1: H.xb, z0: -4, z1: 4, y: DY, inside: insideDeck, surf: 'wood' },
    { x0: STX0, x1: STX1, z0: STZ0, z1: STZ1, yf: (x) => DY + ((UY - DY) / 12) * Math.max(0, Math.min(12, Math.ceil((x - STX0) / ((STX1 - STX0) / 12)))), surf: 'wood' },
    { x0: UX0, x1: UX1, z0: -UZ, z1: UZ, y: UY, surf: 'wood' },
  ];
  const LO = 3.0; // ranh giới tầng (chân < LO: boong chính)
  const segs = railSegs(H, DY, 0.12, gates, H.xs + 0.25, H.xb - 0.5);
  // phòng khách: vách bên, vách trước, vách sau hai bên cửa
  segs.push(seg(SX0, -SZ, SXF, -SZ, -9, LO), seg(SX0, SZ, SXF, SZ, -9, LO), seg(SXF - 0.15, -SZ, SXF - 0.15, SZ, -9, LO));
  segs.push(seg(SX0, -SZ, SX0, -0.65, -9, LO), seg(SX0, 0.65, SX0, SZ, -9, LO));
  // nội thất
  boxSegs(segs, -4.6, 0.6, -SZ, -SZ + 0.64, -9, LO);
  boxSegs(segs, -4.6, -3.0, -1.55, -0.95, -9, LO);
  boxSegs(segs, -3.1, -0.9, -1.5, -0.7, -9, LO);
  boxSegs(segs, -4.6, -1.4, SZ - 0.64, SZ, -9, LO);
  boxSegs(segs, 3.4, 4.4, 0.35, 1.95, -9, LO);
  boxSegs(segs, 2.2, 2.7, 0.9, 1.4, -9, LO);
  boxSegs(segs, 6.5, 9.1, -1.3, 1.3, -9, LO);
  boxSegs(segs, -12.7, -12.0, -2.25, 2.25, -9, LO);
  boxSegs(segs, -11.4, -10.4, 0.3, 1.7, -9, LO);
  // cầu thang: hai bên thành thang (mọi độ cao)
  segs.push(seg(STX0, STZ1, STX1, STZ1, -9, 99), seg(STX0 + 0.3, STZ0, STX1, STZ0, -9, 99));
  // dưới gầm thang (đi từ bên hông vào): chặn ở boong chính phía sau bậc thấp
  // boong trên: lan can quanh (chừa miệng thang), ghế, bàn, ghế tắm nắng, chân cột radar + mái
  segs.push(seg(UX0, STZ1, UX0, UZ, LO, 99), seg(UX0, UZ, UX1, UZ, LO, 99), seg(UX1, UZ, UX1, -UZ, LO, 99), seg(UX1, -UZ, UX0, -UZ, LO, 99));
  boxSegs(segs, -4.3, -1.2, UZ - 0.72, UZ, LO, 99);
  boxSegs(segs, -3.85, -1.65, 1.0, 1.7, LO, 99);
  boxSegs(segs, 2.0, 4.25, -1.47, 0.27, LO, 99);
  for (const sd of [-1, 1]) segs.push(seg(ARCH - 0.05, sd * 1.9, ARCH + 0.05, sd * 1.9, LO, 99, 0.1));
  const helm = { x: 2.85, z: 1.15, y: DY, look: 0, eye: V(2.6, DY + 1.62, 1.15) };
  const walk = { floors, segs, gates, helm, LO, deckY: DY, gangX: (gates[0].x0 + gates[0].x1) / 2, gangW: 1.0, halfDeck: (x) => H.halfAt(x, DY) };

  /* bản đơn giản (xa) */
  const lod = simpleBoat(H, [
    { c: 0xf2f2ee, b: [SX0, SXF, DY, RY, SZ] },
    { c: 0xf2f2ee, b: [UX0, UX1, RY, UY, UZ] },
    { c: 0x2a3640, b: [SX0 + 0.1, SX1, 2.4, 3.35, SZ + 0.02] },
    { c: 0x24324a, b: [-6.2, 0.7, UY + 2.05, UY + 2.25, UZ] },
    { c: 0xdddddd, b: [ARCH - 0.6, ARCH - 0.2, UY, AH, 1.9] },
  ], variant == 'B' ? 0x0f6f73 : 0x173a74, 0xf4f4f0);

  return {
    kind: 'yacht',
    name,
    group,
    lod,
    flag,
    H,
    walk,
    L: P.L,
    B: P.B,
    T: P.T,
    air: AH + 1.5, // tĩnh không (đỉnh ăng ten)
    lights: {
      nav: [V(SX1 + 0.6, 3.3, -SZ - 0.1), V(SX1 + 0.6, 3.3, SZ + 0.1)],
      cabin: V(-1, RY - 0.4, 0),
      head: V(SX1 + 0.45, RY + 0.25, 0),
      bow: V(H.xb - 0.5, H.gun(H.xb - 0.5), 0),
      stern: V(H.xs, 0.3, 0),
    },
  };
}

/* ================= TÀU GỖ DU LỊCH VỊNH ================= */
export function buildJunk({ size = 1024, name = 'Mây Chiều' } = {}) {
  const M = boatMats(size);
  const P = {
    L: 24,
    B: 3.3,
    T: 1.3,
    xm: 0,
    bowP: 2.2,
    aftL: 5,
    sternK: 0.8,
    xk: 3,
    sternKeel: -0.3,
    e: 2.1,
    gun: (x) => 1.74 + 1.55 * Math.pow(ss(3, 12, x), 1.6) + 1.3 * Math.pow(ss(-4, -12, x), 1.6),
  };
  const H = hullShape(P);
  const DY = 1.5,
    UY = 3.95,
    CX0 = -6.0,
    CX1 = 4.0,
    CZ = 2.2,
    RY = 3.8,
    UX0 = -7.6,
    UX1 = 4.6,
    UZ = 2.45,
    STZ0 = -2.3,
    STZ1 = -1.5,
    STX0 = -10.1,
    STX1 = UX0;
  const K = kit();
  K.put('hullW', hullGeo(H, 56, 16));
  K.put('deckW', deckGeo(H, DY, 0.08, H.xs + 0.1, H.xb - 0.6));
  K.put('trimW', capGeo(H, 0.18, 0.08));
  // dải nẹp gỗ chạy dọc mạn (2 đường)
  for (const sd of [-1, 1])
    for (const yo of [0.45, 1.05]) {
      const pts = [];
      for (let i = 0; i <= 30; i++) {
        const x = H.xs + 0.3 + ((H.xb - 1.2 - H.xs - 0.3) * i) / 30,
          y = yo + (H.gun(x) - P.gun(0)) * (yo / 1.74);
        pts.push(V(x, y, sd * (H.halfAt(x, y) + 0.03)));
      }
      K.path('trimW', pts, 0.05, 6);
    }
  /* cabin gỗ: vách ván, cửa sổ khung gỗ, cửa sau */
  const wbox = (k, x0, x1, z0, z1, y0, y1) => K.box(k, Math.abs(x1 - x0) || 0.1, y1 - y0, Math.abs(z1 - z0) || 0.1, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, 0, 1);
  for (const sd of [-1, 1]) {
    const z = sd * CZ;
    wbox('wallW', CX0, CX1, z, z, DY, 2.45);
    wbox('wallW', CX0, CX1, z, z, 3.3, RY);
    const n = 5,
      w = (CX1 - CX0) / n;
    for (let i = 0; i <= n; i++) K.box('trimW', 0.14, 0.85, 0.14, CX0 + i * w, 2.875, z, 0, 0.6);
    for (let i = 0; i < n; i++) {
      const xc = CX0 + (i + 0.5) * w;
      K.box('glassW', w - 0.14, 0.85, 0.03, xc, 2.875, z, 0, 1);
      K.box('trimW', w - 0.14, 0.04, 0.06, xc, 2.875, z, 0, 0.6); // song ngang
    }
    K.box('trimW', CX1 - CX0 + 0.1, 0.08, 0.16, (CX0 + CX1) / 2, 2.45, z, 0, 0.6);
    K.box('trimW', CX1 - CX0 + 0.1, 0.08, 0.16, (CX0 + CX1) / 2, 3.3, z, 0, 0.6);
  }
  // vách trước: cửa sổ nhìn ra mũi
  wbox('wallW', CX1, CX1, -CZ, CZ, DY, 2.45);
  wbox('wallW', CX1, CX1, -CZ, CZ, 3.3, RY);
  for (const z of [-CZ, -0.8, 0.8, CZ]) K.box('trimW', 0.14, 0.85, 0.14, CX1, 2.875, z, 0, 0.6);
  K.box('glassW', 0.03, 0.85, 2 * CZ, CX1, 2.875, 0, 0, 1);
  // vách sau hai bên cửa (cửa rộng 1.2)
  for (const sd of [-1, 1]) {
    wbox('wallW', CX0, CX0, sd * 0.6, sd * CZ, DY, RY);
    K.box('trimW', 0.16, RY - DY, 0.14, CX0, (DY + RY) / 2, sd * 0.62, 0, 0.6);
  }
  wbox('wallW', CX0, CX0, -0.6, 0.6, 3.6, RY);
  // mái cabin = sàn boong trên
  K.box('trimW', UX1 - UX0, 0.15, 2 * UZ, (UX0 + UX1) / 2, RY + 0.075, 0, 0, 1);
  K.box('deckW', UX1 - UX0 - 0.1, 0.02, 2 * UZ - 0.1, (UX0 + UX1) / 2, UY - 0.01, 0, 0, 1);
  for (const sd of [-1, 1]) K.box('trimW', 0.16, RY - DY, 0.16, UX0 + 0.15, (DY + RY) / 2, sd * (UZ - 0.1), 0, 0.6);
  // đèn lồng đỏ treo dưới mái hiên (2 mạn + đuôi)
  const lanterns = [];
  for (const sd of [-1, 1]) for (const x of [-5.2, -1.6, 2.0]) lanterns.push(V(x, RY - 0.42, sd * (UZ - 0.12)));
  lanterns.push(V(UX0 + 0.4, RY - 0.42, 1.2), V(UX0 + 0.4, RY - 0.42, -1.2));
  for (const p of lanterns) {
    const g = new THREE.SphereGeometry(0.17, 12, 8);
    g.scale(1, 1.25, 1);
    g.translate(p.x, p.y, p.z);
    K.put('lantern', g);
    K.tube('dark', V(p.x, p.y + 0.2, p.z), V(p.x, p.y + 0.26, p.z), 0.06, 8, true);
    K.tube('dark', V(p.x, p.y - 0.26, p.z), V(p.x, p.y - 0.2, p.z), 0.05, 8, true);
    K.tube('rope', V(p.x, p.y + 0.26, p.z), V(p.x, RY, p.z), 0.006, 4);
  }
  // nội thất: bàn ăn gỗ + ghế băng hai bên, quầy lái + bánh lái gỗ phía trước
  bench(K, -5.4, -1.4, -CZ + 0.32, DY, 0.6, -1, 'leather');
  bench(K, -5.4, -1.4, CZ - 0.32, DY, 0.6, 1, 'leather');
  for (const z of [-1.05, 1.05]) {
    K.box('trimW', 3.6, 0.07, 0.8, -3.4, DY + 0.74, z, 0, 0.6);
    K.box('trimW', 0.1, 0.72, 0.1, -4.9, DY + 0.36, z, 0, 0.6);
    K.box('trimW', 0.1, 0.72, 0.1, -1.9, DY + 0.36, z, 0, 0.6);
  }
  K.box('trimW', 1.0, 1.05, 2.0, 3.45, DY + 0.52, 0, 0, 0.6);
  K.box('dark', 0.5, 0.03, 1.0, 3.12, DY + 1.08, 0, 0, 0.6, 0.35);
  const WH = V(2.86, DY + 1.25, 0);
  {
    const r = new THREE.TorusGeometry(0.42, 0.035, 8, 32);
    r.rotateY(Math.PI / 2);
    r.translate(WH.x, WH.y, WH.z);
    K.put('trimW', r);
    K.tube('trimW', V(WH.x, WH.y, WH.z), V(WH.x + 0.45, WH.y, WH.z), 0.06, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      K.tube('trimW', WH, V(WH.x, WH.y + Math.cos(a) * 0.58, WH.z + Math.sin(a) * 0.58), 0.022, 6);
      const k = new THREE.SphereGeometry(0.035, 6, 4);
      k.translate(WH.x, WH.y + Math.cos(a) * 0.6, WH.z + Math.sin(a) * 0.6);
      K.put('trimW', k);
    }
  }
  /* cầu thang gỗ lên boong trên */
  {
    const n = 12,
      run = (STX1 - STX0) / n,
      rise = (UY - DY) / n;
    for (let k = 1; k <= n; k++) K.box('trimW', run + 0.04, 0.05, STZ1 - STZ0 - 0.06, STX0 + run * (k - 0.5), DY + rise * k - 0.025, (STZ0 + STZ1) / 2, 0, 0.6);
    for (const z of [STZ0, STZ1]) {
      const g = new THREE.BoxGeometry(Math.hypot(STX1 - STX0, UY - DY) + 0.1, 0.24, 0.06);
      g.rotateZ(Math.atan2(UY - DY, STX1 - STX0));
      g.translate((STX0 + STX1) / 2, (DY + UY) / 2 - 0.08, z);
      K.put('trimW', boxUV(g, 0.6));
      K.path('trimW', [V(STX0, DY + 0.95, z), V(STX1, UY + 0.95, z)], 0.03, 6);
      K.box('trimW', 0.08, 0.95, 0.08, STX0, DY + 0.475, z, 0, 0.6);
    }
  }
  /* boong trên: lan can gỗ, bàn ghế, cột buồm chính */
  woodRail(K, [V(UX0 + 0.05, UY, STZ1), V(UX0 + 0.05, UY, UZ - 0.05), V(UX1 - 0.05, UY, UZ - 0.05), V(UX1 - 0.05, UY, -UZ + 0.05), V(UX0 + 0.05, UY, -UZ + 0.05)], 0.95, 1.3);
  for (const [x, z] of [
    [-4.6, 1.2],
    [-1.8, 1.2],
    [-4.6, -0.9],
  ]) {
    K.tube('trimW', V(x, UY, z), V(x, UY + 0.7, z), 0.05, 8);
    K.tube('trimW', V(x, UY + 0.7, z), V(x, UY + 0.74, z), 0.45, 18, true);
    for (const o of [-0.75, 0.75]) {
      K.box('leather', 0.5, 0.08, 0.5, x + o, UY + 0.45, z, 0, 0.5);
      K.box('trimW', 0.44, 0.45, 0.44, x + o, UY + 0.2, z, 0, 0.6);
    }
  }
  // lan can gỗ boong chính (giữa thân, nơi be thấp)
  const gates = [-1, 1].map((sd) => ({ side: sd, x0: -9.3, x1: -8.3 }));
  for (const sd of [-1, 1]) {
    const runs = [
      [-11.0, gates[0].x0],
      [gates[0].x1, 5.5],
    ];
    for (const [a, b] of runs) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const x = a + ((b - a) * i) / 8;
        pts.push(V(x, H.gun(x) + 0.08, sd * (H.half(x) - 0.12)));
      }
      woodRail(K, pts, Math.max(0.3, 0.75), 1.4);
    }
  }
  /* cột buồm + buồm cánh dơi (nẹp tre xoè quạt, mép sau lượn sóng giữa các nẹp) */
  const masts = [
    { x: 7.6, y0: DY, y1: 13.2, sy0: 3.0, sy1: 12.6, w: 5.2, ang: 0.32 },
    { x: 0.9, y0: UY, y1: 16.5, sy0: 5.0, sy1: 15.9, w: 6.6, ang: 0.26 },
  ];
  for (const m of masts) {
    K.tube('mastW', V(m.x, m.y0 - 0.02, 0), V(m.x, m.y1, 0), 0.13, 12, true);
    K.tube('mastW', V(m.x, m.y1, 0), V(m.x, m.y1 + 0.6, 0), 0.06, 8, true);
    K.box('dark', 0.12, 0.08, 0.12, m.x, m.y1 + 0.64, 0, 0, 1);
    // buồm: hình trong mặt phẳng (u ra sau, v lên), quay quanh cột góc ang
    const N = 7,
      shape = new THREE.Shape(),
      tips = [];
    const H0 = m.sy1 - m.sy0;
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        // nẹp toả quạt: dưới gần ngang, trên dốc lên
        a = -0.05 + t * 0.95,
        len = m.w * (0.62 + 0.38 * Math.sin(Math.PI * (0.25 + t * 0.6))),
        bu = Math.cos(a) * len,
        bv = t * H0 * 0.78 + Math.sin(a) * len * 0.35;
      tips.push([bu, Math.min(H0 + 0.3, bv), t * H0]);
    }
    shape.moveTo(0, 0);
    shape.lineTo(tips[0][0], tips[0][1]);
    for (let i = 1; i <= N; i++) {
      const [ua, va] = tips[i - 1],
        [ub, vb] = tips[i];
      // lượn vào giữa hai đầu nẹp (cánh dơi)
      const mu = (ua + ub) / 2 - 0.45,
        mv = (va + vb) / 2;
      shape.quadraticCurveTo(mu, mv, ub, vb);
    }
    shape.lineTo(0, H0);
    shape.lineTo(0, 0);
    const g = new THREE.ShapeGeometry(shape, 6);
    // phồng gió nhẹ: lệch ngang theo u (parabol)
    const p = g.attributes.position;
    const uvA = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i),
        v = p.getY(i);
      const bulge = 0.35 * Math.sin(Math.PI * Math.min(1, u / m.w)) * (0.6 + 0.4 * Math.sin((Math.PI * v) / H0));
      p.setXYZ(i, -u, v, bulge);
      uvA.setXY(i, u, v);
    }
    g.computeVertexNormals();
    g.rotateY(m.ang);
    g.translate(m.x, m.sy0, 0);
    K.put('sail', g);
    // nẹp tre + dây lèo
    for (const [u, v, vm] of tips) {
      const a = V(-0.0, vm, 0),
        b = V(-u, v, 0.0);
      a.applyAxisAngle(V(0, 1, 0), m.ang).add(V(m.x, m.sy0, 0));
      b.applyAxisAngle(V(0, 1, 0), m.ang).add(V(m.x, m.sy0, 0));
      b.y = m.sy0 + v;
      a.y = m.sy0 + vm;
      // nẹp đi theo mép trên từng múi (từ cột tới đầu nẹp)
      K.tube('batten', V(m.x, m.sy0 + vm * 0.9 + 0.0, 0).lerp(a, 0), b, 0.03, 5);
    }
    // dây lèo từ đầu các nẹp dưới về boong sau
    const sheetTo = V(m.x - m.w * 0.95, DY + 2.6, 0);
    for (let i = 0; i < 3; i++) {
      const [u, v] = tips[i];
      const b = V(-u, 0, 0).applyAxisAngle(V(0, 1, 0), m.ang).add(V(m.x, 0, 0));
      b.y = m.sy0 + v;
      K.tube('rope', b, sheetTo.clone().setY(i == 0 ? (m.x > 2 ? UY + 0.95 : UY + 0.95) : b.y - 1.6), 0.008, 4);
    }
  }
  // dây néo cột (từ đỉnh xuống mạn)
  for (const m of masts)
    for (const sd of [-1, 1]) {
      const fx = m.x - 1.2;
      K.tube('rope', V(m.x, m.y1 - 0.4, 0), V(fx, H.gun(fx) + 0.05, sd * (H.half(fx) - 0.05)), 0.01, 4);
    }
  K.tube('rope', V(masts[0].x, masts[0].y1 - 0.3, 0), V(H.xb - 0.9, H.gun(H.xb - 0.9), 0), 0.01, 4);
  // trụ mũi chạm khắc + mỏ neo
  K.tube('trimW', V(H.xb - 0.25, H.gun(H.xb - 0.25) - 0.4, 0), V(H.xb + 0.25, H.gun(H.xb) + 0.7, 0), 0.1, 8, true);
  K.box('dark', 0.25, 0.6, 0.06, H.xb - 2.2, H.gun(H.xb - 2.2) - 0.55, H.halfAt(H.xb - 2.2, H.gun(H.xb - 2.2) - 0.55) + 0.05, 0, 1);
  // đèn hành trình (hai góc vách trước cabin), đèn đuôi trắng, đèn đỉnh cột
  for (const sd of [-1, 1]) {
    K.box('trimW', 0.3, 0.18, 0.1, CX1 + 0.1, 3.5, sd * (CZ + 0.07), 0, 0.6);
    K.box(sd < 0 ? 'red' : 'green', 0.2, 0.1, 0.03, CX1 + 0.12, 3.5, sd * (CZ + 0.13), 0, 1);
  }
  K.box('white', 0.12, 0.14, 0.12, masts[1].x, masts[1].y1 + 0.75, 0, 0, 1);
  K.box('white', 0.06, 0.12, 0.14, H.xs - 0.03, H.gun(H.xs) - 0.25, 0, 0, 1);
  // đèn pha mũi trên nóc cabin trước
  K.tube('dark', V(CX1 + 0.1, RY + 0.3, 0), V(CX1 + 0.45, RY + 0.3, 0), 0.12, 14, true);
  K.box('lamp', 0.02, 0.19, 0.19, CX1 + 0.46, RY + 0.3, 0, 0, 1);
  // phao cứu sinh trên vách cabin
  lifebuoy(K, CX0 - 0.1, 2.8, 1.5, Math.PI / 2);
  lifebuoy(K, (CX0 + CX1) / 2, 2.0, CZ + 0.1, 0);
  lifebuoy(K, (CX0 + CX1) / 2, 2.0, -CZ - 0.1, 0);
  // cột cờ đuôi
  K.tube('trimW', V(H.xs + 0.2, H.gun(H.xs), 0), V(H.xs + 0.2, H.gun(H.xs) + 2.4, 0), 0.035);
  const group = K.build(M);
  const flag = flagMesh(H.xs + 0.18, H.gun(H.xs) + 2.1, 0);
  group.add(flag);
  {
    const t = nameTex(name, '#f3d9a0', '#3a2416');
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.45), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.y = -Math.PI / 2;
    m.position.set(H.xs - 0.015, 1.6, 0);
    group.add(m);
  }

  const insideDeck = (x, z) => x > H.xs + 0.15 && x < H.xb - 0.7 && Math.abs(z) < H.halfAt(x, DY) - 0.05;
  const floors = [
    { x0: H.xs, x1: H.xb, z0: -4, z1: 4, y: DY, inside: insideDeck, surf: 'wood' },
    { x0: STX0, x1: STX1, z0: STZ0, z1: STZ1, yf: (x) => DY + ((UY - DY) / 12) * Math.max(0, Math.min(12, Math.ceil((x - STX0) / ((STX1 - STX0) / 12)))), surf: 'wood' },
    { x0: UX0, x1: UX1, z0: -UZ, z1: UZ, y: UY, surf: 'wood' },
  ];
  const LO = 3.1;
  const segs = railSegs(H, DY, 0.16, gates, H.xs + 0.3, H.xb - 0.7);
  segs.push(seg(CX0, -CZ, CX1, -CZ, -9, LO), seg(CX0, CZ, CX1, CZ, -9, LO), seg(CX1, -CZ, CX1, CZ, -9, LO));
  segs.push(seg(CX0, -CZ, CX0, -0.6, -9, LO), seg(CX0, 0.6, CX0, CZ, -9, LO));
  boxSegs(segs, -5.4, -1.4, -CZ, -CZ + 0.62, -9, LO);
  boxSegs(segs, -5.4, -1.4, CZ - 0.62, CZ, -9, LO);
  boxSegs(segs, -5.2, -1.6, -1.45, -0.65, -9, LO);
  boxSegs(segs, -5.2, -1.6, 0.65, 1.45, -9, LO);
  boxSegs(segs, 2.95, 3.95, -1.0, 1.0, -9, LO);
  segs.push(seg(STX0, STZ1, STX1, STZ1, -9, 99), seg(STX0 + 0.3, STZ0, STX1, STZ0, -9, 99));
  segs.push(seg(UX0, STZ1, UX0, UZ, LO, 99), seg(UX0, UZ, UX1, UZ, LO, 99), seg(UX1, UZ, UX1, -UZ, LO, 99), seg(UX1, -UZ, UX0, -UZ, LO, 99));
  for (const [x, z] of [
    [-4.6, 1.2],
    [-1.8, 1.2],
    [-4.6, -0.9],
  ])
    boxSegs(segs, x - 1.0, x + 1.0, z - 0.45, z + 0.45, LO, 99);
  // cột buồm: mũi (boong chính) + chính (xuyên cabin, mọi tầng)
  segs.push(seg(masts[0].x - 0.01, 0, masts[0].x + 0.01, 0, -9, 99, 0.16));
  segs.push(seg(masts[1].x - 0.01, 0, masts[1].x + 0.01, 0, -9, 99, 0.16));
  const helm = { x: 2.25, z: 0, y: DY, look: 0, eye: V(2.1, DY + 1.66, 0) };
  const walk = { floors, segs, gates, helm, LO, deckY: DY, gangX: (gates[0].x0 + gates[0].x1) / 2, gangW: 1.0, halfDeck: (x) => H.halfAt(x, DY) };

  const lod = simpleBoat(
    H,
    [
      { c: 0x9a6a46, b: [CX0, CX1, DY, RY, CZ] },
      { c: 0x7a5236, b: [UX0, UX1, RY, UY, UZ] },
      { c: 0xc8642c, sail: masts },
    ],
    0x1a1410,
    0x6e4a30,
  );
  return {
    kind: 'junk',
    name,
    group,
    lod,
    flag,
    H,
    walk,
    L: P.L,
    B: P.B,
    T: P.T,
    air: masts[1].y1 + 0.8,
    lanterns,
    lights: {
      nav: [V(CX1 + 0.12, 3.5, -CZ - 0.13), V(CX1 + 0.12, 3.5, CZ + 0.13)],
      cabin: V(-2, RY - 0.4, 0),
      head: V(CX1 + 0.5, RY + 0.3, 0),
      bow: V(H.xb - 0.6, H.gun(H.xb - 0.6), 0),
      stern: V(H.xs, 0.3, 0),
    },
  };
}

/** Bản xa: thân lưới thưa + khối hộp màu phẳng (1 lượt vẽ) */
function simpleBoat(H, blocks, bottomC, topC) {
  const parts = [],
    col = new THREE.Color();
  const paint = (g, c) => {
    g = clean(g);
    const n = g.attributes.position.count,
      a = new Float32Array(n * 3);
    col.set(c);
    for (let i = 0; i < n; i++) col.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  };
  {
    const g = clean(hullGeo(H, 14, 5)),
      p = g.attributes.position,
      a = new Float32Array(p.count * 3),
      cb = new THREE.Color(bottomC),
      ct = new THREE.Color(topC);
    for (let i = 0; i < p.count; i++) (p.getY(i) < 0.2 ? cb : ct).toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    parts.push(g);
  }
  for (const b of blocks) {
    if (b.sail) {
      for (const m of b.sail) {
        const g = new THREE.PlaneGeometry(m.w * 0.9, m.sy1 - m.sy0);
        g.translate(-m.w * 0.45, (m.sy0 + m.sy1) / 2, 0);
        g.rotateY(m.ang);
        g.translate(m.x, 0, 0);
        paint(g, b.c);
        const t = new THREE.CylinderGeometry(0.12, 0.12, m.y1 - m.y0, 5);
        t.translate(m.x, (m.y0 + m.y1) / 2, 0);
        paint(t, 0x6a4a30);
      }
      continue;
    }
    const [x0, x1, y0, y1, hz] = b.b,
      g = new THREE.BoxGeometry(x1 - x0, y1 - y0, 2 * hz);
    g.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
    paint(g, b.c);
  }
  // mặt boong
  paint(deckGeo(H, H.P.gun(0) - 0.15, 0.05, H.xs, H.xb - 0.3, 10), 0xb89c7a);
  const m = new THREE.Mesh(mergeGeometries(parts.map((g) => g.attributes.uv ? g : g), false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
  m.name = 'boat_lod';
  return m;
}
