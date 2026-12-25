/* Bãi đáp trực thăng trên mỏm phẳng nửa đông Đảo Vọng Hải (mỏm do nesite.js san sẵn: tâm (642, -640), cao 50 m, bán kính 15 m;
 * file này không đổi địa hình đảo). Mỏm nhìn ra biển phía đông, đường mòn đá tới mép tây của mỏm.
 * - sàn bê tông đường kính 25 m (Concrete Floor Worn 001), khe co giãn, vết dầu; sơn: viền vàng, vòng tròn trắng + chữ H trắng,
 *   khung ghi tải trọng; sơn mòn loang theo nhiễu
 * - 20 đèn viền xanh lá (chân + chụp kính), ban đêm nhấp nháy + quầng sáng; đèn đỏ chớp trên đuôi trực thăng
 * - ống gió (windsock) cam sọc trắng trên cột: quay theo hướng gió, căng / rủ theo sức gió, vải gợn
 * - lan can thép mạ kẽm phía mép vách hướng biển (tự dò chỗ đất tụt > 2.5 m)
 * - trực thăng hạng nhẹ dựng bằng code (không có model CC0 phù hợp): thân sơn trắng sọc đỏ, kính buồng lái sẫm, đuôi, cánh đuôi,
 *   càng trượt, rotor chính 2 cánh rủ ở đầu cánh quay chậm theo gió, rotor đuôi
 * - va chạm: sàn bê tông (bậc 0.12 m), trực thăng, cột ống gió, lan can */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WXU } from './weatherhook.js';
import { matte, pbr } from './props.js';
import { HELI, neH } from './nesite.js';
import { mulberry32, rngKit } from './rng.js';
import { addGrime, skirtCircle } from './groundgrime.js';

const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** bãi: tâm, bán kính sàn, mặt sàn, hướng chữ H (trục dọc chữ H theo hướng tây -> đông, nhìn ra biển) */
export const PAD = { x: HELI.x, z: HELI.z, R: 12.5, y: HELI.y + 0.12, name: 'Bãi đáp trực thăng Vọng Hải' };
/** hướng gió (cùng hướng lá cây lay trong util.windy): gió thổi về +x, +z */
const WIND_DIR = new THREE.Vector2(1, 0.45).normalize();

/* ---------------- Sơn vạch trên sàn (canvas: màu + độ phủ sơn) ---------------- */
function paintTex(N) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const c = cv.getContext('2d'),
    k = N / (PAD.R * 2), // px mỗi mét
    C = N / 2;
  c.clearRect(0, 0, N, N);
  // khe co giãn (ô 4 m) + viền sàn: nét sẫm mờ
  c.strokeStyle = 'rgba(40,38,34,0.55)';
  c.lineWidth = Math.max(1, 0.025 * k);
  for (let v = -12; v <= 12; v += 4) {
    c.beginPath();
    c.moveTo(C + v * k, 0);
    c.lineTo(C + v * k, N);
    c.moveTo(0, C + v * k);
    c.lineTo(N, C + v * k);
    c.stroke();
  }
  // vết dầu / bánh xe kéo: đốm sẫm loang
  const R = rngKit(mulberry32(808));
  for (let i = 0; i < 26; i++) {
    const x = C + R.r(-5, 5) * k,
      y = C + R.r(-5, 5) * k,
      r = R.r(0.2, 0.9) * k,
      g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(28,24,20,0.35)');
    g.addColorStop(1, 'rgba(28,24,20,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, 6.283);
    c.fill();
  }
  // viền vàng (mép sàn chạm đáp)
  c.strokeStyle = '#e2b21c';
  c.lineWidth = 0.45 * k;
  c.beginPath();
  c.arc(C, C, (PAD.R - 0.55) * k, 0, 6.283);
  c.stroke();
  // vòng tròn trắng
  c.strokeStyle = '#f1f0ea';
  c.lineWidth = 0.5 * k;
  c.beginPath();
  c.arc(C, C, 6.2 * k, 0, 6.283);
  c.stroke();
  // chữ H trắng: cao 3.6 m, rộng 2.2 m, nét 0.5 m; hai nét dọc theo trục x (tây -> đông) -> canvas trục ngang = x thế giới
  c.fillStyle = '#f1f0ea';
  const hl = 3.6 * k,
    hw = 2.2 * k,
    st = 0.5 * k;
  // canvas u = x thế giới, v = z thế giới: hai thanh song song trục x, thanh ngang song song trục z
  c.fillRect(C - hl / 2, C - hw / 2, hl, st);
  c.fillRect(C - hl / 2, C + hw / 2 - st, hl, st);
  c.fillRect(C - st / 2, C - hw / 2, st, hw);
  // khung tải trọng tối đa (phía bắc vòng tròn, đọc từ phía tây): "3.2 t"
  c.save();
  c.translate(C, C - 8.6 * k);
  c.rotate(Math.PI / 2);
  c.strokeStyle = '#f1f0ea';
  c.lineWidth = 0.14 * k;
  c.strokeRect(-1.1 * k, -0.55 * k, 2.2 * k, 1.1 * k);
  c.font = `bold ${Math.round(0.8 * k)}px Arial, sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('3.2t', 0, 0.04 * k);
  c.restore();
  // sơn mòn: xoá lấm tấm + mảng theo nhiễu
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) {
    const x = R.r(0, N),
      y = R.r(0, N),
      r = R.r(0.5, 2.6) * (N / 2048);
    c.fillStyle = `rgba(0,0,0,${R.r(0.25, 0.8).toFixed(2)})`;
    c.beginPath();
    c.arc(x, y, r, 0, 6.283);
    c.fill();
  }
  for (let i = 0; i < 70; i++) {
    const x = R.r(0, N),
      y = R.r(0, N),
      r = R.r(0.15, 0.6) * k,
      g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, 6.283);
    c.fill();
  }
  c.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = false; // trục v = +z thế giới: nhìn từ trên xuống (bắc lên trên) đúng như vẽ trên canvas
  return t;
}
function padMesh(level) {
  const size = level == 'low' ? 512 : 1024,
    T = pbr('concrete_floor_worn_001', size, 1),
    paint = paintTex(level == 'low' ? 1024 : 2048);
  const mat = new THREE.MeshStandardMaterial({ map: T.map, normalMap: T.normalMap, roughnessMap: T.arm, aoMap: T.arm, roughness: 1, metalness: 0 });
  // ảnh Concrete Floor Worn 001 rất tối (albedo ~0.09): nâng hệ số màu (Color không bị chặn ở 1) cho bê tông xám sáng ~0.3
  mat.color.setRGB(3.5, 3.4, 3.2);
  matte(mat, { sat: 0.5, k: 1, rough: 0.85, env: 0.3 });
  const ob = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob(sh, r);
    sh.uniforms.tPaint = { value: paint };
    sh.vertexShader = 'varying vec2 vPW;varying vec2 vPU;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvec4 pw=modelMatrix*vec4(transformed,1.);vPW=pw.xz;vPU=(pw.xz-vec2(' + PAD.x.toFixed(2) + ',' + PAD.z.toFixed(2) + '))/' + (PAD.R * 2).toFixed(2) + '+.5;');
    sh.fragmentShader =
      'uniform sampler2D tPaint;varying vec2 vPW;varying vec2 vPU;float pK;\n' +
      sh.fragmentShader
        // sơn trộn sau bước khử màu của matte (nếu trộn ngay sau map_fragment sẽ bị matte ghi đè)
        .replace('#include <roughnessmap_fragment>', '{vec4 pt=texture2D(tPaint,vPU);pK=pt.a*step(abs(vPU.x-.5),.5)*step(abs(vPU.y-.5),.5);diffuseColor.rgb=mix(diffuseColor.rgb,pt.rgb*.82,pK);}\n#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.62,pK*.7);');
  };
  const ok = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => (ok ? ok() : '') + 'helipad';
  // uv bê tông theo thế giới (lặp 4 m)
  const top = new THREE.CircleGeometry(PAD.R, 96);
  top.rotateX(-Math.PI / 2);
  const side = new THREE.CylinderGeometry(PAD.R, PAD.R + 0.04, 0.5, 96, 1, true);
  side.translate(0, -0.25, 0);
  const g = mergeGeometries([top, side].map((x) => x.toNonIndexed()));
  const p = g.attributes.position,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y > -0.001) {
      uv[i * 2] = p.getX(i) / 4;
      uv[i * 2 + 1] = p.getZ(i) / 4;
    } else {
      uv[i * 2] = (Math.atan2(p.getZ(i), p.getX(i)) * PAD.R) / 4;
      uv[i * 2 + 1] = y / 4;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.position.set(PAD.x, PAD.y, PAD.z);
  m.receiveShadow = true;
  m.name = 'helipad-pad';
  return m;
}

/* ---------------- Đèn viền xanh ---------------- */
function edgeLights() {
  const N = 20,
    base = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.4 }), N),
    domeMat = new THREE.MeshStandardMaterial({ color: 0x2f8a46, emissive: 0x29ff6a, emissiveIntensity: 0.1, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.9 }),
    dome = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 14, 8, 0, 6.283, 0, Math.PI / 2), domeMat, N);
  const M = new THREE.Matrix4(),
    pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2,
      x = PAD.x + Math.cos(a) * (PAD.R - 0.2),
      z = PAD.z + Math.sin(a) * (PAD.R - 0.2);
    M.makeTranslation(x, PAD.y + 0.06, z);
    base.setMatrixAt(i, M);
    M.makeTranslation(x, PAD.y + 0.12, z);
    dome.setMatrixAt(i, M);
    pos.set([x, PAD.y + 0.17, z], i * 3);
  }
  base.castShadow = false;
  // quầng sáng ban đêm (hạt cộng màu)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { k: { value: 0 }, scale: { value: 500 } },
    vertexShader: `uniform float scale;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(1.1*scale/max(-mv.z,.5),2.,96.);}`,
    fragmentShader: `uniform float k;void main(){float d=length(gl_PointCoord-.5);float a=pow(max(0.,1.-d*2.),2.2)*k;if(a<.004)discard;gl_FragColor=vec4(vec3(.25,1.,.45)*a,1.);}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glow = new THREE.Points(g, glowMat);
  glow.renderOrder = 8;
  return { base, dome, domeMat, glow, glowMat };
}

/* ---------------- Ống gió ---------------- */
const SOCK = { L: 2.4, r0: 0.3, r1: 0.13, NA: 20, NL: 18 };
function windsock() {
  const grp = new THREE.Group();
  // cột thép sơn cam trắng + cần quay + vòng khung
  const pole = new THREE.CylinderGeometry(0.05, 0.065, 5, 10);
  pole.translate(0, 2.5, 0);
  const col = [];
  const pp = pole.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const band = Math.floor(pp.getY(i) / 0.62);
    const o = band % 2 == 0 && pp.getY(i) > 2.4;
    col.push(...(o ? [0.95, 0.42, 0.1] : [0.88, 0.88, 0.86]));
  }
  pole.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const poleM = new THREE.Mesh(pole, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }));
  poleM.castShadow = true;
  grp.add(poleM);
  const head = new THREE.Group();
  head.position.y = 5;
  grp.add(head);
  const steel = new THREE.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.4, metalness: 0.6 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(SOCK.r0, 0.015, 6, 24), steel);
  ring.rotation.y = Math.PI / 2;
  ring.position.x = 0.35;
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), steel);
  arm.rotation.z = Math.PI / 2;
  arm.position.x = 0.18;
  head.add(ring, arm);
  // vải: ống nón cụt, dải cam / trắng
  const NA = SOCK.NA,
    NL = SOCK.NL,
    pos = new Float32Array((NL + 1) * NA * 3),
    cl = [],
    idx = [];
  for (let l = 0; l <= NL; l++)
    for (let a = 0; a < NA; a++) {
      const band = Math.floor((l / NL) * 5 - 1e-6);
      cl.push(...(band % 2 == 0 ? [0.96, 0.38, 0.06] : [0.92, 0.92, 0.9]));
    }
  for (let l = 0; l < NL; l++)
    for (let a = 0; a < NA; a++) {
      const i0 = l * NA + a,
        i1 = l * NA + ((a + 1) % NA),
        j0 = i0 + NA,
        j1 = i1 + NA;
      idx.push(i0, j0, i1, i1, j0, j1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  g.setIndex(idx);
  const cloth = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }));
  cloth.castShadow = true;
  cloth.position.x = 0.35;
  cloth.frustumCulled = false;
  head.add(cloth);
  /** cập nhật hình vải: k sức gió 0..1, t thời gian */
  function shape(k, t) {
    const droop = (1 - k) * 1.25 + 0.06,
      len = SOCK.L * (0.82 + 0.18 * k);
    let px = 0,
      py = 0;
    for (let l = 0; l <= NL; l++) {
      const s = l / NL,
        phi = droop * Math.pow(s, 1.15) + Math.sin(t * 7.3 - s * 9) * 0.04 * k * s,
        sway = Math.sin(t * 1.7 + s * 2.2) * 0.12 * (1.15 - k) * s + Math.sin(t * 6.1 - s * 7) * 0.035 * k * s;
      if (l) {
        const ds = len / NL;
        px += Math.cos(phi) * ds;
        py -= Math.sin(phi) * ds;
      }
      const r = (SOCK.r0 + (SOCK.r1 - SOCK.r0) * s) * (1 - 0.45 * (1 - k) * s * s),
        cz = sway * len;
      for (let a = 0; a < NA; a++) {
        const th = (a / NA) * Math.PI * 2,
          rip = 1 + 0.06 * Math.sin(th * 3 + t * 9 - s * 14) * k * s,
          // mặt cắt vuông góc trục (xoay theo phi)
          // mặt cắt vuông góc trục T = (cos phi, -sin phi): N1 = (sin phi, cos phi), N2 = z
          ox = Math.sin(phi) * Math.cos(th) * r * rip,
          oy = Math.cos(phi) * Math.cos(th) * r * rip,
          oz = Math.sin(th) * r * rip;
        const o = (l * NA + a) * 3;
        pos[o] = px + ox;
        pos[o + 1] = py + oy;
        pos[o + 2] = cz + oz;
      }
    }
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
  }
  shape(0.5, 0);
  return { grp, head, shape };
}

/* ---------------- Trực thăng (dựng bằng code) ---------------- */
/** thân: các mặt cắt siêu elip dọc trục x (mũi +x), mỗi trạm: [x, nửa rộng, đáy, đỉnh] */
const BODY = [
  [2.45, 0.05, 1.05, 1.15],
  [2.38, 0.3, 0.8, 1.5],
  [2.2, 0.48, 0.68, 1.78],
  [1.9, 0.62, 0.6, 1.98],
  [1.4, 0.72, 0.56, 2.1],
  [0.8, 0.76, 0.55, 2.16],
  [0.0, 0.77, 0.55, 2.18],
  [-0.8, 0.74, 0.58, 2.16],
  [-1.5, 0.62, 0.72, 2.05],
  [-2.0, 0.42, 0.98, 1.85],
  [-2.35, 0.26, 1.18, 1.68],
];
function heliGeo() {
  const NA = 36,
    pos = [],
    col = [],
    idx = [],
    gIdx = [[], []]; // 0 sơn, 1 kính
  const WHITE = [0.9, 0.9, 0.88],
    RED = [0.62, 0.06, 0.05],
    DARK = [0.16, 0.17, 0.18];
  BODY.forEach(([x, w, yb, yt]) => {
    const yc = (yb + yt) / 2,
      hy = (yt - yb) / 2;
    for (let a = 0; a < NA; a++) {
      const th = (a / NA) * Math.PI * 2,
        c = Math.cos(th),
        s = Math.sin(th),
        e = 2.6, // siêu elip: thành gần phẳng, góc bo
        px = Math.sign(c) * Math.pow(Math.abs(c), 2 / e),
        py = Math.sign(s) * Math.pow(Math.abs(s), 2 / e),
        y = yc + py * hy,
        z = px * w;
      pos.push(x, y, z);
      // sọc đỏ ngang thân, bụng xám sẫm
      const rel = (y - yb) / (yt - yb);
      col.push(...(rel < 0.12 ? DARK : rel > 0.28 && rel < 0.38 ? RED : WHITE));
    }
  });
  const NS = BODY.length;
  // kính: phía trước + trên (buồng lái), hai bên cửa sổ khoang sau
  const glass = (i, a) => {
    const [x, , yb, yt] = BODY[i],
      th = (a / NA) * Math.PI * 2,
      s = Math.sin(th),
      c = Math.cos(th),
      rel = (s + 1) / 2;
    if (x > 1.2 && rel > 0.52) return true; // kính chắn gió + nóc trước
    if (x > 2.0 && rel > 0.3) return true; // kính chân (bubble)
    if (x <= 1.2 && x > -0.9 && rel > 0.55 && rel < 0.86 && Math.abs(c) > 0.55) return true; // cửa sổ bên
    return false;
  };
  for (let i = 0; i < NS - 1; i++)
    for (let a = 0; a < NA; a++) {
      const i0 = i * NA + a,
        i1 = i * NA + ((a + 1) % NA),
        j0 = i0 + NA,
        j1 = i1 + NA;
      const gl = glass(i, a) && glass(i + 1, a) ? 1 : 0;
      gIdx[gl].push(i0, i1, j0, i1, j1, j0);
    }
  // nắp mũi + nắp đuôi thân
  const capF = pos.length / 3;
  pos.push(BODY[0][0] + 0.03, (BODY[0][2] + BODY[0][3]) / 2, 0);
  col.push(...WHITE);
  for (let a = 0; a < NA; a++) gIdx[1].push(capF, (a + 1) % NA, a);
  const capB = pos.length / 3;
  pos.push(BODY[NS - 1][0] - 0.05, (BODY[NS - 1][2] + BODY[NS - 1][3]) / 2, 0);
  col.push(...WHITE);
  const lb = (NS - 1) * NA;
  for (let a = 0; a < NA; a++) gIdx[0].push(capB, lb + a, lb + ((a + 1) % NA));
  idx.push(...gIdx[0], ...gIdx[1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.addGroup(0, gIdx[0].length, 0);
  g.addGroup(gIdx[0].length, gIdx[1].length, 1);
  g.computeVertexNormals();
  // pháp tuyến phải hướng ra ngoài: kiểm tra một đỉnh bên hông
  const n = g.attributes.normal,
    k = 5 * NA + 0;
  if (n.getZ(k) * g.attributes.position.getZ(k) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  return g;
}
function bladeGeo(len, chord, th, droop, twist = 0) {
  const g = new THREE.BoxGeometry(len, th, chord, 24, 1, 1);
  g.translate(len / 2, 0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      s = x / len;
    p.setY(i, p.getY(i) - droop * s * s + p.getZ(i) * twist * (1 - s));
    // đầu cánh vát
    if (s > 0.97) p.setZ(i, p.getZ(i) * 0.7);
  }
  g.computeVertexNormals();
  return g;
}
function helicopter(level) {
  const grp = new THREE.Group();
  grp.name = 'helicopter';
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15, envMapIntensity: 0.8 }),
    glassM = new THREE.MeshStandardMaterial({ color: 0x15212a, roughness: 0.06, metalness: 0.3, envMapIntensity: 1.3 }),
    dark = new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.45, metalness: 0.5 }),
    steel = new THREE.MeshStandardMaterial({ color: 0x9da2a6, roughness: 0.35, metalness: 0.7 }),
    white = new THREE.MeshStandardMaterial({ color: 0xe4e4e0, roughness: 0.32, metalness: 0.15 }),
    red = new THREE.MeshStandardMaterial({ color: 0x9c0d0a, roughness: 0.35, metalness: 0.15 });
  const body = new THREE.Mesh(heliGeo(), [paint, glassM]);
  body.castShadow = body.receiveShadow = true;
  grp.add(body);
  // khung cửa (gờ sẫm) + tay nắm
  for (const z of [-1, 1]) {
    for (const x of [1.2, -0.05, -0.95]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1.2, 0.02), dark);
      f.position.set(x, 1.45, z * (x > 1 ? 0.73 : 0.775));
      grp.add(f);
    }
    const hnd = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.03), steel);
    hnd.position.set(0.55, 1.25, z * 0.79);
    grp.add(hnd);
  }
  // nắp động cơ trên nóc + ống xả
  const cowl = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 1.5, 6, 16), white);
  cowl.rotation.z = Math.PI / 2;
  cowl.scale.set(1, 1, 0.85);
  cowl.position.set(-0.9, 2.22, 0);
  cowl.castShadow = true;
  grp.add(cowl);
  const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.35, 12, 1, true), dark);
  exh.rotation.z = Math.PI / 2;
  exh.position.set(-1.85, 2.25, 0.12);
  grp.add(exh);
  // đuôi: ống côn
  const boomL = 4.9,
    boom = new THREE.CylinderGeometry(0.1, 0.3, boomL, 20, 6);
  boom.rotateZ(Math.PI / 2);
  boom.translate(-2.2 - boomL / 2, 1.55, 0);
  {
    const p = boom.attributes.position,
      c = [];
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) - 1.55;
      p.setY(i, p.getY(i) + ((-p.getX(i) - 2.2) / boomL) * 0.18);
      c.push(...(Math.abs(y + 0.04) < 0.05 ? [0.62, 0.06, 0.05] : [0.9, 0.9, 0.88]));
    }
    boom.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    boom.computeVertexNormals();
  }
  const boomM = new THREE.Mesh(boom, paint);
  boomM.castShadow = true;
  grp.add(boomM);
  // cánh đuôi đứng (vuốt sau) + vây dưới + cánh ngang
  const finS = new THREE.Shape();
  finS.moveTo(0, 0);
  finS.lineTo(0.75, 0);
  finS.lineTo(0.25, 1.3);
  finS.lineTo(-0.15, 1.3);
  finS.lineTo(-0.1, 0);
  const fin = new THREE.ExtrudeGeometry(finS, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.02, bevelSegments: 1 });
  fin.translate(0, 0, -0.035);
  const finM = new THREE.Mesh(fin, red);
  finM.position.set(-7.25, 1.62, 0);
  finM.rotation.y = Math.PI;
  finM.castShadow = true;
  grp.add(finM);
  const vfin = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.55, 0.05), red);
  vfin.position.set(-7.05, 1.4, 0);
  vfin.rotation.z = -0.35;
  grp.add(vfin);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 1.7), white);
  stab.position.set(-5.6, 1.66, 0);
  stab.castShadow = true;
  grp.add(stab);
  for (const z of [-0.85, 0.85]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.35, 0.04), red);
    ep.position.set(-5.62, 1.7, z);
    grp.add(ep);
  }
  // rotor đuôi (bên trái thân)
  const tail = new THREE.Group();
  tail.position.set(-7.35, 2.45, -0.14);
  const tb = bladeGeo(0.72, 0.1, 0.02, 0, 0);
  for (const a of [0, Math.PI]) {
    const b = new THREE.Mesh(tb, dark);
    b.rotation.z = a;
    tail.add(b);
  }
  const thub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10), steel);
  thub.rotation.x = Math.PI / 2;
  tail.add(thub);
  grp.add(tail);
  // cột rotor + đĩa nghiêng + đầu rotor + 2 cánh chính (rủ đầu cánh)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.55, 12), steel);
  mast.position.set(-0.35, 2.75, 0);
  grp.add(mast);
  const swash = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.07, 16), dark);
  swash.position.set(-0.35, 2.6, 0);
  grp.add(swash);
  const rotor = new THREE.Group();
  rotor.position.set(-0.35, 3.04, 0);
  const hub = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 0.2), steel);
  rotor.add(hub);
  const bg = bladeGeo(4.75, 0.33, 0.045, 0.32, 0.25);
  for (const a of [0, Math.PI]) {
    const b = new THREE.Mesh(bg, dark);
    b.rotation.y = a;
    b.position.set(Math.cos(a) * 0.3, 0, -Math.sin(a) * 0.3);
    b.castShadow = true;
    rotor.add(b);
    // dải trắng đầu cánh
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 0.335), white);
    tip.position.set(Math.cos(a) * 4.85, -0.3, -Math.sin(a) * 4.85);
    rotor.add(tip);
  }
  grp.add(rotor);
  // càng trượt: 2 ống dọc (mũi cong lên) + 2 ống ngang cong
  const skidPts = [];
  for (let i = 0; i <= 14; i++) {
    const x = -1.75 + (3.65 * i) / 14,
      up = x > 1.5 ? (x - 1.5) * (x - 1.5) * 1.6 : 0;
    skidPts.push(new THREE.Vector3(x, 0.06 + up, 0));
  }
  const skidCurve = new THREE.CatmullRomCurve3(skidPts);
  for (const z of [-1.05, 1.05]) {
    const s = new THREE.Mesh(new THREE.TubeGeometry(skidCurve, 24, 0.045, 8, false), steel);
    s.position.z = z;
    s.castShadow = true;
    grp.add(s);
  }
  for (const x of [1.0, -0.95]) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0.06, -1.05), new THREE.Vector3(x, 0.45, -0.85), new THREE.Vector3(x + 0.05, 0.62, -0.45), new THREE.Vector3(x + 0.05, 0.66, 0), new THREE.Vector3(x + 0.05, 0.62, 0.45), new THREE.Vector3(x, 0.45, 0.85), new THREE.Vector3(x, 0.06, 1.05)]);
    const t = new THREE.Mesh(new THREE.TubeGeometry(c, 24, 0.05, 8, false), steel);
    t.castShadow = true;
    grp.add(t);
  }
  // bậc lên xuống + đèn: chớp đỏ trên đuôi, đèn hành trình xanh / đỏ hai bên
  for (const z of [-0.98, 0.98]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.16), dark);
    st.position.set(0.5, 0.32, z);
    grp.add(st);
  }
  const beaconM = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1a10, emissiveIntensity: 0, roughness: 0.2 });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), beaconM);
  beacon.position.set(-7.5, 2.95, 0);
  grp.add(beacon);
  const navR = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshStandardMaterial({ color: 0x700000, emissive: 0xff2010, emissiveIntensity: 0.3 })),
    navG = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), new THREE.MeshStandardMaterial({ color: 0x006020, emissive: 0x20ff60, emissiveIntensity: 0.3 }));
  navR.position.set(-5.6, 1.7, -0.88);
  navG.position.set(-5.6, 1.7, 0.88);
  grp.add(navR, navG);
  // số đăng ký trên đuôi
  {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 96;
    const c = cv.getContext('2d');
    c.fillStyle = '#20262c';
    c.font = 'bold 70px Arial, sans-serif';
    c.textBaseline = 'middle';
    c.fillText('VN-H621', 12, 50);
    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ map: tx, transparent: true, roughness: 0.35, alphaTest: 0.2, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const z of [-1, 1]) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.3), m);
      q.position.set(-3.6, 1.62, z * 0.235);
      q.rotation.y = z > 0 ? 0 : Math.PI;
      grp.add(q);
    }
  }
  return { grp, rotor, tail, beaconM, navs: [navR.material, navG.material] };
}

/* ---------------- Dựng ---------------- */
export function addHelipad(scene, { level = 'mid' } = {}) {
  const group = new THREE.Group();
  group.name = 'helipad';
  scene.add(group);
  const pad = padMesh(level);
  group.add(pad);
  const L = edgeLights();
  group.add(L.base, L.dome, L.glow);

  // ống gió: mép đông bắc bãi (trên mỏm, ngoài viền sàn)
  const ws = windsock(),
    WS = { x: PAD.x + 9.6, z: PAD.z - 9.8 };
  ws.grp.position.set(WS.x, HELI.y, WS.z);
  group.add(ws.grp);
  moving(ws.head);
  const wsBase = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.25, 14), new THREE.MeshStandardMaterial({ color: 0x8f8a82, roughness: 0.9 }));
  wsBase.position.set(WS.x, HELI.y + 0.1, WS.z);
  group.add(wsBase);

  // trực thăng: đỗ lệch nam tâm bãi, mũi hướng biển (đông), chừa chữ H nhìn thấy được
  const H = helicopter(level),
    HP = { x: PAD.x + 0.5, z: PAD.z + 3.9, yaw: -0.12 };
  H.grp.position.set(HP.x, PAD.y, HP.z);
  H.grp.rotation.y = HP.yaw;
  group.add(H.grp);
  moving(H.rotor, H.tail);

  // lan can thép mép vách hướng biển: dò chỗ đất ngoài mỏm tụt > 2.5 m
  const steel = new THREE.MeshStandardMaterial({ color: 0xa4a9ab, roughness: 0.42, metalness: 0.55 }),
    railR = HELI.r - 0.7,
    parts = [],
    segs = [];
  const drop = (a) => neH(PAD.x + Math.cos(a) * (HELI.r + 3), PAD.z + Math.sin(a) * (HELI.r + 3)) < HELI.y - 2.5;
  const N = 64;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2;
    const on = drop(a) && drop(a + 0.06) && drop(a - 0.06);
    const x = PAD.x + Math.cos(a) * railR,
      z = PAD.z + Math.sin(a) * railR;
    if (!on) {
      prev = null;
      continue;
    }
    const post = new THREE.CylinderGeometry(0.03, 0.03, 1.1, 8);
    post.translate(x, HELI.y + 0.55, z);
    parts.push(post);
    if (prev) {
      const dx = x - prev.x,
        dz = z - prev.z,
        l = Math.hypot(dx, dz);
      for (const h of [0.55, 1.08]) {
        const r = new THREE.CylinderGeometry(0.024, 0.024, l, 8);
        r.rotateZ(Math.PI / 2);
        r.rotateY(-Math.atan2(dz, dx));
        r.translate((x + prev.x) / 2, HELI.y + h, (z + prev.z) / 2);
        parts.push(r);
      }
      const toe = new THREE.BoxGeometry(l, 0.12, 0.02);
      toe.rotateY(-Math.atan2(dz, dx));
      toe.translate((x + prev.x) / 2, HELI.y + 0.06, (z + prev.z) / 2);
      parts.push(toe);
      segs.push({ ax: prev.x, az: prev.z, bx: x, bz: z, r: 0.1, top: HELI.y + 1.2, bot: HELI.y - 2 });
    }
    prev = { x, z };
  }
  if (parts.length) {
    const rail = new THREE.Mesh(mergeGeometries(parts.map((p) => p.toNonIndexed())), steel);
    rail.castShadow = true;
    rail.name = 'helipad-rail';
    group.add(rail);
    addGrime(rail, { k: 0.45 });
  }
  addGrime(wsBase);
  skirtCircle('helipad-ws', WS.x, WS.z, 0.36); // dải đất + cỏ dại quanh chân cột ống gió (sàn bê tông phẳng sát đất nên không cần)

  /* va chạm */
  const c = Math.cos(-HP.yaw),
    s = Math.sin(-HP.yaw),
    hw = (lx, lz) => [HP.x + c * lx - s * lz, HP.z + s * lx + c * lz];
  const circles = [];
  for (const [lx, r, top] of [
    [1.6, 0.75, 2.2],
    [0.6, 0.95, 2.3],
    [-0.6, 0.95, 2.4],
    [-1.6, 0.75, 2.3],
    [-2.8, 0.35, 1.9],
    [-3.9, 0.3, 1.9],
    [-5.0, 0.3, 2.0],
    [-5.6, 0.45, 2.0],
    [-6.4, 0.25, 2.0],
    [-7.2, 0.4, 3.0],
  ]) {
    const [x, z] = hw(lx, 0);
    circles.push({ x, z, r, y: PAD.y + top });
  }
  for (const sd of [-1, 1])
    for (const lx of [-1.4, 0, 1.4]) {
      const [x, z] = hw(lx, sd * 1.05);
      circles.push({ x, z, r: 0.12, y: PAD.y + 0.7 });
    }
  circles.push({ x: WS.x, z: WS.z, r: 0.35, y: HELI.y + 5 });
  const zone = {
    floor(x, z, qf) {
      const d = Math.hypot(x - PAD.x, z - PAD.z);
      return d < PAD.R + 0.02 && qf > PAD.y - 1.2 && qf < PAD.y + 3 ? PAD.y : null;
    },
    ceil: () => 1e9,
    surf(x, z, g) {
      return Math.hypot(x - PAD.x, z - PAD.z) < PAD.R && g > PAD.y - 0.05 ? 'stone' : null;
    },
  };

  /* mỗi khung */
  let yaw = Math.atan2(WIND_DIR.y, WIND_DIR.x),
    rotA = 0,
    tA = 0,
    night = 0,
    last = 0;
  const api = {
    group,
    zone,
    colliders: { circles, segs },
    update(t, cam) {
      const d = Math.hypot(cam.x - PAD.x, cam.z - PAD.z);
      group.visible = d < 2500;
      if (!group.visible) return;
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      const wv = WXU.wxWind ? WXU.wxWind.value : 1,
        k = Math.max(0.12, Math.min(1, 0.32 + 0.22 * (wv - 1) + 0.12 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1.3)));
      // ống gió: hướng xuôi gió (lệch chậm vài chục độ), cập nhật hình vải khi ở gần
      const target = Math.atan2(WIND_DIR.y, WIND_DIR.x) + 0.35 * Math.sin(t * 0.05) + 0.12 * Math.sin(t * 0.31);
      yaw += (target - yaw) * Math.min(1, dt * 1.5);
      ws.head.rotation.y = -yaw;
      if (d < 260) ws.shape(k, t);
      // rotor quay chậm theo gió (đang đỗ, chưa nổ máy)
      rotA += dt * (0.12 + 0.35 * k);
      H.rotor.rotation.y = rotA;
      tA += dt * (0.5 + 1.5 * k);
      H.tail.rotation.z = tA;
      // đèn viền: ban đêm nhấp nháy (1 Hz, sáng 0.6 s), ban ngày tắt
      const on = night > 0.05 ? (t % 1 < 0.6 ? 1 : 0.15) : 0;
      L.domeMat.emissiveIntensity = 0.1 + 3.2 * on * night;
      L.glowMat.uniforms.k.value = 0.9 * on * night;
      L.glowMat.uniforms.scale.value = (window.innerHeight || 900) * 0.5;
      L.glow.visible = night > 0.05;
      H.beaconM.emissiveIntensity = t % 1.4 < 0.12 ? 4 : 0;
      for (const m of H.navs) m.emissiveIntensity = 0.3 + 2.5 * night;
    },
    setNight(n) {
      night = n;
    },
    setQuality() {},
  };
  return api;
}
