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
    MAXT = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
    ktx.setWorkerLimit(MAXT);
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
/* Giải mã KTX2 có ưu tiên. Tải mạng: mọi file bắt đầu ngay (song song, trình duyệt lo; preload.js đã tải trước đảo chính).
 * Giải mã (worker Basis, ~4 luồng) mới là chỗ xếp hàng: trước đây KTX2Loader giải theo thứ tự yêu cầu -> vùng dựng trễ như ga
 * ngầm chờ sau ~200 ảnh (đã tải xong từ lâu). Nay chọn file đã tải theo ưu tiên: 0 = vùng gần máy quay (loader.js báo qua texHot),
 * 1 = đảo chính (dựng đồng bộ, không thuộc vùng nào), 2 = vùng dựng lúc rảnh. Cùng mức 0: yêu cầu MỚI nhất trước (vùng vừa dựng
 * khi máy quay tới — vùng lớn như metro làm nhiều vùng khác cũng tính là gần); mức 1, 2: yêu cầu trước giải trước. */
let MAXT = 4;
const Q = [];
let inflight = 0,
  seq = 0,
  region = null,
  hot = new Set();
/** loader.js: vùng đang dựng (deferBuild name) — texture yêu cầu trong lúc này gắn với vùng đó */
export function texRegion(name) {
  region = name;
}
/** loader.js: các vùng máy quay đang ở gần -> texture của chúng lên đầu hàng */
export function texHot(names) {
  hot = new Set(names);
}
/** gỡ lỗi: số file đang giải mã, chờ giải mã theo mức ưu tiên, đang tải mạng */
export function texStats() {
  const w = [0, 0, 0];
  let net = 0;
  for (const e of Q) e.buf ? w[pri(e)]++ : net++;
  return { decoding: inflight, wait: w, net, done: seq - Q.length - inflight };
}
const pri = (e) => (e.region == null ? 1 : hot.has(e.region) ? 0 : 2);
function enqueue(e) {
  e.seq = seq++;
  Q.push(e);
  fetch(e.url, { priority: pri(e) == 2 ? 'low' : 'auto' })
    .then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    })
    .then((b) => {
      e.buf = b;
      pump();
    })
    .catch((err) => {
      const i = Q.indexOf(e);
      if (i >= 0) Q.splice(i, 1);
      e.err(err);
    });
}
function pump() {
  while (inflight < MAXT) {
    let b = -1;
    for (let i = 0; i < Q.length; i++) {
      if (!Q[i].buf) continue;
      if (b < 0) {
        b = i;
        continue;
      }
      const d = pri(Q[i]) - pri(Q[b]);
      // cùng mức: vùng gần máy quay -> mới nhất trước (vùng vừa dựng khi máy quay tới); còn lại -> cũ nhất trước
      if (d < 0 || (d == 0 && (pri(Q[b]) == 0 ? Q[i].seq > Q[b].seq : Q[i].seq < Q[b].seq))) b = i;
    }
    if (b < 0) return;
    const e = Q.splice(b, 1)[0];
    inflight++;
    const end = () => {
      inflight--;
      pump();
    };
    ktx._createTexture(e.buf).then(
      (k) => {
        end();
        e.ok(k);
      },
      (err) => {
        end();
        e.err(err);
      },
    );
  }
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
  enqueue({
    url: BASE + 'assets/textures/ktx2/' + name + '.ktx2',
    region,
    ok: (k) => {
      t.image = { width: k.image.width, height: k.image.height }; // Source dùng chung với các bản sao
      for (const x of fam) {
        for (const f of FIELDS) x[f] = k[f];
        x.needsUpdate = true;
      }
      finish();
      k.dispose();
      if (onLoad) onLoad(t);
    },
    err: (e) => {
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
  });
  return t;
}
