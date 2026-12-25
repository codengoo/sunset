/* Bầu trời vật lý (Preetham) + lớp chạng vạng + sao + môi trường PMREM */
import * as THREE from 'three';
import { moving } from './frame.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { NOISE_GLSL } from './util.js';

/** Ảnh mặt trăng vẽ thủ công: đĩa sáng + biển tối (nhiễu) + viền mờ */
function moonTex() {
  const N = 128,
    c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'),
    img = g.createImageData(N, N);
  let s = 3;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const spots = Array.from({ length: 14 }, () => [rnd() * 0.9 - 0.45, rnd() * 0.9 - 0.45, 0.08 + rnd() * 0.2, 0.08 + rnd() * 0.16]);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N - 0.5,
        v = (y + 0.5) / N - 0.5,
        r = Math.hypot(u, v) / 0.5;
      let b = 1;
      for (const [sx, sy, sr, sd] of spots) b -= sd * Math.max(0, 1 - Math.hypot(u - sx, v - sy) / sr);
      const a = Math.min(1, Math.max(0, (1 - r) * 40)),
        o = (y * N + x) * 4,
        l = Math.max(0.45, b) * (1 - 0.25 * r * r);
      img.data[o] = 255 * l;
      img.data[o + 1] = 250 * l;
      img.data[o + 2] = 236 * l;
      img.data[o + 3] = 255 * a;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* Bản đồ môi trường làm mới nhiều lần (đổi giờ, đổi thời tiết). PMREMGenerator của three r160 mỗi lần tạo một render target mới
 * và huỷ vật liệu nền của nó: shader 'PMREM.Background' biên dịch lại (đứng hình 0.3–3 s) và texture môi trường đổi danh tính nên
 * mọi vật liệu tính lại khoá chương trình. Ở đây giữ nguyên vật liệu nền + render target, chỉ vẽ đè nội dung; ảnh ra như cũ. */
class EnvMap extends THREE.PMREMGenerator {
  constructor(renderer) {
    super(renderer);
    this.rt = null;
    this.cam = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
    this.bg = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name: 'PMREM.Background', side: THREE.BackSide, depthWrite: false, depthTest: false }));
  }
  _allocateTargets() {
    if (!this.rt) this.rt = super._allocateTargets();
    this.rt.scissorTest = true; // _cleanup() của three tắt sau mỗi lần
    return this.rt;
  }
  _sceneToCubeUV(scene, near, far, rt) {
    const r = this._renderer,
      size = this._cubeSize,
      { cam, bg } = this,
      { autoClear, toneMapping } = r;
    r.getClearColor(bg.material.color);
    r.toneMapping = THREE.NoToneMapping;
    r.autoClear = false;
    cam.near = near;
    cam.far = far;
    cam.updateProjectionMatrix();
    for (let i = 0; i < 6; i++) {
      const col = i % 3,
        up = i == 1 ? -1 : 1,
        fwd = i < 3 ? 1 : -1;
      if (col == 1) cam.up.set(0, 0, up);
      else cam.up.set(0, up, 0);
      cam.lookAt(col == 0 ? fwd : 0, col == 1 ? fwd : 0, col == 2 ? fwd : 0);
      rt.viewport.set(col * size, i > 2 ? size : 0, size, size);
      rt.scissor.copy(rt.viewport);
      r.setRenderTarget(rt);
      r.render(bg, cam);
      r.render(scene, cam);
    }
    r.toneMapping = toneMapping;
    r.autoClear = autoClear;
  }
}

export function addSky(scene, renderer) {
  const sky = new Sky();
  // chặn NaN/HDR quá lớn ngay trong shader bầu trời
  sky.material.fragmentShader = sky.material.fragmentShader.replace(
    'gl_FragColor = vec4( retColor, 1.0 );',
    'retColor*=skyK;retColor=min(max(retColor,vec3(0.)),vec3(60.));if(!(retColor.r<1e3&&retColor.g<1e3&&retColor.b<1e3))retColor=vec3(0.);gl_FragColor = vec4( retColor, 1.0 );'
  );
  sky.material.fragmentShader = 'uniform float skyK;\n' + sky.material.fragmentShader;
  sky.material.uniforms.skyK = { value: 1 };
  sky.scale.setScalar(45000);
  const su = sky.material.uniforms;
  su.turbidity.value = 6;
  su.rayleigh.value = 2.2;
  su.mieCoefficient.value = 0.004;
  su.mieDirectionalG.value = 0.93;
  scene.add(sky);

  // môi trường phản chiếu từ bầu trời
  // (vẽ bản sao dùng chung hình + vật liệu: không phải gỡ bầu trời ra khỏi cảnh rồi gắn lại)
  const env = new EnvMap(renderer),
    envScene = new THREE.Scene();
  // gồm cả lớp chạng vạng để ánh sáng môi trường khớp màu trời lúc bình minh/hoàng hôn
  function refreshEnv() {
    if (!envScene.children.length)
      for (const o of [sky, twi]) {
        const c = new THREE.Mesh(o.geometry, o.material);
        c.scale.copy(o.scale);
        c.renderOrder = o.renderOrder;
        envScene.add(c);
      }
    scene.environment = env.fromScene(envScene, 0, 0.1, 50000).texture;
  }

  // sao
  const starG = new THREE.BufferGeometry(),
    sp = [],
    sc = [];
  for (let i = 0; i < 2600; i++) {
    const u = Math.random(),
      v = Math.random() * 0.98;
    const th = 2 * Math.PI * u,
      ph = Math.acos(v);
    const r = 20000;
    sp.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
    const b = 0.5 + Math.random() * 0.5,
      w = Math.random();
    sc.push(b * (w > 0.8 ? 0.8 : 1), b * (w > 0.9 ? 0.85 : 1) * 0.95, b * (w < 0.15 ? 0.8 : 1));
  }
  starG.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  starG.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const stars = new THREE.Points(
    starG,
    new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
  );
  scene.add(stars);

  // chạng vạng (bổ sung giờ xanh / vành đai Venus mà mô hình Preetham thiếu)
  const twi = new THREE.Mesh(
    new THREE.SphereGeometry(30000, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { sunDir: { value: new THREE.Vector3() }, k: { value: 0 }, night: { value: 0 }, mw: { value: 0 } },
      vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 sunDir;uniform float k,night,mw;varying vec3 vD;${NOISE_GLSL}
 void main(){float h=max(vD.y,0.);vec2 a=normalize(vD.xz+1e-5),b=normalize(sunDir.xz+1e-5);float f=dot(a,b)*.5+.5;
  vec3 zen=vec3(.035,.07,.2)*(1.-night*.75);
  vec3 glow=(1.-night*.85)*mix(vec3(.55,.2,.28),vec3(1.4,.55,.18),pow(f,3.))*exp(-h*9.)*(.25+pow(f,4.)*1.4);
  vec3 belt=vec3(.35,.18,.3)*exp(-pow((h-.08)*14.,2.))*(1.-f)*.8;
  vec3 c=(zen*(.4+h)+glow+belt)*k;
  // dải Ngân Hà mờ khi trời tối hẳn
  vec3 pole=normalize(vec3(.35,.45,.82));float bd=dot(vD,pole);float lon=atan(vD.z,vD.x);
  float band=exp(-bd*bd*30.)*(.35+fb(vec2(lon*5.,bd*14.)+3.)*.9)*(.6+.4*fb(vec2(lon*14.,bd*30.)));
  float dust=smoothstep(.55,.75,fb(vec2(lon*9.,bd*40.)+7.))*exp(-bd*bd*120.);
  c+=vec3(.05,.055,.075)*band*(1.-dust*.8)*mw*smoothstep(-.02,.15,vD.y);
  if(vD.y<0.)c*=.25;gl_FragColor=vec4(c,1.);}`,
    })
  );
  scene.add(twi);
  twi.renderOrder = -1;
  stars.renderOrder = -2;

  // mặt trăng + quầng
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex(), color: new THREE.Color(2.4, 2.35, 2.2), transparent: true, depthWrite: false, fog: false }));
  moon.scale.setScalar(620);
  const haloC = document.createElement('canvas');
  haloC.width = haloC.height = 64;
  {
    const g = haloC.getContext('2d'),
      gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(200,215,255,0.55)');
    gr.addColorStop(0.25, 'rgba(160,180,240,0.18)');
    gr.addColorStop(1, 'rgba(120,140,220,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(haloC), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  halo.scale.setScalar(5200);
  moon.renderOrder = halo.renderOrder = -1;
  scene.add(halo, moon);
  moving(halo, moon);
  /** Đặt mặt trăng theo hướng (đơn vị) và độ hiện (0..1) */
  function setMoon(dir, vis) {
    moon.position.copy(dir).multiplyScalar(19000);
    halo.position.copy(dir).multiplyScalar(19500);
    moon.material.opacity = vis;
    halo.material.opacity = vis * 0.9;
    moon.visible = halo.visible = vis > 0.01;
  }

  return { sky, su, stars, twi, refreshEnv, setMoon };
}
