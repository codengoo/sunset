/* Âm thanh Hồ Núi Mây (tổng hợp WebAudio, định vị 3D): ếch kêu quanh bờ (ếch ộp giọng trầm + nhái/ếch cây kêu "tíc" cao),
 * côn trùng rỉ rả trong lau sậy, suối nhỏ róc rách ở cửa suối. Ban đêm dày và to hơn nhiều; xa hồ > 110 m thì tắt.
 * Thác Mây: tiếng ầm trầm (nhiễu lọc thấp + rung chậm) + tiếng rào rào cao, định vị giữa màn nước, nghe rõ tới ~300 m. */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createLakeSound(ctx, out, noise) {
  const mkPan = (ref, roll) => {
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

  /* ếch: 6 "con" đặt rải quanh bờ gần người nghe, mỗi con một giọng */
  const frogs = [];
  for (let i = 0; i < 6; i++) {
    const pan = mkPan(4, 1.3),
      g = ctx.createGain();
    g.gain.value = 0;
    g.connect(pan);
    frogs.push({
      pan,
      g,
      kind: i < 3 ? 'low' : 'peep',
      f: i < 3 ? 95 + i * 22 + Math.random() * 12 : 2300 + (i - 3) * 380 + Math.random() * 120,
      next: ctx.currentTime + 1 + Math.random() * 3,
      pos: null,
    });
  }
  /** một tiếng "ộp": răng cưa trầm, rung biên độ ~30Hz, lọc dải, hạ giọng cuối tiếng */
  function croak(F, t0, k) {
    const o = ctx.createOscillator(),
      am = ctx.createGain(),
      lfo = ctx.createOscillator(),
      lfoG = ctx.createGain(),
      bp = ctx.createBiquadFilter(),
      env = ctx.createGain(),
      dur = 0.22 + Math.random() * 0.3;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(F.f * 1.08, t0);
    o.frequency.exponentialRampToValueAtTime(F.f * 0.86, t0 + dur);
    lfo.type = 'square';
    lfo.frequency.value = 24 + Math.random() * 14;
    lfoG.gain.value = 0.5;
    am.gain.value = 0.5;
    lfo.connect(lfoG).connect(am.gain);
    bp.type = 'bandpass';
    bp.frequency.value = F.f * 4.2;
    bp.Q.value = 2.2;
    env.gain.setValueAtTime(0, t0);
    env.gain.linearRampToValueAtTime(0.55 * k, t0 + 0.03);
    env.gain.setTargetAtTime(0, t0 + dur * 0.7, 0.05);
    o.connect(am).connect(bp).connect(env).connect(F.g);
    o.start(t0);
    lfo.start(t0);
    o.stop(t0 + dur + 0.3);
    lfo.stop(t0 + dur + 0.3);
  }
  /** nhái / ếch cây: chuỗi 2–5 tiếng "tíc" cao vút lên */
  function peep(F, t0, k) {
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.11 + Math.random() * 0.05),
        o = ctx.createOscillator(),
        env = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(F.f * 0.82, t);
      o.frequency.exponentialRampToValueAtTime(F.f * 1.05, t + 0.06);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(0.16 * k, t + 0.008);
      env.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
      o.connect(env).connect(F.g);
      o.start(t);
      o.stop(t + 0.1);
    }
  }

  /* côn trùng trong lau sậy: tiếng rỉ rả cao (nhiễu dải hẹp rung ~50Hz), nhịp chậm lúc to lúc nhỏ */
  const bugPan = mkPan(6, 1.1),
    bugG = ctx.createGain(),
    bugF = ctx.createBiquadFilter(),
    bugAm = ctx.createGain(),
    bugLfo = ctx.createOscillator(),
    bugLfoG = ctx.createGain(),
    bugSlow = ctx.createOscillator(),
    bugSlowG = ctx.createGain();
  bugG.gain.value = 0;
  bugF.type = 'bandpass';
  bugF.frequency.value = 6200;
  bugF.Q.value = 9;
  bugAm.gain.value = 0.5;
  bugLfo.type = 'square';
  bugLfo.frequency.value = 48;
  bugLfoG.gain.value = 0.5;
  bugLfo.connect(bugLfoG).connect(bugAm.gain);
  bugSlow.frequency.value = 0.31;
  bugSlowG.gain.value = 0.35;
  bugSlow.connect(bugSlowG).connect(bugG.gain);
  noise().connect(bugF).connect(bugAm).connect(bugG).connect(bugPan);
  bugLfo.start();
  bugSlow.start();

  /* suối nhỏ đổ vào hồ */
  const stPan = mkPan(2.5, 1.4),
    stG = ctx.createGain(),
    stF = ctx.createBiquadFilter(),
    gur = ctx.createBiquadFilter(),
    gurG = ctx.createGain();
  stG.gain.value = 0;
  stF.type = 'bandpass';
  stF.frequency.value = 1700;
  stF.Q.value = 0.7;
  gur.type = 'bandpass';
  gur.frequency.value = 2800;
  gur.Q.value = 4;
  noise().connect(stF).connect(stG);
  noise().connect(gur).connect(gurG).connect(stG);
  stG.connect(stPan);
  let gurT = 0;

  /* thác: ầm trầm + rào rào (hai dải nhiễu), biên độ dao động chậm như nước đổ từng đợt */
  const fPan = mkPan(10, 0.85),
    fG = ctx.createGain(),
    fLo = ctx.createBiquadFilter(),
    fLo2 = ctx.createBiquadFilter(),
    fHi = ctx.createBiquadFilter(),
    fHiG = ctx.createGain(),
    fLfo = ctx.createOscillator(),
    fLfoG = ctx.createGain();
  fG.gain.value = 0;
  fLo.type = 'lowpass';
  fLo.frequency.value = 420;
  fLo.Q.value = 0.5;
  fLo2.type = 'peaking';
  fLo2.frequency.value = 110;
  fLo2.gain.value = 8;
  fHi.type = 'bandpass';
  fHi.frequency.value = 2600;
  fHi.Q.value = 0.45;
  fHiG.gain.value = 0.35;
  noise().connect(fLo).connect(fLo2).connect(fG);
  noise().connect(fHi).connect(fHiG).connect(fG);
  fLfo.frequency.value = 0.23;
  fLfoG.gain.value = 0.12;
  fLfo.connect(fLfoG).connect(fG.gain);
  fLfo.start();
  fG.connect(fPan);

  function update(s, L, F) {
    if (!L) return;
    if (F) {
      setPos(fPan, F.pos.x, F.pos.y, F.pos.z);
      set(fG.gain, F.d < 320 ? 1.1 : 0, 0.5);
      // suối của thác gần hơn suối chảy vào hồ: dùng chung kênh tiếng suối
      if (F.streamD < L.streamD) {
        L = { ...L, stream: F.stream, streamD: F.streamD };
      }
    }
    const now = ctx.currentTime,
      near = clamp(1 - (L.d - 10) / 100, 0, 1),
      night = clamp(L.night, 0, 1),
      lvl = near * (0.25 + 0.75 * night);
    // côn trùng: đặt ở điểm bờ gần nhất
    setPos(bugPan, L.lake.x, L.lake.y + 0.5, L.lake.z);
    set(bugG.gain, lvl * 0.07, 0.6);
    // suối
    setPos(stPan, L.stream.x, L.stream.y, L.stream.z);
    set(stG.gain, L.streamD < 45 ? 0.5 : 0, 0.4);
    if (L.streamD < 45 && now > gurT) {
      gurT = now + 0.06 + Math.random() * 0.22;
      set(gurG.gain, Math.random() * 0.6, 0.04);
      set(gur.frequency, 1900 + Math.random() * 2400, 0.04);
    }
    if (near <= 0) return;
    for (const F of frogs) {
      if (now < F.next) continue;
      // chỗ con ếch: quanh điểm bờ gần nhất (lệch ±22 m dọc bờ, sát mép nước)
      if (!F.pos || Math.random() < 0.15) {
        const a = Math.random() * 6.283,
          r = 4 + Math.random() * 20;
        F.pos = { x: L.lake.x + Math.cos(a) * r, y: L.lake.y, z: L.lake.z + Math.sin(a) * r };
      }
      setPos(F.pan, F.pos.x, F.pos.y, F.pos.z);
      F.g.gain.value = 1;
      const t = now + 0.02 + Math.random() * 0.1,
        k = near;
      if (F.kind == 'low') {
        const n = Math.random() < 0.5 ? 1 : 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < n; i++) croak(F, t + i * 0.45, k);
      } else peep(F, t, k * (0.5 + 0.5 * night));
      // đêm: kêu dày; ngày: lác đác
      F.next = now + (night > 0.5 ? 0.6 + Math.random() * 2.4 : 5 + Math.random() * 12) * (F.kind == 'low' ? 1.4 : 1);
    }
  }
  return { update };
}
