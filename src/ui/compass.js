/* La bàn độ trên khung nhìn (giữa trên cùng, dưới dòng giờ): thanh ngang trượt theo hướng nhìn,
 * vạch mỗi 5°, số mỗi 15°, chữ B/Đ/N/T (và ĐB/ĐN/TN/TB), ô giữa hiện số độ hiện tại; bên phải là độ ngẩng/cúi.
 * Quy ước: 0° = Bắc (−z trong cảnh), tăng theo chiều kim đồng hồ (Đông = +x = 90°), khớp hướng Bắc của bản đồ nhỏ.
 * Chỉ vẽ lại khi hướng/độ ngẩng đổi (canvas 2D nhỏ, không ảnh hưởng FPS). */
const SPAN = 50; // ± độ hiện trên thanh
const LBL = { 0: 'B', 45: 'ĐB', 90: 'Đ', 135: 'ĐN', 180: 'N', 225: 'TN', 270: 'T', 315: 'TB' };
const FONT = '"Be Vietnam Pro", system-ui, sans-serif';

/** hướng (độ, 0 = Bắc, theo chiều kim đồng hồ) và độ ngẩng (độ, dương = ngẩng lên) từ vectơ nhìn */
export function bearing(dx, dy, dz) {
  const h = (Math.atan2(dx, -dz) * 180) / Math.PI;
  return { hdg: (h + 360) % 360, pitch: (Math.asin(Math.max(-1, Math.min(1, dy))) * 180) / Math.PI };
}

export function createCompass({ root, scene }) {
  const cv = root.querySelector('canvas'),
    ctx = cv.getContext('2d'),
    pEl = root.querySelector('.cmp-pitch');
  let dpr = 1,
    W = 0,
    H = 0,
    lastH = NaN,
    lastP = NaN;
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = cv.clientWidth || 320;
    H = cv.clientHeight || 36;
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    lastH = NaN;
  }
  size();
  addEventListener('resize', size);

  function draw(hdg) {
    const ppd = W / (2 * SPAN),
      c = W / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineCap = 'round';
    const box = 26; // nửa bề rộng ô số giữa
    for (let d = Math.ceil((hdg - SPAN) / 5) * 5; d <= hdg + SPAN; d += 5) {
      const x = c + (d - hdg) * ppd,
        a = ((d % 360) + 360) % 360,
        major = a % 15 == 0;
      ctx.strokeStyle = a % 90 == 0 ? 'rgba(255,214,170,.95)' : major ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.5)';
      ctx.lineWidth = a % 90 == 0 ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(x, 3);
      ctx.lineTo(x, major ? 11 : 7);
      ctx.stroke();
      if (!major || Math.abs(x - c) < box + 8) continue; // ô số giữa che nhãn gần tâm
      const t = LBL[a];
      if (t) {
        ctx.font = `${a % 90 == 0 ? 800 : 700} ${a % 90 == 0 ? 14 : 12}px ${FONT}`;
        ctx.fillStyle = a == 0 ? '#ff8a55' : a % 90 == 0 ? '#ffe2c0' : 'rgba(255,236,214,.9)';
      } else {
        ctx.font = `500 11px ${FONT}`;
        ctx.fillStyle = 'rgba(255,255,255,.78)';
      }
      ctx.fillText(t || String(a), x, 24);
    }
    // tâm: tam giác chỉ xuống + ô số độ hiện tại
    ctx.fillStyle = '#ff7a3d';
    ctx.beginPath();
    ctx.moveTo(c - 5, 0);
    ctx.lineTo(c + 5, 0);
    ctx.lineTo(c, 6);
    ctx.closePath();
    ctx.fill();
    const by = 14,
      bh = 20;
    ctx.fillStyle = 'rgba(12,16,30,.82)';
    ctx.strokeStyle = 'rgba(255,170,110,.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(c - box, by, box * 2, bh, 7) : ctx.rect(c - box, by, box * 2, bh);
    ctx.fill();
    ctx.stroke();
    ctx.font = `700 13px ${FONT}`;
    ctx.fillStyle = '#fff';
    ctx.fillText(Math.round(hdg) % 360 + '°', c, by + bh / 2 + 0.5);
  }

  function frame() {
    if (root.hidden) return;
    const p = scene.walk.pose(),
      { hdg, pitch } = bearing(p.dx, p.dy ?? 0, p.dz);
    if (!(Math.abs(hdg - lastH) < 0.05)) {
      lastH = hdg;
      draw(hdg);
      root.setAttribute('aria-label', 'Hướng nhìn ' + Math.round(hdg) % 360 + ' độ');
    }
    const pr = Math.round(pitch);
    if (pr !== lastP) {
      lastP = pr;
      pEl.textContent = (pr > 0 ? '▲ ' : pr < 0 ? '▼ ' : '') + Math.abs(pr) + '°';
      pEl.title = pr >= 0 ? 'Ngẩng ' + pr + '°' : 'Cúi ' + -pr + '°';
    }
  }
  return { frame, size };
}
