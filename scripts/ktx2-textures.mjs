/* Chuyển texture WebP (public/assets/textures/*.webp) sang KTX2 / Basis Universal để GPU giữ nguyên dạng nén
 * (VRAM ~4–8 lần ít hơn RGBA, không phải giải nén ảnh trên luồng chính, tải lên GPU nhanh).
 *
 *   node scripts/ktx2-textures.mjs              # chuyển file mới / đã đổi (so mtime), song song theo số lõi CPU
 *   node scripts/ktx2-textures.mjs --force      # chuyển lại hết
 *   node scripts/ktx2-textures.mjs sand_03      # chỉ file có tên chứa chuỗi này
 *
 * Chế độ theo tên file:
 *   *_nor_gl_*            -> mặc định ETC1S chế độ normal map (X/Y tách kênh RGB/A, chất lượng 255)
 *                            --uastc-normals: UASTC + normal map + RDO + Zstandard (nét hơn chút nhưng file ~3–4 lần webp:
 *                            1024² ~0.95–1.3 MB so với webp ~0.34 MB -> thêm ~50 MB tải cho đảo chính, nên không bật mặc định)
 *   *_diffuse_* / *_rgba_* / còn lại có màu -> ETC1S, sRGB (perceptual), chất lượng 255
 *   *_arm_* / *_rough_* / *_ao_* / *_disp_* / *_mask* -> ETC1S tuyến tính (không sRGB), chất lượng 160
 * Ảnh lật dọc khi mã hoá (KTX2 nén không lật được lúc tải; WebP qua TextureLoader mặc định flipY = true).
 * Ra: public/assets/textures/ktx2/<tên>.ktx2 + src/scene/ktx2-list.json (danh sách để texload.js biết file nào có bản KTX2),
 *     public/basis/ (bộ giải mã Basis của three, KTX2Loader tải lúc chạy).
 * Cần: npm i (devDependencies: ktx2-encoder, sharp). */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';

const ROOT = process.env.KTX_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'public/assets/textures');
const OUT = path.join(SRC, 'ktx2');
const LIST = path.join(ROOT, 'src/scene/ktx2-list.json');
const UASTC_N = isMainThread ? process.argv.includes('--uastc-normals') : !!(workerData && workerData.uastcN);

export function modeOf(name) {
  if (/_nor_gl_|_normal_|_nor_/.test(name)) return 'normal';
  if (/_arm_|_rough_|_ao_|_disp_|_mask|_height_|_spec_/.test(name)) return 'linear';
  return 'color';
}

async function encodeOne(file) {
  const sharp = (await import('sharp')).default;
  const { encodeToKTX2 } = await import('ktx2-encoder');
  const src = path.join(SRC, file);
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const dst = path.join(OUT, file.replace(/\.webp$/, '.ktx2'));
  // nén khối 4x4 (BC7 / ETC / ASTC): cạnh không chia hết cho 4 thì GPU không nhận -> giữ WebP
  if (info.width % 4 || info.height % 4) {
    if (fs.existsSync(dst)) fs.unlinkSync(dst);
    return { file, skip: true, inKB: 0, outKB: 0 };
  }
  const mode = modeOf(file);
  const o = {
    generateMipmap: true,
    isYFlip: true,
    imageDecoder: async () => ({ data: new Uint8Array(data), width: info.width, height: info.height }),
  };
  if (mode == 'normal' && !UASTC_N) Object.assign(o, { isUASTC: false, isNormalMap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false, qualityLevel: 255, compressionLevel: 2 });
  else if (mode == 'normal') Object.assign(o, { isUASTC: true, isNormalMap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false, needSupercompression: true, enableRDO: true, rdoQualityLevel: 1 });
  else if (mode == 'linear') Object.assign(o, { isUASTC: false, isPerceptual: false, isSetKTX2SRGBTransferFunc: false, qualityLevel: 160, compressionLevel: 2 });
  else Object.assign(o, { isUASTC: false, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, qualityLevel: 255, compressionLevel: 2 });
  const out = await encodeToKTX2(new Uint8Array(fs.readFileSync(src)), o);
  fs.writeFileSync(dst, out);
  return { file, mode, inKB: Math.round(fs.statSync(src).size / 1024), outKB: Math.round(out.length / 1024) };
}

if (!isMainThread) {
  parentPort.on('message', async (file) => {
    try {
      parentPort.postMessage({ ok: await encodeOne(file) });
    } catch (e) {
      parentPort.postMessage({ err: file + ': ' + (e && e.message) });
    }
  });
} else {
  const args = process.argv.slice(2);
  const force = args.includes('--force');
  const filt = args.filter((a) => !a.startsWith('--'));
  fs.mkdirSync(OUT, { recursive: true });
  // bộ giải mã Basis của three (cùng phiên bản với KTX2Loader)
  const BASIS = path.join(ROOT, 'node_modules/three/examples/jsm/libs/basis');
  fs.mkdirSync(path.join(ROOT, 'public/basis'), { recursive: true });
  for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) fs.copyFileSync(path.join(BASIS, f), path.join(ROOT, 'public/basis', f));

  const all = fs.readdirSync(SRC).filter((f) => f.endsWith('.webp'));
  const todo = all.filter((f) => {
    if (filt.length && !filt.some((s) => f.includes(s))) return false;
    if (force) return true;
    const d = path.join(OUT, f.replace(/\.webp$/, '.ktx2'));
    return !fs.existsSync(d) || fs.statSync(d).mtimeMs < fs.statSync(path.join(SRC, f)).mtimeMs;
  });
  const N = Math.max(1, Math.min(todo.length, os.cpus().length - 2));
  console.log(`${todo.length}/${all.length} ảnh, ${N} luồng`);
  let i = 0,
    done = 0,
    inKB = 0,
    outKB = 0;
  const errs = [];
  const t0 = Date.now();
  await new Promise((res) => {
    if (!todo.length) return res();
    for (let w = 0; w < N; w++) {
      const W = new Worker(fileURLToPath(import.meta.url), { workerData: { uastcN: UASTC_N } });
      const next = () => (i < todo.length ? W.postMessage(todo[i++]) : W.terminate());
      W.on('message', (m) => {
        if (m.ok) {
          inKB += m.ok.inKB;
          outKB += m.ok.outKB;
        } else errs.push(m.err);
        if (++done % 20 == 0 || done == todo.length) console.log(`${done}/${todo.length}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
        if (done == todo.length) res();
        next();
      });
      next();
    }
  });
  // danh sách: mọi webp có bản ktx2 mới hơn
  const have = all.filter((f) => {
    const d = path.join(OUT, f.replace(/\.webp$/, '.ktx2'));
    return fs.existsSync(d) && fs.statSync(d).mtimeMs >= fs.statSync(path.join(SRC, f)).mtimeMs;
  });
  fs.writeFileSync(LIST, JSON.stringify(have.map((f) => f.replace(/\.webp$/, '')), null, 0) + '\n');
  console.log(`xong ${done} ảnh: ${(inKB / 1024).toFixed(1)} MB webp -> ${(outKB / 1024).toFixed(1)} MB ktx2; danh sách ${have.length} ảnh -> ${path.relative(ROOT, LIST)}`);
  if (errs.length) console.log('LỖI:\n' + errs.join('\n'));
}
