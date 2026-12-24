/* Kết cấu hai cầu chung ray + ô tô (worker ray dựng kết cấu; worker đường dựng làn ô tô, lan can, đèn trên phần ô tô):
 *  - Cầu Tây (dây văng 180 + 320 + 180, 2 tháp chữ H đỉnh +95): dầm hai sườn biên + bản mặt cầu, phía tây nam là máng
 *    ba lát cho ray, phía đông bắc là bản mặt đường (mặt +30.2, worker đường trải nhựa +30.3) trên đoạn có ô tô (s 300–640);
 *    dầm mở rộng 6 m phía tây nam cho ghi rẽ nhánh hàng; trụ phụ nhịp biên; dây văng hai mặt phẳng (ống HDPE trắng).
 *  - Cầu Mây đoạn chung (M -> mố đảo chính): dầm hộp 17 m (ray phía bắc, ô tô phía nam), vòm ống thép nhịp 300 m
 *    (mặt cầu đi giữa vòm, đỉnh vòm cao 48 m trên mặt cầu, hai sườn nghiêng vào trong), thanh treo, cột chống dưới mặt cầu
 *    gần chân vòm, giằng gió chữ K trên cao; 11 nhịp dầm hộp ~49 m hạ dốc 3.5 % về mố đảo chính.
 * Vật liệu: Concrete Wall 008 (dầm), Concrete Layers 02 (tháp, trụ), Blue Metal Plate (vòm, giằng), Plastic 010 (vỏ cáp),
 * Metal 027 (neo), Metal 016 (tay vịn). Toạ độ: CW / CM trong railsite.js. */
import { ARCH, CM, CW, archOff, archY, cmEdges, cmRailOff, cmW, cmY, cwEdges, cwW } from './railsite.js';
import { boxG, lineTrack, sweep, tileOf, tubeG, tubePath } from './railgeo.js';
import { pierParts } from './piercap.js';
import { hAt } from './terrain.js';

const lerp = (a, b, k) => a + (b - a) * k;
/** đảo thứ tự + đổi dấu d (giữ chiều CCW) */
export const mirror = (P) => P.map(([d, y]) => [-d, y]).reverse();

export function addRailBridges({ R, segs }) {
  const circles = [];
  const segLine = (A, B, y0, y1) => segs.push({ ax: A[0], az: A[1], bx: B[0], bz: B[1], r: 0.15, bot: Math.min(y0, y1) - 1.2, top: Math.max(y0, y1) + 1.05 });

  /* ================= CẦU TÂY ================= */
  {
    const r = R('railWest'),
      T = lineTrack(CW.A, CW.ux, CW.uz, 0, () => CW.y, [300, 310, 380, 392, 640]),
      yaw = Math.atan2(-CW.uz, CW.ux);
    // mặt cắt dầm (CCW; d+ = đông bắc): narrowNE -> có lan can bê tông phía đông bắc
    const prof = (sw, ne, narrow) => [
      [sw + 1.1, -3.2],
      [ne - 1.1, -3.2],
      [ne, -2.3],
      [ne, narrow ? 0.35 : -0.1],
      [ne - 0.3, narrow ? 0.35 : -0.1],
      [ne - 0.3, -0.3],
      [2.6, -0.3],
      [2.6, -0.75],
      [sw + 0.3, -0.75],
      [sw + 0.3, 0.35],
      [sw, 0.35],
      [sw, -2.3],
    ];
    const [c0, c1] = CW.cs,
      [t0, t1, t2] = CW.turnout,
      [r0, r1] = CW.road;
    const pieces = [
      [c0, r0, () => prof(CW.sw, CW.neRail, true)],
      [r0, t0, () => prof(CW.sw, CW.ne, false)],
      [t0, t1, () => prof(CW.swWide, CW.ne, false)],
      [t1, t2, (s) => prof(cwEdges(s)[0], CW.ne, false)],
      [t2, r1, () => prof(CW.sw, CW.ne, false)],
      [r1, c1, () => prof(CW.sw, CW.neRail, true)],
    ];
    for (const [a, b, pf] of pieces) r.bin.add('deck', sweep(T, a, b, pf, { tile: tileOf('deck'), step: 10, closed: true, cap0: a == c0 || a == r0 || a == r1, cap1: b == c1 || b == r1 || b == r0 }));
    // tay vịn trên lan can bê tông
    const rail = (a, b, d) => r.dbin.add('handrail', sweep(T, a, b, [[d - 0.03, 0.92], [d + 0.03, 0.92], [d + 0.03, 0.97], [d - 0.03, 0.97]], { tile: 1, step: 20, closed: true }));
    rail(c0, t0, CW.sw + 0.15);
    rail(t2, c1, CW.sw + 0.15);
    rail(t0, t1, CW.swWide + 0.15);
    rail(c0, r0, CW.neRail - 0.15);
    rail(r1, c1, CW.neRail - 0.15);
    for (let s = c0 + 1; s < c1; s += 2.5) {
      const [sw, ne] = cwEdges(s);
      for (const d of [sw + 0.15, ...(s < r0 || s > r1 ? [ne - 0.15] : [])]) {
        const [x, z] = cwW(s, d);
        r.dbin.add('handrail', boxG(x, CW.y + 0.65, z, 0.05, 0.6, 0.05, 0, 1));
      }
    }
    // va chạm mép
    const Y0 = CW.y - 0.2,
      edge = (a, da, b, db) => segLine(cwW(a, da), cwW(b, db), Y0, Y0);
    // mép tây nam: thường / mở rộng ở ghi (đầu tây chừa chỗ nhánh hàng rời cầu) / vuốt chéo
    edge(c0, CW.sw + 0.15, t0, CW.sw + 0.15);
    edge(t0 + 40, CW.swWide + 0.15, t1, CW.swWide + 0.15);
    edge(t1, CW.swWide + 0.15, t2, CW.sw + 0.15);
    edge(t2, CW.sw + 0.15, c1, CW.sw + 0.15);
    // mép đông bắc: chỉ ray / có ô tô (lan can ô tô do worker đường dựng; segs ở đây để chặn người đi bộ)
    edge(c0, CW.neRail - 0.15, r0, CW.neRail - 0.15);
    edge(r0, CW.ne - 0.15, r1, CW.ne - 0.15);
    edge(r1, CW.neRail - 0.15, c1, CW.neRail - 0.15);
    // hai đầu phần dây văng nối cầu dẫn ray riêng: chặn phần đông bắc (lan can ngang)
    for (const s of [c0, c1]) segLine(cwW(s, 2.9), cwW(s, CW.neRail), CW.y - 0.2, CW.y - 0.2);

    /* tháp chữ H */
    const [L0, L1] = CW.legs,
      top = CW.pylonTop;
    for (const ps of CW.pylons) {
      // bệ cọc trên mặt nước
      const [cx, cz] = cwW(ps, (L0 + L1) / 2);
      r.bin.add('pier', boxG(cx, -0.5, cz, 16, 5, L1 - L0 + 10, yaw, tileOf('pier')));
      for (const off of [L0, L1]) {
        const [x, z] = cwW(ps, off);
        // chân tháp: thu nhỏ dần + nghiêng nhẹ vào trong phía trên tầm mặt cầu
        const n = 6;
        for (let i = 0; i < n; i++) {
          const y0 = 2 + ((top - 2) * i) / n,
            y1 = 2 + ((top - 2) * (i + 1)) / n,
            k0 = i / n,
            k1 = (i + 1) / n,
            w = lerp(4.0, 2.6, (k0 + k1) / 2),
            d = lerp(3.0, 2.2, (k0 + k1) / 2);
          r.bin.add('pylon', boxG(x, (y0 + y1) / 2, z, w, y1 - y0 + 0.02, d, yaw, tileOf('pylon')));
        }
        // chân đỡ dầm (gối) — vai đỡ phía trong
        const [ix, iz] = cwW(ps, off + (off < 0 ? 1.8 : -1.8));
        r.bin.add('pylon', boxG(ix, CW.y - 4.6, iz, 3, 2.2, 1.6, yaw, tileOf('pylon')));
        circles.push({ x, z, r: 1.9, y: CW.y - 3 });
      }
      // xà ngang dưới (dưới mặt cầu, chừa đường dẫn ô tô đi qua giữa hai chân) + xà đỉnh
      for (const [y, h] of [
        [18.5, 3.2],
        [top - 3.2, 3.0],
        [62, 2.2],
      ]) {
        const [x, z] = cwW(ps, (L0 + L1) / 2);
        r.bin.add('pylon', boxG(x, y, z, 2.6, h, L1 - L0, yaw, tileOf('pylon')));
      }
      // đèn báo hàng không trên đỉnh
      for (const off of [L0, L1]) {
        const [x, z] = cwW(ps, off);
        r.dbin.add('anchor', boxG(x, top + 0.35, z, 0.6, 0.7, 0.6, yaw, 1));
      }
    }
    /* dây văng: mỗi tháp 2 phía × 13 cặp, 2 mặt phẳng */
    for (const ps of CW.pylons) {
      for (const k of [-1, 1]) {
        for (let j = 0; j < 13; j++) {
          const sd = ps + k * (16 + 12.6 * j);
          if (sd < c0 + 2 || sd > c1 - 2) continue;
          const yP = top - 6 - 2.3 * (12 - j);
          const [sw, ne] = cwEdges(sd);
          for (const [leg, dk] of [
            [L0, (sd > t0 - 1 && sd < t2 ? CW.sw : sw) + 0.45],
            [L1, ne - 0.45],
          ]) {
            const [px, pz] = cwW(ps + k * 0.9, leg),
              [dx, dz] = cwW(sd, dk);
            r.bin.add('cable', tubeG([dx, CW.y - 0.35, dz], [px, yP, pz], 0.085, 6, 0.085, 1));
            // ống neo trên dầm
            r.dbin.add('anchor', tubeG([dx, CW.y - 0.6, dz], [dx + (px - dx) * 0.012, CW.y - 0.6 + (yP - CW.y) * 0.012, dz + (pz - dz) * 0.012], 0.2, 8, 0.2, 1, true));
          }
        }
      }
    }
    /* trụ đầu phần dây văng + trụ phụ nhịp biên */
    for (const s of [c0, 135, 695, c1]) {
      const [sw, ne] = cwEdges(s),
        [x, z] = cwW(s, (sw + ne) / 2),
        g = Math.min(hAt(x, z), -0.5);
      // hai cột + xà ngang đỡ hết bề rộng dầm (+0.3 m mỗi bên), gối dưới hai sườn biên
      const hw = (ne - sw) / 2 - 1.6,
        pp = pierParts({ x, z, yaw, ySoffit: CW.y - 3.2, g: g - 2, deckW: ne - sw, along: 3, bearings: [-hw, hw], type: 'twin', twin: hw, col: [2.2, 2.2], colR: 0.35, depth: 1.6, tile: tileOf('pier') });
      for (const q of pp.conc) r.bin.add('pier', q);
      for (const q of pp.pad) r.bin.add('bearing', q);
      segs.push(...pp.segs);
      r.bin.add('pier', boxG(x, g - 0.6, z, 6, 2.4, ne - sw + 4, yaw, tileOf('pier')));
    }
  }

  /* ================= CẦU MÂY (đoạn chung) ================= */
  {
    const r = R('railBridgeM'),
      T = lineTrack(CM.M, CM.ux, CM.uz, CM.sa0, (s) => cmY(s), [CM.flatTo]),
      yaw = Math.atan2(-CM.uz, CM.ux),
      [a0, a1] = CM.arch;
    // mặt cắt (CCW; d+ = bắc = phía ray)
    const prof = (s) => {
      const [so, no] = cmEdges(s),
        ro = cmRailOff(s),
        tin = Math.max(1.0, ro - 2.8);
      return [
        [-4.6, -3.4],
        [4.6, -3.4],
        [5.6, -1.25],
        [no, -0.95],
        [no, 0.35],
        [no - 0.3, 0.35],
        [no - 0.3, -0.75],
        [tin, -0.75],
        [tin, -0.3],
        [so, -0.3],
        [so, -0.95],
        [-5.6, -1.25],
      ];
    };
    r.bin.add('deck', sweep(T, CM.sa0, CM.sa1, prof, { tile: tileOf('deck'), step: 8, closed: true, cap0: true, cap1: true }));
    r.dbin.add(
      'handrail',
      sweep(
        T,
        CM.sa0,
        CM.sa1,
        (s) => {
          const d = cmEdges(s)[1] - 0.15;
          return [
            [d - 0.03, 0.92],
            [d + 0.03, 0.92],
            [d + 0.03, 0.97],
            [d - 0.03, 0.97],
          ];
        },
        { tile: 1, step: 10, closed: true },
      ),
    );
    for (let s = CM.sa0 + 1; s < CM.sa1; s += 2.5) {
      const [x, z] = cmW(s, cmEdges(s)[1] - 0.15);
      r.dbin.add('handrail', boxG(x, cmY(s) + 0.65, z, 0.05, 0.6, 0.05, 0, 1));
    }
    for (let s = CM.sa0; s < CM.sa1 - 0.1; s += 12) {
      const e = Math.min(CM.sa1, s + 12);
      segLine(cmW(s, cmEdges(s)[1] - 0.15), cmW(e, cmEdges(e)[1] - 0.15), cmY(s) - 0.2, cmY(e) - 0.2);
      segLine(cmW(s, -CM.half + 0.15), cmW(e, -CM.half + 0.15), cmY(s) - 0.2, cmY(e) - 0.2);
    }

    /* vòm: hai sườn ống thép */
    const ribs = { 1: [], [-1]: [] };
    for (let s = a0; s <= a1 + 0.01; s += 7.5) {
      const y = archY(s);
      for (const sd of [1, -1]) {
        const [x, z] = cmW(s, sd * archOff(y));
        ribs[sd].push([x, y, z]);
      }
    }
    for (const sd of [1, -1]) r.bin.add('arch', tubePath(ribs[sd], 1.45, 14, tileOf('arch')));
    // thanh treo (trên mặt cầu) / cột chống (dưới mặt cầu) mỗi 10 m
    for (let s = a0 + 10; s < a1 - 5; s += 10) {
      const y = archY(s),
        dy = cmY(s);
      for (const sd of [1, -1]) {
        const off = sd * archOff(y),
          [x, z] = cmW(s, off);
        if (y > dy + 2.5) {
          // treo xuống dầm ngang chìa ra ngoài mép
          const [hx, hz] = cmW(s, sd * 9.9);
          r.bin.add('cable', tubeG([hx, dy - 0.8, hz], [x, y - 1.2, z], 0.07, 6, 0.07, 1));
          r.dbin.add('anchor', tubeG([hx, dy - 1.0, hz], [hx, dy - 0.2, hz], 0.22, 8, 0.22, 1, true));
        } else if (y < dy - 4.2) {
          r.bin.add('arch', tubeG([x, y + 1.0, z], [x, dy - 1.9, z], 0.55, 10, 0.55, tileOf('arch'), true));
        }
      }
      // dầm ngang thép dưới mặt cầu (đỡ thanh treo / cột chống)
      const [mx, mz] = cmW(s, 0);
      r.bin.add('steel', boxG(mx, dy - 1.9, mz, 0.9, 0.9, 21.4, yaw, tileOf('steel')));
    }
    // giằng gió trên cao (ống ngang + chéo) nơi vòm cao hơn mặt cầu ≥ 9 m
    let prev = null;
    for (let s = a0 + 30; s <= a1 - 30 + 0.1; s += 20) {
      const y = archY(s);
      if (y < cmY(s) + 9.5) {
        prev = null;
        continue;
      }
      const o = archOff(y),
        A = [...cmW(s, o)],
        B = [...cmW(s, -o)];
      r.bin.add('arch', tubeG([A[0], y, A[1]], [B[0], y, B[1]], 0.6, 10, 0.6, tileOf('arch')));
      if (prev) {
        r.bin.add('arch', tubeG([prev.A[0], prev.y, prev.A[1]], [B[0], y, B[1]], 0.42, 8, 0.42, tileOf('arch')));
        r.bin.add('arch', tubeG([prev.B[0], prev.y, prev.B[1]], [A[0], y, A[1]], 0.42, 8, 0.42, tileOf('arch')));
      }
      prev = { A, B, y };
    }
    // trụ chân vòm (khối bê tông lớn, đỡ cả dầm)
    for (const s of [a0, a1]) {
      const [x, z] = cmW(s, 0),
        g = Math.min(hAt(x, z), -0.5);
      r.bin.add('pier', boxG(x, (ARCH.yFoot + 1.5 + g - 3) / 2, z, 12, ARCH.yFoot + 1.5 - g + 3, 2 * ARCH.off0 + 6, yaw, tileOf('pier')));
      // cột đỡ dầm trên trụ chân vòm: hai cột + xà ngang đỡ hết bản mặt, gối dưới hai sườn dầm hộp
      const [so, no] = cmEdges(s),
        oz = -(so + no) / 2,
        pp = pierParts({ x, z, yaw, ySoffit: cmY(s) - 3.4, g: ARCH.yFoot + 1.4, deckW: no - so, oz, along: 4, bearings: [-4.1 - oz, 4.1 - oz], type: 'twin', twin: [-3.4 - oz, 3.4 - oz], col: [3.0, 2.8], colR: 0.4, depth: 2.2, tile: tileOf('pier') });
      for (const q of pp.conc) r.bin.add('pier', q);
      for (const q of pp.pad) r.bin.add('bearing', q);
      segs.push(...pp.segs);
    }
    /* trụ dầm hộp sau vòm (búa đôi) + mố đảo chính */
    const span = (CM.sa1 - a1) / CM.spans;
    for (let i = 1; i < CM.spans; i++) {
      const s = a1 + span * i,
        [x, z] = cmW(s, 0),
        dy = cmY(s),
        g = Math.min(hAt(x, z), dy - 6);
      // hai cột + xà ngang đỡ hết bản mặt (so..no + 0.3 m mỗi bên), gối dưới hai sườn dầm hộp (đáy ±4.6); z cục bộ = −d
      const [so, no] = cmEdges(s),
        oz = -(so + no) / 2,
        pp = pierParts({ x, z, yaw, ySoffit: dy - 3.4, g: g - 2, deckW: no - so, oz, along: 3.4, bearings: [-4.1 - oz, 4.1 - oz], type: 'twin', twin: [-3.4 - oz, 3.4 - oz], col: [2.6, 2.6], colR: 0.4, depth: 2.2, tile: tileOf('pier') });
      for (const q of pp.conc) r.bin.add('pier', q);
      for (const q of pp.pad) r.bin.add('bearing', q);
      segs.push(...pp.segs);
      r.bin.add('pier', boxG(x, g - 0.4, z, 6, 2.2, 11.5, yaw, tileOf('pier')));
    }
    {
      const s = CM.sa1,
        [x, z] = cmW(s - 1.5, 1.5),
        g = hAt(x, z);
      r.bin.add('pier', boxG(x, (cmY(s) - 0.8 + g - 3) / 2, z, 4, cmY(s) - 0.8 - g + 3, 2 * CM.half + 4, yaw, tileOf('pier')));
    }
    void cmRailOff;
  }
  return { segs: [], circles };
}
