/* Hiệu ứng nước dùng chung: tia nước bắn (hạt bay theo trọng lực, sương mờ dần) + vòng gợn / mảng bọt loang trên mặt nước.
 * Hạt: một THREE.Points (bể cố định, CPU tích phân vài trăm hạt). Vòng: InstancedMesh mặt phẳng, shader vẽ vòng theo tuổi. */
import * as THREE from 'three';
import { seaY } from './common.js';

const NP = 900,
  NR = 64;

export function createSplash(scene) {
  /* ---- hạt nước ---- */
  const pos = new Float32Array(NP * 3),
    vel = new Float32Array(NP * 3),
    life = new Float32Array(NP), // còn lại (s)
    life0 = new Float32Array(NP).fill(1),
    size = new Float32Array(NP),
    aA = new Float32Array(NP * 2); // [tuổi 0..1, cỡ]
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aA', new THREE.BufferAttribute(aA, 2).setUsage(THREE.DynamicDrawUsage));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  const U = { uLight: { value: new THREE.Color(1, 1, 1) }, uPx: { value: 600 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    vertexShader: `attribute vec2 aA;uniform float uPx;varying float vA;varying float vK;varying float vS;
      void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
       float s=aA.y*(1.+aA.x*1.6);gl_PointSize=clamp(s*uPx/max(-mv.z,.1),0.,64.);
       vA=aA.x;vS=aA.y;vK=aA.y<0.?0.:1.;if(aA.y<=0.)gl_PointSize=0.;}`,
    fragmentShader: `uniform vec3 uLight;varying float vA;varying float vS;
      void main(){vec2 c=gl_PointCoord*2.-1.;float r=dot(c,c);if(r>1.)discard;
       float big=smoothstep(.15,.4,vS);float a=mix((1.-r)*(1.-r)*.9,(1.-r)*.22,big)*(1.-smoothstep(.35,1.,vA));
       gl_FragColor=vec4(uLight*(.82+.18*(1.-r)),a);}`,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  pts.name = 'faunaSpray';
  scene.add(pts);
  let head = 0;
  /** n hạt tại (x,y,z): vận tốc ngang v, đứng vy, cỡ sz (m), tản r */
  function spray(x, y, z, n, v = 2, vy = 3.5, sz = 0.07, r = 0.3, dir = null) {
    for (let k = 0; k < n; k++) {
      const i = head;
      head = (head + 1) % NP;
      const a = Math.random() * 6.283,
        rr = Math.sqrt(Math.random()) * r,
        s = 0.35 + Math.random() * 0.9;
      pos[i * 3] = x + Math.cos(a) * rr;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z + Math.sin(a) * rr;
      let vx = Math.cos(a) * v * s,
        vz = Math.sin(a) * v * s;
      if (dir) {
        vx += dir[0] * (0.4 + Math.random() * 0.6);
        vz += dir[2] * (0.4 + Math.random() * 0.6);
      }
      vel[i * 3] = vx;
      vel[i * 3 + 1] = vy * (0.45 + Math.random() * 0.75);
      vel[i * 3 + 2] = vz;
      life[i] = life0[i] = 0.6 + Math.random() * 0.9;
      size[i] = sz * (0.5 + Math.random());
    }
  }

  /* ---- vòng gợn / bọt ---- */
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const rg = plane;
  const aR = new Float32Array(NR * 4); // [tuổi 0..1, kiểu (0 gợn, 1 bọt), hạt giống, sáng]
  const aRA = new THREE.InstancedBufferAttribute(aR, 4).setUsage(THREE.DynamicDrawUsage);
  rg.setAttribute('aR', aRA);
  const ringMat = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    vertexShader: `attribute vec4 aR;varying vec2 vUv;varying vec4 vR;
      void main(){vUv=uv*2.-1.;vR=aR;vec4 w=instanceMatrix*vec4(position,1.);if(aR.x>=1.)w=vec4(0.,-1e4,0.,1.);
       gl_Position=projectionMatrix*viewMatrix*modelMatrix*w;}`,
    fragmentShader: `uniform vec3 uLight;varying vec2 vUv;varying vec4 vR;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){float t=vR.x,r=length(vUv);if(r>1.)discard;float a=0.;
       if(vR.y<.5){ // gợn: 2-3 vòng đồng tâm nở ra, mảnh dần
        for(int k=0;k<3;k++){float rk=t*(1.-float(k)*.22)-float(k)*.05;if(rk<=0.)continue;
         float w=.025+.05*rk;a+=smoothstep(w,0.,abs(r-rk))*(1.-rk)*(1.-float(k)*.3);}
        a*=.55*(1.-t);gl_FragColor=vec4(uLight*vec3(.92,.96,1.),a);
       }else{ // bọt: mảng trắng lốm đốm loang ra, tan dần từ giữa
        float rr=r/(.35+.65*sqrt(t)),nz=n2(vUv*9.+vR.z*17.)*.6+n2(vUv*23.-vR.z*5.)*.4;
        float edge=smoothstep(1.,.6,rr)*smoothstep(.0,.5,rr+.4*t);
        a=edge*smoothstep(.3+.55*t,.9,nz+.25*(1.-rr))*(1.-t)*.95;gl_FragColor=vec4(uLight*vec3(.95,.97,.98),a);}
      }`,
  });
  const rings = new THREE.InstancedMesh(rg, ringMat, NR);
  rings.frustumCulled = true;
  rings.renderOrder = 2;
  rings.name = 'faunaRings';
  scene.add(rings);
  const R = Array.from({ length: NR }, () => ({ t: 1, dur: 1, x: 0, y: 0, z: 0, s: 1, sea: false }));
  let rh = 0;
  const _m = new THREE.Matrix4();
  /** vòng: kind 0 gợn, 1 bọt; s bán kính cuối (m); dur (s); sea: bám sóng */
  function ring(x, y, z, s, dur, kind = 0, sea = true) {
    const r = R[rh];
    Object.assign(r, { t: 0, dur, x, y, z, s, sea, kind, seed: Math.random() });
    rh = (rh + 1) % NR;
  }

  function update(dt, tw) {
    // hạt
    let alive = 0;
    for (let i = 0; i < NP; i++) {
      if (life[i] <= 0) {
        if (aA[i * 2 + 1] != 0) aA[i * 2 + 1] = 0;
        continue;
      }
      alive++;
      life[i] -= dt;
      vel[i * 3 + 1] -= 9.81 * dt;
      // cản không khí cho hạt nhỏ (sương)
      const drag = Math.exp(-dt * (size[i] < 0.05 ? 2.2 : 0.6));
      vel[i * 3] *= drag;
      vel[i * 3 + 2] *= drag;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (pos[i * 3 + 1] < -0.3) life[i] = 0;
      aA[i * 2] = 1 - life[i] / life0[i];
      aA[i * 2 + 1] = life[i] > 0 ? size[i] : 0;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aA.needsUpdate = true;
    pts.visible = alive > 0;
    // vòng
    let any = false;
    for (let i = 0; i < NR; i++) {
      const r = R[i];
      if (r.t < 1) {
        r.t = Math.min(1, r.t + dt / r.dur);
        any = true;
        const y = r.sea ? seaY(r.x, r.z, tw) + 0.04 : r.y + 0.02,
          s = r.s * 2;
        _m.makeScale(s, 1, s).setPosition(r.x, y, r.z);
        rings.setMatrixAt(i, _m);
      }
      aR[i * 4] = r.t;
      aR[i * 4 + 1] = r.kind;
      aR[i * 4 + 2] = r.seed;
    }
    rings.instanceMatrix.needsUpdate = true;
    aRA.needsUpdate = true;
    rings.visible = any;
    if (any) {
      // khung bao chỉ theo các vòng đang sống (vòng đã tắt dời về chỗ vòng sống đầu tiên)
      let k0 = -1;
      for (let i = 0; i < NR; i++) if (R[i].t < 1) { k0 = i; break; }
      rings.getMatrixAt(k0, _m);
      for (let i = 0; i < NR; i++) if (R[i].t >= 1) rings.setMatrixAt(i, _m);
      rings.computeBoundingSphere();
    }
  }
  return {
    spray,
    ring,
    update,
    setLight(c) {
      U.uLight.value.copy(c);
    },
    setPx(h) {
      U.uPx.value = h;
    },
  };
}
