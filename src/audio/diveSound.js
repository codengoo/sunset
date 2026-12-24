/* Âm thanh khi bơi / lặn (tổng hợp WebAudio):
 *  - dưới nước: mọi âm nền bị nghẹt (lọc thấp ở bus chính), tiếng nước ù ù (nhiễu nâu lọc thấp + rền chậm),
 *    tiếng thở bình khí: hít (rít van điều áp) rồi thở ra (bọt khí lục bục) theo cùng nhịp với bọt khí trong cảnh
 *  - trên mặt nước: tiếng nước vỗ quanh người khi bơi, tiếng "ùm" khi lặn xuống / trồi lên */
export function createDiveSound(ctx, master, out, noise) {
  // bus chính -> lọc nghẹt -> đầu ra (thay cho nối thẳng)
  const muffle = ctx.createBiquadFilter();
  muffle.type = 'lowpass';
  muffle.frequency.value = 20000;
  muffle.Q.value = 0.5;
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(out);
  // ù ù dưới nước
  const rum = ctx.createBiquadFilter(),
    rumG = ctx.createGain(),
    rum2 = ctx.createBiquadFilter(),
    lfo = ctx.createOscillator(),
    lfoG = ctx.createGain();
  rum.type = 'lowpass';
  rum.frequency.value = 180;
  rum.Q.value = 0.9;
  rum2.type = 'lowpass';
  rum2.frequency.value = 420;
  rumG.gain.value = 0;
  lfo.frequency.value = 0.13;
  lfoG.gain.value = 0.25;
  lfo.connect(lfoG).connect(rumG.gain);
  lfo.start();
  noise().connect(rum).connect(rum2).connect(rumG).connect(g);
  // nước vỗ khi bơi trên mặt
  const lap = ctx.createBiquadFilter(),
    lapG = ctx.createGain();
  lap.type = 'bandpass';
  lap.frequency.value = 900;
  lap.Q.value = 0.8;
  lapG.gain.value = 0;
  noise().connect(lap).connect(lapG).connect(g);

  /** hít vào qua van: nhiễu dải cao + rít nhẹ, đường bao 1.4 s */
  function inhale(t0, dur) {
    const s = noise(),
      f = ctx.createBiquadFilter(),
      f2 = ctx.createBiquadFilter(),
      e = ctx.createGain();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1800, t0);
    f.frequency.linearRampToValueAtTime(2600, t0 + dur);
    f.Q.value = 1.4;
    f2.type = 'highpass';
    f2.frequency.value = 700;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.32, t0 + 0.25);
    e.gain.setValueAtTime(0.3, t0 + dur - 0.35);
    e.gain.linearRampToValueAtTime(0, t0 + dur);
    s.connect(f).connect(f2).connect(e).connect(g);
    s.stop(t0 + dur + 0.1);
    // tiếng rít kim loại của van
    const o = ctx.createOscillator(),
      og = ctx.createGain();
    o.frequency.setValueAtTime(3100, t0);
    o.frequency.linearRampToValueAtTime(3350, t0 + dur);
    og.gain.setValueAtTime(0, t0);
    og.gain.linearRampToValueAtTime(0.008, t0 + 0.3);
    og.gain.linearRampToValueAtTime(0, t0 + dur);
    o.connect(og).connect(g);
    o.start(t0);
    o.stop(t0 + dur);
  }
  /** thở ra: rền thấp + chuỗi bọt "lục bục" (sin quét lên ngắn) */
  function exhale(t0, dur) {
    const s = noise(),
      f = ctx.createBiquadFilter(),
      e = ctx.createGain();
    f.type = 'lowpass';
    f.frequency.value = 520;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.5, t0 + 0.2);
    e.gain.linearRampToValueAtTime(0.35, t0 + dur * 0.7);
    e.gain.linearRampToValueAtTime(0, t0 + dur);
    s.connect(f).connect(e).connect(g);
    s.stop(t0 + dur + 0.1);
    const n = Math.round(dur * 26);
    for (let i = 0; i < n; i++) {
      const t = t0 + 0.08 + (i / n) * dur * 0.95 + Math.random() * 0.03,
        o = ctx.createOscillator(),
        og = ctx.createGain(),
        f0 = 160 + Math.random() * 380;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * (2 + Math.random()), t + 0.045);
      og.gain.setValueAtTime(0, t);
      og.gain.linearRampToValueAtTime(0.06 + Math.random() * 0.07, t + 0.006);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + 0.06);
    }
  }
  /** ùm: lặn xuống / trồi lên mặt nước */
  function plunge(t0, k = 1) {
    const s = noise(),
      f = ctx.createBiquadFilter(),
      e = ctx.createGain();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2400, t0);
    f.frequency.exponentialRampToValueAtTime(220, t0 + 0.5);
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.7 * k, t0 + 0.03);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.9);
    s.connect(f).connect(e).connect(g);
    s.stop(t0 + 1);
  }

  let lastPh = 0,
    lastSplash = -1,
    wasUnder = false;
  const set = (p, v, tc = 0.15) => p.setTargetAtTime(v, ctx.currentTime, tc);
  return {
    muffle,
    /** d: dive.audio() — { on, under, depth, breath (0..1), splash, speed, surface } */
    update(d) {
      const now = ctx.currentTime;
      if (!d || !d.on) {
        set(g.gain, 0, 0.2);
        set(muffle.frequency, 20000, 0.2);
        lastSplash = d ? d.splash : -1;
        wasUnder = false;
        return;
      }
      set(g.gain, 1, 0.2);
      const u = d.under ? 1 : 0;
      // nghẹt: sâu hơn thì đục hơn
      set(muffle.frequency, u ? Math.max(260, 700 - d.depth * 18) : 20000, 0.12);
      set(rumG.gain, u * (0.55 + Math.min(0.4, d.depth * 0.02)), 0.3);
      set(rum.frequency, 150 + 60 * Math.min(1, d.speed / 2), 0.4);
      set(lapG.gain, d.surface ? 0.05 + 0.12 * Math.min(1, d.speed / 1.5) : 0, 0.2);
      if (lastSplash >= 0 && d.splash != lastSplash) plunge(now + 0.01, d.under != wasUnder ? 1 : 0.6);
      lastSplash = d.splash;
      wasUnder = d.under;
      // nhịp thở khớp dive.js: hít 0–0.31, thở ra 0.42–0.8 của chu kỳ
      if (u) {
        const T = 5.2 - 1.6 * Math.min(1, d.speed / 2.4);
        if (d.breath < lastPh) inhale(now + 0.01, T * 0.29);
        if (lastPh < 0.42 && d.breath >= 0.42) exhale(now + 0.01, T * 0.38);
      }
      lastPh = d.breath;
    },
  };
}
