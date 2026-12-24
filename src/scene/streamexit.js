/* Lối ra bờ suối từ hầm chính: hầm nhánh (vách / trần Rock Face 03, sàn đá lát Grey Stone Path kín khe + lớp lót),
 * cửa vòm đá đẽo (Medieval Blocks 02) ở sườn bờ đông suối, rãnh tường chắn (Castle Wall Slates) ra sân lát,
 * bậc đá xuống mép nước, phiến đá bước qua suối (Rock Face 03 ướt). Đèn lồng trên giá sắt gỉ do tunnel.js dựng chung.
 * Hình học ở exitroute.js; được gọi từ addTunnel (dùng chung vật liệu / ánh đèn hầm). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EXIT, EXIT_HW as HW, EXIT_SJ, EXIT_TP, END, F_END, SQ_L, STAIR, STAIR_A0, exitAt, exitF, exitNear, stairTop, stairXZ } from './exitroute.js';
import { SUMMIT, tunnelFloor } from './route.js';
import { PLAT, hAt } from './terrain.js';
import { hBase } from './height.js';
import { stoneLook } from './paths.js';
import { matte, pbrMat } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm } from './util.js';

const WALL_H = 2.2,
  ARCH_TOP = WALL_H + HW;
const EP = EXIT.pts;
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);

/**
 * @param group nhóm của đường hầm
 * @param o { texSize, tunnelLight, profile, archRing, underlay, mortarM, stoneM }
 * @returns { segs, zone, lamps }
 */
export function buildStreamExit(group, { texSize, tunnelLight, profile, archRing, underlay, mortarM }) {
  const K = rngKit(mulberry32(9127)),
    segs = [],
    lamps = [];
  // ánh sáng trời trong hầm: tối dần khi đi sâu vào từ cửa vòm (theo trục ra ngoài ở cửa)
  const Pp = exitAt(EXIT_TP),
    f = (v) => v.toFixed(3),
    insExpr = `smoothstep(-0.5,7.,dot(vTL.xz-vec2(${f(Pp.x)},${f(Pp.z)}),vec2(${f(-Pp.tx)},${f(-Pp.tz)})))`;
  const rockM = tunnelLight(matte(pbrMat('rock_face_03', texSize, 1, { side: THREE.DoubleSide }), { sat: 0.45, k: 0.9, moss: 0.15, rough: 0.85, env: 0.2 }), insExpr);
  const stoneM = tunnelLight(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.35 }), texSize, 0.55, 0.5), insExpr);
  // đá lát ngoài trời (rãnh hở, sân, bậc): tông xám ấm như Grey Stone Path trên đường đá, mỗi phiến đậm nhạt / bám rêu bẩn khác nhau (màu đỉnh)
  const outM = tunnelLight(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3, vertexColors: true }), texSize, 0.55, 0.9), insExpr);
  const _tc = new THREE.Color(),
    _moss = new THREE.Color(0.3, 0.36, 0.22),
    _mud = new THREE.Color(0.36, 0.3, 0.22);
  /** tô màu cả khối: xám ấm sáng 0.56..0.72 (sRGB), ngẫu nhiên ngả rêu / bùn; mặt dưới + chân tối hơn */
  const grime = (g, wet = 0) => {
    _tc.setHSL(0.08 + K.r(0, 0.04), 0.05 + K.r(0, 0.06), K.r(0.56, 0.72) - wet * 0.08, THREE.SRGBColorSpace);
    const r = K.rng();
    if (r < 0.3) _tc.lerp(_moss, K.r(0.15, 0.35));
    else if (r < 0.5) _tc.lerp(_mud, K.r(0.1, 0.25));
    const P = g.attributes.position,
      c = [];
    let y0 = 1e9,
      y1 = -1e9;
    for (let i = 0; i < P.count; i++) (y0 = Math.min(y0, P.getY(i))), (y1 = Math.max(y1, P.getY(i)));
    for (let i = 0; i < P.count; i++) {
      const k = 0.62 + 0.38 * Math.min(1, Math.max(0, 1 - (y1 - P.getY(i)) / 0.25));
      c.push(_tc.r * k, _tc.g * k, _tc.b * k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    return g;
  };
  const blockM = tunnelLight(
    stoneLook(new THREE.MeshStandardMaterial({ color: 0xa29d94, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.3 }), texSize, 0.5, 0.45, 'medieval_blocks_02'),
    insExpr,
  );
  // đá phiến xây ngoài trời: xám ấm sáng như đá thật, nhám, không kim loại, rêu nhẹ ở mặt hướng lên
  const wallM = stoneLook(
    new THREE.MeshStandardMaterial({ color: 0xd6d0c4, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.6 }),
    texSize,
    0.45,
    0.3,
    'castle_wall_slates',
  );

  /* --- ống đá theo đường tâm, đỉnh lồi lõm chỉ đẩy ra ngoài; phẳng ở đầu (trong hầm chính) và ở cửa vòm --- */
  const tEnd = EXIT_TP + 0.15;
  {
    const P = profile(),
      pos = [],
      uv = [],
      idx = [],
      per = [0];
    for (let i = 1; i < P.length; i++) per.push(per[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const rings = EP.filter((p) => p.t < tEnd);
    rings.push({ ...exitAt(tEnd), t: tEnd, F: exitF(tEnd) });
    rings.forEach((p, k) => {
      P.forEach(([l, h], i) => {
        const nl = h > WALL_H ? Math.cos(Math.atan2(h - WALL_H, l)) : Math.sign(l),
          nh = h > WALL_H ? Math.sin(Math.atan2(h - WALL_H, l)) : 0,
          edge = Math.max(0, Math.min(1, p.t / 2.2, (tEnd - p.t) / 1.5)),
          o = Math.max(0, fbm(p.t * 0.45 + i * 0.37 + 23, i * 0.61 + p.t * 0.13) - 0.32) * 0.55 * (h < 0 ? 0.3 : 1) * edge,
          L = l + nl * o;
        pos.push(p.x + p.nx * L, p.F + h + nh * o, p.z + p.nz * L);
        uv.push(p.t / 2.2, per[i] / 2.2);
      });
      if (k)
        for (let i = 0; i < P.length - 1; i++) {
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
    const m = new THREE.Mesh(g, rockM);
    m.receiveShadow = true;
    group.add(m);
    // vách va chạm hai bên (mỗi 1m), từ mép hầm chính tới cửa vòm
    for (let k = 2; k < rings.length; k += 2) {
      const a = rings[k - 2],
        b = rings[k];
      if (b.t < 0.3) continue;
      for (const sd of [-1, 1]) segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: b.x + b.nx * sd * HW, bz: b.z + b.nz * sd * HW, r: 0.05, top: Math.max(a.F, b.F) + ARCH_TOP });
    }
    // lớp lót liền dưới sàn trong lòng núi (vữa tối)
    group.add(new THREE.Mesh(underlay(rings.map((p) => ({ x: p.x, z: p.z, y: p.F - 0.1, nx: p.nx, nz: p.nz }))), mortarM));
  }

  /* --- sàn lát: 4 dải phiến đá mỗi 0.9m từ ngã ba ra hết rãnh; sân lát ngoài cửa --- */
  {
    const parts = [],
      outP = [];
    const slab = (x, z, y, yaw, w, d, slope, th = 0.16, out = false) => {
      const b = new THREE.BoxGeometry(w, th, d);
      b.rotateX(-Math.atan(slope));
      b.rotateY(yaw + K.r(-0.03, 0.03));
      b.translate(x + K.r(-0.015, 0.015), y - th / 2 + K.r(-0.008, 0.008), z + K.r(-0.015, 0.015));
      if (out) outP.push(grime(b.toNonIndexed()));
      else parts.push(b.toNonIndexed());
    };
    for (let t = 0.1; t < EXIT.L - 0.05; t += 0.9) {
      const d = Math.min(0.9, EXIT.L - t),
        p = exitAt(t + d / 2),
        q = exitAt(Math.min(EXIT.L, t + d / 2 + 0.5)),
        slope = (exitF(q.t) - exitF(p.t)) / Math.max(0.05, q.t - p.t),
        yaw = Math.atan2(p.tx, p.tz),
        F = exitF(t + d / 2),
        open = t > EXIT_TP - 1;
      for (const l of [-1.26, -0.42, 0.42, 1.26]) {
        // ngoài cửa (rãnh hở) phiến dày xuống tận đất khoét để không hở chân
        slab(p.x + p.nx * l, p.z + p.nz * l, F, yaw, 0.87, open ? d + 0.08 : d - 0.03, slope, open ? 0.3 : 0.16, t > EXIT_TP + 0.3);
      }
    }
    // sân: 4 x 3 phiến lớn hơn, mép ngoài là bó vỉa dày
    const yaw = Math.atan2(END.tx, END.tz);
    for (let r = 0; r < 3; r++)
      for (const l of [-1.26, -0.42, 0.42, 1.26]) {
        const u = 0.05 + (r + 0.5) * ((SQ_L - 0.1) / 3);
        const x = END.x + END.tx * u + END.nx * l,
          z = END.z + END.tz * u + END.nz * l;
        slab(x, z, F_END, yaw, 0.86, (SQ_L - 0.1) / 3 - 0.03, 0, Math.max(0.3, F_END - hAt(x, z) + 0.35), true);
      }
    const fl = new THREE.Mesh(mergeGeometries(parts), stoneM);
    fl.receiveShadow = true;
    group.add(fl);
    const fo = new THREE.Mesh(mergeGeometries(outP), outM);
    fo.receiveShadow = true;
    group.add(fo);
  }

  /* --- vòng đá cuốn ở ngã ba (trên vách hầm chính) --- */
  const dressed = [];
  {
    const g1 = archRing();
    g1.rotateY(Math.PI);
    g1.translate(SUMMIT.x + EXIT_SJ, tunnelFloor(EXIT_SJ, PLAT), SUMMIT.z - HW + 0.02);
    dressed.push(g1);
  }

  /* --- cửa vòm: mặt tường đá đẽo có lỗ vòm + vòng đá cuốn + đá khóa; đỉnh tường theo mặt đất --- */
  const F = exitF(EXIT_TP),
    yawP = Math.atan2(Pp.tx, Pp.tz),
    // khung cửa: X ngang (theo -n), Y lên, Z ra ngoài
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
    // Z đùn 0..1.1 -> t từ EXIT_TP - 0.9 tới EXIT_TP + 0.2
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
    // không cho đi từ mặt núi phía trên cửa rơi xuống rãnh (chắn ngay trong bề dày tường, trước mép khoét)
    const a = toW(-outer, -0.75),
      b = toW(outer, -0.75);
    segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.1, top: top + 1, bot: F + ARCH_TOP + 0.3 });
  }

  /* --- tường chắn hai bên rãnh hở (đỉnh theo mặt đất tự nhiên) + gờ lan can --- */
  {
    const parts = [],
      ts = EP.filter((p) => p.t > EXIT_TP - 0.2);
    // hết tường khi mặt đất tự nhiên chỉ còn cao hơn sàn < 0.25m
    let tW = EXIT.L;
    for (const p of ts) {
      const nat = Math.max(hAt(p.x + p.nx * (HW + 1.0), p.z + p.nz * (HW + 1.0)), hAt(p.x - p.nx * (HW + 1.0), p.z - p.nz * (HW + 1.0)));
      if (nat - p.F < 0.25) {
        tW = p.t;
        break;
      }
    }
    for (const sd of [-1, 1]) {
      const pos = [],
        idx = [],
        caps = [];
      const rows = ts.filter((p) => p.t <= tW + 1e-3);
      let NP = 0;
      rows.forEach((p, k) => {
        const nat = (l) => hAt(p.x + p.nx * sd * l, p.z + p.nz * sd * l),
          top = Math.max(nat(HW + 1.0), nat(HW + 1.4), p.F + 0.25) + 0.12,
          bot = Math.min(p.F - 0.6, hAt(p.x + p.nx * sd * (HW + 0.4), p.z + p.nz * sd * (HW + 0.4)) - 0.6),
          out = nat(HW + 0.85) - 0.4;
        const sec = [
          [HW, bot],
          [HW, top + 0.7],
          [HW + 0.42, top + 0.7],
          [HW + 0.42, top],
          [HW + 0.85, top],
          [HW + 0.85, Math.min(out, top - 0.1)],
        ];
        NP = sec.length;
        for (const [l, y] of sec) pos.push(p.x + p.nx * sd * l, y, p.z + p.nz * sd * l);
        // nắp hai đầu quay mặt ra ngoài (stoneLook dùng pháp tuyến hình học, không lật mặt sau)
        if (k == 0 || k == rows.length - 1)
          for (let i = 1; i < NP - 1; i++) (k == 0) == sd > 0 ? caps.push(k * NP, k * NP + i + 1, k * NP + i) : caps.push(k * NP, k * NP + i, k * NP + i + 1);
        if (k) {
          for (let i = 0; i < NP - 1; i++) {
            const p0 = (k - 1) * NP + i,
              p1 = p0 + NP;
            // pháp tuyến quay về phía lòng rãnh / lên trời (trước bị ngược -> tường đen kịt)
            if (sd > 0) idx.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1);
            else idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
          }
          if (k % 2 == 0) {
            const a = rows[k - 2];
            segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: p.x + p.nx * sd * HW, bz: p.z + p.nz * sd * HW, r: 0.05, top: top + 0.75 });
          }
        }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx.concat(caps));
      const ng = g.toNonIndexed();
      ng.computeVertexNormals();
      parts.push(ng);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), wallM);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  /* --- bậc đá từ mép sân xuống mép nước: mỗi bậc một khối đá dày cắm xuống đất, hai bên bờ đất đắp ôm --- */
  {
    const parts = [],
      yaw = Math.atan2(STAIR.ux, STAIR.uz);
    for (let k = 0; k < STAIR.n; k++) {
      const a = STAIR_A0 - (k + 0.5) * STAIR.run,
        top = stairTop(k),
        q = stairXZ(a, 0),
        th = Math.max(0.5, top - Math.min(hAt(q.x, q.z), stairTop(STAIR.n - 1) - 0.4) + 0.3),
        b = new THREE.BoxGeometry(STAIR.w * K.r(0.97, 1.03), th, STAIR.run + 0.06);
      b.rotateY(yaw + K.r(-0.03, 0.03));
      b.translate(q.x, top - th / 2, q.z);
      parts.push(grime(b.toNonIndexed(), k / STAIR.n)); // bậc gần nước ẩm, sẫm hơn
    }
    const m = new THREE.Mesh(mergeGeometries(parts), outM);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  /* --- phiến đá bước qua suối: tảng dẹt mặt trên phẳng, nhô ~12cm khỏi mặt nước --- */
  const hops = [];
  {
    // mặt nước gần đúng: đáy suối + 0.22 (như stream.js)
    const geo = new THREE.IcosahedronGeometry(1, 2);
    {
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i),
          y = p.getY(i),
          z = p.getZ(i);
        const k = 0.88 + 0.24 * fbm(x * 1.7 + 5, z * 1.7 + y);
        y = y > 0.35 ? 0.35 + (y - 0.35) * 0.15 : y; // mặt trên phẳng (mòn)
        p.setXYZ(i, x * k, y * k * 0.55, z * k);
      }
      geo.computeVertexNormals();
    }
    const wetM = stoneLook(new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 1, metalness: 0, envMapIntensity: 0.6 }), texSize, 0.7, 0.35, 'rock_face_03');
    const water = (x, z) => hAt(x, z) + 0.22;
    const A = [0.42, -0.2, -0.8, -1.38];
    const im = new THREE.InstancedMesh(geo, wetM, A.length),
      _m = new THREE.Matrix4(),
      _q = new THREE.Quaternion();
    A.forEach((a, i) => {
      const b = K.r(-0.12, 0.12),
        q = stairXZ(a, b),
        r = K.r(0.31, 0.35),
        wy = Math.max(water(q.x, q.z), hAt(q.x, q.z) + 0.05),
        top = Math.max(wy + 0.12, stairTop(STAIR.n - 1) - 0.2 - i * 0.04);
      // tâm khối: mặt trên phẳng ở 0.35*k*0.55*r phía trên tâm
      const cy = top - 0.2 * r;
      _q.setFromEuler(new THREE.Euler(K.r(-0.05, 0.05), K.r(0, 6.28), K.r(-0.05, 0.05)));
      _m.compose(new THREE.Vector3(q.x, cy, q.z), _q, new THREE.Vector3(r * K.r(1.05, 1.25), r * 1.6, r));
      im.setMatrixAt(i, _m);
      hops.push({ x: q.x, z: q.z, r: r * 0.95, y: top });
    });
    im.castShadow = im.receiveShadow = true;
    group.add(im);
  }

  const dm = new THREE.Mesh(mergeGeometries(dressed.map(nonIdx)), blockM);
  dm.castShadow = dm.receiveShadow = true;
  group.add(dm);

  /* --- đèn: mỗi ~10m so le hai bên trong hầm; hai đèn hai bên rãnh ngay ngoài cửa vòm --- */
  for (let t = 6, i = 0; t < EXIT_TP - 3; t += 10.2, i++) {
    const p = exitAt(t),
      sd = i % 2 ? -1 : 1;
    lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: p.F + 2.35, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
  }
  {
    const p = exitAt(EXIT_TP + 1.4);
    for (const sd of [-1, 1]) lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: p.F + 2.3, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd });
  }

  /* --- vùng đi bộ: sàn hầm khi ở trong lòng núi; phiến đá bước qua suối --- */
  const inTube = (x, z) => {
    const q = exitNear(x, z);
    return q && Math.abs(q.lat) < HW + 0.35 && Math.abs(q.along) < 0.6 && q.t < EXIT_TP + 0.9 ? q : null;
  };
  const zone = {
    floor(x, z, feet) {
      for (const h of hops) if ((x - h.x) ** 2 + (z - h.z) ** 2 < h.r * h.r && feet > h.y - 0.9) return h.y;
      if (x < 168 || z > 0 || z < -60) return null;
      const q = inTube(x, z);
      if (!q || q.t < 0.15) return null; // đầu ống nằm trong hầm chính: vùng hầm chính lo
      const Fq = exitF(q.t);
      if (feet > hAt(x, z) - 2 || feet > Fq + 2.5) return null;
      return Fq;
    },
    ceil(x, z) {
      if (x < 168 || z > 0 || z < -60) return 1e9;
      const q = inTube(x, z);
      return q && q.t >= 0.15 && q.t < EXIT_TP ? exitF(q.t) + ARCH_TOP - 0.15 : 1e9;
    },
  };
  return { segs, zone, lamps, hops };
}

