/* Hai đàn hải âu: cánh vỗ/lượn trong vertex shader, bay theo con đầu đàn */
import * as THREE from 'three';
import { CAM0 } from './terrain.js';
import { WIND, rnd } from './util.js';

function gullGeo() {
  const P = [],
    A = [];
  const tri = (a, b, c, wa, wb, wc) => {
    P.push(...a, ...b, ...c);
    A.push(wa, wb, wc);
  };
  // thân
  tri([0, 0, 0.55], [0.09, 0, 0], [0, 0.07, 0], 0, 0, 0);
  tri([0, 0, 0.55], [0, 0.07, 0], [-0.09, 0, 0], 0, 0, 0);
  tri([0, 0, 0.55], [-0.09, 0, 0], [0, -0.06, 0], 0, 0, 0);
  tri([0, 0, 0.55], [0, -0.06, 0], [0.09, 0, 0], 0, 0, 0);
  tri([0, 0, -0.5], [0, 0.07, 0], [0.09, 0, 0], 0, 0, 0);
  tri([0, 0, -0.5], [-0.09, 0, 0], [0, 0.07, 0], 0, 0, 0);
  tri([0, 0, -0.5], [0.09, 0, 0], [0, -0.06, 0], 0, 0, 0);
  tri([0, 0, -0.5], [0, -0.06, 0], [-0.09, 0, 0], 0, 0, 0);
  tri([0, 0, -0.45], [0.12, 0, -0.7], [-0.12, 0, -0.7], 0, 0, 0);
  // cánh
  for (const s of [1, -1]) {
    const r = [0, 0.02, 0.16],
      r2 = [0, 0.02, -0.12],
      e = [s * 0.62, 0.06, 0.12],
      e2 = [s * 0.6, 0.04, -0.1],
      t = [s * 1.3, 0, -0.18];
    tri(r, e, r2, 0, 0.48, 0);
    tri(r2, e, e2, 0, 0.48, 0.46);
    tri(e, t, e2, 0.48, 1, 0.46);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('aw', new THREE.Float32BufferAttribute(A, 1));
  g.computeVertexNormals();
  return g;
}

export function addBirds(scene) {
  const GB = 26,
    gulls = new THREE.InstancedMesh(gullGeo(), new THREE.MeshStandardMaterial({ color: 0xe9e6e0, roughness: 0.7, side: THREE.DoubleSide }), GB);
  const gPh = new Float32Array(GB);
  for (let i = 0; i < GB; i++) gPh[i] = Math.random() * 100;
  gulls.geometry.setAttribute('ph', new THREE.InstancedBufferAttribute(gPh, 1));
  gulls.material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND;
    sh.vertexShader =
      'uniform float uTime;attribute float aw;attribute float ph;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 float glide=smoothstep(-.3,.3,sin(uTime*.45+ph));float fl=sin(uTime*7.5+ph*3.)*mix(.15,.95,glide)+mix(.12,.05,glide);
 transformed.y+=aw*1.25*fl;transformed.x*=1.-aw*abs(fl)*.18;transformed.y-=aw*aw*.12;`
      );
  };
  gulls.frustumCulled = false;
  scene.add(gulls);

  const gOff = [];
  for (let i = 0; i < GB; i++) {
    const flock = i < 18 ? 0 : 1;
    gOff.push({ f: flock, o: new THREE.Vector3(rnd(-9, 9), rnd(-3, 3), rnd(-7, 7)), w: rnd(0.3, 1), p: rnd(0, 6.28), s: rnd(0.75, 1.15) });
  }
  const gp = new THREE.Vector3(),
    gq = new THREE.Vector3(),
    off = new THREE.Vector3(),
    gm = new THREE.Matrix4(),
    gQ = new THREE.Quaternion(),
    gS = new THREE.Vector3(),
    gE = new THREE.Euler();
  function leader(f, t, out) {
    if (f == 0) {
      const a = t * 0.075;
      return out.set(CAM0.x - 62 + Math.cos(a) * 38, CAM0.y + 14 + Math.sin(t * 0.13) * 5, CAM0.z + Math.sin(a) * 58);
    }
    const a = -t * 0.06 + 2;
    return out.set(-900 + Math.cos(a) * 200, 120 + Math.sin(t * 0.2) * 15, -650 + Math.sin(a) * 160);
  }
  function update(t) {
    for (let i = 0; i < GB; i++) {
      const b = gOff[i],
        tt = t - i * 0.05;
      leader(b.f, tt, gp);
      leader(b.f, tt + 0.25, gq);
      off.copy(b.o).add(gS.set(Math.sin(t * b.w + b.p) * 2, Math.sin(t * b.w * 1.3 + b.p) * 1.2, Math.cos(t * b.w * 0.8 + b.p) * 2));
      gp.add(off);
      gq.add(off);
      const dir = gq.sub(gp).normalize();
      const yaw = Math.atan2(dir.x, dir.z),
        pitch = -Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      gE.set(pitch, yaw, Math.sin(t * 0.7 + b.p) * 0.25, 'YXZ');
      gQ.setFromEuler(gE);
      const sc = (b.f ? 3 : 1.7) * b.s;
      gS.set(sc, sc, sc);
      gm.compose(gp, gQ, gS);
      gulls.setMatrixAt(i, gm);
    }
    gulls.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { gulls, update, leader };
}
