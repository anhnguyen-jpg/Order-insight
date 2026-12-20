# Order Insight — bản nâng cấp

Mở `index.html` bằng Chrome, Edge hoặc Safari. Giữ các file trong cùng thư mục.

## Thay đổi

- Ghép cột riêng từng file. Nếu file thứ hai thiếu cột, hộp Ghép cột sẽ chọn đúng file đó; có thể chuyển file để kiểm tra.
- Sau khi gộp dòng trùng, voucher shop/sàn chỉ tính một lần theo mã đơn. Giá trị có dữ liệu ở file sau được ưu tiên, kể cả 0; ô trống không ghi đè giá trị đã đọc.
- Bảng “Kiểm tra dữ liệu” hiển thị số file, đơn, dòng sau gộp, dòng trùng đã thay, dòng bị bỏ, dòng thiếu/ngày lỗi, thiếu giờ và thiếu mã SKU. Bấm tiêu đề để thu gọn.
- Dòng thiếu ngày hoặc ngày không hợp lệ bị loại khi bấm Áp dụng khoảng ngày. Bỏ bộ lọc ngày sẽ tính lại các dòng đó trong KPI tổng.
- Dữ liệu chỉ có ngày không được gán giờ 00:00. Ô Excel có định dạng giờ và giá trị 00:00 vẫn được tính là nửa đêm. Serial Excel dạng số nguyên không có định dạng ngày/giờ được coi là chưa rõ giờ.
- Chọn so sánh với kỳ liền trước cùng số ngày, hai nửa khoảng đang xem, hoặc không so sánh. Hai kỳ có ngày bắt đầu/kết thúc rõ ràng. Ngày giữa bị bỏ khi chia khoảng lẻ thành hai nửa.
- Chỉ hiện % khi khoảng ngày dữ liệu bao phủ kỳ so sánh. Ngày không có đơn nằm trong khoảng dữ liệu được giả định là 0; web chưa xác minh được file xuất có đầy đủ mọi ngày hay không.
- Tìm kiếm được ghi rõ là tìm trong bảng. Nhãn GMV không huỷ và phạm vi “mọi trạng thái” được làm rõ.

## Cách dùng kỳ so sánh

Nạp file bao gồm cả kỳ hiện tại và kỳ trước. Ví dụ: nạp dữ liệu 01–14/12, chọn ngày 08–14/12 rồi bấm Áp dụng. Web so sánh với 01–07/12. Nếu chọn toàn bộ 01–14/12, cần có thêm dữ liệu 17–30/11 để so sánh kỳ liền trước.

## Lưu ý đối chiếu

- File được gộp theo thứ tự trong bảng kiểm tra, không tự suy ra file nào được xuất mới hơn.
- Khoá loại trùng vẫn là mã đơn + SKU + phân loại + thứ tự xuất hiện trong file. Khi cùng một đơn/SKU có nhiều dòng giống nhau, nên đối chiếu file gốc.
- Tổng số đơn và GMV chưa được đối chiếu bằng dữ liệu shop thật. Nên thử một khoảng nhỏ và so với báo cáo sàn trước khi dùng báo cáo chính thức.

## Kiểm tra dành cho người bảo trì

Chạy `node tests/regression.cjs` để kiểm tra voucher, ghép cột, ngày giờ, bộ lọc và kỳ so sánh.
