# Kịch bản tạo CV bằng AI từ hồ sơ nghề nghiệp

Điều kiện ban đầu: Ứng viên đã đăng nhập, đã lưu hồ sơ nghề nghiệp và có quyền tạo CV bằng AI còn hiệu lực. CV được tạo từ hồ sơ đã lưu, không gắn với tin tuyển dụng.

Quy ước khi vẽ: Tách ba thông điệp cho mỗi lần xử lý DTO: chuyển dữ liệu tới DTO, thực hiện đóng gói hoặc kiểm tra trên chính lifeline DTO (self-message), rồi trả dữ liệu cho bên gọi. Với interface TypeScript, đây là cách biểu diễn việc tạo hoặc đọc đối tượng theo kiểu dữ liệu, không phải lời gọi hàm ở runtime. Các bước kiểm tra thực tế do ValidationPipe của NestJS, hàm kiểm tra của AiServiceClient hoặc Pydantic thực hiện.

## Kịch bản Client

Server là lifeline đại diện cho backend. Tên cvApi trong sơ đồ lớp tương ứng với onlineCvApi trong mã nguồn. Phần này chỉ ghi lần thăm dò nhận kết quả hoàn tất.

1. Ứng viên chọn mẫu, ngôn ngữ và nhấn Tạo CV bằng AI trên CareerProfilePage.tsx.
2. Phương thức handleGenerate() của CareerProfilePage.tsx được gọi.
3. CareerProfilePage.tsx chuyển mẫu, ngôn ngữ và phiên bản hồ sơ sang GenerateCareerProfileCvRequest để đóng gói.
4. GenerateCareerProfileCvRequest thực hiện đóng gói dữ liệu vào các trường templateType, locale và expectedProfileVersion.
5. GenerateCareerProfileCvRequest trả payload đã đóng gói cho CareerProfilePage.tsx.
6. CareerProfilePage.tsx gọi careerProfileApi.generateCvJob() với dữ liệu yêu cầu và khóa Idempotency-Key.
7. careerProfileApi gửi POST /online-cvs/generation-jobs/from-career-profile tới Server.
8. Server trả HTTP 202 Accepted cùng mã CV và mã tác vụ cho careerProfileApi.
9. careerProfileApi chuyển nội dung phản hồi sang GenerateOnlineCVJobAcceptedResponse để đọc.
10. GenerateOnlineCVJobAcceptedResponse đọc onlineCvId, operationId, status, pollAfterSeconds và acceptedAt từ phản hồi.
11. GenerateOnlineCVJobAcceptedResponse trả onlineCvId, operationId và trạng thái QUEUED cho careerProfileApi.
12. careerProfileApi trả GenerateOnlineCVJobAcceptedResponse cho CareerProfilePage.tsx.
13. CareerProfilePage.tsx điều hướng tới CVEditorPage.tsx với mã CV và mã tác vụ.
14. CVEditorPage.tsx hiển thị tiến độ tạo CV cho ứng viên.
15. Phương thức pollGenerationJob() của CVEditorPage.tsx được gọi để lấy trạng thái tác vụ.
16. CVEditorPage.tsx gọi cvApi.getGenerationJob() với mã CV và mã tác vụ.
17. cvApi gửi GET /online-cvs/:id/generation-jobs/:operationId tới Server.
18. Server trả HTTP 200 cùng trạng thái COMPLETE, bản nháp, mã băm và thông tin rà soát cho cvApi.
19. cvApi chuyển nội dung phản hồi sang GenerateOnlineCVJobStatusResponse để đọc.
20. GenerateOnlineCVJobStatusResponse đọc trạng thái COMPLETE, nội dung bản nháp, phiên bản nội dung, draftHash và reviewMetadata.
21. GenerateOnlineCVJobStatusResponse trả trạng thái, bản nháp, phiên bản nội dung và reviewMetadata cho cvApi.
22. cvApi trả GenerateOnlineCVJobStatusResponse cho CVEditorPage.tsx.
23. CVEditorPage.tsx gọi applyTerminalGenerationResult() để nạp bản nháp.
24. CVEditorPage.tsx chuyển reviewMetadata sang CVGenerationReviewMetadata để đọc.
25. CVGenerationReviewMetadata đọc fieldOriginsByPath và omissionsByPath để xác định nguồn dữ liệu và lý do lược bỏ.
26. CVGenerationReviewMetadata trả nguồn của các trường và lý do lược bỏ cho CVEditorPage.tsx.
27. CVEditorPage.tsx chuyển operationId và draftHash sang GenerationApproval.
28. GenerationApproval thực hiện đóng gói hai trường để xác định đúng bản nháp khi lưu.
29. GenerationApproval trả dữ liệu xác nhận bản nháp cho CVEditorPage.tsx giữ đến lúc lưu.
30. CVEditorPage.tsx hiển thị bản nháp và thông tin rà soát cho ứng viên.
31. Ứng viên rà soát bản nháp và nhấn Lưu CV trên CVEditorPage.tsx.
32. Phương thức handleSaveCV() của CVEditorPage.tsx được gọi.
33. Phương thức handleSaveCV() gọi persistCv(true) để chuẩn bị nội dung lưu.
34. CVEditorPage.tsx chuyển nội dung CV đã duyệt, phiên bản nội dung dự kiến và dữ liệu duyệt sang UpdateOnlineCVDto phía Client.
35. UpdateOnlineCVDto thực hiện đóng gói nội dung CV cùng hai trường expectedContentVersion và generationApproval.
36. UpdateOnlineCVDto trả payload đã đóng gói cho CVEditorPage.tsx; dữ liệu duyệt nằm trong trường generationApproval.
37. CVEditorPage.tsx gọi cvApi.update() với mã CV và dữ liệu lưu.
38. cvApi gửi PATCH /online-cvs/:id tới Server.
39. Server trả HTTP 200 cùng CV đã lưu cho cvApi.
40. cvApi trả CV đã lưu cho CVEditorPage.tsx.
41. CVEditorPage.tsx cập nhật phiên bản nội dung và xóa trạng thái chờ duyệt.
42. CVEditorPage.tsx điều hướng ứng viên về danh sách CV kèm thông báo lưu thành công.

## Kịch bản Server

Client là lifeline gửi yêu cầu HTTP. Mỗi bước là một lời gọi, phản hồi hoặc thao tác nội bộ. Vẽ bước Bull giao tác vụ cho processor bằng mũi tên bất đồng bộ. Với truy vấn TypeORM, vẽ lời gọi tới lifeline thực thể, một self-message ánh xạ dữ liệu từ PostgreSQL thành thực thể, rồi phản hồi về service. Self-message biểu diễn việc TypeORM đóng gói dữ liệu, không phải hàm do lớp thực thể tự gọi. Thao tác update() chỉ trả kết quả ghi; khi cần thực thể đã cập nhật, service truy vấn lại.

1. Client gửi POST /online-cvs/generation-jobs/from-career-profile tới OnlineCVsController cùng khóa Idempotency-Key.
2. Trước khi chạy handler, ValidationPipe của NestJS chuyển phần thân JSON sang GenerateFromCareerProfileDto.
3. ValidationPipe kiểm tra mẫu, ngôn ngữ và phiên bản hồ sơ theo các ràng buộc của GenerateFromCareerProfileDto.
4. ValidationPipe chuyển GenerateFromCareerProfileDto hợp lệ vào handler của OnlineCVsController.
5. OnlineCVsController gọi OnlineCVsService.enqueueGenerationFromCareerProfile() với GenerateFromCareerProfileDto, thông tin ứng viên và khóa Idempotency-Key.
6. OnlineCVsService gọi reserveGenerationFromCareerProfile() trong giao dịch.
7. Phương thức reserveGenerationFromCareerProfile() gọi assertGenerationPrerequisites() để kiểm tra điều kiện tạo CV và quyền dùng mẫu.
8. OnlineCVsService gọi AiCvConsentsService.hasValidConsent() theo chính sách tạo CV hiện hành.
9. AiCvConsentsService gọi findOne() qua repository của AiCvConsent để tìm quyền đã cấp theo ứng viên và phạm vi tạo CV.
10. TypeORM ánh xạ bản ghi quyền thành đối tượng AiCvConsent.
11. Truy vấn trả đối tượng AiCvConsent cho AiCvConsentsService để đối chiếu chính sách và thời điểm cấp quyền.
12. AiCvConsentsService xác nhận quyền còn hiệu lực cho OnlineCVsService.
13. OnlineCVsService truy vấn User qua TypeORM để lấy thông tin tài khoản ứng viên.
14. TypeORM ánh xạ bản ghi tài khoản từ PostgreSQL thành đối tượng User.
15. Truy vấn User trả thông tin tài khoản cho OnlineCVsService.
16. OnlineCVsService truy vấn CandidateCareerProfile qua TypeORM theo mã ứng viên.
17. TypeORM ánh xạ bản ghi hồ sơ thành đối tượng CandidateCareerProfile, gồm cả phiên bản nội dung.
18. Truy vấn CandidateCareerProfile trả hồ sơ và phiên bản hồ sơ cho OnlineCVsService.
19. OnlineCVsService đối chiếu phiên bản hồ sơ và chuẩn bị dữ liệu nguồn của tác vụ.
20. OnlineCVsService gọi save() qua repository của OnlineCV để lưu CV tạm và trạng thái QUEUED.
21. Thao tác save() trả bản ghi OnlineCV tạm cho OnlineCVsService.
22. OnlineCVsService chuyển mã CV, mã tác vụ, mã ứng viên, phiên bản nguồn và thông tin chính sách sang CvGenerationJobData.
23. CvGenerationJobData thực hiện đóng gói dữ liệu tác vụ, xác định nguồn là CAREER_PROFILE và giữ mẫu cùng ngôn ngữ để worker sử dụng.
24. CvGenerationJobData trả payload tác vụ đã đóng gói cho OnlineCVsService.
25. OnlineCVsService gọi operationResponse() với thông tin tác vụ và mã CV.
26. Phương thức operationResponse() đóng gói mã CV, mã tác vụ, trạng thái QUEUED và thời gian thăm dò vào phản hồi tiếp nhận.
27. Phương thức operationResponse() trả phản hồi tiếp nhận cho OnlineCVsService để gửi về Client.
28. OnlineCVsService gọi add() trên hàng đợi Bull online-cv-generation với CvGenerationJobData.
29. Bull xác nhận đã nhận tác vụ cho OnlineCVsService.
30. OnlineCVsService trả mã CV và mã tác vụ cho OnlineCVsController.
31. OnlineCVsController trả HTTP 202 Accepted cùng mã CV và mã tác vụ cho Client.
32. Bull giao tác vụ bất đồng bộ cho OnlineCvGenerationProcessor.handleGeneration().
33. OnlineCvGenerationProcessor gọi OnlineCVsService.processGenerationJob().
34. OnlineCVsService gọi OnlineCvGenerationWorkerService.processGenerationJob(), truyền dữ liệu tác vụ và hàm xử lý generateFromCareerProfile().
35. OnlineCvGenerationWorkerService gọi findOne() qua repository của OnlineCV theo mã CV và mã ứng viên trong tác vụ.
36. TypeORM ánh xạ bản ghi CV tạm thành đối tượng OnlineCV chứa thông tin tác vụ.
37. Truy vấn trả đối tượng OnlineCV cho OnlineCvGenerationWorkerService để đối chiếu mã tác vụ và trạng thái QUEUED.
38. OnlineCvGenerationWorkerService gọi findOne() qua repository của User để đọc tài khoản chủ sở hữu CV.
39. TypeORM ánh xạ bản ghi tài khoản thành đối tượng User.
40. Truy vấn trả đối tượng User cho OnlineCvGenerationWorkerService.
41. OnlineCvGenerationWorkerService gọi AiCvConsentsService.hasValidConsent() để kiểm tra lại quyền trước khi tạo CV.
42. AiCvConsentsService gọi findOne() qua repository của AiCvConsent để đọc quyền đã cấp.
43. TypeORM ánh xạ bản ghi quyền thành đối tượng AiCvConsent.
44. Truy vấn trả đối tượng AiCvConsent cho AiCvConsentsService để kiểm tra quyền còn hiệu lực.
45. AiCvConsentsService xác nhận quyền còn hiệu lực cho OnlineCvGenerationWorkerService.
46. OnlineCvGenerationWorkerService gọi CandidateCareerProfileService.requireMine() để đọc hồ sơ thuộc ứng viên.
47. CandidateCareerProfileService truy vấn CandidateCareerProfile qua TypeORM theo ứng viên hiện tại.
48. TypeORM ánh xạ bản ghi hồ sơ thành đối tượng CandidateCareerProfile.
49. Truy vấn trả đối tượng CandidateCareerProfile cho CandidateCareerProfileService.
50. CandidateCareerProfileService trả hồ sơ để OnlineCvGenerationWorkerService đối chiếu phiên bản nguồn.
51. OnlineCvGenerationWorkerService gọi OnlineCvGenerationStateService.setGenerationStatus() với trạng thái RUNNING.
52. OnlineCvGenerationStateService cập nhật trạng thái tác vụ trên OnlineCV qua TypeORM.
53. Thao tác cập nhật OnlineCV trả kết quả ghi cho OnlineCvGenerationStateService.
54. OnlineCvGenerationStateService xác nhận đã ghi trạng thái RUNNING cho OnlineCvGenerationWorkerService.
55. OnlineCvGenerationWorkerService gọi hàm xử lý generateFromCareerProfile() của OnlineCVsService.
56. OnlineCVsService chuyển hồ sơ, ngữ cảnh yêu cầu, mẫu, ngôn ngữ và phiên bản chính sách quyền sang CvDraftRequest phía NestJS.
57. CvDraftRequest phía NestJS thực hiện đóng gói dữ liệu hồ sơ và các tham số tạo CV thành payload gửi tới AI Service.
58. CvDraftRequest phía NestJS trả payload đã đóng gói cho OnlineCVsService.
59. OnlineCVsService gọi AiServiceClient.generateCvDraftReview() với CvDraftRequest.
60. AiServiceClient gọi validateCvDraftRequest() để kiểm tra payload trước khi gửi sang AI Service.
61. AiServiceClient chuyển yêu cầu và tùy chọn trả thông tin rà soát cho AiServiceTransport.
62. AiServiceTransport gửi POST /internal/v1/cv/draft tới cv_generator.router.
63. FastAPI chuyển JSON từ phần thân yêu cầu vào schema Pydantic CvDraftRequest.
64. CvDraftRequest chuyển đổi và kiểm tra các trường, bao gồm dữ liệu hồ sơ lồng bên trong.
65. CvDraftRequest trả đối tượng hợp lệ để FastAPI truyền vào hàm generate_draft() của cv_generator.router.
66. cv_generator.router gọi CvGenerationAgent.generate_with_review().
67. CvGenerationAgent chuẩn bị AgentRequest và AgentDefinition, dùng CvGenerationContent làm schema đầu ra.
68. CvGenerationAgent gọi execute_agent() với yêu cầu, định nghĩa và bộ điều hợp mô hình.
69. execute_agent() trả AgentResult chứa nội dung CV có cấu trúc cho CvGenerationAgent.
70. CvGenerationAgent gọi CvGenerationContent.model_validate() để kiểm tra đầu ra của AgentResult.
71. CvGenerationContent thực hiện kiểm tra và chuyển đầu ra thành mô hình nội dung CV.
72. CvGenerationContent trả nội dung đã kiểm tra cho CvGenerationAgent.
73. CvGenerationAgent chuyển nội dung đã kiểm tra và dữ liệu nguồn để tạo CvDraft.
74. CvDraft đóng gói các trường của bản nháp thành đối tượng có cấu trúc.
75. CvDraft trả bản nháp có cấu trúc cho CvGenerationAgent.
76. CvGenerationAgent chuyển bản nháp và thông tin rà soát sang CvGenerationReviewResult.
77. CvGenerationReviewResult thực hiện đóng gói bản nháp và thông tin rà soát thành kết quả của agent.
78. CvGenerationReviewResult trả kết quả đã đóng gói cho CvGenerationAgent.
79. CvGenerationAgent trả CvGenerationReviewResult cho cv_generator.router.
80. cv_generator.router gọi CvDraftReviewMetadata.model_validate() để kiểm tra thông tin rà soát.
81. CvDraftReviewMetadata thực hiện kiểm tra dữ liệu và tạo đối tượng thông tin rà soát.
82. CvDraftReviewMetadata trả dữ liệu rà soát đã kiểm tra cho cv_generator.router.
83. cv_generator.router chuyển implementation, draft và review_metadata sang CvDraftReviewEnvelope.
84. CvDraftReviewEnvelope thực hiện đóng gói ba trường vào đối tượng phản hồi.
85. CvDraftReviewEnvelope trả đối tượng phản hồi cho cv_generator.router.
86. cv_generator.router gọi model_dump(mode="json") trên CvDraftReviewEnvelope.
87. CvDraftReviewEnvelope chuyển dữ liệu phản hồi sang dạng tương thích với JSON.
88. CvDraftReviewEnvelope trả dữ liệu đã chuyển đổi cho cv_generator.router.
89. cv_generator.router trả HTTP 200 với CvDraftReviewEnvelope cho AiServiceTransport.
90. AiServiceTransport trả dữ liệu phản hồi cho AiServiceClient.
91. AiServiceClient gọi validateCvDraftReviewResponse() để kiểm tra phản hồi đối chiếu với yêu cầu ban đầu.
92. Hàm validateCvDraftReviewResponse() kiểm tra bản nháp và thông tin rà soát trước khi trả dữ liệu theo kiểu CvDraftReviewResponse.
93. Hàm validateCvDraftReviewResponse() trả CvDraftReviewResponse hợp lệ cho AiServiceClient.
94. AiServiceClient trả CvDraftReviewResponse cho OnlineCVsService.
95. OnlineCVsService gọi stageCareerProfileAgentDraft() để chuẩn bị lưu bản nháp chờ duyệt.
96. OnlineCVsService cập nhật generationSnapshot trên OnlineCV qua TypeORM, lưu bản nháp với trạng thái duyệt PENDING mà chưa ghi đè nội dung CV chính thức.
97. Thao tác cập nhật OnlineCV trả kết quả ghi cho OnlineCVsService.
98. OnlineCVsService trả kết quả lưu bản nháp cho OnlineCvGenerationWorkerService.
99. OnlineCvGenerationWorkerService gọi findOne() qua repository của OnlineCV để đọc CV sau khi lưu bản nháp.
100. TypeORM ánh xạ bản ghi mới nhất thành đối tượng OnlineCV.
101. Truy vấn trả đối tượng OnlineCV cho OnlineCvGenerationWorkerService để đọc cảnh báo và xác định trạng thái hoàn tất.
102. OnlineCvGenerationWorkerService gọi OnlineCvGenerationStateService.finishGeneration() với trạng thái COMPLETE.
103. OnlineCvGenerationStateService ghi trạng thái COMPLETE trên OnlineCV qua TypeORM.
104. Thao tác cập nhật OnlineCV trả kết quả ghi cho OnlineCvGenerationStateService.
105. OnlineCvGenerationStateService xác nhận tác vụ đã hoàn tất cho OnlineCvGenerationWorkerService.
106. OnlineCvGenerationWorkerService trả điều khiển về OnlineCVsService.
107. OnlineCVsService trả điều khiển về OnlineCvGenerationProcessor để kết thúc xử lý nền.
108. Client gửi GET /online-cvs/:id/generation-jobs/:operationId tới OnlineCVsController trong lần thăm dò nhận kết quả hoàn tất.
109. OnlineCVsController gọi OnlineCVsService.getGenerationJob().
110. OnlineCVsService gọi OnlineCvGenerationStateService.getGenerationState().
111. OnlineCvGenerationStateService truy vấn OnlineCV thuộc ứng viên qua TypeORM.
112. TypeORM ánh xạ bản ghi CV thành đối tượng OnlineCV chứa bản nháp và thông tin tác vụ.
113. Truy vấn OnlineCV trả bản ghi CV và dữ liệu tác vụ cho OnlineCvGenerationStateService.
114. OnlineCvGenerationStateService trả trạng thái tác vụ và dữ liệu CV cho OnlineCVsService.
115. OnlineCVsService gọi operationResponse() với thông tin tác vụ và bản ghi CV.
116. Phương thức operationResponse() đóng gói trạng thái COMPLETE, bản nháp, phiên bản nội dung, mã băm và reviewMetadata từ bản nháp đang chờ duyệt.
117. Phương thức operationResponse() trả phản hồi trạng thái cho OnlineCVsService để gửi về Client.
118. OnlineCVsService trả trạng thái COMPLETE kèm bản nháp, mã băm và thông tin rà soát cho OnlineCVsController.
119. OnlineCVsController trả HTTP 200 cùng kết quả tác vụ cho Client.
120. Client gửi PATCH /online-cvs/:id tới OnlineCVsController với nội dung đã duyệt, phiên bản nội dung dự kiến, mã tác vụ và mã băm bản nháp.
121. Trước khi chạy handler, ValidationPipe của NestJS chuyển phần thân JSON sang UpdateOnlineCVDto.
122. Trong lúc chuyển đổi, ValidationPipe ánh xạ trường generationApproval sang GenerationApprovalDto lồng trong UpdateOnlineCVDto.
123. ValidationPipe kiểm tra expectedContentVersion theo ràng buộc của UpdateOnlineCVDto.
124. ValidationPipe kiểm tra GenerationApprovalDto: operationId phải là UUID và draftHash phải gồm 64 ký tự hex viết thường.
125. ValidationPipe chuyển UpdateOnlineCVDto chứa GenerationApprovalDto hợp lệ vào handler của OnlineCVsController.
126. OnlineCVsController gọi OnlineCVsService.update() với UpdateOnlineCVDto chứa GenerationApprovalDto.
127. OnlineCVsService đọc OnlineCV thuộc ứng viên qua TypeORM.
128. TypeORM ánh xạ bản ghi CV hiện tại thành đối tượng OnlineCV.
129. Truy vấn OnlineCV trả bản ghi hiện tại cho OnlineCVsService.
130. OnlineCVsService gọi approvePendingDraft() để xử lý duyệt trong giao dịch.
131. OnlineCVsService gọi findOne() qua repository của OnlineCV trong giao dịch để đọc và khóa bản ghi CV thuộc ứng viên.
132. TypeORM thực hiện đóng gói dữ liệu của bản ghi đã khóa thành đối tượng OnlineCV, gồm generationSnapshot chứa bản nháp đang chờ duyệt.
133. Truy vấn trả đối tượng OnlineCV đã được ánh xạ cho OnlineCVsService.
134. OnlineCVsService đối chiếu mã tác vụ, mã băm, phiên bản nội dung và thời hạn bản nháp.
135. OnlineCVsService gọi AiCvConsentsService.hasValidConsent() trong giao dịch trước khi lưu.
136. AiCvConsentsService gọi findOne() qua repository của AiCvConsent trong cùng giao dịch để đọc quyền đã cấp.
137. TypeORM ánh xạ bản ghi quyền thành đối tượng AiCvConsent.
138. Truy vấn trả đối tượng AiCvConsent cho AiCvConsentsService để kiểm tra quyền trước khi ghi CV.
139. AiCvConsentsService xác nhận quyền còn hiệu lực cho OnlineCVsService.
140. OnlineCVsService gọi assertPendingDraftSourceCurrent() để xác nhận nguồn vẫn khớp với bản nháp.
141. OnlineCVsService gọi findOne() qua repository của CandidateCareerProfile để đọc và khóa hồ sơ nguồn.
142. TypeORM ánh xạ bản ghi hồ sơ đã khóa thành đối tượng CandidateCareerProfile.
143. Truy vấn trả đối tượng CandidateCareerProfile cho OnlineCVsService để đối chiếu phiên bản nguồn.
144. OnlineCVsService gọi findOne() qua repository của User để đọc và khóa bản ghi ứng viên.
145. TypeORM ánh xạ bản ghi ứng viên đã khóa thành đối tượng User.
146. Truy vấn trả đối tượng User cho OnlineCVsService để kiểm tra lại dữ liệu nguồn.
147. OnlineCVsService gọi update() qua repository của OnlineCV để ghi nội dung đã duyệt, tăng phiên bản nội dung, xóa bản nháp chờ và ghi trạng thái APPROVED.
148. Thao tác update() trả kết quả ghi cho OnlineCVsService.
149. OnlineCVsService đọc lại OnlineCV vừa cập nhật qua TypeORM.
150. TypeORM ánh xạ bản ghi CV vừa lưu thành đối tượng OnlineCV với nội dung và phiên bản mới.
151. Truy vấn OnlineCV trả bản ghi đã lưu cho OnlineCVsService.
152. OnlineCVsService trả CV đã lưu cho OnlineCVsController sau khi giao dịch hoàn tất.
153. OnlineCVsController trả HTTP 200 cùng CV đã lưu cho Client.
