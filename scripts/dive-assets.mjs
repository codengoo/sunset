/* Model CC0 cho khu lặn (chạy tay, giống model-assets.mjs nhưng bỏ được node theo tên):
 *   node scripts/dive-assets.mjs <thư-mục-tải> <ra: public/assets> <id>:<tam-giác-tối-đa>:<cỡ-texture>[:bỏ1,bỏ2] ...
 * vd. ship_pinnace:36000:1024:sails,rigging (xác tàu: bỏ buồm + dây chằng). Chỉ đọc .gltf/.bin/.jpg. */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, outDir, ...specs] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const spec of specs) {
  const [id, maxT = '3000', tex = '512', drop = ''] = spec.split(':');
  const dir = path.join(src, id),
    file = fs.readdirSync(dir).find((f) => f.endsWith('.gltf'));
  const doc = await io.read(path.join(dir, file));
  for (const k of drop.split(',').filter(Boolean)) for (const n of doc.getRoot().listNodes()) if (n.getName().includes(k)) n.dispose();
  await doc.transform(prune(), weld());
  let total = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) total += p.getIndices().getCount() / 3;
  const ratio = Math.min(1, +maxT / total);
  if (ratio < 1)
    for (const m of doc.getRoot().listMeshes())
      for (const p of m.listPrimitives()) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio, error: 0.02, lockBorder: false });
  await doc.transform(dedup(), prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+tex, +tex], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(outDir, 'models', id + '.glb');
  await io.write(out, doc);
  let tr = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tr += p.getIndices().getCount() / 3;
  console.log(id, Math.round(total), '->', Math.round(tr), 'tam giác', (fs.statSync(out).size / 1024).toFixed(0), 'KB');
}

