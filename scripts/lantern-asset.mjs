/* Đèn lồng gỗ CC0 (Poly Haven "Wooden Lantern 01") cho web (chạy tay):
 *   node scripts/lantern-asset.mjs <thư-mục-tải wooden_lantern_01> <ra: public/assets>
 * Gộp thân + cửa + quai, giảm lưới, texture WebP 512, nén meshopt. Chỉ đọc .gltf/.bin/.jpg. */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, outDir] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(path.join(src, 'wooden_lantern_01_1k.gltf'));
await doc.transform(weld());
for (const m of doc.getRoot().listMeshes())
  for (const p of m.listPrimitives()) {
    const t = p.getIndices().getCount() / 3;
    if (t > 600) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 600 / t, error: 0.01, lockBorder: false });
  }
await doc.transform(dedup(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const out = path.join(outDir, 'models', 'wooden_lantern_01.glb');
await io.write(out, doc);
let tr = 0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tr += p.getIndices().getCount() / 3;
console.log(out, tr, 'tam giác', (fs.statSync(out).size / 1024).toFixed(0), 'KB');
