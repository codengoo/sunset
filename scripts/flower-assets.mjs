/* Hoa CC0 (Poly Haven) cho web (chạy tay, không chạy khi build):
 *   node scripts/flower-assets.mjs <thư-mục-tải chứa các thư mục model> <ra: public/assets>
 * Mỗi loài giữ 2 cây (vừa / nhỏ), giảm lưới, bỏ texture trong glb; gộp vào models/flowers.glb (node tên loài_chữ),
 * texture màu mỗi loài -> textures/<loài>_diffuse_512.webp. Chỉ đọc .gltf/.bin/.jpg, không chạy mã nào từ thư mục tải về. */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [src, outDir] = process.argv.slice(2);
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
// loài: [các node giữ lại (đuôi tên)], số tam giác tối đa mỗi cây
const SPECIES = {
  flower_empodium: [['_a_', '_c_'], 500],
  flower_gazania: [['_a_', '_d_'], 700],
  flower_heliophila: [['_medium', '_small'], 900],
  flower_stinkkruid: [['_c_', '_d_'], 800],
  flower_ursinia: [['_c_', '_d_'], 800],
  dandelion_01: [['_c_', '_d_'], 700],
  periwinkle_plant: [['_03_', '_05_'], 900],
};
const out = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let merged = null;
for (const [id, [keep, TARGET]] of Object.entries(SPECIES)) {
  const doc = await io.read(path.join(src, id, id + '_1k.gltf'));
  const root = doc.getRoot();
  let k = 0;
  for (const n of root.listNodes()) {
    const nm = n.getName() + '_';
    const hit = keep.findIndex((s) => nm.includes(s));
    if (hit < 0) n.dispose();
    else {
      n.setName(id + '_' + 'ab'[hit]);
      n.setTranslation([0, 0, 0]);
      k++;
    }
  }
  if (k != keep.length) throw new Error(id + ': thiếu node');
  await doc.transform(prune({ keepAttributes: true }), weld());
  for (const m of root.listMeshes())
    for (const p of m.listPrimitives()) {
      const tri = p.getIndices().getCount() / 3;
      if (tri > TARGET) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: TARGET / tri, error: 0.02, lockBorder: false });
    }
  for (const t of root.listTextures()) t.dispose();
  // màu đỉnh không dùng (texture đã đủ màu)
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) for (const k of ['COLOR_0', 'COLOR_1', 'TANGENT']) if (p.getAttribute(k)) p.setAttribute(k, null);
  await doc.transform(dedup(), prune({ keepAttributes: true }));
  for (const n of root.listNodes()) console.log(n.getName(), n.getMesh().listPrimitives()[0].getIndices().getCount() / 3, 'tam giác');
  const f = path.join(outDir, 'textures', id + '_diffuse_512.webp');
  await sharp(path.join(src, id, 'textures', id + '_diff_1k.jpg')).resize(512, 512).webp({ quality: 82 }).toFile(f);
  console.log(f, (fs.statSync(f).size / 1024).toFixed(0), 'KB');
  if (!merged) merged = doc;
  else {
    // chép từng node sang tài liệu gộp
    const { mergeDocuments } = await import('@gltf-transform/functions');
    mergeDocuments(merged, doc);
  }
}
// gộp các scene về một
const r = merged.getRoot(),
  sc = r.listScenes();
for (const s of sc.slice(1)) {
  for (const n of s.listChildren()) sc[0].addChild(n);
  s.dispose();
}
for (const b of r.listBuffers().slice(1)) {
  for (const a of r.listAccessors()) a.setBuffer(r.listBuffers()[0]);
  b.dispose();
}
await merged.transform(dedup(), prune({ keepAttributes: true }));
const f = path.join(outDir, 'models', 'flowers.glb');
await out.write(f, merged);
console.log(f, (fs.statSync(f).size / 1024).toFixed(0), 'KB');
