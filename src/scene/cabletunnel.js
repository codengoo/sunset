/* Hầm nhánh tới ga cáp treo A: ống hầm (vách / trần Rock Face 03, sàn Grey Stone Path lát kín + lớp lót vữa),
 * rẽ từ vách nam hầm nhánh hải đăng (vòng đá cuốn ở ngã ba), cửa vòm đá đẽo (Medieval Blocks 02) ở sườn ngay sau ga,
 * rãnh có tường chắn đá phiến (Castle Wall Slates, nhám, không kim loại), cầu thang đá đều bậc lên mặt đất,
 * chiếu nghỉ lát đá nối sang chân bậc lối vào sau ga. Đèn lồng trên giá sắt gỉ do tunnel.js dựng chung.
 * Vách tây bắc có lỗ rẽ sang hầm dưới biển Hòn Ngọc (quãng CAB_T_HN, hnroute.js; ống + vòng đá cuốn + biển do hntunnel.js dựng).
 * Hình học ở cableroute.js; được gọi từ addTunnel (dùng chung vật liệu / ánh đèn hầm). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAB, CAB_FP, CAB_GT, CAB_HW as HW, CAB_J, CAB_LAND_V, CAB_TP, CAB_U_END, CAB_U_TOP, CJ_T, cabAt, cabF, cabFL, cabNear, cabRollK, cabStepTop, cabXZ } from './cableroute.js';
import { hAt } from './terrain.js';
import { hBase } from './height.js';
import { stoneLook } from './paths.js';
import { natStoneMat, roughSlab, stepSlabs, stoneTint } from './natstone.js';
import { matte, pbrMat } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm } from './util.js';
import { CAB_T_HN, HN_J, HN_J_LAMP } from './hnroute.js';

const WALL_H = 2.2,
  ARCH_TOP = WALL_H + HW;
const CP = CAB.pts;
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);

/**
 * @param group nhóm của đường hầm
 * @param o { texSize, tunnelLight, profile, archRing, underlay, mortarM, BP (đường tâm hầm nhánh hải đăng) }
 * @returns { segs, zone, lamps }
 */
export function buildCableTunnel(group, { texSize, tunnelLight, profile, archRing, underlay, mortarM, BP }) {
  const K = rngKit(mulberry32(5521)),
    segs = [],
    lamps = [];
  const Pp = cabAt(CAB_TP),
    f = (v) => v.toFixed(3),
    // ánh sáng trời trong hầm: tối dần khi đi sâu vào từ cửa vòm (theo trục vào núi ở cửa)
    insExpr = { portal: [Pp.x, Pp.z, -Pp.tx, -Pp.tz] };
  const rockM = tunnelLight(matte(pbrMat('rock_face_03', texSize, 1, { side: THREE.DoubleSide }), { sat: 0.45, k: 0.9, moss: 0.15, rough: 0.85, env: 0.2 }), insExpr);
  const stoneM = tunnelLight(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.35 }), texSize, 0.55, 0.5), insExpr);
  // đá lát ngoài trời (rãnh, bậc, chiếu nghỉ): phiến đá tự nhiên (natstone.js) xám ấm, mỗi phiến đậm nhạt, rêu khe / mép dưới, bùn chân
  const outM = tunnelLight(natStoneMat(texSize, { env: 0.3 }), insExpr),
    KN = rngKit(mulberry32(8123));
  const blockM = tunnelLight(
    stoneLook(new THREE.MeshStandardMaterial({ color: 0xa29d94, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.3 }), texSize, 0.5, 0.45, 'medieval_blocks_02'),
    insExpr,
  );
  // tường rãnh ngoài trời: đá phiến xây, nhám hẳn, không kim loại, sáng như đá thật (không tối đen)
  const wallM = stoneLook(
    new THREE.MeshStandardMaterial({ color: 0xaca79e, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.6 }),
    texSize,
    0.45,
    0.5,
    'castle_wall_slates',
  );

  /* --- ống đá theo đường tâm (đỉnh lồi lõm chỉ đẩy ra ngoài; phẳng ở ngã ba và ở cửa vòm) --- */
  const tEnd = CAB_TP + 0.15;
  {
    const P = profile(),
      pos = [],
      uv = [],
      idx = [],
      per = [0];
    for (let i = 1; i < P.length; i++) per.push(per[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const rings = CP.filter((p) => p.t < tEnd).map((p) => ({ ...p, F: cabF(p.t) }));
    rings.push({ ...cabAt(tEnd), t: tEnd, F: cabF(tEnd) });
    // vòng dày (mỗi 0.125 m) quanh lỗ rẽ Hòn Ngọc: mép vòm thu về đường giao hai vòm bám sát đường cong, không hở khe
    const meshRings = [];
    rings.forEach((p, k) => {
      const q = rings[k + 1];
      meshRings.push(p);
      if (q && q.t > CAB_T_HN - HW - 0.6 && p.t < CAB_T_HN + HW + 0.6)
        for (let j = 1; j < 4; j++) {
          const u = j / 4,
            t = p.t + (q.t - p.t) * u,
            nx = p.nx + (q.nx - p.nx) * u,
            nz = p.nz + (q.nz - p.nz) * u,
            nl = Math.hypot(nx, nz);
          meshRings.push({ x: p.x + (q.x - p.x) * u, z: p.z + (q.z - p.z) * u, t, nx: nx / nl, nz: nz / nl, tx: nz / nl, tz: -nx / nl, F: cabF(t) });
        }
    });
    /* vòm giao ở ngã ba: ống bắt đầu trong vách hầm hải đăng (cách trục HW - 0.15), còn phần vòm (cao hơn WALL_H) kéo lùi vào
     * tới đúng giao tuyến với vòm hầm hải đăng: hai vòm cùng bán kính, cùng chân vòm, nên điểm vòm lệch ngang l gặp vòm kia ở
     * khoảng cách |l| tính từ trục hầm hải đăng (+6cm chồng mí). Thiếu hàng đỉnh này là khe hở trên đỉnh lỗ rẽ, nhìn xuyên lên
     * mặt đất (địa hình chỉ có một mặt) thấy trời và cây. Phần vách (≤ WALL_H) giữ nguyên chỗ cũ. */
    {
      const r0 = rings[0];
      P.forEach(([l, h], i) => {
        const b = h > WALL_H + 1e-4 ? Math.max(0, HW - 0.15 - Math.abs(l) + 0.06) : 0;
        pos.push(r0.x + r0.nx * l - CAB_J.dx * b, r0.F + CAB_J.sB * l + h, r0.z + r0.nz * l - CAB_J.dz * b);
        uv.push(-b / 2.2, per[i] / 2.2);
      });
    }
    meshRings.forEach((p, k) => {
      P.forEach(([l0, h0], i) => {
        /* vòm giao ở lỗ rẽ Hòn Ngọc: phần vòm hầm này phía bên lỗ nằm trong lòng ống kia (lệch ngang m > |u|, u = quãng tính từ
         * tâm lỗ) thu về đúng đường giao hai vòm (chồng mí 8–20 cm) — không thì vòm này che nửa trên miệng vòm kia */
        let l = l0,
          h = h0;
        const u = Math.abs(p.t - CAB_T_HN),
          ov = 0.08 + 0.12 * THREE.MathUtils.clamp((1.3 - u) / 0.4, 0, 1); // chồng mí: 20 cm quanh đỉnh, 8 cm ở chân vòm
        if (l0 * HN_J.side > 0 && h0 >= WALL_H - 1e-4 && u < HW && Math.abs(l0) > u + ov) {
          l = HN_J.side * (u + ov);
          h = WALL_H + Math.sqrt(Math.max(0, HW * HW - l * l));
        }
        const nl = h > WALL_H ? Math.cos(Math.atan2(h - WALL_H, l)) : Math.sign(l),
          nh = h > WALL_H ? Math.sin(Math.atan2(h - WALL_H, l)) : 0,
          // phẳng quanh lỗ rẽ Hòn Ngọc (mép ống kia khít vách; biển chỉ hướng gắn phẳng hai bên lỗ)
          edge = Math.max(0, Math.min(1, p.t / 2.2, (tEnd - p.t) / 1.5, (Math.abs(p.t - CAB_T_HN) - HW - 1.5) / 1.5)),
          o = Math.max(0, fbm(p.t * 0.45 + i * 0.37 + 41, i * 0.61 + p.t * 0.13) - 0.32) * 0.55 * (h < 0 ? 0.3 : 1) * edge,
          L = l + nl * o;
        pos.push(p.x + p.nx * L, p.F + CAB_J.sB * l * cabRollK(p.t) + h + nh * o, p.z + p.nz * L);
        uv.push(p.t / 2.2, per[i] / 2.2);
      });
      // hàng 0 là hàng vòm giao ở ngã ba, ring k nằm ở hàng k + 1
      for (let i = 0; i < P.length - 1; i++) {
        // lỗ rẽ hầm Hòn Ngọc: bỏ vách (dưới chân vòm) bên phía hầm đó, giữa hai vòng nằm trọn trong CAB_T_HN ± HW
        if (k && meshRings[k - 1].t >= CAB_T_HN - HW - 0.05 && p.t <= CAB_T_HN + HW + 0.05 && P[i][0] * HN_J.side > 0 && P[i + 1][0] * HN_J.side > 0 && P[i][1] <= WALL_H + 1e-4 && P[i + 1][1] <= WALL_H + 1e-4) continue;
        const a = k * P.length + i,
          b = a + P.length;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, rockM);
    m.receiveShadow = true;
    group.add(m);
    // vách va chạm hai bên (mỗi 1m) từ mép hầm nhánh hải đăng tới cửa vòm; bên phía hầm Hòn Ngọc chừa lỗ rẽ
    const hA = CAB_T_HN - HW + 0.05,
      hB = CAB_T_HN + HW - 0.05,
      lerp = (t) => {
        const f = THREE.MathUtils.clamp(t / (CAB.L / CAB.n), 0, CAB.n),
          i = Math.min(CAB.n - 1, Math.floor(f)),
          u = f - i,
          a = CP[i],
          b = CP[i + 1];
        return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, nx: a.nx, nz: a.nz, t, F: cabF(t) };
      },
      wall = (a, b, sd) => segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: b.x + b.nx * sd * HW, bz: b.z + b.nz * sd * HW, r: 0.05, top: Math.max(a.F, b.F) + ARCH_TOP });
    for (let k = 2; k < rings.length; k += 2) {
      const a = rings[k - 2],
        b = rings[k];
      for (const sd of [-1, 1]) {
        if (sd == HN_J.side && b.t > hA && a.t < hB) {
          if (a.t < hA) wall(a, lerp(hA), sd);
          if (b.t > hB) wall(lerp(hB), b, sd);
          continue;
        }
        wall(a, b, sd);
      }
    }
    // lớp lót liền dưới sàn trong lòng núi (vữa tối): không hở khe
    group.add(new THREE.Mesh(underlay(rings.map((p) => ({ x: p.x, z: p.z, y: p.F - 0.1 - Math.abs(CAB_J.sB) * (HW + 0.05) * cabRollK(p.t), nx: p.nx, nz: p.nz }))), mortarM));
  }

  /* --- vách hầm nhánh hải đăng hai bên lỗ rẽ (tunnel.js bỏ vách va chạm cả đoạn quanh lỗ): đoạn ngắn tới sát mép ống mới --- */
  if (BP) {
    const at = (t) => {
      const i = THREE.MathUtils.clamp(t / 0.5, 0, BP.length - 1),
        a = BP[Math.floor(i)],
        b = BP[Math.min(BP.length - 1, Math.floor(i) + 1)],
        u = i - Math.floor(i);
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, nx: a.nx, nz: a.nz, F: a.F };
    };
    // vách bên -n (phía nam) quanh lỗ: từ mốc 1m chẵn ngoài lỗ tới mép lỗ
    const h0 = CJ_T - HW + 0.05,
      h1 = CJ_T + HW - 0.05;
    for (const [ta, tb] of [
      [Math.floor((CJ_T - HW) / 1) * 1 - 1, h0],
      [h1, Math.ceil((CJ_T + HW) / 1) * 1 + 1],
    ]) {
      const a = at(ta),
        b = at(tb);
      segs.push({ ax: a.x - a.nx * HW, az: a.z - a.nz * HW, bx: b.x - b.nx * HW, bz: b.z - b.nz * HW, r: 0.05, top: Math.max(a.F, b.F) + ARCH_TOP });
    }
  }

  /* --- sàn lát: 4 dải phiến đá mỗi 0.9m từ ngã ba ra tới chân cầu thang --- */
  {
    const parts = [],
      outP = [];
    const slab = (x, z, y, yaw, w, d, slope, th, out, roll = 0) => {
      const b = new THREE.BoxGeometry(w, th, d);
      b.rotateX(-Math.atan(slope));
      if (roll) b.rotateZ(-Math.atan(roll)); // +x cục bộ = -n
      b.rotateY(yaw + K.r(-0.03, 0.03));
      b.translate(x + K.r(-0.015, 0.015), y - th / 2 + K.r(-0.008, 0.008), z + K.r(-0.015, 0.015));
      if (out) {
        // phiến tự nhiên cùng chỗ / cỡ: bo mép, sứt, mặt lồi lõm, dày xuống đất
        b.dispose();
        const g = roughSlab(w - KN.r(0, 0.03), th, d - KN.r(0, 0.03), KN, { tint: stoneTint(KN, 0.66, 0.8), moss: 0.55, wear: 0.15, bump: 0.01, irr: 0.04 });
        g.rotateX(-Math.atan(slope));
        if (roll) g.rotateZ(-Math.atan(roll));
        g.rotateY(yaw + KN.r(-0.03, 0.03));
        g.translate(x, y + KN.r(-0.012, 0.006), z);
        outP.push(g);
      } else parts.push(b.toNonIndexed());
    };
    for (let t = 0.12; t < CAB.tS - 0.02; t += 0.9) {
      const d = Math.min(0.9, CAB.tS - t),
        p = cabAt(t + d / 2),
        q = cabAt(Math.min(CAB.tS, t + d / 2 + 0.5)),
        slope = (cabF(q.t) - cabF(p.t)) / Math.max(0.05, q.t - p.t),
        yaw = Math.atan2(p.tx, p.tz),
        F = cabF(t + d / 2),
        open = t > CAB_TP - 1;
      const rk = CAB_J.sB * cabRollK(t + d / 2);
      for (const l of [-1.26, -0.42, 0.42, 1.26]) slab(p.x + p.nx * l, p.z + p.nz * l, F + rk * l, yaw, 0.87, open ? d + 0.06 : d - 0.03, slope, open ? 0.35 : 0.16, t > CAB_TP + 0.3, rk);
    }
    const fl = new THREE.Mesh(mergeGeometries(parts), stoneM);
    fl.receiveShadow = true;
    group.add(fl);

    /* cầu thang: mỗi bậc một khối đá nguyên bề ngang rãnh, cắm xuống dưới sàn rãnh (không hở chân) */
    const yaw = Math.atan2(Pp.tx, Pp.tz);
    for (let k = 0; k < CAB.nS; k++) {
      const u = CAB.tS - CAB_TP + (k + 0.5) * CAB.run,
        q = cabXZ(u, 0),
        top = cabStepTop(k),
        th = top - (CAB_FP - 0.35);
      // mỗi bậc ghép 3 phiến không đều (va chạm: mặt bậc phẳng cabStepTop)
      outP.push(...stepSlabs(KN, { x: q.x, z: q.z, yaw: yaw + KN.r(-0.012, 0.012), w: 2 * HW + 0.02, dep: CAB.run + 0.05, top, th, n: 3, moss: 0.55, wear: 0.22, tint: stoneTint(KN, 0.64, 0.78) }));
    }
    /* chiếu nghỉ đỉnh cầu thang: phiến lớn, một bên kéo dài sang chân bậc sau ga; dày xuống tận đất */
    {
      const [v0, v1] = CAB_LAND_V,
        u0 = CAB_U_TOP,
        u1 = CAB_U_END,
        nu = 2,
        nv = Math.max(1, Math.round((v1 - v0) / 0.82));
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nv; j++) {
          const du = (u1 - u0) / nu,
            dv = (v1 - v0) / nv,
            u = u0 + (i + 0.5) * du,
            v = v0 + (j + 0.5) * dv,
            q = cabXZ(u, v),
            g = Math.min(hAt(q.x, q.z), hBase(q.x, q.z)),
            th = Math.max(0.3, CAB_GT - g + 0.3);
          slab(q.x, q.z, CAB_GT, yaw, dv - 0.03, du - 0.03, 0, th, true);
        }
    }
    const fo = new THREE.Mesh(mergeGeometries(outP), outM);
    fo.castShadow = fo.receiveShadow = true;
    group.add(fo);
  }

  /* --- vòng đá cuốn ở ngã ba (trên vách nam hầm nhánh hải đăng) --- */
  const dressed = [];
  {
    const g1 = archRing();
    g1.rotateY(Math.atan2(CAB_J.dx, CAB_J.dz));
    g1.translate(CAB_J.x + CAB_J.dx * (HW - 0.02), CAB_J.F, CAB_J.z + CAB_J.dz * (HW - 0.02));
    dressed.push(g1);
  }

  /* --- cửa vòm: mặt tường đá đẽo có lỗ vòm + vòng đá cuốn + đá khóa; đỉnh tường theo mặt đất --- */
  const F = cabF(CAB_TP),
    yawP = Math.atan2(Pp.tx, Pp.tz),
    // khung cửa: X ngang (theo -n), Z dọc ra ngoài
    toW = (X, Z) => ({ x: Pp.x - Pp.nx * X + Pp.tx * Z, z: Pp.z - Pp.nz * X + Pp.tz * Z });
  {
    const outer = HW + 2.4,
      nat = (X, Z) => {
        const q = toW(X, Z);
        return hBase(q.x, q.z);
      },
      topAt = (X) => Math.max(nat(X, -0.4), nat(X, 0.2)) + 0.35,
      archMin = F + ARCH_TOP + 0.6;
    let top = 0;
    const shape = new THREE.Shape();
    shape.moveTo(-outer, -0.9);
    shape.lineTo(outer, -0.9);
    for (let i = 0; i <= 16; i++) {
      const X = outer - (i / 16) * 2 * outer,
        y = Math.max(topAt(X), Math.abs(X) < HW + 0.9 ? archMin : 0);
      top = Math.max(top, y);
      shape.lineTo(X, y - F);
    }
    shape.closePath();
    const hole = new THREE.Path(),
      P = profile();
    hole.moveTo(P[0][0], -0.9);
    for (const [l, h] of P.slice(1, -1)) hole.lineTo(l, h);
    hole.lineTo(-HW, -0.9);
    hole.closePath();
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1.1, bevelEnabled: false, curveSegments: 12 });
    g.translate(0, 0, -0.9);
    g.rotateY(yawP);
    g.translate(Pp.x, F, Pp.z);
    g.deleteAttribute('uv');
    const wm = new THREE.Mesh(g, blockM);
    wm.castShadow = wm.receiveShadow = true;
    group.add(wm);
    const rg = archRing();
    rg.rotateY(yawP);
    rg.translate(Pp.x + Pp.tx * 0.3, F, Pp.z + Pp.tz * 0.3);
    dressed.push(rg);
    // từ đường mòn / mặt núi phía trên cửa không rơi xuống rãnh (chắn trong bề dày tường, trước mép khoét)
    const a = toW(-outer, -0.75),
      b = toW(outer, -0.75);
    segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.1, top: top + 1, bot: F + ARCH_TOP + 0.3 });
  }

  /* --- tường chắn hai bên rãnh (đỉnh theo mặt đất tự nhiên) + gờ lan can; pháp tuyến đặt tay hướng ra mặt lộ --- */
  {
    const parts = [],
      ts = CP.filter((p) => p.t > CAB_TP - 0.2 && p.t < CAB.tTop - 0.05);
    ts.push({ ...cabAt(CAB.tTop), t: CAB.tTop - 0.05 });
    for (const sd of [-1, 1]) {
      const pos = [],
        nor = [],
        rowsP = [];
      // mặt cắt mỗi hàng: [l, y] từ chân trong lên gờ lan can rồi ra ngoài xuống đất
      for (const p of ts) {
        const nat = (l) => hAt(p.x + p.nx * sd * l, p.z + p.nz * sd * l),
          fl = Math.min(cabF(p.t - 0.3), cabF(p.t + 0.3)),
          top = Math.max(nat(HW + 1.0), nat(HW + 1.4), cabF(p.t) + 0.25) + 0.12,
          bot = Math.min(fl - 0.6, nat(HW + 0.4) - 0.6),
          out = nat(HW + 0.85) - 0.4;
        rowsP.push({
          p,
          top,
          sec: [
            [HW, bot],
            [HW, top + 0.7],
            [HW + 0.42, top + 0.7],
            [HW + 0.42, top],
            [HW + 0.85, top],
            [HW + 0.85, Math.min(out, top - 0.1)],
          ],
        });
      }
      const W = (p, l, y) => [p.x + p.nx * sd * l, y, p.z + p.nz * sd * l];
      const quad = (A, B, C, D, n) => {
        // A,B hàng trước; C,D hàng sau (cùng thứ tự trên mặt cắt)
        for (const v of [A, C, B, B, C, D]) pos.push(...v), nor.push(...n);
      };
      for (let k = 1; k < rowsP.length; k++) {
        const r0 = rowsP[k - 1],
          r1 = rowsP[k];
        for (let i = 0; i < r0.sec.length - 1; i++) {
          const [l0, y0] = r0.sec[i],
            [l1, y1] = r0.sec[i + 1],
            dl = l1 - l0,
            dy = y1 - y0,
            len = Math.hypot(dl, dy) || 1,
            nl = -dy / len,
            ny = dl / len,
            p = r0.p;
          // pháp tuyến (ngang theo n*sd, lên theo y): xoay hướng mặt cắt +90°
          quad(W(r0.p, l0, y0), W(r0.p, l1, y1), W(r1.p, r1.sec[i][0], r1.sec[i][1]), W(r1.p, r1.sec[i + 1][0], r1.sec[i + 1][1]), [p.nx * sd * nl, ny, p.nz * sd * nl]);
        }
        if (k % 2 == 0 || k == rowsP.length - 1) {
          const a = rowsP[k % 2 == 0 ? k - 2 : k - 1].p;
          segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: r1.p.x + r1.p.nx * sd * HW, bz: r1.p.z + r1.p.nz * sd * HW, r: 0.05, top: r1.top + 0.75 });
        }
      }
      // nắp hai đầu tường (mặt cắt kín), pháp tuyến theo trục rãnh
      for (const [r, s] of [
        [rowsP[0], -1],
        [rowsP[rowsP.length - 1], 1],
      ]) {
        const c = r.sec,
          n = [r.p.tx * s, 0, r.p.tz * s];
        for (let i = 1; i < c.length - 1; i++) for (const v of [c[0], c[i], c[i + 1]]) pos.push(...W(r.p, v[0], v[1])), nor.push(...n);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      parts.push(g);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), wallM);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  const dm = new THREE.Mesh(mergeGeometries(dressed.map(nonIdx)), blockM);
  dm.castShadow = dm.receiveShadow = true;
  group.add(dm);

  /* --- đèn: mỗi ~10.5m so le hai bên trong hầm; hai đèn hai bên rãnh ngay ngoài cửa vòm --- */
  for (let t = 6, i = 0; t < CAB_TP - 3; t += 10.5, i++) {
    const p = cabAt(t),
      sd = i % 2 ? -1 : 1;
    lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: cabF(t) + 2.35, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
  }
  // ngã ba hầm Hòn Ngọc: thêm một đèn trên vách đối diện lỗ rẽ
  {
    const t = HN_J_LAMP.t,
      p = cabAt(t),
      sd = HN_J_LAMP.sd;
    lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: cabF(t) + 2.35, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
  }
  {
    const p = cabAt(CAB_TP + 1.4);
    for (const sd of [-1, 1]) lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: CAB_FP + 2.3, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
  }

  /* --- vùng đi bộ: sàn hầm khi ở trong lòng núi (rãnh / bậc ngoài cửa: mặt đất đã khoét đúng mặt sàn) --- */
  const inTube = (x, z) => {
    const q = cabNear(x, z);
    return q && Math.abs(q.lat) < HW + 0.35 && Math.abs(q.along) < 0.6 && q.t < CAB_TP + 0.9 ? q : null;
  };
  const box = { x0: 60, x1: 116, z0: -56, z1: 72 };
  const zone = {
    floor(x, z, feet) {
      if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return null;
      const q = inTube(x, z);
      if (!q || q.t < 0.15) return null; // đầu ống nằm trong hầm nhánh hải đăng: vùng hầm đó lo
      const Fq = cabFL(q.t, q.lat);
      if (feet > hAt(x, z) - 2 || feet > Fq + 2.5) return null;
      return Fq;
    },
    ceil(x, z) {
      if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) return 1e9;
      const q = inTube(x, z);
      return q && q.t >= 0.15 && q.t < CAB_TP ? cabF(q.t) + ARCH_TOP - 0.15 : 1e9;
    },
  };
  return { segs, zone, lamps };
}
