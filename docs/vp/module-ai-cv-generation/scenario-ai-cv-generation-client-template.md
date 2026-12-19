# Tạo CV bằng AI: bản Client theo mẫu Candidate Apply

Sơ đồ tham chiếu: [seq-ai-cv-generation-client-template.xml](./seq-ai-cv-generation-client-template.xml)
Cơ sở Detailed Class: [class-ai-cv-generation.xml](./class-ai-cv-generation.xml)

Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `59`).

1. Ứng viên mở thẻ quyền tạo CV bằng AI trên trang MyCV.
2. Thẻ dùng aiCvConsentApi trong cvApi.ts để tải chính sách và quyền hiện tại song song.
3. API gửi hai yêu cầu GET cho phạm vi cv_generation.
4. Máy chủ trả chính sách đang áp dụng và quyền hiện tại.
5. Thẻ nhận dữ liệu để hiển thị nút cấp hoặc thu hồi quyền.
6. Ứng viên thấy trạng thái quyền hiện tại.
7. Ứng viên chọn cấp hoặc thu hồi quyền tạo CV bằng AI.
8. Thẻ kiểm tra chính sách rồi chọn thao tác cấp hoặc thu hồi theo trạng thái hiện tại.
9. Thẻ chuyển chính sách cho aiCvConsentApi trong cvApi.ts.
10. API gửi yêu cầu cập nhật quyền cho phạm vi cv_generation.
11. Máy chủ trả trạng thái quyền mới.
12. Thẻ nhận trạng thái mới.
13. Thẻ cập nhật nút và trạng thái quyền hiển thị cho ứng viên.
14. Ứng viên chọn tạo CV từ hồ sơ nghề nghiệp.
15. Trang hồ sơ xử lý thao tác tạo CV.
16. Trang hồ sơ tạo payload từ mẫu, ngôn ngữ và phiên bản hồ sơ.
17. Lifeline DTO biểu diễn dữ liệu được tạo hoặc đọc, không phải lời gọi runtime.
18. Trang hồ sơ gửi GenerateCareerProfileCvRequest gồm mẫu, ngôn ngữ và phiên bản hồ sơ.
19. API gửi yêu cầu kèm Idempotency-Key.
20. NestJS trả mã CV và mã tác vụ.
21. API sử dụng kiểu phản hồi chứa mã CV và mã tác vụ.
22. Lifeline DTO biểu diễn dữ liệu được tạo hoặc đọc, không phải lời gọi runtime.
23. careerProfileApi trả GenerateOnlineCVJobAcceptedResponse.
24. Trang hồ sơ chuyển ứng viên sang trình chỉnh sửa, kèm mã tác vụ trên URL.
25. Ứng viên chọn tạo lại nội dung từ CV đang mở.
26. Trình chỉnh sửa xử lý thao tác tạo lại bằng AI.
27. Trình chỉnh sửa tạo payload yêu cầu sinh lại nội dung CV.
28. Lifeline DTO biểu diễn dữ liệu được tạo hoặc đọc, không phải lời gọi runtime.
29. Trình chỉnh sửa gửi GenerateOnlineCVJobRequest.
30. API gửi yêu cầu cho CV hiện có kèm Idempotency-Key.
31. NestJS xác nhận đã nhận yêu cầu và trả mã tác vụ.
32. API sử dụng kiểu phản hồi xác nhận tác vụ đã được tiếp nhận.
33. Lifeline DTO biểu diễn dữ liệu được tạo hoặc đọc, không phải lời gọi runtime.
34. cvApi trả GenerateOnlineCVJobAcceptedResponse.
35. Trình chỉnh sửa hiển thị tiến độ tạo CV.
36. Trình chỉnh sửa dùng mã CV và mã tác vụ để thăm dò trạng thái.
37. Trình chỉnh sửa gọi API lấy trạng thái.
38. API gửi yêu cầu lấy trạng thái tác vụ.
39. NestJS trả trạng thái và bản nháp nếu bản nháp đã sẵn sàng để duyệt.
40. API nhận dữ liệu trạng thái theo kiểu phản hồi đã khai báo.
41. Lifeline DTO biểu diễn dữ liệu được tạo hoặc đọc, không phải lời gọi runtime.
42. cvApi trả GenerateOnlineCVJobStatusResponse; trình chỉnh sửa tiếp tục thăm dò khi còn QUEUED hoặc RUNNING.
43. Khi phản hồi có dữ liệu rà soát, trình chỉnh sửa đọc các trường nguồn và mục bị lược bỏ.
44. Lifeline DTO biểu diễn dữ liệu được tạo hoặc đọc, không phải lời gọi runtime.
45. Trình chỉnh sửa hiển thị tiến độ, lỗi hoặc bản nháp kèm thông tin cần rà soát.
46. Ứng viên kiểm tra nội dung và bấm lưu để duyệt bản nháp.
47. Trình chỉnh sửa đưa mã tác vụ và mã băm bản nháp vào dữ liệu lưu.
48. Lifeline DTO biểu diễn dữ liệu được tạo hoặc đọc, không phải lời gọi runtime.
49. Trình chỉnh sửa gửi nội dung đã duyệt kèm GenerationApproval và phiên bản nội dung.
50. API gửi yêu cầu lưu CV.
51. NestJS trả CV đã lưu nếu điều kiện duyệt còn hợp lệ.
52. cvApi trả CV mới cho trình chỉnh sửa.
53. Trình chỉnh sửa hiển thị CV đã lưu.
54. Ứng viên chọn bỏ bản nháp đang chờ duyệt.
55. Trình chỉnh sửa gửi mã CV và mã tác vụ của bản nháp.
56. API yêu cầu bỏ bản nháp.
57. NestJS xác nhận đã xử lý thao tác bỏ bản nháp.
58. cvApi trả kết quả thành công.
59. Trình chỉnh sửa đóng bản nháp, giữ nguyên nội dung CV hiện tại.
