/* Âm Bản Mây (định vị 3D): gà trống gáy thỉnh thoảng (sáng sớm gáy nhiều hơn), trâu rống trầm, tiếng chày cối nước
 * giã "thịch" đúng lúc chày rơi, suối róc rách theo điểm suối gần nhất. Xa > 260 m thì tắt hẳn. */
export function createVillageSound(ctx, out, noise) {
  const mkPan = (ref, roll) => {
    const p = ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = roll;
    p.connect(out);
    return p;
  };
  const place = (p, x, y, z) => {
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else p.setPosition(x, y, z);
  };
  const set = (p, v, tc = 0.2) => p.setTargetAtTime(v, ctx.currentTime, tc);
  // mỗi nguồn: gain âm -> gain bật/tắt theo khoảng cách -> panner riêng
  const henP = mkPan(4, 1.1),
    bufP = mkPan(5, 1.0),
    morP = mkPan(3, 1.2),
    brkP = mkPan(2, 1.4);
  const henG = ctx.createGain(),
    bufG = ctx.createGain(),
    morG = ctx.createGain(),
    brkG = ctx.createGain();
  const masters = [];
  for (const [g, p] of [
    [henG, henP],
    [bufG, bufP],
    [morG, morP],
    [brkG, brkP],
  ]) {
    const m = ctx.createGain();
    m.gain.value = 0;
    g.connect(m).connect(p);
    masters.push(m);
  }

  // suối: nhiễu lọc dải, nhấp nhô ngẫu nhiên (róc rách) + bọt cao
  {
    const f1 = ctx.createBiquadFilter(),
      g1 = ctx.createGain(),
      f2 = ctx.createBiquadFilter(),
      g2 = ctx.createGain();
    f1.type = 'bandpass';
    f1.frequency.value = 650;
    f1.Q.value = 1.4;
    g1.gain.value = 0.35;
    f2.type = 'bandpass';
    f2.frequency.value = 2400;
    f2.Q.value = 2.5;
    g2.gain.value = 0.12;
    noise().connect(f1).connect(g1).connect(brkG);
    noise().connect(f2).connect(g2).connect(brkG);
    // lục bục: dao động chậm điều chế tần số lọc
    const lfo = ctx.createOscillator(),
      lg = ctx.createGain();
    lfo.frequency.value = 3.1;
    lg.gain.value = 260;
    lfo.connect(lg).connect(f1.frequency);
    lfo.start();
  }
  function crow(t0) {
    // gà trống: "ò ó o o": 4 âm, tần số cao vút rồi kéo dài, formant mũi
    const notes = [
      [0, 0.16, 520, 700],
      [0.2, 0.16, 760, 900],
      [0.42, 0.18, 820, 880],
      [0.66, 0.75, 900, 560],
    ];
    for (const [dt, dur, f0, f1] of notes) {
      const o = ctx.createOscillator(),
        o2 = ctx.createOscillator(),
        bp = ctx.createBiquadFilter(),
        e = ctx.createGain(),
        t = t0 + dt;
      o.type = 'sawtooth';
      o2.type = 'square';
      o.frequency.setValueAtTime(f0, t);
      o.frequency.linearRampToValueAtTime(f1, t + dur);
      o2.frequency.setValueAtTime(f0 * 1.01, t);
      o2.frequency.linearRampToValueAtTime(f1 * 1.01, t + dur);
      bp.type = 'bandpass';
      bp.frequency.value = 1700;
      bp.Q.value = 1.6;
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(0.16, t + 0.03);
      e.gain.setValueAtTime(0.16, t + dur - 0.05);
      e.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.05);
      o.connect(bp);
      o2.connect(bp);
      bp.connect(e).connect(henG);
      o.start(t);
      o2.start(t);
      o.stop(t + dur + 0.1);
      o2.stop(t + dur + 0.1);
    }
  }
  function cluck(t0) {
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(),
        e = ctx.createGain(),
        t = t0 + i * 0.13;
      o.type = 'triangle';
      o.frequency.setValueAtTime(420, t);
      o.frequency.exponentialRampToValueAtTime(300, t + 0.07);
      e.gain.setValueAtTime(0.0001, t);
      e.gain.linearRampToValueAtTime(0.08, t + 0.01);
      e.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(e).connect(henG);
      o.start(t);
      o.stop(t + 0.1);
    }
  }
  function moo(t0) {
    // trâu rống: răng cưa trầm ~95 Hz, hai formant "ô-ơ", kéo dài 1.6 s
    const o = ctx.createOscillator(),
      f1 = ctx.createBiquadFilter(),
      f2 = ctx.createBiquadFilter(),
      e = ctx.createGain(),
      d = 1.4 + Math.random() * 0.5;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(82, t0);
    o.frequency.linearRampToValueAtTime(104, t0 + 0.35);
    o.frequency.linearRampToValueAtTime(88, t0 + d);
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(320, t0);
    f1.frequency.linearRampToValueAtTime(520, t0 + d * 0.6);
    f1.Q.value = 3;
    f2.type = 'lowpass';
    f2.frequency.value = 900;
    e.gain.setValueAtTime(0, t0);
    e.gain.linearRampToValueAtTime(0.5, t0 + 0.25);
    e.gain.setValueAtTime(0.5, t0 + d - 0.4);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + d);
    o.connect(f1).connect(f2).connect(e).connect(bufG);
    o.start(t0);
    o.stop(t0 + d + 0.05);
  }
  function thud(t0) {
    // chày gỗ nện vào cối: thịch trầm + tiếng gạo xào
    const o = ctx.createOscillator(),
      e = ctx.createGain(),
      n = noise(),
      f = ctx.createBiquadFilter(),
      ne = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(140, t0);
    o.frequency.exponentialRampToValueAtTime(55, t0 + 0.12);
    e.gain.setValueAtTime(0.9, t0);
    e.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
    o.connect(e).connect(morG);
    o.start(t0);
    o.stop(t0 + 0.25);
    f.type = 'bandpass';
    f.frequency.value = 1300;
    f.Q.value = 0.8;
    ne.gain.setValueAtTime(0.25, t0);
    ne.gain.exponentialRampToValueAtTime(0.001, t0 + 0.15);
    n.connect(f).connect(ne).connect(morG);
    n.stop(t0 + 0.2);
    // nước đổ khỏi máng ngay trước đó đã có trong tiếng suối
  }
  let lastHit = -1,
    nextCrow = 4,
    nextCluck = 2,
    nextMoo = 8;
  /** s: trạng thái chung (cam, sun?), v: village.audio */
  function update(s, v) {
    if (!v || !v.near) {
      for (const m of masters) set(m.gain, 0, 0.5);
      lastHit = v && v.mortar ? v.mortar.hit : -1;
      return;
    }
    const now = ctx.currentTime;
    for (const m of masters) set(m.gain, 1, 0.5);
    // gà: gà đầu tiên
    if (v.hen) {
      place(henP, v.hen.x, v.hen.y ?? 0, v.hen.z);
      if (now > nextCrow) {
        crow(now + 0.05);
        nextCrow = now + (v.dawn ? 9 : 26) + Math.random() * 30;
      }
      if (now > nextCluck) {
        cluck(now + 0.02);
        nextCluck = now + 3 + Math.random() * 6;
      }
    }
    if (v.buffalo && v.buffalo.length) {
      const b = v.buffalo[Math.floor(now / 40) % v.buffalo.length];
      place(bufP, b.x, b.y, b.z);
      if (now > nextMoo) {
        moo(now + 0.05);
        nextMoo = now + 25 + Math.random() * 35;
      }
    }
    if (v.mortar) {
      const p = v.mortar.pos;
      place(morP, p.x, p.y, p.z);
      if (lastHit >= 0 && v.mortar.hit != lastHit) thud(now + 0.01);
      lastHit = v.mortar.hit;
    }
    if (v.brook) {
      place(brkP, v.brook.x, v.brook.y, v.brook.z);
      set(brkG.gain, 0.9, 0.3);
    }
  }
  return { update };
}
