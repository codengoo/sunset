/* Zipline Núi Mây: từ mũi sàn đua tháp canh (~189 m) xuống bãi biển phía đông nam, dài ~290 m (ngang) / ~340 m (dọc cáp).
 * Trạm xuất phát: khung cổng thép trên mũi sàn đua (hai cột + xà, kẹp cáp, cáp neo hậu về diềm mái), bục thép chống trượt,
 * cổng lan can hai cánh mở ra khi trượt, ròng rọc đậu dưới xà. Cáp thép võng (parabol) theo địa hình, hành lang tỉa cây.
 * Trạm đích: bục hạ gỗ trên cột (cao ~2.4 m so với cát) có bậc xuống bãi, lò xo + đệm cao su hãm trên cáp, cột neo thép ở mép nước,
 * khối neo bê tông. Nhấn E trên bục xuất phát: góc nhìn thứ nhất treo dưới ròng rọc, tăng tốc theo dốc (trọng lực − cản gió),
 * đung đưa (con lắc theo gia tốc ròng rọc + gió ngang), hãm dần ở cuối, thả người lên bục hạ. Chuột vẫn nhìn quanh khi trượt.
 * Vật liệu CC0 (public/assets/CREDITS.md): cáp Rope 001 (khử màu thành cáp thép), khung cổng Painted Metal 004, bục Metal Plate 02,
 * cổng + tay vịn ròng rọc Metal 032, vỏ ròng rọc Metal Plate, bánh xe + cột neo Metal 016 / 027, dây đai Fabric 039,
 * đệm cao su + tay nắm Plastic 006, sàn + bậc gỗ Weathered Planks, cột + dầm gỗ Raw Plank Wall, móng + khối neo Concrete Layers 02. */
import * as THREE from 'three';
import { moving } from './frame.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWER, ZIP, towerL, zipL, zipW } from './towersite.js';
import { WT, ZG, bar, fix, metalMat, tube } from './watchtower.js';
import { mtnH } from './mtnpatch.js';
import { boxUV, matte, pbrMat } from './props.js';
import { addGrime, skirtCircle, skirtRect } from './groundgrime.js';

const { yD } = WT;
const G = 9.81;
const HANG = 2.0; // cáp -> chân người ngồi trong đai
const EYE_D = 1.0; // cáp -> mắt
const L = ZIP.sP;
const yA = yD + ZIP.gy - 0.47; // cáp ở kẹp dưới xà khung cổng
const gAt = (s, b = 0) => mtnH(...zipW(s, b));
const gS = gAt(ZIP.sS);
const yPl = gS + ZIP.hp; // mặt bục hạ
const uS = ZIP.sS / L;
// độ cao đầu cáp ở cột neo sao cho cáp tại điểm dừng cao hơn mặt bục hạ đúng HANG
const yB = (yPl + HANG - yA + 4 * ZIP.sag * uS * (1 - uS)) / uS + yA;
/** độ cao cáp theo khoảng cách ngang s */
export const zipY = (s) => {
  const u = s / L;
  return yA + (yB - yA) * u - 4 * ZIP.sag * u * (1 - u);
};
const zipDY = (s) => (yB - yA - 4 * ZIP.sag * (1 - (2 * s) / L)) / L;
const S_HOME = 0.3; // chỗ ròng rọc đậu ở trạm xuất phát
const S_STOP = ZIP.sS;
const ROT = Math.atan2(-ZIP.uz, ZIP.ux); // quay quanh Y để +x cục bộ = hướng tuyến
const ss = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// bục xuất phát (toạ độ cục bộ tháp)
const BUC = { x0: 8.45, x1: 9.32, hw: 0.72, h: 0.19 };
// bục hạ (toạ độ trạm đích: x = s - sS, z = b)
const PL = { x0: -1.4, x1: 1.6, hw: 1.6 };
const STW = { x0: 0.25, x1: 1.45 }; // bậc xuống (theo x)
const RUN = 0.3;

export const ZIPINFO = { yA, yB, yPl, len: L, gS };

function helix(x0, x1, R, r, turns) {
  const pts = [];
  const n = turns * 16;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, Math.cos(a) * R, Math.sin(a) * R));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 5, false);
}

export function addZipline(scene, { level = 'mid', hud = document.body } = {}) {
  const ts = level == 'low' ? 512 : 1024;
  const root = new THREE.Group();
  root.name = 'zipline';
  const M = {
    frame: metalMat('painted_metal004', ts, { metal: 0.15, rmin: 0.45, color: 0x8d969c, env: 1.3, desat: 1 }),
    paint: metalMat('painted_metal004', ts, { metal: 0.1, rmin: 0.4, color: 0xffa040, env: 1.1, desat: 1 }),
    red: metalMat('painted_metal004', ts, { metal: 0.1, rmin: 0.35, color: 0xff4a3a, env: 1.1, desat: 1 }),
    plate: metalMat('metal_plate_02', ts, { metal: 0.35, rmin: 0.4, color: 0xc0c4c8, env: 1.2, desat: 0.7 }),
    rail: metalMat('metal032', ts, { metal: 0.6, rmin: 0.35, color: 0xd6d9dc, env: 1.1 }),
    alu: metalMat('metal_plate', ts, { metal: 0.55, rmin: 0.3, color: 0xdfe3e6, env: 1.2, desat: 0.8 }),
    steel: metalMat('metal016', ts, { metal: 0.5, rmin: 0.35, color: 0xbfc3c6, env: 1.1 }),
    galv: metalMat('metal027', ts, { metal: 0.55, rmin: 0.4, color: 0xc4c8cb, env: 1.1, desat: 0.5 }),
    cable: metalMat('rope001', ts, { metal: 0.7, rmin: 0.35, color: 0xb4b8bc, env: 1.2, desat: 1 }),
    strap: matte(pbrMat('fabric039', ts, 1, { emissive: 0x6a2a08, emissiveIntensity: 0.6 }), { sat: 1, k: 1, rough: 0.9, env: 1, tint: [1, 1, 1] }),
    rubber: matte(pbrMat('plastic006', ts, 1), { sat: 0.5, k: 0.6, rough: 0.7, env: 0.4 }),
    boards: matte(pbrMat('weathered_planks', ts, 1), { sat: 0.7, k: 1, moss: 0, rough: 0.85, env: 0.35 }),
    wood: matte(pbrMat('raw_plank_wall', ts, 1), { sat: 0.6, k: 1, moss: 0.1, rough: 0.9, env: 0.3 }),
    conc: matte(pbrMat('concrete_layers_02', ts, 1), { sat: 0.4, k: 1, moss: 0.15, rough: 0.9, env: 0.3 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.6, emissive: 0xffc27a, emissiveIntensity: 0 }),
  };
  M.strap.color.setRGB(2.2, 0.8, 0.2);
  M.boards.color.setRGB(1.5, 1.3, 1.1);
  M.wood.color.setRGB(0.85, 0.68, 0.52);

  /* ---- túi hình học theo vật liệu, gộp thành mesh cho từng nhóm ---- */
  function bucket() {
    const B = {};
    return {
      put: (k, g, uvs = 0) => (B[k] ||= []).push(uvs ? boxUV(g, uvs) : fix(g)),
      build(group, shadow = true) {
        for (const k in B) {
          const g = mergeGeometries(B[k].map((x) => (x.index ? x.toNonIndexed() : x)));
          if (!g.attributes.uv) continue;
          const m = new THREE.Mesh(g, M[k]);
          m.castShadow = shadow && k != 'cable';
          m.receiveShadow = true;
          group.add(m);
        }
      },
    };
  }

  /* ================= trạm xuất phát (toạ độ cục bộ tháp) ================= */
  const start = new THREE.Group();
  start.position.set(TOWER.x, 0, TOWER.z);
  start.rotation.y = TOWER.th;
  const startNear = new THREE.Group();
  start.add(startNear);
  const circles = [],
    segs = [],
    lsegs = [];
  {
    const P = bucket(),
      Pn = bucket();
    const X = ZIP.lx0,
      yT = yD + ZIP.gy,
      gz = ZIP.gz;
    // hai cột hộp + bản đế + xà + thanh giằng góc
    for (const sd of [-1, 1]) {
      P.put('frame', new THREE.BoxGeometry(0.14, ZIP.gy - 0.05, 0.14).translate(X, yD + (ZIP.gy - 0.05) / 2, sd * gz), 0.7);
      P.put('frame', new THREE.BoxGeometry(0.36, 0.03, 0.36).translate(X, yD + 0.015, sd * gz), 0.7);
      P.put('frame', bar([X, yT - 0.75, sd * gz], [X, yT - 0.1, sd * (gz - 0.6)], 0.07, 0.07), 0.7);
      // thanh chống xiên về phía tháp (chịu lực kéo cáp)
      P.put('frame', bar([X, yT - 0.15, sd * gz], [X - 2.2, yD + 0.05, sd * gz], 0.09, 0.09), 0.7);
      P.put('frame', new THREE.BoxGeometry(0.3, 0.03, 0.22).translate(X - 2.2, yD + 0.015, sd * gz), 0.7);
      circles.push({ lx: X, lz: sd * gz, r: 0.13 });
      lsegs.push([X - 2.25, sd * gz, X, sd * gz]); // chân thanh chống: không lách vào gầm
    }
    P.put('frame', new THREE.BoxGeometry(0.18, 0.2, 2 * gz + 0.3).translate(X, yT - 0.1, 0), 0.7);
    // kẹp cáp + tăng đơ dưới giữa xà
    P.put('steel', new THREE.BoxGeometry(0.22, 0.12, 0.12).translate(X, yT - 0.26, 0), 0.4);
    P.put('steel', new THREE.CylinderGeometry(0.03, 0.03, 0.22, 8).translate(X, yA + 0.12, 0), 0);
    // cáp neo hậu: từ kẹp về bản neo trên diềm mái (mặt trước tháp) + bản neo
    const yR = yD + 3.0;
    P.put('cable', tube([X, yA, 0], [4.5, yR, 0], 0.018, 6));
    P.put('steel', new THREE.BoxGeometry(0.06, 0.3, 0.3).translate(4.48, yR, 0), 0.4);
    // đế đèn pha trên xà
    P.put('frame', new THREE.CylinderGeometry(0.1, 0.12, 0.06, 10).translate(X, yT + 0.03, 0.85), 0.5);
    // bục thép chống trượt (gân) + viền sơn cam
    const bw = BUC.x1 - BUC.x0,
      bx = (BUC.x0 + BUC.x1) / 2;
    Pn.put('plate', new THREE.BoxGeometry(bw, BUC.h, 2 * BUC.hw).translate(bx, yD + BUC.h / 2, 0), 0.9);
    Pn.put('paint', new THREE.BoxGeometry(0.06, 0.012, 2 * BUC.hw).translate(BUC.x0 + 0.04, yD + BUC.h + 0.006, 0), 0.5);
    P.build(start);
    Pn.build(startNear);
  }
  // cổng lan can hai cánh ở mũi sàn đua (bản lề ở |z| = ZG)
  const gates = [];
  {
    const RH = 1.1,
      w = ZG - 0.03;
    const leafGeo = (() => {
      const g = [];
      g.push(tube([0, RH, 0], [0, RH, w], 0.03, 8));
      g.push(tube([0, 0.15, 0], [0, 0.15, w], 0.02, 6));
      g.push(tube([0, 0.15, w], [0, RH, w], 0.022, 6));
      for (let k = 1; k <= 3; k++) g.push(tube([0, 0.15, (w * k) / 4], [0, RH, (w * k) / 4], 0.011, 5));
      return mergeGeometries(g.map((x) => boxUV(x, 0.6)));
    })();
    for (const sd of [-1, 1]) {
      const pv = new THREE.Group();
      pv.position.set(WT.DK.x1, yD, sd * ZG);
      const m = new THREE.Mesh(leafGeo, M.rail);
      m.castShadow = true;
      // cánh hướng vào giữa: bên -z quay +z, bên +z quay -z
      m.rotation.y = sd < 0 ? 0 : Math.PI;
      pv.add(m);
      pv.userData.sd = sd;
      startNear.add(pv);
      gates.push(pv);
      moving(pv);
    }
  }
  root.add(start);

  /* ================= cáp chính + cáp neo cuối ================= */
  const cablePts = [];
  for (let s = 0; s <= L + 1e-6; s += 2) {
    const [x, z] = zipW(s);
    cablePts.push(new THREE.Vector3(x, zipY(s), z));
  }
  const cableGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cablePts), 400, 0.016, 6, false);
  {
    const u = cableGeo.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 900, u.getY(i));
  }
  const cable = new THREE.Mesh(cableGeo, M.cable);
  cable.frustumCulled = false;
  root.add(cable);

  /* ================= trạm đích (toạ độ: x = s - sS dọc tuyến, z = b ngang tuyến) ================= */
  const end = new THREE.Group();
  {
    const [ex, ez] = zipW(S_STOP);
    end.position.set(ex, 0, ez);
    end.rotation.y = ROT;
  }
  const gE = (x, z = 0) => gAt(S_STOP + x, z);
  // phía bậc xuống: bên có cát cao hơn (bậc ngắn hơn)
  const SIG = gE(0.85, 4) >= gE(0.85, -4) ? 1 : -1;
  const steps = [];
  {
    const rise0 = 0.185;
    for (let i = 1; i < 40; i++) {
      const top = yPl - i * rise0,
        zc = SIG * (PL.hw + (i - 0.5) * RUN),
        g = Math.max(gE(STW.x0, zc), gE(STW.x1, zc));
      if (top - g < rise0 * 0.6) break;
      steps.push({ i, top, z0: PL.hw + (i - 1) * RUN, z1: PL.hw + i * RUN });
    }
  }
  const nSt = steps.length;
  const footY = yPl - (nSt + 1) * 0.185;
  {
    const P = bucket();
    const yTop = yPl;
    // cột gỗ (chôn xuống cát) + móng bê tông
    const posts = [];
    for (const x of [PL.x0 + 0.1, 0.1, PL.x1 - 0.1]) for (const z of [-PL.hw + 0.1, PL.hw - 0.1]) posts.push([x, z]);
    for (const [x, z] of posts) {
      const g = gE(x, z);
      P.put('wood', new THREE.BoxGeometry(0.18, yTop - 0.05 - (g - 0.6), 0.18).translate(x, (yTop - 0.05 + g - 0.6) / 2, z), 0.8);
      P.put('conc', new THREE.CylinderGeometry(0.22, 0.26, 0.3, 10).translate(x, g + 0.05, z), 0.8);
    }
    // giằng chéo hai bên dọc + mặt biển
    for (const z of [-PL.hw + 0.1, PL.hw - 0.1])
      for (const [xa, xb] of [
        [PL.x0 + 0.1, 0.1],
        [0.1, PL.x1 - 0.1],
      ])
        P.put('wood', bar([xa, yTop - 0.35, z], [xb, Math.max(gE(xb, z), gE(xa, z)) + 0.35, z], 0.06, 0.12), 0.8);
    // dầm biên + dầm đỡ ván
    for (const z of [-PL.hw + 0.06, 0, PL.hw - 0.06]) P.put('wood', new THREE.BoxGeometry(PL.x1 - PL.x0, 0.2, 0.08).translate((PL.x0 + PL.x1) / 2, yTop - 0.15, z), 0.8);
    for (const x of [PL.x0 + 0.04, PL.x1 - 0.04]) P.put('wood', new THREE.BoxGeometry(0.08, 0.2, 2 * PL.hw).translate(x, yTop - 0.15, 0), 0.8);
    // ván sàn (chạy ngang tuyến)
    const bw = 0.16;
    for (let x = PL.x0 + bw / 2; x < PL.x1 - 0.02; x += bw + 0.012) {
      const g = new THREE.BoxGeometry(bw, 0.05, 2 * PL.hw).translate(x, yTop - 0.025, 0),
        u = g.attributes.uv;
      for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 0.12 + x * 0.37, u.getY(k) * 2 * PL.hw * 0.4);
      P.put('boards', g);
    }
    // lan can gỗ: mặt biển, bên không có bậc, bên có bậc (chừa lối xuống); mặt phía tháp để trống (người trượt tới)
    const RH = 1.05;
    const railRun = (x0, z0, x1, z1, y0 = yTop, y1 = yTop) => {
      P.put('wood', bar([x0, y0 + RH, z0], [x1, y1 + RH, z1], 0.07, 0.09), 0.8);
      P.put('wood', bar([x0, y0 + 0.5, z0], [x1, y1 + 0.5, z1], 0.04, 0.09), 0.8);
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.2));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        P.put('wood', new THREE.BoxGeometry(0.09, RH, 0.09).translate(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + RH / 2, z0 + (z1 - z0) * t), 0.8);
      }
    };
    const zs = SIG * (PL.hw - 0.05);
    railRun(PL.x1 - 0.05, -PL.hw + 0.05, PL.x1 - 0.05, PL.hw - 0.05);
    railRun(PL.x0 + 0.05, -zs, PL.x1 - 0.05, -zs);
    railRun(PL.x0 + 0.05, zs, STW.x0 - 0.05, zs);
    for (const [x0, z0, x1, z1] of [
      [PL.x1 - 0.05, -PL.hw, PL.x1 - 0.05, PL.hw],
      [PL.x0, -zs, PL.x1, -zs],
      [PL.x0, zs, STW.x0 - 0.05, zs],
    ]) {
      const [ax, az] = endW(x0, z0),
        [bx, bz] = endW(x1, z1);
      segs.push({ ax, az, bx, bz, r: 0.06, bot: yTop - 0.7, top: yTop + 3 });
    }
    // bậc xuống: bậc gỗ trên hai dầm cốn + tay vịn hai bên
    for (const S of steps) {
      const g = new THREE.BoxGeometry(STW.x1 - STW.x0, 0.045, RUN + 0.03).translate((STW.x0 + STW.x1) / 2, S.top - 0.022, SIG * (S.z0 + S.z1) / 2),
        u = g.attributes.uv;
      for (let k = 0; k < u.count; k++) u.setXY(k, u.getX(k) * 0.9, u.getY(k) * 0.12 + S.i * 0.31);
      P.put('boards', g);
    }
    const zEnd = SIG * (PL.hw + nSt * RUN + RUN);
    for (const x of [STW.x0 - 0.02, STW.x1 + 0.02]) {
      P.put('wood', bar([x, yTop - 0.12, SIG * PL.hw], [x, footY - 0.1, zEnd], 0.06, 0.24), 0.8);
      railRun(x, SIG * PL.hw, x, zEnd - SIG * 0.15, yTop, footY + 0.18);
      const [ax, az] = endW(x, SIG * PL.hw),
        [bx, bz] = endW(x, zEnd);
      segs.push({ ax, az, bx, bz, r: 0.06, top: yTop + 3 });
    }
    // đệm hãm: đệm cao su + lò xo đỏ quanh cáp, ngay trước điểm dừng
    {
      const xa = 0.28,
        xb = 1.25;
      const sl = zipDY(S_STOP + 0.7),
        a = Math.atan(sl),
        y0 = zipY(S_STOP + xa);
      const parts = [];
      parts.push([helix(0.12, xb - xa, 0.07, 0.013, 9), 'red']);
      parts.push([new THREE.CylinderGeometry(0.1, 0.1, 0.12, 14).rotateZ(Math.PI / 2).translate(0.06, 0, 0), 'rubber']);
      parts.push([new THREE.CylinderGeometry(0.11, 0.11, 0.04, 14).rotateZ(Math.PI / 2).translate(0.13, 0, 0), 'steel']);
      parts.push([new THREE.CylinderGeometry(0.09, 0.09, 0.05, 14).rotateZ(Math.PI / 2).translate(xb - xa + 0.02, 0, 0), 'steel']);
      for (const [g, k] of parts) {
        g.rotateZ(a);
        g.translate(xa, y0, 0);
        P.put(k, g, k == 'red' ? 0 : 0.3);
      }
    }
    // cột neo thép ở mép nước: móng bê tông, ống thép, xà đỡ + puly, đèn nhỏ
    const xP = ZIP.sP - S_STOP,
      gP = gE(xP),
      yBase = Math.max(gP, 0.05);
    P.put('conc', new THREE.CylinderGeometry(0.5, 0.6, yBase + 0.35 - (gP - 0.8), 14).translate(xP, (yBase + 0.35 + gP - 0.8) / 2, 0), 1);
    P.put('galv', new THREE.CylinderGeometry(0.15, 0.17, yB + 0.7 - yBase, 14).translate(xP, (yB + 0.7 + yBase) / 2, 0), 0.8);
    P.put('galv', new THREE.BoxGeometry(0.16, 0.16, 0.9).translate(xP, yB + 0.32, 0), 0.6);
    P.put('steel', new THREE.CylinderGeometry(0.11, 0.11, 0.08, 16).rotateX(Math.PI / 2).translate(xP, yB + 0.08, 0), 0.4);
    P.put('galv', new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12).translate(xP, yB + 0.72, 0), 0.5);
    P.put('lamp', new THREE.BoxGeometry(0.16, 0.24, 0.2).translate(xP - 0.25, yB - 0.4, 0), 0.4);
    // khối neo bê tông + cáp từ cột xuống khối neo
    const xC = ZIP.sC - S_STOP,
      gC = gE(xC),
      yC = Math.max(gC, 0) + 0.55;
    P.put('conc', new THREE.BoxGeometry(1.4, yC - (gC - 0.6), 1.2).translate(xC, (yC + gC - 0.6) / 2, 0), 1);
    P.put('steel', new THREE.TorusGeometry(0.1, 0.025, 6, 12).translate(xC - 0.4, yC + 0.1, 0), 0);
    P.put('cable', tube([xP, yB, 0], [xC - 0.4, yC + 0.12, 0], 0.016, 6));
    // nhịp cáp đoạn cuối trong hệ trạm (từ bục hạ tới cột) đã có trong cáp chính
    P.build(end);
    circles.push({ ...ptW(xP, 0), r: 0.35, y: yBase + 1 }, { ...ptW(xC, 0), r: 0.95, y: yC });
  }
  function endW(x, z) {
    return zipW(S_STOP + x, z);
  }
  function ptW(x, z) {
    const [wx, wz] = endW(x, z);
    return { x: wx, z: wz };
  }
  root.add(end);
  scene.add(root);
  addGrime(end);
  {
    const [cx, cz] = endW((PL.x0 + PL.x1) / 2, 0);
    skirtRect('zipEnd', cx, cz, (PL.x1 - PL.x0) / 2 + 0.2, PL.hw + 0.2, ROT);
    const [px, pz] = endW(ZIP.sP - S_STOP, 0);
    skirtCircle('zipPole', px, pz, 0.7);
  }

  /* ================= ròng rọc + dây đai ================= */
  const trolley = new THREE.Group(),
    harness = new THREE.Group();
  {
    const H = bucket(),
      D = bucket();
    // vỏ nhôm hai má, hai bánh xe lăn trên cáp, chốt
    for (const sd of [-1, 1]) H.put('alu', new THREE.BoxGeometry(0.34, 0.2, 0.018).translate(0, 0.0, sd * 0.045), 0.3);
    for (const x of [-0.09, 0.09]) {
      H.put('steel', new THREE.CylinderGeometry(0.048, 0.048, 0.05, 16).rotateX(Math.PI / 2).translate(x, 0.058, 0), 0.2);
      H.put('steel', new THREE.CylinderGeometry(0.012, 0.012, 0.12, 6).rotateX(Math.PI / 2).translate(x, 0.058, 0), 0);
    }
    H.put('alu', new THREE.BoxGeometry(0.1, 0.06, 0.108).translate(0, -0.12, 0), 0.3);
    H.put('steel', new THREE.TorusGeometry(0.045, 0.011, 6, 14).translate(0, -0.17, 0), 0);
    H.build(trolley);
    // dây đai: hai sợi từ móc xuống đai ngồi, tay nắm chữ T
        for (const sd of [-1, 1]) D.put('strap', bar([0, -0.04, sd * 0.03], [0.3, -1.2, sd * 0.26], 0.028, 0.005), 0.3);
    D.put('rail', tube([0.02, -0.5, -0.2], [0.02, -0.5, 0.2], 0.016, 8));
    D.put('rubber', tube([0.02, -0.5, -0.19], [0.02, -0.5, -0.07], 0.024, 8));
    D.put('rubber', tube([0.02, -0.5, 0.07], [0.02, -0.5, 0.19], 0.024, 8));
    D.put('strap', bar([0.02, -0.06, 0], [0.02, -0.5, 0], 0.03, 0.005), 0.3);
    D.build(harness, false);
  }
  root.add(trolley, harness);
  moving(trolley, harness);

  /* ================= người đi ================= */
  const keys = new Set();
  let wantE = false;
  addEventListener('keydown', (e) => {
    if (e.target.closest && e.target.closest('input,select,textarea,[contenteditable]')) return;
    keys.add(e.code);
    if (e.code == 'KeyE' && !e.repeat) wantE = true;
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  const hudEl = document.createElement('div');
  hudEl.className = 'walkhint glass';
  hudEl.style.top = '128px';
  hudEl.hidden = true;
  hud.appendChild(hudEl);
  let hint = '';
  function setHint(t) {
    if (t == hint) return;
    hint = t;
    hudEl.hidden = !t;
    hudEl.textContent = t;
  }

  // trạng thái
  let mode = 'home', // ròng rọc: home | ride | away | back
    rider = null, // { m: 'in'|'ride'|'stop'|'out', t, from }
    s = S_HOME,
    v = 0,
    phi = 0, // góc con lắc dọc tuyến (+ = người văng về phía trước)
    dphi = 0,
    psi = 0, // lắc ngang
    t = 0,
    awayT = 0,
    gateK = 0,
    brakeK = 0,
    ev = 0,
    evK = 1,
    cooldown = 0,
    night = 0;
  const _p = new THREE.Vector3(),
    _q = new THREE.Quaternion(),
    _m = new THREE.Matrix4(),
    _e = new THREE.Euler(),
    prevP = new THREE.Vector3(),
    prevV = new THREE.Vector3(),
    accW = new THREE.Vector3();
  const trolleyAt = (sv, out) => {
    const [x, z] = zipW(sv);
    return out.set(x, zipY(sv), z);
  };
  /** góc dốc cáp (rad, âm = xuống) */
  const slopeA = (sv) => Math.atan(zipDY(sv));

  function poseTrolley() {
    trolleyAt(s, trolley.position);
    trolley.rotation.set(0, ROT, slopeA(s), 'YZX');
    // dây đai: treo từ móc ròng rọc, theo con lắc (không người: rủ thẳng xuống, khẽ đung đưa theo gió)
    harness.position.copy(trolley.position);
    harness.position.y -= 0.17;
    harness.rotation.set(-psi, ROT, phi, 'YZX');
  }
  /** vị trí mắt người treo (thế giới) */
  function eyeAt(out) {
    // tâm xoay ở móc; mắt dưới móc EYE_D - 0.17, lùi 0.2 m sau dây đai để thấy dây + tay nắm phía trước
    const Lp = EYE_D - 0.17;
    const fx = Math.sin(phi) * Lp - 0.26 * Math.cos(phi),
      fy = -Math.cos(phi) * Lp - 0.26 * Math.sin(phi),
      fz = Math.sin(psi) * Lp;
    out.copy(trolley.position);
    out.y += fy - 0.17;
    out.x += ZIP.ux * fx - ZIP.uz * fz;
    out.z += ZIP.uz * fx + ZIP.ux * fz;
    return out;
  }
  // đứng trên bục xuất phát?
  function onBuc(x, z, feet) {
    const [lx, lz] = towerL(x, z);
    return lx > BUC.x0 - 0.05 && lx < BUC.x1 + 0.05 && Math.abs(lz) < BUC.hw + 0.05 && feet > yD + 0.05 && feet < yD + 1;
  }
  function nearDeckTip(x, z, feet) {
    const [lx, lz] = towerL(x, z);
    return lx > 6.6 && lx < 9.6 && Math.abs(lz) < 2 && Math.abs(feet - yD) < 0.8;
  }
  function begin(cam) {
    rider = { m: 'in', t: 0, from: cam.position.clone(), q0: cam.quaternion.clone() };
    mode = 'ride';
    s = S_HOME;
    v = 0;
    phi = 0;
    dphi = 0;
    ev++;
    evK = 0.8;
  }
  function finish(walker) {
    const [x, z] = endW(-0.45, 0);
    walker.teleport(x, z, yPl + 0.3);
    rider = null;
    mode = 'away';
    awayT = 0;
    cooldown = 1.5;
  }
  const lookQ = (eye, dx, dy, dz, out) => {
    _p.set(eye.x + dx, eye.y + dy, eye.z + dz);
    _m.lookAt(eye, _p, THREE.Object3D.DEFAULT_UP);
    return out.setFromRotationMatrix(_m);
  };

  /** vật lý một bước nhỏ khi đang trượt */
  function step(h) {
    const a0 = slopeA(s),
      sn = -Math.sin(a0),
      cs = Math.cos(a0);
    let acc = G * sn - 0.0105 * v * v - 0.012 * G * cs;
    v = Math.max(0, v + acc * h);
    // hãm cuối tuyến: lò xo / đệm + dây hãm, tốc độ tối đa giảm theo quãng còn lại
    const rem = (S_STOP - s) / cs;
    const vmax = Math.sqrt(2 * 4.2 * Math.max(0, rem - 0.15)) + 0.12;
    brakeK = v > vmax ? Math.min(1, (v - vmax) * 2 + 0.6) : Math.max(0, brakeK - h * 2);
    if (v > vmax) v = vmax;
    s += v * h * cs;
    if (s >= S_STOP) {
      s = S_STOP;
      v = 0;
      return true;
    }
    return false;
  }
  /** con lắc: gia tốc ròng rọc (thế giới) -> góc lắc */
  function swing(h, ax, ay, lat) {
    const Lp = 1.15;
    // ax: gia tốc ngang dọc tuyến, ay: gia tốc đứng
    // người trong đai không phải con lắc tự do (tay níu, thân cứng): giảm 45% đáp ứng + cản mạnh
    const dd = (0.55 * (-ax * Math.cos(phi) - ay * Math.sin(phi)) - G * Math.sin(phi)) / Lp - 2.2 * dphi;
    dphi += dd * h;
    phi += dphi * h;
    phi = Math.max(-0.9, Math.min(0.9, phi));
    psi += (lat - psi) * Math.min(1, h * 1.5);
  }

  function update(dt, cam, walker) {
    dt = Math.max(0, Math.min(0.1, dt)); // khung đầu có thể âm
    t += dt;
    cooldown = Math.max(0, cooldown - dt);
    const E = wantE;
    wantE = false;
    // gió ngang + đung đưa nhẹ
    const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.11 + 1);
    // ròng rọc tự về trạm sau khi thả người (dây kéo về)
    if (mode == 'away') {
      awayT += dt;
      if (awayT > 3) mode = 'back';
    } else if (mode == 'back') {
      s -= dt * 14;
      if (s <= S_HOME) {
        s = S_HOME;
        mode = 'home';
        ev++;
        evK = 0.5;
      }
    }
    if (!rider) {
      // không người: dây đai rủ, khẽ lắc
      dphi += (-phi * 8 - 1.5 * dphi) * dt;
      phi += dphi * dt;
      psi = 0.05 * Math.sin(t * 1.3) * (0.4 + gust);
    }
    if (!walker.active) {
      if (rider) {
        rider = null;
        mode = 'back';
      }
      setHint('');
    } else if (!rider) {
      const feet = cam.position.y - 1.7;
      if (onBuc(cam.position.x, cam.position.z, feet)) {
        if (mode != 'home') setHint('Ròng rọc đang được kéo về trạm…');
        else {
          setHint('Zipline xuống bãi biển (~340 m) — nhấn E để trượt');
          if (E && cooldown <= 0) begin(cam);
        }
      } else if (nearDeckTip(cam.position.x, cam.position.z, feet)) setHint('Zipline: bước lên bục thép ở mũi sàn đua');
      else setHint('');
    }
    // cổng mở khi người vào trượt, đóng lại sau khi đã đi xa
    const gateTarget = rider && (rider.m == 'in' || s < 12) ? 1 : 0;
    gateK += (gateTarget - gateK) * Math.min(1, dt * (gateTarget ? 3 : 1.2));
    for (const g of gates) g.rotation.y = (g.userData.sd < 0 ? 1 : -1) * gateK * 1.75;

    if (rider) {
      rider.t += dt;
      if (rider.m == 'in') {
        // móc đai: nhấc người lên, quay mặt xuống tuyến
        const f = ss(0, 1, rider.t / 0.9);
        poseTrolley();
        eyeAt(_p);
        const eye = _p.clone();
        cam.position.lerpVectors(rider.from, eye, f);
        lookQ(cam.position, ZIP.ux, -0.32, ZIP.uz, _q);
        cam.quaternion.copy(rider.q0).slerp(_q, f);
        if (rider.t >= 0.9) {
          rider.m = 'ride';
          prevP.copy(trolley.position);
          prevV.set(0, 0, 0);
          ev++;
          evK = 1;
        }
        setHint('Móc đai vào ròng rọc…');
      } else if (rider.m == 'ride' || rider.m == 'stop') {
        const n = Math.max(1, Math.ceil(dt / 0.008)),
          h = dt / n;
        for (let i = 0; i < n; i++) {
          let done = false;
          if (rider.m == 'ride') done = step(h);
          trolleyAt(s, _p);
          // gia tốc ròng rọc theo vi phân vị trí
          const vx = (_p.x - prevP.x) / h,
            vy = (_p.y - prevP.y) / h,
            vz = (_p.z - prevP.z) / h;
          accW.set((vx - prevV.x) / h, (vy - prevV.y) / h, (vz - prevV.z) / h);
          prevV.set(vx, vy, vz);
          prevP.copy(_p);
          const ax = Math.max(-40, Math.min(40, accW.x * ZIP.ux + accW.z * ZIP.uz)),
            ay = Math.max(-40, Math.min(40, accW.y));
          swing(h, ax, ay, 0.035 * Math.sin(t * 1.7 + 0.6) * ss(1, 18, v) * (0.5 + gust) + 0.012 * Math.sin(t * 0.9));
          if (done && rider.m == 'ride') {
            rider.m = 'stop';
            rider.t = 0;
            prevV.set(0, 0, 0);
            ev++;
            evK = 1.3;
          }
        }
        poseTrolley();
        eyeAt(cam.position);
        // rung nhẹ khi nhanh
        const jit = 0.006 * ss(8, 25, v);
        cam.position.x += jit * Math.sin(t * 61);
        cam.position.y += jit * Math.sin(t * 47 + 1);
        if (rider.m == 'ride') setHint(`Zipline · ${Math.round(v * 3.6)} km/h · chuột nhìn quanh`);
        else {
          setHint('Tới trạm đích — tháo đai…');
          if (rider.t > 1.6 || (E && rider.t > 0.4)) {
            rider.m = 'out';
            rider.t = 0;
            rider.from = cam.position.clone();
            ev++;
            evK = 0.6;
          }
        }
      } else if (rider.m == 'out') {
        const f = ss(0, 1, rider.t / 1.0);
        const [x, z] = endW(-0.45, 0);
        _p.set(x, yPl + 1.7, z);
        cam.position.lerpVectors(rider.from, _p, f);
        // dây đai rủ lại
        dphi += (-phi * 8 - 1.5 * dphi) * dt;
        phi += dphi * dt;
        poseTrolley();
        if (rider.t >= 1.0) {
          finish(walker);
          setHint('');
        }
      }
    }
    if (!rider || rider.m == 'out') poseTrolley();
    return !!rider;
  }

  function setNight(k) {
    night = k;
    M.lamp.emissiveIntensity = 3 * k;
  }
  const endC = new THREE.Vector3();
  {
    const [x, z] = endW(0, 0);
    endC.set(x, yPl, z);
  }
  const startC = new THREE.Vector3(...[0, 0, 0]);
  {
    const [x, z] = zipW(0);
    startC.set(x, yD, z);
  }
  poseTrolley();

  /* ---- va chạm + mặt đi ---- */
  const wc = circles.map((c) => {
    if (c.x != null) return c;
    const T = TOWER,
      x = T.x + T.fx * c.lx + T.nx * c.lz,
      z = T.z + T.fz * c.lx + T.nz * c.lz;
    return { x, z, r: c.r, y: c.y ?? yD };
  });
  for (const [ax0, az0, bx0, bz0] of lsegs) {
    const T = TOWER;
    segs.push({ ax: T.x + T.fx * ax0 + T.nx * az0, az: T.z + T.fz * ax0 + T.nz * az0, bx: T.x + T.fx * bx0 + T.nx * bz0, bz: T.z + T.fz * bx0 + T.nz * bz0, r: 0.08, bot: yD - 0.7, top: yD + 3 });
  }
  const zone = {
    floor(x, z, feet) {
      // bục xuất phát
      const [lx, lz] = towerL(x, z);
      if (lx > BUC.x0 && lx < BUC.x1 && Math.abs(lz) < BUC.hw && feet > yD - 0.6 && feet < yD + 2) return yD + BUC.h;
      // bục hạ + bậc
      const [sv, b] = zipL(x, z),
        xe = sv - S_STOP;
      if (xe < PL.x0 - 0.5 || xe > ZIP.sC + 2 - S_STOP || Math.abs(b) > PL.hw + nSt * RUN + 1) return null;
      if (xe >= PL.x0 && xe <= PL.x1 && Math.abs(b) <= PL.hw) return yPl;
      if (xe >= STW.x0 && xe <= STW.x1 && b * SIG > PL.hw) {
        const i = Math.floor((b * SIG - PL.hw) / RUN);
        if (i < nSt) return steps[i].top;
      }
      return null;
    },
    ceil: () => 1e9,
    surf(x, z, g) {
      const [sv, b] = zipL(x, z),
        xe = sv - S_STOP;
      if (xe >= PL.x0 - 0.05 && xe <= PL.x1 + 0.05 && Math.abs(b) <= PL.hw + nSt * RUN + 0.1 && g > gS + 0.1) return 'wood';
      const [lx, lz] = towerL(x, z);
      if (lx > BUC.x0 && lx < BUC.x1 && Math.abs(lz) < BUC.hw && g > yD + 0.1) return 'stone';
      return null;
    },
  };

  return {
    group: root,
    colliders: { segs, circles: wc },
    zones: [zone],
    update(dt, cam, walker) {
      const d = Math.min(cam.position.distanceTo(endC), cam.position.distanceTo(startC));
      end.visible = cam.position.distanceTo(endC) < 900;
      startNear.visible = cam.position.distanceTo(startC) < 650;
      trolley.visible = harness.visible = d < 500 || !!rider || cam.position.distanceTo(trolley.position) < 500;
      return update(dt, cam, walker);
    },
    setNight,
    get riding() {
      return !!rider;
    },
    abort() {
      rider = null;
      if (mode == 'ride') mode = 'back';
      setHint('');
    },
    audio() {
      return { on: !!rider, speed: v, brake: brakeK, gust: 0.5 + 0.5 * Math.sin(t * 0.37), ev, evK };
    },
    /** cho bản đồ / kiểm thử */
    info: { yA, yB, yPl, steps: nSt, sig: SIG, len: L },
    debug: () => ({ mode, s, v, phi, psi, rider: rider && rider.m, brakeK, wantE, cooldown }),
    /** (kiểm thử) bắt đầu trượt ngay nếu đang đứng trên bục */
    press() {
      wantE = true;
    },
  };
}
