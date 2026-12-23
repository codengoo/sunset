/* Cỏ CC0 (Poly Haven "Grass Medium 01", Rob Tuytel / Rico Cilliers) cho web (chạy tay, không chạy khi build):
 *   node scripts/grass-assets.mjs <thư-mục-tải grass_medium_01> <ra: public/assets>
 * Thư mục tải cần: grass_medium_01_1k.gltf + .bin, textures/grass_medium_01_diff_1k.jpg, alpha.png (bản Alpha 1K PNG).
 * - giữ vài cụm cỏ 3D (cao / vừa / nhỏ), giảm lưới về ~450 tam giác/cụm, bỏ texture trong glb (dùng atlas RGBA riêng)
 * - atlas: ảnh màu + alpha -> WebP RGBA 1024 / 512 (dùng chung cho cụm 3D và thẻ cụm cỏ ở xa)
 * Chỉ đọc file .gltf/.bin/.jpg/.png, không chạy mã nào từ thư mục tải về. */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, outDir] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

const KEEP = ['tall_a', 'tall_b', 'tall_c', 'mid_b', 'small_b', 'mid_a'],
  TARGET = 450;
const doc = await io.read(path.join(src, 'grass_medium_01_1k.gltf'));
const root = doc.getRoot();
for (const n of root.listNodes()) {
  const k = KEEP.find((k) => n.getName().includes('_' + k + '_'));
  if (!k) n.dispose();
  else n.setName(k);
}
await doc.transform(prune(), weld());
for (const m of root.listMeshes())
  for (const p of m.listPrimitives()) {
    const tri = p.getIndices().getCount() / 3;
    if (tri > TARGET) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: TARGET / tri, error: 0.01, lockBorder: false });
  }
for (const t of root.listTextures()) t.dispose();
// không nén meshopt: lượng tử hóa UV cần KHR_texture_transform trên texture, mà glb này không còn texture
await doc.transform(dedup(), prune());
const out = path.join(outDir, 'models', 'grass_clumps.glb');
await io.write(out, doc);
for (const n of root.listNodes()) {
  const p = n.getMesh().listPrimitives()[0];
  console.log(n.getName(), p.getIndices().getCount() / 3, 'tam giác');
}
console.log(out, (fs.statSync(out).size / 1024).toFixed(0), 'KB');

// atlas RGBA (ảnh alpha gốc là PNG 16-bit: đổi về 8-bit rồi ghép kênh thủ công)
const diff = path.join(src, 'textures', 'grass_medium_01_diff_1k.jpg'),
  alphaSrc = path.join(src, 'alpha.png');
for (const s of [1024, 512]) {
  const rgb = await sharp(diff).resize(s, s).removeAlpha().raw().toBuffer(),
    a = await sharp(alphaSrc).resize(s, s).greyscale().toColourspace('b-w').raw({ depth: 'uchar' }).toBuffer(),
    rgba = Buffer.alloc(s * s * 4);
  if (a.length != s * s) throw new Error('alpha sai kích thước ' + a.length);
  // vùng trong suốt tô màu lá trung bình: tránh viền đen ở mép lá khi thu nhỏ (mipmap)
  const avg = [0, 0, 0];
  let na = 0;
  for (let i = 0; i < s * s; i++) if (a[i] > 200) for (let c = 0; c < 3; c++) avg[c] += rgb[i * 3 + c], c == 0 && na++;
  for (let i = 0; i < s * s; i++) {
    const k = Math.min(1, a[i] / 160);
    for (let c = 0; c < 3; c++) rgba[i * 4 + c] = Math.round(rgb[i * 3 + c] * k + (avg[c] / na) * (1 - k));
    rgba[i * 4 + 3] = a[i];
  }
  const f = path.join(outDir, 'textures', `grass_clumps_rgba_${s}.webp`);
  await sharp(rgba, { raw: { width: s, height: s, channels: 4 } }).webp({ quality: 85, alphaQuality: 90 }).toFile(f);
  console.log(f, (fs.statSync(f).size / 1024).toFixed(0), 'KB');
}
