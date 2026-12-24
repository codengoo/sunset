/* Âm thanh chùa Vân Sơn (tổng hợp WebAudio, định vị 3D):
 *  - chuông đồng: mỗi lần thỉnh (phím E) một tiếng "boong" — tiếng gõ gỗ + các họa âm không điều hòa của chuông đúc
 *    (hum / prime / tierce / quint / nominal...), mỗi họa âm tắt dần riêng (âm trầm ngân ~15 s), từng cặp lệch tần nhẹ
 *    tạo tiếng "ngân rung" (beat) đặc trưng
 *  - chuông gió treo 4 góc mái chính điện: leng keng thưa, dày hơn khi gió giật
 *  - mõ nhỏ trong chính điện: tiếng gõ gỗ đều nhịp (một hồi ~16 tiếng), nghỉ rồi gõ hồi khác
 * Chỉ tạo nút khi ở gần (< 90 m) để không tốn CPU. */
export function createPagodaSound(ctx, out, noise) {
  const mkPan = (ref, roll) => {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = roll;
    p.connect(out);
    return p;
  };
  const setPos = (p, v) => {
    if (p.positionX) {
      p.positionX.value = v.x;
      p.positionY.value = v.y;
      p.positionZ.value = v.z;
    } else p.setPosition(v.x, v.y, v.z);
  };
  const bellPan = mkPan(4, 0.55),
    hallPan = mkPan(2, 1.1),
    chimePans = [0, 1, 2, 3].map(() => mkPan(2, 1.0));
  // mõ trong điện: tường + cửa lọc bớt tiếng cao khi ở ngoài
  const hallF = ctx.createBiquadFilter();
  hallF.type = 'lowpass';
  hallF.frequency.value = 6000;
  hallF.connect(hallPan);

  /** một tiếng chuông: f0 = tần số "hum" */
  function bell(t0, f0 = 82) {
    const g = ctx.createGain();
    g.gain.value = 0.9;
    g.connect(bellPan);
    // [tỉ lệ, biên độ, thời gian tắt (s)]
    const P = [
      [1.0, 0.5, 16],
      [2.0, 0.34, 11],
      [2.4, 0.3, 8],
      [3.0, 0.18, 6],
      [4.07, 0.22, 4.5],
      [5.2, 0.1, 3],
      [6.3, 0.08, 2.2],
      [8.1, 0.05, 1.4],
    ];
    for (const [r, a, d] of P)
      for (const det of [-0.6, 0.6]) {
        const o = ctx.createOscillator(),
          e = ctx.createGain();
        o.type = 'sine';
        o.frequency.value = f0 * r + det * (0.4 + r * 0.25);
        e.gain.setValueAtTime(0, t0);
        e.gain.linearRampToValueAtTime(a * 0.5, t0 + 0.006);
        e.gain.exponentialRampToValueAtTime(a * 0.32, t0 + 0.25);
        e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
        o.connect(e).connect(g);
        o.start(t0);
        o.stop(t0 + d + 0.1);
      }
    // tiếng chày gỗ chạm (đục, ngắn)
    const n = noise(),
      f = ctx.createBiquadFilter(),
      e = ctx.createGain();
    f.type = 'lowpass';
    f.frequency.value = 900;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.9, t0 + 0.004);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    n.connect(f).connect(e).connect(g);
    n.stop(t0 + 0.15);
  }
  /** chuông gió: ống kim loại nhỏ, họa âm 2.76x */
  const CH = [1568, 1760, 2093, 2349, 2637, 3136];
  function chime(t0, pan, k) {
    const f0 = CH[Math.floor(Math.random() * CH.length)];
    for (const [r, a, d] of [
      [1, 1, 2.6],
      [2.76, 0.35, 1.2],
      [5.4, 0.12, 0.6],
    ]) {
      const o = ctx.createOscillator(),
        e = ctx.createGain();
      o.frequency.value = f0 * r;
      e.gain.setValueAtTime(0, t0);
      e.gain.linearRampToValueAtTime(0.05 * a * k, t0 + 0.003);
      e.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
      o.connect(e).connect(pan);
      o.start(t0);
      o.stop(t0 + d + 0.05);
    }
  }
  /** mõ gỗ: sin ngắn + nhiễu dải cộng hưởng */
  function knock(t0, k = 1) {
    const o = ctx.createOscillator(),
      e = ctx.createGain();
    o.frequency.setValueAtTime(720, t0);
    o.frequency.exponentialRampToValueAtTime(560, t0 + 0.08);
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.5 * k, t0 + 0.002);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
    o.connect(e).connect(hallF);
    o.start(t0);
    o.stop(t0 + 0.16);
    const n = noise(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    f.type = 'bandpass';
    f.frequency.value = 1400;
    f.Q.value = 6;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.4 * k, t0 + 0.002);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    n.connect(f).connect(g).connect(hallF);
    n.stop(t0 + 0.07);
  }

  let lastHits = null,
    nextChime = 0,
    nextKnock = 0,
    knockLeft = 0;
  /** s: trạng thái chung (cam, t), p: pagoda.audio() */
  function update(s, p) {
    if (!p) return;
    const now = ctx.currentTime;
    if (lastHits == null) lastHits = p.hits;
    if (p.d > 260) {
      lastHits = p.hits;
      return;
    }
    setPos(bellPan, p.bell);
    setPos(hallPan, p.hall);
    p.chimes.forEach((c, i) => setPos(chimePans[i], c));
    if (p.hits != lastHits) {
      lastHits = p.hits;
      bell(now + 0.01);
    }
    if (p.d > 90) return;
    // tường điện: ở ngoài nghe đục hơn
    const dh = Math.hypot(s.cam.x - p.hall.x, s.cam.z - p.hall.z);
    hallF.frequency.setTargetAtTime(dh < 6 ? 7000 : 2500, now, 0.3);
    // chuông gió theo gió giật (cùng công thức gió của cây)
    const gw = Math.abs(Math.sin(s.t * 1.25) * 0.7 + Math.sin(s.t * 2.6) * 0.3);
    if (now > nextChime) {
      const i = Math.floor(Math.random() * 4);
      chime(now + 0.02, chimePans[i], 0.6 + gw);
      if (Math.random() < 0.4) chime(now + 0.09 + Math.random() * 0.1, chimePans[i], 0.5 + gw * 0.6);
      nextChime = now + (0.5 + Math.random() * 3.5) / (0.3 + gw);
    }
    // mõ: hồi 12–20 tiếng đều nhịp ~0.7 s, nghỉ 15–35 s
    if (now > nextKnock) {
      if (knockLeft <= 0) knockLeft = 12 + Math.floor(Math.random() * 9);
      knock(now + 0.01, knockLeft == 1 ? 1.2 : 1);
      knockLeft--;
      nextKnock = now + (knockLeft > 0 ? 0.68 + Math.random() * 0.04 : 15 + Math.random() * 20);
    }
  }
  return { update };
}
