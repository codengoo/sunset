/* Bộ dựng hình cho nhà máy điện + lưới điện: vật liệu CC0 dùng chung (Poly Haven / ambientCG, xem CREDITS.md)
 * và gom hình theo vật liệu (mỗi vật liệu 1 mesh gộp -> ít draw call). UV tính theo mét thật (tile = số mét mỗi lần lặp ảnh). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pbr } from './props.js';

/* id texture, tile (m), màu nhuộm, tuỳ chọn */
const SPEC = {
  conc: { id: 'concrete_wall_008', tile: 4, color: 0xd8d4cc }, // tường bê tông, bệ, móng
  shell: { id: 'concrete_layers_02', tile: 9, color: 0xd6d4d0, desat: 0.85 }, // tháp giải nhiệt (vệt ván khuôn trượt ngang)
  dome: { id: 'concrete_wall_008', tile: 6, color: 0xeeece6, desat: 0.6 }, // vỏ lò bê tông dự ứng lực
  slab: { id: 'concrete_floor_worn_001', tile: 6, color: 0xc9c5bc }, // mặt nền, sân ga hàng, nắp hào cáp
  clad: { id: 'box_profile_metal_sheet', tile: 3, color: 0x9fb2c2, rmin: 0.45, metal: 0.35, desat: 1 }, // vách tôn sóng nhà tua-bin
  cladW: { id: 'box_profile_metal_sheet', tile: 3, color: 0xdcdad4, rmin: 0.45, metal: 0.3, desat: 1 }, // vách tôn trắng (kho, nhà phụ)
  steel: { id: 'metal016', tile: 2, color: 0xb4b8b8, rmin: 0.4, metal: 0.6 }, // thép mạ kẽm: cột điện, cổng, giá đỡ
  steelD: { id: 'metal032', tile: 2, color: 0x8a8e90, rmin: 0.4, metal: 0.5 }, // khung thép, lan can, cửa
  red: { id: 'painted_metal004', tile: 2, color: 0xffffff, rmin: 0.45 }, // sơn đỏ báo không (cột vượt biển)
  white: { id: 'painted_metal004', tile: 2, color: 0xf2f2f2, rmin: 0.45, desat: 1 }, // sơn trắng
  tank: { id: 'blue_metal_plate', tile: 2, color: 0x9ea6a8, rmin: 0.45, metal: 0.3, desat: 0.85 }, // vỏ máy biến áp (xám)
  kiosk: { id: 'container_side', tile: 3, color: 0x6f8a70, rmin: 0.5, desat: 0.9 }, // kiốt TBA (sơn xanh)
  gravel: { id: 'clean_pebbles', tile: 2.5, color: 0xb8b2a6 }, // sân trạm rải sỏi
  asph: { id: 'asphalt_02', tile: 6, color: 0xb0b0b0 }, // đường nội bộ
  rock: { id: 'rock_face_03', tile: 5, color: 0xa29a8e }, // đá hộc kè chắn sóng
  stone: { id: 'large_sandstone_blocks_01', tile: 3, color: 0xd8ccb4 }, // nhà GIS đá (Hoàng Hôn)
  slate: { id: 'roof_slates_02', tile: 3, color: 0xa8a8a8 }, // mái ngói đá
  roofM: { id: 'rusty_corrugated_iron', tile: 3, color: 0x9a9a96, desat: 0.7 }, // mái tôn
  glass: { id: 'surface_imperfections003', tile: 1.5, color: 0x6f9a92, rmin: 0.2, metal: 0.1 }, // sứ / kính cách điện
  win: { id: 'surface_imperfections003', tile: 2, color: 0x3a4a58, rmin: 0.15, metal: 0.2, win: true }, // cửa kính (sáng đèn ban đêm)
  wire: { id: 'metal027', tile: 2, color: 0x55595c, rmin: 0.45, metal: 0.7 }, // dây nhôm lõi thép
  lamp: { id: 'plastic006', tile: 1, color: 0xf6f0e0, rmin: 0.3, lamp: 0xffd9a0 }, // chụp đèn (tự sáng ban đêm)
  beacon: { id: 'plastic006', tile: 1, color: 0xd02018, rmin: 0.3, lamp: 0xff2010 }, // đèn báo không đỏ
  sign: { id: 'metal_plate', tile: 1, color: 0xffffff, rmin: 0.4, sign: true }, // biển báo (canvas chữ / ký hiệu + vân thép)
};
const CACHE = {};
let NIGHT = 0;
const NIGHT_MATS = [];
/** vật liệu theo khoá (dùng chung trong cả module) */
export function mat(key) {
  if (CACHE[key]) return CACHE[key];
  const o = SPEC[key],
    t = pbr(o.id, 1024);
  const m = new THREE.MeshStandardMaterial({
    map: t.map,
    normalMap: t.normalMap,
    roughnessMap: t.arm,
    aoMap: t.arm,
    metalnessMap: o.metal ? t.arm : null,
    metalness: o.metal || 0,
    roughness: 1,
    color: o.color ?? 0xffffff,
    envMapIntensity: 0.55,
  });
  const rmin = o.rmin ?? 0.6,
    ds = o.desat ?? 0;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor=max(roughnessFactor,${rmin.toFixed(2)});`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l)*diffuse,${ds.toFixed(2)});}`);
  };
  m.customProgramCacheKey = () => 'pwr' + rmin + '_' + ds;
  if (o.lamp || o.win) {
    m.emissive = new THREE.Color(o.lamp || 0xffc887);
    m.emissiveIntensity = 0;
    m.userData.glow = o.lamp ? 3.2 : 1.1;
    NIGHT_MATS.push(m);
  }
  return (CACHE[key] = m);
}
/** đặt độ tối (0 ngày .. 1 đêm): đèn, cửa sổ sáng */
export function setKitNight(k) {
  NIGHT = k;
  for (const m of NIGHT_MATS) m.emissiveIntensity = m.userData.glow * k;
}
export const kitNight = () => NIGHT;

/* ---------- UV theo mét ---------- */
function scaleUV(g, su, sv) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}
/** hộp w x h x d có UV theo mét (tile) — mỗi mặt lặp theo kích thước thật */
export function boxGeo(w, h, d, tile = 4) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv,
    dims = [
      [d, h],
      [d, h],
      [w, d],
      [w, d],
      [w, h],
      [w, h],
    ];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) uv.setXY(f * 4 + k, (uv.getX(f * 4 + k) * dims[f][0]) / tile, (uv.getY(f * 4 + k) * dims[f][1]) / tile);
  return g;
}
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _v = new THREE.Vector3(),
  _s = new THREE.Vector3(1, 1, 1),
  _up = new THREE.Vector3(0, 1, 0),
  _e = new THREE.Euler();

/** Bộ gom: add(key, geo, matrix) … build(parent) -> mỗi vật liệu 1 mesh */
export function makeKit() {
  const bins = new Map();
  const tileOf = (key) => SPEC[key].tile;
  function add(key, g, m) {
    if (m) g.applyMatrix4(m);
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k != 'position' && k != 'normal' && k != 'uv') g.deleteAttribute(k);
    (bins.get(key) || bins.set(key, []).get(key)).push(g);
    return g;
  }
  /** hộp tâm (x, y, z), quay quanh trục đứng yaw */
  function box(key, x, y, z, w, h, d, yaw = 0, tile) {
    _q.setFromAxisAngle(_up, yaw);
    _m.compose(_v.set(x, y, z), _q, _s.set(1, 1, 1));
    return add(key, boxGeo(w, h, d, tile ?? tileOf(key)), _m);
  }
  /** hộp theo khung x0..x1, y0..y1, z0..z1 */
  function boxAt(key, x0, x1, y0, y1, z0, z1, tile) {
    return box(key, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, tile);
  }
  /** thanh tiết diện w x d nối hai điểm a, b (đầu thanh vuông góc trục); roll: xoay quanh trục thanh */
  function beam(key, a, b, w, d = w, roll = 0) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return;
    _v.set(dx / L, dy / L, dz / L);
    _q.setFromUnitVectors(_up, _v);
    if (roll) _q.multiply(new THREE.Quaternion().setFromAxisAngle(_up, roll));
    _m.compose(new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), _q, _s.set(1, 1, 1));
    const g = new THREE.BoxGeometry(w, L, d);
    const t = tileOf(key);
    scaleUV(g, Math.max(w, d) / t, L / t);
    // mặt bên: v theo chiều dài (BoxGeometry: mặt ±x, ±z có v theo trục y)
    return add(key, g, _m);
  }
  /** trụ / nón cụt đứng: tâm đáy (x, y, z) */
  function cyl(key, x, y, z, rt, rb, h, seg = 16, open = false, tile) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
    const t = tile ?? tileOf(key);
    scaleUV(g, (2 * Math.PI * Math.max(rt, rb)) / t, h / t);
    g.translate(x, y + h / 2, z);
    return add(key, g);
  }
  /** trụ nằm nối a -> b */
  function rod(key, a, b, r, seg = 8, tile) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return;
    const g = new THREE.CylinderGeometry(r, r, L, seg, 1, true);
    const t = tile ?? tileOf(key);
    scaleUV(g, (2 * Math.PI * r) / t, L / t);
    _q.setFromUnitVectors(_up, _v.set(dx / L, dy / L, dz / L));
    _m.compose(new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), _q, _s.set(1, 1, 1));
    return add(key, g, _m);
  }
  /** mặt tròn xoay theo profile [[r, y], …] (tâm x, z; y cộng thêm y0) */
  function lathe(key, x, y0, z, prof, seg = 48, tile) {
    const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
    const g = new THREE.LatheGeometry(pts, seg);
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += pts[i].distanceTo(pts[i - 1]);
    const rmax = Math.max(...prof.map((p) => p[0])),
      t = tile ?? tileOf(key);
    scaleUV(g, (2 * Math.PI * rmax) / t, len / t);
    g.translate(x, y0, z);
    return add(key, g);
  }
  /** tấm phẳng đa giác nằm ngang ở cao độ y (UV = toạ độ thế giới / tile) */
  function flat(key, poly, y, tile) {
    const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(-Math.PI / 2);
    g.translate(0, y, 0);
    const t = tile ?? tileOf(key),
      p = g.attributes.position,
      uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / t, p.getZ(i) / t);
    return add(key, g);
  }
  /** tường thẳng đứng dọc đường gấp khúc pts [[x, z]], từ yb(x,z) tới yt(x,z), dày th (lệch về bên trái hướng đi nếu side=1) */
  function wall(key, pts, yb, yt, th = 0.4, step = 2, tile) {
    const t = tile ?? tileOf(key);
    const pos = [],
      nor = [],
      uv = [];
    let u = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1],
        b = pts[i],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = Math.max(1, Math.ceil(L / step)),
        nx = (b[1] - a[1]) / L,
        nz = -(b[0] - a[0]) / L;
      for (let k = 0; k < n; k++) {
        const p0 = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n],
          p1 = [a[0] + ((b[0] - a[0]) * (k + 1)) / n, a[1] + ((b[1] - a[1]) * (k + 1)) / n];
        const b0 = yb(p0[0], p0[1]),
          b1 = yb(p1[0], p1[1]),
          t0 = yt(p0[0], p0[1]),
          t1 = yt(p1[0], p1[1]);
        const u0 = u,
          u1 = u + L / n;
        u = u1;
        if (t0 - b0 < 0.02 && t1 - b1 < 0.02) continue;
        // hai mặt (ngoài +n, trong -n) + mặt đỉnh
        for (const sd of [1, -1]) {
          const ox = nx * th * 0.5 * sd,
            oz = nz * th * 0.5 * sd;
          const q = [
            [p0[0] + ox, b0, p0[1] + oz, u0, b0],
            [p1[0] + ox, b1, p1[1] + oz, u1, b1],
            [p1[0] + ox, t1, p1[1] + oz, u1, t1],
            [p0[0] + ox, t0, p0[1] + oz, u0, t0],
          ];
          const idx = sd > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
          for (const j of idx) pos.push(q[j][0], q[j][1], q[j][2]), nor.push(nx * sd, 0, nz * sd), uv.push(q[j][3] / t, q[j][4] / t);
        }
        const tq = [
          [p0[0] + nx * th * 0.5, t0, p0[1] + nz * th * 0.5],
          [p1[0] + nx * th * 0.5, t1, p1[1] + nz * th * 0.5],
          [p1[0] - nx * th * 0.5, t1, p1[1] - nz * th * 0.5],
          [p0[0] - nx * th * 0.5, t0, p0[1] - nz * th * 0.5],
        ];
        for (const j of [0, 2, 1, 0, 3, 2]) pos.push(...tq[j]), nor.push(0, 1, 0), uv.push(tq[j][0] / t, tq[j][2] / t);
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return add(key, g);
  }
  /** gộp và thêm vào parent; trả { key: mesh } */
  function build(parent, { shadow = true, noShadow = [] } = {}) {
    const out = {};
    for (const [key, list] of bins) {
      if (!list.length) continue;
      const g = mergeGeometries(list);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat(key));
      m.castShadow = shadow && !noShadow.includes(key);
      m.receiveShadow = true;
      m.name = 'power-' + key;
      parent.add(m);
      out[key] = m;
    }
    bins.clear();
    return out;
  }
  return { add, box, boxAt, beam, cyl, rod, lathe, flat, wall, build, bins };
}

/* ---------- biển báo (canvas: chữ + ký hiệu, nhân lên vân thép tấm Metal Plate) ---------- */
const SIGN_CACHE = {};
/** vật liệu biển báo: kind 'rad' (phóng xạ) | 'hv' (điện cao thế) | 'name' (tên nhà máy) | 'nm' (tên TBA) */
export function signMat(kind, text = '') {
  const key = kind + text;
  if (SIGN_CACHE[key]) return SIGN_CACHE[key];
  const W = 512,
    H = kind == 'name' || kind == 'sub' ? 128 : 384,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (kind == 'rad' || kind == 'hv') {
    g.fillStyle = '#f2d21c';
    g.fillRect(0, 0, W, H);
    g.lineWidth = 14;
    g.strokeStyle = '#141414';
    g.strokeRect(10, 10, W - 20, H - 20);
    g.fillStyle = '#141414';
    if (kind == 'rad') {
      // ký hiệu phóng xạ (trefoil)
      const cx = W / 2,
        cy = 150,
        R = 110;
      for (let i = 0; i < 3; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
        g.beginPath();
        g.moveTo(cx, cy);
        g.arc(cx, cy, R, a - Math.PI / 6, a + Math.PI / 6);
        g.closePath();
        g.fill();
      }
      g.fillStyle = '#f2d21c';
      g.beginPath();
      g.arc(cx, cy, 30, 0, 7);
      g.fill();
      g.fillStyle = '#141414';
      g.beginPath();
      g.arc(cx, cy, 20, 0, 7);
      g.fill();
      g.font = 'bold 44px sans-serif';
      g.textAlign = 'center';
      g.fillText('KHU VỰC HẠN CHẾ', W / 2, 310);
      g.font = 'bold 30px sans-serif';
      g.fillText('NGUY HIỂM PHÓNG XẠ', W / 2, 352);
    } else {
      // tia sét trong tam giác
      g.beginPath();
      g.moveTo(W / 2, 40);
      g.lineTo(W / 2 + 120, 240);
      g.lineTo(W / 2 - 120, 240);
      g.closePath();
      g.lineWidth = 16;
      g.stroke();
      g.beginPath();
      g.moveTo(W / 2 + 14, 80);
      g.lineTo(W / 2 - 30, 165);
      g.lineTo(W / 2 + 6, 165);
      g.lineTo(W / 2 - 16, 228);
      g.lineTo(W / 2 + 34, 142);
      g.lineTo(W / 2 - 2, 142);
      g.closePath();
      g.fill();
      g.font = 'bold 46px sans-serif';
      g.textAlign = 'center';
      g.fillText('NGUY HIỂM', W / 2, 300);
      g.font = 'bold 34px sans-serif';
      g.fillText(text || 'ĐIỆN CAO THẾ 220 kV', W / 2, 348);
    }
  } else {
    g.fillStyle = kind == 'name' ? '#1d3b6a' : '#20502e';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#f0f0f0';
    g.lineWidth = 6;
    g.strokeRect(8, 8, W - 16, H - 16);
    g.fillStyle = '#f4f4f4';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let fs = 52;
    g.font = `bold ${fs}px sans-serif`;
    while (g.measureText(text).width > W - 40 && fs > 16) g.font = `bold ${(fs -= 2)}px sans-serif`;
    g.fillText(text, W / 2, H / 2 + 2);
  }
  const tx = new THREE.CanvasTexture(c);
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = 8;
  const t = pbr('metal_plate', 512);
  const m = new THREE.MeshStandardMaterial({ map: tx, normalMap: t.normalMap, roughnessMap: t.arm, roughness: 1, metalness: 0.1, envMapIntensity: 0.5 });
  m.normalScale.set(0.35, 0.35);
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=max(roughnessFactor,0.55);');
  };
  m.customProgramCacheKey = () => 'pwrsign';
  return (SIGN_CACHE[key] = m);
}
/** tấm biển (w x h) mặt quay theo yaw (pháp tuyến = (sin yaw, 0, cos yaw)), có cạnh dày + mặt sau thép */
export function signMesh(kind, text, w, h, x, y, z, yaw) {
  const g = new THREE.Group();
  const f = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMat(kind, text));
  f.position.z = 0.016;
  const b = new THREE.Mesh(boxGeo(w + 0.04, h + 0.04, 0.03, 1), mat('steelD'));
  g.add(f, b);
  g.position.set(x, y, z);
  g.rotation.y = yaw;
  return g;
}
