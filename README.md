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

- Âm thanh (sóng, gió, hải âu, dế, chim, tiếng click) được **tổng hợp hoàn toàn bằng WebAudio** trong `src/audio/sound.js` — không dùng tệp âm thanh nào. Module chỉ được tải khi bật nút "Âm thanh".
- Biểu tượng: [Tabler Icons](https://tabler.io/icons) (`@tabler/icons`, giấy phép MIT), nhúng SVG nội tuyến, chỉ gói các icon được dùng.

## Chất lượng & GPU

Menu "Chất lượng": Tự động / Thấp / Vừa / Cao (lưu trong localStorage, thử nhanh bằng `?q=auto|low|mid|high`). Tự động: GPU phần mềm → Thấp, GPU tích hợp → Vừa, card rời → Vừa rồi thử Cao nếu FPS ≥ 55. Chỉ chế độ Tự động mới tự hạ mức khi FPS < 45 (card rời không bao giờ hạ dưới Vừa). `?debug=1` hiện lớp FPS/GPU/draw calls.
