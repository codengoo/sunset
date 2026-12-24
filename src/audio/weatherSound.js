/* Âm thanh thời tiết (tổng hợp WebAudio, không có file):
 *  - mưa ngoài trời: nhiễu dải cao + tiếng hạt lách tách
 *  - mưa trên mái (đứng dưới mái): dải trung trầm + tiếng gõ dày; trong hầm/nhà sâu: chỉ còn tiếng ù nhỏ
 *  - gió mạnh: dải trầm giật
 *  - sấm: tiếng nổ giòn (gần) + ầm ì cuộn nhiều đợt, tới trễ theo khoảng cách (âm thanh 343 m/s) */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createWeatherSound(ctx, out, buf) {
  const src = () => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.start(0, Math.random() * 5);
    return s;
  };
  const filt = (type, f, q = 0.7) => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  };
  const gain = (v = 0) => {
    const g = ctx.createGain();
    g.gain.value = v;
    return g;
  };
  // mưa ngoài trời
  const rainHP = filt('highpass', 900),
    rainLP = filt('lowpass', 9000),
    rainG = gain();
  src().connect(rainHP).connect(rainLP).connect(rainG).connect(out);
  // mưa trên mái: trầm + cộng hưởng tấm mái
  const roofBP = filt('bandpass', 700, 0.6),
    roofPk = filt('peaking', 1800, 1.2),
    roofG = gain();
  roofPk.gain.value = 5;
  src().connect(roofBP).connect(roofPk).connect(roofG).connect(out);
  // trong hầm / nhà sâu: ù xa
  const deepLP = filt('lowpass', 380),
    deepG = gain();
  src().connect(deepLP).connect(deepG).connect(out);
  // gió mạnh
  const gustBP = filt('bandpass', 260, 0.5),
    gustG = gain();
  src().connect(gustBP).connect(gustG).connect(out);
  // hạt mưa lách tách / gõ mái
  const tapG = gain(1);
  tapG.connect(out);
  function tap(t0, roof) {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      f = roof ? 500 + Math.random() * 1400 : 2200 + Math.random() * 4500;
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t0);
    o.frequency.exponentialRampToValueAtTime(f * 0.55, t0 + 0.03);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime((roof ? 0.05 : 0.02) * (0.3 + Math.random()), t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0005, t0 + (roof ? 0.06 : 0.035));
    o.connect(g).connect(tapG);
    o.start(t0);
    o.stop(t0 + 0.08);
  }
  /** sấm: dist (m), k (0..1) */
  function thunder(dist, k) {
    const t0 = ctx.currentTime + 0.02,
      near = clamp(1 - dist / 1800, 0, 1),
      vol = k * clamp(1.6 / (1 + dist / 900), 0.12, 1.3),
      dur = 4 + Math.random() * 4 + dist / 1500;
    // ầm ì: nhiễu lọc thấp, nhiều đợt cuộn
    const s = ctx.createBufferSource();
    s.buffer = buf;
    const lp = filt('lowpass', 140 + 260 * near, 0.9),
      lp2 = filt('lowpass', 600 + 1400 * near),
      g = gain();
    s.connect(lp).connect(lp2).connect(g).connect(out);
    const atk = 0.05 + (1 - near) * 0.5;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol * 1.4, t0 + atk);
    let t = t0 + atk;
    const rolls = 3 + Math.floor(Math.random() * 4);
    for (let i = 0; i < rolls; i++) {
      t += 0.35 + Math.random() * (dur / rolls);
      g.gain.linearRampToValueAtTime(vol * (0.35 + Math.random() * 0.9) * (1 - i / (rolls + 1)), t);
    }
    g.gain.setTargetAtTime(0, t, 0.9);
    s.start(t0, Math.random() * 4);
    s.stop(t + 5);
    // tiếng nổ giòn khi gần
    if (near > 0.05) {
      const c = ctx.createBufferSource();
      c.buffer = buf;
      const hp = filt('highpass', 1200),
        cg = gain();
      c.connect(hp).connect(cg).connect(out);
      cg.gain.setValueAtTime(0, t0);
      cg.gain.linearRampToValueAtTime(vol * near * 1.6, t0 + 0.008);
      cg.gain.setTargetAtTime(0, t0 + 0.02, 0.09);
      c.start(t0, Math.random() * 4);
      c.stop(t0 + 1);
    }
  }
  let tapT = ctx.currentTime;
  const set = (p, v, tc = 0.3) => p.setTargetAtTime(v, ctx.currentTime, tc);
  /** w = { rain, wind, roof, deep, storm, thunder:[{dist,k}] } */
  function update(w) {
    if (!w) return;
    const out_ = 1 - w.roof,
      inside = w.deep;
    set(rainG.gain, w.rain * 0.55 * out_ * (1 - inside), 0.5);
    set(rainLP.frequency, 6000 + 4000 * w.rain, 0.5);
    set(roofG.gain, w.rain * 0.9 * w.roof, 0.4);
    set(deepG.gain, w.rain * 0.35 * inside, 0.6);
    set(gustG.gain, w.wind * 0.35 * (1 - 0.7 * inside), 0.35);
    set(gustBP.frequency, 180 + 220 * w.wind, 0.4);
    const now = ctx.currentTime;
    if (w.rain > 0.03 && !inside) {
      const rate = (w.roof ? 70 : 28) * w.rain;
      if (tapT < now) tapT = now;
      while (tapT < now + 0.1) {
        tapT += -Math.log(1 - Math.random()) / rate;
        tap(tapT, w.roof > 0.5);
      }
    }
    for (const e of w.thunder || []) thunder(e.dist, e.k * (inside ? 0.6 : 1));
  }
  return { update };
}
