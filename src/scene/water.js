/* Biển (Water + normal map tự sinh) và bọt sóng vỗ bờ */
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { IC, hAt } from './terrain.js';
import { NOISE_GLSL, WIND } from './util.js';

/** Normal map sinh thủ công, lát gạch liền mạch */
export function waterNormals(N = 256) {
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
    W.push({
      kx: Math.round(Math.cos(a) * k),
      ky: Math.round(Math.sin(a) * k),
      ph: rnd() * 6.28,
      am: 1 / (k + 1.5),
    });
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

/* Bản đồ độ sâu quanh đảo (dùng chung cho bọt sóng và để sóng Gerstner lặng dần vào bờ) */
const HM = 256,
  HX = IC.x,
  HZ = IC.y,
  HS = 540;
let HM_TEX = null;
function depthMap() {
  if (HM_TEX) return HM_TEX;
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
  HM_TEX = new THREE.DataTexture(hmData, HM, HM, THREE.RGBAFormat);
  HM_TEX.magFilter = HM_TEX.minFilter = THREE.LinearFilter;
  HM_TEX.needsUpdate = true;
  return HM_TEX;
}

/** Lưới cực trong mặt phẳng XY: dày ở tâm (đi theo máy quay), thưa dần ra tới 30km */
export function polarGrid(rings, segs) {
  const R = 30000,
    pos = [0, 0, 0],
    idx = [];
  const rad = (j) => 0.55 * j + Math.pow(j / rings, 4) * R;
  for (let j = 1; j <= rings; j++)
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2,
        r = rad(j);
      pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
    }
  for (let i = 0; i < segs; i++) idx.push(0, 1 + i, 1 + ((i + 1) % segs));
  for (let j = 1; j < rings; j++)
    for (let i = 0; i < segs; i++) {
      const a = 1 + (j - 1) * segs + i,
        b = 1 + (j - 1) * segs + ((i + 1) % segs),
        c = a + segs,
        d = b + segs;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      new Float32Array(pos.length).map((v, i) => (i % 3 == 2 ? 1 : 0)),
      3,
    ),
  );
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R * 1.01);
  return g;
}

/* Sóng Gerstner: hướng (độ), bước sóng (m), biên độ (m), độ nhọn Q. Lớp sau nhỏ dần; Thấp dùng 3 lớp đầu */
const WAVES = [
  [200, 58, 0.3, 0.55],
  [228, 33, 0.17, 0.6],
  [172, 21, 0.1, 0.6],
  [245, 12.5, 0.055, 0.55],
  [190, 7.3, 0.032, 0.5],
  [215, 4.4, 0.018, 0.45],
  [160, 2.7, 0.01, 0.4],
  [235, 1.7, 0.006, 0.35],
];
const GW = WAVES.map(([deg, L, A, Q]) => {
  const a = (deg * Math.PI) / 180,
    k = (2 * Math.PI) / L;
  return new THREE.Vector4(Math.cos(a), Math.sin(a), k, A).toArray().concat([Q, Math.sqrt(9.81 / k)]);
});
const GERST = `#define NW ${WAVES.length}
uniform vec4 gW[NW];uniform vec2 gQ[NW];uniform float gT,gCount,gAmp;uniform sampler2D gHM;uniform vec3 gOrg;uniform float gSpan;uniform vec3 gCam;
float gFade(vec2 p){vec2 uv=(p-gOrg.xz)/gSpan+.5;float dep=8.;if(all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.))))dep=-(texture2D(gHM,uv).r*12.-8.);
 return gAmp*smoothstep(.3,6.,dep)*(1.-smoothstep(500.,3500.,distance(p,gCam.xz)));}
vec3 gerst(vec2 p,float f,out vec3 n){vec3 d=vec3(0.);n=vec3(0.,1.,0.);
 for(int i=0;i<NW;i++){if(float(i)>=gCount)break;vec4 w=gW[i];float A=w.w*f,Q=gQ[i].x,ph=w.z*(dot(w.xy,p)-gQ[i].y*gT);
  float c=cos(ph),s=sin(ph);d.x+=Q*A*w.x*c;d.z+=Q*A*w.y*c;d.y+=A*s;n.x-=w.x*w.z*A*c;n.z-=w.y*w.z*A*c;n.y-=Q*w.z*A*s;}
 return d;}`;

/** Gắn sóng Gerstner thật (dời đỉnh) + chỉnh Fresnel / vệt nắng cho Water của three */
function patchWater(water) {
  const m = water.material,
    u = m.uniforms;
  Object.assign(u, {
    gW: { value: GW.map((a) => new THREE.Vector4(a[0], a[1], a[2], a[3])) },
    gQ: { value: GW.map((a) => new THREE.Vector2(a[4], a[5])) },
    gT: WIND,
    gCount: { value: 6 },
    gAmp: { value: 1 },
    gHM: { value: depthMap() },
    gOrg: { value: new THREE.Vector3(HX, 0, HZ) },
    gSpan: { value: HS },
    gCam: { value: new THREE.Vector3() },
  });
  m.vertexShader = m.vertexShader.replace('varying vec4 worldPosition;', 'varying vec4 worldPosition;varying vec3 gN;\n' + GERST).replace(
    /mirrorCoord = modelMatrix \* vec4\( position, 1\.0 \);[\s\S]*?vec4 mvPosition = +modelViewMatrix \* vec4\( position, 1\.0 \);/,
    `vec4 wp0 = modelMatrix * vec4( position, 1.0 );
					float gf = gFade(wp0.xz);vec3 gn;
					wp0.xyz += gerst(wp0.xz, gf, gn);gN = gn;
					mirrorCoord = wp0;
					worldPosition = wp0;
					mirrorCoord = textureMatrix * mirrorCoord;
					vec4 mvPosition = viewMatrix * wp0;`,
  );
  m.fragmentShader = m.fragmentShader
    .replace('varying vec4 worldPosition;', 'varying vec4 worldPosition;varying vec3 gN;')
    .replace(
      'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );',
      // độ dốc sóng lớn cộng với gợn nhỏ của normal map
      'vec3 gn=normalize(gN);vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) + vec3(gn.x/gn.y,0.,gn.z/gn.y)*2.2 );',
    )
    .replace(
      'sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );',
      // vệt nắng: thùy hẹp sáng + thùy rộng lấp lánh theo gợn
      'sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );{vec3 rr=normalize(reflect(-sunDirection,surfaceNormal));float dd=max(0.,dot(eyeDirection,rr));specularLight+=sunColor*(pow(dd,14.)*.35+step(.985,dd)*pow(noise.w*.5+.5,6.)*3.);}',
    )
    .replace('float rf0 = 0.3;', 'float rf0 = 0.12;');
  if (!m.vertexShader.includes('gerst(wp0') || !m.fragmentShader.includes('gn.x/gn.y') || !m.fragmentShader.includes('rf0 = 0.12'))
    console.warn('[nước] không vá được shader Water');
  m.needsUpdate = true;
}

export function addWater(scene) {
  const water = new Water(polarGrid(170, 256), {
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
  patchWater(water);
  scene.add(water);
  return water;
}

/** Sóng vỗ bờ: bọt trắng theo độ sâu, cuộn vào bãi */
export function addSurf(scene) {
  const hmTex = depthMap();
  const surfU = {
    uTime: WIND,
    hMap: { value: hmTex },
    col: { value: new THREE.Color(1, 1, 1) },
    org: { value: new THREE.Vector3(HX, 0, HZ) },
    span: { value: HS },
  };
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
    }),
  );
  surf.rotation.x = -Math.PI / 2;
  surf.position.set(HX, 0, HZ);
  surf.renderOrder = 1;
  scene.add(surf);
  return { surf, surfU };
}
