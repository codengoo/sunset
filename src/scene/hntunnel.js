/* Hầm đi bộ dưới đáy biển: Hòn Ngọc <-> mạng hầm đảo chính (hình học tuyến: hnroute.js). Đầu đảo chính là hầm nhánh nối
 *  vào vách hầm ga cáp treo (ngã ba có vòng đá cuốn + biển chỉ hướng hai chiều), không còn cửa riêng trên mặt đất.
 *  - Ống hầm: vách / vòm Rock Face 03 ẩm (vệt nước rỉ dọc vách, chân tường ướt sẫm, vệt vôi trắng nơi nước thấm trên vòm,
 *    bóng loáng khi có đèn), sàn + bậc Grey Stone Path lát kín, vũng nước đọng, giọt nước nhỏ từ vòm (gợn tròn khi rơi).
 *  - Cửa vòm Hòn Ngọc đá sa thạch (Sandstone Blocks 05); vòng đá cuốn ở ngã ba đá đẽo (Medieval Blocks 02, như các ngã ba
 *    hầm chính); biển chỉ hướng men trắng chữ xanh trên khung sắt gỉ (Rusty Metal 02).
 *  - Rãnh hở Hòn Ngọc: tường chắn + gờ lan can (Large Sandstone Blocks 01); lối phiến đá ra chiếu nghỉ quán (natstone.js).
 *  - Đèn bão Lantern 01 (Poly Haven, CC0) trên giá sắt gỉ (Rusty Metal 02) mỗi ~9 m so le hai bên; ánh đèn tính trong shader
 *    (12 đèn gần máy quay nhất), có phản quang trên mặt ướt.
 *  - Va chạm: vách hai bên, tường rãnh, gờ trên cửa; vùng sàn / trần riêng (dry: không bị coi là biển dù dưới mực nước).
 *  - Hiệu năng: ống hầm chia khúc ~40 m; ngoài hầm chỉ khúc 14 m sát cửa Hòn Ngọc / khúc hầm nhánh nối (khi ở gần ngã ba)
 *    được vẽ; đèn bão không dùng transmission, trong hầm vùng ngoài trời chỉ vẽ khi lọt qua cửa (registerPortal); cửa Hòn
 *    Ngọc và hầm nhánh nối là hai vùng registerRegion (biển chỉ hướng là chi tiết gần).
 *  - Mặt biển (y≈0) ẩn khi đi sâu trong hầm (không nhìn thấy biển qua cửa nào sau khúc rẽ) — mặt phẳng nước không cắt ngang
 *    lòng cầu thang dưới mực nước, và đỡ lượt vẽ phản chiếu. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAB_T_HN, HN, HN_ARCH, HN_BOX, HN_HW as HW, HN_J, HN_J_LAMP, HN_LINK_HN, HN_PH, HN_PORTALS, HN_STAIRS, HN_TUBE, HN_T_HIDE, HN_WALL_H as WALL_H, hnAt, hnF, hnFref, hnNear, hnSlope } from './hnroute.js';
import { CAB, cabAt, cabF } from './cableroute.js';
import { ISLETS, TERRAIN_HOLES, hAt, isletH, meshH } from './terrain.js';
import { stoneLook } from './paths.js';
import { natStoneMat, roughSlab, stepSlabs, stoneTint } from './natstone.js';
import { loadModels, matte, pbrMat } from './props.js';
import { mulberry32, rngKit } from './rng.js';
import { fbm } from './util.js';
import { registerPortal, registerRegion } from './regions.js';

const ARCH = HN_ARCH,
  CP = HN.pts,
  [T0, T1] = HN_TUBE,
  NL = 12; // số đèn đưa vào shader (gần máy quay nhất)
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---------------- ánh đèn hầm + mặt ẩm (chèn vào shader vật liệu chuẩn) ---------------- */
export const HN_U = {
  uHL: { value: Array.from({ length: NL }, () => new THREE.Vector3(0, -999, 0)) },
  uHLc: { value: new THREE.Color(1, 0.64, 0.33) },
  uHT: { value: 0 },
};
const PH = HN_PORTALS.map((p) => new THREE.Vector3(p.x, p.y, p.z));
/** nghiêng ngang sát ngã ba: sàn / vách đầu ống theo dốc dọc hầm cáp (lệch ngang l của ống này = side·dọc hầm cáp), tắt dần trong 5 m */
const ROLL = HN_J.sC * HN_J.side;
const rollK = (t) => sm(HN.L - 5.5, HN.L - 1.2, t);
const rollY = (t, l) => ROLL * l * rollK(t);
const f3 = (v) => v.toFixed(2);
/** wet: 'wall' (vách / vòm, cần thuộc tính aH = cao trên sàn), 'floor', null; ins: tắt dần ánh sáng trời theo khoảng cách tới cửa */
function hnLight(mat, { wet = null, ins = true, spec = 1 } = {}) {
  const ob = mat.onBeforeCompile,
    ck = mat.customProgramCacheKey;
  mat.onBeforeCompile = (sh, r) => {
    if (ob) ob.call(mat, sh, r);
    sh.uniforms.uHL = HN_U.uHL;
    sh.uniforms.uHLc = HN_U.uHLc;
    sh.uniforms.uHT = HN_U.uHT;
    const wall = wet == 'wall';
    sh.vertexShader =
      'varying vec3 vHW;' +
      (wall ? 'attribute float aH;varying float vH;' : '') +
      '\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{vec4 hw=vec4(transformed,1.);
#ifdef USE_INSTANCING
hw=instanceMatrix*hw;
#endif
vHW=(modelMatrix*hw).xyz;${wall ? 'vH=aH;' : ''}}`,
      );
    const insE = ins ? `smoothstep(2.,9.,distance(vHW,vec3(${f3(PH[0].x)},${f3(PH[0].y)},${f3(PH[0].z)})))` : '0.';
    const wetE = !wet
      ? ''
      : `{vec3 q=vHW;float n1=hnN(vec3(q.x*1.7,q.y*.16,q.z*1.7)),n2=hnN(vec3(q.x*.55+7.,q.y*.07,q.z*.55-3.));
float streak=smoothstep(.58,.78,n1*.65+n2*.5);
${
  wall
    ? `float low=1.-smoothstep(.05,.9,vH);float top=smoothstep(2.6,3.6,vH);
float trick=smoothstep(.75,.95,fract(q.y*.45-uHT*.35+n1*3.))*streak;
float wk=clamp(streak*.9+low*.8+.25,0.,1.);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.5,.52,.53),wk*.8);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.7,.64),top*streak*.55);
roughnessFactor=mix(roughnessFactor,.1,clamp(wk*.95+trick*.5,0.,1.));`
    : `float pud=smoothstep(.58,.72,hnN(vec3(q.x*.9,0.,q.z*.9))*.7+n2*.45);float wk=clamp(.35+pud*.65,0.,1.);
diffuseColor.rgb*=mix(1.,.62,wk);roughnessFactor=mix(roughnessFactor,.14,wk*.85);`
}}`;
    sh.fragmentShader =
      `varying vec3 vHW;uniform vec3 uHL[${NL}];uniform vec3 uHLc;uniform float uHT;${wall ? 'varying float vH;' : ''}
float hnH(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float hnN(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(hnH(i),hnH(i+vec3(1,0,0)),f.x),mix(hnH(i+vec3(0,1,0)),hnH(i+vec3(1,1,0)),f.x),f.y),
mix(mix(hnH(i+vec3(0,0,1)),hnH(i+vec3(1,0,1)),f.x),mix(hnH(i+vec3(0,1,1)),hnH(i+vec3(1,1,1)),f.x),f.y),f.z);}\n` +
      sh.fragmentShader
        .replace('#include <lights_physical_fragment>', wetE + '\n#include <lights_physical_fragment>')
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
{float ins=${insE};
reflectedLight.indirectDiffuse*=1.-.93*ins;reflectedLight.indirectSpecular*=1.-.9*ins;reflectedLight.directDiffuse*=1.-.85*ins;reflectedLight.directSpecular*=1.-.85*ins;
vec3 acc=vec3(0.),sp=vec3(0.);vec3 V=normalize(vViewPosition);float gl=1.-roughnessFactor;float pw=mix(6.,180.,gl*gl);
for(int i=0;i<${NL};i++){vec3 d=uHL[i]-vHW;float l2=dot(d,d);if(l2>900.)continue;vec3 ld=normalize((viewMatrix*vec4(d,0.)).xyz);float at=1./(1.+l2*.45);
float nd=max(dot(ld,normal),0.);acc+=(nd*.8+.2)*at;sp+=pow(max(dot(normal,normalize(ld+V)),0.),pw)*nd*at;}
reflectedLight.directDiffuse+=diffuseColor.rgb*uHLc*acc*2.2;reflectedLight.directSpecular+=uHLc*sp*gl*gl*${f3(3.2 * spec)};}`,
        );
  };
  mat.customProgramCacheKey = () => (ck ? ck.call(mat) : '') + 'hn' + wet + ins + spec;
  mat.needsUpdate = true;
  return mat;
}

/** Mặt cắt vòm (ngang, cao so với sàn chuẩn): chân phải -> vòm -> chân trái */
function profile() {
  const P = [
    [HW, -0.45],
    [HW, 1.1],
    [HW, WALL_H],
  ];
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    P.push([Math.cos(a) * HW, WALL_H + Math.sin(a) * HW]);
  }
  P.push([-HW, WALL_H], [-HW, 1.1], [-HW, -0.45]);
  return P;
}
/** Vòng đá cuốn quanh lỗ vòm (cục bộ: x ngang, y lên, z dọc trục) + đá khoá; flush: mặt trong khối chân vòm nằm ngoài mép lỗ
 *  (ở ngã ba khối đá thò sang lòng ống kia — không được lòi vào trong vách ống) */
function archRing(K, flush = false) {
  const ring = [];
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI,
      r = HW + 0.32,
      b = new THREE.BoxGeometry(0.5 + K.r(-0.03, 0.03), i == 5 ? 0.85 : 0.62, 0.44);
    b.rotateZ(a - Math.PI / 2);
    b.translate(Math.cos(a) * r, WALL_H + Math.sin(a) * r + (i == 5 ? 0.08 : 0), i == 5 ? 0.06 : 0);
    ring.push(nonIdx(b));
  }
  for (const sd of [-1, 1])
    for (let h = 0; h < WALL_H - 0.2; h += 0.62) {
      const w = 0.42 + (Math.round(h / 0.62) % 2) * 0.16,
        b = new THREE.BoxGeometry(w, 0.58, 0.44);
      b.translate(sd * (flush ? HW + 0.015 + w / 2 : HW + 0.25), h + 0.29, 0);
      ring.push(nonIdx(b));
    }
  return mergeGeometries(ring);
}

/** Độ cao mặt lưới địa hình nhìn thấy: cao nhất của hAt / lưới đảo chính (meshH) / lưới tam giác Hòn Ngọc
 *  (PlaneGeometry seg x seg, chéo ô b–d như terrain.gridH) */
const SW = ISLETS.find((I) => I.id == 'sw');
const SW_S = (SW.r * 2.4) / SW.seg,
  SW_X0 = SW.x - SW.r * 1.2,
  SW_Z0 = SW.z - SW.r * 1.2;
function isletMeshH(x, z) {
  const fx = (x - SW_X0) / SW_S,
    fz = (z - SW_Z0) / SW_S,
    i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= SW.seg || j >= SW.seg) return -99;
  const u = fx - i,
    v = fz - j,
    H = (a, b) => isletH(SW, SW_X0 + (i + a) * SW_S, SW_Z0 + (j + b) * SW_S),
    ha = H(0, 0),
    hb = H(0, 1),
    hc = H(1, 1),
    hd = H(1, 0);
  return u + v <= 1 ? ha + (hd - ha) * u + (hb - ha) * v : hc + (hb - hc) * (1 - u) + (hd - hc) * (1 - v);
}
function visGround(x, z) {
  return Math.max(hAt(x, z), meshH(x, z), isletMeshH(x, z));
}

/* ---------------- biển chỉ hướng ở ngã ba (men trắng, viền + chữ xanh lam, mũi tên) ---------------- */
/** vẽ biển: rows = [{ text, sub, dir: -1 trái / 1 phải / 0 không mũi tên }] */
function signTexture(rows, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d'),
    blue = '#1d3f73',
    font = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';
  // men trắng ngà, ố nhẹ ở mép, viền xanh
  g.fillStyle = '#efece2';
  g.fillRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.62);
  gr.addColorStop(0, 'rgba(0,0,0,0)');
  gr.addColorStop(1, 'rgba(90,70,40,.22)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  const b = h * 0.05;
  g.strokeStyle = blue;
  g.lineWidth = b * 0.7;
  g.strokeRect(b, b, w - 2 * b, h - 2 * b);
  const rh = (h - 4 * b) / rows.length;
  rows.forEach((r, i) => {
    const y0 = 2 * b + i * rh,
      cy = y0 + rh * (r.sub ? 0.4 : 0.5),
      aw = rh * 0.62;
    if (i) {
      g.fillStyle = blue;
      g.fillRect(2 * b, y0 - b * 0.15, w - 4 * b, b * 0.3);
    }
    // mũi tên
    if (r.dir) {
      const ax = r.dir < 0 ? 2.4 * b + aw * 0.5 : w - 2.4 * b - aw * 0.5,
        s = r.dir;
      g.fillStyle = blue;
      g.beginPath();
      g.moveTo(ax + s * aw * 0.5, cy);
      g.lineTo(ax + s * aw * 0.02, cy - aw * 0.42);
      g.lineTo(ax + s * aw * 0.02, cy - aw * 0.16);
      g.lineTo(ax - s * aw * 0.5, cy - aw * 0.16);
      g.lineTo(ax - s * aw * 0.5, cy + aw * 0.16);
      g.lineTo(ax + s * aw * 0.02, cy + aw * 0.16);
      g.lineTo(ax + s * aw * 0.02, cy + aw * 0.42);
      g.closePath();
      g.fill();
    }
    const tx = w / 2 + (r.dir ? -r.dir * aw * 0.45 : 0);
    g.fillStyle = blue;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${Math.round(rh * (r.sub ? 0.4 : 0.44))}px ${font}`;
    g.fillText(r.text, tx, cy, w - 4 * b - (r.dir ? aw * 1.3 : 0));
    if (r.sub) {
      g.font = `500 ${Math.round(rh * 0.2)}px ${font}`;
      g.fillText(r.sub, tx, y0 + rh * 0.8, w - 4 * b - (r.dir ? aw * 1.3 : 0));
    }
  });
  // vết rỉ nhỏ quanh lỗ vít bốn góc
  for (const [x, y] of [
    [b * 2.2, b * 2.2],
    [w - b * 2.2, b * 2.2],
    [b * 2.2, h - b * 2.2],
    [w - b * 2.2, h - b * 2.2],
  ]) {
    const rg = g.createRadialGradient(x, y, 0, x, y, b * 1.4);
    rg.addColorStop(0, 'rgba(70,45,25,.9)');
    rg.addColorStop(0.35, 'rgba(110,70,35,.45)');
    rg.addColorStop(1, 'rgba(110,70,35,0)');
    g.fillStyle = rg;
    g.fillRect(x - b * 1.5, y - b * 1.5, b * 3, b * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Biển ở ngã ba: hai biển "Hòn Ngọc" hai bên lỗ rẽ trên vách hầm ga cáp treo (mũi tên chỉ vào lỗ), một biển trên vách đối diện
 *  (nhìn từ hầm nhánh ra: hướng ga cáp treo / hầm chính - hải đăng). Khung sắt gỉ, gắn phẳng vào vách (vách phẳng quanh lỗ). */
function buildSigns(grp, metalM, texSize) {
  const d = { x: HN_J.dx, z: HN_J.dz },
    mats = [],
    frames = [],
    dist = Math.round(HN.L);
  const plaque = (t, wallSide, rows, w, h) => {
    const c = cabAt(t),
      F = cabF(t),
      // vách phía +d (wallSide = 1, vách có lỗ rẽ) hoặc vách đối diện (-1); mặt biển quay vào lòng hầm cáp
      ox = d.x * wallSide,
      oz = d.z * wallSide,
      x = c.x + ox * (HW - 0.035),
      z = c.z + oz * (HW - 0.035),
      yaw = Math.atan2(-ox, -oz),
      y = F + 1.78;
    const tex = signTexture(rows, texSize >= 1024 ? 1024 : 512, Math.round(((texSize >= 1024 ? 1024 : 512) * h) / w));
    const m = hnLight(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0, envMapIntensity: 0.4 }), { spec: 0.5 });
    mats.push(m);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    pl.position.set(x - ox * 0.026, y, z - oz * 0.026);
    pl.rotation.y = yaw;
    pl.receiveShadow = true;
    grp.add(pl);
    // khung sắt: tấm đế + 4 nẹp viền + 2 vấu bắt vào đá
    const fr = [new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.02).translate(0, 0, 0.01)];
    for (const sy of [-1, 1]) fr.push(new THREE.BoxGeometry(w + 0.07, 0.03, 0.035).translate(0, sy * (h / 2 + 0.02), 0.022));
    for (const sx of [-1, 1]) fr.push(new THREE.BoxGeometry(0.03, h + 0.07, 0.035).translate(sx * (w / 2 + 0.02), 0, 0.022));
    for (const sx of [-1, 1]) fr.push(new THREE.BoxGeometry(0.06, 0.12, 0.05).translate(sx * (w / 2 - 0.12), h / 2 + 0.06, 0.0));
    for (const g of fr) {
      g.rotateY(yaw);
      g.translate(x, y, z);
      frames.push(nonIdx(g));
    }
  };
  // hướng phải của người đứng nhìn vào biển (nhìn theo -mặt biển): right = (-fz, fx) với f = hướng nhìn
  const rightOf = (fx, fz) => ({ x: -fz, z: fx });
  const tC = { x: HN_J.tx, z: HN_J.tz }; // chiều t hầm cáp: về phía ga cáp treo
  for (const s of [-1, 1]) {
    const t = CAB_T_HN + s * (HW + 0.85),
      r = rightOf(d.x, d.z), // nhìn vào vách có lỗ: hướng nhìn = +d
      toHole = -s, // lỗ ở phía t giảm (s = 1) / tăng (s = -1)
      dir = Math.sign((r.x * tC.x + r.z * tC.z) * toHole);
    plaque(t, 1, [{ text: 'Hòn Ngọc', sub: `Hầm dưới biển · ${dist} m`, dir }], 0.86, 0.43);
  }
  {
    const r = rightOf(-d.x, -d.z), // từ hầm nhánh nhìn ra vách đối diện: hướng nhìn = -d
      st = Math.sign(r.x * tC.x + r.z * tC.z);
    plaque(
      CAB_T_HN,
      -1,
      [
        { text: 'Ga cáp treo', dir: st },
        { text: 'Hầm chính · Ga Hoàng Hôn', dir: -st },
      ],
      1.2,
      0.6,
    );
  }
  const fm = new THREE.Mesh(mergeGeometries(frames), metalM);
  fm.receiveShadow = true;
  grp.add(fm);
  return mats;
}

export function addHnTunnel(scene, { level = 'mid' } = {}) {
  const texSize = level == 'low' ? 512 : 1024,
    K = rngKit(mulberry32(7310)),
    KN = rngKit(mulberry32(7311)),
    root = new THREE.Group(),
    gHN = new THREE.Group(), // cửa + rãnh Hòn Ngọc
    gM = new THREE.Group(), // hầm nhánh nối + ngã ba hầm ga cáp treo (vùng riêng)
    gTube = new THREE.Group(), // các khúc ống hầm
    detailHN = new THREE.Group(),
    detailM = new THREE.Group(),
    segs = [];
  root.name = 'hnTunnel';
  root.add(gHN, gM, gTube);
  gHN.add(detailHN);
  gM.add(detailM);

  /* ---- vật liệu (mỗi bộ phận một texture CC0 riêng) ---- */
  const rockM = hnLight(matte(pbrMat('rock_face_03', texSize, 1, { side: THREE.DoubleSide }), { sat: 0.42, k: 0.86, moss: 0.08, rough: 0.8, env: 0.18 }), { wet: 'wall', spec: 1.5 });
  const floorM = hnLight(stoneLook(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.3 }), texSize, 0.55, 0.35), { wet: 'floor' });
  const mortarM = new THREE.MeshStandardMaterial({ color: 0x1f1c19, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const natM = hnLight(natStoneMat(texSize, { env: 0.3 }), { ins: false, spec: 0.4 });
  const blockM = hnLight(stoneLook(new THREE.MeshStandardMaterial({ color: 0xa49e94, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.3 }), texSize, 0.5, 0.45, 'medieval_blocks_02'), { ins: false, spec: 0.3 });
  const sandM = hnLight(stoneLook(new THREE.MeshStandardMaterial({ color: 0xc9bba3, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.3 }), texSize, 0.45, 0.4, 'sandstone_blocks_05'), { ins: false, spec: 0.3 });
  const wallHM = hnLight(stoneLook(new THREE.MeshStandardMaterial({ color: 0xc6b9a2, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.55 }), texSize, 0.4, 0.5, 'large_sandstone_blocks_01'), { ins: false, spec: 0.3 });
  const metalM = hnLight(matte(pbrMat('rusty_metal_02', 512, 1), { sat: 0.25, k: 0.55, rough: 0.7, env: 0.3 }), { ins: false, spec: 0.5 });
  // vũng nước: phẳng, tối, gần như gương (ánh đèn loé trên mặt nước)
  const pudM = hnLight(new THREE.MeshStandardMaterial({ color: 0x2b2924, roughness: 0.03, metalness: 0, envMapIntensity: 0.35, transparent: true, opacity: 0.55, depthWrite: false }), { spec: 2.2 });
  pudM.polygonOffset = true;
  pudM.polygonOffsetFactor = -2;
  pudM.polygonOffsetUnits = -2;
  const allMats = [rockM, floorM, mortarM, natM, blockM, sandM, wallHM, metalM, pudM];

  const add = (grp, geo, mat, { cast = false, rec = true } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = rec;
    grp.add(m);
    return m;
  };

  /* ================= ống hầm (chia khúc ~40 m) ================= */
  const P = profile(),
    per = [0];
  for (let i = 1; i < P.length; i++) per.push(per[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const rings = CP.filter((p) => p.t > T0 - 0.15 && p.t < T1 + 0.15).map((p) => ({ ...p, F: hnFref(p.t) }));
  const CH = 80, // mẫu mỗi khúc (40 m)
    PE = 28; // khúc ngắn sát mỗi cửa (14 m): chỉ khúc này được vẽ khi đứng ngoài
  const chunks = []; // { mesh(es), t0, t1 }
  // khúc: 14 m sát cửa Hòn Ngọc, các khúc 40 m, rồi hầm nhánh nối (từ 4 m trước đỉnh cầu thang đảo chính) thành khúc riêng
  const iLink = rings.findIndex((p) => p.t > HN.tStairM - 4),
    brk = [0];
  for (let i = PE; i < iLink - 20; i += CH) brk.push(i);
  brk.push(iLink, rings.length - 1);
  for (let bi = 0; bi < brk.length - 1; bi++) {
    if (brk[bi + 1] <= brk[bi]) continue;
    const R = rings.slice(brk[bi], brk[bi + 1] + 1),
      pos = [],
      uv = [],
      aH = [],
      idx = [];
    R.forEach((p, k) => {
      P.forEach(([l, h], i) => {
        const nl = h > WALL_H ? Math.cos(Math.atan2(h - WALL_H, l)) : Math.sign(l),
          nh = h > WALL_H ? Math.sin(Math.atan2(h - WALL_H, l)) : 0,
          edge = Math.max(0, Math.min(1, (p.t - T0) / 2.2, (T1 - p.t) / 2.6)),
          o = Math.max(0, fbm(p.t * 0.45 + i * 0.37 + 17, i * 0.61 + p.t * 0.13) - 0.32) * 0.5 * (h < 0 ? 0.3 : 1) * edge,
          L = l + nl * o;
        pos.push(p.x + p.nx * L, p.F + h + nh * o + rollY(p.t, l), p.z + p.nz * L);
        uv.push(p.t / 2.2, per[i] / 2.2);
        aH.push(h);
      });
      if (k)
        for (let i = 0; i < P.length - 1; i++) {
          const a = (k - 1) * P.length + i,
            b = a + P.length;
          idx.push(a, b, a + 1, a + 1, b, b + 1);
        }
    });
    /* đầu ống trong hầm ga cáp treo: thêm một hàng — phần vòm (cao hơn WALL_H) kéo tới đúng giao tuyến với vòm hầm cáp (hai
     * vòm cùng bán kính, cùng chân vòm: điểm vòm lệch ngang l gặp vòm kia ở khoảng cách |l| tính từ trục hầm cáp, chồng mí 10–20
     * cm). Thiếu hàng này là khe hở trên đỉnh lỗ rẽ nhìn xuyên lên mặt đất. Phần vách (≤ WALL_H) dừng ở hàng cuối. */
    if (bi == brk.length - 2) {
      const p = R[R.length - 1],
        k = R.length;
      P.forEach(([l, h], i) => {
        const b = h > WALL_H + 1e-4 ? Math.max(0, HW - 0.15 - Math.abs(l) + 0.1 + 0.1 * THREE.MathUtils.clamp((1.3 - Math.abs(l)) / 0.4, 0, 1)) : 0;
        pos.push(p.x + p.nx * l - HN_J.dx * b, p.F + h + rollY(p.t, l), p.z + p.nz * l - HN_J.dz * b);
        uv.push((p.t + b) / 2.2, per[i] / 2.2);
        aH.push(h);
      });
      for (let i = 0; i < P.length - 1; i++) {
        const a = (k - 1) * P.length + i,
          b = a + P.length;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aH', new THREE.Float32BufferAttribute(aH, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    const grp = new THREE.Group();
    add(grp, g, rockM);
    // lớp lót liền dưới sàn (vữa tối): không hở khe giữa phiến / bậc
    {
      const up = [],
        ui = [],
        w = HW + 0.05;
      R.forEach((p, k) => {
        let y = 1e9;
        for (let d = -0.5; d <= 0.5; d += 0.1) y = Math.min(y, hnF(p.t + d), hnFref(p.t + d));
        y -= 0.12;
        up.push(p.x - p.nx * w, y + rollY(p.t, -w), p.z - p.nz * w, p.x + p.nx * w, y + rollY(p.t, w), p.z + p.nz * w);
        if (k) ui.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
      });
      const ug = new THREE.BufferGeometry();
      ug.setAttribute('position', new THREE.Float32BufferAttribute(up, 3));
      ug.setIndex(ui);
      ug.computeVertexNormals();
      add(grp, ug, mortarM);
    }
    (R[0].t > HN.tStairM - 5 ? gM : gTube).add(grp);
    chunks.push({ grp, t0: R[0].t, t1: R[R.length - 1].t });
  }
  const chunkOf = (t) => chunks.find((c) => t >= c.t0 - 1e-6 && t <= c.t1 + 1e-6) || chunks[chunks.length - 1];
  // vách va chạm hai bên (mỗi 1 m), từ mặt ngoài tường cửa này tới cửa kia
  for (let k = 2; k < rings.length; k += 2) {
    const a = rings[k - 2],
      b = k + 2 > rings.length - 1 ? { ...hnAt(HN.tJ), t: HN.tJ, F: hnFref(HN.tJ) } : rings[k],
      lo = Math.min(hnF(a.t), hnF(b.t), a.F, b.F);
    for (const sd of [-1, 1]) segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: b.x + b.nx * sd * HW, bz: b.z + b.nz * sd * HW, r: 0.05, top: Math.max(a.F, b.F) + ARCH, bot: lo - 1.2 });
  }

  /* ================= sàn lát + bậc (trong ống: Grey Stone Path; ngoài trời: đá tự nhiên) ================= */
  const floorParts = new Map(), // khúc -> [geo]
    outHN = [];
  const pushFloor = (t, g) => {
    const c = chunkOf(THREE.MathUtils.clamp(t, T0, T1));
    (floorParts.get(c) || floorParts.set(c, []).get(c)).push(nonIdx(g));
  };
  const isStair = (t0, t1) => {
    for (const s of HN_STAIRS.hn.steps) if (s.t0 < t1 && s.t1 > t0) return true;
    for (const s of HN_STAIRS.main.steps) if (s.t0 < t1 && s.t1 > t0) return true;
    for (const s of HN_STAIRS.link.steps) if (s.t0 < t1 && s.t1 > t0) return true;
    return false;
  };
  /** phiến lát: (x,z) tâm, y mặt trên, yaw, rộng w (ngang), sâu d (dọc), dày th */
  const slab = (x, z, y, yaw, w, d, th, slope = 0, roll = 0) => {
    const b = new THREE.BoxGeometry(w, th, d);
    if (slope) b.rotateX(-Math.atan(slope));
    if (roll) b.rotateZ(-Math.atan(roll)); // +x cục bộ = -n
    b.rotateY(yaw + K.r(-0.025, 0.025));
    b.translate(x + K.r(-0.012, 0.012), y - th / 2 + K.r(-0.007, 0.007), z + K.r(-0.012, 0.012));
    return b;
  };
  /* trong ống: các khoảng phẳng lát 4 dải phiến mỗi 0.9 m; các bậc: mỗi bậc 2 khối đá nguyên cắm sâu xuống dưới sàn chuẩn */
  {
    // gom các khoảng phẳng (không chứa bậc) trong [T0 - 0.2, T1 + 0.2] và đoạn rãnh Hòn Ngọc (sàn phẳng ngoài trời)
    const allSteps = [...HN_STAIRS.hn.steps, ...HN_STAIRS.main.steps, ...HN_STAIRS.link.steps].sort((a, b) => a.t0 - b.t0);
    const flats = [];
    let t = 0.05;
    for (const s of allSteps) {
      if (s.t0 > t + 0.05) flats.push([t, s.t0]);
      t = Math.max(t, s.t1);
    }
    // đoạn phẳng / dốc cuối: tới mặt vách hầm ga cáp treo (sàn hầm cáp lát tiếp từ đó)
    flats.push([t, HN.tJ]);
    for (const [a, b] of flats) {
      const n = Math.max(1, Math.round((b - a) / 0.9)),
        d = (b - a) / n;
      for (let i = 0; i < n; i++) {
        const tm = a + (i + 0.5) * d,
          p = hnAt(tm),
          y = hnF(tm),
          yaw = Math.atan2(p.tx, p.tz),
          inside = tm > T0 + 0.3,
          sl = hnSlope(tm),
          rl = ROLL * rollK(tm);
        for (const l of [-1.2, -0.4, 0.4, 1.2]) {
          const x = p.x + p.nx * l,
            z = p.z + p.nz * l;
          if (inside) pushFloor(tm, slab(x, z, y + rollY(tm, l), yaw, 0.79, sl ? Math.hypot(d, d * sl) - 0.03 : d - 0.03, 0.16, sl, rl));
          else {
            // ngoài trời (rãnh Hòn Ngọc): phiến đá tự nhiên dày xuống dưới đất
            const g = roughSlab(0.79 - KN.r(0, 0.03), 0.4, d - KN.r(0.02, 0.05), KN, { tint: stoneTint(KN, 0.66, 0.8), moss: 0.5, wear: 0.15, bump: 0.01, irr: 0.04 });
            g.rotateY(yaw + KN.r(-0.03, 0.03));
            g.translate(x, y + KN.r(-0.01, 0.005), z);
            outHN.push(g);
          }
        }
      }
    }
    // bậc trong ống
    for (const s of allSteps) {
      const tm = (s.t0 + s.t1) / 2,
        p = hnAt(tm),
        yaw = Math.atan2(p.tx, p.tz),
        bot = Math.min(hnFref(s.t0), hnFref(s.t1), s.F) - 0.55,
        th = s.F - bot;
      // hai khối, mép trước bo nhẹ bằng khối mỏng trên cùng; khối chồng mí 2 cm theo chiều dọc (bậc trên đường cong)
      for (const [l, w] of [
        [-0.8, 1.58],
        [0.8, 1.58],
      ]) {
        const g = slab(p.x + p.nx * l, p.z + p.nz * l, s.F, yaw, w, s.t1 - s.t0 + 0.05, th);
        pushFloor(tm, g);
      }
    }
  }
  for (const [c, parts] of floorParts) add(c.grp, mergeGeometries(parts), floorM);

  /* ================= vũng nước trên các khoảng phẳng trong ống ================= */
  const puddles = [];
  {
    const KP = rngKit(mulberry32(911));
    const parts = new Map();
    let tries = 0;
    while (puddles.length < 46 && tries++ < 4000) {
      const t = KP.r(T0 + 4, T1 - 4);
      if (isStair(t - 1.2, t + 1.2)) continue;
      const p = hnAt(t),
        l = KP.r(-1.0, 1.0),
        r = KP.r(0.25, 0.75),
        x = p.x + p.nx * l,
        z = p.z + p.nz * l;
      if (Math.abs(l) + r * 0.7 > HW - 0.1) continue;
      if (puddles.some((q) => Math.hypot(q.x - x, q.z - z) < q.r + r + 0.4)) continue;
      const y = hnF(t) + 0.012;
      // viền không đều: đa giác 20 đỉnh, bán kính dao động, kéo dài theo trục hầm
      const N = 20,
        pos = [x, y, z],
        idx = [],
        ph = KP.r(0, 9),
        ex = KP.r(1.1, 1.7);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2,
          rr = r * (0.78 + 0.32 * fbm(Math.cos(a) * 1.3 + ph, Math.sin(a) * 1.3 - ph)),
          ca = Math.cos(a) * rr * ex,
          sa = Math.sin(a) * rr;
        pos.push(x + p.tx * ca + p.nx * sa, y, z + p.tz * ca + p.nz * sa);
        idx.push(0, 1 + ((i + 1) % N), 1 + i);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) g.setIndex(idx.map((v, i) => (i % 3 == 1 ? idx[i + 1] : i % 3 == 2 ? idx[i - 1] : v)));
      g.computeVertexNormals();
      const c = chunkOf(t);
      (parts.get(c) || parts.set(c, []).get(c)).push(g);
      puddles.push({ x, z, y, r: r * ex, t });
    }
    for (const [c, ps] of parts) add(c.grp, mergeGeometries(ps), pudM);
  }

  /* ================= cửa vòm + rãnh hở ================= */
  const dressedHN = [],
    dressedM = []; // vòng đá cuốn ngã ba hầm ga cáp treo
  /** cửa ở quãng t, hướng ra ngoài s (+1: theo chiều t, -1: ngược) */
  function portal(t, s, mat, grp, dressed) {
    const p = hnAt(t),
      F = hnF(t + s * 0.3),
      ox = p.tx * s,
      oz = p.tz * s,
      rx = oz, // phải = lên × ra
      rz = -ox,
      toW = (X, Z) => ({ x: p.x + rx * X + ox * Z, z: p.z + rz * X + oz * Z }),
      outer = HW + 2.4,
      nat = (X, Z) => {
        const q = toW(X, Z);
        return visGround(q.x, q.z);
      },
      topAt = (X) => Math.max(nat(X, -1.0), nat(X, -0.4), nat(X, 0.1)) + 0.35,
      archMin = F + ARCH + 0.65;
    let top = 0;
    const shape = new THREE.Shape();
    shape.moveTo(-outer, -0.9);
    shape.lineTo(outer, -0.9);
    for (let i = 0; i <= 16; i++) {
      const X = outer - (i / 16) * 2 * outer,
        y = Math.max(topAt(X), Math.abs(X) < HW + 0.9 ? archMin : 0);
      top = Math.max(top, y);
      shape.lineTo(X, y - F);
    }
    shape.closePath();
    const hole = new THREE.Path();
    hole.moveTo(P[0][0], -0.9);
    for (const [l, h] of P.slice(1, -1)) hole.lineTo(l, h);
    hole.lineTo(-HW, -0.9);
    hole.closePath();
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1.1, bevelEnabled: false, curveSegments: 12 });
    g.translate(0, 0, -1.1);
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(rx, 0, rz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(ox, 0, oz)));
    g.translate(p.x, F, p.z);
    g.deleteAttribute('uv');
    add(grp, g, mat, { cast: true });
    const rg = archRing(K);
    rg.rotateY(Math.atan2(ox, oz));
    rg.translate(p.x + ox * 0.12, F, p.z + oz * 0.12);
    dressed.push(rg);
    // từ mặt đồi phía trên cửa không rơi xuống rãnh (chắn trong bề dày tường)
    const a = toW(-outer, -0.6),
      b = toW(outer, -0.6);
    segs.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.1, top: top + 1, bot: F + ARCH + 0.3 });
    return { top };
  }
  portal(HN.tFacHN, -1, sandM, gHN, dressedHN);
  /* ngã ba: vòng đá cuốn trên vách hầm ga cáp treo quanh lỗ rẽ (như các ngã ba hầm chính), chân theo sàn hầm cáp */
  {
    const g = archRing(K, true);
    g.rotateY(Math.atan2(HN_J.dx, HN_J.dz));
    g.translate(HN_J.x + HN_J.dx * (HW - 0.02), HN_J.F, HN_J.z + HN_J.dz * (HW - 0.02));
    dressedM.push(g);
  }

  /** tường chắn hai bên rãnh từ quãng ta tới tb (đỉnh theo mặt đất + gờ lan can); pháp tuyến đặt tay */
  function trenchWalls(ta, tb, mat, grp) {
    const parts = [],
      ts = CP.filter((p) => p.t > ta && p.t < tb);
    ts.unshift({ ...hnAt(ta), t: ta });
    ts.push({ ...hnAt(tb), t: tb });
    for (const sd of [-1, 1]) {
      const pos = [],
        nor = [],
        rows = [];
      for (const p of ts) {
        const nat = (l) => visGround(p.x + p.nx * sd * l, p.z + p.nz * sd * l),
          fl = Math.min(hnF(p.t - 0.3), hnF(p.t + 0.3)),
          top = Math.max(nat(HW + 1.0), nat(HW + 1.4), nat(HW + 0.4), hnF(p.t) + 0.25) + 0.12,
          bot = Math.min(fl - 0.6, nat(HW + 0.4) - 0.6),
          out = Math.min(nat(HW + 0.85), nat(HW + 1.2)) - 0.4;
        rows.push({
          p,
          top,
          sec: [
            [HW, bot],
            [HW, top + 0.7],
            [HW + 0.42, top + 0.7],
            [HW + 0.42, top],
            [HW + 0.85, top],
            [HW + 0.85, Math.min(out, top - 0.1)],
          ],
        });
      }
      const W = (p, l, y) => [p.x + p.nx * sd * l, y, p.z + p.nz * sd * l];
      const quad = (A, B, C, D, n) => {
        for (const v of [A, C, B, B, C, D]) pos.push(...v), nor.push(...n);
      };
      for (let k = 1; k < rows.length; k++) {
        const r0 = rows[k - 1],
          r1 = rows[k];
        for (let i = 0; i < r0.sec.length - 1; i++) {
          const [l0, y0] = r0.sec[i],
            [l1, y1] = r0.sec[i + 1],
            dl = l1 - l0,
            dy = y1 - y0,
            len = Math.hypot(dl, dy) || 1,
            nl = -dy / len,
            ny = dl / len,
            p = r0.p;
          quad(W(r0.p, l0, y0), W(r0.p, l1, y1), W(r1.p, r1.sec[i][0], r1.sec[i][1]), W(r1.p, r1.sec[i + 1][0], r1.sec[i + 1][1]), [p.nx * sd * nl, ny, p.nz * sd * nl]);
        }
        if (k % 2 == 0 || k == rows.length - 1) {
          const a = rows[k % 2 == 0 ? k - 2 : k - 1].p,
            lo = Math.min(hnF(a.t), hnF(r1.p.t));
          segs.push({ ax: a.x + a.nx * sd * HW, az: a.z + a.nz * sd * HW, bx: r1.p.x + r1.p.nx * sd * HW, bz: r1.p.z + r1.p.nz * sd * HW, r: 0.05, top: r1.top + 0.75, bot: lo - 1.2 });
        }
      }
      for (const [r, s] of [
        [rows[0], -1],
        [rows[rows.length - 1], 1],
      ]) {
        const c = r.sec,
          n = [r.p.tx * s, 0, r.p.tz * s];
        for (let i = 1; i < c.length - 1; i++) for (const v of [c[0], c[i], c[i + 1]]) pos.push(...W(r.p, v[0], v[1])), nor.push(...n);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      parts.push(g);
    }
    add(grp, mergeGeometries(parts), mat, { cast: true });
  }
  // Hòn Ngọc: tường từ chỗ mặt đất cao hơn sàn ~0.25 m tới cửa
  let tWallHN = 0;
  for (let t = 0; t < HN.tFacHN; t += 0.25) {
    const p = hnAt(t);
    if (Math.max(visGround(p.x + p.nx * (HW + 0.6), p.z + p.nz * (HW + 0.6)), visGround(p.x - p.nx * (HW + 0.6), p.z - p.nz * (HW + 0.6))) > HN_PH + 0.25) {
      tWallHN = Math.max(0, t - 0.5);
      break;
    }
  }
  /* lớp lót dưới sàn rãnh hở (mặt đất trên lòng rãnh đã bỏ vẽ: khe giữa phiến không lộ nền trời) */
  function trenchUnder(ta, tb, grp) {
    const up = [],
      ui = [],
      w = HW + 0.05;
    let k = 0;
    for (let t = ta; ; t = Math.min(tb, t + 0.5)) {
      const p = hnAt(t);
      let y = 1e9;
      for (let d = -0.6; d <= 0.6; d += 0.1) y = Math.min(y, hnF(t + d));
      y -= 0.16;
      up.push(p.x - p.nx * w, y, p.z - p.nz * w, p.x + p.nx * w, y, p.z + p.nz * w);
      if (k) ui.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1);
      k++;
      if (t >= tb) break;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(up, 3));
    g.setIndex(ui);
    g.computeVertexNormals();
    add(grp, g, mortarM);
  }
  trenchUnder(-0.4, T0 + 0.2, gHN);
  trenchWalls(tWallHN, HN.tFacHN - 0.95, wallHM, gHN);

  /* lối phiến đá nối ra ngoài (đặt trên mặt đất, nghiêng theo dốc) */
  function linkPath(Pts, arr) {
    for (let i = 0; i < Pts.length - 1; i++) {
      const A = Pts[i],
        B = Pts[i + 1],
        L = Math.hypot(B.x - A.x, B.z - A.z),
        n = Math.max(1, Math.round(L / 0.62));
      for (let k = 0; k < n; k++) {
        const u = (k + 0.5) / n,
          x = A.x + (B.x - A.x) * u + KN.r(-0.06, 0.06),
          z = A.z + (B.z - A.z) * u + KN.r(-0.06, 0.06),
          yaw = Math.atan2(B.x - A.x, B.z - A.z),
          w = KN.r(0.95, 1.25),
          d = KN.r(0.45, 0.55),
          y = Math.max(hAt(x, z), visGround(x, z)) + 0.05,
          g = roughSlab(w, 0.22, d, KN, { tint: stoneTint(KN, 0.62, 0.78), moss: 0.6, wear: 0.2, bump: 0.012, irr: 0.09 });
        const s = (hAt(x + Math.sin(yaw) * 0.3, z + Math.cos(yaw) * 0.3) - hAt(x - Math.sin(yaw) * 0.3, z - Math.cos(yaw) * 0.3)) / 0.6;
        g.rotateX(-Math.atan(s));
        g.rotateY(yaw + KN.r(-0.12, 0.12));
        g.translate(x, y, z);
        arr.push(g);
      }
    }
  }
  linkPath(HN_LINK_HN, outHN);
  add(gHN, mergeGeometries(outHN), natM, { cast: true });
  add(gHN, mergeGeometries(dressedHN.map(nonIdx)), sandM, { cast: true });
  add(gM, mergeGeometries(dressedM.map(nonIdx)), blockM, { cast: true });

  /* ================= biển chỉ hướng ở ngã ba (men trắng chữ xanh, khung sắt gỉ) ================= */
  allMats.push(...buildSigns(detailM, metalM, texSize));

  /* ================= lỗ khoét mặt đất trên lòng rãnh Hòn Ngọc (terrain.js TERRAIN_HOLES: bỏ vẽ địa hình + bóng trong hộp) ================= */
  {
    const box = (ta, tb, i) => {
      const a = hnAt(ta),
        b = hnAt(tb),
        dx = b.x - a.x,
        dz = b.z - a.z,
        L = Math.hypot(dx, dz),
        lo = Math.min(hnF(ta), hnF(tb)) - 1.5;
      TERRAIN_HOLES.A.value[i].set((a.x + b.x) / 2, (a.z + b.z) / 2, dx / L, dz / L);
      TERRAIN_HOLES.B.value[i].set(L / 2, HW + 0.03, lo, lo + 30);
    };
    box(-0.2, HN.tFacHN + 0.35, 0);
    // hộp 1 (cửa riêng đảo chính cũ) bỏ: mặt đất liền lại
    TERRAIN_HOLES.A.value[1].set(0, 0, 1, 0);
    TERRAIN_HOLES.B.value[1].set(0, 0, 0, 0);
  }

  /* ================= đèn ================= */
  const lamps = [];
  for (let t = T0 + 5, i = 0; t < T1 - 4; t += 9, i++) {
    const p = hnAt(t),
      sd = i % 2 ? -1 : 1,
      y = hnFref(t) + 2.35;
    lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y, z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd, t });
  }
  // hai bên rãnh ngay ngoài cửa Hòn Ngọc; hai bên miệng hầm nhánh sát ngã ba (soi cả biển chỉ hướng)
  for (const [t, F] of [
    [HN.tFacHN - 1.4, HN_PH],
    [HN.tJ - 1.6, hnF(HN.tJ - 1.6)],
  ]) {
    const p = hnAt(t);
    for (const sd of [-1, 1]) lamps.push({ x: p.x + p.nx * sd * (HW - 0.32), y: F + 2.3 + rollY(t, sd * HW), z: p.z + p.nz * sd * (HW - 0.32), wx: p.nx * sd, wz: p.nz * sd, t });
  }
  // đèn hầm ga cáp treo quanh ngã ba (cabletunnel.js dựng): chỉ đưa ánh sáng vào shader vật liệu hầm này
  const lightOnly = [];
  for (let t = 6, i = 0; t < CAB.tP - 3; t += 10.5, i++) {
    if (Math.abs(t - CAB_T_HN) > 25) continue;
    const p = cabAt(t),
      sd = i % 2 ? -1 : 1;
    lightOnly.push({ x: p.x + p.nx * sd * (HW - 0.32), y: cabF(t) + 2.35, z: p.z + p.nz * sd * (HW - 0.32) });
  }
  {
    const p = cabAt(HN_J_LAMP.t),
      sd = HN_J_LAMP.sd;
    lightOnly.push({ x: p.x + p.nx * sd * (HW - 0.32), y: cabF(HN_J_LAMP.t) + 2.35, z: p.z + p.nz * sd * (HW - 0.32) });
  }
  {
    const br = [];
    for (const L of lamps) {
      const yaw = Math.atan2(L.wx, L.wz);
      for (const g of [new THREE.BoxGeometry(0.05, 0.05, 0.38).translate(0, 0.44, 0.16), new THREE.BoxGeometry(0.04, 0.04, 0.44).rotateX(0.8).translate(0, 0.28, 0.2), new THREE.BoxGeometry(0.16, 0.22, 0.03).translate(0, 0.36, 0.33)]) {
        g.rotateY(yaw);
        g.translate(L.x, L.y, L.z);
        br.push(nonIdx(g));
      }
    }
    add(root, mergeGeometries(br), metalM, { cast: false });
  }
  let lanternMeshes = [],
    glassMats = [];
  loadModels(['Lantern_01'])
    .then(({ Lantern_01: md }) => {
      if (!md) return;
      const box = new THREE.Box3();
      for (const p of md.parts) box.union(p.geo.boundingBox || (p.geo.computeBoundingBox(), p.geo.boundingBox));
      const s = 0.42 / Math.max(0.01, box.max.y - box.min.y), // đèn cao ~42 cm
        cx = (box.min.x + box.max.x) / 2,
        cz = (box.min.z + box.max.z) / 2,
        _m = new THREE.Matrix4(),
        _q = new THREE.Quaternion(),
        _s = new THREE.Vector3(s, s, s),
        _p = new THREE.Vector3();
      const KL = rngKit(mulberry32(77));
      for (const part of md.parts) {
        const glass = /glass/i.test(part.mat.name) || /glass/i.test(part.name);
        const mat = part.mat.clone();
        // không dùng transmission (three.js sẽ vẽ thêm cả cảnh một lượt -> tụt FPS)
        if ('transmission' in mat) mat.transmission = 0;
        if (glass) {
          mat.emissive = new THREE.Color(1, 0.62, 0.28);
          mat.emissiveIntensity = 3.2;
          mat.transparent = false;
          mat.opacity = 1;
          glassMats.push(mat);
        } else hnLight(mat, { ins: false, spec: 0.6 });
        const im = new THREE.InstancedMesh(part.geo, mat, lamps.length);
        lamps.forEach((L, i) => {
          _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), KL.r(0, 6.28));
          // treo dưới thanh ngang của giá (móc ở đỉnh đèn)
          _p.set(L.x - cx * s, L.y + 0.4 - (box.max.y - 0) * s - 0.02, L.z - cz * s);
          _m.compose(_p, _q, _s);
          im.setMatrixAt(i, _m);
        });
        im.castShadow = false;
        im.receiveShadow = !glass;
        root.add(im);
        lanternMeshes.push(im);
      }
    })
    .catch((e) => console.warn('[hntunnel] không tải được Lantern_01', e));

  /* ================= giọt nước nhỏ từ vòm + gợn tròn ================= */
  const KD = rngKit(mulberry32(4242)),
    drips = [];
  for (let i = 0; i < 64; i++) {
    let t = KD.r(T0 + 3, T1 - 3);
    // dày hơn ở đoạn dưới biển; ưu tiên rơi vào vũng nước có sẵn
    if (i < 22 && puddles.length) {
      const q = puddles[i % puddles.length];
      drips.push({ x: q.x + KD.r(-0.1, 0.1), z: q.z + KD.r(-0.1, 0.1), y0: hnFref(q.t) + ARCH - 0.25 - Math.abs(hnNear(q.x, q.z)?.lat || 0) * 0.45, y1: q.y + 0.003, per: KD.r(1.4, 3.6), ph: KD.r(0, 10), t: q.t });
      continue;
    }
    if (isStair(t - 0.5, t + 0.5)) continue;
    const p = hnAt(t),
      l = KD.r(-0.9, 0.9),
      top = hnFref(t) + WALL_H + Math.sqrt(Math.max(0, HW * HW - l * l)) - 0.05;
    drips.push({ x: p.x + p.nx * l, z: p.z + p.nz * l, y0: top, y1: hnF(t) + 0.004, per: KD.r(1.8, 5), ph: KD.r(0, 10), t });
  }
  const dropGeo = new THREE.SphereGeometry(0.011, 8, 6).scale(1, 2.4, 1),
    dropM = new THREE.MeshStandardMaterial({ color: 0xd9ecf5, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.75, envMapIntensity: 0.6, emissive: new THREE.Color(0.3, 0.2, 0.1), emissiveIntensity: 0.4 }),
    drop = new THREE.InstancedMesh(dropGeo, dropM, drips.length);
  const ringGeo = new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2),
    ringM = new THREE.MeshBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0.35, depthWrite: false }),
    ring = new THREE.InstancedMesh(ringGeo, ringM, drips.length);
  ring.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(drips.length * 3), 3);
  for (const m of [drop, ring]) {
    m.frustumCulled = false;
    m.castShadow = false;
    m.renderOrder = 1;
    m.userData.noCull = true;
  }
  root.add(drop, ring);

  /* ================= va chạm + vùng đi bộ ================= */
  const pudAt = (x, z) => puddles.some((q) => Math.hypot(q.x - x, q.z - z) < q.r * 0.85);
  const inBox = (x, z) => x > HN_BOX.x0 && x < HN_BOX.x1 && z > HN_BOX.z0 && z < HN_BOX.z1;
  /** trong lòng ống (có trần) */
  const inTube = (x, z) => {
    if (!inBox(x, z)) return null;
    const q = hnNear(x, z);
    return q && Math.abs(q.lat) < HW + 0.35 && Math.abs(q.along) < 0.6 && q.t > T0 - 0.05 && q.t < T1 + 0.05 ? q : null;
  };
  /** trong lòng rãnh hở (giữa hai tường) */
  const inTrench = (x, z) => {
    if (!inBox(x, z)) return null;
    const q = hnNear(x, z);
    if (!q || Math.abs(q.lat) > HW + 0.05 || Math.abs(q.along) > 0.6) return null;
    // ngoài miệng rãnh (trước mẫu đầu tuyến): mặt đất (dốc lên đúng sàn rãnh ở miệng) — không lấn sàn phẳng ra 0.6 m thành bậc
    if (q.i == 0 && q.along < 0) return null;
    if (q.t >= tWallHN && q.t <= T0 + 0.05) return q;
    return null;
  };
  const zone = {
    dry: true, // dưới mực nước biển nhưng là sàn khô (walk.js không coi là nước / không bơi)
    floor(x, z, feet) {
      const q = inTube(x, z);
      if (q) {
        if (feet > hAt(x, z) - 1.5) return null; // đang ở trên mặt đất / đáy biển phía trên
        return hnF(q.t) + rollY(q.t, q.lat);
      }
      const r = inTrench(x, z);
      if (r) return hnF(r.t);
      return null;
    },
    ceil(x, z) {
      const q = inTube(x, z);
      return q && q.t > T0 + 0.1 && q.t < T1 - 0.1 ? hnFref(q.t) + ARCH - 0.15 : 1e9;
    },
    surf(x, z, g) {
      if (!inBox(x, z)) return null;
      const q = inTube(x, z) || inTrench(x, z);
      if (!q || Math.abs(g - hnF(q.t) - rollY(q.t, q.lat)) > 0.05) return null;
      return pudAt(x, z) ? 'water' : 'stone';
    },
  };

  /* ================= vùng (regions.js) + cửa hầm (portal) ================= */
  for (const p of HN_PORTALS) registerPortal({ x: p.x + p.tx * p.out * 0.6, y: p.y, z: p.z + p.tz * p.out * 0.6, r: 3.2 });
  const cHN = hnAt(HN.tFacHN / 2),
    cM = hnAt((HN.tStairM + HN.L) / 2);
  const regHN = registerRegion({ name: 'hnTunnelHN', center: { x: cHN.x, z: cHN.z }, radius: 14, top: HN_PH + 6, bottom: HN_PH - 1, near: 160, objects: [gHN], detail: [detailHN] });
  // hầm nhánh nối + ngã ba: nằm trọn trong lòng đất (chỉ thấy được từ trong mạng hầm) — vùng bao cả khúc ống nối
  const regM = registerRegion({ name: 'hnTunnelLink', center: { x: cM.x, z: cM.z }, radius: (HN.L - HN.tStairM) / 2 + 8, top: HN_J.F + 5, bottom: hnF(HN.tStairM) - 1.5, near: 60, objects: [gM], detail: [detailM] });

  scene.add(root);

  /* ================= mỗi khung ================= */
  const _v = new THREE.Vector3(),
    _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _s = new THREE.Vector3(),
    _c = new THREE.Color();
  let hideWater = false,
    inside = false,
    camT = -1,
    time = 0;
  const lights = [...lamps, ...lightOnly],
    near = lights.map(() => 0);
  /**
   * @param dt giây
   * @param cam máy quay
   * @param walking đang đi bộ
   */
  function update(dt, cam, walking) {
    time += dt;
    HN_U.uHT.value = time;
    const P = cam.position;
    // máy quay trong ống?
    const q = inBox(P.x, P.z) ? hnNear(P.x, P.z) : null;
    inside = !!(walking && q && Math.abs(q.lat) < HW + 0.6 && q.t > T0 - 0.3 && q.t < T1 + 0.3 && P.y < hAt(P.x, P.z) - 0.8);
    camT = inside ? q.t : -1;
    hideWater = inside && q.t > HN_T_HIDE;
    // khúc ống được vẽ: trong ống -> tất cả; ngoài -> khúc chứa cửa khi máy quay trong 220 m quanh cửa đó
    const dHN = Math.hypot(P.x - HN_PORTALS[0].x, P.z - HN_PORTALS[0].z),
      dM = Math.hypot(P.x - HN_J.x, P.z - HN_J.z);
    // ngoài ống: khúc sát cửa Hòn Ngọc khi ở gần cửa đó; khúc hầm nhánh nối khi ở gần ngã ba (nhìn vào từ hầm ga cáp treo)
    for (const c of chunks) c.grp.visible = inside || (dHN < 220 && c.t1 <= T0 + PE * 0.5 + 0.6) || (dM < 90 && c.t0 >= HN.tStairM - 5);
    const anyNear = inside || dHN < 160 || dM < 90;
    // đèn: chọn NL đèn gần nhất (theo khoảng cách thật) đưa vào shader
    if (anyNear) {
      for (let i = 0; i < lights.length; i++) {
        const L = lights[i];
        near[i] = (L.x - P.x) ** 2 + (L.y - P.y) ** 2 + (L.z - P.z) ** 2;
      }
      const ord = lights.map((_, i) => i).sort((a, b) => near[a] - near[b]);
      for (let k = 0; k < NL; k++) {
        const L = lights[ord[k]];
        if (L && near[ord[k]] < 4900) HN_U.uHL.value[k].set(L.x, L.y + 0.15, L.z);
        else HN_U.uHL.value[k].set(0, -999, 0);
      }
    } else for (let k = 0; k < NL; k++) HN_U.uHL.value[k].set(0, -999, 0);
    for (const m of lanternMeshes) m.visible = anyNear;
    // giọt nước: chỉ khi ở trong hầm
    drop.visible = ring.visible = inside;
    if (inside) {
      for (let i = 0; i < drips.length; i++) {
        const d = drips[i],
          far = Math.abs(d.t - camT) > 45;
        const u = ((time + d.ph) % d.per) / d.per,
          fall = Math.sqrt(2 * (d.y0 - d.y1) / 9.8) / d.per; // phần chu kỳ dành cho rơi
        // treo lớn dần ở vòm -> rơi tự do -> gợn tròn
        const hang = 1 - fall - 0.25;
        let y, sc;
        if (far) (y = -999), (sc = 0);
        else if (u < hang) (y = d.y0 - 0.012), (sc = 0.4 + 0.6 * (u / hang));
        else if (u < hang + fall) {
          const tt = (u - hang) * d.per;
          y = d.y0 - 0.5 * 9.8 * tt * tt;
          sc = 1;
        } else (y = -999), (sc = 0);
        _m.compose(_v.set(d.x, Math.max(y, d.y1), d.z), _q.identity(), _s.set(sc, sc * (u < hang ? 0.8 : 1.6), sc));
        drop.setMatrixAt(i, _m);
        const rr = u >= hang + fall && !far ? (u - hang - fall) / 0.25 : -1;
        const rs = rr >= 0 ? 0.02 + rr * 0.16 : 0;
        _m.compose(_v.set(d.x, d.y1, d.z), _q.identity(), _s.set(rs, 1, rs));
        ring.setMatrixAt(i, _m);
        const a = rr >= 0 ? (1 - rr) * (1 - rr) : 0;
        ring.setColorAt(i, _c.setRGB(a, a * 0.9, a * 0.75));
      }
      drop.instanceMatrix.needsUpdate = ring.instanceMatrix.needsUpdate = true;
      ring.instanceColor.needsUpdate = true;
    }
  }
  ringM.blending = THREE.AdditiveBlending;

  /** đèn ngoài trời sáng hơn về đêm (trong hầm luôn sáng) */
  function setNight(k) {
    HN_U.uHLc.value.setRGB(1, 0.64, 0.33).multiplyScalar(0.85 + 0.45 * k);
    for (const m of glassMats) m.emissiveIntensity = 2.6 + 3 * k;
  }
  function dispose() {
    scene.remove(root);
    root.traverse((o) => o.isMesh && o.geometry.dispose());
    for (const m of allMats) m.dispose();
  }

  return {
    group: root,
    colliders: { segs },
    zones: [zone],
    update,
    setNight,
    dispose,
    lamps,
    regions: [regHN, regM],
    get hideWater() {
      return hideWater;
    },
    get inside() {
      return inside;
    },
    get t() {
      return camT;
    },
  };
}
