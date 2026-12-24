/* Bơi trong vùng nước đủ sâu (thuần, không mesh — dùng chung cho sealife.js và scripts/turtle-check.mjs).
 *
 * Lỗi cũ: rùa bơi theo vòng tròn cố định quanh điểm lặn, vòng này cắt qua Hòn Ngọc / bãi cạn; độ cao chỉ kẹp "trên đáy 0.5 m"
 * nên khi đáy nổi lên khỏi mặt nước rùa bò luôn lên cỏ. Cách mới:
 *   - đích bơi chọn ngẫu nhiên trong vùng nhà, chỉ nhận điểm mà cả ĐOẠN THẲNG từ chỗ đang đứng tới đó đều sâu ≥ PLAN_D
 *     tính theo mực nước ròng thấp nhất (SEA_LOW) -> đường bơi luôn đủ sâu dù triều lên xuống;
 *   - mỗi bước: dò điểm phía trước (LOOK m); nông thì quét 24 hướng, quay về hướng sâu nhất gần hướng muốn đi, đổi đích;
 *   - bước đi làm độ sâu dưới rùa < MIN_D (theo mực nước hiện tại) thì không tiến, chỉ quay (trừ khi đang thoát ra chỗ sâu hơn);
 *   - độ cao thân kẹp giữa đáy + khe và mặt nước − khe: mai rùa luôn dưới mặt nước. */

/** Độ sâu nhỏ nhất cho phép dưới rùa (m, theo mực nước hiện tại) */
export const MIN_D = 1.0;
/** Độ sâu khi chọn đích / đường bơi (m, theo mực nước ròng thấp nhất) */
export const PLAN_D = 2.2;
/** Mực nước ròng thấp nhất có thể (tổng biên độ các sóng triều trong src/tide.js, có hệ số nút) */
export const SEA_LOW = -1.3;
/** Khoảng dò phía trước (m) */
export const LOOK = 3.5;

/** Đoạn thẳng (ax,az)->(bx,bz) có sâu ≥ d ở mọi điểm lấy mẫu (mỗi `step` m) với mực nước `sea` không */
export function segDeep(ground, ax, az, bx, bz, d, sea, step = 1.5) {
  const L = Math.hypot(bx - ax, bz - az),
    n = Math.max(1, Math.ceil(L / step));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (sea - ground(ax + (bx - ax) * t, az + (bz - az) * t) < d) return false;
  }
  return true;
}

/** Điểm sâu nhất quanh (cx,cz) bán kính R (lưới thô) — dùng khi không bốc được đích hợp lệ */
export function deepest(ground, cx, cz, R) {
  let best = { x: cx, z: cz, d: -1e9 };
  for (let j = -8; j <= 8; j++)
    for (let i = -8; i <= 8; i++) {
      const x = cx + (i / 8) * R,
        z = cz + (j / 8) * R;
      if (Math.hypot(x - cx, z - cz) > R) continue;
      const d = -ground(x, z);
      if (d > best.d) best = { x, z, d };
    }
  return best;
}

/** Bốc đích ngẫu nhiên trong đĩa (cx,cz,R): đủ sâu (PLAN_D ở SEA_LOW) + đường thẳng từ `from` tới đó đủ sâu */
export function pickTarget(ground, rand, cx, cz, R, from, sea) {
  const s = Math.min(sea, SEA_LOW);
  for (let k = 0; k < 60; k++) {
    const a = rand() * 6.283,
      r = Math.sqrt(rand()) * R,
      x = cx + Math.cos(a) * r,
      z = cz + Math.sin(a) * r;
    if (from && Math.hypot(x - from.x, z - from.z) < 6) continue;
    if (s - ground(x, z) < PLAN_D + 0.5) continue;
    if (from && !segDeep(ground, from.x, from.z, x, z, PLAN_D, s)) continue;
    return { x, z };
  }
  return null;
}

/**
 * "Bộ não" bơi của một con rùa: chỉ toạ độ + hướng, không mesh.
 * ground(x,z): độ cao đáy thật; rand(): [0,1); home {x,z,R}: vùng bơi; sc: tỉ lệ thân (khe trên / dưới theo thân).
 */
export function turtleBrain(ground, rand, home, sc = 1) {
  // điểm sinh: sâu ≥ PLAN_D + 1 ở triều ròng; không có thì lấy chỗ sâu nhất trong vùng
  let sp = null;
  for (let k = 0; k < 400 && !sp; k++) {
    const a = rand() * 6.283,
      r = Math.sqrt(rand()) * home.R,
      x = home.x + Math.cos(a) * r,
      z = home.z + Math.sin(a) * r;
    if (SEA_LOW - ground(x, z) > PLAN_D + 1) sp = { x, z };
  }
  if (!sp) sp = deepest(ground, home.x, home.z, home.R);
  const fy0 = ground(sp.x, sp.z);
  const p = { x: sp.x, y: Math.min(SEA_LOW - 1, fy0 + 1.6), z: sp.z },
    dir = { x: 1, y: 0, z: 0 },
    ph = rand() * 6.283,
    TOP = 0.45 * sc, // khe mai rùa -> mặt nước
    BOT = 0.4 * sc; // khe bụng / vây -> đáy
  let tgt = null,
    tT = 0,
    t = 0,
    avoid = 0;
  const depthAt = (x, z, sea) => sea - ground(x, z);
  function retarget(sea) {
    tgt = pickTarget(ground, rand, home.x, home.z, home.R, p, sea) || deepest(ground, home.x, home.z, home.R);
    tT = 25 + rand() * 30;
  }
  /** hướng ngang sâu nhất gần (hx,hz): quét 24 hướng, điểm = độ sâu ở LOOK (kẹp) + độ cùng chiều */
  function deepHeading(hx, hz, sea) {
    let bx = hx,
      bz = hz,
      bs = -1e9;
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 6.283,
        cx = Math.cos(a),
        cz = Math.sin(a);
      const d1 = depthAt(p.x + cx * LOOK, p.z + cz * LOOK, sea),
        d2 = depthAt(p.x + cx * LOOK * 2, p.z + cz * LOOK * 2, sea);
      const s = Math.min(4, d1) * 2 + Math.min(4, d2) + (cx * hx + cz * hz) * 1.5;
      if (s > bs) {
        bs = s;
        bx = cx;
        bz = cz;
      }
    }
    return [bx, bz];
  }
  return {
    p,
    dir,
    get tgt() {
      return tgt;
    },
    TOP,
    BOT,
    /** dt: s; diver {x,y,z}; sea: mực nước hiện tại. Trả về tốc độ (để vỗ vây) */
    step(dt, diver, sea) {
      t += dt;
      tT -= dt;
      if (!tgt || tT <= 0 || Math.hypot(tgt.x - p.x, tgt.z - p.z) < 3) retarget(sea);
      // hướng muốn đi (ngang)
      let hx = tgt.x - p.x,
        hz = tgt.z - p.z;
      const dd = Math.hypot(p.x - diver.x, p.y - diver.y, p.z - diver.z);
      if (dd < 3) {
        // dạt khỏi người lặn
        const ex = p.x - diver.x,
          ez = p.z - diver.z,
          el = Math.hypot(ex, ez) || 1;
        hx += (ex / el) * 6;
        hz += (ez / el) * 6;
      }
      let hl = Math.hypot(hx, hz) || 1;
      hx /= hl;
      hz /= hl;
      // dò phía trước theo hướng đang bơi và hướng muốn đi: nông -> né về chỗ sâu, đổi đích
      const cl = Math.hypot(dir.x, dir.z) || 1,
        fx = dir.x / cl,
        fz = dir.z / cl;
      const shallowAhead =
        depthAt(p.x + fx * LOOK, p.z + fz * LOOK, sea) < MIN_D + 0.8 || depthAt(p.x + hx * LOOK, p.z + hz * LOOK, sea) < MIN_D + 0.8;
      if (shallowAhead) {
        [hx, hz] = deepHeading(hx, hz, sea);
        if (avoid <= 0) retarget(sea);
        avoid = 2.5;
      } else avoid -= dt;
      // độ cao muốn: lượn giữa đáy và mặt nước
      const fy = ground(p.x, p.z),
        lo = fy + BOT + 0.5,
        hi = sea - TOP - 0.6,
        ty = hi > lo ? Math.min(hi, fy + 1.6 + (Math.sin(t * 0.04 + ph) * 0.5 + 0.5) * 3) : (fy + sea) / 2;
      const want = { x: hx, y: Math.max(-0.35, Math.min(0.35, (ty - p.y) * 0.4)), z: hz };
      const k = Math.min(1, dt * (avoid > 0 ? 2.2 : 0.6));
      dir.x += (want.x - dir.x) * k;
      dir.y += (want.y - dir.y) * k;
      dir.z += (want.z - dir.z) * k;
      const L = Math.hypot(dir.x, dir.y, dir.z) || 1;
      dir.x /= L;
      dir.y /= L;
      dir.z /= L;
      const speed = 0.45 + (dd < 3 ? 0.4 : 0) - (avoid > 0 ? 0.15 : 0);
      const nx = p.x + dir.x * speed * dt,
        nz = p.z + dir.z * speed * dt;
      // chỉ tiến nếu chỗ mới đủ sâu (hoặc sâu hơn chỗ cũ khi triều rút làm chỗ cũ nông)
      const dNew = depthAt(nx, nz, sea);
      if (dNew >= MIN_D || dNew > depthAt(p.x, p.z, sea)) {
        p.x = nx;
        p.z = nz;
      }
      p.y += dir.y * speed * dt;
      // kẹp thân: dưới mặt nước, trên đáy
      const f2 = ground(p.x, p.z),
        yl = f2 + BOT,
        yh = sea - TOP;
      p.y = yh > yl ? Math.min(yh, Math.max(yl, p.y)) : (f2 + sea) / 2;
      return speed;
    },
  };
}
