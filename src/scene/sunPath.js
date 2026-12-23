/* Quỹ đạo mặt trời trong ngày: đường nét đứt + chấm giờ có nhãn */
import * as THREE from 'three';

const PR = 6000;
function dot(col) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'),
    gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, col);
  gr.addColorStop(0.35, col);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const LBL = {};
function lbl(txt) {
  if (!LBL[txt]) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 48;
    const g = c.getContext('2d');
    g.font = '600 26px "Be Vietnam Pro",system-ui';
    g.textAlign = 'center';
    g.shadowColor = 'rgba(0,0,0,.6)';
    g.shadowBlur = 6;
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.fillText(txt, 64, 32);
    LBL[txt] = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false, transparent: true, fog: false, sizeAttenuation: false });
  }
  const s = new THREE.Sprite(LBL[txt]);
  s.scale.set(0.07, 0.026, 1);
  return s;
}

export function createSunPath(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const dotMat = new THREE.SpriteMaterial({ map: dot('rgba(255,220,170,1)'), depthWrite: false, transparent: true, fog: false, sizeAttenuation: false });
  const lineMat = new THREE.LineDashedMaterial({ color: 0xffd0a0, transparent: true, opacity: 0.55, dashSize: 60, gapSize: 60, depthWrite: false, fog: false });

  /** vecAt(phút) -> THREE.Vector3 đơn vị hướng mặt trời */
  function build(vecAt) {
    group.children.forEach((o) => o.isLine && o.geometry.dispose());
    group.clear();
    let seg = [];
    const flush = () => {
      if (seg.length > 1) group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(seg), lineMat).computeLineDistances());
      seg = [];
    };
    for (let t = 0; t <= 1440; t += 4) {
      const v = vecAt(t);
      if (v.y > -0.01) seg.push(v.multiplyScalar(PR));
      else flush();
    }
    flush();
    for (let h = 0; h < 24; h++) {
      const v = vecAt(h * 60);
      if (v.y < 0.01) continue;
      const s = new THREE.Sprite(dotMat);
      s.scale.setScalar(0.012);
      s.position.copy(v).multiplyScalar(PR);
      group.add(s);
      const l = lbl(String(h).padStart(2, '0') + 'h');
      l.position.copy(v).multiplyScalar(PR).add(new THREE.Vector3(0, PR * 0.03, 0));
      group.add(l);
    }
  }
  return { group, build, clear: () => group.clear() };
}
