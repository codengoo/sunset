/* Đo hiệu năng — overlay debug (?perf hoặc phím F3).
 *
 * Hiện: FPS, thời gian khung (CPU JS + GPU nếu trình duyệt có EXT_disjoint_timer_query_webgl2), draw call, tam giác,
 * số texture / geometry / program, bộ nhớ GPU ước tính (texture + geometry + render target), thời gian update
 * từng module (trung bình trượt + đỉnh trong 1 s), trạng thái registry vùng (regions.js).
 *
 * Cách dùng trong vòng lặp:
 *   import { PERF } from './perf.js';
 *   PERF.b('camp'); camp.update(...); PERF.e();      // đo một đoạn (lồng được); tắt overlay thì gần như miễn phí
 *   PERF.frameStart(); ... PERF.frameEnd();          // bao cả khung (index.js đã gọi)
 * Đo từ console (luôn có): __perf.snapshot() -> {fps, ms, cpu, gpu, calls, tris, tex, geo, prog, memMB, mods}
 *   __perf.texUnits() -> các vật liệu dùng > 16 texture unit (sampler) trong chương trình đã biên dịch. */
import * as THREE from 'three';

const now = () => performance.now();

export const PERF = {
  on: false, // overlay đang bật (đo từng module)
  _stack: [],
  _mods: new Map(), // tên -> {acc, ema, max, maxW}
  b(name) {
    if (!this.on) return;
    this._stack.push(name, now());
  },
  e() {
    if (!this.on) return;
    const t1 = now(),
      t0 = this._stack.pop(),
      name = this._stack.pop();
    let m = this._mods.get(name);
    if (!m) this._mods.set(name, (m = { acc: 0, ema: 0, max: 0, maxW: 0 }));
    m.acc += t1 - t0;
  },
};

/** Ước tính số byte của một texture (mip ×1.33) */
function texBytes(t) {
  const img = t.image;
  if (!img) return 0;
  const w = img.width || (img.data && Math.sqrt(img.data.length / 4)) || 0,
    h = img.height || w;
  let bpp = 4;
  if (t.type == THREE.FloatType) bpp = 16;
  else if (t.type == THREE.HalfFloatType) bpp = 8;
  const faces = t.isCubeTexture ? 6 : 1,
    depth = img.depth || 1;
  return w * h * depth * bpp * faces * (t.generateMipmaps !== false && !t.isDataTexture ? 1.33 : 1);
}
function geoBytes(g) {
  let b = 0;
  for (const k in g.attributes) {
    const a = g.attributes[k];
    b += (a.array || (a.data && a.data.array) || { byteLength: 0 }).byteLength;
  }
  if (g.index) b += g.index.array.byteLength;
  return b;
}

export function createPerf({ renderer, scene, stage, regions }) {
  const gl = renderer.getContext();
  const q = new URLSearchParams(location.search);
  let el = null;
  // đồng hồ GPU (WebGL2): một truy vấn mỗi khung, đọc kết quả trễ vài khung
  const tq = gl.getExtension && gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pending = [];
  let curQ = null,
    gpuMs = 0;
  // thống kê khung
  let fT0 = 0,
    fN = 0,
    fps = 0,
    cpuAcc = 0,
    cpuMs = 0,
    gpuAcc = 0,
    gpuN = 0,
    lastShow = 0,
    frameT = 0,
    frameMax = 0,
    frameMaxW = 0;
  let mem = { tex: 0, geo: 0, rt: 0, ntex: 0, ngeo: 0 },
    memT = 0;

  function ensureEl() {
    if (el) return el;
    el = document.createElement('div');
    el.id = 'perfHud';
    el.style.cssText =
      'position:fixed;left:8px;top:8px;z-index:60;font:11px/1.4 ui-monospace,Consolas,monospace;color:#dfe;background:rgba(0,0,0,.66);padding:6px 9px;border-radius:6px;white-space:pre;pointer-events:none;max-height:96vh;overflow:hidden';
    (stage || document.body).appendChild(el);
    return el;
  }
  // hộp ?debug (main.js) cũng ở góc trên trái: đặt overlay ngay dưới
  function place() {
    const d = document.getElementById('dbg');
    el.style.top = d && !d.hidden && d.offsetHeight ? d.offsetTop + d.offsetHeight + 6 + 'px' : '8px';
  }
  function setOn(v) {
    PERF.on = !!v;
    if (PERF.on) ensureEl().hidden = false;
    else if (el) el.hidden = true;
    PERF._mods.clear();
  }
  setOn(q.has('perf') || !!window.__perfOn);
  // shader lỗi (vd. quá 16 texture unit): ghi tên + danh sách sampler để biết vật liệu nào bị chồng patch
  renderer.debug.onShaderError = (g, program, vs, fs) => {
    const src = g.getShaderSource(fs) || '';
    const smp = [...src.matchAll(/uniform\s+sampler\w+\s+([^;]+);/g)].map((m) => m[1].trim());
    const name = (src.match(/#define SHADER_NAME (\S+)/) || [])[1];
    console.error('[perf] shader lỗi', name, 'sampler:', smp.join(' | '), '|', (g.getProgramInfoLog(program) || '').trim());
  };
  addEventListener('keydown', (e) => {
    if (e.code != 'F3' || e.repeat) return;
    e.preventDefault();
    setOn(!PERF.on);
  });

  /** Bộ nhớ GPU ước tính: duyệt cảnh (mỗi 2 s khi overlay bật) */
  function measureMem() {
    const T = new Set(),
      G = new Set();
    scene.traverse((o) => {
      if (o.geometry) G.add(o.geometry);
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        for (const k in m) {
          const v = m[k];
          if (v && v.isTexture) T.add(v);
        }
        if (m.uniforms)
          for (const k in m.uniforms) {
            const v = m.uniforms[k] && m.uniforms[k].value;
            if (v && v.isTexture) T.add(v);
          }
      }
      if (o.isLight && o.shadow && o.shadow.map) T.add(o.shadow.map.texture);
    });
    if (scene.environment) T.add(scene.environment);
    let tb = 0,
      gb = 0;
    for (const t of T) tb += texBytes(t);
    for (const g of G) gb += geoBytes(g);
    // render target hậu kỳ + bóng: ~ (khung màn hình × 8 B half-float) × số lượt
    const w = renderer.domElement.width,
      h = renderer.domElement.height;
    const rt = w * h * 8 * 6;
    mem = { tex: tb, geo: gb, rt, ntex: T.size, ngeo: G.size };
  }

  function frameStart() {
    frameT = now();
    if (tq && PERF.on && !curQ && pending.length < 4) {
      curQ = gl.createQuery();
      gl.beginQuery(tq.TIME_ELAPSED_EXT, curQ);
    }
  }
  function frameEnd() {
    const t = now(),
      cpu = t - frameT;
    if (curQ) {
      gl.endQuery(tq.TIME_ELAPSED_EXT);
      pending.push(curQ);
      curQ = null;
    }
    while (pending.length) {
      const qq = pending[0];
      if (!gl.getQueryParameter(qq, gl.QUERY_RESULT_AVAILABLE)) break;
      const disj = gl.getParameter(tq.GPU_DISJOINT_EXT);
      const ns = gl.getQueryParameter(qq, gl.QUERY_RESULT);
      if (!disj) {
        gpuAcc += ns / 1e6;
        gpuN++;
      }
      gl.deleteQuery(qq);
      pending.shift();
    }
    cpuAcc += cpu;
    fN++;
    if (!fT0) fT0 = t;
    const dtF = t - lastShow;
    lastShow = t;
    if (dtF > frameMaxW) frameMaxW = dtF;
    if (t - fT0 >= 1000) {
      fps = ((fN - 1) * 1000) / (t - fT0 || 1) || fN;
      cpuMs = cpuAcc / fN;
      if (gpuN) gpuMs = gpuAcc / gpuN;
      frameMax = frameMaxW;
      frameMaxW = 0;
      fT0 = t;
      fN = 0;
      cpuAcc = gpuAcc = gpuN = 0;
      for (const m of PERF._mods.values()) {
        m.max = m.maxW;
        m.maxW = 0;
      }
      if (PERF.on) {
        if (t - memT > 2000) {
          memT = t;
          measureMem();
        }
        draw();
      }
    }
    // gộp thời gian module của khung này
    for (const m of PERF._mods.values()) {
      m.ema += (m.acc - m.ema) * 0.05;
      if (m.acc > m.maxW) m.maxW = m.acc;
      m.acc = 0;
    }
  }

  function snapshot() {
    const inf = renderer.info;
    if (!PERF.on || !mem.ntex) measureMem();
    const mods = {};
    for (const [k, m] of PERF._mods) mods[k] = +m.ema.toFixed(3);
    return {
      fps: +fps.toFixed(1),
      ms: +(1000 / (fps || 1)).toFixed(2),
      cpu: +cpuMs.toFixed(2),
      gpu: tq ? +gpuMs.toFixed(2) : null,
      calls: inf.render.calls,
      tris: inf.render.triangles,
      tex: inf.memory.textures,
      geo: inf.memory.geometries,
      prog: inf.programs ? inf.programs.length : 0,
      memMB: +((mem.tex + mem.geo + mem.rt) / 1048576).toFixed(0),
      regions: regions ? regions.summary() : null,
      mods,
    };
  }

  function draw() {
    const inf = renderer.info,
      MB = (b) => (b / 1048576).toFixed(0);
    const mods = [...PERF._mods.entries()].sort((a, b) => b[1].ema - a[1].ema);
    let sum = 0;
    for (const [, m] of mods) sum += m.ema;
    const lines = [
      `FPS ${fps.toFixed(1)}  khung ${(1000 / (fps || 1)).toFixed(1)} ms  (đỉnh ${frameMax.toFixed(0)} ms)`,
      `CPU JS ${cpuMs.toFixed(2)} ms   GPU ${tq ? gpuMs.toFixed(2) + ' ms' : 'n/a'}`,
      `draw call ${inf.render.calls}   tam giác ${(inf.render.triangles / 1e6).toFixed(2)} M`,
      `texture ${inf.memory.textures}  geometry ${inf.memory.geometries}  program ${inf.programs ? inf.programs.length : 0}`,
      `GPU ước tính ${MB(mem.tex + mem.geo + mem.rt)} MB (tex ${MB(mem.tex)} · geo ${MB(mem.geo)} · RT ${MB(mem.rt)})`,
    ];
    if (regions) {
      const s = regions.summary();
      lines.push(`vùng: gần ${s.near}  xa ${s.far}  ẩn ${s.hidden}  che ${s.occluded}${s.indoor ? '  [trong nhà/hầm]' : ''}  cull nhỏ ${s.culled}/${s.cand}  giản lược ${s.lod}  bóng tắt ${s.noShadow}`);
    }
    lines.push(`— update module (ms, TB / đỉnh 1s) tổng ${sum.toFixed(2)} —`);
    for (const [k, m] of mods.slice(0, 22)) lines.push(`${k.padEnd(14)} ${m.ema.toFixed(3).padStart(7)} ${m.max.toFixed(2).padStart(7)}`);
    ensureEl().textContent = lines.join('\n');
    place();
  }

  /** Vật liệu có chương trình dùng > max texture unit (sampler) — tìm vật liệu bị chồng patch */
  function texUnits(max = 0) {
    const lim = max || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS);
    const out = [],
      seen = new Set();
    scene.traverse((o) => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        if (seen.has(m)) continue;
        seen.add(m);
        const p = renderer.properties.get(m);
        const prog = p && p.currentProgram;
        if (!prog) continue;
        let n = 0;
        const names = [];
        const cnt = gl.getProgramParameter(prog.program, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < cnt; i++) {
          const a = gl.getActiveUniform(prog.program, i);
          if (!a) continue;
          if ([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_3D, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_CUBE_SHADOW].includes(a.type)) {
            n += a.size;
            names.push(a.name + (a.size > 1 ? '[' + a.size + ']' : ''));
          }
        }
        if (n > lim || max < 0) out.push({ mat: m.name || m.type, obj: o.name, parent: o.parent && o.parent.name, units: n, names });
      }
    });
    return out.sort((a, b) => b.units - a.units);
  }

  /** Ước tính tam giác / lượt vẽ lượt chính theo nhóm gốc (con trực tiếp của scene), trong frustum máy quay */
  function breakdown(cam, n = 25, byMesh = false) {
    const fr = new THREE.Frustum(),
      M = new THREE.Matrix4(),
      sp = new THREE.Sphere();
    cam.updateMatrixWorld();
    fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const out = new Map();
    const visit = (o, root) => {
      if (!o.visible) return;
      if ((o.isMesh || o.isPoints || o.isLine) && o.layers.test(cam.layers)) {
        const g = o.geometry;
        let ok = true;
        if (o.frustumCulled && g) {
          if (!g.boundingSphere) g.computeBoundingSphere();
          sp.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
          if (o.isInstancedMesh) {
            if (!o.boundingSphere) o.computeBoundingSphere();
            sp.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
          }
          ok = fr.intersectsSphere(sp);
        }
        if (ok && g) {
          const cnt = (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3;
          const inst = o.isInstancedMesh ? o.count : 1;
          const key = byMesh ? (root.name || root.type + '#' + root.id) + '/' + (o.name || o.type + '#' + o.id) + (o.isInstancedMesh ? '×' + o.count : '') : root.name || (root.children[0] && root.children[0].name ? '~' + root.children[0].name : root.type + '#' + root.id + (o.name ? ':' + o.name : ''));
          const r = out.get(key) || { tris: 0, calls: 0, meshes: 0 };
          r.tris += (o.isMesh ? cnt : 0) * inst;
          r.calls += Array.isArray(o.material) ? Math.max(1, g.groups.length) : 1;
          r.meshes++;
          out.set(key, r);
        }
      }
      for (const c of o.children) visit(c, root);
    };
    for (const c of scene.children) visit(c, c);
    return [...out.entries()]
      .sort((a, b) => b[1].tris - a[1].tris)
      .slice(0, n)
      .map(([k, v]) => [k, Math.round(v.tris / 1000) + 'k', v.calls, v.meshes]);
  }

  /** Texture trùng ảnh (cùng URL, khác Source -> nạp GPU nhiều lần) */
  function dupTextures() {
    const by = new Map();
    scene.traverse((o) => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms)
        for (const k in m) {
          const t = m[k];
          if (!t || !t.isTexture || !t.image || !t.image.src) continue;
          const e = by.get(t.image.src) || new Set();
          e.add(t.source);
          by.set(t.image.src, e);
        }
    });
    return [...by.entries()].filter(([, v]) => v.size > 1).map(([k, v]) => [k.split('/').pop(), v.size]);
  }

  /** Mesh thường lặp lại (cùng geometry + vật liệu) — ứng viên instancing; [gốc, số bản, tên] */
  function repeats(min = 4) {
    const by = new Map();
    for (const root of scene.children)
      root.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh) return;
        const k = o.geometry.uuid + '|' + (Array.isArray(o.material) ? o.material.map((m) => m.uuid).join(',') : o.material.uuid);
        const e = by.get(k) || { root: root.name || root.type + '#' + root.id, n: 0, name: o.name, tris: 0 };
        e.n++;
        e.tris = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        by.set(k, e);
      });
    return [...by.values()].filter((e) => e.n >= min).sort((a, b) => b.n - a.n).slice(0, 30).map((e) => [e.root, e.n, e.name, Math.round(e.tris)]);
  }

  const api = { repeats, dupTextures, breakdown, frameStart, frameEnd, snapshot, texUnits, setOn, measureMem, get on() { return PERF.on; } };
  window.__perf = api;
  return api;
}
