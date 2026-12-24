/* Texture CC0 cho khu lặn (chạy tay): Poly Haven 1k jpg -> WebP 1024 + 512
 *   node scripts/dive-tex.mjs <thư-mục-tải> <ra: public/assets> <id> ...   (đọc <id>/<id>_{diffuse,nor_gl,arm}_1k.jpg) */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
const [src, outDir, ...ids] = process.argv.slice(2);
for (const id of ids)
  for (const map of ['diffuse', 'nor_gl', 'arm']) {
    const f = path.join(src, id, `${id}_${map}_1k.jpg`);
    if (!fs.existsSync(f)) continue;
    for (const s of [1024, 512]) await sharp(f).resize(s, s).webp({ quality: map == 'nor_gl' ? 90 : 82 }).toFile(path.join(outDir, 'textures', `${id}_${map}_${s}.webp`));
    console.log(id, map, 'ok');
  }
