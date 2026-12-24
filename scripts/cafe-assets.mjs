/* Model + texture CC0 (Poly Haven) cho quán cà phê + bungalow Hòn Ngọc, tối ưu cho web (chạy tay):
 *   node scripts/cafe-assets.mjs <thư-mục-tải-model> <thư-mục-tải-texture> <ra: public/assets> [id,id,... chỉ dựng các model này]
 * thư-mục-tải-model/<id>/<id>_1k.gltf (+ .bin + textures/*.jpg) ; thư-mục-tải-texture/<id>/{diffuse,nor_gl,arm}.jpg
 * Model: hàn đỉnh, giảm lưới về ngân sách tam giác, texture WebP 512–1024, nén meshopt.
 * Texture PBR: WebP 1024 + 512. Chỉ đọc .gltf/.bin/.jpg (không chạy mã nào từ thư mục tải). */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [srcModels, srcTex, outDir, only] = process.argv.slice(2);
const ONLY = only ? new Set(only.split(',')) : null;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

/** id: [ngân sách tam giác cả model, cỡ texture, sai số giảm lưới cho phép] */
const MODELS = {
  outdoor_table_chair_set_01: [3600, 1024],
  bar_chair_round_01: [2400, 512, 0.2],
  standing_chalkboard_01: [1200, 1024],
  potted_plant_04: [1400, 512],
  potted_plant_01: [9000, 1024],
  throw_pillows_01: [1600, 512],
  // giỏ đan: thành là sợi mây dựng bằng lưới thật -> giữ nguyên 22k tam giác (giảm lưới làm đứt sợi, thủng thành giỏ)
  wicker_basket_01: [Infinity, 1024],
  vintage_electric_kettle: [1800, 512],
  planter_pot_clay: [1000, 512],
};
const TEXTURES = ['rough_linen', 'tatami_mat', 'gingham_check', 'bamboo_wall'];

fs.mkdirSync(path.join(outDir, 'models'), { recursive: true });
for (const [id, [budget, ts, err = 0.02]] of Object.entries(MODELS)) {
  if (ONLY && !ONLY.has(id)) continue;
  const doc = await io.read(path.join(srcModels, id, `${id}_1k.gltf`));
  await doc.transform(weld());
  const prims = [];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) prims.push(p);
  const total = prims.reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
  if (total > budget)
    for (const p of prims) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: budget / total, error: err, lockBorder: false });
  await doc.transform(dedup(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [ts, ts], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(outDir, 'models', `${id}.glb`);
  await io.write(out, doc);
  let tr = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tr += p.getIndices().getCount() / 3;
  console.log(out, Math.round(total), '->', tr, 'tam giác', (fs.statSync(out).size / 1024).toFixed(0), 'KB');
}

fs.mkdirSync(path.join(outDir, 'textures'), { recursive: true });
if (!ONLY) for (const id of TEXTURES)
  for (const k of ['diffuse', 'nor_gl', 'arm'])
    for (const s of [1024, 512]) {
      const o = path.join(outDir, 'textures', `${id}_${k}_${s}.webp`);
      await sharp(path.join(srcTex, id, `${k}.jpg`)).resize(s, s, { fit: 'inside' }).webp({ quality: 80 }).toFile(o);
      console.log(o);
    }
