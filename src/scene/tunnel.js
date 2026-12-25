/* Đường hầm xuyên núi: rãnh bậc đá từ nền đỉnh (cạnh chòi) xuống cửa hầm trên, cầu thang đá rộng chạy thẳng
 * trong lòng núi, hành lang dốc nhẹ ra cửa hầm dưới ở sườn đông, rãnh dẫn ra mặt đất.
 * Vách / trần đá (Rock Face 03), tường chắn + cửa vòm (Castle Wall Slates), bậc / sàn (Grey Stone Path), đèn lồng gỗ.
 * Trong hầm tối (ánh sáng trời giảm theo độ sâu), đèn lồng chiếu sáng (ánh sáng điểm tính trong shader vật liệu hầm). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRANCH, LH, SUMMIT, TUNNEL as T, lhStep, tunnelFloor } from './route.js';
import { PLAT, hAt } from './terrain.js';
import { hBase } from './height.js';
import { stoneLook } from './paths.js';
import { matte, pbrMat } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm } from './util.js';
import { EXIT_SJ } from './exitroute.js';
import { buildStreamExit } from './streamexit.js';
import { CJ_T } from './cableroute.js';
import { buildCableTunnel } from './cabletunnel.js';
import { natStoneMat, roughSlab, stepSlabs, stoneTint } from './natstone.js';
import { addGrime } from './groundgrime.js';

const X0 = SUMMIT.x,
  Z0 = SUMMIT.z,
  HW = T.W / 2,
  WALL_H = 2.2, // tường đứng trước khi vào vòm
  ARCH_TOP = WALL_H + HW; // 3.8m
/** Sàn liền (dốc đều) — tham chiếu cho vòm hầm */
export function floorRef(s) {
  if (s <= T.s0) return PLAT;
  const nAll = Math.ceil((T.sStair - T.s0) / T.run),
    sEndStair = T.s0 + nAll * T.run;
  if (s <= sEndStair) return PLAT - ((s - T.s0) / T.run) * T.rise;
  return tunnelFloor(s, PLAT);
}
/** Độ sâu "trong hầm" 0..1 theo s (để tắt ánh sáng trời) */
const insideK = (s) => THREE.MathUtils.smoothstep(s, T.sP1 - 1, T.sP1 + 6) * (1 - THREE.MathUtils.smoothstep(s, T.sP2 - 6, T.sP2 + 1));

/* ---- vật liệu hầm: tắt dần ánh sáng trời trong lòng núi + ánh đèn lồng (tối đa 12 đèn) ---- */
const NL = 64;
export const TUN_U = {
  uLp: {
    value: Array.from({ length: NL }, () => new THREE.Vector3(0, -999, 0)),
  },
  uLc: { value: new THREE.Color(1, 0.62, 0.3) },
};
export function tunnelLight(mat, insK = null) {
  // insK: null (hầm chính) | số | biểu thức GLSL | { portal: [x, z, dx, dz] } (tối dần từ cửa theo hướng vào, tham số uniform)
  const portal = insK && insK.portal;
  if (portal) insK = 'smoothstep(-0.5,7.,dot(vTL.xz-tInsP.xy,tInsP.zw))';
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.uniforms.uLp = TUN_U.uLp;
    sh.uniforms.uLc = TUN_U.uLc;
    if (portal) sh.uniforms.tInsP = { value: new THREE.Vector4(...portal) };
    sh.vertexShader =
      'varying vec3 vTL;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 tlw=vec4(transformed,1.);
#ifdef USE_INSTANCING
tlw=instanceMatrix*tlw;
#endif
vTL=(modelMatrix*tlw).xyz;}`,
      );
    const f = (v) => v.toFixed(2);
    sh.fragmentShader =
      `varying vec3 vTL;uniform vec3 uLp[${NL}];uniform vec3 uLc;${portal ? 'uniform vec4 tInsP;' : ''}\n` +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{float s=vTL.x-${f(X0)};float ins=${insK != null ? (typeof insK == 'string' ? insK : f(insK)) + ';//' : ''}smoothstep(${f(T.sP1 - 1)},${f(T.sP1 + 6)},s)*(1.-smoothstep(${f(T.sP2 - 6)},${f(T.sP2 + 1)},s))*(1.-smoothstep(${f(HW + 0.6)},${f(HW + 1.2)},abs(vTL.z-${f(Z0)})));
reflectedLight.indirectDiffuse*=1.-.93*ins;reflectedLight.indirectSpecular*=1.-.95*ins;reflectedLight.directDiffuse*=1.-.8*ins;reflectedLight.directSpecular*=1.-.8*ins;
vec3 acc=vec3(0.);
for(int i=0;i<${NL};i++){vec3 d=uLp[i]-vTL;float l2=dot(d,d);vec3 ld=normalize((viewMatrix*vec4(d,0.)).xyz);acc+=(max(dot(ld,normal),0.)*.8+.2)/(1.+l2*.45);}
reflectedLight.directDiffuse+=diffuseColor.rgb*uLc*acc*2.2;}`,
      );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'tun' + insK;
  return mat;
}

/** Vòng đá cuốn quanh lỗ vòm (cục bộ: x ngang, y lên, z dọc trục hầm) */
function archRing() {
  const ring = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI,
      r = HW + 0.32,
      b = new THREE.BoxGeometry(0.5, i == 5 ? 0.85 : 0.62, 0.42);
    b.rotateZ(a - Math.PI / 2);
    b.translate(Math.cos(a) * r, WALL_H + Math.sin(a) * r + (i == 5 ? 0.08 : 0), 0);
    ring.push(b.toNonIndexed());
  }
  for (const sd of [-1, 1])
    for (let h = 0; h < WALL_H - 0.2; h += 0.62) {
      const b = new THREE.BoxGeometry(0.42 + (Math.round(h / 0.62) % 2) * 0.16, 0.58, 0.42);
      b.translate(sd * (HW + 0.25), h + 0.29, 0);
      ring.push(b.toNonIndexed());
    }
  return mergeGeometries(ring);
}
/** Hầm nhánh: đường tâm (mẫu mỗi 0.5m), sàn dốc đều từ sàn hầm chính xuống sàn tầng hầm hải đăng */
export const branchPath = (() => {
  const curve = new THREE.CatmullRomCurve3(
    BRANCH.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  );
  const L = curve.getLength(),
    n = Math.ceil(L / 0.5),
    P = curve.getSpacedPoints(n),
    F0 = tunnelFloor(BRANCH.sJ, PLAT),
    F1 = BRANCH.yEnd;
  const out = P.map((p, i) => {
    const t = (i / n) * L,
      k = THREE.MathUtils.clamp((t - 4) / (L - 8), 0, 1);
    return { x: p.x, z: p.z, t, F: F0 + (F1 - F0) * k };
  });
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - 1)],
      b = out[Math.min(n, i + 1)],
      dx = b.x - a.x,
      dz = b.z - a.z,
      l = Math.hypot(dx, dz);
    p.tx = dx / l;
    p.tz = dz / l;
    p.nx = -p.tz; // pháp tuyến ngang
    p.nz = p.tx;
  });
  return { pts: out, L };
})();
/** điểm gần nhất trên đường tâm hầm nhánh: { p, lat, along } (lưới thô 4m để tìm nhanh) */
const BGRID = new Map();
for (const [i, p] of branchPath.pts.entries()) {
  const k = Math.floor(p.x / 4) + ',' + Math.floor(p.z / 4);
  (BGRID.get(k) || BGRID.set(k, []).get(k)).push(i);
}
export function branchNear(x, z) {
  const ci = Math.floor(x / 4),
    cj = Math.floor(z / 4);
  let best = null,
    bd = 1e9;
  for (let i = ci - 1; i <= ci + 1; i++)
    for (let j = cj - 1; j <= cj + 1; j++) {
      const a = BGRID.get(i + ',' + j);
      if (a)
        for (const k of a) {
          const p = branchPath.pts[k],
            d = (x - p.x) ** 2 + (z - p.z) ** 2;
          if (d < bd) {
            bd = d;
            best = p;
          }
        }
    }
  if (!best) return null;
  return { p: best, lat: (x - best.x) * best.nx + (z - best.z) * best.nz, along: (x - best.x) * best.tx + (z - best.z) * best.tz };
}
/** Mặt cắt vòm hầm (ngang, cao so với sàn): từ chân phải lên vòm rồi xuống chân trái */
function profile() {
  const P = [
    [HW, -0.4],
    [HW, 1.1],
    [HW, WALL_H],
  ];
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    P.push([Math.cos(a) * HW, WALL_H + Math.sin(a) * HW]);
  }
  P.push([-HW, WALL_H], [-HW, 1.1], [-HW, -0.4]);
  return P;
}

/** Lớp lót liền dưới sàn lát (vữa tối): kín khe giữa các phiến, không lộ trời / mặt biển bên dưới.
 *  pts: [{x,z,y,nx,nz}] theo đường tâm; rộng ±(HW+0.05) */
function underlay(pts) {
  const pos = [],
    idx = [],
    w = HW + 0.05;
  pts.forEach((p, k) => {
    pos.push(p.x - p.nx * w, p.y, p.z - p.nz * w, p.x + p.nx * w, p.y, p.z + p.nz * w);
    if (k) idx.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
const mortarM = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 1, metalness: 0, side: THREE.DoubleSide });

export function addTunnel(scene, { level = 'mid', lantern = null } = {}) {
  const group = new THREE.Group(),
    K = rngKit(mulberry32(4711)),
    texSize = level == 'low' ? 512 : 1024,
    segs = [];
  const sx = (s) => X0 + s;

  /* --- vòm hầm: ống đá, đỉnh lồi lõm (chỉ đẩy ra ngoài để vách va chạm vẫn đúng) --- */
  {
    const P = profile(),
      s0 = T.sP1 - 0.15,
      s1 = T.sP2 + 0.15,
      jA = BRANCH.sJ - HW,
      jB = BRANCH.sJ + HW,
      eA = EXIT_SJ - HW, // ngã ba lối ra suối
      eB = EXIT_SJ + HW,
      SS = [...new Set([...Array.from({ length: Math.ceil((s1 - s0) / 0.5) + 1 }, (_, k) => Math.min(s1, s0 + k * 0.5)), jA, jB, eA, eB])].sort((a, b) => a - b),
      n = SS.length - 1,
      pos = [],
      uv = [],
      idx = [];
    // chu vi tích lũy (UV theo mét)
    const per = [0];
    for (let i = 1; i < P.length; i++) per.push(per[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    for (let k = 0; k <= n; k++) {
      const s = SS[k],
        F = floorRef(s);
      P.forEach(([l, h], i) => {
        // đẩy ra ngoài theo pháp tuyến mặt cắt
        const nl = h > WALL_H ? Math.cos(Math.atan2(h - WALL_H, l)) : Math.sign(l),
          nh = h > WALL_H ? Math.sin(Math.atan2(h - WALL_H, l)) : 0,
          o = Math.max(0, fbm(s * 0.45 + i * 0.37, i * 0.61 + s * 0.13) - 0.32) * 0.55 * (h < 0 ? 0.3 : 1);
        pos.push(sx(s), F + h + nh * o, Z0 + l + nl * o);
        uv.push(s / 2.2, per[i] / 2.2);
      });
      if (k)
        for (let i = 0; i < P.length - 1; i++) {
          // lỗ ngã ba hầm nhánh: bỏ vách bên -z (dưới chân vòm) trong khoảng sJ ± HW
          if (((SS[k - 1] >= jA - 1e-4 && s <= jB + 1e-4) || (SS[k - 1] >= eA - 1e-4 && s <= eB + 1e-4)) && P[i][0] < 0 && P[i + 1][0] < 0 && P[i][1] <= WALL_H + 1e-4 && P[i + 1][1] <= WALL_H + 1e-4) continue;
          const a = (k - 1) * P.length + i,
            b = a + P.length;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const rock = tunnelLight(
      matte(pbrMat('rock_face_03', texSize, 1, { side: THREE.DoubleSide }), {
        sat: 0.45,
        k: 0.9,
        moss: 0.15,
        rough: 0.85,
        env: 0.2,
      }),
    );
    const m = new THREE.Mesh(g, rock);
    m.receiveShadow = true;
    group.add(m);
    // vách hai bên (va chạm): trần thấp hơn chân người đứng trên mặt núi
    const wallSegs = (sd, a, b) => {
      for (let s = a; s < b - 1e-3; s += 2)
        segs.push({
          ax: sx(s),
          az: Z0 + sd * HW,
          bx: sx(Math.min(b, s + 2)),
          bz: Z0 + sd * HW,
          r: 0.05,
          top: floorRef(s + 1) + ARCH_TOP,
        });
    };
    wallSegs(1, s0, s1);
    wallSegs(-1, s0, jA);
    wallSegs(-1, jB, eA);
    wallSegs(-1, eB, s1);
  }

  /* --- bậc đá (mỗi bậc một khối) + sàn lát hành lang dưới --- */
  const stoneM = tunnelLight(
    stoneLook(
      new THREE.MeshStandardMaterial({
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.35,
      }),
      texSize,
      0.55,
      0.5,
    ),
  );
  const nAll = Math.ceil((T.sStair - T.s0) / T.run);
  // phiến đá tự nhiên (natstone.js): bậc + sàn rãnh hở ngoài cửa; va chạm vẫn theo tunnelFloor (mặt phẳng)
  const natM = tunnelLight(natStoneMat(texSize)),
    KN = rngKit(mulberry32(7311)),
    natP = [];
  {
    // mỗi bậc ghép 4 phiến không đều; ngoài trời (rãnh trên) rêu nhiều hơn trong hầm
    for (let i = 1; i <= nAll; i++) {
      const sA = T.s0 + (i - 1) * T.run,
        top = PLAT - i * T.rise,
        outside = sA < T.sP1;
      K.r(0, 0.2); // giữ chuỗi số ngẫu nhiên K như cũ (bố cục phần sau không đổi)
      natP.push(
        ...stepSlabs(KN, { x: sx(sA + T.run / 2), z: Z0, yaw: Math.PI / 2, w: T.W + 0.06, dep: T.run + 0.05, top, th: T.rise + 0.45, n: 4, moss: outside ? 0.6 : 0.2, wear: 0.25, tint: stoneTint(KN, 0.64, 0.78) }),
      );
    }
    // sàn hành lang + rãnh dưới: phiến đá lát (dải hộp mỏng theo độ dốc)
    const s0 = T.s0 + nAll * T.run,
      s1 = T.sEnd + 0.4,
      parts = [];
    for (let s = s0; s < s1; s += 0.9) {
      const w = Math.min(0.9, s1 - s);
      // 4 dải phủ kín tới chân vách (không hở khe sáng); cuối rãnh: phiến hạ theo mặt đất (đường mòn ngoài thấp hơn), dày xuống tận đất
      for (const l of [-1.26, -0.42, 0.42, 1.26]) {
        const sc = s + w / 2,
          F = tunnelFloor(sc, PLAT),
          g = s > T.sEnd - 3 ? Math.min(hAt(sx(sc - w / 2), Z0 + l), hAt(sx(sc + w / 2), Z0 + l)) : F,
          top = Math.min(F, g + 0.04),
          th = 0.16 + Math.max(0, F - g) + 0.1;
        const ry = K.r(-0.03, 0.03),
          dy = K.r(-0.01, 0.01),
          dz = K.r(-0.02, 0.02);
        if (s > T.sP2 - 1) {
          // rãnh hở ngoài cửa dưới: phiến tự nhiên
          const g = roughSlab(w - KN.r(0.01, 0.04), th, 0.87 - KN.r(0, 0.03), KN, { tint: stoneTint(KN, 0.66, 0.8), moss: 0.55, wear: 0.12 + (1 - Math.abs(l) / 1.3) * 0.15, bump: 0.01, irr: 0.04 });
          g.rotateY(ry);
          g.translate(sx(sc), top + dy, Z0 + l + dz);
          natP.push(g);
          continue;
        }
        const b = new THREE.BoxGeometry(w - 0.04, th, 0.87);
        b.rotateY(ry);
        b.translate(sx(sc), top - th / 2 + dy, Z0 + l + dz);
        parts.push(b.toNonIndexed());
      }
    }
    const fl = new THREE.Mesh(mergeGeometries(parts), stoneM);
    fl.receiveShadow = true;
    group.add(fl);
    const nm = new THREE.Mesh(mergeGeometries(natP), natM);
    nm.receiveShadow = nm.castShadow = true;
    group.add(nm);
    for (const g of natP) g.dispose();
    // lớp lót liền dưới sàn + bậc trong lòng núi (rãnh hở hai đầu đã có đất bên dưới)
    const U = [];
    for (let sv = T.sP1 - 1; sv <= T.sP2 + 1; sv += 0.25) U.push({ x: sx(sv), z: Z0, y: Math.min(tunnelFloor(sv - 0.25, PLAT), tunnelFloor(sv + 0.25, PLAT)) - 0.1, nx: 0, nz: 1 });
    group.add(new THREE.Mesh(underlay(U), mortarM));
  }

  /* --- tường chắn hai bên rãnh hở (đỉnh theo mặt đất tự nhiên) + lan can đá --- */
  const wallM = tunnelLight(
    stoneLook(
      new THREE.MeshStandardMaterial({
        color: 0xd6d0c4,
        side: THREE.DoubleSide,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.6,
      }),
      texSize,
      0.45,
      0.3,
      'castle_wall_slates',
    ),
  );
  const natural = (s, l) => hBase(sx(s), Z0 + l);
  {
    const parts = [];
    // tường liền: mặt cắt (ngang) quét dọc trục, đỉnh tường theo mặt đất tự nhiên, gờ lan can phía trong
    const wall = (sA, sB) => {
      for (const sd of [-1, 1]) {
        const pos = [],
          idx = [];
        const n = Math.ceil((sB - sA) / 0.5);
        let NP = 0;
        const caps = [];
        for (let k = 0; k <= n; k++) {
          const sv = sA + ((sB - sA) * k) / n,
            top = Math.max(natural(sv, sd * (HW + 0.9)), natural(sv, sd * (HW + 0.2))) + 0.12,
            bot = Math.min(floorRef(sv - 0.3), floorRef(sv + 0.3), hAt(sx(sv), Z0 + sd * (HW + 0.4))) - 0.6,
            out = natural(sv, sd * (HW + 0.85)) - 0.4;
          const sec = [
            [HW, bot],
            [HW, top + 0.7],
            [HW + 0.42, top + 0.7],
            [HW + 0.42, top],
            [HW + 0.85, top],
            [HW + 0.85, Math.min(out, top - 0.1)],
          ];
          NP = sec.length;
          for (const [l, y] of sec) pos.push(sx(sv), y, Z0 + sd * l);
          // nắp hai đầu tường (không lộ mặt trong tối khi nhìn từ đầu rãnh)
          if (k == 0 || k == n)
            for (let i = 1; i < NP - 1; i++) (k == 0) == sd > 0 ? caps.push(k * NP, k * NP + i + 1, k * NP + i) : caps.push(k * NP, k * NP + i, k * NP + i + 1);
          if (k) {
            for (let i = 0; i < NP - 1; i++) {
              const p0 = (k - 1) * NP + i,
                p1 = p0 + NP;
              if (sd > 0) idx.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1);
              else idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
            }
            if (k % 2 == 0 && top - bot > 0.3)
              segs.push({
                ax: sx(sv - ((sB - sA) / n) * 2),
                az: Z0 + sd * HW,
                bx: sx(sv),
                bz: Z0 + sd * HW,
                r: 0.05,
                top: top + 0.75,
              });
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setIndex(idx.concat(caps));
        // các mặt phẳng tách rời để pháp tuyến sắc cạnh
        const ng = g.toNonIndexed();
        ng.computeVertexNormals();
        parts.push(ng);
      }
    };
    wall(T.s0 - 0.2, T.sP1 + 0.2);
    wall(T.sP2 - 0.2, T.sEnd + 0.4);
    // cửa hầm: mặt tường đá có lỗ vòm + vòng đá cuốn
    const portal = (sP, dir) => {
      const outer = HW + 2.4,
        F = floorRef(sP);
      // đỉnh tường theo mặt đất (cao hơn ~0.35m), luôn cao hơn đỉnh vòm ít nhất 0.6m
      const topAt = (X) => Math.max(natural(sP + dir * 0.6, -X), natural(sP, -X)) + 0.35,
        archMin = F + ARCH_TOP + 0.6;
      let top = 0;
      const shape = new THREE.Shape();
      shape.moveTo(-outer, -0.8);
      shape.lineTo(outer, -0.8);
      for (let i = 0; i <= 16; i++) {
        const X = outer - (i / 16) * 2 * outer,
          y = Math.max(topAt(X), Math.abs(X) < HW + 0.9 ? archMin : 0);
        top = Math.max(top, y);
        shape.lineTo(X, y - F);
      }
      shape.closePath();
      const hole = new THREE.Path(),
        P = profile();
      hole.moveTo(P[0][0], -0.8);
      for (const [l, h] of P.slice(1, -1)) hole.lineTo(l, h);
      hole.lineTo(-HW, -0.8);
      hole.closePath();
      shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: 1.1,
        bevelEnabled: false,
        curveSegments: 12,
      });
      // shape X -> z thế giới, Y -> cao, Z đùn -> dọc trục s
      g.rotateY(Math.PI / 2);
      g.translate(sx(sP + (dir > 0 ? -0.2 : -0.9)), F, Z0);
      g.deleteAttribute('uv');
      parts.push(g.toNonIndexed());
      // vòng đá cuốn (đá đẽo lồi khỏi mặt tường) + đá khóa
      const rg = archRing();
      rg.rotateY(Math.PI / 2);
      rg.translate(sx(sP - dir * 0.3), F, Z0);
      dressed.push(rg);
      // không cho đi từ mặt núi phía trên cửa rơi xuống rãnh (chặn khi chân cao hơn đỉnh lỗ vòm)
      segs.push({
        ax: sx(sP + dir * 1.0),
        az: Z0 - outer,
        bx: sx(sP + dir * 1.0),
        bz: Z0 + outer,
        r: 0.1,
        top: top + 1,
        bot: F + ARCH_TOP + 0.3,
      });
      return top;
    };
    const dressed = [];
    portal(T.sP1, 1);
    portal(T.sP2, -1);
    const wm = new THREE.Mesh(mergeGeometries(parts), wallM);
    wm.castShadow = wm.receiveShadow = true;
    group.add(wm);
    const dm = new THREE.Mesh(mergeGeometries(dressed), stoneM);
    dm.castShadow = dm.receiveShadow = true;
    group.add(dm);
  }

  /* --- hầm nhánh tới hải đăng: ống đá theo đường cong, sàn đá lát dốc đều, vách va chạm --- */
  const branchLamps = [];
  {
    const BP = branchPath.pts,
      P = profile(),
      pos = [],
      uv = [],
      idx = [];
    const per = [0];
    for (let i = 1; i < P.length; i++) per.push(per[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    BP.forEach((p, k) => {
      P.forEach(([l, h], i) => {
        const nl = h > WALL_H ? Math.cos(Math.atan2(h - WALL_H, l)) : Math.sign(l),
          nh = h > WALL_H ? Math.sin(Math.atan2(h - WALL_H, l)) : 0,
          // đầu ống (trong hầm chính) và cuối ống (lọt vào tầng hầm hải đăng) phẳng để khít mép
          // quanh lỗ rẽ hầm ga cáp treo cũng phẳng: vòm ống kia (cabletunnel.js) giao đúng vòm danh nghĩa, không hở khe
          edge = Math.max(0, Math.min(1, p.t / 2, (branchPath.L - p.t) / 1.5, (Math.abs(p.t - CJ_T) - HW - 0.6) / 1.5)),
          o = Math.max(0, fbm(p.t * 0.45 + i * 0.37 + 9, i * 0.61 + p.t * 0.13) - 0.32) * 0.55 * (h < 0 ? 0.3 : 1) * edge,
          L = l + nl * o;
        pos.push(p.x + p.nx * L, p.F + h + nh * o, p.z + p.nz * L);
        uv.push(p.t / 2.2, per[i] / 2.2);
      });
      if (k)
        for (let i = 0; i < P.length - 1; i++) {
          // lỗ rẽ hầm ga cáp treo (cabletunnel.js): bỏ vách bên -n (dưới chân vòm) trong khoảng CJ_T ± HW
          if (BP[k - 1].t >= CJ_T - HW - 0.1 && p.t <= CJ_T + HW + 0.1 && P[i][0] < 0 && P[i + 1][0] < 0 && P[i][1] <= WALL_H + 1e-4 && P[i + 1][1] <= WALL_H + 1e-4) continue;
          const a = (k - 1) * P.length + i,
            b = a + P.length;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const rockB = tunnelLight(matte(pbrMat('rock_face_03', texSize, 1, { side: THREE.DoubleSide }), { sat: 0.45, k: 0.9, moss: 0.15, rough: 0.85, env: 0.2 }), 1);
    const m = new THREE.Mesh(g, rockB);
    m.receiveShadow = true;
    group.add(m);
    // vách va chạm hai bên (mỗi ~1m)
    for (let k = 2; k < BP.length; k += 2) {
      const a = BP[k - 2],
        b = BP[k];
      for (const sd of [-1, 1]) {
        if (sd < 0 && b.t > CJ_T - HW - 1 && a.t < CJ_T + HW + 1) continue; // quanh lỗ rẽ hầm ga cáp treo: cabletunnel.js dựng đoạn vách ngắn
        segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: b.x + b.nx * sd * HW, bz: b.z + b.nz * sd * HW, r: 0.05, top: Math.max(a.F, b.F) + ARCH_TOP });
      }
    }
    // sàn lát: 3 dải phiến đá, mỗi phiến 0.9m dọc đường, nghiêng theo dốc
    const stoneB = tunnelLight(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.35 }), texSize, 0.55, 0.5), 1);
    const parts = [];
    for (let t = 0; t < branchPath.L - 0.3; t += 0.9) {
      const k = Math.min(BP.length - 2, Math.round((t + 0.45) / 0.5)),
        p = BP[k],
        q = BP[k + 1],
        slope = (q.F - p.F) / Math.max(0.01, q.t - p.t),
        yaw = Math.atan2(p.tx, p.tz);
      for (const l of [-1.26, -0.42, 0.42, 1.26]) {
        const b = new THREE.BoxGeometry(0.87, 0.16, 0.92);
        b.rotateX(-Math.atan(slope));
        b.rotateY(yaw + K.r(-0.03, 0.03));
        b.translate(p.x + p.nx * l, p.F - 0.08 + K.r(-0.01, 0.01), p.z + p.nz * l);
        parts.push(b.toNonIndexed());
      }
    }
    const fl = new THREE.Mesh(mergeGeometries(parts), stoneB);
    fl.receiveShadow = true;
    group.add(fl);
    group.add(new THREE.Mesh(underlay(BP.map((p) => ({ x: p.x, z: p.z, y: p.F - 0.1, nx: p.nx, nz: p.nz }))), mortarM));
    // vòng đá cuốn ở ngã ba (trên vách hầm chính) và ở chỗ hầm nhánh vào tầng hầm hải đăng
    const ringM = [];
    {
      const g1 = archRing();
      g1.rotateY(Math.PI); // trục hầm nhánh hướng -z
      g1.translate(sx(BRANCH.sJ), tunnelFloor(BRANCH.sJ, PLAT), Z0 - HW + 0.02);
      ringM.push(g1);
      const e = BP[BP.length - 1],
        g2 = archRing();
      g2.rotateY(Math.atan2(e.tx, e.tz));
      g2.translate(e.x + e.tx * 0.12, e.F, e.z + e.tz * 0.12);
      ringM.push(g2);
    }
    const rm = new THREE.Mesh(mergeGeometries(ringM), stoneB);
    rm.castShadow = rm.receiveShadow = true;
    group.add(rm);
    // cuối hầm nhánh (chỗ tầng hầm hải đăng cũ): vách đá bịt kín sau vòng đá cuốn
    {
      const e = BP[BP.length - 1],
        sh = new THREE.Shape();
      const Pf = profile();
      sh.moveTo(Pf[0][0], Pf[0][1]);
      for (const [l, h] of Pf.slice(1)) sh.lineTo(l, h);
      const g = new THREE.ShapeGeometry(sh);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.2, uv.getY(i) / 2.2);
      g.rotateY(Math.atan2(e.tx, e.tz) + Math.PI);
      g.translate(e.x + e.tx * 0.35, e.F, e.z + e.tz * 0.35);
      const cap = new THREE.Mesh(g, rockB);
      cap.receiveShadow = true;
      group.add(cap);
      segs.push({ ax: e.x + e.nx * HW, az: e.z + e.nz * HW, bx: e.x - e.nx * HW, bz: e.z - e.nz * HW, r: 0.15, top: e.F + ARCH_TOP });
    }
    // đèn: mỗi ~10.5m, so le hai bên
    for (let t = 4, i = 0; t < branchPath.L - 4; t += 10.5, i++) {
      const p = BP[Math.round(t / 0.5)],
        sd = i % 2 ? -1 : 1;
      branchLamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: p.F + 2.35, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
    }
  }

  /* --- lối ra bờ suối (streamexit.js): hầm nhánh, cửa vòm, rãnh, bậc, phiến đá bước qua suối --- */
  const exit = buildStreamExit(group, { texSize, tunnelLight, profile, archRing, underlay, mortarM });
  segs.push(...exit.segs);
  /* --- hầm nhánh tới ga cáp treo A (cabletunnel.js): ống hầm, cửa vòm, rãnh, cầu thang, chiếu nghỉ --- */
  const cab = buildCableTunnel(group, { texSize, tunnelLight, profile, archRing, underlay, mortarM, BP: branchPath.pts });
  segs.push(...cab.segs);

  /* --- đèn lồng: treo trên giá sắt ở vách hầm (so le), hai bên mỗi cửa hầm; hầm nhánh; trong hải đăng --- */
  const lamps = [];
  const mainLamp = (s, sd, y) => lamps.push({ x: sx(s), y, z: Z0 + sd * (HW - 0.32), wx: 0, wz: sd });
  for (let s = T.sP1 + 4, i = 0; s < T.sP2 - 2; s += 9, i++) {
    const sd = i % 2 ? -1 : 1;
    // không treo đèn ngay trên lỗ ngã ba
    if (sd < 0 && (Math.abs(s - BRANCH.sJ) < HW + 0.4 || Math.abs(s - EXIT_SJ) < HW + 0.4)) mainLamp(s, 1, floorRef(s) + 2.35);
    else mainLamp(s, sd, floorRef(s) + 2.35);
  }
  // hai đèn hai bên rãnh ngay trước mỗi cửa hầm
  for (const [sP, d] of [
    [T.sP1, -1],
    [T.sP2, 1],
  ])
    for (const sd of [-1, 1]) mainLamp(sP + d * 1.3, sd, floorRef(sP + d * 1.3) + 2.3);
  lamps.push(...branchLamps, ...exit.lamps, ...cab.lamps);
  // trong hải đăng: một đèn ở tầng hầm, rồi mỗi 1.5 vòng một đèn trên vách cạnh cầu thang
  {
    const lh = (a, y) => lamps.push({ x: LH.x + Math.cos(a) * (LH.RI - 0.32), y, z: LH.z + Math.sin(a) * (LH.RI - 0.32), wx: Math.cos(a), wz: Math.sin(a) });
    lh(LH.aTun - 1.25, LH.yb + 2.3);
    for (let t = 0.75; t < LH.N / LH.per - 0.3; t += 1.5) {
      const i = Math.round(t * LH.per);
      lh(LH.a0 + t * Math.PI * 2, lhStep(Math.min(LH.N - 1, i)) + 2.05);
    }
  }
  lamps.forEach((L, i) => i < NL && TUN_U.uLp.value[i].set(L.x, L.y + 0.15, L.z));
  const metal = matte(pbrMat('rusty_metal_02', 512, 1), {
    sat: 0.25,
    k: 0.55,
    rough: 0.7,
    env: 0.3,
  });
  {
    const br = [];
    for (const L of lamps) {
      // giá: thanh ngang từ vách + thanh chéo đỡ (cục bộ: +z hướng vào vách)
      const yaw = Math.atan2(L.wx, L.wz);
      for (const g of [new THREE.BoxGeometry(0.05, 0.05, 0.36).translate(0, 0.42, 0.16), new THREE.BoxGeometry(0.04, 0.04, 0.42).rotateX(0.8).translate(0, 0.28, 0.2)]) {
        g.rotateY(yaw);
        g.translate(L.x, L.y, L.z);
        br.push(g.toNonIndexed());
      }
    }
    const fix = (g) => (g.index ? g.toNonIndexed() : g);
    const bm = new THREE.Mesh(mergeGeometries(br.map(fix)), tunnelLight(metal));
    bm.castShadow = true;
    group.add(bm);
  }
  let lanternMeshes = [];
  if (lantern) {
    const s = 1.15,
      _m = new THREE.Matrix4();
    for (const p of lantern.parts) {
      const glass = /glass/.test(p.name);
      const mat = p.mat.clone();
      if (glass) {
        mat.emissive = new THREE.Color(1, 0.62, 0.28);
        mat.emissiveIntensity = 3;
        mat.transparent = false;
      }
      const im = new THREE.InstancedMesh(p.geo, mat, lamps.length);
      lamps.forEach((L, i) => {
        _m.makeRotationY(K.r(0, 6.28))
          .scale(new THREE.Vector3(s, s, s))
          .setPosition(L.x, L.y - 0.02, L.z);
        im.setMatrixAt(i, _m);
      });
      im.castShadow = !glass;
      group.add(im);
      lanternMeshes.push(im);
    }
  }

  scene.add(group);
  addGrime(group);
  /** Vùng trong lòng hầm (phần có trần) cho chế độ đi bộ */
  const zone = {
    /** sàn hầm nếu (x,z) trong hầm và chân đang ở dưới mặt núi; null nếu không */
    floor(x, z, feet) {
      const s = x - X0;
      if (Math.abs(z - Z0) > HW + 0.35 || s < T.sP1 - 0.9 || s > T.sP2 + 0.9) return null;
      if (feet > hAt(x, z) - 2) return null;
      return tunnelFloor(s, PLAT);
    },
    ceil(x, z) {
      const s = x - X0;
      if (Math.abs(z - Z0) > HW + 0.35 || s < T.sP1 - 0.9 || s > T.sP2 + 0.9) return 1e9;
      return floorRef(s) + ARCH_TOP - 0.15;
    },
  };
  /** Hầm nhánh: sàn theo đường tâm khi ở trong lòng hầm (dưới mặt đất) */
  const branchZone = {
    floor(x, z, feet) {
      const q = branchNear(x, z);
      if (!q || Math.abs(q.lat) > HW + 0.35 || Math.abs(q.along) > 0.6) return null;
      if (Math.hypot(x - LH.x, z - LH.z) < LH.RI - 0.05) return null; // trong tháp: vùng hải đăng lo
      if (feet > hAt(x, z) - 2 || feet > q.p.F + 2.5) return null;
      return q.p.F;
    },
    ceil(x, z) {
      const q = branchNear(x, z);
      if (!q || Math.abs(q.lat) > HW + 0.35 || Math.abs(q.along) > 0.6) return 1e9;
      return q.p.F + ARCH_TOP - 0.15;
    },
  };
  /** Đèn ở cửa hầm sáng hơn về đêm; trong hầm luôn sáng */
  function setNight(k) {
    TUN_U.uLc.value.setRGB(1, 0.62, 0.3).multiplyScalar(0.8 + 0.5 * k);
    for (const m of lanternMeshes) if (m.material.emissive) m.material.emissiveIntensity = 2.5 + 3 * k;
  }
  return {
    group,
    colliders: { segs },
    zone,
    zones: [zone, branchZone, exit.zone, cab.zone],
    setNight,
    lamps,
    insideK,
    pos: (s) => new THREE.Vector3(sx(s), floorRef(s), Z0),
  };
}
