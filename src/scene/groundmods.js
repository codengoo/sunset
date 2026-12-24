/* San nền dùng chung cho các module giao thông / công trình mới (đường ô tô, nền ray, kè, nền nhà máy, nền TBA, bãi đỗ, miệng cửa metro).
 *
 * ================================ CÁCH DÙNG ================================
 *  - Mỗi worker viết MỘT file lá riêng (chỉ import routes-plan.js + groundmods.js, không import three / terrain.js), ví dụ
 *    `roadground.js`, `railground.js`, `powerground.js`, rồi thêm 1 dòng `import './xxxground.js';` vào groundsites.js.
 *  - Trong file đó: GROUND_MODS.push({ id, isle, x0, z0, x1, z1, fn(x, z, h) => h' }).
 *      isle: 'main' (đảo chính, hMain), 'mtn' (Núi Mây, mtnpatch detailH), 'west' (Hòn Tây), 'sw' (Hòn Ngọc), 'ne' (Vọng Hải) —
 *            mod chỉ chạy trên hàm độ cao của đảo đó (mỗi đảo một lưới riêng, tránh san nhầm đáy biển của đảo bên cạnh).
 *      x0..z1: khung bao (m, toạ độ thế giới). fn chỉ được gọi khi (x, z) trong khung.
 *      fn(x, z, h): h là độ cao sau mọi sửa của đảo; trả độ cao mới. Hàm phải thuần, rẻ (lưới đảo chính 301² điểm lúc nạp).
 *  - Vì lưới đảo chính tính NGAY lúc nạp terrain.js, mod phải được đăng ký trước đó — groundsites.js được terrain.js import
 *    đầu tiên, nên chỉ cần thêm dòng import vào groundsites.js. Lưới Núi Mây / đảo nhỏ dựng sau, cùng cơ chế.
 *  - walker (hAt), cây, cỏ, hoa, bản đồ đều đọc cùng độ cao nên tự khớp.
 * ============================================================================ */
export const GROUND_MODS = [];
/** áp mọi mod của đảo `isle` tại (x, z) lên độ cao h */
export function applyGround(isle, x, z, h) {
  for (let i = 0; i < GROUND_MODS.length; i++) {
    const m = GROUND_MODS[i];
    if (m.isle == isle && x >= m.x0 && x <= m.x1 && z >= m.z0 && z <= m.z1) h = m.fn(x, z, h);
  }
  return h;
}
/** có mod nào của đảo `isle` phủ khung [x0,x1]×[z0,z1] không (để dựng lưới mịn hơn quanh công trình) */
export function groundModBoxes(isle) {
  return GROUND_MODS.filter((m) => m.isle == isle);
}
