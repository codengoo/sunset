/* Tách nút thắt: mỗi lần tắt / đổi MỘT thứ, đo ms / khung, JS, tiến trình GPU, % GPU.
 *   node scripts/perf/ablate.mjs <phiên unlocked.json> <all,main,night,tunnel,walk,mtn> <biến thể,...|*> [giây] [kết quả.json]
 * EXTRA=f.json: thêm biến thể { tên: [mã bật, mã tắt] }. Chạy một mình (chỉ có một GPU). */
import fs from 'fs'; import { execFileSync, spawn } from 'child_process';
import { connect, sleep } from './browser.mjs';
const [,, file, views, vars = '*', sec = '3', out] = process.argv; const s = JSON.parse(fs.readFileSync(file));
const tab = (await (await fetch(`http://127.0.0.1:${s.port}/json`)).json()).find((t) => t.type == 'page');
const C = await connect(tab.webSocketDebuggerUrl); const Br = await connect((await (await fetch(`http://127.0.0.1:${s.port}/json/version`)).json()).webSocketDebuggerUrl);
const run = (c) => C.ev(`(async()=>{${c}\n})()`);
await run(fs.readFileSync(new URL('./ablate-page.js', import.meta.url), 'utf8'));
const V = { all: `__bench.reset();__bench.setTime(720);__sx.orbit.flyTo('all')`, main: `__bench.reset();__bench.setTime(720);__sx.orbit.flyTo('main',{az:0.9})`, night: `__bench.reset();__bench.setTime(1170);__sx.orbit.flyTo('main',{az:0.9})`, tunnel: `__bench.setTime(720);__sx.tp(92.81,55.77,7.5,86.43,8.9,60.43)`, walk: `__bench.setTime(720);__sx.walk.active||__sx.walk.set(true);__sx.tp(85,47,1e3,100,0,52)`, mtn: `__bench.setTime(720);__sx.tp(-1267.56,1067.03,81.5,-1269.5,81,1065.3)` };
const X = {
 'gốc': ['', ''], 'GPU theo lượt': ['__ab.gpuOn=true', '__ab.gpuOn=false'],
 'tắt bóng': ['__ab.sw.noShadow=true', '__ab.sw.noShadow=false'], 'tắt phản chiếu': ['__ab.sw.noReflect=true', '__ab.sw.noReflect=false'],
 'tắt bóng+phản chiếu': ['__ab.sw.noShadow=__ab.sw.noReflect=true', '__ab.sw.noShadow=__ab.sw.noReflect=false'],
 'tắt hậu kỳ': ['__ab.sw.noPost=true', '__ab.sw.noPost=false'], 'phân giải 50%': ['__ab.res(.5)', '__ab.res(1)'],
 'bỏ tô điểm ảnh': ['__ab.discard(true)', '__ab.discard(false)'], 'chặn mọi lệnh vẽ GL': ['__ab.sw.noDraw=true', '__ab.sw.noDraw=false'],
 'gốc (lặp lại)': ['', ''],
};
if (process.env.EXTRA) Object.assign(X, JSON.parse(fs.readFileSync(process.env.EXTRA)));
const names = vars == '*' ? Object.keys(X).slice(0, 10) : vars.split(',');
const util = () => +execFileSync('nvidia-smi', ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits']).toString();
const gp = async () => (await Br.send('SystemInfo.getProcessInfo')).processInfo.filter((p) => p.type == 'GPU').reduce((a, p) => a + p.cpuTime, 0);
const all = {};
for (const v of views.split(',')) {
 await run(V[v]); await run('await __bench.settle(4000)'); all[v] = {};
 console.log(`\n### ${v}\n| biến thể | ms/khung | JS ms | CPU GPU-process ms | GPU % | lệnh vẽ | tam giác M |\n|---|---|---|---|---|---|---|`);
 for (const n of names) {
  await run(X[n][0]); for (let k = 0; k < 40; k++) { await sleep(700); if (await run('const s=__bench.F.slice(-9);return s.length>8&&s[8]-s[0]<900&&performance.now()-s[8]<200')) break; } const g0 = await gp(); const t0 = await run('__ab.reset();return performance.now()'); const us = [];
  const T = Date.now(); while (Date.now() - T < sec * 1000) { us.push(util()); await sleep(250); }
  const g1 = await gp(); const o = await run(`const st=__bench.stats(${t0});return {st,js:__ab.js,P:__ab.P,i:[__sx.renderer.info.render.calls,__sx.renderer.info.render.triangles]}`);
  await run(X[n][1]); await sleep(300);
  const f = o.st.frames + 1, ms = o.st.sec * 1000 / o.st.frames; us.sort((a, b) => a - b);
  all[v][n] = { ms: 1000 / o.st.fps, js: o.js.t / f, gpuProc: (g1 - g0) * 1000 / f, util: us[us.length >> 1], calls: o.i[0], tris: o.i[1], P: Object.fromEntries(Object.entries(o.P).map(([k, p]) => [k, { cpu: +(p.cpu / f).toFixed(2), gpu: +(p.gpu / f).toFixed(2), calls: Math.round(p.calls / f), tris: +(p.tris / f / 1e6).toFixed(2) }])) };
  const a = all[v][n]; console.log(`| ${n} | ${a.ms.toFixed(1)} | ${a.js.toFixed(1)} | ${a.gpuProc.toFixed(1)} | ${a.util} | ${a.calls} | ${(a.tris / 1e6).toFixed(1)} |`);
  if (/gốc$|GPU theo/.test(n)) console.log('  lượt: ' + Object.entries(a.P).map(([k, p]) => `${k} cpu ${p.cpu} gpu ${p.gpu} c${p.calls} ${p.tris}M`).join(' | '));
 }
}
if (out) fs.writeFileSync(out, JSON.stringify(all, null, 1)); process.exit(0);
