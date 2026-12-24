/* Âm thanh zipline khi đang trượt: gió vù quanh tai (to + sáng dần theo tốc độ, giật theo cơn), ròng rọc lăn trên cáp
 * (tiếng rít kim loại cao dần theo tốc độ + rung "rừ rừ"), tiếng ma sát khi hãm, tiếng "cộp" móc vào / va đệm hãm. */
const ss = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createZipSound(ctx, master, noise) {
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(master);
  const set = (p, v, tc = 0.1) => p.setTargetAtTime(v, ctx.currentTime, tc);

  // gió: hai dải nhiễu (ù trầm + rít cao)
  const wF = ctx.createBiquadFilter(),
    wG = ctx.createGain(),
    hF = ctx.createBiquadFilter(),
    hG = ctx.createGain();
  wF.type = 'bandpass';
  wF.frequency.value = 300;
  wF.Q.value = 0.5;
  hF.type = 'bandpass';
  hF.frequency.value = 2200;
  hF.Q.value = 0.8;
  wG.gain.value = hG.gain.value = 0;
  noise().connect(wF).connect(wG).connect(out);
  noise().connect(hF).connect(hG).connect(out);
  // ròng rọc: sóng răng cưa qua lọc dải (rít kim loại) + điều biên nhanh (bánh lăn qua sợi cáp xoắn)
  const r = ctx.createOscillator(),
    r2 = ctx.createOscillator(),
    rF = ctx.createBiquadFilter(),
    rAm = ctx.createGain(),
    rG = ctx.createGain(),
    lfo = ctx.createOscillator(),
    lfoG = ctx.createGain();
  r.type = 'sawtooth';
  r2.type = 'triangle';
  rF.type = 'bandpass';
  rF.frequency.value = 1200;
  rF.Q.value = 3;
  rAm.gain.value = 0.6;
  rG.gain.value = 0;
  lfo.frequency.value = 20;
  lfoG.gain.value = 0.4;
  lfo.connect(lfoG).connect(rAm.gain);
  r.connect(rF);
  r2.connect(rF);
  rF.connect(rAm).connect(rG).connect(out);
  for (const o of [r, r2, lfo]) o.start();
  // ma sát hãm
  const bF = ctx.createBiquadFilter(),
    bG = ctx.createGain();
  bF.type = 'bandpass';
  bF.frequency.value = 1600;
  bF.Q.value = 1.5;
  bG.gain.value = 0;
  noise().connect(bF).connect(bG).connect(out);

  function clunk(k = 1, f0 = 160) {
    const t0 = ctx.currentTime + 0.01,
      o = ctx.createOscillator(),
      g = ctx.createGain(),
      m = ctx.createOscillator(),
      mg = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t0 + 0.2);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.45 * k, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
    // tiếng kim loại "keng" ngắn của móc / bánh xe
    m.type = 'sine';
    m.frequency.value = 2300 + Math.random() * 400;
    mg.gain.setValueAtTime(0.08 * k, t0);
    mg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
    o.connect(g).connect(master);
    m.connect(mg).connect(master);
    o.start(t0);
    m.start(t0);
    o.stop(t0 + 0.35);
    m.stop(t0 + 0.4);
  }

  let lastEv = 0;
  /** z: { on, speed (m/s), brake 0..1, gust 0..1, ev (đếm sự kiện cộp) } */
  function update(z) {
    if (z.ev != lastEv) {
      clunk(z.evK || 1);
      lastEv = z.ev;
    }
    set(out.gain, z.on ? 1 : 0, 0.3);
    if (!z.on) return;
    const v = z.speed,
      k = ss(v, 0.5, 25),
      g = z.gust || 0;
    set(wG.gain, (0.03 + 0.5 * k * k) * (0.8 + 0.4 * g), 0.15);
    set(wF.frequency, 220 + 520 * k + 120 * g, 0.2);
    set(hG.gain, 0.16 * k * k * (0.7 + 0.6 * g), 0.15);
    set(hF.frequency, 1500 + 1900 * k, 0.2);
    set(r.frequency, 70 + v * 11, 0.08);
    set(r2.frequency, 140 + v * 23, 0.08);
    set(rF.frequency, 700 + v * 70, 0.1);
    set(rG.gain, 0.07 * ss(v, 0.2, 6) * (0.6 + 0.4 * k), 0.1);
    set(lfo.frequency, 6 + v * 2.2, 0.1);
    set(bG.gain, 0.22 * (z.brake || 0) * ss(v, 0.2, 4), 0.06);
  }
  return { update };
}
