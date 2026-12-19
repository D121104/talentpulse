# Tạo CV bằng AI: phía client

Sơ đồ tham chiếu: [seq-ai-cv-generation-client.xml](./seq-ai-cv-generation-client.xml)
Cơ sở Detailed Class: [class-ai-cv-generation.xml](./class-ai-cv-generation.xml)

Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `30`).

1. Ứng viên chọn tạo CV từ hồ sơ nghề nghiệp.
2. Trang hồ sơ gửi GenerateCareerProfileCvRequest gồm mẫu, ngôn ngữ và phiên bản hồ sơ.
3. API gửi yêu cầu kèm Idempotency-Key.
4. NestJS trả mã CV và mã tác vụ.
5. careerProfileApi trả GenerateOnlineCVJobAcceptedResponse.
6. Trang hồ sơ chuyển ứng viên sang trình chỉnh sửa, kèm mã tác vụ trên URL.
7. Ứng viên chọn tạo lại nội dung từ CV đang mở.
8. Trình chỉnh sửa gửi GenerateOnlineCVJobRequest.
9. API gửi yêu cầu cho CV hiện có kèm Idempotency-Key.
10. NestJS xác nhận đã nhận yêu cầu và trả mã tác vụ.
11. cvApi trả GenerateOnlineCVJobAcceptedResponse.
12. Trình chỉnh sửa hiển thị tiến độ tạo CV.
13. Trình chỉnh sửa dùng mã CV và mã tác vụ để thăm dò trạng thái.
14. Trình chỉnh sửa gọi API lấy trạng thái.
15. API gửi yêu cầu lấy trạng thái tác vụ.
16. NestJS trả trạng thái và bản nháp nếu bản nháp đã sẵn sàng để duyệt.
17. cvApi trả GenerateOnlineCVJobStatusResponse; trình chỉnh sửa tiếp tục thăm dò khi còn QUEUED hoặc RUNNING.
18. Trình chỉnh sửa hiển thị tiến độ, lỗi hoặc bản nháp kèm thông tin cần rà soát.
19. Ứng viên kiểm tra nội dung và bấm lưu để duyệt bản nháp.
20. Trình chỉnh sửa gửi nội dung đã duyệt kèm GenerationApproval và phiên bản nội dung.
21. API gửi yêu cầu lưu CV.
22. NestJS trả CV đã lưu nếu điều kiện duyệt còn hợp lệ.
23. cvApi trả CV mới cho trình chỉnh sửa.
24. Trình chỉnh sửa hiển thị CV đã lưu.
25. Ứng viên chọn bỏ bản nháp đang chờ duyệt.
26. Trình chỉnh sửa gửi mã CV và mã tác vụ của bản nháp.
27. API yêu cầu bỏ bản nháp.
28. NestJS xác nhận đã xử lý thao tác bỏ bản nháp.
29. cvApi trả kết quả thành công.
30. Trình chỉnh sửa đóng bản nháp, giữ nguyên nội dung CV hiện tại.
