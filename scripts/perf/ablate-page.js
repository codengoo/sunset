/* Thân hàm chèn vào trang ?debug một lần: window.__ab = chi phí theo lượt vẽ (CPU, GPU, lệnh vẽ, tam giác) + các công tắc tắt từng phần */
if (!window.__ab) {
 const r = __sx.renderer, gl = r.getContext(), scene = __sx.scene, ab = window.__ab = {};
 const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
 // JS mỗi khung
 ab.js = { t: 0, n: 0 };
 const raf0 = window.requestAnimationFrame.bind(window);
 window.requestAnimationFrame = (cb) => raf0((t) => { const a = performance.now(); cb(t); const d = performance.now() - a; if (d > 0.3 || cb.name != 'loop') ab.js.t += d; });
 raf0(function f() { ab.js.n++; raf0(f); });
 // nhãn lượt
 ab.gpuOn = false; let cur = null, q = null; const pend = [];
 ab.P = {}; const st = ['other']; let tl = performance.now(), i0 = { c: 0, t: 0 };
 const P = (k) => (ab.P[k] ||= { cpu: 0, gpu: 0, calls: 0, tris: 0, n: 0 });
 const flush = () => { const n = performance.now(), p = P(st[st.length - 1]), I = r.info.render; p.cpu += n - tl; if (I.calls >= i0.c) { p.calls += I.calls - i0.c; p.tris += I.triangles - i0.t; } i0 = { c: I.calls, t: I.triangles }; tl = performance.now(); };
 const gq = () => { if (!ab.gpuOn) return; if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push([q, cur]); q = null; } };
 const gs = (k) => { if (!ab.gpuOn || k == 'other') return; q = gl.createQuery(); cur = k; gl.beginQuery(ext.TIME_ELAPSED_EXT, q); };
 const enter = (k) => { flush(); gq(); st.push(k); gs(k); P(k).n++; }, leave = () => { flush(); gq(); st.pop(); gs(st[st.length - 1]); };
 ab.poll = () => { while (pend.length && gl.getQueryParameter(pend[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [qq, k] = pend.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) P(k).gpu += gl.getQueryParameter(qq, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(qq); } };
 const rf = r.info.reset.bind(r.info); r.info.reset = () => { flush(); rf(); i0 = { c: 0, t: 0 }; if (ab.gpuOn) ab.poll(); };
 const wrap = (o, m, k, skip) => { const f = o[m]; o[m] = function (...a) { if (skip()) return; enter(typeof k == 'function' ? k(a) : k); try { return f.apply(this, a); } finally { leave(); } }; };
 ab.sw = { noShadow: false, noReflect: false, noPost: false, noMain: false };
 wrap(r.shadowMap, 'render', () => 'shadow', () => ab.sw.noShadow);
 let depth = 0; const rr = r.render;
 r.render = function (s, c) {
  const quad = !s.isScene; let k = quad ? 'post' : s !== scene ? 'scene:' + (s.name || s.type) : r.getRenderTarget() && c !== __sx.camera ? 'reflect' + r.getRenderTarget().width + (depth ? '' : 'top') : 'main';
  if (quad && ab.sw.noPost) return; if (k.startsWith('reflect') && ab.sw.noReflect) return; if (k == 'main' && ab.sw.noMain) return;
  depth++; enter(k); try { return rr.apply(this, arguments); } finally { leave(); depth--; }
 };
 // chặn lệnh vẽ GL
 const GP = WebGL2RenderingContext.prototype; ab.sw.noDraw = false;
 for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = GP[k]; GP[k] = function (...a) { if (ab.sw.noDraw) return; return f.apply(this, a); }; }
 ab.reset = () => { ab.P = {}; ab.js = { t: 0, n: 0 }; tl = performance.now(); };
 ab.hide = (list, on) => { for (const o of list) { if (on) { o.__v = o.visible; Object.defineProperty(o, 'visible', { configurable: true, get: () => false, set: (v) => (o.__v = v) }); } else { delete o.visible; o.visible = o.__v; } } };
 ab.roots = (re) => scene.children.filter((o) => re.test(ab.nameOf(o)));
 ab.nameOf = (o) => o.name || (o.children[0] && o.children[0].name ? '~' + o.children[0].name : o.type + '#' + o.id);
 ab.res = (k) => { r.setPixelRatio(k); const s = document.getElementById('stage'); s.style.width = k == 1 ? '' : 'calc(100% - ' + Math.round(2 * k + 1) + 'px)'; };
 ab.discard = (on) => on ? gl.enable(gl.RASTERIZER_DISCARD) : gl.disable(gl.RASTERIZER_DISCARD);
}
return 'ok ' + __sx.scene.children.length;
