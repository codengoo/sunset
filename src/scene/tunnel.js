/* Đường hầm xuyên núi: rãnh bậc đá từ nền đỉnh (cạnh chòi) xuống cửa hầm trên, cầu thang đá rộng chạy thẳng
 * trong lòng núi, hành lang dốc nhẹ ra cửa hầm dưới ở sườn đông, rãnh dẫn ra mặt đất.
 * Vách / trần đá (Rock Face 03), tường chắn + cửa vòm (Castle Wall Slates), bậc / sàn (Grey Stone Path), đèn lồng gỗ.
 * Trong hầm tối (ánh sáng trời giảm theo độ sâu), đèn lồng chiếu sáng (ánh sáng điểm tính trong shader vật liệu hầm). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SUMMIT, TUNNEL as T, tunnelFloor } from './route.js';
import { PLAT, hAt } from './terrain.js';
import { hBase } from './height.js';
import { stoneLook } from './paths.js';
import { matte, pbrMat } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm } from './util.js';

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
const NL = 12;
export const TUN_U = {
  uLp: {
    value: Array.from({ length: NL }, () => new THREE.Vector3(0, -999, 0)),
  },
  uLc: { value: new THREE.Color(1, 0.62, 0.3) },
};
function tunnelLight(mat) {
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.uniforms.uLp = TUN_U.uLp;
    sh.uniforms.uLc = TUN_U.uLc;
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
      `varying vec3 vTL;uniform vec3 uLp[${NL}];uniform vec3 uLc;\n` +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{float s=vTL.x-${f(X0)};float ins=smoothstep(${f(T.sP1 - 1)},${f(T.sP1 + 6)},s)*(1.-smoothstep(${f(T.sP2 - 6)},${f(T.sP2 + 1)},s))*(1.-smoothstep(${f(HW + 0.6)},${f(HW + 1.2)},abs(vTL.z-${f(Z0)})));
reflectedLight.indirectDiffuse*=1.-.93*ins;reflectedLight.indirectSpecular*=1.-.95*ins;reflectedLight.directDiffuse*=1.-.8*ins;reflectedLight.directSpecular*=1.-.8*ins;
vec3 acc=vec3(0.);
for(int i=0;i<${NL};i++){vec3 d=uLp[i]-vTL;float l2=dot(d,d);vec3 ld=normalize((viewMatrix*vec4(d,0.)).xyz);acc+=(max(dot(ld,normal),0.)*.8+.2)/(1.+l2*.45);}
reflectedLight.directDiffuse+=diffuseColor.rgb*uLc*acc*2.2;}`,
      );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'tun';
  return mat;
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
      n = Math.ceil((s1 - s0) / 0.5),
      pos = [],
      uv = [],
      idx = [];
    // chu vi tích lũy (UV theo mét)
    const per = [0];
    for (let i = 1; i < P.length; i++) per.push(per[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    for (let k = 0; k <= n; k++) {
      const s = s0 + (k / n) * (s1 - s0),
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
    for (let s = s0; s < s1; s += 2)
      for (const sd of [-1, 1])
        segs.push({
          ax: sx(s),
          az: Z0 + sd * HW,
          bx: sx(Math.min(s1, s + 2)),
          bz: Z0 + sd * HW,
          r: 0.05,
          top: floorRef(s + 1) + ARCH_TOP,
        });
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
  {
    const geo = new THREE.BoxGeometry(1, 1, 1).translate(0.5, -0.5, 0),
      steps = new THREE.InstancedMesh(geo, stoneM, nAll),
      _m = new THREE.Matrix4(),
      _c = new THREE.Color();
    for (let i = 1; i <= nAll; i++) {
      const sA = T.s0 + (i - 1) * T.run,
        top = PLAT - i * T.rise;
      _m.makeScale(T.run + 0.02, T.rise + 0.45, T.W + 0.1).setPosition(sx(sA - 0.01), top, Z0);
      steps.setMatrixAt(i - 1, _m);
      steps.setColorAt(i - 1, _c.setHSL(0.08, 0.05, 0.68 + K.r(0, 0.2), THREE.SRGBColorSpace));
    }
    steps.receiveShadow = steps.castShadow = true;
    group.add(steps);
    // sàn hành lang + rãnh dưới: phiến đá lát (dải hộp mỏng theo độ dốc)
    const s0 = T.s0 + nAll * T.run,
      s1 = T.sEnd + 1.5,
      parts = [];
    for (let s = s0; s < s1; s += 0.9) {
      const w = Math.min(0.9, s1 - s);
      for (const l of [-0.8, 0, 0.8]) {
        const b = new THREE.BoxGeometry(w - 0.04, 0.16, 0.78 + (l == 0 ? 0.05 : 0.0));
        b.rotateY(K.r(-0.03, 0.03));
        b.translate(sx(s + w / 2), tunnelFloor(s + w / 2, PLAT) - 0.08 + K.r(-0.01, 0.01), Z0 + l * (l ? 1.0 : 1) + K.r(-0.02, 0.02));
        parts.push(b.toNonIndexed());
      }
    }
    const fl = new THREE.Mesh(mergeGeometries(parts), stoneM);
    fl.receiveShadow = true;
    group.add(fl);
  }

  /* --- tường chắn hai bên rãnh hở (đỉnh theo mặt đất tự nhiên) + lan can đá --- */
  const wallM = tunnelLight(
    stoneLook(
      new THREE.MeshStandardMaterial({
        color: 0x9a968e,
        side: THREE.DoubleSide,
        roughness: 1,
        metalness: 0,
        envMapIntensity: 0.3,
      }),
      texSize,
      0.45,
      0.55,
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
        for (let k = 0; k <= n; k++) {
          const sv = sA + ((sB - sA) * k) / n,
            top = Math.max(natural(sv, sd * (HW + 0.9)), natural(sv, sd * (HW + 0.2))) + 0.12,
            bot = Math.min(floorRef(sv - 0.3), floorRef(sv + 0.3)) - 0.6,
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
        g.setIndex(idx);
        // các mặt phẳng tách rời để pháp tuyến sắc cạnh
        const ng = g.toNonIndexed();
        ng.computeVertexNormals();
        parts.push(ng);
      }
    };
    wall(T.s0 - 0.2, T.sP1 + 0.2);
    wall(T.sP2 - 0.2, T.sEnd + 1);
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
      const rg = mergeGeometries(ring);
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

  /* --- đèn lồng: treo trên giá sắt ở vách hầm (so le), hai bên mỗi cửa hầm --- */
  const lamps = [];
  for (let s = T.sP1 + 4, i = 0; s < T.sP2 - 2; s += 9, i++)
    lamps.push({
      s,
      l: (i % 2 ? -1 : 1) * (HW - 0.32),
      y: floorRef(s) + 2.35,
      wall: i % 2 ? -1 : 1,
    });
  // hai đèn hai bên rãnh ngay trước mỗi cửa hầm
  for (const [sP, d] of [
    [T.sP1, -1],
    [T.sP2, 1],
  ])
    for (const sd of [-1, 1])
      lamps.push({
        s: sP + d * 1.3,
        l: sd * (HW - 0.32),
        y: floorRef(sP + d * 1.3) + 2.3,
        wall: sd,
      });
  lamps.forEach((L, i) => i < NL && TUN_U.uLp.value[i].set(sx(L.s), L.y + 0.15, Z0 + L.l));
  const metal = matte(pbrMat('rusty_metal_02', 512, 1), {
    sat: 0.25,
    k: 0.55,
    rough: 0.7,
    env: 0.3,
  });
  {
    const br = [];
    for (const L of lamps) {
      if (L.wall) {
        // giá: thanh ngang từ vách + thanh chéo đỡ
        const a = new THREE.BoxGeometry(0.05, 0.05, 0.36).translate(sx(L.s), L.y + 0.42, Z0 + L.l + L.wall * 0.16);
        const b = new THREE.BoxGeometry(0.04, 0.04, 0.42).rotateX(L.wall * 0.8).translate(sx(L.s), L.y + 0.28, Z0 + L.l + L.wall * 0.2);
        br.push(a.toNonIndexed(), b.toNonIndexed());
      } else {
        // giá chìa ra từ mặt tường cửa hầm (theo trục s)
        const a = new THREE.BoxGeometry(0.42, 0.05, 0.05).translate(sx(L.s) + L.face * 0.2, L.y + 0.42, Z0 + L.l);
        const b = new THREE.BoxGeometry(0.46, 0.04, 0.04).rotateZ(-L.face * 0.8).translate(sx(L.s) + L.face * 0.22, L.y + 0.28, Z0 + L.l);
        br.push(a.toNonIndexed(), b.toNonIndexed());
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
          .setPosition(sx(L.s), L.y - 0.02, Z0 + L.l);
        im.setMatrixAt(i, _m);
      });
      im.castShadow = !glass;
      group.add(im);
      lanternMeshes.push(im);
    }
  }

  scene.add(group);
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
  /** Đèn ở cửa hầm sáng hơn về đêm; trong hầm luôn sáng */
  function setNight(k) {
    TUN_U.uLc.value.setRGB(1, 0.62, 0.3).multiplyScalar(0.8 + 0.5 * k);
    for (const m of lanternMeshes) if (m.material.emissive) m.material.emissiveIntensity = 2.5 + 3 * k;
  }
  return {
    group,
    colliders: { segs },
    zone,
    setNight,
    lamps,
    insideK,
    pos: (s) => new THREE.Vector3(sx(s), floorRef(s), Z0),
  };
}
