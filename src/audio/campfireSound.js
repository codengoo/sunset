/* Tiếng lửa trại (định vị 3D tại đống lửa, khu cắm trại ven hồ Núi Mây):
 * - phù phù: nhiễu hồng lọc thấp, độ to dao động theo nhịp bập bùng
 * - tí tách: tiếng nổ ngắn (nhiễu qua lọc dải, đường bao rất nhanh) rải ngẫu nhiên, thỉnh thoảng một chuỗi lốp bốp
 * - xèo: nhựa cây sôi, rít cao nhỏ
 * Xa > 45 m thì tắt (đỡ CPU). */
export function createCampfireSound(ctx, out, noise) {
  const pan = ctx.createPanner();
  pan.panningModel = 'HRTF';
  pan.distanceModel = 'inverse';
  pan.refDistance = 2;
  pan.rolloffFactor = 1.4;
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(pan).connect(out);
  // phù phù
  // noise(): nguồn nhiễu hồng lặp đã chạy (sound.js)
  const roar = noise();
  roar.playbackRate.value = 0.7;
  const roarF = ctx.createBiquadFilter(),
    roarG = ctx.createGain();
  roarF.type = 'lowpass';
  roarF.frequency.value = 380;
  roarG.gain.value = 0.32;
  roar.connect(roarF).connect(roarG).connect(g);
  // xèo nhựa cây
  const hiss = noise();
  const hissF = ctx.createBiquadFilter(),
    hissG = ctx.createGain();
  hissF.type = 'bandpass';
  hissF.frequency.value = 5200;
  hissF.Q.value = 3;
  hissG.gain.value = 0;
  hiss.connect(hissF).connect(hissG).connect(g);
  const set = (p, v, tc) => p.setTargetAtTime(v, ctx.currentTime, tc);

  /** một tiếng tách: nhiễu qua lọc dải tần ngẫu nhiên, bao 2–25 ms */
  function pop(t0, k = 1) {
    const s = noise();
    const f = ctx.createBiquadFilter(),
      e = ctx.createGain();
    f.type = 'bandpass';
    f.frequency.value = 900 + Math.random() * 4200;
    f.Q.value = 0.8 + Math.random() * 2;
    const len = 0.004 + Math.random() * 0.03 * k;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime((0.5 + Math.random() * 0.9) * k, t0 + 0.0015);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + len);
    s.connect(f).connect(e).connect(g);
    s.stop(t0 + len + 0.02);
  }
  let next = 0,
    hissT = 0,
    on = false;
  return {
    /** s: trạng thái âm thanh chung (s.cam), fire: {x, y, z} đống lửa */
    update(s, fire) {
      if (!fire) return;
      const d = Math.hypot(s.cam.x - fire.x, s.cam.y - fire.y, s.cam.z - fire.z);
      const want = d < 45;
      if (want != on) {
        on = want;
        set(g.gain, on ? 1 : 0, 0.4);
      }
      if (!on) return;
      if (pan.positionX) {
        pan.positionX.value = fire.x;
        pan.positionY.value = fire.y;
        pan.positionZ.value = fire.z;
      } else pan.setPosition(fire.x, fire.y, fire.z);
      const now = ctx.currentTime,
        t = s.t || now;
      set(roarG.gain, 0.22 + 0.1 * Math.sin(t * 7.3) + 0.06 * Math.sin(t * 13.1), 0.05);
      if (now > next) {
        // tí tách thưa, đôi khi một chuỗi lốp bốp
        const burst = Math.random() < 0.12 ? 3 + Math.floor(Math.random() * 6) : 1;
        let tt = now + 0.01;
        for (let i = 0; i < burst; i++) {
          pop(tt, burst > 1 ? 0.7 : 1);
          tt += 0.015 + Math.random() * 0.07;
        }
        next = tt + 0.04 + Math.random() * Math.random() * 0.6;
      }
      if (now > hissT) {
        hissT = now + 1.5 + Math.random() * 4;
        const v = Math.random() < 0.4 ? 0.03 + Math.random() * 0.04 : 0;
        set(hissG.gain, v, 0.4);
        set(hissF.frequency, 4200 + Math.random() * 2500, 0.5);
      }
    },
  };
}
