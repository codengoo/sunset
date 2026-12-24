/* Âm ù máy biến áp (định vị 3D tại máy biến áp gần nhất: nhà máy điện, TBA Núi Mây, TBA các đảo):
 * từ giảo lõi thép ở lưới 50 Hz -> ù 100 Hz + hài 200 / 300 / 400 Hz, biên độ dao động chậm (tải thay đổi),
 * quạt làm mát dầu (nhiễu dải thấp). Dưới đường dây 220 kV: tiếng rè vầng quang (nhiễu cao, lép bép thưa).
 * Xa > 160 m tắt hẳn. */
export function createPowerSound(ctx, out, noise) {
  const pan = ctx.createPanner();
  pan.panningModel = 'HRTF';
  pan.distanceModel = 'inverse';
  pan.refDistance = 4;
  pan.rolloffFactor = 1.3;
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(pan).connect(out);
  const harm = [
    [100, 0.5],
    [200, 0.32],
    [300, 0.12],
    [400, 0.07],
  ];
  const oscs = harm.map(([f, a]) => {
    const o = ctx.createOscillator(),
      og = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f * (1 + (Math.random() - 0.5) * 0.002);
    og.gain.value = a * 0.18;
    o.connect(og).connect(g);
    o.start();
    return og;
  });
  // quạt làm mát: nhiễu lọc thấp
  const fanF = ctx.createBiquadFilter(),
    fanG = ctx.createGain();
  fanF.type = 'lowpass';
  fanF.frequency.value = 380;
  fanG.gain.value = 0.05;
  noise().connect(fanF).connect(fanG).connect(g);
  // vầng quang (không định vị: dây bao quanh người nghe)
  const czF = ctx.createBiquadFilter(),
    czG = ctx.createGain();
  czF.type = 'highpass';
  czF.frequency.value = 3800;
  czG.gain.value = 0;
  noise().connect(czF).connect(czG).connect(out);
  const set = (p, v, tc = 0.2) => p.setTargetAtTime(v, ctx.currentTime, tc);
  let t = 0,
    nextPop = 0;
  function pop(t0, k) {
    const n = noise(),
      f = ctx.createBiquadFilter(),
      e = ctx.createGain();
    f.type = 'bandpass';
    f.frequency.value = 2500 + Math.random() * 3000;
    f.Q.value = 1.5;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.06 * k, t0 + 0.002);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.03);
    n.connect(f).connect(e).connect(out);
    n.stop(t0 + 0.05);
  }
  /** s: trạng thái chung (cam…); v: { pos, d, k, buzz } hoặc null */
  function update(s, v) {
    if (!v) {
      set(g.gain, 0, 0.4);
      set(czG.gain, 0, 0.4);
      return;
    }
    t += 1 / 60;
    if (pan.positionX) {
      pan.positionX.value = v.pos.x;
      pan.positionY.value = v.pos.y;
      pan.positionZ.value = v.pos.z;
    } else pan.setPosition(v.pos.x, v.pos.y, v.pos.z);
    const fade = Math.max(0, 1 - v.d / 160);
    set(g.gain, v.k * fade * 1.4, 0.3);
    // tải dao động chậm: hài bậc cao nhấp nhô
    oscs[2].gain.setTargetAtTime(0.12 * 0.18 * (0.7 + 0.3 * Math.sin(t * 0.37)), ctx.currentTime, 0.5);
    oscs[3].gain.setTargetAtTime(0.07 * 0.18 * (0.6 + 0.4 * Math.sin(t * 0.23 + 1)), ctx.currentTime, 0.5);
    set(czG.gain, v.buzz * 0.025, 0.4);
    const now = ctx.currentTime;
    if (v.buzz > 0.2 && now > nextPop) {
      pop(now + 0.01, v.buzz);
      nextPop = now + 0.05 + Math.random() * (0.6 / v.buzz);
    }
  }
  return { update };
}
