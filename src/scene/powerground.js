/* San nền của worker điện (file lá, xem groundmods.js): nền nhà máy Hòn Tây +7 (đào sườn đông, tường chắn + mái 1:1;
 * phía biển giữ đáy, tường kè dựng bằng mesh) và nền cắt TBA Núi Mây +48.1. Hình nền: powersite.js (POWER_MODS). */
import { GROUND_MODS } from './groundmods.js';
import { POWER_MODS } from './powersite.js';

for (const m of POWER_MODS) GROUND_MODS.push(m);
