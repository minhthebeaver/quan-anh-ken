# 🍻 Quán Anh Ken — Nhậu Online (v3)
Quán nhậu vỉa hè Sài Gòn 3D, multiplayer realtime (Three.js + Socket.IO). Tiền ảo.

## Chạy
```bash
npm install
npm start
```
Mở http://localhost:3000

Kiểm tra: `npm test` (server, tính năng vui, karaoke, file nhân vật, công cụ gắn xương)

## Có gì mới ở v4
- **Sân vườn rộng** bên phải quán, đi lại thoáng, có quầy bia và cây xanh; hai dãy bàn tiệc 40 ghế để trống, ai vô ngồi cũng được.
- **Tiệc "UI Say Say"**: sân khấu, phông nền và băng rôn chữ crôm, đèn neon. Hình tự vẽ bằng code, không dùng logo hay hình của chương trình nào.
- **Anh Ken chủ quán**: quán vắng thì hát, đi lại vẫy khách trên sân khấu. Có người ngồi xuống bàn là anh xuống chúc bia từng bàn, cụng ly từng người, cạn 100%, rót đầy rồi đi tiếp; khách về hết thì lên hát lại. Máy chủ điều khiển nên ai cũng thấy giống nhau. Đứng gần bấm F để chào, 10 phút được mời một lần.
- **Cô Tư bán vé số** (10.000đ một tờ, 5 phút xổ một lần), **xiếc phun lửa** có boa tiền, **chó mèo** trong quán vuốt được, **chỗ chụp hình** có đếm ngược và lưu ảnh về máy.
- **Chữ tiếng Việt**: nạp đủ bộ chữ có dấu trước khi vẽ bảng hiệu và bong bóng chat; tên gõ kiểu tách dấu (máy Mac, iPhone) được ghép lại cho đúng.

## Có gì mới ở v3
- **Nhân vật chibi**: đầu to, mắt long lanh, má hồng, biết chớp mắt, cười tít khi cụng ly; mỗi người một nét mặt (miệng, kính, ria, tóc). Khuỷu, gối, vai uốn mềm. Hình tự làm bằng `tools/nan-nguoi.mjs`, không dùng model của ai.
- **Karaoke miễn phí** 🎤: góc sân khấu trong quán, dán link YouTube là hát, cả quán nghe chung, có hàng chờ, vỗ tay, bỏ phiếu qua bài. Mic chỉ bật khi người hát bấm, giọng hát không lưu lại. Mic cần trang chạy **https**.
- **Đồ hoạ**: bóng đổ, phản chiếu lấy từ chính con phố, đường ướt, bảng neon, dãy nhà xa, cây và mặt nhân vật làm lại.
- **Điện thoại**: nút Ngồi/Rửa chén, kéo mạnh cần để chạy, chụm hai ngón để zoom, menu trượt từ dưới, chat không bị bàn phím che, chơi được cả màn ngang.
- **Rớt mạng tự vào lại** đúng chỗ, đúng ghế, giữ điểm (nếu server khởi động lại thì ví và điểm vẫn reset).
- **Noel** (tự bật 1/12 – 6/1, ép bằng `?noel=1` / `?noel=0`): 2 cây thông, dây lá thông, vòng hoa, băng rôn, đèn đổi màu, tuyết rơi, nhân viên đội mũ Noel.
- Mỗi lần gọi tối đa 16 món; hoá đơn bàn không còn dính từ khách trước; server không sập vì gói tin hỏng.

## Có gì mới ở v2
- **Bàn theo nhóm, sát nhau hơn**: bàn tâm sự 4 người, nhóm bạn 6, gia đình 8, công ty 12, tiệc lớn 16 (bàn inox ghép dài). 13 bàn trống – 88 ghế.
- **Chọn nhân vật Nam / Nữ**, kiểu tóc theo giới tính; mặt, tóc, áo, tay chi tiết hơn.
- **Ví 500.000đ** mỗi người. Gọi món, xe đẩy, mời phục vụ đều trừ tiền theo giá quán thật (bia 25k, trà đá 5k, khăn lạnh 2k, ốc 85k, lẩu 250k…).
- **Mời phục vụ ngồi nâng ly** (Em Vy, Em Thảo, Anh Long): 50.000đ / 5 phút, ngồi ghế trống gần bạn nhất, cụng ly – trò chuyện – nhập hội “Dzô”.
- **Rửa chén kiếm tiền**: bồn rửa góc phải trong quán, 5.000đ/cái (kỳ sạch ~3 giây/cái).
  Chống lạm dụng: server kiểm tra thời gian kỳ tối thiểu, mã từng cái chén, phải đứng tại bồn; tối đa 12 cái/5 phút (≈ 2 chai) và 36 cái/giờ.
- Ví giữ theo trình duyệt (vào lại vẫn còn tiền); mỗi mạng tối đa 20 ví mới / 12 giờ.
- Bỏ mái che, thay bằng dây đèn vàng giăng ngang; bảng hiệu **QUÁN ANH KEN** chữ tự co vừa khung.
- Đồ hoạ: vật liệu phản chiếu (inox, chai, nền gạch), đồ lặt vặt trên bàn, rác vỏ đậu, ban công – cây cảnh, quạt, TV, bình gas, thùng đá…

## Phím
| Phím | Tác dụng |
|---|---|
| WASD / Shift | Đi / chạy |
| Kéo chuột, cuộn | Xoay / zoom camera |
| E | Ngồi / đứng dậy / rửa chén |
| Space | Hô “Dzô” / bấm đúng nhịp (khi rửa chén: kỳ) |
| R · G | Uống · đổi ly bia ⇄ trà đá |
| M · N · B | Thực đơn · mời phục vụ · hoá đơn |
| 1 · 2 · 3 | Oẳn tù tì · xoay chai · xúc xắc |
| F | Mua đồ xe đẩy |
| K | Mở bảng karaoke |
| Enter | Chat (nút Bàn/Quán đổi phạm vi) |
| H | Ẩn giao diện |

## Hiệu năng
Gộp mesh tĩnh theo vật liệu, instancing cho ghế/két bia/bóng đèn/rác,
mỗi nhân vật 2 draw call, bóng đổ chỉ dựng một lần. Tự giảm độ phân giải rồi mới chuyển sang SD khi FPS thấp (nút HD/SD).
Người, ghế, két bia ở xa tự đổi sang bản ít chi tiết; cảnh tĩnh chia ô 14 m để bỏ qua phần khuất; đèn hắt tính sẵn thành bản đồ sáng.
Đừng dùng `backdrop-filter` trên giao diện: làm mờ nền 3D ở mỗi khung hình tốn khoảng 5 khung/giây trên card Intel.
Mở với `#debug` để soi cảnh từ console (`__ken`).

## Nặn lại nhân vật
```bash
npm install --no-save meshoptimizer
node tools/nan-nguoi.mjs              # cả bộ, khoảng 30 giây
node tools/nan-nguoi.mjs --chi nam_dau,nam_toc   # chỉ vài phần
```
Vị trí khớp trong công cụ phải khớp với `public/js/human.js`. Có model GLB riêng thì dùng `tools/rig-glb.mjs` để gắn xương.

Khách và nhân viên dùng `public/models/khach-nam.bin`, `khach-nu.bin`: ảnh mẫu tạo bằng FLUX.1-schnell, dựng khối bằng TRELLIS.2, rồi `tools/chibi-ai.mjs` giảm lưới và gắn xương. File nào không tải được thì game tự dùng nhân vật nặn bằng mã.

## Deploy (Render)
Build `npm install`, Start `npm start`. Dữ liệu ví lưu trong RAM (server khởi động lại sẽ reset).

🚫 Đã uống rượu bia thì không lái xe.
