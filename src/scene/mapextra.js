/* Mốc + nét vẽ thêm trên bản đồ (bản đồ lớn, bản đồ nhỏ, __sx.worldMap) cho module mới. File lá: import được từ bất kỳ đâu mà không kéo
 * mapdata.js (nặng, nạp trễ). mapdata.js re-export hai mảng này.
 *   EXTRA_MARKS.push({ x, z, ic: 'road' (tên icon Tabler), name: 'Cầu Hòn Ngọc', small?: true });
 *   EXTRA_LINES.push({ pts: [{ x, z }, ...], w: 9 (bề rộng thật, m), col: '#3a3d42', edge?: 'rgba(..)', dash?: [6, 4], name, min?: 2 (px tối thiểu) });
 * Đẩy dữ liệu lúc nạp module (top-level), không cần chờ dựng 3D. */
export const EXTRA_MARKS = [];
export const EXTRA_LINES = [];
