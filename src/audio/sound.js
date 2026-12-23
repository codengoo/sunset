/* Âm thanh tổng hợp bằng WebAudio (không có file âm thanh nào — không tốn dung lượng tải).
 * Chỉ được nạp (dynamic import) khi người dùng bật "Âm thanh".
 *  - sóng biển: nhiễu hồng lọc thấp, nhịp theo bọt sóng vỗ bờ, to hơn khi máy quay gần bờ
 *  - gió lùa lá/cỏ: nhiễu lọc dải, giật theo cùng công thức gió của shader cây
 *  - hải âu: tiếng "kêu-ao" tổng hợp, định vị 3D theo đàn chim
 *  - đêm: dế/côn trùng; ngày: chim hót lác đác
 *  - tiếng click nhỏ cho nút/chip/thanh trượt */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ss = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function createSound() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = 0;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  let volume = 0.7;

  /* Nhiễu hồng 6s lặp (Paul Kellet) */
  const len = ctx.sampleRate * 6,
    buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  }
  const noise = () => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopStart = Math.random() * 3;
    s.start(0, Math.random() * 5);
    return s;
  };

  /* Sóng: hai lớp (rì rào xa + đợt vỗ gần) */
  const waveFar = ctx.createBiquadFilter();
  waveFar.type = 'lowpass';
  waveFar.frequency.value = 420;
  const waveFarG = ctx.createGain();
  noise().connect(waveFar).connect(waveFarG).connect(master);
  const waveNear = ctx.createBiquadFilter();
  waveNear.type = 'bandpass';
  waveNear.frequency.value = 900;
  waveNear.Q.value = 0.4;
  const waveNearG = ctx.createGain();
  noise().connect(waveNear).connect(waveNearG).connect(master);

  /* Gió: dải trung (gió) + dải cao (lá xào xạc) */
  const wind = ctx.createBiquadFilter();
  wind.type = 'bandpass';
  wind.frequency.value = 500;
  wind.Q.value = 0.8;
  const windG = ctx.createGain();
  noise().connect(wind).connect(windG).connect(master);
  const leaves = ctx.createBiquadFilter();
  leaves.type = 'highpass';
  leaves.frequency.value = 3200;
  const leavesG = ctx.createGain();
  noise().connect(leaves).connect(leavesG).connect(master);

  /* Dế: sóng sin ~4.3kHz điều biên bằng xung, vài con lệch nhịp */
  const nightG = ctx.createGain();
  nightG.gain.value = 0;
  nightG.connect(master);
  for (let i = 0; i < 4; i++) {
    const o = ctx.createOscillator();
    o.frequency.value = 4100 + i * 170 + Math.random() * 80;
    const am = ctx.createGain();
    am.gain.value = 0;
    const lfo = ctx.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = 28 + i * 3.5; // rung cánh
    const lfoG = ctx.createGain();
    lfoG.gain.value = 0.5;
    lfo.connect(lfoG).connect(am.gain);
    const gate = ctx.createGain(); // nhịp kêu chậm
    gate.gain.value = 0;
    const slow = ctx.createOscillator();
    slow.type = 'square';
    slow.frequency.value = 0.9 + i * 0.37;
    const slowG = ctx.createGain();
    slowG.gain.value = 0.5;
    slow.connect(slowG).connect(gate.gain);
    const pan = ctx.createStereoPanner();
    pan.pan.value = (i / 3) * 1.6 - 0.8;
    const lvl = ctx.createGain();
    lvl.gain.value = 0.018;
    o.connect(am).connect(gate).connect(lvl).connect(pan).connect(nightG);
    [o, lfo, slow].forEach((x) => x.start());
  }

  /* Hải âu: bộ định vị 3D */
  const listener = ctx.listener;
  const gullPan = ctx.createPanner();
  gullPan.panningModel = 'HRTF';
  gullPan.distanceModel = 'inverse';
  gullPan.refDistance = 25;
  gullPan.rolloffFactor = 1.1;
  const gullG = ctx.createGain();
  gullG.gain.value = 0.5;
  gullPan.connect(gullG).connect(master);
  function gullCall(t0) {
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n; k++) {
      const t = t0 + k * (0.32 + Math.random() * 0.12),
        d = 0.26 + Math.random() * 0.12;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const f0 = 1500 + Math.random() * 300;
      o.frequency.setValueAtTime(f0 * 0.75, t);
      o.frequency.linearRampToValueAtTime(f0, t + d * 0.25);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.55, t + d);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2200;
      bp.Q.value = 2.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.35, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(bp).connect(g).connect(gullPan);
      o.start(t);
      o.stop(t + d + 0.05);
    }
  }
  /* Chim hót ban ngày (nhỏ, lác đác) */
  const birdG = ctx.createGain();
  birdG.gain.value = 0;
  birdG.connect(master);
  function chirp(t0) {
    const n = 2 + Math.floor(Math.random() * 4),
      base = 2800 + Math.random() * 1800,
      pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(birdG);
    for (let k = 0; k < n; k++) {
      const t = t0 + k * (0.09 + Math.random() * 0.06),
        o = ctx.createOscillator(),
        g = ctx.createGain();
      o.frequency.setValueAtTime(base * (1 + Math.random() * 0.25), t);
      o.frequency.exponentialRampToValueAtTime(base * (0.7 + Math.random() * 0.6), t + 0.07);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.06, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(g).connect(pan);
      o.start(t);
      o.stop(t + 0.1);
    }
  }
  /* Bước chân (góc nhìn thứ nhất): mỗi mặt đất một kiểu lọc/nhịp nhiễu + thành phần trầm
   *  cát: mềm, rít nhẹ; cỏ: sột soạt cao; đất: trầm, đục; đá: "cộc" gọn + vang ngắn; gỗ: "cốc" rỗng; nước: lõm bõm */
  const SURF = {
    sand: { f: 900, q: 0.6, len: 0.17, lo: 70, loG: 0.25, hi: 0 },
    grass: { f: 2600, q: 0.5, len: 0.14, lo: 85, loG: 0.2, hi: 0.5 },
    dirt: { f: 700, q: 0.8, len: 0.11, lo: 90, loG: 0.55, hi: 0 },
    stone: { f: 1900, q: 1.6, len: 0.07, lo: 140, loG: 0.45, hi: 0.25, ring: 2200 },
    wood: { f: 1100, q: 2.2, len: 0.09, lo: 180, loG: 0.8, hi: 0, ring: 420 },
    water: { f: 600, q: 1.2, len: 0.22, lo: 60, loG: 0.15, hi: 0.4 },
  };
  function step(run, ground, speedK = 1) {
    const P = SURF[ground] || SURF.grass,
      t = ctx.currentTime,
      v = (run ? 0.3 : 0.18) * (0.85 + Math.random() * 0.3) * Math.min(1.4, 0.8 + 0.2 * speedK),
      len = P.len * (run ? 0.8 : 1);
    // nhiễu đã lọc (sột soạt / lạo xạo)
    const src = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    src.buffer = buf;
    f.type = 'bandpass';
    f.frequency.value = P.f * (0.85 + Math.random() * 0.3);
    f.Q.value = P.q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, t + len);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 5, len + 0.05);
    // gót chân: tiếng trầm ngắn
    const o = ctx.createOscillator(),
      og = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(P.lo * 1.6, t);
    o.frequency.exponentialRampToValueAtTime(P.lo, t + 0.05);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(v * P.loG, t + 0.005);
    og.gain.exponentialRampToValueAtTime(0.0003, t + 0.09);
    o.connect(og).connect(master);
    o.start(t);
    o.stop(t + 0.12);
    // đá/gỗ: vang ngắn
    if (P.ring) {
      const r = ctx.createOscillator(),
        rg = ctx.createGain();
      r.type = 'triangle';
      r.frequency.value = P.ring * (0.9 + Math.random() * 0.2);
      rg.gain.setValueAtTime(v * 0.12, t);
      rg.gain.exponentialRampToValueAtTime(0.0002, t + 0.06);
      r.connect(rg).connect(master);
      r.start(t);
      r.stop(t + 0.08);
    }
    // cỏ / nước: thêm lớp lạo xạo rải rác ngay sau
    if (P.hi) {
      const s2 = ctx.createBufferSource(),
        f2 = ctx.createBiquadFilter(),
        g2 = ctx.createGain();
      s2.buffer = buf;
      f2.type = 'highpass';
      f2.frequency.value = ground == 'water' ? 1500 : 4000;
      g2.gain.setValueAtTime(0.0001, t + 0.03);
      g2.gain.exponentialRampToValueAtTime(v * P.hi, t + 0.05);
      g2.gain.exponentialRampToValueAtTime(0.0003, t + len + 0.08);
      s2.connect(f2).connect(g2).connect(master);
      s2.start(t + 0.03, Math.random() * 5, len + 0.1);
    }
  }
  /** Tiếp đất sau khi nhảy: tiếng "bịch" trầm + bước chân mạnh */
  function land(k, ground) {
    const t = ctx.currentTime,
      o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25 + 0.35 * k, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0003, t + 0.22);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.25);
    step(true, ground, 1.5);
  }
  /* Tiếng click giao diện */
  let lastClick = 0;
  function click(kind = 'btn') {
    const t = ctx.currentTime;
    if (t - lastClick < 0.035) return;
    lastClick = t;
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(kind == 'tick' ? 2400 : 1250, t);
    o.frequency.exponentialRampToValueAtTime(kind == 'tick' ? 1800 : 700, t + 0.03);
    g.gain.setValueAtTime(kind == 'tick' ? 0.025 : 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.06);
  }

  let nextGull = ctx.currentTime + 3,
    nextChirp = ctx.currentTime + 2,
    on = false;
  const set = (p, v, tc = 0.15) => p.setTargetAtTime(v, ctx.currentTime, tc);

  /** Gọi mỗi khung hình. s = { t (giây gió), alt (độ cao mặt trời), cam:{x,y,z}, fwd:{x,y,z}, shore (0..1 gần bờ), flock:{x,y,z}, play } */
  function update(s) {
    if (!on) return;
    const day = ss(s.alt, -4, 8),
      night = 1 - ss(s.alt, -10, -2);
    // sóng: chu kỳ ~2.7s như shader bọt sóng (ph = d*1.25 - t*1.1, f = fract(ph/3))
    const ph = ((s.t * 1.1) / 3) % 1,
      crash = Math.pow(Math.max(0, Math.sin(ph * Math.PI * 2)), 3),
      swell = 0.75 + 0.25 * Math.sin(s.t * 0.13);
    const near = s.shore;
    set(waveFarG.gain, (0.25 + 0.35 * near) * swell, 0.3);
    set(waveNearG.gain, near * (0.08 + 0.5 * crash) * swell, 0.08);
    set(waveNear.frequency, 600 + 900 * crash, 0.1);
    // gió: cùng công thức giật của shader cây
    const gw = Math.sin(s.t * 1.25) * 0.7 + Math.sin(s.t * 2.6) * 0.3,
      gust = (0.65 + 0.35 * Math.sin(s.t * 0.21)) * (0.55 + 0.45 * Math.abs(gw));
    const up = clamp(s.cam.y / 60, 0, 1);
    set(windG.gain, 0.05 + 0.12 * gust + 0.12 * up, 0.25);
    set(wind.frequency, 380 + 380 * gust, 0.3);
    set(leavesG.gain, (0.02 + 0.06 * gust) * (1 - up * 0.7) * (0.4 + 0.6 * day), 0.2);
    // đêm / ngày
    set(nightG.gain, night * (1 - near * 0.4), 1.2);
    set(birdG.gain, day * (1 - near * 0.5), 1.2);
    // tua nhanh: hơi "mờ" âm thanh nền
    set(waveFar.frequency, s.play ? 300 : 420, 0.5);
    // người nghe = máy quay
    if (listener.positionX) {
      listener.positionX.value = s.cam.x;
      listener.positionY.value = s.cam.y;
      listener.positionZ.value = s.cam.z;
      listener.forwardX.value = s.fwd.x;
      listener.forwardY.value = s.fwd.y;
      listener.forwardZ.value = s.fwd.z;
      listener.upX.value = 0;
      listener.upY.value = 1;
      listener.upZ.value = 0;
      gullPan.positionX.value = s.flock.x;
      gullPan.positionY.value = s.flock.y;
      gullPan.positionZ.value = s.flock.z;
    } else {
      listener.setPosition(s.cam.x, s.cam.y, s.cam.z);
      listener.setOrientation(s.fwd.x, s.fwd.y, s.fwd.z, 0, 1, 0);
      gullPan.setPosition(s.flock.x, s.flock.y, s.flock.z);
    }
    const now = ctx.currentTime;
    if (now > nextGull) {
      if (day > 0.2) gullCall(now + 0.05);
      nextGull = now + 6 + Math.random() * 14;
    }
    if (now > nextChirp) {
      if (day > 0.4) chirp(now + 0.05);
      nextChirp = now + 2.5 + Math.random() * 8;
    }
  }

  return {
    async start() {
      if (ctx.state != 'running') await ctx.resume();
      on = true;
      master.gain.setTargetAtTime(volume, ctx.currentTime, 0.4);
    },
    stop() {
      on = false;
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    },
    setVolume(v) {
      volume = clamp(v, 0, 1);
      if (on) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
    },
    click: (k) => on && click(k),
    step: (run, ground, k) => on && step(run, ground, k),
    land: (k, ground) => on && land(k, ground),
    update,
    get running() {
      return on && ctx.state == 'running';
    },
  };
}
