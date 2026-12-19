Kịch bản chuẩn của chức năng:

Use case
Xét duyệt hồ sơ và lịch phỏng vấn.
Actor
Nhà tuyển dụng.
Tiền điều kiện
Nhà tuyển dụng đã đăng nhập thành công vào trang quản trị và có hồ sơ ứng viên mới nộp.
Hậu điều kiện
Nhà tuyển dụng chuyển hồ sơ sang vòng phỏng vấn, tạo lịch phỏng vấn mới và gửi lời mời vào phòng trực tuyến thành công.
Kịch bản chính

1. Nhà tuyển dụng truy cập bảng điều khiển và chọn mục Quản lý CV & Ứng viên trên giao diện.
2. Hệ thống hiển thị danh sách hồ sơ ứng viên với ô tìm kiếm, bộ lọc vị trí, bộ lọc trạng thái, cột điểm AI Matching + nút Xuất danh sách đã tải.

3. Nhà tuyển dụng click vào dòng hồ sơ của ứng viên Nguyễn Văn Talent.
4. Hệ thống mở hộp thoại chi tiết hồ sơ với thông tin ứng viên, độ phù hợp theo AI chấm, thư giới thiệu, khung xem CV, ô chọn trạng thái + nút Mời phỏng vấn.

5. Nhà tuyển dụng chọn trạng thái Phỏng vấn tại ô chọn trạng thái.
6. Hệ thống hiển thị hộp thoại Chuyển sang giai đoạn Phỏng vấn với ô tick gửi email, ô Tiêu đề email, ô Nội dung email soạn sẵn, ô Ghi chú nội bộ + nút Xác nhận chuyển trạng thái.

7. Nhà tuyển dụng giữ nguyên nội dung email soạn sẵn, nhập Ghi chú nội bộ là "Chuyển sang giai đoạn phỏng vấn" + click nút Xác nhận chuyển trạng thái.
8. Hệ thống đóng hộp thoại, đổi trạng thái hồ sơ trên bảng thành Phỏng vấn và hiển thị thông báo cập nhật thành công.

9. Nhà tuyển dụng click nút Xuất danh sách đã tải (CSV) trên thanh công cụ.
10. Hệ thống tải về tệp danh sách ứng viên CSV và hiển thị thông báo xuất thành công.

11. Nhà tuyển dụng chọn mục Lịch phỏng vấn trên thanh điều hướng bên trái.
12. Hệ thống hiển thị giao diện lịch phỏng vấn dạng ma trận tuần từ Thứ 2 đến Chủ Nhật + nút Lên lịch phỏng vấn mới.

13. Nhà tuyển dụng click nút Lên lịch phỏng vấn mới.
14. Hệ thống hiển thị hộp thoại Lên lịch phỏng vấn mới với ô Chọn ứng viên, Tiêu đề buổi phỏng vấn, Loại vòng phỏng vấn, Ngày phỏng vấn, Giờ bắt đầu, Giờ kết thúc, Hình thức phỏng vấn, HR tham gia phỏng vấn, Ghi chú nội bộ + nút Xác nhận tạo lịch.

15. Nhà tuyển dụng chọn ứng viên Nguyễn Văn Talent, nhập Tiêu đề là "Phỏng vấn kỹ thuật Backend Vòng 1", chọn Loại vòng Kỹ thuật / Chuyên môn, nhập thời gian 09:00 - 10:00, chọn Phỏng vấn trực tuyến, nhập Ghi chú là "Kiểm tra NestJS" + click nút Xác nhận tạo lịch.

16. Hệ thống đóng hộp thoại, hiển thị thẻ lịch mới trạng thái Chờ ứng viên xác nhận trên khung giờ đã chọn và thông báo tạo lịch thành công.

17. Nhà tuyển dụng click vào thẻ lịch phỏng vấn trên ma trận.
18. Hệ thống hiển thị hộp thoại chi tiết vòng phỏng vấn với thông tin buổi phỏng vấn + nút Gửi lời mời trực tuyến ngay.

19. Nhà tuyển dụng click nút Gửi lời mời trực tuyến ngay.
20. Hệ thống hiển thị thông báo đã gửi lời mời tham gia phòng phỏng vấn trực tuyến.
    Ngoại lệ
21. Hệ thống báo chưa nhập đủ tiêu đề hoặc nội dung email, hoặc báo cập nhật trạng thái thất bại.
22. Nút Xuất danh sách đã tải (CSV) bị vô hiệu hóa nếu tài khoản chưa có quyền xuất báo cáo.
23. Hệ thống báo thời gian không hợp lệ (ở quá khứ hoặc dưới 60 phút) hoặc trùng khung giờ với lịch khác.
24. Hệ thống báo không thể gửi lời mời trực tuyến nếu chưa đến khung giờ hẹn.
