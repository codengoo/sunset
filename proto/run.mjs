/* BẢN THỬ. Gộp lệnh vẽ trên một phiên đang mở (scripts/perf/session.mjs):  node proto/run.mjs <phiên.json> <cx> <cz> <R> [ô m] [1 = mảng 512]
 * Cần chạy scripts/perf/ablate.mjs một lần trước (cài __ab). Bật/tắt: node scripts/perf/exec.mjs <phiên.json> -e '__proto.on(true)' */
import fs from 'node:fs';
import { connect } from '../scripts/perf/browser.mjs';
import { ShaderChunk } from 'three';
const [, , file, cx, cz, R, cell, max512] = process.argv;
const s = JSON.parse(fs.readFileSync(file));
const tab = (await (await fetch(`http://127.0.0.1:${s.port}/json`)).json()).find((t) => t.type == 'page');
const C = await connect(tab.webSocketDebuggerUrl);
await C.ev(fs.readFileSync(new URL('./webgl2-batch.js', import.meta.url), 'utf8') + ';0');
const r = await C.ev(`__protoBatch(${JSON.stringify(ShaderChunk)}, ${JSON.stringify({ cx: +cx, cz: +cz, R: +R, cell: cell ? +cell : undefined, max512: !!max512 })})`).catch((e) => e.message);
console.log(typeof r == 'string' ? r : JSON.stringify(r, null, 1));
process.exit(0);
