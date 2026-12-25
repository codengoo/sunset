/* Bản Mây — bản người dân tộc dưới chân ruộng bậc thang (sườn đông bắc Đảo núi lớn). Vị trí / nền nhà: terracesite.js.
 * - 7 nhà sàn gỗ: cột tròn gỗ thô (Rough Wood) dựng trên nền san phẳng, sàn ván (Worn Planks), vách phên tre đan
 *   (Bamboo Wall 02) hoặc ván gỗ (Wood Plank Wall), mái bốn mái lợp lá (Thatch Roof Angled) hoặc ngói (Clay Roof Tiles 02),
 *   hiên trước có lan can, cầu thang gỗ (Old Planks 02, bậc ≤ 0.18 m). Một nhà vào được: bếp lửa giữa nhà (lửa bập bùng,
 *   ánh sáng ấm), nồi (Pot Enamel 01), ghế đẩu (Wooden Stool 02), rổ (Wicker Basket 01), xô gỗ (Wooden Bucket 01).
 * - Khói bếp bốc lên từ đầu hồi mái; ban đêm cửa sổ sáng ấm.
 * - Cối giã gạo sức nước bên suối (cần gỗ Medieval Wood bập bênh, máng hứng nước ống tre), cối + chày tay,
 *   nong nia phơi thóc (Wicker 004 + thóc Wood Chips), đống rơm (Thatched Roof 001A), rào tre (Bamboo 001A),
 *   vườn rau (Farm Soil + Shrub Sorrel 01), gà (lông Thatched Roof 002A), 2 con trâu (da Leather 026) gặm cỏ, đi chậm,
 *   cầu tre qua suối.
 * Va chạm: sàn nhà / hiên / cầu thang / cầu tre (mặt sàn), vách + lan can (đoạn thẳng), cột / cối / đống rơm (hình tròn). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRIDGES_T, BROOK, HOUSES, MEADOW, brookQ, designH, stairFoot } from './terracesite.js';
import { detailH } from './mtnpatch.js';
import { hAt } from './terrain.js';
import { boxUV, instanced, matte, pbrMat } from './props.js';
import { addGrime, skirtRect } from './groundgrime.js';
import { WIND } from './util.js';
import { mulberry32, rngKit } from './rng.js';

export const VILLAGE_MODELS = ['shrub_sorrel_01', 'pot_enamel_01', 'wooden_stool_02', 'wicker_basket_01', 'wooden_bucket_01'];
const gH = (x, z) => designH(x, z, detailH(x, z));
const RISE = 0.177; // bậc cầu thang
const TREAD = 0.27;
const WALL_H = 2.05;

/* ---------------- tiện ích hình học ---------------- */
const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _e = new THREE.Euler(),
  _v = new THREE.Vector3(),
  _s = new THREE.Vector3();
/** bộ gom hình theo vật liệu */
function Bag() {
  const L = {};
  return {
    add(k, g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
      _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
      _m.compose(_v.set(x, y, z), _q, _s.set(1, 1, 1));
      g = g.index ? g.toNonIndexed() : g;
      g.applyMatrix4(_m);
      (L[k] ||= []).push(g);
      return g;
    },
    merged(k) {
      return L[k] && L[k].length
        ? mergeGeometries(
            L[k].map((g) => {
              for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
              return g;
            }),
            false,
          )
        : null;
    },
    keys: () => Object.keys(L),
  };
}
/** hộp có UV theo mét */
const box = (w, h, d, sc = 1.2) => boxUV(new THREE.BoxGeometry(w, h, d), sc);
/** trụ tròn (UV theo mét quanh chu vi / dọc thân) */
function cyl(r0, r1, h, seg = 8, sc = 1) {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, false),
    uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * Math.PI * 2 * Math.max(r0, r1)) / sc, (uv.getY(i) * h) / sc);
  return g;
}
/** thanh tròn từ a tới b */
function rod(a, b, r, seg = 6, sc = 1) {
  const d = new THREE.Vector3().subVectors(b, a),
    l = d.length(),
    g = cyl(r, r, l, seg, sc);
  g.translate(0, l / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  g.applyQuaternion(q);
  g.translate(a.x, a.y, a.z);
  return g;
}
/** mái bốn mái (hông) nửa cạnh a (dọc) x b (ngang), mép mái ở y0, cao thêm rise; dày th; UV: u dọc mép mái, v theo dốc */
function hipRoof(a, b, y0, rise, th, sc, K) {
  const R1 = new THREE.Vector3(-a + b * 0.92, y0 + rise, 0),
    R2 = new THREE.Vector3(a - b * 0.92, y0 + rise, 0),
    c = [new THREE.Vector3(-a, y0, -b), new THREE.Vector3(a, y0, -b), new THREE.Vector3(a, y0, b), new THREE.Vector3(-a, y0, b)];
  const faces = [
    [c[0], c[1], R2, R1, 'x'],
    [c[2], c[3], R1, R2, 'x'],
    [c[3], c[0], R1, R1, 'z'],
    [c[1], c[2], R2, R2, 'z'],
  ];
  const pos = [],
    uv = [],
    nu = 10,
    nv = 6;
  for (const [p0, p1, p2, p3, ax] of faces) {
    const P = [];
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv,
          lo = new THREE.Vector3().lerpVectors(p0, p1, u),
          hi = new THREE.Vector3().lerpVectors(p3, p2, u),
          p = new THREE.Vector3().lerpVectors(lo, hi, v);
        // lá lợp: gợn nhẹ, mép mái hơi võng
        const edge = Math.min(u, 1 - u, v, 1 - v);
        if (edge > 0.02) p.y += (K.rng() - 0.5) * 0.05 + Math.sin(u * Math.PI) * 0.06 * (1 - v);
        const along = ax == 'x' ? p.x : p.z,
          sl = Math.hypot(p.x - lo.x, p.y - lo.y, p.z - lo.z) + 0;
        P.push([p, along / sc, (v * Math.hypot(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z)) / sc]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const A = P[j * (nu + 1) + i],
          B = P[j * (nu + 1) + i + 1],
          C = P[(j + 1) * (nu + 1) + i + 1],
          D = P[(j + 1) * (nu + 1) + i];
        for (const q of [A, C, B, A, D, C]) {
          pos.push(q[0].x, q[0].y, q[0].z);
          uv.push(q[1], q[2]);
        }
      }
  }
  const top = new THREE.BufferGeometry();
  top.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  top.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  top.computeVertexNormals();
  // mặt dưới (lùi xuống th, đảo chiều) + dải mép mái
  const bp = [],
    buv = [];
  for (let i = 0; i < pos.length; i += 9) {
    for (const k of [0, 2, 1]) {
      bp.push(pos[i + k * 3], pos[i + k * 3 + 1] - th, pos[i + k * 3 + 2]);
      buv.push(uv[(i / 3 + k) * 2], uv[(i / 3 + k) * 2 + 1]);
    }
  }
  for (let k = 0; k < 4; k++) {
    const p = c[k],
      q = c[(k + 1) % 4],
      L = p.distanceTo(q) / sc;
    const quad = [
      [p.x, p.y, p.z, 0, 0],
      [q.x, q.y, q.z, L, 0],
      [q.x, q.y - th, q.z, L, th / sc],
      [p.x, p.y - th, p.z, 0, th / sc],
    ];
    for (const i of [0, 2, 1, 0, 3, 2]) {
      bp.push(quad[i][0], quad[i][1], quad[i][2]);
      buv.push(quad[i][3], quad[i][4]);
    }
  }
  const bot = new THREE.BufferGeometry();
  bot.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  bot.setAttribute('uv', new THREE.Float32BufferAttribute(buv, 2));
  bot.computeVertexNormals();
  return { top, bot, R1, R2 };
}
/** tường có lỗ cửa: đoạn dài len (trục x cục bộ, tâm 0), cao h, dày t; holes: [{ c, w, y0, y1 }] -> các hộp */
function wallPieces(len, h, t, holes) {
  const out = [];
  const xs = [-len / 2, ...holes.flatMap((o) => [o.c - o.w / 2, o.c + o.w / 2]), len / 2];
  // phần đặc giữa các lỗ (toàn chiều cao)
  for (let i = 0; i < xs.length; i += 2) {
    const a = xs[i],
      b = xs[i + 1];
    if (b - a > 0.01) out.push([(a + b) / 2, h / 2, b - a, h]);
  }
  // trên + dưới mỗi lỗ
  for (const o of holes) {
    if (o.y0 > 0.01) out.push([o.c, o.y0 / 2, o.w, o.y0]);
    if (o.y1 < h - 0.01) out.push([o.c, (o.y1 + h) / 2, o.w, h - o.y1]);
  }
  return out.map(([x, y, w, hh]) => ({ x, y, g: box(w, hh, t, 1.4) }));
}

/* ---------------- vật liệu ---------------- */
const WOOD = { sat: 0.55, k: 1.2, rough: 0.86, env: 0.25 };
function mats(level) {
  const sz = level == 'low' ? 512 : 1024;
  const M = {
    post: matte(pbrMat('rough_wood', sz), { ...WOOD, sat: 0.4 }),
    floor: matte(pbrMat('worn_planks', sz), { ...WOOD, sat: 0.45 }),
    wallB: matte(pbrMat('bamboo_wall_02', sz, 1, { side: THREE.DoubleSide }), {
      ...WOOD,
      sat: 0.75,
      k: 0.95,
    }),
    wallW: matte(pbrMat('wood_plank_wall', sz, 1, { side: THREE.DoubleSide }), {
      ...WOOD,
      sat: 0.6,
      k: 1.9,
    }),
    thatch: matte(pbrMat('thatch_roof_angled', sz, 1, { side: THREE.DoubleSide }), { sat: 0.45, k: 2.1, rough: 0.95, env: 0.2, tint: [1.25, 1.02, 0.66] }),
    tile: matte(pbrMat('clay_roof_tiles_02', sz, 1, { side: THREE.DoubleSide }), { sat: 0.55, k: 0.85, moss: 0.25, rough: 0.82, env: 0.3 }),
    stair: matte(pbrMat('old_planks_02', sz), { ...WOOD, sat: 0.5 }),
    mortar: matte(pbrMat('medieval_wood', sz, 1, { side: THREE.DoubleSide }), {
      ...WOOD,
      sat: 0.5,
      k: 0.95,
    }),
    bamboo: matte(pbrMat('bamboo001a', sz), {
      sat: 0.35,
      k: 0.95,
      rough: 0.7,
      env: 0.3,
      tint: [1.08, 1.0, 0.72],
    }),
    wicker: matte(pbrMat('wicker004', sz, 1, { side: THREE.DoubleSide }), {
      sat: 0.6,
      k: 1.25,
      rough: 0.85,
      env: 0.2,
    }),
    paddy: matte(pbrMat('wood_chips', sz), {
      sat: 0.3,
      k: 1.9,
      rough: 0.9,
      env: 0.2,
      tint: [1.15, 0.92, 0.42],
    }),
    straw: matte(pbrMat('thatched_roof001a', sz, 1), {
      sat: 0.25,
      k: 2.0,
      rough: 0.95,
      env: 0.2,
      tint: [1.12, 0.95, 0.6],
    }),
    soil: matte(pbrMat('farm_soil', sz), {
      sat: 0.8,
      k: 0.95,
      rough: 0.95,
      env: 0.2,
    }),
    hide: matte(pbrMat('leather026', sz, 2), {
      sat: 0.2,
      k: 3.2,
      rough: 0.72,
      env: 0.35,
      tint: [0.95, 0.95, 1.0],
    }),
    feather: matte(pbrMat('thatched_roof002a', 512, 1, { vertexColors: true }), { sat: 0.2, k: 1.0, rough: 0.9, env: 0.2 }),
  };
  M.glow = new THREE.MeshStandardMaterial({
    color: 0x120c08,
    emissive: 0xff9a48,
    emissiveIntensity: 0,
    roughness: 0.9,
  });
  return M;
}

/* ---------------- khói bếp (mảnh khói quay mặt về máy quay, bốc lên + trôi theo gió) ---------------- */
function smokeTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'),
    R = mulberry32(3);
  for (let i = 0; i < 26; i++) {
    const x = 32 + (R() - 0.5) * 26,
      y = 32 + (R() - 0.5) * 26,
      r = 8 + R() * 14,
      gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.22)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function smoke(vents) {
  const N = 18,
    n = vents.length * N,
    g = new THREE.PlaneGeometry(1, 1),
    ph = new Float32Array(n),
    mat = new THREE.MeshBasicMaterial({
      map: smokeTex(),
      transparent: true,
      depthWrite: false,
      color: 0xd8d4cc,
    });
  const U = { uT: WIND, uDay: { value: 1 } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader =
      'uniform float uT,uDay;attribute float aPh;varying float vA;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `float age=fract(uT*.07+aPh);vec3 c=instanceMatrix[3].xyz;
 vec2 wd=vec2(.91,.41);
 c+=vec3(wd.x*age*age*7.,age*7.5+age*age*2.,wd.y*age*age*7.)+vec3(sin(aPh*40.+uT*.6),0.,cos(aPh*31.+uT*.5))*age*1.2;
 float sz=.6+age*3.2;
 vA=smoothstep(0.,.08,age)*(1.-smoothstep(.45,1.,age))*.5;
 vec4 mvPosition=viewMatrix*vec4(c,1.);
 float a=aPh*20.+uT*.15*(fract(aPh*7.)-.5);
 mvPosition.xy+=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*sz;
 gl_Position=projectionMatrix*mvPosition;`,
      );
    sh.fragmentShader =
      'uniform float uDay;varying float vA;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a*=vA;diffuseColor.rgb*=mix(.25,1.,uDay);');
  };
  mat.customProgramCacheKey = () => 'vsmoke1';
  const m = new THREE.InstancedMesh(g, mat, n);
  const R = mulberry32(17);
  vents.forEach((v, i) => {
    for (let k = 0; k < N; k++) {
      _m.makeTranslation(v.x, v.y, v.z);
      m.setMatrixAt(i * N + k, _m);
      ph[i * N + k] = k / N + R() * 0.03;
    }
  });
  g.setAttribute('aPh', new THREE.InstancedBufferAttribute(ph, 1));
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.castShadow = m.receiveShadow = false;
  m.name = 'village-smoke';
  return { mesh: m, U };
}

/* ---------------- lửa bếp ---------------- */
function fire(x, y, z) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffa040,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = WIND;
    sh.vertexShader = 'uniform float uT;varying vec2 vU;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvU=uv;transformed.x+=sin(uT*9.+position.y*7.)*.04*uv.y;');
    sh.fragmentShader =
      'uniform float uT;varying vec2 vU;\n' +
      sh.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
 float w=1.-abs(vU.x-.5)*2.;float f=sin(vU.y*9.-uT*14.)*.5+.5;
 float sh=smoothstep(0.,.25,w-(vU.y*.9))*(1.-vU.y);
 diffuseColor.rgb=mix(vec3(1.,.35,.05),vec3(1.,.85,.45),(1.-vU.y)*w)*2.2;
 diffuseColor.a=sh*(.6+.4*f);`,
      );
  };
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.55), mat);
    p.position.set(x, y + 0.27, z);
    p.rotation.y = (i / 3) * Math.PI;
    p.renderOrder = 4;
    g.add(p);
  }
  // than hồng
  const emb = new THREE.Mesh(new THREE.CircleGeometry(0.26, 12), new THREE.MeshBasicMaterial({ color: 0xff5a10 }));
  emb.rotation.x = -Math.PI / 2;
  emb.position.set(x, y + 0.02, z);
  g.add(emb);
  const light = new THREE.PointLight(0xff8a3a, 0, 9, 1.6);
  light.position.set(x, y + 0.6, z);
  g.add(light);
  return { group: g, light };
}

/* ---------------- nhà sàn ---------------- */
function house(H, M, K, bag, col, glows, vents) {
  const { L, W } = H,
    fl = H.fl,
    y0 = H.y;
  const c = Math.cos(H.yaw),
    s = Math.sin(H.yaw);
  const toW = (lx, lz) => [H.x + lx * c - lz * s, H.z + lx * s + lz * c];
  const bagL = Bag(); // hình trong toạ độ nhà (dời sang thế giới khi gộp)
  const V = L / 2 + 2.0; // mép ngoài hiên (x)
  // cột: lưới 4 x 3 dưới nhà + 2 cột góc hiên, dựng từ nền tới đỉnh tường
  const px = [-L / 2 + 0.15, -L / 6, L / 6, L / 2 - 0.15],
    pz = [-W / 2 + 0.15, 0, W / 2 - 0.15],
    posts = [];
  for (const x of px) for (const z of pz) posts.push([x, z, fl + WALL_H + 0.1]);
  for (const z of [-W / 2 + 0.15, W / 2 - 0.15]) posts.push([V - 0.12, z, fl + 1.0]);
  for (const [x, z, top] of posts) {
    const r = 0.11 + K.r(-0.01, 0.015),
      gy = gH(...toW(x, z)) - 0.25;
    bagL.add('post', cyl(r * 1.08, r, top - gy, 9, 1.2), x + K.r(-0.03, 0.03), (top + gy) / 2, z, K.r(0, 6));
    const [wx, wz] = toW(x, z);
    col.circles.push({ x: wx, z: wz, r: r + 0.02, y: gy });
  }
  // dầm + sàn
  for (const z of pz) bagL.add('post', box(V + L / 2, 0.2, 0.15, 1.6), (V - L / 2) / 2, fl - 0.17, z);
  for (let x = -L / 2 + 0.3; x < V; x += 0.9) bagL.add('post', box(0.1, 0.1, W, 1.6), x, fl - 0.1, 0);
  bagL.add('floor', box(V + L / 2, 0.05, W, 1.5), (V - L / 2) / 2, fl - 0.025, 0);
  // tường + cửa (cửa ra hiên ở +x), cửa sổ hai bên dài
  const wk = H.wall ? 'wallW' : 'wallB',
    hole = (cc, w, a, b) => ({ c: cc, w, y0: a, y1: b }),
    winY = [0.85, 1.5];
  const sides = [
    // [tâm x, tâm z, dài, quay, lỗ]
    [0, -W / 2, L, 0, [hole(-L / 4, 0.75, ...winY), hole(L / 4, 0.75, ...winY)]],
    [0, W / 2, L, Math.PI, [hole(-L / 4, 0.75, ...winY), hole(L / 4, 0.75, ...winY)]],
    [L / 2, 0, W, -Math.PI / 2, [hole(0, 0.95, 0, 1.88)]],
    [-L / 2, 0, W, Math.PI / 2, [hole(0, 0.7, ...winY)]],
  ];
  for (const [cx, cz, len, rot, holes] of sides) {
    for (const p of wallPieces(len, WALL_H, 0.05, holes)) {
      const lx = cx + Math.cos(rot) * p.x,
        lz = cz - Math.sin(rot) * p.x;
      bagL.add(wk, p.g, lx, fl + p.y, lz, rot);
    }
    // khung cửa sổ / cửa: nẹp gỗ quanh lỗ; cửa sổ: cánh chống mở ra ngoài; nhà không vào được: cánh cửa đóng
    for (const o of holes) {
      const hx = cx + Math.cos(rot) * o.c,
        hz = cz - Math.sin(rot) * o.c,
        nx = Math.sin(rot),
        nz = Math.cos(rot); // pháp tuyến ra ngoài (trục z cục bộ của tường quay)
      const out = cz == -W / 2 ? -1 : cz == W / 2 ? 1 : cx > 0 ? 1 : -1;
      const ox = cx == 0 ? 0 : out * 0.03,
        oz = cx == 0 ? out * 0.03 : 0;
      bagL.add('post', box(o.w + 0.12, 0.07, 0.09, 1), hx + ox, fl + o.y1 + 0.035, hz + oz, rot);
      if (o.y0 > 0) bagL.add('post', box(o.w + 0.12, 0.06, 0.12, 1), hx + ox, fl + o.y0 - 0.03, hz + oz, rot);
      for (const sd of [-1, 1])
        bagL.add('post', box(0.06, o.y1 - o.y0, 0.09, 1), hx + Math.cos(rot) * sd * (o.w / 2 + 0.03) + ox, fl + (o.y0 + o.y1) / 2, hz - Math.sin(rot) * sd * (o.w / 2 + 0.03) + oz, rot);
      if (o.y0 > 0) {
        // cánh cửa sổ chống: tấm phên nghiêng ra ngoài phía trên
        const sh = box(o.w + 0.08, 0.7, 0.03, 1.4);
        sh.translate(0, -0.35, 0);
        bagL.add(wk, sh, hx + ox * 2.4, fl + o.y1 + 0.06, hz + oz * 2.4, rot, (cx == 0 ? out : 1) * -0.95 * (cx == 0 ? 1 : 0), cx == 0 ? 0 : out * 0.95);
        if (!H.enter) {
          // ánh đèn trong nhà (sáng ban đêm)
          const gl = new THREE.PlaneGeometry(o.w, o.y1 - o.y0);
          const gx = hx - ox * 1.5,
            gz = hz - oz * 1.5;
          const [wx, wz] = toW(gx, gz);
          const pl = new THREE.Mesh(gl, M.glow);
          pl.position.set(wx, fl + (o.y0 + o.y1) / 2, wz);
          pl.rotation.y = -H.yaw + rot + (out < 0 ? Math.PI : 0) + (cx != 0 ? 0 : 0);
          glows.push(pl);
        }
      } else if (!H.enter) bagL.add('stair', box(o.w, o.y1 - o.y0, 0.04, 1.4), hx - 0.04, fl + (o.y0 + o.y1) / 2, hz, rot);
    }
  }
  // va chạm vách (trên sàn): 4 cạnh, cửa ở +x (chỉ nhà vào được)
  {
    const e = 0.06,
      seg = (a, b, cc, d) => {
        const [ax, az] = toW(a, b),
          [bx, bz] = toW(cc, d);
        col.segs.push({ ax, az, bx, bz, r: e, bot: fl - 0.4, top: fl + 2.4 });
      };
    seg(-L / 2, -W / 2, L / 2, -W / 2);
    seg(-L / 2, W / 2, L / 2, W / 2);
    seg(-L / 2, -W / 2, -L / 2, W / 2);
    if (H.enter) {
      seg(L / 2, -W / 2, L / 2, -0.5);
      seg(L / 2, 0.5, L / 2, W / 2);
    } else seg(L / 2, -W / 2, L / 2, W / 2);
    // lan can hiên (chừa lối cầu thang ở giữa đầu hiên)
    const rt = fl + 0.95;
    const rail = (a, b, cc, d) => {
      const [ax, az] = toW(a, b),
        [bx, bz] = toW(cc, d);
      col.segs.push({ ax, az, bx, bz, r: 0.05, bot: fl - 0.4, top: rt });
    };
    rail(L / 2, -W / 2, V, -W / 2);
    rail(L / 2, W / 2, V, W / 2);
    rail(V, -W / 2, V, -0.58);
    rail(V, 0.58, V, W / 2);
  }
  // lan can hiên: tay vịn + song
  for (const sd of [-1, 1]) {
    bagL.add('post', box(2.0, 0.07, 0.07, 1), L / 2 + 1.0, fl + 0.92, sd * (W / 2 - 0.05));
    for (let x = L / 2 + 0.25; x < V; x += 0.32) bagL.add('bamboo', cyl(0.025, 0.025, 0.9, 6, 0.6), x, fl + 0.45, sd * (W / 2 - 0.05));
    bagL.add('post', box(0.07, 0.07, W / 2 - 0.6, 1), V - 0.05, fl + 0.92, sd * (W / 4 + 0.3));
    for (let z = 0.65; z < W / 2 - 0.1; z += 0.32) bagL.add('bamboo', cyl(0.025, 0.025, 0.9, 6, 0.6), V - 0.05, fl + 0.45, sd * z);
  }
  // cầu thang gỗ: hai thanh cốn + bậc, tay vịn một bên
  // chân thang: theo mặt đất thật ở cuối thang (ước lượng 2 lượt)
  let yS = y0;
  for (let it = 0; it < 2; it++) yS = gH(...toW(V + (Math.max(2, Math.round((fl - yS) / RISE)) - 1) * TREAD + 0.2, 0));
  const nStep = Math.max(2, Math.round((fl - yS) / RISE)),
    rise = (fl - yS) / nStep,
    run = (nStep - 1) * TREAD + 0.2;
  {
    const sl = Math.hypot(run, fl - yS),
      ang = Math.atan2(fl - yS, run);
    for (const sd of [-1, 1]) bagL.add('stair', box(sl + 0.2, 0.22, 0.06, 1.4), V + run / 2, (fl + yS) / 2 - 0.05, sd * 0.52, 0, 0, -ang);
    for (let i = 1; i < nStep; i++) bagL.add('stair', box(TREAD + 0.04, 0.045, 1.0, 1.3), V + (i - 0.5) * TREAD, fl - i * rise - 0.0225, 0);
    bagL.add('post', cyl(0.045, 0.04, 1.0, 6, 0.8), V + run - 0.1, yS + 0.5, 0.56);
    const a = new THREE.Vector3(V + run - 0.1, yS + 0.95, 0.56),
      b = new THREE.Vector3(V + 0.05, fl + 0.92, 0.56);
    bagL.add('bamboo', rod(a, b, 0.03, 6, 0.6));
    // mặt sàn đi bộ: cầu thang (bậc ≤ 0.18 m)
    const [cx, cz] = toW(V + run / 2, 0);
    col.decks.push({
      rot: H.yaw,
      x: cx,
      z: cz,
      c,
      s,
      hl: run / 2,
      hw: 0.5,
      yf: (aa) => fl - Math.min(nStep, Math.floor((aa + run / 2) / TREAD) + 1) * rise + 0.02,
      surf: 'wood',
    });
    const [sx, sz] = toW(V + run + 0.3, 0.56);
    col.circles.push({ x: sx, z: sz, r: 0.06, y: yS });
  }
  // mặt sàn nhà + hiên
  {
    const [cx, cz] = toW((V - L / 2) / 2, 0);
    col.decks.push({
      rot: H.yaw,
      x: cx,
      z: cz,
      c,
      s,
      hl: (V + L / 2) / 2,
      hw: W / 2,
      y: fl + 0.005,
      surf: 'wood',
    });
  }
  // mái: lá hoặc ngói, phủ cả hiên
  {
    const ov = 0.85,
      a = (V + L / 2) / 2 + ov,
      b = W / 2 + ov,
      rise = H.roof ? 2.3 : 2.9,
      r = hipRoof(a, b, fl + WALL_H + 0.18 - ov * 0.55, rise, H.roof ? 0.12 : 0.28, H.roof ? 1.0 : 1.6, K),
      mk = H.roof ? 'tile' : 'thatch',
      dx = (V - L / 2) / 2;
    bagL.add(mk, r.top, dx, 0, 0);
    bagL.add(mk, r.bot, dx, 0, 0);
    // bờ nóc + thanh kèo đỡ dưới mái
    bagL.add('post', rod(new THREE.Vector3(r.R1.x + dx, r.R1.y + 0.03, 0), new THREE.Vector3(r.R2.x + dx, r.R2.y + 0.03, 0), H.roof ? 0.09 : 0.14, 7, 1));
    for (let x = -L / 2; x <= V + 0.01; x += (V + L / 2) / 4) {
      bagL.add('post', box(0.08, 0.1, W + 0.3, 1.4), x, fl + WALL_H + 0.05, 0);
    }
    const [vx, vz] = toW(r.R2.x + dx + 0.2, 0);
    vents.push({ x: vx, y: r.R2.y + 0.2, z: vz });
  }
  // gộp: dời sang thế giới
  const mw = new THREE.Matrix4().makeRotationY(-H.yaw).setPosition(H.x, 0, H.z);
  for (const k of bagL.keys()) {
    const g = bagL.merged(k);
    g.applyMatrix4(mw);
    bag.add(k, g);
  }
  return { toW, V, run };
}

/* ---------------- cối giã gạo sức nước ---------------- */
function waterMortar(M, bag, col) {
  // chỗ đặt: cạnh suối, đoạn giữa bản
  const P = BROOK.pts;
  let i0 = 0,
    bd = 1e9;
  P.forEach((p, i) => {
    const d = Math.abs(p.g - 12.5);
    if (d < bd) ((bd = d), (i0 = i));
  });
  const p = P[i0],
    q = P[Math.min(P.length - 1, i0 + 3)],
    tx = q.x - p.x,
    tz = q.z - p.z,
    tl = Math.hypot(tx, tz),
    ux = tx / tl,
    uz = tz / tl,
    nx = -uz,
    nz = ux;
  // cần nằm vuông góc suối, đầu máng hứng chìa ra trên suối
  const ox = p.x + nx * 2.6,
    oz = p.z + nz * 2.6,
    y0 = gH(ox, oz),
    yaw = Math.atan2(-nz, -nx); // trục +x cục bộ hướng về suối
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    toW = (lx, lz) => [ox + lx * c - lz * s, oz + lx * s + lz * c];
  const AX = 0.95; // trục quay cao trên nền
  const fixed = Bag();
  // giá đỡ: 2 cột chữ Y + trục
  for (const sd of [-1, 1]) {
    fixed.add('mortar', cyl(0.07, 0.06, AX + 0.15, 7, 1), 0, y0 + (AX + 0.15) / 2 - 0.1, sd * 0.28);
  }
  fixed.add('post', cyl(0.035, 0.035, 0.75, 6, 1), 0, y0 + AX, 0, 0, Math.PI / 2);
  // cối gỗ dưới đầu chày (x = -1.75)
  const mor = new THREE.LatheGeometry(
    [
      [0.001, 0],
      [0.3, 0],
      [0.33, 0.1],
      [0.3, 0.45],
      [0.31, 0.5],
      [0.18, 0.5],
      [0.12, 0.3],
      [0.001, 0.26],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    14,
  );
  fixed.add('mortar', mor, -1.75, y0 - 0.12, 0);
  // ống tre dẫn nước từ thượng nguồn tới trên máng
  {
    const up = P[Math.max(0, i0 - 10)],
      a = new THREE.Vector3(up.x, up.y + 0.25, up.z),
      [ex, ez] = toW(2.05, 0),
      b = new THREE.Vector3(ex, y0 + AX + 0.95, ez);
    bag.add('bamboo', rod(a, b, 0.05, 8, 0.6));
    // cột chống ống
    const m = new THREE.Vector3().lerpVectors(a, b, 0.5);
    bag.add('bamboo', rod(new THREE.Vector3(m.x, gH(m.x, m.z) - 0.1, m.z), m, 0.035, 6, 0.6));
  }
  const mw = new THREE.Matrix4().makeRotationY(-yaw).setPosition(ox, 0, oz);
  for (const k of fixed.keys()) {
    const g = fixed.merged(k);
    g.applyMatrix4(mw);
    bag.add(k, g);
  }
  // cần bập bênh (động): khúc gỗ + chày + máng
  const lev = Bag();
  lev.add('mortar', cyl(0.11, 0.09, 4.4, 9, 1.2), 0.3, 0, 0, 0, 0, Math.PI / 2);
  lev.add('mortar', cyl(0.07, 0.06, 0.95, 8, 1), -1.75, -0.35, 0);
  // máng hứng nước (khoét lòng)
  const tr = new THREE.Group();
  lev.add('mortar', box(0.75, 0.06, 0.34, 1), 2.15, 0.08, 0);
  for (const sd of [-1, 1]) lev.add('mortar', box(0.75, 0.22, 0.05, 1), 2.15, 0.2, sd * 0.16);
  lev.add('mortar', box(0.05, 0.22, 0.34, 1), 1.79, 0.2, 0);
  const lm = new THREE.Mesh(lev.merged('mortar'), M.mortar);
  lm.castShadow = lm.receiveShadow = true;
  const piv = new THREE.Group();
  piv.position.set(ox, y0 + AX, oz);
  piv.rotation.y = -yaw;
  const rz = new THREE.Group();
  rz.add(lm);
  piv.add(rz);
  moving(rz);
  // nước trong máng
  const wm = new THREE.Mesh(
    new THREE.BoxGeometry(0.66, 0.16, 0.26),
    new THREE.MeshStandardMaterial({
      color: 0x2c4448,
      roughness: 0.08,
      transparent: true,
      opacity: 0.85,
    }),
  );
  wm.position.set(2.18, 0.12, 0);
  rz.add(wm);
  for (const [x, r] of [
    [0, 0.42],
    [-1.75, 0.38],
  ]) {
    const [wx, wz] = toW(x, 0);
    col.circles.push({ x: wx, z: wz, r, y: y0 });
  }
  const [mx, mz] = toW(-1.75, 0);
  // chu kỳ: nước chảy đầy máng (đầu máng hạ dần, chày nhấc lên) -> đổ nước -> chày rơi xuống cối
  const st = { a: -0.2, hit: 0, t: 0, pos: { x: mx, y: y0 + 0.3, z: mz } };
  const A0 = -0.2,
    A1 = 0.34,
    FILL = 4.6;
  function update(dt) {
    st.t += dt;
    const T = FILL + 1.0,
      ph = st.t % T;
    let a, fill;
    if (ph < FILL) {
      const k = ph / FILL;
      a = A0 + (A1 - A0) * Math.pow(k, 2.2);
      fill = k;
    } else if (ph < FILL + 0.55) {
      a = A1 + 0.04 * Math.sin((ph - FILL) * 12);
      fill = 1 - (ph - FILL) / 0.55;
    } else {
      const k = Math.min(1, (ph - FILL - 0.55) / 0.3);
      a = A1 + (A0 - A1) * k * k;
      fill = 0;
      if (k >= 1 && st.last != Math.floor(st.t / T)) {
        st.last = Math.floor(st.t / T);
        st.hit++;
      }
    }
    rz.rotation.z = -a;
    wm.scale.y = Math.max(0.02, fill);
    wm.position.y = 0.05 + 0.08 * fill;
    st.a = a;
  }
  return { group: piv, update, st };
}

/* ---------------- gà ---------------- */
function chickenGeo() {
  const parts = [],
    C = (g, r, gg, b) => {
      const n = g.attributes.position.count,
        a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([r, gg, b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
    };
  const body = new THREE.SphereGeometry(0.14, 10, 8);
  body.scale(1.25, 0.95, 0.9);
  body.translate(0, 0.26, 0);
  C(body, 1, 1, 1);
  const neck = new THREE.SphereGeometry(0.07, 8, 6);
  neck.scale(0.9, 1.4, 0.9);
  neck.translate(0.13, 0.38, 0);
  C(neck, 1, 1, 1);
  const head = new THREE.SphereGeometry(0.055, 8, 6);
  head.translate(0.17, 0.47, 0);
  C(head, 1, 1, 1);
  const comb = new THREE.BoxGeometry(0.07, 0.05, 0.015);
  comb.translate(0.17, 0.53, 0);
  C(comb, 0.95, 0.12, 0.08);
  const wat = new THREE.SphereGeometry(0.018, 5, 4);
  wat.translate(0.2, 0.43, 0);
  C(wat, 0.9, 0.1, 0.08);
  const beak = new THREE.ConeGeometry(0.018, 0.05, 5);
  beak.rotateZ(-Math.PI / 2);
  beak.translate(0.235, 0.465, 0);
  C(beak, 0.95, 0.75, 0.25);
  const tail = new THREE.ConeGeometry(0.07, 0.2, 6);
  tail.scale(0.5, 1, 1.4);
  tail.rotateZ(0.7);
  tail.translate(-0.17, 0.36, 0);
  C(tail, 0.55, 0.55, 0.55);
  for (const sd of [-1, 1]) {
    const leg = new THREE.CylinderGeometry(0.012, 0.012, 0.16, 5);
    leg.translate(0.01, 0.08, sd * 0.05);
    C(leg, 0.95, 0.72, 0.25);
    const ft = new THREE.BoxGeometry(0.07, 0.01, 0.04);
    ft.translate(0.03, 0.005, sd * 0.05);
    C(ft, 0.95, 0.72, 0.25);
  }
  return mergeGeometries(parts, false);
}

/* ---------------- trâu ---------------- */
function buffalo(M, K) {
  const root = new THREE.Group(),
    hide = M.hide;
  const add = (par, g, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(g, hide);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = m.receiveShadow = true;
    par.add(m);
    return m;
  };
  const sph = new THREE.SphereGeometry(1, 18, 12);
  add(root, sph, 0, 1.08, 0, 1.18, 0.56, 0.52); // thân
  add(root, sph, 0.62, 1.18, 0, 0.6, 0.6, 0.5); // vai u
  add(root, sph, -0.78, 1.12, 0, 0.52, 0.52, 0.48); // mông
  add(root, sph, 0.1, 0.86, 0, 0.9, 0.4, 0.44); // bụng
  // cổ + đầu (khớp ở vai: cúi xuống gặm cỏ)
  const neck = new THREE.Group();
  neck.position.set(1.05, 1.25, 0);
  root.add(neck);
  add(neck, sph, 0.28, -0.05, 0, 0.42, 0.3, 0.27);
  const head = new THREE.Group();
  head.position.set(0.62, -0.12, 0);
  neck.add(head);
  add(head, sph, 0.16, -0.06, 0, 0.32, 0.2, 0.18);
  add(head, sph, 0.42, -0.14, 0, 0.13, 0.12, 0.13); // mõm
  // sừng: cong lưỡi liềm ra sau
  const horn = (sd) => {
    const pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10,
        a = t * 2.2;
      pts.push(new THREE.Vector3(0.12 - Math.sin(a) * 0.28, 0.08 + Math.sin(a * 0.75) * 0.24 - t * t * 0.05, sd * (0.1 + Math.cos(a) * 0.04 + t * 0.32)));
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.045, 6);
    const p = g.attributes.position,
      n = p.count;
    for (let i = 0; i < n; i++) {
      // vuốt nhọn dần về đầu sừng
      const t = Math.floor(i / 7) / 16,
        k = 1 - t * 0.85,
        cIdx = Math.min(10, Math.round(t * 10)),
        c0 = pts[cIdx];
      p.setXYZ(i, c0.x + (p.getX(i) - c0.x) * k, c0.y + (p.getY(i) - c0.y) * k, c0.z + (p.getZ(i) - c0.z) * k);
    }
    const m = new THREE.Mesh(g, M.post);
    m.castShadow = true;
    head.add(m);
  };
  horn(-1);
  horn(1);
  for (const sd of [-1, 1]) add(head, sph, 0.02, 0.02, sd * 0.2, 0.08, 0.04, 0.1); // tai
  // chân: khớp hông / vai
  const legs = [];
  for (const [x, z] of [
    [0.62, -0.24],
    [0.62, 0.24],
    [-0.74, -0.24],
    [-0.74, 0.24],
  ]) {
    const hip = new THREE.Group();
    hip.position.set(x, 0.95, z);
    root.add(hip);
    add(hip, sph, 0, -0.08, 0, 0.17, 0.3, 0.15);
    add(hip, new THREE.CylinderGeometry(0.075, 0.06, 0.8, 8), 0, -0.48, 0);
    add(hip, new THREE.CylinderGeometry(0.07, 0.07, 0.07, 8), 0, -0.88, 0, 1, 1, 1).material = M.post;
    legs.push(hip);
  }
  // đuôi
  const tail = new THREE.Group();
  tail.position.set(-1.2, 1.25, 0);
  root.add(tail);
  add(tail, new THREE.CylinderGeometry(0.025, 0.02, 0.8, 5), 0, -0.4, 0);
  add(tail, sph, 0, -0.85, 0, 0.05, 0.12, 0.05);
  tail.rotation.z = -0.15;
  return { root, neck, head, legs, tail };
}

/* ---------------- dựng bản ---------------- */
export function addVillage(scene, { level = 'mid', models = null } = {}) {
  const K = rngKit(mulberry32(808)),
    M = mats(level),
    group = new THREE.Group(),
    bag = Bag(),
    col = { circles: [], segs: [], decks: [] },
    glows = [],
    vents = [];
  group.name = 'village';
  scene.add(group);
  const H4 = [];
  for (const H of HOUSES) H4.push(house(H, M, K, bag, col, glows, vents));
  for (const g of glows) group.add(g);
  // cầu tre qua suối
  for (const Bt of BRIDGES_T) {
    const c = Math.cos(Bt.yaw),
      s = Math.sin(Bt.yaw),
      bb = Bag(),
      L = Bt.L,
      y = Bt.y;
    // mặt cầu: các cây tre ghép ngang
    for (let x = -L / 2; x <= L / 2; x += 0.085) bb.add('bamboo', cyl(0.042, 0.042, 1.3, 7, 0.5), x, y - 0.04, 0, 0, Math.PI / 2);
    for (const sd of [-1, 1]) {
      bb.add('bamboo', cyl(0.06, 0.06, L + 0.4, 8, 0.6), 0, y - 0.12, sd * 0.55, 0, 0, Math.PI / 2);
      for (const x of [-L / 2 + 0.1, 0, L / 2 - 0.1]) {
        const gx = x,
          [wx, wz] = [Bt.x + gx * c - sd * 0.62 * s, Bt.z + gx * s + sd * 0.62 * c],
          gy = Math.min(gH(wx, wz), y - 0.3);
        bb.add('bamboo', cyl(0.045, 0.045, y + 0.95 - gy + 0.3, 7, 0.5), x, (y + 0.95 + gy - 0.3) / 2, sd * 0.62);
      }
      bb.add('bamboo', cyl(0.035, 0.035, L, 7, 0.5), 0, y + 0.92, sd * 0.62, 0, 0, Math.PI / 2);
      const [ax, az] = [Bt.x - (L / 2) * c - sd * 0.62 * s, Bt.z - (L / 2) * s + sd * 0.62 * c],
        [bx, bz] = [Bt.x + (L / 2) * c - sd * 0.62 * s, Bt.z + (L / 2) * s + sd * 0.62 * c];
      col.segs.push({ ax, az, bx, bz, r: 0.05, bot: y - 0.5, top: y + 0.95 });
    }
    const mw = new THREE.Matrix4().makeRotationY(-Bt.yaw).setPosition(Bt.x, 0, Bt.z);
    const g = bb.merged('bamboo');
    g.applyMatrix4(mw);
    bag.add('bamboo', g);
    col.decks.push({
      rot: Bt.yaw,
      x: Bt.x,
      z: Bt.z,
      c,
      s,
      hl: L / 2 + 0.1,
      hw: 0.6,
      y,
      surf: 'wood',
    });
  }
  // cối giã gạo sức nước
  const wmor = waterMortar(M, bag, col);
  group.add(wmor.group);
  // đồ trong sân theo từng nhà (toạ độ cục bộ nhà: x dọc, z ngang; -z phía dưới dốc)
  const local = (H, lx, lz) => [H.x + lx * Math.cos(H.yaw) - lz * Math.sin(H.yaw), H.z + lx * Math.sin(H.yaw) + lz * Math.cos(H.yaw)];
  const yards = [];
  HOUSES.forEach((H, i) => {
    const front = (H.W / 2 + 1.5) * (i % 2 ? 1 : -1);
    yards.push({ x: local(H, 0, front)[0], z: local(H, 0, front)[1], r: 3.5 });
    // nong nia phơi thóc
    if (i % 3 != 2)
      for (let k = 0; k < 2 + (i % 2); k++) {
        const [x, z] = local(H, -H.L / 4 + k * 1.75, front + K.r(-0.3, 0.3)),
          y = gH(x, z),
          r = K.r(0.6, 0.78);
        bag.add('wicker', new THREE.CylinderGeometry(r, r * 0.97, 0.07, 28, 1, true), x, y + 0.04, z);
        const t = new THREE.TorusGeometry(r, 0.025, 6, 28);
        t.rotateX(Math.PI / 2);
        bag.add('bamboo', t, x, y + 0.075, z);
        const d = new THREE.CircleGeometry(r - 0.02, 28);
        d.rotateX(-Math.PI / 2);
        bag.add('wicker', d, x, y + 0.012, z);
        const p = new THREE.CircleGeometry(r - 0.06, 28);
        p.rotateX(-Math.PI / 2);
        // lớp thóc gợn
        const pp = p.attributes.position;
        for (let v = 0; v < pp.count; v++) pp.setY(v, 0.012 * Math.sin(pp.getX(v) * 9 + pp.getZ(v) * 7));
        p.computeVertexNormals();
        bag.add('paddy', p, x, y + 0.035, z);
      }
    // đống rơm quanh cây cột
    if (i == 1 || i == 3 || i == 6) {
      const [x, z] = local(H, -H.L / 2 - 2.2, -front * 0.6),
        y = gH(x, z),
        hh = K.r(2.2, 2.8),
        rr = K.r(1.1, 1.4);
      const pts = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        pts.push(new THREE.Vector2(Math.max(0.02, rr * (t < 0.5 ? 0.86 + 0.28 * Math.sin((t / 0.5) * Math.PI * 0.5) : 1.14 * Math.cos(((t - 0.5) / 0.5) * Math.PI * 0.5))), t * hh));
      }
      const g = new THREE.LatheGeometry(pts, 20);
      const pa = g.attributes.position,
        uv = g.attributes.uv;
      for (let v = 0; v < pa.count; v++) {
        const a = Math.atan2(pa.getZ(v), pa.getX(v));
        const k = 1 + 0.05 * Math.sin(a * 5 + pa.getY(v) * 3);
        pa.setX(v, pa.getX(v) * k);
        pa.setZ(v, pa.getZ(v) * k);
        uv.setXY(v, (uv.getX(v) * rr * 6.28) / 1.2, (pa.getY(v) / 1.2) * 1.0);
      }
      g.computeVertexNormals();
      bag.add('straw', g, x, y - 0.1, z);
      bag.add('post', cyl(0.05, 0.04, hh + 0.7, 6, 1), x, y + (hh + 0.7) / 2 - 0.1, z);
      col.circles.push({ x, z, r: rr * 0.9, y });
    }
    // vườn rau + rào tre (đầu hồi -x)
    if (i == 0 || i == 2 || i == 5) {
      const gx0 = -H.L / 2 - 3.6,
        gx1 = -H.L / 2 - 0.7,
        gz = H.W / 2 + 0.8;
      const rows = 3,
        rw = (gx1 - gx0) / rows;
      for (let r = 0; r < rows; r++) {
        const cx = gx0 + (r + 0.5) * rw;
        const [x, z] = local(H, cx, 0),
          y = gH(x, z);
        const bed = box(rw * 0.7, 0.18, gz * 2 - 0.6, 1.2);
        bag.add('soil', bed, x, y + 0.02, z, H.yaw === undefined ? 0 : -H.yaw);
        // rau (Shrub Sorrel 01) theo luống
        if (models && models.shrub_sorrel_01)
          for (let zz = -gz + 0.6; zz < gz - 0.5; zz += 0.5) {
            const [px, pz] = local(H, cx + K.r(-0.08, 0.08), zz);
            (yards.veg ||= []).push({
              x: px,
              y: gH(px, pz) + 0.1,
              z: pz,
              rot: K.r(0, 6.28),
              sx: K.r(0.28, 0.4),
            });
          }
      }
      // rào tre: cọc + 2 thanh ngang + nan chéo
      const fence = [
        [gx0 - 0.2, -gz],
        [gx1 + 0.1, -gz],
        [gx1 + 0.1, gz],
        [gx0 - 0.2, gz],
        [gx0 - 0.2, 0.6],
      ];
      for (let k = 0; k < fence.length - 1; k++) {
        const [ax, az] = fence[k],
          [bx, bz] = fence[k + 1],
          len = Math.hypot(bx - ax, bz - az),
          n = Math.max(1, Math.round(len / 1.1));
        for (let j = 0; j <= n; j++) {
          const [x, z] = local(H, ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n),
            y = gH(x, z);
          bag.add('bamboo', cyl(0.035, 0.03, 1.15, 6, 0.5), x, y + 0.5, z, 0, K.r(-0.04, 0.04), K.r(-0.04, 0.04));
        }
        for (const hy of [0.35, 0.85]) {
          const [x0, z0] = local(H, ax, az),
            [x1, z1] = local(H, bx, bz);
          bag.add('bamboo', rod(new THREE.Vector3(x0, gH(x0, z0) + hy, z0), new THREE.Vector3(x1, gH(x1, z1) + hy, z1), 0.022, 6, 0.5));
        }
        // nan chéo
        for (let j = 0; j < n * 3; j++) {
          const t0 = j / (n * 3),
            t1 = Math.min(1, t0 + 0.12);
          const [x0, z0] = local(H, ax + (bx - ax) * t0, az + (bz - az) * t0),
            [x1, z1] = local(H, ax + (bx - ax) * t1, az + (bz - az) * t1);
          bag.add('bamboo', rod(new THREE.Vector3(x0, gH(x0, z0) + 0.12, z0), new THREE.Vector3(x1, gH(x1, z1) + 1.0, z1), 0.012, 4, 0.5));
        }
        const [wx0, wz0] = local(H, ax, az),
          [wx1, wz1] = local(H, bx, bz);
        col.segs.push({
          ax: wx0,
          az: wz0,
          bx: wx1,
          bz: wz1,
          r: 0.05,
          bot: gH(wx0, wz0) - 1,
          top: gH(wx0, wz0) + 1.0,
        });
      }
    }
    // cối + chày giã tay trong sân
    if (i == 4 || i == 1) {
      const [x, z] = local(H, H.L / 2 + 1.0, -front * 0.75),
        y = gH(x, z);
      const mor = new THREE.LatheGeometry(
        [
          [0.001, 0],
          [0.26, 0],
          [0.28, 0.08],
          [0.25, 0.55],
          [0.27, 0.62],
          [0.15, 0.62],
          [0.1, 0.4],
          [0.001, 0.36],
        ].map(([r, yy]) => new THREE.Vector2(r, yy)),
        14,
      );
      bag.add('mortar', mor, x, y - 0.05, z);
      bag.add('mortar', rod(new THREE.Vector3(x + 0.05, y + 0.45, z), new THREE.Vector3(x + 0.35, y + 1.9, z + 0.25), 0.045, 7, 1));
      col.circles.push({ x, z, r: 0.3, y });
    }
  });
  // trong nhà vào được: bếp lửa, nồi, ghế, rổ, xô
  const HE = HOUSES.find((h) => h.enter);
  let fireO = null;
  if (HE) {
    const [hx, hz] = local(HE, -HE.L / 4, 0),
      fl = HE.fl;
    // khung bếp: khung gỗ + đất nện
    for (const [dx, dz, w, d] of [
      [0, -0.6, 1.3, 0.1],
      [0, 0.6, 1.3, 0.1],
      [-0.6, 0, 0.1, 1.1],
      [0.6, 0, 0.1, 1.1],
    ]) {
      const [x, z] = local(HE, -HE.L / 4 + dx, dz);
      bag.add('post', box(w, 0.14, d, 1), x, fl + 0.07, z, -HE.yaw);
    }
    bag.add('soil', box(1.15, 0.1, 1.1, 1), hx, fl + 0.05, hz, -HE.yaw);
    fireO = fire(hx, fl + 0.1, hz);
    group.add(fireO.group);
    col.circles.push({ x: hx, z: hz, r: 0.72, y: fl });
    // gác bếp: giàn tre treo trên bếp
    for (let k = -2; k <= 2; k++) {
      const [x, z] = local(HE, -HE.L / 4 + k * 0.25, 0);
      bag.add('bamboo', cyl(0.025, 0.025, 1.4, 6, 0.5), x, fl + 1.75, z, -HE.yaw, Math.PI / 2);
    }
    yards.inside = { HE, local, fl };
  }
  // gộp + vật liệu
  for (const k of bag.keys()) {
    const g = bag.merged(k);
    if (!g) continue;
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, M[k]);
    m.castShadow = m.receiveShadow = true;
    m.name = 'village-' + k;
    group.add(m);
  }
  // model CC0 (rau, nồi, ghế, rổ, xô) khi đã nạp
  const modelG = new THREE.Group();
  group.add(modelG);
  function addModels(MD) {
    const inst = (id, list) => {
      const md = MD[id];
      if (!md || !list.length) return;
      modelG.add(
        instanced(
          md,
          list.map((a) => ({ ...a, sy: a.sy || a.sx, sz: a.sx })),
          { look: { sat: 0.6, k: 0.9, rough: 0.85, env: 0.3 } },
        ).group,
      );
    };
    inst('shrub_sorrel_01', yards.veg || []);
    if (yards.inside) {
      const { HE, local, fl } = yards.inside;
      const P = (lx, lz) => {
        const [x, z] = local(HE, lx, lz);
        return { x, z, y: fl };
      };
      inst('pot_enamel_01', [{ ...P(-HE.L / 4, 0), y: fl + 0.16, rot: 0.4, sx: 1.4 }]);
      inst('wooden_stool_02', [
        { ...P(-HE.L / 4 + 1.0, 0.7), rot: 0.3, sx: 1 },
        { ...P(-HE.L / 4 - 1.0, -0.6), rot: 1.2, sx: 1 },
      ]);
      inst('wicker_basket_01', [
        { ...P(HE.L / 4, HE.W / 2 - 0.45), rot: 0.2, sx: 1.2 },
        { ...P(HE.L / 4 + 0.6, HE.W / 2 - 0.4), rot: 1.3, sx: 1 },
        { ...P(HE.L / 2 + 1.5, -HE.W / 2 + 0.4), rot: 2.1, sx: 1.1 },
      ]);
      inst('wooden_bucket_01', [{ ...P(HE.L / 2 - 0.5, -HE.W / 2 + 0.45), rot: 0.5, sx: 1 }]);
    }
    addGrime(modelG, { k: 0.6 });
  }
  if (models) addModels(models);
  // khói bếp
  const sm = smoke(vents);
  group.add(sm.mesh);

  // gà: một InstancedMesh, mỗi con đi lại / mổ thóc quanh sân nhà
  const cg = chickenGeo(),
    NCH = 11,
    hens = [];
  const chm = new THREE.InstancedMesh(cg, M.feather, NCH);
  const henCol = [
    [0.62, 0.32, 0.14],
    [0.75, 0.42, 0.18],
    [0.92, 0.88, 0.8],
    [0.2, 0.17, 0.15],
    [0.55, 0.36, 0.2],
  ];
  for (let i = 0; i < NCH; i++) {
    const y = yards[i % yards.length],
      c = henCol[i % henCol.length];
    hens.push({
      home: y,
      x: y.x + K.r(-2, 2),
      z: y.z + K.r(-2, 2),
      a: K.r(0, 6.28),
      tx: y.x,
      tz: y.z,
      mode: 0,
      t: K.r(0, 3),
      peck: 0,
      s: i % 5 == 0 ? 1.25 : 1,
    });
    chm.setColorAt(i, new THREE.Color(...c));
  }
  chm.castShadow = true;
  chm.receiveShadow = true;
  chm.frustumCulled = false;
  chm.name = 'village-hens';
  group.add(chm);
  // trâu
  const bufs = [0, 1].map((i) => {
    const b = buffalo(M, K);
    b.x = MEADOW.x + K.r(-6, 6);
    b.z = MEADOW.z + K.r(-6, 6);
    b.a = K.r(0, 6.28);
    b.mode = i; // 0 gặm cỏ, 1 đi
    b.t = K.r(2, 8);
    b.ph = 0;
    b.tx = b.x;
    b.tz = b.z;
    b.root.scale.setScalar(i ? 0.92 : 1.0);
    group.add(b.root);
    moving(b.root);
    return b;
  });
  addGrime(group);
  HOUSES.forEach((H, i) => skirtRect('vhouse' + i, H.x + Math.cos(H.yaw) * 1.0, H.z + Math.sin(H.yaw) * 1.0, H.L / 2 + 1.0, H.W / 2, -H.yaw, { w: 0.5 }));

  /* cập nhật */
  const audio = {
    mortar: wmor.st,
    hen: null,
    buffalo: bufs.map((b) => ({ x: b.x, y: 1, z: b.z })),
    crowT: 0,
    mooT: 0,
    near: false,
  };
  let tPrev = 0,
    brkT = 0;
  function update(t, cam) {
    const dt = Math.min(0.1, Math.max(0, t - tPrev));
    tPrev = t;
    const d = Math.hypot(cam.x - HOUSES[4].x, cam.z - HOUSES[4].z);
    group.visible = d < 1400;
    audio.near = d < 260;
    if (d > 320) return;
    // suối gần nhất (cho âm thanh), mỗi ~0.25 s
    if ((brkT -= dt) <= 0) {
      brkT = 0.25;
      let bd = 1e9,
        bp = null;
      for (let k = 0; k < BROOK.pts.length; k += 2) {
        const p = BROOK.pts[k],
          dd = (p.x - cam.x) ** 2 + (p.z - cam.z) ** 2;
        if (dd < bd) ((bd = dd), (bp = p));
      }
      audio.brook = bp ? { x: bp.x, y: bp.y + 0.2, z: bp.z } : null;
    }
    wmor.update(dt);
    // gà
    for (let i = 0; i < NCH; i++) {
      const h = hens[i];
      h.t -= dt;
      if (h.t <= 0) {
        h.mode = h.mode == 1 ? 0 : Math.random() < 0.55 ? 1 : 0;
        h.t = h.mode ? 1.2 + Math.random() * 2.5 : 1.5 + Math.random() * 3;
        if (h.mode) {
          h.tx = h.home.x + (Math.random() - 0.5) * 2 * h.home.r;
          h.tz = h.home.z + (Math.random() - 0.5) * 2 * h.home.r;
        }
      }
      let pitch = 0,
        bob = 0;
      if (h.mode == 1) {
        const dx = h.tx - h.x,
          dz = h.tz - h.z,
          l = Math.hypot(dx, dz);
        if (l > 0.1) {
          const ta = Math.atan2(dz, dx);
          let da = ta - h.a;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          h.a += da * Math.min(1, dt * 6);
          h.x += Math.cos(h.a) * dt * 0.7;
          h.z += Math.sin(h.a) * dt * 0.7;
          bob = Math.abs(Math.sin(t * 14 + i)) * 0.025;
        } else h.mode = 0;
      } else {
        // mổ thóc
        const p = Math.sin(t * 5 + i * 1.7);
        pitch = p > 0.55 ? -0.75 * ((p - 0.55) / 0.45) : 0;
      }
      const y = hAt(h.x, h.z);
      _q.setFromEuler(_e.set(0, -h.a, pitch, 'YXZ'));
      _m.compose(_v.set(h.x, y + bob, h.z), _q, _s.setScalar(h.s));
      chm.setMatrixAt(i, _m);
    }
    chm.instanceMatrix.needsUpdate = true;
    audio.hen = {
      x: hens[0].x,
      y: hAt(hens[0].x, hens[0].z) + 0.4,
      z: hens[0].z,
    };
    // trâu: gặm cỏ đứng yên lâu, thỉnh thoảng bước chậm sang chỗ khác
    bufs.forEach((b, bi) => {
      b.t -= dt;
      if (b.t <= 0) {
        b.mode = b.mode ? 0 : 1;
        b.t = b.mode ? 6 + Math.random() * 7 : 9 + Math.random() * 10;
        if (b.mode) {
          const a = Math.random() * 6.28,
            r = Math.random() * MEADOW.r;
          b.tx = MEADOW.x + Math.cos(a) * r;
          b.tz = MEADOW.z + Math.sin(a) * r;
        }
      }
      let walk = 0;
      if (b.mode) {
        const dx = b.tx - b.x,
          dz = b.tz - b.z,
          l = Math.hypot(dx, dz);
        if (l > 0.3) {
          let da = Math.atan2(dz, dx) - b.a;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          b.a += da * Math.min(1, dt * 0.6);
          const v = 0.32 * Math.max(0, Math.cos(da));
          b.x += Math.cos(b.a) * v * dt;
          b.z += Math.sin(b.a) * v * dt;
          walk = v / 0.32;
        } else b.mode = 0;
      }
      b.ph += dt * walk * 3.2;
      const y = hAt(b.x, b.z),
        yf = hAt(b.x + Math.cos(b.a) * 1, b.z + Math.sin(b.a) * 1),
        yb = hAt(b.x - Math.cos(b.a) * 1, b.z - Math.sin(b.a) * 1);
      b.root.position.set(b.x, y - 0.02, b.z);
      b.root.rotation.set(0, -b.a, Math.atan2(yf - yb, 2) * 0.8, 'YXZ');
      b.legs.forEach((lg, k) => (lg.rotation.z = Math.sin(b.ph + (k == 0 || k == 3 ? 0 : Math.PI)) * 0.32 * walk));
      // đầu: cúi gặm cỏ khi đứng, ngẩng khi đi; nhai
      const graze = 1 - Math.min(1, walk * 2);
      b.neck.rotation.z += (-0.95 * graze + 0.05 - b.neck.rotation.z) * Math.min(1, dt * 1.5);
      b.head.rotation.z = -0.25 * graze + Math.sin(t * 3 + bi) * 0.04 * graze;
      b.tail.rotation.x = Math.sin(t * 1.3 + bi * 2) * 0.35;
      audio.buffalo[bi].x = b.x;
      audio.buffalo[bi].z = b.z;
      audio.buffalo[bi].y = y + 1.2;
    });
  }
  /** k: 0 ngày -> 1 đêm */
  function setNight(k) {
    audio.dawn = k > 0.15 && k < 0.7;
    M.glow.emissiveIntensity = 2.6 * k;
    sm.U.uDay.value = 1 - k * 0.8;
    if (fireO) fireO.light.intensity = 1.2 + 9 * k;
  }
  setNight(0);
  return {
    group,
    colliders: col,
    update,
    setNight,
    addModels,
    audio,
    hens,
    bufs,
    mortar: wmor,
  };
}
