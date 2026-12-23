/* Bầu trời vật lý (Preetham) + lớp chạng vạng + sao + môi trường PMREM */
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export function addSky(scene, renderer) {
  const sky = new Sky();
  // chặn NaN/HDR quá lớn ngay trong shader bầu trời
  sky.material.fragmentShader = sky.material.fragmentShader.replace(
    'gl_FragColor = vec4( retColor, 1.0 );',
    'retColor=min(max(retColor,vec3(0.)),vec3(60.));if(!(retColor.r<1e3&&retColor.g<1e3&&retColor.b<1e3))retColor=vec3(0.);gl_FragColor = vec4( retColor, 1.0 );'
  );
  sky.scale.setScalar(45000);
  const su = sky.material.uniforms;
  su.turbidity.value = 6;
  su.rayleigh.value = 2.2;
  su.mieCoefficient.value = 0.004;
  su.mieDirectionalG.value = 0.93;
  scene.add(sky);

  // môi trường phản chiếu từ bầu trời
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  let envRT = null;
  function refreshEnv() {
    envScene.add(sky);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene);
    scene.add(sky);
    scene.environment = envRT.texture;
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
      uniforms: { sunDir: { value: new THREE.Vector3() }, k: { value: 0 }, night: { value: 0 } },
      vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 sunDir;uniform float k,night;varying vec3 vD;
 void main(){float h=max(vD.y,0.);vec2 a=normalize(vD.xz+1e-5),b=normalize(sunDir.xz+1e-5);float f=dot(a,b)*.5+.5;
  vec3 zen=vec3(.035,.07,.2)*(1.-night*.75);
  vec3 glow=(1.-night*.85)*mix(vec3(.55,.2,.28),vec3(1.4,.55,.18),pow(f,3.))*exp(-h*9.)*(.25+pow(f,4.)*1.4);
  vec3 belt=vec3(.35,.18,.3)*exp(-pow((h-.08)*14.,2.))*(1.-f)*.8;
  vec3 c=(zen*(.4+h)+glow+belt)*k;if(vD.y<0.)c*=.25;gl_FragColor=vec4(c,1.);}`,
    })
  );
  scene.add(twi);
  twi.renderOrder = -1;
  stars.renderOrder = -2;

  return { sky, su, stars, twi, refreshEnv };
}
