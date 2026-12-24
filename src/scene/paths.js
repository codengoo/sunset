/* Đường mòn: dải đất/sỏi bám địa hình, đá lát + bậc đá chỗ dốc, đá viền, đèn đá, cọc gỗ */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIRT, ROUTES, STONE, isClear, pathDist, routeAt } from './route.js';
import { meshH } from './terrain.js';
import { mulberry32, rngKit } from './rng.js';
import { tex } from './util.js';
import { WEATHERED, matte, pbr, pbrMat } from './props.js';
import { natStoneMat, placeGeo, roughRock, roughSlab, stepSlabs, stoneTint } from './natstone.js';
import { addGrime } from './groundgrime.js';
import { loadTex } from './texload.js';
// chỗ trống trừ đường mòn (rãnh hầm, nhà guồng...) — cọc không cắm vào đó
const isClearX = (x, z) => isClear(x, z, -0.2) && pathDist(x, z) > 1.5;

/* Texture CC0 (Poly Haven): Grey Stone Path cho đá lát / bậc / đá viền / đèn đá, Stony Dirt Path cho mặt đường.
 * Chiếu ba mặt theo tọa độ thế giới -> không kéo giãn dù mỗi viên / bậc co giãn khác nhau. */
const WORLD_VS = `varying vec3 vTW,vTN;`;
const WORLD_POS = `#include <project_vertex>
{vec4 tw=vec4(transformed,1.);vec3 tn=objectNormal;
#ifdef USE_INSTANCING
tw=instanceMatrix*tw;tn=mat3(instanceMatrix)*tn;
#endif
tw=modelMatrix*tw;vTW=tw.xyz;vTN=normalize(mat3(modelMatrix)*tn);}`;
/** Đá: màu / pháp tuyến / AO + độ nhám chiếu ba mặt; rêu đất đọng ở khe (chỗ tối của texture, mặt hướng lên) */
export function stoneLook(mat, size, scale, moss, id = 'grey_stone_path', nrm = 0.9) {
  const t = pbr(id, size);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      tMap: { value: t.map },
      tNor: { value: t.normalMap },
      tArm: { value: t.arm },
      stSc: { value: scale },
      stMoss: { value: moss },
      stNrm: { value: nrm },
    });
    sh.vertexShader = WORLD_VS + '\n' + sh.vertexShader.replace('#include <project_vertex>', WORLD_POS);
    sh.fragmentShader =
      'uniform sampler2D tMap,tNor,tArm;uniform float stSc,stMoss,stNrm;' +
      WORLD_VS +
      '\n' +
      sh.fragmentShader
        .replace(
          '#include <map_fragment>',
          `vec3 tbw=pow(abs(normalize(vTN)),vec3(4.));tbw/=tbw.x+tbw.y+tbw.z;
vec2 tuX=vTW.zy*stSc,tuY=vTW.xz*stSc,tuZ=vTW.xy*stSc;
vec3 tc=texture2D(tMap,tuX).rgb*tbw.x+texture2D(tMap,tuY).rgb*tbw.y+texture2D(tMap,tuZ).rgb*tbw.z;
vec3 tArmV=texture2D(tArm,tuX).rgb*tbw.x+texture2D(tArm,tuY).rgb*tbw.y+texture2D(tArm,tuZ).rgb*tbw.z;
{vec3 avg=max(textureLod(tMap,vec2(.5),12.).rgb,vec3(.02));float l=dot(tc/avg,vec3(.3,.59,.11))*.5;tc=mix(vec3(l),tc/avg*.5,.75);
float jm=(1.-smoothstep(.1,.27,l))*smoothstep(.3,.8,normalize(vTN).y)*stMoss;
diffuseColor.rgb*=mix(tc,vec3(.05,.065,.03),jm);}`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=max(roughness*tArmV.g,.82);')
        .replace(
          '#include <normal_fragment_maps>',
          `{vec3 wn=normalize(vTN);
vec3 nX=texture2D(tNor,tuX).xyz*2.-1.,nY=texture2D(tNor,tuY).xyz*2.-1.,nZ=texture2D(tNor,tuZ).xyz*2.-1.;
nX=vec3(nX.xy*stNrm+wn.zy,abs(nX.z)*wn.x);nY=vec3(nY.xy*stNrm+wn.xz,abs(nY.z)*wn.y);nZ=vec3(nZ.xy*stNrm+wn.xy,abs(nZ.z)*wn.z);
vec3 wN=normalize(nX.zyx*tbw.x+nY.xzy*tbw.y+nZ.xyz*tbw.z);normal=normalize((viewMatrix*vec4(wN,0.)).xyz);}`,
        )
        .replace('#include <aomap_fragment>', '{float ao=mix(1.,tArmV.r,.85);reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=ao;}');
  };
  mat.customProgramCacheKey = () => 'stone2';
  return mat;
}
/** Mặt đường: nhân thêm chi tiết Stony Dirt Path (tỉ lệ so với màu trung bình -> giữ màu cũ, chỉ thêm sỏi / vân) */
function dirtLook(mat, size, k) {
  // chỉ cần ảnh màu (không tải normal / arm)
  const t = {
    map: loadTex(import.meta.env.BASE_URL + 'assets/textures/stony_dirt_path_diffuse_' + size + '.webp'),
  };
  t.map.wrapS = t.map.wrapT = THREE.RepeatWrapping;
  t.map.colorSpace = THREE.SRGBColorSpace;
  t.map.anisotropy = 8;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tDirt = { value: t.map };
    sh.uniforms.dirtK = { value: k };
    sh.vertexShader = WORLD_VS + '\n' + sh.vertexShader.replace('#include <project_vertex>', WORLD_POS);
    sh.fragmentShader =
      'uniform sampler2D tDirt;uniform float dirtK;' +
      WORLD_VS +
      '\n' +
      sh.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{vec2 du=vTW.xz*.45;vec3 d=texture2D(tDirt,du).rgb/max(textureLod(tDirt,du,12.).rgb,vec3(.02));
diffuseColor.rgb*=mix(vec3(1.),clamp(d,0.,2.2),dirtK);}`,
      );
  };
  mat.customProgramCacheKey = () => 'dirt2';
  return mat;
}

function groundTex(kind) {
  const K = rngKit(mulberry32(kind == DIRT ? 5 : 6));
  return tex(128, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = x / (w - 1),
          edge = Math.min(u, 1 - u) * 2, // 0 ở mép, 1 ở giữa
          n = K.rng(),
          o = (y * w + x) * 4;
        // mép lởm chởm: alpha theo nhiễu
        const rag = 0.18 + 0.22 * Math.sin(y * 0.21 + Math.sin(y * 0.047) * 4) * Math.sin(y * 0.09 + 1.3) + (n - 0.5) * 0.12;
        const a = edge > rag ? 255 : 0;
        if (kind == DIRT) {
          const b = 0.75 + 0.35 * n + (edge < 0.45 ? 0.1 : 0);
          img.data[o] = 112 * b;
          img.data[o + 1] = 84 * b;
          img.data[o + 2] = 56 * b;
        } else {
          const b = 0.7 + 0.45 * n;
          // nền dưới đá lát: đất sẫm lẫn sỏi (lộ ra ở khe giữa các phiến)
          img.data[o] = 82 * b;
          img.data[o + 1] = 70 * b;
          img.data[o + 2] = 54 * b;
        }
        img.data[o + 3] = a;
      }
    g.putImageData(img, 0, 0);
    // vệt bánh/chân, sỏi to
    for (let i = 0; i < 260; i++) {
      g.fillStyle = kind == DIRT ? `rgba(60,42,26,${K.r(0.1, 0.35)})` : `rgba(${K.r(92, 122)},${K.r(84, 110)},${K.r(68, 92)},${K.r(0.4, 0.9)})`;
      g.globalCompositeOperation = 'source-atop';
      g.beginPath();
      g.ellipse(K.r(20, 108), K.r(0, 256), K.r(1, 4), K.r(1, 3), K.r(0, 3), 0, 6.283);
      g.fill();
    }
  });
}

/** Dải mặt đường bám đúng lưới tam giác địa hình */
function ribbon(R, width, lift) {
  const pts = R.pts.filter((_, i) => i % 2 == 0),
    C = 7,
    pos = [],
    uv = [],
    idx = [];
  pts.forEach((p, i) => {
    const nx = -p.tz,
      nz = p.tx;
    for (let c = 0; c < C; c++) {
      const u = c / (C - 1),
        o = (u - 0.5) * width,
        x = p.x + nx * o,
        z = p.z + nz * o;
      pos.push(x, meshH(x, z) + lift, z);
      uv.push(u, p.s / 3);
    }
    if (i)
      for (let c = 0; c < C - 1; c++) {
        const a = (i - 1) * C + c,
          b = a + C;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function addPaths(scene, texSize = 1024) {
  const group = new THREE.Group();
  scene.add(group);
  const K = rngKit(mulberry32(808));
  const _m = new THREE.Matrix4(),
    _q = new THREE.Quaternion(),
    _p = new THREE.Vector3(),
    _s = new THREE.Vector3(),
    _e = new THREE.Euler(),
    _c = new THREE.Color();

  // mặt đường: mỗi loại một vật liệu, các tuyến cùng loại gộp một mesh (suối không trải mặt đường)
  for (const type of [DIRT, STONE]) {
    const geos = ROUTES.filter((R) => R.type == type && R.ribbon !== false).map((R, i) => ribbon(R, R.width + 0.9, 0.035 + i * 0.004));
    const m = new THREE.Mesh(
      mergeGeometries(geos),
      dirtLook(
        new THREE.MeshStandardMaterial({
          map: groundTex(type),
          alphaTest: 0.5,
          roughness: 1,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
        texSize,
        type == DIRT ? 0.75 : 0.5,
      ),
    );
    m.receiveShadow = true;
    group.add(m);
  }

  /* --- Đường đá: đá lát chỗ thoải, bậc đá chỗ dốc (phiến đá tự nhiên natstone.js, gộp thành vài mesh) --- */
  // các tuyến đá trên đảo chính (tuyến đầu: đường đá lên đỉnh; sau: lối đá cửa hầm ra suối -> nhà guồng nước)
  const STONES = ROUTES.filter((r) => r.type == STONE && !r.far),
    flags = [],
    steps = [],
    edges = [];
  // bậc: cổ bậc tối đa RISE + LIFT = 0.2m (va chạm: mặt phẳng s.y, xem walk.js)
  const RISE = 0.16,
    LIFT = 0.04;
  for (const S of STONES) {
    let lastS = -99,
      lastStepH = null,
      lastStepS = 0;
    const hs = S.pts.map((p) => meshH(p.x, p.z)),
      ds = S.len / (S.pts.length - 1),
      hAtS = (sv) => {
        const f = Math.min(S.pts.length - 1, Math.max(0, sv / ds)),
          a = Math.floor(f),
          b = Math.min(S.pts.length - 1, a + 1);
        return hs[a] + (hs[b] - hs[a]) * (f - a);
      },
      ptAtS = (sv) => S.pts[Math.min(S.pts.length - 1, Math.max(0, Math.round(sv / ds)))];
    for (let i = 4; i < S.pts.length - 4; i++) {
      const p = S.pts[i],
        grade = Math.abs(hs[i + 4] - hs[i - 4]) / 2;
      const yaw = Math.atan2(p.tx, p.tz);
      if (grade > 0.28) {
        // bậc: dò mịn (5cm) tới chỗ đường lên / xuống thêm RISE thì đặt một bậc; mặt bậc ngang bằng đất ở mép trên
        if (lastStepH == null) {
          lastStepH = hs[i];
          lastStepS = p.s;
        }
        for (let sv = S.pts[i - 1].s + 0.05; sv <= p.s + 1e-6; sv += 0.05) {
          const hv = hAtS(sv);
          if (Math.abs(hv - lastStepH) >= RISE || sv - lastStepS > 1.4) {
            const depth = sv - lastStepS,
              mid = ptAtS(lastStepS + depth / 2);
            steps.push({
              x: mid.x,
              z: mid.z,
              y: Math.max(hv, lastStepH) + LIFT,
              yaw: Math.atan2(mid.tx, mid.tz),
              depth: depth + 0.1,
              rise: Math.abs(hv - lastStepH),
              w: S.width * K.r(0.95, 1.05),
              warm: !!S.paved,
            });
            lastStepH = hv;
            lastStepS = sv;
          }
        }
        lastS = p.s;
      } else {
        lastStepH = null;
        if (S.paved) {
          // lát kín: mỗi ~0.5m một hàng 3 phiến phủ hết bề rộng (như sân lát ngoài cửa hầm)
          if (p.s - lastS > 0.5) {
            lastS = p.s;
            for (const u of [-0.34, 0, 0.34]) {
              const o = u * S.width + K.r(-0.04, 0.04),
                x = p.x - p.tz * o,
                z = p.z + p.tx * o;
              flags.push({ x, z, yaw: yaw + K.r(-0.15, 0.15), sx: S.width * K.r(0.33, 0.38), sz: K.r(0.46, 0.56), mid: 1 - Math.abs(u) * 2, irr: 0.06 });
            }
          }
        } else if (p.s - lastS > 0.72) {
          lastS = p.s;
          const side = K.r(-0.35, 0.35),
            sz = K.r(0.55, 0.8),
            x = p.x - p.tz * side,
            z = p.z + p.tx * side;
          flags.push({ x, z, yaw: yaw + K.r(-0.4, 0.4), sx: sz * K.r(1, 1.4), sz, mid: 1 - Math.abs(side) * 2, irr: 0.15 });
          // thỉnh thoảng thêm phiến nhỏ hai bên
          if (K.rng() < 0.6) {
            const o = (K.rng() < 0.5 ? -1 : 1) * K.r(0.65, 0.85),
              x2 = p.x - p.tz * o,
              z2 = p.z + p.tx * o,
              s2 = K.r(0.3, 0.45);
            flags.push({ x: x2, z: z2, yaw: K.r(0, 6), sx: s2 * 1.2, sz: s2, mid: 0, irr: 0.18 });
          }
        }
      }
      // đá viền hai bên (dày hơn chỗ bậc: che chỗ đất cắt hai bên bậc)
      if (i % (grade > 0.28 ? 3 : 5) == 0)
        for (const sd of [-1, 1]) {
          if (K.rng() < 0.3) continue;
          const o = sd * (S.width * 0.5 + K.r(0.12, 0.4)),
            x = p.x - p.tz * o,
            z = p.z + p.tx * o;
          edges.push({ x, z, s: K.r(0.16, 0.34) });
          // thỉnh thoảng một viên đá rời nhỏ xa hơn
          if (K.rng() < 0.15) {
            const o2 = o + sd * K.r(0.35, 0.9);
            edges.push({ x: p.x - p.tz * o2, z: p.z + p.tx * o2, s: K.r(0.07, 0.14) });
          }
        }
    }
  }
  // vật liệu: lanterns dùng stoneMat (không màu đỉnh); phiến / bậc / đá viền dùng natM (màu đỉnh: rêu, bùn, mòn)
  const stoneMat = stoneLook(
    new THREE.MeshStandardMaterial({
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.35,
    }),
    texSize,
    0.55,
    0.8,
  );
  const natM = natStoneMat(texSize);
  const KS = rngKit(mulberry32(4242));
  const slabG = [];
  // phiến lát: nghiêng theo mặt đất, mặt trên cao hơn đất 3-4cm, phần dưới chìm
  for (const f of flags) {
    const sn = Math.sin(f.yaw),
      cs = Math.cos(f.yaw),
      e = 0.3,
      ga = (meshH(f.x + sn * e, f.z + cs * e) - meshH(f.x - sn * e, f.z - cs * e)) / (2 * e),
      gc = (meshH(f.x + cs * e, f.z - sn * e) - meshH(f.x - cs * e, f.z + sn * e)) / (2 * e);
    const t = stoneTint(KS, 0.64, 0.78);
    const g = roughSlab(f.sx, 0.18, f.sz, KS, { tint: t, irr: f.irr, moss: 0.7, wear: 0.15 + 0.2 * Math.max(0, f.mid), bump: 0.02 });
    placeGeo(g, f.x, meshH(f.x, f.z) + KS.r(0.015, 0.045), f.z, f.yaw, -Math.atan(ga) + KS.r(-0.02, 0.02), Math.atan(gc) + KS.r(-0.02, 0.02));
    slabG.push(g);
  }
  // bậc: mỗi bậc vài phiến không đều, dày xuống dưới đất
  for (const s of steps) slabG.push(...stepSlabs(KS, { x: s.x, z: s.z, yaw: s.yaw, w: s.w, dep: s.depth, top: s.y, th: 0.42 + s.rise, moss: 0.65, wear: 0.25, ground: meshH }));
  // đá viền: tròn mòn, rêu mặt trên, chìm ~1/3 vào đất
  for (const r of edges) {
    const g = roughRock(r.s, KS, { tint: stoneTint(KS, 0.6, 0.74), moss: 0.85 });
    placeGeo(g, r.x, meshH(r.x, r.z) - r.s * 0.12, r.z, KS.r(0, 6.28), KS.r(-0.15, 0.15), KS.r(-0.15, 0.15));
    slabG.push(g);
  }
  const natMesh = new THREE.Mesh(mergeGeometries(slabG), natM);
  natMesh.castShadow = natMesh.receiveShadow = true;
  group.add(natMesh);
  for (const g of slabG) g.dispose();

  /* --- Đèn đá dọc đường đá, cọc gỗ dọc đường đất --- */
  const lanternParts = [];
  const add = (g, y) => {
    g.translate(0, y, 0);
    lanternParts.push(g);
  };
  add(new THREE.BoxGeometry(0.5, 0.18, 0.5), 0.09);
  add(new THREE.CylinderGeometry(0.1, 0.12, 0.7, 6), 0.53);
  add(new THREE.BoxGeometry(0.42, 0.08, 0.42), 0.92);
  add(new THREE.ConeGeometry(0.42, 0.28, 4), 1.37);
  lanternParts[3].rotateY(Math.PI / 4);
  const pillar = [-1, 1].flatMap((a) => [-1, 1].map((b) => new THREE.BoxGeometry(0.06, 0.3, 0.06).translate(a * 0.15, 1.11, b * 0.15)));
  const lanternGeo = mergeGeometries([...lanternParts, ...pillar]);
  const lampGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22).translate(0, 1.1, 0);
  const lanterns = [];
  let sideL = 1;
  for (const S of STONES)
    for (let lastL = -12, j = 0; j < S.pts.length; j++) {
      const p = S.pts[j];
      if (p.s - lastL < 17 || p.s < 6 || p.s > S.len - 6) continue;
      lastL = p.s;
      sideL = -sideL;
      const o = sideL * (S.width * 0.5 + 0.75),
        x = p.x - p.tz * o,
        z = p.z + p.tx * o;
      lanterns.push({ x, z, y: meshH(x, z), r: Math.atan2(p.tx, p.tz) });
    }
  const lanM = new THREE.InstancedMesh(lanternGeo, stoneMat, lanterns.length);
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0x3a3022,
    emissive: 0xffb860,
    emissiveIntensity: 0,
  });
  const lampM = new THREE.InstancedMesh(lampGeo, lampMat, lanterns.length);
  lanterns.forEach((l, i) => {
    _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, l.r);
    _m.compose(_p.set(l.x, l.y - 0.05, l.z), _q, _s.set(1, 1, 1));
    lanM.setMatrixAt(i, _m);
    lampM.setMatrixAt(i, _m);
    lanM.setColorAt(i, _c.setHSL(0.1, 0.06, 0.75, THREE.SRGBColorSpace));
  });
  lanM.castShadow = true;
  group.add(lanM, lampM);
  addGrime(lanM);

  // cọc gỗ cũ dọc các đường đất (đường chính dày hơn, đường vòng / nhánh thưa hơn); bỏ chỗ gần suối / đường khác
  const posts = [];
  ROUTES.forEach((D, ri) => {
    if (D.type != DIRT || D.road) return; // đường nhựa bến cảng: không cọc gỗ
    const gap = ri == 0 ? 11 : 19,
      KP = rngKit(mulberry32(ri == 0 ? 808 : 900 + ri)),
      R0 = ri == 0 ? K : KP;
    let lastP = -10;
    for (const p of D.pts) {
      if (p.s - lastP < gap || p.s < 4 || p.s > D.len - 3) continue;
      lastP = p.s;
      for (const sd of [-1, 1]) {
        if (R0.rng() < 0.35) continue;
        const o = sd * (D.width * 0.5 + 0.45),
          x = p.x - p.tz * o,
          z = p.z + p.tx * o,
          h = R0.r(0.7, 1.0),
          t = R0.r(-0.08, 0.08);
        if (ri > 0 && (routeAt(x, z) != D || pathDist(x, z) < D.width * 0.5 + 0.2 || isClearX(x, z))) continue;
        posts.push({
          x,
          z,
          y: meshH(x, z),
          h,
          t,
          r: R0.r(0, 6.28),
          c: R0.r(0, 1),
        });
      }
    }
  });
  // cọc gỗ xẻ vuông, đầu vát, UV theo mét: Raw Plank Wall (CC0) dãi nắng, xám bạc
  const postGeo = new THREE.CylinderGeometry(0.07, 0.085, 1, 4, 3).rotateY(Math.PI / 4).translate(0, 0.5, 0);
  {
    const p = postGeo.attributes.position,
      uv = postGeo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0.99 && Math.abs(p.getX(i)) + Math.abs(p.getZ(i)) > 0.01) p.setY(i, 0.97 + p.getX(i) * 0.25);
      uv.setXY(i, uv.getX(i) * 0.17 + 0.3, p.getY(i) * 0.55);
    }
    postGeo.computeVertexNormals();
  }
  const postMat = matte(pbrMat('raw_plank_wall', texSize, 1), {
    ...WEATHERED,
    sat: 0.35,
  });
  postMat.color.setRGB(0.95, 0.85, 0.74);
  const postM = new THREE.InstancedMesh(postGeo, postMat, posts.length);
  posts.forEach((p, i) => {
    _q.setFromEuler(_e.set(p.t, p.r, -p.t));
    _m.compose(_p.set(p.x, p.y - 0.15, p.z), _q, _s.set(1, p.h + 0.15, 1));
    postM.setMatrixAt(i, _m);
    postM.setColorAt(i, _c.setScalar(0.75 + p.c * 0.35));
  });
  postM.receiveShadow = true;
  postM.castShadow = true;
  group.add(postM);
  addGrime(postM);

  return {
    group,
    stats: {
      flags: flags.length,
      steps: steps.length,
      lanterns: lanterns.length,
      posts: posts.length,
    },
    /** Cho chế độ đi bộ: mặt bậc đá (để đứng lên) + đèn đá, cọc gỗ (để va chạm) */
    walk: { steps, lanterns, posts },
    /** Đèn đá sáng dần khi trời tối (0..1) */
    setNight(k) {
      lampMat.emissiveIntensity = k * 5;
    },
  };
}
