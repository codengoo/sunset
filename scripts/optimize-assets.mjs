/* Tối ưu model/texture CC0 tải từ Poly Haven cho web (chạy tay, không chạy khi build):
 *   node scripts/optimize-assets.mjs <thư-mục-tải-model> <thư-mục-tải-texture> <ra: public/assets>
 * - thân/đá/khúc gỗ: meshopt simplify về ~3–12k tam giác
 * - lá + cành nhỏ của Island Tree: giữ một phần cụm (chọn theo ô không gian để lá vẫn dính cành), phóng to lá bù diện tích,
 *   lá chuyển BLEND -> MASK (alpha-test, không cần sắp xếp)
 * - texture: tối đa 1024px (Thấp dùng bản 512), WebP; nén lưới bằng meshopt (EXT_meshopt_compression)
 * Không bao giờ chạy mã từ thư mục tải về: chỉ đọc file .gltf/.bin/.jpg. */
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplifyPrimitive, textureCompress, meshopt, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [srcModels, srcTex, outDir] = process.argv.slice(2);
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

// mulberry32
const rng = (s) => () => ((s = (s + 0x6d2b79f5) | 0), (s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), ((s ^ (s >>> 14)) >>> 0) / 4294967296);

/** Giữ một phần các cụm (thành phần liên thông) của primitive; ô không gian được chọn chung cho lá & cành */
function thin(prim, keepCell, keepFrac, grow, seed) {
  const pos = prim.getAttribute('POSITION'),
    idx = prim.getIndices().getArray(),
    n = pos.getCount();
  const par = new Int32Array(n).map((_, i) => i);
  const find = (a) => {
    while (par[a] != a) a = par[a] = par[par[a]];
    return a;
  };
  for (let i = 0; i < idx.length; i += 3) {
    const a = find(idx[i]),
      b = find(idx[i + 1]),
      c = find(idx[i + 2]);
    par[b] = a;
    par[find(c)] = a;
  }
  const comps = new Map(),
    v = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let c = comps.get(r);
    if (!c) comps.set(r, (c = { s: [0, 0, 0], k: 0 }));
    pos.getElement(i, v);
    c.s[0] += v[0];
    c.s[1] += v[1];
    c.s[2] += v[2];
    c.k++;
  }
  const R = rng(seed),
    keep = new Map();
  for (const [r, c] of comps) {
    const cx = c.s[0] / c.k,
      cy = c.s[1] / c.k,
      cz = c.s[2] / c.k;
    if (keepCell(cx, cy, cz) && R() < keepFrac) keep.set(r, [cx, cy, cz]);
  }
  for (let i = 0; i < n; i++) {
    const ce = keep.get(find(i));
    if (!ce || grow == 1) continue;
    pos.getElement(i, v);
    pos.setElement(i, [ce[0] + (v[0] - ce[0]) * grow, ce[1] + (v[1] - ce[1]) * grow, ce[2] + (v[2] - ce[2]) * grow]);
  }
  const out = [];
  for (let i = 0; i < idx.length; i += 3) if (keep.has(find(idx[i]))) out.push(idx[i], idx[i + 1], idx[i + 2]);
  prim.getIndices().setArray(new Uint32Array(out));
  compactPrimitive(prim);
  return { comps: comps.size, kept: keep.size };
}

const tris = (doc) => {
  let t = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) t += p.getIndices().getCount() / 3;
  return Math.round(t);
};

const MODELS = {
  // cây: lá giữ ~1.3% cụm, phóng 4.2x; cành nhỏ giữ theo cùng ô rồi simplify
  island_tree_01: { tree: true, trunk: 0.07 },
  island_tree_02: { tree: true, trunk: 0.07 },
  island_tree_03: { tree: true, trunk: 0.07 },
  namaqualand_boulder_02: { ratio: 0.05 },
  rock_07: { ratio: 0.2 },
  dead_tree_trunk: { ratio: 0.05 },
  dead_tree_trunk_02: { ratio: 0.06 },
  tree_stump_01: { ratio: 0.1 },
  tree_stump_02: { ratio: 0.07 },
};
fs.mkdirSync(path.join(outDir, 'models'), { recursive: true });
const report = [];
for (const [id, opt] of Object.entries(MODELS)) {
  const dir = path.join(srcModels, id),
    file = fs.readdirSync(dir).find((f) => f.endsWith('.gltf'));
  if (!file) continue;
  const doc = await io.read(path.join(dir, file));
  const before = tris(doc);
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) {
      const mat = p.getMaterial(),
        name = mat ? mat.getName() : '';
      if (opt.tree && /leaves/.test(name)) {
        mat.setAlphaMode('MASK').setAlphaCutoff(0.45).setDoubleSided(true);
        p.setAttribute('_info', null);
        thin(p, (x, y, z) => ((Math.floor(x / 0.35) * 73 + Math.floor(y / 0.35) * 37 + Math.floor(z / 0.35) * 11) & 3) != 0, 0.0065, 5.4, 7);
      } else if (opt.tree && /branches/.test(name)) {
        thin(p, (x, y, z) => ((Math.floor(x / 0.35) * 73 + Math.floor(y / 0.35) * 37 + Math.floor(z / 0.35) * 11) & 3) != 0, 0.035, 1, 9);
      }
    }
  await doc.transform(weld());
  // simplify mọi thứ trừ lá (lá là các tấm nhỏ, simplify sẽ làm mất hình lá)
  for (const m of doc.getRoot().listMeshes())
    for (const p of m.listPrimitives()) {
      const name = p.getMaterial() ? p.getMaterial().getName() : '';
      if (/leaves/.test(name)) continue;
      const r = opt.tree ? (/branches/.test(name) ? 0.3 : opt.trunk) : opt.ratio;
      simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: r, error: opt.tree ? 0.02 : 0.03, lockBorder: false });
    }
  await doc.transform(dedup(), prune());
  // texture 1024 WebP (bản Thấp dùng chung, thu nhỏ trong trình duyệt bằng mipmap)
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = path.join(outDir, 'models', id + '.glb');
  await io.write(out, doc);
  report.push([id, before, tris(doc), (fs.statSync(out).size / 1e6).toFixed(2) + ' MB']);
  console.log(id, before, '->', tris(doc), 'tris', (fs.statSync(out).size / 1e6).toFixed(2), 'MB');
}

// texture PBR (chòi, mặt đất): 1024 + 512 WebP
fs.mkdirSync(path.join(outDir, 'textures'), { recursive: true });
for (const id of fs.existsSync(srcTex) ? fs.readdirSync(srcTex) : []) {
  for (const k of ['Diffuse', 'nor_gl', 'arm']) {
    const f = fs.readdirSync(path.join(srcTex, id)).find((x) => x.startsWith(k + '.'));
    if (!f) continue;
    for (const s of [1024, 512]) {
      const o = path.join(outDir, 'textures', `${id}_${k.toLowerCase()}_${s}.webp`);
      await sharp(path.join(srcTex, id, f)).resize(s, s, { fit: 'inside' }).webp({ quality: 80 }).toFile(o);
    }
  }
  console.log('tex', id);
}
// ghi CREDITS từ info.json của từng mục
const cred = ['# Nguồn tài nguyên 3D/texture (CC0)', '', 'Tất cả từ Poly Haven, giấy phép CC0 1.0 (public domain). Đã giảm lưới / đổi cỡ / nén WebP + meshopt bằng scripts/optimize-assets.mjs.', ''];
for (const base of [srcModels, srcTex])
  for (const id of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const p = path.join(base, id, 'info.json');
    if (!fs.existsSync(p)) continue;
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    cred.push(`- ${j.name} — ${Object.keys(j.authors || {}).join(', ')} — ${j.url} — ${j.license}`);
  }
fs.writeFileSync(path.join(outDir, 'CREDITS.md'), cred.join('\n') + '\n');
console.log(JSON.stringify(report));
