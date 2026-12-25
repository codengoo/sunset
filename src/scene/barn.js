/* Nhà kho gỗ cạnh vườn đào (sườn tây nam đảo chính): nền đá, sàn gỗ, vách ván ngang dãi nắng, khung gỗ lộ bên trong
 * (cột, xà, giằng chéo, vì kèo, xà gồ), mái tôn sóng gỉ (sóng tôn dựng bằng hình học thật), cửa lớn hai cánh mở sẵn.
 * Bên trong: thùng gỗ, thùng phuy, bao tải, thang, xẻng, rìu, chổi, can, bàn thợ (model CC0 Poly Haven).
 * Vật liệu CC0 (Poly Haven / ambientCG): vách Weathered Plank Siding, khung Raw Plank Wall, sàn Wood Floor Worn,
 * mái Rusty Corrugated Iron, nền Grey Stone Path, bản lề Rusty Metal 02, bao tải Fabric 061. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BARN } from './barnsite.js';
import { mulberry32, rngKit } from './rng.js';
import { bulbGlass, boxUV, matte, pbrMat, timberGeo } from './props.js';
import { addGrime, skirtRect } from './groundgrime.js';

export { BARN };
/** Model CC0 dùng trong kho (nạp cùng loadModels ở index.js) */
export const BARN_MODELS = [
  'wooden_crate_01',
  'wooden_crate_02',
  'Barrel_01',
  'barrel_03',
  'metal_jerrycan',
  'wooden_ladder',
  'rusted_spade_01',
  'wooden_axe',
  'wooden_broom',
  'WoodenTable_01',
  'bench_vice_01',
  'cross_pein_hammer',
  'handsaw_wood',
  'lightbulb_01',
];

const HL = BARN.L / 2,
  HW = BARN.W / 2,
  WH = BARN.wallH,
  PITCH = (33 * Math.PI) / 180,
  TAN = Math.tan(PITCH),
  RISE = HW * TAN, // độ cao từ đỉnh tường tới đỉnh hồi
  ROOF0 = 0.13, // mặt tôn cao hơn mép trên tường (dày kèo + xà gồ)
  OVE = 0.5, // mái chìa ở mép (theo phương ngang)
  OVG = 0.38, // mái chìa ở đầu hồi
  T = 0.06, // dày vách ván
  DOOR_A = (158 * Math.PI) / 180; // góc mở cánh cửa
/* ---- ánh sáng trong kho: chỉ tác động lên bề mặt bên trong nhà (vật liệu của kho), không rò ra ngoài ----
 * ánh trời hắt vào từ cửa lớn (mạnh gần cửa, nhạt dần vào trong), ánh xuống từ các tấm lấy sáng, ánh dội nhẹ khắp phòng,
 * và bóng đèn treo (tính trong shader: suy giảm 1/d², chỉ mặt hướng về đèn). Nhân AO của texture. */
const FILL = {
  uBarnO: { value: new THREE.Vector3() },
  uDay: { value: 1 },
  uBulb: { value: 0.6 },
  uBulbP: { value: new THREE.Vector3() },
};
function barnFill(mat) {
  const prev = mat.onBeforeCompile,
    prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, FILL);
    sh.vertexShader =
      'varying vec3 vBW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 bw=vec4(transformed,1.);
#ifdef USE_INSTANCING
bw=instanceMatrix*bw;
#endif
vBW=(modelMatrix*bw).xyz;}`,
      );
    sh.fragmentShader =
      'varying vec3 vBW;uniform vec3 uBarnO;uniform float uDay;uniform float uBulb;uniform vec3 uBulbP;\n' +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{vec3 lp=vBW-uBarnO;
 float ins=step(abs(lp.x),4.455)*step(abs(lp.z),3.205)*step(-.3,lp.y);
 if(ins>0.){
  vec3 wn=inverseTransformDirection(normal,viewMatrix);
  float door=exp(-(lp.x+4.5)/2.3)*(1.-.55*smoothstep(1.2,3.,abs(lp.z)));
  float sky=exp(-pow(lp.x+1.77,2.)/1.3)+exp(-pow(lp.x,2.)/1.3)+exp(-pow(lp.x-1.79,2.)/1.3);
  sky*=.45+.55*(1.-smoothstep(0.,4.8,lp.y));
  float up=.75+.25*wn.y; // trần, mặt dưới xà nhận ít hơn sàn
  vec3 dayC=vec3(.78,.84,.95)*(.38+1.05*door+.5*sky)*up*uDay;
  vec3 Lb=uBulbP-vBW;float d2=dot(Lb,Lb);
  float nl=max(dot(wn,Lb*inversesqrt(d2)),0.)*.8+.2;
  vec3 bulbC=vec3(1.,.72,.42)*uBulb*nl/(d2+.25);
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*(dayC*.42+bulbC*.55);
 }}`,
      );
  };
  mat.customProgramCacheKey = () => prevKey + '_bfill';
  return mat;
}
/** Mặt trên tôn tại |z| (tọa độ cục bộ, gốc ở mặt sàn) */
const roofY = (az) => WH + ROOF0 + (HW - az) * TAN;

/* ---- vị trí đồ trong kho (tọa độ cục bộ: x dọc nhà, cửa ở x = -HL; z ngang) ---- */
const IX = HL - 0.2,
  IZ = HW - 0.2; // mặt trong khung (cột 0.14 sát vách)
const LAYOUT = [
  // bàn thợ dọc vách đông + đồ trên bàn
  { id: 'WoodenTable_01', x: IX - 0.45, z: -0.15, ry: Math.PI / 2, fit: { w: 1.6 }, c: [[IX - 0.42, -0.75, 0.42], [IX - 0.42, 0.45, 0.42]] },
  { id: 'bench_vice_01', on: 'WoodenTable_01', x: IX - 0.35, z: 0.42, ry: Math.PI, fit: { h: 0.2 } },
  { id: 'cross_pein_hammer', on: 'WoodenTable_01', x: IX - 0.55, z: -0.25, ry: 0.5, flat: true, fit: { l: 0.32 } },
  { id: 'handsaw_wood', on: 'WoodenTable_01', x: IX - 0.5, z: -0.75, ry: -0.15, flat: true, fit: { l: 0.62 } },
  // thùng gỗ góc đông bắc (chồng hai tầng)
  { id: 'wooden_crate_01', x: IX - 0.38, z: -IZ + 0.4, ry: 0.06, fit: { h: 0.7 }, c: [[IX - 0.38, -IZ + 0.4, 0.5]] },
  { id: 'wooden_crate_01', stack: true, x: IX - 0.4, z: -IZ + 0.42, ry: 0.32, fit: { h: 0.7 } },
  { id: 'wooden_crate_02', x: IX - 1.3, z: -IZ + 0.36, ry: -0.18, fit: { h: 0.55 }, c: [[IX - 1.3, -IZ + 0.36, 0.42]] },
  { id: 'wooden_crate_02', x: IX - 0.4, z: -IZ + 1.2, ry: 0.4, fit: { h: 0.42 }, c: [[IX - 0.4, -IZ + 1.2, 0.34]] },
  // thùng phuy góc đông nam
  { id: 'Barrel_01', x: IX - 0.4, z: IZ - 0.4, ry: 0.7, fit: { h: 0.92 }, c: [[IX - 0.4, IZ - 0.4, 0.36]] },
  { id: 'Barrel_01', x: IX - 1.15, z: IZ - 0.36, ry: 2.1, fit: { h: 0.92 }, c: [[IX - 1.15, IZ - 0.36, 0.36]] },
  { id: 'barrel_03', x: IX - 0.42, z: IZ - 1.18, ry: -0.4, fit: { h: 0.85 }, c: [[IX - 0.42, IZ - 1.18, 0.34]] },
  { id: 'metal_jerrycan', x: IX - 1.85, z: IZ - 0.25, ry: 0.25, fit: { h: 0.47 }, c: [[IX - 1.85, IZ - 0.25, 0.22]] },
  { id: 'metal_jerrycan', x: -HL + 0.7, z: IZ - 0.28, ry: -1.3, fit: { h: 0.47 }, c: [[-HL + 0.7, IZ - 0.28, 0.22]] },
  // thang dựa vách bắc, dụng cụ dựa vách nam
  { id: 'wooden_ladder', x: -1.55, wall: -1, lean: 0.24, ry: 0, fit: { h: 2.6 }, c: [[-1.55 - 0.25, -IZ + 0.35, 0.16], [-1.55 + 0.25, -IZ + 0.35, 0.16]] },
  { id: 'rusted_spade_01', x: -2.9, wall: 1, lean: 0.2, ry: 0.3, fit: { h: 1.1 } },
  { id: 'wooden_broom', x: -2.35, wall: 1, lean: 0.16, ry: -0.5, fit: { h: 1.35 } },
  { id: 'wooden_axe', x: -3.4, wall: 1, lean: 0.28, ry: 1.2, fit: { h: 0.8 }, c: [[-2.9, IZ - 0.25, 0.3]] },
];
/** Bao tải (dựng bằng code): nằm chồng + đứng, dọc vách bắc dưới cửa sổ */
const SACKS = [
  { x: 0.35, z: -IZ + 0.36, y: 0, ry: 0.1, lie: true },
  { x: 1.12, z: -IZ + 0.38, y: 0, ry: -0.08, lie: true },
  { x: 0.74, z: -IZ + 0.4, y: 0.27, ry: 0.15, lie: true },
  { x: 1.85, z: -IZ + 0.32, y: 0, ry: 0.6, lie: false },
  { x: -0.35, z: -IZ + 0.3, y: 0, ry: -0.4, lie: false },
];

/** Hộp tường có lỗ (cửa / cửa sổ): tường theo trục u (u0..u1) x (y0..y1), trả về danh sách [u0,u1,y0,y1] */
function wallPieces(u0, u1, y0, y1, holes) {
  const cut = [u0, u1, ...holes.flatMap((h) => [h[0], h[1]])].sort((a, b) => a - b),
    out = [];
  for (let i = 0; i < cut.length - 1; i++) {
    const a = cut[i],
      b = cut[i + 1];
    if (b - a < 1e-4) continue;
    const m = (a + b) / 2,
      hs = holes.filter((h) => m > h[0] && m < h[1]).sort((p, q) => p[2] - q[2]);
    let y = y0;
    for (const h of hs) {
      if (h[2] > y) out.push([a, b, y, h[2]]);
      y = Math.max(y, h[3]);
    }
    if (y < y1) out.push([a, b, y, y1]);
  }
  return out;
}

/** Tấm tôn sóng: trải theo x (x0..x1), từ đỉnh (y,z=0) xuống mép (side: -1 bắc / +1 nam); sóng tôn chạy xuôi dốc */
function corrugated(x0, x1, side, K, g0 = x0) {
  const P = 0.127, // bước sóng tôn
    A = 0.011, // biên độ (đỉnh-đỉnh ~2.2cm)
    per = 6,
    nx = Math.ceil((x1 - x0) / P) * per,
    sLen = (HW + OVE) / Math.cos(PITCH) + 0.03,
    nS = 3,
    pos = [],
    uv = [],
    col = [],
    idx = [];
  const ny = Math.cos(PITCH),
    nz = side * Math.sin(PITCH); // pháp tuyến mặt phẳng tôn (hướng lên)
  // màu từng tấm (rộng ~0.89m = 7 sóng): gỉ đậm nhạt khác nhau; vệt gỉ chảy xuống mép
  const panel = [];
  for (let i = 0; i < 20; i++) panel.push([K.r(0.78, 1.12), K.r(0.9, 1.04), K.r(0.85, 1.05)]);
  for (let j = 0; j <= nS; j++) {
    const s = (j / nS) * sLen - 0.03,
      yb = roofY(0) - s * Math.sin(PITCH),
      zb = side * s * Math.cos(PITCH);
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx,
        w = A * Math.sin((2 * Math.PI * (x - g0)) / P);
      pos.push(x, yb + w * ny, zb + w * nz);
      uv.push(x / 2.0, s / 2.0);
      const pc = panel[Math.floor((x - g0 + 1e-4) / (P * 7)) % 20],
        e = 1 - 0.22 * Math.pow(j / nS, 2); // sẫm dần về mép mái
      col.push(pc[0] * pc[1] * e, pc[1] * e, pc[2] * pc[1] * e);
    }
  }
  const W = nx + 1;
  for (let j = 0; j < nS; j++)
    for (let i = 0; i < nx; i++) {
      const a = j * W + i,
        b = a + 1,
        c = a + W,
        d = c + 1;
      if (side > 0) idx.push(a, c, b, b, c, d);
      else idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Bao tải bố: gối phồng (nằm) hoặc bao đứng thắt miệng; biến dạng ngẫu nhiên, đáy phẳng */
function sackGeo(lie, K) {
  const g = new THREE.SphereGeometry(1, 28, 18),
    p = g.attributes.position,
    uv = g.attributes.uv,
    ph = K.r(0, 6);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    // hình hộp tròn cạnh (bao căng hạt)
    const sq = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
    x = sq(x, 0.55);
    z = sq(z, 0.55);
    y = sq(y, 0.7);
    const bump = 1 + 0.06 * Math.sin(x * 5 + ph) * Math.cos(z * 4 - ph) + 0.03 * Math.sin(y * 9 + ph * 2);
    if (lie) {
      // nằm: dài theo x, dẹt; đáy phẳng, xệ hai bên
      x *= 0.36 * bump;
      z *= 0.24 * bump;
      y = y < 0 ? y * 0.06 : y * 0.15 * (1 - 0.35 * x * x * 6);
      y += 0.06;
    } else {
      // đứng: thân phình, vai thót lại, miệng túm
      const t = (y + 1) / 2,
        neck = t > 0.82 ? 0.28 + (1 - t) * 1.2 : 1 - 0.12 * Math.pow(Math.max(0, t - 0.55) / 0.27, 2) + 0.05 * Math.sin(t * 7);
      x *= 0.23 * neck * bump;
      z *= 0.18 * neck * bump;
      y = Math.max(t, 0.03) * 0.72 * (t > 0.92 ? 1 + (t - 0.92) * 0.6 : 1);
    }
    p.setXYZ(i, x, y, z);
    uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 1.5);
  }
  g.computeVertexNormals();
  return g;
}

export function addBarn(scene) {
  const K = rngKit(mulberry32(4242));
  const group = new THREE.Group();
  group.name = 'barn';
  group.position.set(BARN.x, BARN.floor, BARN.z);

  const siding = [],
    timber = [],
    stone = [],
    floor = [],
    roof = [],
    iron = [],
    skyl = [];
  const tbeam = (len, h, d, x, y, z, ry = 0, rz = 0) => timber.push(timberGeo(len, h, d, K).rotateZ(rz).rotateY(ry).translate(x, y, z));
  /** thanh gỗ nối hai điểm (mặt cắt w x h) */
  const _v = new THREE.Vector3(),
    _q = new THREE.Quaternion(),
    X = new THREE.Vector3(1, 0, 0);
  const tlink = (a, b, w, h) => {
    const g = timberGeo(a.distanceTo(b), h, w, K);
    _q.setFromUnitVectors(X, _v.copy(b).sub(a).normalize());
    g.applyQuaternion(_q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    timber.push(g);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  /* nền đá + sàn */
  {
    const ring = [
      [0, -HW, BARN.L + 0.32, 0.32],
      [0, HW, BARN.L + 0.32, 0.32],
      [-HL, 0, 0.32, BARN.W - 0.32],
      [HL, 0, 0.32, BARN.W - 0.32],
    ];
    for (const [x, z, w, d] of ring) {
      // khối đá chia đoạn ~0.6m, lệch nhẹ
      const along = w > d,
        L = along ? w : d,
        n = Math.max(1, Math.round(L / 0.62));
      for (let i = 0; i < n; i++) {
        const l = L / n - 0.012,
          o = -L / 2 + (i + 0.5) * (L / n),
          hh = 0.5 + K.r(-0.03, 0.02),
          g = new THREE.BoxGeometry(along ? l : d + K.r(-0.02, 0.02), hh, along ? d + K.r(-0.02, 0.02) : l);
        g.translate(along ? x + o : x, -0.06 - hh / 2 + K.r(-0.008, 0.008), along ? z : z + o);
        stone.push(boxUV(g, 0.9));
      }
    }
    // sàn ván (dọc theo x)
    const n = 26;
    for (let i = 0; i < n; i++) {
      const w = (BARN.W - 0.12) / n,
        z = -HW + 0.06 + (i + 0.5) * w,
        g = new THREE.BoxGeometry(BARN.L - 0.12, 0.06, w - 0.008);
      g.translate(K.r(-0.01, 0.01), -0.03 + K.r(-0.006, 0.004), z);
      floor.push(boxUV(g, 2));
    }
    // dầm đỡ sàn (lộ ở cửa)
    tbeam(0.16, 0.14, BARN.W - 0.3, -HL + 0.1, -0.13, 0, 0);
  }

  /* vách ván ngang: 4 mặt + 2 hồi tam giác */
  const win = [1.45, 2.2]; // cửa sổ: y dưới / trên
  const WIN_N = -0.6,
    WIN_S = 0.8,
    WIN_W = 0.9;
  {
    const y0 = -0.06;
    const add = (axis, c, pieces) => {
      for (const [a, b, ya, yb] of pieces) {
        const g = axis == 'x' ? new THREE.BoxGeometry(b - a, yb - ya, T) : new THREE.BoxGeometry(T, yb - ya, b - a);
        if (axis == 'x') g.translate((a + b) / 2, (ya + yb) / 2, c);
        else g.translate(c, (ya + yb) / 2, (a + b) / 2);
        siding.push(boxUV(g, 2));
      }
    };
    add('x', -HW + T / 2, wallPieces(-HL, HL, y0, WH, [[WIN_N - WIN_W / 2, WIN_N + WIN_W / 2, win[0], win[1]]]));
    add('x', HW - T / 2, wallPieces(-HL, HL, y0, WH, [[WIN_S - WIN_W / 2, WIN_S + WIN_W / 2, win[0], win[1]]]));
    add('z', HL - T / 2, wallPieces(-HW + T, HW - T, y0, WH, []));
    add('z', -HL + T / 2, wallPieces(-HW + T, HW - T, y0, WH, [[-BARN.doorW / 2, BARN.doorW / 2, y0 - 1, BARN.doorH]]));
    // hồi tam giác (tới sát mặt dưới tôn)
    for (const sx of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(-HW, 0);
      sh.lineTo(HW, 0);
      sh.lineTo(0, RISE + ROOF0 * 0.6);
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false });
      g.rotateY(Math.PI / 2).translate(sx * HL - (sx > 0 ? T : 0), WH, 0);
      siding.push(boxUV(g, 2));
    }
  }

  /* khung gỗ: cột góc ngoài, nẹp góc, cột / xà / giằng trong, vì kèo, xà gồ, khung cửa, khung cửa sổ */
  const posts = [];
  {
    const P = 0.14;
    // nẹp góc ngoài + cột góc
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        tbeam(WH + 0.06, 0.1, 0.035, sx * (HL + 0.017), (WH - 0.06) / 2, sz * (HW - 0.05), Math.PI / 2, Math.PI / 2);
        tbeam(WH + 0.06, 0.035, 0.1, sx * (HL - 0.05), (WH - 0.06) / 2, sz * (HW + 0.017), 0, Math.PI / 2);
      }
    // cột trong dọc tường dài (mỗi 1.5m) — vì kèo đặt trên các cột này
    for (let i = 0; i <= 6; i++) {
      const x = -HL + T + P / 2 + ((BARN.L - 2 * T - P) * i) / 6;
      posts.push(x);
      for (const sz of [-1, 1]) {
        tbeam(WH, P, P, x, WH / 2, sz * (HW - T - P / 2), 0, Math.PI / 2);
        // giằng góc (chân kèo)
        if (i > 0 && i < 6) tlink(V(x, WH - 0.75, sz * (HW - T - P / 2)), V(x, WH - 0.1, sz * (HW - T - P / 2 - 0.65)), 0.08, 0.1);
      }
    }
    // cột hồi (đỡ hồi) đầu đông + 2 cột khung cửa đầu tây
    for (const z of [-1.1, 1.1]) tbeam(WH, P, P, HL - T - P / 2, WH / 2, z, 0, Math.PI / 2);
    for (const z of [-BARN.doorW / 2 - P / 2, BARN.doorW / 2 + P / 2]) tbeam(WH, P, P, -HL + T + P / 2, WH / 2, z, 0, Math.PI / 2);
    // xà đầu cửa (trong + ngoài)
    tbeam(BARN.doorW + 0.32, 0.18, P, -HL + T + P / 2, BARN.doorH + 0.09, 0, Math.PI / 2);
    tbeam(BARN.doorW + 0.3, 0.16, 0.05, -HL - 0.025, BARN.doorH + 0.08, 0, Math.PI / 2);
    for (const z of [-1, 1]) tbeam(BARN.doorH + 0.06, 0.12, 0.05, -HL - 0.025, BARN.doorH / 2, z * (BARN.doorW / 2 + 0.06), Math.PI / 2, Math.PI / 2);
    // xà đỉnh tường (dọc) + xà ngang giữa thân (tránh cửa sổ)
    for (const sz of [-1, 1]) {
      tbeam(BARN.L - 2 * T, 0.16, 0.16, 0, WH - 0.08, sz * (HW - T - 0.08));
      tbeam(BARN.L - 2 * T - 0.1, 0.12, 0.08, 0, 1.15, sz * (HW - T - 0.04));
    }
    for (const sx of [-1, 1]) tbeam(BARN.W - 2 * T, 0.16, 0.16, sx * (HL - T - 0.08), WH - 0.08, 0, Math.PI / 2);
    tbeam(BARN.W - 2 * T - 0.1, 0.12, 0.08, HL - T - 0.04, 1.15, 0, Math.PI / 2);
    // vì kèo trên mỗi cặp cột: quá giang, cột vua, kèo, thanh chống
    for (const x of posts) {
      const zr = HW - T,
        y0 = WH;
      tbeam(BARN.W - 2 * T, 0.18, 0.12, x, y0 + 0.02, 0, Math.PI / 2);
      for (const sz of [-1, 1]) {
        tlink(V(x, roofY(HW + OVE * 0.85) - 0.18, sz * (HW + OVE * 0.85)), V(x, roofY(0) - 0.18, 0), 0.08, 0.14); // kèo (chìa ra mép mái)
        tlink(V(x, y0 + 0.1, sz * 0.05), V(x, y0 + 0.1 + (zr * 0.5) * TAN * 0.98, sz * zr * 0.5), 0.07, 0.09); // thanh chống xiên
      }
      tbeam(RISE - 0.1, 0.12, 0.1, x, y0 + (RISE - 0.1) / 2 + 0.06, 0, 0, Math.PI / 2); // cột vua
    }
    // xà gồ (dọc x, đỡ tôn) + đòn nóc
    const nP = 4;
    for (let k = 0; k <= nP; k++) {
      const az = (k / nP) * (HW + OVE * 0.8),
        y = roofY(az) - 0.085;
      for (const sz of k == 0 ? [0] : [-1, 1]) {
        const g = timberGeo(BARN.L + 2 * OVG - 0.06, 0.09, 0.07, K);
        g.rotateX(sz * PITCH).translate(0, y, sz * az);
        timber.push(g);
      }
    }
    // ván diềm đầu hồi (che mép tôn)
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const a = V(sx * (HL + OVG - 0.02), roofY(HW + OVE) - 0.1, sz * (HW + OVE)),
          b = V(sx * (HL + OVG - 0.02), roofY(0) - 0.05, 0);
        const g = timberGeo(a.distanceTo(b), 0.2, 0.035, K);
        _q.setFromUnitVectors(X, _v.copy(b).sub(a).normalize());
        g.applyQuaternion(_q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        timber.push(g);
      }
    // khung cửa sổ: bệ, đầu, hai bên + chấn song gỗ
    for (const [cx, sz] of [
      [WIN_N, -1],
      [WIN_S, 1],
    ]) {
      const z = sz * (HW - T / 2);
      tbeam(WIN_W + 0.24, 0.06, 0.2, cx, win[0] - 0.03, z + sz * 0.03);
      tbeam(WIN_W + 0.2, 0.1, 0.12, cx, win[1] + 0.05, z);
      for (const s of [-1, 1]) tbeam(win[1] - win[0] + 0.1, 0.08, 0.12, cx + s * (WIN_W / 2 + 0.04), (win[0] + win[1]) / 2, z, 0, Math.PI / 2);
      for (const s of [-1, 0, 1]) tbeam(win[1] - win[0], 0.035, 0.035, cx + s * 0.24, (win[0] + win[1]) / 2, z, 0, Math.PI / 2);
    }
  }

  /* hai cánh cửa lớn: ván dọc + nẹp chữ Z, bản lề sắt gỉ, mở sẵn ra ngoài ép sát vách hồi */
  const doorSegs = [];
  {
    const dw = BARN.doorW / 2 - 0.02,
      dh = BARN.doorH - 0.04;
    for (const s of [-1, 1]) {
      const leaf = [],
        lt = [],
        li = [];
      // ván dọc: dùng texture vách xoay 90° (u theo chiều cao)
      const n = 9;
      for (let i = 0; i < n; i++) {
        const w = dw / n,
          g = new THREE.BoxGeometry(0.045, dh - K.r(0, 0.03), w - 0.006);
        g.translate(0, dh / 2 + 0.03, -s * (i + 0.5) * w);
        const u = boxUV(g, 2),
          uv = u.attributes.uv;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k) + i * 0.37, uv.getX(k));
        leaf.push(u);
      }
      // nẹp ngang trên/dưới + chéo (mặt ngoài)
      for (const y of [0.35, dh - 0.3]) lt.push(timberGeo(dw - 0.08, 0.16, 0.04, K).rotateY(Math.PI / 2).translate(0.042, y, (-s * dw) / 2));
      {
        const a = V(0.042, 0.42, -s * (dw - 0.08)),
          b = V(0.042, dh - 0.37, -s * 0.08),
          g = timberGeo(a.distanceTo(b), 0.14, 0.04, K);
        _q.setFromUnitVectors(X, _v.copy(b).sub(a).normalize());
        g.applyQuaternion(_q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        lt.push(g);
      }
      // bản lề dẹt (sắt gỉ)
      for (const y of [0.35, dh - 0.3]) li.push(new THREE.BoxGeometry(0.012, 0.06, 0.7).translate(-0.03, y, -s * 0.35));
      // xoay quanh bản lề (z = s*doorW/2, mặt ngoài tường) ra ngoài
      const a = DOOR_A,
        rot = new THREE.Matrix4().makeRotationY(s > 0 ? a : -a),
        mv = new THREE.Matrix4().makeTranslation(-HL - 0.03, 0, s * (BARN.doorW / 2 + 0.02)),
        M = mv.multiply(rot);
      for (const g of leaf) siding.push(g.applyMatrix4(M));
      for (const g of lt) timber.push(g.applyMatrix4(M));
      for (const g of li) iron.push(boxUV(g.applyMatrix4(M), 0.5));
      // va chạm: đoạn từ bản lề tới mép cánh
      const h0 = V(0, 0, 0).applyMatrix4(M),
        h1 = V(0, 0, -s * dw).applyMatrix4(M);
      doorSegs.push([h0.x, h0.z, h1.x, h1.z]);
    }
    // bản lề trên khung cửa (phần cố định)
    for (const s of [-1, 1]) for (const y of [0.35, dh - 0.3]) iron.push(boxUV(new THREE.BoxGeometry(0.02, 0.07, 0.16).translate(-HL - 0.05, y, s * (BARN.doorW / 2 + 0.08)), 0.5));
  }

  /* mái tôn: hai mái + úp nóc */
  {
    const x0 = -HL - OVG,
      x1 = HL + OVG;
    // tấm lấy sáng (tôn nhựa mờ) xen giữa tôn gỉ: nắng lọt xuống sàn kho
    const PW = 0.127 * 7;
    for (const side of [-1, 1]) {
      const sky = side > 0 ? [3, 7] : [5],
        n = Math.ceil((x1 - x0) / PW);
      let a = 0;
      for (const k of [...sky, n]) {
        const xa = x0 + a * PW,
          xb = Math.min(x1, x0 + k * PW);
        if (xb > xa) roof.push(corrugated(xa, xb, side, K, x0));
        if (k < n) skyl.push(corrugated(x0 + k * PW, x0 + (k + 1) * PW, side, K, x0));
        a = k + 1;
      }
    }
    // úp nóc: hai dải tôn phẳng gập theo nóc
    for (const sz of [-1, 1]) {
      const g = new THREE.PlaneGeometry(x1 - x0 + 0.02, 0.24, 1, 1);
      g.rotateX(-Math.PI / 2 + sz * PITCH * 0.75).translate(0, roofY(0) + 0.035 - 0.04, sz * 0.105);
      const c = new Float32Array(g.attributes.position.count * 3).fill(0.85);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 0.12);
      roof.push(g);
    }
  }

  /* vật liệu: mờ, mỗi phần một texture CC0 riêng */
  const S = 1024;
  const sidingMat = matte(pbrMat('weathered_plank_siding', S, 1), { sat: 0.55, k: 1, rough: 0.86, env: 0.3, tint: [1.02, 1, 0.96] }),
    timberMat = matte(pbrMat('raw_plank_wall', S, 1), { sat: 0.6, k: 1, rough: 0.85, env: 0.3 }),
    floorMat = matte(pbrMat('wood_floor_worn', S, 1), { sat: 0.7, k: 1, rough: 0.82, env: 0.3 }),
    stoneMat = matte(pbrMat('grey_stone_path', S, 1), { sat: 0.55, k: 1, moss: 0.35, rough: 0.9, env: 0.28 }),
    roofMat = matte(pbrMat('rusty_corrugated_iron', S, 1, { side: THREE.DoubleSide, vertexColors: true }), { sat: 0.9, k: 1, rough: 0.72, env: 0.35 }),
    ironMat = matte(pbrMat('rusty_metal_02', 512, 1), { sat: 0.7, k: 1, rough: 0.7, env: 0.35 });
  sidingMat.color.setRGB(2.1, 1.95, 1.8);
  timberMat.color.setRGB(0.92, 0.74, 0.56);
  floorMat.color.setRGB(1.05, 0.92, 0.8);
  stoneMat.color.setRGB(1.25, 1.22, 1.16);
  roofMat.color.setRGB(1.05, 0.95, 0.9);
  ironMat.color.setRGB(0.7, 0.62, 0.55);
  for (const m of [sidingMat, timberMat, floorMat, stoneMat, ironMat]) barnFill(m);
  const merge = (arr) => mergeGeometries(arr.map((g) => (g.index ? g.toNonIndexed() : g)));
  for (const [arr, mat, name] of [
    [siding, sidingMat, 'barn-siding'],
    [timber, timberMat, 'barn-timber'],
    [floor, floorMat, 'barn-floor'],
    [stone, stoneMat, 'barn-stone'],
    [roof, roofMat, 'barn-roof'],
    [iron, ironMat, 'barn-iron'],
  ]) {
    const m = new THREE.Mesh(merge(arr), mat);
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  {
    // tôn nhựa lấy sáng: trong mờ, không đổ bóng
    const m = new THREE.Mesh(merge(skyl), new THREE.MeshStandardMaterial({ color: 0xb9b8a2, transparent: true, opacity: 0.55, roughness: 0.6, metalness: 0, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, envMapIntensity: 0.5 }));
    m.name = 'barn-skylight';
    m.receiveShadow = true;
    group.add(m);
  }
  /* bao tải bố (ambientCG Fabric 061, nhuộm nâu vàng) */
  {
    const sackMat = matte(pbrMat('burlap_fabric061', S, 1), { sat: 0.5, k: 1, rough: 0.95, env: 0.25, tint: [1.2, 1.0, 0.72] });
    sackMat.color.setRGB(1.35, 1.12, 0.8);
    barnFill(sackMat);
    const gs = SACKS.map((s) => sackGeo(s.lie, K).rotateY(s.ry).translate(s.x, s.y, s.z));
    const m = new THREE.Mesh(merge(gs), sackMat);
    m.name = 'barn-sacks';
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  /* bóng đèn treo dưới quá giang giữa nhà: dây điện + đui (model bóng Lightbulb 01 thêm khi nạp xong) */
  const BULB = new THREE.Vector3(0.0, WH - 0.78, 0.55);
  {
    const cordMat = new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.7, metalness: 0 });
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.62, 5).translate(BULB.x, WH - 0.07 - 0.31, BULB.z), cordMat);
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.07, 10).translate(BULB.x, BULB.y + 0.085, BULB.z), cordMat);
    group.add(cord, sock);
  }
  group.updateMatrixWorld(true);
  FILL.uBarnO.value.copy(group.position);
  FILL.uBulbP.value.copy(BULB).add(group.position);
  scene.add(group);
  addGrime(group);
  skirtRect('barn', BARN.x, BARN.z, BARN.L / 2, BARN.W / 2);

  /* va chạm (tọa độ thế giới) */
  const bx = BARN.x,
    bz = BARN.z,
    top = BARN.floor + 3.5,
    segs = [],
    circles = [];
  const seg = (ax, az, cx, cz, r = 0.12) => segs.push({ ax: bx + ax, az: bz + az, bx: bx + cx, bz: bz + cz, r, top });
  const iw = 0.1; // đường va chạm lùi vào trong mặt ngoài tường
  seg(-HL, -HW + iw, HL, -HW + iw);
  seg(-HL, HW - iw, HL, HW - iw);
  seg(HL - iw, -HW, HL - iw, HW);
  seg(-HL + iw, -HW, -HL + iw, -BARN.doorW / 2 - 0.1);
  seg(-HL + iw, BARN.doorW / 2 + 0.1, -HL + iw, HW);
  for (const [ax, az, cx, cz] of doorSegs) seg(ax, az, cx, cz, 0.06);
  // cột trong (thò vào 0.2m): đã nằm trong bề dày va chạm tường. Đồ đạc:
  for (const L of LAYOUT) if (L.c) for (const [x, z, r] of L.c) circles.push({ x: bx + x, z: bz + z, r, y: BARN.floor });
  circles.push({ x: bx + 0.75, z: bz - IZ + 0.4, r: 0.55, y: BARN.floor }, { x: bx + 1.85, z: bz - IZ + 0.32, r: 0.25, y: BARN.floor }, { x: bx - 0.35, z: bz - IZ + 0.3, r: 0.25, y: BARN.floor });
  // vùng sàn: trong nhà -> mặt sàn; ngưỡng cửa -> bậc đá nền
  const zone = {
    floor(x, z) {
      const lx = x - bx,
        lz = z - bz;
      if (Math.abs(lz) > HW || lx > HL || lx < -HL - 0.17) return null;
      if (lx > -HL + 0.04) return BARN.floor;
      return Math.abs(lz) < BARN.doorW / 2 ? BARN.floor - 0.06 : null;
    },
    ceil: () => 1e9,
  };

  /** Model CC0 trong kho (gọi khi đã nạp) */
  function addModels(M) {
    const tops = {};
    const _b = new THREE.Box3();
    for (const L of LAYOUT) {
      const mdl = M[L.id];
      if (!mdl) continue;
      // dựng đứng (trục dài nhất thành trục đứng) hoặc đặt nằm (trục dài nhất nằm ngang)
      const inner = new THREE.Group();
      for (const p of mdl.parts) {
        // vật liệu riêng cho kho (model dùng chung với nơi khác) + ánh sáng trong kho
        const mat = barnFill(p.mat.clone());
        if (mat.envMapIntensity != null) mat.envMapIntensity = 0.45;
        const m = new THREE.Mesh(p.geo, mat);
        m.castShadow = m.receiveShadow = true;
        inner.add(m);
      }
      const sz = mdl.size,
        long = sz.x >= sz.y && sz.x >= sz.z ? 'x' : sz.z >= sz.y ? 'z' : 'y';
      if (L.wall && long != 'y') inner.rotation[long == 'x' ? 'z' : 'x'] = Math.PI / 2;
      if (L.flat && long == 'y') inner.rotation.z = Math.PI / 2;
      const wrap = new THREE.Group();
      wrap.add(inner);
      wrap.updateMatrixWorld(true);
      _b.setFromObject(wrap);
      const dims = _b.getSize(new THREE.Vector3());
      // tỉ lệ theo kích thước thật mong muốn
      let k = 1;
      if (L.fit) {
        if (L.fit.h) k = L.fit.h / dims.y;
        else if (L.fit.w) k = L.fit.w / Math.max(dims.x, dims.z);
        else if (L.fit.l) k = L.fit.l / Math.max(dims.x, dims.z);
        // model Poly Haven đã đúng tỉ lệ thật: chỉ chỉnh khi lệch nhiều
        if (k > 0.8 && k < 1.25) k = 1;
      }
      inner.position.set(-(_b.min.x + _b.max.x) / 2, -_b.min.y, -(_b.min.z + _b.max.z) / 2);
      wrap.scale.setScalar(k);
      const H = dims.y * k;
      const obj = new THREE.Group();
      obj.add(wrap);
      wrap.rotation.y = L.ry || 0;
      let y = 0;
      if (L.on && tops[L.on] != null) y = tops[L.on];
      if (L.stack) y = tops[L.id + '_top'] || 0;
      if (L.wall) {
        // dựa vào vách: chân cách vách H*sin(nghiêng), đỉnh chạm vách
        const s = L.wall,
          a = L.lean,
          depth = Math.min(dims.x, dims.z) * k;
        obj.position.set(L.x, y, s * (IZ + 0.12 - H * Math.sin(a) - depth * 0.5 * Math.cos(a)));
        obj.rotation.x = s > 0 ? a : -a;
      } else obj.position.set(L.x, y, L.z);
      group.add(obj);
      if (!L.on && !L.stack) {
        tops[L.id] = H;
        tops[L.id + '_top'] = H;
      }
    }
    // bóng đèn: thủy tinh + dây tóc phát sáng ấm (đèn thật tính trong barnFill)
    const bm = M.lightbulb_01;
    if (bm) {
      const g = new THREE.Group();
      for (const p of bm.parts) {
        const { geo, mat } = /glass/.test(p.name) ? bulbGlass(p) : { geo: p.geo, mat: p.mat.clone() };
        if (mat.emissive) {
          mat.emissive.setRGB(1, 0.62, 0.3);
          mat.emissiveIntensity = 0.9;
        }
        g.add(new THREE.Mesh(geo, mat));
      }
      const k = 0.11 / Math.max(bm.size.y, 1e-3);
      g.scale.setScalar(k);
      g.rotation.x = Math.PI; // đui ở trên
      g.position.set(BULB.x, BULB.y + 0.06, BULB.z);
      group.add(g);
    }
  }

  return {
    group,
    colliders: { segs, circles },
    zone,
    addModels,
    /** day: 0..1 (ánh trời hắt vào), đèn sáng rõ hơn khi tối */
    setDay(day) {
      FILL.uDay.value = day;
      FILL.uBulb.value = 0.55 + 1.4 * (1 - day);
    },
  };
}
