/* Sảnh Ga Hoàng Hôn: nhà ga đá xây cắt vào sườn đồi phía nam sân ga (stationhallsite.js), mặt trước ba ô cửa lớn mở thẳng ra
 * sân ga, cửa sau là cửa vòm của hầm nhánh đi bộ từ hầm chính (tunnel.js: hầm nhánh xuống ga kết thúc trong bề dày tường sau).
 *  - Tường đá khối Sandstone Blocks 05 (tường chắn đất phía sườn đồi nâng cao hơn mặt đất 0.3 m), bó nền + mũ tường + lanh tô
 *    Large Sandstone Blocks 01, sàn gạch Terracotta Floor Tiles, trần bê tông Rough Concrete, mái phủ sỏi Gravel Stones,
 *    ốp chân tường + quầy vé + ghế chờ Teak Veneer, khung sắt Metal 032; biển tên ga trên mặt tiền + trên lan can mái (chữ canvas),
 *    bảng giờ tàu, biển chỉ hướng men trắng chữ xanh trong sảnh và trong hầm (ngã ba hầm chính, ngã ba hầm cáp, cửa sảnh).
 *  - Ánh sáng trong sảnh: ánh trời hắt vào từ dãy cửa trước + 4 đèn trần (tính trong shader, chỉ bề mặt trong nhà), đèn trần tự
 *    phát sáng; ban đêm sáng hơn.
 *  - Va chạm: tường (chừa cửa), quầy vé, ghế; vùng sàn: trong nhà + ngưỡng cửa = mặt sân ga; trên mái = mặt sỏi.
 *  - Đường ngang ray × đường bắc (levelcrossing.js) dựng cùng module này (cùng vùng ga). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HALL } from './stationhallsite.js';
import { PAX_CYCLE } from './railsite.js';
import { BRANCH, SUMMIT, TUNNEL, tunnelFloor } from './route.js';
import { CJ_T } from './cableroute.js';
import { branchPath, tunnelLight } from './tunnel.js';
import { PLAT, TERRAIN_HOLES, hAt } from './terrain.js';
import { boxUV, matte, pbrMat } from './props.js';
import { addGrime } from './groundgrime.js';
import { registerRegion } from './regions.js';
import { EXTRA_LINES, EXTRA_MARKS } from './mapextra.js';
import { addLevelCrossing } from './levelcrossing.js';

const H = HALL,
  F = H.floor,
  T = H.T,
  yC = F + H.inH, // trần
  yR = yC + H.slab, // mặt mái
  THW = TUNNEL.W / 2, // nửa rộng lòng hầm
  TWALL = 2.2; // tường đứng hầm trước khi vào vòm

/* ---------------- ánh sáng trong sảnh (chỉ bề mặt trong nhà) ---------------- */
const FILL = {
  uHo: { value: new THREE.Vector3(H.cx, F, H.cz) },
  uHs: { value: new THREE.Vector3((H.x1 - H.x0) / 2 - T + 0.02, H.inH + 0.1, (H.z1 - H.z0) / 2 - T + 0.02) },
  uDay: { value: 1 },
  uLamp: { value: 0.5 },
  uLp: { value: [] },
};
const LAMPS = [
  [-3.4, -2.6],
  [3.4, -2.6],
  [-3.4, 3.0],
  [3.4, 3.0],
].map(([dx, dz]) => new THREE.Vector3(H.cx + dx, yC - 0.25, H.cz + dz));
FILL.uLp.value = LAMPS;
function hallFill(mat) {
  const prev = mat.onBeforeCompile,
    prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, FILL);
    sh.vertexShader =
      'varying vec3 vHW;\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 hw=vec4(transformed,1.);
#ifdef USE_INSTANCING
hw=instanceMatrix*hw;
#endif
vHW=(modelMatrix*hw).xyz;}`,
      );
    sh.fragmentShader =
      'varying vec3 vHW;uniform vec3 uHo,uHs,uLp[4];uniform float uDay,uLamp;\n' +
      sh.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{vec3 lp=vHW-uHo;
 if(abs(lp.x)<uHs.x&&abs(lp.z)<uHs.z&&lp.y>-.3&&lp.y<uHs.y){
  vec3 wn=inverseTransformDirection(normal,viewMatrix);
  // trong nhà: ánh trời trực tiếp + bầu trời bị mái che -> giảm; ánh hắt từ dãy cửa phía bắc (z nhỏ) nhạt dần vào trong
  float fr=exp(-(lp.z+uHs.z)/3.2);
  reflectedLight.indirectDiffuse*=.45+.35*fr;reflectedLight.indirectSpecular*=.5;
  vec3 dayC=vec3(.86,.88,.92)*(.22+.85*fr)*(.8+.2*wn.y)*uDay;
  vec3 acc=vec3(0.);
  for(int i=0;i<4;i++){vec3 L=uLp[i]-vHW;float d2=dot(L,L);float nl=max(dot(wn,L*inversesqrt(d2)),0.)*.75+.25;acc+=nl/(1.+d2*.16);}
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*(dayC*.5+vec3(1.,.83,.62)*acc*uLamp);
 }}`,
      );
  };
  mat.customProgramCacheKey = () => prevKey + '_hhfill';
  return mat;
}

/* ---------------- chữ canvas ---------------- */
const FONT = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
/** biển men trắng ngà viền + chữ xanh lam, mũi tên (rows: [{ text, sub, dir: -1 trái / 1 phải / 0 / 2 lên }]) */
function enamelTex(rows, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    blue = '#1d3f73';
  g.fillStyle = '#efece2';
  g.fillRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.62);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(90,70,40,.2)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  const b = h * 0.05;
  g.strokeStyle = blue;
  g.lineWidth = b * 0.7;
  g.strokeRect(b, b, w - 2 * b, h - 2 * b);
  const rh = (h - 4 * b) / rows.length;
  rows.forEach((r, i) => {
    const y0 = 2 * b + i * rh,
      cy = y0 + rh * (r.sub ? 0.4 : 0.5),
      aw = rh * 0.62;
    if (i) {
      g.fillStyle = blue;
      g.fillRect(2 * b, y0 - b * 0.15, w - 4 * b, b * 0.3);
    }
    if (r.dir) {
      const left = r.dir < 0,
        ax = left ? 2.4 * b + aw * 0.5 : w - 2.4 * b - aw * 0.5;
      g.save();
      g.translate(ax, cy);
      g.rotate(r.dir == 2 ? -Math.PI / 2 : left ? Math.PI : 0);
      g.fillStyle = blue;
      g.beginPath();
      g.moveTo(aw * 0.5, 0);
      g.lineTo(aw * 0.02, -aw * 0.42);
      g.lineTo(aw * 0.02, -aw * 0.16);
      g.lineTo(-aw * 0.5, -aw * 0.16);
      g.lineTo(-aw * 0.5, aw * 0.16);
      g.lineTo(aw * 0.02, aw * 0.16);
      g.lineTo(aw * 0.02, aw * 0.42);
      g.closePath();
      g.fill();
      g.restore();
    }
    const side = r.dir ? (r.dir < 0 ? 1 : -1) : 0,
      tx = w / 2 + side * aw * 0.45,
      mw = w - 4 * b - (r.dir ? aw * 1.3 : 0);
    g.fillStyle = blue;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(rh * (r.sub ? 0.4 : 0.44))}px ${FONT}`;
    g.fillText(r.text, tx, cy, mw);
    if (r.sub) {
      g.font = `500 ${Math.round(rh * 0.2)}px ${FONT}`;
      g.fillText(r.sub, tx, y0 + rh * 0.8, mw);
    }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** biển tên ga: nền xanh lam đậm, chữ trắng hoa, dòng phụ tiếng Anh */
function nameTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#183a66';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e9e4d6';
  g.lineWidth = h * 0.05;
  g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88 - 0);
  g.fillStyle = '#f4f1e8';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(h * 0.46)}px ${FONT}`;
  g.fillText('GA HOÀNG HÔN', w / 2, h * 0.42, w * 0.9);
  g.font = `500 ${Math.round(h * 0.17)}px ${FONT}`;
  g.fillText('Hoàng Hôn Station  ·  Đường sắt Hòn Tây – Bản Mây – Hoàng Hôn', w / 2, h * 0.79, w * 0.9);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** bảng giờ tàu (đèn LED hổ phách trên nền đen) */
function boardTex(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#0c0d0f';
  g.fillRect(0, 0, w, h);
  const amber = '#ffb43a',
    cyc = Math.round(PAX_CYCLE / 60);
  g.fillStyle = amber;
  g.textBaseline = 'middle';
  g.font = `700 ${Math.round(h * 0.13)}px ${FONT}`;
  g.textAlign = 'left';
  g.fillText('GIỜ TÀU ĐI  ·  DEPARTURES', w * 0.04, h * 0.14);
  g.fillRect(w * 0.04, h * 0.25, w * 0.92, h * 0.012);
  const rows = [
    ['Tàu khách 3 toa', 'Bản Mây · Hòn Tây', 'Sân 1'],
    ['Chu kỳ chạy', `~${cyc} phút / chuyến`, ''],
    ['Đỗ tại ga', '50 giây', ''],
  ];
  g.font = `500 ${Math.round(h * 0.11)}px ${FONT}`;
  rows.forEach((r, i) => {
    const y = h * (0.4 + i * 0.19);
    g.textAlign = 'left';
    g.fillText(r[0], w * 0.04, y, w * 0.34);
    g.fillText(r[1], w * 0.4, y, w * 0.42);
    g.textAlign = 'right';
    g.fillText(r[2], w * 0.96, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------------- tường: hình phẳng có lỗ, ép dày ---------------- */
/** tường trong mặt phẳng (u ngang, v đứng) với lỗ; trả geometry cục bộ (u -> x, v -> y, dày theo +z 0..T) */
function wallGeo(len, v0, v1, holes, depth = T) {
  const sh = new THREE.Shape();
  sh.moveTo(0, v0);
  sh.lineTo(len, v0);
  sh.lineTo(len, v1);
  sh.lineTo(0, v1);
  sh.closePath();
  for (const pts of holes) {
    const p = new THREE.Path();
    p.moveTo(pts[0][0], pts[0][1]);
    for (const q of pts.slice(1)) p.lineTo(q[0], q[1]);
    p.closePath();
    sh.holes.push(p);
  }
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 1 });
  return g;
}
/** tường có mép trên lượn theo mặt đất (u: toạ độ dọc tường, top(u)) */
function wallTopGeo(len, v0, topAt, depth = T, n = 14) {
  const sh = new THREE.Shape();
  sh.moveTo(0, v0);
  sh.lineTo(len, v0);
  for (let i = n; i >= 0; i--) sh.lineTo((len * i) / n, topAt((len * i) / n));
  sh.closePath();
  return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
}
const rectHole = (u0, u1, v0, v1) => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];
/** lỗ vòm theo mặt cắt hầm (tâm u = c) */
function archHole(c) {
  const P = [
    [c - THW, 0],
    [c + THW, 0],
    [c + THW, TWALL],
  ];
  for (let i = 1; i < 16; i++) {
    const a = (i / 16) * Math.PI;
    P.push([c + Math.cos(a) * THW, TWALL + Math.sin(a) * THW]);
  }
  P.push([c - THW, TWALL]);
  return P;
}

export function addStationHall(scene, { walker = null } = {}) {
  const group = new THREE.Group();
  group.name = 'stationHall';
  const detail = new THREE.Group();
  const S = 1024;
  const P = { wall: [], trim: [], floor: [], ceil: [], roof: [], wood: [], iron: [], plaster: [] };
  const box = (arr, x0, x1, y0, y1, z0, z1, uv = 1) => arr.push(boxUV(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), uv));

  /* mặt đất quanh tường (để nâng tường chắn đất cao hơn đất 0.3 m) */
  const gAt = (x, z) => hAt(x, z);
  const yPar = yR + H.parapet;
  const sideTop = (x) => (u) => Math.max(yPar, gAt(x, H.z0 + u) + 0.3, gAt(x + (x < H.cx ? -0.6 : 0.6), H.z0 + u) + 0.3) - F;
  let rearTop = yPar;
  for (let x = H.x0; x <= H.x1; x += 0.5) rearTop = Math.max(rearTop, gAt(x, H.z1 + 0.3) + 0.3, gAt(x, H.z1 + 0.9) + 0.3);
  const V0 = -0.7; // chân tường (dưới sàn)

  /* tường trước: 3 ô cửa */
  {
    const holes = H.fronts.map((f) => rectHole(f.x - f.hw - H.x0, f.x + f.hw - H.x0, 0, f.h));
    const g = wallGeo(H.x1 - H.x0, V0, yPar - F, holes);
    g.translate(H.x0, F, H.z0);
    P.wall.push(g);
    // lanh tô đá trên mỗi cửa + bậu ngưỡng
    for (const f of H.fronts) {
      box(P.trim, f.x - f.hw - 0.25, f.x + f.hw + 0.25, F + f.h, F + f.h + 0.38, H.z0 - 0.06, H.z0 + T + 0.02);
      box(P.trim, f.x - f.hw, f.x + f.hw, F - 0.12, F + 0.004, H.z0 - 0.02, H.z0 + T + 0.02);
    }
    // mũ tường (đá) trên lan can mái mặt trước, gờ chỉ ngang dưới biển tên
    box(P.trim, H.x0 - 0.06, H.x1 + 0.06, yPar, yPar + 0.1, H.z0 - 0.06, H.z0 + T + 0.06);
  }
  /* tường sau: cửa vòm hầm */
  {
    const g = wallGeo(H.x1 - H.x0, V0, rearTop - F, [archHole(H.tunX - H.x0)]);
    g.translate(H.x0, F, H.z1 - T);
    P.wall.push(g);
    // vòng đá cuốn quanh cửa vòm (mặt trong sảnh)
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI,
        r = THW + 0.24,
        b = new THREE.BoxGeometry(0.42, i == 5 ? 0.7 : 0.5, 0.14);
      b.rotateZ(a - Math.PI / 2);
      b.translate(H.tunX + Math.cos(a) * r, F + TWALL + Math.sin(a) * r, H.z1 - T - 0.06);
      P.trim.push(boxUV(b, 1));
    }
    for (const sd of [-1, 1]) box(P.trim, H.tunX + sd * (THW + 0.24) - 0.21, H.tunX + sd * (THW + 0.24) + 0.21, F, F + TWALL, H.z1 - T - 0.13, H.z1 - T + 0.01);
    box(P.trim, H.tunX - THW, H.tunX + THW, F - 0.12, F + 0.004, H.z1 - T - 0.02, H.z1 + 0.02);
  }
  /* tường hai bên (mép trên theo mặt đất sườn đồi) */
  for (const sd of [-1, 1]) {
    const x = sd < 0 ? H.x0 : H.x1,
      g = wallTopGeo(H.z1 - H.z0, V0, sideTop(x));
    // u -> z, dày -> x
    g.rotateY(-Math.PI / 2);
    g.translate(sd < 0 ? H.x0 + T : H.x1, F, H.z0);
    P.wall.push(g);
  }
  /* bó nền đá (lộ phía sân ga) */
  box(P.trim, H.x0 - 0.05, H.x1 + 0.05, F - 0.7, F - 0.1, H.z0 - 0.05, H.z0 + 0.3);

  /* sàn, trần, mái */
  const ix0 = H.x0 + T,
    ix1 = H.x1 - T,
    iz0 = H.z0 + T,
    iz1 = H.z1 - T;
  box(P.floor, ix0, ix1, F - 0.3, F, iz0, iz1, 1);
  box(P.ceil, ix0, ix1, yC, yR - 0.06, iz0, iz1, 1);
  box(P.roof, ix0, ix1, yR - 0.06, yR, iz0, iz1, 1);
  // xà trần bê tông ngang (chia ô trần)
  for (const dz of [-2.2, 2.4]) box(P.ceil, ix0, ix1, yC - 0.35, yC, H.cz + dz - 0.18, H.cz + dz + 0.18, 1);
  // ốp gỗ chân tường hai bên + tường sau
  for (const sd of [-1, 1]) {
    const x = sd < 0 ? ix0 : ix1;
    box(P.wood, x - (sd < 0 ? 0 : 0.03), x + (sd < 0 ? 0.03 : 0), F, F + 1.1, iz0, iz1, 1.5);
    box(P.wood, x - (sd < 0 ? 0 : 0.05), x + (sd < 0 ? 0.05 : 0), F + 1.1, F + 1.16, iz0, iz1, 1.5);
  }
  // tường trong trát vữa phía trên ốp gỗ (hai bên)
  for (const sd of [-1, 1]) {
    const x = sd < 0 ? ix0 : ix1;
    box(P.plaster, x - (sd < 0 ? 0 : 0.02), x + (sd < 0 ? 0.02 : 0), F + 1.16, yC - 0.36, iz0 + 0.02, iz1 - 0.02, 0.7);
  }

  /* quầy vé (góc đông bắc, quay mặt ra giữa sảnh) */
  const circles = [],
    segs = [];
  {
    const qx0 = ix1 - 2.3,
      qx1 = ix1,
      qz0 = H.cz - 2.6,
      qz1 = H.cz + 1.8;
    // thân quầy (gỗ) + mặt quầy + kính trên quầy + vách sau
    box(P.wood, qx0, qx0 + 0.55, F, F + 1.05, qz0, qz1, 1.5);
    box(P.wood, qx0 - 0.08, qx0 + 0.6, F + 1.05, F + 1.11, qz0 - 0.04, qz1 + 0.04, 1.5);
    for (const z of [qz0, qz1]) box(P.wood, qx0, qx1, F, F + 2.7, z - 0.05, z + 0.05, 1.5);
    box(P.wood, qx0, qx1, F + 2.7, F + 2.95, qz0 - 0.05, qz1 + 0.05, 1.5);
    for (let z = qz0 + 1.1; z < qz1 - 0.5; z += 1.1) box(P.iron, qx0 + 0.02, qx0 + 0.07, F + 1.11, F + 2.7, z - 0.025, z + 0.025, 1);
    segs.push({ ax: qx0 + 0.28, az: qz0 - 0.05, bx: qx0 + 0.28, bz: qz1 + 0.05, r: 0.32, bot: F - 0.5, top: F + 3 });
    for (const z of [qz0, qz1]) segs.push({ ax: qx0, az: z, bx: qx1, bz: z, r: 0.08, bot: F - 0.5, top: F + 3 });
    // kính
    const gl = new THREE.Mesh(
      new THREE.PlaneGeometry(qz1 - qz0 - 0.1, 1.55).rotateY(Math.PI / 2).translate(qx0 + 0.05, F + 1.9, (qz0 + qz1) / 2),
      new THREE.MeshStandardMaterial({ color: 0x9fb6c0, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    );
    detail.add(gl);
    // biển "Bán vé"
    const tx = enamelTex([{ text: 'Bán vé', sub: 'Tickets · Hòn Tây · Bản Mây' }], 512, 192);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), hallFill(new THREE.MeshStandardMaterial({ map: tx, roughness: 0.45, metalness: 0 })));
    m.rotation.y = -Math.PI / 2;
    m.position.set(qx0 - 0.03, F + 3.3, (qz0 + qz1) / 2);
    detail.add(m);
    box(P.iron, qx0 - 0.02, qx0 + 0.0, F + 2.97, F + 3.63, (qz0 + qz1) / 2 - 0.84, (qz0 + qz1) / 2 + 0.84, 1);
  }
  /* ghế chờ gỗ: hai dãy quay lưng vào nhau (giữa sảnh, phía tây) */
  {
    const bench = (x, z, face) => {
      // face: +1 ngồi nhìn về +z, -1 về -z; dài theo x 2.4 m
      box(P.wood, x - 1.2, x + 1.2, F + 0.42, F + 0.47, z - 0.22, z + 0.22, 1.5);
      box(P.wood, x - 1.2, x + 1.2, F + 0.52, F + 0.92, z - face * 0.24, z - face * 0.2, 1.5);
      for (const e of [-1.05, 0, 1.05]) box(P.iron, x + e - 0.03, x + e + 0.03, F, F + 0.92, z - 0.22, z + 0.22, 1);
      circles.push({ x: x - 0.7, z, r: 0.45, y: F }, { x: x + 0.7, z, r: 0.45, y: F });
    };
    for (const x of [H.cx - 3.6, H.cx - 0.9]) {
      bench(x, H.cz + 0.85, 1);
      bench(x, H.cz + 0.35, -1);
    }
  }

  /* biển: tên ga mặt tiền (dưới mái che sân ga) + trên lan can mái; giờ tàu; chỉ hướng */
  const signMats = [];
  {
    const tx = nameTex(1536, 256),
      m = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.5, metalness: 0, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.04 });
    signMats.push(m);
    for (const [y, w, z] of [
      [F + 3.91, 4.2, H.z0 - 0.035], // giữa lanh tô cửa và mặt dưới mái che sân ga
      [yPar + 0.62, 7.2, H.z0 + 0.12],
    ]) {
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 6), m);
      pl.rotation.y = Math.PI;
      pl.position.set(H.cx, y, z - 0.03);
      detail.add(pl);
      box(P.iron, H.cx - w / 2 - 0.05, H.cx + w / 2 + 0.05, y - w / 12 - 0.05, y + w / 12 + 0.05, z - 0.02, z + 0.02, 1);
    }
    // chân biển trên mái
    for (const dx of [-2.8, 0, 2.8]) box(P.iron, H.cx + dx - 0.04, H.cx + dx + 0.04, yPar + 0.1, yPar + 0.05, H.z0 + 0.08, H.z0 + 0.18, 1);
    for (const dx of [-2.8, 0, 2.8]) box(P.iron, H.cx + dx - 0.04, H.cx + dx + 0.04, yPar, yPar + 0.62, H.z0 + 0.1, H.z0 + 0.16, 1);
  }
  {
    // bảng giờ tàu trên tường sau (phía đông cửa hầm)
    const tx = boardTex(768, 384),
      m = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.6, metalness: 0, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.9 });
    signMats.push(m);
    const bx = (H.tunX + THW + 0.6 + ix1 - 2.4) / 2;
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), m);
    pl.position.set(bx, F + 2.55, iz1 - 0.07);
    pl.rotation.y = Math.PI;
    detail.add(pl);
    box(P.iron, bx - 1.28, bx + 1.28, F + 1.87, F + 3.23, iz1 - 0.06, iz1, 1);
  }
  const tunSigns = new THREE.Group();
  tunSigns.name = 'stationHall-tunnelSigns';
  const enamel = (rows, w, h, x, y, z, yaw, light = hallFill, parent = detail, frames = P.iron) => {
    const tx = enamelTex(rows, 1024, Math.round((1024 * h) / w)),
      m = light(new THREE.MeshStandardMaterial({ map: tx, roughness: 0.42, metalness: 0, envMapIntensity: 0.4 }));
    signMats.push(m);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    pl.position.set(x + Math.sin(yaw) * 0.026, y, z + Math.cos(yaw) * 0.026);
    pl.rotation.y = yaw;
    parent.add(pl);
    const fr = new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.025).rotateY(yaw).translate(x, y, z);
    frames.push(boxUV(fr, 1));
    return pl;
  };
  const yawZ = Math.PI; // mặt biển quay về -z (bắc)
  // cạnh cửa hầm (phía tây, trong sảnh, nhìn từ sân ga vào): lối hầm đi bộ (người nhìn về nam: cửa ở bên trái)
  enamel([{ text: 'Hầm đi bộ', sub: 'Hầm chính · Hải đăng (đỉnh núi) · Ga cáp treo', dir: -1 }], 1.9, 0.62, H.tunX - THW - 1.45, F + 2.25, iz1 - 0.04, yawZ);
  // mặt trong tường trước, trên ô cửa giữa: ra sân ga
  enamel([{ text: 'Ra sân ga', sub: 'Tàu đi Bản Mây · Hòn Tây', dir: 2 }], 1.7, 0.56, H.fronts[1].x, F + H.fronts[1].h + 0.75, iz0 + 0.04, 0);

  /* biển trong hầm: ngã ba hầm chính, ngã ba hầm cáp, gần cửa sảnh (chiếu sáng đèn lồng hầm) */
  {
    const tl = (m) => tunnelLight(m, 1),
      tf = [],
      dist = Math.round(branchPath.L);
    // hầm chính: vách bắc hai bên lỗ rẽ (s = BRANCH.sJ), mặt biển quay về nam; người nhìn về bắc: phải = +x
    for (const s of [-1, 1]) {
      const ss = BRANCH.sJ + s * (THW + 0.95),
        x = SUMMIT.x + ss,
        z = SUMMIT.z - THW + 0.035;
      enamel([{ text: 'Ga Hoàng Hôn', sub: `Tàu hỏa · hầm nhánh ${dist} m`, dir: -s }], 0.9, 0.45, x, tunnelFloor(ss, PLAT) + 1.78, z, 0, tl, tunSigns, tf);
    }
    // hầm nhánh tại ngã ba hầm cáp (t = CJ_T): vách +n (đối diện lỗ rẽ), mặt quay về -n
    {
      const BP = branchPath.pts,
        p = BP[Math.round(CJ_T / 0.5)],
        x = p.x + p.nx * (THW - 0.035),
        z = p.z + p.nz * (THW - 0.035),
        yaw = Math.atan2(-p.nx, -p.nz);
      // người nhìn vào vách (+n): phải = -t -> phía t tăng (xuống ga) ở bên trái
      enamel(
        [
          { text: 'Ga Hoàng Hôn', dir: -1 },
          { text: 'Hầm chính · Hải đăng', dir: 1 },
        ],
        1.15,
        0.56,
        x,
        p.F + 1.8,
        z,
        yaw,
        tl,
        tunSigns,
        tf,
      );
    }
    // 7 m trước cửa sảnh: vách phải theo chiều đi xuống
    {
      const BP = branchPath.pts,
        p = BP[Math.max(0, BP.length - 1 - 14)],
        x = p.x - p.nx * (THW - 0.035),
        z = p.z - p.nz * (THW - 0.035),
        yaw = Math.atan2(p.nx, p.nz);
      enamel([{ text: 'Ga Hoàng Hôn', sub: 'Sảnh ga · sân ga · tàu hỏa', dir: 2 }], 0.95, 0.46, x, p.F + 1.8, z, yaw, tl, tunSigns, tf);
    }
    // khung sắt biển trong hầm (vật liệu chiếu đèn lồng hầm)
    const fm = new THREE.Mesh(mergeGeometries(tf), tl(matte(pbrMat('metal032', 512, 1), { sat: 0.4, k: 0.55, rough: 0.55, env: 0.45 })));
    fm.name = 'hall-tunnel-sign-frames';
    tunSigns.add(fm);
  }
  scene.add(tunSigns);

  /* đèn trần (tấm phát sáng) */
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffe6c0, emissiveIntensity: 1.4, roughness: 0.4, metalness: 0 });
  {
    const gs = LAMPS.map((p) => new THREE.BoxGeometry(1.6, 0.06, 0.5).translate(p.x, yC - 0.03 - 0.35 * 0, p.z).toNonIndexed());
    const lm = new THREE.Mesh(mergeGeometries(gs), lampMat);
    lm.name = 'hall-lamps';
    detail.add(lm);
  }

  /* vật liệu */
  const M = {
    wall: matte(pbrMat('sandstone_blocks_05', S, 0.5), { sat: 0.6, k: 1, moss: 0.12, rough: 0.9, env: 0.25 }),
    trim: matte(pbrMat('large_sandstone_blocks_01', S, 0.6), { sat: 0.55, k: 1, moss: 0.1, rough: 0.88, env: 0.25 }),
    floor: matte(pbrMat('terracotta_floor_tiles', S, 0.5), { sat: 0.7, k: 1, rough: 0.7, env: 0.3 }),
    ceil: matte(pbrMat('rough_concrete', S, 0.4), { sat: 0.4, k: 1, rough: 0.92, env: 0.2 }),
    roof: matte(pbrMat('gravel_stones', S, 0.5), { sat: 0.55, k: 1, moss: 0.25, rough: 0.95, env: 0.2 }),
    wood: matte(pbrMat('teak_veneer', S, 0.8), { sat: 0.75, k: 1, rough: 0.6, env: 0.35 }),
    iron: matte(pbrMat('metal032', 512, 1), { sat: 0.4, k: 0.55, rough: 0.55, env: 0.45 }),
    plaster: matte(pbrMat('plaster_stone_wall_01', S, 0.5), { sat: 0.5, k: 1, rough: 0.9, env: 0.25 }),
  };
  M.wall.color.setRGB(1.12, 1.06, 0.98);
  M.floor.color.setRGB(1.05, 0.95, 0.88);
  M.plaster.color.setRGB(1.2, 1.16, 1.06);
  M.wood.color.setRGB(1.0, 0.86, 0.72);
  for (const k of ['wall', 'trim', 'floor', 'ceil', 'wood', 'iron', 'plaster']) hallFill(M[k]);
  const fix = (g) => (g.index ? g.toNonIndexed() : g);
  for (const k of Object.keys(P)) {
    if (!P[k].length) continue;
    // ExtrudeGeometry: uv theo mét (mặt hình) / theo cạnh ép -> giữ; geometry hộp đã boxUV
    const g = mergeGeometries(P[k].map((q) => {
      q = fix(q);
      if (!q.attributes.normal) q.computeVertexNormals();
      for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a);
      return q;
    }));
    const m = new THREE.Mesh(g, M[k]);
    m.name = 'hall-' + k;
    m.castShadow = k != 'floor' && k != 'plaster';
    m.receiveShadow = true;
    (k == 'wood' || k == 'iron' ? detail : group).add(m);
  }
  group.add(detail);
  scene.add(group);
  addGrime(group);

  /* va chạm: tường (đường tâm, r = nửa bề dày), chừa cửa */
  const wallTopMax = Math.max(rearTop, yPar) + 0.5;
  const wseg = (ax, az, bx, bz) => segs.push({ ax, az, bx, bz, r: T / 2, bot: F - 1, top: wallTopMax });
  {
    const zf = H.z0 + T / 2;
    let x = H.x0;
    for (const f of H.fronts) {
      wseg(x, zf, f.x - f.hw, zf);
      x = f.x + f.hw;
    }
    wseg(x, zf, H.x1, zf);
    const zr = H.z1 - T / 2;
    wseg(H.x0, zr, H.tunX - THW, zr);
    wseg(H.tunX + THW, zr, H.x1, zr);
    wseg(H.x0 + T / 2, H.z0, H.x0 + T / 2, H.z1);
    wseg(H.x1 - T / 2, H.z0, H.x1 - T / 2, H.z1);
  }
  /* vùng sàn: trong nhà + ngưỡng cửa trước / cửa hầm = mặt sàn; trên mái (đi từ sườn đồi tới) = mặt sỏi */
  const inside = (x, z) => x > ix0 - 0.02 && x < ix1 + 0.02 && z > iz0 - 0.02 && z < iz1 + 0.02;
  const zone = {
    floor(x, z, feet) {
      if (x < H.x0 || x > H.x1 || z < H.z0 - 0.02 || z > H.z1 + 0.02) return null;
      if (feet > yC - 0.3) return yR;
      if (inside(x, z)) return F;
      if (z < iz0 && H.fronts.some((f) => Math.abs(x - f.x) < f.hw)) return F;
      if (z > iz1 && Math.abs(x - H.tunX) < THW) return F;
      return null;
    },
    ceil(x, z) {
      return inside(x, z) ? yC : 1e9;
    },
  };
  if (walker) walker.addStatic({ segs, circles, zones: [zone] });

  /* đường ngang ray × đường bắc (cùng vùng ga) */
  const xing = addLevelCrossing(scene, { walker });

  /* bản đồ: khối nhà ga */
  EXTRA_LINES.push({ pts: [{ x: H.x0, z: H.cz }, { x: H.x1, z: H.cz }], w: H.z1 - H.z0, col: '#b9a888', edge: 'rgba(60,45,30,.8)', min: 2, name: 'Sảnh Ga Hoàng Hôn' });
  EXTRA_MARKS.push({ x: H.cx, z: H.cz, ic: 'door-exit', name: 'Sảnh Ga Hoàng Hôn (hầm đi bộ lên hầm chính)', small: true });

  /* vùng hiệu năng */
  /* lỗ khoét mặt đất (TERRAIN_HOLES hộp 2) ở cửa sau: mặt đất hạ dốc từ sườn đồi xuống dưới sàn sảnh ngay trong bề dày tường,
   * nhìn qua cửa vòm sẽ thấy mặt dốc đó chắn lối hầm -> bỏ vẽ phần mặt đất trong lòng cửa (từ mặt trong tường tới 1 m trong ống hầm) */
  TERRAIN_HOLES.A.value[2].set(H.tunX, H.z1 - 0.1, 0, 1);
  TERRAIN_HOLES.B.value[2].set(1.0, THW + 0.05, F - 0.6, F + TWALL + THW + 0.25);
  registerRegion({ name: 'stationHall', center: { x: H.cx, z: H.cz }, radius: 14, top: yPar + 2, bottom: F - 1, objects: [group], detail: [detail], near: 260 });

  return {
    group,
    setNight(k) {
      FILL.uDay.value = 1 - k;
      FILL.uLamp.value = 0.35 + 1.1 * k;
      lampMat.emissiveIntensity = 0.6 + 2.2 * k;
      for (const m of signMats) if (m.emissiveMap && m !== signMats[1]) m.emissiveIntensity = 0.04 + 0.5 * k;
      xing.setNight(k);
    },
    /** mỗi khung: rào chắn đường ngang theo vị trí tàu khách (trains: rail.trains, có thể null khi chưa dựng) */
    update(dt, trains) {
      xing.update(dt, trains);
    },
  };
}
