/* Hệ thống thời tiết: Quang đãng / Nhiều mây / Mưa / Giông / Sương sớm / Sau mưa + chế độ Tự động (seed theo ngày).
 * Mỗi trạng thái là một bộ tham số; tham số hiện tại trượt mềm tới đích (~45 s đạt 95%).
 * setSun() của cảnh đặt giá trị "trời quang" cho ánh sáng / phơi sáng / sương / mây / nước; onSun() chụp lại các giá trị đó
 * làm nền, rồi mỗi khung hình apply() ghi đè = nền × ảnh hưởng thời tiết (không cộng dồn). */
import * as THREE from 'three';
import { moving } from './frame.js';
import { WXU } from './weatherhook.js';
import { createBolt, createDrips, createOccluder, createRain, createRainbow, createSplash } from './weatherfx.js';

const ss = THREE.MathUtils.smoothstep,
  lerp = THREE.MathUtils.lerp;

export const WX_STATES = ['clear', 'cloudy', 'rain', 'storm', 'mist', 'after'];
export const WX_NAME = { auto: 'Tự động', clear: 'Quang đãng', cloudy: 'Nhiều mây', rain: 'Mưa', storm: 'Giông', mist: 'Sương sớm', after: 'Sau mưa' };
/* cover: mây phủ; dark: mây dày tối; rain: cường độ mưa; storm: sấm chớp + sóng; mist: sương thấp; bow: cầu vồng; wind: gió; wet: đất ướt */
const PRESET = {
  clear: { cover: 0.06, dark: 0, rain: 0, storm: 0, mist: 0, bow: 0, wind: 0.12, wet: 0 },
  cloudy: { cover: 0.74, dark: 0.32, rain: 0, storm: 0, mist: 0, bow: 0, wind: 0.4, wet: 0 },
  rain: { cover: 0.96, dark: 0.62, rain: 0.6, storm: 0, mist: 0, bow: 0, wind: 0.45, wet: 1 },
  storm: { cover: 1, dark: 0.9, rain: 1, storm: 1, mist: 0, bow: 0, wind: 1, wet: 1 },
  mist: { cover: 0.2, dark: 0.04, rain: 0, storm: 0, mist: 1, bow: 0, wind: 0.02, wet: 0.35 },
  after: { cover: 0.42, dark: 0.12, rain: 0, storm: 0, mist: 0, bow: 1, wind: 0.22, wet: 0.8 },
};
const KEYS = Object.keys(PRESET.clear);

/* ---------- Dự báo theo ngày: chuỗi Markov, seed = ngày (cùng ngày -> cùng thời tiết) ---------- */
function mulberry(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const NEXT = {
  clear: [['clear', 0.4], ['cloudy', 0.5], ['rain', 0.1]],
  cloudy: [['clear', 0.3], ['cloudy', 0.2], ['rain', 0.33], ['storm', 0.17]],
  rain: [['rain', 0.2], ['storm', 0.2], ['after', 0.45], ['cloudy', 0.15]],
  storm: [['rain', 0.4], ['after', 0.6]],
  after: [['clear', 0.6], ['cloudy', 0.4]],
  mist: [['clear', 0.65], ['cloudy', 0.35]],
};
/** Lịch thời tiết cả ngày (phút 0–1440) */
export function forecast(year, day) {
  const r = mulberry(year * 1000 + day * 7919 + 17);
  const pick = (opts) => {
    let x = r();
    for (const [k, p] of opts) if ((x -= p) <= 0) return k;
    return opts[0][0];
  };
  const seg = [];
  let t = 0,
    s = r() < 0.6 ? 'clear' : 'cloudy';
  // sáng sớm: 45% ngày có sương (từ ~4h đến 7–9h)
  const mistDay = r() < 0.45,
    mist0 = 240 + r() * 60,
    mist1 = 420 + r() * 120;
  while (t < 1440) {
    let len = s == 'after' ? 50 + r() * 50 : s == 'storm' ? 50 + r() * 70 : 80 + r() * 160;
    if (mistDay && t < mist0 && t + len > mist0) len = mist0 - t;
    seg.push([t, s]);
    t += len;
    if (mistDay && Math.abs(t - mist0) < 1) {
      seg.push([t, 'mist']);
      t = mist1;
      s = pick(NEXT.mist);
    } else s = pick(NEXT[s]);
  }
  return seg;
}
const stateAt = (seg, m) => {
  let s = seg[0][1];
  for (const [t, k] of seg) if (t <= m) s = k;
  return s;
};

export function createWeather({ scene, renderer, cam, su, sky, hemi, sunL, cloudU, clouds, water, surfU, bloom, grade, stars, birds, level = "mid" }) {
  const P = { ...PRESET.clear },
    T = { ...PRESET.clear };
  let mode = 'auto',
    cur = 'clear',
    wet = 0,
    clockMin = 720,
    dayKey = '',
    seg = null,
    alt = 30,
    t = 0,
    flash = 0,
    nextStrike = 4,
    strikes = [],
    thunder = [],
    forced = null,
    envOver = 0,
    envDirty = false,
    occT = -1e9;
  const sunDir = new THREE.Vector3(0, 1, 0);

  /* ---- vá shader mây (phủ kín khi u ám), bầu trời (xám + sáng chớp + sương chân trời), nước (gợn mưa + bọt đầu sóng + sương) ---- */
  const CU = { wxOver: { value: 0 } };
  Object.assign(cloudU, CU);
  clouds.material.fragmentShader = clouds.material.fragmentShader
    .replace('uniform float uTime,uCover;', 'uniform float uTime,uCover,wxOver;')
    .replace('float d=smoothstep(uCover,uCover+.32,n);', 'float d=smoothstep(uCover,uCover+.32,n);d=mix(d,.8+.2*smoothstep(uCover-.2,uCover+.4,n),wxOver);')
    .replace('float fade=1.-smoothstep(7000.,27000.,dist);', 'float fade=mix(1.-smoothstep(7000.,27000.,dist),1.-.25*smoothstep(15000.,31000.,dist),wxOver);');
  const SKU = { wxGray: { value: 0 }, wxGrayC: { value: new THREE.Color() }, wxFlash: { value: 0 }, wxHaze: { value: 0 }, wxHazeC: { value: new THREE.Color() } };
  Object.assign(sky.material.uniforms, SKU);
  sky.material.fragmentShader =
    'uniform float wxGray,wxFlash,wxHaze;uniform vec3 wxGrayC,wxHazeC;\n' +
    sky.material.fragmentShader.replace(
      'retColor*=skyK;',
      `retColor*=skyK;{vec3 dd=normalize(vWorldPosition-cameraPosition);
 retColor=mix(retColor,wxGrayC*(.75+.35*smoothstep(-.1,.6,dd.y)),wxGray);
 retColor+=vec3(.55,.6,.85)*wxFlash*(.4+.6*smoothstep(-.1,.5,dd.y));
 retColor=mix(retColor,wxHazeC,wxHaze*exp(-max(dd.y,0.)*22.));}`,
    );
  const WU = water.material.uniforms;
  Object.assign(WU, WXU, { wxCap: { value: 0 }, wxCapC: { value: new THREE.Color(1, 1, 1) } });
  water.material.fog = true; // chỉ sương thấp (không sương xa mặc định)
  water.material.userData.wxHFOnly = true;
  water.material.fragmentShader = water.material.fragmentShader
    .replace('uniform vec3 waterColor;', 'uniform vec3 waterColor;uniform float wxCap;uniform vec3 wxCapC;')
    .replace(
      'vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) * mix(.55,1.,shK) * (1.-.6*hcK) + vec3(gn.x/gn.y,0.,gn.z/gn.y)*2.2 );',
      `vec3 surfaceNormal = normalize( noise.xzy * vec3( 1.5, 1.0, 1.5 ) * mix(.55,1.,shK) * (1.-.6*hcK) + vec3(gn.x/gn.y,0.,gn.z/gn.y)*2.2 );
      if(wxRain>.01){float rf=1.-smoothstep(15.,60.,distance(worldPosition.xyz,eye));vec2 rr=wxRipple(worldPosition.xz,wxT)*wxRain*rf;surfaceNormal=normalize(surfaceNormal+vec3(rr.x,0.,rr.y)*1.6);}`,
    )
    .replace(
      'vec3 outgoingLight = albedo;',
      `vec3 outgoingLight = albedo;
      if(wxCap>.01){float sl=1.-normalize(gN).y;float fn=wxN(worldPosition.xz*.09+wxT*.05)*.6+wxN(worldPosition.xz*.37-wxT*.08)*.4;
       float cap=wxCap*smoothstep(.07,.16,sl*(.5+.9*fn))*smoothstep(.55,.78,fn)*shK;
       float streak=wxCap*.16*smoothstep(.68,.85,wxN(vec2(dot(worldPosition.xz,vec2(.8,.6))*.05,dot(worldPosition.xz,vec2(-.6,.8))*.6)+wxT*.02))*shK;
       outgoingLight=mix(outgoingLight,wxCapC,clamp(cap+streak,0.,.85));}`,
    );
  // nhiễu / gợn / đồng phục wx*: do weatherhook chèn (nước có fog_fragment -> nhận WX_GLSL)
  if (!water.material.fragmentShader.includes('wxRipple(worldPosition') || !water.material.fragmentShader.includes('cap+streak')) console.warn('[thời tiết] không vá được shader nước');
  water.material.needsUpdate = true;

  /* ---- hiệu ứng ---- */
  const occ = createOccluder(renderer, scene);
  let dropN = level == 'low' ? 9000 : 26000;
  const rain = createRain(scene, dropN),
    splash = createSplash(scene, level == 'low' ? 900 : 2600),
    drips = createDrips(scene),
    bolt = createBolt(scene),
    bow = createRainbow(scene);
  moving(bow.mesh);
  const WIND_DIR = new THREE.Vector2(1, 0.45).normalize();

  /* ---- nền (từ setSun) ---- */
  const B = {
      exposure: renderer.toneMappingExposure,
      hemiI: hemi.intensity,
      hemiC: hemi.color.clone(),
      sunI: sunL.intensity,
      sunC: sunL.color.clone(),
      fogC: scene.fog.color.clone(),
      lit: cloudU.uLit.value.clone(),
      shade: cloudU.uShade.value.clone(),
      skyK: su.skyK.value,
      turb: su.turbidity.value,
      bloomS: bloom.strength,
      warm: grade.uniforms.warm.value,
      wc: WU.waterColor.value.clone(),
      sc: WU.sunColor.value.clone(),
      surf: surfU.col.value.clone(),
      stars: stars.material.opacity,
    },
    B0 = {
      fogD: scene.fog.density,
      cover: cloudU.uCover.value,
      sat: grade.uniforms.sat.value,
      con: grade.uniforms.con.value,
      gAmp: WU.gAmp.value,
      dist: WU.distortionScale.value,
      size: WU.size.value,
    };
  function onSun(a, v) {
    alt = a;
    sunDir.copy(v);
    B.exposure = renderer.toneMappingExposure;
    B.hemiI = hemi.intensity;
    B.hemiC.copy(hemi.color);
    B.sunI = sunL.intensity;
    B.sunC.copy(sunL.color);
    B.fogC.copy(scene.fog.color);
    B.lit.copy(cloudU.uLit.value);
    B.shade.copy(cloudU.uShade.value);
    B.skyK = su.skyK.value;
    B.turb = su.turbidity.value;
    B.bloomS = bloom.strength;
    B.warm = grade.uniforms.warm.value;
    B.wc.copy(WU.waterColor.value);
    B.sc.copy(WU.sunColor.value);
    B.surf.copy(surfU.col.value);
    B.stars = stars.material.opacity;
    apply();
  }

  const tc = new THREE.Color(),
    gray = new THREE.Color();
  const lum = (c) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
  /** Ghi đè toàn cảnh = nền × thời tiết */
  function apply() {
    const over = P.cover,
      dark = P.dark,
      F = flash,
      day = ss(alt, -4, 8);
    const sunMul = 1 - 0.93 * Math.pow(ss(over, 0.25, 1), 1.2);
    // ánh sáng: mặt trời tắt dần sau mây; trời (bán cầu) xám lại, sáng hơn chút khi mây mỏng (tán xạ), tối khi mây dày
    sunL.intensity = B.sunI * sunMul;
    hemi.intensity = B.hemiI * (1 + 0.35 * over - 0.55 * dark) + F * (0.6 + 1.6 * (1 - day));
    gray.setScalar(lum(B.hemiC));
    hemi.color.copy(B.hemiC).lerp(gray, over * 0.75);
    renderer.toneMappingExposure = B.exposure * (1 - 0.3 * dark) * (1 + 0.15 * F);
    // sương xa: dày lên khi mưa (màn mưa), xám
    const m = mistK();
    scene.fog.density = B0.fogD * (1 + 0.8 * over + 1.6 * P.rain + 1.2 * P.storm + 1.5 * m);
    gray.setScalar(lum(B.fogC) * (0.48 - 0.38 * dark));
    tc.setRGB(0.92, 0.97, 1.05);
    gray.multiply(tc);
    scene.fog.color.copy(B.fogC).lerp(gray, ss(over, 0.2, 0.9) * 0.9);
    scene.fog.color.r += F * 0.25;
    scene.fog.color.g += F * 0.27;
    scene.fog.color.b += F * 0.35;
    // mây: phủ dày, xám tối khi giông; chớp sáng trong mây
    cloudU.uCover.value = lerp(B0.cover + 0.1, 0.12, over);
    CU.wxOver.value = ss(over, 0.55, 1);
    gray.setScalar(lum(B.lit));
    cloudU.uLit.value.copy(B.lit).lerp(gray, over * 0.8).multiplyScalar(1 - 0.84 * dark);
    gray.setScalar(lum(B.shade));
    cloudU.uShade.value.copy(B.shade).lerp(gray, over * 0.8).multiplyScalar(1 - 0.75 * dark);
    cloudU.uLit.value.r += F * 1.6;
    cloudU.uLit.value.g += F * 1.7;
    cloudU.uLit.value.b += F * 2.1;
    // bầu trời
    su.skyK.value = B.skyK * (1 - 0.45 * dark);
    su.turbidity.value = B.turb + 6 * over;
    SKU.wxGray.value = ss(over, 0.3, 1) * 0.9;
    SKU.wxGrayC.value.copy(scene.fog.color).multiplyScalar(0.95);
    SKU.wxFlash.value = F;
    stars.material.opacity = B.stars * (1 - ss(over, 0.3, 0.8));
    bloom.strength = B.bloomS + F * 0.4;
    grade.uniforms.sat.value = B0.sat * (1 - 0.32 * over) * (1 - 0.1 * m);
    grade.uniforms.con.value = B0.con * (1 - 0.06 * over - 0.08 * m);
    grade.uniforms.warm.value = B.warm * (1 - over);
    // nước: không lấp lánh khi u ám, xám xanh; sóng to + bọt đầu sóng khi giông
    WU.sunColor.value.copy(B.sc).multiplyScalar(sunMul);
    tc.setRGB(0.03, 0.06, 0.065).multiplyScalar(0.5 + 0.5 * day);
    WU.waterColor.value.copy(B.wc).lerp(tc, over * 0.6);
    WU.gAmp.value = B0.gAmp * (1 + 0.3 * P.wind + 1.0 * P.storm);
    WU.distortionScale.value = B0.dist * (1 + 0.8 * P.storm + 0.3 * P.wind);
    WU.wxCap.value = ss(P.wind, 0.5, 1) * 0.9;
    WU.wxCapC.value.setRGB(0.85, 0.88, 0.9).multiplyScalar((0.15 + 0.85 * day) * (0.4 + 0.6 * (B.hemiI / 0.8)) * (1 - 0.4 * dark) + F);
    surfU.col.value.copy(B.surf).multiplyScalar(1 - 0.45 * dark);
    // sương thấp ôm thung lũng + mặt biển; màu = nắng sớm tán xạ + trời
    const hfDen = 0.05 * m;
    WXU.wxHF.value.set(hfDen, 0.11, lerp(-2, 4, ss(alt, 0, 20)), m > 0.001 ? 1 : 0);
    tc.copy(B.sunC).multiplyScalar(B.sunI * sunMul * 0.06);
    gray.setScalar(lum(B.fogC));
    WXU.wxHFC.value.copy(B.fogC).lerp(gray, 0.78).multiplyScalar(0.85).add(tc);
    SKU.wxHaze.value = m * 0.85;
    SKU.wxHazeC.value.copy(WXU.wxHFC.value);
    // vật liệu ướt + gió
    WXU.wxWet.value = wet;
    WXU.wxPud.value = ss(wet, 0.35, 0.9);
    WXU.wxRain.value = P.rain;
    // cầu vồng: ngược phía mặt trời, chỉ khi mặt trời thấp (< 42°) và có nắng
    const bk = P.bow * ss(alt, -0.5, 3) * (1 - ss(alt, 36, 42)) * sunMul;
    bow.U.uK.value = bk * 0.55;
    bow.U.anti.value.copy(sunDir).negate().normalize();
    bow.U.uCol.value.copy(B.sunC).multiplyScalar(Math.min(B.sunI, 3.2) / 3.2);
    bow.mesh.visible = bk > 0.003;
    if (Math.abs(over - envOver) > 0.04) {
      envOver = over;
      envDirty = true;
    }
  }
  /** sương: dày lúc rạng sáng, tan dần khi mặt trời lên cao */
  const mistK = () => P.mist * (0.22 + 0.78 * (1 - ss(alt, 4, 22)));

  /* ---- chọn trạng thái ---- */
  function target(name, instant = false) {
    cur = name;
    Object.assign(T, PRESET[name]);
    if (instant) {
      Object.assign(P, T);
      wet = T.wet;
    }
  }
  function autoPick() {
    const now = new Date();
    const k = dayKey || now.getFullYear() + ':' + (Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5) || 1);
    if (!seg || seg.key != k) {
      const [y, d] = k.split(':').map(Number);
      seg = forecast(y, d);
      seg.key = k;
    }
    return stateAt(seg, clockMin);
  }
  function set(name, opt = {}) {
    if (name != 'auto' && !PRESET[name]) name = 'auto';
    mode = name;
    target(name == 'auto' ? autoPick() : name, opt.instant);
    apply();
    return mode;
  }
  /** Giờ (phút, giờ mặt trời của trang) + ngày đang chọn: chế độ Tự động đổi thời tiết theo lịch */
  let clocked = false;
  function clock(min, day, year) {
    clockMin = min;
    const k = (year || new Date().getFullYear()) + ':' + day;
    if (k != dayKey) {
      dayKey = k;
      seg = null;
    }
    if (mode == 'auto') {
      const s = autoPick();
      if (s != cur || !clocked) target(s, !clocked);
    }
    clocked = true;
  }

  /* ---- chớp ---- */
  function lightning(dt) {
    if (P.storm > 0.35) {
      nextStrike -= dt * P.storm;
      if (nextStrike < 0) {
        nextStrike = 2.5 + Math.random() * 9;
        const a = forced ? forced.a : Math.random() * Math.PI * 2,
          d = forced ? forced.d : 700 + Math.random() * 4300,
          x = cam.position.x + Math.cos(a) * d,
          z = cam.position.z + Math.sin(a) * d;
        const ground = forced ? true : Math.random() < 0.6;
        forced = null;
        let dist = d;
        if (ground) dist = bolt.strike(x, z, cam);
        // chuỗi xung sáng: tia chính + 1–3 tia lặp lại
        const pulses = [];
        let tt = 0;
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i <= n; i++) {
          pulses.push([tt, i ? 0.5 + Math.random() * 0.5 : 1]);
          tt += 0.06 + Math.random() * 0.12;
        }
        const k = (ground ? 1 : 0.55) * (0.5 + 0.5 * Math.min(1, 2500 / dist));
        strikes.push({ t0: t, pulses, k, ground, end: tt + 0.25 });
        thunder.push({ at: performance.now() / 1000 + dist / 343, dist, k: Math.min(1, k * 1.2) });
      }
    }
    let f = 0,
      bk = 0;
    strikes = strikes.filter((s) => t - s.t0 < s.end);
    for (const s of strikes) {
      const lt = t - s.t0;
      for (const [p0, a] of s.pulses) {
        const x = lt - p0;
        if (x >= 0) {
          const e = Math.exp(-x * 22) * a * s.k;
          f = Math.max(f, e);
          if (s.ground) bk = Math.max(bk, Math.exp(-x * 14) * a);
        }
      }
    }
    flash = f;
    bolt.set(bk);
  }

  /* ---- mỗi khung hình ---- */
  let gust = 0;
  function update(dt) {
    t += dt;
    const k = 1 - Math.exp(-dt / 15);
    for (const key of KEYS) {
      if (key == 'wet') continue;
      let goal = T[key];
      if (key == 'rain') goal *= ss(P.cover, 0.6, 0.92); // mưa chỉ đến khi mây đã kéo kín
      P[key] += (goal - P[key]) * (key == 'rain' && goal < P[key] ? k * 1.6 : k);
    }
    // đất ướt nhanh khi mưa, khô chậm
    const wg = P.rain > 0.05 ? 1 : T.wet;
    wet += (wg - wet) * (1 - Math.exp(-dt / (wet < wg ? 25 / Math.max(0.3, P.rain) : 90)));
    lightning(dt);
    // gió giật
    gust = 0.7 + 0.3 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1.3) + 0.25 * Math.max(0, Math.sin(t * 0.9 + Math.sin(t * 0.21) * 3));
    WXU.wxWind.value = 1 + (1.1 * P.wind + 2.6 * P.storm) * gust;
    apply();
    // bản đồ che mưa: khi có mưa / đất ướt, dựng lại khi máy quay đi xa tâm
    const need = P.rain > 0.01 || wet > 0.01;
    if (need) {
      const c = cam.position,
        far = !occ.st.ok || Math.max(Math.abs(c.x - occ.st.cx), Math.abs(c.z - occ.st.cz)) > occ.span * 0.28;
      if (far && t - occT > 1) {
        occT = t;
        occ.render(c.x, c.z, Math.max(c.y, 0) + 300);

      }
    }
    if (occ.poll()) drips.set(occ.eaves());
    // mưa quanh máy quay
    const R = rain.U,
      wv = (1.2 + 3 * P.wind + 6 * P.storm) * gust;
    R.uCam.value.copy(cam.position);
    R.uT.value = t % 2000;
    R.uK.value = P.rain;
    R.uVel.value.set(WIND_DIR.x * wv, 0, WIND_DIR.y * wv);
    R.uSp.value = 8.5 + 1.5 * P.storm;
    R.uCol.value.copy(hemi.color).multiplyScalar(0.18 + hemi.intensity * 0.9).addScalar(flash * 0.8);
    R.uA.value = 0.22 + 0.12 * P.storm;
    rain.mesh.visible = P.rain > 0.004;
    const S = splash.U;
    S.uCam.value.copy(cam.position);
    S.uT.value = t % 2000;
    S.uK.value = P.rain;
    S.uCol.value.copy(R.uCol.value).multiplyScalar(1.3);
    splash.mesh.visible = P.rain > 0.02 && occ.st.ok;
    drips.U.uT.value = t % 2000;
    drips.U.uK.value = Math.max(P.rain * 1.5, ss(wet, 0.3, 1) * 0.35);
    drips.U.uCol.value.copy(R.uCol.value).multiplyScalar(1.4);
    drips.mesh.visible = drips.U.uK.value > 0.01 && occ.st.cpu;
    bow.mesh.position.copy(cam.position);
    // hải âu trú mưa
    if (birds && birds.gulls) birds.gulls.visible = P.rain < 0.35 && P.storm < 0.3;
  }

  /** Âm thanh: mưa (ngoài trời / trên mái / trong nhà-hầm), gió, sấm (trễ theo khoảng cách) */
  function audio() {
    const c = cam.position,
      h = occ.st.ok ? occ.at(c.x, c.z) : null,
      above = h == null ? -1 : h - c.y;
    const roof = above > 0.3 && above < 14 ? 1 : 0,
      deep = above >= 14 ? 1 : 0;
    const now = performance.now() / 1000,
      due = thunder.filter((e) => e.at - now < 0.05);
    thunder = thunder.filter((e) => e.at - now >= 0.05);
    return { rain: P.rain, wind: Math.min(1, 0.6 * P.wind + 0.6 * P.storm) * gust, roof, deep, storm: P.storm, thunder: due };
  }

  set('auto');
  return {
    set,
    clock,
    onSun,
    update,
    audio,
    get mode() {
      return mode;
    },
    get state() {
      return cur;
    },
    get params() {
      return { ...P, wet, flash, mist: mistK() };
    },
    /** cần làm mới ánh sáng môi trường (PMREM) */
    takeEnvDirty() {
      const d = envDirty;
      envDirty = false;
      return d;
    },
    setLevel(q) {
      const n = q == 'low' ? 9000 : 26000;
      if (n != dropN) {
        dropN = n;
        rain.setCount(n);
      }
    },
    forecast: () => (autoPick(), seg),
    /** debug: đánh chớp ngay (a: hướng rad theo x/z, d: khoảng cách m) */
    strike(a, d) {
      if (a != null) forced = { a, d: d || 1500 };
      nextStrike = 0;
    },
    occ,
    /** gọi khi cả cảnh đã nạp: biên dịch trước phần vẽ mưa cần */
    prepare: occ.prepare,
    renderer,
  };
}

