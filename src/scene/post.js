/* Hậu kỳ: chặn NaN/HDR -> bloom -> output -> chỉnh màu (bão hòa, tương phản, ấm, vignette) */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';

export function createComposer(renderer, scene, cam) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, cam));
  // kẹp HDR và loại NaN/Inf trước bloom (tránh "đốm đen/trắng" lan rộng)
  composer.addPass(
    new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: VS,
      fragmentShader:
        'uniform sampler2D tDiffuse;varying vec2 vUv;bool bad(float x){return (floatBitsToUint(x)&0x7f800000u)==0x7f800000u;}void main(){vec4 c=texture2D(tDiffuse,vUv);vec3 r=clamp(c.rgb,vec3(0.),vec3(12.));if(bad(c.r)||bad(c.g)||bad(c.b))r=vec3(0.);gl_FragColor=vec4(r,1.);}',
    })
  );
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
  return { composer, bloom, grade };
}
