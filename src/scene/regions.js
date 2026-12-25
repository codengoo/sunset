/* Khung hiệu năng chung cho bản đồ rộng: registry vùng + cull theo kích thước màn hình + che khuất địa hình + trong hầm.
 *
 * ================================ CÁCH DÙNG (cho module mới: tàu hỏa, đường ô tô, metro, nhà máy điện, cột điện…) ================================
 *   import { registerRegion } from './regions.js';
 *   const reg = registerRegion({
 *     name: 'train',            // tên (hiện trong overlay perf F3)
 *     center: { x, z },         // tâm vùng; hoặc hàm () => ({x, z}) nếu vùng di động (tàu chạy)
 *     radius: 150,              // bán kính bao vùng (m, mặt phẳng ngang)
 *     top: 40, bottom: 0,       // độ cao đỉnh / đáy vùng (m, toạ độ thế giới) — dùng cho kiểm tra núi che (mặc định 30 / 0)
 *     near: 350,                // cách mép vùng < near  -> 'near' : đầy đủ, update mỗi khung
 *     sleep: 4000,              // cách mép vùng > sleep -> ngừng gọi update (mặc định 4000 m)
 *     farEvery: 4,              // ở 'far' gọi update thưa: 1/farEvery khung, dt cộng dồn
 *     objects: [group],         // vật của vùng: ẩn khi bị núi che / khi đứng trong hầm mà vùng không lọt qua cửa hầm
 *     detail: [smallGroup],     // chi tiết nhỏ: chỉ hiện khi 'near' (ở xa ẩn — tự chọn ngưỡng near cho hợp)
 *     proxy: [coarseMesh],      // bóng gộp thô / mesh giản lược: chỉ hiện khi KHÔNG 'near' (thay cho detail)
 *     occlude: true,            // cho phép ẩn khi bị địa hình che (mặc định true)
 *     update(dt, ctx) {},       // mô phỏng: gọi mỗi khung khi near, thưa khi far, bỏ khi xa hơn sleep
 *     onEnter(state, prev) {},  // đổi trạng thái 'near' | 'far' | 'hidden'
 *     onExit(state, prev) {},   // gọi khi rời 'near'
 *   });
 *   reg.state  // 'near' | 'far' | 'hidden'   ·   reg.isNear (bool)   ·   reg.dist (m tới mép vùng)
 *   // module đã có update riêng trong index.js: bọc thay vì đăng ký update:
 *   const d = REGIONS.step('camp', dt);   // null = bỏ khung này; số = dt (đã cộng dồn) để gọi update
 *
 *   Không đụng `visible` của module: ẩn bằng bit layer riêng (CULL_LAYER) nên không xung đột với logic hiện / ẩn có sẵn.
 *   Đèn (Light) không bao giờ bị ẩn (đổi số đèn = biên dịch lại mọi shader).
 *
 * Tự động cho TOÀN cảnh (không cần đăng ký):
 *  - cull kích thước: mesh có bán kính chiếu < ~0.5 px (Vừa/Cao; Thấp 1.2 px) bị bỏ vẽ — dưới 1 điểm ảnh, không thấy được;
 *    vật phát sáng (emissive, cộng màu, MeshBasic trong suốt) giữ nguyên (đèn xa ban đêm vẫn lấp lánh);
 *  - bóng theo tầng: vật có bán kính chiếu < 2 px thôi đổ bóng (bóng còn nhỏ hơn 1 texel bản đồ bóng); vật lớn (núi, đảo) luôn đổ;
 *  - trong hầm (đá phủ trên đầu ≥ 4 m): vùng không nhìn thấy qua cửa hầm (registerPortal) bị ẩn.
 * ======================================================================================================================================== */
import * as THREE from 'three';

export const CULL_LAYER = 30;
const CULL_MASK = 1 << CULL_LAYER;

const regions = [];
const byName = new Map();
const portals = [];

/** Đăng ký một vùng (xem chú thích đầu file) */
export function registerRegion(o) {
  const r = {
    name: o.name || 'region' + regions.length,
    center: o.center,
    radius: o.radius ?? 100,
    top: o.top ?? 30,
    bottom: o.bottom ?? 0,
    near: o.near ?? 350,
    sleep: o.sleep ?? 4000,
    farEvery: o.farEvery ?? 4,
    objects: o.objects || [],
    detail: o.detail || [],
    proxy: o.proxy || [],
    occlude: o.occlude !== false,
    update: o.update || null,
    onEnter: o.onEnter || null,
    onExit: o.onExit || null,
    state: null,
    dist: 0,
    occluded: false,
    occN: 0,
    hiddenBy: '',
    acc: 0,
    skip: 0,
    get isNear() {
      return this.state == 'near';
    },
  };
  regions.push(r);
  byName.set(r.name, r);
  return r;
}
/** LOD hình học theo sai số: mesh dùng hình thô `lo` khi sai số hình học `err` (m, lệch tối đa so với hình gốc)
 *  chiếu lên màn hình < 0.5 px (Thấp 1 px) — địa hình đảo xa, lưới sóng, mặt ruộng… Không đổi vật liệu. */
const geoLods = [];
export function registerGeoLod(mesh, lo, err) {
  if (!lo.boundingSphere) lo.computeBoundingSphere();
  geoLods.push({ mesh, hi: mesh.geometry, lo, err });
}
/** Cửa hầm / cửa nhà kín: khi máy quay ở trong lòng đất, chỉ vùng lọt qua một cửa (hình nón từ máy quay) mới vẽ */
export function registerPortal(p) {
  portals.push({ x: p.x, y: p.y, z: p.z, r: p.r ?? 3 });
}

/* ---------- ẩn bằng layer (không đụng visible) ---------- */
/* hai nguồn ẩn độc lập: vùng (_rh = số vùng đang ẩn vật này) và cull kích thước (_sc); ẩn khi một trong hai bật */
function applyMask(o) {
  const U = o.userData,
    hide = U._rh > 0 || U._sc === true;
  if (hide) {
    if (o.layers.mask !== CULL_MASK) {
      U._lm = o.layers.mask;
      o.layers.mask = CULL_MASK;
    }
  } else if (o.layers.mask === CULL_MASK && U._lm !== undefined) {
    o.layers.mask = U._lm;
    delete U._lm;
  }
}
function hideTree(obj, on) {
  obj.traverse((o) => {
    if (o.isLight) return;
    const U = o.userData;
    // nhớ đã ẩn theo cây nào (vật thêm vào sau khi ẩn: không có cờ, không bị "hiện" nhầm)
    if (on) {
      if (U._rhBy && U._rhBy.has(obj)) return;
      (U._rhBy || (U._rhBy = new Set())).add(obj);
    } else {
      if (!U._rhBy || !U._rhBy.delete(obj)) return;
    }
    U._rh = U._rhBy.size;
    applyMask(o);
  });
}

const _c = { x: 0, z: 0 };
function centerOf(r) {
  return typeof r.center == 'function' ? r.center(_c) || _c : r.center;
}

/** Tạo bộ điều phối (gọi update mỗi khung trong index.js) */
export function createRegions({ scene, cam, renderer, hAt, quality = () => 'mid' }) {
  let frame = 0,
    indoor = false,
    ctxLast = null;
  const sum = { near: 0, far: 0, hidden: 0, occluded: 0, indoor: false, culled: 0, cand: 0, noShadow: 0, lod: 0 };

  /* ---- che khuất địa hình: tia từ máy quay tới vài điểm của vùng, lấy mẫu độ cao mặt đất ---- */
  function rayBlocked(px, py, pz, qx, qy, qz, margin) {
    const dx = qx - px,
      dz = qz - pz,
      L = Math.hypot(dx, dz);
    if (L < 30) return false;
    const n = Math.min(24, Math.max(6, Math.round(L / 40)));
    for (let i = 1; i < n; i++) {
      const t = i / n,
        x = px + dx * t,
        z = pz + dz * t,
        y = py + (qy - py) * t;
      // lề: vài mét + theo khoảng cách (máy quay di chuyển giữa hai lần kiểm tra không làm vật "bật" ra muộn)
      if (hAt(x, z) > y + margin + L * 0.01) return true;
    }
    return false;
  }
  function occludedTest(r, P) {
    const c = centerOf(r),
      dx = c.x - P.x,
      dz = c.z - P.z,
      d = Math.hypot(dx, dz) || 1;
    // camera trên cao (nhìn xuống) hoặc trong vùng: không che
    if (d < r.radius + 40) return false;
    const ux = -dz / d,
      uz = dx / d;
    const b = r.bottom,
      hy = (k) => b + (r.top - b) * k + 4;
    const pts = [
      [c.x, r.top + 4, c.z],
      [c.x + ux * r.radius, hy(0.6), c.z + uz * r.radius],
      [c.x - ux * r.radius, hy(0.6), c.z - uz * r.radius],
      [c.x - (dx / d) * r.radius * 0.8, hy(0.5), c.z - (dz / d) * r.radius * 0.8],
    ];
    for (const q of pts) if (!rayBlocked(P.x, P.y, P.z, q[0], q[1], q[2], 3)) return false;
    return true;
  }

  /* ---- trong lòng đất: có cửa nào nhìn thấy vùng không ---- */
  function seenThroughPortal(r, P) {
    const c = centerOf(r);
    const vx = c.x - P.x,
      vy = (r.top + r.bottom) * 0.5 - P.y,
      vz = c.z - P.z,
      vl = Math.hypot(vx, vy, vz) || 1;
    if (Math.hypot(vx, vz) < r.radius + 25) return true;
    const aR = Math.atan(r.radius / vl);
    for (const p of portals) {
      const px = p.x - P.x,
        py = p.y - P.y,
        pz = p.z - P.z,
        pl = Math.hypot(px, py, pz) || 1;
      if (pl > 400) continue;
      const cos = (px * vx + py * vy + pz * vz) / (pl * vl);
      const ang = Math.acos(Math.max(-1, Math.min(1, cos)));
      if (ang < Math.atan(p.r / pl) + aR + 0.05) return true;
    }
    return false;
  }

  function setState(r, s, ctx) {
    if (s == r.state) return;
    const prev = r.state;
    r.state = s;
    const hidden = s == 'hidden';
    for (const o of r.objects) hideTree(o, hidden);
    for (const o of r.detail) hideTree(o, s != 'near');
    for (const o of r.proxy) hideTree(o, s == 'near' || hidden);
    if (prev == 'near' && r.onExit) r.onExit(s, prev, ctx);
    if (r.onEnter) r.onEnter(s, prev, ctx);
  }

  /* ---------------- vùng tự động: mỗi nhóm gốc (con trực tiếp của scene) là một vùng ----------------
   * khung bao tính từ hình cầu bao của mesh (InstancedMesh: bao mọi instance). Bỏ qua vật rất lớn (địa hình, biển, trời).
   * Nhóm di chuyển (thuyền, xe, chim…) không bao giờ bị ẩn theo vùng; vùng lớn (> 150 m) không dùng kiểm tra núi che
   * (4 điểm mẫu không đủ đại diện), chỉ dùng culling trong hầm. Module mới tự được hưởng, không cần sửa gì. */
  const auto = new Map(); // root -> region
  const _sb = new THREE.Box3(),
    _ss = new THREE.Sphere();
  function boundsOf(root) {
    _sb.makeEmpty();
    root.traverse((o) => {
      if (!(o.isMesh || o.isLine || o.isPoints) || o.isLight) return;
      let bs = null;
      if (o.isInstancedMesh) {
        if (!o.count) return;
        if (!o.boundingSphere) o.computeBoundingSphere();
        if (o.boundingSphere.radius < 0) {
          o.boundingSphere = null;
          return;
        }
        bs = _ss.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
      } else {
        const g = o.geometry;
        if (!g || !g.attributes.position) return;
        if (!g.boundingSphere) g.computeBoundingSphere();
        bs = _ss.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      }
      if (!(bs.radius >= 0) || !isFinite(bs.center.x)) return;
      _sb.expandByPoint(_v.set(bs.center.x - bs.radius, bs.center.y - bs.radius, bs.center.z - bs.radius));
      _sb.expandByPoint(_v.set(bs.center.x + bs.radius, bs.center.y + bs.radius, bs.center.z + bs.radius));
    });
    if (_sb.isEmpty()) return null;
    return {
      x: (_sb.min.x + _sb.max.x) / 2,
      z: (_sb.min.z + _sb.max.z) / 2,
      r: Math.hypot(_sb.max.x - _sb.min.x, _sb.max.z - _sb.min.z) / 2,
      top: _sb.max.y,
      bottom: _sb.min.y,
    };
  }
  const _v = new THREE.Vector3(),
    measured = new WeakSet();
  function refreshAuto() {
    const seen = new Set();
    for (const root of scene.children) {
      if (root.isLight || root.isCamera || root.userData.noRegion) continue;
      seen.add(root);
      if (!measured.has(root)) {
        measured.add(root); // nhóm vừa gắn: khung vẽ kế tiếp mới tính ma trận (frame.js)
        root.updateMatrixWorld();
      }
      const b = boundsOf(root);
      let r = auto.get(root);
      if (!b || b.r > 1200) {
        if (r) r.big = true;
        continue;
      }
      if (!r) {
        const nm = root.name || (root.children[0] && root.children[0].name) || root.type + '#' + root.id;
        r = registerRegion({ name: byName.has(nm) ? nm + '#' + root.id : nm, center: { x: b.x, z: b.z }, radius: b.r, top: b.top, bottom: b.bottom, objects: [root], occlude: false });
        r.auto = true;
        r.stable = 0; // số lần đo liên tiếp không đổi khung bao (< 2: coi như di động)
        auto.set(root, r);
      } else {
        const moved = Math.hypot(b.x - r.center.x, b.z - r.center.z) > 1 || Math.abs(b.r - r.radius) > 1 || Math.abs(b.top - r.top) > 1;
        r.stable = moved ? 0 : r.stable + 1;
        r.center.x = b.x;
        r.center.z = b.z;
        r.radius = b.r;
        r.top = b.top;
        r.bottom = b.bottom;
      }
      r.big = false;
      r.moving = r.stable < 2;
      r.occlude = !r.moving && r.radius < 150;
      r.pinned = r.moving; // vùng di động: không ẩn
    }
    // nhóm đã bị gỡ khỏi cảnh: bỏ vùng
    for (const [root, r] of auto)
      if (!seen.has(root) || !root.parent) {
        auto.delete(root);
        const i = regions.indexOf(r);
        if (i >= 0) regions.splice(i, 1);
        if (byName.get(r.name) === r) byName.delete(r.name);
        for (const o of r.objects) hideTree(o, false);
      }
  }

  /* ---------------- cull kích thước màn hình + bóng theo tầng (toàn cảnh) ---------------- */
  let cand = [],
    ci = 0,
    candT = -1e9;
  const sp = new THREE.Sphere();
  function glowing(m) {
    if (!m) return false;
    if (Array.isArray(m)) return m.some(glowing);
    if (m.blending == THREE.AdditiveBlending) return true;
    if (m.isMeshBasicMaterial && (m.transparent || m.toneMapped === false)) return true;
    if (m.emissive && m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b > 0.02 || m.emissiveMap)) return true;
    if (m.isShaderMaterial && !m.lights) return true; // shader riêng (nước, mây, hiệu ứng): không đoán
    return false;
  }
  const reflSet = new Set();
  /** ẩn các vật quá nhỏ cho texture phản chiếu; trả về hàm hiện lại */
  function reflect() {
    const hid = [];
    for (const o of reflSet) {
      if (!o.parent) {
        reflSet.delete(o);
        continue;
      }
      if (o.layers.mask !== CULL_MASK) {
        hid.push(o, o.layers.mask);
        o.layers.mask = CULL_MASK;
      }
    }
    return () => {
      for (let i = 0; i < hid.length; i += 2) hid[i].layers.mask = hid[i + 1];
    };
  }
  function collect() {
    cand = [];
    scene.traverse((o) => {
      // không frustumCulled (vật di chuyển: cabin cáp treo, đàn cá…): chỉ dùng cho LOD InstancedMesh
      if (!(o.isMesh || o.isLine) || o.isSkinnedMesh || (!o.frustumCulled && !o.isInstancedMesh)) return;
      if (o.userData.noCull) return;
      const g = o.geometry;
      if (!g || !g.attributes.position) return;
      cand.push(o);
    });
    ci = 0;
    sum.cand = cand.length;
  }
  function radiusOf(o) {
    if (o.isInstancedMesh) {
      // một lần (như frustum culling của three); đàn / cỏ đổi số lượng liên tục thường tắt frustumCulled
      if (!o.boundingSphere) o.computeBoundingSphere();
      // chưa có instance (count 0 lúc tính): bỏ, để three tự tính lại sau
      if (o.boundingSphere.radius < 0) {
        o.boundingSphere = null;
        return null;
      }
      return sp.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
    }
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    return sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
  }
  /* ---- LOD tự động "mesh giản lược": mesh nặng (≥ 400 tam giác mỗi bản) có bán kính chiếu MỖI BẢN < ~2 px
   * thay hình bằng khối elip ~120 tam giác vừa khung bao (cùng vật liệu, cùng tên thuộc tính đỉnh -> không biên dịch lại shader).
   * Đá, ghế, cọc, đồ đạc… lặp hàng trăm bản ở xa: hình dạng dưới 4 điểm ảnh không phân biệt được. Bỏ qua vật liệu alphaTest /
   * trong suốt (tán lá đã có LOD riêng trong vegetation.js), mesh nhiều vật liệu, morph. */
  const PROXY = new WeakMap(),
    _m4 = new THREE.Matrix4(),
    _s3 = new THREE.Vector3(),
    _q = new THREE.Quaternion(),
    _p3 = new THREE.Vector3();
  function lodInfo(o) {
    let L = o.userData._lod;
    if (L !== undefined) return L;
    L = null;
    const g = o.geometry,
      m = o.material;
    if (!o.isLine && m && !Array.isArray(m) && !(m.alphaTest > 0) && !m.transparent && !(m.isShaderMaterial && !m.lights) && !(g.morphAttributes && Object.keys(g.morphAttributes).length) && g.groups.length <= 1 && g.drawRange.count === Infinity && !g.userData.lodProxy) {
      const tri = (g.index ? g.index.count : g.attributes.position.count) / 3;
      if (tri >= 400) {
        if (!g.boundingSphere) g.computeBoundingSphere();
        let sc = o.matrixWorld.getMaxScaleOnAxis();
        if (o.isInstancedMesh && o.count) {
          let mx = 0;
          const n = Math.min(o.count, 16);
          for (let i = 0; i < n; i++) {
            o.getMatrixAt(Math.floor((i * o.count) / n), _m4);
            _m4.decompose(_p3, _q, _s3);
            mx = Math.max(mx, _s3.x, _s3.y, _s3.z);
          }
          sc *= mx || 1;
        }
        L = { orig: g, rInst: g.boundingSphere.radius * sc, reach: (g.boundingSphere.radius + g.boundingSphere.center.length()) * sc };
      }
    }
    o.userData._lod = L;
    return L;
  }
  function proxyOf(g) {
    let p = PROXY.get(g);
    if (p) return p;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox,
      sz = bb.getSize(new THREE.Vector3()),
      c = bb.getCenter(new THREE.Vector3());
    p = new THREE.SphereGeometry(0.5, 12, 7);
    p.scale(Math.max(sz.x, 1e-3), Math.max(sz.y, 1e-3), Math.max(sz.z, 1e-3));
    p.translate(c.x, c.y, c.z);
    p.computeVertexNormals();
    // thuộc tính khác (màu đỉnh, tangent, thuộc tính shader riêng): giá trị trung bình của hình gốc
    const nv = p.attributes.position.count;
    for (const k in g.attributes) {
      if (p.attributes[k]) continue;
      const a = g.attributes[k],
        is = a.itemSize,
        cnt = a.count,
        step = Math.max(1, Math.floor(cnt / 2048)),
        mean = new Array(is).fill(0);
      let n = 0;
      for (let i = 0; i < cnt; i += step, n++) for (let j = 0; j < is; j++) mean[j] += a.getComponent ? a.getComponent(i, j) : [a.getX, a.getY, a.getZ, a.getW][j].call(a, i);
      const arr = new Float32Array(nv * is);
      for (let i = 0; i < nv; i++) for (let j = 0; j < is; j++) arr[i * is + j] = mean[j] / Math.max(1, n);
      p.setAttribute(k, new THREE.BufferAttribute(arr, is));
    }
    p.boundingSphere = g.boundingSphere.clone();
    p.boundingBox = bb.clone();
    p.userData.lodProxy = true;
    PROXY.set(g, p);
    return p;
  }
  const _w = new THREE.Vector3();
  function nearestInstance(o, r) {
    const a = o.instanceMatrix.array,
      P = cam.position;
    let best = Infinity;
    for (let i = 0, n = o.count; i < n; i++) {
      const j = i * 16;
      _w.set(a[j + 12], a[j + 13], a[j + 14]).applyMatrix4(o.matrixWorld);
      const dd = _w.distanceToSquared(P);
      if (dd < best) best = dd;
    }
    return Math.max(1, Math.sqrt(best) - r);
  }
  function autoLod(o, d, kpx, lvl) {
    const L = lodInfo(o);
    if (!L) return;
    const P = PROXY.get(L.orig);
    if (o.geometry !== L.orig && o.geometry !== P) {
      // module đã thay hình (dựng lại): tính lại lần sau
      o.userData._lod = undefined;
      return;
    }
    // InstancedMesh ≤ 4000 bản: khoảng cách tới bản gần nhất (bản trải dài như ghế cabin cáp treo dọc 1.7 km);
    // nhiều hơn: khoảng cách tới mép khung bao cả nhóm (thận trọng)
    if (o.isInstancedMesh && o.count <= 4000) d = nearestInstance(o, L.reach);
    const px = (L.rInst * kpx) / d,
      tL = lvl == 'low' ? 3 : lvl == 'high' ? 1.5 : 2;
    if (o.geometry === L.orig && px < tL) {
      o.geometry = proxyOf(L.orig);
    } else if (o.geometry === P && px > tL * 1.3) {
      o.geometry = L.orig;
    }
  }
  function sizeCull(P, kpx) {
    const lvl = quality();
    const tCull = lvl == 'low' ? 1.2 : 0.5, // bán kính chiếu (px) dưới mức này: bỏ vẽ
      tShadow = lvl == 'low' ? 4 : 2, // dưới mức này: thôi đổ bóng
      tRefl = lvl == 'low' ? 3 : 1.5; // dưới mức này: không vẽ trong phản chiếu mặt biển
    const n = Math.min(cand.length, Math.max(800, Math.ceil(cand.length / 6)));
    let culled = 0,
      noSh = 0,
      nLod = 0;
    for (let k = 0; k < n && cand.length; k++) {
      if (ci >= cand.length) ci = 0;
      const o = cand[ci++];
      if (!o.parent) continue;
      if (!o.frustumCulled) {
        if (o.count && o.count <= 4000) autoLod(o, 1e9, kpx, lvl);
        continue;
      }
      const s = radiusOf(o);
      if (!s || s.radius < 0) continue;
      const d = Math.max(1, s.center.distanceTo(P) - s.radius),
        px = (s.radius * kpx) / d;
      const U = o.userData;
      const glow = glowing(o.material),
        cull = px < tCull && !glow;
      // lượt phản chiếu mặt biển (độ phân giải thấp hơn màn hình): thêm ngưỡng riêng
      const rc = px < tRefl && !glow;
      if (rc !== (U._rc === true)) {
        U._rc = rc;
        if (rc) reflSet.add(o);
        else reflSet.delete(o);
      }
      if (cull !== (U._sc === true)) {
        U._sc = cull;
        applyMask(o);
      }
      // bóng: chỉ tắt vật module đã bật đổ bóng; nhớ để bật lại
      if (o.castShadow && px < tShadow) {
        o.castShadow = false;
        U._ns = true;
      } else if (U._ns && px >= tShadow * 1.25) {
        o.castShadow = true;
        U._ns = false;
      }
      if (o.isMesh) autoLod(o, d, kpx, lvl);
    }
    // thống kê (ước lượng theo lát vừa duyệt)
    if (frame % 30 == 0) {
      for (const o of cand) {
        if (o.userData._sc) culled++;
        if (o.userData._ns) noSh++;
        if (o.geometry && o.geometry.userData.lodProxy) nLod++;
      }
      sum.culled = culled;
      sum.noShadow = noSh;
      sum.lod = nLod;
    }
  }

  /** Gọi mỗi khung: ctx = { dt, walking, focus } */
  function update(dt, ctx = {}) {
    frame++;
    ctxLast = ctx;
    const P = cam.position,
      F = ctx.focus && !ctx.walking ? ctx.focus : null;
    // trong lòng đất: đá phủ trên đầu ≥ 4 m (đường hầm, metro…)
    const gh = hAt(P.x, P.z);
    indoor = !!ctx.walking && gh - P.y >= 4;
    sum.indoor = indoor;
    let nN = 0,
      nF = 0,
      nH = 0,
      nO = 0;
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i],
        c = centerOf(r);
      let d = Math.hypot(c.x - P.x, c.z - P.z) - r.radius;
      if (F) d = Math.min(d, Math.hypot(c.x - F.x, c.z - F.z) - r.radius);
      r.dist = Math.max(0, d);
      // che khuất: kiểm tra so le (mỗi vùng ~ 1 lần / 6 khung), chỉ khi máy quay thấp; cần 2 lần liền bị che mới ẩn,
      // một lần hết che là hiện (lề độ cao trong rayBlocked bù cho máy quay đi được giữa hai lần kiểm tra)
      if (r.occlude && (frame + i) % 6 == 0) {
        const occ = !indoor && r.dist < 3000 && P.y - Math.max(0, gh) < 60 && occludedTest(r, P);
        r.occN = occ ? r.occN + 1 : 0;
        r.occluded = r.occN >= 2;
      } else if (!r.occlude) r.occluded = false;
      let hide = false;
      if (r.pinned || r.big) hide = false;
      else if (indoor) hide = !seenThroughPortal(r, P);
      else if (r.occluded) hide = true;
      const s = hide ? 'hidden' : r.dist < r.near ? 'near' : 'far';
      setState(r, s, ctx);
      if (s == 'near') nN++;
      else if (s == 'far') nF++;
      else nH++;
      if (r.occluded) nO++;
      if (r.update) {
        const dd = step(r, dt);
        if (dd !== null) r.update(dd, ctx);
      }
    }
    sum.near = nN;
    sum.far = nF;
    sum.hidden = nH;
    sum.occluded = nO;
    // cull kích thước: danh sách ứng viên làm mới mỗi ~2 s (module dựng lại theo chất lượng / nạp model muộn)
    const now = performance.now();
    if (now - candT > 2000) {
      candT = now;
      collect();
      refreshAuto();
    }
    const h = renderer.domElement.height || 900;
    const kpx = h / (2 * Math.tan((cam.fov * Math.PI) / 360));
    sizeCull(P, kpx);
    // LOD hình học theo sai số chiếu
    const tE = quality() == 'low' ? 1 : 0.5;
    for (const L of geoLods) {
      const m = L.mesh;
      if (m.geometry !== L.hi && m.geometry !== L.lo) continue; // module đã thay hình
      const g = L.hi;
      if (!g.boundingSphere) g.computeBoundingSphere();
      sp.copy(g.boundingSphere).applyMatrix4(m.matrixWorld);
      const d = Math.max(1, sp.center.distanceTo(P) - sp.radius),
        px = (L.err * kpx) / d;
      if (px < tE && m.geometry === L.hi) m.geometry = L.lo;
      else if (px > tE * 1.3 && m.geometry === L.lo) m.geometry = L.hi;
    }
  }

  /** Bước mô phỏng thưa cho vùng r (hoặc tên): null = bỏ khung này, số = dt cộng dồn */
  function step(r, dt) {
    if (typeof r == 'string') r = byName.get(r);
    if (!r) return dt;
    if (r.state == 'near') {
      const v = dt + r.acc;
      r.acc = 0;
      return v;
    }
    if (r.dist > r.sleep) {
      r.acc = 0;
      return null;
    }
    r.acc += dt;
    if (++r.skip < (r.state == 'hidden' ? r.farEvery * 2 : r.farEvery)) return null;
    r.skip = 0;
    const v = Math.min(r.acc, 0.25);
    r.acc = 0;
    return v;
  }

  return {
    update,
    step,
    reflect,
    get indoor() {
      return indoor;
    },
    get: (n) => byName.get(n),
    list: () => regions.map((r) => ({ name: r.name, state: r.state, dist: Math.round(r.dist), occ: r.occluded })),
    summary: () => ({ ...sum }),
    get ctx() {
      return ctxLast;
    },
  };
}

/** Đăng ký vùng từ khung bao của một (vài) Object3D: tâm, bán kính, đỉnh tự tính. opts như registerRegion */
const _box = new THREE.Box3(),
  _b2 = new THREE.Box3();
export function regionFromObjects(name, objs, opts = {}) {
  objs = objs.filter(Boolean);
  _box.makeEmpty();
  for (const o of objs) {
    o.updateMatrixWorld(true);
    _b2.setFromObject(o);
    if (!_b2.isEmpty()) _box.union(_b2);
  }
  if (_box.isEmpty()) return null;
  const cx = (_box.min.x + _box.max.x) / 2,
    cz = (_box.min.z + _box.max.z) / 2,
    rad = Math.hypot(_box.max.x - _box.min.x, _box.max.z - _box.min.z) / 2;
  return registerRegion({ name, center: { x: cx, z: cz }, radius: rad, top: _box.max.y, bottom: _box.min.y, objects: objs, ...opts });
}
