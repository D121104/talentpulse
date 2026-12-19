# Kịch bản tuần tự Client: HR xét duyệt hồ sơ và lên lịch phỏng vấn

Sơ đồ tham chiếu: [seq-hr-review-interview-client.xml](./seq-hr-review-interview-client.xml)
Cơ sở Detailed Class: [detailed-class-hr-review-interview.xml](./detailed-class-hr-review-interview.xml)

Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `119`).

1. HR truy cập cổng quản lý tuyển dụng và chọn tab Ứng viên trên EmployerDashboardPage.tsx.
2. Lớp EmployerDashboardPage.tsx gọi hàm handleNavigateTab() chuyển sang tab quản lý ứng viên.
3. Lớp EmployerDashboardPage.tsx khởi chạy thành phần giao diện CandidateManagementTab.tsx.
4. Khi khởi tạo tab, lớp CandidateManagementTab.tsx gọi tới userApi kiểm tra quyền xuất báo cáo CSV.
5. Lớp userApi gửi yêu cầu GET /users/me/entitlements tới Server để lấy thông tin gói quyền hạn.
6. Server trả đối tượng quyền hạn gói (chứa limits.canExportAiScores) về cho userApi.
7. Lớp userApi trả kết quả quyền hạn về để CandidateManagementTab.tsx cập nhật trạng thái canExportAiScores.
8. Lớp CandidateManagementTab.tsx gọi hàm fetchJobs() nạp danh sách tin tuyển dụng phục vụ bộ lọc.
9. Lớp CandidateManagementTab.tsx gọi employerApi.getHrJobs() lấy danh sách tin tuyển dụng của công ty HR.
10. Lớp employerApi gửi yêu cầu GET /jobs/by-hr/all tới Server.
11. Server trả danh sách tin tuyển dụng thuộc công ty về cho employerApi.
12. Lớp employerApi trả danh sách việc làm về cho CandidateManagementTab.tsx.
13. Lớp CandidateManagementTab.tsx gọi hàm fetchApplications() tải danh sách hồ sơ ứng viên theo bộ lọc job/status.
14. Lớp CandidateManagementTab.tsx gọi employerApi (getApplications hoặc getApplicationsByJob) truy vấn danh sách hồ sơ.
15. Lớp employerApi gửi yêu cầu GET /applications (hoặc GET /applications/by-job/:jobId khi lọc theo tin) tới Server.
16. Server trả danh sách bản ghi đơn ứng tuyển thô về cho employerApi.
17. Lớp employerApi chuyển dữ liệu danh sách hồ sơ sang lớp DTO ApplicationItem để chuẩn hóa.
18. Lớp ApplicationItem đóng gói thông tin đơn, trạng thái, version, lịch sử, điểm AI và CV đính kèm.
19. Lớp ApplicationItem trả danh sách đối tượng ApplicationItem đã đóng gói về cho employerApi.
20. Lớp employerApi trả danh sách hồ sơ đã chuẩn hóa về cho CandidateManagementTab.tsx.
21. Lớp CandidateManagementTab.tsx hoàn tất nạp dữ liệu danh sách ứng viên cho EmployerDashboardPage.tsx.
22. Giao diện hiển thị bảng danh sách hồ sơ ứng viên (kèm hồ sơ trạng thái PENDING) và cột điểm AI Matching cho HR.
23. HR nhấn vào dòng hồ sơ ứng viên đang ở trạng thái PENDING để xem chi tiết CV.
24. Lớp CandidateManagementTab.tsx gọi hàm handleViewCv(app) mở hộp thoại xem chi tiết CV.
25. Lớp CandidateManagementTab.tsx gọi employerApi.markApplicationAsViewed() đánh dấu đã xem CV.
26. Lớp employerApi gửi yêu cầu PATCH /applications/:id/view tới Server để chuyển trạng thái sang REVIEWING.
27. Server trả bản ghi đơn đã cập nhật trạng thái REVIEWING và version mới về cho employerApi.
28. Lớp employerApi ánh xạ dữ liệu cập nhật sang ApplicationItem.
29. Lớp ApplicationItem đóng gói trạng thái REVIEWING, lịch sử mới và version của đơn ứng tuyển.
30. Lớp ApplicationItem trả đối tượng đã cập nhật về cho employerApi.
31. Lớp employerApi trả đối tượng ApplicationItem đã xem CV về cho CandidateManagementTab.tsx.
32. Lớp CandidateManagementTab.tsx mở modal chi tiết CV kèm tệp PDF xem trước và cập nhật trạng thái REVIEWING trên bảng.
33. HR chọn trạng thái INTERVIEWING trên danh sách chọn của đơn ứng tuyển.
34. Lớp CandidateManagementTab.tsx gọi handleStatusSelectChange(app, INTERVIEWING) kiểm tra trạng thái đích.
35. Lớp CandidateManagementTab.tsx gọi handleOpenInterview(app) tạo sẵn tiêu đề và nội dung email mời phỏng vấn.
36. Lớp CandidateManagementTab.tsx hiển thị modal xác nhận chuyển vòng phỏng vấn và soạn email cho HR.
37. HR kiểm tra tùy chọn gửi email, tiêu đề, nội dung thông báo và nhấn xác nhận chuyển sang vòng phỏng vấn.
38. Lớp CandidateManagementTab.tsx gọi handleConfirmInterviewStatus() xử lý form xác nhận gửi email.
39. Lớp CandidateManagementTab.tsx gọi handleUpdateStatus() truyền options chứa sendEmail, customEmailSubject và customEmailContent.
40. Lớp CandidateManagementTab.tsx gọi employerApi.updateApplicationStatus() gửi trạng thái INTERVIEWING và cấu hình email.
41. Lớp employerApi gửi yêu cầu PATCH /applications/:id/status tới Server.
42. Server trả thông tin đơn đã chuyển trạng thái INTERVIEWING về cho employerApi.
43. Lớp employerApi trả kết quả cập nhật trạng thái về cho CandidateManagementTab.tsx.
44. Lớp CandidateManagementTab.tsx gọi lại fetchApplications() làm mới danh sách hồ sơ sau khi đổi trạng thái.
45. Lớp CandidateManagementTab.tsx gọi employerApi tải lại danh sách đơn ứng tuyển mới nhất.
46. Lớp employerApi gửi yêu cầu GET /applications (hoặc GET /applications/by-job/:jobId) tới Server.
47. Server trả danh sách đơn ứng tuyển đã cập nhật về cho employerApi.
48. Lớp employerApi cập nhật dữ liệu danh sách qua DTO ApplicationItem.
49. Lớp ApplicationItem đóng gói dữ liệu danh sách hồ sơ mới để hiển thị.
50. Lớp ApplicationItem trả mảng ApplicationItem về cho employerApi.
51. Lớp employerApi trả danh sách đã làm mới về cho CandidateManagementTab.tsx.
52. Lớp CandidateManagementTab.tsx cập nhật bảng trạng thái INTERVIEWING và hiển thị thông báo thành công cho HR.
53. Khi quyền canExportAiScores hợp lệ, HR nhấn nút Xuất CSV trên thanh công cụ quản lý ứng viên.
54. Lớp CandidateManagementTab.tsx gọi handleExportCSV() chuyển đổi danh sách ApplicationItem sang định dạng tệp CSV.
55. Trình duyệt tải xuống tệp báo cáo CSV ứng viên và hiển thị thông báo hoàn tất cho HR.
56. HR chuyển sang tab Lịch phỏng vấn trên giao diện EmployerDashboardPage.tsx.
57. Lớp EmployerDashboardPage.tsx gọi handleNavigateTab() kích hoạt tab lịch phỏng vấn.
58. Lớp EmployerDashboardPage.tsx khởi chạy thành phần InterviewCalendarTab.tsx.
59. Lớp InterviewCalendarTab.tsx gọi fetchCalendar() nạp ma trận lịch phỏng vấn theo startDate và endDate của tuần.
60. Lớp InterviewCalendarTab.tsx gọi employerApi.getCalendarInterviews() lấy các vòng phỏng vấn trong tuần.
61. Lớp employerApi gửi yêu cầu GET /interviews/calendar tới Server.
62. Server trả danh sách vòng phỏng vấn kèm người tham gia trong tuần về cho employerApi.
63. Lớp employerApi chuyển dữ liệu lịch hẹn sang DTO InterviewRoundItem.
64. Lớp InterviewRoundItem đóng gói thông tin vòng phỏng vấn (tiêu đề, thời gian, trạng thái, phòng họp).
65. Lớp InterviewRoundItem phân tách danh sách người tham gia vào DTO InterviewParticipantItem.
66. Lớp InterviewParticipantItem đóng gói userId, vai trò INTERVIEWER/CANDIDATE và thông tin phản hồi.
67. Lớp InterviewParticipantItem trả danh sách người tham gia đã đóng gói về cho InterviewRoundItem.
68. Lớp InterviewRoundItem trả danh sách vòng phỏng vấn hoàn chỉnh về cho employerApi.
69. Lớp employerApi trả dữ liệu lịch phỏng vấn về cho InterviewCalendarTab.tsx.
70. Lớp InterviewCalendarTab.tsx hoàn tất tải ma trận lịch tuần cho EmployerDashboardPage.tsx.
71. Giao diện hiển thị ma trận lịch phỏng vấn theo khung giờ 07:00 - 23:00 cho HR.
72. HR nhấn nút Lên lịch phỏng vấn mới (hoặc chọn ô trống trên lịch) ở InterviewCalendarTab.tsx.
73. Lớp InterviewCalendarTab.tsx gọi handleOpenScheduleModal() mở modal tạo vòng phỏng vấn mới.
74. Lớp InterviewCalendarTab.tsx gọi fetchCandidates() nạp danh sách hồ sơ đủ điều kiện xếp lịch.
75. Lớp InterviewCalendarTab.tsx gọi employerApi.getApplicationsByCompany() lấy danh sách ứng viên thuộc công ty.
76. Lớp employerApi gửi yêu cầu GET /applications tới Server.
77. Server trả danh sách ứng viên công ty về cho employerApi.
78. Lớp employerApi chuẩn hóa danh sách ứng viên qua lớp DTO ApplicationItem.
79. Lớp ApplicationItem đóng gói thông tin ứng viên, vị trí ứng tuyển và trạng thái hồ sơ.
80. Lớp ApplicationItem trả danh sách ứng viên về cho employerApi.
81. Lớp employerApi trả danh sách ứng viên khả dụng (loại WITHDRAWN/REJECTED) về cho InterviewCalendarTab.tsx.
82. Lớp InterviewCalendarTab.tsx hiển thị form chọn ứng viên, thời gian và hình thức phỏng vấn cho HR.
83. HR chọn ứng viên, nhập tiêu đề, loại vòng, ngày giờ (tối thiểu 1 giờ), hình thức trực tuyến và nhấn Xác nhận tạo lịch.
84. Lớp InterviewCalendarTab.tsx gọi handleCreateInterview() kiểm tra thời lượng hợp lệ và xử lý tạo lịch.
85. Lớp InterviewCalendarTab.tsx truyền dữ liệu form sang DTO CreateInterviewRoundPayload.
86. Lớp CreateInterviewRoundPayload đóng gói applicationId, title, roundType, scheduledAt, scheduledEndAt, isOnline, location và sendEmailInvite.
87. Lớp CreateInterviewRoundPayload trả payload hợp lệ về cho InterviewCalendarTab.tsx.
88. Lớp InterviewCalendarTab.tsx gọi employerApi.createInterviewRound() gửi payload lên máy chủ.
89. Lớp employerApi gửi yêu cầu POST /interviews tới Server.
90. Server trả thông tin vòng phỏng vấn vừa tạo (trạng thái PENDING_CONFIRMATION) về cho employerApi.
91. Lớp employerApi chuẩn hóa dữ liệu vòng phỏng vấn trả về bằng DTO InterviewRoundItem.
92. Lớp InterviewRoundItem đóng gói thông tin vòng phỏng vấn mới tạo kèm mã phòng họp.
93. Lớp InterviewRoundItem ánh xạ danh sách thành viên vừa gắn vào DTO InterviewParticipantItem.
94. Lớp InterviewParticipantItem đóng gói thông tin người tham gia (CANDIDATE và INTERVIEWER).
95. Lớp InterviewParticipantItem trả danh sách thành viên về cho InterviewRoundItem.
96. Lớp InterviewRoundItem trả đối tượng vòng phỏng vấn hoàn chỉnh về cho employerApi.
97. Lớp employerApi trả kết quả tạo lịch phỏng vấn về cho InterviewCalendarTab.tsx.
98. Lớp InterviewCalendarTab.tsx gọi lại fetchCalendar() để cập nhật ma trận lịch phỏng vấn tuần.
99. Lớp InterviewCalendarTab.tsx gọi employerApi.getCalendarInterviews() lấy lại danh sách lịch phỏng vấn tuần.
100. Lớp employerApi gửi yêu cầu GET /interviews/calendar tới Server.
101. Server trả danh sách lịch phỏng vấn cập nhật về cho employerApi.
102. Lớp employerApi chuẩn hóa lại danh sách vòng phỏng vấn qua DTO InterviewRoundItem.
103. Lớp InterviewRoundItem đóng gói dữ liệu các vòng phỏng vấn cập nhật trong tuần.
104. Lớp InterviewRoundItem phân tách danh sách người tham gia vào DTO InterviewParticipantItem.
105. Lớp InterviewParticipantItem đóng gói trạng thái và vai trò từng thành viên tham dự.
106. Lớp InterviewParticipantItem trả danh sách thành viên về cho InterviewRoundItem.
107. Lớp InterviewRoundItem trả danh sách vòng phỏng vấn đã cập nhật về cho employerApi.
108. Lớp employerApi trả dữ liệu lịch mới về cho InterviewCalendarTab.tsx.
109. Lớp InterviewCalendarTab.tsx đóng modal, hiển thị lịch mới trên ma trận và báo đã gửi thông báo xác nhận tới ứng viên.
110. HR chọn lịch phỏng vấn trực tuyến vừa tạo và nhấn nút Gửi lời mời trực tuyến ngay.
111. Lớp InterviewCalendarTab.tsx gọi handleSendOnlineInvite(round) kích hoạt lời mời vào phòng phỏng vấn.
112. Lớp InterviewCalendarTab.tsx gọi employerApi.sendOnlineInterviewInvite() gửi lời mời trực tuyến cho vòng phỏng vấn đã chọn.
113. Lớp employerApi gửi yêu cầu POST /interviews/:id/send-online-invite tới Server.
114. Server trả thông tin vòng phỏng vấn đã chuyển trạng thái IN_PROGRESS về cho employerApi.
115. Lớp employerApi cập nhật dữ liệu vòng phỏng vấn qua DTO InterviewRoundItem.
116. Lớp InterviewRoundItem đóng gói trạng thái IN_PROGRESS và liên kết phòng phỏng vấn trực tuyến.
117. Lớp InterviewRoundItem trả đối tượng cập nhật về cho employerApi.
118. Lớp employerApi trả kết quả gửi lời mời trực tuyến về cho InterviewCalendarTab.tsx.
119. Lớp InterviewCalendarTab.tsx cập nhật trạng thái vòng sang Đang diễn ra trực tuyến và hiển thị thông báo cho HR.
