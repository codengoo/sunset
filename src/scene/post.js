/* Hậu kỳ: [chặn NaN/HDR + SSAO] -> bloom -> output (ACES) -> chỉnh màu (bão hòa, tương phản, ấm, vignette)
 * SSAO tự viết dùng depth thật của RenderPass (đúng với lá cây alpha-test và gió trong shader,
 * khác SSAOPass/SAOPass của three phải vẽ lại cảnh bằng vật liệu thay thế). */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';

const AO_FS = `uniform sampler2D tDepth;uniform mat4 pInv;uniform vec2 res;uniform float radius,strength,py;varying vec2 vUv;
vec3 vpos(vec2 uv){float d=texture2D(tDepth,uv).r;vec4 p=pInv*vec4(uv*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
void main(){float d=texture2D(tDepth,vUv).r;if(d>=.99999){gl_FragColor=vec4(1.,-1e4,0.,1.);return;}
 vec3 P=vpos(vUv);vec2 px=1./res;
 vec3 pr=vpos(vUv+vec2(px.x,0.)),pl=vpos(vUv-vec2(px.x,0.)),pu=vpos(vUv+vec2(0.,px.y)),pd=vpos(vUv-vec2(0.,px.y));
 vec3 dx=abs(pr.z-P.z)<abs(P.z-pl.z)?pr-P:P-pl,dy=abs(pu.z-P.z)<abs(P.z-pd.z)?pu-P:P-pd;
 vec3 N=normalize(cross(dx,dy));
 float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 float rs=min(radius*py/(-P.z)*.5,.12),occ=0.;
 for(int i=0;i<SAMPLES;i++){float t=(float(i)+ign)/float(SAMPLES),a=t*43.98+ign*6.2832;
  vec2 o=vec2(cos(a),sin(a))*t*rs;o.x*=res.y/res.x;vec3 v=vpos(vUv+o)-P;float l=length(v);
  occ+=max(0.,dot(v,N)/(l+1e-4)-.12)*smoothstep(radius*2.,radius*.6,l);}
 float ao=clamp(1.-occ/float(SAMPLES)*strength,0.,1.);ao=mix(ao,1.,smoothstep(70.,180.,-P.z));
 gl_FragColor=vec4(ao,P.z,0.,1.);}`;

// làm mịn 4x4 (khớp mẫu nhiễu 4x4) có trọng số theo độ sâu
const BLUR_FS = `uniform sampler2D tAO;uniform vec2 res;varying vec2 vUv;
void main(){vec2 c=texture2D(tAO,vUv).rg;if(c.y<-9e3){gl_FragColor=vec4(1.);return;}float s=0.,w=0.;
 for(int j=0;j<4;j++)for(int i=0;i<4;i++){vec2 o=(vec2(float(i),float(j))-1.5)/res;vec2 v=texture2D(tAO,vUv+o).rg;
  float k=exp(-abs(v.y-c.y)/(.03*abs(c.y)+.05));s+=v.x*k;w+=k;}
 gl_FragColor=vec4(s/max(w,1e-4));}`;

// chặn HDR/NaN (giữ cho bloom sạch) + nhân AO
const COMP_FS = `uniform sampler2D tDiffuse,tAO;uniform float useAO;varying vec2 vUv;
bool bad(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}
void main(){vec4 c=texture2D(tDiffuse,vUv);vec3 r=clamp(c.rgb,vec3(0.),vec3(12.));if(bad(c.r)||bad(c.g)||bad(c.b))r=vec3(0.);
 if(useAO>.5)r*=texture2D(tAO,vUv).r;gl_FragColor=vec4(r,1.);}`;

class AOClampPass extends Pass {
  constructor(cam) {
    super();
    this.cam = cam;
    this.ao = true;
    this.scale = 1;
    this.samples = 12;
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtA = rt();
    this.rtB = rt();
    this.aoMat = this.makeAO(12);
    this.blurMat = new THREE.ShaderMaterial({ uniforms: { tAO: { value: null }, res: { value: new THREE.Vector2() } }, vertexShader: VS, fragmentShader: BLUR_FS });
    this.compMat = new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null }, tAO: { value: null }, useAO: { value: 1 } }, vertexShader: VS, fragmentShader: COMP_FS });
    this.quad = new FullScreenQuad(null);
  }
  makeAO(n) {
    return new THREE.ShaderMaterial({
      defines: { SAMPLES: n },
      uniforms: { tDepth: { value: null }, pInv: { value: new THREE.Matrix4() }, res: { value: new THREE.Vector2() }, radius: { value: 1.6 }, strength: { value: 2.2 }, py: { value: 1 } },
      vertexShader: VS,
      fragmentShader: AO_FS,
    });
  }
  setup({ ao, scale, samples }) {
    this.ao = ao;
    if (samples != this.samples) {
      this.aoMat.dispose();
      this.aoMat = this.makeAO(samples);
      this.samples = samples;
    }
    if (scale != this.scale) {
      this.scale = scale;
      if (this.w) this.setSize(this.w, this.h);
    }
  }
  setSize(w, h) {
    this.w = w;
    this.h = h;
    const aw = Math.max(1, Math.round(w * this.scale)),
      ah = Math.max(1, Math.round(h * this.scale));
    this.rtA.setSize(aw, ah);
    this.rtB.setSize(aw, ah);
  }
  render(renderer, writeBuffer, readBuffer) {
    const useAO = this.ao && readBuffer.depthTexture;
    if (useAO) {
      const u = this.aoMat.uniforms;
      u.tDepth.value = readBuffer.depthTexture;
      u.pInv.value.copy(this.cam.projectionMatrixInverse);
      u.res.value.set(this.rtA.width, this.rtA.height);
      u.py.value = this.cam.projectionMatrix.elements[5];
      this.quad.material = this.aoMat;
      renderer.setRenderTarget(this.rtA);
      this.quad.render(renderer);
      this.blurMat.uniforms.tAO.value = this.rtA.texture;
      this.blurMat.uniforms.res.value.set(this.rtA.width, this.rtA.height);
      this.quad.material = this.blurMat;
      renderer.setRenderTarget(this.rtB);
      this.quad.render(renderer);
    }
    const c = this.compMat.uniforms;
    c.tDiffuse.value = readBuffer.texture;
    c.tAO.value = this.rtB.texture;
    c.useAO.value = useAO ? 1 : 0;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
}

export function createComposer(renderer, scene, cam) {
  const composer = new EffectComposer(renderer);
  // depth thật của cảnh cho SSAO (cả hai bộ đệm vì RenderPass vẽ vào readBuffer hiện tại)
  for (const rt of [composer.renderTarget1, composer.renderTarget2]) {
    rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height);
    rt.depthTexture.type = THREE.UnsignedIntType;
  }
  composer.addPass(new RenderPass(scene, cam));
  const ao = new AOClampPass(cam);
  composer.addPass(ao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.25, 2.4);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, sat: { value: 1.35 }, con: { value: 1.08 }, warm: { value: 0 }, vig: { value: 0.35 } },
    vertexShader: VS,
    fragmentShader:
      'uniform sampler2D tDiffuse;uniform float sat,con,warm,vig;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);float l=dot(c.rgb,vec3(.2126,.7152,.0722));vec3 r=mix(vec3(l),c.rgb,sat);r=(r-.5)*con+.5;r*=mix(vec3(1.),vec3(1.06,.99,.93),warm);float d=distance(vUv,vec2(.5));r*=1.-vig*smoothstep(.35,.85,d);gl_FragColor=vec4(clamp(r,0.,1.),c.a);}',
  });
  composer.addPass(grade);
  return { composer, bloom, grade, ao };
}
