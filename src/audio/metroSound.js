/* Âm thanh tàu điện ngầm M1 (metro.js -> audio()): tổng hợp WebAudio, không dùng tệp âm thanh.
 *  - đoàn tàu: ầm bánh xe trên ray (nhiễu lọc thấp theo tốc độ), rít biến tần "vo vo" (2 sóng lệch, cao dần khi tăng tốc),
 *    tiếng "cạch cạch" mối ray, rít phanh khi sắp dừng, gió hầm; nghe trong toa thì nghẹt bớt, ngoài sân ga theo khoảng cách;
 *  - cửa: chuông "tinh – tong" khi mở, 3 tiếng bíp khi đóng;
 *  - loa thông báo: chuông 3 nốt rồi đọc câu thông báo (speechSynthesis, chỉ khi máy có giọng tiếng Việt);
 *  - thang máy: ù mô-tơ khi chạy, "ting" khi tới tầng; sảnh ngầm: tiếng quạt thông gió nền. */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export function createMetroSound(ctx, master, noise) {
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(master);
  const set = (p, v, tc = 0.15) => p.setTargetAtTime(v, ctx.currentTime, tc);
  const src = () => {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    s.start(0, Math.random() * 4);
    return s;
  };
  // ầm bánh xe
  const rumF = ctx.createBiquadFilter(),
    rumG = ctx.createGain();
  rumF.type = 'lowpass';
  rumF.frequency.value = 180;
  rumG.gain.value = 0;
  src().connect(rumF).connect(rumG).connect(out);
  // gió hầm / rít ray (dải trung)
  const hisF = ctx.createBiquadFilter(),
    hisG = ctx.createGain();
  hisF.type = 'bandpass';
  hisF.frequency.value = 900;
  hisF.Q.value = 0.6;
  hisG.gain.value = 0;
  src().connect(hisF).connect(hisG).connect(out);
  // biến tần
  const mA = ctx.createOscillator(),
    mB = ctx.createOscillator(),
    mF = ctx.createBiquadFilter(),
    mG = ctx.createGain();
  mA.type = 'sawtooth';
  mB.type = 'sine';
  mF.type = 'bandpass';
  mF.Q.value = 3;
  mG.gain.value = 0;
  mA.connect(mF);
  mB.connect(mF);
  mF.connect(mG).connect(out);
  mA.start();
  mB.start();
  // phanh
  const bk = ctx.createOscillator(),
    bkG = ctx.createGain();
  bk.type = 'sine';
  bk.frequency.value = 2650;
  bkG.gain.value = 0;
  bk.connect(bkG).connect(out);
  bk.start();
  // quạt thông gió sảnh ngầm
  const venF = ctx.createBiquadFilter(),
    venG = ctx.createGain();
  venF.type = 'lowpass';
  venF.frequency.value = 320;
  venG.gain.value = 0;
  src().connect(venF).connect(venG).connect(out);
  // thang máy
  const elO = ctx.createOscillator(),
    elG = ctx.createGain();
  elO.type = 'triangle';
  elO.frequency.value = 95;
  elG.gain.value = 0;
  elO.connect(elG).connect(out);
  elO.start();

  function tone(f, t0, dur, g = 0.12, type = 'sine') {
    const o = ctx.createOscillator(),
      a = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    a.gain.setValueAtTime(0, t0);
    a.gain.linearRampToValueAtTime(g, t0 + 0.015);
    a.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
    o.connect(a).connect(out);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }
  function click(t0, g) {
    const s = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      a = ctx.createGain();
    s.buffer = noise;
    f.type = 'bandpass';
    f.frequency.value = 1400;
    f.Q.value = 1.2;
    a.gain.setValueAtTime(g, t0);
    a.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.07);
    s.connect(f).connect(a).connect(out);
    s.start(t0, Math.random() * 3, 0.1);
  }
  const chimeOpen = (t, g) => (tone(1046, t, 0.9, g), tone(784, t + 0.32, 1.2, g));
  const beeps = (t, g) => [0, 0.28, 0.56].forEach((d) => tone(1760, t + d, 0.16, g * 0.7, 'square'));
  const paChime = (t) => [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.28, 1.1, 0.09));

  let viVoice = null;
  const pickVoice = () => {
    if (typeof speechSynthesis == 'undefined') return;
    viVoice = speechSynthesis.getVoices().find((v) => /^vi/i.test(v.lang)) || null;
  };
  pickVoice();
  if (typeof speechSynthesis != 'undefined') speechSynthesis.onvoiceschanged = pickVoice;

  let lastDoor = 0,
    lastAnn = 0,
    lastChime = 0,
    clackPh = 0,
    vol = 1;
  return {
    update(s, a) {
      if (!a) return;
      const t = ctx.currentTime,
        tr = a.train,
        sp = Math.abs(tr.v),
        d = Math.hypot(s.cam.x - tr.x, s.cam.y - tr.y, s.cam.z - tr.z),
        near = tr.inside ? 1 : a.under ? clamp(1 - d / 140, 0, 1) ** 2 : clamp(1 - d / 60, 0, 1) ** 2 * 0.15;
      set(out.gain, near > 0.001 || a.under || a.elev ? 1 : 0, 0.3);
      const muf = tr.inside ? 0.55 : 1;
      set(rumG.gain, near * clamp(sp / 18, 0, 1.2) * 0.55);
      set(rumF.frequency, (120 + sp * 9) * muf);
      set(hisG.gain, near * clamp((sp - 5) / 18, 0, 1) * 0.16 * muf);
      set(hisF.frequency, 600 + sp * 30);
      const acc = clamp(sp / 22, 0, 1);
      set(mA.frequency, 180 + sp * 38);
      set(mB.frequency, 183 + sp * 38);
      set(mF.frequency, 300 + sp * 60);
      set(mG.gain, near * (sp > 0.3 ? 0.045 + 0.05 * (1 - acc) : 0));
      set(bkG.gain, near * (tr.brake && sp < 7 && sp > 0.3 ? 0.02 * (1 - sp / 7) : 0), 0.08);
      set(venG.gain, a.under ? 0.12 : 0, 0.6);
      // mối ray: 2 tiếng mỗi 18 m (hai giá chuyển hướng)
      clackPh += (sp / 18) * (1 / 60);
      if (sp > 3 && clackPh > 1) {
        clackPh = 0;
        const g = near * 0.25 * muf;
        if (g > 0.003) (click(t, g), click(t + 0.13, g * 0.8), click(t + 12.6 / Math.max(3, sp), g * 0.7), click(t + 12.73 / Math.max(3, sp), g * 0.6));
      }
      // cửa tàu
      const dg = 0.1 * Math.max(near, tr.inside ? 1 : 0);
      if (tr.door > 0.02 && lastDoor <= 0.02 && dg > 0.003) chimeOpen(t, dg);
      if (tr.door < lastDoor && lastDoor >= 0.999 && dg > 0.003) beeps(t, dg);
      lastDoor = tr.door;
      // thang máy
      const e = a.elev;
      set(elG.gain, e && Math.abs(e.v) > 0.05 ? (e.inside ? 0.05 : 0.025) : 0, 0.2);
      if (a.chime != lastChime) {
        if (e) tone(1318, t, 0.8, 0.08);
        lastChime = a.chime;
      }
      // loa thông báo
      for (const n of a.ann) {
        if (n.id <= lastAnn) continue;
        lastAnn = n.id;
        paChime(t + 0.05);
        if (viVoice && typeof speechSynthesis != 'undefined') {
          const u = new SpeechSynthesisUtterance(n.text);
          u.voice = viVoice;
          u.lang = viVoice.lang;
          u.rate = 0.95;
          u.volume = clamp(vol, 0, 1);
          setTimeout(() => speechSynthesis.speak(u), 1000);
        }
      }
      lastAnn = Math.max(lastAnn, a.annId);
    },
    setVolume(v) {
      vol = v;
    },
  };
}
