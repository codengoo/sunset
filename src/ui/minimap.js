/* Bản đồ nhỏ khi đi bộ (góc trên trái, dưới chip thành phố).
 * Ảnh nền nướng một lần (mapdata.js); mỗi khung chỉ chép một vùng ảnh nền (xoay theo hướng nhìn hoặc bắc lên trên)
 * vào canvas nhỏ, rồi vẽ mốc (icon Tabler đứng thẳng), mũi tên người đi và chữ N. Phím M bật/tắt, nút +/− phóng to/thu nhỏ. */
import { rawIcon } from './icons.js';

const ZOOMS = [0.5, 0.9, 1.5, 2.6]; // px CSS mỗi mét
const SIZE = 184; // cạnh khung bản đồ (px CSS)

export function createMinimap({ root, store, scene, onOpen }) {
  const cv = root.querySelector('canvas'),
    ctx = cv.getContext('2d'),
    area = root.querySelector('.mm-area'),
    bN = root.querySelector('[data-mm=north]'),
    bIn = root.querySelector('[data-mm=in]'),
    bOut = root.querySelector('[data-mm=out]');
  let zi = Math.max(0, Math.min(ZOOMS.length - 1, +store.get('sunset.mapZoom', '2'))),
    northUp = store.get('sunset.mapNorth', '0') == '1',
    userOn = store.get('sunset.map', '1') != '0',
    walking = false,
    data = null,
    base = null,
    base2 = null, // ảnh nền Đảo núi lớn
    baking = null,
    icons = null,
    lastArea = '',
    areaT = 0,
    dpr = 1;

  function sizeCanvas() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = Math.round(SIZE * dpr);
  }
  sizeCanvas();

  /** icon Tabler → ảnh (nét trắng) để vẽ lên canvas */
  function iconImg(name, col = '#fff') {
    const svg = rawIcon(name).replace('stroke="currentColor"', `stroke="${col}"`).replace('stroke-width="1.8"', 'stroke-width="2.3"').replace('<svg ', '<svg width="48" height="48" ');
    const im = new Image();
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return im;
  }

  function ensure() {
    if (baking) return;
    baking = scene.mapData().then(async (m) => {
      data = m;
      icons = {};
      for (const L of m.LANDMARKS) icons[L.ic] = icons[L.ic] || iconImg(L.ic);
      base = await m.mainBase(); // dùng chung với bản đồ lớn (nướng một lần)
      base2 = await m.mtnBase();
    });
  }

  function syncUI() {
    root.hidden = !(walking && userOn);
    bN.setAttribute('aria-pressed', northUp);
    bN.title = northUp ? 'Bắc luôn ở trên — bấm để xoay theo hướng nhìn' : 'Xoay theo hướng nhìn — bấm để giữ bắc ở trên';
    bIn.disabled = zi >= ZOOMS.length - 1;
    bOut.disabled = zi <= 0;
    if (!root.hidden) ensure();
  }
  bN.onclick = (e) => {
    e.stopPropagation();
    northUp = !northUp;
    store.set('sunset.mapNorth', northUp ? '1' : '0');
    syncUI();
  };
  const zoom = (d) => (e) => {
    e.stopPropagation();
    zi = Math.max(0, Math.min(ZOOMS.length - 1, zi + d));
    store.set('sunset.mapZoom', String(zi));
    syncUI();
  };
  bIn.onclick = zoom(1);
  bOut.onclick = zoom(-1);
  root.addEventListener('click', (e) => e.stopPropagation());
  // bấm vào bản đồ nhỏ: mở bản đồ lớn
  cv.style.cursor = 'zoom-in';
  cv.title = 'Mở bản đồ lớn (hoặc giữ Tab)';
  cv.addEventListener('click', () => onOpen && onOpen());
  addEventListener('resize', sizeCanvas);
  // nướng sẵn ảnh nền vài giây sau khi cảnh chạy (theo lát nhỏ) để vào đi bộ là có bản đồ ngay
  setTimeout(ensure, 4000);

  /** thân thuyền nhỏ (mũi theo góc a, 0 = lên trên) */
  function boatGlyph(x, y, a, sc, col) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(sc, sc);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(5, -3, 4, 8);
    ctx.lineTo(-4, 8);
    ctx.quadraticCurveTo(-5, -3, 0, -10);
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.strokeStyle = 'rgba(14,18,30,.85)';
    ctx.lineWidth = 1.6;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  /** vẽ một khung (gọi mỗi frame khi đang hiện; rẻ: 1 drawImage + vài icon) */
  function frame() {
    if (root.hidden) return;
    const W = cv.width,
      S = W / dpr,
      R = S / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, W);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!base) {
      ctx.fillStyle = 'rgba(255,255,255,.7)';
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Đang vẽ bản đồ…', R, R + 4);
      return;
    }
    const p = scene.walk.pose(),
      brg = Math.atan2(p.dx, -p.dz), // hướng nhìn: góc theo chiều kim đồng hồ từ bắc (-z)
      rot = northUp ? 0 : -brg,
      k = ZOOMS[zi],
      M = data.MAP;
    // nền: xoay quanh người đi
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(rot);
    ctx.scale(k / M.ppm, k / M.ppm);
    ctx.translate(-(p.x - M.x0) * M.ppm, -(p.z - M.z0) * M.ppm);
    ctx.imageSmoothingEnabled = true;
    // biển sâu ngoài vùng ảnh nền (vd. đang trên cáp treo giữa biển)
    ctx.fillStyle = 'rgb(30,72,100)';
    ctx.fillRect(-1e5, -1e5, 2e5, 2e5);
    ctx.drawImage(base, 0, 0);
    if (base2 && data.MAP2) {
      const M2 = data.MAP2;
      ctx.drawImage(base2, (M2.x0 - M.x0) * M.ppm, (M2.z0 - M.z0) * M.ppm, (M2.x1 - M2.x0) * M.ppm, (M2.z1 - M2.z0) * M.ppm);
    }
    ctx.restore();
    // mốc: icon đứng thẳng trên nền tròn tối
    const cr = Math.cos(rot),
      sr = Math.sin(rot);
    // đường vẽ đè (tuyến cáp treo): theo toạ độ thế giới, cùng phép xoay với nền
    for (const Ln of (data.EXTRA_LINES || []).map((L) => ({ pts: L.pts, dash: L.dash, col: L.col, w: Math.max(L.min || 2, L.w * k) })).concat(data.LINES || [])) {
      ctx.beginPath();
      Ln.pts.forEach((q, i) => {
        const wx = (q.x - p.x) * k,
          wz = (q.z - p.z) * k;
        ctx[i ? 'lineTo' : 'moveTo'](R + wx * cr - wz * sr, R + wx * sr + wz * cr);
      });
      ctx.setLineDash(Ln.dash || []);
      ctx.strokeStyle = 'rgba(20,16,12,.55)';
      ctx.lineWidth = Ln.w + 1.4;
      ctx.stroke();
      ctx.strokeStyle = Ln.col;
      ctx.lineWidth = Ln.w;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const placed = [];
    for (const L of data.LANDMARKS.concat(data.EXTRA_MARKS || [])) {
      const wx = (L.x - p.x) * k,
        wz = (L.z - p.z) * k,
        sx = R + wx * cr - wz * sr,
        sy = R + wx * sr + wz * cr;
      if (sx < -10 || sy < -10 || sx > S + 10 || sy > S + 10 || placed.some(([a, b]) => Math.hypot(a - sx, b - sy) < 17)) continue;
      placed.push([sx, sy]);
      ctx.fillStyle = 'rgba(14,18,30,.72)';
      ctx.beginPath();
      const ir = L.small ? 7.5 : 9.5; // mốc phụ (biển chỉ đường) nhỏ hơn
      ctx.arc(sx, sy, ir, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,190,130,.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
      const im = icons[L.ic] || (icons[L.ic] = iconImg(L.ic));
      if (im.complete) ctx.drawImage(im, sx - ir + 3, sy - ir + 3, 2 * ir - 6, 2 * ir - 6);
    }
    // ô tô đang đỗ
    if (p.car) {
      const wx = (p.car.x - p.x) * k,
        wz = (p.car.z - p.z) * k,
        sx = R + wx * cr - wz * sr,
        sy = R + wx * sr + wz * cr;
      if (sx > -10 && sy > -10 && sx < S + 10 && sy < S + 10) carIcon(ctx, sx, sy, rot + Math.atan2(Math.cos(p.car.yaw), Math.sin(p.car.yaw)), 0.85);
    }
    // thuyền du lịch: thân thuyền nhỏ theo hướng mũi (thuyền đang lái vẽ thay mũi tên người đi)
    const driving = scene.walk.boatDriving;
    for (const bt of scene.walk.boats ? scene.walk.boats() : []) {
      if (bt.driven) continue;
      const wx = (bt.x - p.x) * k,
        wz = (bt.z - p.z) * k,
        sx = R + wx * cr - wz * sr,
        sy = R + wx * sr + wz * cr;
      if (sx < -10 || sy < -10 || sx > S + 10 || sy > S + 10) continue;
      boatGlyph(sx, sy, Math.PI / 2 - bt.yaw + rot, Math.max(0.55, Math.min(1.4, k * 0.9)), bt.mine ? '#ffb27a' : '#f4f1ea');
    }
    // người đi: mũi tên (bắc lên trên: xoay theo hướng nhìn; xoay bản đồ: luôn chỉ lên); đang lái: hình ô tô / thân thuyền
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(northUp ? brg : 0);
    // nón tầm nhìn mờ
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 42);
    g.addColorStop(0, 'rgba(255,200,140,.35)');
    g.addColorStop(1, 'rgba(255,200,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 42, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
    ctx.closePath();
    ctx.fill();
    if (p.driving) carIcon(ctx, 0, 0, 0, 1.1);
    else {
      ctx.beginPath();
      if (driving) {
        // đang lái thuyền: mũi tên hình thân thuyền
        ctx.moveTo(0, -11);
        ctx.quadraticCurveTo(6, -4, 5, 9);
        ctx.lineTo(-5, 9);
        ctx.quadraticCurveTo(-6, -4, 0, -11);
      } else {
        ctx.moveTo(0, -8);
        ctx.lineTo(6, 6);
        ctx.lineTo(0, 3);
        ctx.lineTo(-6, 6);
      }
      ctx.closePath();
      ctx.fillStyle = '#ff7a3d';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    // chữ N ở mép theo hướng bắc
    const nr = R - 11,
      nx = R + nr * Math.sin(rot), // bắc (0,-1) sau khi xoay
      ny = R - nr * Math.cos(rot);
    ctx.fillStyle = 'rgba(14,18,30,.75)';
    ctx.beginPath();
    ctx.arc(nx, ny, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff9a6a';
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
    // tên khu vực (đổi chữ tối đa ~4 lần/giây)
    const now = performance.now();
    if (now - areaT > 250) {
      areaT = now;
      const a = data.areaAt(p.x, p.z, p.y - 1.7);
      if (a != lastArea) area.textContent = lastArea = a;
    }
  }

  return {
    /** bật/tắt theo chế độ đi bộ */
    setWalking(on) {
      walking = on;
      syncUI();
    },
    /** phím M */
    toggle() {
      userOn = !userOn;
      store.set('sunset.map', userOn ? '1' : '0');
      syncUI();
      return userOn;
    },
    frame,
  };
}

/** Icon ô tô nhìn từ trên (mũi hướng lên trước khi xoay a) */
function carIcon(ctx, x, y, a, k) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.roundRect(-4.6, -8.5, 9.2, 17, 3.2);
  ctx.fillStyle = '#c4121e';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(20,26,34,.9)';
  ctx.beginPath();
  ctx.roundRect(-3.4, -3.6, 6.8, 3, 1);
  ctx.roundRect(-3.2, 3.4, 6.4, 2.2, 1);
  ctx.fill();
  ctx.restore();
}
