/* Cửa các đường hầm (đảo chính) cho culling "trong lòng đất" của regions.js:
 * khi máy quay ở dưới mặt núi ≥ 4 m, chỉ vật nhìn thấy được qua một cửa (hình nón máy quay -> cửa) mới vẽ.
 * Module hầm mới (metro, hầm đường ô tô…) gọi registerPortal({ x, y, z, r }) cho từng cửa của mình. */
import { SUMMIT, TUNNEL as T, tunnelFloor } from './route.js';
import { HALL } from './stationhallsite.js';
import { EXIT_TP, exitAt, exitF } from './exitroute.js';
import { CAB_TP, cabAt, cabF } from './cableroute.js';
import { PLAT } from './terrain.js';
import { registerPortal } from './regions.js';

export function addTunnelPortals() {
  // hầm chính: cửa trên (rãnh lên đỉnh) + cửa dưới (sườn đông); trục z = SUMMIT.z, s = x - SUMMIT.x
  for (const s of [T.sP1, T.sP2]) registerPortal({ x: SUMMIT.x + s, y: tunnelFloor(s, PLAT) + 2, z: SUMMIT.z, r: 3.5 });
  // hầm ra suối: cửa vòm bờ đông suối
  const e = exitAt(EXIT_TP);
  registerPortal({ x: e.x, y: exitF(EXIT_TP) + 2, z: e.z, r: 3.5 });
  // hầm ra ga cáp treo
  const c = cabAt(CAB_TP);
  registerPortal({ x: c.x, y: cabF(CAB_TP) + 2, z: c.z, r: 3.5 });
  // hầm nhánh xuống Ga Hoàng Hôn: cửa sau sảnh ga (nhìn qua sảnh ra sân ga)
  registerPortal({ x: HALL.tunX, y: HALL.floor + 1.9, z: HALL.z1 - HALL.T / 2, r: 2.2 });
}
