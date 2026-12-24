/* Hai đàn hải âu dựng bằng code (không có model hải âu CC0 phù hợp trên Poly Haven / ambientCG):
 * thân tròn thon (tiện xoay), đầu, mỏ vàng có chấm đỏ, mắt, đuôi xòe; cánh 2 khớp (vai + cổ tay) có hình dạng thật,
 * texture lông vẽ bằng canvas: lưng/cánh xám bạc, đầu cánh đen có đốm trắng, mép sau cánh trắng, bụng / mặt dưới cánh trắng.
 * Vỗ cánh / lượn (cánh hình chữ M, đầu cánh hơi rủ) tính trong vertex shader theo pha riêng từng con. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAM0 } from './terrain.js';
import { WIND, rnd, tex } from './util.js';

/* Atlas 512x256: nửa trên = mặt trên, nửa dưới = mặt dưới. u: 0..0.75 cánh (theo sải), 0.75..1 thân / đầu / đuôi */
function gullTex() {
  return tex(512, 256, (g, W, H) => {
    const h = H / 2;
    for (const [y0, under] of [
      [0, false],
      [h, true],
    ]) {
      // cánh: v = dây cánh (0 mép trước .. 1 mép sau), u = sải (0 gốc .. 1 đầu cánh)
      const ww = W * 0.75;
      const grd = g.createLinearGradient(0, 0, ww, 0);
      if (!under) {
        grd.addColorStop(0, '#9aa0a6');
        grd.addColorStop(0.62, '#8f959c');
        grd.addColorStop(0.7, '#2a2a2c');
        grd.addColorStop(1, '#161617');
      } else {
        grd.addColorStop(0, '#f2f2ef');
        grd.addColorStop(0.7, '#e6e7e6');
        grd.addColorStop(0.78, '#6b6d70');
        grd.addColorStop(1, '#3a3b3d');
      }
      g.fillStyle = grd;
      g.fillRect(0, y0, ww, h);
      // mép sau cánh trắng
      g.fillStyle = under ? 'rgba(255,255,255,.5)' : 'rgba(245,245,242,.9)';
      g.fillRect(0, y0 + h * 0.86, ww * 0.68, h * 0.14);
      // lông cánh: vạch dọc theo dây cánh, lông sơ cấp ở đầu cánh
      for (let i = 0; i < 46; i++) {
        const x = (i / 46) * ww;
        g.strokeStyle = x > ww * 0.66 ? 'rgba(0,0,0,.35)' : 'rgba(60,64,70,.22)';
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(x, y0 + h * (x > ww * 0.66 ? 0.25 : 0.45));
        g.lineTo(x + 3, y0 + h);
        g.stroke();
      }
      // hàng lông phủ (vảy nhỏ) gần mép trước
      g.fillStyle = under ? 'rgba(200,200,200,.15)' : 'rgba(255,255,255,.08)';
      for (let i = 0; i < 160; i++) {
        const x = Math.random() * ww * 0.65,
          y = y0 + Math.random() * h * 0.45;
        g.beginPath();
        g.ellipse(x, y, 4, 2.2, 0.3, 0, 6.28);
        g.fill();
      }
      // đốm trắng "gương" trên đầu cánh đen
      if (!under) {
        g.fillStyle = '#eeeeec';
        for (const [u, v, r] of [
          [0.92, 0.5, 5],
          [0.84, 0.56, 3.5],
        ]) {
          g.beginPath();
          g.arc(u * ww, y0 + v * h, r, 0, 6.28);
          g.fill();
        }
      }
      // thân: lưng xám (trên), bụng trắng (dưới); đầu trắng
      const bx = ww,
        bw = W - ww;
      g.fillStyle = under ? '#f4f4f1' : '#e9e9e6';
      g.fillRect(bx, y0, bw, h);
      if (!under) {
        const gb = g.createLinearGradient(0, y0, 0, y0 + h);
        gb.addColorStop(0, '#9aa0a6');
        gb.addColorStop(0.45, '#a9aeb3');
        gb.addColorStop(0.6, '#ecece9');
        g.fillStyle = gb;
        g.fillRect(bx, y0, bw * 0.6, h);
      }
    }
  });
}

/** Lưới hải âu (dài ~0.6m, sải cánh ~1.4m; mũi hướng +z). Thuộc tính aw: 0 thân, 1 cánh (dùng cho vỗ cánh) */
function gullGeo() {
  const parts = [];
  const setAw = (g, w) => {
    g.setAttribute('aw', new THREE.Float32BufferAttribute(new Array(g.attributes.position.count).fill(w), 1));
    return g;
  };
  // vùng texture thân: u 0.75..1
  const bodyUV = (g, u0, u1, v0, v1) => {
    const p = g.attributes.position,
      uv = g.attributes.uv;
    g.computeBoundingBox();
    const b = g.boundingBox;
    for (let i = 0; i < p.count; i++) {
      const y = (p.getY(i) - b.min.y) / (b.max.y - b.min.y || 1),
        z = (p.getZ(i) - b.min.z) / (b.max.z - b.min.z || 1);
      // mặt trên (y cao) -> phần lưng xám (v nhỏ), dưới -> trắng
      uv.setXY(i, u0 + (u1 - u0) * z, 1 - (v0 + (v1 - v0) * (1 - y)) * 0.5);
    }
  };
  // thân: tiện xoay theo trục z
  const prof = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14,
      z = -0.27 + t * 0.52,
      r = 0.075 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), 0.75) + 0.008;
    prof.push(new THREE.Vector2(r, z));
  }
  const body = new THREE.LatheGeometry(prof, 12);
  body.rotateX(Math.PI / 2);
  body.scale(1, 0.92, -1);
  body.translate(0, 0, 0);
  bodyUV(body, 0.76, 0.98, 0, 1);
  parts.push(setAw(body.toNonIndexed(), 0));
  // đầu + cổ
  const head = new THREE.SphereGeometry(0.052, 12, 9);
  head.scale(0.95, 0.95, 1.15).translate(0, 0.045, 0.28);
  bodyUV(head, 0.9, 0.99, 0.55, 0.62);
  parts.push(setAw(head.toNonIndexed(), 0));
  // mỏ: vàng, chấm đỏ — dùng màu đỉnh (texture vùng trắng nhân màu)
  const beak = new THREE.ConeGeometry(0.014, 0.075, 6).rotateX(Math.PI / 2).translate(0, 0.035, 0.36);
  bodyUV(beak, 0.97, 0.99, 0.9, 0.95);
  // mắt
  const eyes = [-1, 1].map((s) => new THREE.SphereGeometry(0.008, 6, 4).translate(s * 0.036, 0.058, 0.305));
  for (const e of eyes) bodyUV(e, 0.97, 0.99, 0.9, 0.95);
  // đuôi xòe
  const tail = new THREE.BufferGeometry();
  tail.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0.01, -0.22, -0.065, 0.005, -0.38, 0.065, 0.005, -0.38, 0, 0.01, -0.22, 0.065, 0.005, -0.38, -0.065, 0.005, -0.38], 3),
  );
  tail.setAttribute('uv', new THREE.Float32BufferAttribute([0.8, 0.2, 0.78, 0.25, 0.82, 0.25, 0.8, 0.7, 0.82, 0.75, 0.78, 0.75], 2));
  tail.computeVertexNormals();
  parts.push(setAw(tail, 0));
  // cánh: mặt phẳng (x ra ngoài, z tới trước), chia 12 đoạn theo sải, 3 theo dây cánh
  const LE = [
      [0.03, 0.09],
      [0.16, 0.11],
      [0.28, 0.1],
      [0.4, 0.08],
      [0.5, 0.05],
      [0.6, 0.0],
      [0.7, -0.07],
    ],
    TE = [
      [0.03, -0.11],
      [0.16, -0.14],
      [0.28, -0.15],
      [0.4, -0.15],
      [0.5, -0.15],
      [0.6, -0.15],
      [0.68, -0.13],
    ];
  const lerpPoly = (P, t) => {
    const f = t * (P.length - 1),
      i = Math.min(P.length - 2, Math.floor(f)),
      k = f - i;
    return [P[i][0] + (P[i + 1][0] - P[i][0]) * k, P[i][1] + (P[i + 1][1] - P[i][1]) * k];
  };
  for (const s of [-1, 1]) {
    const pos = [],
      uv = [],
      idx = [],
      NS = 14,
      NC = 3;
    for (let i = 0; i <= NS; i++) {
      const t = i / NS,
        a = lerpPoly(LE, t),
        b = lerpPoly(TE, t);
      for (let j = 0; j <= NC; j++) {
        const c = j / NC,
          x = a[0] + (b[0] - a[0]) * c,
          z = a[1] + (b[1] - a[1]) * c,
          // độ dày / độ cong nhẹ: mép trước cao hơn
          y = 0.012 * (1 - c) * (1 - t * 0.7);
        pos.push(s * x, y, z);
        uv.push(t * 0.75, 1 - c * 0.5); // mặt trên (nửa trên atlas; v lật vì canvas)
      }
      if (i)
        for (let j = 0; j < NC; j++) {
          const p0 = (i - 1) * (NC + 1) + j,
            p1 = p0 + NC + 1;
          if (s > 0) idx.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1);
          else idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(setAw(g.toNonIndexed(), 1));
  }
  const all = [...parts.slice(0, 2), setAw(beak.toNonIndexed(), 0), ...eyes.map((e) => setAw(e.toNonIndexed(), 0)), ...parts.slice(2)];
  // màu đỉnh: trắng cho mọi phần, mỏ vàng / đỏ, mắt đen
  for (const g of all) {
    const n = g.attributes.position.count,
      c = new Float32Array(n * 3).fill(1);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  {
    // mỏ (phần tử 2): vàng, chóp đỏ
    const p = all[2].attributes.position,
      c = all[2].attributes.color;
    for (let i = 0; i < p.count; i++) {
      const tip = p.getZ(i) > 0.385;
      c.setXYZ(i, tip ? 0.9 : 1.6, tip ? 0.3 : 1.25, tip ? 0.2 : 0.3);
    }
  }
  for (const e of [all[3], all[4]]) e.attributes.color.array.fill(0.05);
  for (const g of all) if (!g.attributes.normal) g.computeVertexNormals();
  return mergeGeometries(all);
}

export function addBirds(scene) {
  const GB = 26,
    map = gullTex();
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({
    map,
    vertexColors: true,
    roughness: 0.75,
    side: THREE.DoubleSide,
  });
  const gulls = new THREE.InstancedMesh(gullGeo(), mat, GB);
  const gPh = new Float32Array(GB);
  for (let i = 0; i < GB; i++) gPh[i] = Math.random() * 100;
  gulls.geometry.setAttribute('ph', new THREE.InstancedBufferAttribute(gPh, 1));
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = WIND;
    sh.vertexShader =
      'uniform float uTime;attribute float aw;attribute float ph;varying float vAw;\n' +
      sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
 vAw=aw;
 {float glide=smoothstep(-.35,.35,sin(uTime*.37+ph));
  float f=sin(uTime*6.8+ph*3.);
  // vai: biên độ lớn khi vỗ, ~5° khi lượn; cổ tay: trễ pha, khi lượn đầu cánh rủ (cánh chữ M)
  float a1=mix(.62*f+.12,.09,glide),a2=mix(.5*sin(uTime*6.8+ph*3.-.9),-.2,glide);
  if(aw>.5){float sx=sign(transformed.x),ax=abs(transformed.x);
   vec2 p=vec2(ax-.03,transformed.y);float c1=cos(a1),s1=sin(a1);
   vec2 q=vec2(p.x*c1-p.y*s1,p.x*s1+p.y*c1);
   if(ax>.42){vec2 w=vec2(.39*c1,.39*s1);vec2 l=vec2(ax-.42,transformed.y);float c2=cos(a1+a2),s2=sin(a1+a2);q=w+vec2(l.x*c2-l.y*s2,l.x*s2+l.y*c2);}
   transformed.x=sx*(.03+q.x);transformed.y=q.y;
   // cánh xoay nhẹ theo dây cánh khi vỗ (đầu cánh "chèo")
   transformed.z-=ax*.08*f*(1.-glide);}
  transformed.y-=.025*f*(1.-glide)*(1.-aw);}`,
      );
    // mặt dưới cánh / thân: lấy nửa dưới atlas
    sh.fragmentShader =
      'varying float vAw;\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
 vec2 guv=vMapUv;if(vAw>.5&&gl_FrontFacing)guv.y-=.5;vec4 sampledDiffuseColor=texture2D(map,guv);diffuseColor*=sampledDiffuseColor;
#endif`,
      );
  };
  gulls.frustumCulled = false;
  gulls.castShadow = true;
  scene.add(gulls);

  const gOff = [];
  for (let i = 0; i < GB; i++) {
    const flock = i < 18 ? 0 : 1;
    gOff.push({
      f: flock,
      o: new THREE.Vector3(rnd(-9, 9), rnd(-3, 3), rnd(-7, 7)),
      w: rnd(0.3, 1),
      p: rnd(0, 6.28),
      s: rnd(0.85, 1.15),
    });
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
    // đàn thứ hai lượn vòng quanh đảo nhỏ phía tây nam (ngoài bờ đảo chính)
    const a = -t * 0.09 + 2;
    return out.set(-120 + Math.cos(a) * 85, 30 + Math.sin(t * 0.2) * 6, 170 + Math.sin(a) * 70);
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
      gE.set(pitch, yaw, Math.sin(t * 0.7 + b.p) * 0.3, 'YXZ');
      gQ.setFromEuler(gE);
      // cỡ thật ~1.4m sải cánh, phóng to vừa phải để thấy rõ từ xa
      const sc = (b.f ? 4.2 : 2.3) * b.s;
      gS.set(sc, sc, sc);
      gm.compose(gp, gQ, gS);
      gulls.setMatrixAt(i, gm);
    }
    gulls.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { gulls, update, leader };
}
