/* Ráp cảnh 3D: renderer, ánh sáng, máy quay, cập nhật theo vị trí mặt trời, vòng lặp, chất lượng */
import * as THREE from 'three';
// thời tiết: móc vật liệu toàn cục phải nạp trước mọi module cảnh
import './weatherhook.js';
import { createWeather } from './weather.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { addBirds } from './birds.js';
import { CL_DAY, CL_NIGHT, CL_ORG, CL_PINK, addClouds } from './clouds.js';
import { createComposer } from './post.js';
import { addSky } from './sky.js';
import { createSunPath } from './sunPath.js';
import { CAM0, IC, addIslets, addTerrain, hAt } from './terrain.js';
import { addLighthouse } from './lighthouse.js';
import { WIND } from './util.js';
import { addBigSummit } from './bigsummit.js';
import { grimeGroundAt, grimeStats, initGrime, updateGrime } from './groundgrime.js';
import { addWatchtower } from './watchtower.js';
import { addZipline } from './zipline.js';
import { addCamp } from './camp.js';
import { addPagoda } from './pagoda.js';
import { addPaths } from './paths.js';
import { QUALITY, buildVegetation, layoutOf, loadGrassClumps, trunks } from './vegetation.js';
import { createWalker } from './walk.js';
import { addProps, loadModels } from './props.js';
import { DRESS_MODELS, addDressing } from './dressing.js';
import { addTunnel } from './tunnel.js';
import { addStream } from './stream.js';
import { addMillInterior } from './mill.js';
import { addBridges } from './bridges.js';
import { addFlowers } from './flowers.js';
import { BARN_MODELS, addBarn } from './barn.js';
import { PEACH_TRUNKS, addPeach } from './peach.js';
import { TERRAIN_DETAIL } from './terrain.js';
import { addSurf, addWater, polarGrid } from './water.js';
import { addMountainPatch, addMountainProps } from './mtnpatch.js';
import { addCableCar } from './cablecar.js';
import { addLake } from './lake.js';
import { SEA, addTideScene, getTideInfo, getSeaLevel, setTideOverride, updateTide, waterHeightAt } from './tide.js';
import { addGiants } from './giants.js';
import { addHarbor } from './harbor.js';
import { addBeachSets } from './beachset.js';
import { addCar } from './car.js';
import { addDive } from './dive.js';
import { addNeSplit } from './nesplit.js';
import { addHonNgoc } from './honngoc.js';
import { addHnTunnel } from './hntunnel.js';
import { addMetro } from './metro.js';
import { addBoats } from './boats.js';
import { addTerraces } from './terraces.js';
import { VILLAGE_MODELS, addVillage } from './village.js';
import { addFalls } from './falls.js';
import { addRail } from './rail.js';
import { addStationHall } from './stationhall.js';
import { addFauna } from './fauna/index.js';
import { addHelipad } from './helipad.js';
import { createOrbitPan, groundH } from './orbitpan.js';
import { createRegions, registerRegion } from './regions.js';
import { addTunnelPortals } from './portals.js';
import { createLightPool } from './lightpool.js';
import { PERF, createPerf } from './perf.js';
import { createLoader, deferBuild } from './loader.js';
import { addPower } from './power.js';
import { addRoads } from './roads.js';
import { addHnPark } from './hnpark.js';
import { underDeck } from './roadkeep.js';
import { initTexLoad, loadTex } from './texload.js';
import { ISLETS } from './terrain.js';

const ss = THREE.MathUtils.smoothstep;
const FOG_N = new THREE.Color(0.01, 0.014, 0.03),
  FOG_S = new THREE.Color(1.1, 0.5, 0.26),
  FOG_D = new THREE.Color(1.5, 1.7, 2.0),
  FOG_B = new THREE.Color(0.25, 0.16, 0.3);
const V3 = (v) => new THREE.Vector3(v.x, v.y, v.z);
const cWarm = new THREE.Color(1, 0.42, 0.16),
  cWhite = new THREE.Color(1, 0.96, 0.9);

export function createScene(stage, { onFrame } = {}) {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  stage.prepend(renderer.domElement);
  renderer.info.autoReset = false; // đếm draw call/tam giác cho cả khung hình (nhiều pass)
  // bản build: không đọc log biên dịch / kiểm tra lỗi shader (mỗi lần đọc chặn tới khi driver biên dịch xong)
  renderer.debug.checkShaderErrors = !!import.meta.env.DEV;
  // texture KTX2 / Basis (texload.js): chọn định dạng nén theo GPU — trước khi module nào tạo texture
  initTexLoad(renderer);
  // tên GPU thật (để chọn chất lượng tự động)
  const gpu = (() => {
    const gl = renderer.getContext(),
      ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
  })();
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(50, 1, 0.5, 80000);
  // nạp nền (loader.js): mọi nhóm gốc thêm vào cảnh giữ ẩn tới khi shader biên dịch xong (song song), gần tâm nhìn trước
  const loader = createLoader({
    renderer,
    scene,
    cam,
    rt: () => composer.readBuffer,
    focus: () => (walker.active || !orbit ? cam.position : orbit.focus),
    beforeCompile: () => lightPool.refresh(),
  });
  window.__sxLoad = loader.marks;

  const { sky, su, stars, twi, refreshEnv, setMoon } = addSky(scene, renderer);
  const water = addWater(scene);
  addTerrain(scene);
  let veg = null,
    flowers = null;
  const paths = addPaths(scene);
  let stepCb = null,
    landCb = null;
  const walker = createWalker({
    cam,
    dom: renderer.domElement,
    paths: paths.walk,
    onStep: (...a) => stepCb && stepCb(...a),
    onLand: (...a) => landCb && landCb(...a),
  });
  // đường hầm: dựng ngay (đèn lồng CC0 thêm khi model tải xong)
  let tunnel = addTunnel(scene, { level: 'mid' });
  walker.addStatic({ segs: tunnel.colliders.segs, zones: tunnel.zones });
  // suối + nhà guồng nước (dựng lại theo mức chất lượng cùng vật dựng thêm)
  let stream = addStream(scene, { level: 'mid' });
  // trong nhà cối nước: máy phát điện, bảng điện, đèn (dựng lại cùng suối)
  let mill = addMillInterior(scene, { level: 'mid' });
  mill.castInto(stream.group);
  let bridges = addBridges(scene, { level: 'mid' });
  const { clouds, cloudU } = addClouds(scene);
  const { surfU } = addSurf(scene);
  const birds = addBirds(scene);
  // sinh vật: cá heo, cá nhảy, cua, đom đóm, bướm, chim rừng (fauna/)
  const fauna = addFauna(scene, { getVeg: () => veg && veg.group });
  // hải đăng leo được (cầu thang xoắn, phòng đèn, ban công) — va chạm + sàn đi bộ
  const lighthouse = addLighthouse(scene, { level: 'mid' });
  walker.addStatic({ segs: lighthouse.colliders.segs, circles: lighthouse.colliders.circles, zones: [lighthouse.zone] });
  // nhà kho (vào được) + cụm đào đỏ cạnh kho
  const barn = addBarn(scene);
  walker.addStatic({ segs: barn.colliders.segs, circles: [...barn.colliders.circles, ...PEACH_TRUNKS], zones: [barn.zone] });
  let peach = null;
  scene.fog = new THREE.FogExp2(0x000000, 0.00032);
  addIslets(scene);
  const cable = addCableCar(scene, { level: 'mid', hud: stage });
  walker.addStatic({ segs: cable.colliders.segs, circles: cable.colliders.circles, zones: cable.zones });
  // chân tường bẩn / rêu (vá shader trong từng công trình) + dải đất sỏi, cỏ dại ôm chân tường (gộp 2 lượt vẽ)
  initGrime(scene);
  // cây cổ thụ khổng lồ (dựng một lần): thân, rễ trụ, cành rơi + mặt rễ leo được
  const giants = addGiants(scene);
  walker.addStatic({ segs: giants.colliders.segs, circles: giants.colliders.circles, zones: [giants.zone] });
  // bến cảng bờ đông nam + ghế nằm / ô che bãi tắm phía nam (va chạm + sàn cầu tàu qua applyColliders)
  const harbor = addHarbor(scene);
  const beach = addBeachSets(scene);
  // ô tô điện VinFast lái được (đỗ trên cầu đá, đầu phía đảo chính)
  const car = addCar(scene, { walker, dom: renderer.domElement, hud: stage });
  // hầm đi bộ dưới đáy biển đảo chính <-> Hòn Ngọc (hnroute.js / hntunnel.js)
  const hnTunnel = addHnTunnel(scene);
  walker.addStatic({ segs: hnTunnel.colliders.segs, zones: hnTunnel.zones });
  // thuyền du lịch (bến gỗ dưới ga cáp treo B): lên tàu, đi lại trên boong, cầm lái quanh các đảo
  const boats = addBoats(scene, { water, hud: stage });
  walker.addStatic({ segs: boats.colliders.segs, circles: boats.colliders.circles, zones: boats.zones });
  // nhà máy điện hạt nhân Hòn Tây + đường dây 220 kV + TBA các đảo (power.js tự đăng ký va chạm + vùng)
  let power = null;
  deferBuild({ name: 'power', center: { x: -2600, z: 150 }, radius: 1100, build() { power = addPower(scene, { walker }); power.setNight(nightK); } });
  // đường ô tô + cầu cạn ô tô + Cầu Hòn Ngọc + làn ô tô trên cầu chung (roads.js, dữ liệu routes-plan.js)
  const roads = addRoads(scene, { walker, level: 'mid' });
  const hnPark = addHnPark(scene, { walker }); // bãi đỗ mũi bắc Hòn Ngọc + biển Cầu Hòn Ngọc (hnpark.js)
  // tàu hỏa Hòn Tây – Bản Mây – Hoàng Hôn: ray, Cầu Tây + Cầu Mây (kết cấu), 3 ga, tàu khách + tàu hàng (rail.js)
  // dựng trễ (loader.js): tuyến qua 3 đảo, ga Hoàng Hôn trên đảo chính -> tâm giữa tuyến, bán kính phủ cả 3 ga
  let rail = null;
  deferBuild({ name: 'rail', center: { x: -1200, z: 250 }, radius: 1500, build() { rail = addRail(scene, { walker, hud: stage }); rail.setNight(nightK); } });
  // sảnh Ga Hoàng Hôn (cắt vào sườn đồi, cửa sau nối hầm nhánh từ hầm chính) + đường ngang ray × đường bắc (stationhall.js)
  const hhHall = addStationHall(scene, { walker });
  // tàu điện ngầm M1 (metro.js / metrosite.js): 4 ga ngầm, hầm, đoàn tàu tự động, thang máy kiốt — tự addStatic + registerRegion.
  // Dựng trễ (loader.js): tuyến Hòn Tây – Bến Mây – Hoàng Hôn, tâm giữa tuyến; xong thì áp lại va chạm vật dựng (metro bọc walker.setProps)
  let metro = null;
  deferBuild({ name: 'metro', center: { x: -1150, z: 420 }, radius: 1450, build() { metro = addMetro(scene, { walker, cam, water, renderer }); applyColliders(); } });

  /* Đảo khác: dựng trễ (loader.js deferBuild) — lúc rảnh sau khi đảo chính đã hiện, hoặc ngay khi máy quay tới gần.
   * Biến = null tới khi dựng xong: mọi chỗ dùng phải chịu được null (?.). afterBuild(): áp lại trạng thái hiện tại (mặt trời, chất lượng, model, va chạm). */
  let mtn = null,
    terraces = null,
    village = null,
    bigSummit = null,
    lake = null,
    watchtower = null,
    pagoda = null,
    zipline = null,
    camp = null,
    falls = null,
    ne = null,
    heli = null,
    honNgoc = null;
  const ISLE = (id) => ISLETS.find((q) => q.id == id);
  const MTN_I = ISLE('mtn'),
    NE_I = ISLE('ne'),
    SW_I = ISLE('sw');
  const near = (I) => ({ center: { x: I.x, z: I.z }, radius: I.r });
  function afterBuild() {
    if (lastSun) setSun(lastSun.v, lastSun.day);
    if (quality) {
      lake?.setQuality(quality);
    }
    if (models) {
      pagoda?.addModels(models);
      village?.addModels(models);
      if (ne && !neProps && quality) neProps = { circles: ne.setModels(models, quality).circles };
    }
    applyColliders();
  }
  const MTN_PARTS = [
    () => {
      // Đảo núi lớn: cả đảo đi bộ được (lưới chia ô, mức chi tiết theo khoảng cách); cáp treo vượt biển (2 ga, cột, cabin) — va chạm + sàn ga
      mtn = addMountainPatch(scene);
    },
    () => {
      // ruộng bậc thang (sườn đông bắc Đảo núi lớn): mặt ruộng chia ô theo khoảng cách, lúa lay theo gió, suối
      terraces = addTerraces(scene);
    },
    () => {
      // Bản Mây dưới chân ruộng bậc thang: nhà sàn (một nhà vào được), cối giã gạo sức nước, gà, trâu, khói bếp
      village = addVillage(scene, { level: 'mid' });
    },
    () => {
      // chòi ngắm cảnh trên đỉnh Đảo núi lớn + biển chỉ đường gỗ trên các đường mòn
      bigSummit = addBigSummit(scene);
      walker.addStatic({ segs: bigSummit.colliders.segs, circles: bigSummit.colliders.circles, zones: bigSummit.zones });
    },
    () => {
      // Hồ Núi Mây trên Đảo núi lớn: mặt nước phản chiếu, bờ sỏi, lau sậy, súng, suối, bến gỗ + thuyền — chặn nước sâu, sàn bến
      lake = addLake(scene, { sea: water, level: 'mid' });
      walker.addStatic({ zones: [lake.zone] });
      lake.onColliders = () => applyColliders();
    },
    () => {
      // tháp canh trên sườn đông Đảo núi lớn (cầu thang trong thân tháp, sàn đua, đường mòn đá)
      watchtower = addWatchtower(scene, { level: 'mid' });
      walker.addStatic({ segs: watchtower.colliders.segs, circles: watchtower.colliders.circles, zones: watchtower.zones });
    },
    () => {
      // chùa Vân Sơn trên sườn tây bắc Đảo núi lớn (cổng tam quan, bậc đá, sân, chính điện, tháp chuông: E thỉnh chuông)
      pagoda = addPagoda(scene, { hud: stage });
      walker.addStatic({ segs: pagoda.colliders.segs, circles: pagoda.colliders.circles, zones: pagoda.zones });
    },
    () => {
      // zipline từ sàn đua tháp canh xuống bãi biển
      zipline = addZipline(scene, { level: 'mid', hud: stage });
      walker.addStatic({ segs: zipline.colliders.segs, circles: zipline.colliders.circles, zones: zipline.zones });
    },
    () => {
      // khu cắm trại ven hồ Núi Mây (lều, lửa trại, ghế, bàn, võng, đèn LED, bến câu, xe bán tải)
      camp = addCamp(scene);
      walker.addStatic({ segs: camp.colliders.segs, circles: camp.colliders.circles, zones: camp.zones });
    },
    () => {
      // Thác Mây: hồ Núi Mây tràn xuống vách đá, hồ chân thác, suối ra biển, bậc đá, hốc sau màn nước
      falls = addFalls(scene, { level: 'mid' });
      walker.addStatic({ zones: [falls.zone] });
    },
  ];
  MTN_PARTS.forEach((build, i) => deferBuild({ name: 'mtn' + i, ...near(MTN_I), pri: i * 30, build: () => (build(), afterBuild()) }));
  {
    // lúa không vẽ trong lượt phản chiếu mặt biển (quá nhỏ để thấy, rất nhiều tam giác)
    const br = water.onBeforeRender;
    water.onBeforeRender = function (...a) {
      if (!terraces) return br.apply(this, a);
      const v = terraces.rice.visible;
      terraces.rice.visible = false;
      br.apply(this, a);
      terraces.rice.visible = v;
    };
  }
  deferBuild({
    name: 'vongHai',
    ...near(NE_I),
    build() {
      // Đảo Vọng Hải bổ đôi: hẻm vực + eo biển, cầu treo, 2 hầm, đường mòn đá (nesplit.js) — va chạm + sàn cầu / hầm / bậc
      ne = addNeSplit(scene, { level: 'mid' });
      walker.addStatic({ segs: ne.colliders.segs, circles: ne.colliders.circles, zones: ne.zones });
      // bãi đáp trực thăng trên mỏm phẳng nửa đông Đảo Vọng Hải: sàn bê tông, vạch sơn, đèn viền, ống gió, lan can, trực thăng đỗ
      heli = addHelipad(scene, { level: 'mid' });
      walker.addStatic({ segs: heli.colliders.segs, circles: heli.colliders.circles, zones: [heli.zone] });
      afterBuild();
    },
  });
  deferBuild({
    name: 'honNgoc',
    ...near(SW_I),
    build() {
      // Hòn Ngọc: quán cà phê ngắm hoàng hôn trên cọc + bungalow + lối đá, võng, ghế bố — va chạm + sàn đi bộ
      honNgoc = addHonNgoc(scene);
      walker.addStatic({ segs: honNgoc.colliders.segs, circles: honNgoc.colliders.circles, zones: honNgoc.zones });
      afterBuild();
    },
  });
  /* Ánh sáng */
  const hemi = new THREE.HemisphereLight(0xbcd4ff, 0x3a3020, 0.35);
  scene.add(hemi);
  const sunL = new THREE.DirectionalLight(0xffffff, 3);
  sunL.castShadow = true;
  sunL.shadow.mapSize.set(2048, 2048);
  sunL.shadow.bias = -0.0004;
  sunL.shadow.normalBias = 0.2; // vừa đủ chống "mụn bóng", ít làm bóng tách khỏi chân vật
  Object.assign(sunL.shadow.camera, {
    left: -220,
    right: 220,
    top: 220,
    bottom: -220,
    near: 10,
    far: 1200,
  });
  sunL.target.position.set(IC.x, 0, 0);
  scene.add(sunL, sunL.target);

  const path = createSunPath(scene);
  const { composer, bloom, grade, ao } = createComposer(renderer, scene, cam);
  // bơi + lặn ở điểm lặn (Hòn Ngọc, nam đảo chính): rạn san hô, cá, xác tàu, hậu kỳ dưới nước
  const dive = addDive(scene, { cam, walker, composer, water, stage });
  // thời tiết: mây, mưa, giông, sương sớm, cầu vồng; ghi đè ánh sáng/sương/nước sau setSun
  const weather = createWeather({ scene, renderer, cam, su, sky, hemi, sunL, cloudU, clouds, water, surfU, bloom, grade, stars, birds });

  /* Máy quay */
  cam.position.copy(CAM0);
  const ctl = new OrbitControls(cam, renderer.domElement);
  ctl.enableDamping = true;
  ctl.dampingFactor = 0.06;
  ctl.enablePan = false;
  ctl.minDistance = 4;
  ctl.maxDistance = 400;
  ctl.rotateSpeed = 0.5;
  // pan / bay tới đảo khắp cụm đảo (orbitpan.js: bật pan, zoom xa, near/fog/bóng/LOD theo tâm nhìn)
  const orbit = createOrbitPan({ cam, ctl, dom: renderer.domElement, scene });
  orbit.onUser(() => (goal = null));
  let goal = null;
  /** Quay máy về hướng mặt trời (v: {x,y,z} đơn vị). */
  function lookSun(v, smooth = true) {
    v = V3(v);
    if (walker.active) {
      // đang đi bộ: quay đầu về phía mặt trời
      const p = cam.position;
      cam.lookAt(p.x + v.x * 50, p.y + Math.max(0, v.y) * 15, p.z + v.z * 50);
      return;
    }
    orbit.cancel();
    const dir = new THREE.Vector3(v.x, 0, v.z).normalize();
    if (!isFinite(dir.x)) dir.set(-1, 0, 0);
    goal = {
      pos: CAM0.clone()
        .addScaledVector(dir, -12)
        .setY(CAM0.y + 3),
      tgt: CAM0.clone()
        .addScaledVector(dir, 40)
        .setY(CAM0.y + 1 + 40 * Math.tan(Math.min(Math.max(v.y, 0), 0.2))),
    };
    if (!smooth) {
      cam.position.copy(goal.pos);
      ctl.target.copy(goal.tgt);
      goal = null;
    }
  }

  /* Cập nhật toàn cảnh theo hướng mặt trời */
  const sunCol = new THREE.Color(),
    tmpC = new THREE.Color();
  let lhNight = 0,
    nightK = 0,
    lastEnvKey = -999,
    envDirty = true;
  let sunNow = new THREE.Vector3(-1, 0, 0);
  const moonDir = new THREE.Vector3();
  let lastSun = null;
  function setSun(v, day) {
    v = V3(v);
    lastSun = { v: v.clone(), day };
    sunNow.copy(v);
    const alt = Math.asin(Math.max(-1, Math.min(1, v.y))) / (Math.PI / 180);
    su.sunPosition.value.copy(v);
    water.material.uniforms.sunDirection.value.copy(v).normalize();
    const day01 = ss(alt, -4, 10);
    sunCol.copy(cWarm).lerp(cWhite, ss(alt, 1, 28));
    // mặt trăng: ngược phía mặt trời, cao ~35°; ban đêm đèn mặt trời thành ánh trăng (vẫn đổ bóng)
    moonDir.set(-v.x, 0, -v.z);
    if (moonDir.lengthSq() < 1e-6) moonDir.set(1, 0, 0);
    moonDir.normalize().setY(0.7).normalize();
    const moonK = 1 - ss(alt, -9, -2);
    setMoon(moonDir, 0.15 + 0.85 * moonK);
    if (alt > -2) {
      sunL.color.copy(sunCol);
      sunL.intensity = 3.2 * ss(alt, -1.5, 6);
      sunL.position.copy(v).multiplyScalar(600).add(sunL.target.position);
    } else {
      sunL.color.setRGB(0.55, 0.66, 1);
      sunL.intensity = 0.45 * moonK;
      sunL.position.copy(moonDir).multiplyScalar(600).add(sunL.target.position);
    }
    lake?.setSun(alt > -2 ? v : moonDir, sunL.color, sunL.intensity / 3.2, 0.05 + 0.95 * day01, 1 - ss(alt, -6, 1));
    heli?.setNight(1 - ss(alt, -6, 1));
    falls?.setSun(alt > -2 ? v : moonDir, sunL.color, sunL.intensity / 3.2, 0.05 + 0.95 * day01, scene.fog && scene.fog.color);
    twi.material.uniforms.mw.value = 1 - ss(alt, -16, -10);
    // bloom: ban ngày trời rất sáng (HDR) -> nâng ngưỡng để chỉ đĩa mặt trời/vệt nắng tỏa sáng, không làm mờ đục cả cảnh
    // ban ngày Preetham quá sáng so với cảnh -> trời trắng bệch sau ACES; hạ độ sáng riêng bầu trời để giữ màu xanh
    su.skyK.value = 1 - 0.6 * ss(alt, 5, 35);
    bloom.threshold = 2.4 + 9 * ss(alt, 4, 30);
    bloom.strength = 0.3 + 0.15 * ss(alt, 4, 30);
    water.material.uniforms.sunColor.value.copy(sunCol).multiplyScalar(ss(alt, -2, 3));
    hemi.intensity = 0.04 + 0.4 * day01 + 0.25 * ss(alt, 10, 40);
    hemi.color.setRGB(0.55 + 0.2 * day01, 0.65 + 0.15 * day01, 1);
    su.rayleigh.value = 2.4 + 1.2 * (1 - ss(alt, 0, 25));
    su.mieCoefficient.value = 0.0025;
    su.turbidity.value = 3 + 7 * (1 - ss(alt, 0, 30));
    // ban ngày phơi sáng cao hơn cho cảnh sáng sủa (bầu trời đã hạ riêng bằng skyK); hoàng hôn giữ nguyên
    renderer.toneMappingExposure = 0.25 + 0.4 * ss(alt, 5, 40) + 0.12 * (1 - ss(alt, -8, 0));
    {
      const a = ss(alt, -8, 2),
        b = ss(alt, 2, 20),
        c = 1 - Math.abs(THREE.MathUtils.clamp((alt + 4) / 6, -1, 1));
      scene.fog.color
        .copy(FOG_N)
        .lerp(FOG_B, c * 0.8)
        .lerp(tmpC.copy(FOG_S).lerp(FOG_D, b), a);
      water.material.uniforms.waterColor.value.setRGB(0.01 + 0.03 * b, 0.08 + 0.16 * b, 0.11 + 0.2 * b);
    }
    {
      const L = ss(alt, -8, 2),
        D = ss(alt, 2, 22);
      cloudU.sunDir.value.copy(v);
      cloudU.uLit.value
        .copy(CL_PINK)
        .lerp(CL_ORG, ss(alt, -4, 1))
        .lerp(CL_DAY, D)
        .multiplyScalar(L)
        .add(CL_NIGHT);
      cloudU.uShade.value.copy(scene.fog.color).multiplyScalar(0.55).add(CL_NIGHT);
    }
    twi.material.uniforms.sunDir.value.copy(v);
    twi.material.uniforms.k.value = (1 - ss(alt, -3, 1.5)) * (0.12 + 0.88 * ss(alt, -17, -9));
    twi.material.uniforms.night.value = 1 - ss(alt, -14, -6);
    surfU.col.value
      .copy(sunCol)
      .multiplyScalar(0.25 + 1.6 * ss(alt, -2, 10))
      .add(tmpC.copy(scene.fog.color).multiplyScalar(0.35));
    grade.uniforms.warm.value = Math.max(0, 1 - Math.abs(alt - 2) / 10) * 0.8;
    stars.material.opacity = 1 - ss(alt, -12, -3);
    const night = 1 - ss(alt, -8, -1);
    lhNight = night;
    paths.setNight(1 - ss(alt, -6, 1));
    tunnel.setNight(1 - ss(alt, -6, 1));
    hnTunnel.setNight(1 - ss(alt, -6, 1));
    nightK = 1 - ss(alt, -6, 1);
    barn.setDay(1 - nightK);
    bridges.setNight(nightK);
    cable.setNight(nightK);
    bigSummit?.setNight(nightK);
    harbor.setNight(nightK);
    car.setNight(nightK);
    watchtower?.setNight(nightK);
    zipline?.setNight(nightK);
    camp?.setNight(nightK);
    ne?.setNight(nightK);
    honNgoc?.setSun(alt);
    boats.setNight(nightK);
    pagoda?.setNight(nightK);
    village?.setNight(nightK);
    rail?.setNight(nightK);
    hhHall.setNight(nightK);
    power?.setNight(nightK);
    roads.setNight(nightK);
    hnPark.setNight(nightK);
    fauna.setSun(alt, v.x);
    // làm mới PMREM khi mặt trời đổi độ cao 0.5° hoặc phương vị 3°
    const key = Math.round(alt * 2) * 1000 + Math.round((Math.atan2(v.x, v.z) * 57.3) / 3) + day * 1e6;
    if (key !== lastEnvKey) {
      lastEnvKey = key;
      envDirty = true;
    }
    weather.onSun(alt, v);
    return alt;
  }

  /* Model CC0 + vật dựng thêm: nạp nền, xong thì dựng cây lớn / cầu gỗ / đá / cây gãy */
  const MODEL_IDS = ['namaqualand_boulder_02', 'rock_07', 'dead_tree_trunk', 'dead_tree_trunk_02', 'tree_stump_01', 'tree_stump_02', 'wooden_lantern_01', ...DRESS_MODELS, ...BARN_MODELS, ...VILLAGE_MODELS];
  let models = null,
    props = null,
    dressing = null,
    mtnProps = null,
    tideProps = null,
    neProps = null;
  function buildProps() {
    if (!models) return;
    if (props) {
      scene.remove(props.group);
      props.group.traverse((o) => (o.isInstancedMesh ? o.dispose() : o.isMesh && o.geometry.dispose()));
    }
    props = addProps(scene, models, quality);
    if (dressing) {
      scene.remove(dressing.group);
      dressing.group.traverse((o) => o.isInstancedMesh && o.dispose());
    }
    dressing = addDressing(scene, models, quality);
    mill.setModels(models);
    if (mtnProps) {
      scene.remove(mtnProps.group);
      mtnProps.group.traverse((o) => o.isInstancedMesh && o.dispose());
    }
    mtnProps = addMountainProps(scene, models, quality);
    // thuỷ triều: đá ngầm rêu tảo, hà bám cọc cầu tàu, vũng nước, phao (cần vị trí cọc từ addProps)
    if (tideProps) tideProps.dispose();
    tideProps = addTideScene(scene, models, quality);
    neProps = ne ? { circles: ne.setModels(models, quality).circles } : null;
    // đường hầm dựng lại theo mức chất lượng (texture 512 ở Thấp) + đèn lồng CC0
    scene.remove(tunnel.group);
    tunnel.group.traverse((o) => o.isMesh && o.geometry.dispose());
    tunnel = addTunnel(scene, {
      level: quality,
      lantern: models.wooden_lantern_01,
    });
    tunnel.setNight(nightK);
    applyColliders();
    stats.props = props.stats;
  }
  /** Va chạm vật dựng thêm + suối / nhà guồng + cầu dài */
  function applyColliders() {
    const X = [props ? props.colliders : {}, dressing ? dressing.colliders : {}, stream.colliders, bridges.colliders, mill.colliders, mtnProps ? mtnProps.colliders : {}, lake ? lake.colliders() : {}, tideProps ? tideProps.colliders : {}, harbor.colliders, beach.colliders, neProps || {}, village ? village.colliders : {}, falls ? falls.colliders() : {}],
      cat = (k) => [].concat(...X.map((c) => c[k] || []));
    walker.setProps({
      circles: underDeck(cat('circles')), // vật dưới gầm cầu / dưới vách bãi đỗ không chặn mặt đường (roadkeep.js)
      segs: cat('segs'),
      decks: cat('decks'),
    });
  }
  /** Dựng lại suối + cầu theo mức chất lượng (texture 512 ở Thấp) */
  function rebuildExtras(q) {
    for (const o of [stream, bridges]) {
      scene.remove(o.group);
      o.group.traverse((m) => m.isMesh && m.geometry.dispose());
    }
    stream = addStream(scene, { level: q });
    mill.dispose();
    mill = addMillInterior(scene, { level: q });
    mill.castInto(stream.group);
    if (models) mill.setModels(models);
    bridges = addBridges(scene, { level: q });
    bridges.setNight(nightK);
    applyColliders();
  }
  // cụm cỏ 3D CC0 (Vừa / Cao): cỏ tự thêm vào khi nạp xong
  loadGrassClumps().catch((e) => console.warn('[model] không tải được cụm cỏ 3D, chỉ dùng thẻ cỏ', e));
  const modelsReady = loadModels(MODEL_IDS)
    .then((M) => {
      models = M;
      barn.addModels(M);
      pagoda?.addModels(M);
      village?.addModels(M);
      if (quality) buildProps();
      return true;
    })
    .catch((e) => {
      console.warn('[model] không tải được model CC0, bỏ qua đá / gốc cây / cây lớn', e);
      return false;
    });
  // texture chi tiết cho mặt đất (cỏ lá / cát), bật khi cả hai đã tải
  {
    let n = 0;
    const L = [
      ['grass', 'leafy_grass', 'diffuse'],
      ['sand', 'sand_03', 'diffuse'],
      ['sandN', 'sand_03', 'nor_gl'],
      ['wet', 'damp_beach_sand_02', 'diffuse'],
      ['wetN', 'damp_beach_sand_02', 'nor_gl'],
      ['rock', 'rock_face_03', 'diffuse'],
    ];
    const done = () => ++n == L.length && (TERRAIN_DETAIL.k.value = 1);
    for (const [k, id, map] of L) {
      const t = loadTex(import.meta.env.BASE_URL + 'assets/textures/' + id + '_' + map + '_1024.webp', done);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      if (map == 'diffuse') t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      TERRAIN_DETAIL[k].value = t;
    }
  }

  // vùng / culling (regions.js): nhóm gốc của cảnh tự thành vùng; ẩn khi bị núi che, khi ở trong hầm mà không lọt qua cửa;
  // mesh nhỏ hơn ~1 điểm ảnh bỏ vẽ, vật nhỏ ở xa thôi đổ bóng / giản lược hình; mô phỏng xa chạy thưa (REG.step)
  const REG = createRegions({ scene, cam, renderer, hAt: groundH, quality: () => quality });
  addTunnelPortals();
  registerRegion({ name: 'mainIsland', center: { x: IC.x, z: IC.y }, radius: 260, occlude: false });
  // bể 8 đèn điểm (lightpool.js): mỗi điểm ảnh chỉ lặp 8 đèn thay vì ~18; chọn đèn đang bật có tầm chiếu trong khung nhìn
  const lightPool = createLightPool(scene, cam, 8);
  {
    // lượt phản chiếu mặt biển (texture 1024): bỏ thêm vật nhỏ hơn 1 texel phản chiếu
    const br = water.onBeforeRender;
    water.onBeforeRender = function (...a) {
      REG.reflect(() => br.apply(this, a));
    };
  }

  /* Chất lượng: 'low' | 'mid' (mặc định) | 'high' */
  let quality = null,
    frame = 0,
    stats = {};
  const waterBR = water.onBeforeRender;
  function setQuality(q) {
    if (!QUALITY[q]) q = 'mid';
    if (q == quality) return stats;
    quality = q;
    fauna.setLevel(q);
    const low = q == 'low',
      high = q == 'high';
    renderer.setPixelRatio(low ? 1 : Math.min(devicePixelRatio, 2));
    sunL.castShadow = !low;
    const ms = high ? 4096 : 2048;
    if (sunL.shadow.mapSize.x != ms) {
      sunL.shadow.mapSize.set(ms, ms);
      if (sunL.shadow.map) {
        sunL.shadow.map.dispose();
        sunL.shadow.map = null;
      }
    }
    sunL.shadow.radius = high ? 2 : 1;
    bloom.enabled = !low;
    // SSAO: Thấp tắt; Vừa nửa độ phân giải; Cao đủ độ phân giải, nhiều mẫu hơn
    ao.setup({ ao: !low, scale: high ? 1 : 0.5, samples: high ? 16 : 10 });
    // sóng Gerstner: Thấp 3 lớp lưới thưa; Vừa 6 lớp; Cao 8 lớp lưới dày
    const wu = water.material.uniforms;
    wu.gCount.value = low ? 3 : high ? 8 : 6;
    water.geometry.dispose();
    water.geometry = low ? polarGrid(90, 128) : high ? polarGrid(230, 360) : polarGrid(170, 256);
    // máy yếu: phản chiếu mặt biển vẽ lại cách 1 khung hình
    water.onBeforeRender = low
      ? function (...a) {
          if (frame % 2 == 0) waterBR.apply(this, a);
        }
      : waterBR;
    // dựng lại thực vật theo mức chi tiết
    const t0 = performance.now();
    if (veg) {
      scene.remove(veg.group);
      veg.dispose();
    }
    veg = buildVegetation(q);
    if (flowers) flowers.dispose();
    flowers = addFlowers(scene, q);
    if (peach) peach.dispose();
    peach = addPeach(scene, q);
    giants.setLevel(q);
    rebuildExtras(q);
    lake?.setQuality(q);
    dive.setQuality(q);
    walker.setTrees(trunks(q));
    scene.add(veg.group);
    stats = {
      quality: q,
      ...veg.stats,
      ...paths.stats,
      buildMs: Math.round(performance.now() - t0),
    };
    buildProps();
    weather.setLevel(q);
    resize();
    return stats;
  }

  // phần bên phải bị bảng biểu đồ che: dời tâm phối cảnh sang trái để chân trời/mặt trời nằm giữa vùng còn thấy
  let inset = 0;
  function setInset(px) {
    inset = Math.max(0, Math.round(px) || 0);
    resize();
  }
  function resize() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    bloom.resolution.set(w, h);
    const ins = inset < w * 0.6 ? inset : 0;
    cam.aspect = (w + ins) / h;
    if (ins) cam.setViewOffset(w + ins, h, ins, 0, w, h);
    else cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(stage);
  resize();

  // đo hiệu năng: overlay ?perf / F3, __perf.snapshot()
  const perf = createPerf({ renderer, scene, stage, regions: REG });
  let last = performance.now();
  function start() {
    // môi trường PMREM phải có trước khi biên dịch (thuộc tính envMap nằm trong khoá chương trình)
    refreshEnv();
    envDirty = false;
    loader.start();
    renderer.setAnimationLoop((t) => {
      const dt = Math.min(100, t - last);
      last = t;
      frame++;
      perf.frameStart();
      let sd; // dt cộng dồn của mô phỏng chạy thưa (REG.step)
      if (onFrame) onFrame(dt);
      // nội suy/giảm chấn theo thời gian thực (không phụ thuộc FPS)
      const k60 = dt / 16.667;
      ctl.dampingFactor = 1 - Math.pow(1 - 0.06, k60);
      // cáp treo chạy + lên / xuống cabin; đang ngồi cabin thì máy quay theo cabin (chuột vẫn nhìn quanh)
      PERF.b('cable');
      const riding = cable.update(dt / 1000, cam, walker);
      PERF.e();
      PERF.b('zipline');
      const zipping = !!zipline && zipline.update(dt / 1000, cam, walker);
      PERF.e();
      PERF.b('car');
      const driving = car.update(dt / 1000, cam, riding || zipping);
      PERF.e();
      PERF.b('boats');
      const onBoat = boats.update(dt / 1000, cam, walker, riding || driving || zipping);
      PERF.e();
      PERF.b('rail');
      const onTrain = rail ? rail.update(dt / 1000, cam, riding || driving || zipping || onBoat) : false;
      hhHall.update(dt / 1000, rail?.trains);
      PERF.e();
      if (walker.active) {
        if (!riding && !driving && !onBoat && !zipping && !onTrain) walker.update(dt / 1000);
      } else if (goal) {
        const a = 1 - Math.pow(1 - 0.08, k60);
        cam.position.lerp(goal.pos, a);
        ctl.target.lerp(goal.tgt, a);
        if (cam.position.distanceTo(goal.pos) < 0.05) goal = null;
      } else orbit.pre(dt / 1000);
      // bóng đổ: đi bộ theo người khi xa đảo chính; quỹ đạo fit theo tâm nhìn (khung lớn dần khi lùi xa)
      orbit.fitShadow(sunL, walker.active);
      // điểm chi tiết (ô địa hình, cây, cỏ, hoa): đi bộ = máy quay; quỹ đạo = giữa máy quay và tâm nhìn
      const lp = walker.active ? cam.position : orbit.focus;
      water.material.uniforms.time.value += (dt / 1000) * 0.6;
      // thuỷ triều: mực biển theo giờ + ngày đang xem; lưới nước đi theo máy quay (sóng tính theo tọa độ thế giới nên không bị trượt)
      const sea = updateTide(dt / 1000);
      water.position.set(cam.position.x, sea, cam.position.z);
      PERF.b('tideProps');
      if (tideProps) tideProps.update();
      PERF.e();
      PERF.b('mtn');
      mtn?.update(lp);
      PERF.e();
      PERF.b('lake');
      lake?.update(WIND.value, cam.position);
      PERF.e();
      updateGrime();
      PERF.b('ne');
      ne?.update(cam.position, WIND.value, dt / 1000, walker.active);
      PERF.e();
      PERF.b('terraces');
      terraces?.update(cam.position);
      PERF.e();
      PERF.b('village');
      if (village && REG.step('village', dt / 1000) !== null) village.update(t / 1000, cam.position);
      PERF.e();
      PERF.b('falls');
      falls?.update(WIND.value, cam);
      PERF.e();
      PERF.b('heli');
      if (heli && REG.step('helipad', dt / 1000) !== null) heli.update(WIND.value, cam.position);
      PERF.e();
      // đá / gốc cây Đảo núi lớn: ẩn khi ở xa (> 1 km từ tâm đảo) — quá nhỏ để thấy, đỡ tải cả lượt vẽ phản chiếu nước
      const mtnNear = !!mtn && mtn.near(lp, 1000);
      if (mtnProps) mtnProps.group.visible = mtnNear;
      PERF.b('bigSummit');
      bigSummit?.update(cam, mtnNear);
      PERF.e();
      PERF.b('watchtower');
      if (watchtower && (sd = REG.step('watchtower', dt / 1000)) !== null) watchtower.update(sd, cam);
      PERF.e();
      PERF.b('camp');
      if (camp && REG.step('camp', dt / 1000) !== null) camp.update(WIND.value, cam, renderer.domElement.height);
      PERF.e();
      PERF.b('honNgoc');
      if (honNgoc && (sd = REG.step('honngoc', dt / 1000)) !== null) honNgoc.update(cam, sd);
      PERF.e();
      PERF.b('pagoda');
      pagoda?.update(cam, mtnNear, walker);
      PERF.e();
      PERF.b('grass');
      if (veg) veg.updateGrass(lp);
      PERF.e();
      PERF.b('flowers');
      if (flowers) flowers.update(lp);
      PERF.e();
      water.material.uniforms.gCam.value.copy(cam.position);
      WIND.value += dt / 1000;
      PERF.b('lighthouse');
      lighthouse.update(dt / 1000, lhNight, cam, weather.params);
      PERF.e();
      PERF.b('dive');
      dive.update(dt / 1000, nightK, scene.fog.color);
      PERF.e();
      PERF.b('hnTunnel');
      hnTunnel.update(dt / 1000, cam, walker.active);
      if (hnTunnel.hideWater) water.visible = false; // sâu trong hầm dưới biển: không thấy biển qua cửa nào
      PERF.e();
      PERF.b('birds');
      birds.update(WIND.value);
      PERF.e();
      PERF.b('fauna');
      fauna.update(dt / 1000, WIND.value, cam.position, { px: renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360)) });
      PERF.e();
      // suối + guồng nước + trong nhà cối: chạy thưa khi máy quay / tâm nhìn xa đảo chính
      const mainSim = REG.step('mainIsland', dt / 1000) !== null;
      PERF.b('stream');
      if (mainSim) stream.update(WIND.value);
      PERF.e();
      PERF.b('harbor');
      if (REG.step('harbor', dt / 1000) !== null) harbor.update(WIND.value);
      PERF.e();
      PERF.b('mill');
      if (mainSim) mill.update(WIND.value, stream.wheelAngle, cam.position);
      PERF.e();
      PERF.b('weather');
      weather.update(dt / 1000);
      PERF.e();
      if (weather.takeEnvDirty()) envDirty = true;
      if (envDirty && frame % (quality == 'low' ? 12 : 6) == 0) {
        envDirty = false;
        refreshEnv();
      }
      if (!walker.active) {
        ctl.update();
        // giới hạn vùng pan, tâm bám địa hình, trần mây, không chui đất, near / sương mù theo khoảng cách
        orbit.post(dt / 1000, !!goal);
        if (cam.position.y < SEA.value + 1.2) cam.position.y = SEA.value + 1.2;
      } else orbit.post(0);
      PERF.b('regions');
      REG.update(dt / 1000, { walking: walker.active, focus: orbit.focus });
      lightPool.update();
      PERF.e();
      PERF.b('loader');
      loader.tick();
      if (!loader.marks.main && !loader.pendingNear({ x: IC.x, z: IC.y }, 260)) loader.mark('main');
      PERF.e();
      renderer.info.reset();
      PERF.b('render');
      composer.render();
      PERF.e();
      perf.frameEnd();
      if (!loader.marks.first3d) loader.mark('first3d');
    });
  }

  /** Chỉ để kiểm thử (?debug): đặt máy quay, đọc thống kê */
  const debug = {
    get rail() {
      return rail;
    },
    get metro() {
      return metro;
    },
    cam(px, py, pz, tx, ty, tz) {
      goal = null;
      cam.position.set(px, py, pz);
      ctl.target.set(tx, ty, tz);
      ctl.update();
    },
    stats: () => ({
      ...stats,
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      gpu,
    }),
    hAt,
    /** vật thể đầu tiên dưới điểm màn hình (NDC -1..1) */
    pick(nx, ny) {
      const rc = new THREE.Raycaster();
      rc.setFromCamera({ x: nx, y: ny }, cam);
      return rc
        .intersectObjects(scene.children, true)
        .slice(0, 3)
        .map((h) => ({
          name: h.object.name,
          type: h.object.type,
          parent: h.object.parent && h.object.parent.name,
          id: h.instanceId,
          dist: +h.distance.toFixed(1),
          p: h.point.toArray().map((v) => +v.toFixed(1)),
        }));
    },
    find: (key, i = 0) => layoutOf(key)[i],
    scene,
  };
  /* Trạng thái cho âm thanh: máy quay, hướng nhìn, độ gần bờ, vị trí đàn hải âu */
  const SHORE = [];
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * 6.283;
    let r = 60;
    while (r < 260 && hAt(IC.x + Math.cos(a) * r, IC.y + Math.sin(a) * r) > 0) r += 2;
    SHORE.push(r);
  }
  const fwd = new THREE.Vector3(),
    fl0 = new THREE.Vector3(),
    fl1 = new THREE.Vector3();
  function audioState() {
    const p = cam.position,
      a = Math.atan2(p.z - IC.y, p.x - IC.x),
      i = Math.round((((a + 6.283) % 6.283) / 6.283) * 72) % 72,
      d = Math.abs(Math.hypot(p.x - IC.x, p.z - IC.y) - SHORE[i]);
    const shore = Math.max(0, 1 - d / 110) * Math.max(0.15, 1 - Math.max(0, p.y - 3) / 90);
    cam.getWorldDirection(fwd);
    birds.leader(0, WIND.value, fl0);
    birds.leader(1, WIND.value, fl1);
    const sn = stream.nearest(p);
    return {
      t: WIND.value,
      cam: p,
      fwd,
      shore,
      flock: fl0.distanceTo(p) < fl1.distanceTo(p) ? fl0 : fl1,
      stream: sn.pos,
      streamD: sn.d,
      spring: stream.spring,
      wheel: stream.wheel,
      wheelA: stream.wheelAngle,
      mill: mill.audio,
      cable: cable.audio(cam),
      lake: lake?.audio(cam.position),
      car: car.audio(),
      zip: zipline?.audio(),
      camp: camp?.audio,
      dive: dive.audio(),
      wx: weather.audio(),
      cafe: honNgoc?.audio(p),
      boat: boats.audio(cam),
      pagoda: pagoda?.audio(cam),
      village: village?.audio,
      falls: falls?.audio(cam.position),
      train: rail?.audio(cam),
      metro: metro?.audio(),
      fauna: fauna.audio(p),
      power: power?.audio(cam),
    };
  }
  /** Bật/tắt góc nhìn thứ nhất; ra thì trả máy quay về đúng tư thế quỹ đạo trước đó */
  function setWalk(on) {
    if (on == walker.active) return on;
    if (on) {
      goal = null;
      ctl.enabled = false;
      orbit.setEnabled(false);
      walker.enter(sunNow, {
        pos: cam.position.clone(),
        tgt: ctl.target.clone(),
      });
    } else {
      cable.abort();
      car.abort();
      boats.abort();
      zipline?.abort();
      rail?.abort();
      const pose = walker.exit();
      cam.position.copy(pose.pos);
      ctl.target.copy(pose.tgt);
      ctl.enabled = true;
      orbit.setEnabled(true);
      // F luôn đưa về góc nhìn đảo chính (trước khi đi bộ đang xoay quanh đảo khác: về góc nhìn mặc định)
      if (!orbit.nearMain(pose.tgt)) lookSun(sunNow, false);
      ctl.update();
    }
    return on;
  }
  const walk = {
    set: setWalk,
    get active() {
      return walker.active;
    },
    get locked() {
      return walker.locked;
    },
    lock: () => walker.lock(),
    on: (ev, fn) => walker.controls.addEventListener(ev, fn),
    onStep: (fn) => (stepCb = fn),
    onLand: (fn) => (landCb = fn),
    setSpeed: walker.setSpeed,
    get speed() {
      return walker.speed;
    },
    setBob: walker.setBob,
    groundAt: walker.groundAt,
    /** đang cầm lái thuyền (bản đồ nhỏ vẽ mũi tên thành thuyền) */
    get boatDriving() {
      return boats.driving;
    },
    boats: () => boats.list(),
    /** vị trí + hướng nhìn (cho bản đồ nhỏ, bản đồ lớn, la bàn) */
    pose() {
      if (car.driving) return { ...car.pose(), driving: true };
      const bp = boats.pose();
      if (bp) return bp;
      const d = cam.getWorldDirection(_poseV);
      return { x: cam.position.x, y: cam.position.y, z: cam.position.z, dx: d.x, dy: d.y, dz: d.z, car: car.marker() };
    },
  };
  const _poseV = new THREE.Vector3();
  const info = () => ({
    calls: renderer.info.render.calls,
    tris: renderer.info.render.triangles,
    pr: renderer.getPixelRatio(),
  });
  debug.walk = walk;
  // module dựng trễ: đọc qua getter (null tới khi dựng xong)
  Object.defineProperties(debug, {
    mtn: { get: () => mtn, enumerable: true },
    terraces: { get: () => terraces, enumerable: true },
    village: { get: () => village, enumerable: true },
    bigSummit: { get: () => bigSummit, enumerable: true },
    lake: { get: () => lake, enumerable: true },
    watchtower: { get: () => watchtower, enumerable: true },
    zipline: { get: () => zipline, enumerable: true },
    camp: { get: () => camp, enumerable: true },
    ne: { get: () => ne, enumerable: true },
    honNgoc: { get: () => honNgoc, enumerable: true },
    pagoda: { get: () => pagoda, enumerable: true },
    heli: { get: () => heli, enumerable: true },
    falls: { get: () => falls, enumerable: true },
  });
  debug.walker = walker;
  debug.cable = cable;
  debug.car = car;
  debug.boats = boats;
  debug.grime = grimeStats;
  debug.grimeAt = grimeGroundAt;
  debug.giants = giants;
  debug.dive = dive;
  debug.hnTunnel = hnTunnel;
  debug.roads = roads;
  debug.hnPark = hnPark;
  debug.fauna = fauna;
  debug.ctl = ctl;
  debug.camera = cam;
  debug.weather = weather;
  debug.tp = (x, z, y, tx, ty, tz) => {
    setWalk(true);
    walker.teleport(x, z, y);
    cam.lookAt(tx, ty, tz);
  };
  debug.grass = () => veg && [veg.grassCount, veg.clumpCount, flowers && flowers.count];
  debug.hide = (k) => { const o = { flowers: flowers && flowers.group, dressing: dressing && dressing.group, veg: veg && veg.group, water: water.mesh || water.water }[k]; if (o) o.visible = false; return !!o; };
  debug.tide = () => ({ sea: SEA.value, at: getSeaLevel, info: getTideInfo(), waterHeightAt });
  debug.tideSet = setTideOverride;
  debug.camPos = () => cam.position.toArray().map((v) => +v.toFixed(2));
  debug.pick = (nx, ny) => {
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(nx, ny), cam);
    return rc
      .intersectObjects(scene.children, true)
      .slice(0, 3)
      .map((h) => {
        const o = h.object,
          m = Array.isArray(o.material) ? o.material[0] : o.material;
        return [o.type, o.name, o.parent && o.parent.name, m && m.type, m && m.map && m.map.name, m && m.color && m.color.getHexString(), h.point.toArray().map((v) => +v.toFixed(2))];
      });
  };
  debug.bake = () => import('./mapdata.js').then((m) => m.bakeMap(1e6).then(() => m.BAKE));
  debug.worldMap = (o) => import('./worldmap.js').then((m) => m.worldMap(o));
  debug.orbit = orbit;
  debug.regions = REG;
  debug.renderer = renderer;
  debug.loader = loader;
  debug.lights = lightPool;
  debug.camDir = () =>
    cam
      .getWorldDirection(new THREE.Vector3())
      .toArray()
      .map((v) => +v.toFixed(2));
  return {
    setSun,
    lookSun,
    setQuality,
    setInset,
    start,
    debug,
    gpu,
    audioState,
    info,
    walk,
    /** góc nhìn quỹ đạo: bay tới đảo (id trong ISLE_NAMES, hoặc 'all' = toàn cảnh) */
    orbit: {
      flyTo(id, pose) {
        if (walker.active) return false;
        goal = null;
        return orbit.flyTo(id, pose);
      },
      isles: orbit.isles,
      get flying() {
        return orbit.flying;
      },
    },
    buildPath: (vecAt) => path.build((m) => V3(vecAt(m))),
    /** bản đồ nhỏ: nạp module dữ liệu khi cần (nướng ảnh nền theo lát) */
    mapData: () => import('./mapdata.js'),
    clearPath: path.clear,
    renderer,
    weather,
  };
}
