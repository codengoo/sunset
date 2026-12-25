/* Chạy mã trong trang của phiên đang mở, in kết quả:  node scripts/perf/exec.mjs <phiên.json> <file.js | -e 'return ...'> */
import fs from 'fs';
import { connect } from './browser.mjs';
const [,, file, a, b] = process.argv;
const s = JSON.parse(fs.readFileSync(file)); 
const tab = (await (await fetch(`http://127.0.0.1:${s.port}/json`)).json()).find((t) => t.type == 'page');
const C = await connect(tab.webSocketDebuggerUrl);
const code = a == '-e' ? b : fs.readFileSync(a, 'utf8');
try { const r = await C.ev(`(async()=>{${code}\n})()`); console.log(typeof r == 'string' ? r : JSON.stringify(r)); } catch (e) { console.log('ERR', e.message); }
process.exit(0);
