/* Bơi + lặn ở các điểm lặn (Hòn Ngọc, nam đảo chính):
 *  - đi bộ ra chỗ nước sâu trong vùng lặn -> bơi trên mặt nước; C / Ctrl lặn xuống, Space nổi lên, WASD bơi theo hướng nhìn,
 *    Shift bơi nhanh; giới hạn độ sâu, thanh dưỡng khí (hết thì tự nổi), lên bờ tự về đi bộ
 *  - dưới nước: hậu kỳ theo độ sâu (hấp thụ đỏ trước, sương xanh, tối dần), caustics chiếu trên mặt hướng lên,
 *    tia sáng god rays xuyên mặt nước (dò tia theo hướng nắng khúc xạ), mặt nước nhìn từ dưới có cửa sổ Snell
 *    (trong góc tới hạn thấy trời, ngoài phản xạ toàn phần), bọt khí thở ra
 *  - rạn san hô / sinh vật / xác tàu chỉ dựng khi lại gần lần đầu, chỉ vẽ khi ở dưới nước hoặc gần */
import * as THREE from 'three';
import { moving } from './frame.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { DIVE_SITES, MAX_DEPTH, diveSiteAt, floorAt, seaLevel, waveY } from './divesite.js';
import { GERST, polarGrid } from './water.js';
import { loadModels } from './props.js';
import { WIND } from './util.js';
import { swimCollide } from './swimcols.js';

const AIR_S = 150, // giây dưỡng khí dưới nước
  BODY = 0.35,
  SWIM = 1.25,
  SWIM_FAST = 2.4,
  EYE_UP = 0.32; // mắt trên mặt nước khi bơi nổi

/* ---------------- mặt nước nhìn từ dưới lên ---------------- */
function underSurface(water) {
  const wu = water.material.uniforms,
    U = {
      uSea: { value: 0 },
      uT: WIND,
      tNorm: wu.normalSampler,
      uSunDir: wu.sunDirection,
      uSunCol: { value: new THREE.Color() },
      uHor: { value: new THREE.Color() },
      uSky: { value: new THREE.Color() },
      uDeep: { value: new THREE.Color() },
    };
  for (const k of ['gW', 'gQ', 'gT', 'gCount', 'gAmp', 'gSea', 'gHM', 'gOrg', 'gSpan', 'gHM2', 'gOrg2', 'gSpan2', 'gCam']) U[k] = wu[k];
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.DoubleSide,
    vertexShader: `${GERST}uniform float uSea;varying vec3 vW,vN;
 void main(){vec4 wp=modelMatrix*vec4(position,1.);float gf=gFade(wp.xz);vec3 gn;wp.xyz+=gerst(wp.xz,gf,gn);wp.y+=uSea;
  vW=wp.xyz;vN=normalize(gn);gl_Position=projectionMatrix*viewMatrix*wp;}`,
    fragmentShader: `uniform sampler2D tNorm;uniform float uT;uniform vec3 uSunDir,uSunCol,uHor,uSky,uDeep;varying vec3 vW,vN;
 void main(){vec3 V=normalize(vW-cameraPosition);vec2 uv=vW.xz*.09;
  vec3 a=texture2D(tNorm,uv+uT*vec2(.021,.013)).xzy*2.-1.,b=texture2D(tNorm,uv*2.7-uT*vec2(.017,.026)).xzy*2.-1.;
  vec3 N=normalize(vN+vec3(a.x+b.x*.7,0.,a.z+b.z*.7)*.5);
  vec2 q=vW.xz*.55;float c1=sin(q.x+sin(q.y*.83+uT*1.1)*1.5)*sin(q.y*1.13+sin(q.x*.71-uT*.9)*1.5);float cl=pow(1.-abs(c1),6.);
  if(dot(N,V)<0.)N=-N; // pháp tuyến hướng lên (cùng phía tia nhìn từ dưới)
  float ci=abs(dot(V,N));vec3 R=refract(V,-N,1.333);if(dot(R,R)<1e-4)R=normalize(vec3(V.x,.02,V.z));
  // cửa sổ Snell: chuyển mềm quanh góc tới hạn (cos≈.661) để không thành mảng cắt sắc
  float w=smoothstep(.6,.76,ci);
  float up=clamp(R.y,0.,1.);vec3 sky=mix(uHor,uSky,pow(up,.55));
  float sd=max(dot(R,normalize(uSunDir)),0.);sky+=uSunCol*(pow(sd,900.)*60.+pow(sd,40.)*1.2+pow(sd,6.)*.25);
  float ct=sqrt(max(0.,1.-1.777*(1.-ci*ci)));float rs=(1.333*ci-ct)/(1.333*ci+ct+1e-4),rp=(ci-1.333*ct)/(ci+1.333*ct+1e-4),F=clamp(.5*(rs*rs+rp*rp),0.,1.);
  vec3 tir=uDeep*(.55+.25*cl);
  vec3 win=sky*(1.-F)*(.85+.45*cl)+uDeep*F*.8;
  vec3 col=mix(tir,win,w)+uHor*.25*w*(1.-w)*4.*(.6+.4*cl);
  gl_FragColor=vec4(col,1.);}`,
  });
  const m = new THREE.Mesh(polarGrid(140, 160), mat);
  m.rotation.x = -Math.PI / 2;
  m.frustumCulled = false;
  m.visible = false;
  m.renderOrder = -1;
  m.name = 'underSurface';
  return { mesh: m, U };
}

/* ---------------- hậu kỳ dưới nước ---------------- */
const UW_FS = `uniform sampler2D tDiffuse,tDepth;uniform mat4 pInv,camW;uniform vec3 camPos,uSunR,uSunC,uWater,uSig;uniform float uSea,uT,uCaus,uRay;varying vec2 vUv;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
vec3 wpos(vec2 uv,float d){vec4 p=pInv*vec4(uv*2.-1.,d*2.-1.,1.);p/=p.w;return (camW*vec4(p.xyz,1.)).xyz;}
float caus(vec2 p,float t){vec2 q=p*1.1,q2=p*1.9+vec2(3.1,-1.7);
 float c1=sin(q.x+sin(q.y*.83+t*.9)*1.4)*sin(q.y*1.13+sin(q.x*.71-t*.8)*1.4);
 float c2=sin(q2.x+sin(q2.y*.9-t*1.1)*1.3)*sin(q2.y*1.07+sin(q2.x*.77+t*.7)*1.3);
 return pow(1.-abs(c1),7.)*.65+pow(1.-abs(c2),7.)*.45;}
float shaft(vec2 q,float t){float n=n2(q*.3+vec2(t*.05,t*.031))*.65+n2(q*.83-vec2(t*.04,-t*.06))*.35;return smoothstep(.42,.78,n);}
void main(){vec2 uv=vUv+vec2(sin(vUv.y*23.+uT*1.6),cos(vUv.x*17.+uT*1.25))*.0011;
 vec3 c=texture2D(tDiffuse,uv).rgb;float d=texture2D(tDepth,uv).r;bool sky=d>=.99999;
 vec3 P=sky?camPos+normalize(wpos(uv,.5)-camPos)*300.:wpos(uv,d);
 vec3 ray=P-camPos;float dist=length(ray);vec3 rd=ray/max(dist,1e-4);
 if(!sky){
  float dP=max(0.,uSea-P.y);
  vec3 N=normalize(cross(dFdx(P),dFdy(P)));if(dot(N,rd)>0.)N=-N;
  float up=clamp(N.y,0.,1.);
  vec2 e=P.xz+uSunR.xz/uSunR.y*dP;
  float cs=caus(e,uT*1.3)*uCaus*smoothstep(.15,.6,up)*exp(-dP*.05)*smoothstep(.05,.6,dP);
  c*=exp(-uSig*dP*.55)*(1.+cs);
 }
 vec3 T=exp(-uSig*dist);
 float camD=max(0.,uSea-camPos.y);
 vec3 S=uWater*exp(-uSig*camD*.7)*(.55+.45*smoothstep(-.6,.9,rd.y))*(1.+.8*pow(max(rd.y,0.),3.));
 c=c*T+S*(1.-T);
 if(uRay>0.){float L=min(dist,32.),dl=L/float(RSTEPS),j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uT*7.1),acc=0.;
  for(int i=0;i<RSTEPS;i++){float t=(float(i)+j)*dl;vec3 X=camPos+rd*t;float dx=uSea-X.y;if(dx<.05)continue;
   acc+=shaft(X.xz+uSunR.xz/uSunR.y*dx,uT)*exp(-dx*.075)*exp(-t*.07);}
  float ph=.55+.45*pow(max(dot(rd,-uSunR),0.),4.);
  c+=uSunC*acc*dl*uRay*ph;}
 gl_FragColor=vec4(c,1.);}`;

class DepthGrab extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    this.tex = null;
  }
  render(renderer, writeBuffer, readBuffer) {
    this.tex = readBuffer.depthTexture;
  }
}
class UnderwaterPass extends Pass {
  constructor(cam, grab) {
    super();
    this.cam = cam;
    this.grab = grab;
    this.enabled = false;
    this.u = {
      tDiffuse: { value: null },
      tDepth: { value: null },
      pInv: { value: new THREE.Matrix4() },
      camW: { value: new THREE.Matrix4() },
      camPos: { value: new THREE.Vector3() },
      uSunR: { value: new THREE.Vector3(0, -1, 0) },
      uSunC: { value: new THREE.Color() },
      uWater: { value: new THREE.Color() },
      uSig: { value: new THREE.Vector3(0.16, 0.062, 0.05) },
      uSea: { value: 0 },
      uT: WIND,
      uCaus: { value: 1 },
      uRay: { value: 1 },
    };
    this.setSteps(20);
    this.quad = new FullScreenQuad(this.mat);
    this.needsSwap = false;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { t: { value: null } },
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform sampler2D t;varying vec2 vUv;void main(){gl_FragColor=texture2D(t,vUv);}',
    });
    this.copy = new FullScreenQuad(this.copyMat);
  }
  setSteps(n) {
    if (this.steps == n) return;
    this.steps = n;
    if (this.mat) this.mat.dispose();
    this.mat = new THREE.ShaderMaterial({
      defines: { RSTEPS: n },
      uniforms: this.u,
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: UW_FS,
    });
    if (this.quad) this.quad.material = this.mat;
  }
  render(renderer, writeBuffer, readBuffer) {
    const u = this.u;
    u.tDiffuse.value = readBuffer.texture;
    u.tDepth.value = this.grab.tex;
    u.pInv.value.copy(this.cam.projectionMatrixInverse);
    u.camW.value.copy(this.cam.matrixWorld);
    u.camPos.value.copy(this.cam.position);
    // vẽ vào bộ đệm riêng rồi chép lại readBuffer: bộ đệm kia đang gắn chính depth của cảnh (không được vừa đọc vừa gắn)
    const rt = this.rt;
    if (rt.width != readBuffer.width || rt.height != readBuffer.height) rt.setSize(readBuffer.width, readBuffer.height);
    renderer.setRenderTarget(rt);
    this.quad.render(renderer);
    this.copyMat.uniforms.t.value = rt.texture;
    this.copy.material = this.copyMat;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.copy.render(renderer);
  }
}

/* ---------------- bọt khí ---------------- */
function bubbles(N = 320) {
  const pos = new Float32Array(N * 3),
    size = new Float32Array(N),
    life = new Float32Array(N).fill(-1),
    vel = new Float32Array(N),
    seed = new Float32Array(N).map(() => Math.random() * 100);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 }, uLight: { value: 1 } },
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute float size;uniform float uScale;varying float vA;
 void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vA=step(.001,size);gl_PointSize=size*uScale/max(.2,-mv.z);gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `uniform float uLight;varying float vA;void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q);if(r>1.||vA<.5)discard;
 float rim=smoothstep(.55,.95,r)*(1.-smoothstep(.95,1.,r)),hi=smoothstep(.35,.0,length(q-vec2(-.35,-.38)));
 gl_FragColor=vec4(vec3(.75,.92,1.)*uLight*(rim*.9+hi*1.6)+.03,rim*.55+hi*.7+.06);}`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 4;
  pts.visible = false;
  let next = 0;
  return {
    pts,
    mat,
    emit(p, n, spread = 0.05, sMin = 0.004, sMax = 0.014) {
      for (let k = 0; k < n; k++) {
        const i = next;
        next = (next + 1) % N;
        pos[i * 3] = p.x + (Math.random() - 0.5) * spread;
        pos[i * 3 + 1] = p.y + (Math.random() - 0.5) * spread;
        pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * spread;
        size[i] = sMin + Math.random() * Math.random() * (sMax - sMin);
        vel[i] = 0.25 + Math.random() * 0.3;
        life[i] = 0;
      }
    },
    update(dt, surfY) {
      for (let i = 0; i < N; i++) {
        if (life[i] < 0) continue;
        life[i] += dt;
        // bọt to nổi nhanh hơn + lắc lư; nở dần khi lên (áp suất giảm); vỡ ở mặt nước
        vel[i] = Math.min(vel[i] + dt * 1.6, 0.6 + size[i] * 60);
        const s = seed[i] + life[i] * 9;
        pos[i * 3] += Math.sin(s) * 0.12 * dt;
        pos[i * 3 + 2] += Math.cos(s * 1.3) * 0.12 * dt;
        pos[i * 3 + 1] += vel[i] * dt;
        size[i] *= 1 + dt * 0.02;
        if (pos[i * 3 + 1] > surfY - 0.05 || life[i] > 30) {
          life[i] = -1;
          size[i] = 0;
        }
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.size.needsUpdate = true;
    },
  };
}

/* ---------------- HUD ---------------- */
function hud(stage) {
  if (!document.getElementById('divecss')) {
    const st = document.createElement('style');
    st.id = 'divecss';
    st.textContent = `.divehud{position:absolute;left:50%;top:14px;transform:translateX(-50%);padding:8px 14px 9px;border-radius:12px;min-width:210px;z-index:6;pointer-events:none;font-size:12.5px;color:#eaf6ff}
.divehud .dr{display:flex;justify-content:space-between;gap:16px;align-items:baseline}.divehud b{font-size:15px;font-variant-numeric:tabular-nums}
.divehud .bar{height:7px;border-radius:5px;background:rgba(255,255,255,.18);margin:6px 0 4px;overflow:hidden}.divehud .bar i{display:block;height:100%;border-radius:5px;background:linear-gradient(90deg,#3ad0ff,#7cf0d8);transition:width .2s}
.divehud.low .bar i{background:linear-gradient(90deg,#ff5a4a,#ffb04a)}.divehud .tip{opacity:.8;font-size:11.5px;margin-top:3px}.divehud .warn{color:#ffb4a0;font-weight:600}`;
    document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'divehud glass';
  el.hidden = true;
  el.innerHTML = `<div class="dr"><span class="site"></span><span>Độ sâu <b class="dep">0.0</b> m</span></div><div class="bar"><i></i></div>
<div class="dr"><span>Dưỡng khí <b class="air">100</b>%</span><span class="warn"></span></div><div class="tip">C / Ctrl lặn · Space nổi · WASD bơi theo hướng nhìn · Shift bơi nhanh</div>`;
  stage.appendChild(el);
  const q = (s) => el.querySelector(s);
  let lastTxt = '';
  return {
    set(on, { site, depth, air, warn }) {
      el.hidden = !on;
      if (!on) return;
      const t = site + '|' + depth.toFixed(1) + '|' + Math.round(air * 100) + '|' + warn;
      if (t == lastTxt) return;
      lastTxt = t;
      q('.site').textContent = site;
      q('.dep').textContent = depth.toFixed(1);
      q('.air').textContent = Math.round(air * 100);
      q('.bar i').style.width = Math.round(air * 100) + '%';
      q('.warn').textContent = warn;
      el.classList.toggle('low', air < 0.25);
    },
  };
}

/* ================================================================ */
const DBG = {};
export function addDive(scene, { cam, walker, composer, water, stage, sunL, hemi }) {
  const wu = water.material.uniforms;
  const under = underSurface(water);
  moving(under.mesh);
  scene.add(under.mesh);
  const grab = new DepthGrab(),
    uwPass = new UnderwaterPass(cam, grab);
  composer.insertPass(grab, 1);
  // sau SSAO (index 2 sau khi chèn) để AO dùng depth thật của cảnh
  composer.insertPass(uwPass, 3);
  const bub = bubbles();
  scene.add(bub.pts);
  const H = hud(stage);
  let quality = 'mid';

  /* ---- nội dung (dựng khi lại gần lần đầu) ---- */
  let reef = null,
    life = null,
    wreck = null,
    building = null,
    models = null,
    RM = null; // module rạn / sinh vật (nạp động)
  async function build() {
    if (building) return building;
    building = (async () => {
      const [rm, lm, { addWreck }] = await Promise.all([import('./reef.js'), import('./sealife.js'), import('./wreck.js')]);
      RM = { buildReef: rm.buildReef, addSealife: lm.addSealife };
      try {
        models = models || (await loadModels(['rock_07', 'namaqualand_boulder_02', 'sand_rocks_small_01', 'lambis_shell', 'Barrel_01']));
      } catch (e) {
        console.warn('[lặn] không tải được đá / vỏ ốc CC0', e);
        models = {};
      }
      try {
        wreck = wreck || (await addWreck(scene, { barrel: models.Barrel_01 }));
      } catch (e) {
        console.warn('[lặn] không tải được xác tàu', e);
      }
      await new Promise((r) => setTimeout(r, 0));
      reef = RM.buildReef(scene, { quality, models, extra: wreck ? structuredExtra(wreck.extra) : {} });
      await new Promise((r) => setTimeout(r, 0));
      life = RM.addSealife(scene, reef, { quality, wreck });
      return true;
    })();
    return building;
  }
  const structuredExtra = (e) => Object.fromEntries(Object.entries(e).map(([k, l]) => [k, l.map((it) => ({ ...it }))]));
  function setQuality(q) {
    if (q == quality) return;
    quality = q;
    uwPass.setSteps(q == 'low' ? 10 : q == 'high' ? 28 : 20);
    if (reef) {
      reef.dispose();
      life.dispose();
      reef = RM.buildReef(scene, { quality, models, extra: wreck ? structuredExtra(wreck.extra) : {} });
      life = RM.addSealife(scene, reef, { quality, wreck });
    }
  }

  /* ---- bàn phím riêng (C / Ctrl không đi qua walk.js) ---- */
  const keys = new Set();
  const typing = (e) => e.target.closest && e.target.closest('input,select,textarea,[contenteditable]');
  addEventListener('keydown', (e) => {
    if (!S.active || typing(e)) return;
    keys.add(e.code);
    if (e.code == 'Space' || e.code == 'KeyC' || e.code.startsWith('Control')) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  /* ---- trạng thái bơi ---- */
  const S = {
    active: false,
    mode: 'surface',
    v: new THREE.Vector3(),
    air: 1,
    forced: false,
    site: null,
    under: false,
    depth: 0,
    breath: 0,
    splash: 0,
    warn: '',
    enterT: 0,
  };
  const fwd = new THREE.Vector3(),
    right = new THREE.Vector3(),
    mv = new THREE.Vector3(),
    want = new THREE.Vector3(),
    tmp = new THREE.Vector3();
  const wDepth = (x, z) => Math.max(0, seaLevel() - floorAt(x, z));
  /** walk.js hỏi: bước tới (x,z) là nước sâu -> vào bơi nếu trong vùng lặn */
  function tryEnter(x, z) {
    const site = diveSiteAt(x, z);
    if (!site) return false;
    S.active = true;
    S.mode = 'surface';
    S.site = site;
    S.v.set(0, 0, 0);
    S.forced = false;
    S.enterT = 0;
    S.splash++;
    cam.position.set(x, waveY(wu, x, z, wDepth(x, z)) + EYE_UP, z);
    bub.emit(tmp.set(x, cam.position.y - 0.6, z), 30, 0.6, 0.004, 0.02);
    build();
    return true;
  }
  function stop() {
    S.active = false;
    S.under = false;
    keys.clear();
    H.set(false, {});
  }
  /** lên bờ: trả về đi bộ */
  function toWalk() {
    stop();
    walker.teleport(cam.position.x, cam.position.z);
  }
  /** di chuyển có va chạm (đáy, đá lớn, vỏ tàu) theo bước nhỏ */
  function move(d) {
    const n = Math.max(1, Math.ceil(d.length() / 0.08)),
      p = cam.position;
    for (let i = 0; i < n; i++) {
      p.addScaledVector(d, 1 / n);
      const fl = floorAt(p.x, p.z) + 0.45;
      if (p.y < fl) {
        p.y = fl;
        if (S.v.y < 0) S.v.y = 0;
      }
      if (reef)
        for (const c of reef.colliders) {
          const dx = p.x - c.x,
            dz = p.z - c.z;
          if (Math.abs(dx) > c.r + BODY || Math.abs(dz) > c.r + BODY) continue;
          const dy = p.y - c.y,
            l = Math.hypot(dx, dy, dz),
            m = c.r + BODY;
          if (l < m && l > 1e-4) p.addScaledVector(tmp.set(dx, dy, dz), (m - l) / l);
        }
      if (wreck) wreck.collide(p, BODY);
      swimCollide(p, BODY); // cọc quán cà phê / nhà sàn bungalow
    }
  }
  function swimUpdate(dt) {
    const p = cam.position,
      sea = seaLevel(),
      k = (c) => keys.has(c),
      f = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0),
      s = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0),
      upK = k('Space'),
      downK = k('KeyC') || k('ControlLeft') || k('ControlRight'),
      fast = k('ShiftLeft') || k('ShiftRight');
    S.enterT += dt;
    const fl = floorAt(p.x, p.z),
      wd = Math.max(0, sea - fl),
      wy = waveY(wu, p.x, p.z, wd);
    cam.getWorldDirection(fwd);
    right.crossVectors(fwd, cam.up).normalize();
    const sp = fast ? SWIM_FAST : SWIM;
    S.warn = '';
    if (S.mode == 'surface') {
      tmp.copy(fwd).setY(0).normalize();
      want.set(0, 0, 0).addScaledVector(tmp, f).addScaledVector(right, s);
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(sp * 0.9);
      const a = 1 - Math.exp(-dt * 2.5);
      S.v.x += (want.x - S.v.x) * a;
      S.v.z += (want.z - S.v.z) * a;
      S.v.y = 0;
      move(mv.copy(S.v).multiplyScalar(dt));
      // nhấp nhô theo sóng
      const ty = waveY(wu, p.x, p.z, wDepth(p.x, p.z)) + EYE_UP;
      p.y += (ty - p.y) * (1 - Math.exp(-dt * 6));
      S.air = Math.min(1, S.air + dt / 7);
      if (S.air > 0.3) S.forced = false;
      if (downK && !S.forced && wd > 1.6) {
        S.mode = 'under';
        S.v.y = -1.4;
        p.y = wy - 0.5;
        S.splash++;
        bub.emit(tmp.copy(p).setY(p.y - 0.3), 40, 0.5, 0.004, 0.022);
      } else if (downK && S.forced) S.warn = 'Chờ hồi dưỡng khí';
      else if (downK && wd <= 1.6) S.warn = 'Nước quá nông để lặn';
      // lên bờ: chỗ chân chạm đáy -> về đi bộ
      if (fl > -0.38 && S.enterT > 0.6) {
        const g = walker.groundAt(p.x, p.z);
        if (g > -0.45) return toWalk();
      }
    } else {
      want.set(0, 0, 0).addScaledVector(fwd, f).addScaledVector(right, s);
      if (upK) want.y += 1;
      if (downK && !S.forced) want.y -= 1;
      if (want.lengthSq() > 0) want.normalize().multiplyScalar(sp);
      if (S.forced) want.y = Math.max(want.y, 1.5);
      const a = 1 - Math.exp(-dt * 2.2);
      S.v.lerp(want, a);
      // lơ lửng: trôi nhẹ khi đứng yên
      if (!want.lengthSq()) S.v.y += Math.sin(WIND.value * 0.8) * 0.02 * dt;
      move(mv.copy(S.v).multiplyScalar(dt));
      const minY = sea - MAX_DEPTH;
      if (p.y < minY) {
        p.y = minY;
        if (S.v.y < 0) S.v.y = 0;
        S.warn = 'Giới hạn độ sâu ' + MAX_DEPTH + ' m';
      }
      S.air = Math.max(0, S.air - dt / AIR_S);
      if (S.air <= 0) S.forced = true;
      if (S.forced) S.warn = 'Hết dưỡng khí — đang nổi lên';
      // chạm mặt nước: nổi (hoặc nước quá nông)
      const wy2 = waveY(wu, p.x, p.z, wDepth(p.x, p.z));
      if (p.y > wy2 - 0.32 && (S.v.y > -0.1 || wd < 1.2)) {
        S.mode = 'surface';
        S.v.y = 0;
        S.splash++;
      }
    }
    // giữ trong vùng lặn
    const site = diveSiteAt(p.x, p.z) || S.site;
    S.site = site;
    if (site) {
      const dx = p.x - site.x,
        dz = p.z - site.z,
        l = Math.hypot(dx, dz);
      if (l > site.r) {
        p.x = site.x + (dx / l) * site.r;
        p.z = site.z + (dz / l) * site.r;
        S.warn = S.warn || 'Ngoài khu vực lặn';
      }
    }
  }

  /* ---- nhịp thở (bình khí): hít 1.6 s, ngừng, thở ra kèm bọt ---- */
  let breathT = 0,
    exhaleAcc = 0;
  const reg = new THREE.Vector3();
  function breathe(dt, effort) {
    const T = 5.2 - 1.6 * effort;
    breathT = (breathT + dt / T) % 1;
    S.breath = breathT;
    if (S.under && breathT > 0.42 && breathT < 0.8) {
      exhaleAcc += dt * 70;
      cam.getWorldDirection(fwd);
      right.crossVectors(fwd, cam.up).normalize();
      reg.copy(cam.position).addScaledVector(fwd, 0.12).addScaledVector(right, 0.14).add(tmp.set(0, -0.18, 0));
      while (exhaleAcc > 1) {
        exhaleAcc -= 1;
        bub.emit(reg, 1, 0.08, 0.003, 0.016);
      }
    }
  }

  /* ---- mỗi khung ---- */
  const sunR = new THREE.Vector3(),
    cTmp = new THREE.Color();
  let near = false,
    nearT = 0;
  function update(dt, nightK, fogColor) {
    if (S.active && walker.active) swimUpdate(dt);
    const p = cam.position,
      sea = seaLevel();
    // gần điểm lặn (dựng nội dung từ 350 m, hiện khi < 220 m và máy quay thấp)
    let dMin = 1e9;
    for (const s of DIVE_SITES) dMin = Math.min(dMin, Math.hypot(p.x - s.x, p.z - s.z) - s.r);
    if (dMin < 350 && walker.active) build();
    const wyCam = S.active ? waveY(wu, p.x, p.z, wDepth(p.x, p.z)) : sea;
    S.under = S.active && p.y < wyCam - 0.12;
    S.depth = Math.max(0, wyCam - p.y);
    near = dMin < 120 && p.y < sea + 40;
    if (reef) reef.update(cam, S.under, near);
    if (life) {
      const effort = S.under ? Math.min(1, S.v.length() / SWIM_FAST) : 0;
      life.update(dt, p, S.under, near && (S.under || p.y < sea + 25), nightK);
      breathe(dt, effort);
    } else breathe(dt, 0);
    // dưới nước: ẩn mặt biển (đỡ một lượt vẽ phản chiếu), hiện mặt dưới + hậu kỳ
    water.visible = !S.under;
    under.mesh.visible = S.under;
    uwPass.enabled = S.under && !DBG.noPass;
    if (DBG.noSurf) under.mesh.visible = false;
    bub.pts.visible = S.active;
    bub.update(dt, wyCam);
    if (S.under) {
      under.mesh.position.set(p.x, 0, p.z);
      under.U.uSea.value = sea;
      const sd = wu.sunDirection.value,
        day = 1 - nightK,
        sunK = Math.max(0, sd.y);
      // nắng khúc xạ vào nước (định luật Snell), hướng đi xuống
      const sinI = Math.sqrt(Math.max(0, 1 - sd.y * sd.y)) / 1.333,
        h = Math.hypot(sd.x, sd.z) || 1;
      sunR.set((-sd.x / h) * sinI, -Math.sqrt(1 - sinI * sinI), (-sd.z / h) * sinI);
      if (sd.y < 0) sunR.set(0, -1, 0);
      const u = uwPass.u;
      u.uSunR.value.copy(sunR);
      u.uSea.value = sea;
      // ánh sáng tán xạ trong nước: theo nắng + trời; đêm còn chút ánh trăng
      const L = 0.04 + 0.96 * day * (0.35 + 0.65 * Math.min(1, sunK * 2.5));
      u.uWater.value.setRGB(0.012, 0.145, 0.19).multiplyScalar(L);
      u.uSunC.value.copy(wu.sunColor.value).multiplyScalar(0.06 * Math.min(1, sunK * 3) * day);
      u.uCaus.value = 1.1 * Math.min(1, sunK * 3) * day;
      u.uRay.value = quality == 'low' ? 0.7 : 1;
      under.U.uSunCol.value.copy(wu.sunColor.value).multiplyScalar(day);
      under.U.uHor.value.copy(fogColor).multiplyScalar(1.1);
      under.U.uSky.value.copy(fogColor).multiply(cTmp.setRGB(0.5, 0.72, 1.15)).multiplyScalar(1.2);
      under.U.uDeep.value.copy(u.uWater.value).multiplyScalar(0.8);
      bub.mat.uniforms.uLight.value = 0.15 + 0.85 * L;
      bub.mat.uniforms.uScale.value = (stage.clientHeight || 800) * 0.6;
    }
    H.set(S.active, {
      site: S.site ? S.site.name : '',
      depth: S.under ? S.depth : 0,
      air: S.air,
      warn: S.warn,
    });
  }
  walker.setSwim({ tryEnter, stop, update: () => {}, get active() { return S.active; } });

  return {
    update,
    setQuality,
    get active() {
      return S.active;
    },
    get under() {
      return S.under;
    },
    /** cho âm thanh */
    audio: () => ({ on: S.active, under: S.under, depth: S.depth, breath: S.breath, splash: S.splash, speed: S.v.length(), surface: S.active && !S.under }),
    stats: () => ({ reef: reef && reef.stats(), fish: life && life.count, built: !!reef }),
    /** kiểm thử (?debug): vào bơi tại (x,z) */
    tryEnter,
    build,
    /** (kiểm thử) đặt người lặn tại (x,z), độ sâu d m dưới mặt nước, nhìn về (tx,ty,tz) */
    tp(x, z, d = 0, tx, ty, tz) {
      if (!walker.active) return false;
      if (!S.active) tryEnter(x, z);
      const sea = seaLevel();
      cam.position.set(x, d > 0 ? Math.max(floorAt(x, z) + 0.5, sea - d) : sea + EYE_UP, z);
      S.mode = d > 0 ? 'under' : 'surface';
      S.v.set(0, 0, 0);
      if (tx != null) cam.lookAt(tx, ty, tz);
      return build();
    },
    keys,
    S,
    pass: uwPass,
    get parts() {
      return { reef, life, wreck };
    },
    DBG,
    surfMesh: under,
  };
}
