/* Bịt lòng thuyền hở: một mặt phẳng vô hình (không ghi màu, chỉ ghi depth) căng ngang trong lòng thuyền,
 * cao hơn mực nước lớn nhất trong lòng. Vẽ sau mọi vật đục của thuyền (renderOrder 1) nên ván sàn, băng ngồi, đáy
 * vẫn hiện đúng màu; còn mặt nước (biển / hồ đều là lớp trong suốt, vẽ sau lớp đục) bị depth chặn -> không còn
 * thấy nước dâng trong lòng thuyền ở mọi mức triều, sóng, độ nghiêng. Không đổ bóng, không bắt raycast, không
 * tính là mái che mưa. */
import * as THREE from 'three';

const SEAL_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide });

/** half: mảng [x, nửa bề rộng] dọc thân (x tăng dần), mặt bịt nằm ngang ở độ cao y (toạ độ cục bộ thuyền) */
export function hullSeal(half, y) {
  const pts = half.filter(([, w]) => w > 0.005);
  const s = new THREE.Shape();
  pts.forEach(([x, w], i) => (i ? s.lineTo(x, w) : s.moveTo(x, w)));
  for (let i = pts.length - 1; i >= 0; i--) s.lineTo(pts[i][0], -pts[i][1]);
  return sealMesh(new THREE.ShapeGeometry(s), y);
}

/** mặt bịt tròn (thuyền thúng) bán kính r */
export function discSeal(r, y) {
  return sealMesh(new THREE.CircleGeometry(r, 40), y);
}

function sealMesh(g, y) {
  g.rotateX(-Math.PI / 2).translate(0, y, 0);
  const m = new THREE.Mesh(g, SEAL_MAT);
  m.name = 'boat-seal';
  m.renderOrder = 1;
  m.castShadow = m.receiveShadow = false;
  m.userData.wxNoOcc = true;
  m.raycast = () => {};
  return m;
}
