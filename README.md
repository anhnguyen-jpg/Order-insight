# Order Insight: Dashboard đơn hàng sàn TMĐT

Web app tĩnh: kéo thả file xuất đơn (TikTok Shop, Shopee…) là có ngay **dashboard**, **insight** và **đề xuất hành động** như một marketer trên sàn, có nút **sáng/tối**.

- Không cần server, không cần database. Toàn bộ dữ liệu được xử lý **ngay trên trình duyệt** của người dùng và không gửi đi đâu.
- Tự bỏ qua các cột thông tin người mua (tên, SĐT, địa chỉ).
- Chạy được ở mọi nơi phục vụ file tĩnh: Netlify, Vercel, GitHub Pages, Cloudflare Pages, hosting công ty…

## Tính năng

| Nhóm | Chi tiết |
|---|---|
| Nạp dữ liệu | Bước 1: chọn sàn (TikTok Shop / Shopee). Bước 2: kéo thả `.xlsx`, `.xls`, `.csv`. Nếu chọn nhầm sàn, app phát hiện và hỏi lại. Chọn nhiều file một lúc thì app tự gộp và bỏ dòng trùng. |
| Shopee | Rút gọn trạng thái dài (“Người mua xác nhận đã nhận được hàng…” thành “Đã nhận hàng”), tách bên huỷ và lý do huỷ, tính voucher shop/sàn theo đơn (không cộng trùng), bỏ dòng quà tặng 0 ₫ khỏi SKU và mức giảm giá. |
| Ghép cột | Tự nhận cột theo tên (TikTok tiếng Anh, Shopee tiếng Việt). Nếu thiếu cột thì app mở hộp **Ghép cột** để chọn tay. |
| Bộ lọc | Chọn nhiều mục cho Order Status, Substatus, Kênh bán, Ngành hàng, kèm khoảng ngày. Có nút nhanh: Tất cả, Đơn không huỷ, Đã giao, Chỉ đơn huỷ. |
| Giao diện | Kiểu “CEO Cockpit”: thanh menu chia nhóm, ô tìm kiếm (Ctrl K), 5 tab (Tổng quan · Insight & đề xuất · Sản phẩm · Kênh & khách hàng · Đơn hàng & huỷ), lời chào có tên shop sửa được, chip bối cảnh |
| KPI | 4 thẻ màu: GMV, GMV hợp lệ, số đơn, tỷ lệ huỷ, kèm % thay đổi (so với kỳ liền trước cùng số ngày; ẩn nếu file không có dữ liệu kỳ trước) và đường xu hướng. Sức khoẻ vận hành, Top SKU trọng điểm, KPI mục tiêu (sửa trực tiếp, trình duyệt tự nhớ) |
| So sánh kỳ | So 2 khoảng thời gian: theo Ngày (kèm diễn biến theo giờ), Tuần, Tháng hoặc Tuỳ chọn (kỳ liền trước, lùi 7 ngày, cùng kỳ tháng trước). Mọi số liệu chỉ tính trong đúng 2 khoảng đã chọn: 8 thẻ so sánh, biểu đồ chồng 2 kỳ, phân tách GMV thay đổi do số đơn / do AOV, bảng SKU và kênh tăng giảm. Cảnh báo khi kỳ nào thiếu dữ liệu trong file. Muốn so với tháng trước: tải cùng lúc file của cả 2 tháng |
| Biểu đồ | GMV và số đơn theo ngày, cơ cấu trạng thái, giờ vàng, thứ trong tuần, top SKU, kênh bán, top creator, từ giá gốc đến GMV, lý do huỷ, phương thức thanh toán, khu vực |
| Bảng | Tổng hợp theo Seller SKU (sắp xếp được, tải CSV), danh sách đơn mới nhất |
| Insight | Tab **Việc cần làm**: danh sách việc xếp theo mức ưu tiên (cao, vừa, nên làm), cùng mức thì việc liên quan nhiều GMV hơn lên trước, bấm vào để xem chi tiết và KPI. Tab **Nhận định chi tiết**: các nhận định gom theo Rủi ro, Cần chú ý, Tốt, Nhận định, mỗi dòng mở ra được. |
| Khác | Sáng/tối (nhớ lựa chọn), In/PDF, giao diện điện thoại |

## Cách tính

- **Số đơn** = số mã đơn (Order ID) không trùng. Đây là kiểu COUNTIFS theo Seller SKU: mỗi đơn tính một lần cho mỗi SKU.
- **GMV** = doanh số dòng SKU sau trợ giá, chưa gồm phí ship. TikTok: `SKU Subtotal After Discount`. Shopee: `Tổng số tiền Người mua thanh toán` của từng dòng (giá ưu đãi × số lượng). Voucher theo đơn của Shopee hiện riêng trong biểu đồ “Từ giá gốc đến tiền khách trả”.
- **Quà tặng** (dòng 0 ₫, ví dụ “[Quà tặng] …”) không tính vào SKU, số lượng bán và mức giảm giá.
- **GMV hợp lệ** = GMV của các đơn không bị huỷ.
- **Tỷ lệ huỷ** và **Insight** tính trên mọi trạng thái, có áp bộ lọc kênh, ngành hàng và ngày (không áp bộ lọc trạng thái, vì như vậy mới đo được huỷ đơn).

## Chạy thử trên máy

Cách nhanh nhất là mở file `index.html` bằng Chrome, Edge hoặc Safari.

Hoặc chạy một server nhỏ:

```bash
cd order-insight
python3 -m http.server 8080
# mở http://localhost:8080
```

## Deploy lên web (chọn 1 cách)

### 1. Netlify Drop: nhanh nhất, không cần tài khoản Git
1. Vào https://app.netlify.com/drop
2. Kéo **cả thư mục** `order-insight` vào trang.
3. Netlify cấp một link dạng `https://ten-ngau-nhien.netlify.app`. Có thể đổi tên trong *Site settings*.

### 2. Vercel
```bash
npm i -g vercel
cd order-insight
vercel        # chọn mặc định: Framework = Other, Output = ./
vercel --prod
```
Hoặc đẩy thư mục lên GitHub rồi bấm *Import Project* trên vercel.com.

### 3. GitHub Pages
1. Tạo repo mới và đẩy toàn bộ thư mục lên nhánh `main`.
2. Vào *Settings → Pages → Build and deployment*, chọn *Deploy from a branch*, nhánh `main`, thư mục `/ (root)`.
3. Sau 1–2 phút trang có tại `https://<tên>.github.io/<repo>/`.

### 4. Cloudflare Pages
Vào *Workers & Pages → Create → Pages → Upload assets* rồi kéo thư mục vào.

> Không có bước build. Thư mục này chính là website.

## Cấu trúc thư mục

```
order-insight/
├── index.html          # giao diện
├── style.css       # giao diện + biến màu sáng/tối
├── js/
│   ├── utils.js        # định dạng số, ngày, chuẩn hoá chữ
│   ├── parser.js       # đọc file, tìm tiêu đề, ghép cột (FIELDS)
│   ├── metrics.js      # tính số liệu theo bộ lọc
│   ├── insights.js     # quy tắc insight & đề xuất (CONFIG)
│   ├── charts.js       # biểu đồ SVG
│   └── app.js          # điều khiển giao diện
└── xlsx.full.min.js   # SheetJS 0.20.3 (đọc Excel), giấy phép Apache-2.0
```

## Tuỳ chỉnh

**Thêm tên cột mới (khi sàn đổi file xuất):** mở `parser.js`, thêm tên cột (viết **không dấu, chữ thường**) vào danh sách `tiktok`, `shopee` hoặc `common` của trường tương ứng trong `FIELDS`. Ví dụ:

```js
{ key: 'gmv', ..., tiktok: ['sku subtotal after discount'], shopee: ['tong so tien nguoi mua thanh toan', 'doanh thu'] },
```

**Thêm sàn mới (Lazada…):** thêm một mục vào `PLATFORMS` trong `parser.js`, thêm nút chọn trong `index.html` (khối `.platforms`) và thêm tên cột của sàn đó vào `FIELDS`.

**Chỉnh ngưỡng insight cho hợp ngành hàng:** mở `insights.js`, sửa `CONFIG`:

```js
cancelWarn: 0.12,     // tỷ lệ huỷ ≥ 12% → "Cần chú ý"
cancelBad: 0.25,      // ≥ 25% → "Rủi ro"
heroShare: 0.5,       // SKU #1 ≥ 50% GMV → cảnh báo phụ thuộc
sellerDiscWarn: 0.15, // giảm giá shop ≥ 15% giá gốc → cảnh báo biên lợi nhuận
...
```

**Đổi màu thương hiệu:** sửa các biến `--indigo`, `--blue`… trong `style.css` (có một bộ cho sáng và một bộ cho tối).

## Lưu ý

- Insight được tạo tự động theo quy tắc, dùng làm gợi ý để thảo luận. Nên đối chiếu thêm với chi phí, tồn kho và lịch campaign trước khi ra quyết định.
- Font *Be Vietnam Pro* tải từ Google Fonts. Khi không có mạng, app tự dùng font hệ thống.
- Shopee và TikTok thỉnh thoảng đổi tên cột trong file xuất. Nếu app báo thiếu cột, dùng hộp **Ghép cột** để chọn tay, hoặc thêm tên cột mới vào `parser.js`.
