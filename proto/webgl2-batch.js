/* BẢN THỬ (giai đoạn 0) — KHÔNG nằm trong bản build, chỉ chèn vào trang ?debug bằng proto/run.mjs.
 * Gộp tĩnh tự động trên cảnh thật: mọi mesh đứng yên, vật liệu đục (kể cả InstancedMesh nhỏ) cùng "họ shader" (cùng chương trình sau
 * khi vá) trong bán kính R quanh tâm -> 1 mesh. Khác biệt giữa vật liệu trong họ:
 *   - hằng số / uniform (màu, độ nhám, tham số vá riêng…)  -> một hàng trong texture tham số float, đọc theo thuộc tính đỉnh aPM
 *   - ảnh (map, normalMap, arm…)                             -> lớp trong texture array
 * GLSL được viết lại tự động trong onBeforeCompile nên hình phải y hệt; so ảnh bằng proto/run.mjs.
 * Tham số: window.__protoOpt = { cx, cz, R, cell }; CHUNK = ShaderChunk của three (run.mjs chèn). */
window.__protoBatch = async function (CHUNK, opt) {
  const { cx, cz, R, cell = 1e9, maxInstTri = 60000 } = opt;
  const r = __sx.renderer, scene = __sx.scene, gl = r.getContext(), props = r.properties;
  const all = [];
  scene.traverse((o) => o.isMesh && all.push(o));
  const plain = all.find((o) => !o.isInstancedMesh && !o.isSkinnedMesh && o.type == 'Mesh');
  let MeshC = plain.constructor; while ('updateMorphTargets' in (Object.getPrototypeOf(MeshC).prototype || {})) MeshC = Object.getPrototypeOf(MeshC);
  const posA = plain.geometry.attributes.position;
  let BG = plain.geometry.constructor; while (Object.getPrototypeOf(BG).name && Object.getPrototypeOf(BG).prototype && 'setAttribute' in Object.getPrototypeOf(BG).prototype) BG = Object.getPrototypeOf(BG);
  let BA = posA.constructor; while (Object.getPrototypeOf(BA).prototype && 'setUsage' in Object.getPrototypeOf(BA).prototype) BA = Object.getPrototypeOf(BA);
  const M4 = scene.matrixWorld.constructor, V3 = scene.position.constructor;
  let Tex = null; for (const o of all) { const t = o.material.map; if (t) { Tex = Object.getPrototypeOf(t.constructor).prototype?.isTexture !== undefined || t.constructor.prototype.isTexture ? t.constructor : t.constructor; break; } }
  while (Object.getPrototypeOf(Tex).prototype && 'updateMatrix' in Object.getPrototypeOf(Tex).prototype) Tex = Object.getPrototypeOf(Tex);
  /* 1. ứng viên: đứng yên 3 s */
  const m0 = new Map(all.map((o) => [o, o.matrixWorld.elements.slice()]));
  await __bench.wait(3000);
  const why = {}, skip = (k) => ((why[k] = (why[k] || 0) + 1), null);
  const vis = (o) => { for (let p = o; p; p = p.parent) if (!(p.__v !== undefined ? p.__v : p.visible)) return false; return true; };
  const c = new V3(), TK = ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap', 'emissiveMap', 'bumpMap', 'lightMap', 'alphaMap'];
  const sizeB = (t) => opt.max512 ? 512 : ((t.image && Math.max(t.image.width, t.image.height)) > 512 ? 1024 : 512);
  const groups = new Map();
  for (const o of all) {
    const m = o.material, g = (o.userData._lod && o.userData._lod.orig) || o.geometry;
    if (Array.isArray(m) || o.isSkinnedMesh || g.morphAttributes.position) { skip('nhiều vật liệu / skin'); continue; }
    if (!m.isMeshStandardMaterial) { skip('không phải Standard'); continue; }
    if (m.transparent || m.alphaTest > 0 || m.transmission > 0) { skip('trong suốt / alphaTest'); continue; }
    if (!vis(o)) { skip('đang ẩn'); continue; }
    const e0 = m0.get(o), e1 = o.matrixWorld.elements;
    if (e0.some((v, i) => Math.abs(v - e1[i]) > 1e-5)) { skip('chuyển động'); continue; }
    if (Object.prototype.hasOwnProperty.call(o, 'onBeforeRender') || !g.attributes.position || !g.attributes.normal || g.groups.length > 1 || g.drawRange.count != Infinity) { skip('hình đặc biệt'); continue; }
    const src = String(m._wxObc || '');
    if (/uTime|WIND|windy/.test(src)) { skip('lay theo gió'); continue; }
    if (!props.get(m).uniforms) { skip('chưa biên dịch'); continue; }
    const tri = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (o.isInstancedMesh && (tri * o.count > maxInstTri || !o.count)) { skip('instance lớn'); continue; }
    if (tri > 120000) { skip('mesh lớn'); continue; }
    if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); c.copy(o.boundingSphere.center); } else { if (!g.boundingSphere) g.computeBoundingSphere(); c.copy(g.boundingSphere.center); }
    c.applyMatrix4(o.matrixWorld);
    if (Math.hypot(c.x - cx, c.z - cz) > R) { skip('ngoài vùng'); continue; }
    const vc = m.vertexColors || !!o.instanceColor, at = Object.keys(g.attributes).filter((k) => k != 'color').sort().map((k) => k + g.attributes[k].itemSize).join(), U = props.get(m).uniforms;
    const custom = Object.keys(U).filter((k) => U[k] && U[k].value && U[k].value.isTexture && !TK.includes(k) && !['envMap', 'directionalShadowMap'].includes(k)).map((k) => k + U[k].value.source.uuid).join();
    const key = [m.type, src.length, src.slice(0, 60), m.customProgramCacheKey(), JSON.stringify(m.defines || 0), TK.map((k) => (m[k] ? k + sizeB(m[k]) + m[k].channel : '')).join(), m.side, vc, m.flatShading, m.fog, m.toneMapped, m.dithering, at, o.castShadow || !!o.userData._ns, o.receiveShadow, custom, m.normalMapType, m.polygonOffset, m.polygonOffsetFactor, m.depthWrite, m.clearcoat > 0, o.renderOrder, Math.floor(c.x / cell), Math.floor(c.z / cell)].join('|');
    let G = groups.get(key);
    if (!G) groups.set(key, (G = { list: [], mats: new Map(), vc, at }));
    G.list.push([o, g]);
    if (!G.mats.has(m)) G.mats.set(m, G.mats.size);
  }
  /* 2. texture array: 4 thùng (1024/512 × sRGB/linear) */
  const bins = {};
  const layer = (t) => {
    const S = sizeB(t), srgb = t.colorSpace == 'srgb', b = (bins[S + (srgb ? 's' : 'l')] ||= { S, srgb, src: new Map(), tex: null });
    if (!b.src.has(t.source.uuid)) b.src.set(t.source.uuid, [b.src.size, t]);
    return [b, b.src.get(t.source.uuid)[0]];
  };
  const same = (a, b) => a === b || (a && b && typeof a == 'object' && a.constructor === b.constructor && !a.isTexture && !Array.isArray(a) && JSON.stringify(a) === JSON.stringify(b));
  const std = { diffuse: (m) => m.color, roughness: (m) => m.roughness, metalness: (m) => m.metalness, opacity: (m) => m.opacity, envMapIntensity: (m) => m.envMapIntensity, emissive: (m) => m.emissive.clone().multiplyScalar(m.emissiveIntensity), normalScale: (m) => m.normalScale, aoMapIntensity: (m) => m.aoMapIntensity };
  for (const k of TK) std[k + 'Transform'] = (m) => (m[k] ? (m[k].matrixAutoUpdate && m[k].updateMatrix(), m[k].matrix) : null);
  const vec = (v) => (typeof v == 'number' ? [v] : typeof v == 'boolean' ? [+v] : v.isColor ? [v.r, v.g, v.b] : v.isMatrix3 ? [...v.elements] : v.isVector4 ? [v.x, v.y, v.z, v.w] : v.isVector3 ? [v.x, v.y, v.z] : v.isVector2 ? [v.x, v.y] : null);
  const split = (s) => s.replace(/uniform\s+((?:lowp |mediump |highp )?\w+)\s+(\w+\s*(?:,\s*\w+\s*)+);/g, (_, t, l) => l.split(",").map((n) => `uniform ${t} ${n.trim()};`).join("\n"));
  const expand = (s) => s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, n) => expand(CHUNK[n]));
  const made = [], fail = [], done = [];
  let nCalls = 0, nMats = 0, tris = 0, verts = 0;
  for (const G of groups.values()) {
    if (G.list.length < 2) continue;
    const mats = [...G.mats.keys()], b0 = mats[0], params = [], samplers = [];
    // uniform khác nhau trong họ
    const names = new Set(Object.keys(std));
    for (const k of Object.keys(props.get(b0).uniforms)) if (!TK.includes(k)) names.add(k);
    for (const k of names) {
      const get = std[k] || ((m) => props.get(m).uniforms[k] && props.get(m).uniforms[k].value);
      const V = mats.map(get);
      if (V.some((v) => v == null)) continue;
      if (V.every((v) => same(v, V[0])) && !std[k]) continue;
      const a = V.map(vec);
      if (a.some((v) => !v)) { if (V.some((v) => v.isTexture)) samplers.bad = k; continue; }
      if (std[k] && a.every((x) => x.every((v, i) => v === a[0][i]))) continue;
      params.push({ k, a, n: a[0].length });
    }
    if (samplers.bad) { fail.push('ảnh riêng ' + samplers.bad); continue; }
    for (const k of TK) if (b0[k]) { const L = mats.map((m) => layer(m[k])); samplers.push({ k, bin: L[0][0] }); params.push({ k: k + '_L', a: L.map((x) => [x[1]]), n: 1 }); }
    /* 3. gộp hình */
    let nv = 0, ni = 0;
    for (const [o, g] of G.list) { const n = o.isInstancedMesh ? o.count : 1; nv += g.attributes.position.count * n; ni += (g.index ? g.index.count : g.attributes.position.count) * n; }
    const names2 = Object.keys(G.list[0][1].attributes).filter((k) => k != 'color'), A = {};
    for (const k of names2) A[k] = new Float32Array(nv * G.list[0][1].attributes[k].itemSize);
    const col = G.vc ? new Float32Array(nv * 3).fill(1) : null, pm = new Float32Array(nv), I = new Uint32Array(ni);
    let v0 = 0, i0 = 0;
    const mw = new M4(), mi = new M4(), v = new V3(), tw = new M4();
    for (const [o, g] of G.list) {
      const N = o.isInstancedMesh ? o.count : 1, P = g.attributes.position, idx = G.mats.get(o.material), n = P.count;
      for (let q = 0; q < N; q++) {
        mw.copy(o.matrixWorld);
        if (o.isInstancedMesh) { o.getMatrixAt(q, mi); mw.multiply(mi); }
        const flip = mw.determinant() < 0;
        tw.copy(mw).invert().transpose();
        for (const k of names2) {
          const a = g.attributes[k], s = a.itemSize, D = A[k];
          for (let i = 0; i < n; i++) {
            if (k == 'position') v.fromBufferAttribute(a, i).applyMatrix4(mw), v.toArray(D, (v0 + i) * 3);
            else if (k == 'normal') v.fromBufferAttribute(a, i).transformDirection(tw), v.toArray(D, (v0 + i) * 3);
            else for (let j = 0; j < s; j++) D[(v0 + i) * s + j] = a.getComponent(i, j);
          }
        }
        if (col) {
          const a = o.material.vertexColors && g.attributes.color, ic = o.instanceColor;
          for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) col[(v0 + i) * 3 + j] = (a ? a.getComponent(i, j) : 1) * (ic ? ic.array[q * 3 + j] : 1);
        }
        pm.fill(idx, v0, v0 + n);
        const cnt = g.index ? g.index.count : n;
        for (let i = 0; i < cnt; i += 3) { const f = (z) => v0 + (g.index ? g.index.getX(z) : z); I[i0++] = f(i); I[i0++] = f(flip ? i + 2 : i + 1); I[i0++] = f(flip ? i + 1 : i + 2); }
        v0 += n;
      }
    }
    const geo = new BG();
    for (const k of names2) geo.setAttribute(k, new BA(A[k], G.list[0][1].attributes[k].itemSize));
    if (col) geo.setAttribute('color', new BA(col, 3));
    geo.setAttribute('aPM', new BA(pm, 1));
    geo.setIndex(new BA(I, 1));
    /* 4. texture tham số + vật liệu */
    let w = 0; for (const p of params) { p.at = w; w += Math.ceil(p.n / 4); if (p.n == 9) w = p.at + 3; }
    w = Math.max(1, w);
    const D = new Float32Array(w * mats.length * 4);
    params.forEach((p) => p.a.forEach((a, y) => a.forEach((x, i) => { const [t, ch] = p.n == 9 ? [Math.floor(i / 3), i % 3] : [Math.floor(i / 4), i % 4]; D[(y * w + p.at + t) * 4 + ch] = x; })));
    const mat = b0.clone();
    if (G.vc) mat.vertexColors = true;
    const pTex = { isRaw: true, w, h: mats.length, D };
    const ob = b0.onBeforeCompile;
    let err = null;
    mat.onBeforeCompile = (sh, rr) => {
      ob(sh, rr);
      sh.vertexShader = 'attribute float aPM;flat varying float vPM;\n' + rewrite(split(expand(sh.vertexShader)), 'aPM', true);
      sh.fragmentShader = 'flat varying float vPM;\n' + rewrite(split(expand(sh.fragmentShader)), 'vPM', false);
      sh.uniforms.pT = { value: pTex.tex };
      for (const s of samplers) sh.uniforms[s.k + '_A'] = { value: s.bin.tex };
    };
    const id = 'proto' + made.length;
    mat.customProgramCacheKey = () => id;
    function rewrite(src, ix, vs) {
      let head = 'uniform highp sampler2D pT;\n', init = `int pI=int(${ix}+.5);` + (vs ? 'vPM=aPM;' : '');
      for (const p of params) {
        const re = new RegExp(`uniform\\s+(?:lowp |mediump |highp )?(float|bool|vec2|vec3|vec4|mat3)\\s+${p.k}\\s*;`, 'g');
        let ty = null;
        if (/_L$/.test(p.k)) ty = 'float'; else src = src.replace(re, (_, t) => ((ty = t), ''));
        if (!ty) { if (new RegExp(`uniform[^;]*\\b${p.k}\\b`).test(src)) err = 'uniform gộp dòng: ' + p.k; continue; }
        head += `${ty} ${p.k};\n`;
        const f = (i) => `texelFetch(pT,ivec2(${p.at + i},pI),0)`;
        init += `${p.k}=` + (ty == 'mat3' ? `mat3(${f(0)}.xyz,${f(1)}.xyz,${f(2)}.xyz);` : ty == 'float' ? f(0) + '.x;' : ty == 'bool' ? f(0) + '.x>.5;' : f(0) + { vec2: '.xy;', vec3: '.xyz;', vec4: ';' }[ty]);
      }
      if (!vs) for (const s of samplers) {
        src = src.replace(new RegExp(`uniform\\s+sampler2D\\s+${s.k}\\s*;`, 'g'), '');
        head += `uniform highp sampler2DArray ${s.k}_A;\nvec4 ${s.k}_T(vec2 u){return texture(${s.k}_A,vec3(u,${s.k}_L));}\n`;
        src = src.replace(new RegExp(`texture2D\\(\\s*${s.k}\\s*,`, 'g'), `${s.k}_T(`);
        if (new RegExp(`[(,]\\s*${s.k}\\s*[,)]`).test(src)) err = 'sampler truyền vào hàm: ' + s.k;
      }
      return head + src.replace(/void main\s*\(\s*(void)?\s*\)\s*\{/, (m) => m + init);
    }
    made.push({ geo, mat, G, pTex, err: () => err, params: params.map((p) => p.k) });
    nCalls += G.list.length; nMats += mats.length; tris += ni / 3; verts += nv;
  }
  /* 5. dựng texture GL: blit từng ảnh vào lớp */
  const compile = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram();
  gl.attachShader(pr, compile(gl.VERTEX_SHADER, '#version 300 es\nout vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,0,1);}'));
  gl.attachShader(pr, compile(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;uniform sampler2D t;in vec2 u;out vec4 o;void main(){o=textureLod(t,u,0.);}'));
  gl.linkProgram(pr);
  let layers = 0, MB = 0;
  const fb = gl.createFramebuffer(), vao = gl.createVertexArray();
  const wrapTex = (glt, arr) => { const t = new Tex(); t.isDataArrayTexture = arr; t.needsUpdate = false; t.version = 0; const p = props.get(t); p.__webglTexture = glt; p.__webglInit = true; return t; };
  for (const b of Object.values(bins)) for (const [, t] of b.src.values()) if (!props.get(t).__webglTexture) r.initTexture(t);
  r.resetState();
  for (const b of Object.values(bins)) {
    const T = gl.createTexture(), lv = Math.log2(b.S) + 1, n = b.src.size;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, T);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, lv, b.srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, b.S, b.S, n);
    gl.bindVertexArray(vao); gl.useProgram(pr); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, b.S, b.S);
    for (const k of [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(k);
    gl.colorMask(true, true, true, true);
    for (const [i, t] of b.src.values()) { gl.bindTexture(gl.TEXTURE_2D, props.get(t).__webglTexture); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T, 0, i); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    const an = r.extensions.get('EXT_texture_filter_anisotropic'), P = (k, v) => gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    P(gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); P(gl.TEXTURE_MAG_FILTER, gl.LINEAR); P(gl.TEXTURE_WRAP_S, gl.REPEAT); P(gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    b.tex = wrapTex(T, true); layers += n; MB += (n * b.S * b.S * 4 * 1.33) / 1048576;
  }
  for (const x of made) {
    const T = gl.createTexture(), p = x.pTex; gl.bindTexture(gl.TEXTURE_2D, T);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, p.w, p.h, 0, gl.RGBA, gl.FLOAT, p.D);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    p.tex = wrapTex(T, false);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
  r.resetState();
  /* 6. thay vào cảnh */
  const group = [], orig = [], errs = [];
  r.debug.checkShaderErrors = true; const oe = r.debug.onShaderError; r.debug.onShaderError = (g, p, vs, fs) => { errs.push((g.getShaderInfoLog(fs) || g.getShaderInfoLog(vs) || g.getProgramInfoLog(p) || '').slice(0, 300)); };
  for (const x of made) {
    const me = new MeshC(x.geo, x.mat); me.name = 'proto-batch'; me.matrixAutoUpdate = false; me.userData.noCull = true;
    const o = x.G.list[0][0]; me.castShadow = o.castShadow || !!o.userData._ns; me.receiveShadow = o.receiveShadow; me.renderOrder = o.renderOrder;
    x.geo.computeBoundingSphere(); scene.add(me); group.push(me); for (const [q] of x.G.list) orig.push(q);
  }
  // mesh gốc: không con -> visible=false; có con (có thể là đèn: ẩn đèn = biên dịch lại mọi shader) -> chỉ bỏ khỏi lượt vẽ
  const leaf = orig.filter((o) => !o.children.length), par = orig.filter((o) => o.children.length);
  const hideOrig = (v) => { __ab.hide(leaf, v); for (const o of par) if (v) o.layers.test = () => false; else delete o.layers.test; };
  const P = (window.__proto = { group, orig, on(v) { group.forEach((m) => (m.visible = v)); if (v != P.v) { hideOrig(v); P.v = v; } }, v: false, errs });
  P.on(true);
  await __bench.wait(6000);
  r.debug.checkShaderErrors = false; r.debug.onShaderError = oe;
  return { candidates: nCalls, batches: made.length, mats: nMats, trisK: Math.round(tris / 1000), vertsK: Math.round(verts / 1000), layers, texMB: Math.round(MB), fail, rewriteErr: made.map((x) => x.err()).filter(Boolean), errs: errs.slice(0, 5), nErr: errs.length, held: group.filter((m) => !m.visible).length, skipped: why };
};
