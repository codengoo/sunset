/* Bản đồ lớn toàn màn hình (giữ Tab / bấm bản đồ nhỏ / nút "Bản đồ"): lớp phủ kính mờ, không render 3D.
 * Nền = ảnh nướng một lần (mapdata.js): ảnh thô toàn thế giới (mọi đảo) + ảnh chi tiết đảo chính và Núi Mây vẽ đè.
 * Mỗi khung khi mở chỉ vài drawImage + vector (cầu, hầm nét đứt, cáp treo), mốc icon Tabler + tên, tên đảo,
 * người chơi, thước tỷ lệ, hướng Bắc. Kéo để di chuyển, lăn chuột để phóng to/thu nhỏ; thả Tab (khi mở bằng giữ Tab), Esc hoặc X để đóng. */
import { icon, iconImage } from './icons.js';

const K_MAX = 8; // px CSS mỗi mét (phóng to tối đa)
const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
// thứ tự ưu tiên khi mốc chồng nhau (mốc trước được vẽ, mốc sau bị ẩn nếu đè)
const PRI = ['building-lighthouse', 'home', 'building-bridge-2', 'building-pavilion', 'aerial-lift', 'windmill', 'anchor', 'building-warehouse', 'wheat', 'building-cottage', 'building-tunnel', 'directions'];

export function createBigMap({ scene, onToggle, onIsle }) {
  const root = document.createElement('div');
  root.className = 'bmap';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Bản đồ lớn');
  root.innerHTML = `<div class="bm-panel glass">
    <div class="bm-head">
      <span class="bm-t">${icon('map')}<b>Bản đồ</b></span>
      <span class="bm-area" aria-live="polite"></span>
      <span class="bm-help">Kéo để di chuyển · lăn chuột để phóng to · bấm tên đảo để bay tới · thả Tab / Esc đóng</span>
      <span class="bm-btns">
        <button class="mm-b" data-bm="fit" title="Toàn cảnh mọi đảo" aria-label="Toàn cảnh">${icon('world')}</button>
        <button class="mm-b" data-bm="me" title="Về vị trí của bạn" aria-label="Về vị trí của bạn">${icon('current-location')}</button>
        <button class="mm-b" data-bm="out" title="Thu nhỏ" aria-label="Thu nhỏ">${icon('minus')}</button>
        <button class="mm-b" data-bm="in" title="Phóng to" aria-label="Phóng to">${icon('plus')}</button>
        <button class="mm-b bm-x" data-bm="close" title="Đóng (thả Tab / Esc)" aria-label="Đóng bản đồ">${icon('x')}</button>
      </span>
    </div>
    <div class="bm-wrap"><canvas></canvas></div>
  </div>`;
  document.body.appendChild(root);
  const cv = root.querySelector('canvas'),
    ctx = cv.getContext('2d'),
    wrap = root.querySelector('.bm-wrap'),
    areaEl = root.querySelector('.bm-area');

  let open = false,
    m = null, // module mapdata
    base = null,
    base2 = null,
    world = null,
    sea = 'rgb(26,64,90)', // màu biển ngoài ảnh nền (= màu biển sâu của ảnh toàn thế giới)
    icons = null,
    loading = null,
    W = 0,
    H = 0,
    dpr = 1,
    view = null, // { cx, cz, k }
    lastArea = '',
    areaT = 0;

  function load() {
    if (loading) return loading;
    loading = scene.mapData().then(async (mod) => {
      m = mod;
      icons = {};
      for (const L of m.LANDMARKS) icons[L.ic] = icons[L.ic] || iconImage(L.ic);
      m.mainBase().then((c) => (base = c));
      m.mtnBase().then((c) => (base2 = c));
      m.worldBase().then((c) => {
        sea = `rgb(${m.colorH(m.WORLD.seaH).map(Math.round).join(',')})`;
        world = c;
      });
    });
    return loading;
  }
  // nướng sẵn ảnh toàn thế giới khi cảnh đã chạy ổn định (sau ảnh nền bản đồ nhỏ), theo lát nhỏ không giật khung
  setTimeout(load, 12000);

  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = wrap.clientWidth;
    H = wrap.clientHeight;
    cv.width = Math.max(1, Math.round(W * dpr));
    cv.height = Math.max(1, Math.round(H * dpr));
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
  }
  new ResizeObserver(() => open && size()).observe(wrap);

  const kFit = () => {
    const Wd = m.WORLD;
    return Math.min(W / (Wd.x1 - Wd.x0), H / (Wd.z1 - Wd.z0)) * 1.02;
  };
  const kMin = () => kFit() * 0.7;
  function fit() {
    const Wd = m.WORLD;
    view = { cx: (Wd.x0 + Wd.x1) / 2, cz: (Wd.z0 + Wd.z1) / 2, k: kFit() };
  }
  function centerMe(k = 1.6) {
    const p = scene.walk.pose();
    view = { cx: p.x, cz: p.z, k: Math.max(view ? view.k : 0, k) };
    clampView();
  }
  function clampView() {
    const Wd = m.WORLD;
    view.k = Math.max(kMin(), Math.min(K_MAX, view.k));
    view.cx = Math.max(Wd.x0, Math.min(Wd.x1, view.cx));
    view.cz = Math.max(Wd.z0, Math.min(Wd.z1, view.cz));
  }
  /** phóng to/thu nhỏ quanh điểm màn hình (sx, sy) */
  function zoomAt(f, sx = W / 2, sy = H / 2) {
    const wx = view.cx + (sx - W / 2) / view.k,
      wz = view.cz + (sy - H / 2) / view.k;
    view.k = Math.max(kMin(), Math.min(K_MAX, view.k * f));
    view.cx = wx - (sx - W / 2) / view.k;
    view.cz = wz - (sy - H / 2) / view.k;
    clampView();
  }

  /* ---- thao tác: kéo, lăn chuột, nhấp đúp ---- */
  let drag = null;
  cv.addEventListener('pointerdown', (e) => {
    if (!view) return;
    cv.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, cx: view.cx, cz: view.cz };
    cv.classList.add('drag');
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    view.cx = drag.cx - (e.clientX - drag.x) / view.k;
    view.cz = drag.cz - (e.clientY - drag.y) / view.k;
    clampView();
  });
  const endDrag = () => {
    drag = null;
    cv.classList.remove('drag');
  };
  // bấm (không kéo) vào tên đảo / thân đảo: đóng bản đồ, bay góc nhìn quỹ đạo tới đảo đó
  let isleHits = [];
  cv.addEventListener('pointerup', (e) => {
    const d = drag;
    endDrag();
    if (!d || !onIsle || !view || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
    const r = cv.getBoundingClientRect(),
      sx = e.clientX - r.left,
      sy = e.clientY - r.top,
      wx = view.cx + (sx - W / 2) / view.k,
      wz = view.cz + (sy - H / 2) / view.k;
    const h = isleHits.find((q) => sx >= q.x && sx <= q.x + q.w && sy >= q.y && sy <= q.y + q.h) || m.ISLANDS.find((I) => Math.hypot(wx - I.x, wz - I.z) < I.r * 1.05);
    if (!h) return;
    setOpen(false);
    onIsle(h.id || h.I.id);
  });
  cv.addEventListener('pointermove', (e) => {
    if (drag || !onIsle) return;
    const r = cv.getBoundingClientRect(),
      sx = e.clientX - r.left,
      sy = e.clientY - r.top;
    cv.classList.toggle('isle', isleHits.some((q) => sx >= q.x && sx <= q.x + q.w && sy >= q.y && sy <= q.y + q.h));
  });
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!view) return;
      const r = cv.getBoundingClientRect(),
        d = e.deltaMode == 1 ? e.deltaY * 16 : e.deltaY;
      zoomAt(Math.exp(-d * 0.0016), e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false }
  );
  cv.addEventListener('dblclick', (e) => {
    if (!view) return;
    const r = cv.getBoundingClientRect();
    zoomAt(2, e.clientX - r.left, e.clientY - r.top);
  });
  root.addEventListener('click', (e) => e.stopPropagation());
  root.addEventListener('wheel', (e) => e.target != cv && e.preventDefault(), { passive: false });
  root.querySelector('[data-bm=close]').onclick = () => setOpen(false);
  root.querySelector('[data-bm=in]').onclick = () => view && zoomAt(1.6);
  root.querySelector('[data-bm=out]').onclick = () => view && zoomAt(1 / 1.6);
  root.querySelector('[data-bm=fit]').onclick = () => m && fit();
  root.querySelector('[data-bm=me]').onclick = () => m && centerMe(2);
  // bấm ra ngoài khung bản đồ (vùng kính mờ) cũng đóng
  root.addEventListener('pointerdown', (e) => e.target == root && setOpen(false));

  /* ---- bàn phím: GIỮ Tab để mở, thả Tab là đóng ngay; khi mở: Esc đóng, chặn phím đi bộ (WASD...) ----
   * Bấm bản đồ nhỏ / nút "Bản đồ" mở kiểu bấm (đóng bằng X, Esc, bấm ra ngoài hoặc bấm lại nút). */
  let tabHeld = false;
  const releaseTab = () => {
    if (!tabHeld) return;
    tabHeld = false;
    setOpen(false);
  };
  addEventListener(
    'keydown',
    (e) => {
      if (e.code == 'Tab') {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        // đang gõ trong ô nhập chữ / danh sách chọn (không đi bộ): để Tab chuyển focus như thường
        if (!open && !tabHeld && t && t.closest && t.closest('input:not([type=range]),select,textarea,[contenteditable]') && !(scene.walk && scene.walk.active)) return;
        e.preventDefault(); // chặn focus nhảy trong suốt lúc giữ (kể cả phím lặp)
        e.stopPropagation();
        if (!tabHeld) {
          tabHeld = true;
          setOpen(true);
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!open) return;
      if (e.code == 'Escape') {
        e.preventDefault();
        setOpen(false);
      } else if (e.code == 'Equal' || e.code == 'NumpadAdd') view && zoomAt(1.4);
      else if (e.code == 'Minus' || e.code == 'NumpadSubtract') view && zoomAt(1 / 1.4);
      e.stopPropagation(); // không tới các phím đi bộ / F / M phía sau
    },
    true
  );
  addEventListener(
    'keyup',
    (e) => {
      if (e.code != 'Tab' || !tabHeld) return;
      e.preventDefault();
      e.stopPropagation();
      releaseTab();
    },
    true
  );
  // mất focus cửa sổ (Alt+Tab...) khi đang giữ: không nhận được keyup -> đóng luôn
  addEventListener('blur', releaseTab);
  document.addEventListener('visibilitychange', () => document.hidden && releaseTab());

  function setOpen(v) {
    if (v == open) return open;
    open = v;
    root.hidden = !v;
    if (v) {
      // nhả chuột khỏi pointer lock (đóng xong bấm vào cảnh để khóa lại như cũ)
      if (document.pointerLockElement) document.exitPointerLock();
      size();
      load().then(() => {
        if (!open) return;
        size();
        if (!view) fit();
        else clampView();
      });
      root.querySelector('[data-bm=close]').focus({ preventScroll: true });
    } else {
      endDrag();
      if (document.activeElement && root.contains(document.activeElement)) document.activeElement.blur();
    }
    onToggle && onToggle(v);
    return open;
  }

  /* ---- vẽ ---- */
  function frame() {
    if (!open) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!m || !view) return msg('Đang tải bản đồ…');
    const { k, cx, cz } = view,
      X = (x) => (x - cx) * k + W / 2,
      Z = (z) => (z - cz) * k + H / 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // nền: thô toàn thế giới, rồi chi tiết Núi Mây + đảo chính
    if (world) {
      const Wd = m.WORLD;
      ctx.drawImage(world, X(Wd.x0 - Wd.gs / 2), Z(Wd.z0 - Wd.gs / 2), world.width * Wd.gs * k, world.height * Wd.gs * k);
    }
    if (base2) {
      const M2 = m.MAP2;
      ctx.drawImage(base2, X(M2.x0), Z(M2.z0), (M2.x1 - M2.x0) * k, (M2.z1 - M2.z0) * k);
    }
    if (base) {
      const M = m.MAP;
      ctx.drawImage(base, X(M.x0), Z(M.z0), (base.width / M.ppm) * k, (base.height / M.ppm) * k);
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    const path = (pts) => {
      ctx.beginPath();
      pts.forEach((q, i) => ctx[i ? 'lineTo' : 'moveTo'](X(q.x), Z(q.z)));
    };
    // nét của module mới (đường ô tô, ray...): mapextra.js EXTRA_LINES, vẽ dưới cầu
    for (const L of m.EXTRA_LINES || []) {
      path(L.pts);
      ctx.setLineDash(L.dash || []);
      ctx.strokeStyle = L.edge || 'rgba(20,16,12,.7)';
      ctx.lineWidth = Math.max((L.min || 2) + 1.6, L.w * k + 1.6);
      ctx.stroke();
      ctx.strokeStyle = L.col;
      ctx.lineWidth = Math.max(L.min || 2, L.w * k);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // cầu (tối thiểu ~3 px để thấy ở toàn cảnh)
    for (const B of m.bridgeLines()) {
      path([B.A, B.B]);
      ctx.strokeStyle = 'rgba(30,20,12,.75)';
      ctx.lineWidth = Math.max(3.6, B.w * k + 1.6);
      ctx.stroke();
      ctx.strokeStyle = B.col;
      ctx.lineWidth = Math.max(2, B.w * k);
      ctx.stroke();
    }
    // hầm ngầm: nét đứt
    ctx.setLineDash([5, 4]);
    for (const L of m.tunnelLines()) {
      path(L);
      ctx.strokeStyle = 'rgba(20,16,12,.6)';
      ctx.lineWidth = Math.max(3, 3.6 * k);
      ctx.setLineDash([]);
      ctx.stroke();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#f6ead0';
      ctx.lineWidth = Math.max(1.4, 1.2 * k);
      ctx.stroke();
    }
    // tuyến cáp treo (2 làn, nét đứt đỏ)
    for (const Ln of m.LINES || []) {
      path(Ln.pts);
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(20,16,12,.55)';
      ctx.lineWidth = Ln.w + 1.6;
      ctx.stroke();
      ctx.setLineDash([7, 4]);
      ctx.strokeStyle = Ln.col;
      ctx.lineWidth = Ln.w + 0.4;
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // nhãn tên đảo: chiếm chỗ trước (mốc né), vẽ sau cùng (nằm trên)
    const rects = [];
    const hit = (r) => rects.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
    const isles = m.ISLANDS.map((I) => {
      const s = Math.round(Math.max(14, Math.min(34, 12 + I.r * k * 0.045)));
      ctx.font = `800 ${s}px ${FONT}`;
      const w = ctx.measureText(I.name).width,
        big = I.r * k > 70; // đảo đủ to trên màn hình: nhãn giữa đảo; nhỏ: đặt cạnh đảo
      const x = big ? X(I.lx) : I.side == 'right' ? X(I.x + I.r * 1.05) + w / 2 + 8 : X(I.x),
        y = big ? Z(I.lz) : I.side == 'right' ? Z(I.z) : Z(I.z + I.r * 1.1) + s * 0.8;
      const r = { x: x - w / 2 - 4, y: y - s / 2 - 2, w: w + 8, h: s + 4 };
      rects.push(r);
      return { I, s, x, y, r };
    });
    isleHits = isles.map(({ I, r }) => ({ ...r, id: I.id }));
    // mốc: icon Tabler trên nền tròn + tên (tên ẩn nếu đè chữ khác)
    const marks = m.LANDMARKS.concat(m.EXTRA_MARKS || []).sort((a, b) => PRI.indexOf(a.ic) - PRI.indexOf(b.ic)),
      placed = [];
    ctx.font = `600 12px ${FONT}`;
    ctx.textBaseline = 'middle';
    for (const L of marks) {
      if (L.small && k < 2.5) continue; // biển chỉ đường: chỉ hiện khi phóng to gần
      const sx = X(L.x),
        sy = Z(L.z);
      if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20 || placed.some(([a, b]) => Math.hypot(a - sx, b - sy) < 24)) continue;
      placed.push([sx, sy]);
      ctx.fillStyle = 'rgba(14,18,30,.8)';
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,190,130,.9)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      const im = icons[L.ic] || (icons[L.ic] = iconImage(L.ic));
      if (im && im.complete) ctx.drawImage(im, sx - 7.5, sy - 7.5, 15, 15);
      if (L.small && k < 5) continue; // biển chỉ đường: tên chỉ hiện khi phóng rất gần
      const tw = ctx.measureText(L.name).width;
      for (const [ox, al] of [
        [15, 'left'],
        [-15, 'right'],
      ]) {
        const r = { x: al == 'left' ? sx + ox : sx + ox - tw, y: sy - 8, w: tw, h: 16 };
        if (hit(r) || r.x < 2 || r.x + r.w > W - 2) continue;
        rects.push(r);
        rects.push({ x: sx - 11, y: sy - 11, w: 22, h: 22 });
        ctx.textAlign = al;
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(10,14,24,.78)';
        ctx.strokeText(L.name, sx + ox, sy + 0.5);
        ctx.fillStyle = '#fff6ea';
        ctx.fillText(L.name, sx + ox, sy + 0.5);
        break;
      }
    }
    // tên đảo: chữ to có viền
    ctx.textAlign = 'center';
    for (const { I, s, x, y } of isles) {
      if (x < -200 || x > W + 200 || y < -50 || y > H + 50) continue;
      ctx.font = `800 ${s}px ${FONT}`;
      ctx.lineWidth = Math.max(3, s / 5);
      ctx.strokeStyle = 'rgba(12,18,28,.82)';
      ctx.strokeText(I.name, x, y);
      ctx.fillStyle = '#ffe7c4';
      ctx.fillText(I.name, x, y);
    }
    // thuyền du lịch: thân thuyền theo hướng mũi (thuyền đang lái thay mũi tên người chơi)
    for (const bt of scene.walk.boats ? scene.walk.boats() : []) {
      if (bt.driven) continue;
      const bx = X(bt.x),
        by = Z(bt.z);
      if (bx < -20 || by < -20 || bx > W + 20 || by > H + 20) continue;
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.PI / 2 - bt.yaw);
      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.quadraticCurveTo(5.5, -3, 4.5, 9);
      ctx.lineTo(-4.5, 9);
      ctx.quadraticCurveTo(-5.5, -3, 0, -11);
      ctx.closePath();
      ctx.fillStyle = bt.mine ? '#ffb27a' : '#f4f1ea';
      ctx.strokeStyle = 'rgba(12,18,28,.85)';
      ctx.lineWidth = 1.8;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // người chơi (đi bộ) / máy quay (quỹ đạo): mũi tên theo hướng nhìn + nón tầm nhìn
    {
      const p = scene.walk.pose(),
        brg = Math.atan2(p.dx, -p.dz),
        px = X(p.x),
        py = Z(p.z);
      const sx = Math.max(14, Math.min(W - 14, px)),
        sy = Math.max(14, Math.min(H - 14, py));
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(brg);
      const g = ctx.createRadialGradient(0, 0, 3, 0, 0, 60);
      g.addColorStop(0, 'rgba(255,200,140,.45)');
      g.addColorStop(1, 'rgba(255,200,140,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 60, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      if (scene.walk.boatDriving) {
        // đang lái thuyền: mũi tên hình thân thuyền
        ctx.moveTo(0, -14);
        ctx.quadraticCurveTo(7.5, -4, 6, 11);
        ctx.lineTo(-6, 11);
        ctx.quadraticCurveTo(-7.5, -4, 0, -14);
      } else {
        ctx.moveTo(0, -11);
        ctx.lineTo(8, 8);
        ctx.lineTo(0, 4);
        ctx.lineTo(-8, 8);
      }
      ctx.closePath();
      ctx.fillStyle = '#ff7a3d';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      const now = performance.now();
      if (now - areaT > 250) {
        areaT = now;
        const a = (scene.walk.active ? '' : 'Máy quay: ') + m.areaAt(p.x, p.z, p.y - 1.7);
        if (a != lastArea) areaEl.textContent = lastArea = a;
      }
    }
    scaleBar(k);
    northArrow();
    if (!world || !base) msg('Đang vẽ bản đồ toàn cảnh…', H - 22);
  }

  function msg(t, y = H / 2) {
    ctx.font = `500 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,255,.8)';
    ctx.fillText(t, W / 2, y);
  }
  /** thước tỷ lệ (góc dưới trái): độ dài tròn 60–160 px */
  function scaleBar(k) {
    const L = [5, 10, 20, 50, 100, 200, 500, 1000, 2000].find((v) => v * k >= 70) || 2000,
      w = L * k,
      x = 18,
      y = H - 22;
    ctx.fillStyle = 'rgba(12,16,30,.62)';
    roundRect(x - 10, y - 24, w + 36, 38, 10);
    ctx.fill();
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 ? '#fff' : '#1d2a33';
      ctx.fillRect(x + (i * w) / 4, y, w / 4, 6);
    }
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 5);
    ctx.font = `600 11.5px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.fillText('0', x - 2, y - 10);
    ctx.textAlign = 'center';
    ctx.fillText(L >= 1000 ? L / 1000 + ' km' : L + ' m', x + w, y - 10);
  }
  /** hướng Bắc (góc trên phải) */
  function northArrow() {
    const x = W - 34,
      y = 40;
    ctx.fillStyle = 'rgba(12,16,30,.62)';
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y - 15);
    ctx.lineTo(x + 7, y + 4);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = '#ff7a3d';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x, y - 15);
    ctx.lineTo(x - 7, y + 4);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fillStyle = '#ffb38a';
    ctx.fill();
    ctx.font = `800 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.fillText('B', x, y + 12);
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  return {
    frame,
    toggle: () => setOpen(!open),
    setOpen,
    get open() {
      return open;
    },
  };
}
