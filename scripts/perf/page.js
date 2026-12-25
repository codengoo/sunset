/* Chạy trong trang (perf-bench.mjs chèn trước mọi script): ghi thời điểm từng khung + điều khiển các điểm đo qua window.__sx (?debug) */
(() => {
  const F = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let hook = null;
  const loop = (t) => {
    F.push(t);
    if (hook) hook(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const B = (window.__bench = {
    F,
    wait,
    set hook(f) {
      hook = f;
    },
    setTime(m) {
      const e = document.getElementById('time');
      e.value = m;
      e.dispatchEvent(new Event('input', { bubbles: true }));
    },
    /** cố định ngày + thời tiết: chế độ Tự động đổi thời tiết theo lịch nên kết quả đo sẽ phụ thuộc ngày chạy */
    fix(day = 172, weather = 'clear') {
      const e = document.getElementById('day');
      e.value = day;
      e.dispatchEvent(new Event('input', { bubbles: true }));
      __sx.weather.set(weather, { instant: true });
    },
    key(type, code) {
      document.body.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    },
    /** về trạng thái đầu: thả phím, xuống xe / tàu, góc nhìn quỹ đạo */
    reset() {
      hook = null;
      for (const c of ['KeyW', 'KeyA', 'KeyD', 'ShiftLeft']) document.body.dispatchEvent(new KeyboardEvent('keyup', { code: c, bubbles: true }));
      if (__sx.walk.active) __sx.walk.set(false);
    },
    async settle(ms = 5000) {
      for (let i = 0; i < 40 && __sx.orbit.flying; i++) await wait(250);
      await wait(ms);
      // chờ hết khựng do điểm trước để lại (đổi giờ / thời tiết làm mới bầu trời), tối đa 25 s
      for (let i = 0; i < 100 && F.some((t, k) => k && t > performance.now() - 4000 && t - F[k - 1] > 250); i++) await wait(250);
    },
    press(code) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    },
    hold(code, on) {
      document.body.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, bubbles: true }));
    },
    /** lên xe tại đường `pts` ([x, z, y]) ở điểm i0 rồi tự lái bám tim đường, ~vmax m/s */
    async drive(pts, i0, vmax = 11) {
      const car = __sx.car,
        a = pts[i0],
        b = pts[i0 + 1],
        yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      if (!__sx.walk.active) __sx.walk.set(true);
      car.teleport(a[0], a[1], yaw);
      await wait(300);
      const s = car.state();
      __sx.tp(s.x - Math.sin(yaw) * 1.7, s.z - Math.cos(yaw) * 1.7, s.y + 0.5, s.x, s.y + 1, s.z);
      for (let i = 0; i < 20 && !car.driving; i++) {
        B.press('KeyE');
        await wait(150);
      }
      if (!car.driving) throw new Error('không lên được xe ' + JSON.stringify({ s: car.state(), cam: __sx.camPos() }));
      car.setCam(0);
      let i = i0 + 1;
      hook = () => {
        const st = car.state(),
          K = car.keys;
        while (i < pts.length - 1 && Math.hypot(pts[i][0] - st.x, pts[i][1] - st.z) < 7 + Math.abs(st.v) * 0.5) i++;
        let e = Math.atan2(-(pts[i][1] - st.z), pts[i][0] - st.x) - st.yaw;
        e = Math.atan2(Math.sin(e), Math.cos(e));
        const on = (k, v) => (v ? K.add(k) : K.delete(k));
        on('KeyA', e > 0.04);
        on('KeyD', e < -0.04);
        on('KeyW', st.v < vmax * (Math.abs(e) > 0.35 ? 0.5 : 1));
        on('KeyS', st.v > vmax + 1.5);
      };
    },
    /** lên tàu khách (đứng ở mép cửa đang mở) rồi dịch đồng hồ tới lúc tàu chạy giữa hai ga */
    async train() {
      const T = __sx.rail.trains;
      if (!__sx.walk.active) __sx.walk.set(true);
      const S = () => T.state().pax;
      for (let i = 0; i < 600 && !(S().st && S().doors > 0.9 && S().left > 15); i++) {
        T.warp(3);
        await wait(30);
      }
      for (let k = 0; k < 6 && !__sx.rail.riding; k++) {
        const c = T.cars[1],
          sd = k % 2 ? -1 : 1,
          P = (z, y) => __sx.camera.position.clone().set(c.C.doors[0], y, z).applyMatrix4(c.inv.clone().invert());
        const p = P(sd * 2.2, 1.1), // sân ga (sàn toa cao hơn 0.15 m), ngay trước cửa
          q = P(0, 2.6);
        __sx.tp(p.x, p.z, p.y + 0.4, q.x, q.y, q.z);
        await wait(400);
        if (!__sx.rail.riding) B.press('KeyE');
        await wait(300);
      }
      if (!__sx.rail.riding) throw new Error('không lên được tàu ' + JSON.stringify({ s: S(), cam: __sx.camPos() }));
      T.warp(S().left + 30);
      await wait(1500);
      return { v: S().v, next: S().next };
    },
    /** đi bộ (giữ W) lần lượt qua các điểm [x, z] */
    async walk(pts) {
      if (!__sx.walk.active) __sx.walk.set(true);
      const C = __sx.camera;
      __sx.tp(pts[0][0], pts[0][1], 1e3, pts[1][0], 0, pts[1][1]);
      await wait(200);
      let i = 1,
        dir = 1;
      B.hold('KeyW', true);
      hook = () => {
        const p = pts[i];
        if (Math.hypot(p[0] - C.position.x, p[1] - C.position.z) < 1.5) {
          if (i + dir < 0 || i + dir >= pts.length) dir = -dir;
          i += dir;
        }
        C.lookAt(pts[i][0], C.position.y - 0.4, pts[i][1]);
      };
    },
    /** thống kê khung hình từ thời điểm t0 */
    stats(t0) {
      const T = F.filter((t) => t >= t0),
        d = T.slice(1).map((t, i) => t - T[i]),
        s = [...d].sort((a, b) => a - b),
        n = s.length;
      if (n < 2) throw new Error('không đủ khung hình: ' + n);
      const avg = s.reduce((a, b) => a + b, 0) / n,
        low = s.slice(Math.min(n - 1, Math.floor(n * 0.99))),
        long = [];
      d.forEach((x, i) => x > 50 && long.push([Math.round(T[i] - t0), Math.round(x)]));
      const r1 = (x) => +x.toFixed(1);
      return { frames: n, sec: r1((T[n] - T[0]) / 1000), fps: r1(1000 / avg), low1: r1(1000 / (low.reduce((a, b) => a + b, 0) / low.length)), p50: r1(s[n >> 1]), max: r1(s[n - 1]), over50: long.length, long: long.sort((a, b) => b[1] - a[1]).slice(0, 8) };
    },
  });
})();
