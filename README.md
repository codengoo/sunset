# Giờ mặt trời lặn — 3D

Ứng dụng three.js (Vite, JS thuần): cảnh hoàng hôn 3D trên đảo + **bảng biểu đồ** với mọi tính năng của trang cũ
(chip thành phố, Giờ mọc, Mốc mùa, So sánh với, Chép liên kết, đếm ngược, biểu đồ cả năm kéo được, chọn khoảng ngày,
thống kê, vĩ độ, đường đi mặt trời trong ngày). Biểu đồ và cảnh 3D đồng bộ hai chiều (ngày, giờ, vĩ độ, thành phố).

```sh
npm install
npm run dev       # http://localhost:5173
npm run build     # ra thư mục dist/
npm run deploy    # build + wrangler deploy (Cloudflare, assets = dist/)
```

Tham số URL (giống trang cũ): `c` (hanoi, hcm, tokyo, london, reykjavik, sydney), `ll`+`tz` (vị trí tùy ý),
`lat`, `d` (ngày 1–365), `r` (khoảng ngày `a-b`), `cmp`, `rise=1`, `mk=0`, `t` (HH:MM).

## Cấu trúc

- `src/astro.js` — thiên văn + múi giờ (Intl, có giờ mùa hè), port nguyên văn từ trang cũ.
- `src/state.js` — trạng thái chung, đọc/ghi URL, pub/sub.
- `src/charts/` — biểu đồ cả năm và biểu đồ đường đi mặt trời (SVG).
- `src/ui/controls.js` — chip, ô tiêu đề, đếm ngược, bảng điều khiển 3D, công cụ biểu đồ.
- `src/scene/` — bầu trời, biển + sóng vỗ bờ, đảo, cây, mây, hải âu, quỹ đạo mặt trời, hậu kỳ.
- `public/legacy.html` — trang cũ (bản SVG) để đối chiếu, phục vụ ở `/legacy.html`.

Nút **⚙ Chất lượng** (lưu trong trình duyệt): mức Thấp giảm cỏ còn 1/5, tắt bóng đổ và bloom,
pixel ratio 1, phản chiếu mặt biển vẽ cách khung hình.

## Âm thanh & biểu tượng (nguồn, giấy phép)

- Âm thanh (sóng, gió, hải âu, dế, chim, suối, thác nhỏ, bánh xe nước kẽo kẹt, tiếng click) được **tổng hợp hoàn toàn bằng WebAudio** trong `src/audio/sound.js` — không dùng tệp âm thanh nào. Module chỉ được tải khi bật nút "Âm thanh".
- Biểu tượng: [Tabler Icons](https://tabler.io/icons) (`@tabler/icons`, giấy phép MIT), nhúng SVG nội tuyến, chỉ gói các icon được dùng.

## Chất lượng & GPU

Menu "Chất lượng": Tự động / Thấp / Vừa / Cao (lưu trong localStorage, thử nhanh bằng `?q=auto|low|mid|high`). Tự động: GPU phần mềm → Thấp, GPU tích hợp → Vừa, card rời → Vừa rồi thử Cao nếu FPS ≥ 55. Chỉ chế độ Tự động mới tự hạ mức khi FPS < 45 (card rời không bao giờ hạ dưới Vừa). `?debug=1` hiện lớp FPS/GPU/draw calls.

## Model & texture CC0 (Poly Haven)

`public/assets/` chứa model/texture đã tối ưu (nguồn, tác giả, giấy phép: `public/assets/CREDITS.md`). Bản gốc không nằm trong git.
Tạo lại: tải bản 1K glTF/JPG từ Poly Haven vào hai thư mục riêng (model / texture), rồi chạy
`node scripts/optimize-assets.mjs <thư-mục-model> <thư-mục-texture> public/assets` (meshopt simplify + nén meshopt, texture WebP 1024/512).
Các texture thêm sau (vỏ dừa, đá lát, đất sỏi, mái sậy, gỗ xẻ, vỏ liễu, bê tông hải đăng) đổi thẳng JPG 1K → WebP 1024/512 bằng sharp; CREDITS.md cập nhật tay.
Vỏ cây lá rộng: Japanese Camphor Bark (1024+512). Đợt hầm / suối / cối xay / cầu: Rock Face 03, Castle Wall Slates (1024+512), Roof Slates 02, River Small Rocks, Rusty Metal 02 (chỉ 512) đổi bằng sharp như trên; hoa (7 loài) gộp vào `models/flowers.glb` bằng `node scripts/flower-assets.mjs`, đèn hầm Wooden Lantern 01 bằng `node scripts/lantern-asset.mjs`. Hải âu tự dựng bằng code (không có model hải âu CC0 phù hợp).
Cây đều dựng bằng code (kể cả 5 cây lớn) với vỏ cây CC0 (thân và cành là ống liền, gốc loe có rễ nổi); model CC0 chỉ dùng cho đá, gốc cây, thân cây chết. Đá / gỗ chết dùng vật liệu mờ (`matte()` trong `src/scene/props.js`), đá lát / bậc đá chiếu texture ba mặt theo tọa độ thế giới.

**Hải đăng leo được** (`src/scene/lighthouse.js`): tháp R=4m cao ~34m, cửa gỗ ở chân tháp, 146 bậc đá xoắn quanh cột giữa (mỗi bậc 0.18m), tường trong vữa trát lộ đá (Plaster Stone Wall 01), cửa sổ lấy sáng, phòng đèn kính + ban công lan can sắt gỉ (Rusty Metal 02), đèn quay. Hầm nhánh đá từ giữa hầm chính (`BRANCH` trong `route.js`) dốc đều xuống tầng hầm tháp, có đèn treo. Mọi phần đều có va chạm cho chế độ đi bộ.

**Bản đồ nhỏ khi đi bộ** (`src/ui/minimap.js`, dữ liệu `src/scene/mapdata.js`): góc trên trái dưới chip thành phố, chỉ hiện khi đi bộ (phím M bật/tắt). Ảnh nền nướng một lần theo lát nhỏ (độ cao tô màu + đổ bóng + đường đồng mức 5m, đường đất / đá, cầu, cầu tàu, suối, hầm nét đứt kể cả nhánh tới hải đăng); mỗi khung chỉ chép ảnh nền xoay theo hướng nhìn (hoặc bắc lên trên), mốc icon Tabler, mũi tên người đi, chữ N và tên khu vực. Nút +/− phóng to/thu nhỏ; lựa chọn lưu trong localStorage.
