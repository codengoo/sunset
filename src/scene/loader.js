/* Nạp nền: biên dịch shader song song (KHR_parallel_shader_compile) trước khi vật hiện ra, dựng module theo vùng / lúc rảnh.
 *
 * ================================ CÁCH ĐĂNG KÝ MODULE MỚI (tàu hỏa, đường, tàu ngầm, nhà máy điện, hầm…) ================================
 * Vì sao: three biên dịch shader LẦN ĐẦU vẽ, chặn luồng chính ~0.1–0.4 s mỗi chương trình (ANGLE/D3D11). Cảnh có vài trăm chương trình
 * -> trước đây đứng hình hàng phút. Ở đây mọi nhóm gốc thêm vào cảnh bị GIỮ ẨN tới khi shader của nó biên dịch xong (song song trên
 * luồng nền của driver) rồi mới hiện — không khung hình nào phải chờ biên dịch.
 *
 * 1) Dựng như cũ, cứ `scene.add(group)`: nhóm tự vào hàng chờ biên dịch, hiện ra khi xong (gần máy quay / đảo chính trước).
 *    Không cần làm gì thêm. Đọc `group.visible` / gán `visible` vẫn đúng (giá trị của module được giữ, chỉ bị che tạm).
 *
 * 2) Module ở đảo / vùng khác: ĐỪNG dựng trong createScene — đăng ký dựng trễ (lúc rảnh, hoặc ngay khi máy quay tới gần):
 *      import { deferBuild } from './loader.js';
 *      let train = null;                                   // mọi chỗ dùng phải chịu được null: train?.update(...)
 *      deferBuild({
 *        name: 'train',
 *        center: { x, z }, radius: 400,                    // máy quay vào trong radius + 250 m -> dựng ngay (ưu tiên hàng đầu)
 *        build() { train = addTrain(scene, { level: quality }); walker.addStatic(train.colliders); train.setNight(nightK); },
 *      });
 *    Thứ tự: đảo chính dựng đồng bộ; khi đảo chính đã hiện, các deferBuild chạy lần lượt lúc rảnh (requestIdleCallback, mỗi lần một module), gần máy quay trước; máy quay tới trong radius + 250 m thì dựng ngay.
 *    Trong build(): đặt luôn trạng thái hiện tại (đêm / thời tiết / chất lượng) vì setSun / setQuality có thể đã chạy trước đó.
 *
 * 3) Thêm vật vào nhóm ĐÃ hiện (model tải xong rồi gắn vào): dùng `stageAdd(parent, child)` thay cho `parent.add(child)`
 *    -> con bị giữ ẩn tới khi shader xong. Gắn thẳng `parent.add` vẫn chạy nhưng khung đầu tiên vẽ nó sẽ khựng.
 *
 * 4) Đèn: PointLight thường (không đổ bóng) cứ thêm — bể đèn (lightpool.js) lo. KHÔNG thêm SpotLight / DirectionalLight /
 *    PointLight đổ bóng sau khi cảnh đã chạy: đổi số đèn = biên dịch lại MỌI shader (vài chục giây). Cần thì tạo sẵn từ đầu, intensity 0.
 *
 * 5) Vật liệu: hằng số trong shader (màu, ngưỡng, hệ số) phải là uniform, không nối chuỗi vào GLSL — mỗi giá trị khác nhau là một
 *    chương trình biên dịch riêng. customProgramCacheKey trả về chuỗi CỐ ĐỊNH cho cùng một đoạn vá (xem props.js tintPBR).
 *
 * 6) Texture ảnh: dùng loadTex(url, onLoad) của texload.js (hoặc pbr / pbrMat của props.js) thay cho new TextureLoader()
 *    -> tự dùng bản KTX2 nén GPU nếu có. Thêm ảnh mới vào public/assets/textures rồi chạy `node scripts/ktx2-textures.mjs`.
 *    Model .glb: nén meshopt (`npx gltf-transform meshopt in.glb out.glb`), tải bằng GLTFLoader có setMeshoptDecoder (props.js gltf).
 *
 * Gỡ lỗi: __sx.loader.stats() -> { pending, compiling, ready, lazy } — `lazy` là số chương trình bị biên dịch đồng bộ lúc vẽ
 *   (nên ~0; xem __sx.loader.lazyList() để biết vật liệu nào).
 * ======================================================================================================================================== */
import * as THREE from 'three';
import { texHot, texRegion, texStats } from './texload.js';

const deferred = [];
let active = null;

/** Dựng module trễ (xem chú thích đầu file). Trả về hàm `now()` để ép dựng ngay. */
export function deferBuild(o) {
  const d = { name: o.name, center: o.center || null, radius: o.radius ?? 300, build: o.build, done: false, pri: o.pri ?? 0 };
  deferred.push(d);
  if (active) active._kick();
  return { now: () => active && active._run(d) };
}
/** Gắn con vào nhóm đã hiện, giữ ẩn tới khi shader biên dịch xong */
export function stageAdd(parent, child) {
  parent.add(child);
  if (active) active._hold(child, 0);
  return child;
}

const POOL_HIDE = 1 << 30;
function heavyLight(o) {
  // đèn làm đổi trạng thái ánh sáng nếu bị ẩn / hiện (bể đèn không quản)
  return o.isLight && !o.userData.pool && (!o.isPointLight || o.castShadow || o.userData.noPool) && o.layers.mask !== POOL_HIDE;
}

export function createLoader({ renderer, scene, cam, rt, focus, beforeCompile }) {
  const gl = renderer.getContext();
  const parallel = !!renderer.extensions.get('KHR_parallel_shader_compile');
  const items = []; // {obj, pri, state: 'wait'|'comp', mats, t0}
  const held = new WeakMap();
  const programs = renderer.info.programs;
  const lazy = [];
  let inCompile = false,
    running = false,
    nReady = 0;
  const marks = {};
  const mark = (k) => {
    if (marks[k]) return;
    marks[k] = Math.round(performance.now());
    performance.mark('sx-' + k);
  };
  // ghi lại chương trình biên dịch ngoài lượt nạp nền (= khựng khung hình)
  if (programs) {
    const push0 = programs.push;
    programs.push = function (...a) {
      if (!inCompile && running) for (const p of a) lazy.push({ t: Math.round(performance.now()), name: p.name, key: String(p.cacheKey).slice(-80) });
      return push0.apply(this, a);
    };
  }

  /** che tạm: `visible` của nhóm đọc ra false tới khi xong; module gán visible thì giữ lại giá trị */
  function hide(obj) {
    if (held.has(obj)) return;
    const h = { v: obj.visible };
    held.set(obj, h);
    Object.defineProperty(obj, 'visible', {
      configurable: true,
      enumerable: true,
      get: () => false,
      set: (x) => (h.v = x),
    });
  }
  function reveal(obj) {
    const h = held.get(obj);
    if (!h) return;
    held.delete(obj);
    delete obj.visible;
    obj.visible = h.v;
  }
  function hasHeavyLight(obj) {
    let f = false;
    obj.traverse((o) => (f = f || heavyLight(o)));
    return f;
  }
  let it_c = null;
  const box = new THREE.Box3(),
    sph = new THREE.Sphere();
  function priority(obj) {
    const f = focus();
    box.setFromObject(obj);
    if (box.isEmpty()) return 0;
    box.getBoundingSphere(sph);
    it_c = { x: sph.center.x, z: sph.center.z, r: sph.radius };
    return Math.max(0, Math.hypot(sph.center.x - f.x, sph.center.z - f.z) - Math.min(sph.radius, 2000));
  }
  function _hold(obj, pri) {
    if (obj.isLight || obj.isCamera || held.has(obj)) return;
    hide(obj);
    items.push({ obj, pri, state: 'wait', mats: null, t0: 0, hid: [obj], heavy: undefined });
  }
  /** nhóm chứa đèn nặng: chỉ che các nhánh không chứa đèn đó (đèn luôn được tính -> trạng thái ánh sáng không đổi) */
  function hideDeep(obj, out) {
    if (!hasHeavyLight(obj)) {
      if (obj.isMesh || obj.isLine || obj.isPoints || obj.isSprite || obj.children.length) {
        hide(obj);
        out.push(obj);
      }
      return;
    }
    for (const c of obj.children) hideDeep(c, out);
  }

  /* scene.add: mọi nhóm gốc vào hàng chờ */
  const add0 = scene.add;
  scene.add = function (...objs) {
    add0.apply(this, objs);
    for (const o of objs) if (o.parent === scene) _hold(o, null);
    return this;
  };

  /* gắn thêm vào nhóm đã hiện sau khi chạy (model tải xong, dựng lại theo chất lượng…): con cũng giữ ẩn tới khi shader xong
   * (nếu shader đã có sẵn thì hiện ngay trong cùng khung, không nháy) */
  const late = [];
  const oAdd = THREE.Object3D.prototype.add;
  THREE.Object3D.prototype.add = function (...objs) {
    const r = oAdd.apply(this, objs);
    if (running && this !== scene) for (const o of objs) if (o.parent === this && !o.isLight && !o.isCamera && (o.material || o.children.length)) late.push(o);
    return r;
  };
  function attached(o) {
    for (let p = o.parent; p; p = p.parent) {
      if (held.has(p)) return false; // cả nhánh cha đang chờ
      if (p === scene) return true;
    }
    return false;
  }
  // một lượt compile cho cả danh sách (compile duyệt đèn của cả cảnh mỗi lần gọi)
  function compileList(list) {
    return compileObj({ traverse: (cb) => list.forEach((o) => o.traverse(cb)), traverseVisible() {} });
  }
  function tickLate() {
    if (!late.length) return;
    const list = late.splice(0).filter((o) => !held.has(o) && attached(o) && !hasHeavyLight(o));
    if (!list.length) return;
    compileList(list);
    for (const o of list) {
      const mats = [];
      o.traverse((m) => m.material && mats.push(...(Array.isArray(m.material) ? m.material : [m.material])));
      if (!parallel || matsReady(mats)) continue;
      hide(o);
      items.push({ obj: o, pri: 0, state: 'comp', mats, t0: performance.now(), hid: [o], heavy: false, c: { x: 0, z: 0, r: 0 } });
    }
  }

  /** biên dịch (khởi động) mọi vật liệu của obj với đúng tham số khi vẽ: vào render target (không tone map), đèn của cảnh */
  function compileObj(obj) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(rt());
    inCompile = true;
    let mats;
    try {
      mats = renderer.compile(obj, cam, scene);
    } finally {
      inCompile = false;
      renderer.setRenderTarget(prev);
    }
    // nhóm gốc là đối số `scene` của compile -> visible của nó bị bỏ qua khi gom đèn, nhưng vật liệu thì gom hết
    const out = [...mats];
    // chương trình vẽ bóng (depth / distance) không nằm trong renderer.compile -> biên dịch đồng bộ ở khung đầu tiên vẽ bóng
    const px = shadowProxies(obj);
    if (px.length) {
      const prev2 = renderer.getRenderTarget();
      renderer.setRenderTarget(rt());
      inCompile = true;
      try {
        for (const m of renderer.compile({ traverse: (cb) => px.forEach(cb), traverseVisible() {} }, cam, shadowScene)) out.push(m);
      } finally {
        inCompile = false;
        renderer.setRenderTarget(prev2);
      }
    }
    return out;
  }

  /* Bản sao chép đúng WebGLShadowMap.getDepthMaterial (three r160): mỗi biến thể một vật liệu riêng để theo dõi isReady.
   * Đối tượng giả: Object.create(mesh) + material = vật liệu bóng (instancing / morph / skin đọc từ mesh thật). */
  const DEPTH = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }),
    DIST = new THREE.MeshDistanceMaterial(),
    SSIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide },
    dvar = new Map();
  let shadowPoint = null;
  // lượt vẽ bóng dùng cảnh rỗng (renderBufferDirect(cam, null…)): không sương mù / environment; đèn vẫn là đèn của cảnh (traverseVisible kế thừa)
  const shadowScene = Object.create(scene);
  shadowScene.fog = null;
  shadowScene.environment = null;
  function shadowMat(base, o, m) {
    const custom = base === DIST ? o.customDistanceMaterial : o.customDepthMaterial;
    let r = custom;
    const side = m.shadowSide !== null ? m.shadowSide : SSIDE[m.side];
    if (!r) {
      const own = (renderer.localClippingEnabled && m.clipShadows === true && Array.isArray(m.clippingPlanes) && m.clippingPlanes.length !== 0) || (m.displacementMap && m.displacementScale !== 0) || (m.alphaMap && m.alphaTest > 0) || (m.map && m.alphaTest > 0);
      const ch = (t) => (t ? t.channel : -1);
      const k = base.uuid + (own ? m.uuid : '') + '|' + side + '|' + ch(m.map) + ch(m.alphaMap) + ch(m.displacementMap) + (m.alphaTest > 0) + m.clipShadows;
      r = dvar.get(k);
      if (!r) dvar.set(k, (r = base.clone()));
    }
    r.visible = m.visible;
    r.wireframe = m.wireframe;
    r.side = side;
    r.alphaMap = m.alphaMap;
    r.alphaTest = m.alphaTest;
    r.map = m.map;
    r.clipShadows = m.clipShadows;
    r.clippingPlanes = m.clippingPlanes;
    r.clipIntersection = m.clipIntersection;
    r.displacementMap = m.displacementMap;
    r.displacementScale = m.displacementScale;
    r.displacementBias = m.displacementBias;
    return r;
  }
  function shadowProxies(obj) {
    const out = [];
    if (!renderer.shadowMap.enabled || renderer.shadowMap.type === THREE.VSMShadowMap) return out;
    if (shadowPoint === null || !running) {
      shadowPoint = false;
      scene.traverse((l) => (shadowPoint = shadowPoint || (l.isPointLight && l.castShadow)));
    }
    obj.traverse((o) => {
      if (!o.castShadow || !(o.isMesh || o.isLine || o.isPoints) || !o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m.visible) continue;
        for (const base of shadowPoint ? [DEPTH, DIST] : [DEPTH]) {
          const p = Object.create(o);
          p.material = shadowMat(base, o, m);
          out.push(p);
        }
      }
    });
    return out;
  }
  const props = renderer.properties;
  // hỏi trạng thái từng chương trình là lệnh đồng bộ tới GPU process -> dừng ở cái đầu tiên chưa xong (driver xử lý theo thứ tự gửi)
  function matsReady(mats) {
    while (mats.length) {
      const p = props.get(mats[mats.length - 1]).currentProgram;
      if (p && !p.isReady()) return false;
      mats.pop();
    }
    return true;
  }

  /** mỗi khung (trước khi vẽ): khởi động biên dịch trong ngân sách thời gian, hiện nhóm đã xong */
  const BUDGET = 10; // ms / khung cho phần CPU của compile (dựng chuỗi shader, gửi driver)
  const MAXC = 48; // số nhóm đang biên dịch song song tối đa
  const MAXC_BG = 2; // … khi đảo chính đã hiện, với nhóm ở xa (> 400 m)
  function tick() {
    if (!items.length) return;
    const t0 = performance.now();
    // nhóm có đèn nặng (SpotLight, đèn điểm đổ bóng): đèn phải luôn được tính (ẩn đi thì số đèn đổi, mọi shader biên dịch lại)
    // -> xét TRƯỚC khi biên dịch bất cứ thứ gì trong khung này, chỉ che các nhánh không có đèn
    let nComp = 0;
    for (const it of items) {
      if (it.heavy === undefined) {
        it.heavy = hasHeavyLight(it.obj);
        if (it.heavy) {
          reveal(it.obj);
          it.hid = [];
          hideDeep(it.obj, it.hid);
        }
      }
      if (it.pri === null) {
        it_c = null;
        it.pri = priority(it.obj);
        it.c = it_c;
      }
      if (it.state == 'comp') nComp++;
    }
    items.sort((a, b) => a.pri - b.pri);
    if (beforeCompile) beforeCompile();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.obj.parent === null) {
        // đã bị gỡ khỏi cảnh (dựng lại) — bỏ khỏi hàng
        for (const o of it.hid) reveal(o);
        items.splice(i--, 1);
        continue;
      }
      // sau khi đảo chính đã hiện: việc nền (đảo khác) gửi ít một để còn khung hình cho người đang đi (GPU process dịch shader tuần tự)
      const maxc = marks.main && it.pri > 400 ? MAXC_BG : MAXC;
      if (it.state == 'wait' && performance.now() - t0 < BUDGET && nComp < maxc) {
        // nhóm có đèn nặng: biên dịch từng nhánh bị che (compile(nhóm) sẽ đếm đèn của nhóm hai lần -> sai khoá chương trình)
        it.mats = it.heavy ? [].concat(...it.hid.map(compileObj)) : compileObj(it.obj);
        it.state = 'comp';
        it.t0 = performance.now();
        nComp++;
      }
      if (it.state == 'comp' && (!parallel || matsReady(it.mats))) {
        for (const o of it.hid) reveal(o);
        items.splice(i--, 1);
        nReady++;
      }
    }
    if (!items.length && deferred.every((d) => d.done)) mark('compiled');
  }

  /* dựng trễ: lúc rảnh, gần máy quay trước; máy quay tới gần -> dựng ngay */
  let idleQ = false;
  function nextDeferred() {
    const p = cam.position;
    let best = null,
      bd = Infinity;
    for (const d of deferred) {
      if (d.done) continue;
      const dist = d.center ? Math.hypot(d.center.x - p.x, d.center.z - p.z) - d.radius : 0;
      const s = dist + d.pri;
      if (s < bd) (bd = s), (best = d);
    }
    return best;
  }
  function _run(d) {
    if (d.done) return;
    d.done = true;
    const t = performance.now();
    texRegion(d.name); // texture yêu cầu trong lúc dựng thuộc vùng này (ưu tiên tải khi máy quay ở gần)
    try {
      d.build();
    } catch (e) {
      console.error('[loader] dựng lỗi', d.name, e);
    }
    texRegion(null);
    buildLog.push([d.name, Math.round(performance.now() - t)]);
    if (deferred.every((x) => x.done)) mark('built');
  }
  const buildLog = [];
  const ric = window.requestIdleCallback || ((f) => setTimeout(() => f({ timeRemaining: () => 8 }), 50));
  function _kick() {
    if (idleQ || !running) return;
    idleQ = true;
    ric(
      () => {
        idleQ = false;
        // chờ hàng biên dịch vơi bớt rồi mới dựng tiếp (giữ khung hình mượt)
        const busy = items.filter((i) => i.state == 'comp').length;
        // đảo chính hiện xong rồi mới dựng đảo khác (dựng chiếm luồng chính, làm chậm việc gửi biên dịch)
        const d = marks.main && busy == 0 ? nextDeferred() : null;
        if (d) _run(d);
        if (deferred.some((x) => !x.done)) _kick();
      },
      { timeout: 400 },
    );
  }
  /** mỗi khung: vùng có máy quay ở gần -> dựng ngay, không chờ rảnh */
  let hotKey = '';
  function near() {
    const p = cam.position;
    // vùng ở gần máy quay: texture của chúng tải trước (texload.js)
    let hk = '';
    for (const d of deferred) if (d.center && Math.hypot(d.center.x - p.x, d.center.z - p.z) < d.radius + 250) hk += d.name + ',';
    if (hk !== hotKey) texHot((hotKey = hk).split(',').filter(Boolean));
    if (!marks.main) return;
    for (const d of deferred)
      if (!d.done && d.center && Math.hypot(d.center.x - p.x, d.center.z - p.z) < d.radius + 250) {
        _run(d);
        break;
      }
  }

  const api = {
    tick() {
      near();
      tickLate();
      tick();
    },
    /** bắt đầu: khung hình đầu tiên đã sẵn sàng vẽ */
    start() {
      running = true;
      _kick();
    },
    mark,
    marks,
    hold: _hold,
    reveal,
    _hold,
    _run,
    _kick,
    get pending() {
      return items.length;
    },
    /** còn nhóm nào trong bán kính r quanh điểm p chưa hiện */
    pendingNear(p, r) {
      return items.some((it) => !it.c || Math.hypot(it.c.x - p.x, it.c.z - p.z) - it.c.r < r);
    },
    stats: () => ({
      tex: texStats(),
      hot: hotKey,
      parallel,
      pending: items.filter((i) => i.state == 'wait').length,
      compiling: items.filter((i) => i.state == 'comp').length,
      ready: nReady,
      deferred: deferred.filter((d) => !d.done).map((d) => d.name),
      programs: programs ? programs.length : 0,
      lazy: lazy.length,
      marks,
      buildLog,
    }),
    lazyList: () => lazy,
  };
  active = api;
  return api;
}
