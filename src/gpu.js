/* Phân loại GPU từ chuỗi UNMASKED_RENDERER_WEBGL */
export const GPU_LABEL = {
  software: 'Kết xuất phần mềm',
  integrated: 'GPU tích hợp',
  discrete: 'Card đồ họa rời',
  unknown: 'Không rõ loại GPU',
};

export function classifyGpu(name) {
  const s = String(name || '').toLowerCase();
  if (!s) return 'unknown';
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|mesa offscreen|virtualbox|vmware svga/.test(s)) return 'software';
  if (/nvidia|geforce|quadro|rtx|gtx|tesla|radeon\s*(rx|pro|r9|r7|hd\s*[5-9]\d{3})|radeon\(tm\)\s*rx|arc\(tm\)\s*a\d|intel.*arc\s*a\d|firepro/.test(s)) return 'discrete';
  if (/intel|uhd|iris|hd graphics|apple|adreno|mali|powervr|videocore|radeon\(tm\)\s*graphics|radeon graphics|vega\s*\d+\s*graphics|tegra/.test(s)) return 'integrated';
  return 'unknown';
}

/** Rút gọn tên GPU kiểu "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x...) Direct3D11 ...)" */
export function shortGpuName(name) {
  let s = String(name || '');
  const m = /^ANGLE \((.*)\)$/.exec(s.trim());
  if (m) {
    // tách theo dấu phẩy ở mức ngoặc ngoài cùng: "hãng, thiết bị, driver"
    const parts = [];
    let depth = 0,
      cur = '';
    for (const ch of m[1]) {
      if (ch == '(') depth++;
      if (ch == ')') depth--;
      if (ch == ',' && !depth) {
        parts.push(cur.trim());
        cur = '';
      } else cur += ch;
    }
    parts.push(cur.trim());
    s = parts[1] || parts[0];
    // "Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x...))" -> phần trong ngoặc
    const v = /^(?:Vulkan|OpenGL|Metal)[^(]*\((.*)\)$/.exec(s);
    if (v) s = v[1];
  }
  return s
    .replace(/\(0x[0-9a-f]+\)/gi, '')
    .replace(/Direct3D.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}
