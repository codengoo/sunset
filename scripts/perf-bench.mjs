/* Bộ đo hiệu năng lặp lại được. Một lệnh:
 *   node scripts/perf-bench.mjs                      build + preview + Chrome profile mới, mức Cao, đo mọi điểm, so với docs/perf/baseline.json
 *   --out=f.json        nơi ghi kết quả (mặc định dist-perf.json trong thư mục tạm, in ra màn hình)
 *   --base=f.json       file gốc để so (mặc định docs/perf/baseline.json)
 *   --only=all,mainDay  chỉ vài điểm    --q=mid  mức khác    --sec=16  giây đo mỗi điểm (đặt < 15 chỉ để thử nhanh)
 *   --dist=thư_mục      đo bản build có sẵn (không build)     --shots=thư_mục  chụp ảnh từng điểm
 *   --inject=a.js,b.js --run='mã'   chèn bản thử (proto/) vào trang sau khi nạp xong, để đo trước khi đưa vào src
 *   --unlocked          bỏ vsync: đo chi phí thật mỗi khung (dùng để so tối ưu khi FPS đã chạm trần màn hình)
 * Mỗi lượt ~6 phút, không dùng máy lúc đo (chỉ có một GPU: không chạy song song). Thoát mã 2 nếu có điểm không đạt đích và có --check. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, args, build, launch, openScene, serve, sleep, vram } from './perf/browser.mjs';
import { ROADS } from '../src/scene/routes-plan.js';

const A = args(),
  SEC = +(A.sec || 16),
  q = A.q || 'high',
  only = A.only ? A.only.split(',') : null,
  BASE = path.resolve(A.base || path.join(ROOT, 'docs/perf/baseline.json')),
  OUT = path.resolve(A.out || path.join(os.tmpdir(), 'sunset-perf.json'));
const TOWER = ROADS.mtnTower.pts,
  I0 = TOWER.findIndex((p, i) => i > 20 && Math.hypot(p[0] + 1269.5, p[1] - 1065.3) < 15);

/* go: chuẩn bị rồi ổn định; run: chạy lúc bắt đầu đo (không chờ). Thứ tự có ý nghĩa: `fly`, `dusk` đo LẦN ĐẦU tới vùng mới / vào tối. */
const ORBIT = (id) => `__bench.reset();__sx.orbit.flyTo(${id});await __bench.settle(5000)`;
const POINTS = {
  fly: { name: 'Bay đảo chính → Núi Mây', t: 720, go: ORBIT(`'main',{az:0.9}`), run: `(async()=>{const o=__sx.orbit;o.flyTo('mtn');await __bench.wait(5600);o.flyTo('main',{az:0.9});await __bench.wait(5200);o.flyTo('mtn')})();0` },
  all: { name: 'Toàn cảnh 12:00', t: 720, go: ORBIT(`'all'`) },
  mainDay: { name: 'Đảo chính 12:00', t: 720, go: ORBIT(`'main',{az:0.9}`) },
  dusk: { name: 'Chuyển 12:00 → 19:30', t: 720, go: ORBIT(`'main',{az:0.9}`), run: `(async()=>{await __bench.wait(1000);__bench.setTime(1170)})();0` },
  weather: { name: 'Đổi thời tiết quang → mưa', t: 720, go: ORBIT(`'main',{az:0.9}`), run: `(async()=>{await __bench.wait(1000);__sx.weather.set('rain')})();0` },
  mainNight: { name: 'Đảo chính 19:30', t: 1170, go: ORBIT(`'main',{az:0.9}`) },
  mtnRoad: { name: 'Đường Núi Mây (đứng)', t: 720, go: `__bench.reset();__sx.car.teleport(-1269.5,1065.3,${Math.atan2(-0.745, -0.667)});__sx.tp(-1267.56,1067.03,81.5,-1269.5,81,1065.3);await __bench.settle(5000)` },
  drive: { name: 'Lái xe đường Núi Mây', t: 720, go: `__bench.reset();await __bench.drive(${JSON.stringify(TOWER)},${I0});await __bench.settle(3000)`, end: `({v:+__sx.car.state().v.toFixed(1),driving:__sx.car.driving})` },
  tunnel: { name: 'Hầm, ngã ba Hòn Ngọc', t: 720, go: `__bench.reset();__sx.tp(92.81,55.77,7.5,86.43,8.9,60.43);await __bench.settle(5000)` },
  train: { name: 'Ngồi tàu đang chạy', t: 720, go: `__bench.reset();await __bench.train();await __bench.settle(1500)`, end: `({v:+__sx.rail.trains.state().pax.v.toFixed(1),riding:__sx.rail.riding})` },
  walk: { name: 'Đi bộ đảo chính', t: 720, go: `__bench.reset();await __bench.walk([[46,22],[70,40],[100,52],[125,40]]);await __bench.settle(2500)`, end: `({walk:__sx.walk.active})` },
};

if (!A.dist) build();
const vram0 = vram();
const S = await serve(A.dist ? path.resolve(A.dist) : 'dist');
let C;
const R = { when: new Date().toISOString(), q, unlocked: !!A.unlocked, sec: SEC, points: {} };
try {
  C = await launch({ unlocked: !!A.unlocked });
  R.chrome = C.version;
  R.hz = +(await C.ev(`new Promise(r=>{const T=[],f=t=>{T.push(t);if(T.length<120)return requestAnimationFrame(f);const d=T.slice(1).map((x,i)=>x-T[i]).sort((a,b)=>a-b).slice(12,-12);r(1000*d.length/d.reduce((a,b)=>a+b,0))};requestAnimationFrame(f)})`)).toFixed(1);
  R.load = await openScene(C, S.url, { q });
  for (const f of A.inject ? A.inject.split(',') : []) await C.ev(fs.readFileSync(f, 'utf8') + ';0');
  if (A.run) await C.ev(`(async()=>{${A.run}})()`);
  if (A.inject || A.run) R.proto = { inject: A.inject, run: A.run };
  R.viewport = await C.ev('[innerWidth,innerHeight,devicePixelRatio]');
  R.gpu = await C.ev('__sx.stats().gpu');
  console.log('tải (ms)', JSON.stringify(R.load), '| màn hình', R.hz, 'Hz |', R.viewport.join('x'));
  for (const [id, p] of Object.entries(POINTS)) {
    if (only && !only.includes(id)) continue;
    try {
      await C.ev(`(async()=>{__bench.fix();__bench.setTime(${p.t});${p.go}})()`);
      const pr0 = await C.ev('__sx.renderer.info.programs.length');
      const t0 = await C.ev('performance.now()');
      const f0 = await C.ev('__sx.renderer.info.render.frame');
      if (p.run) await C.ev(p.run);
      const info = [];
      for (let i = 0; i < SEC / 2; i++) {
        await sleep(2000);
        info.push(await C.ev('(()=>{const i=__sx.renderer.info;return [i.render.calls,i.render.triangles]})()'));
      }
      const st = await C.ev(`__bench.stats(${t0})`);
      // vòng vẽ của cảnh chết vì ngoại lệ thì rAF của trang vẫn chạy 60 Hz: không được tính là đạt
      if ((await C.ev('__sx.renderer.info.render.frame')) - f0 < st.frames / 2) throw new Error('vòng vẽ của cảnh đã dừng');
      const avg = (k) => Math.round(info.reduce((a, b) => a + b[k], 0) / info.length);
      const mem = await C.ev('(()=>{const i=__sx.renderer.info;return {programs:i.programs.length,textures:i.memory.textures,geometries:i.memory.geometries,heapMB:Math.round(performance.memory.usedJSHeapSize/1048576)}})()');
      R.points[id] = { name: p.name, ...st, calls: avg(0), tris: avg(1), ...mem, newPrograms: mem.programs - pr0, vramMB: vram() - vram0, cam: await C.ev('__sx.camPos()'), ...(p.end ? { end: await C.ev(p.end) } : {}) };
      if (A.shots) {
        fs.mkdirSync(A.shots, { recursive: true });
        fs.writeFileSync(path.join(A.shots, id + '.jpg'), Buffer.from((await C.send('Page.captureScreenshot', { format: 'jpeg', quality: 85 })).data, 'base64'));
      }
    } catch (e) {
      R.points[id] = { name: p.name, error: String(e.message).slice(0, 400) };
    }
    console.log(id, JSON.stringify(R.points[id]));
  }
  await C.ev('__bench.reset()');
  R.errors = [...new Set(C.logs.filter((l) => /^(error|warning|EXC)/.test(l)))].slice(0, 20);
} finally {
  if (C) await C.kill();
  S.close();
}
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(R, null, 1));

/* bảng so với bản gốc */
const B = fs.existsSync(BASE) && BASE != OUT ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : null;
const TARGET = { low1: 45, max: 50 };
const cell = (id, k, u = 1) => {
  const v = R.points[id][k],
    b = B?.points[id]?.[k];
  return (v == null ? '-' : +(v / u).toFixed(1)) + (b != null && v != null ? ` (${+(b / u).toFixed(1)})` : '');
};
console.log(`\n| Điểm đo | FPS | 1% thấp | khung dài nhất ms | > 50 ms | lệnh vẽ | tam giác M | shader (mới) | VRAM MB | đạt |\n|---|---|---|---|---|---|---|---|---|---|`);
let miss = 0;
for (const [id, p] of Object.entries(R.points)) {
  if (p.error) {
    miss++;
    console.log(`| ${p.name} | LỖI ${p.error.split('\n')[0]} |`);
    continue;
  }
  const ok = p.fps >= R.hz * 0.97 && p.low1 >= TARGET.low1 && p.max <= TARGET.max;
  if (!ok) miss++;
  console.log(`| ${p.name} | ${cell(id, 'fps')} | ${cell(id, 'low1')} | ${cell(id, 'max')} | ${cell(id, 'over50')} | ${cell(id, 'calls')} | ${cell(id, 'tris', 1e6)} | ${cell(id, 'programs')} (${p.newPrograms}) | ${cell(id, 'vramMB')} | ${ok ? 'có' : 'không'} |`);
}
console.log(`\n${B ? `Trong ngoặc: bản gốc ${path.relative(ROOT, BASE)} (${B.when.slice(0, 10)}).` : 'Chưa có file gốc để so.'} Kết quả: ${OUT}`);
if (A.check && miss) process.exitCode = 2;
