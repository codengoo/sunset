/* Vị trí + dáng các cây cổ thụ khổng lồ trên Đảo Hoàng Hôn (dữ liệu thuần, không dựng hình — route.js / mapdata.js dùng được).
 * Mỗi cây một dáng: đa (rễ phụ thả từ cành), lim (thân thẳng cao vút), long não (tán vòm rộng), si (thân xoắn nhiều bướu).
 * Chọn chỗ sườn thoải trống, xa đường hầm / công trình / vườn đào / ga cáp treo, nhìn thấy từ biển. */
export const GIANTS = [
  {
    id: 'da',
    name: 'Cây đa cổ thụ',
    x: 226,
    z: 62,
    H: 31, // cao tới ngọn tán (m)
    R: 2.45, // bán kính thân trên phần loe gốc (đường kính ~4.9m)
    crown: 20, // bán kính tán
    trunkH: 7.5, // chiều cao thân tới chỗ chia cành chính
    limbs: 8,
    limbUp: [0.12, 0.42], // góc ngẩng cành chính (rad, so với phương ngang)
    fused: 5, // thân như nhiều thân hợp lại (gân dọc)
    bark: 'japanese_hackberry_bark',
    tile: [1.9, 1.9],
    tint: [1.0, 1.0, 1.0],
    leaf: [0.25, 0.32, 0.56],
    aerial: true,
    seed: 11,
  },
  {
    id: 'lim',
    name: 'Cây lim cổ thụ',
    x: 116,
    z: -80,
    H: 44,
    R: 1.75,
    crown: 15.5,
    trunkH: 21,
    limbs: 6,
    limbUp: [0.45, 0.85],
    fused: 0,
    bark: 'jolcham_oak_bark_01',
    tile: [1.0, 2.0],
    tint: [1.0, 0.96, 0.92],
    leaf: [0.27, 0.28, 0.52],
    seed: 23,
  },
  {
    id: 'longnao',
    name: 'Cây long não cổ thụ',
    x: 134,
    z: 86,
    H: 36,
    R: 2.3,
    crown: 18.5,
    trunkH: 10,
    limbs: 7,
    limbUp: [0.3, 0.65],
    fused: 0,
    bark: 'japanese_camphor_bark',
    tile: [1.5, 1.5],
    tint: [1.0, 1.0, 1.0],
    leaf: [0.22, 0.34, 0.58],
    seed: 37,
  },
  {
    id: 'si',
    name: 'Cây si cổ thụ',
    x: 79,
    z: -2,
    H: 33,
    R: 2.15,
    crown: 17,
    trunkH: 8.5,
    limbs: 6,
    limbUp: [0.2, 0.55],
    fused: 3,
    twist: 0.09, // thân xoắn
    bark: 'tree_bark_03',
    tile: [1.0, 1.0],
    tint: [0.95, 0.95, 0.92],
    leaf: [0.26, 0.3, 0.55],
    seed: 51,
  },
];
/** Bán kính vùng gốc để trống (rễ nổi, không cỏ / đá) và vùng tán (không cây khác mọc chen) */
export const giantRootR = (g) => g.R * 3.2;
export const giantCrownR = (g) => g.crown * 0.8;
