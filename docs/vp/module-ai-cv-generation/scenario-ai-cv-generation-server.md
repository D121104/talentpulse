# Tạo CV bằng AI: phía server

Sơ đồ tham chiếu: [seq-ai-cv-generation-server.xml](./seq-ai-cv-generation-server.xml)
Cơ sở Detailed Class: [class-ai-cv-generation.xml](./class-ai-cv-generation.xml)

Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `55`).

1. Client gửi một trong hai endpoint tạo CV bất đồng bộ; controller xác thực và nhận DTO tương ứng.
2. Controller chuyển DTO và Idempotency-Key cho dịch vụ tạo CV.
3. Dịch vụ kiểm tra consent AI trước khi xếp hàng.
4. Dịch vụ consent trả kết quả; sơ đồ tiếp tục theo nhánh consent còn hiệu lực.
5. Dịch vụ lưu trạng thái QUEUED trên CV hiện có hoặc trên CV tạm tạo từ hồ sơ nghề nghiệp.
6. TypeORM trả kết quả lưu mã tác vụ và thông tin nguồn.
7. Dịch vụ gửi dữ liệu tác vụ vào hàng đợi Bull online-cv-generation.
8. Bull xác nhận tác vụ đã được xếp hàng.
9. Dịch vụ trả mã CV và mã tác vụ cho controller.
10. Client nhận phản hồi mà không phải chờ AI tạo bản nháp.
11. Bull phân phối tác vụ cho processor nền, độc lập với thời điểm gửi phản hồi HTTP.
12. Processor chuyển CvGenerationJobData cho OnlineCVsService.
13. Dịch vụ gọi worker và cung cấp callback xử lý từng nguồn CV.
14. Worker kiểm tra lại consent cùng các điều kiện dữ liệu nguồn trước khi gọi AI.
15. Nhánh thành công tiếp tục khi consent và dữ liệu nguồn vẫn hợp lệ.
16. Worker yêu cầu cập nhật trạng thái RUNNING.
17. Dịch vụ trạng thái ghi trạng thái mới nếu tác vụ vẫn hợp lệ.
18. TypeORM trả kết quả cập nhật.
19. Worker chỉ chạy callback tạo CV nếu cập nhật đã thành công.
20. Worker gọi callback generate hoặc generateFromCareerProfile; OnlineCVsService chuẩn bị CvDraftRequest rồi gọi generateCvDraftReview.
21. AiServiceClient gửi yêu cầu qua AiServiceTransport, với tùy chọn trả thông tin duyệt.
22. FastAPI xác thực schema rồi gọi agent.
23. Agent yêu cầu đầu ra có cấu trúc CvGenerationContent; bước gọi provider được gộp trong runtime.
24. Runtime trả kết quả để agent dựng bản nháp và metadata duyệt.
25. Agent trả nội dung bản nháp và dữ liệu rà soát.
26. Router trả bản nháp và review metadata.
27. AiServiceClient kiểm tra phản hồi trước khi trả vào callback tạo CV.
28. Callback của OnlineCVsService lưu bản nháp PENDING; chưa ghi đè nội dung CV đã lưu.
29. TypeORM xác nhận đã lưu bản nháp chờ duyệt.
30. Worker kết thúc xử lý; kết quả thành công có thể là COMPLETE hoặc DEGRADED tùy cảnh báo.
31. Dịch vụ trạng thái kết thúc xử lý lần gọi.
32. Worker trả điều khiển về OnlineCVsService.
33. Processor hoàn tất xử lý tác vụ nền.
34. Client có thể hỏi trạng thái từ sau HTTP 202; sơ đồ đặt phần thăm dò tại đây để tách khỏi xử lý nền.
35. Controller yêu cầu trạng thái tác vụ thuộc ứng viên.
36. OnlineCVsService yêu cầu trạng thái và dữ liệu CV liên quan.
37. Dịch vụ trạng thái đọc CV thuộc người yêu cầu.
38. TypeORM trả CV và metadata của tác vụ.
39. Dịch vụ trạng thái trả kết quả cho OnlineCVsService.
40. Dịch vụ tạo dữ liệu phản hồi; nếu có bản nháp chờ duyệt thì kèm nội dung và mã băm.
41. Client nhận trạng thái và tiếp tục thăm dò nếu chưa kết thúc.
42. Client gửi UpdateOnlineCVDto cùng generationApproval sau khi ứng viên chọn lưu.
43. Controller chuyển yêu cầu sang OnlineCVsService.
44. Dịch vụ kiểm tra quyền, consent, phiên bản nội dung, mã tác vụ và mã băm trước khi ghi CV trong giao dịch.
45. TypeORM trả CV đã ghi thành công.
46. Dịch vụ trả CV đã duyệt.
47. Controller trả CV đã lưu về trình chỉnh sửa.
48. Client yêu cầu bỏ bản nháp thay vì lưu.
49. Controller chuyển mã CV và mã tác vụ cho OnlineCVsService.
50. Dịch vụ chuyển yêu cầu cho OnlineCvDraftLifecycleService.
51. Dịch vụ vòng đời xóa bản nháp đang chờ, không đổi nội dung CV chính.
52. TypeORM trả kết quả cập nhật.
53. Dịch vụ vòng đời xác nhận hoàn tất.
54. OnlineCVsService trả điều khiển về controller.
55. Controller xác nhận đã bỏ bản nháp.
