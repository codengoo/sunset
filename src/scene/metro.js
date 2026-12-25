/* Tàu điện ngầm M1 Hòn Tây – Bản Mây – Bến Mây – Hoàng Hôn (dữ liệu: metrosite.js, tuyến: routes-plan.js METRO).
 *  - Hầm ray đúc bê tông Ø 6.5 m (Concrete Wall 008 — vết lỗ ty, mạch ván khuôn), bản đáy bê tông (Rough Concrete),
 *    ray + đế ray, ray dẫn điện thứ ba có nắp, máng cáp 3 sợi + giá đỡ, đèn hầm mỗi 24 m.
 *  - 4 ga ngầm: sảnh ray (sân ga 60 m đá granite Granite Tile, dải gạch chống trượt Dashed Anti Skid Tiles, tường gạch
 *    men Long White Tiles, trần tấm kim loại Metal Plate 02), cửa chắn sân ga kính, ghế, bảng tên ga, bản đồ tuyến,
 *    bảng giờ tàu điện tử; thang bộ 2 đợt lên sảnh trên (lan can kính); sảnh trên có cổng soát vé, máy bán vé, cột;
 *    hành lang tới giếng thang máy; kiốt kính trên mặt đất (bệ granite, khung thép, mái, biển M).
 *  - Đoàn tàu 3 toa chạy tự động con thoi theo lịch (metrosite.js TIMETABLE): thân nhôm (Metal 032), sọc + cửa sơn cam
 *    (Painted Metal 004), sàn cao su (Rubber Tiles), ghế (Plastic 010), cột vịn (Metal 016), giá chuyển hướng.
 *    Người chơi bước qua cửa đang mở lên tàu, đứng / đi lại trong toa khi tàu chạy, xuống ở ga.
 *  - Va chạm + sàn đi bộ: một vùng (zone) floor/block cho cả hệ thống; cửa tàu / cửa chắn / cửa thang máy chặn bằng block().
 *  - Ánh sáng ngầm: tắt nắng + trời trong shader, cộng 16 đèn gần máy quay nhất (huỳnh quang trắng), bù độ phơi sáng
 *    để dưới đất sáng như nhau ngày / đêm. Không thêm THREE.Light.
 *  - Hiệu năng: khi ở trên mặt đất chỉ vẽ kiốt + cabin thang máy (0 lượt vẽ ngầm); dưới đất chỉ vẽ ga / khúc hầm trong 320 m.
 *    registerPortal cho mỗi cửa kiốt; vùng 'metro' (PLAN_REGIONS) chạy mô phỏng; mặt biển ẩn khi ở dưới đất. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { matte, pbrMat } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { registerPortal, registerRegion } from './regions.js';
import { PLAN_REGIONS } from './routes-plan.js';
import {
  BED_Y,
  CAR,
  CELL,
  CONC,
  CONC_H,
  CONC_Y,
  GATES,
  HALL_H,
  HOLE,
  KIOSK,
  LAT_BACK,
  LAT_EDGE,
  LAT_PSD,
  LAT_WALL,
  LOBBY,
  M1,
  MST,
  PAID,
  PLAT_Y,
  RAIL_Y,
  SHAFT,
  STAIR,
  TUBE_R,
  TUBE_YC,
  cellAt,
  etaAt,
  fL,
  fW,
  groundY,
  kioskL,
  kioskW,
  m1At,
  m1Lat,
  trainAt,
} from './metrosite.js';

const NL = 16;
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ======================= ánh sáng ngầm (chèn shader) ======================= */
export const MU = {
  uL: { value: Array.from({ length: NL }, () => new THREE.Vector3(0, -999, 0)) },
  uLk: { value: new Array(NL).fill(0) },
  uLc: { value: new THREE.Color(1, 0.97, 0.92) },
  uGain: { value: 1 },
  uCab: { value: 1 },
};
/** mode 'ug': luôn dưới đất; 'cab': theo uCab (cabin thang máy đi từ mặt đất xuống) */
function ugLight(mat, { mode = 'ug', spec = 1, amb = 1, wet = 0 } = {}) {
  // (spec, amb, cab) riêng từng vật liệu là uniform, không nối vào GLSL -> mọi vật liệu ngầm dùng chung 1 chương trình / loại vật liệu gốc
  const uM1 = { value: new THREE.Vector3(spec, amb, mode == 'cab' ? 1 : 0) },
    ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.fog = false;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.uniforms.uL = MU.uL;
    sh.uniforms.uLk = MU.uLk;
    sh.uniforms.uLc = MU.uLc;
    sh.uniforms.uGain = MU.uGain;
    sh.uniforms.uCab = MU.uCab;
    sh.uniforms.uM1 = uM1;
    sh.vertexShader =
      'varying vec3 vMW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 hw=vec4(transformed,1.);
#ifdef USE_INSTANCING
hw=instanceMatrix*hw;
#endif
vMW=(modelMatrix*hw).xyz;}`,
      );
    sh.fragmentShader =
      `varying vec3 vMW;uniform vec3 uL[${NL}];uniform float uLk[${NL}];uniform vec3 uLc;uniform float uGain;uniform float uCab;uniform vec3 uM1;\n` +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{float ins=mix(1.,uCab,uM1.z);
reflectedLight.indirectDiffuse*=1.-.97*ins;reflectedLight.indirectSpecular*=1.-.9*ins;reflectedLight.directDiffuse*=1.-.98*ins;reflectedLight.directSpecular*=1.-.98*ins;
vec3 acc=vec3(0.),sp=vec3(0.);vec3 V=normalize(vViewPosition);float gl=1.-roughnessFactor;float pw=mix(8.,160.,gl*gl);
for(int i=0;i<${NL};i++){vec3 d=uL[i]-vMW;float l2=dot(d,d);if(l2>1600.)continue;vec3 ld=normalize((viewMatrix*vec4(d,0.)).xyz);float at=uLk[i]/(1.+l2*.09)*(1.-smoothstep(900.,1600.,l2));
float nd=max(dot(ld,normal),0.);acc+=(nd*.8+.2)*at;sp+=pow(max(dot(normal,normalize(ld+V)),0.),pw)*nd*at;}
vec3 fill=uLc*.05*uM1.y;
reflectedLight.indirectDiffuse+=diffuseColor.rgb*fill*uGain*ins;
reflectedLight.directDiffuse+=diffuseColor.rgb*uLc*acc*uGain*1.5*ins;reflectedLight.directSpecular+=uLc*sp*(.04+gl*gl)*uGain*2.2*uM1.x*ins;}`,
      );
    void wet;
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'm1';
  mat.needsUpdate = true;
  return mat;
}

/* ======================= tiện ích hình học ======================= */
/** Quét mặt cắt prof [[lat, y]...] dọc tuyến M1 từ s0 tới s1; uv theo mét / tile */
function sweep(s0, s1, prof, { step = 1, tile = 2, lat = 0 } = {}) {
  const n = Math.max(1, Math.ceil((s1 - s0) / step)),
    per = [0];
  for (let i = 1; i < prof.length; i++) per.push(per[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const pos = [],
    uv = [],
    idx = [],
    p = {},
    m = prof.length;
  for (let k = 0; k <= n; k++) {
    const s = s0 + ((s1 - s0) * k) / n;
    m1At(s, p);
    for (let i = 0; i < m; i++) {
      const l = prof[i][0] + lat;
      pos.push(p.x + p.nx * l, prof[i][1], p.z + p.nz * l);
      uv.push(s / tile, per[i] / tile);
    }
    if (k)
      for (let i = 0; i < m - 1; i++) {
        const a = (k - 1) * m + i,
          b = a + m;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** Hộp trong khung cục bộ (u dọc, v ngang, y) -> thế giới qua hàm W(u,v) -> {x,z}; hướng = atan2 */
function boxAt(x, y, z, yaw, w, h, d, tile = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  uvBox(g, tile, w, h, d);
  g.rotateY(yaw);
  g.translate(x, y, z);
  return g;
}
/** uv hộp theo mét */
function uvBox(g, tile, w, h, d) {
  const uv = g.attributes.uv,
    n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i));
    const su = ax > 0.5 ? d : w,
      sv = ay > 0.5 ? d : h;
    uv.setXY(i, (uv.getX(i) * su) / tile, (uv.getY(i) * sv) / tile);
  }
}
/** tứ giác đứng từ (x0,z0) tới (x1,z1), y từ ya tới yb; uv theo mét */
function wallQuad(arr, x0, z0, x1, z1, ya, yb, tile = 1, u0 = 0) {
  const L = Math.hypot(x1 - x0, z1 - z0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, ya, z0, x1, ya, z1, x1, yb, z1, x0, yb, z0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0 / tile, ya / tile, (u0 + L) / tile, ya / tile, (u0 + L) / tile, yb / tile, u0 / tile, yb / tile], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  arr.push(g);
}
/** tứ giác ngang (4 góc theo thứ tự), y cố định */
function flatQuad(arr, P, y, tile = 1) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((p) => [p.x, y, p.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((p) => [p.x / tile, p.z / tile]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  arr.push(g);
}
const merge = (arr) => (arr.length ? mergeGeometries(arr.map((g) => (g.index ? g.toNonIndexed() : g)).map(stripAttrs)) : null);
function stripAttrs(g) {
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

/* ======================= biển chữ (canvas) ======================= */
const NAVY = '#13314f',
  ORANGE = '#f07a1a';
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.userData.ctx = x;
  t.userData.draw = draw;
  return t;
}
function mLogo(x, cx, cy, r) {
  x.fillStyle = ORANGE;
  x.beginPath();
  x.arc(cx, cy, r, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#fff';
  x.font = `bold ${r * 1.25}px "Segoe UI", Arial, sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('M', cx, cy + r * 0.06);
}
function nameSign(st) {
  return canvasTex(1024, 256, (x, w, h) => {
    x.fillStyle = NAVY;
    x.fillRect(0, 0, w, h);
    x.fillStyle = ORANGE;
    x.fillRect(0, h - 22, w, 22);
    mLogo(x, 120, 112, 78);
    x.fillStyle = '#fff';
    x.textAlign = 'left';
    x.textBaseline = 'alphabetic';
    x.font = 'bold 104px "Segoe UI", Arial, sans-serif';
    x.fillText(st.short, 232, 138);
    x.font = '40px "Segoe UI", Arial, sans-serif';
    x.fillStyle = '#c9d6e6';
    x.fillText('Ga ngầm · ' + st.en + ' Station · M1', 236, 200);
  });
}
function lineMap(cur) {
  return canvasTex(1024, 256, (x, w, h) => {
    x.fillStyle = '#f4f2ec';
    x.fillRect(0, 0, w, h);
    x.fillStyle = NAVY;
    x.fillRect(0, 0, w, 54);
    mLogo(x, 34, 27, 20);
    x.fillStyle = '#fff';
    x.font = 'bold 30px "Segoe UI", Arial, sans-serif';
    x.textAlign = 'left';
    x.textBaseline = 'middle';
    x.fillText('Tuyến M1  Hòn Tây – Hoàng Hôn', 66, 28);
    const X = (i) => 110 + i * 268,
      y = 150;
    x.strokeStyle = ORANGE;
    x.lineWidth = 16;
    x.beginPath();
    x.moveTo(X(0), y);
    x.lineTo(X(3), y);
    x.stroke();
    MST.forEach((s, i) => {
      x.fillStyle = i == cur ? ORANGE : '#fff';
      x.strokeStyle = i == cur ? '#7a3500' : NAVY;
      x.lineWidth = 6;
      x.beginPath();
      x.arc(X(i), y, i == cur ? 22 : 16, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      x.fillStyle = NAVY;
      x.font = `${i == cur ? 'bold ' : ''}34px "Segoe UI", Arial, sans-serif`;
      x.textAlign = 'center';
      x.fillText(s.short, X(i), y + 58);
      x.font = '22px "Segoe UI", Arial, sans-serif';
      x.fillStyle = '#5a6675';
      x.fillText(s.en, X(i), y - 46);
    });
    if (cur >= 0) {
      x.fillStyle = '#7a3500';
      x.font = 'italic 22px "Segoe UI", Arial, sans-serif';
      x.textAlign = 'center';
      x.fillText('Bạn đang ở đây', X(cur), y + 92);
    }
  });
}
function textSign(lines, { w = 512, h = 128, bg = NAVY, fg = '#fff', arrow = '' } = {}) {
  return canvasTex(w, h, (x) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, w, h);
    x.fillStyle = fg;
    x.textBaseline = 'middle';
    x.textAlign = 'left';
    let off = 24;
    if (arrow) {
      x.font = `bold ${h * 0.7}px "Segoe UI", Arial, sans-serif`;
      x.fillStyle = ORANGE;
      x.fillText(arrow, 18, h / 2);
      off = 18 + h * 0.75;
      x.fillStyle = fg;
    }
    lines.forEach((t, i) => {
      x.font = `${i ? '' : 'bold '}${i ? h * 0.22 : h * 0.36}px "Segoe UI", Arial, sans-serif`;
      x.fillText(t, off, h * (lines.length == 1 ? 0.5 : i ? 0.75 : 0.36));
    });
  });
}
function signMat(tex, k = 1.1) {
  // biển hộp đèn: tự sáng, không nhận nắng (ở dưới đất)
  return new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(k, k, k), fog: false });
}

/* ======================= dựng ======================= */
export function addMetro(scene, { walker, cam, water, renderer, level = 'mid' } = {}) {
  const texSize = level == 'low' ? 512 : 1024,
    K = rngKit(mulberry32(1607)),
    root = new THREE.Group();
  root.name = 'metro';
  root.userData.noRegion = true; // tự quản hiện / ẩn (0 lượt vẽ khi ở trên mặt đất)
  scene.add(root);

  /* ---- vật liệu: mỗi bộ phận một texture CC0 riêng, nhám ---- */
  const D = THREE.DoubleSide;
  const P = (id, o = {}, m = {}) => matte(pbrMat(id, texSize, 1, { side: D, ...m }), { sat: 0.75, k: 1, rough: 0.6, env: 0.2, ...o });
  const tubeM = ugLight(P('concrete_wall_008', { sat: 0.5, k: 0.92, rough: 0.85 }), { spec: 0.4 });
  const bedM = ugLight(P('rough_concrete', { sat: 0.35, k: 0.62, rough: 0.9 }), { spec: 0.3 });
  const floorM = ugLight(P('granite_tile', { sat: 0.7, k: 1.05, rough: 0.45 }), { spec: 1.3 });
  const tactM = ugLight(P('dashed_anti_skid_tiles', { sat: 1, k: 1, rough: 0.6, tint: [1, 0.85, 0.3] }, { color: 0xffd24a }), { spec: 0.6 });
  const tileM = ugLight(P('long_white_tiles', { sat: 0.6, k: 1.08, rough: 0.35 }), { spec: 1.4 });
  const ceilM = ugLight(P('metal_plate_02', { sat: 0.2, k: 1.35, rough: 0.55 }, { color: 0xdfe3e6 }), { spec: 0.5 });
  const wallCM = ugLight(P('concrete_layers_02', { sat: 0.4, k: 0.85, rough: 0.85 }), { spec: 0.3 });
  const steelM = ugLight(P('metal032', { sat: 0.4, k: 1, rough: 0.38 }, { color: 0xb9bec4 }), { spec: 1.2 });
  const darkSteelM = ugLight(P('metal016', { sat: 0.3, k: 0.55, rough: 0.45 }, { color: 0x6b7075 }), { spec: 1 });
  const railM = ugLight(P('metal027', { sat: 0.3, k: 0.7, rough: 0.35 }, { color: 0x9a9590 }), { spec: 1.4 });
  const rustM = ugLight(P('rusty_metal_02', { sat: 0.4, k: 0.6, rough: 0.7 }), { spec: 0.5 });
  const cableM = ugLight(P('rubber004', { sat: 0.2, k: 0.45, rough: 0.6 }, { color: 0x2a2a2a }), { spec: 0.6 });
  const benchM = ugLight(P('plastic010', { sat: 0.6, k: 1, rough: 0.4, tint: [0.4, 0.6, 1] }, { color: 0x2f6fb3 }), { spec: 0.8 });
  const panelM = ugLight(P('painted_metal004', { sat: 0.1, k: 0.9, rough: 0.5, tint: [0.25, 0.32, 0.4] }, { color: 0x6c7a88 }), { spec: 0.6 });
  const glassM = ugLight(new THREE.MeshStandardMaterial({ color: 0xbfd6dc, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false, side: D, forceSinglePass: true, envMapIntensity: 0.3 }), { spec: 2.2 });
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.94).multiplyScalar(2.2), fog: false });
  const lampWarmM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.8, 0.55).multiplyScalar(2.0), fog: false });
  const blackM = ugLight(new THREE.MeshStandardMaterial({ color: 0x0d0f12, roughness: 0.4, side: D }), { spec: 0.6 });
  const mats = [tubeM, bedM, floorM, tactM, tileM, ceilM, wallCM, steelM, darkSteelM, railM, rustM, cableM, benchM, panelM, glassM, lampM, lampWarmM, blackM];

  const add = (grp, geo, mat, cast = false) => {
    if (!geo) return null;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = false;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    grp.add(m);
    return m;
  };
  const lamps = []; // { x, y, z, k }
  const segs = [],
    circles = [];

  /* ================= hầm ray (giữa các ga) ================= */
  const tubeProf = [];
  {
    const a0 = Math.asin((BED_Y - TUBE_YC) / TUBE_R),
      N = 22;
    for (let i = 0; i <= N; i++) {
      const a = a0 + ((Math.PI - 2 * a0) * i) / N;
      // từ phải (lat âm) qua đỉnh sang trái: a=a0 ở lat = −R cos
      tubeProf.push([-Math.cos(a) * TUBE_R, TUBE_YC + Math.sin(a) * TUBE_R]);
    }
  }
  const bedHalf = Math.cos(Math.asin((BED_Y - TUBE_YC) / TUBE_R)) * TUBE_R;
  const tubeG = new THREE.Group();
  root.add(tubeG);
  const chunks = [];
  const spans = [];
  for (let i = 0; i < MST.length - 1; i++) spans.push([MST[i].sB, MST[i + 1].sA]);
  const sleeperS = [],
    tunLampS = [];
  for (const [a, b] of spans) {
    const n = Math.max(1, Math.round((b - a) / 110));
    for (let k = 0; k < n; k++) {
      const s0 = a + ((b - a) * k) / n,
        s1 = a + ((b - a) * (k + 1)) / n,
        g = new THREE.Group();
      add(g, sweep(s0, s1, tubeProf, { step: 2, tile: 2.4 }), tubeM);
      add(g, sweep(s0, s1, [[-bedHalf, BED_Y], [bedHalf, BED_Y]], { step: 4, tile: 2 }), bedM);
      // máng thoát nước giữa + gờ đi bộ thoát hiểm (phía trái)
      add(g, sweep(s0, s1, [[1.75, BED_Y], [1.75, BED_Y + 0.55], [2.55, BED_Y + 0.55]], { step: 4, tile: 1.5 }), bedM);
      // máng cáp: 3 cáp dọc vách phải
      const cab = [];
      for (const [l, y, r] of [
        [-2.86, -25.0, 0.045],
        [-2.83, -25.25, 0.04],
        [-2.8, -25.5, 0.05],
      ]) {
        const pr = [];
        for (let q = 0; q <= 6; q++) pr.push([l + Math.cos((q / 6) * Math.PI * 2) * r, y + Math.sin((q / 6) * Math.PI * 2) * r]);
        cab.push(sweep(s0, s1, pr, { step: 3, tile: 0.5 }));
      }
      add(g, merge(cab), cableM);
      // ống cứu hoả + tay vịn gờ đi bộ
      add(
        g,
        merge([
          sweep(
            s0,
            s1,
            Array.from({ length: 7 }, (_, q) => [2.7 + Math.cos((q / 6) * Math.PI * 2) * 0.06, -26.2 + Math.sin((q / 6) * Math.PI * 2) * 0.06]),
            { step: 3, tile: 0.5 },
          ),
        ]),
        rustM,
      );
      tubeG.add(g);
      chunks.push({ g, s0, s1 });
      for (let s = s0 + 1.5; s < s1; s += 3) sleeperS.push(s);
      for (let s = Math.ceil(s0 / 24) * 24; s < s1 - 1; s += 24) tunLampS.push(s);
    }
  }
  /* ray + đế ray + ray thứ ba toàn tuyến (chia theo khúc của hầm / ga) */
  const railProf = (l) => [
    [l - 0.075, RAIL_Y - 0.17],
    [l - 0.075, RAIL_Y - 0.15],
    [l - 0.018, RAIL_Y - 0.13],
    [l - 0.018, RAIL_Y - 0.045],
    [l - 0.036, RAIL_Y - 0.04],
    [l - 0.036, RAIL_Y],
    [l + 0.036, RAIL_Y],
    [l + 0.036, RAIL_Y - 0.04],
    [l + 0.018, RAIL_Y - 0.045],
    [l + 0.018, RAIL_Y - 0.13],
    [l + 0.075, RAIL_Y - 0.15],
    [l + 0.075, RAIL_Y - 0.17],
  ];
  const trackRange = (s0, s1, grp) => {
    const g = 0.7175 + 0.036;
    add(grp, merge([sweep(s0, s1, railProf(-g), { step: 2, tile: 1 }), sweep(s0, s1, railProf(g), { step: 2, tile: 1 })]), railM);
    // ray thứ ba (phía phải) + nắp cách điện
    add(
      grp,
      merge([
        sweep(s0, s1, [[-1.42, BED_Y + 0.02], [-1.42, RAIL_Y + 0.02], [-1.34, RAIL_Y + 0.02], [-1.34, BED_Y + 0.02]], { step: 3, tile: 1 }),
      ]),
      darkSteelM,
    );
    add(grp, sweep(s0, s1, [[-1.48, RAIL_Y + 0.1], [-1.48, RAIL_Y + 0.14], [-1.28, RAIL_Y + 0.14]], { step: 3, tile: 0.6 }), benchM);
  };
  for (const c of chunks) trackRange(c.s0, c.s1, c.g);

  /* đế ray (khối bê tông đôi) + giá cáp + đèn hầm: instanced */
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _v = new THREE.Vector3(),
    _s = new THREE.Vector3(1, 1, 1),
    _e = new THREE.Euler(),
    pp = {};
  const allSleeperS = [...sleeperS];
  for (const st of MST) for (let s = st.sA + 0.75; s < st.sB - 0.5; s += 0.75) allSleeperS.push(s);
  {
    const blk = new THREE.BoxGeometry(0.28, 0.16, 0.62);
    uvBox(blk, 0.5, 0.28, 0.16, 0.62);
    const im = new THREE.InstancedMesh(blk, bedM, allSleeperS.length * 2);
    let n = 0;
    for (const s of allSleeperS) {
      m1At(s, pp);
      _q.setFromEuler(_e.set(0, Math.atan2(-pp.tz, pp.tx), 0));
      for (const l of [-0.7175, 0.7175]) {
        _v.set(pp.x + pp.nx * l, BED_Y + 0.08 - 0.06, pp.z + pp.nz * l);
        im.setMatrixAt(n++, _m.compose(_v, _q, _s));
      }
    }
    im.instanceMatrix.needsUpdate = true;
    im.frustumCulled = false; // trải dài cả tuyến — chỉ vẽ khi ở dưới đất
    root.add(im);
    var sleeperIM = im;
  }
  {
    // giá máng cáp mỗi 3 m, đèn hầm mỗi 24 m (hộp đèn + chụp)
    const brS = [];
    for (const c of chunks) for (let s = c.s0 + 1; s < c.s1; s += 3) brS.push(s);
    const br = new THREE.BoxGeometry(0.05, 0.75, 0.32).translate(0, 0, 0.16);
    uvBox(br, 0.4, 0.05, 0.75, 0.32);
    const imB = new THREE.InstancedMesh(br, rustM, brS.length);
    brS.forEach((s, i) => {
      m1At(s, pp);
      _q.setFromEuler(_e.set(0, Math.atan2(-pp.tz, pp.tx) + Math.PI / 2, 0));
      // giá gắn vào vách phải (lat âm), chìa vào trong
      _v.set(pp.x - pp.nx * 3.05, -25.25, pp.z - pp.nz * 3.05);
      imB.setMatrixAt(i, _m.compose(_v, _q, _s));
    });
    imB.frustumCulled = false;
    root.add(imB);
    const lb = new THREE.BoxGeometry(0.9, 0.16, 0.2),
      lg = new THREE.BoxGeometry(0.8, 0.04, 0.12).translate(0, -0.09, 0);
    const imL = new THREE.InstancedMesh(lb, darkSteelM, tunLampS.length),
      imG = new THREE.InstancedMesh(lg, lampM, tunLampS.length);
    tunLampS.forEach((s, i) => {
      m1At(s, pp);
      _q.setFromEuler(_e.set(0, Math.atan2(-pp.tz, pp.tx), 0.55));
      // vách trái phía trên gờ đi bộ
      _v.set(pp.x + pp.nx * 2.62, -24.6, pp.z + pp.nz * 2.62);
      imL.setMatrixAt(i, _m.compose(_v, _q, _s));
      imG.setMatrixAt(i, _m);
      lamps.push({ x: _v.x - pp.nx * 0.4, y: -24.8, z: _v.z - pp.nz * 0.4, k: 0.55, tun: true });
    });
    imL.frustumCulled = imG.frustumCulled = false;
    root.add(imL, imG);
    var tunInst = [imB, imL, imG];
  }

  /* ================= ga ================= */
  const stG = [];
  const psdLeaves = [];
  const pids = [];
  for (const st of MST) {
    const g = new THREE.Group(),
      F = st.F,
      sc = st.sc,
      Wf = (u, v) => fW(F, u, v),
      parts = new Map(); // mat -> [geo]
    g.name = 'metro_' + st.id;
    const put = (mat, geo) => (parts.get(mat) || parts.set(mat, []).get(mat)).push(geo);
    const yH = PLAT_Y + HALL_H;
    trackRange(st.sA, st.sB, g);
    /* ---- sảnh ray: bản đáy, mặt trước sân ga, sân ga, dải chống trượt, tường, trần (khoét lỗ thang) ---- */
    put(bedM, sweep(st.sA, st.sB, [[LAT_WALL, BED_Y], [LAT_EDGE, BED_Y]], { step: 2, tile: 2 }));
    put(wallCM, sweep(st.sA, st.sB, [[LAT_EDGE, BED_Y], [LAT_EDGE, PLAT_Y - 0.04], [LAT_EDGE + 0.06, PLAT_Y]], { step: 2, tile: 1.2 }));
    put(tactM, sweep(st.sA, st.sB, [[LAT_EDGE + 0.06, PLAT_Y + 0.004], [LAT_EDGE + 0.62, PLAT_Y + 0.004]], { step: 2, tile: 1.2 }));
    put(floorM, sweep(st.sA, st.sB, [[LAT_EDGE + 0.62, PLAT_Y], [LAT_BACK, PLAT_Y]], { step: 2, tile: 1.6 }));
    put(tileM, sweep(st.sA, st.sB, [[LAT_BACK, PLAT_Y], [LAT_BACK, yH]], { step: 2, tile: 1.3 }));
    put(wallCM, sweep(st.sA, st.sB, [[LAT_WALL, BED_Y], [LAT_WALL, BED_Y + 1.2]], { step: 2, tile: 1.4 }));
    put(tileM, sweep(st.sA, st.sB, [[LAT_WALL, BED_Y + 1.2], [LAT_WALL, yH]], { step: 2, tile: 1.3 }));
    const hs0 = sc + HOLE.u0,
      hs1 = sc + HOLE.u1;
    put(ceilM, sweep(st.sA, st.sB, [[LAT_WALL, yH], [HOLE.v0, yH]], { step: 2, tile: 1.2 }));
    put(ceilM, sweep(st.sA, st.sB, [[HOLE.v1, yH], [LAT_BACK, yH]], { step: 2, tile: 1.2 }));
    put(ceilM, sweep(st.sA, hs0, [[HOLE.v0, yH], [HOLE.v1, yH]], { step: 1, tile: 1.2 }));
    put(ceilM, sweep(hs1, st.sB, [[HOLE.v0, yH], [HOLE.v1, yH]], { step: 1, tile: 1.2 }));
    // phào trần (gờ tối giữa tường và trần)
    put(darkSteelM, sweep(st.sA, st.sB, [[LAT_BACK, yH - 0.25], [LAT_BACK - 0.08, yH - 0.25], [LAT_BACK - 0.08, yH]], { step: 2, tile: 1 }));
    // chân tường
    put(darkSteelM, sweep(st.pA, st.pB, [[LAT_BACK - 0.015, PLAT_Y], [LAT_BACK - 0.015, PLAT_Y + 0.12]], { step: 2, tile: 1 }));
    /* đầu sảnh: tường có lỗ hầm (ga giữa) hoặc kín (ga đầu tuyến) */
    for (const [s, sg] of [
      [st.sA, 1],
      [st.sB, -1],
    ]) {
      const p = m1At(s),
        shp = new THREE.Shape();
      shp.moveTo(LAT_WALL - 0.4, BED_Y - 2);
      shp.lineTo(LAT_BACK + 0.2, BED_Y - 2);
      shp.lineTo(LAT_BACK + 0.2, yH + 0.2);
      shp.lineTo(LAT_WALL - 0.4, yH + 0.2);
      shp.closePath();
      const through = (sg > 0 && !st.first) || (sg < 0 && !st.last);
      if (through) {
        const h = new THREE.Path();
        h.moveTo(tubeProf[0][0], BED_Y);
        for (const q of tubeProf) h.lineTo(q[0], q[1]);
        h.closePath();
        shp.holes.push(h);
      }
      const eg = new THREE.ShapeGeometry(shp, 12),
        pos = eg.attributes.position,
        uv = eg.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const l = pos.getX(i),
          y = pos.getY(i);
        pos.setXYZ(i, p.x + p.nx * l, y, p.z + p.nz * l);
        uv.setXY(i, l / 1.3, y / 1.3);
      }
      eg.computeVertexNormals();
      put(through ? wallCM : tileM, eg);
      if (!through) {
        // mũ chắn cuối ray (khung thép + đệm cao su)
        const q = m1At(s + sg * 2.2),
          yaw = Math.atan2(-q.tz, q.tx);
        put(rustM, boxAt(q.x, RAIL_Y + 0.35, q.z, yaw, 0.5, 0.9, 1.9, 0.6));
        put(benchM, boxAt(q.x - q.tx * sg * 0.32, RAIL_Y + 0.55, q.z - q.tz * sg * 0.32, yaw, 0.16, 0.35, 1.2, 0.4));
      }
    }
    /* ---- hàng đèn trần sân ga + đèn ngang ray ---- */
    for (let s = st.sA + 1.5; s < st.sB - 1; s += 3) {
      for (const l of [3.1, 6.1]) {
        if (s > hs0 - 0.6 && s < hs1 + 0.6 && l > HOLE.v0 - 0.4 && l < HOLE.v1 + 0.4) continue;
        const p = m1At(s, pp),
          yaw = Math.atan2(-p.tz, p.tx);
        put(darkSteelM, boxAt(p.x + p.nx * l, yH - 0.06, p.z + p.nz * l, yaw, 1.5, 0.1, 0.24, 0.5));
        put(lampM, boxAt(p.x + p.nx * l, yH - 0.115, p.z + p.nz * l, yaw, 1.42, 0.02, 0.17, 1));
      }
      if (Math.round((s - st.sA - 1.5) / 3) % 2 == 0) {
        const p = m1At(s, pp);
        lamps.push({ x: p.x + p.nx * 4.6, y: yH - 0.4, z: p.z + p.nz * 4.6, k: 1 });
        if (Math.round((s - st.sA - 1.5) / 3) % 4 == 0) lamps.push({ x: p.x - p.nx * 0.5, y: yH - 0.5, z: p.z - p.nz * 0.5, k: 0.7 });
      }
    }
    /* ---- cửa chắn sân ga: khung + kính cố định giữa các cửa; lá cửa trượt (instanced) ---- */
    const doorS = [];
    for (let c = 0; c < CAR.n; c++) for (const d of CAR.doors) doorS.push(sc + (c - (CAR.n - 1) / 2) * CAR.pitch + d);
    {
      const yTop = PLAT_Y + 2.35,
        segsS = [st.pA + 0.3];
      for (const ds of doorS) segsS.push(ds - 0.8, ds + 0.8);
      segsS.push(st.pB - 0.3);
      for (let i = 0; i < segsS.length; i += 2) {
        const a = segsS[i],
          b = segsS[i + 1];
        if (b - a < 0.2) continue;
        put(glassM, sweep(a, b, [[LAT_PSD, PLAT_Y + 0.1], [LAT_PSD, yTop]], { step: 1, tile: 2 }));
        // trụ khung mỗi ~1.6 m
        const n = Math.max(1, Math.round((b - a) / 1.6));
        for (let k = 0; k <= n; k++) {
          const p = m1At(a + ((b - a) * k) / n, pp);
          put(steelM, boxAt(p.x + p.nx * LAT_PSD, PLAT_Y + 1.2, p.z + p.nz * LAT_PSD, Math.atan2(-p.tz, p.tx), 0.07, 2.4, 0.09, 0.5));
        }
        put(steelM, sweep(a, b, [[LAT_PSD - 0.06, PLAT_Y], [LAT_PSD - 0.06, PLAT_Y + 0.1], [LAT_PSD + 0.06, PLAT_Y + 0.1], [LAT_PSD + 0.06, PLAT_Y]], { step: 1, tile: 0.5 }));
      }
      // dầm đầu cửa chắn (hộp thép + đèn báo + màn hình chữ chạy giả)
      put(steelM, sweep(st.pA + 0.3, st.pB - 0.3, [[LAT_PSD - 0.1, yTop], [LAT_PSD - 0.1, yTop + 0.42], [LAT_PSD + 0.18, yTop + 0.42], [LAT_PSD + 0.18, yTop]], { step: 1, tile: 0.8 }));
      for (const ds of doorS) {
        const p = m1At(ds, pp),
          yaw = Math.atan2(-p.tz, p.tx);
        put(blackM, boxAt(p.x + p.nx * (LAT_PSD + 0.185), yTop + 0.21, p.z + p.nz * (LAT_PSD + 0.185), yaw, 0.9, 0.16, 0.01, 0.5));
        put(lampWarmM, boxAt(p.x + p.nx * (LAT_PSD + 0.19), yTop + 0.21, p.z + p.nz * (LAT_PSD + 0.19), yaw, 0.7, 0.05, 0.01, 0.5));
        // khung cửa
        for (const e of [-0.8, 0.8]) {
          const q = m1At(ds + e, pp);
          put(steelM, boxAt(q.x + q.nx * LAT_PSD, PLAT_Y + 1.2, q.z + q.nz * LAT_PSD, yaw, 0.1, 2.4, 0.14, 0.5));
        }
        psdLeaves.push({ st: st.idx, s: ds });
      }
    }
    /* ---- tường bên ray: biển tên ga (nhìn từ tàu), bên sân ga: biển tên, bản đồ tuyến ---- */
    const nameT = nameSign(st),
      nameMat = signMat(nameT, 1.0),
      mapMat = signMat(lineMap(st.idx), 0.9);
    const signQ = [];
    const plate = (s, l, y, w, h, mat, facing) => {
      const p = m1At(s, pp),
        q = new THREE.PlaneGeometry(w, h);
      // mặt nhìn về phía +lat (facing=1) hoặc −lat
      const yaw = Math.atan2(p.nx * facing, p.nz * facing);
      q.rotateY(yaw);
      q.translate(p.x + p.nx * l, y, p.z + p.nz * l);
      signQ.push([q, mat]);
      put(darkSteelM, boxAt(p.x + p.nx * (l - facing * 0.03), y, p.z + p.nz * (l - facing * 0.03), Math.atan2(-p.tz, p.tx), w + 0.1, h + 0.1, 0.05, 0.5));
    };
    for (const ds of [-21, -9, 9, 21]) plate(sc + ds, LAT_WALL + 0.04, PLAT_Y + 1.45, 3.6, 0.9, nameMat, 1);
    for (const ds of [-25, 17]) plate(sc + ds, LAT_BACK - 0.04, PLAT_Y + 2.05, 3.2, 0.8, nameMat, -1);
    plate(sc - 16, LAT_BACK - 0.04, PLAT_Y + 1.65, 3.2, 0.8, mapMat, -1);
    plate(sc + 25, LAT_BACK - 0.04, PLAT_Y + 1.65, 3.2, 0.8, mapMat, -1);
    // biển treo "Lối ra ↑" trước chân thang
    const exitT = textSign(['Lối ra · Exit', 'Sảnh soát vé · Concourse'], { arrow: '↑' });
    {
      const p = m1At(sc + HOLE.u0 - 1.2, pp),
        l = (STAIR.lat0 + STAIR.lat1) / 2,
        yaw = Math.atan2(-p.tz, p.tx);
      const q = new THREE.PlaneGeometry(1.8, 0.45).rotateY(yaw - Math.PI / 2);
      q.translate(p.x + p.nx * l - p.tx * 0.035, yH - 0.75, p.z + p.nz * l - p.tz * 0.035);
      signQ.push([q, signMat(exitT, 1)]);
      put(darkSteelM, boxAt(p.x + p.nx * l, yH - 0.75, p.z + p.nz * l, yaw, 0.06, 0.5, 1.86, 0.5));
      for (const e of [-0.7, 0.7]) put(darkSteelM, boxAt(p.x + p.nx * (l + e), yH - 0.25, p.z + p.nz * (l + e), yaw, 0.03, 0.5, 0.03, 0.5));
    }
    // màn hình giờ tàu (treo trần)
    for (const ds of [-14, 15]) {
      const p = m1At(sc + ds, pp),
        l = 3.6,
        yaw = Math.atan2(-p.tz, p.tx);
      const t = canvasTex(512, 128, () => {});
      const mat = signMat(t, 1.2);
      for (const sg of [-1, 1]) {
        const q = new THREE.PlaneGeometry(1.7, 0.42).rotateY(yaw + (sg > 0 ? Math.PI / 2 : -Math.PI / 2));
        q.translate(p.x + p.nx * l + p.tx * sg * 0.065, yH - 1.4, p.z + p.nz * l + p.tz * sg * 0.065);
        signQ.push([q, mat]);
      }
      put(blackM, boxAt(p.x + p.nx * l, yH - 1.4, p.z + p.nz * l, yaw, 0.12, 0.52, 1.8, 0.5));
      for (const e of [-0.6, 0.6]) put(darkSteelM, boxAt(p.x + p.nx * (l + e), yH - 0.55, p.z + p.nz * (l + e), yaw, 0.03, 1.2, 0.03, 0.5));
      pids.push({ st: st.idx, tex: t, last: '' });
    }
    // ghế chờ sát tường sau
    for (const ds of [-24, -18, 12, 20]) {
      const p = m1At(sc + ds, pp),
        yaw = Math.atan2(-p.tz, p.tx),
        l = LAT_BACK - 0.45,
        x = p.x + p.nx * l,
        z = p.z + p.nz * l;
      put(benchM, boxAt(x, PLAT_Y + 0.45, z, yaw, 2.0, 0.06, 0.42, 0.6));
      put(benchM, boxAt(p.x + p.nx * (l + 0.2), PLAT_Y + 0.75, p.z + p.nz * (l + 0.2), yaw, 2.0, 0.5, 0.05, 0.6));
      for (const e of [-0.85, 0.85]) put(darkSteelM, boxAt(x + p.tx * e, PLAT_Y + 0.22, z + p.tz * e, yaw, 0.06, 0.44, 0.4, 0.5));
      circles.push({ x, z, r: 0.5, y: PLAT_Y }, { x: x + p.tx * 0.75, z: z + p.tz * 0.75, r: 0.45, y: PLAT_Y }, { x: x - p.tx * 0.75, z: z - p.tz * 0.75, r: 0.45, y: PLAT_Y });
    }
    // thùng rác, bình cứu hoả cạnh thang
    {
      const p = m1At(sc + HOLE.u0 - 2.6, pp),
        x = p.x + p.nx * (LAT_BACK - 0.35),
        z = p.z + p.nz * (LAT_BACK - 0.35);
      put(steelM, new THREE.CylinderGeometry(0.22, 0.22, 0.8, 14).translate(x, PLAT_Y + 0.4, z));
      put(blackM, new THREE.CylinderGeometry(0.23, 0.23, 0.04, 14).translate(x, PLAT_Y + 0.81, z));
      circles.push({ x, z, r: 0.25, y: PLAT_Y });
    }

    /* ---- thang bộ sân ga -> sảnh trên (khung ga: u dọc, v ngang) ---- */
    {
      const u0 = -STAIR.len / 2,
        stepAt = [];
      for (let i = 0; i < STAIR.n1; i++) stepAt.push([u0 + i * STAIR.run, u0 + (i + 1) * STAIR.run, PLAT_Y + (i + 1) * STAIR.rise]);
      const uL = u0 + STAIR.n1 * STAIR.run;
      stepAt.push([uL, uL + STAIR.land, PLAT_Y + STAIR.n1 * STAIR.rise]);
      const u2 = uL + STAIR.land;
      for (let i = 0; i < STAIR.n2; i++) stepAt.push([u2 + i * STAIR.run, u2 + (i + 1) * STAIR.run, PLAT_Y + (STAIR.n1 + i + 1) * STAIR.rise]);
      st.stairSteps = stepAt;
      const yaw = Math.atan2(-F.uz, F.ux),
        v0 = STAIR.lat0,
        v1 = STAIR.lat1,
        vm = (v0 + v1) / 2;
      for (const [a, b, y] of stepAt) {
        const c = Wf((a + b) / 2, vm),
          // bậc đặc: mặt + thân bậc đổ xuống sàn bên dưới (sàn hoặc bậc trước)
          h = Math.min(y - PLAT_Y + 0.02, 0.6);
        put(floorM, boxAt(c.x, y - h / 2, c.z, yaw, b - a + 0.004, h, v1 - v0, 0.8));
        // mũi bậc chống trượt
        const n = Wf(a + 0.03, vm);
        if (b - a < 1) put(tactM, boxAt(n.x, y + 0.003, n.z, yaw, 0.06, 0.012, v1 - v0 - 0.08, 0.5));
      }
      // bụng thang (mặt dưới nghiêng) + hai má thang (tường đặc tới sàn sân ga)
      const um = (a) => Wf(a, 0);
      for (const v of [v0, v1]) {
        const pts = [],
          A = Wf(u0, v);
        pts.push([u0, PLAT_Y]);
        for (const [a, b, y] of stepAt) pts.push([a, y], [b, y]);
        pts.push([STAIR.len / 2, PLAT_Y]);
        // vách má thang: đa giác dưới đường bậc tới sàn
        const shp = new THREE.Shape();
        shp.moveTo(pts[0][0] - u0, pts[0][1]);
        for (const q of pts.slice(1)) shp.lineTo(q[0] - u0, q[1]);
        shp.closePath();
        const sg = new THREE.ShapeGeometry(shp),
          ps = sg.attributes.position,
          uv = sg.attributes.uv;
        for (let i = 0; i < ps.count; i++) {
          const u = ps.getX(i) + u0,
            y = ps.getY(i),
            w = Wf(u, v);
          ps.setXYZ(i, w.x, y, w.z);
          uv.setXY(i, u / 1.3, y / 1.3);
        }
        sg.computeVertexNormals();
        put(tileM, sg);
        void A;
        void um;
        // lan can kính + tay vịn dọc thang
        const rail = [];
        for (let k = 0; k < stepAt.length; k++) {
          const [a, b, y] = stepAt[k];
          rail.push([a, y], [b, y]);
        }
        const glass = [],
          hr = [];
        for (let k = 0; k < rail.length - 1; k++) {
          const [ua, ya] = rail[k],
            [ub, yb] = rail[k + 1],
            P0 = Wf(ua, v),
            P1 = Wf(ub, v);
          if (ub - ua < 1e-3) continue;
          const g2 = new THREE.BufferGeometry();
          g2.setAttribute('position', new THREE.Float32BufferAttribute([P0.x, ya, P0.z, P1.x, yb, P1.z, P1.x, yb + 0.95, P1.z, P0.x, ya + 0.95, P0.z], 3));
          g2.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
          g2.setIndex([0, 1, 2, 0, 2, 3]);
          g2.computeVertexNormals();
          glass.push(g2);
        }
        put(glassM, merge(glass));
        // tay vịn: ống theo đường dốc (đoạn thẳng mỗi đợt)
        const runs = [
          [u0, PLAT_Y + STAIR.rise, uL, PLAT_Y + STAIR.n1 * STAIR.rise],
          [uL, PLAT_Y + STAIR.n1 * STAIR.rise, u2, PLAT_Y + STAIR.n1 * STAIR.rise],
          [u2, PLAT_Y + (STAIR.n1 + 1) * STAIR.rise, STAIR.len / 2, CONC_Y],
        ];
        for (const [ua, ya, ub, yb] of runs) {
          const A2 = Wf(ua, v),
            B2 = Wf(ub, v),
            L = Math.hypot(B2.x - A2.x, B2.z - A2.z, yb - ya),
            cyl = new THREE.CylinderGeometry(0.025, 0.025, L, 8);
          cyl.rotateZ(-Math.PI / 2);
          cyl.rotateZ(Math.atan2(yb - ya, Math.hypot(B2.x - A2.x, B2.z - A2.z)));
          cyl.rotateY(yaw);
          cyl.translate((A2.x + B2.x) / 2, (ya + yb) / 2 + 1.0, (A2.z + B2.z) / 2);
          hr.push(cyl);
        }
        put(steelM, merge(hr));
      }
      // tường lỗ thang (giữa trần sảnh ray và sàn sảnh trên) — ống bọc kín
      const yH2 = PLAT_Y + HALL_H;
      const C4 = [Wf(HOLE.u0, HOLE.v0), Wf(HOLE.u1, HOLE.v0), Wf(HOLE.u1, HOLE.v1), Wf(HOLE.u0, HOLE.v1)];
      for (let i = 0; i < 4; i++) {
        const a = C4[i],
          b = C4[(i + 1) % 4],
          arr = [];
        wallQuad(arr, a.x, a.z, b.x, b.z, yH2 - 0.02, CONC_Y + 0.02, 1.3);
        put(tileM, arr[0]);
      }
      // va chạm: má thang (cho cả người trên thang và dưới sân ga), đáy cuối thang
      const sg = (u1, v1, u2, v2, top, bot) => {
        const a = Wf(u1, v1),
          b = Wf(u2, v2);
        segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.06, top, bot });
      };
      for (const v of [v0 - 0.04, v1 + 0.04]) for (let u = u0 + 0.6; u < STAIR.len / 2 - 0.01; u += 1.5) sg(u, v, Math.min(STAIR.len / 2, u + 1.5), v, CONC_Y + 1.2, PLAT_Y - 1);
      sg(STAIR.len / 2, v0, STAIR.len / 2, v1, CONC_Y - 0.5, PLAT_Y - 1);
    }

    /* ---- sảnh trên + hành lang (lưới ô) ---- */
    const G = st.G,
      cu = (i) => G.u0 + i * CELL,
      cv = (j) => G.v0 + j * CELL,
      C = (i, j) => (i < 0 || j < 0 || i >= G.nu || j >= G.nv ? 0 : G.c[j * G.nu + i]),
      inside = (c) => c == 1 || c == 2;
    {
      const fl = [],
        ce = [];
      for (let j = 0; j < G.nv; j++) {
        let i = 0;
        while (i < G.nu) {
          const c = C(i, j);
          if (!inside(c)) {
            i++;
            continue;
          }
          let e = i;
          while (e + 1 < G.nu && inside(C(e + 1, j))) e++;
          // trần phủ cả ô sàn lẫn ô lỗ thang
          flatQuad(ce, [Wf(cu(i), cv(j)), Wf(cu(e + 1), cv(j)), Wf(cu(e + 1), cv(j + 1)), Wf(cu(i), cv(j + 1))], CONC_Y + CONC_H, 1.2);
          // sàn: chỉ ô 1
          let a = i;
          while (a <= e) {
            if (C(a, j) != 1) {
              a++;
              continue;
            }
            let b = a;
            while (b + 1 <= e && C(b + 1, j) == 1) b++;
            flatQuad(fl, [Wf(cu(a), cv(j)), Wf(cu(b + 1), cv(j)), Wf(cu(b + 1), cv(j + 1)), Wf(cu(a), cv(j + 1))], CONC_Y, 1.6);
            a = b + 1;
          }
          i = e + 1;
        }
      }
      put(floorM, merge(fl));
      put(ceilM, merge(ce));
      // tường: biên giữa ô trong (1|2) và ô ngoài (0|3); lan can: biên 1|2 trừ mép tới của thang (u = HOLE.u1)
      const runs = []; // { a:{u,v}, b:{u,v}, kind:'wall'|'rail', n:{u,v} (pháp tuyến vào trong) }
      const scan = (horiz) => {
        const NA = horiz ? G.nv + 1 : G.nu + 1,
          NB = horiz ? G.nu : G.nv;
        for (let L = 0; L < NA; L++) {
          let cur = null;
          for (let q = 0; q <= NB; q++) {
            let kind = null,
              n = 0;
            if (q < NB) {
              const A = horiz ? C(q, L - 1) : C(L - 1, q),
                B = horiz ? C(q, L) : C(L, q);
              if (inside(A) != inside(B)) ((kind = 'wall'), (n = inside(B) ? 1 : -1));
              else if ((A == 1 && B == 2) || (A == 2 && B == 1)) {
                kind = 'rail';
                n = A == 1 ? -1 : 1;
                const coord = horiz ? cv(L) : cu(L);
                if (!horiz && Math.abs(coord - HOLE.u1) < 1e-6) kind = null; // mép tới của thang: để trống
              }
            }
            if (cur && (kind != cur.kind || n != cur.n)) {
              runs.push({ ...cur, e: q });
              cur = null;
            }
            if (kind && !cur) cur = { kind, n, L, b: q, horiz };
          }
        }
      };
      scan(true);
      scan(false);
      const wl = [],
        rl = [],
        rg = [];
      // cửa thang máy dưới (lỗ trong tường giữa sảnh chờ và giếng)
      const opens = st.exits.map((k) => {
        const a = { u: k.u + k.fu * SHAFT.a1 - k.fv * -SHAFT.door, v: k.v + k.fv * SHAFT.a1 + k.fu * -SHAFT.door },
          b = { u: k.u + k.fu * SHAFT.a1 - k.fv * SHAFT.door, v: k.v + k.fv * SHAFT.a1 + k.fu * SHAFT.door };
        return { a, b, k };
      });
      for (const r of runs) {
        let A, B;
        if (r.horiz) ((A = { u: cu(r.b), v: cv(r.L) }), (B = { u: cu(r.e), v: cv(r.L) }));
        else ((A = { u: cu(r.L), v: cv(r.b) }), (B = { u: cu(r.L), v: cv(r.e) }));
        if (r.kind == 'wall') {
          // tách theo lỗ cửa
          let pieces = [[A, B, CONC_Y, CONC_Y + CONC_H]];
          for (const o of opens) {
            const np = [];
            for (const [a, b, y0, y1] of pieces) {
              const ax = r.horiz ? 'u' : 'v',
                fixed = r.horiz ? 'v' : 'u';
              if (Math.abs(o.a[fixed] - a[fixed]) > 0.05 || Math.abs(o.b[fixed] - a[fixed]) > 0.05) {
                np.push([a, b, y0, y1]);
                continue;
              }
              const lo = Math.min(o.a[ax], o.b[ax]),
                hi = Math.max(o.a[ax], o.b[ax]),
                s0 = Math.min(a[ax], b[ax]),
                s1 = Math.max(a[ax], b[ax]);
              if (hi <= s0 || lo >= s1) {
                np.push([a, b, y0, y1]);
                continue;
              }
              const mk = (x) => (r.horiz ? { u: x, v: a.v } : { u: a.u, v: x });
              if (lo > s0) np.push([mk(s0), mk(lo), y0, y1]);
              np.push([mk(Math.max(lo, s0)), mk(Math.min(hi, s1)), CONC_Y + 2.25, y1]);
              if (hi < s1) np.push([mk(hi), mk(s1), y0, y1]);
              o.used = true;
            }
            pieces = np;
          }
          for (const [a, b, y0, y1] of pieces) {
            const P0 = Wf(a.u, a.v),
              P1 = Wf(b.u, b.v);
            wallQuad(wl, P0.x, P0.z, P1.x, P1.z, y0, y1, 1.3, r.horiz ? a.u : a.v);
            if (y0 < CONC_Y + 1) segs.push({ ax: P0.x, az: P0.z, bx: P1.x, bz: P1.z, r: 0.05, top: CONC_Y + CONC_H + 0.5, bot: CONC_Y - 0.6 });
          }
          // chân tường
          const P0 = Wf(A.u, A.v),
            P1 = Wf(B.u, B.v);
          const ox = r.horiz ? 0 : r.n * 0.012,
            ov = r.horiz ? r.n * 0.012 : 0,
            Q0 = Wf(A.u + ox, A.v + ov),
            Q1 = Wf(B.u + ox, B.v + ov);
          wallQuad(rg, Q0.x, Q0.z, Q1.x, Q1.z, CONC_Y, CONC_Y + 0.12, 1);
          void P0;
          void P1;
        } else {
          const P0 = Wf(A.u, A.v),
            P1 = Wf(B.u, B.v);
          wallQuad(rl, P0.x, P0.z, P1.x, P1.z, CONC_Y + 0.05, CONC_Y + 1.05, 2);
          segs.push({ ax: P0.x, az: P0.z, bx: P1.x, bz: P1.z, r: 0.06, top: CONC_Y + 1.6, bot: CONC_Y - 0.6 });
          const L = Math.hypot(P1.x - P0.x, P1.z - P0.z),
            cyl = new THREE.CylinderGeometry(0.03, 0.03, L, 8).rotateZ(Math.PI / 2).rotateY(Math.atan2(-(P1.z - P0.z), P1.x - P0.x));
          cyl.translate((P0.x + P1.x) / 2, CONC_Y + 1.08, (P0.z + P1.z) / 2);
          put(steelM, cyl);
          const n = Math.max(1, Math.round(L / 1.2));
          for (let k = 0; k <= n; k++) {
            const x = P0.x + ((P1.x - P0.x) * k) / n,
              z = P0.z + ((P1.z - P0.z) * k) / n;
            put(steelM, boxAt(x, CONC_Y + 0.55, z, 0, 0.05, 1.08, 0.05, 0.5));
          }
        }
      }
      put(tileM, merge(wl));
      put(glassM, merge(rl));
      put(darkSteelM, merge(rg));
      st.opens = opens;
      /* đèn trần (ô 3 m) + điểm sáng mỗi 6 m */
      for (let u = Math.ceil(G.u0 / 3) * 3 + 1.5; u < G.u0 + G.nu * CELL; u += 3)
        for (let v = Math.ceil(G.v0 / 3) * 3 + 1.5; v < G.v0 + G.nv * CELL; v += 3) {
          if (cellAt(G, u, v) != 1 || cellAt(G, u - 0.7, v) != 1 || cellAt(G, u + 0.7, v) != 1) continue;
          const c = Wf(u, v),
            yaw = Math.atan2(-F.uz, F.ux);
          put(darkSteelM, boxAt(c.x, CONC_Y + CONC_H - 0.04, c.z, yaw, 1.24, 0.06, 0.34, 0.5));
          put(lampM, boxAt(c.x, CONC_Y + CONC_H - 0.075, c.z, yaw, 1.16, 0.02, 0.27, 1));
          if ((Math.round(u / 3) + Math.round(v / 3)) % 2 == 0) lamps.push({ x: c.x, y: CONC_Y + CONC_H - 0.3, z: c.z, k: 0.9 });
        }
    }
    /* cột sảnh trên (ốp đá), tránh lỗ thang / khu soát vé / giếng */
    for (const u of [-16, -9, 13, 17])
      for (const v of [-1.5, 9.5]) {
        let ok = cellAt(G, u, v) == 1;
        for (const k of st.exits) if (Math.abs(u - k.u) < 4.5 && Math.abs(v - k.v) < 4.5) ok = false;
        if (u > PAID.u0 - 1.5 && u < PAID.u1 + 2.5 && v > PAID.v0 - 1.5 && v < PAID.v1 + 1.5) ok = false;
        for (const du of [-0.6, 0.6]) for (const dv of [-0.6, 0.6]) if (cellAt(G, u + du, v + dv) != 1) ok = false;
        if (!ok) continue;
        const c = Wf(u, v);
        put(floorM, boxAt(c.x, CONC_Y + CONC_H / 2, c.z, Math.atan2(-F.uz, F.ux), 0.7, CONC_H, 0.7, 1.2));
        circles.push({ x: c.x, z: c.z, r: 0.5, y: CONC_Y });
      }
    /* khu soát vé: hàng rào kính quanh khu trả tiền + 4 tủ cổng */
    {
      const yaw = Math.atan2(-F.uz, F.ux),
        fence = (u1, v1, u2, v2) => {
          const A = Wf(u1, v1),
            B = Wf(u2, v2),
            arr = [];
          wallQuad(arr, A.x, A.z, B.x, B.z, CONC_Y + 0.05, CONC_Y + 1.1, 2);
          put(glassM, arr[0]);
          const L = Math.hypot(B.x - A.x, B.z - A.z),
            cyl = new THREE.CylinderGeometry(0.03, 0.03, L, 8).rotateZ(Math.PI / 2).rotateY(Math.atan2(-(B.z - A.z), B.x - A.x));
          cyl.translate((A.x + B.x) / 2, CONC_Y + 1.12, (A.z + B.z) / 2);
          put(steelM, cyl);
          const n = Math.max(1, Math.round(L / 1.3));
          for (let k = 0; k <= n; k++) put(steelM, boxAt(A.x + ((B.x - A.x) * k) / n, CONC_Y + 0.56, A.z + ((B.z - A.z) * k) / n, 0, 0.05, 1.12, 0.05, 0.5));
          segs.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, r: 0.06, top: CONC_Y + 1.6, bot: CONC_Y - 0.6 });
        };
      fence(PAID.u0, PAID.v0, GATES.u, PAID.v0);
      fence(PAID.u0, PAID.v1, GATES.u, PAID.v1);
      fence(PAID.u0, PAID.v0, PAID.u0, PAID.v1);
      // tủ cổng: 4 tủ dọc theo v, lối qua giữa
      const n = GATES.n,
        span = GATES.v1 - GATES.v0;
      for (let i = 0; i < n; i++) {
        const v = GATES.v0 + 0.35 + (i * (span - 0.7)) / (n - 1),
          c = Wf(GATES.u, v);
        put(steelM, boxAt(c.x, CONC_Y + 0.5, c.z, yaw, 1.5, 1.0, 0.28, 0.6));
        put(blackM, boxAt(c.x, CONC_Y + 1.005, c.z, yaw, 1.3, 0.01, 0.2, 0.5));
        const lmp = Wf(GATES.u + 0.6, v);
        put(i % 2 ? lampWarmM : lampM, boxAt(lmp.x, CONC_Y + 1.02, lmp.z, yaw, 0.12, 0.03, 0.12, 0.5));
        // cánh kính chắn (mở sẵn — trò chơi không cần vé)
        const A = Wf(GATES.u - 0.75, v),
          B = Wf(GATES.u + 0.75, v);
        segs.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, r: 0.18, top: CONC_Y + 1.6, bot: CONC_Y - 0.6 });
      }
      // máy bán vé (2) cạnh khu soát vé
      for (const dv of [-3.6, -2.4]) {
        const c = Wf(GATES.u + 3.0, dv + 0.1);
        if (cellAt(G, GATES.u + 3.0, dv) != 1) continue;
        put(panelM, boxAt(c.x, CONC_Y + 0.95, c.z, yaw, 0.85, 1.9, 0.6, 0.6));
        const s2 = Wf(GATES.u + 3.0, dv + 0.405);
        put(lampM, boxAt(s2.x, CONC_Y + 1.35, s2.z, yaw, 0.5, 0.36, 0.01, 0.5));
        circles.push({ x: c.x, z: c.z, r: 0.55, y: CONC_Y });
      }
      // bảng tên ga + bản đồ tuyến treo tường sảnh (gần cổng, mặt hướng vào sảnh)
      const nm = (u, v, w, h, mat, rotOff) => {
        const c = Wf(u, v),
          q = new THREE.PlaneGeometry(w, h).rotateY(Math.atan2(F.vx, F.vz) + rotOff);
        q.translate(c.x, CONC_Y + 2.35, c.z);
        signQ.push([q, mat]);
      };
      // treo trên khu cổng: tên ga hai mặt
      nm(GATES.u + 0.05, (PAID.v0 + PAID.v1) / 2, 3.2, 0.8, nameMat, Math.PI / 2);
      nm(GATES.u - 0.05, (PAID.v0 + PAID.v1) / 2, 3.2, 0.8, mapMat, -Math.PI / 2);
      const hc = Wf(GATES.u, (PAID.v0 + PAID.v1) / 2);
      put(darkSteelM, boxAt(hc.x, CONC_Y + 2.35, hc.z, yaw, 0.08, 0.9, 3.3, 0.5));
      for (const e of [-1.2, 1.2]) {
        const q = Wf(GATES.u, (PAID.v0 + PAID.v1) / 2 + e);
        put(darkSteelM, boxAt(q.x, CONC_Y + 3.0, q.z, 0, 0.03, 0.8, 0.03, 0.5));
      }
    }
    /* biển "Lối ra" ở đầu mỗi hành lang */
    for (let j = 0; j < st.corr.length; j++) {
      const { path } = st.corr[j],
        end = path[path.length - 1],
        prev = path[path.length - 2];
      const du = end.u - prev.u,
        dv = end.v - prev.v,
        L = Math.hypot(du, dv) || 1;
      const t = textSign([`Lối ra ${j + 1} · Exit ${j + 1}`, 'Thang máy lên mặt đất'], { arrow: '⇧' }),
        c = Wf(end.u, end.v),
        yaw = Math.atan2(F.ux * (du / L) + F.vx * (dv / L), F.uz * (du / L) + F.vz * (dv / L));
      const mat = signMat(t, 1);
      for (const sgn of [0, Math.PI]) {
        const q = new THREE.PlaneGeometry(1.8, 0.45).rotateY(yaw + sgn);
        q.translate(c.x + Math.sin(yaw + sgn) * 0.035, CONC_Y + 2.7, c.z + Math.cos(yaw + sgn) * 0.035);
        signQ.push([q, mat]);
      }
      put(darkSteelM, boxAt(c.x, CONC_Y + 2.7, c.z, yaw, 1.86, 0.5, 0.06, 0.5));
    }
    for (const [mat, arr] of parts) add(g, merge(arr), mat);
    for (const [q, mat] of signQ) add(g, q, mat);
    mats.push(nameMat, mapMat);
    root.add(g);
    stG.push({ g, st });
  }

  /* lá cửa chắn sân ga (instanced, 2 lá mỗi cửa) */
  const psdGeo = (() => {
    const gl = new THREE.BoxGeometry(0.76, 2.22, 0.02).translate(0, 1.21, 0),
      fr = [new THREE.BoxGeometry(0.76, 0.06, 0.05).translate(0, 0.12, 0), new THREE.BoxGeometry(0.76, 0.06, 0.05).translate(0, 2.3, 0), new THREE.BoxGeometry(0.05, 2.24, 0.05).translate(0.355, 1.21, 0), new THREE.BoxGeometry(0.05, 2.24, 0.05).translate(-0.355, 1.21, 0)];
    return { gl, fr: mergeGeometries(fr.map(nonIdx)) };
  })();
  const psdGl = new THREE.InstancedMesh(psdGeo.gl, glassM, psdLeaves.length * 2),
    psdFr = new THREE.InstancedMesh(psdGeo.fr, steelM, psdLeaves.length * 2);
  psdGl.frustumCulled = psdFr.frustumCulled = false;
  root.add(psdGl, psdFr);
  const psdOpen = MST.map(() => -1);
  function setPSD(i, open) {
    if (Math.abs(psdOpen[i] - open) < 1e-3) return;
    psdOpen[i] = open;
    psdLeaves.forEach((L, k) => {
      if (L.st != i) return;
      for (const sd of [-1, 1]) {
        const s = L.s + sd * (0.38 + open * 0.72),
          p = m1At(s, pp);
        _q.setFromEuler(_e.set(0, Math.atan2(-p.tz, p.tx), 0));
        _v.set(p.x + p.nx * LAT_PSD, PLAT_Y, p.z + p.nz * LAT_PSD);
        _m.compose(_v, _q, _s);
        psdGl.setMatrixAt(k * 2 + (sd > 0 ? 1 : 0), _m);
        psdFr.setMatrixAt(k * 2 + (sd > 0 ? 1 : 0), _m);
      }
    });
    psdGl.instanceMatrix.needsUpdate = psdFr.instanceMatrix.needsUpdate = true;
  }
  MST.forEach((_, i) => setPSD(i, 0));

  /* ================= đoàn tàu ================= */
  const trainMats = (() => {
    const body = ugLight(P('metal032', { sat: 0.3, k: 1.12, rough: 0.32 }, { color: 0xe4e7ea }), { spec: 1.3 });
    const roof = ugLight(P('metal_plate_02', { sat: 0.2, k: 0.8, rough: 0.5 }, { color: 0xb8bcc0 }), { spec: 0.8 });
    const paint = ugLight(P('painted_metal004', { sat: 0.95, k: 1, rough: 0.42, tint: [1, 0.55, 0.2] }, { color: 0xff8a2a }), { spec: 1 });
    const inner = ugLight(P('plastic006', { sat: 0.3, k: 1.15, rough: 0.45 }, { color: 0xeeeeea }), { spec: 0.7 });
    const floor = ugLight(P('rubber_tiles', { sat: 0.5, k: 1.3, rough: 0.6 }, { color: 0x8a8f96 }), { spec: 0.4 });
    const seat = ugLight(P('plastic010', { sat: 0.7, k: 1, rough: 0.4, tint: [1, 0.6, 0.25] }, { color: 0xd8742a }), { spec: 0.8 });
    const pole = ugLight(P('metal016', { sat: 0.2, k: 1.2, rough: 0.25 }, { color: 0xd8dadc }), { spec: 1.6 });
    const under = ugLight(P('rusty_metal_02', { sat: 0.3, k: 0.45, rough: 0.7 }), { spec: 0.4 });
    const bellow = ugLight(P('rubber004', { sat: 0.2, k: 0.4, rough: 0.7 }, { color: 0x262626 }), { spec: 0.3 });
    const glass = ugLight(new THREE.MeshStandardMaterial({ color: 0x1d2a30, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false, side: D, forceSinglePass: true, envMapIntensity: 0.4 }), { spec: 2.5 });
    const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.98, 0.95).multiplyScalar(2.4), fog: false });
    const head = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.85).multiplyScalar(4), fog: false });
    const tail = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.1, 0.05).multiplyScalar(3), fog: false });
    return { body, roof, paint, inner, floor, seat, pole, under, bellow, glass, light, head, tail };
  })();
  mats.push(...Object.values(trainMats));
  const destTex = canvasTex(512, 96, () => {}),
    destMat = signMat(destTex, 1.4);
  const mapStripMat = signMat(lineMap(-1), 0.8);
  mats.push(destMat, mapStripMat);
  function drawDest(name) {
    const x = destTex.userData.ctx;
    x.fillStyle = '#05080a';
    x.fillRect(0, 0, 512, 96);
    x.fillStyle = '#ffae3a';
    x.font = 'bold 50px "Segoe UI", Arial, sans-serif';
    x.textBaseline = 'middle';
    x.textAlign = 'left';
    x.fillText('M1', 20, 50);
    x.textAlign = 'center';
    x.fillText(name, 290, 50);
    destTex.needsUpdate = true;
  }
  drawDest('Hoàng Hôn');
  /** Một toa (toạ độ cục bộ: x dọc theo +s, y lên (0 = đỉnh ray), z sang PHẢI (lat âm)); cab: -1 / 0 / 1 (đầu lái phía −x / không / +x) */
  function buildCar(cabEnd) {
    const L = CAR.L / 2,
      W = CAR.W / 2,
      yF = PLAT_Y - RAIL_Y,
      yWin0 = yF + 0.85,
      yWin1 = yF + 1.75,
      yDoor = yF + 1.95,
      yTop = yF + 2.05,
      out = {};
    const put = (k, g) => (out[k] = out[k] || []).push(g);
    const DW = CAR.doorW / 2;
    // vỏ hai bên: hình có lỗ cửa + cửa sổ
    for (const sd of [-1, 1]) {
      const shp = new THREE.Shape();
      shp.moveTo(-L, yF - 0.15);
      shp.lineTo(L, yF - 0.15);
      shp.lineTo(L, yTop);
      shp.lineTo(-L, yTop);
      shp.closePath();
      const xs = [-L + 0.6, ...CAR.doors.flatMap((d) => [d - DW - 0.25, d + DW + 0.25]), L - 0.6];
      for (const d of CAR.doors) {
        const h = new THREE.Path();
        h.moveTo(d - DW, yF);
        h.lineTo(d + DW, yF);
        h.lineTo(d + DW, yDoor);
        h.lineTo(d - DW, yDoor);
        h.closePath();
        shp.holes.push(h);
      }
      for (let i = 0; i < xs.length; i += 2) {
        const a = xs[i] + (i == 0 && cabEnd == -1 ? 1.4 : 0),
          b = xs[i + 1] - (i == xs.length - 2 && cabEnd == 1 ? 1.4 : 0);
        if (b - a < 0.6) continue;
        const h = new THREE.Path();
        h.moveTo(a, yWin0);
        h.lineTo(b, yWin0);
        h.lineTo(b, yWin1);
        h.lineTo(a, yWin1);
        h.closePath();
        shp.holes.push(h);
        // kính
        put('glass', new THREE.PlaneGeometry(b - a, yWin1 - yWin0).translate((a + b) / 2, (yWin0 + yWin1) / 2, sd * (W - 0.035)));
      }
      const g = new THREE.ShapeGeometry(shp, 2);
      const gi = g.clone();
      g.translate(0, 0, sd * W);
      gi.translate(0, 0, sd * (W - 0.07));
      for (const q of [g, gi]) {
        const uv = q.attributes.uv,
          ps = q.attributes.position;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 1.5, ps.getY(i) / 1.5);
      }
      put('body', g);
      put('inner', gi);
      // má cửa + bậu cửa sổ (che khe giữa hai lớp vỏ)
      for (const d of CAR.doors) {
        for (const e of [-1, 1]) put('pole', boxAt(d + e * DW, yF + 0.98, sd * (W - 0.035), 0, 0.03, 1.96, 0.075, 0.5));
        put('pole', boxAt(d, yDoor, sd * (W - 0.035), 0, CAR.doorW, 0.03, 0.075, 0.5));
        put('floor', boxAt(d, yF - 0.005, sd * (W - 0.035), 0, CAR.doorW, 0.03, 0.075, 0.5));
      }
      // sọc cam dưới cửa sổ + trên
      put('paint', boxAt(0, yF + 0.62, sd * (W + 0.004), 0, CAR.L - 0.02, 0.14, 0.006, 1));
      put('paint', boxAt(0, yTop - 0.08, sd * (W + 0.004), 0, CAR.L - 0.02, 0.08, 0.006, 1));
    }
    // mái cong
    {
      const prof = [];
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10) * Math.PI;
        prof.push([Math.cos(a) * W, yTop + Math.sin(a) * 0.55]);
      }
      const ext = (pr, x0, x1, inset = 0) => {
        const pos = [],
          uv = [],
          idx = [];
        pr.forEach(([z, y], i) => {
          pos.push(x0, y - inset, z * (1 - inset * 0.05), x1, y - inset, z * (1 - inset * 0.05));
          uv.push(x0 / 1.5, i / 4, x1 / 1.5, i / 4);
          if (i) idx.push((i - 1) * 2, i * 2, (i - 1) * 2 + 1, (i - 1) * 2 + 1, i * 2, i * 2 + 1);
        });
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
      };
      put('roof', ext(prof, -L, L));
      // trần trong (phẳng hơi cong)
      const pin = prof.map(([z, y]) => [z * 0.97, yTop - 0.02 + (y - yTop) * 0.35]);
      put('inner', ext(pin, -L + 0.05, L - 0.05));
      // dải đèn trần
      for (const z of [-0.55, 0.55]) put('light', boxAt(0, yTop + 0.13, z, 0, CAR.L - 1.2, 0.02, 0.14, 1));
      // thiết bị điều hoà trên mái
      put('roof', boxAt(0, yTop + 0.6, 0, 0, 3.2, 0.22, 1.6, 1));
    }
    // sàn + gầm
    put('floor', boxAt(0, yF - 0.04, 0, 0, CAR.L - 0.05, 0.08, CAR.W - 0.1, 1.2));
    put('under', boxAt(0, yF - 0.32, 0, 0, CAR.L - 0.2, 0.48, CAR.W - 0.15, 1));
    for (const x of [-3.2, 0.2, 3.4]) put('under', boxAt(x, yF - 0.7, 0, 0, 1.8, 0.4, CAR.W - 0.6, 0.8));
    // giá chuyển hướng: khung + 4 bánh + trục
    for (const bx of [-CAR.bog, CAR.bog]) {
      put('under', boxAt(bx, 0.42, 0, 0, 2.6, 0.26, 2.0, 0.8));
      for (const ax of [-1.05, 1.05])
        for (const z of [-0.72, 0.72]) {
          const w = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 18).rotateX(Math.PI / 2).translate(bx + ax, 0.42, z);
          put('pole', w);
        }
    }
    // ghế dọc giữa các cửa + cột vịn + thanh vịn trần
    const bays = [
      [-L + 0.4 + (cabEnd == -1 ? 1.6 : 0), CAR.doors[0] - DW - 0.15],
      [CAR.doors[0] + DW + 0.15, CAR.doors[1] - DW - 0.15],
      [CAR.doors[1] + DW + 0.15, CAR.doors[2] - DW - 0.15],
      [CAR.doors[2] + DW + 0.15, L - 0.4 - (cabEnd == 1 ? 1.6 : 0)],
    ];
    for (const [a, b] of bays)
      for (const sd of [-1, 1]) {
        put('seat', boxAt((a + b) / 2, yF + 0.45, sd * (W - 0.32), 0, b - a, 0.07, 0.45, 0.6));
        put('seat', boxAt((a + b) / 2, yF + 0.75, sd * (W - 0.1), 0, b - a, 0.55, 0.05, 0.6));
        put('under', boxAt((a + b) / 2, yF + 0.2, sd * (W - 0.32), 0, b - a, 0.4, 0.4, 0.6));
      }
    for (const d of CAR.doors)
      for (const sd of [-1, 1]) put('pole', new THREE.CylinderGeometry(0.02, 0.02, yTop - yF, 8).translate(d + sd * 0.9, (yF + yTop) / 2, 0));
    for (const z of [-0.65, 0.65]) put('pole', new THREE.CylinderGeometry(0.018, 0.018, CAR.L - 1, 8).rotateZ(Math.PI / 2).translate(0, yTop - 0.12, z));
    // đầu toa: tường có lối thông (toa giữa) hoặc đầu lái
    for (const e of [-1, 1]) {
      const x = e * L;
      if (cabEnd == e) {
        // mũi đầu lái: hộp mũi + kính chắn gió nghiêng + đèn
        const nose = new THREE.BoxGeometry(0.5, yTop - yF + 0.3, CAR.W - 0.05);
        uvBox(nose, 1.5, 0.5, yTop - yF + 0.3, CAR.W);
        nose.translate(x + e * 0.24, (yTop + yF - 0.3) / 2, 0);
        put('body', nose);
        put('paint', boxAt(x + e * 0.5, yF + 0.2, 0, 0, 0.02, 0.5, CAR.W - 0.2, 1));
        put('glass', new THREE.PlaneGeometry(CAR.W - 0.3, 1.0).rotateY(Math.PI / 2).translate(x + e * 0.505, yF + 1.35, 0));
        put('dest', new THREE.PlaneGeometry(1.3, 0.24).rotateY(e > 0 ? Math.PI / 2 : -Math.PI / 2).translate(x + e * 0.506, yTop + 0.05, 0));
        for (const z of [-1.0, 1.0]) {
          put('head', new THREE.CircleGeometry(0.09, 16).rotateY(e > 0 ? Math.PI / 2 : -Math.PI / 2).translate(x + e * 0.507, yF + 0.35, z));
          put('tail', new THREE.CircleGeometry(0.05, 12).rotateY(e > 0 ? Math.PI / 2 : -Math.PI / 2).translate(x + e * 0.507, yF + 0.35, z * 0.78));
        }
        // vách buồng lái phía trong
        put('inner', boxAt(x - e * 1.6, (yF + yTop) / 2, 0, 0, 0.05, yTop - yF, CAR.W - 0.15, 1));
        put('under', boxAt(x - e * 0.6, yF + 0.5, 0, 0, 0.9, 1.0, CAR.W - 0.3, 0.6));
      } else {
        const shp = new THREE.Shape();
        shp.moveTo(-W, yF - 0.15);
        shp.lineTo(W, yF - 0.15);
        shp.lineTo(W, yTop + 0.3);
        shp.lineTo(-W, yTop + 0.3);
        shp.closePath();
        const h = new THREE.Path();
        h.moveTo(-0.6, yF);
        h.lineTo(0.6, yF);
        h.lineTo(0.6, yF + 1.95);
        h.lineTo(-0.6, yF + 1.95);
        h.closePath();
        shp.holes.push(h);
        const g = new THREE.ShapeGeometry(shp, 2).rotateY(Math.PI / 2).translate(x, 0, 0);
        put('body', g);
      }
    }
    // bản đồ tuyến trên cửa (phía trong)
    for (const d of CAR.doors) for (const sd of [-1, 1]) put('map', new THREE.PlaneGeometry(1.2, 0.3).rotateY(sd > 0 ? Math.PI : 0).translate(d, yDoor + 0.12, sd * (W - 0.08)));
    return out;
  }
  /** lá cửa tàu (một lá, gốc ở mép khép): x dọc, z ngang */
  const leafGeo = (() => {
    const yF = PLAT_Y - RAIL_Y,
      body = new THREE.BoxGeometry(CAR.doorW / 2, 1.95, 0.04).translate(CAR.doorW / 4, yF + 0.975, 0),
      win = new THREE.PlaneGeometry(CAR.doorW / 2 - 0.2, 0.95).translate(CAR.doorW / 4, yF + 1.3, 0.021);
    uvBox(body, 1.5, CAR.doorW / 2, 1.95, 0.04);
    return { body, win };
  })();
  const train = new THREE.Group();
  train.name = 'metroTrain';
  root.add(train);
  const cars = [];
  for (let c = 0; c < CAR.n; c++) {
    const cg = new THREE.Group(),
      cabEnd = c == 0 ? -1 : c == CAR.n - 1 ? 1 : 0,
      parts = buildCar(cabEnd);
    for (const [k, arr] of Object.entries(parts)) {
      const mat = k == 'dest' ? destMat : k == 'map' ? mapStripMat : trainMats[k];
      const m = new THREE.Mesh(merge(arr), mat);
      m.frustumCulled = true;
      cg.add(m);
    }
    // lá cửa: 3 cửa × 2 bên × 2 lá; bên trái (lat +, z âm cục bộ) mở ở ga
    const leaves = [];
    for (const sd of [-1, 1])
      for (const d of CAR.doors)
        for (const e of [-1, 1]) {
          const lg = new THREE.Group(),
            mb = new THREE.Mesh(leafGeo.body, trainMats.paint),
            mw = new THREE.Mesh(leafGeo.win, trainMats.glass);
          lg.add(mb, mw);
          // lá gốc ở mép khép (x = d), trải về phía e
          lg.scale.x = e;
          lg.position.set(d, 0, sd * (CAR.W / 2 + 0.03));
          cg.add(lg);
          leaves.push({ g: lg, sd, d, e });
        }
    train.add(cg);
    cars.push({ g: cg, leaves, off: (c - (CAR.n - 1) / 2) * CAR.pitch, pose: { x: 0, z: 0, tx: 1, tz: 0 } });
  }
  // nối toa (ống xếp cao su)
  const bellows = [];
  for (let c = 0; c < CAR.n - 1; c++) {
    const b = new THREE.Mesh(boxAt(0, (PLAT_Y - RAIL_Y) + 1.0, 0, 0, CAR.gap + 0.1, 2.15, 1.5, 0.5), trainMats.bellow);
    train.add(b);
    bellows.push(b);
  }
  moving(...cars.map((c) => c.g), ...bellows); // cửa toa nằm trong c.g

  /* ================= cửa lên: giếng thang máy + cabin + kiốt ================= */
  const kioskM = {
    // bệ kiốt: granite sẫm của texture nâng sáng (ngoài trời trông như khối đá xám, không đen kịt)
    granite: matte(pbrMat('granite_tile', texSize, 1), { sat: 0.5, k: 1.7, rough: 0.55, env: 0.3 }),
    steel: matte(pbrMat('metal032', texSize, 1, { color: 0x3c4146 }), { sat: 0.3, k: 1, rough: 0.4, env: 0.4 }),
    clad: matte(pbrMat('box_profile_metal_sheet', texSize, 1, { color: 0x9aa3ab }), { sat: 0.3, k: 1, rough: 0.5, env: 0.35 }),
    roof: matte(pbrMat('concrete_floor_worn_001', texSize, 1, { color: 0xc9c6bf }), { sat: 0.4, k: 1, rough: 0.8, env: 0.25 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb9bf, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.25, depthWrite: false, side: D, forceSinglePass: true, envMapIntensity: 1 }),
    floor: matte(pbrMat('granite_tile', texSize, 1, { color: 0xd8d6d0 }), { sat: 0.6, k: 1.05, rough: 0.45, env: 0.3 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.97, 0.9).multiplyScalar(1.6) }),
  };
  const cabM = {
    wall: ugLight(P('metal032', { sat: 0.3, k: 1.1, rough: 0.3 }, { color: 0xcfd3d6 }), { mode: 'cab', spec: 1.4 }),
    floor: ugLight(P('rubber_tiles', { sat: 0.5, k: 1.2, rough: 0.6 }, { color: 0x7d8288 }), { mode: 'cab', spec: 0.4 }),
    door: ugLight(P('metal016', { sat: 0.3, k: 1.1, rough: 0.3 }, { color: 0xb5babf }), { mode: 'cab', spec: 1.4 }),
    shaft: ugLight(P('concrete_wall_008', { sat: 0.4, k: 0.8, rough: 0.85 }), { mode: 'cab', spec: 0.3 }),
  };
  mats.push(...Object.values(kioskM), ...Object.values(cabM));
  const elevs = [];
  const kiosks = [];
  for (const st of MST)
    for (const k of st.exits) {
      const kg = new THREE.Group();
      kg.name = 'metroKiosk_' + k.key;
      const kp = new Map(),
        put = (mat, geo) => (kp.get(mat) || kp.set(mat, []).get(mat)).push(geo),
        yaw = Math.atan2(-k.fz, k.fx), // trục a của kiốt -> trục x cục bộ của hộp
        Wk = (a, b) => kioskW(k, a, b),
        fy = k.fy,
        yTopK = fy + KIOSK.H,
        bot = k.gMin - 0.6;
      const bx = (a, b, y, la, h, lb, mat, tile = 1) => {
        const c = Wk(a, b);
        put(mat, boxAt(c.x, y, c.z, yaw, la, h, lb, tile));
      };
      /* bệ granite + sàn */
      bx(0, 0, (bot + fy - 0.02) / 2, KIOSK.a1 - KIOSK.a0, fy - 0.02 - bot, 2 * KIOSK.b, kioskM.granite, 1.2);
      bx((LOBBY.a0 + KIOSK.a1) / 2, 0, fy - 0.01, KIOSK.a1 - LOBBY.a0 - 0.02, 0.02, 2 * KIOSK.b - 0.02, kioskM.floor, 1.2);
      if (k.apron > 0.01) {
        bx(KIOSK.a1 + k.apron / 2, 0, (bot + fy) / 2, k.apron, fy - bot, KIOSK.doorW + 1.2, kioskM.granite, 1.2);
      }
      for (const s of k.steps) {
        const sb = Math.min(bot, groundY(Wk((s.a0 + s.a1) / 2, 0).x, Wk((s.a0 + s.a1) / 2, 0).z) - 0.4);
        bx((s.a0 + s.a1) / 2, 0, (sb + s.y) / 2, s.a1 - s.a0 + 0.01, s.y - sb, KIOSK.doorW + 1.2, kioskM.granite, 1.2);
      }
      /* khung thép + kính 3 mặt phía trước, ốp tôn phía sau (giếng) */
      const H = KIOSK.H,
        b0 = KIOSK.b;
      for (const [a, b] of [
        [KIOSK.a1, b0],
        [KIOSK.a1, -b0],
        [LOBBY.a0, b0],
        [LOBBY.a0, -b0],
        [KIOSK.a0, b0],
        [KIOSK.a0, -b0],
        [KIOSK.a1, KIOSK.doorW / 2 + 0.05],
        [KIOSK.a1, -KIOSK.doorW / 2 - 0.05],
        [(KIOSK.a1 + LOBBY.a0) / 2, b0],
        [(KIOSK.a1 + LOBBY.a0) / 2, -b0],
      ])
        bx(a, b, fy + H / 2, 0.1, H, 0.1, kioskM.steel);
      // xà trên + xà dưới
      for (const b of [b0, -b0]) {
        bx((KIOSK.a0 + KIOSK.a1) / 2, b, fy + H - 0.05, KIOSK.a1 - KIOSK.a0, 0.1, 0.1, kioskM.steel);
        bx((LOBBY.a0 + KIOSK.a1) / 2, b, fy + 0.05, KIOSK.a1 - LOBBY.a0, 0.1, 0.1, kioskM.steel);
      }
      bx(KIOSK.a1, 0, fy + H - 0.05, 0.1, 0.1, 2 * b0, kioskM.steel);
      bx(KIOSK.a1, 0, fy + 2.3, 0.1, 0.12, KIOSK.doorW + 0.2, kioskM.steel);
      // kính
      const gq = (a1, b1, a2, b2, y0, y1) => {
        const A = Wk(a1, b1),
          B = Wk(a2, b2),
          arr = [];
        wallQuad(arr, A.x, A.z, B.x, B.z, y0, y1, 2);
        put(kioskM.glass, arr[0]);
      };
      for (const b of [b0, -b0]) gq(LOBBY.a0, b, KIOSK.a1, b, fy + 0.1, fy + H - 0.1);
      gq(KIOSK.a1, b0, KIOSK.a1, KIOSK.doorW / 2 + 0.05, fy + 0.1, fy + H - 0.1);
      gq(KIOSK.a1, -b0, KIOSK.a1, -KIOSK.doorW / 2 - 0.05, fy + 0.1, fy + H - 0.1);
      gq(KIOSK.a1, KIOSK.doorW / 2, KIOSK.a1, -KIOSK.doorW / 2, fy + 2.36, fy + H - 0.1);
      // phần sau ốp tôn sóng (bao giếng)
      const cq = (a1, b1, a2, b2) => {
        const A = Wk(a1, b1),
          B = Wk(a2, b2),
          arr = [];
        wallQuad(arr, A.x, A.z, B.x, B.z, fy, yTopK, 1.6);
        put(kioskM.clad, arr[0]);
      };
      cq(KIOSK.a0, b0, KIOSK.a0, -b0);
      cq(KIOSK.a0, b0, LOBBY.a0, b0);
      cq(KIOSK.a0, -b0, LOBBY.a0, -b0);
      // vách trong (mặt cửa giếng) ốp thép, có lỗ cửa
      const inA = LOBBY.a0 + 0.02;
      for (const [bA, bB, y0, y1] of [
        [-b0, -SHAFT.door, fy, yTopK],
        [SHAFT.door, b0, fy, yTopK],
        [-SHAFT.door, SHAFT.door, fy + 2.25, yTopK],
      ]) {
        const A = Wk(inA, bA),
          B = Wk(inA, bB),
          arr = [];
        wallQuad(arr, A.x, A.z, B.x, B.z, y0, y1, 1.2);
        put(kioskM.clad, arr[0]);
      }
      // mái đua
      bx((KIOSK.a0 + KIOSK.a1) / 2 + 0.3, 0, yTopK + 0.12, KIOSK.a1 - KIOSK.a0 + 1.0, 0.24, 2 * b0 + 0.8, kioskM.roof, 1.5);
      bx((KIOSK.a0 + KIOSK.a1) / 2 + 0.3, 0, yTopK + 0.255, KIOSK.a1 - KIOSK.a0 + 1.04, 0.03, 2 * b0 + 0.84, kioskM.steel, 1);
      // đèn trần kiốt
      bx((LOBBY.a0 + KIOSK.a1) / 2, 0, yTopK - 0.03, 1.4, 0.03, 0.4, kioskM.lamp);
      // biển M + tên ga trên mái (hai mặt trước / sau) và hai bên
      {
        const t = canvasTex(1024, 256, (x, w, h) => {
            x.fillStyle = NAVY;
            x.fillRect(0, 0, w, h);
            x.fillStyle = ORANGE;
            x.fillRect(0, h - 18, w, 18);
            mLogo(x, 128, 118, 84);
            x.fillStyle = '#fff';
            x.font = 'bold 92px "Segoe UI", Arial, sans-serif';
            x.textAlign = 'left';
            x.textBaseline = 'middle';
            x.fillText(st.short, 244, 100);
            x.font = '40px "Segoe UI", Arial, sans-serif';
            x.fillStyle = '#c9d6e6';
            x.fillText(`Metro M1 · Lối ra ${k.j + 1}`, 248, 178);
          }),
          mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.6, roughness: 0.5 });
        mats.push(mat);
        const c = Wk(KIOSK.a1 + 0.82, 0),
          q = new THREE.PlaneGeometry(2.6, 0.65).rotateY(Math.atan2(k.fx, k.fz));
        q.translate(c.x, yTopK + 0.65, c.z);
        const m = new THREE.Mesh(q, mat);
        kg.add(m);
        const back = Wk(KIOSK.a1 + 0.78, 0);
        put(kioskM.steel, boxAt(back.x, yTopK + 0.65, back.z, yaw, 0.06, 0.72, 2.66, 1));
        for (const e of [-1, 1]) {
          const p2 = Wk(KIOSK.a1 + 0.78, e * 1.0);
          put(kioskM.steel, boxAt(p2.x, yTopK + 0.3, p2.z, yaw, 0.04, 0.3, 0.04, 1));
        }
        // biển nhỏ trong kiốt: mũi tên thang máy
        const t2 = textSign(['Thang máy xuống ga', 'Elevator to platforms'], { arrow: '⇩' }),
          m2 = new THREE.MeshStandardMaterial({ map: t2, emissiveMap: t2, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0.5, roughness: 0.5 });
        mats.push(m2);
        const c2 = Wk(LOBBY.a0 + 0.04, 0),
          q2 = new THREE.PlaneGeometry(1.4, 0.35).rotateY(Math.atan2(k.fx, k.fz));
        q2.translate(c2.x, fy + 2.6, c2.z);
        kg.add(new THREE.Mesh(q2, m2));
      }
      for (const [mat, arr] of kp) {
        const m = new THREE.Mesh(merge(arr), mat);
        m.castShadow = mat !== kioskM.glass && mat !== kioskM.lamp;
        m.receiveShadow = true;
        kg.add(m);
      }
      scene.add(kg);
      kiosks.push(kg);
      registerPortal({ ...Wk(KIOSK.a1, 0), y: fy + 1.5, r: 2.2 });

      /* giếng (bê tông) từ sảnh dưới lên kiốt: 3 vách + vách cửa (2 lỗ cửa ở 2 tầng) */
      const sg = new THREE.Group(),
        sp = new Map(),
        sput = (mat, geo) => (sp.get(mat) || sp.set(mat, []).get(mat)).push(geo);
      const sq = (a1, b1, a2, b2, y0, y1, mat = cabM.shaft) => {
        const A = Wk(a1, b1),
          B = Wk(a2, b2),
          arr = [];
        wallQuad(arr, A.x, A.z, B.x, B.z, y0, y1, 1.6);
        sput(mat, arr[0]);
      };
      const yB = CONC_Y - 0.3,
        yT = yTopK;
      sq(SHAFT.a0, -SHAFT.b, SHAFT.a0, SHAFT.b, yB, yT);
      sq(SHAFT.a0, -SHAFT.b, SHAFT.a1, -SHAFT.b, yB, yT);
      sq(SHAFT.a0, SHAFT.b, SHAFT.a1, SHAFT.b, yB, yT);
      const a1 = SHAFT.a1 - 0.01;
      for (const [b1, b2] of [
        [-SHAFT.b, -SHAFT.door],
        [SHAFT.door, SHAFT.b],
      ])
        sq(a1, b1, a1, b2, yB, yT);
      sq(a1, -SHAFT.door, a1, SHAFT.door, CONC_Y + 2.25, fy - 0.01);
      // đáy + nắp giếng
      {
        const c = Wk((SHAFT.a0 + SHAFT.a1) / 2, 0);
        sput(cabM.shaft, boxAt(c.x, yB, c.z, yaw, SHAFT.a1 - SHAFT.a0, 0.05, 2 * SHAFT.b, 1));
        sput(cabM.shaft, boxAt(c.x, yT, c.z, yaw, SHAFT.a1 - SHAFT.a0, 0.05, 2 * SHAFT.b, 1));
      }
      // ray dẫn hướng cabin
      for (const b of [-SHAFT.b + 0.06, SHAFT.b - 0.06]) {
        const c = Wk(SHAFT.a0 + 0.9, b);
        sput(darkSteelM, boxAt(c.x, (yB + yT) / 2, c.z, yaw, 0.08, yT - yB, 0.05, 1));
      }
      for (const [mat, arr] of sp) {
        const m = new THREE.Mesh(merge(arr), mat);
        sg.add(m);
      }
      root.add(sg);
      /* cabin (chuyển động): sàn, 3 vách, trần + đèn, tay vịn, bảng nút; cửa 2 lá trượt ngang */
      const cab = new THREE.Group(),
        cp = new Map(),
        cput = (mat, geo) => (cp.get(mat) || cp.set(mat, []).get(mat)).push(geo);
      const am = (SHAFT.a0 + SHAFT.a1) / 2,
        la = SHAFT.a1 - SHAFT.a0 - 0.1,
        lb = 2 * SHAFT.b - 0.1,
        cy = (y, a, b, ha, hy, hb, mat) => cput(mat, boxAt(a, y, b, 0, ha, hy, hb, 1));
      // cabin dựng trong khung cục bộ (x = a, z = b), quay theo yaw khi đặt
      cy(-0.06, am, 0, la, 0.12, lb, cabM.floor);
      cy(2.42, am, 0, la, 0.06, lb, cabM.wall);
      cy(1.2, SHAFT.a0 + 0.07, 0, 0.04, 2.4, lb, cabM.wall);
      cy(1.2, am, -SHAFT.b + 0.07, la, 2.4, 0.04, cabM.wall);
      cy(1.2, am, SHAFT.b - 0.07, la, 2.4, 0.04, cabM.wall);
      for (const b of [-0.72, 0.72]) cy(1.2, SHAFT.a1 - 0.07, b, 0.04, 2.4, 0.46, cabM.wall);
      cy(2.33, SHAFT.a1 - 0.07, 0, 0.04, 0.2, 1.1, cabM.wall);
      cy(0.95, am, -SHAFT.b + 0.12, la - 0.3, 0.04, 0.05, cabM.door);
      cy(0.95, am, SHAFT.b - 0.12, la - 0.3, 0.04, 0.05, cabM.door);
      cy(1.2, SHAFT.a1 - 0.1, 0.7, 0.02, 0.5, 0.18, blackM);
      cy(2.38, am, 0, 1.2, 0.02, 0.5, lampM);
      for (const [mat, arr] of cp) cab.add(new THREE.Mesh(merge(arr), mat));
      const cabLeaves = [];
      for (const e of [-1, 1]) {
        const m = new THREE.Mesh(boxAt(0, 1.1, 0, 0, 0.04, 2.2, 0.56, 1), cabM.door);
        cab.add(m);
        cabLeaves.push({ m, e });
      }
      cab.rotation.y = yaw;
      cab.position.set(k.x, fy, k.z);
      kg.add(cab);
      // cửa tầng (2 tầng) — lá cửa thép
      const landLeaves = [];
      for (const ly of [CONC_Y, fy]) {
        const grp = ly == fy ? kg : root;
        for (const e of [-1, 1]) {
          const m = new THREE.Mesh(boxAt(0, 1.1, 0, 0, 0.04, 2.2, 0.56, 1), ly == fy ? kioskM.steel : steelM);
          m.rotation.y = yaw;
          grp.add(m);
          landLeaves.push({ m, e, y: ly });
        }
      }
      moving(cab, ...landLeaves.map((l) => l.m));
      const E = {
        k,
        st,
        y: fy,
        v: 0,
        land: [CONC_Y, fy],
        at: 1, // tầng đang đỗ (0 dưới, 1 trên); -1 đang chạy
        target: 1,
        door: 0,
        state: 'closed',
        t: 0,
        cab,
        cabLeaves,
        landLeaves,
        sg,
        playerIn: false,
        lampI: lamps.length,
      };
      lamps.push({ x: k.x, y: fy + 2.2, z: k.z, k: 0.9, cab: E });
      elevs.push(E);
      // va chạm kiốt: vách ngoài (trừ cửa), vách giếng / cabin
      const S = (a1, b1, a2, b2, top, bot2) => {
        const A = Wk(a1, b1),
          B = Wk(a2, b2);
        segs.push({ ax: A.x, az: A.z, bx: B.x, bz: B.z, r: 0.08, top, bot: bot2 });
      };
      const kTop = fy + H + 0.5,
        kBot = bot - 3;
      S(KIOSK.a0, -b0, KIOSK.a0, b0, kTop, kBot);
      S(KIOSK.a0, b0, KIOSK.a1, b0, kTop, kBot);
      S(KIOSK.a0, -b0, KIOSK.a1, -b0, kTop, kBot);
      S(KIOSK.a1, b0, KIOSK.a1, KIOSK.doorW / 2, kTop, kBot);
      S(KIOSK.a1, -b0, KIOSK.a1, -KIOSK.doorW / 2, kTop, kBot);
      // vách giếng phía kiốt (cạnh cửa thang) + lòng cabin (mọi tầng)
      S(LOBBY.a0, b0, LOBBY.a0, SHAFT.door, kTop, CONC_Y - 1);
      S(LOBBY.a0, -b0, LOBBY.a0, -SHAFT.door, kTop, CONC_Y - 1);
      S(SHAFT.a0 + 0.1, -SHAFT.b + 0.1, SHAFT.a0 + 0.1, SHAFT.b - 0.1, kTop, CONC_Y - 1);
      S(SHAFT.a0 + 0.1, -SHAFT.b + 0.1, SHAFT.a1, -SHAFT.b + 0.1, kTop, CONC_Y - 1);
      S(SHAFT.a0 + 0.1, SHAFT.b - 0.1, SHAFT.a1, SHAFT.b - 0.1, kTop, CONC_Y - 1);
      // thềm + bậc: hai mép
      const lenOut = k.apron + k.steps.length * 0.32;
      if (lenOut > 0.05)
        for (const sd of [-1, 1]) S(KIOSK.a1, sd * (KIOSK.doorW / 2 + 0.6), KIOSK.a1 + lenOut, sd * (KIOSK.doorW / 2 + 0.6), fy + 1.0, kBot);
    }

  /* ================= vùng đi bộ (zone) + chặn (block) ================= */
  const stBox = MST.map((st) => {
    // khung bao thô (thế giới) của sảnh + lưới
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    const G = st.G;
    for (const [u, v] of [
      [G.u0, G.v0],
      [G.u0 + G.nu * CELL, G.v0],
      [G.u0, G.v0 + G.nv * CELL],
      [G.u0 + G.nu * CELL, G.v0 + G.nv * CELL],
    ]) {
      const w = fW(st.F, u, v);
      x0 = Math.min(x0, w.x);
      x1 = Math.max(x1, w.x);
      z0 = Math.min(z0, w.z);
      z1 = Math.max(z1, w.z);
    }
    for (let s = st.sA; s <= st.sB; s += 4) {
      const p = m1At(s);
      for (const l of [LAT_WALL - 1, LAT_BACK + 1]) {
        x0 = Math.min(x0, p.x + p.nx * l);
        x1 = Math.max(x1, p.x + p.nx * l);
        z0 = Math.min(z0, p.z + p.nz * l);
        z1 = Math.max(z1, p.z + p.nz * l);
      }
    }
    return { x0, x1, z0, z1 };
  });
  const T = { s: MST[0].sc, v: 0, door: 0, st: 0, dir: 1, phase: null };
  let tClock = 0,
    playerInTrain = false;
  const _o = {},
    _l = {};
  /** toạ độ cục bộ toa: { c (chỉ số toa), x (dọc), y (ngang, trái +) } hoặc null nếu ngoài lòng tàu */
  function inTrain(x, z, margin = 0) {
    for (let c = 0; c < cars.length; c++) {
      const p = cars[c].pose,
        dx = x - p.x,
        dz = z - p.z,
        lx = dx * p.tx + dz * p.tz,
        ly = dx * p.tz - dz * p.tx;
      if (Math.abs(lx) < CAR.L / 2 - 0.15 + margin && Math.abs(ly) < CAR.W / 2 - 0.12 + margin) return { c, lx, ly };
      // lối thông sang toa sau
      if (c < cars.length - 1 && Math.abs(ly) < 0.55 && lx > CAR.L / 2 - 0.3 && lx < CAR.L / 2 + CAR.gap + 0.3) return { c, lx, ly };
    }
    return null;
  }
  /** trong khoang cửa tàu đang mở (từ lòng toa ra tới cửa chắn) */
  function inDoorway(x, z) {
    if (T.door < 0.85) return false;
    for (let c = 0; c < cars.length; c++) {
      const p = cars[c].pose,
        dx = x - p.x,
        dz = z - p.z,
        lx = dx * p.tx + dz * p.tz,
        ly = dx * p.tz - dz * p.tx;
      if (ly < CAR.W / 2 - 0.5 || ly > LAT_PSD + 0.45) continue;
      for (const d of CAR.doors) if (Math.abs(lx - d) < CAR.doorW / 2 - 0.12) return true;
    }
    return false;
  }
  function stairY(st, u, v) {
    if (v < STAIR.lat0 || v > STAIR.lat1) return null;
    for (const [a, b, y] of st.stairSteps) if (u >= a - 1e-6 && u < b + 1e-6) return y;
    return null;
  }
  const near = (y, feet) => feet > y - 0.7 && feet < y + 2.6;
  function floorAt(x, z, feet) {
    let best = null;
    const cand = (y) => {
      if (y != null && near(y, feet) && (best == null || y > best)) best = y;
    };
    // tàu + khe giữa mép sân ga và sàn toa ở cửa đang mở (bậc lên tàu)
    if (feet < PLAT_Y + 3 && feet > RAIL_Y - 2 && (inTrain(x, z) || inDoorway(x, z))) cand(PLAT_Y);
    for (let i = 0; i < MST.length; i++) {
      const b = stBox[i];
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      const st = MST[i];
      if (feet < PLAT_Y + 3.5) {
        m1Lat(x, z, st.sA - 1, st.sB + 1, _l);
        // sàn sân ga lùi 0.34 m khỏi tường sau + tường hai đầu sảnh (bán kính người 0.3): chạy vào tường không thò camera qua lớp gạch
        if (_l.s >= st.sA + 0.34 && _l.s <= st.sB - 0.34 && _l.lat >= LAT_EDGE - 0.02 && _l.lat <= LAT_BACK - 0.34) cand(PLAT_Y);
      }
      const L = fL(st.F, x, z);
      cand(stairY(st, L.u, L.v));
      if (feet > CONC_Y - 3 && cellAt(st.G, L.u, L.v) == 1) cand(CONC_Y);
    }
    for (const E of elevs) {
      const q = kioskL(E.k, x, z);
      if (Math.abs(q.b) > KIOSK.b + 0.2 || q.a < KIOSK.a0 - 0.2 || q.a > KIOSK.a1 + 0.4 + E.k.apron + E.k.steps.length * 0.32) continue;
      if (q.a > SHAFT.a0 && q.a < SHAFT.a1 + 0.08 && Math.abs(q.b) < SHAFT.b) cand(E.y);
      else if (q.a >= SHAFT.a1 && q.a <= KIOSK.a1 + 0.05 && Math.abs(q.b) < KIOSK.b) cand(E.k.fy);
      else if (q.a > KIOSK.a1 && Math.abs(q.b) < KIOSK.doorW / 2 + 0.6) {
        if (q.a <= KIOSK.a1 + E.k.apron) cand(E.k.fy);
        else for (const s of E.k.steps) if (q.a >= s.a0 && q.a < s.a1 + 1e-6) cand(s.y);
      }
    }
    return best;
  }
  function blockAt(x, z, feet) {
    // tàu: ra / vào chỉ qua cửa đang mở
    if (feet < PLAT_Y + 2.5 && feet > RAIL_Y - 2) {
      const it = !!inTrain(x, z);
      if (it != playerInTrain && !inDoorway(x, z)) {
        if (playerInTrain) return true;
        if (it) return true;
      }
      if (!playerInTrain && !it) {
        // cửa chắn sân ga: không bước xuống đường ray
        for (let i = 0; i < MST.length; i++) {
          const b = stBox[i];
          if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
          const st = MST[i];
          m1Lat(x, z, st.sA - 1, st.sB + 1, _l);
          if (_l.s > st.sA - 0.5 && _l.s < st.sB + 0.5 && _l.lat < LAT_PSD + 0.28) {
            if (!(T.door > 0.85 && T.st == i && T.phase && T.phase.kind == 'dwell' && inDoorway(x, z))) return true;
          }
          // đầu sân ga: hàng rào
          if (_l.lat > LAT_PSD && (_l.s < st.pA || _l.s > st.pB)) return true;
        }
      }
    }
    // thang máy
    for (const E of elevs) {
      const q = kioskL(E.k, x, z);
      if (q.a < SHAFT.a0 - 0.3 || q.a > SHAFT.a1 + 1.2 || Math.abs(q.b) > SHAFT.b + 0.3) continue;
      const inCab = q.a < SHAFT.a1 + 0.05 && Math.abs(q.b) < SHAFT.b;
      if (inCab != E.playerIn) {
        const atLevel = Math.abs(E.y - feet) < 0.35 && E.state != 'move';
        if (!(atLevel && E.door > 0.85)) return true;
      }
    }
    return false;
  }
  const zone = {
    dry: true,
    floor: (x, z, feet) => floorAt(x, z, feet),
    ceil: () => 1e9,
    block: (x, z, feet) => blockAt(x, z, feet),
    surf(x, z, g) {
      if (g < CONC_Y + 0.5 && g > RAIL_Y - 1) {
        for (const b of stBox) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return 'stone';
        if (inTrain(x, z)) return 'stone';
      }
      for (const E of elevs) if (Math.abs(g - E.k.fy) < 0.05 && Math.hypot(x - E.k.x, z - E.k.z) < 6) return 'stone';
      return null;
    },
  };
  // cột / ghế / tủ soát vé dưới ga: chỉ chặn ở tầng của nó (walk.js: circle không có `top` chặn mọi độ cao trên y − 2.5,
  // tức cả xe / người trên mặt đường ngay phía trên ga, vd. đường vòng Núi Mây trên ga Bản Mây)
  for (const c of circles) if (c.top == null) c.top = c.y + 4;
  if (walker) walker.addStatic({ segs, circles, zones: [zone] });
  /* Vách / lan can vật dựng trên mặt đất (cầu tàu, bãi tắm...) thường không có `bot` -> walk.js chặn ở MỌI độ cao dưới `top`,
   * kể cả sân ga / sảnh / trong toa tàu ngầm sâu 20–30 m bên dưới. Không sửa các module đó: bọc walker.setProps, gán `bot`
   * (trên trần sảnh ngầm) cho đoạn nào nằm trên khu công trình ngầm (ô lưới 4 m quanh tuyến, sảnh, kiốt). */
  if (walker && walker.setProps) {
    const GC = 4,
      BOT = CONC_Y + CONC_H + 2,
      cells = new Map(), // ô -> bot thấp nhất cần gán
      mark = (x, z, r, b = BOT) => {
        for (let i = Math.floor((x - r) / GC); i <= Math.floor((x + r) / GC); i++)
          for (let j = Math.floor((z - r) / GC); j <= Math.floor((z + r) / GC); j++) {
            const key = i + ',' + j;
            cells.set(key, Math.min(cells.get(key) ?? 1e9, b));
          }
      };
    for (let s = 0; s <= M1.L; s += 2) {
      const p = m1At(s);
      mark(p.x, p.z, TUBE_R + 4);
    }
    for (const b of stBox) for (let x = b.x0; x <= b.x1 + GC; x += GC) for (let z = b.z0; z <= b.z1 + GC; z += GC) mark(Math.min(x, b.x1), Math.min(z, b.z1), 4);
    for (const st of MST) for (const k of st.exits) mark(k.x, k.z, 9, k.fy - 1.5); // giếng thang máy: cabin đi từ sảnh lên tới sàn kiốt
    const botOf = (s) => {
      let b = 1e9;
      const n = Math.max(1, Math.ceil(Math.hypot(s.bx - s.ax, s.bz - s.az) / 2));
      for (let i = 0; i <= n; i++) {
        const c = cells.get(Math.floor((s.ax + ((s.bx - s.ax) * i) / n) / GC) + ',' + Math.floor((s.az + ((s.bz - s.az) * i) / n) / GC));
        if (c != null) b = Math.min(b, c);
      }
      return b < 1e9 ? b : null;
    };
    const setProps0 = walker.setProps;
    walker.setProps = (o = {}) => setProps0({ ...o, segs: (o.segs || []).map((s) => {
          if (s.bot != null) return s;
          const b = botOf(s);
          return b == null ? s : { ...s, bot: b };
        }) });
  }

  /* ================= vùng (regions.js) ================= */
  const R = PLAN_REGIONS.metro;
  const reg = registerRegion({ name: 'metro', center: R.center, radius: R.radius, top: R.top, bottom: R.bottom, occlude: false, farEvery: 4 });

  /* ================= âm thanh (trạng thái cho src/audio/metroSound.js) ================= */
  const audio = { train: { x: 0, y: 0, z: 0, v: 0, door: 0, inside: false, brake: 0 }, under: 0, ann: [], annId: 0, elev: null, chime: 0 };
  let lastPhase = null,
    lastAnnT = -1;
  function announce(text, kind = 'info') {
    audio.ann.push({ id: ++audio.annId, text, kind });
    if (audio.ann.length > 4) audio.ann.shift();
  }

  /* ================= cập nhật mỗi khung ================= */
  let under = false,
    hideWater = false,
    deep = false;
  /* Không vẽ ngoài trời khi ở sâu dưới đất. regions.js (registerPortal) đã ẩn phần lớn vùng ở xa, nhưng giữ các nhóm gốc lớn
   * (thảm thực vật, địa hình > 1200 m) và vùng có máy quay nằm trong khung bao — ở ga Hoàng Hôn vẫn còn ~11 triệu tam giác
   * của đảo chính bị vẽ rồi bị vách ga che hết. Ở đây ẩn các nhóm gốc ngoài trời CHỈ trong lúc renderer.render() chạy
   * (scene.onBeforeRender -> onAfterRender), trả lại đúng `visible` cũ ngay sau đó: không đụng trạng thái của module khác.
   * Nhóm có đèn bên trong thì giữ (đổi số đèn = biên dịch lại mọi shader). */
  {
    const keep = new Set([root, ...kiosks]), // cabin thang máy nằm trong nhóm kiốt
      lit = new Map(),
      hid = [],
      B0 = scene.onBeforeRender,
      A0 = scene.onAfterRender;
    let litT = 0;
    scene.onBeforeRender = function (...a) {
      B0.apply(this, a);
      if (!deep) return;
      if (++litT > 240) ((litT = 0), lit.clear()); // nhóm có thể được gắn thêm đèn sau (stageAdd)
      for (const c of scene.children) {
        if (!c.visible || keep.has(c) || c.isLight || c.isCamera) continue;
        let L = lit.get(c);
        if (L === undefined) {
          L = false;
          c.traverse((o) => o.isLight && (L = true));
          lit.set(c, L);
        }
        if (L) continue;
        c.visible = false;
        hid.push(c);
      }
    };
    scene.onAfterRender = function (...a) {
      for (const c of hid) c.visible = true;
      hid.length = 0;
      A0.apply(this, a);
    };
  }
  const lampOrder = lamps.map((_, i) => i),
    dist2 = new Float32Array(lamps.length + 8);
  const yawOf = (p) => Math.atan2(p.tz, p.tx);
  function placeTrain() {
    for (let c = 0; c < cars.length; c++) {
      const car = cars[c],
        sC = T.s + car.off,
        a = m1At(sC + CAR.bog),
        b = m1At(sC - CAR.bog);
      let tx = a.x - b.x,
        tz = a.z - b.z;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      const x = (a.x + b.x) / 2,
        z = (a.z + b.z) / 2;
      car.pose.x = x;
      car.pose.z = z;
      car.pose.tx = tx;
      car.pose.tz = tz;
      car.g.position.set(x, RAIL_Y, z);
      car.g.rotation.set(0, Math.atan2(-tz, tx), 0);
      // lá cửa bên trái (cục bộ z âm = lat +) mở khi đỗ
      for (const L of car.leaves) {
        const op = L.sd < 0 ? T.door : 0;
        L.g.position.x = L.d + L.e * op * (CAR.doorW / 2 - 0.02);
        L.g.position.z = L.sd * (CAR.W / 2 + 0.03 + op * 0.04);
      }
    }
    for (let c = 0; c < bellows.length; c++) {
      const A = cars[c].pose,
        B = cars[c + 1].pose;
      const ex = A.x + A.tx * (CAR.L / 2),
        ez = A.z + A.tz * (CAR.L / 2),
        fx = B.x - B.tx * (CAR.L / 2),
        fz = B.z - B.tz * (CAR.L / 2);
      bellows[c].position.set((ex + fx) / 2, RAIL_Y, (ez + fz) / 2);
      bellows[c].rotation.set(0, Math.atan2(-(fz - ez), fx - ex || 1e-6), 0);
    }
  }
  function updateElev(E, dt, P, feet, walking) {
    const q = kioskL(E.k, P.x, P.z);
    E.playerIn = walking && q.a > SHAFT.a0 && q.a < SHAFT.a1 + 0.05 && Math.abs(q.b) < SHAFT.b && Math.abs(feet - E.y) < 1.2;
    // người chờ ở tầng nào (trong 4 m trước cửa, cùng cao độ)
    let call = -1;
    if (walking && !E.playerIn && q.a > SHAFT.a1 - 0.2 && q.a < SHAFT.a1 + 4.5 && Math.abs(q.b) < 3)
      for (let i = 0; i < 2; i++) if (Math.abs(feet - E.land[i]) < 1) call = i;
    E.t += dt;
    const VMAX = 4,
      ACC = 1.3;
    switch (E.state) {
      case 'closed':
        E.door = Math.max(0, E.door - dt / 1.2);
        if (call >= 0) {
          if (call == E.at) ((E.state = 'open'), (E.t = 0));
          else ((E.target = call), (E.state = 'move'), (E.t = 0));
        } else if (E.playerIn && E.door <= 0 && E.t > 0.4) ((E.target = 1 - E.at), (E.state = 'move'), (E.t = 0));
        break;
      case 'open':
        E.door = Math.min(1, E.door + dt / 1.2);
        if (E.playerIn) {
          if (E.t > 2.5) ((E.state = 'closing'), (E.t = 0));
        } else if (call >= 0) E.t = 0;
        else if (E.t > 5) ((E.state = 'closing'), (E.t = 0));
        break;
      case 'closing':
        E.door = Math.max(0, E.door - dt / 1.2);
        if (E.door <= 0) {
          E.state = 'closed';
          E.t = 0;
          if (E.playerIn) ((E.target = 1 - E.at), (E.state = 'move'));
        }
        break;
      case 'move': {
        E.door = 0;
        E.at = -1;
        const goal = E.land[E.target],
          d = goal - E.y,
          sgn = Math.sign(d),
          vStop = Math.sqrt(2 * ACC * Math.abs(d));
        E.v = sgn * Math.min(VMAX, vStop, Math.abs(E.v) + ACC * dt);
        E.y += E.v * dt;
        if (Math.abs(goal - E.y) < 0.01 || Math.sign(goal - E.y) != sgn) {
          E.y = goal;
          E.v = 0;
          E.at = E.target;
          E.state = 'open';
          E.t = 0;
          audio.chime++;
        }
        break;
      }
    }
    if (E.state == 'move' && E.playerIn && walker) {
      // chở người: máy quay đi theo sàn cabin (walker bám sàn qua zone.floor; bù thêm để không trễ)
    }
    E.cab.position.y = E.y;
    for (const L of E.cabLeaves) L.m.position.set(SHAFT.a1 - 0.04, 0, L.e * (0.28 + E.door * 0.52));
    for (const L of E.landLeaves) {
      const here = E.at >= 0 && Math.abs(E.land[E.at] - L.y) < 0.1,
        op = here ? E.door : 0,
        c = kioskW(E.k, SHAFT.a1 + 0.05, L.e * (0.28 + op * 0.52));
      L.m.position.set(c.x, L.y, c.z);
    }
    const lamp = lamps[E.lampI];
    lamp.x = E.k.x;
    lamp.z = E.k.z;
    lamp.y = E.y + 2.2;
  }
  function drawPIDS(p, now) {
    const st = MST[p.st],
      e = etaAt(now, p.st);
    const dest = e.dir > 0 ? MST[MST.length - 1].short : MST[0].short;
    const here = T.phase && T.phase.kind == 'dwell' && T.st == p.st;
    const m = Math.ceil(e.eta / 60);
    const txt = here ? 'Tàu đang dừng · ' + dest : e.eta < 50 ? 'Tàu sắp vào ga · ' + dest : `${m} phút · ${dest}`;
    if (txt == p.last) return;
    p.last = txt;
    const x = p.tex.userData.ctx;
    x.fillStyle = '#030507';
    x.fillRect(0, 0, 512, 128);
    x.fillStyle = '#ffb347';
    x.font = 'bold 30px "Segoe UI", Arial, sans-serif';
    x.textBaseline = 'middle';
    x.textAlign = 'left';
    x.fillText('M1 · ' + st.short, 16, 32);
    x.fillStyle = '#ffd690';
    x.font = 'bold 40px "Segoe UI", Arial, sans-serif';
    x.fillText(txt, 16, 88);
    p.tex.needsUpdate = true;
  }
  const _up = new THREE.Vector3(0, 1, 0);
  let pidsT = 0;
  function update(dt) {
    tClock += dt;
    const P = cam.position,
      walking = !!(walker && walker.active),
      feet = P.y - 1.7;
    // ---- tàu: vị trí theo lịch, chở người trong toa ----
    const before = playerInTrain && walking ? inTrain(P.x, P.z, 0.3) : null;
    const prevYaw = before ? yawOf(cars[before.c].pose) : 0;
    trainAt(tClock, _o);
    T.s = _o.s;
    T.v = _o.v;
    T.door = _o.door;
    T.st = _o.st;
    T.dir = _o.dir;
    T.phase = _o.phase;
    placeTrain();
    if (before) {
      const p = cars[before.c].pose;
      P.x = p.x + p.tx * before.lx + p.tz * before.ly;
      P.z = p.z + p.tz * before.lx - p.tx * before.ly;
      const dy = yawOf(p) - prevYaw;
      if (Math.abs(dy) > 1e-6 && Math.abs(dy) < 0.5) cam.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(_up, -dy));
    }
    playerInTrain = walking && feet < PLAT_Y + 1.5 && feet > RAIL_Y - 1 && !!inTrain(P.x, P.z);
    // cửa đang đóng mà người đứng giữa khe cửa: đẩy ra sân ga
    if (walking && !playerInTrain && T.door > 0 && T.door < 0.85 && feet < PLAT_Y + 1) {
      const st = MST[T.st];
      m1Lat(P.x, P.z, st.sA, st.sB, _l);
      if (_l.lat < LAT_PSD + 0.3 && _l.s > st.sA && _l.s < st.sB) {
        const p = m1At(_l.s);
        P.x = p.x + p.nx * (LAT_PSD + 0.6);
        P.z = p.z + p.nz * (LAT_PSD + 0.6);
      }
    }
    // biển điểm đến
    const destName = T.dir > 0 ? MST[MST.length - 1].short : MST[0].short;
    if (destName != drawDest.last) ((drawDest.last = destName), drawDest(destName));
    // cửa chắn: mở theo cửa tàu ở ga đang đỗ
    for (let i = 0; i < MST.length; i++) setPSD(i, T.phase.kind == 'dwell' && T.st == i ? T.door : 0);
    // ---- thang máy ----
    for (const E of elevs) updateElev(E, dt, P, walking ? feet : -1e9, walking);
    // ---- dưới đất? ----
    const gY = groundY(P.x, P.z);
    under = walking && P.y < gY - 3 && P.y < 0;
    hideWater = under && P.y < -6;
    if (hideWater && water) water.visible = false;
    // sâu từ sảnh trên trở xuống (cửa thang máy đã khép sau lưng): không chỗ nào nhìn ra ngoài trời
    deep = under && feet < CONC_Y + 2.5;
    let nearCab = null,
      nd = 1e9;
    for (const E of elevs) {
      const d = Math.hypot(P.x - E.k.x, P.z - E.k.z);
      if (d < nd) ((nd = d), (nearCab = E));
    }
    // cabin: ánh sáng ngầm theo độ sâu của cabin gần nhất
    if (nearCab) MU.uCab.value = sm(nearCab.k.fy - 0.5, nearCab.k.fy - 4, nearCab.y);
    root.visible = under || (nearCab && nd < 6 && nearCab.y < nearCab.k.fy - 0.5);
    if (root.visible) {
      m1Lat(P.x, P.z, 0, M1.L, _l);
      const camS = _l.s,
        onLine = Math.abs(_l.lat) < 80;
      for (const c of chunks) c.g.visible = under && onLine && camS > c.s0 - 330 && camS < c.s1 + 330;
      for (const s of stG) s.g.visible = Math.hypot(P.x - s.st.F.ox, P.z - s.st.F.oz) < 360;
      for (const E of elevs) E.sg.visible = Math.hypot(P.x - E.k.x, P.z - E.k.z) < 120;
      const tp = cars[1].pose;
      train.visible = Math.hypot(P.x - tp.x, P.z - tp.z) < 420;
      sleeperIM.visible = psdGl.visible = psdFr.visible = true;
      for (const m of tunInst) m.visible = under;
      // đèn: chọn NL đèn gần nhất (thêm đèn trong toa)
      const L = lamps.length;
      for (let i = 0; i < L; i++) {
        const q = lamps[i];
        dist2[i] = (q.x - P.x) ** 2 + (q.y - P.y) ** 2 + (q.z - P.z) ** 2;
      }
      lampOrder.sort((a, b) => dist2[a] - dist2[b]);
      let k = 0;
      // đèn trong toa (2 mỗi toa) khi tàu gần
      for (const car of cars) {
        if (k >= 6) break;
        const d = Math.hypot(car.pose.x - P.x, car.pose.z - P.z);
        if (d > 60) continue;
        for (const e of [-4.5, 4.5]) {
          MU.uL.value[k].set(car.pose.x + car.pose.tx * e, PLAT_Y + 2.1, car.pose.z + car.pose.tz * e);
          MU.uLk.value[k] = 0.8;
          k++;
        }
      }
      for (let i = 0; k < NL && i < L; i++, k++) {
        const q = lamps[lampOrder[i]];
        MU.uL.value[k].set(q.x, q.y, q.z);
        MU.uLk.value[k] = q.k;
      }
      for (; k < NL; k++) (MU.uL.value[k].set(0, -999, 0), (MU.uLk.value[k] = 0));
      // bảng giờ tàu (mỗi giây)
      pidsT -= dt;
      if (pidsT <= 0) {
        pidsT = 1;
        for (const p of pids) if (Math.hypot(P.x - MST[p.st].F.ox, P.z - MST[p.st].F.oz) < 120) drawPIDS(p, tClock);
      }
    }
    // bù độ phơi sáng: dưới đất sáng như nhau ngày / đêm
    if (renderer) MU.uGain.value = Math.min(3, 0.62 / Math.max(0.2, renderer.toneMappingExposure));
    // ---- âm thanh + loa ----
    const mid = cars[1].pose;
    audio.train.x = mid.x;
    audio.train.y = RAIL_Y + 1.5;
    audio.train.z = mid.z;
    audio.train.v = T.v;
    audio.train.door = T.door;
    audio.train.inside = playerInTrain;
    audio.train.brake = T.phase.kind == 'move' && _o.left < 14 ? 1 : 0;
    audio.under = under ? 1 : 0;
    audio.elev = nearCab && nd < 4 ? { y: nearCab.y, v: nearCab.v, door: nearCab.door, x: nearCab.k.x, z: nearCab.k.z, inside: nearCab.playerIn } : null;
    if (lastPhase != T.phase) {
      const ph = T.phase,
        nearSt = (i) => Math.hypot(P.x - MST[i].F.ox, P.z - MST[i].F.oz) < 120 && under;
      if (ph.kind == 'dwell') {
        const st = MST[ph.st],
          dest = ph.dir > 0 ? MST[MST.length - 1].short : MST[0].short;
        if (playerInTrain) announce(`Ga ${st.short}. ${st.first || st.last ? 'Ga cuối. Mời quý khách xuống tàu.' : 'Cửa bên trái.'}`, 'arrive');
        else if (nearSt(ph.st)) announce(`Tàu đi ${dest} đang dừng tại ga ${st.short}.`, 'platform');
      } else if (ph.kind == 'move') {
        const st = MST[ph.st];
        if (playerInTrain) announce(`Cửa đang đóng. Ga tiếp theo: ${st.short}.`, 'depart');
      }
      lastPhase = ph;
    }
    // sắp vào ga (còn ~25 s): loa sân ga
    if (T.phase.kind == 'move' && _o.left < 25 && lastAnnT != T.phase.t0) {
      lastAnnT = T.phase.t0;
      const st = MST[T.phase.st],
        dest = T.phase.dir > 0 ? MST[MST.length - 1].short : MST[0].short;
      if (playerInTrain) announce(`Ga sắp tới: ${st.short}.`, 'next');
      else if (under && Math.hypot(P.x - st.F.ox, P.z - st.F.oz) < 120) announce(`Tàu đi ${dest} sắp vào ga. Xin đứng sau cửa chắn.`, 'platform');
    }
  }
  reg.update = (dt) => update(dt);
  void _v;
  void tunInst;

  function dispose() {
    scene.remove(root);
    for (const k of kiosks) scene.remove(k);
    root.traverse((o) => o.isMesh && o.geometry.dispose());
    for (const m of mats) m.dispose();
  }
  return {
    group: root,
    kiosks,
    zones: [zone],
    colliders: { segs, circles },
    update,
    dispose,
    elevs,
    lamps,
    train: { cars, T, inTrain, get playerIn() { return playerInTrain; } },
    floorAt,
    blockAt,
    audio: () => audio,
    get under() {
      return under;
    },
    get hideWater() {
      return hideWater;
    },
    /** (kiểm thử) đặt đồng hồ lịch chạy */
    setClock: (t) => (tClock = t),
    get clock() {
      return tClock;
    },
  };
}
