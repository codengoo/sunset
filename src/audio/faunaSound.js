/* Âm thanh sinh vật (WebAudio tự sinh, định vị 3D bằng PannerNode HRTF):
 *  - tóe nước khi cá heo / cá nhảy lên – rơi xuống, tiếng phụt hơi của cá heo, tiếng huýt + lách cách xa xa khi ở gần đàn
 *  - chim rừng: tiếng hót theo loài (chào mào líu lo, sẻ chiêm chiếp, chích chòe hót luyến, vành khuyên ríu rít),
 *    tiếng vỗ cánh phành phạch + kêu báo động khi vụt bay
 *  - ban đêm: ếch nhái (ộp ộp, tiếng nhái kêu dồn dập) ở chỗ ẩm gần nhất, dế / côn trùng ở bãi cỏ bìa rừng quanh người nghe
 *  - cua chạy: lạo xạo nhẹ trên cát */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createFaunaSound(ctx, out, noise, buf) {
  const mkPan = (ref, roll, max = 10000) => {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = roll;
    p.maxDistance = max;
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
  /** panner dùng một lần (tự ngắt sau dur giây) */
  function oneShot(pos, ref, roll, dur) {
    const p = mkPan(ref, roll);
    setPos(p, pos);
    setTimeout(() => p.disconnect(), (dur + 0.5) * 1000);
    return p;
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  /* ---- nước ---- */
  function splash(e, cam) {
    const d = dist(e, cam);
    if (d > 260) return;
    const t = ctx.currentTime + 0.01,
      s = e.s || 0.5,
      p = oneShot(e, 6, 1.1, 1.6);
    // ào: nhiễu dải rộng tắt dần + "bụp" trầm lúc chạm nước
    const n = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    n.buffer = buf;
    f.type = 'bandpass';
    f.frequency.value = 900 + Math.random() * 600;
    f.Q.value = 0.5;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7 * s, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.4 + s * 0.8);
    n.connect(f).connect(g).connect(p);
    n.start(t, Math.random() * 4, 1.5);
    const o = ctx.createOscillator(),
      og = ctx.createGain();
    o.frequency.setValueAtTime(180 + 120 * (1 - s), t);
    o.frequency.exponentialRampToValueAtTime(60, t + 0.15);
    og.gain.setValueAtTime(0.0001, t);
    og.gain.exponentialRampToValueAtTime(0.5 * s, t + 0.01);
    og.gain.exponentialRampToValueAtTime(0.0005, t + 0.2);
    o.connect(og).connect(p);
    o.start(t);
    o.stop(t + 0.25);
    // giọt rơi lách tách sau đó
    for (let k = 0; k < 3 + s * 6; k++) drip(p, t + 0.15 + Math.random() * (0.4 + s * 0.6), 0.12 * s);
  }
  function drip(dest, t, v) {
    const o = ctx.createOscillator(),
      g = ctx.createGain(),
      f0 = 700 + Math.random() * 900;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0002, t + 0.05);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + 0.06);
  }
  function fishPlop(e, cam) {
    if (dist(e, cam) > 90) return;
    const t = ctx.currentTime + 0.01,
      p = oneShot(e, 2.5, 1.3, 0.6),
      o = ctx.createOscillator(),
      g = ctx.createGain(),
      f0 = 260 + Math.random() * 200;
    // "tõm": sin trượt lên nhanh (bọt khí) + chút nhiễu
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 2.6, t + 0.06);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35 * (e.s + 0.4), t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.12);
    o.connect(g).connect(p);
    o.start(t);
    o.stop(t + 0.15);
    const n = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      ng = ctx.createGain();
    n.buffer = buf;
    f.type = 'highpass';
    f.frequency.value = 2200;
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(0.2 * e.s, t + 0.01);
    ng.gain.exponentialRampToValueAtTime(0.0003, t + 0.18);
    n.connect(f).connect(ng).connect(p);
    n.start(t, Math.random() * 4, 0.25);
  }
  function blow(e, cam) {
    if (dist(e, cam) > 200) return;
    const t = ctx.currentTime + 0.01,
      p = oneShot(e, 5, 1.1, 1);
    // "phù": nhiễu dải trung bật mạnh rồi hít vào ngắn
    const n = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    n.buffer = buf;
    f.type = 'bandpass';
    f.frequency.setValueAtTime(1400, t);
    f.frequency.exponentialRampToValueAtTime(600, t + 0.35);
    f.Q.value = 0.9;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.55, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.02, t + 0.3);
    g.gain.linearRampToValueAtTime(0.12, t + 0.42);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.6);
    n.connect(f).connect(g).connect(p);
    n.start(t, Math.random() * 4, 0.7);
  }
  // cá heo huýt (khi đứng gần mặt nước, đàn ở gần)
  function whistle(pos) {
    const t = ctx.currentTime + 0.02,
      p = oneShot(pos, 8, 1.3, 1.4),
      o = ctx.createOscillator(),
      g = ctx.createGain(),
      lp = ctx.createBiquadFilter(),
      f0 = 6000 + Math.random() * 4000,
      d = 0.4 + Math.random() * 0.6;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f0 * (0.6 + Math.random() * 0.3), t + d * 0.4);
    o.frequency.linearRampToValueAtTime(f0 * (1 + Math.random() * 0.4), t + d);
    lp.type = 'lowpass';
    lp.frequency.value = 7000; // nghe vọng qua mặt nước: đục, nhỏ
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.03, t + 0.05);
    g.gain.setValueAtTime(0.03, t + d - 0.08);
    g.gain.linearRampToValueAtTime(0, t + d);
    o.connect(lp).connect(g).connect(p);
    o.start(t);
    o.stop(t + d + 0.05);
  }

  /* ---- chim ---- */
  function note(dest, t, f0, f1, d, v, type = 'sine', vib = 0) {
    const o = ctx.createOscillator(),
      g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + d);
    if (vib) {
      const l = ctx.createOscillator(),
        lg = ctx.createGain();
      l.frequency.value = vib;
      lg.gain.value = f0 * 0.04;
      l.connect(lg).connect(o.frequency);
      l.start(t);
      l.stop(t + d + 0.02);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + Math.min(0.015, d * 0.3));
    g.gain.setValueAtTime(v, t + d * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0002, t + d);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + d + 0.02);
  }
  const R = (a, b) => a + Math.random() * (b - a);
  function song(e, cam) {
    if (dist(e, cam) > 80) return;
    const t0 = ctx.currentTime + 0.02,
      p = oneShot(e, 4, 1.2, 3);
    let t = t0;
    if (e.sp == 0) {
      // chào mào: 4–6 nốt huýt tròn, luyến lên xuống "chu-quýt-quýt-chu"
      const n = 4 + Math.floor(Math.random() * 3),
        b = R(1700, 2300);
      for (let k = 0; k < n; k++) {
        const up = k % 2 == 0,
          d = R(0.09, 0.16);
        note(p, t, b * (up ? 0.85 : 1.25), b * (up ? 1.3 : 0.9), d, 0.09);
        t += d + R(0.02, 0.06);
      }
    } else if (e.sp == 1) {
      // sẻ: chiêm chiếp ngắn, lặp
      const n = 3 + Math.floor(Math.random() * 5);
      for (let k = 0; k < n; k++) {
        const f = R(3600, 4600);
        note(p, t, f, f * 0.7, 0.06, 0.06, 'triangle');
        t += R(0.12, 0.25);
      }
    } else if (e.sp == 2) {
      // chích chòe than: chuỗi hót luyến đa dạng, có láy
      const n = 6 + Math.floor(Math.random() * 6);
      for (let k = 0; k < n; k++) {
        const f = R(1800, 4200),
          d = R(0.05, 0.22);
        note(p, t, f, f * R(0.7, 1.4), d, 0.07, 'sine', Math.random() < 0.3 ? R(25, 45) : 0);
        t += d + R(0.01, 0.08);
      }
    } else {
      // vành khuyên: ríu rít cao, nhanh
      const n = 8 + Math.floor(Math.random() * 8);
      for (let k = 0; k < n; k++) {
        const f = R(4800, 6800);
        note(p, t, f, f * R(0.8, 1.2), 0.035, 0.04);
        t += R(0.04, 0.08);
      }
    }
  }
  function flush(e, cam) {
    if (dist(e, cam) > 60) return;
    const t = ctx.currentTime + 0.01,
      p = oneShot(e, 3, 1.2, 1.2);
    // phành phạch: các xung nhiễu dải trung dồn dập
    for (let k = 0; k < 7; k++) {
      const tk = t + k * R(0.045, 0.06),
        n = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain();
      n.buffer = buf;
      f.type = 'bandpass';
      f.frequency.value = R(500, 900);
      f.Q.value = 0.8;
      g.gain.setValueAtTime(0.0001, tk);
      g.gain.exponentialRampToValueAtTime(0.25 * (1 - k / 9), tk + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0005, tk + 0.04);
      n.connect(f).connect(g).connect(p);
      n.start(tk, Math.random() * 4, 0.06);
    }
    // kêu báo động: 2–3 tiếng "chét" sắc
    if (Math.random() < 0.8) for (let k = 0; k < 2 + Math.floor(Math.random() * 2); k++) note(p, t + 0.05 + k * 0.11, R(3500, 4500), R(2500, 3000), 0.05, 0.08, 'triangle');
  }
  function crab(e, cam) {
    if (dist(e, cam) > 15) return;
    const t = ctx.currentTime + 0.01,
      p = oneShot(e, 1, 1.5, 0.8);
    for (let k = 0; k < 6; k++) {
      const tk = t + k * R(0.03, 0.06),
        n = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain();
      n.buffer = buf;
      f.type = 'highpass';
      f.frequency.value = 3000;
      g.gain.setValueAtTime(0.0001, tk);
      g.gain.exponentialRampToValueAtTime(0.06, tk + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0003, tk + 0.02);
      n.connect(f).connect(g).connect(p);
      n.start(tk, Math.random() * 4, 0.03);
    }
  }

  /* ---- đêm: ếch nhái (3 nguồn bám chỗ ẩm gần nhất) ---- */
  const FROGS = Array.from({ length: 3 }, () => {
    const p = mkPan(6, 1.2),
      g = ctx.createGain();
    g.gain.value = 0;
    g.connect(p);
    return { p, g, next: 0, on: 0, key: '' };
  });
  /** một tiếng ộp: xung rung ~ 40–90 Hz điều biên sóng mang 300–700 Hz (cổ họng + túi kêu) */
  function croak(dest, t, kind) {
    const big = kind == 'lake' || kind == 'paddy' ? Math.random() < 0.5 : Math.random() < 0.25;
    const fc = big ? R(260, 380) : R(1100, 1900),
      rate = big ? R(45, 70) : R(90, 140),
      d = big ? R(0.18, 0.32) : R(0.08, 0.16);
    const o = ctx.createOscillator(),
      am = ctx.createGain(),
      l = ctx.createOscillator(),
      lg = ctx.createGain(),
      f = ctx.createBiquadFilter(),
      g = ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(fc * 0.92, t);
    o.frequency.linearRampToValueAtTime(fc, t + d);
    l.type = 'square';
    l.frequency.value = rate;
    lg.gain.value = 0.5;
    am.gain.value = 0.5;
    l.connect(lg).connect(am.gain);
    f.type = 'bandpass';
    f.frequency.value = fc * 1.6;
    f.Q.value = 2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(big ? 0.22 : 0.08, t + 0.02);
    g.gain.setValueAtTime(big ? 0.22 : 0.08, t + d * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0003, t + d);
    o.connect(am).connect(f).connect(g).connect(dest);
    o.start(t);
    l.start(t);
    o.stop(t + d + 0.02);
    l.stop(t + d + 0.02);
    return big;
  }
  /* ---- đêm: côn trùng (dế mèn, muỗm) bám bãi cỏ quanh người nghe ---- */
  const INS = Array.from({ length: 4 }, (_, i) => {
    const p = mkPan(5, 1.3),
      g = ctx.createGain(),
      o = ctx.createOscillator(),
      am = ctx.createGain(),
      lfo = ctx.createOscillator(),
      lfoG = ctx.createGain(),
      gate = ctx.createGain(),
      slow = ctx.createOscillator(),
      slowG = ctx.createGain();
    o.frequency.value = [4600, 3900, 5400, 7200][i] + Math.random() * 120;
    lfo.type = 'square';
    lfo.frequency.value = [32, 26, 45, 60][i];
    lfoG.gain.value = 0.5;
    am.gain.value = 0.5;
    lfo.connect(lfoG).connect(am.gain);
    slow.type = 'square';
    slow.frequency.value = [1.1, 0.7, 2.3, 0.35][i];
    slowG.gain.value = 0.5;
    gate.gain.value = 0.5;
    slow.connect(slowG).connect(gate.gain);
    g.gain.value = 0;
    o.connect(am).connect(gate).connect(g).connect(p);
    [o, lfo, slow].forEach((x) => x.start());
    return { p, g };
  });

  let nextWhistle = 0;
  function update(s, F) {
    const now = ctx.currentTime;
    for (const e of F.events) {
      if (e.k == 'splash') splash(e, s.cam);
      else if (e.k == 'fish') fishPlop(e, s.cam);
      else if (e.k == 'blow') blow(e, s.cam);
      else if (e.k == 'song') song(e, s.cam);
      else if (e.k == 'flush') flush(e, s.cam);
      else if (e.k == 'crab') crab(e, s.cam);
    }
    // cá heo huýt khi người ở sát mặt nước gần đàn
    if (F.dolphin && F.dolphin.d < 70 && s.cam.y < 8 && now > nextWhistle) {
      nextWhistle = now + R(1.5, 5);
      whistle(F.dolphin);
    }
    // ếch: bám chỗ ẩm gần nhất, đêm mới kêu
    FROGS.forEach((fr, i) => {
      const w = F.frogs[i];
      if (!w || F.night < 0.05) {
        fr.g.gain.setTargetAtTime(0, now, 0.8);
        return;
      }
      setPos(fr.p, w);
      fr.g.gain.setTargetAtTime(clamp(F.night, 0, 1) * (w.d < 150 ? 1 : 0), now, 0.8);
      if (now > fr.next) {
        // cả đám ếch kêu thành chuỗi rồi nghỉ
        const n = 1 + Math.floor(Math.random() * 4);
        let t = now + 0.05;
        for (let k = 0; k < n; k++) {
          croak(fr.g, t, w.kind);
          t += R(0.25, 0.6);
        }
        fr.next = t + R(0.4, 2.5);
      }
    });
    INS.forEach((c, i) => {
      const p = F.insects[i];
      if (!p) {
        c.g.gain.setTargetAtTime(0, now, 1);
        return;
      }
      setPos(c.p, p);
      c.g.gain.setTargetAtTime(F.night * 0.05 * p.k, now, 1.2);
    });
  }
  return { update };
}
