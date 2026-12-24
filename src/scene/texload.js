/* Nạp texture: bản KTX2 / Basis (nén GPU, scripts/ktx2-textures.mjs) nếu có, không thì WebP.
 *
 *   import { loadTex } from './texload.js';
 *   const t = loadTex(BASE + 'textures/sand_03_diffuse_1024.webp', onLoad);   // trả về Texture NGAY (như TextureLoader.load)
 *
 * - Ảnh có trong src/scene/ktx2-list.json + máy hỗ trợ WebAssembly -> tải .ktx2 (ETC1S; normal map chế độ normal, xem scripts/ktx2-textures.mjs),
 *   trả về CompressedTexture (1 điểm ảnh tạm), điền dữ liệu khi tải xong — cả các bản sao clone() tạo trước đó (giữ nguyên wrap / repeat / anisotropy / colorSpace người gọi đặt).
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
/** điểm ảnh tạm tới khi ảnh KTX2 tải xong (thay vì đen): pháp tuyến phẳng / AO 1, nhám 0.8 / xám trung tính */
function tmpPixel(name) {
  if (/_nor/.test(name)) return [128, 128, 255, 255];
  if (/_arm_|_rough|_ao_/.test(name)) return [255, 204, 0, 255];
  return [150, 150, 150, 255];
}
export function loadTex(url, onLoad, o = {}) {
  const name = ktx && o.flipY !== false ? ktxName(url) : null;
  if (!name) return webp.load(url, onLoad);
  // tới khi tải xong: 1 điểm ảnh RGBA thường (tải lên GPU ngay -> không đen lúc chờ). Đổi format sang dạng nén lúc tải xong
  // -> khoá texture đổi -> three tạo texture GL mới đúng kích thước.
  const t = new THREE.CompressedTexture([{ data: new Uint8Array(tmpPixel(name)), width: 1, height: 1 }], 1, 1, THREE.RGBAFormat);
  t.generateMipmaps = false;
  t.flipY = false;
  t.name = name;
  t.needsUpdate = true;
  // mọi bản sao (clone, cả clone của clone) tạo trước khi tải xong: nhận dữ liệu cùng lúc với bản gốc
  // (module hay làm map.clone() để đổi repeat — trước đây bản sao giữ mãi điểm ảnh tạm)
  const fam = [t];
  let done = false;
  function cloneTracked() {
    const c = Object.getPrototypeOf(this).clone.call(this);
    if (!done) {
      c.clone = cloneTracked;
      fam.push(c);
    }
    return c;
  }
  t.clone = cloneTracked;
  const finish = () => {
    done = true;
    for (const x of fam) delete x.clone;
    fam.length = 0;
  };
  ktx.load(
    BASE + 'assets/textures/ktx2/' + name + '.ktx2',
    (k) => {
      t.image = { width: k.image.width, height: k.image.height }; // Source dùng chung với các bản sao
      for (const x of fam) {
        for (const f of FIELDS) x[f] = k[f];
        x.needsUpdate = true;
      }
      finish();
      k.dispose();
      if (onLoad) onLoad(t);
    },
    undefined,
    (e) => {
      console.warn('[texload] lỗi KTX2, dùng WebP', name, e);
      // CompressedTexture không nhận ảnh thường: tải WebP rồi đổi các texture đã trả ra thành Texture thường dùng ảnh đó
      webp.load(url, (w) => {
        for (const x of fam) {
          Object.setPrototypeOf(x, THREE.Texture.prototype);
          x.isCompressedTexture = false;
          x.source = w.source;
          x.format = THREE.RGBAFormat;
          x.flipY = true;
          x.mipmaps = [];
          x.generateMipmaps = true;
          x.minFilter = THREE.LinearMipmapLinearFilter;
          x.needsUpdate = true;
        }
        finish();
        if (onLoad) onLoad(t);
      });
    },
  );
  return t;
}
