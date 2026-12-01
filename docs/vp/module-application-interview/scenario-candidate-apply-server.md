# Kịch bản tuần tự Server: Ứng viên nộp hồ sơ, chấm điểm AI & xác nhận phỏng vấn

Sơ đồ tham chiếu: [seq-candidate-apply-server.xml](./seq-candidate-apply-server.xml)
Cơ sở Detailed Class: [detailed-class-candidate-apply.xml](./detailed-class-candidate-apply.xml)

Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `166`).

1. Client gửi yêu cầu GET /user-cvs lấy danh sách CV đã tải lên của ứng viên.
2. UserCVsController gọi phương thức findAll(user) xử lý yêu cầu lấy danh sách CV.
3. UserCVsController gọi tới UserCVsService truy vấn dữ liệu CV thuộc tài khoản ứng viên.
4. UserCVsService chạy findByUser(user) tìm các bản ghi CV đã tải lên còn hiệu lực.
5. UserCVsService truy vấn danh sách bản ghi trên lớp UserCV theo userId.
6. Lớp UserCV đóng gói danh sách UserCV[] gồm mã CV, tên tệp và đường dẫn tải về.
7. Lớp UserCV trả danh sách UserCV[] về cho UserCVsService.
8. UserCVsService trả danh sách UserCV[] về cho UserCVsController.
9. UserCVsController trả danh sách UserCV[] về cho Client.
10. Client gửi yêu cầu GET /online-cvs lấy danh sách CV trực tuyến của ứng viên.
11. OnlineCVsController gọi phương thức findAll(user) xử lý yêu cầu lấy CV trực tuyến.
12. OnlineCVsController gọi tới OnlineCVsService truy vấn dữ liệu CV trực tuyến của ứng viên.
13. OnlineCVsService chạy findByUser(user) tìm các bản ghi OnlineCV còn hiệu lực.
14. OnlineCVsService truy vấn danh sách bản ghi trên lớp OnlineCV theo userId.
15. Lớp OnlineCV đóng gói danh sách OnlineCV[] gồm mã CV, tiêu đề và thông tin hồ sơ.
16. Lớp OnlineCV trả danh sách OnlineCV[] về cho OnlineCVsService.
17. OnlineCVsService trả danh sách OnlineCV[] về cho OnlineCVsController.
18. OnlineCVsController trả danh sách OnlineCV[] về cho Client.
19. Client gửi yêu cầu POST /applications kèm dữ liệu ứng tuyển tới ApplicationsController.
20. ApplicationsController gọi phương thức create(dto, user) tiếp nhận yêu cầu ứng tuyển.
21. ApplicationsController chuyển dữ liệu đầu vào sang CreateApplicationDto để ánh xạ và xác thực.
22. CreateApplicationDto đóng gói và kiểm tra hợp lệ cvId, cvSource, jobId, companyId, coverLetter và aiRankingConsent.
23. CreateApplicationDto trả đối tượng DTO hợp lệ về cho ApplicationsController.
24. ApplicationsController gọi tới ApplicationsService thực thi nghiệp vụ tạo đơn ứng tuyển.
25. ApplicationsService chạy create(dto, user) xác thực CV, tin tuyển dụng và lưu đơn ứng tuyển.
26. ApplicationsService gọi tới UserCVsService để kiểm tra CV đã chọn của ứng viên.
27. UserCVsService chạy findOne(cvId, user) xác nhận quyền sở hữu tệp CV.
28. UserCVsService truy vấn bản ghi tương ứng trên lớp UserCV theo cvId và userId.
29. Lớp UserCV đóng gói dữ liệu hồ sơ CV (tiêu đề, kỹ năng, hàm băm và phiên bản nội dung).
30. Lớp UserCV trả bản ghi đã đóng gói về cho UserCVsService.
31. UserCVsService trả đối tượng UserCV về cho ApplicationsService.
32. ApplicationsService gọi tới JobsService kiểm tra thông tin tin tuyển dụng.
33. JobsService chạy findOne(jobId) lấy thông tin công việc đang mở.
34. JobsService truy vấn tin tuyển dụng kèm doanh nghiệp từ lớp Job.
35. Lớp Job đóng gói thông tin công việc (mã công ty, kỹ năng yêu cầu, cấp bậc và hình thức làm việc).
36. Lớp Job trả đối tượng Job về cho JobsService.
37. JobsService trả thông tin tin tuyển dụng kèm companyId chuẩn về cho ApplicationsService.
38. ApplicationsService khởi tạo và lưu đơn ứng tuyển ở trạng thái PENDING xuống bảng applications trong transaction.
39. Lớp Application đóng gói cvId, jobId, companyId, status PENDING, history, lưu vào PostgreSQL và sinh _id.
40. Lớp Application trả bản ghi vừa lưu kèm _id và createdAt về cho ApplicationsService.
41. Trong cùng transaction, ApplicationsService ghi nhận nhật ký đồng thuận AI vào ApplicationAiConsentEvent.
42. Lớp ApplicationAiConsentEvent đóng gói applicationId, consentVersion, policyHash, occurredAt và lưu xuống PostgreSQL.
43. Lớp ApplicationAiConsentEvent trả kết quả lưu sự kiện đồng thuận AI về cho ApplicationsService.
44. ApplicationsService gọi tới CVProcessingService để đưa đơn ứng tuyển vào hàng đợi chấm điểm AI.
45. CVProcessingService gọi enqueueEligibleApplication(applicationId) kiểm tra điều kiện chấm điểm.
46. CVProcessingService kiểm tra trạng thái doanh nghiệp và quyền sử dụng AI trên lớp Company.
47. Lớp Company đóng gói thông tin gói dịch vụ và trạng thái hoạt động của doanh nghiệp.
48. Lớp Company trả thông tin doanh nghiệp về cho CVProcessingService.
49. CVProcessingService khởi tạo và lưu bản ghi kết quả khớp AI trạng thái PENDING trên lớp CVMatchResult.
50. Lớp CVMatchResult đóng gói cvId, jobId, applicationId, status PENDING và ghi xuống PostgreSQL.
51. Lớp CVMatchResult trả bản ghi vừa tạo kèm cvMatchResultId về cho CVProcessingService.
52. CVProcessingService đẩy job process-cv (kèm idempotencyKey) vào hàng đợi BullMQQueue.
53. BullMQQueue xác nhận đã nhận job vào hàng đợi Redis về cho CVProcessingService.
54. CVProcessingService hoàn tất bước đưa vào hàng đợi và trả về cho ApplicationsService.
55. ApplicationsService gọi UsersService lấy danh sách tài khoản HR thuộc doanh nghiệp tuyển dụng.
56. UsersService chạy findAllByCompanyId(companyId) lọc nhân sự phụ trách.
57. UsersService truy vấn danh sách tài khoản HR thuộc công ty từ lớp User.
58. Lớp User đóng gói danh sách mã tài khoản và vai trò HR.
59. Lớp User trả danh sách tài khoản HR về cho UsersService.
60. UsersService trả danh sách HR về cho ApplicationsService.
61. ApplicationsService gọi NotificationsService tạo thông báo hồ sơ ứng tuyển mới gửi HR.
62. NotificationsService thực thi create(notiDto) lưu thông báo và phát realtime.
63. NotificationsService khởi tạo và lưu bản ghi thông báo đơn mới xuống lớp Notification.
64. Lớp Notification đóng gói nội dung thông báo và ghi bản ghi vào bảng notifications.
65. Lớp Notification trả bản ghi vừa lưu về cho NotificationsService.
66. NotificationsService gọi NotificationsGateway đẩy thông báo thời gian thực tới HR.
67. NotificationsGateway gọi sendToUser(hrUserId, 'notification', savedNotification) qua Socket.IO.
68. NotificationsGateway hoàn tất phát sự kiện WebSocket về cho NotificationsService.
69. NotificationsService trả kết quả thông báo về cho ApplicationsService.
70. ApplicationsService trả thông tin {_id, createdAt} của đơn ứng tuyển về cho ApplicationsController.
71. ApplicationsController trả phản hồi HTTP 201 thành công ngay về cho Client.
72. [Luồng chạy nền bất đồng bộ] BullMQQueue phân phối job process-cv tới worker CVProcessingProcessor.
73. CVProcessingProcessor chạy handleProcessCV(job), nạp dữ liệu chuẩn (loadCanonical) và kiểm tra điều kiện isEligible().
74. CVProcessingProcessor đọc dữ liệu CV mới nhất từ lớp UserCV.
75. Lớp UserCV đóng gói nội dung văn bản, kỹ năng và contentVersion.
76. Lớp UserCV trả dữ liệu CV chuẩn về cho CVProcessingProcessor.
77. CVProcessingProcessor đọc dữ liệu tin tuyển dụng mới nhất từ lớp Job.
78. Lớp Job đóng gói kỹ năng yêu cầu, kinh nghiệm, hình thức làm việc và jobSourceVersion.
79. Lớp Job trả thông tin tin tuyển dụng về cho CVProcessingProcessor.
80. CVProcessingProcessor đọc lại bản ghi đơn ứng tuyển để xác nhận trạng thái hợp lệ và đồng thuận AI.
81. Lớp Application đóng gói trạng thái hiện tại và aiRankingConsentGranted.
82. Lớp Application trả thông tin đơn ứng tuyển về cho CVProcessingProcessor.
83. CVProcessingProcessor tạo payload aiRequest() và gọi tới AiServiceClient.
84. AiServiceClient gọi matchCv(request) kèm khóa idempotency và token nội bộ.
85. AiServiceClient gửi yêu cầu HTTP POST /internal/v1/cv/match tới CVAnalysisRouter của AI-Service.
86. CVAnalysisRouter chạy handler match_cv(payload, http_request) trên FastAPI.
87. CVAnalysisRouter kiểm tra và giải mã dữ liệu đầu vào bằng schema MatchRequest.
88. Schema MatchRequest đóng gói và xác thực thông tin ứng viên, tin tuyển dụng và idempotency_key.
89. Schema MatchRequest trả dữ liệu đã xác thực về cho CVAnalysisRouter.
90. CVAnalysisRouter gọi tới MatchService để tính toán độ phù hợp giữa CV và tin tuyển dụng.
91. MatchService chạy match(request) tính _skill_score(), _experience_score(), ngữ nghĩa và _explanation().
92. MatchService gọi SkillNormalizer chuẩn hóa danh sách kỹ năng của CV và tin tuyển dụng.
93. SkillNormalizer thực thi split_skills() và canonical_skill() quy về tên kỹ năng chuẩn.
94. SkillNormalizer trả tập kỹ năng đã chuẩn hóa về cho MatchService.
95. MatchService gọi EmbeddingSemanticScorer tính điểm tương đồng ngữ nghĩa.
96. EmbeddingSemanticScorer chạy score(candidate, job) tính độ tương đồng cosine.
97. EmbeddingSemanticScorer gọi EmbeddingProvider tạo vector nhúng cho nội dung CV và Job.
98. EmbeddingProvider thực thi embed_query(text) gọi mô hình embedding sinh vector biểu diễn.
99. EmbeddingProvider trả mảng vector Float[] về cho EmbeddingSemanticScorer.
100. EmbeddingSemanticScorer trả điểm tương đồng ngữ nghĩa về cho MatchService.
101. MatchService truyền kết quả chấm điểm sang schema MatchResponse để đóng gói.
102. Schema MatchResponse đóng gói overall_score, matched_skills, missing_required_skills và explanation.
103. Schema MatchResponse trả đối tượng kết quả hoàn chỉnh về cho MatchService.
104. MatchService trả MatchResponse về cho CVAnalysisRouter.
105. CVAnalysisRouter trả phản hồi JSON MatchResponse về cho AiServiceClient.
106. AiServiceClient trả đối tượng MatchResponse về cho CVProcessingProcessor.
107. CVProcessingProcessor chuẩn hóa tương thích (compatibility) và lưu điểm khớp vào CVMatchResult.
108. Lớp CVMatchResult cập nhật status COMPLETED, matchScore, matchedSkills, missingSkills, explanation và lưu xuống PostgreSQL.
109. Lớp CVMatchResult trả kết quả lưu hoàn tất và kết thúc phiên xử lý trên CVProcessingProcessor.
110. Client gửi yêu cầu GET /applications/my-applications tới ApplicationsController để lấy lịch sử hồ sơ đã nộp.
111. ApplicationsController gọi phương thức findByUser(user).
112. ApplicationsController gọi tới ApplicationsService truy vấn các đơn ứng tuyển của ứng viên.
113. ApplicationsService thực thi findByUser(user) truy vấn hồ sơ và điểm AI đính kèm.
114. ApplicationsService truy vấn lớp Application lọc theo userId kèm quan hệ cv, company và job.
115. Lớp Application đóng gói danh sách hồ sơ (bao gồm đơn đang ở trạng thái INTERVIEWING).
116. Lớp Application trả danh sách hồ sơ về cho ApplicationsService.
117. ApplicationsService ghép điểm AI và trả danh sách đơn về cho ApplicationsController.
118. ApplicationsController trả danh sách hồ sơ đã nộp HTTP 200 về cho Client.
119. Client gửi yêu cầu GET /interviews tới InterviewsController để tải lịch phỏng vấn của ứng viên.
120. InterviewsController gọi phương thức findAll(filter, user).
121. InterviewsController ánh xạ tham số truy vấn sang InterviewFilterDto để kiểm tra hợp lệ.
122. InterviewFilterDto đóng gói và xác thực startDate, endDate, status và applicationId.
123. InterviewFilterDto trả DTO đã xác thực về cho InterviewsController.
124. InterviewsController gọi tới InterviewsService truy vấn các vòng phỏng vấn của ứng viên.
125. InterviewsService chạy findAll(filter, user) lọc theo application.userId.
126. InterviewsService truy vấn danh sách vòng phỏng vấn khớp bộ lọc trên lớp InterviewRound.
127. Lớp InterviewRound tổng hợp danh sách vòng phỏng vấn kèm mã phòng họp roomId.
128. Lớp InterviewRound thực hiện LEFT JOIN với lớp Application để nạp thông tin việc làm và doanh nghiệp.
129. Lớp Application đóng gói thông tin công việc và công ty liên kết với vòng phỏng vấn.
130. Lớp Application trả thông tin đơn liên kết về cho InterviewRound.
131. Lớp InterviewRound thực hiện LEFT JOIN với lớp InterviewParticipant nạp danh sách thành viên.
132. Lớp InterviewParticipant đóng gói vai trò và thông tin thành viên tham dự vòng phỏng vấn.
133. Lớp InterviewParticipant trả danh sách người tham gia về cho InterviewRound.
134. Lớp InterviewRound trả danh sách vòng phỏng vấn kèm quan hệ về cho InterviewsService.
135. InterviewsService trả danh sách vòng phỏng vấn về cho InterviewsController.
136. InterviewsController trả danh sách lịch phỏng vấn HTTP 200 OK về cho Client.
137. Client gửi yêu cầu POST /interviews/:id/confirm kèm action CONFIRM tới InterviewsController.
138. InterviewsController gọi phương thức confirm(id, dto, user) tiếp nhận xác nhận tham gia phỏng vấn.
139. InterviewsController ánh xạ dữ liệu xác nhận sang ConfirmInterviewDto.
140. ConfirmInterviewDto đóng gói và kiểm tra hợp lệ trường action ('CONFIRM').
141. ConfirmInterviewDto trả DTO hợp lệ về cho InterviewsController.
142. InterviewsController gọi tới InterviewsService xử lý xác nhận lịch phỏng vấn.
143. InterviewsService chạy confirm(id, dto, user) kiểm tra quyền ứng viên và trạng thái PENDING_CONFIRMATION.
144. InterviewsService tải thông tin vòng phỏng vấn hiện tại kèm đơn và công ty từ InterviewRound.
145. Lớp InterviewRound đóng gói bản ghi vòng phỏng vấn để xác thực điều kiện xác nhận.
146. Lớp InterviewRound trả bản ghi vòng phỏng vấn hiện tại về cho InterviewsService.
147. InterviewsService cập nhật trạng thái CONFIRMED, confirmedAt và lưu vào lớp InterviewRound.
148. Lớp InterviewRound cập nhật status CONFIRMED, thời điểm confirmedAt và ghi xuống PostgreSQL.
149. Lớp InterviewRound trả bản ghi đã lưu về cho InterviewsService.
150. InterviewsService gọi UsersService lấy danh sách tài khoản HR thuộc công ty tuyển dụng.
151. UsersService chạy findAllByCompanyId(companyId) lọc nhân sự HR cần thông báo.
152. UsersService truy vấn danh sách tài khoản HR thuộc doanh nghiệp từ lớp User.
153. Lớp User đóng gói danh sách tài khoản HR phụ trách lịch phỏng vấn.
154. Lớp User trả danh sách tài khoản HR về cho UsersService.
155. UsersService trả danh sách HR về cho InterviewsService.
156. InterviewsService gọi NotificationsService tạo thông báo ứng viên đã xác nhận tham gia phỏng vấn gửi HR.
157. NotificationsService chạy create(notiDto) lưu thông báo xác nhận lịch và đẩy realtime.
158. NotificationsService khởi tạo và lưu bản ghi thông báo xác nhận tham gia xuống lớp Notification.
159. Lớp Notification đóng gói nội dung thông báo xác nhận phỏng vấn và lưu vào bảng notifications.
160. Lớp Notification trả bản ghi vừa lưu về cho NotificationsService.
161. NotificationsService gọi NotificationsGateway đẩy thông báo thời gian thực tới HR.
162. NotificationsGateway gọi sendToUser(hrUserId, 'notification', savedNotification) qua Socket.IO.
163. NotificationsGateway hoàn tất phát sự kiện WebSocket về cho NotificationsService.
164. NotificationsService trả kết quả thông báo về cho InterviewsService.
165. InterviewsService nạp lại vòng phỏng vấn đã xác nhận (qua findOne nội bộ) và trả về cho InterviewsController.
166. InterviewsController trả phản hồi HTTP 200 OK kèm thông tin phòng phỏng vấn roomId về cho Client.
