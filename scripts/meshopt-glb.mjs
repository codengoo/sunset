/* Nén meshopt (EXT_meshopt_compression) cho .glb chưa nén trong public/assets/models — KHÔNG lượng tử hoá vị trí
 * (giữ float, không thêm scale / offset vào node: loadParts() trong props.js lấy thẳng geometry, bỏ qua transform của node).
 *   node scripts/meshopt-glb.mjs                 # mọi glb chưa có EXT_meshopt_compression
 *   node scripts/meshopt-glb.mjs flowers.glb     # chỉ file này
 * Model mới thêm vào: có thể dùng thẳng `npx gltf-transform meshopt in.glb out.glb` (có lượng tử hoá, nhỏ hơn) nếu
 * module tải bằng loadModel (giữ transform node); loadParts thì dùng script này. */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const ROOT = process.env.KTX_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'public/assets/models');
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const only = process.argv.slice(2);
for (const f of fs.readdirSync(DIR).filter((f) => f.endsWith('.glb') && (!only.length || only.includes(f)))) {
  const p = path.join(DIR, f);
  const doc = await io.read(p);
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName == 'EXT_meshopt_compression')) continue;
  const before = fs.statSync(p).size;
  await doc.transform(reorder({ encoder: MeshoptEncoder }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  fs.writeFileSync(p, await io.writeBinary(doc));
  console.log(f, (before / 1024).toFixed(0) + ' KB ->', (fs.statSync(p).size / 1024).toFixed(0) + ' KB');
}
