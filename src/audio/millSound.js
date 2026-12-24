/* Âm máy trong nhà cối nước (định vị 3D tại máy phát): ù điện + rít phần ứng theo vòng quay, chổi than xì nhẹ,
 * lách cách răng gỗ ăn khớp (mỗi răng bánh lớn), tiếng phạch mối nối dây đai mỗi vòng đai.
 * Ở ngoài nhà: nhỏ và đục hơn (tường đá chắn); xa > 30m thì tắt. */
export function createMillSound(ctx, out, noise) {
  const pan = ctx.createPanner();
  pan.panningModel = 'HRTF';
  pan.distanceModel = 'inverse';
  pan.refDistance = 1.5;
  pan.rolloffFactor = 1.6;
  const wall = ctx.createBiquadFilter(),
    g = ctx.createGain();
  wall.type = 'lowpass';
  wall.frequency.value = 9000;
  g.gain.value = 0;
  g.connect(wall).connect(pan).connect(out);
  // ù: răng cưa 100Hz + sin 50Hz qua lọc thấp
  const hum = ctx.createOscillator(),
    hum2 = ctx.createOscillator(),
    humF = ctx.createBiquadFilter(),
    humG = ctx.createGain();
  hum.type = 'sawtooth';
  hum.frequency.value = 100;
  hum2.type = 'sine';
  hum2.frequency.value = 50;
  humF.type = 'lowpass';
  humF.frequency.value = 420;
  humG.gain.value = 0.05;
  hum.connect(humF);
  hum2.connect(humF);
  humF.connect(humG).connect(g);
  hum.start();
  hum2.start();
  // rít phần ứng: nhiễu dải hẹp, biên độ nhấp nhô theo vòng quay
  const whF = ctx.createBiquadFilter(),
    whG = ctx.createGain();
  whF.type = 'bandpass';
  whF.frequency.value = 520;
  whF.Q.value = 5;
  whG.gain.value = 0.15;
  noise().connect(whF).connect(whG).connect(g);
  // chổi than
  const hsF = ctx.createBiquadFilter(),
    hsG = ctx.createGain();
  hsF.type = 'highpass';
  hsF.frequency.value = 4500;
  hsG.gain.value = 0.02;
  noise().connect(hsF).connect(hsG).connect(g);

  function knock(t0, k) {
    const n = noise(),
      f = ctx.createBiquadFilter(),
      e = ctx.createGain(),
      o = ctx.createOscillator(),
      oe = ctx.createGain();
    f.type = 'bandpass';
    f.frequency.value = 900 + Math.random() * 500;
    f.Q.value = 3;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.22 * k, t0 + 0.004);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.07);
    n.connect(f).connect(e).connect(g);
    n.stop(t0 + 0.09);
    o.type = 'sine';
    o.frequency.setValueAtTime(170 + Math.random() * 30, t0);
    o.frequency.exponentialRampToValueAtTime(90, t0 + 0.06);
    oe.gain.setValueAtTime(0.12 * k, t0);
    oe.gain.exponentialRampToValueAtTime(0.001, t0 + 0.07);
    o.connect(oe).connect(g);
    o.start(t0);
    o.stop(t0 + 0.08);
  }
  function slap(t0) {
    const n = noise(),
      f = ctx.createBiquadFilter(),
      e = ctx.createGain();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.25, t0 + 0.006);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    n.connect(f).connect(e).connect(g);
    n.stop(t0 + 0.14);
  }
  const set = (p, v, tc = 0.15) => p.setTargetAtTime(v, ctx.currentTime, tc);
  let lastTooth = null,
    lastBelt = null;
  /** s: trạng thái chung (cam), m: { pos, inside, w (rad/s máy phát), gearA, genA, beltS } */
  function update(s, m) {
    if (!m) return;
    const d = Math.hypot(s.cam.x - m.pos.x, s.cam.y - m.pos.y, s.cam.z - m.pos.z);
    if (d > 30) {
      set(g.gain, 0, 0.3);
      lastTooth = lastBelt = null;
      return;
    }
    if (pan.positionX) {
      pan.positionX.value = m.pos.x;
      pan.positionY.value = m.pos.y;
      pan.positionZ.value = m.pos.z;
    } else pan.setPosition(m.pos.x, m.pos.y, m.pos.z);
    const k = Math.min(1, m.w / 9);
    set(g.gain, (m.inside ? 0.55 : 0.22) * k, 0.25);
    set(wall.frequency, m.inside ? 9000 : 700, 0.3);
    set(hum.frequency, 100 * (0.9 + 0.1 * k), 0.3);
    set(whG.gain, 0.08 + 0.1 * Math.abs(Math.sin(m.genA * 2)), 0.03);
    const now = ctx.currentTime,
      tooth = Math.floor((Math.abs(m.gearA) * 40) / (Math.PI * 2)),
      belt = Math.floor(Math.abs(m.beltS) / 5.4);
    if (lastTooth != null && tooth != lastTooth) knock(now + 0.01, 0.6 + Math.random() * 0.4);
    if (lastBelt != null && belt != lastBelt) slap(now + 0.01);
    lastTooth = tooth;
    lastBelt = belt;
  }
  return { update };
}
