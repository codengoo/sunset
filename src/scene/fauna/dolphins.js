/* Cá heo mũi chai (dựng bằng code): thân thoi tiện theo mặt cắt thật (mõm ngắn, trán dưa, thân thon về cuống đuôi dẹt),
 * vây lưng cong lưỡi liềm, hai vây ngực, vây đuôi nằm ngang có khía giữa; màu tối lưng / xám hông / bụng trắng.
 * Đàn 4–6 con bơi theo vòng ngoài khơi; mỗi con tự lặn – trồi lưng thở (phụt hơi) – thỉnh thoảng nhảy vòng cung
 * (có khi nhảy đôi), tóe nước + bọt khi lao lên và khi rơi xuống. Quẫy đuôi trong vertex shader.
 * LOD: < 160 m lưới đủ, < 1.1 km lưới thô, xa hơn ẩn; chỉ mô phỏng đàn trong 1.4 km quanh máy quay. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fin, loftBody, mat4, paint, patchVS, seaY, setInst, ss } from './common.js';
import { hAt } from '../terrain.js';

const PROF = [
  [1.25, 0.012, 0.012, -0.03],
  [1.2, 0.034, 0.03, -0.034],
  [1.12, 0.05, 0.046, -0.034],
  [1.05, 0.066, 0.062, -0.03],
  [1.0, 0.1, 0.1, -0.008],
  [0.94, 0.14, 0.152, 0.018],
  [0.84, 0.178, 0.198, 0.024],
  [0.66, 0.214, 0.236, 0.02],
  [0.42, 0.236, 0.262, 0.01],
  [0.16, 0.232, 0.256, 0],
  [-0.1, 0.2, 0.226, -0.005],
  [-0.4, 0.146, 0.176, 0],
  [-0.7, 0.086, 0.122, 0.01],
  [-0.95, 0.05, 0.08, 0.01],
  [-1.12, 0.032, 0.05, 0.005],
  [-1.22, 0.02, 0.03, 0],
  [-1.27, 0.004, 0.008, 0],
];
const lin = (h) => new THREE.Color(h);
const C_TOP = lin('#3a424b'),
  C_CAPE = lin('#2c333b'),
  C_SIDE = lin('#7a848e'),
  C_BELLY = lin('#ddd9d2'),
  C_EYE = lin('#111214');
/** lật gương qua mặt x=0 (giữ mặt ngoài đúng chiều) */
function mirrorX(g) {
  g = g.clone().scale(-1, 1, 1);
  const g2 = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g2.attributes)) {
    const a = g2.attributes[k],
      n = a.itemSize;
    for (let i = 0; i < a.count; i += 3)
      for (let c = 0; c < n; c++) {
        const t = a.array[(i + 1) * n + c];
        a.array[(i + 1) * n + c] = a.array[(i + 2) * n + c];
        a.array[(i + 2) * n + c] = t;
      }
  }
  return g2;
}
const strip = (g) => {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (k != 'position' && k != 'normal') g.deleteAttribute(k);
  return g;
};

function dolphinGeo(seg) {
  const body = paint(strip(loftBody(PROF, seg)), (x, y, z, nx, ny) => {
    const c = C_BELLY.clone().lerp(C_SIDE, ss(-0.62, -0.18, ny)).lerp(C_TOP, ss(-0.05, 0.55, ny));
    // áo choàng tối trên lưng từ sau đầu tới vây lưng
    c.lerp(C_CAPE, ss(0.35, 0.8, ny) * ss(0.95, 0.6, z) * ss(-0.5, -0.1, z));
    // vệt sáng chéo hông (lằn của cá heo mũi chai)
    c.lerp(C_SIDE, 0.25 * ss(0.3, 0, Math.abs(ny - 0.1 - (z - 0.2) * 0.25)) * ss(0.7, 0.3, z));
    // mắt + vệt tối mắt–mõm
    const de = Math.hypot(Math.abs(x) - 0.112, y - 0.0, z - 0.9);
    if (de < 0.03) c.lerp(C_EYE, ss(0.03, 0.014, de));
    if (z > 0.95 && ny > -0.2) c.lerp(C_TOP, 0.3);
    return [c.r, c.g, c.b];
  });
  const finCol = (dark) => (x, y, z, nx, ny) => {
    const c = dark ? C_CAPE.clone() : C_SIDE.clone().lerp(C_TOP, ss(-0.3, 0.4, ny));
    return [c.r, c.g, c.b];
  };
  const dorsal = paint(
    strip(
      fin(
        [
          [-0.13, 0],
          [-0.05, 0.1],
          [0.05, 0.2],
          [0.18, 0.29],
          [0.33, 0.335],
          [0.28, 0.26],
          [0.245, 0.16],
          [0.26, 0.06],
          [0.33, 0],
        ],
        0.03,
        mat4([0, 0.205, -0.02], [0, Math.PI / 2, 0]),
      ),
    ),
    finCol(true),
  );
  const flipR = (() => {
    const g = fin(
      [
        [0, 0],
        [0.1, 0.02],
        [0.2, 0.08],
        [0.27, 0.16],
        [0.22, 0.175],
        [0.12, 0.14],
        [0.02, 0.13],
      ],
      0.022,
    );
    g.rotateX(-Math.PI / 2);
    g.rotateZ(-0.5);
    g.rotateY(-0.4);
    g.translate(0.16, -0.12, 0.64);
    return paint(strip(g), finCol(false));
  })();
  const flipL = mirrorX(flipR);
  const fluke = (() => {
    const half = [
      [0, -0.03],
      [0.08, 0.03],
      [0.18, 0.1],
      [0.28, 0.18],
      [0.315, 0.235],
      [0.27, 0.24],
      [0.17, 0.22],
      [0.07, 0.2],
    ];
    const pts = [...half, [0, 0.15], ...half
      .slice(1)
      .reverse()
      .map(([x, y]) => [-x, y])];
    const g = fin(pts, 0.024);
    g.rotateX(-Math.PI / 2);
    g.translate(0, 0, -1.2);
    return paint(strip(g), finCol(false));
  })();
  const g = mergeGeometries([body, dorsal, flipR, flipL, fluke]);
  g.computeBoundingSphere();
  g.boundingSphere.radius = 2;
  return g;
}

/** quẫy đuôi: cong thân theo phương đứng, biên độ lớn dần về đuôi (pha, biên độ theo từng con) */
function dolphinMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0, envMapIntensity: 0.9 });
  return patchVS(m, {
    key: 'dolphin',
    decl: 'attribute vec2 aSw;',
    body: `{float s=clamp((.35-position.z)/1.9,0.,1.25);float w=aSw.x-2.3*s;
      transformed.y+=aSw.y*(s*s*sin(w)-.06*sin(aSw.x+.6)*(1.-s));
      float dd=aSw.y*(2.*s*sin(w)-2.3*s*s*cos(w))/1.9;objectNormal=normalize(objectNormal+vec3(0.,0.,objectNormal.y*dd));}`,
  });
}

/* Vùng bơi của các đàn (ngoài khơi, nước sâu > 4 m): vòng elip quanh tâm */
const PODS = [
  { cx: -205, cz: -55, rx: 115, rz: 150, n: 5, dir: 1, seed: 1 }, // ngoài khơi phía tây đảo chính (khung nhìn hoàng hôn)
  { cx: 420, cz: 330, rx: 160, rz: 90, n: 4, dir: -1, seed: 2 }, // đông nam đảo chính
  { cx: -850, cz: 640, rx: 130, rz: 210, n: 6, dir: 1, seed: 3 }, // giữa biển, gần bờ đông Núi Mây
  { cx: 900, cz: -420, rx: 110, rz: 180, n: 5, dir: -1, seed: 4 }, // ngoài khơi Vọng Hải
];

export function createDolphins(scene, fx, events) {
  const gHi = dolphinGeo(20),
    gLo = dolphinGeo(8);
  const mat = dolphinMat();
  const MAX = PODS.reduce((s, p) => s + p.n, 0);
  const mk = (g) => {
    const a = new Float32Array(MAX * 2);
    const ia = new THREE.InstancedBufferAttribute(a, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSw', ia);
    const m = new THREE.InstancedMesh(g, mat, MAX);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = true;
    m.castShadow = true;
    m.name = 'dolphins';
    scene.add(m);
    return { m, a, ia };
  };
  const HI = mk(gHi),
    LO = mk(gLo);

  /* mỗi đàn: vị trí trên vòng (m), vận tốc; mỗi con: lệch ngang/dọc, nhịp lặn–trồi */
  let rs = 7;
  const R = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const pods = PODS.map((P) => {
    // chu vi elip (Ramanujan) để quy đổi quãng đường -> góc
    const h = ((P.rx - P.rz) / (P.rx + P.rz)) ** 2,
      per = Math.PI * (P.rx + P.rz) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
    return {
      ...P,
      per,
      s: R() * per,
      v: 4.2,
      on: false,
      ds: Array.from({ length: P.n }, (_, i) => ({
        lat: (i - (P.n - 1) / 2) * 2.4 + (R() - 0.5) * 1.5,
        lon: (R() - 0.5) * 9,
        wl: R() * 6.28,
        st: 'dive',
        t: R() * 4,
        D: 3 + R() * 5,
        H: 2,
        ph: R() * 6.28,
        y: -1.4,
        yPrev: -1.4,
        x: 0,
        z: 0,
        yaw: 0,
        pitch: 0,
        roll: 0,
        boost: 0,
        blew: false,
      })),
    };
  });
  const posOn = (P, s, out) => {
    const a = ((s / P.per) * Math.PI * 2 * P.dir) % (Math.PI * 2);
    out.x = P.cx + Math.cos(a) * P.rx * (1 + 0.08 * Math.sin(a * 3 + P.seed));
    out.z = P.cz + Math.sin(a) * P.rz * (1 + 0.08 * Math.cos(a * 2 + P.seed));
    return out;
  };
  const A = { x: 0, z: 0 },
    B = { x: 0, z: 0 };

  function startCycle(P, d, k) {
    // xác suất nhảy cao hơn khi đàn đang "vui" (nhịp chậm theo thời gian)
    if (k == 'leap' || (k == null && Math.random() < 0.38)) {
      d.st = 'leap';
      d.H = 1.3 + Math.random() * 1.3;
      d.y0 = -1.25;
      d.D = Math.sqrt((8 * (d.H - d.y0)) / 9.81);
      d.t = 0;
      d.side = Math.random() < 0.15 ? (Math.random() < 0.5 ? -1 : 1) : 0; // thỉnh thoảng nhảy nghiêng mình
      // nhảy đôi: con bên cạnh nhảy theo, trễ chút
      if (Math.random() < 0.4) {
        const j = P.ds.indexOf(d),
          o = P.ds[j + 1] || P.ds[j - 1];
        if (o && o.st == 'dive') {
          o.st = 'wait';
          o.t = 0;
          o.D = 0.15 + Math.random() * 0.3;
        }
      }
    } else {
      d.st = 'roll';
      d.D = 1.3 + Math.random() * 0.4;
      d.t = 0;
      d.blew = false;
    }
  }

  function simPod(P, dt, tw) {
    P.s += P.v * dt;
    for (const d of P.ds) {
      d.t += dt;
      // trạng thái lặn / trồi / nhảy
      let yr;
      if (d.st == 'dive' || d.st == 'wait') {
        yr = -1.45 + 0.25 * Math.sin(tw * 0.7 + d.wl);
        if (d.t > d.D) {
          if (d.st == 'wait') startCycle(P, d, 'leap');
          else startCycle(P, d);
        }
      }
      if (d.st == 'roll') {
        const u = Math.min(1, d.t / d.D);
        yr = -0.95 + 1.06 * Math.sin(Math.PI * u);
        if (!d.blew && u > 0.38) {
          d.blew = true;
          // phụt hơi qua lỗ thở: sương mịn + gợn
          fx.spray(d.x + Math.sin(d.yaw) * 0.75, d.wy + 0.5, d.z + Math.cos(d.yaw) * 0.75, 18, 0.25, 2.6, 0.09, 0.04);
          fx.ring(d.x, 0, d.z, 1.6, 2.2, 0);
          events.push({ k: 'blow', x: d.x, y: d.wy + 0.4, z: d.z });
        }
        if (u >= 1) {
          d.st = 'dive';
          d.t = 0;
          d.D = 3 + Math.random() * 6;
        }
      } else if (d.st == 'leap') {
        const u = Math.min(1, d.t / d.D);
        yr = d.y0 + (d.H - d.y0) * 4 * u * (1 - u);
        if (u >= 1) {
          d.st = 'dive';
          d.t = 0;
          d.D = 2.5 + Math.random() * 5;
        }
      }
      d.boost += ((d.st == 'leap' ? 2.2 : 0) - d.boost) * Math.min(1, dt * 3);
      d.lon += d.boost * dt * 0.6;
      d.lon -= d.lon * dt * 0.08; // trôi về chỗ trong đàn
      // vị trí ngang theo vòng + lệch ngang lượn sóng
      const s = P.s + d.lon;
      posOn(P, s, A);
      posOn(P, s + 1, B);
      const tx = B.x - A.x,
        tz = B.z - A.z,
        tl = Math.hypot(tx, tz) || 1,
        lat = d.lat + 1.2 * Math.sin(tw * 0.23 + d.wl);
      const x = A.x - (tz / tl) * lat,
        z = A.z + (tx / tl) * lat;
      const vh = (P.v + d.boost) * 1,
        yaw = Math.atan2(tx, tz) + 0.12 * Math.sin(tw * 0.5 + d.wl);
      const wy = seaY(x, z, tw),
        y = wy + yr;
      const vy = (yr - d.yPrev) / Math.max(dt, 1e-3);
      const pitch = -Math.atan2(vy, vh);
      // tóe nước khi tâm thân băng qua mặt nước
      if (d.st == 'leap' && d.yPrev < 0 && yr >= 0) {
        fx.spray(x, wy + 0.05, z, 220, 1.5, 4.6, 0.065, 0.35, [Math.sin(yaw) * 2.5, 0, Math.cos(yaw) * 2.5]);
        fx.spray(x, wy, z, 40, 0.6, 2.0, 0.42, 0.3);
        fx.ring(x, 0, z, 1.8, 3.2, 1);
        fx.ring(x, 0, z, 3.4, 3, 0);
        events.push({ k: 'splash', x, y: wy, z, s: 0.7 });
      }
      if (d.st == 'leap' && d.yPrev >= 0 && yr < 0) {
        fx.spray(x, wy + 0.05, z, 300, 2.0, 5.6, 0.07, 0.45);
        fx.spray(x, wy, z, 50, 0.9, 2.4, 0.45, 0.5);
        fx.ring(x, 0, z, 2.4, 4.5, 1);
        fx.ring(x, 0, z, 4.5, 3.6, 0);
        events.push({ k: 'splash', x, y: wy, z, s: 1 });
      }
      if (d.st == 'roll' && d.yPrev < -0.2 && yr >= -0.2) fx.ring(x, 0, z, 1.2, 2, 0);
      d.yPrev = yr;
      d.x = x;
      d.z = z;
      d.wy = wy;
      d.y = y;
      d.yaw = yaw;
      d.pitch += (pitch - d.pitch) * Math.min(1, dt * 10);
      d.roll = d.st == 'leap' ? d.side * Math.sin(Math.PI * Math.min(1, d.t / d.D)) * 1.2 : 0.08 * Math.sin(tw * 0.9 + d.wl);
      // quẫy: nhanh khi tăng tốc trước khi nhảy, chậm khi lướt trên không
      const air = d.st == 'leap' && yr > 0.3;
      d.ph += dt * (air ? 2 : 6.5 + d.boost * 3);
      d.amp = air ? 0.04 : d.st == 'roll' ? 0.08 : 0.13 + d.boost * 0.04;
    }
  }

  function update(dt, tw, cam) {
    let nh = 0,
      nl = 0;
    for (const P of pods) {
      const dc = Math.hypot(cam.x - P.cx, cam.z - P.cz) - Math.max(P.rx, P.rz);
      P.on = dc < 1400;
      if (!P.on) continue;
      simPod(P, dt, tw);
      for (const d of P.ds) {
        // ở sâu dưới nước, xa: không vẽ
        const dist = Math.hypot(cam.x - d.x, cam.y - d.y, cam.z - d.z);
        if (d.y - d.wy < -1.2 && dist > 60) continue;
        const L = dist < 160 ? HI : dist < 1100 ? LO : null;
        if (!L) continue;
        const i = L == HI ? nh++ : nl++;
        setInst(L.m, i, d.x, d.y, d.z, d.yaw, d.pitch, d.roll, 1);
        L.a[i * 2] = d.ph;
        L.a[i * 2 + 1] = d.amp;
      }
    }
    for (const [L, n] of [
      [HI, nh],
      [LO, nl],
    ]) {
      L.m.count = n;
      L.m.visible = n > 0;
      if (n) {
        L.m.instanceMatrix.needsUpdate = true;
        L.ia.needsUpdate = true;
        L.m.computeBoundingSphere(); // khung bao theo vị trí con vật: lượt bóng / phản chiếu tự loại khi ngoài tầm
      }
    }
  }
  return {
    update,
    pods,
    /** nhảy ngay (debug / chụp ảnh) */
    leap(pi, i) {
      const P = pods[pi];
      startCycle(P, P.ds[i], 'leap');
      return P.ds[i];
    },
    /** con gần máy quay nhất (âm thanh tiếng huýt) */
    nearest(cam) {
      let best = null,
        bd = 1e9;
      for (const P of pods)
        if (P.on)
          for (const d of P.ds) {
            const dd = Math.hypot(cam.x - d.x, cam.z - d.z);
            if (dd < bd) {
              bd = dd;
              best = d;
            }
          }
      return best && { x: best.x, y: best.wy, z: best.z, d: bd };
    },
    /** kiểm tra độ sâu vòng bơi (debug) */
    check() {
      return PODS.map((P) => {
        let mn = 0;
        for (let a = 0; a < 6.283; a += 0.05) {
          for (const l of [-8, 0, 8]) {
            const x = P.cx + Math.cos(a) * (P.rx + l) * 1.08,
              z = P.cz + Math.sin(a) * (P.rz + l) * 1.08;
            mn = Math.max(mn, hAt(x, z));
          }
        }
        return +mn.toFixed(1);
      });
    },
  };
}
