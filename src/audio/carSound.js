/* Âm thanh ô tô điện khi đang lái: tiếng rít biến tần / mô-tơ "vo vo" cao dần theo tốc độ, mạnh hơn khi đạp ga;
 * tiếng lốp: nhựa / đá lát (xào nhẹ), sỏi / đất / cát (lạo xạo, hạt), cỏ (sột soạt trầm); gió theo tốc độ;
 * tiếng "cộp" đóng cửa khi lên / xuống, tiếng va khi đâm vào vật cản. */
const ss = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createCarSound(ctx, master, noise) {
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(master);
  const set = (p, v, tc = 0.12) => p.setTargetAtTime(v, ctx.currentTime, tc);

  // mô-tơ: hai sóng sin lệch nhau (phách nhẹ) + họa âm biến tần cao
  const mA = ctx.createOscillator(),
    mB = ctx.createOscillator(),
    mH = ctx.createOscillator(),
    mF = ctx.createBiquadFilter(),
    mG = ctx.createGain(),
    hG = ctx.createGain();
  mA.type = 'sine';
  mB.type = 'triangle';
  mH.type = 'sine';
  mF.type = 'lowpass';
  mF.frequency.value = 1800;
  mG.gain.value = 0;
  hG.gain.value = 0;
  mA.connect(mF);
  mB.connect(mF);
  mF.connect(mG).connect(out);
  mH.connect(hG).connect(out);
  for (const o of [mA, mB, mH]) o.start();

  // lốp trên mặt cứng: nhiễu dải trung
  const tF = ctx.createBiquadFilter(),
    tG = ctx.createGain();
  tF.type = 'bandpass';
  tF.frequency.value = 700;
  tF.Q.value = 0.7;
  tG.gain.value = 0;
  noise().connect(tF).connect(tG).connect(out);
  // sỏi / đất: nhiễu cao, điều biên ngẫu nhiên (hạt sỏi lạo xạo)
  const gF = ctx.createBiquadFilter(),
    gAm = ctx.createGain(),
    gG = ctx.createGain();
  gF.type = 'bandpass';
  gF.frequency.value = 2400;
  gF.Q.value = 0.9;
  gAm.gain.value = 0.5;
  gG.gain.value = 0;
  noise().connect(gF).connect(gAm).connect(gG).connect(out);
  // cỏ: sột soạt trầm
  const cF = ctx.createBiquadFilter(),
    cG = ctx.createGain();
  cF.type = 'lowpass';
  cF.frequency.value = 500;
  cG.gain.value = 0;
  noise().connect(cF).connect(cG).connect(out);
  // gió lùa thân xe
  const wF = ctx.createBiquadFilter(),
    wG = ctx.createGain();
  wF.type = 'bandpass';
  wF.frequency.value = 400;
  wF.Q.value = 0.5;
  wG.gain.value = 0;
  noise().connect(wF).connect(wG).connect(out);

  function thud(k = 1, f0 = 140) {
    const t0 = ctx.currentTime + 0.01,
      o = ctx.createOscillator(),
      g = ctx.createGain(),
      s = noise(),
      sf = ctx.createBiquadFilter(),
      sg = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.4, t0 + 0.18);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.5 * k, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25);
    sf.type = 'lowpass';
    sf.frequency.value = 900;
    sg.gain.setValueAtTime(0.35 * k, t0);
    sg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    o.connect(g).connect(master);
    s.connect(sf).connect(sg).connect(master);
    o.start(t0);
    o.stop(t0 + 0.3);
    s.stop(t0 + 0.2);
  }

  let lastDoor = null,
    lastBump = 0,
    grainT = 0;
  /** c: { on, speed (m/s), throttle 0..1, brake, surf, bump 0..1, door (đếm) } */
  function update(c) {
    if (lastDoor != null && c.door != lastDoor) thud(0.9, 120);
    lastDoor = c.door;
    if (c.bump > 0.25 && lastBump <= 0.25) thud(0.5 + c.bump, 90);
    lastBump = c.bump;
    set(out.gain, c.on ? 1 : 0, 0.25);
    if (!c.on) return;
    const v = c.speed,
      kmh = v * 3.6,
      mv = ss(v, 0.05, 1.2);
    // mô-tơ: tần số tăng theo tốc độ; ga mạnh -> to + sáng hơn
    const f = 95 + kmh * 9.5;
    set(mA.frequency, f, 0.08);
    set(mB.frequency, f * 1.503, 0.08);
    set(mH.frequency, 1400 + kmh * 34, 0.08);
    set(mG.gain, (0.025 + 0.05 * c.throttle) * mv + 0.006, 0.1);
    set(hG.gain, (0.004 + 0.012 * c.throttle) * mv * (1 - ss(kmh, 60, 100) * 0.5), 0.1);
    set(mF.frequency, 900 + 1400 * c.throttle + kmh * 12, 0.15);
    const hard = c.surf == 'stone' || c.surf == 'wood',
      grav = c.surf == 'dirt' || c.surf == 'sand',
      grass = c.surf == 'grass',
      sp = ss(kmh, 1, 70);
    set(tG.gain, (hard ? 0.12 : 0.05) * sp, 0.15);
    set(tF.frequency, 500 + kmh * 8, 0.2);
    set(gG.gain, grav ? 0.08 + 0.35 * sp : 0, 0.12);
    set(cG.gain, grass ? 0.05 + 0.3 * sp : 0, 0.15);
    set(wG.gain, 0.12 * ss(kmh, 30, 110), 0.3);
    set(wF.frequency, 300 + kmh * 5, 0.3);
    // hạt sỏi: điều biên ngẫu nhiên nhanh
    const now = ctx.currentTime;
    if (grav && now > grainT) {
      grainT = now + 0.02 + Math.random() * 0.05;
      set(gAm.gain, 0.2 + Math.random() * 0.8, 0.01);
      set(gF.frequency, 1800 + Math.random() * 1800, 0.02);
    }
  }
  return { update };
}
