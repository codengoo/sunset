/* Âm thanh quán Cà phê Hoàng Hôn (định vị 3D tại quán): nhạc guitar acoustic nhỏ (rải hợp âm Fmaj7 – Em7 – Dm7 – Cmaj7,
 * ~74 nhịp/phút, tổng hợp WebAudio: mỗi nốt vài hoạ âm tắt dần + tiếng gảy dây) + tiếng ly tách, thìa chạm cốc lác đác.
 * Đứng trong quán / trên hiên: rõ; ngoài quán nhỏ và đục dần; xa > 40 m thì tắt hẳn (không xếp lịch nốt). */
const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
// hợp âm: bass + 4 nốt rải (số MIDI)
const CHORDS = [
  [41, 57, 60, 64, 69], // Fmaj7
  [40, 55, 59, 62, 67], // Em7
  [38, 57, 60, 65, 69], // Dm7
  [36, 55, 59, 64, 67], // Cmaj7
];
// mẫu rải 8 phách móc mỗi ô nhịp: 0 = bass, 1..4 = nốt trên
const PATTERN = [0, 2, 3, 2, 4, 2, 3, 1];

export function createCafeSound(ctx, out, noise) {
  const pan = ctx.createPanner();
  pan.panningModel = 'HRTF';
  pan.distanceModel = 'inverse';
  pan.refDistance = 4;
  pan.rolloffFactor = 1.1;
  const room = ctx.createBiquadFilter(),
    g = ctx.createGain(),
    music = ctx.createGain(),
    fx = ctx.createGain();
  room.type = 'lowpass';
  room.frequency.value = 6000;
  g.gain.value = 0;
  music.gain.value = 0.55;
  fx.gain.value = 0.8;
  music.connect(g);
  fx.connect(g);
  g.connect(room).connect(pan).connect(out);
  // hồi âm ngắn của phòng gỗ (2 đường trễ có phản hồi)
  for (const [dt, fb] of [
    [0.043, 0.32],
    [0.071, 0.25],
  ]) {
    const d = ctx.createDelay(0.2),
      f = ctx.createGain(),
      lp = ctx.createBiquadFilter();
    d.delayTime.value = dt;
    f.gain.value = fb;
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    music.connect(d);
    d.connect(lp).connect(f).connect(d);
    lp.connect(g);
  }

  /** một nốt guitar: hoạ âm sin tắt dần (hoạ âm cao tắt nhanh hơn) + tiếng gảy (nhiễu ngắn) */
  function pluck(t0, midi, vel) {
    const f0 = NOTE(midi),
      env = ctx.createGain(),
      tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.setValueAtTime(Math.min(7000, f0 * 9), t0);
    tone.frequency.exponentialRampToValueAtTime(Math.max(500, f0 * 2.2), t0 + 1.2);
    env.gain.value = 1;
    env.connect(tone).connect(music);
    const dur = midi < 48 ? 3.2 : 2.4;
    [1, 0.55, 0.32, 0.2, 0.12, 0.07].forEach((a, i) => {
      const o = ctx.createOscillator(),
        e = ctx.createGain(),
        h = i + 1;
      o.type = 'sine';
      o.frequency.value = f0 * h * (1 + 0.0007 * h * h); // dây thật hơi lệch hoạ âm
      e.gain.setValueAtTime(0, t0);
      e.gain.linearRampToValueAtTime(a * vel * 0.07, t0 + 0.004);
      e.gain.exponentialRampToValueAtTime(0.0001, t0 + dur / (1 + i * 0.6));
      o.connect(e).connect(env);
      o.start(t0);
      o.stop(t0 + dur + 0.05);
    });
    const n = noise(),
      nf = ctx.createBiquadFilter(),
      ne = ctx.createGain();
    nf.type = 'bandpass';
    nf.frequency.value = Math.min(5000, f0 * 4);
    nf.Q.value = 1.5;
    ne.gain.setValueAtTime(0.05 * vel, t0);
    ne.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
    n.connect(nf).connect(ne).connect(music);
    n.stop(t0 + 0.06);
  }
  /** ly / tách sứ chạm nhau: vài hoạ âm không điều hoà, tắt rất nhanh */
  function clink(t0, k = 1, glass = Math.random() < 0.5) {
    const base = glass ? 2400 + Math.random() * 900 : 1500 + Math.random() * 500;
    for (const [m, a, d] of glass
      ? [
          [1, 1, 0.5],
          [2.32, 0.5, 0.3],
          [4.1, 0.25, 0.18],
        ]
      : [
          [1, 1, 0.16],
          [2.7, 0.4, 0.09],
          [5.2, 0.15, 0.05],
        ]) {
      const o = ctx.createOscillator(),
        e = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = base * m;
      e.gain.setValueAtTime(0, t0);
      e.gain.linearRampToValueAtTime(0.05 * a * k, t0 + 0.002);
      e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(e).connect(fx);
      o.start(t0);
      o.stop(t0 + d + 0.02);
    }
  }

  const set = (p, v, tc = 0.3) => p.setTargetAtTime(v, ctx.currentTime, tc);
  const SP8 = 60 / 74 / 2; // một phách móc
  let next = 0,
    step = 0,
    nextClink = 0,
    playing = false;
  /** s: trạng thái chung (cam), c: { pos, inside 0..1, d (m) } */
  function update(s, c) {
    if (!c) return;
    const now = ctx.currentTime;
    if (c.d > 40) {
      set(g.gain, 0, 0.4);
      playing = false;
      return;
    }
    if (pan.positionX) {
      pan.positionX.value = c.pos.x;
      pan.positionY.value = c.pos.y;
      pan.positionZ.value = c.pos.z;
    } else pan.setPosition(c.pos.x, c.pos.y, c.pos.z);
    set(g.gain, 0.12 + 0.55 * c.inside, 0.5);
    set(room.frequency, 1200 + 5200 * c.inside, 0.4);
    if (!playing) {
      playing = true;
      next = now + 0.1;
      nextClink = now + 1 + Math.random() * 3;
    }
    // xếp lịch nốt trước ~0.3 s
    while (next < now + 0.3) {
      const bar = Math.floor(step / 8) % (CHORDS.length * 2),
        ch = CHORDS[Math.floor(bar / 2)],
        i = PATTERN[step % 8],
        swing = step % 2 ? 0.035 : 0;
      pluck(next + swing + Math.random() * 0.012, ch[i], i == 0 ? 0.9 : 0.55 + Math.random() * 0.25);
      if (step % 16 == 8 && Math.random() < 0.5) pluck(next + 0.02, ch[4] + 2, 0.35); // nốt luyến nhẹ
      next += SP8;
      step++;
    }
    if (now > nextClink) {
      clink(now + 0.02, 0.6 + Math.random() * 0.5);
      if (Math.random() < 0.35) clink(now + 0.12 + Math.random() * 0.1, 0.5);
      nextClink = now + 3 + Math.random() * 7;
    }
  }
  return { update };
}
