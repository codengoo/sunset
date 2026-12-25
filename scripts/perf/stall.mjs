/* Tìm nguyên nhân từng khung dài:  node scripts/perf/stall.mjs <phiên.json> <giây> '<mã chuẩn bị>' '<mã hành động>'
 *   vd: node scripts/perf/stall.mjs s.json 20 "__bench.fix();__bench.setTime(720);await __bench.settle(4000)" "__sx.weather.set('rain')" */
import fs from 'fs'; import { connect, sleep } from './browser.mjs';
const [,, file, sec, pre, act] = process.argv; const s = JSON.parse(fs.readFileSync(file));
const tab = (await (await fetch(`http://127.0.0.1:${s.port}/json`)).json()).find((t) => t.type == 'page');
const C = await connect(tab.webSocketDebuggerUrl);
await C.ev(`(async()=>{${pre}\n})()`);
await C.send('Profiler.enable'); await C.send('Profiler.setSamplingInterval', { interval: 500 });
await C.send('Profiler.start'); const t0 = await C.ev('(performance.mark("P0"),performance.now())');
const l0 = await C.ev('__sx.loader.lazyList().length'), p0 = await C.ev('__sx.renderer.info.programs.length');
await C.ev(`(async()=>{${act}\n})();0`); await sleep(sec * 1000);
const { profile: p } = await C.send('Profiler.stop'); const st = await C.ev(`__bench.stats(${t0})`);
const lz = await C.ev(`__sx.loader.lazyList().slice(${l0}).map(x=>[Math.round(x.t-${t0}),x.name,x.key.slice(-50)])`);
console.log(`khung ${st.frames} fps ${st.fps} max ${st.max} >50ms: ${st.over50}; program ${p0} -> ${await C.ev('__sx.renderer.info.programs.length')}; biên dịch lúc vẽ (lazy): ${lz.length}`);
console.log(lz.slice(0, 60).map((x) => x[0] + ':' + x[1]).join(' '));
const N = new Map(p.nodes.map((x) => [x.id, x])), par = new Map(); for (const x of p.nodes) for (const c of x.children || []) par.set(c, x.id);
const nm = (x) => `${x.callFrame.functionName || '(ẩn danh)'}@${x.callFrame.url.split('/').pop().slice(0, 5)}:${x.callFrame.lineNumber}`;
// t0 trùng mẫu: startTime + (độ trễ ~ vài ms)
const S = []; let t = p.startTime; p.samples.forEach((id, i) => { t += p.timeDeltas[i]; S.push([(t - p.startTime) / 1000, id, p.timeDeltas[i] / 1000]); });
for (const [at, d] of st.long.slice(0, 6)) {
  const m = new Map(), sf = new Map(); for (const [x, id, dt] of S) if (x >= at - 5 && x <= at + d + 25) { const k0 = nm(N.get(id)); sf.set(k0, (sf.get(k0) || 0) + dt); const seen = new Set(); for (let j = id; j; j = par.get(j)) { const k = nm(N.get(j)); if (!seen.has(k)) { seen.add(k); m.set(k, (m.get(k) || 0) + dt); } } }
  const f = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => k + ' ' + v.toFixed(0)).join('; ');
  console.log(`\n* khung ${d} ms tại +${at} ms\n  self: ${f(sf, 8)}\n  gộp: ${f(m, 24)}`);
}
process.exit(0);
