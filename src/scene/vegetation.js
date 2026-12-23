/* Thông, cây lá rộng, dừa ven biển và thảm cỏ — tất cả instanced, đung đưa theo gió */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAM0, IC, hAt, slope } from './terrain.js';
import { M, fbm, place, rnd, tex, windy } from './util.js';

/* Pháp tuyến cầu cho thẻ lá: tán sáng mềm như khối thật */
function sphereN(g, c) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c);
    v.y = v.y * 0.6 + 0.5;
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

/* --- Thông: cành kim (thẻ alpha) xếp tầng, rủ xuống --- */
const needleTex = () =>
  tex(256, 128, (g) => {
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const y0 = 64 + (k - 1) * 26,
        len = 230 - Math.abs(k - 1) * 50;
      g.strokeStyle = '#3b2a1c';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(4, 64);
      g.quadraticCurveTo(len * 0.5, y0, len, y0 + 4);
      g.stroke();
      for (let x = 8; x < len; x += 3.2) {
        const t = x / len,
          yy = 64 + (y0 - 64) * Math.min(1, t * 1.6),
          L = (1 - t * 0.7) * 22;
        for (const s of [-1, 1]) {
          g.strokeStyle = `hsl(${rnd(95, 135)},${rnd(30, 50)}%,${rnd(14, 28)}%)`;
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(x, yy);
          g.lineTo(x + L * 0.55, yy + s * L);
          g.stroke();
        }
      }
    }
  });
function pineGeo() {
  const parts = [];
  const tiers = 9;
  for (let k = 0; k < tiers; k++) {
    const u = k / tiers,
      y = 1.6 + k * 0.62,
      r = (1 - u) * 2.3 + 0.35,
      nb = Math.max(4, Math.round(8 - k * 0.5));
    for (let j = 0; j < nb; j++) {
      const g = new THREE.PlaneGeometry(r, r * 0.55);
      g.translate(r / 2, 0, 0);
      g.rotateX(rnd(-0.5, 0.5));
      g.rotateZ(-rnd(0.15, 0.45) - u * 0.2);
      g.rotateY((j / nb) * 6.283 + k * 0.7 + rnd(-0.2, 0.2));
      g.translate(0, y, 0);
      sphereN(g, new THREE.Vector3(0, y - 0.4, 0));
      parts.push(g);
    }
  }
  const top = new THREE.PlaneGeometry(0.7, 1.4);
  top.translate(0, 1.6 + tiers * 0.62 + 0.4, 0);
  sphereN(top, new THREE.Vector3(0, 1.6 + tiers * 0.62, 0));
  parts.push(top);
  const top2 = top.clone();
  top2.rotateY(Math.PI / 2);
  parts.push(top2);
  return mergeGeometries(parts);
}

/* --- Cây lá rộng: cụm thẻ lá alpha --- */
const leafTex = () =>
  tex(256, 256, (g) => {
    for (let i = 0; i < 70; i++) {
      const x = rnd(30, 226),
        y = rnd(30, 226),
        a = rnd(0, 6.28),
        L = rnd(14, 26);
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = `hsl(${rnd(85, 115)},${rnd(35, 60)}%,${rnd(20, 38)}%)`;
      g.beginPath();
      g.ellipse(0, 0, L, L * 0.42, 0, 0, 6.28);
      g.fill();
      g.strokeStyle = 'rgba(255,255,220,.25)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(-L, 0);
      g.lineTo(L, 0);
      g.stroke();
      g.restore();
    }
  });
function broadGeo() {
  const parts = [];
  const tr = new THREE.CylinderGeometry(0.16, 0.3, 3.4, 7);
  tr.translate(0, 1.7, 0);
  for (let i = 0; i < 34; i++) {
    const g = new THREE.PlaneGeometry(1.9, 1.9);
    const v = new THREE.Vector3().randomDirection().multiply(new THREE.Vector3(2, 1.4, 2));
    g.lookAt(v);
    g.translate(v.x, 4.2 + v.y, v.z);
    sphereN(g, new THREE.Vector3(0, 4.2, 0));
    parts.push(g);
  }
  return { leaf: mergeGeometries(parts), trunk: tr };
}

/* --- Dừa ven biển: thân cong, tàu lá rủ --- */
const frondTex = () =>
  tex(128, 512, (g) => {
    for (let y = 8; y < 500; y += 7) {
      const L = (1 - Math.abs(y / 512 - 0.42) * 1.55) * 58 + 4;
      for (const s of [-1, 1]) {
        g.strokeStyle = `hsl(${rnd(80, 100)},${rnd(40, 58)}%,${rnd(20, 34)}%)`;
        g.lineWidth = 3.2;
        g.beginPath();
        g.moveTo(64, y);
        g.quadraticCurveTo(64 + s * L * 0.45, y + 5, 64 + s * L, y + 26);
        g.stroke();
      }
    }
    g.strokeStyle = '#6b7a3a';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(64, 0);
    g.lineTo(64, 510);
    g.stroke();
  });
function palmGeo() {
  const H = 7.5,
    top = new THREE.Vector3(1.7, H, 0);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0.2, H * 0.55, 0), top);
  const tr = new THREE.TubeGeometry(curve, 24, 0.24, 8, false);
  const p = tr.attributes.position,
    c = [];
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, p.getY(i) / H)),
      pt = curve.getPoint(t),
      v = new THREE.Vector3().fromBufferAttribute(p, i);
    v.sub(pt)
      .multiplyScalar(1.15 - 0.5 * t)
      .add(pt);
    p.setXYZ(i, v.x, v.y, v.z);
    const b = 0.75 + 0.25 * Math.sin(v.y * 11);
    c.push(0.33 * b, 0.25 * b, 0.17 * b);
  }
  tr.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  tr.computeVertexNormals();
  const fr = [];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const L = rnd(3.6, 4.6),
      g = new THREE.PlaneGeometry(1.5, L, 2, 12);
    const q = g.attributes.position;
    const lift = rnd(0.2, 0.65);
    for (let j = 0; j < q.count; j++) {
      const x = q.getX(j),
        a = q.getY(j) + L / 2,
        u = a / L;
      q.setXYZ(j, x * (1 - u * 0.35), a * lift - u * u * L * 0.85 + Math.abs(x) * 0.35, a);
    }
    g.computeVertexNormals();
    g.rotateY((i / n) * 6.283 + rnd(-0.2, 0.2));
    g.translate(top.x, top.y, top.z);
    fr.push(g);
  }
  return { trunk: tr, leaf: mergeGeometries(fr) };
}

const ok = (x, z, lo, hi, sl, minCam) => {
  const h = hAt(x, z);
  return h > lo && h < hi && slope(x, z, h) < sl && Math.hypot(x - CAM0.x, z - CAM0.z) > minCam ? h : null;
};

export const GRASS_MAX = 36000;

/** Thêm toàn bộ thảm thực vật; trả về { grass, casters } để điều chỉnh chất lượng. */
export function addVegetation(scene) {
  // thông
  const pine = new THREE.InstancedMesh(
    pineGeo(),
    windy(new THREE.MeshStandardMaterial({ map: needleTex(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9 }), 0.0012, 2.1),
    700
  );
  const pineT = new THREE.InstancedMesh(
    (() => {
      const g = new THREE.CylinderGeometry(0.14, 0.28, 2.4, 6);
      g.translate(0, 1.2, 0);
      return g;
    })(),
    new THREE.MeshStandardMaterial({ color: 0x3e2b1e, roughness: 1 }),
    700
  );
  let np = 0;
  for (let i = 0; i < 12000 && np < 700; i++) {
    const x = IC.x + rnd(-180, 180),
      z = rnd(-180, 180),
      h = ok(x, z, 9, 36, 1.5, 26);
    if (h == null || fbm(x * 0.03 + 9, z * 0.03) < 0.45) continue;
    const s = rnd(0.7, 1.5),
      sy = s * rnd(0.85, 1.25);
    place(pine, np, x, h - 0.2, z, s, sy, new THREE.Color().setHSL(rnd(0.2, 0.32), rnd(0.2, 0.4), rnd(0.72, 0.92)));
    pineT.setMatrixAt(np, M);
    np++;
  }
  pine.count = pineT.count = np;

  // lá rộng
  const bg = broadGeo(),
    bmat = windy(new THREE.MeshStandardMaterial({ map: leafTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 }), 0.0035, 2);
  const broad = new THREE.InstancedMesh(bg.leaf, bmat, 420),
    broadT = new THREE.InstancedMesh(bg.trunk, new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }), 420);
  let nb2 = 0;
  for (let i = 0; i < 12000 && nb2 < 420; i++) {
    const x = IC.x + rnd(-170, 170),
      z = rnd(-170, 170),
      h = ok(x, z, 3, 16, 1.4, 24);
    if (h == null || fbm(x * 0.04 - 3, z * 0.04 + 5) < 0.4) continue;
    const s = rnd(0.7, 1.35);
    place(broad, nb2, x, h - 0.2, z, s, s * rnd(0.9, 1.2), new THREE.Color().setHSL(rnd(0.2, 0.3), rnd(0.3, 0.6), rnd(0.45, 0.75)));
    broadT.setMatrixAt(nb2, M);
    nb2++;
  }
  broad.count = broadT.count = nb2;

  // dừa
  const pg = palmGeo();
  const palm = new THREE.InstancedMesh(
    pg.leaf,
    windy(new THREE.MeshStandardMaterial({ map: frondTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 }), 0.0022, 2.4),
    90
  );
  const palmT = new THREE.InstancedMesh(pg.trunk, windy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 0.0022, 2.4), 90);
  let npm = 0;
  for (let i = 0; i < 20000 && npm < 90; i++) {
    const x = IC.x + rnd(-200, 200),
      z = rnd(-200, 200),
      h = ok(x, z, 0.5, 4.5, 2.5, 15);
    if (h == null) continue;
    const s = rnd(0.75, 1.25);
    place(palm, npm, x, h - 0.3, z, s, s * rnd(0.85, 1.2), new THREE.Color().setHSL(rnd(0.22, 0.3), 0.5, rnd(0.55, 0.8)));
    palmT.setMatrixAt(npm, M);
    npm++;
  }
  palm.count = palmT.count = npm;

  // cỏ quanh chỗ đứng
  const blade = new THREE.PlaneGeometry(0.09, 0.6, 1, 4);
  blade.translate(0, 0.3, 0);
  {
    const p = blade.attributes.position,
      c = [];
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 0.6;
      p.setX(i, p.getX(i) * (1 - y * 0.9));
      p.setZ(i, y * y * 0.12);
      c.push(0.06 + 0.22 * y, 0.13 + 0.3 * y, 0.04 + 0.08 * y);
    }
    blade.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    blade.computeVertexNormals();
  }
  const grass = new THREE.InstancedMesh(blade, windy(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), 0.35, 2), GRASS_MAX);
  // Các ngọn cỏ được đặt ngẫu nhiên đều, nên giảm `count` = bỏ bớt ngẫu nhiên (vẫn phủ đều).
  let ng = 0;
  for (let i = 0; i < 200000 && ng < GRASS_MAX; i++) {
    const a = Math.random() * 6.283,
      r = Math.sqrt(Math.random()) * 70,
      x = CAM0.x + Math.cos(a) * r,
      z = CAM0.z + Math.sin(a) * r,
      h = hAt(x, z);
    if (h < 2.6 || h > 30 || slope(x, z, h) > 1.8) continue;
    const s = rnd(0.6, 1.7);
    place(grass, ng, x, h - 0.05, z, s * rnd(0.8, 1.3), s, new THREE.Color().setHSL(rnd(0.17, 0.27), rnd(0.4, 0.7), rnd(0.5, 0.9)));
    ng++;
  }
  grass.count = ng;
  grass.userData.full = ng;
  grass.receiveShadow = true;
  const casters = [pine, pineT, broad, broadT, palm, palmT];
  casters.forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
  });
  scene.add(grass);
  return { grass, casters };
}
