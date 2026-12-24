/* Đom đóm ban đêm: từng đàn lơ lửng ở bìa rừng, ven suối, ven hồ và trên ruộng (FAUNA_SPOTS), chỉ hiện sau hoàng hôn.
 * Mỗi con một chấm sáng vàng lục: chớp theo chu kỳ riêng (có đàn chớp đồng loạt như đom đóm rừng ngập mặn),
 * vừa chớp vừa nhích lên (nét chữ J), trôi lượn chậm. Toàn bộ chuyển động + chớp tính trong vertex shader
 * (một lượt vẽ, CPU chỉ nạp lại vị trí "nhà" khi máy quay sang ô khác). Sinh theo ô 24 m trong 95 m quanh máy quay. */
import * as THREE from 'three';
import { hAt, slope } from '../terrain.js';
import { mulberry32 } from '../rng.js';
import { FAUNA_SPOTS, eachCell } from './common.js';
import { streamDist, treesNear } from './habitat.js';

const C = 24,
  R = 95;

/** điểm hợp làm nhà cho đàn đom đóm: điểm số 0..1 */
function score(x, z) {
  const h = hAt(x, z);
  for (const P of FAUNA_SPOTS.paddies) if (Math.hypot(x - P.x, z - P.z) < P.r) return { s: 1, y: P.y != null ? P.y : h, low: true };
  for (const L of FAUNA_SPOTS.lakes) {
    const d = Math.hypot(x - L.x, z - L.z);
    if (d > L.r * 0.8 && d < L.r + 14) return { s: 0.95, y: Math.max(h, L.y), low: d < L.r };
  }
  if (h < 1.5 || h > 120 || slope(x, z, h) > 1.2) return null;
  const sd = streamDist(x, z);
  if (sd < 14) return { s: 0.9, y: h };
  const T = treesNear(x, z, 14);
  // bìa rừng: có cây quanh nhưng chỗ đứng thoáng
  if (T.c >= 1 && T.c <= 9 && T.near > 2.2) return { s: 0.45 + 0.07 * T.c, y: h };
  return null;
}

export function createFireflies(scene) {
  const MAX = 2600;
  const quad = new THREE.PlaneGeometry(1, 1);
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  geo.setAttribute('uv', quad.attributes.uv);
  const home = new Float32Array(MAX * 3),
    seed = new Float32Array(MAX * 4);
  const aH = new THREE.InstancedBufferAttribute(home, 3),
    aS = new THREE.InstancedBufferAttribute(seed, 4);
  geo.setAttribute('aHome', aH);
  geo.setAttribute('aSeed', aS);
  geo.instanceCount = 0;
  const U = { uT: { value: 0 }, uNight: { value: 0 }, uPx: { value: 600 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uT,uNight,uPx;attribute vec3 aHome;attribute vec4 aSeed;varying float vI;varying vec2 vUv;varying float vCore;
      void main(){float t=uT;vec3 p=aHome;vec4 s=aSeed;
       // trôi lượn: vài sóng sin lệch pha, mỗi con một nhịp
       p.x+=1.7*sin(t*.19*(.7+s.x)+s.y*6.28)+.45*sin(t*.83+s.z*9.1);
       p.z+=1.7*cos(t*.16*(.7+s.z)+s.x*6.28)+.45*cos(t*.71+s.y*7.3);
       p.y+=.55*sin(t*.33+s.w*6.28)+.2*sin(t*1.37+s.x*5.);
       // chớp: chu kỳ 2.2–6 s; s.y<0 -> đàn chớp đồng loạt (pha chung)
       float per=.8+1.9*fract(s.w*7.13);float ph=fract(t/per+s.x);
       float fl=smoothstep(0.,.06,ph)*(1.-smoothstep(.12,.32,ph));
       // có lúc nghỉ chớp vài giây (không phải con nào cũng sáng liên tục)
       fl*=step(.3,fract(sin(floor(t/per/5.+s.z*7.)*91.7+s.y*13.)*437.5));
       // vài con chớp đôi
       if(fract(s.z*3.7)>.6){float p2=fract(ph-.26);fl=max(fl,.8*smoothstep(0.,.04,p2)*(1.-smoothstep(.06,.16,p2)));}
       p.y+=.28*smoothstep(0.,.18,ph);
       float I=(fl+.025)*uNight;
       vec4 mv=viewMatrix*vec4(p,1.);float z=max(-mv.z,.1);
       float sz=.045+.13*fl;float px=sz*uPx/z;float mpx=max(px,3.);
       // xa: giữ tối thiểu 3 px nhưng tối đi theo diện tích (không chói ở xa)
       I*=min(1.,(px*px)/(mpx*mpx))*smoothstep(${R}.,${R - 20}.,length(p-cameraPosition));
       vCore=.022/sz;vI=I;vUv=position.xy*2.;
       mv.xy+=position.xy*sz*(mpx/px);
       gl_Position=projectionMatrix*mv;if(I<.002)gl_Position=vec4(0.,0.,-2.,1.);}`,
    fragmentShader: `varying float vI;varying vec2 vUv;varying float vCore;
      void main(){float r=length(vUv);if(r>1.)discard;
       float g=exp(-r*r*9.)*.7+smoothstep(vCore*1.6,0.,r)*4.;
       gl_FragColor=vec4(vec3(.72,1.,.22)*g*vI*7.,1.);}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = true;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), R + 5);
  mesh.renderOrder = 4;
  mesh.name = 'fireflies';
  mesh.visible = false;
  scene.add(mesh);

  const cells = new Map();
  function cell(ci, cj) {
    const key = ci + ',' + cj;
    let L = cells.get(key);
    if (L) return L;
    const r = mulberry32((ci * 15731) ^ (cj * 789221) ^ 0xf1ef),
      out = [];
    let groups = 0;
    for (let k = 0; k < 12 && groups < 2; k++) {
      const x = (ci + r()) * C,
        z = (cj + r()) * C,
        S = score(x, z);
      if (!S || r() > S.s) continue;
      groups++;
      const n = Math.round((S.low ? 30 : 16) + r() * 26),
        sync = r() < 0.35,
        ph0 = r();
      for (let i = 0; i < n; i++) {
        const a = r() * 6.283,
          rr = Math.sqrt(r()) * (S.low ? 9 : 6);
        const hx = x + Math.cos(a) * rr,
          hz = z + Math.sin(a) * rr,
          gy = S.low ? S.y : Math.max(hAt(hx, hz), 0);
        out.push(hx, gy + 0.5 + r() * (S.low ? 1.2 : 2.3), hz, sync ? ph0 + r() * 0.03 : r(), r(), r(), r());
      }
    }
    L = new Float32Array(out);
    cells.set(key, L);
    return L;
  }
  let lastKey = '',
    cap = MAX;
  function refill(cam) {
    let n = 0;
    eachCell(cam.x, cam.z, R, C, (i, j) => {
      const L = cell(i, j);
      for (let k = 0; k + 6 < L.length && n < cap; k += 7, n++) {
        home[n * 3] = L[k];
        home[n * 3 + 1] = L[k + 1];
        home[n * 3 + 2] = L[k + 2];
        seed[n * 4] = L[k + 3];
        seed[n * 4 + 1] = L[k + 4];
        seed[n * 4 + 2] = L[k + 5];
        seed[n * 4 + 3] = L[k + 6];
      }
    });
    geo.instanceCount = n;
    geo.boundingSphere.center.set(cam.x, cam.y, cam.z);
    aH.needsUpdate = aS.needsUpdate = true;
    aH.updateRange.count = n * 3;
    aS.updateRange.count = n * 4;
    if (cells.size > 400) cells.clear();
  }
  function update(tw, cam, night, level) {
    cap = level == 'low' ? 1100 : MAX;
    U.uT.value = tw;
    U.uNight.value = night;
    const vis = night > 0.02 && cam.y - Math.max(0, hAt(cam.x, cam.z)) < 160;
    mesh.visible = vis;
    if (!vis) return;
    const key = Math.floor(cam.x / 12) + ',' + Math.floor(cam.z / 12) + level;
    if (key != lastKey) {
      lastKey = key;
      refill(cam);
    }
  }
  return {
    update,
    /** vị trí nhà của con thứ i (debug) */
    home: (i) => [home[i * 3], home[i * 3 + 1], home[i * 3 + 2]],
    setPx(h) {
      U.uPx.value = h;
    },
    get count() {
      return geo.instanceCount;
    },
  };
}
