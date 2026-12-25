/* BẢN THỬ (giai đoạn 0) — so bộ dựng hình trên CÙNG nội dung thật: gom mọi mesh lượt chính đang vẽ ở góc hiện tại
 * (đúng hình, ma trận, ảnh, instance), bỏ mọi đoạn vá shader (onBeforeCompile / ShaderMaterial -> vật liệu chuẩn) rồi dựng lại bằng
 * three bản khác. Đèn: mặt trời + bóng 4096, hemisphere, 11 đèn điểm như cảnh. Chỉ lượt bóng + lượt chính (không phản chiếu, không hậu kỳ). */
window.__cap = async function () {
  const r = __sx.renderer, f = r.renderBufferDirect, S = new Set();
  r.renderBufferDirect = function (cam, s, g, m, o) { if (cam === __sx.camera && r.getRenderTarget() && r.getRenderTarget().width == 1600) S.add(o); return f.apply(this, arguments); };
  await __bench.wait(1500); r.renderBufferDirect = f;
  r.setAnimationLoop(null); await __bench.wait(500);
  let custom = 0; for (const o of S) for (const m of [].concat(o.material)) if (m.isShaderMaterial || m._wxObc) custom++;
  window.__capS = [...S]; return { objects: S.size, vatLieuCoVa: custom };
};
window.__cmp = async function (url, kind, opt = {}) {
  const T = await import(url);
  document.getElementById('cmp')?.remove();
  const cv = document.createElement('canvas'); cv.id = 'cmp'; cv.width = 1600; cv.height = 900; cv.style.cssText = 'position:fixed;inset:0;width:1600px;height:900px;z-index:9999'; document.body.appendChild(cv);
  const R = kind == 'webgpu' ? new T.WebGPURenderer({ canvas: cv, antialias: false, forceWebGL: !!opt.forceWebGL }) : new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
  const errs = []; if (R.init) await R.init();
  R.setPixelRatio(1); R.setSize(1600, 900, false); R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 0.5; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), root = opt.bundle ? new T.BundleGroup() : new T.Group(); scene.add(root); scene.background = new T.Color(0x88aacc); scene.fog = new T.FogExp2(0xaabbcc, 0.0002);
  const gm = new Map(), mm = new Map(), tm = new Map();
  const tex = (t) => { if (!t || !t.image) return null; if (tm.has(t)) return tm.get(t); let n;
    if (t.isCompressedTexture) { if (!t.mipmaps || !t.mipmaps.length || !t.mipmaps[0].data || t.mipmaps[0].width < 4) return null; n = new T.CompressedTexture(t.mipmaps, t.image.width, t.image.height, t.format, t.type); }
    else if (t.isDataTexture) { n = new T.DataTexture(t.image.data, t.image.width, t.image.height, t.format, t.type); n.generateMipmaps = t.generateMipmaps; }
    else { n = new T.Texture(t.image); n.flipY = t.flipY; }
    n.wrapS = t.wrapS; n.wrapT = t.wrapT; n.magFilter = t.magFilter; n.minFilter = t.minFilter; n.anisotropy = t.anisotropy; n.repeat.copy(t.repeat); n.offset.copy(t.offset); n.colorSpace = t.colorSpace; n.channel = t.channel; n.needsUpdate = true; tm.set(t, n); return n; };
  const mat = (m) => { if (mm.has(m)) return mm.get(m); let n;
    if (m.isMeshStandardMaterial) { n = new T.MeshStandardMaterial({ roughness: m.roughness, metalness: m.metalness, side: m.side, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, vertexColors: m.vertexColors, depthWrite: m.depthWrite, flatShading: m.flatShading, forceSinglePass: true }); n.color.setRGB(m.color.r, m.color.g, m.color.b); n.emissive.setRGB(m.emissive.r, m.emissive.g, m.emissive.b); n.emissiveIntensity = m.emissiveIntensity; for (const k of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap', 'emissiveMap', 'alphaMap']) { const x = tex(m[k]); if (x) n[k] = x; } if (n.normalMap) n.normalScale.copy(m.normalScale); }
    else n = new T.MeshBasicMaterial({ color: 0x336677, side: m.side, transparent: m.transparent, opacity: m.transparent ? 0.3 : 1, depthWrite: m.depthWrite, forceSinglePass: true });
    mm.set(m, n); return n; };
  const geo = (g) => { if (gm.has(g)) return gm.get(g); const n = new T.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'uv1', 'color']) { const a = g.attributes[k]; if (!a) continue; const arr = a.isInterleavedBufferAttribute || a.array.constructor != Float32Array ? Float32Array.from({ length: a.count * a.itemSize }, (_, i) => a[['getX', 'getY', 'getZ', 'getW'][i % a.itemSize]](Math.floor(i / a.itemSize))) : a.array; n.setAttribute(k, new T.BufferAttribute(arr, a.itemSize)); } if (g.index) n.setIndex(new T.BufferAttribute(g.index.array.constructor == Uint8Array ? Uint16Array.from(g.index.array) : g.index.array, 1)); if (g.drawRange.count != Infinity) n.setDrawRange(g.drawRange.start, g.drawRange.count); n.boundingSphere = g.boundingSphere ? new T.Sphere(new T.Vector3().copy(g.boundingSphere.center), g.boundingSphere.radius) : null; gm.set(g, n); return n; };
  let tris = 0;
  for (const o of __capS) {
    if (!o.geometry.attributes.position || !o.isMesh || (o.isInstancedMesh && !o.count)) continue;
    const M = Array.isArray(o.material) ? o.material.map(mat) : mat(o.material), g = geo(o.geometry); let n;
    if (Array.isArray(M)) g.groups = o.geometry.groups;
    if (o.isInstancedMesh) { n = new T.InstancedMesh(g, M, o.count); n.instanceMatrix = new T.InstancedBufferAttribute(o.instanceMatrix.array.slice(0, o.count * 16), 16); if (o.instanceColor) n.instanceColor = new T.InstancedBufferAttribute(Float32Array.from(o.instanceColor.array.slice(0, o.count * 3)), 3); }
    else n = new T.Mesh(g, M);
    n.matrixAutoUpdate = false; n.matrix.fromArray(o.matrixWorld.elements); n.castShadow = o.castShadow; n.receiveShadow = o.receiveShadow; n.frustumCulled = o.frustumCulled; n.renderOrder = o.renderOrder;
    root.add(n); tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  }
  __sx.scene.traverse((L) => { if (!L.isLight) return; let n; if (L.isDirectionalLight) { n = new T.DirectionalLight(0xffffff, 3); n.castShadow = !opt.noShadow; n.shadow.mapSize.set(4096, 4096); const a = L.shadow.camera, b = n.shadow.camera; for (const k of ['left', 'right', 'top', 'bottom', 'near', 'far']) b[k] = a[k]; b.updateProjectionMatrix(); n.shadow.bias = -0.0004; n.shadow.normalBias = 0.2; n.position.copy(L.position); n.target.position.copy(L.target.position); scene.add(n.target); } else if (L.isHemisphereLight) n = new T.HemisphereLight(0xbcd4ff, 0x3a3020, 1.2); else if (L.isPointLight && L.userData.pool) { n = new T.PointLight(0xffffff, 0, 1, 2); n.position.set(0, -1e4, 0); } if (n) scene.add(n); });
  const c0 = __sx.camera, cam = new T.PerspectiveCamera(c0.fov, 16 / 9, c0.near, c0.far); cam.position.copy(c0.position); cam.quaternion.copy(c0.quaternion); cam.updateMatrixWorld();
  const t0 = performance.now(); let err = null, first = 0;
  try { if (R.compileAsync && !opt.noPre) await R.compileAsync(scene, cam).catch((e) => (err = 'compile ' + e.message)); R.render(scene, cam); if (kind == 'webgpu') await R.backend.device?.queue?.onSubmittedWorkDone(); else R.getContext().finish(); } catch (e) { err = String(e.stack).slice(0, 400); }
  first = performance.now() - t0;
  let js = 0, n = 0; const ax = new T.Vector3(0, 1, 0), base = cam.position.clone();
  const step = async (ms) => { js = 0; n = 0; const a = performance.now(); let b = a; while (b - a < ms) { await new Promise((q) => requestAnimationFrame(q)); const x = performance.now(); cam.position.x = base.x + Math.sin(x / 700) * 3; cam.updateMatrixWorld(); R.render(scene, cam); js += performance.now() - x; n++; b = performance.now(); } return (b - a) / n; };
  if (!err) await step(2500); const ms = err ? 0 : await step(3500);
  const inf = R.info.render; const out = { bản: T.REVISION, kind, backend: R.backend ? R.backend.constructor.name : 'WebGLRenderer', opt, ms: +ms.toFixed(1), js: +(js / n).toFixed(1), calls: inf.drawCalls ?? inf.calls, trisM: +((inf.triangles || 0) / 1e6).toFixed(1), sceneTrisM: +(tris / 1e6).toFixed(1), prog: R.info.programs ? R.info.programs.length : undefined, mats: mm.size, firstMs: Math.round(first), err };
  window.__cmpR = R; if (!opt.keep) { R.setAnimationLoop?.(null); try { R.dispose(); } catch {} }
  return out;
};
