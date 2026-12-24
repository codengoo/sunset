/* Bãi đỗ mũi bắc Hòn Ngọc (thiết kế lại; bố cục + toạ độ: hnparksite.js, san nền: hnparkground.js).
 *  - Mặt bãi Asphalt Pit Lane (Poly Haven, CC0), vạch sơn trắng ô 2.5 × 5 m, 2 ô người khuyết tật sơn xanh + biểu tượng xe lăn,
 *    lối dắt kẻ chéo, vạch đi bộ qua lối chạy tới cổng; vỉa hè + lối ra đảo lát gạch con sâu Concrete Pavers (Poly Haven, CC0),
 *    bó vỉa bê tông, hạ gờ ở chỗ qua đường.
 *  - Mép bãi: dầm mũ bê tông + tường kè đá (Castle Wall Slates) xuống tận đáy biển, chân kè đá hộc (Low Tide Rocks); lan can thép
 *    3 thanh trên dầm mũ, chừa miệng đường vào và cổng đi bộ phía đảo (trụ cổng bê tông, biển xe lăn).
 *  - Đường vào: vỉa hè lát phía đảo (hạ gờ + vạch đi bộ ngay đầu cầu), giá long môn thép mạ kẽm ở miệng bãi mang biển
 *    "Cầu Hòn Ngọc" (mặt quay vào bãi, xe ra cầu nhìn thấy) / "Bãi đỗ Hòn Ngọc" (mặt quay ra cầu).
 *  - Đèn LED cột 8 m quanh bãi (sáng ban đêm + vũng sáng mặt bãi).
 *  - Va chạm: lan can, trụ cổng, cột đèn, chân giá long môn; vùng mặt đi riêng cho vỉa hè (mặt bãi do roads.js). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { matte, pbr, pbrMat } from './props.js';
import { metalMat } from './watchtower.js';
import { hAt } from './terrain.js';
import { registerRegion } from './regions.js';
import { EXTRA_LINES } from './mapextra.js';
import { CLEAR_FNS } from './route.js';
import { WAY, roadQ, wayAt } from './roadnet.js';
import { BAYS, BAY_D, GATE, HATCH, HN_PARK, HP, LEN, RAMPS, ROAD_B, WALK, WID, ZEBRA_S, hpL, hpW, walkTop } from './hnparksite.js';

const Y = HP.Y,
  TOP = Y + 0.02, // mặt bãi
  COPE = Y + 0.2, // mặt dầm mũ kè
  COPE_W = 0.9,
  RAIL_O = 0.3, // lan can: cách mép bãi ra ngoài
  RW = WAY.hnPark,
  RP = 4.25, // nửa bề rộng mặt nhựa đường vào
  RWALK = 2.0;
const FONT = '"Be Vietnam Pro", system-ui, sans-serif';

/** chừa trống cây / cỏ / hoa: vỉa hè đường vào (+ bó + 0.5 m), dốc lát (cổng, vạch đi bộ đầu cầu), chân giá long môn (mặt bãi: roads.js roadClear) */
CLEAR_FNS.push((x, z, pad = 0) => {
  const q = roadQ(x, z);
  if (q && q.w === RW && q.l > 0 && q.d < RP + RWALK + 1.4 + pad) return true;
  for (const R of RAMPS) {
    const dx = x - R.x,
      dz = z - R.z,
      t = dx * R.dx + dz * R.dz;
    if (t > -0.5 && t < R.L + 0.6 && Math.abs(-dx * R.dz + dz * R.dx) < R.hw + 0.7 + pad) return true;
  }
  return false;
});

// bản đồ: mặt bãi (phần phía bắc nằm ngoài lưới đảo Hòn Ngọc, bản đồ địa hình không thấy)
EXTRA_LINES.push({ pts: [hpW(0.5, WID / 2), hpW(LEN - 0.5, WID / 2)].map(([x, z]) => ({ x, z })), w: WID, col: '#4b4e54', edge: 'rgba(250,246,236,.85)', min: 2.2, name: 'Bãi đỗ Hòn Ngọc' });

/* ---------------- lưới gộp ---------------- */
class Geo {
  constructor() {
    this.p = [];
    this.t = [];
    this.i = [];
  }
  /** tứ giác (mỗi đỉnh [x, y, z, u, v]); want: hướng pháp tuyến mong muốn [x, y, z] (đảo thứ tự nếu ngược) */
  quad(a, b, c, d, want) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx;
    if (nx * want[0] + ny * want[1] + nz * want[2] < 0) [b, d] = [d, b];
    const o = this.p.length / 3;
    for (const q of [a, b, c, d]) {
      this.p.push(q[0], q[1], q[2]);
      this.t.push(q[3] || 0, q[4] || 0);
    }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  geo() {
    if (!this.i.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return g;
  }
}
const UP = [0, 1, 0];

/* ---------------- vật liệu ---------------- */
function makeMats(ts) {
  const asphalt = matte(pbrMat('asphalt_pit_lane', ts), { sat: 0.55, k: 0.92, rough: 0.92, env: 0.3 });
  const at = pbr('asphalt_pit_lane', ts);
  const paintO = { normalMap: at.normalMap, roughnessMap: at.arm, roughness: 0.85, metalness: 0, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const paint = new THREE.MeshStandardMaterial({ color: 0xe9e7de, ...paintO });
  const paintB = new THREE.MeshStandardMaterial({ color: 0x2a5ea8, ...paintO });
  const decal = new THREE.MeshStandardMaterial({ map: decalTex(), transparent: true, alphaTest: 0.35, ...paintO, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  decal.map.colorSpace = THREE.SRGBColorSpace;
  return {
    asphalt,
    paint,
    paintB,
    decal,
    pavers: matte(pbrMat('concrete_pavers', ts), { sat: 0.5, k: 0.95, moss: 0.06, rough: 0.92, env: 0.3 }),
    kerb: matte(pbrMat('concrete_wall_008', ts), { sat: 0.35, k: 1.08, moss: 0.05, rough: 0.9, env: 0.3 }),
    stone: matte(pbrMat('castle_wall_slates', ts), { sat: 0.5, k: 0.85, moss: 0.3, rough: 0.95, env: 0.25 }),
    rock: matte(pbrMat('low_tide_rocks', ts), { sat: 0.55, k: 0.85, moss: 0.2, rough: 0.95, env: 0.25 }),
    steel: metalMat('metal_plate_02', ts, { metal: 0.35, rmin: 0.38, color: 0xe4e8ec, env: 1.6, desat: 0.8 }),
    galv: metalMat('metal_plate', ts, { metal: 0.4, rmin: 0.42, color: 0xd4d8dc, env: 1.3, desat: 0.85 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x2a2a28, emissive: 0xfff1d0, emissiveIntensity: 0, roughness: 0.4, normalMap: pbr('plastic006', ts).normalMap }),
  };
}

/** ảnh mặt sơn trên nền nhựa (atlas 2 ô): trái = biểu tượng xe lăn trắng, phải = sọc chéo lối dắt */
function decalTex() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);
  // xe lăn (ISA): đầu, thân, ghế, chân, bánh
  g.save();
  g.translate(128, 128);
  g.strokeStyle = g.fillStyle = '#f2f0e8';
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.arc(-6, -86, 17, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 22;
  g.beginPath();
  g.moveTo(-14, -58);
  g.lineTo(-22, 6);
  g.lineTo(34, 6);
  g.lineTo(58, 64);
  g.lineTo(80, 56);
  g.stroke();
  g.beginPath();
  g.moveTo(-18, -26);
  g.lineTo(30, -26);
  g.stroke();
  g.lineWidth = 16;
  g.beginPath();
  g.arc(-18, 34, 64, -Math.PI * 0.62, Math.PI * 1.05);
  g.stroke();
  g.restore();
  // sọc chéo 45°
  g.save();
  g.beginPath();
  g.rect(256, 0, 256, 256);
  g.clip();
  g.strokeStyle = '#f2f0e8';
  g.lineWidth = 26;
  for (let k = -256; k < 512; k += 72) {
    g.beginPath();
    g.moveTo(256 + k, 256);
    g.lineTo(256 + k + 256, 0);
    g.stroke();
  }
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

/** mặt biển long môn: trái = "Cầu Hòn Ngọc" (xanh lá), phải = "Bãi đỗ Hòn Ngọc" + P (xanh dương) */
function gantryTex() {
  const CW = 1024,
    CH = 288;
  const c = document.createElement('canvas');
  c.width = CW * 2;
  c.height = CH;
  const g = c.getContext('2d');
  const face = (x0, bg, draw) => {
    g.save();
    g.translate(x0, 0);
    g.fillStyle = bg;
    g.fillRect(0, 0, CW, CH);
    g.strokeStyle = '#f4f4f4';
    g.lineWidth = 12;
    g.strokeRect(18, 18, CW - 36, CH - 36);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    draw();
    g.restore();
  };
  face(0, '#1f7a4a', () => {
    g.font = `700 118px ${FONT}`;
    g.fillText('Cầu Hòn Ngọc', CW / 2, 128);
    g.font = `500 50px ${FONT}`;
    g.fillText('Hòn Ngọc  ⇄  Đảo Hoàng Hôn', CW / 2, 222);
  });
  face(CW, '#1d5fae', () => {
    // ô P trắng chữ xanh bên trái
    g.fillStyle = '#ffffff';
    g.fillRect(56, 54, 180, 180);
    g.fillStyle = '#1d5fae';
    g.font = `800 160px ${FONT}`;
    g.fillText('P', 146, 150);
    g.fillStyle = '#ffffff';
    g.textAlign = 'left';
    g.font = `700 84px ${FONT}`;
    g.fillText('Bãi đỗ Hòn Ngọc', 270, 118);
    g.font = `500 44px ${FONT}`;
    g.fillText(`${BAYS.length} chỗ · ${BAYS.filter((b) => b.acc).length} chỗ người khuyết tật`, 272, 214);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function poolTex() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'),
    gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.35, 'rgba(255,255,255,.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------------- hình học đường vào (vỉa hè trái) ---------------- */
/** điểm cách tim l (+ trái = phía đảo) tại s trên đường vào */
function onRoad(s, l, dy = 0) {
  const p = wayAt(RW, s);
  return [p.x + p.tz * l, p.y + dy, p.z - p.tx * l];
}
/** mặt vỉa hè đường vào tại s (hạ gờ ở vạch đi bộ đầu cầu) */
function roadWalkTop(s) {
  const d = Math.max(ZEBRA_S[0] - s, s - ZEBRA_S[1]);
  const k = d <= 0 ? 0 : d >= 1.2 ? 1 : d / 1.2;
  return 0.03 + (0.18 - 0.03) * k;
}
/** s của mép đông bãi trên đường vào */
const S_EDGE = (() => {
  let s = RW.L;
  while (s > 0 && hpL(wayAt(RW, s).x, wayAt(RW, s).z)[0] > 0) s -= 0.05;
  return s;
})();

export function addHnPark(scene, { walker } = {}) {
  const M = makeMats(1024);
  const G = {};
  const geo = (k) => (G[k] ||= new Geo());
  const segs = [],
    circles = [];
  const w3 = (a, b, y, u = 0, v = 0) => {
    const [x, z] = hpW(a, b);
    return [x, y, z, u, v];
  };
  const uvW = (a, b, y, sc) => {
    const [x, z] = hpW(a, b);
    return [x, y, z, x / sc, z / sc];
  };

  /* ---- mặt bãi ---- */
  {
    const g = geo('asphalt'),
      n = 10,
      m = 6;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        const a0 = (LEN * i) / n,
          a1 = (LEN * (i + 1)) / n,
          b0 = WALK + ((WID - WALK) * j) / m,
          b1 = WALK + ((WID - WALK) * (j + 1)) / m;
        g.quad(uvW(a0, b0, TOP, 4), uvW(a1, b0, TOP, 4), uvW(a1, b1, TOP, 4), uvW(a0, b1, TOP, 4), UP);
      }
  }

  /* ---- vỉa hè phía nam bãi: gạch lát + bó vỉa (hạ gờ ở cổng) ---- */
  const KB = 0.16; // bề rộng bó vỉa
  {
    const gp = geo('pavers'),
      gk = geo('kerb');
    const N = Math.ceil(LEN / 0.4);
    for (let i = 0; i < N; i++) {
      const a0 = (LEN * i) / N,
        a1 = (LEN * (i + 1)) / N,
        y0 = walkTop(a0),
        y1 = walkTop(a1);
      gp.quad(uvW(a0, 0, y0, 1.6), uvW(a1, 0, y1, 1.6), uvW(a1, WALK - KB, y1, 1.6), uvW(a0, WALK - KB, y0, 1.6), UP);
      gk.quad(w3(a0, WALK - KB, y0, a0 / 1.2, 0), w3(a1, WALK - KB, y1, a1 / 1.2, 0), w3(a1, WALK, y1, a1 / 1.2, 0.12), w3(a0, WALK, y0, a0 / 1.2, 0.12), UP);
      // mặt đứng bó vỉa (hướng +b)
      gk.quad(w3(a0, WALK, y0, a0 / 1.2, 0.2), w3(a1, WALK, y1, a1 / 1.2, 0.2), w3(a1, WALK, TOP - 0.02, a1 / 1.2, 0.36), w3(a0, WALK, TOP - 0.02, a0 / 1.2, 0.36), [HP.vx, 0, HP.vz]);
    }
  }

  /* ---- mép bãi: dầm mũ + tường kè + chân đá hộc; lan can trên dầm mũ ---- */
  // cạnh: [a0, b0, a1, b1, pháp tuyến ra ngoài (cục bộ: [na, nb])], các khoảng chừa (theo t 0..1)
  const edges = [
    { A: [0, 0], B: [LEN, 0], n: [0, -1], gaps: [[GATE.a - GATE.hw, GATE.a + GATE.hw]] }, // nam (phía đảo)
    { A: [LEN, 0], B: [LEN, WID], n: [1, 0], gaps: [] }, // tây
    { A: [LEN, WID], B: [0, WID], n: [0, 1], gaps: [] }, // bắc
    { A: [0, WID], B: [0, 0], n: [-1, 0], gaps: [[0, ROAD_B + RP + 0.9]] }, // đông: miệng đường vào (b 0 .. 11.4)
  ];
  const railRuns = [];
  /** độ sâu chân kè tại điểm mép (cục bộ) theo hướng ra ngoài d (cục bộ, đơn vị) */
  const depAt = (a, b, da, db) => {
    const g = Math.min(hAt(...hpW(a + da * 6, b + db * 6)), hAt(...hpW(a + da * 3.5, b + db * 3.5)));
    return Math.max(0.9, Y - g + 0.5);
  };
  const toW = (da, db) => [HP.ux * da + HP.vx * db, 0, HP.uz * da + HP.vz * db];
  /** góc bo ngoài giữa cạnh i (kết thúc ở C, pháp tuyến n1) và cạnh kế (pháp tuyến n2): dầm mũ + kè + lan can quét 90° */
  function corner(C, n1, n2) {
    const K = 6,
      D = [];
    for (let k = 0; k <= K; k++) {
      const t = k / K,
        da = n1[0] * (1 - t) + n2[0] * t,
        db = n1[1] * (1 - t) + n2[1] * t,
        l = Math.hypot(da, db);
      D.push([da / l, db / l]);
    }
    const gc = geo('kerb'),
      gs = geo('stone'),
      gr = geo('rock');
    const at = (d, o, y, u = 0, v = 0) => w3(C[0] + d[0] * o, C[1] + d[1] * o, y, u, v);
    for (let k = 0; k < K; k++) {
      const d0 = D[k],
        d1 = D[k + 1],
        nm = toW((d0[0] + d1[0]) / 2, (d0[1] + d1[1]) / 2),
        u0 = (k * COPE_W * 1.57) / K / 1.5,
        u1 = ((k + 1) * COPE_W * 1.57) / K / 1.5;
      gc.quad(at(d0, 0, COPE), at(d0, COPE_W, COPE, 0, COPE_W / 1.5), at(d1, COPE_W, COPE, 0.1, COPE_W / 1.5), at(d1, 0, COPE, 0.1, 0), UP);
      gc.quad(at(d0, COPE_W, COPE, u0, 0), at(d1, COPE_W, COPE, u1, 0), at(d1, COPE_W, Y - 0.35, u1, 0.37), at(d0, COPE_W, Y - 0.35, u0, 0.37), nm);
      const p0 = depAt(C[0], C[1], ...d0),
        p1 = depAt(C[0], C[1], ...d1);
      if (Math.min(p0, p1) > 1.0) {
        const o0 = COPE_W + 0.35 + p0 / 3.2,
          o1 = COPE_W + 0.35 + p1 / 3.2;
        gs.quad(at(d0, COPE_W, Y - 0.35, u0, 0), at(d1, COPE_W, Y - 0.35, u1, 0), at(d1, o1, Y - p1, u1 * 1.6, p1 / 2.5), at(d0, o0, Y - p0, u0 * 1.6, p0 / 2.5), nm);
        gr.quad(at(d0, o0 - 0.3, Y - p0 + 0.6, u0, 0), at(d1, o1 - 0.3, Y - p1 + 0.6, u1, 0), at(d1, o1 + 1.8, Y - p1 - 0.5, u1, 1), at(d0, o0 + 1.8, Y - p0 - 0.5, u0, 1), [nm[0], 1, nm[2]]);
      }
    }
    for (let k = 0; k < K; k++) railRuns.push({ A: [C[0] + D[k][0] * RAIL_O, C[1] + D[k][1] * RAIL_O], B: [C[0] + D[k + 1][0] * RAIL_O, C[1] + D[k + 1][1] * RAIL_O], noPost: true });
  }
  const ivs = [];
  for (const e of edges) {
    const L = Math.hypot(e.B[0] - e.A[0], e.B[1] - e.A[1]),
      ta = [(e.B[0] - e.A[0]) / L, (e.B[1] - e.A[1]) / L],
      [na, nb] = e.n;
    // e.gaps theo toạ độ dọc cạnh (a với cạnh nam / bắc, b với cạnh đông / tây) -> khoảng t
    const along = (q) => (Math.abs(ta[0]) > 0.5 ? (q - e.A[0]) / (e.B[0] - e.A[0]) : (q - e.A[1]) / (e.B[1] - e.A[1]));
    let iv = [[0, 1]];
    for (const [q0, q1] of e.gaps) {
      const t0 = Math.min(along(q0), along(q1)),
        t1 = Math.max(along(q0), along(q1));
      iv = iv.flatMap(([a, b]) => [[a, Math.min(b, t0)], [Math.max(a, t1), b]]).filter(([a, b]) => b - a > 1e-3);
    }
    const P = (t, o) => [e.A[0] + (e.B[0] - e.A[0]) * t + na * o, e.A[1] + (e.B[1] - e.A[1]) * t + nb * o];
    const nW = [HP.ux * na + HP.vx * nb, 0, HP.uz * na + HP.vz * nb]; // pháp tuyến ra ngoài (thế giới)
    for (const [t0, t1] of iv) {
      const n = Math.max(1, Math.ceil(((t1 - t0) * L) / 2));
      const gc = geo('kerb'),
        gs = geo('stone'),
        gr = geo('rock');
      for (let k = 0; k < n; k++) {
        const ta0 = t0 + ((t1 - t0) * k) / n,
          ta1 = t0 + ((t1 - t0) * (k + 1)) / n,
          s0 = ta0 * L,
          s1 = ta1 * L;
        // dầm mũ: mặt trên + mặt trong (xuống mặt bãi / hè) + mặt ngoài
        const inY = (t) => (e.n[1] == -1 ? walkTop(P(t, 0)[0]) : TOP);
        gc.quad(w3(...P(ta0, 0), COPE, s0 / 1.5, 0), w3(...P(ta1, 0), COPE, s1 / 1.5, 0), w3(...P(ta1, COPE_W), COPE, s1 / 1.5, COPE_W / 1.5), w3(...P(ta0, COPE_W), COPE, s0 / 1.5, COPE_W / 1.5), UP);
        gc.quad(w3(...P(ta0, 0), COPE, s0 / 1.5, 0), w3(...P(ta1, 0), COPE, s1 / 1.5, 0), w3(...P(ta1, 0), inY(ta1) - 0.01, s1 / 1.5, 0.12), w3(...P(ta0, 0), inY(ta0) - 0.01, s0 / 1.5, 0.12), [-nW[0], 0, -nW[2]]);
        gc.quad(w3(...P(ta0, COPE_W), COPE, s0 / 1.5, 0), w3(...P(ta1, COPE_W), COPE, s1 / 1.5, 0), w3(...P(ta1, COPE_W), Y - 0.35, s1 / 1.5, 0.37), w3(...P(ta0, COPE_W), Y - 0.35, s0 / 1.5, 0.37), nW);
        // tường kè: tới đáy (đáy biển / bãi cát cách mép 6 m), mái ~1:0.3; bỏ khi đất cao gần mặt bãi
        const dep = (t) => depAt(...P(t, 0), na, nb);
        const d0 = dep(ta0),
          d1 = dep(ta1);
        // cạnh cổng đi bộ: đất dốc lát (hnparkground.js) vuốt lên phủ chân dầm mũ -> không dựng tường kè
        const nearGate = e.n[1] == -1 && Math.abs((P(ta0, 0)[0] + P(ta1, 0)[0]) / 2 - GATE.a) < GATE.hw + 2.8;
        if (Math.min(d0, d1) > 1.0 && !nearGate) {
          const o0 = COPE_W + 0.05 + d0 / 3.2 + 0.3,
            o1 = COPE_W + 0.05 + d1 / 3.2 + 0.3;
          gs.quad(w3(...P(ta0, COPE_W), Y - 0.35, s0 / 2.5, 0), w3(...P(ta1, COPE_W), Y - 0.35, s1 / 2.5, 0), w3(...P(ta1, o1), Y - d1, s1 / 2.5, d1 / 2.5), w3(...P(ta0, o0), Y - d0, s0 / 2.5, d0 / 2.5), nW);
          gr.quad(w3(...P(ta0, o0 - 0.3), Y - d0 + 0.6, s0 / 2.5, 0), w3(...P(ta1, o1 - 0.3), Y - d1 + 0.6, s1 / 2.5, 0), w3(...P(ta1, o1 + 1.8), Y - d1 - 0.5, s1 / 2.5, 1), w3(...P(ta0, o0 + 1.8), Y - d0 - 0.5, s0 / 2.5, 1), [nW[0], 1, nW[2]]);
        }
      }
      // đầu dầm mũ (mặt cắt ngang) ở chỗ chừa
      for (const [t, sg] of [
        [t0, -1],
        [t1, 1],
      ]) {
        if ((t == 0 && !(e.n[1] == -1)) || t == 1) continue; // góc nối cạnh kề: góc bo (corner); đầu nam giáp vỉa hè đường vào: có mặt cắt
        const want = [ta[0] * sg * HP.ux + ta[1] * sg * HP.vx, 0, ta[0] * sg * HP.uz + ta[1] * sg * HP.vz];
        const gc2 = geo('kerb');
        gc2.quad(w3(...P(t, 0), COPE, 0, 0), w3(...P(t, COPE_W), COPE, 0.6, 0), w3(...P(t, COPE_W), Y - 0.35, 0.6, 0.37), w3(...P(t, 0), Y - 0.35, 0, 0.37), want);
      }
      railRuns.push({ A: P(t0, RAIL_O), B: P(t1, RAIL_O) });
    }
    ivs.push(iv);
  }
  // góc bo: tây nam, tây bắc, đông bắc (đông nam là miệng đường vào)
  for (let i = 0; i < 3; i++) corner(edges[i].B, edges[i].n, edges[i + 1].n);
  // lan can 3 thanh (ống thép), cột mỗi ≤ 2 m
  {
    const gs = geo('steel'),
      posts = [];
    const tube = (A, B, y, r) => {
      const [ax, az] = hpW(...A),
        [bx, bz] = hpW(...B),
        dx = bx - ax,
        dz = bz - az,
        L = Math.hypot(dx, dz),
        nx = dz / L,
        nz = -dx / L;
      for (let k = 0; k < 6; k++) {
        const t0 = (k / 6) * Math.PI * 2,
          t1 = ((k + 1) / 6) * Math.PI * 2;
        const c0 = Math.cos(t0) * r,
          s0 = Math.sin(t0) * r,
          c1 = Math.cos(t1) * r,
          s1 = Math.sin(t1) * r;
        const cm = Math.cos((t0 + t1) / 2),
          sm = Math.sin((t0 + t1) / 2);
        gs.quad([ax + nx * c0, y + s0, az + nz * c0, 0, 0], [bx + nx * c0, y + s0, bz + nz * c0, L, 0], [bx + nx * c1, y + s1, bz + nz * c1, L, 0.1], [ax + nx * c1, y + s1, az + nz * c1, 0, 0.1], [nx * cm, sm, nz * cm]);
      }
    };
    for (const r of railRuns) {
      for (const [h, rr] of [
        [0.35, 0.022],
        [0.72, 0.022],
        [1.1, 0.035],
      ])
        tube(r.A, r.B, COPE + h, rr);
      const L = Math.hypot(r.B[0] - r.A[0], r.B[1] - r.A[1]),
        n = Math.max(1, Math.ceil(L / 2));
      if (!r.noPost) for (let k = 0; k <= n; k++) posts.push(hpW(r.A[0] + ((r.B[0] - r.A[0]) * k) / n, r.A[1] + ((r.B[1] - r.A[1]) * k) / n));
      const [ax, az] = hpW(...r.A),
        [bx, bz] = hpW(...r.B);
      segs.push({ ax, az, bx, bz, r: 0.12, top: COPE + 1.2, bot: Y - 0.6 });
    }
    const pg = new THREE.CylinderGeometry(0.03, 0.03, 1.12, 8).translate(0, 0.56, 0);
    G._posts = posts.map(([x, z]) => pg.clone().translate(x, COPE, z));
  }

  /* ---- cổng đi bộ phía đảo: trụ bê tông + biển xe lăn, lối lát xuống lối đá ---- */
  {
    const pil = [];
    for (const sg of [-1, 1]) {
      const [x, z] = hpW(GATE.a + sg * (GATE.hw + 0.22), RAIL_O);
      const g = new THREE.BoxGeometry(0.42, 1.35, 0.42).translate(0, 0.675, 0);
      g.rotateY(Math.atan2(-HP.uz, HP.ux));
      g.translate(x, COPE - 0.02, z);
      pil.push(g);
      const cap = new THREE.BoxGeometry(0.5, 0.08, 0.5);
      cap.rotateY(Math.atan2(-HP.uz, HP.ux));
      cap.translate(x, COPE + 1.37, z);
      pil.push(cap);
      circles.push({ x, z, r: 0.3, y: Y });
    }
    G._pillars = pil;
  }
  // lối lát dốc (cổng bãi, vạch đi bộ đầu cầu): gạch giữa hai viền bó, bám mặt đất đã san (hnparkground.js)
  for (const R of RAMPS) {
    const gp = geo('pavers'),
      gk = geo('kerb'),
      n = Math.ceil(R.L / 0.5),
      nx = -R.dz,
      nz = R.dx; // ngang dốc
    const P = (t, c) => [R.x + R.dx * t + nx * c, R.z + R.dz * t + nz * c];
    const gy = (t, c) => (t <= 0.02 ? R.y0 + 0.06 : hAt(...P(t, c)) + 0.06);
    const V = (t, c, dy = 0, u, v) => {
      const [x, z] = P(t, c);
      return [x, gy(t, c) + dy, z, u ?? x / 1.6, v ?? z / 1.6];
    };
    for (let i = 0; i < n; i++) {
      const t0 = (R.L * i) / n - (i == 0 ? 0.15 : 0),
        t1 = (R.L * (i + 1)) / n;
      const cols = 4,
        w = R.hw - 0.14;
      for (let c = 0; c < cols; c++) {
        const c0 = -w + (2 * w * c) / cols,
          c1 = -w + (2 * w * (c + 1)) / cols;
        gp.quad(V(t0, c0), V(t0, c1), V(t1, c1), V(t1, c0), UP);
      }
      for (const sg of [-1, 1]) {
        const ci = sg * w,
          co = sg * R.hw;
        gk.quad(V(t0, ci, 0.04, 0, t0 / 1.2), V(t0, co, 0.04, 0.12, t0 / 1.2), V(t1, co, 0.04, 0.12, t1 / 1.2), V(t1, ci, 0.04, 0, t1 / 1.2), UP);
        gk.quad(V(t0, co, 0.04, t0 / 1.2, 0), V(t1, co, 0.04, t1 / 1.2, 0), V(t1, co, -0.3, t1 / 1.2, 0.28), V(t0, co, -0.3, t0 / 1.2, 0.28), [nx * sg, 0, nz * sg]);
      }
    }
  }

  /* ---- vỉa hè đường vào (trái, phía đảo): từ đầu cầu tới mép đông bãi ---- */
  {
    const gp = geo('pavers'),
      gk = geo('kerb');
    const n = Math.ceil(S_EDGE / 0.4);
    for (let i = 0; i < n; i++) {
      const s0 = (S_EDGE * i) / n,
        s1 = (S_EDGE * (i + 1)) / n,
        t0 = roadWalkTop(s0),
        t1 = roadWalkTop(s1);
      const uvp = (q) => [q[0], q[1], q[2], q[0] / 1.6, q[2] / 1.6];
      gp.quad(uvp(onRoad(s0, RP + KB, t0)), uvp(onRoad(s1, RP + KB, t1)), uvp(onRoad(s1, RP + RWALK, t1)), uvp(onRoad(s0, RP + RWALK, t0)), UP);
      const k = (q, u, v) => [q[0], q[1], q[2], u, v];
      gk.quad(k(onRoad(s0, RP, t0), s0 / 1.2, 0), k(onRoad(s1, RP, t1), s1 / 1.2, 0), k(onRoad(s1, RP + KB, t1), s1 / 1.2, 0.12), k(onRoad(s0, RP + KB, t0), s0 / 1.2, 0.12), UP);
      const p = wayAt(RW, (s0 + s1) / 2);
      gk.quad(k(onRoad(s0, RP, t0), s0 / 1.2, 0.2), k(onRoad(s1, RP, t1), s1 / 1.2, 0.2), k(onRoad(s1, RP, -0.02), s1 / 1.2, 0.38), k(onRoad(s0, RP, -0.02), s0 / 1.2, 0.38), [-p.tz, 0, p.tx]);
      gk.quad(k(onRoad(s0, RP + RWALK, t0), s0 / 1.2, 0.2), k(onRoad(s1, RP + RWALK, t1), s1 / 1.2, 0.2), k(onRoad(s1, RP + RWALK, -0.3), s1 / 1.2, 0.5), k(onRoad(s0, RP + RWALK, -0.3), s0 / 1.2, 0.5), [p.tz, 0, -p.tx]);
    }
  }

  /* ---- vạch sơn ---- */
  {
    const gw = geo('paint'),
      gb = geo('paintB'),
      gd = geo('decal');
    const PY = TOP + 0.004;
    const rect = (g, a0, b0, a1, b1, y = PY) => g.quad(w3(a0, b0, y), w3(a1, b0, y), w3(a1, b1, y), w3(a0, b1, y), UP);
    const LW = 0.12;
    const lines = new Set();
    for (const q of BAYS) {
      if (q.acc) rect(gb, q.a0 + 0.08, q.b0 + 0.08, q.a1 - 0.08, q.b1 - 0.08, PY - 0.001);
      // vạch hai bên (gộp vạch chung), vạch đầu ô (phía đầu xe)
      for (const a of [q.a0, q.a1]) {
        const k = a.toFixed(2) + ':' + q.b0;
        if (lines.has(k)) continue;
        lines.add(k);
        rect(gw, a - LW / 2, q.b0, a + LW / 2, q.b1);
      }
      const bh = q.nose > 0 ? q.b1 : q.b0;
      rect(gw, q.a0 - LW / 2, bh - LW / 2, q.a1 + LW / 2, bh + LW / 2);
      if (q.acc) {
        // biểu tượng xe lăn giữa ô, đầu hình hướng về đầu xe
        const c = [(q.a0 + q.a1) / 2, (q.b0 + q.b1) / 2],
          h = 0.85 * q.nose;
        const v = (da, db, u, w) => w3(c[0] + da, c[1] + db, PY + 0.001, u, w);
        gd.quad(v(-0.85, -h, 0, 0), v(0.85, -h, 0.5, 0), v(0.85, h, 0.5, 1), v(-0.85, h, 0, 1), UP);
      }
    }
    for (const q of HATCH) {
      rect(gw, q.a0, q.b0, q.a0 + LW, q.b1);
      rect(gw, q.a1 - LW, q.b0, q.a1, q.b1);
      const v = (a, b, u, w) => w3(a, b, PY + 0.001, u, w);
      for (let b = q.b0; b < q.b1 - 1e-3; b += 1.5) {
        const b1 = Math.min(q.b1, b + 1.5),
          f = (b1 - b) / 1.5;
        gd.quad(v(q.a0 + LW, b, 0.5, 0), v(q.a1 - LW, b, 1, 0), v(q.a1 - LW, b1, 1, f), v(q.a0 + LW, b1, 0.5, f), UP);
      }
    }
    // vạch đi bộ qua lối chạy nam (cổng <-> lối dắt)
    for (let b = 2.35; b < 8 - 0.3; b += 1.0) rect(gw, GATE.a - 1.2, b, GATE.a + 1.2, b + 0.5);
    // vạch dừng + mũi tên ở miệng bãi (xe ra nhường đường đi bộ / xe vào)
    rect(gw, 1.2, 2.3, 1.6, ROAD_B - 0.1);
    for (let b = ROAD_B + 0.15; b < ROAD_B + RP - 0.3; b += 0.9) rect(gw, 1.25, b, 1.55, b + 0.5); // tim đứt lối vào
    // vạch đi bộ đầu cầu trên đường vào
    for (let l = -RP + 0.3; l < RP - 0.4; l += 1.0) {
      const v = [onRoad(ZEBRA_S[0], l, 0.013), onRoad(ZEBRA_S[0], l + 0.5, 0.013), onRoad(ZEBRA_S[1], l + 0.5, 0.013), onRoad(ZEBRA_S[1], l, 0.013)];
      gw.quad(...v, UP);
    }
  }

  /* ---- cột đèn LED 8 m ---- */
  const lamps = [];
  for (const a of [5, 17.5, 30, 42.5]) lamps.push({ p: hpW(a, WID + 0.66), y: COPE, d: [-HP.vx, -HP.vz] });
  for (const a of [24, 40]) lamps.push({ p: hpW(a, 0.35), y: walkTop(a), d: [HP.vx, HP.vz] });
  lamps.push({ p: hpW(LEN + 0.66, 14.8), y: COPE, d: [-HP.ux, -HP.uz] });
  for (const L of lamps) circles.push({ x: L.p[0], z: L.p[1], r: 0.2, y: Y });

  /* ---- giá long môn vượt đường vào, ngay sau đầu cầu ---- */
  // chân trái (phía đảo): trên đất sau vỉa hè; chân phải (phía biển): cọc bê tông từ đáy biển lên, sau hộ lan tôn sóng
  const GS = 7.5,
    GP = wayAt(RW, GS),
    legs = [
      { l: RP + RWALK + 0.75, pile: false },
      { l: -(RP + 1.45), pile: true },
    ].map((L) => {
      const [x, , z] = onRoad(GS, L.l);
      return { ...L, x, z };
    }),
    BEAM_Y = GP.y + 6.75; // tim dầm ngang
  for (const L of legs) circles.push({ x: L.x, z: L.z, r: L.pile ? 0.5 : 0.35, y: GP.y });

  /* ---------------- dựng mesh ---------------- */
  const root = new THREE.Group();
  root.name = 'hnpark';
  const det = new THREE.Group();
  root.add(det);
  for (const [k, g] of Object.entries(G)) {
    if (k.startsWith('_')) continue;
    const bg = g.geo();
    if (!bg) continue;
    const m = new THREE.Mesh(bg, M[k]);
    m.name = 'hnpark-' + k;
    m.receiveShadow = true;
    m.castShadow = !/paint|decal|asphalt|pavers/.test(k);
    root.add(m);
  }
  {
    const posts = new THREE.Mesh(mergeGeometries(G._posts), M.steel);
    posts.castShadow = true;
    det.add(posts);
    const pil = mergeGeometries(G._pillars.map((g) => (g.index ? g.toNonIndexed() : g)));
    boxUV(pil, 1.2);
    const pm = new THREE.Mesh(pil, M.kerb);
    pm.castShadow = pm.receiveShadow = true;
    root.add(pm);
  }
  // biển xe lăn trên trụ cổng (mặt quay vào bãi)
  {
    const [x, z] = hpW(GATE.a - GATE.hw - 0.22, RAIL_O + 0.215);
    const g = new THREE.PlaneGeometry(0.34, 0.34);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i));
    const plate = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: M.decal.map, color: 0xffffff, roughness: 0.5, transparent: false }));
    // nền xanh phía sau ký hiệu trắng
    const back = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.38), new THREE.MeshStandardMaterial({ color: 0x1d5fae, roughness: 0.5 }));
    const grp = new THREE.Group();
    back.position.z = -0.002;
    grp.add(back, plate);
    plate.material.transparent = true;
    plate.material.alphaTest = 0.35;
    grp.position.set(x, COPE + 0.95, z);
    grp.rotation.y = Math.atan2(HP.vx, HP.vz);
    det.add(grp);
  }
  // đèn
  const pools = [];
  const glowMeshes = [];
  {
    const base = new THREE.CylinderGeometry(0.2, 0.24, 0.45, 10).translate(0, 0.225, 0);
    const shaft = new THREE.CylinderGeometry(0.065, 0.1, 8, 10).translate(0, 4, 0);
    const arm = new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6).rotateZ(Math.PI / 2 - 0.12).translate(0.78, 8.05, 0);
    const head = new THREE.BoxGeometry(0.7, 0.15, 0.3).translate(1.6, 8.18, 0);
    const lens = new THREE.BoxGeometry(0.58, 0.03, 0.22).translate(1.6, 8.09, 0);
    const poleG = mergeGeometries([base, shaft, arm, head].map((g) => g.toNonIndexed()));
    const poolM = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffd9a0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    const poolG = new THREE.PlaneGeometry(15, 15).rotateX(-Math.PI / 2);
    const m4 = new THREE.Matrix4(),
      q4 = new THREE.Quaternion(),
      e3 = new THREE.Euler(),
      v3 = new THREE.Vector3(),
      one = new THREE.Vector3(1, 1, 1);
    const pole = new THREE.InstancedMesh(poleG, M.galv, lamps.length),
      glow = new THREE.InstancedMesh(lens, M.glow, lamps.length),
      pool = new THREE.InstancedMesh(poolG, poolM, lamps.length);
    lamps.forEach((L, i) => {
      m4.compose(v3.set(L.p[0], L.y, L.p[1]), q4.setFromEuler(e3.set(0, Math.atan2(-L.d[1], L.d[0]), 0)), one);
      pole.setMatrixAt(i, m4);
      glow.setMatrixAt(i, m4);
      m4.compose(v3.set(L.p[0] + L.d[0] * 1.6, TOP + 0.03, L.p[1] + L.d[1] * 1.6), q4.identity(), one);
      pool.setMatrixAt(i, m4);
    });
    pole.castShadow = true;
    for (const m of [pole, glow, pool]) m.computeBoundingSphere();
    pool.visible = false;
    det.add(pole, glow, pool);
    pools.push(pool);
    glowMeshes.push(glow);
    var poolMat = poolM;
  }
  // giá long môn: 2 cột ống + dầm hộp + bệ / cọc bê tông + biển hai mặt
  {
    const parts = [],
      conc = [];
    const tx = GP.tx,
      tz = GP.tz,
      yaw = Math.atan2(-tz, tx); // x cục bộ = hướng tuyến (về phía bãi)
    for (const L of legs) {
      const g0 = hAt(L.x, L.z),
        y0 = L.pile ? GP.y + 0.12 : Math.max(g0, GP.y - 0.15) + 0.18; // mặt bệ
      if (L.pile) {
        // cọc tròn D 1.0 từ dưới đáy biển lên tới mặt bệ, mũ cọc vuông
        const yb = Math.min(g0, GP.y - 2) - 1.5;
        conc.push(new THREE.CylinderGeometry(0.5, 0.55, y0 - 0.3 - yb, 18).translate(L.x, (y0 - 0.3 + yb) / 2, L.z));
      }
      const pl = new THREE.BoxGeometry(1.1, 0.6, 1.1).translate(0, -0.3, 0);
      pl.rotateY(yaw);
      pl.translate(L.x, y0, L.z);
      conc.push(pl);
      const bp = new THREE.BoxGeometry(0.55, 0.03, 0.55).translate(0, 0.015, 0);
      bp.rotateY(yaw);
      bp.translate(L.x, y0, L.z);
      parts.push(bp);
      const h = BEAM_Y + 0.35 - y0;
      parts.push(new THREE.CylinderGeometry(0.15, 0.18, h, 14).translate(L.x, y0 + h / 2, L.z));
      parts.push(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 14).translate(L.x, BEAM_Y + 0.38, L.z));
    }
    // dầm hộp ngang tuyến
    const span = Math.hypot(legs[0].x - legs[1].x, legs[0].z - legs[1].z);
    const beam = new THREE.BoxGeometry(0.42, 0.62, span + 0.4);
    beam.rotateY(Math.atan2(tz, -tx)); // z cục bộ = pháp tuyến trái (tz, −tx)
    beam.translate((legs[0].x + legs[1].x) / 2, BEAM_Y, (legs[0].z + legs[1].z) / 2);
    parts.push(beam);
    const steel = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
    boxUV(steel, 1.5);
    const sm = new THREE.Mesh(steel, M.steel);
    sm.castShadow = sm.receiveShadow = true;
    sm.name = 'hnpark-gantry';
    root.add(sm);
    const cg = mergeGeometries(conc.map((g) => (g.index ? g.toNonIndexed() : g)));
    boxUV(cg, 1);
    const cm = new THREE.Mesh(cg, M.kerb);
    cm.castShadow = cm.receiveShadow = true;
    root.add(cm);
    // biển: mặt quay về phía bãi (xe ra cầu nhìn thấy) "Cầu Hòn Ngọc"; mặt quay ra cầu (xe vào) "Bãi đỗ Hòn Ngọc"
    const tex = gantryTex();
    const faceM = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.1, normalMap: pbr('painted_metal004', 1024).normalMap, envMapIntensity: 0.6 });
    const PW = 4.8,
      PH = 1.35;
    for (const [side, u0] of [
      [1, 0],
      [-1, 0.5],
    ]) {
      const g = new THREE.BoxGeometry(0.05, PH, PW);
      const uv = g.attributes.uv,
        n = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        const front = n.getX(i) * side > 0.5;
        uv.setXY(i, front ? u0 + uv.getX(i) * 0.5 : 0.25, front ? uv.getY(i) : 0.02);
      }
      const mesh = new THREE.Mesh(g, faceM);
      mesh.castShadow = true;
      mesh.rotation.y = yaw;
      const [px, , pz] = onRoad(GS + side * 0.25, 0.3);
      mesh.position.set(px, BEAM_Y - 0.1, pz);
      root.add(mesh);
    }
  }

  scene.add(root);
  const reg = registerRegion({ name: 'hnPark', center: { x: HN_PARK.x + 6, z: HN_PARK.z + 2 }, radius: 46, top: 12, bottom: -14, objects: [root], detail: [det], near: 420 });

  /* ---------------- va chạm + mặt đi (vỉa hè) ---------------- */
  const zone = {
    drive: true,
    floor(x, z, f) {
      const y = walkY(x, z);
      return y != null && f > y - 1.3 && f < y + 2.5 ? y : null;
    },
    ceil: () => 1e9,
    surf(x, z, g) {
      const y = walkY(x, z);
      return y != null && Math.abs(g - y) < 0.05 ? 'stone' : null;
    },
  };
  function walkY(x, z) {
    const [a, b] = hpL(x, z);
    if (a >= 0 && a <= LEN && b >= 0 && b <= WALK) return walkTop(a);
    if (a < 0.05 && a > -30) {
      const q = roadQ(x, z);
      if (q && q.w === RW && q.l > RP && q.l <= RP + RWALK + 0.02) return q.y + roadWalkTop(q.s);
    }
    return null;
  }
  walker?.addStatic({ segs, circles, zones: [zone] });

  function setNight(k) {
    M.glow.emissiveIntensity = 2.6 * k;
    M.glow.color.setRGB(0.16 + 0.5 * k, 0.16 + 0.47 * k, 0.15 + 0.38 * k);
    poolMat.opacity = 0.3 * k;
    for (const p of pools) p.visible = k > 0.02;
  }
  setNight(0);
  return { group: root, region: reg, setNight, segs, circles, zone, bays: BAYS.length, BAY_D };
}

/** UV theo hộp (chiếu theo pháp tuyến trội) cho khối gộp */
function boxUV(g, sc) {
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position,
    n = g.attributes.normal,
    uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)),
      ay = Math.abs(n.getY(i)),
      az = Math.abs(n.getZ(i));
    const [u, v] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = u / sc;
    uv[i * 2 + 1] = v / sc;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
