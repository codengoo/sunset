/* Biển (Water + normal map tự sinh) và bọt sóng vỗ bờ */
import * as THREE from 'three';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { IC, hAt } from './terrain.js';
import { NOISE_GLSL, WIND } from './util.js';
import { LAND } from './route.js';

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
/* bản đồ thứ hai quanh bãi đáp cầu đá trên đảo đông bắc */
const H2 = { x: LAND.x + LAND.ix * 30, z: LAND.z + LAND.iz * 30, s: 640 };
const HM_TEX = {};
function depthMap(cx = HX, cz = HZ, span = HS) {
  const key = cx + ',' + cz + ',' + span;
  if (HM_TEX[key]) return HM_TEX[key];
  const hmData = new Uint8Array(HM * HM * 4);
  for (let j = 0; j < HM; j++)
    for (let i = 0; i < HM; i++) {
      const x = cx + (i / (HM - 1) - 0.5) * span,
        z = cz + (j / (HM - 1) - 0.5) * span,
        h = hAt(x, z);
      const v = Math.round(THREE.MathUtils.clamp((h + 8) / 12, 0, 1) * 255),
        o = (j * HM + i) * 4;
      hmData[o] = hmData[o + 1] = hmData[o + 2] = v;
      hmData[o + 3] = 255;
    }
  const t = (HM_TEX[key] = new THREE.DataTexture(hmData, HM, HM, THREE.RGBAFormat));
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** độ sâu (m) từ hai bản đồ: quanh đảo chính, quanh bãi đáp đảo đông bắc; ngoài cả hai: sâu 8m */
const DEP_GLSL = `uniform sampler2D gHM,gHM2;uniform vec3 gOrg,gOrg2;uniform float gSpan,gSpan2;
float gDep(vec2 p){vec2 uv=(p-gOrg.xz)/gSpan+.5;if(all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.))))return -(texture2D(gHM,uv).r*12.-8.);
 uv=(p-gOrg2.xz)/gSpan2+.5;if(all(greaterThan(uv,vec2(0.)))&&all(lessThan(uv,vec2(1.))))return -(texture2D(gHM2,uv).r*12.-8.);return 8.;}`;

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
  [205, 96, 0.62, 0.5],
  [222, 61, 0.36, 0.55],
  [188, 37, 0.2, 0.6],
  [236, 22, 0.11, 0.6],
  [198, 13, 0.06, 0.55],
  [215, 7.6, 0.034, 0.5],
  [175, 4.5, 0.018, 0.45],
  [240, 2.6, 0.009, 0.4],
];
const GW = WAVES.map(([deg, L, A, Q]) => {
  const a = (deg * Math.PI) / 180,
    k = (2 * Math.PI) / L;
  return new THREE.Vector4(Math.cos(a), Math.sin(a), k, A).toArray().concat([Q, Math.sqrt(9.81 / k)]);
});
const GERST = `#define NW ${WAVES.length}
uniform vec4 gW[NW];uniform vec2 gQ[NW];uniform float gT,gCount,gAmp;uniform vec3 gCam;
${DEP_GLSL}
float gFade(vec2 p){float dep=gDep(p);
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
    gHM2: { value: depthMap(H2.x, H2.z, H2.s) },
    gOrg2: { value: new THREE.Vector3(H2.x, 0, H2.z) },
    gSpan2: { value: H2.s },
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
  m.transparent = true;
  m.fragmentShader = m.fragmentShader
    .replace('varying vec4 worldPosition;', 'varying vec4 worldPosition;varying vec3 gN;' + DEP_GLSL)
    .replace(
      'vec3 scatter = max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor;',
      // độ sâu từ bản đồ độ cao: nông -> xanh ngọc sáng, sâu -> xanh thẫm
      `vec3 wc=mix(vec3(.07,.42,.40),waterColor,smoothstep(.4,7.5,dep));wc=mix(wc,vec3(.16,.5,.45),(1.-smoothstep(0.,1.6,dep))*.5);
      vec3 scatter = (max( 0.0, dot( surfaceNormal, eyeDirection ) )*.8+.2) * wc;`,
    )
    // nước nông gần như trong suốt (thấy cát + caustics dưới đáy), phần phản chiếu Fresnel vẫn giữ; mép nước mờ dần về 0
    .replace('gl_FragColor = vec4( outgoingLight, alpha );', 'gl_FragColor = vec4( outgoingLight, alpha*clamp(max(mix(.08,1.,smoothstep(.1,5.,dep)),reflectance*1.25),0.,1.)*smoothstep(-.05,.35,dep) );')
    .replace(
      'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) );',
      // độ dốc sóng lớn cộng với gợn nhỏ của normal map
      'float dep=gDep(worldPosition.xz),shK=smoothstep(.4,9.,dep);vec3 gn=normalize(gN);vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) * mix(.55,1.,shK) + vec3(gn.x/gn.y,0.,gn.z/gn.y)*2.2 );',
    )
    .replace(
      'sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );',
      // vệt nắng: thùy hẹp sáng + thùy rộng lấp lánh theo gợn
      'sunLight( surfaceNormal, eyeDirection, 100.0, 2.0, 0.5, diffuseLight, specularLight );{vec3 rr=normalize(reflect(-sunDirection,surfaceNormal));float dd=max(0.,dot(eyeDirection,rr));specularLight+=sunColor*(pow(dd,14.)*.35+step(.985,dd)*pow(noise.w*.5+.5,6.)*3.);}',
    )
    .replace(
      'vec2 distortion = surfaceNormal.xz * ( 0.001 + 1.0 / distance ) * distortionScale;',
      'vec2 distortion = surfaceNormal.xz * ( 0.001 + 1.0 / max( distance, mix( 24., 4., shK ) ) ) * distortionScale * mix( .2, 1., shK );',
    )
    .replace('float rf0 = 0.3;', 'float rf0 = mix( .03, .12, shK );');
  if (!m.vertexShader.includes('gerst(wp0') || !m.fragmentShader.includes('gn.x/gn.y') || !m.fragmentShader.includes('rf0 = mix(') || !m.fragmentShader.includes('max( distance') || !m.fragmentShader.includes('vec3 wc='))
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
      /* pha sóng ph = d·k + t·ω: theo thời gian vạch có pha cố định chạy về phía độ sâu nhỏ -> sóng lan VÀO bờ.
       * Dựng đỉnh ở chỗ nông, vỡ thành vạch bọt (0.1–1.5m nước, như sóng cao ~0.6m), bọt ren phía sau, nước tràn lên cát rồi rút cùng nhịp */
      vertexShader: `uniform sampler2D hMap;uniform vec3 org;uniform float span,uTime;varying vec3 vW;varying float vDepth;${NOISE_GLSL}
 float wph(vec2 p,float d){return d*.9+uTime*.78+fb(p*.025)*2.2;}
 void main(){vec4 w=modelMatrix*vec4(position,1.);vec2 uv=(w.xz-org.xz)/span+.5;float h=texture2D(hMap,uv).r*12.-8.;vDepth=-h;
  float f=fract(wph(w.xz,vDepth)/6.2832);
  float crest=pow(f,5.)*smoothstep(.1,.7,vDepth)*(1.-smoothstep(1.1,1.9,vDepth));
  w.y=.05+crest*.38;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `uniform float uTime;uniform vec3 col;varying vec3 vW;varying float vDepth;${NOISE_GLSL}
 float wph(vec2 p,float d){return d*.9+uTime*.78+fb(p*.025)*2.2;}
 void main(){float d=vDepth;if(d<-1.3||d>1.7)discard;
  float n=fb(vW.xz*.45+uTime*.04),n2=fb(vW.xz*1.9-uTime*.07),lace=smoothstep(.35,.62,n*.65+n2*.5);
  float f=fract(wph(vW.xz,d)/6.2832);
  float brk=smoothstep(.86,.97,f)*smoothstep(1.,.95,f)*smoothstep(.12,.6,d)*(1.-smoothstep(.9,1.5,d));
  float wash=smoothstep(.0,.06,f)*smoothstep(.45,.0,f)*smoothstep(1.3,.15,d)*smoothstep(-.3,.2,d);
  float sw=fract(wph(vW.xz,0.)/6.2832),reach=.9*pow(1.-sw,1.6)*(.75+.5*n);
  float e=-d,run=smoothstep(reach,reach-.12,e)*smoothstep(-.35,.05,e);
  float front=smoothstep(.16,0.,abs(e-reach))*step(-.2,e)*(1.-sw*.6);
  float foam=max(max(brk,wash*.55*lace),max(run*.45*lace,front*.9));
  if(foam<.02)discard;gl_FragColor=vec4(col,clamp(foam*1.2,0.,.95));}`,
    }),
  );
  surf.rotation.x = -Math.PI / 2;
  surf.position.set(HX, 0, HZ);
  surf.renderOrder = 1;
  scene.add(surf);
  // bọt sóng quanh bãi đáp đảo đông bắc (cùng shader, bản đồ độ sâu riêng)
  {
    const m2 = surf.material.clone();
    m2.uniforms = { ...surfU, hMap: { value: depthMap(H2.x, H2.z, H2.s) }, org: { value: new THREE.Vector3(H2.x, 0, H2.z) }, span: { value: H2.s } };
    const s2 = new THREE.Mesh(new THREE.PlaneGeometry(H2.s, H2.s, 300, 300), m2);
    s2.rotation.x = -Math.PI / 2;
    s2.position.set(H2.x, 0, H2.z);
    s2.renderOrder = 1;
    scene.add(s2);
  }
  return { surf, surfU };
}
