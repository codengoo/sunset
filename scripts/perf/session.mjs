/* Mở một phiên Chrome đo (đã nạp xong cảnh) và GIỮ mở để thử nhiều lần. Ghi thông tin phiên ra file .json.
 *   node scripts/perf/session.mjs <dist> <phiên.json> [unlocked|vsync] [high|mid|low]
 * Đóng: tạo file <phiên.json>.stop */
import fs from 'fs';
import { launch, openScene, serve, sleep } from './browser.mjs';
const [,, dist, file, mode='unlocked', q='high'] = process.argv;
const S = await serve(dist);
const C = await launch({ unlocked: mode == 'unlocked' });
const m = await openScene(C, S.url, { q });
fs.writeFileSync(file, JSON.stringify({ port: C.port, pid: C.pid, me: process.pid, url: S.url, m }));
console.log('READY', JSON.stringify(m));
while (!fs.existsSync(file + '.stop')) await sleep(500);
fs.rmSync(file + '.stop'); await C.kill(); S.close(); fs.rmSync(file); console.log('closed'); process.exit(0);
