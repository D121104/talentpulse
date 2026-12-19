Kịch bản chuẩn của chức năng:

Use case
Tạo CV bằng AI từ hồ sơ nghề nghiệp.
Actor
Ứng viên.
Tiền điều kiện
Ứng viên đã đăng nhập, đã lưu hồ sơ nghề nghiệp, đã đồng ý cho AI xử lý dữ liệu để tạo CV và chưa đạt giới hạn số CV của tài khoản.
Hậu điều kiện
CV mới được lưu vào danh sách CV của ứng viên sau khi ứng viên rà soát và nhấn Lưu CV. Hồ sơ nghề nghiệp dùng làm nguồn không thay đổi.
Kịch bản chính

1. Ứng viên mở mục Hồ sơ nghề nghiệp từ trang Quản lý CV.
2. Hệ thống hiển thị hồ sơ đã lưu và mục Tạo CV AI từ hồ sơ này, gồm ô chọn Mẫu CV, ô Mã công việc (tùy chọn) và phần chọn Ngôn ngữ CV.

3. Ứng viên chọn mẫu Cổ điển chuyên nghiệp, chọn Tiếng Việt, để trống Mã công việc và nhấn Tạo CV AI · Tiếng Việt.
4. Hệ thống thông báo đã tiếp nhận yêu cầu, mở trình chỉnh sửa CV và hiển thị trạng thái đang tạo bản nháp.

5. Hệ thống hiển thị bản nháp theo mẫu và ngôn ngữ đã chọn sau khi xử lý xong. Bản nháp chưa được lưu thành nội dung CV chính thức.
6. Ứng viên rà soát bản nháp, chỉnh sửa phần giới thiệu và nhấn Lưu CV.
7. Hệ thống lưu nội dung đã duyệt, chuyển về trang Quản lý CV và hiển thị thông báo Đã cập nhật CV. CV vừa lưu có trong danh sách.

Ngoại lệ
8. Nếu hồ sơ nghề nghiệp chưa có dữ liệu để tạo CV, hệ thống vô hiệu hóa nút Tạo CV AI và yêu cầu bổ sung thông tin cơ bản.
9. Nếu quyền xử lý dữ liệu để tạo CV không còn hiệu lực hoặc tài khoản đã đạt giới hạn số CV, hệ thống từ chối yêu cầu và thông báo không thể tạo CV AI.
10. Nếu tác vụ tạo bản nháp thất bại, hệ thống thông báo không thể tạo bản nháp; không có bản nháp hoàn tất để ứng viên duyệt lưu.
