# Kịch bản tuần tự Client: Ứng viên nộp hồ sơ, theo dõi trạng thái & vào phỏng vấn

Sơ đồ tham chiếu: [seq-candidate-apply-client.xml](./seq-candidate-apply-client.xml)
Cơ sở Detailed Class: [detailed-class-candidate-apply.xml](./detailed-class-candidate-apply.xml)

Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `66`).

1. Ứng viên truy cập trang chi tiết việc làm JobDetailPage.tsx.
2. Lớp JobDetailPage.tsx gọi hàm loadApplicantStatus() để kiểm tra trạng thái ứng tuyển của người dùng.
3. Lớp JobDetailPage.tsx gọi tới applicationsApi để lấy danh sách đơn ứng tuyển đã nộp.
4. Lớp applicationsApi gọi hàm mine(accessToken) truy vấn danh sách đơn ứng tuyển của ứng viên.
5. Lớp applicationsApi gửi yêu cầu GET /applications/my-applications tới Server.
6. Server trả danh sách đơn ứng tuyển đã nộp về cho applicationsApi.
7. Lớp applicationsApi trả dữ liệu kiểm tra về để JobDetailPage.tsx cập nhật trạng thái nút ứng tuyển.
8. Lớp JobDetailPage.tsx hiển thị thông tin chi tiết việc làm và nút Ứng tuyển ngay cho Ứng viên.
9. Ứng viên nhấn nút Ứng tuyển ngay trên giao diện JobDetailPage.tsx.
10. Lớp JobDetailPage.tsx mở hộp thoại ứng tuyển JobApplyModal.tsx.
11. Lớp JobApplyModal.tsx gọi hàm loadUserCvs() để nạp danh sách CV của ứng viên.
12. Lớp JobApplyModal.tsx gọi tới lớp cvApi để lấy danh sách CV tải lên và CV trực tuyến.
13. Lớp cvApi gọi hàm findUserCvs(accessToken) truy vấn các tệp CV đã tải lên.
14. Lớp cvApi gửi yêu cầu GET /user-cvs tới Server.
15. Server trả danh sách UserCV về cho cvApi.
16. Lớp cvApi gọi tiếp hàm findOnlineCvs(accessToken) truy vấn các CV trực tuyến đã tạo.
17. Lớp cvApi gửi yêu cầu GET /online-cvs tới Server.
18. Server trả danh sách OnlineCV về cho cvApi.
19. Lớp cvApi trả toàn bộ danh sách CV về cho JobApplyModal.tsx.
20. Lớp JobApplyModal.tsx hiển thị giao diện chọn CV sẵn có và nhập thư giới thiệu cho Ứng viên.
21. Ứng viên chọn CV ứng tuyển, nhập thư giới thiệu và nhấn nút Nộp hồ sơ.
22. Lớp JobApplyModal.tsx gọi hàm handleSubmit() kiểm tra thông tin hợp lệ và khởi tạo yêu cầu nộp đơn.
23. Lớp JobApplyModal.tsx chuyển dữ liệu biểu mẫu sang lớp DTO CreateApplicationInput.
24. Lớp CreateApplicationInput đóng gói cvId, jobId, companyId và coverLetter.
25. Lớp CreateApplicationInput trả payload ứng tuyển hợp lệ về cho JobApplyModal.tsx.
26. Lớp JobApplyModal.tsx gọi tới applicationsApi và truyền payload CreateApplicationInput.
27. Lớp applicationsApi gọi hàm create(input, accessToken) gửi yêu cầu tạo đơn ứng tuyển.
28. Lớp applicationsApi gửi yêu cầu POST /applications tới Server.
29. Server trả kết quả tạo đơn ứng tuyển thành công về cho applicationsApi.
30. Lớp applicationsApi trả kết quả nộp hồ sơ về cho JobApplyModal.tsx.
31. Lớp JobApplyModal.tsx hiển thị thông báo nộp hồ sơ thành công và đóng hộp thoại.
32. Ứng viên truy cập trang lịch sử việc làm đã ứng tuyển AppliedJobsPage.tsx.
33. Lớp AppliedJobsPage.tsx gọi hàm fetchData() tải danh sách hồ sơ đã nộp và lịch phỏng vấn liên kết.
34. Lớp AppliedJobsPage.tsx gọi tới applicationsApi để lấy danh sách hồ sơ đã ứng tuyển.
35. Lớp applicationsApi gọi hàm mine(accessToken) truy vấn danh sách hồ sơ của ứng viên.
36. Lớp applicationsApi gửi yêu cầu GET /applications/my-applications tới Server.
37. Server trả danh sách hồ sơ đã nộp (bao gồm đơn đang ở trạng thái INTERVIEWING) về cho applicationsApi.
38. Lớp applicationsApi ánh xạ dữ liệu hồ sơ sang lớp DTO AppliedJobItem để chuẩn hóa.
39. Lớp AppliedJobItem đóng gói trạng thái INTERVIEWING, version, lịch sử xử lý, điểm AI và CV đính kèm.
40. Lớp AppliedJobItem trả danh sách đối tượng AppliedJobItem về cho applicationsApi.
41. Lớp applicationsApi trả danh sách hồ sơ ứng tuyển về cho AppliedJobsPage.tsx.
42. Lớp AppliedJobsPage.tsx gọi tới employerApi để lấy thông tin lịch phỏng vấn của đơn ứng tuyển.
43. Lớp employerApi gọi hàm getInterviews() truy vấn các vòng phỏng vấn của ứng viên.
44. Lớp employerApi gửi yêu cầu GET /interviews tới Server.
45. Server trả danh sách vòng phỏng vấn đang chờ xác nhận về cho employerApi.
46. Lớp employerApi chuyển dữ liệu lịch phỏng vấn sang lớp DTO InterviewRoundItem.
47. Lớp InterviewRoundItem chuyển danh sách người tham gia sang lớp DTO InterviewParticipantItem.
48. Lớp InterviewParticipantItem đóng gói mã người dùng, vai trò và thông tin thành viên tham dự.
49. Lớp InterviewParticipantItem trả danh sách thành viên về cho InterviewRoundItem.
50. Lớp InterviewRoundItem đóng gói thời gian, mã phòng họp roomId và trạng thái PENDING_CONFIRMATION.
51. Lớp InterviewRoundItem trả danh sách vòng phỏng vấn đã chuẩn hóa về cho employerApi.
52. Lớp employerApi trả danh sách lịch phỏng vấn về cho AppliedJobsPage.tsx.
53. Lớp AppliedJobsPage.tsx hiển thị hồ sơ trạng thái Phỏng vấn cùng thông báo mời xác nhận tham gia cho Ứng viên.
54. Ứng viên nhấn nút Đồng ý tham gia trên banner lịch phỏng vấn.
55. Lớp AppliedJobsPage.tsx gọi hàm handleConfirmInterview(roundId) gửi xác nhận tham dự.
56. Lớp AppliedJobsPage.tsx gọi tới employerApi truyền action CONFIRM.
57. Lớp employerApi gọi hàm confirmInterview(roundId, { action: 'CONFIRM' }, accessToken).
58. Lớp employerApi gửi yêu cầu POST /interviews/:id/confirm tới Server.
59. Server trả thông tin vòng phỏng vấn đã chuyển trạng thái CONFIRMED về cho employerApi.
60. Lớp employerApi cập nhật dữ liệu vòng phỏng vấn qua DTO InterviewRoundItem.
61. Lớp InterviewRoundItem đóng gói trạng thái CONFIRMED, confirmedAt và roomId phòng họp trực tuyến.
62. Lớp InterviewRoundItem trả đối tượng vòng phỏng vấn đã xác nhận về cho employerApi.
63. Lớp employerApi trả kết quả xác nhận lịch phỏng vấn về cho AppliedJobsPage.tsx.
64. Lớp AppliedJobsPage.tsx cập nhật trạng thái Đã xác nhận và hiển thị nút Vào phòng phỏng vấn.
65. Ứng viên nhấn nút Vào phòng phỏng vấn trên thẻ lịch phỏng vấn đã xác nhận.
66. Lớp AppliedJobsPage.tsx điều hướng trình duyệt sang trang phòng phỏng vấn trực tuyến (/interview-room/:roomId).
