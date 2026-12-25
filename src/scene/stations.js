/* Ba ga tàu hỏa: Hòn Tây (trên cầu cạn đầu Cầu Tây, đầu cuối), Bản Mây (nền cắt sườn, ga đi qua), Hoàng Hôn (nền cắt sườn bắc
 * đảo chính, đầu cuối; lối vào là sảnh ga phía nam — stationhall.js — nên lan can chừa trống trước dãy cửa sảnh).
 * Mỗi ga: sân ga cao (mặt +0.95 so với mặt ray, bậc lên toa 0.15 m) lát Square Concrete Pavers, dải cảnh báo Anti Slip Concrete
 * sát mép, mái tôn (Painted Metal Shutter) trên cột thép, đèn dải dưới mái (tự phát sáng ban đêm), ghế gỗ Teak, biển tên ga
 * hai mặt (chữ vẽ canvas), lan can mép ngoài, dốc / cầu thang xuống đất, trụ chặn cuối tuyến (Painted Metal 004).
 * Va chạm: mặt sân ga / dốc / bậc (floor), lan can (segs), cột + ghế (circles). */
import * as THREE from 'three';
import { PLAT, STN, TRK, Y } from './railsite.js';
import { boxG, glow, mat, signTex, sweep, tileOf } from './railgeo.js';
import { mirror } from './railbridge.js';
import { HALL_GAP } from './stationhallsite.js';

const { main } = TRK;
const REG = { ht: 'railWest', bm: 'railMtnN', hh: 'railMain' };
const RAMP = 14; // dốc xuống ở đầu sân ga (m)

export function addStations({ R, segs: SEGS }) {
  const segs = [],
    circles = [],
    floors = [];
  const P = Y.platform;
  const sideProf = (pr, side) => (side > 0 ? pr : mirror(pr));
  const W = (s, d, o = {}) => {
    const p = main.at(s, o);
    o.wx = p.x + p.tz * d;
    o.wz = p.z - p.tx * d;
    return o;
  };
  const glowLamp = glow(0xfff1d6, 1.1);
  const signs = [];

  for (const st of STN) {
    const r = R(REG[st.id]),
      sd = st.side,
      { inner, outer } = PLAT,
      bottom = st.id == 'ht' ? -2.9 : st.id == 'bm' ? -0.9 : -0.7;
    let s0 = st.s0,
      s1 = st.s1;
    // thân sân ga (bê tông) + mặt lát + dải cảnh báo
    const body = [
      [inner + 0.05, bottom],
      [outer, bottom],
      [outer, P],
      [inner, P],
      [inner, P - 0.25],
      [inner + 0.05, P - 0.3],
    ];
    r.bin.add('deck', sweep(main, s0, s1, sideProf(body, sd), { tile: tileOf('deck'), closed: true, cap0: true, cap1: true, step: 4 }));
    r.bin.add('pave', sweep(main, s0, s1, sideProf([[outer, P + 0.006], [inner + 0.62, P + 0.006]], sd), { tile: tileOf('pave'), step: 4 }));
    r.bin.add('tactile', sweep(main, s0, s1, sideProf([[inner + 0.62, P + 0.008], [inner, P + 0.008]], sd), { tile: tileOf('tactile'), step: 4 }));
    // vạch vàng an toàn sơn trên mép
    floors.push({ st, s0, s1, a: inner, b: outer, y: () => P });
    // dốc xuống (Bản Mây: đầu tây xuống lề; Hòn Tây: đầu tây xuống nền đầu cụt)
    if (st.id == 'bm' || st.id == 'ht') {
      const ra = s0 - RAMP,
        lo = st.id == 'bm' ? -0.5 : -0.2;
      const rampProf = (s) => {
        const y = lo + (P - lo) * Math.max(0, Math.min(1, (s - ra) / RAMP));
        return sideProf(
          [
            [inner + 0.05, bottom],
            [outer, bottom],
            [outer, y],
            [inner, y],
          ],
          sd,
        );
      };
      r.bin.add('deck', sweep(main, ra, s0, rampProf, { tile: tileOf('deck'), closed: true, step: 2, cap0: true }));
      r.bin.add(
        'pave',
        sweep(
          main,
          ra,
          s0,
          (s) => {
            const y = lo + (P - lo) * Math.max(0, Math.min(1, (s - ra) / RAMP)) + 0.006;
            return sideProf([[outer, y], [inner, y]], sd);
          },
          { tile: tileOf('pave'), step: 2 },
        ),
      );
      floors.push({ st, s0: ra, s1: s0, a: inner, b: outer, y: (s) => lo + (P - lo) * Math.max(0, Math.min(1, (s - ra) / RAMP)) });
    }
    // lan can mép ngoài (Hoàng Hôn: chừa trống trước dãy cửa sảnh ga)
    const gapS = st.id == 'hh' ? HALL_GAP : null;
    const railRun = (a, b) => {
      if (b - a < 0.5) return;
      r.dbin.add('handrail', sweep(main, a, b, sideProf([[outer - 0.08, P + 1.05], [outer - 0.02, P + 1.05], [outer - 0.02, P + 1.1], [outer - 0.08, P + 1.1]], sd), { tile: 1, closed: true, step: 4 }));
      r.dbin.add('handrail', sweep(main, a, b, sideProf([[outer - 0.07, P + 0.5], [outer - 0.03, P + 0.5], [outer - 0.03, P + 0.53], [outer - 0.07, P + 0.53]], sd), { tile: 1, closed: true, step: 4 }));
      const o = {};
      for (let s = a; s <= b + 0.01; s += 2) {
        W(Math.min(s, b), sd * (outer - 0.05), o);
        r.dbin.add('handrail', boxG(o.wx, o.y + P + 0.55, o.wz, 0.05, 1.1, 0.05, 0, 1));
      }
      const n = Math.max(1, Math.ceil((b - a) / 10));
      for (let i = 0; i < n; i++) {
        const A = W(a + ((b - a) * i) / n, sd * (outer - 0.05)),
          B = W(a + ((b - a) * (i + 1)) / n, sd * (outer - 0.05));
        segs.push({ ax: A.wx, az: A.wz, bx: B.wx, bz: B.wz, r: 0.12, bot: Math.min(A.y, B.y) + P - 1.5, top: Math.max(A.y, B.y) + P + 1.05 });
      }
    };
    if (gapS) {
      railRun(s0, gapS[0]);
      railRun(gapS[1], s1);
    } else railRun(st.id == 'ht' ? s0 : s0 - (st.id == 'bm' ? RAMP : 0), s1);
    // đầu sân ga (phía không có dốc): chắn ngang
    {
      const e = st.id == 'hh' ? [s0, s1] : [s1];
      for (const s of e) {
        const A = W(s, sd * (inner + 0.4)),
          B = W(s, sd * (outer - 0.05));
        segs.push({ ax: A.wx, az: A.wz, bx: B.wx, bz: B.wz, r: 0.12, bot: A.y + P - 1.5, top: A.y + P + 1.05 });
        r.dbin.add('handrail', boxG((A.wx + B.wx) / 2, A.y + P + 1.07, (A.wz + B.wz) / 2, Math.hypot(B.wx - A.wx, B.wz - A.wz), 0.05, 0.05, Math.atan2(-(B.wz - A.wz), B.wx - A.wx), 1));
      }
    }

    /* mái + cột + đèn */
    const cL = st.id == 'bm' ? 64 : st.s1 - st.s0 - 6,
      c0 = st.mid - cL / 2,
      c1 = st.mid + cL / 2,
      colD = sd * 4.7,
      roofIn = 2.0,
      roofOut = outer + 0.5;
    const roofY = (d) => P + 4.05 + (Math.abs(d) - roofIn) * 0.09;
    r.bin.add(
      'roof',
      sweep(
        main,
        c0,
        c1,
        sideProf(
          [
            [roofIn, roofY(roofIn) - 0.12],
            [roofOut, roofY(roofOut) - 0.12],
            [roofOut, roofY(roofOut)],
            [roofIn, roofY(roofIn)],
          ],
          sd,
        ),
        { tile: tileOf('roof'), closed: true, cap0: true, cap1: true, step: 4 },
      ),
    );
    // xà dọc dưới mái
    r.bin.add('column', sweep(main, c0, c1, sideProf([[4.5, roofY(4.6) - 0.55], [4.9, roofY(4.6) - 0.55], [4.9, roofY(4.6) - 0.12], [4.5, roofY(4.6) - 0.12]], sd), { tile: 1.5, closed: true, step: 4 }));
    const o = {};
    for (let s = c0 + 2; s <= c1 - 1.9; s += 8) {
      W(s, colD, o);
      const y0 = o.y + P,
        y1 = o.y + roofY(4.7) - 0.12;
      r.bin.add('column', boxG(o.wx, (y0 + y1) / 2, o.wz, 0.26, y1 - y0, 0.26, Math.atan2(-o.tz, o.tx), 1.5));
      // công xôn đỡ mái
      const A = W(s, sd * roofIn),
        B = W(s, sd * roofOut);
      r.bin.add('column', boxG((A.wx + B.wx) / 2, o.y + roofY(4.7) - 0.3, (A.wz + B.wz) / 2, 0.16, 0.3, roofOut - roofIn, Math.atan2(-o.tz, o.tx), 1.5));
      circles.push({ x: o.wx, z: o.wz, r: 0.22, y: y0 });
      // đèn dải dưới mái
      const L = W(s + 4, sd * 3.3);
      if (s + 4 < c1 - 1) r.det.add(lampMesh(L.wx, o.y + roofY(3.3) - 0.2, L.wz, Math.atan2(-o.tz, o.tx), glowLamp));
    }
    // ghế chờ
    for (let s = c0 + 6; s < c1 - 4; s += 16) {
      if (gapS && s > gapS[0] - 1.2 && s < gapS[1] + 1.2) continue; // trước cửa sảnh ga
      const B = W(s, sd * 5.75),
        yaw = Math.atan2(-B.tz, B.tx);
      bench(r, B.wx, B.y + P, B.wz, yaw, sd);
      circles.push({ x: B.wx, z: B.wz, r: 0.55, y: B.y + P });
    }
    // biển tên ga treo dưới mái (2 chiếc, hai mặt) + cột biển đầu sân ga
    const nextOf = { ht: 'Đi Bản Mây · Hoàng Hôn', bm: 'Hòn Tây ⇄ Hoàng Hôn', hh: 'Đi Bản Mây · Hòn Tây' };
    const tx = signTex(st.name, nextOf[st.id]);
    const sMat = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.55, metalness: 0, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: 0.05 });
    signs.push(sMat);
    for (const k of [0.27, 0.73]) {
      const s = c0 + cL * k,
        A = W(s, sd * 3.6),
        yaw = Math.atan2(-A.tz, A.tx),
        y = A.y + roofY(3.6) - 1.05;
      const g = new THREE.PlaneGeometry(3.4, 0.85);
      for (const f of [0, Math.PI]) {
        const m = new THREE.Mesh(g, sMat);
        m.position.set(A.wx, y, A.wz);
        m.rotation.set(0, yaw + f, 0);
        m.translateZ(0.035);
        r.det.add(m);
      }
      r.dbin.add('signFrame', boxG(A.wx, y, A.wz, 3.5, 0.95, 0.06, yaw, 1));
      for (const e of [-1.4, 1.4]) {
        const Q = W(s + e, sd * 3.6);
        r.dbin.add('signFrame', boxG(Q.wx, (y + 0.47 + A.y + roofY(3.6) - 0.12) / 2, Q.wz, 0.04, A.y + roofY(3.6) - 0.12 - y - 0.47, 0.04, yaw, 1));
      }
    }
    // cột biển đầu sân ga (lối vào)
    {
      const s = st.id == 'hh' ? gapS[1] + 3 : s0 + 1.5,
        A = W(s, sd * (st.id == 'hh' ? outer - 0.6 : 5.9)),
        yaw = Math.atan2(-A.tz, A.tx) + Math.PI / 2;
      const y = A.y + P + 2.6;
      r.dbin.add('signFrame', boxG(A.wx, A.y + P + 1.1, A.wz, 0.12, 2.2, 0.12, yaw, 1));
      const g = new THREE.PlaneGeometry(2.4, 0.6);
      for (const f of [0, Math.PI]) {
        const m = new THREE.Mesh(g, sMat);
        m.position.set(A.wx, y, A.wz);
        m.rotation.set(0, yaw + f, 0);
        m.translateZ(0.04);
        r.det.add(m);
      }
      r.dbin.add('signFrame', boxG(A.wx, y, A.wz, 2.5, 0.7, 0.07, yaw, 1));
      circles.push({ x: A.wx, z: A.wz, r: 0.15, y: A.y + P });
    }
    // cột đèn đầu sân ga
    for (const s of [s0 + 3, s1 - 3]) {
      if (s > c0 - 1 && s < c1 + 1) continue;
      const A = W(s, sd * (outer - 0.45));
      r.dbin.add('column', boxG(A.wx, A.y + P + 2.2, A.wz, 0.14, 4.4, 0.14, 0, 1));
      r.det.add(lampMesh(A.wx, A.y + P + 4.45, A.wz, Math.atan2(-A.tz, A.tx), glowLamp, 0.5));
      circles.push({ x: A.wx, z: A.wz, r: 0.15, y: A.y + P });
    }
    // trụ chặn cuối tuyến
    if (st.end) buffer(r, st.end == 'start' ? 1.6 : main.L - 1.4, st.end == 'start' ? -1 : 1);
  }
  // trụ chặn cuối nhánh hàng + cuối đường dạt ga hàng (bãi ray nhà máy điện)
  buffer(R('railSpur'), TRK.spur.L - 1.4, 1, TRK.spur);
  buffer(R('railSpur'), TRK.yard.L - 1.4, 1, TRK.yard);
  function buffer(r, s, dir, T = main) {
    const p = T.at(s, {}),
      yaw = Math.atan2(-p.tz, p.tx);
    // khung thép sơn đỏ + 2 giảm chấn + tấm chắn sọc
    r.bin.add('buffer', boxG(p.x, p.y + 0.55, p.z, 0.5, 1.3, 2.9, yaw, 1.5));
    for (const d of [-0.88, 0.88]) {
      const x = p.x + p.tz * d,
        z = p.z - p.tx * d;
      r.bin.add('anchor', boxG(x - dir * p.tx * 0.45, p.y + 0.95, z - dir * p.tz * 0.45, 0.7, 0.36, 0.36, yaw, 1));
      r.bin.add('buffer', boxG(x + dir * p.tx * 0.9, p.y + 0.15, z + dir * p.tz * 0.9, 2.2, 0.16, 0.18, yaw + 0.45 * dir * Math.sign(d), 1.5));
    }
    circles.push({ x: p.x, z: p.z, r: 1.4, y: p.y });
  }
  function bench(r, x, y, z, yaw, sd) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      off = (a, b) => [x + a * c + b * s * 1, z - a * s + b * c * 1];
    void off;
    // ngồi quay ra phía ray: lưng ghế phía ngoài
    const nx = -s * sd,
      nz = -c * sd;
    r.bin.add('wood', boxG(x, y + 0.44, z, 1.9, 0.06, 0.42, yaw, 1.2));
    r.bin.add('wood', boxG(x - nx * 0.21, y + 0.72, z - nz * 0.21, 1.9, 0.38, 0.05, yaw, 1.2));
    for (const e of [-0.8, 0.8]) r.bin.add('column', boxG(x + c * e, y + 0.22, z - s * e, 0.06, 0.44, 0.4, yaw, 1));
  }
  function lampMesh(x, y, z, yaw, m, len = 1.2) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.16), m);
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    return mesh;
  }

  /* mặt đi */
  function floor(x, z, f) {
    const q = main.near(x, z);
    if (!q) return null;
    let y = null;
    for (const F of floors) {
      if (q.s < F.s0 || q.s > F.s1) continue;
      const d = F.st.side * q.d;
      if (d < F.a || d > F.b) continue;
      const v = q.y + F.y(q.s);
      if (f > v - 2.6 && (y == null || v > y)) y = v;
    }
    return y;
  }
  /** (x,z) thuộc sân ga / dốc / bậc (cho hoa, cây) */
  function busy(x, z) {
    const q = main.near(x, z);
    if (!q) return false;
    for (const F of floors) {
      if (q.s < F.s0 - 1.5 || q.s > F.s1 + 1.5) continue;
      const d = F.st.side * q.d;
      if (d > F.a - 2.6 && d < F.b + 1.2) return true;
    }
    return false;
  }
  /** ga mà người đang đứng trên sân ga (feet: độ cao chân) */
  function at(x, z, feet) {
    const q = main.near(x, z);
    if (!q) return null;
    for (const st of STN) {
      if (q.s < st.s0 - RAMP - 2 || q.s > st.s1 + 2) continue;
      const d = st.side * q.d;
      if (d > PLAT.inner - 0.3 && d < PLAT.outer + 3 && feet > q.y - 1) return st;
    }
    return null;
  }
  void SEGS;
  return { floor, busy, at, segs, circles, signs };
}
