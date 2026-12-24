/* Âm thanh tàu hỏa (tổng hợp WebAudio, định vị 3D):
 *  - tàu khách (DMU): máy diesel dưới sàn (hai răng cưa trầm + nhiễu lọc thấp, theo tốc độ), ầm bánh xe trên ray (nhiễu lọc
 *    thấp + rít dải cao theo tốc độ), tiếng "tạch-tạch" khi giá chuyển hướng qua mối ray (mỗi 25 m), rít phanh khi sắp dừng;
 *  - còi hai nốt khi rời ga và khi sắp vào ga; chuông ga ba nốt "ding-dong" tại sân ga khi tàu vào ga;
 *  - ngồi trên tàu: nghe trực tiếp (không định vị), trầm hơn (lọc qua thân toa);
 *  - tàu hàng: máy đầu máy diesel trầm hơn + ầm bánh xe chậm. */
export function createTrainSound(ctx, out, noise) {
  const mkPan = (ref = 8, roll = 1) => {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = roll;
    p.connect(out);
    return p;
  };
  const setPos = (p, x, y, z) => {
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
  };
  const set = (p, v, tc = 0.2) => p.setTargetAtTime(v, ctx.currentTime, tc);

  /* tàu khách */
  const pan = mkPan(10, 1.05),
    gOut = ctx.createGain(),
    gIn = ctx.createGain(),
    inLP = ctx.createBiquadFilter(),
    bus = ctx.createGain();
  gOut.gain.value = gIn.gain.value = 0;
  inLP.type = 'lowpass';
  inLP.frequency.value = 1400;
  bus.connect(gOut).connect(pan);
  bus.connect(inLP).connect(gIn).connect(out);
  // máy
  const e1 = ctx.createOscillator(),
    e2 = ctx.createOscillator(),
    eF = ctx.createBiquadFilter(),
    eG = ctx.createGain();
  e1.type = e2.type = 'sawtooth';
  e1.frequency.value = 42;
  e2.frequency.value = 63.5;
  eF.type = 'lowpass';
  eF.frequency.value = 240;
  eF.Q.value = 1.5;
  eG.gain.value = 0;
  e1.connect(eF);
  e2.connect(eF);
  eF.connect(eG).connect(bus);
  e1.start();
  e2.start();
  // ầm bánh xe + rít
  const rF = ctx.createBiquadFilter(),
    rG = ctx.createGain(),
    hF = ctx.createBiquadFilter(),
    hG = ctx.createGain();
  rF.type = 'lowpass';
  rF.frequency.value = 320;
  rG.gain.value = 0;
  hF.type = 'bandpass';
  hF.frequency.value = 2400;
  hF.Q.value = 0.8;
  hG.gain.value = 0;
  noise().connect(rF).connect(rG).connect(bus);
  noise().connect(hF).connect(hG).connect(bus);
  // rít phanh
  const bF = ctx.createBiquadFilter(),
    bG = ctx.createGain();
  bF.type = 'bandpass';
  bF.frequency.value = 3300;
  bF.Q.value = 9;
  bG.gain.value = 0;
  noise().connect(bF).connect(bG).connect(bus);

  function click(t0, k) {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      n = noise(),
      f = ctx.createBiquadFilter(),
      ng = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(110, t0);
    o.frequency.exponentialRampToValueAtTime(55, t0 + 0.09);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.5 * k, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    o.connect(g).connect(bus);
    o.start(t0);
    o.stop(t0 + 0.14);
    f.type = 'bandpass';
    f.frequency.value = 1600;
    f.Q.value = 1.2;
    ng.gain.setValueAtTime(0.0001, t0);
    ng.gain.linearRampToValueAtTime(0.35 * k, t0 + 0.003);
    ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
    n.connect(f).connect(ng).connect(bus);
    if (n.stop) n.stop(t0 + 0.08);
  }
  function hornBlast(t0, dest, k = 1) {
    const g = ctx.createGain(),
      f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1800;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.32 * k, t0 + 0.08);
    g.gain.setValueAtTime(0.32 * k, t0 + 0.55);
    g.gain.linearRampToValueAtTime(0.0, t0 + 0.62);
    g.gain.linearRampToValueAtTime(0.32 * k, t0 + 0.72);
    g.gain.setValueAtTime(0.32 * k, t0 + 1.55);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.9);
    f.connect(g).connect(dest);
    for (const fr of [311.1, 370, 466.2]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(fr * 0.985, t0);
      o.frequency.linearRampToValueAtTime(fr, t0 + 0.1);
      const og = ctx.createGain();
      og.gain.value = 0.33;
      o.connect(og).connect(f);
      o.start(t0);
      o.stop(t0 + 1.95);
    }
  }
  /* chuông ga */
  const bellPan = mkPan(6, 0.9);
  function chime(t0) {
    [659.3, 523.3, 392, 523.3].forEach((fr, i) => {
      const t = t0 + i * 0.42;
      for (const [m, a] of [
        [1, 0.32],
        [2.76, 0.08],
        [5.4, 0.03],
      ]) {
        const o = ctx.createOscillator(),
          g = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = fr * m;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(a, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.001, t + 1.6 / m);
        o.connect(g).connect(bellPan);
        o.start(t);
        o.stop(t + 1.7);
      }
    });
  }

  /* tàu hàng */
  const fPan = mkPan(9, 1.1),
    fBus = ctx.createGain();
  fBus.gain.value = 0;
  fBus.connect(fPan);
  const f1 = ctx.createOscillator(),
    f2 = ctx.createOscillator(),
    fF = ctx.createBiquadFilter(),
    fRF = ctx.createBiquadFilter(),
    fRG = ctx.createGain(),
    fLfo = ctx.createOscillator(),
    fLfoG = ctx.createGain(),
    fAm = ctx.createGain();
  f1.type = f2.type = 'sawtooth';
  f1.frequency.value = 31;
  f2.frequency.value = 46.5;
  fF.type = 'lowpass';
  fF.frequency.value = 200;
  fF.Q.value = 2;
  fAm.gain.value = 0.7;
  fLfo.frequency.value = 7;
  fLfoG.gain.value = 0.3;
  fLfo.connect(fLfoG).connect(fAm.gain);
  f1.connect(fF);
  f2.connect(fF);
  fF.connect(fAm).connect(fBus);
  fRF.type = 'lowpass';
  fRF.frequency.value = 260;
  fRG.gain.value = 0;
  noise().connect(fRF).connect(fRG).connect(fBus);
  f1.start();
  f2.start();
  fLfo.start();

  let lastHorn = null,
    lastBell = null,
    distAcc = 0,
    fDistAcc = 0;
  return {
    /** s: trạng thái chung, t: rail.audio(cam) */
    update(s, t) {
      const now = ctx.currentTime;
      if (!t) {
        set(gOut.gain, 0, 0.3);
        set(gIn.gain, 0, 0.3);
        set(fBus.gain, 0, 0.3);
        return;
      }
      const dt = Math.min(0.2, Math.max(0, now - (this._t || now)));
      this._t = now;
      setPos(pan, t.x, t.y, t.z);
      const near = t.on ? 1 : t.d < 700 ? 1 : 0,
        sp = Math.min(1, t.speed / 16.7);
      set(gOut.gain, near * (1 - t.on) * 1.0, 0.3);
      set(gIn.gain, t.on * 0.85, 0.3);
      set(e1.frequency, 40 + 36 * sp, 0.6);
      set(e2.frequency, 60 + 54 * sp, 0.6);
      set(eF.frequency, 200 + 360 * sp, 0.6);
      set(eG.gain, near * (0.06 + 0.1 * sp), 0.5);
      set(rG.gain, near * (0.02 + 0.55 * sp), 0.3);
      set(hG.gain, near * 0.1 * sp * sp, 0.3);
      set(bG.gain, near * t.braking * (t.speed < 6 && t.speed > 0.3 ? 0.06 * (1 - t.speed / 6) : 0), 0.15);
      // mối ray mỗi 25 m: 2 trục của giá sau toa trước + 2 trục giá trước toa sau
      distAcc += t.speed * dt;
      if (near && t.speed > 0.5 && distAcc > 25) {
        distAcc -= 25;
        const v = t.speed,
          k = 0.35 + 0.5 * sp;
        for (const dx of [0, 2.5, 6.4, 8.9]) click(now + 0.02 + dx / v, k);
      }
      if (lastHorn != null && t.horn != lastHorn) hornBlast(now + 0.03, bus, 1);
      lastHorn = t.horn;
      if (lastBell != null && t.bell != lastBell && t.bellPos) {
        setPos(bellPan, t.bellPos.x, t.bellPos.y, t.bellPos.z);
        chime(now + 0.05);
      }
      lastBell = t.bell;
      // tàu hàng
      setPos(fPan, t.fx, t.fy, t.fz);
      const fn = t.fd < 500 ? 1 : 0,
        fs = Math.min(1, t.fspeed / 7.5);
      set(fBus.gain, fn * 0.9, 0.4);
      set(f1.frequency, 30 + 18 * fs, 0.8);
      set(f2.frequency, 45 + 27 * fs, 0.8);
      set(fF.frequency, 170 + 220 * fs, 0.8);
      set(fRG.gain, 0.04 + 0.4 * fs, 0.3);
      fDistAcc += t.fspeed * dt;
      if (fn && t.fspeed > 0.5 && fDistAcc > 25) fDistAcc -= 25;
    },
  };
}
