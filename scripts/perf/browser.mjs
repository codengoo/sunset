/* Dùng chung cho các script đo hiệu năng: build + vite preview, Chrome riêng (profile mới) điều khiển qua CDP, VRAM.
 * Không thêm phụ thuộc: Node >= 22 (WebSocket, fetch có sẵn) + Chrome cài trên máy (biến CHROME để đổi đường dẫn). */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const VITE = path.join(ROOT, 'node_modules/vite/bin/vite.js');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

/** --a=b --c  ->  { a: 'b', c: true } */
export const args = () => Object.fromEntries(process.argv.slice(2).map((a) => (/^--/.test(a) ? [a.slice(2).split('=')[0], a.includes('=') ? a.slice(a.indexOf('=') + 1) : true] : [a, true])));

const freePort = () =>
  new Promise((r) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });

export function build() {
  const r = spawnSync(process.execPath, [VITE, 'build'], { cwd: ROOT, encoding: 'utf8' });
  if (r.status) throw new Error('vite build lỗi\n' + r.stderr);
}
export async function serve(outDir = 'dist') {
  const port = await freePort();
  const p = spawn(process.execPath, [VITE, 'preview', '--outDir', outDir, '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) return { url, close: () => p.kill() };
    } catch {}
    await sleep(100);
  }
  p.kill();
  throw new Error('vite preview không chạy');
}

/** MB VRAM đang dùng của cả máy (nvidia-smi), null nếu không có */
export function vram() {
  try {
    return +execFileSync('nvidia-smi', ['--query-gpu=memory.used', '--format=csv,noheader,nounits']).toString().trim();
  } catch {
    return null;
  }
}

/** Mở Chrome profile mới; opts.unlocked: bỏ vsync + giới hạn khung hình (đo chi phí thật, không bị làm tròn theo tần số quét) */
export async function launch({ unlocked = false, w = 1600, h = 900, flags = [] } = {}) {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'sx-perf-'));
  const port = await freePort();
  const proc = spawn(
    CHROME,
    [`--remote-debugging-port=${port}`, `--user-data-dir=${ud}`, `--window-size=${w + 20},${h + 100}`, '--window-position=0,0', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-extensions', ...(unlocked ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), ...flags, 'about:blank'],
    { stdio: 'ignore' },
  );
  const kill = async () => {
    spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    for (let i = 0; i < 10; i++) {
      await sleep(300);
      try {
        fs.rmSync(ud, { recursive: true, force: true });
        break;
      } catch {}
    }
  };
  try {
    let tab, ver;
    for (let i = 0; i < 100 && !tab; i++) {
      await sleep(200);
      try {
        tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type == 'page');
        ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      } catch {}
    }
    if (!tab) throw new Error('Chrome không mở được');
    const page = await connect(tab.webSocketDebuggerUrl),
      browser = await connect(ver.webSocketDebuggerUrl);
    await page.send('Runtime.enable');
    await page.send('Page.enable');
    // khung nhìn trang đúng w × h
    const { windowId } = await page.send('Browser.getWindowForTarget');
    for (let i = 0; i < 3; i++) {
      const [iw, ih, ow, oh] = await page.ev('[innerWidth,innerHeight,outerWidth,outerHeight]');
      if (iw == w && ih == h) break;
      await page.send('Browser.setWindowBounds', { windowId, bounds: { width: ow + w - iw, height: oh + h - ih } });
      await sleep(400);
    }
    return { ...page, browser, version: ver.Browser, pid: proc.pid, port, kill };
  } catch (e) {
    await kill();
    throw e;
  }
}

export async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  let id = 0;
  const cbs = new Map(),
    subs = [],
    logs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const [ok, no] = cbs.get(m.id);
      cbs.delete(m.id);
      m.error ? no(new Error(JSON.stringify(m.error))) : ok(m.result);
      return;
    }
    if (m.method == 'Runtime.consoleAPICalled') logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400));
    if (m.method == 'Runtime.exceptionThrown') logs.push('EXC: ' + JSON.stringify(m.params.exceptionDetails).slice(0, 600));
    for (const f of subs) f(m);
  };
  ws.onclose = () => cbs.forEach(([, no]) => no(new Error('Chrome đã đóng')));
  const send = (method, params = {}) =>
    new Promise((ok, no) => {
      cbs.set(++id, [ok, no]);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text) + '\n  tại: ' + expression.slice(0, 200));
    return r.result.value;
  };
  return { send, ev, logs, on: (f) => subs.push(f) };
}

/** Mở trang ở mức chất lượng q, chờ dựng + biên dịch + texture xong */
export async function openScene(C, url, { q = 'high', inject = '', timeout = 240 } = {}) {
  await C.send('Page.addScriptToEvaluateOnNewDocument', { source: fs.readFileSync(path.join(ROOT, 'scripts/perf/page.js'), 'utf8') + inject });
  await C.send('Page.navigate', { url: `${url}?debug&q=${q}` });
  for (let i = 0; ; i++) {
    await sleep(500);
    const ok = await C.ev(`(()=>{const m=window.__sxLoad;if(!window.__sx||!m||!m.compiled||!m.built)return 0;const s=__sx.loader.stats();return !s.pending&&!s.compiling&&!s.tex.decoding&&!s.tex.net&&!s.tex.wait.some(Boolean)?1:0})()`).catch(() => 0);
    if (ok) break;
    if (i > timeout * 2) throw new Error('trang không tải xong: ' + JSON.stringify(await C.ev('window.__sxLoad').catch(String)));
  }
  await sleep(4000);
  return C.ev('({...window.__sxLoad})');
}
