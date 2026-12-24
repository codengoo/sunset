/* Bản đồ phẳng toàn cảnh (công cụ debug: __sx.worldMap()): mọi đảo + cầu, hầm, hải đăng, chòi, cối xay;
 * tên + tâm + kích thước từng đảo, thước tỷ lệ, hướng Bắc; ô phóng to khu đảo chính (ảnh nền minimap). */
import { ISLETS } from './terrain.js';
import { IC } from './height.js';
import { LH, SUMMIT } from './route.js';
import { BRIDGES } from './bridges.js';
import { EXTRA_LINES, EXTRA_MARKS } from './mapextra.js';
import { BIG } from './bigbridge.js';
import { MILL } from './stream.js';
import { PIER } from './props.js';
import { ISLE_NAMES, MAP, bakeMap, colorH, drawLake, worldH } from './mapdata.js';
import { CC } from './cablecar.js';
import { PEAK, TRAILS as MTN_TRAILS } from './mtnpatch.js';
import { TOWER } from './towersite.js';
import { CAMP } from './campsite.js';
import { BRG, HELI, drawNeMap } from './nesite.js';
import { BUNGALOWS, CAFE } from './honngocsite.js';

export { ISLE_NAMES };

export async function worldMap({ px = 1600 } = {}) {
  // khung bao mọi đảo (+ lề)
  const isles = [{ x: IC.x, z: IC.y, r: 200, name: ISLE_NAMES.main }, ...ISLETS.map((I, i) => ({ x: I.x, z: I.z, r: I.r * 1.2, name: ISLE_NAMES[I.id] }))];
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const I of isles) {
    x0 = Math.min(x0, I.x - I.r);
    x1 = Math.max(x1, I.x + I.r);
    z0 = Math.min(z0, I.z - I.r);
    z1 = Math.max(z1, I.z + I.r);
  }
  const pad = 180;
  x0 -= pad;
  x1 += pad;
  z0 -= pad + 120; // chỗ cho tiêu đề
  z1 += pad;
  const GS = (x1 - x0) / px,
    W = px,
    H = Math.round((z1 - z0) / GS);
  const hs = new Float32Array(W * H);
  for (let j = 0; j < H; j++) {
    const z = z0 + (j + 0.5) * GS;
    for (let i = 0; i < W; i++) hs[j * W + i] = worldH(x0 + (i + 0.5) * GS, z);
    if (j % 40 == 0) await new Promise((r) => setTimeout(r, 0));
  }
  // nền: màu theo độ cao + đổ bóng + đồng mức 20m (đậm mỗi 100m) + đường bờ
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d'),
    img = c.createImageData(W, H),
    d = img.data,
    at = (i, j) => hs[Math.min(H - 1, Math.max(0, j)) * W + Math.min(W - 1, Math.max(0, i))];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const h = at(i, j),
        col = colorH(h),
        o = (j * W + i) * 4;
      let k = 1,
        line = 0;
      if (h > 0) {
        const gx = (at(i + 1, j) - at(i - 1, j)) / GS,
          gz = (at(i, j + 1) - at(i, j - 1)) / GS;
        k = Math.max(0.55, Math.min(1.3, 1 + (-gx - gz) * 0.35));
        const e = Math.floor(h / 20);
        if (h > 0.5 && (e != Math.floor(at(i + 1, j) / 20) || e != Math.floor(at(i, j + 1) / 20))) line = Math.floor(h / 100) != Math.floor(Math.max(at(i + 1, j), at(i, j + 1)) / 100) ? 0.35 : 0.16;
      }
      if ((h > 0) != (at(i + 1, j) > 0) || (h > 0) != (at(i, j + 1) > 0)) line = 0.55;
      for (let q = 0; q < 3; q++) d[o + q] = Math.min(255, col[q] * k + (255 - col[q] * k) * line);
      d[o + 3] = 255;
    }
  c.putImageData(img, 0, 0);
  const S = 1 / GS; // px / m
  const X = (x) => (x - x0) * S,
    Z = (z) => (z - z0) * S;
  c.lineCap = c.lineJoin = 'round';
  const seg = (ax, az, bx, bz, col, w) => {
    c.beginPath();
    c.moveTo(X(ax), Z(az));
    c.lineTo(X(bx), Z(bz));
    c.strokeStyle = col;
    c.lineWidth = w;
    c.stroke();
  };
  // nét của module mới (đường ô tô, ray...: mapextra.js), to hơn tỉ lệ
  for (const L of EXTRA_LINES) {
    c.beginPath();
    L.pts.forEach((p, i) => (i ? c.lineTo(X(p.x), Z(p.z)) : c.moveTo(X(p.x), Z(p.z))));
    c.setLineDash(L.dash || []);
    c.strokeStyle = L.edge || 'rgba(30,20,12,.8)';
    c.lineWidth = Math.max(3.4, L.w * S + 1.8);
    c.stroke();
    c.strokeStyle = L.col;
    c.lineWidth = Math.max(1.8, L.w * S);
    c.stroke();
    c.setLineDash([]);
  }
  // cầu (to hơn tỉ lệ để nhìn thấy ở toàn cảnh)
  for (const B of BRIDGES) {
    seg(B.A.x, B.A.z, B.B.x, B.B.z, 'rgba(30,20,12,.8)', 4.5);
    seg(B.A.x, B.A.z, B.B.x, B.B.z, '#b8875a', 2.6);
  }
  seg(BIG.A.x, BIG.A.z, BIG.B.x, BIG.B.z, 'rgba(40,30,20,.85)', 6.5);
  seg(BIG.A.x, BIG.A.z, BIG.B.x, BIG.B.z, '#e3d2ad', 4);
  seg(PIER.x0, PIER.z, PIER.x1, PIER.z, 'rgba(30,20,12,.8)', 4);
  seg(PIER.x0, PIER.z, PIER.x1, PIER.z, '#b8875a', 2.4);
  // Đảo núi lớn: đường mòn (lên đỉnh, vòng ven biển), tuyến cáp treo + 2 ga, ụ đá đỉnh
  for (const T of MTN_TRAILS) {
    c.beginPath();
    T.pts.forEach((p, i) => (i % 4 ? null : i ? c.lineTo(X(p.x), Z(p.z)) : c.moveTo(X(p.x), Z(p.z))));
    if (T.closed) c.closePath();
    c.strokeStyle = 'rgba(60,40,20,.75)';
    c.lineWidth = 2.2;
    c.stroke();
    c.strokeStyle = '#e0b47a';
    c.lineWidth = 1.2;
    c.stroke();
  }
  // Đảo Vọng Hải: đường mòn, hầm nét đứt, cầu treo qua vực (nét to hơn tỉ lệ)
  c.save();
  c.setTransform(S, 0, 0, S, -x0 * S, -z0 * S);
  drawNeMap(c, 0.8 / S);
  c.restore();
  seg(CC.A.x, CC.A.z, CC.B.x, CC.B.z, 'rgba(20,16,12,.7)', 3.2);
  c.setLineDash([7, 4]);
  seg(CC.A.x, CC.A.z, CC.B.x, CC.B.z, '#e8463a', 1.8);
  c.setLineDash([]);
  for (const S of [CC.A, CC.B]) {
    c.fillStyle = '#e8463a';
    c.strokeStyle = '#fff';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(X(S.x), Z(S.z), 4, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }
  // Hồ Núi Mây (lakesite.js)
  c.save();
  c.setTransform(S, 0, 0, S, -x0 * S, -z0 * S);
  drawLake(c, 2 / S);
  c.restore();
  c.fillStyle = '#5a4a3a';
  c.beginPath();
  c.arc(X(PEAK.x), Z(PEAK.z), 3, 0, Math.PI * 2);
  c.fill();
  // tháp canh Núi Mây
  c.fillStyle = '#c4b294';
  c.strokeStyle = 'rgba(40,30,20,.9)';
  c.lineWidth = 1.2;
  c.fillRect(X(TOWER.x) - 3, Z(TOWER.z) - 3, 6, 6);
  c.strokeRect(X(TOWER.x) - 3, Z(TOWER.z) - 3, 6, 6);

  const font = (s, w = 600) => (c.font = `${w} ${s}px "Segoe UI", system-ui, sans-serif`);
  const text = (t, x, y, s, col = '#1d2a33', w = 600, align = 'center', halo = 'rgba(255,255,255,.85)') => {
    font(s, w);
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.lineWidth = Math.max(2.5, s / 4);
    c.strokeStyle = halo;
    c.strokeText(t, x, y);
    c.fillStyle = col;
    c.fillText(t, x, y);
  };
  // tên + tâm + kích thước + độ cao mỗi đảo (đo từ lưới độ cao)
  const info = [];
  for (const I of isles) {
    let a = Infinity,
      b = -Infinity,
      p = Infinity,
      q = -Infinity,
      top = 0;
    const r = I.r * 1.05;
    for (let j = Math.max(0, Math.floor(Z(I.z - r))); j < Math.min(H, Math.ceil(Z(I.z + r))); j++)
      for (let i = Math.max(0, Math.floor(X(I.x - r))); i < Math.min(W, Math.ceil(X(I.x + r))); i++) {
        const h = hs[j * W + i];
        if (h <= 0) continue;
        const x = x0 + (i + 0.5) * GS,
          z = z0 + (j + 0.5) * GS;
        // chỉ tính phần thuộc đảo này (gần tâm đảo này hơn tâm các đảo khác)
        if (isles.some((o) => o !== I && Math.hypot(x - o.x, z - o.z) / o.r < Math.hypot(x - I.x, z - I.z) / I.r)) continue;
        a = Math.min(a, x);
        b = Math.max(b, x);
        p = Math.min(p, z);
        q = Math.max(q, z);
        top = Math.max(top, h);
      }
    info.push({ name: I.name, cx: Math.round((a + b) / 2), cz: Math.round((p + q) / 2), w: Math.round(b - a), d: Math.round(q - p), top: Math.round(top) });
  }
  // ô phóng to khu đảo chính (ảnh nền minimap đã có đường, cầu, suối, hầm)
  const mini = await bakeMap(50);
  const insW = Math.round(W * 0.36),
    insH = Math.round((insW * (MAP.z1 - MAP.z0)) / (MAP.x1 - MAP.x0)),
    ix = W - insW - 24,
    iy = H - insH - 24;
  // khung đánh dấu vùng phóng to trên bản đồ lớn
  c.setLineDash([6, 4]);
  c.strokeStyle = 'rgba(20,30,40,.8)';
  c.lineWidth = 1.5;
  c.strokeRect(X(MAP.x0), Z(MAP.z0), (MAP.x1 - MAP.x0) * S, (MAP.z1 - MAP.z0) * S);
  c.setLineDash([]);
  // nhãn đảo trên bản đồ lớn
  info.forEach((o, k) => {
    const I = isles[k],
      small = I.r < 250,
      y = Z(I.z) + (small ? (k == 2 ? -I.r * S - 26 : I.r * S + 14) : -10);
    const lx = k == 0 ? X(I.x) + 120 : k == 1 ? X(I.x) - I.r * S - 95 : X(I.x),
      ly = k == 0 ? Z(I.z) - 70 : k == 1 ? Z(I.z) - 8 : y;
    text(o.name, lx, ly, small ? 15 : 20, '#13222c', 700);
    text(`tâm (${o.cx}, ${o.cz}) · ${o.w}×${o.d} m · cao ${o.top} m`, lx, ly + (small ? 17 : 22), small ? 11.5 : 13, '#24343e', 500);
  });
  // ô phóng to
  c.fillStyle = 'rgba(255,255,255,.92)';
  c.fillRect(ix - 8, iy - 34, insW + 16, insH + 42);
  c.drawImage(mini, ix, iy, insW, insH);
  c.strokeStyle = '#33414a';
  c.lineWidth = 1.5;
  c.strokeRect(ix, iy, insW, insH);
  text('Phóng to: ' + ISLE_NAMES.main + ', ' + ISLE_NAMES.sw + ', cầu đá sang ' + ISLE_NAMES.ne, ix + 4, iy - 17, 14, '#13222c', 700, 'left');
  const mk = (x, z) => [ix + ((x - MAP.x0) / (MAP.x1 - MAP.x0)) * insW, iy + ((z - MAP.z0) / (MAP.z1 - MAP.z0)) * insH];
  const pin = (x, z, label, col, dx = 8, align = 'left') => {
    const [u, v] = mk(x, z);
    c.beginPath();
    c.arc(u, v, 4.5, 0, Math.PI * 2);
    c.fillStyle = col;
    c.fill();
    c.lineWidth = 1.5;
    c.strokeStyle = '#fff';
    c.stroke();
    if (label) text(label, u + dx, align == 'center' ? v + 13 : v, 12, '#13222c', 600, align);
  };
  pin(LH.x, LH.z, 'Hải đăng', '#d8432f');
  pin(SUMMIT.x, SUMMIT.z, 'Chòi đỉnh núi', '#8a5a2b');
  pin(MILL.x, MILL.z, 'Cối xay nước', '#2a6fb0');
  pin(CAFE.cx, CAFE.cz, CAFE.name, '#c0662a', -8, 'right');
  pin(BUNGALOWS[2].cx, BUNGALOWS[2].cz, 'Bungalow', '#8a6a3a', 0, 'center');
  pin(PIER.x1, PIER.z, 'Cầu tàu', '#6b4a2e', -8, 'right');
  pin(SUMMIT.x + 74, SUMMIT.z, 'Cửa hầm', '#444', 0, 'center');
  pin((BIG.A.x + BIG.B.x) / 2, (BIG.A.z + BIG.B.z) / 2, 'Cầu đá vòm', '#a08050', 8);
  pin(BRG.A.x + BRG.ux * BRG.L * 0.5, BRG.A.z + BRG.uz * BRG.L * 0.5, 'Cầu treo', '#5c6268', 8);
  pin(HELI.x, HELI.z, 'Bãi trực thăng', '#3f8f4e', 8);
  for (const M of EXTRA_MARKS) if (!M.small) pin(M.x, M.z, M.name, M.col || '#3a3d42', 8);
  for (const [B, n] of [
    [BRIDGES[0], 'Cầu gỗ (' + ISLE_NAMES.sw + ')'],
  ])
    pin((B.A.x + B.B.x) / 2, (B.A.z + B.B.z) / 2, n, '#b8875a', -8, 'right');
  {
    const [u, v] = mk(IC.x - 40, IC.y + 150);
    text(ISLE_NAMES.main, u, v, 15, '#13222c', 700);
  }
  // tiêu đề, chú giải, thước tỷ lệ, hướng Bắc
  // khu cắm trại ven hồ Núi Mây (hình vẽ qua drawLake -> drawCamp)
  c.beginPath();
  c.arc(X(CAMP.x), Z(CAMP.z), 3.5, 0, Math.PI * 2);
  c.fillStyle = '#e0702a';
  c.fill();
  text(CAMP.name, X(CAMP.x) + 6, Z(CAMP.z) + 10, 11, '#13222c', 600, 'left');
  text('Bản đồ toàn cảnh các đảo', 24, 30, 26, '#0f1c24', 800, 'left');
  text('Hệ toạ độ cảnh: x (đông +), z (nam +), mét. Đồng mức 20 m, đậm mỗi 100 m.', 24, 58, 13, '#24343e', 500, 'left');
  {
    const L = 500,
      bx = 28,
      by = H - 40,
      w = L * S;
    c.fillStyle = 'rgba(255,255,255,.85)';
    c.fillRect(bx - 10, by - 30, w * 2 + 40, 48);
    for (let k = 0; k < 4; k++) {
      c.fillStyle = k % 2 ? '#fff' : '#1d2a33';
      c.fillRect(bx + (k * w) / 2, by, w / 2, 7);
    }
    c.strokeStyle = '#1d2a33';
    c.lineWidth = 1;
    c.strokeRect(bx, by, w * 2, 7);
    for (const [k, t] of [
      [0, '0'],
      [1, '500 m'],
      [2, '1000 m'],
    ])
      text(t, bx + k * w, by - 12, 12, '#1d2a33', 600);
  }
  {
    const nx = 60,
      ny = 120;
    c.beginPath();
    c.moveTo(nx, ny - 26);
    c.lineTo(nx + 12, ny + 12);
    c.lineTo(nx, ny + 4);
    c.lineTo(nx - 12, ny + 12);
    c.closePath();
    c.fillStyle = '#1d2a33';
    c.fill();
    text('B', nx, ny - 40, 18, '#1d2a33', 800);
  }
  return { url: cv.toDataURL('image/png'), info, W, H, GS };
}
