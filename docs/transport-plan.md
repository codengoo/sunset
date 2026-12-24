# Quy hoạch tuyến giao thông và điện (bản duyệt v2, chưa dựng 3D)

Phạm vi: 4 hạng mục, chủ repo đã duyệt bản v1 và chốt thêm các điểm ở mục 0.

1. Tàu hỏa chạy qua cả 3 đảo, Hòn Tây → Núi Mây → Đảo Hoàng Hôn. Hai bên ray có hoa. Có nhánh ray hàng vào nhà máy điện.
2. Đường ô tô vòng quanh Núi Mây. Cầu nối Hòn Tây – Núi Mây – Đảo Hoàng Hôn – Đảo Vọng Hải, và cầu ô tô sang Hòn Ngọc. Xe VinFast chạy được trên toàn tuyến.
3. Tàu điện ngầm nối Hòn Tây – Núi Mây – Đảo Hoàng Hôn.
4. Nhà máy điện hạt nhân trên Hòn Tây, tuyến cột cao thế và trạm biến áp ở từng đảo.

Kèm theo tài liệu này:

- **`src/scene/routes-plan.js`**: dữ liệu tuyến (polyline `[x, z, y]`, ga, nút, cầu, cột điện, trạm, khung region) và API hình học chung. Đây là file lá, không import gì, nên 4 worker cùng đọc được.
- **`docs/screens/transport-plan.png`**: bản đồ quy hoạch 1600 px nhìn từ trên xuống, có ô phóng to Đảo Hoàng Hôn + Hòn Ngọc. Ảnh này không commit.

Mọi số liệu dưới đây đo trên địa hình thật: lấy mẫu `worldH()` của `mapdata.js` trên lưới 2 m, cùng dữ liệu công trình đọc thẳng từ module (`LANDMARKS`, `TRAILS`, `HOUSES`, `ZIP`, `CC`, `BIG`, `tourRoute`). Hệ toạ độ cảnh: **x hướng đông là dương, z hướng NAM là dương**, y là cao độ tính bằng m (mực biển 0). Trên bản đồ, hướng Bắc ở phía trên (z âm).

---

## 0. Quyết định đã chốt (chủ repo, sau bản v1)

| # | Quyết định | Áp dụng trong bản này |
|---|---|---|
| 1 | Phương án **A** cho cả 5 lựa chọn ở mục 6 | Cầu Tây chung ray + ô tô; ray trên cao; điện về các đảo nhỏ bằng cáp ngầm; kè ven biển qua Bản Mây; dùng lại cầu đá vòm sang Vọng Hải |
| 2 | Giữ tên “Ga Bản Mây” và “Ga ngầm Bến Mây” | Không đổi |
| 3 | Làm nhánh ray hàng từ Ga Hòn Tây vào nhà máy | `RAIL_SPUR` 987 m (mục 2) |
| 4 | Ô tô được sang Hòn Ngọc; giữ cầu gỗ đi bộ | Cầu Hòn Ngọc 182 m + đường bờ tây 108 m + bãi đỗ. Không chắn cửa hầm đi bộ Hòn Ngọc (mục 6) |
| 5 | Tàu hỏa đi qua cả 3 đảo; Cầu Mây thành cầu chung ray + ô tô như Cầu Tây; thêm 1 ga trên Đảo Hoàng Hôn; ray và ô tô không giao bằng | Tuyến kéo dài 1 744 m, tổng 2 982 m. Thêm **Ga Hoàng Hôn** ở bờ bắc. Cầu Mây đổi sang dùng chung. Vẫn **0 giao bằng ray × đường** |

---

## 1. Dữ liệu nền

| Đảo (id) | Tâm (x, z) | Bán kính bờ | Đỉnh | Ghi chú |
|---|---|---|---|---|
| Đảo Hoàng Hôn (`main`) | (150, 0) | 130–185 m (cảng tới 257) | 55 m | hải đăng, chòi, 4 hầm, cảng, bãi tắm, 4 cây cổ thụ |
| Hòn Ngọc (`sw`) | (−120, 170) | ~55 m | 15 m | cà phê, bungalow, cầu gỗ và hầm đi bộ dưới biển sang Hoàng Hôn |
| Đảo Vọng Hải (`ne`) | (430, −720) | 235–285 m | ~150 m | bị bổ đôi bởi hẻm; cầu đá vòm 397 m, cầu treo, 2 hầm, bãi trực thăng |
| Núi Mây (`mtn`) | (−1500, 900) | 425–475 m | 228 m | hồ, thác, chùa, Bản Mây + ruộng bậc thang, cắm trại, tháp canh, zipline, ga cáp treo, bến thuyền |
| Hòn Tây (`west`) | (−2600, −80) | 300–355 m | ~110 m | chưa có công trình |

**Biển.** Đáy biển giữa các đảo chỉ sâu −5 đến −10 m, không có luồng sâu.

| Eo | Rộng (bờ tới bờ) | Hiện trạng |
|---|---|---|
| Eo Tây (Hòn Tây – Núi Mây) | ~700 m | chưa có gì |
| Eo Mây (Núi Mây – Hoàng Hôn) | ~1,25 km | có cáp treo |
| Eo Vọng Hải | ~400 m | đã có cầu đá vòm |
| Eo Hòn Ngọc | ~140 m nước, sâu tới −8 | cầu gỗ đi bộ; hầm đi bộ dưới đáy biển |

**Sườn núi.** Sườn Núi Mây sát bờ rất dốc: từ 0 lên 20 m chỉ trong 35–45 m ngang, tức dốc 45–60 %. Vì vậy mọi tuyến trên Núi Mây đều **đi theo đường đồng mức**.

**Tĩnh không thông thuyền.** Thuyền junk có tĩnh không 17,3 m (`boatmodels.js air`). Cầu Tây và Cầu Mây chừa **25 m**. Cầu Hòn Ngọc chỉ chừa 2,5 m (như cầu gỗ bên cạnh), vì tuyến thuyền du lịch không đi qua eo Hòn Ngọc.

---

## 2. Tổng quan

| Hạng mục | Phương án |
|---|---|
| Tàu hỏa | Ray đơn khổ 1435, tổng **2 982 m**, dốc ≤ 3,5 %. Ga Hòn Tây (+30,5, trên cầu cạn đầu cầu Tây) → **Cầu Tây** (chung) → men đồng mức +30 sườn bắc Núi Mây → **Ga Bản Mây** (+30,5, nay là ga đi qua) → cầu cạn ray riêng cách bờ bắc Bản Mây ~90 m → **nhập Cầu Mây tại M** → đoạn chung, ray phía bắc → hạ dốc 3,5 % xuống mố đảo chính → **Ga Hoàng Hôn** (+6, đầu cuối) trên kè bờ bắc. Hoa trồng hai bên ray ở mọi đoạn nền trên cạn. |
| Nhánh ray hàng | 987 m, dốc ≤ 3,0 %. Rẽ ra từ Cầu Tây ở s = 330 m (phía tây nam, trên biển), men bờ nam Hòn Tây, vào nền nhà máy từ cạnh nam, tới bãi ray hàng (−2960, −125) ở +7. |
| Ô tô | Đường vòng Núi Mây 2,75 km (+12). Cầu Tây (chung) sang Hòn Tây. **Cầu Mây (chung)**: nhánh ô tô từ nút J_NE lên M, sau đó làn ô tô phía nam đoạn chung. Trên đảo chính: đường bắc 180 m tới cầu đá vòm sang Vọng Hải; **đường bờ tây 108 m** tới **Cầu Hòn Ngọc 182 m** và bãi đỗ mũi bắc Hòn Ngọc. |
| Metro | M1 dài 2 917 m, ray ở **−28 m**, phủ ≥ 13,2 m dưới đáy biển. 4 ga ngầm: Hòn Tây, Bản Mây, Bến Mây, Hoàng Hôn (dời tới (55, −22)). |
| Điện | Nhà máy 2 lò (~2×300 MW) ở bờ tây Hòn Tây. **Đường dây 220 kV trên không** vượt eo Tây (893 m, 2 cột 110 m) tới **TBA Núi Mây 220/110/22**. Từ đó cáp ngầm 110 / 22 kV đi trong dầm Cầu Mây, dưới mặt cầu đá vòm, dưới mặt Cầu Hòn Ngọc. Mỗi đảo một TBA. |

---

## 3. Bảng tuyến

Cao độ là cao độ thiết kế của mặt ray hoặc mặt đường. Cột “Đào / đắp” ghi chênh lệch lớn nhất giữa mặt đất và cao độ thiết kế. `s` là khoảng cách dọc tuyến tính từ đầu tuyến.

| Tuyến | Dài | Dốc max | Cao độ | Cấu tạo (theo s) | Ghi chú |
|---|---|---|---|---|---|
| **Tàu hỏa** Hòn Tây – Bản Mây – Hoàng Hôn | **2 982 m** | **3,5 %** (chỉ đoạn hạ xuống đảo chính) | +30,5 … +6 | đầu cụt + ga Hòn Tây 0–94; Cầu Tây 98–785; cầu cạn 789–837; nền sườn Núi Mây 841–1219 (đào ≤ 7 m, 3 đoạn); cầu cạn ray riêng 1221–2000 (gồm 700 m trên biển); **đoạn chung Cầu Mây** ~2000–2853; Ga Hoàng Hôn 2920–2979 trên kè | 3 ga. Bán kính cong ≥ 250 m (≥ 120 m trong ga). Đoạn Bản Mây → Hoàng Hôn dài 1 744 m |
| **Nhánh ray hàng** (`RAIL_SPUR`) | 987 m | 3,0 % | +30,5 … +7 | cầu trên biển 0–420; cầu cạn 423–747; nền 748–862; cầu trên biển (lấn biển nền nhà máy) 866–984 | tàu hàng chạy chậm, đẩy toa; ghi rẽ trên mặt Cầu Tây ở s = 330 m |
| **Cầu Tây** (ray + ô tô) | 819 m | 0 % | +30,5 | dây văng 180 + 320 + 180, cầu dẫn | tĩnh không 25 m × 150 m; 2 tháp chữ H cao 95 m |
| **Cầu Mây** (ray + ô tô) | tim làn ô tô 1 371 m | 4,8 % (nhánh ô tô), 3,5 % (đoạn chung) | +5 … +30,5 … +6,7 | nhánh ô tô J_NE → M dài 530 m; nhánh ray riêng từ Ga Bản Mây; đoạn chung M → mố đảo chính ~840 m: dầm hộp nhịp 50 m + **vòm thép nhịp 300 m** (s 530–830) | M = (−687,7, 332,7), +30,5. Phẳng +30,5 tới M + 160 (luồng thông thuyền 140 m), rồi hạ 3,5 % tới +6,7. Cách cáp treo 185–205 m |
| **Đường vòng Núi Mây** | 2 750 m (khép kín) | 6,4 % (chỉ hai đoạn chuyển xuống kè) | +4,5 … +12 | kè/cầu cạn ven biển 300 m; nền đắp nút J_NE 36 m; cầu bản 15 m qua suối Thác Mây | không đổi so với v1 |
| **Nhánh nút Tây Bắc** | 392 m | 5,5 % | +12 … +30,3 | cầu cạn riêng 353 m | tách khỏi Cầu Tây ở s = 640 m |
| **Đường Hòn Tây** | 972 m | 5,9 % | +8 … +30,3 | cầu dẫn riêng 259 m, chui dưới cầu cạn ga | tách khỏi Cầu Tây ở s = 300 m (phía đông bắc); cổng nhà máy (−2876, −128) |
| **Đường bắc Hoàng Hôn** | 180 m | 8,2 % (đoạn nối vào cầu đá vòm) | +2,3 … +6,7 | cầu bản qua cửa suối | J_MAIN → đầu cầu đá vòm |
| **Đường bờ tây Hoàng Hôn** (`roadHN`) | 108 m | 5,0 % | +4,5 … +6,7 | nền ven bờ tây, cầu bản 8 m vượt gốc cầu tàu | J_MAIN (31,8, −102) → J_HN (8, −3) |
| **Cầu Hòn Ngọc** (`bridgeHN`) | 182 m | 0,4 % | +4,4 → +3,6 | dầm bê tông liên tục 5 nhịp ~36 m, rộng 8,5 m (2 làn + 1 lề bộ hành) | (8, −3) → (−124, 122); phía bắc cầu gỗ, cách cầu gỗ 40–46 m |
| **Bãi đỗ Hòn Ngọc** (`parkHN`) | 18 m + bãi | 1,9 % | +3,6 … +3,8 | nền đắp thấp trên mũi bắc | quay đầu xe; xe không vào sâu trong đảo |
| **Bãi đỗ Vọng Hải** | 31 m + bãi | 6,2 % | +2,6 … +4,2 | – | không đổi |
| **Metro M1** | 2 917 m | 0 % (khi dựng thêm 0,3 % thoát nước) | −28 | hầm 100 % | phủ ≥ 13,2 m dưới đáy biển (chuẩn 12 m); 4 ga ngầm, sân ga 60 m, ống Ø 6,5 m |
| **Đường dây 220 kV** | 1 853 m | – | – | vượt eo 893 m | 9 cột: 2 cổng, 5 đỡ, 2 vượt biển |
| Cáp 110 kV Núi Mây → Hoàng Hôn | ~1,95 km | – | ngầm | ống trong dầm Cầu Mây | đầu cuối ở J_MAIN, hào tới TBA Hoàng Hôn |
| Cáp 110 kV Hoàng Hôn → Vọng Hải | 564 m | – | ngầm | ống dưới mặt cầu đá vòm | |
| Cáp 22 kV Hoàng Hôn → Hòn Ngọc | ~340 m | – | ngầm | hào dọc đường bờ tây + ống dưới mặt Cầu Hòn Ngọc | không treo dưới cầu gỗ nữa |
| Cáp 22 kV nhà máy → ga Hòn Tây | 878 m | – | ngầm | hào dọc đường Hòn Tây | |

### Mạng nhánh ô tô Núi Mây (bổ sung sau v2)

Đường vòng ven biển vẫn là trục chính. Từ vòng tách một nhánh lên núi tại Bến Mây; trên núi các nhánh nối với nhau thành vòng khép (Tháp ngắm → Hồ → Thác Mây → chân dốc → lại đường Tháp ngắm), không có nhánh cụt trừ đoạn lên đỉnh và hai đầu bãi đỗ Hồ / Chùa. Tuyến tìm bằng A* có hướng trên lưới 2 m (tránh mọi vùng `CLEAR_FNS`: ruộng, nhà, hồ, suối uốn, zipline, cáp treo, ray, tháp ngắm, chùa), giãn các nhánh cua tay áo ra cho đủ khoảng cách theo chênh cao (≥ 12 m + 1 m mỗi mét chênh), rồi thiết kế trắc dọc dốc ≤ 11 % với mặt nút / đỉnh cua phẳng. Polyline trong `routes-plan.js` (`ROADS.mtnTower`, `mtnLake`, `mtnFalls`, `mtnSummit`). Mặt đường 2 làn 8,5 m, nền đất (rãnh bên đào, cọc tiêu / hộ lan bên đắp), không đèn. Biển tốc độ 30.

| Tuyến | Dài | Dốc max | Cao độ | Đào / đắp max | Đi qua |
|---|---|---|---|---|---|
| **Đường Tháp ngắm – Chùa Vân Sơn** (`mtnTower`) | 2 226 m | 11 % | +12 … +165,7 … +157,2 | 10,3 / 0,7 m | ngã ba Bến Mây trên đường vòng (s = 385) → 4 cua tay áo sườn đông → ngã ba chân dốc (J_M7) → ngã ba Hồ (J_M2) → **bãi đỗ Tháp ngắm + ga zipline** (đỉnh cua) → ngã ba lên đỉnh (J_M8) → **bãi đỗ Chùa Vân Sơn** (cạnh cổng tam quan) |
| **Đường Hồ Núi Mây** (`mtnLake`) | 300 m | 11 % | +140,6 … +162,4 … +157,8 | 6,7 / 0,7 m | J_M2 → ngã ba Thác Mây (J_M4) → **bãi đỗ Hồ Núi Mây** (bờ đông hồ, cạnh khu cắm trại) |
| **Đường Thác Mây** (`mtnFalls`) | 1 060 m | 11 % | +154,7 … +70,1 … +84,4 | 1,6 / 5,0 m | J_M4 → **bãi đỗ gờ Thác Mây** (đỉnh cua, +135,8) → **bãi đỗ chân Thác Mây** (đỉnh cua, +86) → J_M7 (khép vòng) |
| **Đường lên đỉnh** (`mtnSummit`) | 135 m | 11 % | +154,3 … +168,3 | 10,4 / 0 m | J_M8 → **bãi đỗ đỉnh** (+168, đi bộ 80 m theo đường mòn lên đỉnh). Dừng ở chỗ đào vượt 9–10 m |

Dốc 11 % là dốc thiết kế. Đoạn vuốt vào mặt phẳng nút / đỉnh cua có chỗ tới ~12 % trên 3–5 m. Bán kính tim tuyến tại đỉnh cua 5–10 m, nên đỉnh cua mở rộng thành mặt nhựa tròn r = 12–13 m. Ba đỉnh cua có kẻ ô đỗ (6 ô + biển P).

| Bãi đỗ / nút | Vị trí | Cao độ | Ghi chú |
|---|---|---|---|
| Ngã ba Bến Mây `J_M1` | (−1089,6, 963) | +12 | trên đường vòng, biển chỉ hướng hai chiều |
| **Bãi đỗ Bến Mây** (vịnh đỗ cạnh đường vòng) | (−1101, 922) | +12 | 7 ô vuông góc, phía tây đường vòng, đi bộ ~80 m tới ga cáp treo / bến thuyền / metro Bến Mây. Không đặt sát ga cáp treo: mái đào sẽ ăn vào nền ga |
| **Vịnh đỗ Ga Bản Mây · Metro Bản Mây** | (−1525, 468) | +12 | 3 ô dọc, phía biển đường vòng (phía nam là ray, đào sẽ cắt vào nền ray). Vạch qua đường tại (−1508, 478) |
| Ngã ba Hồ `J_M2` / Thác Mây `J_M4` / chân dốc `J_M7` / lên đỉnh `J_M8` | (−1416,9, 866,1) / (−1405,9, 1004,3) / (−1305,4, 1089,2) / (−1522,9, 771,7) | +140,6 / +154,7 / +84,4 / +154,3 | biển chỉ hướng hai chiều trước mỗi ngã ba |
| Bãi đỗ Tháp ngắm (đỉnh cua) | (−1433,6, 825,2) | +144,2 | cách chân tháp ~30 m |
| Bãi đỗ gờ / chân Thác Mây (đỉnh cua) | (−1569,3, 1129,9) / (−1563,1, 1190,6) | +135,8 / +86 | cách gờ thác ~38 m, chân thác ~55 m |
| Bãi đỗ Hồ / Chùa / Đỉnh (cuối nhánh) | (−1530,4, 1045,5) / (−1685,9, 764,4) / (−1483,7, 900,1) | +157,8 / +157,2 / +168,3 | 8 ô. Lan can chừa lối chỗ đường mòn cắt mép bãi. Vạch qua đường trước bãi Chùa (đường mòn lên đỉnh) |

Giao cắt: mạng nhánh không cắt ray, không cắt zipline / cáp treo. Cắt đường mòn một chỗ duy nhất (đường mòn lên đỉnh trước bãi Chùa): giao bằng, có vạch + biển người đi bộ. Đường mòn trong bãi Hồ và bãi Chùa đi qua mặt bãi.

**Không làm được:**
- Đường công vụ TBA Núi Mây. Phía bắc TBA là đầm sau kè Bản Mây và mái đào của ga; phía nam là sườn dốc ~45 %.
- Nối thẳng Chùa → Hồ (sườn tây). Không có dải dốc ≤ 12 % giữa chùa, đỉnh và hồ.
- Nối Tháp ngắm → Bản Mây. Cần đắp 33 m qua khe.
- Bãi đỗ riêng ở Bản Mây. Mép đường vòng ở Bản Mây là làng, ruộng và đầm. Bản Mây dùng vòng xuyến Đông Bắc và vạch qua đường sẵn có ở (−1167, 649).

### Ga, nút, cửa lên

| Ga / nút | Toạ độ (x, z) | Cao độ | Loại |
|---|---|---|---|
| Ga Hòn Tây | (−2427, 93) → (−2362, 146) | ray +30,5 | ga trên cầu cạn ở đầu Cầu Tây, đầu cuối khách, sân ga 84 m; thang máy xuống ga ngầm |
| Ga Bản Mây | (−1541, 505) → (−1445, 510) | ray +30,5 | ga nền cắt sườn, **ga đi qua**, 2 đường đón gửi, sân ga 96 m |
| **Ga Hoàng Hôn** | **(100, −142,5) → (165, −151)** | ray +6 | ga trên kè ven biển bắc đảo chính, **đầu cuối**, sân ga 66 m, đường cụt tới (172, −152). Ray nằm phía biển của đường bắc; cạnh vòng đường mòn; cách ga ngầm Hoàng Hôn ~120 m, cách cối xay nước 37 m |
| Ga ngầm Hòn Tây | (−2380, 80) | ray −28 (sâu 46 m) | cửa lên (−2375, 65); cửa (−2398, 84) có thang máy lên sân ga tàu hỏa |
| Ga ngầm Bản Mây | (−1490, 470) | ray −28 (sâu 43 m) | cửa lên (−1470, 478) |
| Ga ngầm Bến Mây | (−1102, 798) | ray −28 (sâu 39 m) | cửa lên (−1092, 835) và (−1100, 790) |
| **Ga ngầm Hoàng Hôn** | **(55, −22)** | ray −28 (sâu 37–48 m) | cửa lên (40, −40) cạnh đường bờ tây và (70, −20) trên sườn; dời khỏi bãi tây để tránh hầm đi bộ Hòn Ngọc |
| Nút Đông Bắc Núi Mây (`J_NE`) | (−1140, 609) | +5 | vòng xuyến R 18 m, đầu nhánh ô tô Cầu Mây |
| Nút Tây Bắc Núi Mây (`J_NW`) | (−1560, 474) | +12 | ngã ba nhánh Cầu Tây |
| Nút Hòn Tây (`J_HT`) | (−2402, 112) | +15,2 | đường chui dưới cầu cạn ga |
| **Điểm nhập Cầu Mây (`J_M`)** | (−687,7, 332,7) | +30,5 | nhánh ray và nhánh ô tô nhập thành mặt cầu chung, **trên cầu, cùng hướng, không giao** |
| Đầu Cầu Mây, đảo chính (`J_MAIN`) | (31,8, −102) | +6,7 | ngã ba ô tô: đông → đường bắc, nam → đường bờ tây |
| **Đầu Cầu Hòn Ngọc (`J_HN`)** | (8, −3) | +4,4 | cách gốc cầu tàu 9 m, cách cửa hầm đi bộ (34,6, 50) 59 m |
| Đầu cầu đá vòm (`J_BIG`) | (205,8, −137) | +2,1 | nối vào cầu hiện có (`BIG.deckY(0)` = 2,04) |

### Điện: cột và trạm

| Cột | Toạ độ | Đất | Cao | Loại |
|---|---|---|---|---|
| 1 | (−2886, −90) | 11,1 | 22 | cổng ra trạm cắt (đã dời sang góc đông nam nền nhà máy) |
| 2–4 | (−2858, −44), (−2788, 89), (−2667, 153) | ~30 | 45 | đỡ, đồng mức +30 sườn nam Hòn Tây |
| 5 | (−2563, 181) | 22 | 110 | vượt biển (bờ Hòn Tây) |
| 6 | (−1905, 784) | 28 | 110 | vượt biển (bờ tây Núi Mây) |
| 7–8 | (−1769, 674), (−1664, 592) | ~60 | 45 | đỡ, đồng mức +60 |
| 9 | (−1582, 545) | 48 | 22 | cổng vào TBA Núi Mây |

Nhịp vượt eo: dây thấp nhất ≥ +80 m, cách Cầu Tây ≥ 157 m về phía tây nam.

| Trạm | Toạ độ | Đất | Cấp điện áp | Kiểu |
|---|---|---|---|---|
| Trạm cắt nhà máy | (−2886, −89) | 11,1 | 22/220 kV | ngoài trời, góc đông nam nền nhà máy `[[-2905,-112],[-2868,-112],[-2866,-66],[-2905,-66]]` |
| TBA Ga Hòn Tây | (−2440, 122) | 21,9 | 22/0,4 kV | kiốt |
| TBA Núi Mây | (−1582, 545) | 48,1 | 220/110/22 kV | ngoài trời, nền cắt +48 |
| TBA Hoàng Hôn | (80, −112) | 5,9 | 110/22 kV | GIS trong nhà đá |
| TBA Vọng Hải | (384, −516) | 5,2 | 110/22 kV | GIS trong nhà, ở bãi đáp |
| **TBA Hòn Ngọc** | **(−146, 127)** | 0,4 | 22/0,4 kV | kiốt cạnh bãi đỗ, đặt trên bệ +1,2 |

**Nhà máy.** Nền +7, khung (−3030…−2860, −265…−60). 2 vỏ lò Ø 42 m cao 62 m, nhà tua-bin, trạm cắt 220 kV ở góc đông nam, **bãi ray hàng** `railYard` (−2972…−2952, −128…−60) ở cạnh tây. Cửa lấy nước phía tây bắc, cửa xả phía tây nam. Không có tháp giải nhiệt.

---

## 4. Giao cắt và cách xử lý

Các giao cắt dưới đây do công cụ tìm ra (cắt hình học giữa các polyline mới với nhau và với mọi đường mòn, suối, cáp, tuyến thuyền, hầm đọc từ code).

| # | Giao cắt | Toạ độ | Cao độ tuyến / bên dưới | Xử lý |
|---|---|---|---|---|
| 1 | Ray + Cầu Tây × đường mòn ven biển Núi Mây | (−1829, 579) | +30,5 / +5,6 | cầu cạn vượt qua |
| 2 | Ray + Cầu Tây × đường vòng Núi Mây | (−1818, 586) | +30,5 / +12 | **đường vòng chui dưới**, tĩnh không ≈ 16 m |
| 3 | Ray (ga Hòn Tây) × đường Hòn Tây | (−2399, 116) | +30,5 / +15,2 | **đường chui dưới cầu cạn ga**, tĩnh không ≈ 13 m |
| 4 | **Ray (cầu cạn riêng) × đường mòn ven biển, đầu tây Bản Mây** | (−1388, 480) | +30,5 / +6,6 | cầu cạn vượt qua, trụ lệch khỏi đường mòn ≥ 3 m |
| 5 | **Ray (cầu cạn riêng) × kè đường vòng Bản Mây** | (−1345, 457) | +30,5 / kè +4,5 | **khác mức**, tĩnh không ≈ 24 m; trụ đặt phía biển của kè |
| 6 | **Ray nhập với nhánh ô tô Cầu Mây** | M (−688, 333) | cả hai +30,5 | **không phải giao cắt**: hai nhánh đi cùng hướng, ray phía bắc, ô tô phía nam, nhập thành một mặt cầu có dải phân cách 0,8 m |
| 7 | **Ray và ô tô ở mố đảo chính** | (31,8, −102) | ray +6,5, đường +6,7 | ray ở phía biển (bắc) của đường bắc suốt tới cuối ga; ngã ba J_MAIN chỉ là ngã ba ô tô |
| 8 | **Nhánh ray hàng × đường Hòn Tây** | – | – | **không cắt**: nhánh rẽ ra phía tây nam Cầu Tây (phía ray), đường Hòn Tây tách ra phía đông bắc |
| 9 | Nhánh Tây Bắc × đường mòn ven biển (song song 150 m) | (−1668…−1616, 461–465) | +16…+14 / +6 | đường mòn đi dưới cầu cạn nhánh |
| 10 | Đường vòng × đường mòn ven biển, hai đầu kè Bản Mây | (−1167, 649), (−1400, 475) | +6,5 / +6; +8,4 / +6,7 | giao bằng ô tô × người đi bộ: vạch sang đường + gờ giảm tốc |
| 11 | Đường vòng × đường mòn lên ga cáp treo | (−1102, 813) | +12 / +12,6 | giao bằng, vạch sang đường |
| 12 | Đường vòng × tuyến cáp treo | (−1100, 827) | đường +12, cáp ≥ +31 | chui dưới cáp, tĩnh không ≥ 19 m |
| 13 | Đường vòng × suối dưới Thác Mây | (−1602, 1300) | +12 / +12,5 | cầu bản 15 m |
| 14 | Đường bắc Hoàng Hôn × suối đảo chính | (166, −133) | +4,8 / +4,6 | cầu bản qua cửa suối, giữ guồng cối xay nước |
| 15 | **Đường bờ tây × đường mòn đảo chính (`type2`)** | (31,5, −55) | +5,4 / +5 | giao bằng ô tô × người đi bộ, vạch sang đường |
| 16 | **Đường bờ tây × gốc cầu tàu** | (21,2, −12) | +4,7 / sàn cầu tàu +0,6 | **cầu bản 8 m** cho đường đi qua, tĩnh không 3,3 m; lối đi bộ ra cầu tàu đi dưới, giữ nguyên |
| 17 | **Metro × Cầu Hòn Ngọc** | (2, 2), s ≈ 8 m | −28 / mố đông | metro chui dưới mố đông, sâu 32 m dưới móng; mố đặt móng nông |
| 18 | 220 kV × nhánh ray hàng | (−2511, 229) | dây ≥ +90 / ray ~+25 | dây vượt qua |
| 19 | 220 kV × đường Hòn Tây | (−2878, −77), (−2550, 193) | dây cao ≥ 20 m trên mặt đường | dây vượt qua, sát cột |
| 20 | 220 kV × đường vòng + đường mòn ven biển Núi Mây | (−1926…−1936, 755–765) | dây ≥ +90 | dây vượt qua |
| 21 | Metro × Cầu Tây / Cầu Mây | – | −28 | không cắt |
| 22 | Metro × hầm hiện có trên đảo chính | – | −28 | mọi hầm hiện có nằm cao hơn ≥ 30 m |
| 23 | Cầu mới × tuyến thuyền du lịch | – | – | không cắt: Cầu Mây cách tuyến 210 m, Cầu Tây 800 m |

**Giữa tàu hỏa và ô tô không có giao bằng nào** (cả tuyến chính lẫn nhánh hàng). Các chỗ ray gặp đường (#2, #3, #5) đều khác mức. Chỗ nhập ray + ô tô (#6) nằm trên cầu, hai luồng cùng hướng.

---

## 5. Dùng chung cầu

| Cầu | Ai dùng | Bố trí mặt cầu |
|---|---|---|
| **Cầu Tây** | tàu hỏa + ô tô | Rộng 17 m. Phía tây nam: ray đơn. Phía đông bắc: 2 làn 6,5 m + lề bộ hành 1,5 m. Dải phân cách 0,8 m. Ô tô tách ra ở s = 300 m và s = 640 m. **Ghi rẽ nhánh ray hàng** ở s = 330 m, phía tây nam: dầm mở rộng 6 m cho đoạn ghi dài ~40 m. |
| **Cầu Mây** | tàu hỏa + ô tô | **Hai nhánh cầu cạn riêng** (ray rộng 6 m từ Ga Bản Mây; ô tô rộng 11 m từ J_NE) nhập ở M (s = 530 m dọc trục cầu). Từ M tới mố đảo chính: mặt cầu chung rộng 17 m, **ray phía bắc** (tim +4,5 m), **ô tô phía nam** (tim −3,5 m), dải phân cách 0,8 m. Nhịp chính vòm thép 300 m (s 530–830), mặt cầu đi giữa vòm, đỉnh vòm cao 48 m trên mặt cầu. Cáp 110 kV luồn trong dầm hộp. |
| **Cầu Hòn Ngọc** (mới) | ô tô + người đi bộ | Rộng 8,5 m: 2 làn + 1 lề bộ hành. Cáp 22 kV luồn trong ống dưới mặt cầu. |
| **Cầu đá vòm** (hiện có) | ô tô + người đi bộ | Giữ nguyên kết cấu. 2 làn 20 km/h. Cáp 110 kV đi trong ống dưới mặt cầu. |
| Cầu gỗ Hòn Ngọc | chỉ người đi bộ | Giữ nguyên, không cho xe, không treo cáp nữa. |

---

## 6. Công trình hiện có bị ảnh hưởng và cách tránh

Khoảng cách đo theo mặt bằng, từ tim tuyến tới công trình.

### Hầm đi bộ Hòn Ngọc (đã có trên origin, commit 889dc7a)

Toạ độ lấy từ `src/scene/hnroute.js` (`CTRL`), đã đối chiếu sau khi rebase: cửa Hòn Ngọc (−155,5, 170,4), cầu thang trong đảo (−139, 157) → (−90, 129,5), dưới biển (−46, 83) → (−4, 38,5), lên đảo chính (10, 36) → (45,5, 36), cửa đảo chính (34,6, 50) nhìn về phía tây, đáy hầm −10,6.

| Tuyến mới | Gần tim hầm nhất | Xử lý |
|---|---|---|
| Cầu Hòn Ngọc | 16,3 m (ở đầu Hòn Ngọc) | Không đặt trụ trong dải 15 m quanh tim hầm. Mố tây móng nông trên nền đá +3,6. |
| Bãi đỗ Hòn Ngọc | 15,7 m | Nền đắp ≤ 3,4 m, không đào. Cách cửa hầm Hòn Ngọc 48 m, không chắn lối vào. |
| Đường bờ tây | 39,6 m | Cách cửa hầm đảo chính (34,6, 50) 59 m. |
| Metro M1 | 30,2 m mặt bằng, thấp hơn đáy hầm ~15 m | Không ảnh hưởng. |

**Không tuyến nào chắn hai cửa hầm.** Nếu `hnroute.js` đổi `CTRL`, worker (b) kiểm lại hai khoảng 15 m ở trên.

### Đảo Hoàng Hôn

| Công trình | Tuyến gần nhất | Khoảng cách | Cách xử lý |
|---|---|---|---|
| Cối xay nước | đường bắc / Ga Hoàng Hôn | 19 m / 37 m | Đường và ga đi phía biển, giữ guồng nước và cửa suối. |
| Hải đăng | đường bờ tây | 28 m | Không chắn lối cửa. |
| Cầu tàu | đường bờ tây / Cầu Hòn Ngọc | 0 (vượt gốc) / 23 m | Đường đi trên cầu bản 8 m qua gốc cầu tàu (#16). Thuyền nhỏ vẫn cập được. |
| Đường mòn bờ tây | đường bờ tây | giao bằng 1 chỗ (#15) | Vạch sang đường. |
| Cửa ga ngầm Hoàng Hôn | (40, −40), (70, −20) | – | Kiốt kính nhỏ, không chặn đường mòn. |
| Nhà kho, ga cáp treo, bến cảng, bãi tắm, cây cổ thụ, chòi đỉnh | mọi tuyến | ≥ 60 m | Không ảnh hưởng. |
| Hầm hiện có | metro | thấp hơn ≥ 30 m | Không ảnh hưởng. |

### Núi Mây

| Công trình | Tuyến gần nhất | Khoảng cách | Cách xử lý |
|---|---|---|---|
| Bản Mây (7 nhà sàn) + ruộng | ray (cầu cạn riêng) | ~90 m ngoài khơi, cao +30,5 | Cầu cạn đi ngoài biển, trụ không lên bãi trước bản. |
| Trạm đích zipline | ray / kè đường vòng | ≥ 38 m | Không chui dưới dây zipline. |
| Đường mòn ven biển | ray, đường vòng, nhánh Tây Bắc | #1, #4, #9, #10 | như bảng mục 4 |
| Ga cáp treo, bến thuyền | đường vòng | 27–28 m | không đổi so với v1 |
| Chùa, hồ, thác, cắm trại, tháp canh | mọi tuyến | ≥ 135 m | Không ảnh hưởng. |
| Cáp treo | Cầu Mây (ray + ô tô) | 185–205 m, song song | Không ảnh hưởng. |

### Vọng Hải và Hòn Tây

- Vọng Hải: dùng lại cầu đá vòm, bãi đỗ 30 m ở bãi đáp, không đổi so với v1.
- Hòn Tây: đảo trống. Nhánh ray hàng chạy trên cầu cạn ven bờ nam, chừa hành lang 30 m quanh đường dây 220 kV và hàng rào nhà máy.

---

## 7. Chia việc cho 4 worker song song

### Nguyên tắc chống đè nhau

1. **`src/scene/routes-plan.js` là nguồn toạ độ duy nhất, worker chỉ đọc.** Muốn sửa tuyến thì gửi một commit nhỏ riêng (chỉ file này + `docs/transport-plan.md`) và báo coordinator. Khi dựng chi tiết, được dời tuyến ≤ 3 m ngang và ≤ 0,5 m cao, nhưng **không được dời điểm neo**: ga, mố cầu, nút, điểm nhập M, chỗ tách và ghi rẽ trên Cầu Tây.
2. **Mỗi worker có tiền tố file riêng** và không sửa file của người khác.
3. **Cầu chung chia theo lớp.** Kết cấu (dầm, tháp, vòm, trụ, mố) thuộc worker (b). Worker (a) chỉ đặt nền đá, tà vẹt, ray, rào ray lên mặt dầm theo toạ độ trong `BRIDGES[i].lanes`. Nếu (b) chưa push dầm, (a) đặt tạm trên polyline `RAIL`.

| Worker | File của mình | Dữ liệu dùng | Region |
|---|---|---|---|
| **(a) Ray + ga** | `rail.js`, `railsite.js`, `train.js`, `stations.js` | `RAIL`, `RAIL_SPUR`, `STATIONS.rail`, `STD.rail`; phần ray trên `BRIDGES[0]`, `BRIDGES[1]`; cầu cạn ray riêng (Bản Mây → M); kè ga Hoàng Hôn; `POWER.plant.railYard` | `railWest`, `railMtnN`, `railNE`, `railMain`, `railSpur`, `train` |
| **(b) Đường + cầu** | `roads.js`, `roadsite.js`, `bridgew.js`, `bridgem.js`, `bridgehn.js` | `ROADS.*`, `NODES`, `BRIDGES[*]` (toàn bộ kết cấu Cầu Tây, Cầu Mây đoạn chung + nhánh ô tô, Cầu Hòn Ngọc), làn ô tô trên cầu chung | `roadMtn`, `roadWest`, `bridgeM`, `bridgeHN`, `roadMain` |
| **(c) Metro** | `metro.js`, `metrosite.js` | `METRO`, `STATIONS.metro` | `metro` + `registerPortal` cho mỗi cửa lên |
| **(d) Nhà máy + đường dây** | `power.js`, `powersite.js`, `nuclear.js` | `POWER.*` (trừ `railYard`); cáp ngầm chỉ là dữ liệu, chỉ dựng nắp hào và kiốt | `plant`, `hvWest` |

4. **Móc dùng chung do worker (b) tạo trước (giai đoạn 0, một commit nhỏ).** Sau đó các worker khác chỉ đẩy dữ liệu từ module của mình:
   - `src/scene/groundmods.js`: `export const GROUND_MODS = []`, mỗi phần tử `{ id, x0, z0, x1, z1, fn(x, z, h) => h' }`. `terrain.js` / `mtnpatch.js` (hàm `hAt`) và `isletH` cho Hòn Tây gọi các mod có khung bao trùng điểm cần tính. Nền đào ray, kè, nền nhà máy, nền TBA, bãi đỗ, miệng cửa metro đều dùng cơ chế này.
   - Trong `mapdata.js`: `export const EXTRA_MARKS = []` và `export const EXTRA_LINES = []`. Bản đồ lớn, bản đồ nhỏ và `worldmap.js` vẽ thêm các phần tử trong hai mảng này.
   - `index.js`: mỗi worker chỉ thêm **1 dòng import + 1 dòng gọi** `addXxx(scene, { walker, quality })` vào cuối khối đăng ký module.
5. **Va chạm, đi bộ, xe chạy.** Không sửa `walk.js`. Mỗi module tự gọi `walker.addStatic({ zones, segs, circles })`:
   - `zones[i].floor(x, z, feet)` trả cao độ mặt đường / mặt ray / sàn ga (`null` nếu ngoài vùng), kèm `surf`.
   - `segs` cho lan can và tường. Lan can cao ≥ 1,1 m. Mép kè và mép cầu phải có `segs`.
   - `car.js` bám theo `walker.groundAt`, nên đường nào có `floor` là xe chạy được.
   - Trên cầu chung, (b) đăng ký `floor` cho làn ô tô, (a) đăng ký `floor` cho làn ray. Dải phân cách là `segs` của (b), để xe không lên ray.
6. **API hình học chung** (đã có trong `routes-plan.js`, thuần JS):

```js
import { RAIL, RAIL_SPUR, ROADS, METRO, POWER, STD, NODES, BRIDGES, PLAN_REGIONS, cumLen, pointAt, nearest } from './routes-plan.js';
const S = cumLen(RAIL);                       // chiều dài tích luỹ
const p = pointAt(RAIL, 500, S);              // { x, y, z, tx, tz } tại s = 500 m
const n = nearest(ROADS.ringMtn.pts, x, z);   // { s, d (lệch ngang, có dấu), y (cao độ thiết kế) }
walker.addStatic({ zones: [{ floor: (x, z, f) => { const q = nearest(P, x, z, S); return Math.abs(q.d) < STD.road.formationW / 2 && f > q.y - 2 ? q.y : null; }, surf: 'stone' }] });
```

### Việc cụ thể

| Worker | Việc |
|---|---|
| **(a) Ray + ga** | Nền ray, tà vẹt, ray toàn tuyến 2 982 m và nhánh hàng 987 m. Ghi rẽ trên Cầu Tây ở s = 330 m. Cầu cạn ray riêng Bản Mây → M (dầm đơn rộng 6 m, trụ nhịp 40 m). 3 ga: Hòn Tây (trên cầu cạn), Bản Mây (ga đi qua, 2 đường), Hoàng Hôn (trên kè bờ bắc, đầu cuối). Bãi ray hàng trong nhà máy. Dải hoa. Đoàn tàu khách 3 toa chạy Hòn Tây ↔ Hoàng Hôn, dừng Bản Mây; tàu hàng 1 đầu máy + 2 toa chạy Hòn Tây ↔ nhà máy. |
| **(b) Đường + cầu** | Giai đoạn 0 (móc chung). Kết cấu Cầu Tây (dây văng), Cầu Mây (nhánh ô tô + đoạn chung + vòm 300 m), Cầu Hòn Ngọc (5 nhịp). Đường vòng + kè + nút J_NE, nhánh Tây Bắc, đường Hòn Tây, đường bắc + đường bờ tây đảo chính (cầu bản qua gốc cầu tàu), bãi đỗ Hòn Ngọc và Vọng Hải. Làn ô tô, lan can, dải phân cách, đèn đường trên cầu chung. |
| **(c) Metro** | 4 ga ngầm, hầm, cửa lên (Hoàng Hôn ở toạ độ mới), tàu metro, portal. |
| **(d) Nhà máy + đường dây** | Nhà máy (nền, lò, tua-bin, trạm cắt ở góc đông nam, hàng rào, cửa nước), 9 cột + dây võng, 6 TBA (TBA Hòn Ngọc trên bệ +1,2), nắp hào cáp. |

### Thứ tự

| Giai đoạn | Ai | Việc | Phụ thuộc |
|---|---|---|---|
| 0 (nửa ngày) | (b) | `groundmods.js`, móc trong `terrain.js` / `mtnpatch.js` / `isletH`, `EXTRA_MARKS` / `EXTRA_LINES`; push ngay | không |
| 1 (song song) | (a), (b), (c), (d) | việc ở bảng trên | giai đoạn 0. (a) đặt ray tạm theo polyline trên đoạn cầu chung cho tới khi (b) push dầm. (a) chờ (d) push nền nhà máy trước khi đặt bãi ray hàng |
| 2 | mỗi worker | Rebase lên `feat/scene-v2`, `npx vite build`, đo F3, chụp ảnh | – |

---

## 8. Hiệu năng và đăng ký region

Tất cả số dưới đây là ước tính. Nguyên tắc chung: **không giảm tải ở mức Vừa / Cao**. LOD chỉ dựa trên sai số hình học (`registerGeoLod`) và trạng thái vùng (`detail` / `proxy`).

| Module | Khi đứng gần (`near`) | Khi ở xa (`far`) | Mô phỏng |
|---|---|---|---|
| Ray + ga | ~10 draw: tà vẹt (1 Instanced, ~5 000 cái gồm nhánh hàng), 2 ray, rào, 3 ga, cầu cạn ray riêng. ~120k tam giác. Hoa ~3 000 cụm instanced trong `detail` | proxy 1–2 draw / region | 2 đoàn tàu: region động `train` (r = 60), vị trí tính theo đồng hồ chung |
| Đoàn tàu | khách 3 toa ~45k tam giác, hàng ~25k; ~12 draw mỗi đoàn | proxy 1 hộp | `update` chỉ khi `near`; xa thì `farEvery = 4` |
| Đường + cầu | mặt đường ribbon chia khúc 200 m (~6 draw gộp). Cầu Tây ~60k / 8 draw, Cầu Mây ~60k / 7 draw, Cầu Hòn Ngọc ~8k / 3 draw. Lan can, đèn instanced | proxy dải băng 1 draw / region | không |
| Metro | 0 draw khi ở trên mặt đất. Trong hầm: 1 ga ~15k + ống hầm | – | tàu metro `update` khi `near` |
| Điện | 2 InstancedMesh cột, dây 1 mesh gộp (~20k), nhà máy ~60k / 10 draw, 6 TBA ~5k | nhà máy proxy 1 draw | không |
| **Tổng thêm** | xấu nhất ở bắc Núi Mây nhìn ra eo Mây (thấy Cầu Tây, ray Bản Mây, Cầu Mây): **+50 draw, +300k tam giác** | **+14 draw** | 3 đoàn tàu |

- **Đèn.** Không thêm `THREE.Light` mới: đèn đường, đèn ga, đèn báo hàng không dùng vật liệu tự phát sáng. Đèn chiếu thật chỉ mượn từ `lightpool.js`.
- **Bóng đổ.** Để `regions.js` lo. Dây điện và tà vẹt `castShadow = false`.

**Đăng ký region.** Dùng đúng tên và khung trong `PLAN_REGIONS`:

```js
import { registerRegion, registerPortal } from './regions.js';
import { PLAN_REGIONS } from './routes-plan.js';
const R = PLAN_REGIONS.bridgeM;
registerRegion({ name: 'bridgeM', center: R.center, radius: R.radius, top: R.top, bottom: R.bottom,
  objects: [bridgeGroup], detail: [lampsAndRails], proxy: [bridgeProxy], near: 500 });
registerRegion({ name: 'train', center: () => ({ x: train.position.x, z: train.position.z }), radius: 60, top: 40, bottom: 20,
  objects: [train], update: (dt) => stepTrain(dt), farEvery: 4 });
for (const s of STATIONS.metro) for (const e of s.exits) registerPortal({ x: e.x, y: e.ground + 1.5, z: e.z, r: 3 });
```

| Region | Worker | Tâm | Bán kính | Đỉnh / đáy |
|---|---|---|---|---|
| `railWest` | (a) | (−2110, 340) | 560 | 130 / −10 |
| `railMtnN` | (a) | (−1640, 540) | 230 | 60 / 0 |
| `railNE` (cầu cạn ray riêng Bản Mây → M) | (a) | (−1000, 400) | 460 | 60 / −10 |
| `railMain` (Ga Hoàng Hôn) | (a) | (100, −135) | 110 | 20 / 0 |
| `railSpur` | (a) | (−2640, 120) | 380 | 40 / 0 |
| `train` | (a) | động | 60 | 40 / 20 |
| `roadMtn` | (b) | (−1500, 900) | 490 | 40 / 0 |
| `roadWest` | (b) | (−2640, 30) | 330 | 40 / 0 |
| `bridgeM` | (b) | (−555, 252) | 715 | 85 / −10 |
| `bridgeHN` | (b) | (−55, 60) | 120 | 15 / −8 |
| `roadMain` (đường bắc + bờ tây) | (b) | (100, −70) | 140 | 12 / 0 |
| `metro` | (c) | (−1180, 230) | 1450 | 12 / −36, `occlude: false` |
| `plant` | (d) | (−2950, −165) | 190 | 75 / −10 |
| `hvWest` | (d) | (−2380, 280) | 760 | 150 / 0 |

---

## 9. Việc còn mở

1. Nhánh ray hàng dốc 3,0 %, cao hơn mức thường cho tàu hàng (2,5–2,8 %). Chấp nhận vì nhánh ngắn và tàu chạy chậm. Nếu muốn giảm, phải kéo dài nhánh thêm ~70 m dọc bờ nam.
