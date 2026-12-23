/* Mây trôi: một tấm phẳng cao 2300m, mật độ fbm trong shader */
import * as THREE from 'three';
import { WIND } from './util.js';

export const CL_DAY = new THREE.Color(2.3, 2.25, 2.2),
  CL_PINK = new THREE.Color(1.5, 0.5, 0.6),
  CL_NIGHT = new THREE.Color(0.03, 0.035, 0.055),
  CL_ORG = new THREE.Color(1.9, 0.75, 0.3);

export function addClouds(scene) {
  const cloudU = { uTime: WIND, sunDir: { value: new THREE.Vector3() }, uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uCover: { value: 0.5 } };
  const clouds = new THREE.Mesh(
    new THREE.PlaneGeometry(64000, 64000),
    new THREE.ShaderMaterial({
      uniforms: cloudU,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `uniform float uTime,uCover;uniform vec3 sunDir,uLit,uShade;varying vec3 vW;
 float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y);}
 float fb(vec2 p){float s=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){s+=a*ns(p);p=m*p;a*=.5;}return s;}
 float dens(vec2 p){return fb(p)+.3*fb(p*2.9+vec2(3.1,-1.7)-uTime*.006);}
 void main(){vec2 p=vW.xz*.00024+vec2(uTime*.0045,uTime*.0018);
  float n=dens(p);float d=smoothstep(uCover,uCover+.32,n);if(d<.004)discard;
  vec2 sd=normalize(sunDir.xz+1e-4)*.05;float lit=clamp(.6+(n-dens(p+sd))*3.2,0.,1.);
  vec3 V=normalize(vW-cameraPosition);float fw=pow(max(dot(V,normalize(sunDir)),0.),5.);
  vec3 col=mix(uShade,uLit,lit*(1.-d*.35))+uLit*fw*(1.-d*.6)*1.6;
  float dist=length(vW.xz-cameraPosition.xz);float fade=1.-smoothstep(7000.,27000.,dist);
  gl_FragColor=vec4(col,d*fade*.93);}`,
    })
  );
  clouds.rotation.x = -Math.PI / 2;
  clouds.position.y = 2300;
  clouds.renderOrder = 2;
  scene.add(clouds);
  return { clouds, cloudU };
}
