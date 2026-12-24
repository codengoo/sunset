/* Âm thanh thuyền du lịch (định vị 3D tại thuyền gần nhất):
 *  - máy diesel: hai răng cưa trầm lệch nhau + nhiễu lọc thấp, cao độ / độ to theo vòng tua (ga);
 *  - nước rẽ ở mũi + sủi sau lái theo tốc độ; nước vỗ mạn lóc bóc khi đứng trên tàu / đứng gần tàu neo;
 *  - còi tàu (phím H): hai nốt trầm lệch quãng, lên tiếng chậm, ngân ~1.6s; tiếng "thịch" khi va. */
export function createBoatSound(ctx, out, noise) {
  const pan = ctx.createPanner();
  pan.panningModel = 'HRTF';
  pan.distanceModel = 'inverse';
  pan.refDistance = 6;
  pan.rolloffFactor = 1.1;
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(pan).connect(out);
  // trên tàu: nghe trực tiếp (không định vị) cho tiếng máy dưới sàn
  const gIn = ctx.createGain();
  gIn.gain.value = 0;
  gIn.connect(out);
  const bus = ctx.createGain();
  bus.connect(g);
  bus.connect(gIn);

  /* máy */
  const e1 = ctx.createOscillator(),
    e2 = ctx.createOscillator(),
    eF = ctx.createBiquadFilter(),
    eG = ctx.createGain(),
    eAm = ctx.createGain(),
    eLfo = ctx.createOscillator(),
    eLfoG = ctx.createGain();
  e1.type = e2.type = 'sawtooth';
  e1.frequency.value = 38;
  e2.frequency.value = 57.5;
  eF.type = 'lowpass';
  eF.frequency.value = 260;
  eF.Q.value = 2;
  eG.gain.value = 0;
  eAm.gain.value = 0.7;
  eLfo.frequency.value = 9;
  eLfoG.gain.value = 0.3;
  eLfo.connect(eLfoG).connect(eAm.gain);
  e1.connect(eF);
  e2.connect(eF);
  eF.connect(eAm).connect(eG).connect(bus);
  const eN = ctx.createBiquadFilter(),
    eNG = ctx.createGain();
  eN.type = 'lowpass';
  eN.frequency.value = 180;
  eNG.gain.value = 0;
  noise().connect(eN).connect(eNG).connect(bus);
  e1.start();
  e2.start();
  eLfo.start();

  /* nước rẽ + sủi */
  const wF = ctx.createBiquadFilter(),
    wG = ctx.createGain();
  wF.type = 'bandpass';
  wF.frequency.value = 900;
  wF.Q.value = 0.5;
  wG.gain.value = 0;
  noise().connect(wF).connect(wG).connect(bus);
  /* vỗ mạn: nhiễu dải trung, mở theo nhịp ngẫu nhiên */
  const sF = ctx.createBiquadFilter(),
    sG = ctx.createGain();
  sF.type = 'bandpass';
  sF.frequency.value = 520;
  sF.Q.value = 1.4;
  sG.gain.value = 0;
  noise().connect(sF).connect(sG).connect(bus);

  /* còi */
  function hornBlast(t0) {
    const hg = ctx.createGain(),
      hf = ctx.createBiquadFilter();
    hf.type = 'lowpass';
    hf.frequency.value = 900;
    hg.gain.setValueAtTime(0, t0);
    hg.gain.linearRampToValueAtTime(0.55, t0 + 0.12);
    hg.gain.setValueAtTime(0.55, t0 + 1.45);
    hg.gain.exponentialRampToValueAtTime(0.001, t0 + 2.0);
    hf.connect(hg).connect(bus);
    for (const f of [146.8, 185, 110]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f * 0.97, t0);
      o.frequency.linearRampToValueAtTime(f, t0 + 0.15);
      o.connect(hf);
      o.start(t0);
      o.stop(t0 + 2.05);
    }
  }
  function thud(t0) {
    const o = ctx.createOscillator(),
      og = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, t0);
    o.frequency.exponentialRampToValueAtTime(32, t0 + 0.35);
    og.gain.setValueAtTime(0.8, t0);
    og.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
    o.connect(og).connect(bus);
    o.start(t0);
    o.stop(t0 + 0.55);
  }

  let lastHorn = null,
    lastBump = null,
    slapT = 0;
  const set = (p, v, tc = 0.15) => p.setTargetAtTime(v, ctx.currentTime, tc);
  return {
    /** s: trạng thái chung (cam), b: boats.audio(cam) */
    update(s, b) {
      const now = ctx.currentTime;
      if (!b) {
        set(g.gain, 0, 0.3);
        set(gIn.gain, 0, 0.3);
        return;
      }
      if (pan.positionX) {
        pan.positionX.value = b.x;
        pan.positionY.value = b.y;
        pan.positionZ.value = b.z;
      } else pan.setPosition(b.x, b.y, b.z);
      const near = b.d < 420 ? 1 : 0;
      set(g.gain, near * (1 - b.on) * 1.0, 0.3);
      set(gIn.gain, b.on * 0.75, 0.3);
      const rpm = b.rpm,
        sp = Math.min(1, b.speed / 9);
      set(e1.frequency, 34 + 46 * rpm, 0.4);
      set(e2.frequency, 52 + 70 * rpm, 0.4);
      set(eLfo.frequency, 6 + 12 * rpm, 0.4);
      set(eF.frequency, 180 + 380 * rpm, 0.4);
      set(eG.gain, rpm > 0 ? 0.08 + 0.16 * rpm : 0, 0.5);
      set(eNG.gain, rpm > 0 ? 0.1 + 0.3 * rpm : 0, 0.5);
      set(wG.gain, 0.04 + 0.45 * sp, 0.3);
      set(wF.frequency, 600 + 900 * sp, 0.4);
      // vỗ mạn (rõ khi tàu đứng yên / chạy chậm)
      if (now > slapT) {
        slapT = now + 0.35 + Math.random() * 0.9;
        const k = (1 - sp * 0.7) * (0.12 + Math.random() * 0.3);
        sG.gain.setTargetAtTime(k, now, 0.03);
        sG.gain.setTargetAtTime(0, now + 0.12, 0.12);
        sF.frequency.setTargetAtTime(380 + Math.random() * 500, now, 0.05);
      }
      if (lastHorn != null && b.horn != lastHorn) hornBlast(now + 0.02);
      if (lastBump != null && b.bump != lastBump) thud(now + 0.01);
      lastHorn = b.horn;
      lastBump = b.bump;
    },
  };
}
