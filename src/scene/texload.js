/* Nạp texture: bản KTX2 / Basis (nén GPU, scripts/ktx2-textures.mjs) nếu có, không thì WebP.
 *
 *   import { loadTex } from './texload.js';
 *   const t = loadTex(BASE + 'textures/sand_03_diffuse_1024.webp', onLoad);   // trả về Texture NGAY (như TextureLoader.load)
 *
 * - Ảnh có trong src/scene/ktx2-list.json + máy hỗ trợ WebAssembly -> tải .ktx2 (ETC1S; normal map chế độ normal, xem scripts/ktx2-textures.mjs),
 *   trả về CompressedTexture rỗng, điền dữ liệu khi tải xong (giữ nguyên wrap / repeat / anisotropy / colorSpace người gọi đặt).
 * - Còn lại, ?ktx=0, hoặc tải .ktx2 lỗi khi chưa có ảnh -> WebP qua TextureLoader như cũ.
 * - Ảnh KTX2 đã lật dọc lúc mã hoá (giống flipY = true của WebP). Ảnh cần flipY = false (UV glTF) thì gọi loadTex(url, cb, { flipY: false })
 *   -> luôn dùng WebP.
 * initTexLoad(renderer) gọi một lần trong createScene (chọn định dạng nén theo GPU). */
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import LIST from './ktx2-list.json';

const BASE = import.meta.env.BASE_URL;
const HAS = new Set(LIST);
const webp = new THREE.TextureLoader();
let ktx = null;

export function initTexLoad(renderer) {
  if (ktx || typeof WebAssembly != 'object') return;
  if (new URLSearchParams(location.search).get('ktx') === '0') return;
  try {
    ktx = new KTX2Loader().setTranscoderPath(BASE + 'basis/').detectSupport(renderer);
    ktx.setWorkerLimit(Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2)));
  } catch (e) {
    console.warn('[texload] KTX2 không dùng được, dùng WebP', e);
    ktx = null;
  }
}

/** tên ảnh (không đuôi) nếu có bản KTX2 */
function ktxName(url) {
  const m = /\/textures\/([^/?]+)\.webp(\?|$)/.exec(url);
  return m && HAS.has(m[1]) ? m[1] : null;
}

const FIELDS = ['mipmaps', 'format', 'type', 'generateMipmaps', 'minFilter', 'magFilter', 'unpackAlignment'];
/** bản sao (clone) tạo trước khi ảnh KTX2 tải xong: chép dữ liệu nén sang (bản sao WebP dùng chung Source nên không cần) */
export function syncTex(dst, src) {
  if (!src.isCompressedTexture || !dst.isCompressedTexture) return;
  for (const f of FIELDS) dst[f] = src[f];
}
export function loadTex(url, onLoad, o = {}) {
  const name = ktx && o.flipY !== false ? ktxName(url) : null;
  if (!name) return webp.load(url, onLoad);
  // tới khi tải xong: 1 điểm ảnh RGBA thường (người gọi / bản sao có thể đặt needsUpdate sớm — mipmaps rỗng sẽ lỗi lúc tải lên GPU).
  // Đổi format sang dạng nén lúc tải xong -> khoá texture đổi -> three tạo texture GL mới đúng kích thước.
  const t = new THREE.CompressedTexture([{ data: new Uint8Array([128, 128, 255, 255]), width: 1, height: 1 }], 1, 1, THREE.RGBAFormat);
  t.generateMipmaps = false;
  t.flipY = false;
  t.name = name;
  ktx.load(
    BASE + 'assets/textures/ktx2/' + name + '.ktx2',
    (k) => {
      for (const f of FIELDS) t[f] = k[f];
      t.image = { width: k.image.width, height: k.image.height };
      t.needsUpdate = true;
      k.dispose();
      if (onLoad) onLoad(t);
    },
    undefined,
    (e) => {
      console.warn('[texload] lỗi KTX2, dùng WebP', name, e);
      // CompressedTexture không nhận ảnh thường: tải WebP vào Texture mới rồi chép nguồn
      webp.load(url, (w) => {
        Object.setPrototypeOf(t, THREE.Texture.prototype);
        t.isCompressedTexture = false;
        t.source = w.source;
        t.flipY = true;
        t.mipmaps = [];
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.needsUpdate = true;
        if (onLoad) onLoad(t);
      });
    },
  );
  return t;
}
