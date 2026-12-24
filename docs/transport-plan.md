# Quy hoạch tuyến giao thông và điện (bản duyệt, chưa dựng 3D)

Phạm vi: 4 hạng mục chủ repo cần duyệt trước khi dựng.

1. Tàu hỏa Núi Mây – Hòn Tây, hai bên ray có hoa.
2. Đường ô tô vòng quanh Núi Mây, cùng cầu ô tô nối Hòn Tây – Núi Mây – Đảo Hoàng Hôn – Đảo Vọng Hải. Xe VinFast chạy được trên toàn tuyến.
3. Tàu điện ngầm nối Hòn Tây – Núi Mây – Đảo Hoàng Hôn.
4. Nhà máy điện hạt nhân trên Hòn Tây, tuyến cột cao thế và trạm biến áp ở từng đảo.

Kèm theo tài liệu này:

- **`src/scene/routes-plan.js`** — dữ liệu tuyến (polyline `[x, z, y]`, ga, nút, cầu, cột điện, trạm, khung region) và API hình học chung. Đây là file lá, không import gì, nên 4 worker cùng đọc được.
- **`docs/screens/transport-plan.png`** — bản đồ quy hoạch 1600 px nhìn từ trên xuống, có ô phóng to Đảo Hoàng Hôn. Ảnh này không commit.

Mọi số liệu dưới đây đo trên địa hình thật: lấy mẫu `worldH()` của `mapdata.js` trên lưới 2 m, cùng dữ liệu công trình đọc thẳng từ module (`LANDMARKS`, `TRAILS`, `HOUSES`, `ZIP`, `CC`, `BIG`, `tourRoute`). Hệ toạ độ cảnh: **x hướng đông là dương, z hướng NAM là dương**, y là cao độ tính bằng m (mực biển 0). Trên bản đồ, hướng Bắc ở phía trên (z âm).

---

## 0. Dữ liệu nền

| Đảo (id) | Tâm (x, z) | Bán kính bờ | Đỉnh | Ghi chú |
|---|---|---|---|---|
| Đảo Hoàng Hôn (`main`) | (150, 0) | 130–185 m (cảng tới 257) | 55 m | hải đăng, chòi, 4 hầm, cảng, bãi tắm, 4 cây cổ thụ |
| Hòn Ngọc (`sw`) | (−120, 170) | ~55 m | 15 m | cà phê, bungalow, cầu gỗ sang Hoàng Hôn |
| Đảo Vọng Hải (`ne`) | (430, −720) | 235–285 m | ~150 m | bị bổ đôi bởi hẻm; cầu đá vòm 397 m, cầu treo, 2 hầm, bãi trực thăng |
| Núi Mây (`mtn`) | (−1500, 900) | 425–475 m | 228 m | hồ, thác, chùa, Bản Mây + ruộng bậc thang, cắm trại, tháp canh, zipline, ga cáp treo, bến thuyền |
| Hòn Tây (`west`) | (−2600, −80) | 300–355 m | ~110 m | chưa có công trình |

**Biển.** Đáy biển giữa các đảo chỉ sâu −5 đến −10 m, không có luồng sâu.

| Eo | Rộng (bờ tới bờ) | Hiện trạng |
|---|---|---|
| Eo Tây (Hòn Tây – Núi Mây) | ~700 m | chưa có gì |
| Eo Mây (Núi Mây – Hoàng Hôn) | ~1,25 km | có cáp treo |
| Eo Vọng Hải | ~400 m | đã có cầu đá vòm |

**Sườn núi.** Sườn Núi Mây sát bờ rất dốc: từ 0 lên 20 m chỉ trong 35–45 m ngang, tức dốc 45–60 %. Vì vậy mọi tuyến trên Núi Mây đều **đi theo đường đồng mức**, không leo dốc.

**Tĩnh không thông thuyền.**

- Tuyến thuyền du lịch hiện có (`boats.js tourRoute`) chạy vòng từ bến Núi Mây qua phía nam Hoàng Hôn.
- Thuyền buồm junk có tĩnh không 17,3 m (`boatmodels.js air`).
- Do đó chọn **tĩnh không thông thuyền 25 m** cho cả hai cầu vượt biển mới, kể cả eo không có tuyến thuyền, để sau này mở tuyến tới Hòn Tây vẫn đi được.

---

## 1. Tổng quan phương án đề xuất

| Hạng mục | Đề xuất |
|---|---|
| Tàu hỏa | Ray đơn khổ 1435, chạy **trên cao ở cao độ không đổi +30,5 m** (dốc 0 %). Đi từ Ga Hòn Tây (ga trên cầu cạn ở đầu cầu Tây), qua **Cầu Tây** (dây văng, chung với ô tô), rồi men đường đồng mức +30 sườn bắc Núi Mây tới **Ga Bản Mây**. Hoa trồng hai bên ray ở mọi đoạn trên cạn. |
| Ô tô | **Đường vòng Núi Mây** 2,75 km men đồng mức +12. Trước Bản Mây có đoạn kè/cầu cạn ven biển 300 m. Nối với đảo khác: **Cầu Tây** (chung với ray) sang Hòn Tây; **Cầu Mây** (dầm hộp + vòm thép, chỉ ô tô) sang Đảo Hoàng Hôn; **đường bắc Hoàng Hôn** 182 m dẫn tới **cầu đá vòm hiện có** (ô tô đã chạy được trên cầu này) sang Vọng Hải, có bãi đỗ ở bãi đáp. |
| Metro | Tuyến M1 dài 2,9 km, ray ở cao độ **−28 m**, phủ ≥ 16 m dưới đáy biển, 4 ga ngầm: Hòn Tây, Bản Mây (đổi sang tàu hỏa), Bến Mây (đổi sang cáp treo và thuyền), Hoàng Hôn. |
| Điện | Nhà máy 2 lò (~2×300 MW) đặt ở bờ tây Hòn Tây, làm mát bằng nước biển. **Đường dây 220 kV trên không** đi qua Hòn Tây, vượt eo Tây (893 m, 2 cột cao 110 m), tới **TBA Núi Mây 220/110/22**. Từ đó về các đảo nhỏ đi **cáp ngầm 110 kV / 22 kV**, luồn trong dầm cầu Mây, dưới mặt cầu đá vòm và dưới cầu gỗ. Mỗi đảo một trạm biến áp. |

---

## 2. Bảng tuyến

Cao độ là cao độ thiết kế của mặt ray hoặc mặt đường. Cột “Đào / đắp” ghi chênh lệch lớn nhất giữa mặt đất và cao độ thiết kế.

| Tuyến | Dài | Dốc max | Cao độ | Cầu | Hầm | Đào / đắp | Ghi chú |
|---|---|---|---|---|---|---|---|
| **Tàu hỏa** Hòn Tây – Bản Mây | 1 238 m | **0 %** | +30,5 | Cầu Tây 819 m (gồm ga trên cầu cạn 84 m) + cầu cạn đầu Núi Mây 48 m | 0 | đào ≤ 10,6 m (đầu cụt Hòn Tây 16 m); 3 đoạn đào ≤ 7 m trên sườn Núi Mây | 2 ga đầu cuối, sân ga 84 m và 96 m; bán kính cong ≥ 250 m |
| **Cầu Tây** (ray + ô tô) | 819 m | 0 % | +30,5 | 1 (dây văng 180 + 320 + 180, cầu dẫn) | – | – | tĩnh không 25 m × 150 m; 2 tháp chữ H cao 95 m |
| **Đường vòng Núi Mây** | 2 750 m (khép kín) | 6,4 % (chỉ ở hai đoạn chuyển xuống kè), còn lại ~0 % | +4,5 … +12 | kè/cầu cạn ven biển 300 m; nền đắp nút Đông Bắc 36 m; cầu bản 15 m qua suối Thác Mây | 0 | đào ≤ 5,2 m, đắp ≤ 7,3 m | men đồng mức +12, mép đường cách mép nước ~25–40 m |
| **Nhánh nút Tây Bắc** (cầu Tây ↔ đường vòng) | 392 m | 5,5 % | +12 … +30,3 | cầu cạn riêng 353 m (233 m chạy song song cầu Tây + 120 m trên bãi) | 0 | – | tách khỏi mặt cầu chung tại s = 640 m |
| **Đường Hòn Tây** (cầu Tây → nhà máy) | 972 m | 5,9 % | +8 … +30,3 | cầu dẫn riêng 259 m | 0 (chui dưới cầu cạn ga) | đào ≤ 8,5 m ở cổng nhà máy | tách khỏi mặt cầu chung tại s = 300 m; men đồng mức +14 sườn nam |
| **Cầu Mây** (Núi Mây ↔ Hoàng Hôn) | 1 371 m | 4,8 % | +4,2 … +29,5 | 1 (dầm hộp nhịp 50 m + nhịp chính vòm thép 300 m) | – | – | tĩnh không 25 m × 160 m; cách cáp treo 185–205 m |
| **Đường bắc Hoàng Hôn** | 182 m | 8,2 % (đoạn nối vào cầu đá vòm; bản thân cầu đá vòm dốc 7,5 %) | +2,2 … +4,8 | cầu bản 12 m qua suối | 0 | đắp ≤ 4 m | mố cầu Mây → đầu cầu đá vòm |
| **Bãi đỗ Vọng Hải** | 31 m + bãi | 6,2 % | +2,6 … +4,2 | – | – | – | quay đầu xe ở bãi đáp; hầm và cầu treo chỉ cho người đi bộ |
| **Metro M1** | 2 875 m | 0 % (khi dựng thêm 0,3 % để thoát nước) | −28 | – | 100 % | phủ ≥ 16,4 m dưới đáy biển; sâu nhất 81 m dưới sườn Núi Mây | 4 ga ngầm, sân ga 60 m, ống Ø 6,5 m |
| **Đường dây 220 kV** | 1 853 m | – | – | vượt eo 893 m | – | – | 9 cột: 2 cột cổng, 5 cột đỡ, 2 cột vượt biển |
| Cáp 110 kV Núi Mây → Hoàng Hôn | 1 947 m | – | ngầm | đi trong dầm cầu Mây | – | – | hào dưới kè + đường vòng |
| Cáp 110 kV Hoàng Hôn → Vọng Hải | 564 m | – | ngầm | ống dưới mặt cầu đá vòm | – | – | |
| Cáp 22 kV Hoàng Hôn → Hòn Ngọc | 327 m | – | ngầm | treo dưới cầu gỗ | – | – | |
| Cáp 22 kV nhà máy → ga Hòn Tây | 878 m | – | ngầm | – | – | – | hào dọc đường Hòn Tây |

### Ga, nút, cửa lên

| Ga / nút | Toạ độ (x, z) | Cao độ | Loại |
|---|---|---|---|
| Ga Hòn Tây | (−2427, 93) → (−2362, 146) | ray +30,5 | ga trên cầu cạn ở đầu cầu Tây; có thang máy xuống ga ngầm |
| Ga Bản Mây | (−1541, 505) → (−1445, 510) | ray +30,5 | ga nền cắt vào sườn, cách Bản Mây 120 m về phía tây |
| Ga ngầm Hòn Tây | (−2380, 80) | ray −28 (sâu 46 m) | cửa lên (−2375, 65); cửa (−2398, 84) có thang máy lên sân ga tàu hỏa |
| Ga ngầm Bản Mây | (−1490, 470) | ray −28 (sâu 43 m) | cửa lên (−1470, 478) sát lề đường vòng |
| Ga ngầm Bến Mây | (−1102, 798) | ray −28 (sâu 39 m) | cửa lên (−1092, 835) và (−1100, 790), cạnh ga cáp treo và bến thuyền |
| Ga ngầm Hoàng Hôn | (38, 14) | ray −28 (sâu 31–37 m) | cửa lên (26, 4) và (46, 32), ở bãi phía tây gần cầu tàu và nhà kho |
| Nút Đông Bắc Núi Mây (`J_NE`) | (−1140, 609) | +5 | vòng xuyến R 18 m trên nền đắp, là đầu cầu Mây |
| Nút Tây Bắc Núi Mây (`J_NW`) | (−1560, 474) | +12 | ngã ba nhánh cầu Tây |
| Nút Hòn Tây (`J_HT`) | (−2402, 112) | +15,2 | đường chui dưới cầu cạn ga |
| Đầu cầu Mây, Hoàng Hôn | (30, −105) | +4 | ngã ba + bãi đỗ nhỏ |
| Đầu cầu đá vòm | (205,8, −137) | +2,0 | nối vào cầu hiện có (`BIG.deckY(0)` = 2,04) |

### Điện: cột và trạm

| Cột | Toạ độ | Đất | Cao | Loại |
|---|---|---|---|---|
| 1 | (−2885, −205) | 8,8 | 22 | cổng ra trạm cắt nhà máy |
| 2–4 | (−2858, −44), (−2788, 89), (−2667, 153) | ~30 | 45 | đỡ, men đồng mức +30 sườn nam Hòn Tây |
| 5 | (−2563, 181) | 22 | 110 | vượt biển (bờ Hòn Tây) |
| 6 | (−1905, 784) | 28 | 110 | vượt biển (bờ tây Núi Mây) |
| 7–8 | (−1769, 674), (−1664, 592) | ~60 | 45 | đỡ, đồng mức +60 sườn tây bắc Núi Mây |
| 9 | (−1582, 545) | 48 | 22 | cổng vào TBA Núi Mây |

**Khoảng cột lần lượt:** 164 – 150 – 137 – 107 – **893** – 175 – 134 – 94 m.

**Độ võng nhịp vượt eo.** Dây treo ở độ cao ~100 m so với chân cột, võng ~40 m, nên điểm thấp nhất vẫn ≥ +80 m trên mặt biển. Nhịp này cách cầu Tây ≥ 157 m về phía tây nam.

| Trạm | Toạ độ | Cấp điện áp | Kiểu |
|---|---|---|---|
| Trạm cắt nhà máy | (−2885, −207) | 22/220 kV | ngoài trời, trên nền nhà máy |
| TBA Ga Hòn Tây | (−2440, 122) | 22/0,4 kV | kiốt |
| TBA Núi Mây | (−1582, 545) | 220/110/22 kV | ngoài trời, nền cắt ở cao độ +48, nằm trên ray, cách Bản Mây 280 m |
| TBA Hoàng Hôn | (80, −112) | 110/22 kV | GIS trong nhà đá, cách hải đăng 58 m, cách cối xay nước 90 m |
| TBA Vọng Hải | (384, −516) | 110/22 kV | GIS trong nhà, ở bãi đáp |
| TBA Hòn Ngọc | (−98, 150) | 22/0,4 kV | kiốt |

**Nhà máy.**

- Nền +7, khung (−3030…−2860, −265…−60), một phần đào vào sườn, một phần lấn biển nông −5 m.
- 2 vỏ lò hình vòm, Ø 42 m, cao 62 m.
- Nhà tua-bin, trạm cắt 220 kV.
- Cửa lấy nước ở phía tây bắc, cửa xả ở phía tây nam (ống ra biển 90 m).
- Hàng rào cách nhà máy 15 m.
- **Không có tháp giải nhiệt** (nhà máy ven biển làm mát bằng nước biển).

---

## 3. Giao cắt và cách xử lý

Các giao cắt dưới đây do công cụ tìm ra (cắt hình học giữa polyline mới với mọi đường mòn, suối, cáp và tuyến thuyền đọc từ code), không phải đánh giá bằng mắt.

| # | Giao cắt | Toạ độ | Cao độ tuyến / mặt đất | Xử lý |
|---|---|---|---|---|
| 1 | Ray + cầu Tây × đường mòn ven biển Núi Mây | (−1829, 579) | +30,5 / +5,6 | cầu cạn vượt qua, tĩnh không 25 m; trụ đặt lệch khỏi đường mòn ≥ 3 m |
| 2 | Ray + cầu Tây × đường vòng Núi Mây | (−1818, 586) | +30,5 / đường +12 | **đường vòng chui dưới cầu cạn**, tĩnh không ≈ 16 m dưới đáy dầm |
| 3 | Ray (ga Hòn Tây) × đường Hòn Tây | (−2399, 116) | +30,5 / đường +15,2 | **đường chui dưới cầu cạn ga**, tĩnh không ≈ 13 m dưới đáy dầm (yêu cầu tối thiểu 5,5 m) |
| 4 | Nhánh Tây Bắc × đường mòn ven biển (đi song song 150 m) | (−1668…−1616, 461–465) | +16…+14 / +6 | đường mòn giữ nguyên, đi **dưới cầu cạn nhánh** (tĩnh không 7–10 m), trụ đặt phía biển |
| 5 | Đường vòng × đường mòn ven biển, hai đầu kè Bản Mây | (−1167, 649), (−1400, 475) | +6,5 / +6; +8,4 / +6,7 | **giao bằng**: vạch sang đường + gờ giảm tốc, nâng đường mòn thành bậc thoải ≤ 0,2 m |
| 6 | Đường vòng × đường mòn lên ga cáp treo | (−1102, 813) | +12 / +12,6 | giao bằng, vạch sang đường + biển báo |
| 7 | Đường vòng × tuyến cáp treo | (−1100, 827) | đường +12, cáp ≥ +31 | đường **chui dưới cáp**, tĩnh không ≥ 19 m |
| 8 | Đường vòng × suối dưới Thác Mây | (−1602, 1300) | +12 / lòng suối +12,5 | **cầu bản 15 m**, mặt +13,5, giữ lòng suối và đá |
| 9 | Đường vòng × zipline | – | – | **không cắt**: kè đi phía biển trạm đích, cách 38 m |
| 10 | Đường bắc Hoàng Hôn × suối đảo chính (`STREAM`) | (165, −135) | +4,8 / +3,4 | **cầu bản 12 m** qua cửa suối; cối xay nước cách 21 m, giữ guồng nước |
| 11 | Đường bắc Hoàng Hôn → cầu đá vòm | (205,8, −137) | +2,1 / +2,0 | nối thẳng vào mặt cầu đá vòm, không giao |
| 12 | 220 kV × đường Hòn Tây | (−2550, 193) | dây ≥ +90 | dây vượt qua, sát cột vượt biển |
| 13 | 220 kV × đường vòng + đường mòn ven biển Núi Mây | (−1926…−1936, 755–765) | dây ≥ +90 | dây vượt qua, sát cột vượt biển |
| 14 | Metro × cầu Tây / cầu Mây | – | −28 | không cắt; cách móng trụ gần nhất ≥ 39 m |
| 15 | Metro × cầu gỗ Hòn Ngọc | (~−45, 105) | −28 | đi dưới biển, cách cầu 27 m; móng gỗ nông nên không chạm |
| 16 | Metro × hầm hiện có trên đảo chính | – | −28 | mọi hầm hiện có (hầm chính, nhánh hải đăng, lối ra suối, hầm ga cáp treo) nằm cao hơn ≥ 30 m |
| 17 | Cầu mới × tuyến thuyền du lịch | – | – | không cắt: cầu Mây cách tuyến 214 m, cầu Tây cách 800 m; vẫn chừa nhịp thông thuyền 25 m |

**Giữa tàu hỏa và ô tô không có giao bằng nào.** Hai chỗ chúng gặp nhau (#2 và #3) đều khác mức, nhờ ray chạy cao.

---

## 4. Dùng chung cầu

| Cầu | Ai dùng | Bố trí mặt cầu |
|---|---|---|
| **Cầu Tây** | **tàu hỏa + ô tô dùng chung** (phương án đề xuất, xem mục 6A) | Rộng 17 m. Phía tây nam: ray đơn (khổ nền 5 m, lan can + rào). Phía đông bắc: đường 2 làn 6,5 m + lề bộ hành 1,5 m. Giữa hai phần có dải phân cách bê tông 0,8 m. Đường ô tô tách khỏi mặt cầu chung tại s = 300 m (đầu Hòn Tây) và s = 640 m (đầu Núi Mây), sau đó chạy trên cầu dẫn riêng. Đoạn chung dài 340 m, nằm trọn trong nhịp dây văng. |
| **Cầu Mây** | **chỉ ô tô** (tàu hỏa không sang Hoàng Hôn) | Rộng 11 m: 2 làn + 2 lề. Cáp 110 kV luồn trong dầm hộp. |
| **Cầu đá vòm** (hiện có) | **ô tô + người đi bộ dùng chung** | Giữ nguyên cầu. Mặt cầu 6,2 m giữa hai lan can, 2 làn chạy 20 km/h. Xe VinFast đã đỗ và chạy được trên cầu (`car.js` dùng `BIG`). Cáp 110 kV đi trong ống dưới mặt cầu. |
| Cầu gỗ Hòn Ngọc | chỉ người đi bộ | Chỉ treo thêm cáp 22 kV dưới sàn, không cho xe. |

---

## 5. Công trình hiện có bị ảnh hưởng và cách tránh

Khoảng cách bên dưới đo từ tim tuyến tới công trình.

### Núi Mây

| Công trình | Tuyến gần nhất | Khoảng cách | Cách tránh |
|---|---|---|---|
| Đường mòn ven biển | đường vòng, nhánh Tây Bắc | 4 điểm giao (#4, #5); chạy sát < 8 m dài 60 m | Đoạn sát nhau làm lề bộ hành của đường vòng (cùng cao độ). Đoạn dưới cầu cạn giữ nguyên. |
| Ga cáp treo Núi Mây | đường vòng | 27 m, thấp hơn ga 19 m | Đi phía biển, dưới tầm cáp. Lối lên ga (đường mòn `station`) giao bằng. |
| Bến thuyền du lịch | đường vòng | 28 m | Nối vào lối đi bộ hiện có. Biển chỉ đường “ngã ba ven biển” chỉ cách 16 m, dời 5 m nếu vướng lề. |
| Trạm đích zipline | kè đường vòng | 38 m | Kè đi phía biển, không chui dưới dây. |
| Bản Mây (7 nhà sàn) | đường vòng (kè) | nhà gần nhất 52 m | Kè ngoài mép nước 30 m, không đụng nhà, ruộng hay suối ruộng. |
| Bản Mây | ray | 103 m | Ga Bản Mây đặt ở phía tây khung ruộng (x < −1440). |
| Ruộng bậc thang + suối ruộng | metro | 29 m ngang, ở sâu 60–80 m dưới mặt đất | Không ảnh hưởng mặt đất. |
| Chùa Vân Sơn, cổng tam quan | đường dây 220 kV | 167 m / 135 m | Dây đi ở đồng mức +60, chùa ở +152, nên không lọt vào tầm nhìn từ sân chùa ra biển phía tây bắc. |
| Hồ, thác, cắm trại, bến thuyền hồ | đường vòng | 150–250 m | Không ảnh hưởng. Suối dưới thác đi qua cầu bản (#8). |
| Tháp canh, chòi đỉnh, đường mòn lên đỉnh, đường mòn tháp | mọi tuyến | ≥ 190 m | Không ảnh hưởng. |
| Cáp treo | cầu Mây | 185–205 m, song song | Không ảnh hưởng. |

### Vọng Hải

| Công trình | Ảnh hưởng | Cách xử lý |
|---|---|---|
| Cầu đá vòm | dùng chung cho ô tô + cáp 110 kV | Không sửa kết cấu, chỉ thêm vạch làn, biển 20 km/h và ống cáp. |
| Bãi đáp | thêm bãi đỗ 30 m + TBA GIS nhỏ | Đặt trên thềm cỏ, dịch ≥ 5 m khỏi các đường mòn `wA` / `wS`. |
| Cầu treo, 2 hầm, bãi trực thăng | không ảnh hưởng | Ô tô dừng ở bãi đáp (`car.js` vốn đã không cho xe vào hầm). |

### Đảo Hoàng Hôn

| Công trình | Khoảng cách | Cách xử lý |
|---|---|---|
| Cối xay nước | đường bắc cách 21 m | Đường đi phía biển, cầu bản qua suối, giữ guồng nước. |
| Hải đăng | đường và cầu Mây cách 56 m | Không chắn lối cửa. |
| Cây lim cổ thụ | 52 m | Không ảnh hưởng. |
| Cầu tàu | cầu Mây cách 55 m về phía bắc | Thuyền nhỏ vẫn cập được. |
| Bến cảng, bãi tắm, 3 cây cổ thụ còn lại, chòi đỉnh | > 100 m | Không ảnh hưởng. |
| Hầm hiện có | – | Xem #16 (metro nằm thấp hơn ≥ 30 m). |
| Cửa ga ngầm Hoàng Hôn | (26, 4) và (46, 32) | Ở bãi tây, cách nhà kho và ga cáp treo ≥ 40 m. Cửa là kiốt kính nhỏ, không chặn đường mòn. |

### Hòn Tây

Đảo trống, không có công trình nào. Các tuyến mới cần chừa vùng hàng rào nhà máy và hành lang 30 m quanh đường dây.

---

## 6. Hai phương án cho các lựa chọn lớn

### 6A. Cầu Tây: dùng chung hay tách riêng

| | **A. Một cầu dây văng chung ray + ô tô (đề xuất)** | B. Hai cầu riêng |
|---|---|---|
| Kết cấu | 1 cầu dài 819 m, 2 tháp chữ H cao 95 m, mặt cầu 17 m | Cầu ray kiểu vòm thép một nhịp 300 m, rộng 6 m. Cầu ô tô kiểu dầm hộp, rộng 11 m, đặt thấp hơn ở +28 và cách cầu ray 80 m. |
| Dựng 3D | ~60k tam giác, ~8 draw call, 1 region | ~90k tam giác, ~13 draw call, 2 region |
| Cảnh | một điểm nhấn gọn | hai cầu song song che nhau khi nhìn từ Hòn Tây |
| Chia việc | Worker Ray dựng kết cấu, worker Ô tô chỉ dựng mặt đường + lan can theo `BRIDGES[0].lanes` | Mỗi worker một cầu, ít phụ thuộc hơn |
| Rủi ro | phải thống nhất cao độ mặt cầu (+30,5) và chỗ tách (s = 300 m, s = 640 m) — đã cố định trong `routes-plan.js` | tốn thêm một cầu; phải chừa khoảng cách cho đường dây 220 kV đi giữa |

### 6B. Tàu hỏa trên cao hay dưới thấp

| | **A. Trên cao, cao độ không đổi +30,5 (đề xuất)** | B. Dưới thấp ven biển, +5 |
|---|---|---|
| Vượt eo | cầu cao, tĩnh không 25 m | cầu thấp: hoặc chặn thuyền, hoặc phải làm nhịp quay/nâng |
| Núi Mây | men đồng mức +30, đào ≤ 7 m | đi đúng dải bãi, nơi đã có đường mòn ven biển và đường vòng (trùng 3 tuyến), phải làm kè dài |
| Giao với ô tô | 2 chỗ, đều khác mức | ≥ 3 chỗ giao bằng (đầu cầu Tây, nút Tây Bắc, Bản Mây) |
| Cảnh | tàu chạy giữa sườn núi, hai bên có hoa, nhìn ra biển | sát mép nước, dễ bị sóng che |

### 6C. Đưa điện về Đảo Hoàng Hôn và Vọng Hải

| | **A. Cáp ngầm 110 kV luồn trong dầm cầu Mây và dưới cầu đá vòm (đề xuất)** | B. Đường dây trên không vượt eo Mây |
|---|---|---|
| Cảnh | không có cột trên đảo chính nhỏ (bán kính 180 m) | cần 2 cột cao 150 m (bờ đông bắc Núi Mây và mũi tây bắc đảo chính), nhịp 1,3 km |
| Xung đột | không có | cách cáp treo chỉ ~170 m, chắn tầm nhìn từ hải đăng và chòi đỉnh ra phía tây |
| Dựng | chỉ là dữ liệu, không cần mesh | 2 cột lớn + 6 sợi dây dài |

### 6D. Đoạn đường vòng đi qua Bản Mây

| | **A. Kè / cầu cạn ven biển 300 m ở +4,5 (đề xuất)** | B. Hầm 320 m sau ruộng bậc thang | C. Đi xuyên bản |
|---|---|---|---|
| | Đi phía biển của nhà sàn và trạm đích zipline, không đụng ruộng | Hai cửa hầm phải khoét vào ruộng; tốn công, cần thêm portal | Đi giữa các nhà sàn — **loại** |

### 6E. Nối sang Vọng Hải

| | **A. Dùng lại cầu đá vòm (đề xuất)** | B. Cầu dầm mới song song, cách 120 m về phía tây |
|---|---|---|
| | Xe đã chạy được; không phải dựng gì | Thêm ~400 m cầu, che mất cầu đá vòm |

---

## 7. Thứ tự làm và chia việc cho 4 worker song song

### Nguyên tắc chống đè nhau

1. **`src/scene/routes-plan.js` là nguồn toạ độ duy nhất, các worker chỉ đọc.** Muốn sửa tuyến thì gửi một commit riêng nhỏ (chỉ file này + `docs/transport-plan.md`) và báo coordinator. Khi dựng chi tiết, được dời tuyến ≤ 3 m ngang và ≤ 0,5 m cao, nhưng **không được dời điểm neo** (ga, mố cầu, nút, chỗ tách).
2. **Mỗi worker có tiền tố file riêng** và không sửa file của người khác:

| Worker | File của mình | Dữ liệu dùng | Region |
|---|---|---|---|
| **W1 Ray** | `rail.js`, `railsite.js`, `train.js`, `bridgew.js` | `RAIL`, `STATIONS.rail`, `BRIDGES[0]` (toàn bộ kết cấu cầu Tây), `STD.rail.flowerBand` | `railWest`, `railMtnN`, `train` |
| **W2 Ô tô** | `roads.js`, `roadsite.js`, `bridgem.js` | `ROADS.*`, `NODES`, `BRIDGES[1]`, phần làn ô tô trên cầu Tây (mặt đường + lan can, gắn lên dầm của W1 bằng toạ độ) | `roadMtn`, `bridgeM`, `roadWest`, `roadMain` |
| **W3 Metro** | `metro.js`, `metrosite.js` | `METRO`, `STATIONS.metro` | `metro` + `registerPortal` cho mỗi cửa lên |
| **W4 Điện** | `power.js`, `powersite.js`, `nuclear.js` | `POWER.*` | `plant`, `hvWest` |

3. **Ba điểm móc dùng chung do W1 tạo trước (giai đoạn 0, một commit nhỏ).** Sau đó các worker khác chỉ đẩy dữ liệu vào từ module của mình, không sửa file chung:
   - `src/scene/groundmods.js`: `export const GROUND_MODS = []`. Mỗi phần tử có dạng `{ id, x0, z0, x1, z1, fn(x, z, h) => h' }`. `terrain.js` / `mtnpatch.js` (hàm `hAt`) và `isletH` cho Hòn Tây gọi các mod có khung bao trùng điểm cần tính. Nền đào ray, kè, nền nhà máy, nền TBA và miệng cửa metro đều dùng cơ chế này. Mỗi worker chỉ đẩy mod có `id` của mình.
   - Trong `mapdata.js`: `export const EXTRA_MARKS = []` và `export const EXTRA_LINES = []`. Bản đồ lớn, bản đồ nhỏ và `worldmap.js` vẽ thêm các phần tử trong hai mảng này. Mỗi module tự đẩy ga, cầu, cột điện, đường của mình vào.
   - `index.js`: mỗi worker chỉ thêm **1 dòng import + 1 dòng gọi** `addXxx(scene, { walker, quality })` vào cuối khối đăng ký module, nên khi gộp chỉ xung đột vài dòng liền nhau, dễ giải.
4. **Va chạm, đi bộ và xe chạy.** Không sửa `walk.js`. Mỗi module tự gọi `walker.addStatic({ zones, segs, circles })`:
   - `zones[i].floor(x, z, feet)` trả cao độ mặt đường / mặt ray / sàn ga (`null` nếu ngoài vùng), và có `surf` để chọn tiếng bước chân.
   - `segs` là lan can, tường.
   - `car.js` đã bám theo `walker.groundAt`, nên đường nào có `floor` là xe chạy được trên đó.
   - Lan can cao ≥ 1,1 m. Mép kè và mép cầu phải có `segs` để xe không lao xuống biển.
   - Bậc lên ga ≤ 0,2 m.
5. **API hình học chung** (đã có trong `routes-plan.js`, thuần JS, không cần three):

```js
import { RAIL, ROADS, METRO, POWER, STD, NODES, BRIDGES, PLAN_REGIONS, cumLen, pointAt, nearest } from './routes-plan.js';
const S = cumLen(RAIL);                       // chiều dài tích luỹ
const p = pointAt(RAIL, 500, S);              // { x, y, z, tx, tz } tại s = 500 m
const n = nearest(ROADS.ringMtn.pts, x, z);   // { s, d (lệch ngang, có dấu), y (cao độ thiết kế) }
// mặt đường cho walker / xe (nên dựng lưới chỉ mục 10 m quanh tuyến thay cho nearest O(n) mỗi khung):
walker.addStatic({ zones: [{ floor: (x, z, f) => { const q = nearest(P, x, z, S); return Math.abs(q.d) < STD.road.formationW / 2 && f > q.y - 2 ? q.y : null; }, surf: 'stone' }] });
```

### Thứ tự

| Giai đoạn | Ai | Việc | Phụ thuộc |
|---|---|---|---|
| 0 (nửa ngày) | W1 | Tạo `groundmods.js`, các móc trong `terrain.js` / `mtnpatch.js` / `isletH`, `EXTRA_MARKS` / `EXTRA_LINES`; push ngay | không |
| 1 (song song) | W1 | Nền ray + tà vẹt + ray, 2 ga, kết cấu cầu Tây, dải hoa, đoàn tàu 3 toa chạy con thoi | giai đoạn 0 |
| 1 | W2 | Đường vòng + kè + nút Đông Bắc, cầu Mây, đường bắc Hoàng Hôn, bãi đỗ Vọng Hải, nhánh Tây Bắc, đường Hòn Tây (cầu dẫn riêng từ chỗ tách) | giai đoạn 0; mặt đường trên cầu Tây dựng sau khi W1 push dầm, hoặc đặt tạm trên polyline nếu W1 chưa xong |
| 1 | W3 | 4 ga ngầm + hầm + cửa lên, tàu metro, portal | giai đoạn 0 (miệng cửa lên) |
| 1 | W4 | Nhà máy, nền nhà máy, 9 cột + dây võng, 6 TBA, hàng rào | giai đoạn 0 |
| 2 | mỗi worker | Rebase lên `feat/scene-v2`, `npx vite build`, đo F3, chụp ảnh | – |

---

## 8. Hiệu năng và đăng ký region

Tất cả số dưới đây là ước tính. Nguyên tắc chung: **không giảm tải ở mức Vừa / Cao**. LOD chỉ dựa trên sai số hình học (`registerGeoLod`) và trạng thái vùng (`detail` / `proxy`), không dựa trên mức chất lượng.

| Module | Khi đứng gần (`near`) | Khi ở xa (`far`) | Mô phỏng |
|---|---|---|---|
| Ray + cầu Tây | ~8 draw: dầm, tháp, dây văng (InstancedMesh), tà vẹt (1 Instanced, ~2 100 cái), 2 ray, 2 ga. ~110k tam giác. Hoa: ~3 000 cụm instanced, đặt trong `detail` | proxy gộp 1–2 draw | đoàn tàu: region động `train` (r = 60). Vị trí tính theo đồng hồ chung, nên khi thức dậy tàu không nhảy |
| Đoàn tàu | 3 toa ~45k tam giác, ~12 draw | proxy 1 hộp | `update` chỉ chạy khi `near`; xa thì `farEvery = 4` |
| Đường ô tô | mặt đường ribbon chia khúc 200 m (~27 mesh, gộp theo region còn ~6 draw). Lan can và cột đèn instanced. Cầu Mây ~50k tam giác / 6 draw | proxy: dải băng mỏng 1 draw / region | không có |
| Metro | 0 draw khi ở trên mặt đất (bị ẩn qua cơ chế trong hầm / portal). Trong hầm: 1 ga ~15k tam giác + ống hầm | – | tàu metro chỉ `update` khi `near` |
| Điện | 2 InstancedMesh cột (đỡ / vượt, ~4k tam giác mỗi cột), dây là 1 mesh ống gộp (~20k), nhà máy ~60k / 10 draw, 6 TBA ~5k | nhà máy proxy 1 draw; dây và cột vẫn hiện (đủ lớn trên màn hình) | không có |
| **Tổng thêm** | xấu nhất khi đứng ở bắc Núi Mây nhìn ra eo Tây: **+45 draw, +250k tam giác** | **+12 draw** | 2 đoàn tàu |

- **Đèn.** Không thêm `THREE.Light` mới: đèn đường, đèn ga và đèn báo hàng không trên cột vượt dùng vật liệu tự phát sáng (emissive). Đèn chiếu thật chỉ mượn từ `lightpool.js` (tối đa 8 đèn).
- **Bóng đổ.** Để cơ chế tự động của `regions.js` lo. Dây điện và tà vẹt đặt `castShadow = false`.

**Đăng ký region.** Dùng đúng tên và khung trong `PLAN_REGIONS`:

```js
import { registerRegion, registerPortal } from './regions.js';
import { PLAN_REGIONS } from './routes-plan.js';
const R = PLAN_REGIONS.bridgeM;
registerRegion({ name: 'bridgeM', center: R.center, radius: R.radius, top: R.top, bottom: R.bottom,
  objects: [bridgeGroup], detail: [lampsAndRails], proxy: [bridgeProxy], near: 500 });
// tàu (vùng di động):
registerRegion({ name: 'train', center: () => ({ x: train.position.x, z: train.position.z }), radius: 60, top: 40, bottom: 20,
  objects: [train], update: (dt) => stepTrain(dt), farEvery: 4 });
// metro: mỗi cửa lên một portal để vùng trong hầm hiện khi nhìn qua cửa
for (const s of STATIONS.metro) for (const e of s.exits) registerPortal({ x: e.x, y: e.ground + 1.5, z: e.z, r: 3 });
```

| Region | Tâm | Bán kính | Đỉnh / đáy |
|---|---|---|---|
| `railWest` | (−2110, 340) | 560 | 130 / −10 |
| `railMtnN` | (−1640, 540) | 230 | 60 / 0 |
| `train` | động | 60 | 40 / 20 |
| `roadMtn` | (−1500, 900) | 490 | 40 / 0 |
| `bridgeM` | (−555, 252) | 716 | 85 / −10 |
| `roadWest` | (−2640, 30) | 330 | 40 / 0 |
| `roadMain` | (118, −122) | 110 | 12 / 0 |
| `metro` | (−1180, 230) | 1450 | 12 / −36, `occlude: false` |
| `plant` | (−2950, −165) | 190 | 75 / −10 |
| `hvWest` | (−2380, 280) | 760 | 150 / 0 |

---

## 9. Việc còn mở (cần chủ repo chốt)

1. Chốt 5 lựa chọn ở mục 6. Bản này đề xuất phương án A cho tất cả.
2. Tên ga: “Ga Bản Mây” và “Ga ngầm Bến Mây” đang đặt tạm.
3. Có làm thêm nhánh ray Hòn Tây → nhà máy không (+0,7 km, tàu hàng)? Bản quy hoạch này **không** có nhánh đó.
4. Ô tô có sang Hòn Ngọc không? Hiện tại là không (cầu gỗ chỉ cho người đi bộ).
