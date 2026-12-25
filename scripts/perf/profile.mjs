/* Hồ sơ CPU của trang, ms / khung theo hàm:  node scripts/perf/profile.mjs <phiên.json> <giây> [mã chạy trước]   (dùng build --minify=false để có tên hàm) */
import fs from 'fs'; import { connect, sleep } from './browser.mjs';
const [,, file, sec, pre] = process.argv; const s = JSON.parse(fs.readFileSync(file));
const tab = (await (await fetch(`http://127.0.0.1:${s.port}/json`)).json()).find((t) => t.type == 'page');
const C = await connect(tab.webSocketDebuggerUrl);
if (pre) await C.ev(`(async()=>{${pre}\n})()`);
await C.send('Profiler.enable'); await C.send('Profiler.setSamplingInterval', { interval: 250 });
const n0 = await C.ev('__bench.F.length'); await C.send('Profiler.start'); await sleep(sec * 1000); const { profile: p } = await C.send('Profiler.stop'); const n = (await C.ev('__bench.F.length')) - n0;
const self = new Map(), N = new Map(p.nodes.map((x) => [x.id, x])), par = new Map(); for (const x of p.nodes) for (const c of x.children || []) par.set(c, x.id);
const nm = (x) => `${x.callFrame.functionName || '(ẩn danh)'}@${x.callFrame.url.split('/').pop().slice(0, 8)}:${x.callFrame.lineNumber}:${x.callFrame.columnNumber}`;
const incl = new Map();
p.samples.forEach((id, i) => { const d = p.timeDeltas[i] / 1000; const k = nm(N.get(id)); self.set(k, (self.get(k) || 0) + d); const seen = new Set(); for (let j = id; j; j = par.get(j)) { const kk = nm(N.get(j)); if (!seen.has(kk)) { seen.add(kk); incl.set(kk, (incl.get(kk) || 0) + d); } } });
const show = (m, c) => [...m].sort((a, b) => b[1] - a[1]).slice(0, c).map(([k, v]) => `${(v / n).toFixed(2)} ${k}`).join('\n');
console.log(`${n} khung; ms/khung\n== self\n${show(self, 32)}\n== gộp\n${show(incl, 45)}`); process.exit(0);
