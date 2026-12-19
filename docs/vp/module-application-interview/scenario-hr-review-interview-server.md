# Kịch bản tuần tự Server: HR xét duyệt hồ sơ và lên lịch phỏng vấn

Sơ đồ tham chiếu: [seq-hr-review-interview-server.xml](./seq-hr-review-interview-server.xml)
Cơ sở Detailed Class: [detailed-class-hr-review-interview.xml](./detailed-class-hr-review-interview.xml)

Các bước dưới đây đánh số 1-1 trùng khớp với từng thông điệp trên sơ đồ (`1` đến `203`).

1. Client gửi yêu cầu GET /users/me/entitlements tới UsersController để kiểm tra quyền hạn gói của HR.
2. UsersController gọi phương thức getMyEntitlements(user) để lấy quyền gói hiện tại.
3. UsersController gọi tới UsersService tính toán quyền hạn sử dụng tính năng.
4. UsersService thực thi getUserEntitlements(user) tổng hợp giới hạn và quyền xuất báo cáo.
5. UsersService truy vấn thông tin tài khoản, vai trò và gói dịch vụ từ lớp User.
6. Lớp User đóng gói thông tin vai trò, công ty và cấu hình gói quyền hạn để trả về.
7. Lớp User trả đối tượng tài khoản đã đóng gói về cho UsersService.
8. UsersService trả đối tượng quyền hạn (bao gồm limits.canExportAiScores) về cho UsersController.
9. UsersController trả phản hồi HTTP 200 chứa thông tin quyền hạn gói về cho Client.
10. Client gửi yêu cầu GET /jobs/by-hr/all tới JobsController để tải danh sách tin tuyển dụng của HR.
11. JobsController gọi phương thức getJobsByHr(user, qs).
12. JobsController gọi tới JobsService truy vấn các tin tuyển dụng thuộc công ty HR.
13. JobsService chạy getJobsByHr(user, qs) xác thực tài khoản HR, doanh nghiệp và lọc tin đăng.
14. JobsService gọi UsersService tìm bản ghi tài khoản HR theo địa chỉ email.
15. UsersService chạy findOneByEmail(user.email) lấy đầy đủ thông tin người dùng HR.
16. UsersService truy vấn bản ghi người dùng theo email trên lớp User.
17. Lớp User đóng gói thông tin người dùng HR (mã người dùng, email, vai trò) để trả về.
18. Lớp User trả bản ghi tài khoản HR về cho UsersService.
19. UsersService trả đối tượng tài khoản HR về cho JobsService.
20. JobsService truy vấn lớp Company xác định doanh nghiệp đang sở hữu các tin tuyển dụng của HR.
21. Lớp Company đóng gói dữ liệu doanh nghiệp (_id, tên công ty, trạng thái hoạt động) để trả về.
22. Lớp Company trả bản ghi doanh nghiệp về cho JobsService.
23. JobsService truy vấn danh sách tin tuyển dụng còn hiệu lực thuộc companyId từ lớp Job.
24. Lớp Job đóng gói danh sách tin tuyển dụng đã phân trang của doanh nghiệp để trả về.
25. Lớp Job trả danh sách tin tuyển dụng đã đóng gói về cho JobsService.
26. JobsService trả kết quả danh sách tin tuyển dụng kèm meta phân trang về cho JobsController.
27. JobsController trả phản hồi HTTP 200 chứa danh sách tin tuyển dụng về cho Client.
28. Client gửi yêu cầu GET /applications (hoặc GET /applications/by-job/:jobId khi lọc theo tin) tới ApplicationsController.
29. ApplicationsController gọi phương thức findAll(qs, user) hoặc findByJob(jobId, qs, user).
30. ApplicationsController gọi tới ApplicationsService kiểm tra quyền HR và truy vấn hồ sơ ứng tuyển.
31. ApplicationsService thực thi findAll() hoặc findByJob() lọc hồ sơ thuộc phạm vi quản lý của HR.
32. ApplicationsService gọi UsersService kiểm tra quyền xem danh sách hồ sơ của tài khoản HR.
33. UsersService gọi getUserEntitlements(user) xác nhận vai trò HR/Admin và quyền hạn gói.
34. UsersService đọc thông tin tài khoản và vai trò hiện tại từ lớp User.
35. Lớp User đóng gói thông tin vai trò và gói quyền hạn của tài khoản HR.
36. Lớp User trả đối tượng tài khoản đã đóng gói về cho UsersService.
37. UsersService trả thông tin quyền hạn hợp lệ về cho ApplicationsService.
38. Khi lọc theo jobId, ApplicationsService gọi JobsService kiểm tra quyền sở hữu tin tuyển dụng.
39. JobsService chạy hàm findOneForInternal(jobId) lấy thông tin tin tuyển dụng.
40. JobsService truy vấn bản ghi tin tuyển dụng theo jobId từ lớp Job.
41. Lớp Job đóng gói thông tin tin tuyển dụng kèm companyId để đối chiếu.
42. Lớp Job trả đối tượng tin tuyển dụng về cho JobsService.
43. JobsService trả thông tin tin tuyển dụng về cho ApplicationsService xác thực companyId.
44. ApplicationsService gọi UsersService lấy companyId từ hồ sơ tài khoản HR.
45. UsersService chạy findOne(user._id) đọc thông tin công ty của tài khoản HR.
46. UsersService truy vấn bản ghi HR từ lớp User.
47. Lớp User đóng gói thông tin người dùng HR kèm mã công ty.
48. Lớp User trả đối tượng người dùng về cho UsersService.
49. UsersService trả thông tin công ty của HR về cho ApplicationsService.
50. ApplicationsService truy vấn danh sách đơn ứng tuyển theo companyId (và jobId/status nếu có) trên lớp Application.
51. Lớp Application đóng gói danh sách bản ghi đơn ứng tuyển, trạng thái, version và lịch sử xử lý.
52. Lớp Application kết nối sang UserCV nạp thông tin CV tải lên (nếu ứng viên nộp bằng tệp).
53. Lớp UserCV đóng gói đường dẫn tệp PDF và thông tin hồ sơ tải lên.
54. Lớp UserCV trả dữ liệu CV đính kèm về cho lớp Application.
55. Lớp Application kết nối sang OnlineCV nạp dữ liệu CV trực tuyến (nếu ứng viên nộp bằng CV trực tuyến).
56. Lớp OnlineCV đóng gói thông tin CV trực tuyến và đường dẫn xem trước.
57. Lớp OnlineCV trả dữ liệu CV trực tuyến về cho lớp Application.
58. Lớp Application kết nối sang lớp Company lấy thông tin công ty tuyển dụng.
59. Lớp Company đóng gói tên và thông tin nhận diện công ty tuyển dụng.
60. Lớp Company trả thông tin công ty về cho lớp Application.
61. Lớp Application trả danh sách đơn ứng tuyển kèm CV và công ty về cho ApplicationsService.
62. ApplicationsService gọi loadApplicationScores() truy vấn bảng CVMatchResult theo tập ID đơn ứng tuyển để đính kèm aiScore.
63. Lớp CVMatchResult đóng gói điểm matchScore, danh sách kỹ năng khớp/thiếu và trạng thái phân tích AI.
64. Lớp CVMatchResult trả tập kết quả điểm AI về cho ApplicationsService.
65. ApplicationsService ghép điểm aiScore vào từng hồ sơ và trả kết quả phân trang {meta, result} về cho ApplicationsController.
66. ApplicationsController trả danh sách hồ sơ ứng viên HTTP 200 kèm điểm AI về cho Client.
67. Client gửi yêu cầu PATCH /applications/:id/view tới ApplicationsController khi HR mở xem CV của đơn đang ở trạng thái PENDING.
68. ApplicationsController gọi phương thức markAsViewed(id, user).
69. ApplicationsController gọi tới ApplicationsService chuyển trạng thái đơn từ PENDING sang REVIEWING.
70. ApplicationsService thực thi markAsViewed(id, user) kiểm tra quyền công ty và trạng thái PENDING.
71. ApplicationsService đọc thông tin đơn ứng tuyển hiện tại kèm công ty từ lớp Application.
72. Lớp Application đóng gói trạng thái hiện tại, version và lịch sử xử lý để kiểm tra điều kiện.
73. Lớp Application trả bản ghi đơn ứng tuyển về cho ApplicationsService.
74. ApplicationsService cập nhật trạng thái đơn sang REVIEWING, ghi nhận viewedAt, history, tăng version và lưu xuống PostgreSQL.
75. Lớp Application đóng gói trạng thái REVIEWING, lịch sử mới và ghi bản ghi vào bảng applications.
76. Lớp Application trả bản ghi đã lưu ở trạng thái REVIEWING về cho ApplicationsService.
77. ApplicationsService gọi NotificationsService tạo thông báo nhà tuyển dụng đã xem CV gửi tới ứng viên.
78. NotificationsService thực thi create(notiDto) lưu thông báo và phát realtime.
79. NotificationsService khởi tạo và lưu bản ghi thông báo đã xem CV xuống lớp Notification.
80. Lớp Notification đóng gói nội dung thông báo đã xem CV và ghi vào bảng notifications.
81. Lớp Notification trả bản ghi thông báo vừa lưu về cho NotificationsService.
82. NotificationsService gọi NotificationsGateway đẩy thông báo thời gian thực cho ứng viên.
83. NotificationsGateway gọi sendToUser(candidateUserId, 'notification', savedNotification) phát qua Socket.IO.
84. NotificationsGateway hoàn tất phát sự kiện WebSocket về cho NotificationsService.
85. NotificationsService trả kết quả thông báo về cho ApplicationsService.
86. ApplicationsService nạp bản ghi đầy đủ (qua findOne nội bộ) và trả về cho ApplicationsController.
87. ApplicationsController trả thông tin đơn trạng thái REVIEWING và version mới về cho Client.
88. Client gửi yêu cầu PATCH /applications/:id/status tới ApplicationsController để chuyển đơn sang INTERVIEWING.
89. ApplicationsController gọi phương thức updateStatus(id, dto, user).
90. ApplicationsController ánh xạ dữ liệu thân yêu cầu sang UpdateApplicationStatusDto.
91. UpdateApplicationStatusDto đóng gói và kiểm tra hợp lệ status INTERVIEWING, expectedVersion, note, sendEmail, tiêu đề và nội dung email.
92. UpdateApplicationStatusDto trả dữ liệu DTO hợp lệ về cho ApplicationsController.
93. ApplicationsController gọi tới ApplicationsService thực hiện chuyển trạng thái và kiểm soát xung đột version.
94. ApplicationsService chạy updateStatus(id, dto, user) kiểm tra quyền công ty và expectedVersion.
95. ApplicationsService truy vấn đơn ứng tuyển hiện tại kèm thông tin việc làm, công ty và ứng viên từ lớp Application.
96. Lớp Application đóng gói trạng thái hiện tại, version và thông tin ứng viên.
97. Lớp Application trả bản ghi đơn hiện tại về cho ApplicationsService.
98. ApplicationsService gọi ApplicationStateMachine kiểm tra tính hợp lệ của bước chuyển sang INTERVIEWING.
99. ApplicationStateMachine chạy validateTransition(REVIEWING, INTERVIEWING, ActorRole.HR) đối chiếu ma trận chuyển trạng thái.
100. ApplicationStateMachine xác nhận bước chuyển trạng thái hợp lệ về cho ApplicationsService.
101. ApplicationsService cập nhật status INTERVIEWING, ghi chú, history, tăng version và lưu xuống PostgreSQL.
102. Lớp Application đóng gói trạng thái INTERVIEWING, lịch sử mới và ghi bản ghi vào bảng applications.
103. Lớp Application trả bản ghi đã lưu về cho ApplicationsService.
104. ApplicationsService gọi NotificationsService tạo thông báo chuyển vòng phỏng vấn gửi ứng viên.
105. NotificationsService thực thi create(notiDto) lưu thông báo vào cơ sở dữ liệu và đẩy realtime.
106. NotificationsService khởi tạo và lưu bản ghi Notification cho trạng thái INTERVIEWING.
107. Lớp Notification đóng gói nội dung thông báo và ghi bản ghi vào bảng notifications.
108. Lớp Notification trả bản ghi vừa lưu về cho NotificationsService.
109. NotificationsService gọi NotificationsGateway đẩy thông báo cập nhật trạng thái theo thời gian thực.
110. NotificationsGateway gọi sendToUser(candidateUserId, 'notification', savedNotification) qua Socket.IO.
111. NotificationsGateway hoàn tất phát sự kiện WebSocket về cho NotificationsService.
112. NotificationsService trả kết quả tạo thông báo về cho ApplicationsService.
113. ApplicationsService đẩy job send-application-status-email vào hàng đợi BullMQQueue để gửi email thông báo.
114. BullMQQueue xác nhận đã đưa job gửi email trạng thái hồ sơ vào hàng đợi Redis về cho ApplicationsService.
115. ApplicationsService nạp lại bản ghi hoàn chỉnh (qua findOne nội bộ) và trả về cho ApplicationsController.
116. ApplicationsController trả phản hồi HTTP 200 OK chứa đơn đã cập nhật INTERVIEWING về cho Client.
117. [Luồng chạy nền bất đồng bộ] BullMQQueue phân phối job send-application-status-email tới worker MailProcessor.
118. MailProcessor chạy hàm handleSendApplicationStatusEmail(job) tiếp nhận dữ liệu người nhận, tiêu đề và nội dung email.
119. MailProcessor gọi tới MailService kết xuất mẫu HTML và gửi thư điện tử.
120. MailService thực thi sendApplicationStatusEmail(payload) gửi email mời phỏng vấn tới ứng viên.
121. MailService hoàn tất gửi email qua SMTP và kết thúc phiên xử lý trên MailProcessor.
122. Client gửi yêu cầu GET /interviews/calendar (kèm startDate, endDate) tới InterviewsController lấy ma trận lịch phỏng vấn tuần.
123. InterviewsController gọi phương thức getCalendar(query, user).
124. InterviewsController gọi tới InterviewsService truy vấn lịch phỏng vấn theo phạm vi công ty HR.
125. InterviewsService thực thi getCalendarMatrix(query, user) truy vấn các vòng phỏng vấn trong khung tuần.
126. InterviewsService truy vấn danh sách vòng phỏng vấn theo khoảng thời gian và đơn ứng tuyển trên lớp InterviewRound.
127. Lớp InterviewRound đóng gói dữ liệu các vòng phỏng vấn (thời gian, trạng thái, địa điểm, phòng họp).
128. Lớp InterviewRound kết nối tới InterviewParticipant lấy danh sách thành viên tham gia từng vòng.
129. Lớp InterviewParticipant đóng gói vai trò (CANDIDATE, INTERVIEWER) và trạng thái phản hồi từng thành viên.
130. Lớp InterviewParticipant trả danh sách thành viên về cho InterviewRound.
131. Lớp InterviewRound trả ma trận các vòng phỏng vấn về cho InterviewsService.
132. Nếu có vòng phỏng vấn đã qua giờ kết thúc, InterviewsService cập nhật trạng thái COMPLETED trên InterviewRound.
133. Lớp InterviewRound lưu trạng thái COMPLETED cho các vòng quá hạn xuống cơ sở dữ liệu.
134. Lớp InterviewRound trả danh sách vòng đã đồng bộ trạng thái về cho InterviewsService.
135. InterviewsService trả danh sách vòng phỏng vấn trong tuần đã cập nhật về cho InterviewsController.
136. InterviewsController trả dữ liệu ma trận lịch phỏng vấn HTTP 200 về cho Client.
137. Client gửi yêu cầu POST /interviews tới InterviewsController để tạo vòng phỏng vấn mới.
138. InterviewsController gọi phương thức create(dto, user).
139. InterviewsController ánh xạ dữ liệu thân yêu cầu sang CreateInterviewRoundDto.
140. CreateInterviewRoundDto đóng gói và kiểm tra hợp lệ applicationId, title, roundType, scheduledAt, scheduledEndAt, isOnline, location và sendEmailInvite.
141. CreateInterviewRoundDto trả đối tượng DTO hợp lệ về cho InterviewsController.
142. InterviewsController gọi tới InterviewsService xác thực điều kiện xếp lịch và lưu vòng phỏng vấn.
143. InterviewsService thực thi create(dto, user) kiểm tra quyền công ty, đơn đã ở INTERVIEWING và khung giờ tối thiểu 1 giờ.
144. InterviewsService đọc thông tin đơn ứng tuyển kèm tin tuyển dụng và ứng viên từ lớp Application.
145. Lớp Application đóng gói trạng thái đơn (INTERVIEWING), thông tin ứng viên và mã công ty để xác thực.
146. Lớp Application trả bản ghi đơn ứng tuyển về cho InterviewsService.
147. InterviewsService kiểm tra trùng lịch phỏng vấn với các vòng đang mở trên lớp InterviewRound.
148. Lớp InterviewRound đối chiếu khoảng thời gian [scheduledAt, scheduledEndAt] nhằm tránh trùng lịch.
149. Lớp InterviewRound xác nhận khung giờ hợp lệ, không bị trùng lịch về cho InterviewsService.
150. InterviewsService khởi tạo và lưu vòng phỏng vấn ở trạng thái PENDING_CONFIRMATION (kèm roomId) xuống PostgreSQL.
151. Lớp InterviewRound đóng gói dữ liệu vòng phỏng vấn mới, lưu vào bảng interview_rounds và sinh khóa chính roundId.
152. Lớp InterviewRound trả bản ghi vòng phỏng vấn vừa lưu về cho InterviewsService.
153. InterviewsService khởi tạo và lưu danh sách thành viên tham gia (CANDIDATE và INTERVIEWER) trên lớp InterviewParticipant.
154. Lớp InterviewParticipant đóng gói roundId, userId, vai trò và ghi vào bảng interview_participants.
155. Lớp InterviewParticipant trả danh sách thành viên đã lưu về cho InterviewsService.
156. InterviewsService gọi NotificationsService tạo thông báo mời xác nhận lịch phỏng vấn gửi ứng viên.
157. NotificationsService thực thi create(notiDto) lưu thông báo và phát realtime.
158. NotificationsService khởi tạo và lưu bản ghi Notification cho lời mời phỏng vấn.
159. Lớp Notification đóng gói nội dung lịch hẹn, thời gian, mã vòng phỏng vấn và ghi vào bảng notifications.
160. Lớp Notification trả bản ghi vừa lưu về cho NotificationsService.
161. NotificationsService gọi NotificationsGateway đẩy thông báo mời phỏng vấn thời gian thực tới ứng viên.
162. NotificationsGateway gọi sendToUser(candidateUserId, 'notification', savedNotification) qua Socket.IO.
163. NotificationsGateway hoàn tất phát sự kiện WebSocket về cho NotificationsService.
164. NotificationsService trả kết quả thông báo về cho InterviewsService.
165. InterviewsService gọi UsersService lấy email và họ tên ứng viên để gửi thư mời phỏng vấn.
166. UsersService chạy findOne(candidateUserId) truy xuất địa chỉ email ứng viên.
167. UsersService truy vấn thông tin tài khoản ứng viên từ lớp User.
168. Lớp User đóng gói email và họ tên ứng viên để chuẩn bị nội dung thư.
169. Lớp User trả thông tin ứng viên về cho UsersService.
170. UsersService trả email và họ tên ứng viên về cho InterviewsService.
171. InterviewsService đưa job gửi thư mời phỏng vấn vào hàng đợi BullMQQueue.
172. BullMQQueue xác nhận đã nhận job gửi email mời phỏng vấn về cho InterviewsService.
173. InterviewsService nạp lại vòng phỏng vấn đầy đủ quan hệ (qua findOne nội bộ) và trả về cho InterviewsController.
174. InterviewsController trả phản hồi HTTP 201 chứa vòng phỏng vấn vừa tạo về cho Client.
175. [Luồng chạy nền bất đồng bộ] BullMQQueue đẩy job gửi thư mời phỏng vấn sang worker MailProcessor.
176. MailProcessor chạy hàm handleSendApplicationStatusEmail(job) tiếp nhận thông tin lịch hẹn.
177. MailProcessor gọi tới MailService gửi email mời phỏng vấn.
178. MailService thực thi sendApplicationStatusEmail(payload) gửi thư mời kèm thời gian và địa điểm phỏng vấn tới ứng viên.
179. MailService hoàn tất gửi email mời phỏng vấn và kết thúc phiên xử lý trên MailProcessor.
180. Client gửi yêu cầu POST /interviews/:id/send-online-invite tới InterviewsController để gửi lời mời vào phòng phỏng vấn trực tuyến.
181. InterviewsController gọi phương thức sendOnlineInvite(id, dto, user).
182. InterviewsController ánh xạ dữ liệu tùy chọn lời mời sang SendInterviewInviteDto.
183. SendInterviewInviteDto đóng gói và kiểm tra hợp lệ message và joinUrl.
184. SendInterviewInviteDto trả đối tượng DTO hợp lệ về cho InterviewsController.
185. InterviewsController gọi tới InterviewsService kích hoạt phòng họp trực tuyến và gửi lời mời.
186. InterviewsService thực thi sendOnlineInvite(id, dto, user) kiểm tra quyền công ty, điều kiện trực tuyến và trạng thái vòng.
187. InterviewsService tải thông tin vòng phỏng vấn kèm đơn ứng tuyển và thành viên từ InterviewRound.
188. Lớp InterviewRound đóng gói dữ liệu vòng phỏng vấn, loại trực tuyến và danh sách người tham gia.
189. Lớp InterviewRound trả bản ghi vòng phỏng vấn về cho InterviewsService.
190. InterviewsService chuyển trạng thái vòng sang IN_PROGRESS, bảo đảm có meetingRoomCode và lưu xuống PostgreSQL.
191. Lớp InterviewRound đóng gói trạng thái IN_PROGRESS, mã phòng họp trực tuyến và ghi vào bảng interview_rounds.
192. Lớp InterviewRound trả bản ghi vòng phỏng vấn đã lưu ở trạng thái IN_PROGRESS về cho InterviewsService.
193. InterviewsService gọi NotificationsService tạo thông báo kèm liên kết phòng phỏng vấn trực tuyến cho ứng viên.
194. NotificationsService chạy create(notiDto) lưu bản ghi thông báo và phát thời gian thực.
195. NotificationsService khởi tạo và lưu bản ghi Notification chứa nội dung mời vào phòng họp trực tuyến.
196. Lớp Notification đóng gói nội dung lời mời, metadata roomCode/joinUrl và ghi vào bảng notifications.
197. Lớp Notification trả bản ghi vừa lưu về cho NotificationsService.
198. NotificationsService gọi NotificationsGateway phát thông báo mời họp thời gian thực cho ứng viên.
199. NotificationsGateway gọi sendToUser(candidateUserId, 'notification', savedNotification) qua Socket.IO.
200. NotificationsGateway hoàn tất phát sự kiện WebSocket về cho NotificationsService.
201. NotificationsService trả kết quả thông báo về cho InterviewsService.
202. InterviewsService nạp lại bản ghi vòng phỏng vấn hoàn chỉnh (qua findOne nội bộ) và trả về cho InterviewsController.
203. InterviewsController trả thông tin vòng phỏng vấn trạng thái IN_PROGRESS kèm liên kết tham gia về cho Client.
