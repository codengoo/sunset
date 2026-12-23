/* Biển (Water + normal map tự sinh) và bọt sóng vỗ bờ */
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { IC, hAt } from './terrain.js';
import { NOISE_GLSL, WIND } from './util.js';

/** Normal map sinh thủ công, lát gạch liền mạch */
function waterNormals(N = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'),
    img = g.createImageData(N, N);
  const W = [];
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 40; i++) {
    const k = 1 + Math.floor(rnd() * rnd() * 14);
    const a = rnd() * Math.PI * 2;
    W.push({ kx: Math.round(Math.cos(a) * k), ky: Math.round(Math.sin(a) * k), ph: rnd() * 6.28, am: 1 / (k + 1.5) });
  }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let dx = 0,
        dy = 0;
      for (const w of W) {
        const a = (2 * Math.PI * (w.kx * x + w.ky * y)) / N + w.ph,
          c = Math.cos(a) * w.am;
        dx += c * w.kx;
        dy += c * w.ky;
      }
      const nx = -dx * 0.09,
        ny = -dy * 0.09,
        l = Math.hypot(nx, ny, 1),
        o = (y * N + x) * 4;
      img.data[o] = ((nx / l) * 0.5 + 0.5) * 255;
      img.data[o + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      img.data[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function addWater(scene) {
  const water = new Water(new THREE.PlaneGeometry(60000, 60000), {
    textureWidth: 1024,
    textureHeight: 1024,
    waterNormals: waterNormals(),
    sunDirection: new THREE.Vector3(),
    sunColor: 0xffffff,
    waterColor: 0x03202c,
    distortionScale: 2.2,
    fog: false,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.size.value = 6;
  scene.add(water);
  return water;
}

/** Sóng vỗ bờ: bọt trắng theo độ sâu, cuộn vào bãi */
export function addSurf(scene) {
  const HM = 256,
    HX = IC.x,
    HZ = IC.y,
    HS = 540;
  const hmData = new Uint8Array(HM * HM * 4);
  for (let j = 0; j < HM; j++)
    for (let i = 0; i < HM; i++) {
      const x = HX + (i / (HM - 1) - 0.5) * HS,
        z = HZ + (j / (HM - 1) - 0.5) * HS,
        h = hAt(x, z);
      const v = Math.round(THREE.MathUtils.clamp((h + 8) / 12, 0, 1) * 255),
        o = (j * HM + i) * 4;
      hmData[o] = hmData[o + 1] = hmData[o + 2] = v;
      hmData[o + 3] = 255;
    }
  const hmTex = new THREE.DataTexture(hmData, HM, HM, THREE.RGBAFormat);
  hmTex.magFilter = hmTex.minFilter = THREE.LinearFilter;
  hmTex.needsUpdate = true;
  const surfU = { uTime: WIND, hMap: { value: hmTex }, col: { value: new THREE.Color(1, 1, 1) }, org: { value: new THREE.Vector3(HX, 0, HZ) }, span: { value: HS } };
  const surf = new THREE.Mesh(
    new THREE.PlaneGeometry(HS, HS, 300, 300),
    new THREE.ShaderMaterial({
      uniforms: surfU,
      transparent: true,
      depthWrite: false,
      fog: false,
      vertexShader: `uniform sampler2D hMap;uniform vec3 org;uniform float span,uTime;varying vec3 vW;varying float vDepth;${NOISE_GLSL}
 void main(){vec4 w=modelMatrix*vec4(position,1.);vec2 uv=(w.xz-org.xz)/span+.5;float h=texture2D(hMap,uv).r*12.-8.;vDepth=-h;
  float ph=vDepth*1.25-uTime*1.1+fb(w.xz*.03)*3.;float crest=pow(.5+.5*sin(ph*6.2832/3.),6.)*exp(-max(vDepth,0.)*.35)*smoothstep(-.2,.6,vDepth);
  w.y=.06+crest*.35;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform float uTime;uniform vec3 col;varying vec3 vW;varying float vDepth;${NOISE_GLSL}
 void main(){float d=vDepth;if(d<-1.2||d>7.)discard;
  float n=fb(vW.xz*.35+uTime*.05),n2=fb(vW.xz*1.7-uTime*.08);
  float ph=d*1.25-uTime*1.1+fb(vW.xz*.03)*3.;float f=fract(ph/3.);
  float line=smoothstep(.0,.05,f)*smoothstep(.22,.05,f)*exp(-max(d,0.)*.45);
  float run=-.15+.45*sin(uTime*.7+n*4.);float shore=smoothstep(1.1,.0,abs(d-run))*smoothstep(-1.2,-.6,d);
  float trail=smoothstep(.5,0.,f)*.35*exp(-max(d,0.)*.8);
  float foam=max(max(line,shore*.9),trail)*smoothstep(.22,.5,n*.7+n2*.5);
  if(foam<.01)discard;gl_FragColor=vec4(col,clamp(foam*1.3,0.,1.)*.95);}`,
    })
  );
  surf.rotation.x = -Math.PI / 2;
  surf.position.set(HX, 0, HZ);
  surf.renderOrder = 1;
  scene.add(surf);
  return { surf, surfU };
}
