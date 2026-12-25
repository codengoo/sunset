/* Thời tiết — hiệu ứng: bản đồ che mưa, mưa GPU, tia nước bắn, nhỏ giọt từ mái, tia chớp, cầu vồng */
import * as THREE from 'three';
import { WXU, WX_GLSL } from './weatherhook.js';
import { hAt } from './terrain.js';

/* ---------- Bản đồ che mưa: vẽ cảnh từ trên xuống (máy quay trực giao), ghi độ cao mặt trên cùng ----------
 * Bỏ qua vật trong suốt / alpha-test (nước, mây, lá, cỏ thẻ, chùm sáng) -> mái, sàn cầu, vòm hầm, nóc nhà che mưa. */
export function createOccluder(renderer, scene, { N = 1024, span = 384 } = {}) {
  const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying float vY;void main(){vec4 p=vec4(position,1.);
#ifdef USE_INSTANCING
p=instanceMatrix*p;
#endif
vec4 w=modelMatrix*p;vY=w.y;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: 'varying float vY;void main(){gl_FragColor=vec4(vY+1000.,0.,0.,1.);}',
  });
  const cam = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 0.1, 800);
  cam.up.set(0, 0, -1);
  const data = new Float32Array(N * N * 4);
  const st = { cx: 0, cz: 0, ok: false, cpu: false, t: -1e9 };
  let pend = null;
  /** gọi mỗi khung: true khi dữ liệu CPU vừa sẵn sàng */
  function poll() {
    if (!pend) return false;
    const gl = renderer.getContext(),
      s = gl.clientWaitSync(pend.sync, 0, 0);
    if (s != gl.ALREADY_SIGNALED && s != gl.CONDITION_SATISFIED) return false;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pend.buf);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(pend.buf);
    gl.deleteSync(pend.sync);
    st.dcx = pend.cx;
    st.dcz = pend.cz;
    pend = null;
    st.cpu = true;
    return true;
  }
  /** biên dịch trước mọi biến thể (instancing, khung xương…) của vật liệu ghi độ cao: cơn mưa đầu tiên không khựng */
  function prepare() {
    const kinds = new Map();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry,
        k = [o.isInstancedMesh, !!o.instanceColor, o.isSkinnedMesh, Object.keys(g.morphAttributes).join(), !!g.attributes.tangent].join('|');
      if (kinds.has(k)) return;
      const p = Object.create(o); // vật giả: hình của vật thật + vật liệu ghi độ cao
      p.material = mat;
      kinds.set(k, p);
    });
    const prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.compile({ traverse: (cb) => kinds.forEach(cb), traverseVisible() {} }, cam, scene);
    renderer.setRenderTarget(prevRT);
  }
  const hidden = [];
  function render(cx, cz, top) {
    cx = Math.round(cx / 16) * 16;
    cz = Math.round(cz / 16) * 16;
    cam.position.set(cx, top, cz);
    cam.lookAt(cx, 0, cz);
    cam.far = top + 60;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    scene.updateMatrixWorld(); // chạy trong bước cập nhật, trước bước tính ma trận của khung (frame.js)
    const t0 = performance.now();
    hidden.length = 0;
    scene.traverse((o) => {
      if (!o.visible) return;
      const m = o.material;
      const skip = o.isPoints || o.isLine || o.isSprite || (m && (Array.isArray(m) ? m.some((x) => x.transparent || x.alphaTest > 0) : m.transparent || m.alphaTest > 0 || m.userData.wxNoOcc));
      if (skip || o.userData.wxNoOcc) {
        o.visible = false;
        hidden.push(o);
      }
    });
    const prevRT = renderer.getRenderTarget(),
      prevOM = scene.overrideMaterial,
      prevCC = renderer.getClearColor(new THREE.Color()),
      prevCA = renderer.getClearAlpha();
    scene.overrideMaterial = mat;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    const t1 = performance.now();
    renderer.render(scene, cam);
    const t2 = performance.now();
    // đọc ngược bất đồng bộ (PBO + fence): không chặn khung hình; dữ liệu CPU (mép mái, mái trên đầu) có sau vài khung
    {
      const gl = renderer.getContext();
      if (pend) gl.deleteBuffer(pend.buf), gl.deleteSync(pend.sync);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, data.byteLength, gl.STREAM_READ);
      gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      pend = { buf, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), cx, cz };
      gl.flush();
    }
    st.ms = [t1 - t0, t2 - t1].map(Math.round);
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevCC, prevCA);
    scene.overrideMaterial = prevOM;
    for (const o of hidden) o.visible = true;
    st.cx = cx;
    st.cz = cz;
    st.ok = true;
    WXU.wxOcc.value = rt.texture;
    WXU.wxOccM.value.set(cx, cz, 1 / span, 1);
  }
  /** độ cao mặt che phía trên (x,z); null nếu ngoài bản đồ / trống */
  function at(x, z) {
    if (!st.cpu) return null;
    const i = Math.floor(((x - st.dcx) / span + 0.5) * N),
      j = Math.floor(((st.dcz - z) / span + 0.5) * N);
    if (i < 0 || j < 0 || i >= N || j >= N) return null;
    const v = data[(j * N + i) * 4];
    return v < 1 ? null : v - 1000;
  }
  /** mép mái: ô cao hơn mặt đất ≥1.3m kề ô thấp hơn ≥1m mà ô thấp là mặt đất/sàn -> điểm nhỏ giọt (giọt rơi xuống ô thấp) */
  function eaves(max = 900) {
    const out = [],
      cell = span / N;
    const H = (i, j) => {
      const v = data[(j * N + i) * 4];
      return v < 1 ? -1e4 : v - 1000;
    };
    for (let j = 2; j < N - 2; j += 1)
      for (let i = 2; i < N - 2; i += 1) {
        const h = H(i, j);
        if (h < -100) continue;
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const hn = H(i + di, j + dj);
          if (hn < -100 || h - hn < 1.0) continue;
          // ô bên trong mái cũng phải cao (không phải mép một cột / lan can mảnh)
          if (H(i - di, j - dj) < h - 0.6) continue;
          const x = st.dcx + ((i + 0.5 + di * 0.5) / N - 0.5) * span,
            z = st.dcz - ((j + 0.5 + dj * 0.5) / N - 0.5) * span;
          const g = Math.max(hAt(x, z), -1);
          if (h - g < 1.3 || hn - g > 0.6) continue; // vách địa hình / bậc đá: bỏ
          out.push([x + (Math.random() - 0.5) * cell, h - 0.04, z + (Math.random() - 0.5) * cell, Math.max(hn, 0.02)]);
        }
      }
    // trộn rồi cắt bớt
    for (let k = out.length - 1; k > 0; k--) {
      const r = Math.floor(Math.random() * (k + 1));
      [out[k], out[r]] = [out[r], out[k]];
    }
    return out.slice(0, max);
  }
  return { prepare, render, poll, at, eaves, st, span, tex: rt.texture };
}

/* ---------- Mưa: hạt dạng vệt (kéo theo vận tốc) quanh máy quay, nghiêng theo gió, tắt dưới mái / trong hầm ---------- */
const DROP_VS = `${WX_GLSL}
attribute vec4 aSeed;attribute vec2 aC;uniform vec3 uCam,uVel;uniform float uT,uR,uH,uK,uLen,uSp;
varying vec2 vC;varying float vA;
void main(){float sp=uSp*(.8+.4*aSeed.w);vec3 vel=vec3(uVel.x,-sp,uVel.z);
 vec3 box=vec3(2.*uR,uH,2.*uR),base=uCam-vec3(uR,uH*.55,uR);
 vec3 p=base+mod(aSeed.xyz*box+vel*uT-base,box);
 float on=step(aSeed.w,uK);if(p.y<wxOccH(p.xz)+.03||p.y<-.05)on=0.;
 vec3 ax=normalize(vel),toC=cameraPosition-p;float d=length(toC);
 vec3 sd=normalize(cross(ax,toC/max(d,1e-3)));
 float w=max(.0035,d*.0011),len=sp*uLen*(.7+.6*fract(aSeed.w*37.));
 vec3 wp=p+sd*aC.x*w+ax*aC.y*len;
 vC=aC;vA=on*smoothstep(.4,1.6,d)*(1.-smoothstep(uR*.7,uR,length(p.xz-uCam.xz)))*min(1.,.0035/w*1.6+.25);
 gl_Position=on>.5?projectionMatrix*viewMatrix*vec4(wp,1.):vec4(2.,2.,2.,1.);}`;
const DROP_FS = `uniform vec3 uCol;uniform float uA;varying vec2 vC;varying float vA;
void main(){float a=(1.-vC.x*vC.x)*smoothstep(-1.,-.4,vC.y)*smoothstep(1.,.2,vC.y)*vA*uA;if(a<.003)discard;gl_FragColor=vec4(uCol,a);}`;

function quads(n, seed) {
  const C = new Float32Array(n * 8),
    S = new Float32Array(n * 16),
    I = new Uint32Array(n * 6);
  let s = seed;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const cs = [-1, -1, 1, -1, 1, 1, -1, 1];
  for (let i = 0; i < n; i++) {
    const a = rnd(),
      b = rnd(),
      c = rnd(),
      d = rnd();
    for (let k = 0; k < 4; k++) {
      C.set([cs[k * 2], cs[k * 2 + 1]], (i * 4 + k) * 2);
      S.set([a, b, c, d], (i * 4 + k) * 4);
    }
    I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aC', new THREE.BufferAttribute(C, 2));
  g.setAttribute('aSeed', new THREE.BufferAttribute(S, 4));
  // position giả (bắt buộc cho three), hình bao rất lớn: không bao giờ bị loại khỏi khung nhìn
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  return g;
}

export function createRain(scene, count) {
  const U = {
    ...WXU,
    uCam: { value: new THREE.Vector3() },
    uVel: { value: new THREE.Vector3() },
    uT: { value: 0 },
    uR: { value: 34 },
    uH: { value: 34 },
    uK: { value: 0 },
    uLen: { value: 0.045 },
    uSp: { value: 9 },
    uCol: { value: new THREE.Color(0.6, 0.65, 0.7) },
    uA: { value: 0.32 },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: DROP_VS, fragmentShader: DROP_FS, transparent: true, depthWrite: false, fog: false });
  mat.userData.wxNoOcc = true;
  let mesh = new THREE.Mesh(quads(count, 11), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.wxNoOcc = true;
  scene.add(mesh);
  return {
    U,
    mesh,
    setCount(n) {
      mesh.geometry.dispose();
      mesh.geometry = quads(n, 11);
    },
  };
}

/* ---------- Tia nước bắn khi hạt chạm mặt (mái, đất, mặt biển): vương miện nhỏ nở rồi tan ---------- */
const SPL_VS = `${WX_GLSL}
attribute vec4 aSeed;attribute vec2 aC;uniform vec3 uCam;uniform float uT,uR,uK;varying vec2 vC;varying float vA,vL;
void main(){float rate=2.6+aSeed.z*2.;float ct=uT*rate+aSeed.w*9.;float cyc=floor(ct),l=fract(ct);
 vec2 h=vec2(wxH(aSeed.xy*91.+cyc),wxH(aSeed.yx*57.+cyc*1.7))-.5;
 vec2 xz=uCam.xz+h*2.*uR;float y=max(wxOccH(xz),.0);float on=step(aSeed.w,uK)*step(-9e3,wxOccH(xz))*step(l,.32);
 l/=.32;vec3 toC=cameraPosition-vec3(xz.x,y,xz.y);float d=length(toC);vec3 sd=normalize(cross(vec3(0.,1.,0.),toC));
 float s=.03+.08*l;vec3 wp=vec3(xz.x,y+.01,xz.y)+sd*aC.x*s+vec3(0.,1.,0.)*(aC.y*.5+.5)*s*.9;
 vC=aC;vL=l;vA=on*(1.-smoothstep(uR*.6,uR,d));
 gl_Position=vA>0.?projectionMatrix*viewMatrix*vec4(wp,1.):vec4(2.,2.,2.,1.);}`;
const SPL_FS = `uniform vec3 uCol;uniform float uA;varying vec2 vC;varying float vA,vL;
void main(){vec2 p=vec2(vC.x,vC.y*.5+.5);float r=length(vec2(p.x,(p.y-.1)*1.3));
 float crown=smoothstep(.2,.0,abs(r-.55-.25*vL))*smoothstep(1.,.25,p.y);float a=crown*(1.-vL)*vA*uA;if(a<.004)discard;gl_FragColor=vec4(uCol,a);}`;
export function createSplash(scene, count) {
  const U = { ...WXU, uCam: { value: new THREE.Vector3() }, uT: { value: 0 }, uR: { value: 16 }, uK: { value: 0 }, uCol: { value: new THREE.Color() }, uA: { value: 0.32 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: SPL_VS, fragmentShader: SPL_FS, transparent: true, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(quads(count, 23), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.wxNoOcc = true;
  scene.add(mesh);
  return { U, mesh };
}

/* ---------- Nhỏ giọt từ mép mái: mỗi điểm một chuỗi giọt rơi tự do xuống đất ---------- */
const DRIP_VS = `attribute vec4 aP;attribute vec4 aQ;attribute vec2 aC;uniform float uT,uK;varying vec2 vC;varying float vA;
void main(){float fallT=sqrt(2.*max(aP.y-aQ.x,.05)/9.81),per=aQ.y+fallT;float ct=uT/per+aQ.z;float t=fract(ct)*per;
 float on=step(aQ.w,uK)*step(t,fallT);float v=9.81*t;float y=aP.y-.5*9.81*t*t;
 vec3 p=vec3(aP.x,y,aP.z),toC=cameraPosition-p;float d=length(toC);vec3 sd=normalize(cross(vec3(0.,1.,0.),toC));
 float w=max(.006,d*.0011),len=.02+v*.03;vec3 wp=p+sd*aC.x*w+vec3(0.,1.,0.)*aC.y*len;
 vC=aC;vA=on*(1.-smoothstep(25.,45.,d));gl_Position=vA>0.?projectionMatrix*viewMatrix*vec4(wp,1.):vec4(2.,2.,2.,1.);}`;
export function createDrips(scene) {
  const U = { uT: { value: 0 }, uK: { value: 0 }, uCol: { value: new THREE.Color() }, uA: { value: 0.7 } };
  const mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: DRIP_VS, fragmentShader: DROP_FS, transparent: true, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.userData.wxNoOcc = true;
  scene.add(mesh);
  function set(pts) {
    const n = pts.length,
      P = new Float32Array(n * 16),
      Q = new Float32Array(n * 16),
      C = new Float32Array(n * 8),
      I = new Uint32Array(n * 6);
    const cs = [-1, -1, 1, -1, 1, 1, -1, 1];
    pts.forEach(([x, y, z, y1], i) => {
      const per = 0.35 + Math.random() * 1.4,
        ph = Math.random(),
        k = Math.random();
      for (let c = 0; c < 4; c++) {
        P.set([x, y, z, 0], (i * 4 + c) * 4);
        Q.set([y1, per, ph, k], (i * 4 + c) * 4);
        C.set([cs[c * 2], cs[c * 2 + 1]], (i * 4 + c) * 2);
      }
      I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('aP', new THREE.BufferAttribute(P, 4));
    g.setAttribute('aQ', new THREE.BufferAttribute(Q, 4));
    g.setAttribute('aC', new THREE.BufferAttribute(C, 2));
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    mesh.geometry.dispose();
    mesh.geometry = g;
  }
  return { U, mesh, set };
}

/* ---------- Tia chớp: đường gấp khúc chia đôi ngẫu nhiên + nhánh, dải quay về máy quay, sáng HDR (bloom) ---------- */
export function createBolt(scene) {
  const core = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 9.5, 14), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.55, 0.9), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
  const grp = new THREE.Group();
  grp.userData.wxNoOcc = true;
  grp.visible = false;
  scene.add(grp);
  const meshes = [];
  function path(a, b, rough, depth, out) {
    // chia đôi đệ quy, lệch ngang tỉ lệ độ dài
    let pts = [a, b];
    for (let d = 0; d < depth; d++) {
      const np = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1],
          q = pts[i],
          L = p.distanceTo(q),
          m = p.clone().lerp(q, 0.4 + Math.random() * 0.2);
        m.x += (Math.random() - 0.5) * L * rough;
        m.z += (Math.random() - 0.5) * L * rough;
        m.y += (Math.random() - 0.5) * L * rough * 0.3;
        np.push(m, q);
      }
      pts = np;
    }
    out.push(pts);
    return pts;
  }
  function ribbon(pts, w, cam) {
    const pos = [],
      idx = [],
      toC = new THREE.Vector3(),
      t = new THREE.Vector3(),
      sd = new THREE.Vector3();
    pts.forEach((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)],
        r = pts[Math.max(i - 1, 0)];
      t.subVectors(q, r).normalize();
      toC.subVectors(cam.position, p).normalize();
      sd.crossVectors(t, toC).normalize().multiplyScalar(w * (1 - (0.5 * i) / pts.length));
      pos.push(p.x - sd.x, p.y - sd.y, p.z - sd.z, p.x + sd.x, p.y + sd.y, p.z + sd.z);
      if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }
  /** đánh một tia từ chân mây xuống điểm (x,z) */
  function strike(x, z, cam) {
    for (const m of meshes) {
      grp.remove(m);
      m.geometry.dispose();
    }
    meshes.length = 0;
    const g = Math.max(hAt(x, z), 0),
      top = new THREE.Vector3(x + (Math.random() - 0.5) * 900, 1900, z + (Math.random() - 0.5) * 900),
      bot = new THREE.Vector3(x, g, z);
    const dist = cam.position.distanceTo(bot),
      W = Math.max(1.2, dist * 0.0016);
    const lines = [];
    const main = path(top, bot, 0.55, 8, lines);
    const nb = 3 + Math.floor(Math.random() * 5);
    for (let k = 0; k < nb; k++) {
      const s = main[Math.floor(Math.random() * main.length * 0.7)],
        L = 200 + Math.random() * 700,
        e = s.clone().add(new THREE.Vector3((Math.random() - 0.5) * L, -L * (0.5 + Math.random() * 0.6), (Math.random() - 0.5) * L));
      e.y = Math.max(e.y, g + 30);
      path(s, e, 0.6, 6, lines);
    }
    lines.forEach((pts, k) => {
      const w = k ? W * 0.45 : W;
      const a = new THREE.Mesh(ribbon(pts, w, cam), core),
        b = new THREE.Mesh(ribbon(pts, w * 9, cam), glow);
      a.frustumCulled = b.frustumCulled = false;
      a.renderOrder = b.renderOrder = 3;
      meshes.push(a, b);
      grp.add(a, b);
    });
    return dist;
  }
  return {
    strike,
    set(k) {
      grp.visible = k > 0.02;
      core.opacity = Math.min(1, k);
      glow.opacity = Math.min(1, k) * 0.6;
    },
  };
}

/* ---------- Cầu vồng: vòm trời bán kính 6 km theo máy quay; cung chính 40.5–42.4°, cung phụ 50–53.5° (màu đảo), dải Alexander tối ---------- */
export function createRainbow(scene) {
  const U = { anti: { value: new THREE.Vector3(0, -1, 0) }, uK: { value: 0 }, uCol: { value: new THREE.Color(1, 1, 1) }, uT: WXU.wxT };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(6000, 96, 48),
    new THREE.ShaderMaterial({
      uniforms: U,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      vertexShader: 'varying vec3 vD;void main(){vec4 w=modelMatrix*vec4(position,1.);vD=w.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `uniform vec3 anti,uCol;uniform float uK,uT;varying vec3 vD;
 float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
 vec3 spec(float t){return vec3(exp(-pow((t-.86)*4.2,2.))+.35*exp(-pow((t-.05)*5.,2.)),exp(-pow((t-.52)*4.6,2.)),exp(-pow((t-.18)*4.4,2.)));}
 void main(){vec3 d=normalize(vD);float a=degrees(acos(clamp(dot(d,anti),-1.,1.)));
  vec3 c=vec3(0.);
  float t1=(a-40.4)/2.1;if(t1>-.3&&t1<1.3)c+=spec(t1)*smoothstep(-.3,.1,t1)*smoothstep(1.3,.95,t1);
  float t2=(53.6-a)/3.4;if(t2>-.3&&t2<1.3)c+=spec(t2)*smoothstep(-.3,.1,t2)*smoothstep(1.3,.95,t2)*.32;
  c+=vec3(.09)*smoothstep(40.6,30.,a)*smoothstep(10.,30.,a);
  float lon=atan(d.x,d.z);float patchy=.55+.6*ns(vec2(lon*3.,uT*.01));
  float h=smoothstep(-.005,.05,d.y)*(.6+.4*smoothstep(.45,.05,d.y));
  gl_FragColor=vec4(c*uCol*uK*h*patchy,1.);}`,
    }),
  );
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.userData.wxNoOcc = true;
  mesh.visible = false;
  scene.add(mesh);
  return { mesh, U };
}
