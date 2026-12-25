# Kế hoạch refactor hiệu năng (kết quả giai đoạn 0)

Máy đo: i7-12700F, RTX 3050 6 GB, 1600x900, mức **Cao**, Chrome 159, ANGLE/D3D11. Mốc: commit 223748b.
Mọi con số ghi **(đo)** là đo trên máy này. Con số ghi **(ước)** là suy ra từ số đo, chưa được chứng minh.

## 1. Kết luận ngắn

- **Kiến trúc chọn: giữ WebGL2 và three r160**, viết lại cách tổ chức lượt vẽ. Không chuyển WebGPU (mục 4).
- Nút thắt số 1 là **JavaScript trên luồng chính**: cảnh bị vẽ nhiều lần thừa. Nút thắt số 2 là **số tam giác**. Độ phân giải và hậu kỳ không phải nút thắt.
- Bốn sửa đổi nhỏ không đổi hình đã đưa đảo chính từ 18,6 lên 35,3 FPS và toàn cảnh từ 22,1 lên 40,5 FPS **(đo, bản thử)**.
- Sau đó, khoản lớn nhất ở mọi điểm là **lượt phản chiếu mặt biển: 6–10 ms mỗi khung (đo)**. Đích 56 FPS ở toàn cảnh, đảo chính và khi đi bộ phụ thuộc vào việc hạ khoản này xuống khoảng 2–3 ms. Việc đó **chưa được thử**.
- Đứng hình 2–3 giây xảy ra ở **mọi lần đổi thời tiết**, không riêng hoàng hôn. Nguyên nhân chính đã tìm ra và bản thử đã chữa: 2.780 → 71 ms khi chuyển 12:00 → 19:30 **(đo)**.

## 2. Mốc gốc (đo)

`node scripts/perf-bench.mjs`, 16 giây mỗi điểm, có vsync. File: `docs/perf/baseline.json`. Cột "bản thử" là bốn sửa nhanh + chữa bầu trời (`docs/perf/proto-quick.json`).

| Điểm đo | FPS gốc | FPS bản thử | 1% thấp gốc → thử | Khung dài nhất gốc → thử (ms) | Lệnh vẽ gốc → thử |
|---|---|---|---|---|---|
| Bay đảo chính → Núi Mây | 20,4 | 22,2 | 1,8 → 0,8 | 801 → **2.539** | 2.651 → 1.986 |
| Toàn cảnh 12:00 | 22,1 | 40,5 | 14,9 → 27,4 | 72 → 37 | 4.737 → 2.573 |
| Đảo chính 12:00 | 18,6 | 35,3 | 11,1 → 17,6 | 108 → 72 | 3.817 → 2.116 |
| Chuyển 12:00 → 19:30 | 15,2 | 35,6 | 1,0 → 17,6 | 2.780 → 71 | 3.864 → 2.177 |
| Đổi thời tiết quang → mưa | 5,2 | 31,3 | 0,3 → 2,4 | 3.266 → 2.225 | 3.763 → 2.069 |
| Đảo chính 19:30 | 17,9 | 35,5 | 12,0 → 18,6 | 89 → 54 | 3.768 → 2.124 |
| Đường Núi Mây (đứng) | 43,9 | 44,7 | 27,7 → 27,6 | 37 → 37 | 711 → 704 |
| Lái xe đường Núi Mây | 33,9 | 28,5 | 1,9 → 1,0 | 1.613 → **2.724** | 718 → 713 |
| Hầm, ngã ba Hòn Ngọc | 32,9 | 34,5 | 17,7 → 23,7 | 71 → 54 | 1.750 → 1.728 |
| Ngồi tàu đang chạy | 53,3 | 57,0 | 27,6 → 54,5 | 37 → 19 | 479 → 720 |
| Đi bộ đảo chính | 38,7 | 39,5 | 20,4 → 27,5 | 55 → 37 | 974 → 989 |

Lưu ý khi đọc:

- Cột "bản thử" là của giai đoạn 0; số của mã chính thức ở mục 6. Điểm bay và lái xe **xấu đi** ở bản thử. Hai điểm này bị chi phối bởi vài khung biên dịch / dựng cảnh lần đầu (mục 3.3), bản thử không chữa phần đó, và mỗi điểm mới chạy một lượt.
- Màn hình báo 60 Hz, trình duyệt thực nhận khoảng **55,9 khung/giây (đo)**. Đích "bằng màn hình" vì vậy là khoảng 56 FPS, tức 17,9 ms mỗi khung.
- Nạp xong toàn bộ: gốc 72,7 giây; bản thử 80,7 giây. Mỗi bản một lượt, phiên khác của bản đã sửa là 71,5 giây, nên chưa kết luận được là chậm đi.
- Điểm cũ "tàu ở sân ga" được thay bằng ngồi tàu đang chạy. Năm điểm cũ còn lại giữ nguyên tọa độ.
- Bench cố định ngày 172 và trời quang. Chế độ thời tiết tự động đổi theo ngày nên nếu không cố định, số đo thay đổi theo ngày chạy.

## 3. Nút thắt

### 3.1 Tắt từng phần (đo, bỏ vsync, ms mỗi khung)

| Thay đổi duy nhất | Toàn cảnh | Đảo chính | Hầm |
|---|---|---|---|
| Nguyên trạng | 45,9 | 51,0 | 31,8 |
| Tắt bóng đổ | 43,1 | 49,3 | 26,7 |
| Tắt phản chiếu biển | 24,2 | 28,2 | 19,9 |
| Tắt cả hai | 21,6 | 24,8 | 15,2 |
| Tắt hậu kỳ | chưa đo | 52,4 | chưa đo |
| Độ phân giải 50% | 40,7 | 47,4 | 28,6 |
| Bỏ tô điểm ảnh | 45,5 | 49,5 | 29,4 |
| Chặn mọi lệnh vẽ (chỉ còn JS) | 43,5 | 47,4 | 27,6 |
| Ẩn mọi vật (sàn của phần cập nhật) | chưa đo | 3,9 | 5,3 |

Chặn hết lệnh vẽ mà khung gần như không nhanh hơn: thời gian nằm ở JS. Giảm một nửa độ phân giải cũng gần như không lợi: không phải chi phí tô điểm ảnh.

### 3.2 JS tốn vào đâu (đo, đảo chính)

| Nguyên nhân | Chi phí | Bằng chứng |
|---|---|---|
| 4 vật thủy tinh nhỏ có `transmission` (bóng đèn nhà kho, nhà cối, 2 đèn bão ở trại) khiến three vẽ lại **toàn bộ** vật đục, ở cả lượt chính lẫn phản chiếu | ~19 ms | 51,8 → 33,1 |
| Phản chiếu vẽ lồng trong lượt chính: hai trạng thái đèn khác nhau, three tính lại khóa chương trình cho ~40% lệnh vẽ | ~5,5 ms | 32,7 → 27,2 |
| Cập nhật ma trận ~3.600 vật ở mỗi lượt vẽ | ~2,4 ms | 27,2 → 24,8 |
| 29 vật liệu trong suốt hai mặt bị đánh dấu "cần biên dịch" mỗi khung | ~0,4 ms | 33,1 → 32,7 |

Toàn cảnh, cùng thứ tự: 47,2 → 34,0 → 32,9 → 26,7 → 25,3 ms. Dãy số đảo chính đo khi đã bật gộp lệnh vẽ trong bán kính 330 m.

### 3.3 Đứng hình (đo)

| Lúc | Nguyên nhân | Độ dài |
|---|---|---|
| Đổi giờ, **và mỗi lần đổi thời tiết** | `refreshEnv` (`sky.js`) tạo lại bản đồ môi trường; three hủy rồi biên dịch lại shader `PMREM.Background` mỗi lần, và ~600 vật liệu phải tính lại khóa. Mây đổi quá 4% lại làm mới một lần, nên một lần đổi thời tiết gây ít nhất 8 khung trên 1 giây trong khoảng 22 giây | 0,3–3 giây mỗi lần |
| Bắt đầu mưa | Shader mưa (`weatherfx.js`) biên dịch ngay lúc vẽ | 1,4 giây, một lần |
| Bay tới Núi Mây | `chunkData` (`vegetation.js`) sinh cỏ đồng bộ | tới 640 ms mỗi khung |
| Bay tới Núi Mây | Ảnh chưa nén (nhiều ảnh 1024²) nạp lên GPU ngay lúc vẽ | 186–280 ms mỗi khung |
| Lái xe ven biển | Rạn san hô / xác tàu dựng muộn: 23 chương trình mới, vòng hỏi `isReady` trong `loader.js` chờ driver | tới 5,2 giây, một lần |
| Vào tối lần đầu | Chương trình bóng đổ ban đêm chưa được biên dịch trước | ~0,9 giây, một lần |

Hai dòng đầu đã sửa ở GĐ 1 (mục 6).

### 3.4 Sau khi áp dụng sửa nhanh + LOD cây theo máy quay (đo, ms mỗi khung)

| | Đảo chính | Toàn cảnh | Hầm | Đi bộ | Đường Núi Mây |
|---|---|---|---|---|---|
| Còn lại | 26,4 | 24,8 | 28,8 | 23,0 | 18,8 |
| … tắt phản chiếu | 16,0 | 16,2 | 18,9 | 13,6 | 12,5 |
| … tắt bóng | 21,8 | 21,7 | 22,6 | 18,7 | 15,9 |
| … tắt cả hai | 13,3 | 13,6 | 14,7 | 9,3 | 9,0 |
| + gộp lệnh vẽ | 24,8 | 22,5 | 32,2 (chậm đi) | chưa đo | chưa đo |
| + gộp, tắt phản chiếu | 15,2 | 15,4 | 21,6 | chưa đo | chưa đo |

- Phản chiếu tốn 6–10 ms, bóng 3–6 ms. Lượt chính cộng phần cập nhật vốn đã dưới 17,9 ms ở cả năm điểm.
- Trong hầm, card đồ họa bận 100% với 37 triệu tam giác dù màn hình chỉ thấy lòng hầm: luật "vùng nào trong bán kính cũng coi là nhìn thấy" ở `regions.js` giữ gần như cả thế giới.
- Khi chạm đất (đi bộ, đường núi, hầm), GPU mới là nút thắt, vì tam giác chứ không vì điểm ảnh.

## 4. Hai bản thử và lựa chọn kiến trúc

Mã ở `proto/`, không nằm trong bản build.

### (a) WebGL2: gộp lệnh vẽ

`proto/webgl2-batch.js` tự gộp vật đứng yên cùng họ shader: tham số vật liệu vào một texture, ảnh vào texture array.

- Khu đảo chính bán kính 330 m: 383 mesh, 261 vật liệu → **67 mesh**. Cả thế giới: khoảng 1.000 mesh, 492 vật liệu → **118 mesh**. Không lỗi shader.
- Hình: lệch trung bình 7,3/255 giữa bật và tắt; hai ảnh của *cùng* một bản lệch 7,9/255 vì sóng nước. Tức là không phân biệt được với nhiễu, không phải chứng minh giống từng điểm ảnh.
- Lợi: đảo chính 28,4 → 27,0 ms; toàn cảnh 27,3 → 23,5 ms; hầm 28,1 → 31,3 ms (**lỗ**, có lẽ vì khối gộp lớn làm mất cắt theo khung nhìn).
- LOD cây theo khoảng cách máy quay: tam giác ở đảo chính 42 → 20–21 triệu.
- Chưa thử: lệnh vẽ `WEBGL_multi_draw` / `BatchedMesh`, và che khuất bằng truy vấn GPU. Kế hoạch dùng cắt theo cửa hầm và theo vùng thay cho che khuất tổng quát.

**Gộp lệnh vẽ có ích nhưng nhỏ hơn dự kiến.** Vì vậy nó nằm ở cuối kế hoạch, không phải đầu.

### (b) three r188 + WebGPURenderer

Cùng nội dung thật của lượt chính (1.111 vật, 10,2 triệu tam giác, 525 vật liệu), chỉ gồm bóng + lượt chính, mọi đoạn vá shader được thay bằng vật liệu chuẩn:

| Bộ dựng hình | ms mỗi khung (đo) |
|---|---|
| three r160 WebGL (đang dùng) | **11,3** |
| three r188 WebGL | 12,2 |
| three r188 WebGPU | 32,4 (JS 30,9) |
| three r188 WebGPU + nhóm lệnh tĩnh (BundleGroup) | 12,5 |

- Phần chạy được: hình khối, instancing, ảnh, đèn và bóng của 1.111 vật; ảnh chụp khớp với WebGL. **847/1.111 vật có đoạn vá shader phải gỡ bỏ** mới chạy, nên chưa thể gọi là chạy được cảnh thật.
- Phải viết lại: **60 chỗ `onBeforeCompile` trong 36 file, 40 `ShaderMaterial` trong 19 file**, toàn bộ chuỗi hậu kỳ (AO, bloom, chỉnh màu), `Water`, `Sky`, mưa/tuyết ẩm trong `weatherhook`, phần biên dịch trước của `loader.js`.
- Điểm lợi duy nhất: biên dịch lần đầu 4,9 giây so với 24–28 giây ở WebGL r160.

### Quyết định: WebGL2, three r160

Trường hợp tốt nhất của WebGPU vẫn chậm hơn bản đang dùng (12,5 so với 11,3 ms) và đòi viết lại gần như mọi shader. Nút thắt là số lượt vẽ thừa và số tam giác, thứ mà đổi API không chữa. Lợi thế về thời gian biên dịch không đủ bù.

## 5. Tổ chức lại mã

- **`src/scene/frame.js` (mới)** sở hữu thứ tự một khung: cập nhật → ma trận một lần → bóng → phản chiếu → lượt chính → hậu kỳ. `index.js` chỉ còn dựng cảnh. Không lượt nào vẽ lồng trong lượt khác.
- **Đăng ký vùng**: `regions.js` là nơi duy nhất quyết định vật nào vào lượt nào. Mỗi vùng khai: tâm, bán kính, sai số LOD, có hiện trong phản chiếu không, có đổ bóng không, nằm trong hầm / phòng nào.
- **Vật liệu dùng chung**: `materials.js` (mới) cấp vật liệu theo họ và khóa cố định; module không tự tạo `MeshStandardMaterial` hay tự vá `onBeforeCompile`. Hiện có 605 vật liệu và 134–176 chương trình trong một lượt vẽ.
- **LOD**: tính theo khoảng cách tới *máy quay* (hiện theo tâm nhìn). Lượt phản chiếu và lượt bóng có mức LOD riêng.
- **Bóng**: bản đồ tĩnh vẽ lại khi mặt trời hoặc tâm vùng bóng đổi; vật chuyển động vẽ chồng lên.
- **Cập nhật mỗi khung**: chỉ qua `REG.step(tên, dt)`. Vật chuyển động phải khai báo bằng `moving()` (`frame.js`), nếu không sẽ đứng yên.
- **Đèn**: giữ bể 8 đèn (`lightpool.js`). Số đèn không đổi lúc chạy, vì đổi số đèn là biên dịch lại mọi vật liệu.
- **Việc nặng**: sinh cỏ, nạp ảnh, biên dịch đều qua một hàng đợi có hạn mức ms mỗi khung.

## 6. Các giai đoạn

Làm tuần tự. Cuối mỗi giai đoạn: `npm run build` chạy được, chạy đủ bench, so ảnh chụp cùng góc với mốc, commit riêng. Giai đoạn nào làm chậm một điểm khác hoặc đổi hình thì không gộp.

### GĐ 1 — Bỏ lượt vẽ thừa: **ĐÃ XONG** (gồm phần bầu trời của GĐ 2)

Đo bằng bench, mức Cao, có vsync. Gốc là `docs/perf/baseline.json`, GĐ 1 là `docs/perf/gd1.json`.

| Điểm đo | FPS gốc → GĐ 1 | 1% thấp | Khung dài nhất (ms) | Lệnh vẽ |
|---|---|---|---|---|
| Bay đảo chính → Núi Mây | 20,4 → 33,3 | 1,8 → 2,5 | 801 → 710 | 2.651 → 2.039 |
| Toàn cảnh 12:00 | 22,1 → 42,1 | 14,9 → 27,5 | 72 → 37 | 4.737 → 2.574 |
| Đảo chính 12:00 | 18,6 → 38,2 | 11,1 → 21,7 | 108 → 54 | 3.817 → 2.126 |
| Chuyển 12:00 → 19:30 | 15,2 → 36,5 | 1,0 → 18,6 | 2.780 → 54 | 3.864 → 2.185 |
| Đổi thời tiết quang → mưa | 5,2 → 37,6 | 0,3 → 18,6 | 3.266 → 54 | 3.763 → 2.086 |
| Đảo chính 19:30 | 17,9 → 36,3 | 12,0 → 18,6 | 89 → 54 | 3.768 → 2.126 |
| Đường Núi Mây (đứng) | 43,9 → 45,5 | 27,7 → 27,7 | 37 → 36 | 711 → 704 |
| Lái xe đường Núi Mây | xem dưới | xem dưới | xem dưới | 718 → 741 |
| Hầm, ngã ba Hòn Ngọc | 32,9 → 35,5 | 17,7 → 23,7 | 71 → 54 | 1.750 → 1.728 |
| Ngồi tàu đang chạy | 53,3 → 54,5 | 27,6 → 25,0 | 37 → 71 (một khung) | 479 → 471 |
| Đi bộ đảo chính | 38,7 → 40,5 | 20,4 → 23,0 | 55 → 70 | 974 → 966 |

Ba điểm được đo lặp. Các điểm khác mới một lượt.

- **Bay**, khung dài nhất: gốc 801, 745; GĐ 1 710, 763. Ngang nhau; 2.539 ms của bản thử không lặp lại. FPS: gốc 20,4 và 21,6; GĐ 1 33,3 và 33,2.
- **Hoàng hôn**, khung dài nhất: gốc 2.780, 1.511; GĐ 1 54, 55.
- **Lái xe**, 5 lượt mỗi bản. Số trong ngoặc là số chương trình shader mới biên dịch lúc đang đo:

| Bản | Khung dài nhất, ms (shader mới) | FPS |
|---|---|---|
| Gốc | 1.613 (20), 1.644 (20), 395 (4), 354 (0), 266 (0) | 33,9 · 29,9 · 42,0 · 43,4 · 45,5 |
| GĐ 1 | 3.416 (20), 1.198 (6), 322 (0), 304 (0), 89 (2) | 25,4 · 39,1 · 43,5 · 45,9 · 42,8 |

Khung dài khi lái xe đi theo việc rạn san hô / xác tàu dựng muộn có rơi đúng lúc đo hay không. Khi không rơi vào, hai bản như nhau. Khi rơi vào, bản GĐ 1 có một lượt 3,4 giây so với 1,6 giây của gốc; số lượt còn ít nên **chưa loại trừ hẳn** rằng GĐ 1 làm nó dài hơn. Phần này sửa ở GĐ 2.

**Đã làm**

- `frame.js` là nơi duy nhất gọi vẽ cảnh: ma trận một lần → bóng → phản chiếu (biển, hồ) → lượt chính → hậu kỳ. Không còn vẽ lồng.
- Bỏ `transmission` ở cả 4 vật thủy tinh. Đứng sát đèn ở kho, nhà cối, trại: bật và tắt tấm kính cho cùng thời gian khung (21,6 / 27 / 37,6 ms).
- `forceSinglePass` cho các vật liệu trong suốt hai mặt. Riêng kính đèn đường `street_lamp_01` là hộp kín, vẽ một lượt thì sai hình, nên dùng hai nhóm vẽ (mặt sau, mặt trước); hình khớp gốc.
- Ma trận: vật chuyển động khai báo bằng `moving()`. `__sx.frame.audit()` (trang ?debug) liệt kê vật đã đổi chỗ mà chưa khai báo.
- Bản đồ môi trường giữ nguyên shader và ảnh; shader ghi độ cao của mưa biên dịch trước. Đổi 5 mốc giờ và 7 lần đổi thời tiết trên phiên mới: 0 chương trình mới; 4 mốc giờ và 5 loại thời tiết đếm bằng `loader.lazyList()`: 0 lần biên dịch lúc vẽ.

**Còn khựng, chưa rõ nguyên nhân:** ngay sau khi nạp xong, lần đầu đổi giờ khi đang đi bộ có khung 2–3 giây dù không biên dịch shader nào (bản gốc cũng có, đo được tới 6,6 giây). Lặp lại sau đó còn dưới 0,9 giây rồi hết. Điểm hoàng hôn của bench không gặp. Xử lý ở GĐ 2.

**Hình thay đổi**

- Đèn bão trong lều trại: bản gốc bị đen và rách hình, nay đúng màu đồng.
- Bóng đèn nhà cối: dây tóc và đốm sáng rõ hơn một chút khi nhìn rất gần. Bóng đèn kho: gần như trùng.
- Còn lại không thấy khác ở 11 góc bench, 8 góc biển / hồ (có giông và sương) và các họ kính đã chụp.

### GĐ 2 — Hết đứng hình
- **Phạm vi:** `sky.js`, `weather.js`, `weatherfx.js`, `vegetation.js` (`chunkData`), `loader.js`, `texload.js`, `wreck` và `reef.js`.
- **Việc:** (bầu trời và shader mưa đã xong ở GĐ 1) biên dịch trước bóng ban đêm; sinh cỏ trong Web Worker hoặc chia nhỏ ≤ 4 ms mỗi khung; nạp ảnh dần lúc rảnh, chuyển ảnh chưa nén sang KTX2; dựng rạn / xác tàu theo hạn mức và giãn nhịp hỏi `isReady`.
- **Lợi (đo):** đổi giờ 2.780 → 71 ms. **(ước)** các chỗ còn lại xuống dưới 50 ms; chưa thử.
- **Kiểm:** điểm `fly`, `dusk`, `weather`, `drive` của bench; `scripts/perf/stall.mjs` chỉ ra hàm gây khựng.
- **Rủi ro:** biên dịch trước nhiều hơn có thể làm nạp lâu hơn mốc 72,7 giây. Khung 5,2 giây do driver giữ luồng là phần khó chắc nhất.

### GĐ 3 — LOD cây cỏ theo máy quay
- **Phạm vi:** `vegetation.js`, `flowers.js`, `peach.js`, `trees.js`.
- **Lợi (đo):** đảo chính 42 → 21 triệu tam giác. Ở góc này thời gian khung giảm khoảng 2–3 ms.
- **Kiểm:** quay video ngắn lúc máy quay tiến lùi, soi hiện tượng cây "bật" hình.
- **Rủi ro:** cây đổi hình thấy được. Cần chuyển mờ dần và đổi theo cỡ trên màn hình.

### GĐ 4 — Lượt phản chiếu riêng (quyết định thành bại)
- **Phạm vi:** `frame.js`, `regions.js`, `lake.js`, `vegetation.js`, phần nước trong `index.js`.
- **Việc:** danh sách vật riêng (bỏ hoa, cỏ, vật dưới vài điểm ảnh trong gương), LOD thấp hơn một bậc, cắt vật dưới mặt nước, bỏ cả lượt khi không thấy biển (trong hầm, trong nhà).
- **Lợi (ước):** từ 6–10 ms xuống 2–3 ms. Trần lợi đã đo ở bảng 3.4 (tắt hẳn phản chiếu). Chưa thử mức trung gian.
- **Kiểm:** so ảnh mặt nước gần bờ, dưới cầu, bến tàu, ở cả ngày và đêm.
- **Rủi ro:** thiếu vật trong gương. Nếu không đạt 3 ms, phương án kế tiếp là vẽ phản chiếu cách khung; cách này làm phản chiếu trễ một khung nên **cần chủ dự án duyệt**.

### GĐ 5 — Cắt theo cửa trong hầm và nhà
- **Phạm vi:** `regions.js`, `portals.js`, `tunnel.js`, `hntunnel.js`, `cabletunnel.js`, `metro.js`.
- **Việc:** trong hầm chỉ vẽ phần thấy qua cửa, áp cho cả bóng và phản chiếu.
- **Lợi (ước):** hầm từ 28,8 xuống khoảng 8–12 ms. Cơ sở: sàn đo được khi ẩn mọi vật là 5,3 ms.
- **Kiểm:** đi và lái xe qua mọi cửa hầm hai chiều, đo khung dài nhất; điểm `tunnel`, `train`.
- **Rủi ro:** thấy lỗ hổng ở cửa hầm; khựng lúc hiện lại vùng ngoài (phải giữ chương trình và ảnh đã nạp).

### GĐ 6 — Giữ lại bóng tĩnh
- **Phạm vi:** `frame.js`, phần nắng trong `index.js`, `regions.js`.
- **Lợi:** trần đo được là 2,7–6 ms (tắt hẳn bóng). **(ước)** giữ được 2–4 ms.
- **Kiểm:** bóng cây lay, xe, tàu, thuyền; bóng khi kéo thanh giờ.
- **Rủi ro:** cây lay theo gió nên bóng của chúng không thật sự tĩnh. Phải chọn giữa cập nhật thưa cho cây xa và vẽ mỗi khung cho cây gần.

### GĐ 7 — Họ vật liệu và gộp lệnh vẽ
- **Phạm vi:** `materials.js` mới, `props.js`, `batch.js`, rồi từng module công trình, mỗi lần một nhóm.
- **Lợi (đo ở bản thử):** toàn cảnh −2,3 ms, đảo chính −1,6 ms, hầm chậm đi nếu gộp không theo vùng. Lợi phụ (ước): ít chương trình hơn nên nạp nhanh hơn.
- **Kiểm:** so ảnh từng công trình; bench ở hầm sau khi GĐ 5 xong.
- **Rủi ro:** đụng nhiều file nhất, lợi nhỏ nhất. Chỉ làm nếu sau GĐ 6 còn thiếu, và gộp trong từng vùng.

### GĐ 8 — Chốt
- Chạy bench ba lượt, lấy trung vị; so thời gian nạp với mốc; xóa `proto/`.

## 7. Có đạt đích không?

Đích là 17,9 ms trung bình (56 FPS) và 1% thấp ≥ 45 FPS, tức khoảng 22 ms.

| Điểm | Đã chứng minh bằng bản thử (đo) | Sau mọi giai đoạn (ước) |
|---|---|---|
| Đảo chính | 24,8 ms ≈ 40 FPS | 15–18 ms, **sát ngưỡng** |
| Toàn cảnh | 22,5 ms ≈ 44 FPS | 14–17 ms, sát ngưỡng |
| Đi bộ | 23,0 ms ≈ 43 FPS | 12–16 ms |
| Đường Núi Mây | 18,8 ms ≈ 53 FPS | 11–14 ms |
| Hầm | 28,8 ms ≈ 35 FPS | 8–12 ms |
| Ngồi tàu | 57 FPS, đã đạt | đạt |

- **Mức chắc chắn hiện nay, giữ nguyên chất lượng: khoảng 40–44 FPS** ở đảo chính, toàn cảnh và khi đi bộ.
- 56 FPS trung bình có cơ sở nhưng chưa được chứng minh. Nó phụ thuộc GĐ 4. Nếu phản chiếu chỉ xuống được 5 ms, đảo chính dừng ở khoảng 18–20 ms (50–55 FPS).
- 1% thấp ≥ 45 khó hơn trung bình. Vsync làm khung trễ nhịp nhảy từ 18 lên 36 ms, nên chỉ cần hơn 1% số khung vượt 17,9 ms là trượt. Cần trung bình khoảng 13–14 ms mới chắc.
- "Không khung nào trên 50 ms" khả thi với đổi giờ (đã còn 71 ms). Với biên dịch của driver khi tới vùng mới thì chưa chắc.

**Điểm dừng để quyết:** sau GĐ 4, đo lại. Nếu đảo chính vẫn trên 18 ms, báo chủ dự án chọn giữa phản chiếu cách khung và chấp nhận khoảng 50 FPS.

## 8. Lỗi nhỏ đã sửa trong giai đoạn này

- 8 ảnh báo 404: `props.js` dùng bản 512 đang có của `rusty_metal_02` và `roof_slates_02`; `groundgrime.js` chỉ nạp ảnh màu của `stony_dirt_path` (repo không có ảnh pháp tuyến / độ nhám); bỏ các mục thiếu trong `preload-main.json`. Đếm qua mạng: 8 ảnh hỏng → 0. So ảnh chân nhà kho: không thấy khác.
- "[thời tiết] không vá được shader nước": chuỗi tìm trong `weather.js` đã lệch với shader nước. Nay vá được, nên gợn mưa, bọt đầu sóng và sương trên mặt biển được bật lại; mặt biển lúc mưa / giông / sương có thể khác bản cũ. Mới xem một góc bờ biển lúc mưa (không lỗi shader), ở GĐ 1 đã so giông và sương với bản gốc ở 5 góc: không thấy lỗi.

## 9. Chạy lại số liệu

```
node scripts/perf-bench.mjs                       # build, đo 11 điểm, so với docs/perf/baseline.json (khoảng 6 phút)
node scripts/perf-bench.mjs --only=mainDay,walk   # vài điểm
node scripts/perf/session.mjs dist s.json unlocked      # giữ một phiên Chrome mở
node scripts/perf/ablate.mjs s.json main,all "*"        # tắt từng phần
node scripts/perf/profile.mjs s.json 5                  # hồ sơ CPU
node scripts/perf/stall.mjs s.json 20 "<chuẩn bị>" "<hành động>"
```

Không chạy hai phép đo cùng lúc: máy chỉ có một card đồ họa. LOD cây theo máy quay được thử bằng một bản build tạm sửa `vegetation.js`, bản sửa đó không có trong repo. `proto/renderer-compare.js` cần tự tải three r188 và phục vụ qua một máy chủ cục bộ có CORS.
