# Tạo CV từ hồ sơ nghề nghiệp: kịch bản Server v4

[Sơ đồ XML](seq-ai-cv-generation-server-profile-success-v4.xml) · [Ảnh PNG](seq-ai-cv-generation-server-profile-success-v4.png) · [Góc nhìn Client v3](seq-ai-cv-generation-client-profile-success-v3.xml)

Ứng viên đã đăng nhập, có hồ sơ đã lưu, còn hạn mức và đã cho phép AI tạo CV. Lần tạo này dùng template1, en-US, không chọn tin tuyển dụng. Nguồn không đổi, hàng đợi Bull hoạt động và bản nháp không có mục bị bỏ sót. Kết quả là một OnlineCV mới được chính ứng viên duyệt lưu; hồ sơ nguồn không bị sửa.

Các bước đóng gói biểu diễn dữ liệu, không phải constructor của interface TypeScript. NestJS dùng ValidationPipe cho DTO; FastAPI dùng Pydantic. TypeORMRepository đại diện repository theo entity; bước đóng gói entity biểu diễn TypeORM ánh xạ bản ghi. CvGenerationPendingDraft là kiểu dữ liệu trong mã nguồn, không có ô riêng trong sơ đồ lớp.

Editor thực tế có thể GET /online-cvs/:id để tải CV tạm và thăm dò nhiều lần. Phần Server không vẽ thao tác tải giao diện, retry, tái sinh từng mục, kiểm tra lặp của worker hay các lời gọi nội bộ nhà cung cấp.

`OnlineCVsController.generateFromProfile()` xử lý yêu cầu đồng bộ: controller chờ `OnlineCVsService.generateFromCareerProfile()` và trả kết quả trong cùng lượt HTTP. Luồng dưới đây dùng `POST /online-cvs/generation-jobs/from-career-profile`: `enqueueGenerationFromCareerProfile()` trả 202 sau khi xếp hàng; worker mới gọi lại service để sinh CV. Mũi tên tự gọi ghi tên phương thức đánh dấu phạm vi thực thi, không phải một lần gọi đệ quy.


## Tiếp nhận yêu cầu

Trong giao dịch giữ chỗ, dịch vụ kiểm tra quyền dùng mẫu, consent CV_GENERATION, hạn mức và Idempotency-Key. Hồ sơ được khóa khi chốt phiên bản nguồn. Bull chỉ nhận tác vụ sau khi giao dịch lưu CV tạm đã commit.

1. Client gửi POST /online-cvs/generation-jobs/from-career-profile tới OnlineCVsController với Idempotency-Key mới.
2. OnlineCVsController chuyển tham số tạo CV sang GenerateFromCareerProfileDto.
3. GenerateFromCareerProfileDto kiểm tra templateType, locale và expectedProfileVersion.
4. GenerateFromCareerProfileDto trả DTO hợp lệ cho OnlineCVsController.
5. OnlineCVsController bắt đầu enqueueGenerationFromCareerProfile() để nhận DTO hợp lệ và khóa yêu cầu.
6. OnlineCVsController gọi enqueueGenerationFromCareerProfile() của OnlineCVsService với DTO, ứng viên và khóa yêu cầu.
7. OnlineCVsService bắt đầu reserveGenerationFromCareerProfile() để giữ chỗ cho CV mới trong giao dịch.
8. OnlineCVsService yêu cầu TypeORMRepository đọc hồ sơ nguồn.
9. TypeORMRepository gọi findOne() trên CandidateCareerProfile, theo userId với khóa ghi.
10. TypeORMRepository chuyển bản ghi sang CandidateCareerProfile.
11. CandidateCareerProfile đóng gói các trường của bản ghi thành đối tượng CandidateCareerProfile.
12. CandidateCareerProfile trả CandidateCareerProfile cho TypeORMRepository.
13. TypeORMRepository trả CandidateCareerProfile cho OnlineCVsService.
14. OnlineCVsService gọi save(placeholder) của TypeORMRepository để lưu OnlineCV mới ở chế độ EDITOR_ONLY, phiên bản 1, trạng thái QUEUED.
15. TypeORMRepository trả CV tạm đã lưu cho OnlineCVsService.
16. OnlineCVsService chuyển định danh CV và phiên bản nguồn sang CvGenerationJobData.
17. CvGenerationJobData đóng gói operationId, cvId và nguồn CAREER_PROFILE.
18. CvGenerationJobData trả dữ liệu tác vụ cho OnlineCVsService.
19. OnlineCVsService gọi add(generate-cv) của BullQueue trên hàng đợi online-cv-generation.
20. BullQueue trả xác nhận đã xếp hàng cho OnlineCVsService.
21. OnlineCVsService trả onlineCvId, operationId và trạng thái QUEUED cho OnlineCVsController.
22. OnlineCVsController trả HTTP 202 Accepted cùng hai mã để thăm dò cho Client.

## Sinh và lưu bản nháp

Đây là một thứ tự chạy hợp lệ: worker bắt đầu sau phản hồi 202. Trước khi nhận việc, worker đối chiếu chủ sở hữu, consent, thời hạn và phiên bản. Đường gọi execute_agent bao gồm adapter và nhà cung cấp hỗ trợ đầu ra theo schema; không tách từng lần chuyển tiếp.

23. BullQueue chuyển tác vụ generate-cv tới OnlineCvGenerationProcessor.
24. OnlineCvGenerationProcessor bắt đầu handleGeneration() để nhận dữ liệu từ Bull.
25. OnlineCvGenerationProcessor gọi processGenerationJob(job.data) của OnlineCVsService.
26. OnlineCVsService giao dữ liệu tác vụ và callback tạo CV cho OnlineCvGenerationWorkerService.
27. OnlineCvGenerationWorkerService bắt đầu processGenerationJob() để xử lý tác vụ CAREER_PROFILE.
28. OnlineCvGenerationWorkerService gọi setGenerationStatus(RUNNING) của OnlineCvGenerationStateService.
29. OnlineCvGenerationStateService trả xác nhận đã nhận việc cho OnlineCvGenerationWorkerService.
30. OnlineCvGenerationWorkerService gọi callback của OnlineCVsService với cvId và phiên bản nguồn đã giữ chỗ.
31. OnlineCVsService bắt đầu generateFromCareerProfile() để sinh bản nháp cho CV đã giữ chỗ.
32. OnlineCVsService gọi requireMine(user) của CandidateCareerProfileService.
33. CandidateCareerProfileService yêu cầu TypeORMRepository đọc hồ sơ để sinh CV.
34. TypeORMRepository gọi findOne() trên CandidateCareerProfile, theo userId.
35. TypeORMRepository chuyển bản ghi sang CandidateCareerProfile.
36. CandidateCareerProfile đóng gói các trường của bản ghi thành đối tượng CandidateCareerProfile.
37. CandidateCareerProfile trả CandidateCareerProfile cho TypeORMRepository.
38. TypeORMRepository trả CandidateCareerProfile cho CandidateCareerProfileService.
39. CandidateCareerProfileService trả hồ sơ của ứng viên cho OnlineCVsService.
40. OnlineCVsService chuyển dữ liệu hồ sơ đã lọc sang CvDraftRequest (NestJS).
41. CvDraftRequest (NestJS) đóng gói candidate, locale và phiên bản nguồn.
42. CvDraftRequest (NestJS) trả yêu cầu sinh CV cho OnlineCVsService.
43. OnlineCVsService gọi generateCvDraftReview() của AiServiceClient với yêu cầu không chứa email, điện thoại hay địa chỉ liên hệ.
44. AiServiceClient kiểm tra yêu cầu rồi gửi POST /internal/v1/cv/draft tới cv_generator.router với X-Cv-Review-Metadata: true.
45. cv_generator.router chuyển JSON yêu cầu sang CvDraftRequest (Pydantic).
46. CvDraftRequest (Pydantic) kiểm tra schema đầu vào bằng Pydantic.
47. CvDraftRequest (Pydantic) trả CvDraftRequest hợp lệ cho cv_generator.router.
48. cv_generator.router gọi generate_with_review() của CvGenerationAgent.
49. CvGenerationAgent gọi execute_agent() của execute_agent với schema đầu ra CvGenerationContent.
50. execute_agent trả AgentResult có đầu ra có cấu trúc cho CvGenerationAgent.
51. CvGenerationAgent chuyển đầu ra của mô hình sang CvGenerationContent.
52. CvGenerationContent kiểm tra nội dung bằng model_validate().
53. CvGenerationContent trả nội dung CV hợp lệ cho CvGenerationAgent.
54. CvGenerationAgent trả bản nháp và dữ liệu đối chiếu nguồn cho cv_generator.router.
55. cv_generator.router chuyển draft và review_metadata sang CvDraftReviewEnvelope.
56. CvDraftReviewEnvelope đóng gói phản hồi với implementation=agent.
57. CvDraftReviewEnvelope trả gói kết quả duyệt cho cv_generator.router.
58. cv_generator.router trả HTTP 200 cùng gói kết quả cho AiServiceClient.
59. AiServiceClient chuyển kết quả và yêu cầu gốc sang CvDraftReviewResponse.
60. CvDraftReviewResponse đối chiếu bằng validateCvDraftReviewResponse().
61. CvDraftReviewResponse trả kết quả đã kiểm tra cho AiServiceClient.
62. AiServiceClient trả bản nháp đã kiểm tra cho OnlineCVsService.
63. OnlineCVsService yêu cầu TypeORMRepository khóa CV tạm để ghi nháp.
64. TypeORMRepository gọi findOne() trên OnlineCV, theo cvId, userId và isDeleted=false với khóa ghi.
65. TypeORMRepository chuyển bản ghi sang OnlineCV.
66. OnlineCV đóng gói các trường của bản ghi thành đối tượng OnlineCV.
67. OnlineCV trả OnlineCV cho TypeORMRepository.
68. TypeORMRepository trả OnlineCV cho OnlineCVsService.
69. OnlineCVsService chuyển bản nháp và thông tin duyệt sang CvGenerationPendingDraft.
70. CvGenerationPendingDraft đóng gói draftHash, expectedContentVersion và hạn duyệt.
71. CvGenerationPendingDraft trả pendingDraft cho OnlineCVsService.
72. OnlineCVsService gọi update(snapshot, revision) của TypeORMRepository để lưu generationSnapshot.pendingDraft, đánh dấu COMPLETE/PENDING, giữ nguyên nội dung CV.
73. TypeORMRepository trả UpdateResult với affected=1 cho OnlineCVsService.
74. OnlineCVsService yêu cầu TypeORMRepository đọc lại CV có bản nháp.
75. TypeORMRepository gọi findOneOrFail() trên OnlineCV, theo cvId, userId và isDeleted=false trong giao dịch.
76. TypeORMRepository chuyển bản ghi sang OnlineCV.
77. OnlineCV đóng gói các trường của bản ghi thành đối tượng OnlineCV.
78. OnlineCV trả OnlineCV cho TypeORMRepository.
79. TypeORMRepository trả OnlineCV cho OnlineCVsService.
80. OnlineCVsService trả kết quả tác vụ cùng bản nháp chờ duyệt cho OnlineCvGenerationWorkerService.
81. OnlineCvGenerationWorkerService gọi finishGeneration(COMPLETE) của OnlineCvGenerationStateService.
82. OnlineCvGenerationStateService trả quyền điều khiển vì tác vụ đã COMPLETE cho OnlineCvGenerationWorkerService.
83. OnlineCvGenerationWorkerService trả quyền điều khiển sau khi xử lý cho OnlineCVsService.
84. OnlineCVsService trả quyền điều khiển để kết thúc tác vụ cho OnlineCvGenerationProcessor.

## Trả kết quả chờ duyệt

Giao dịch ghi nháp đã kiểm tra lại nguồn và consent, khóa CV thuộc ứng viên rồi mới ghi. COMPLETE là trạng thái tác vụ; PENDING là trạng thái duyệt. Sơ đồ chỉ chọn lần thăm dò nhận kết quả này.

85. Client gửi GET /online-cvs/:id/generation-jobs/:operationId tới OnlineCVsController bằng hai mã nhận ở phản hồi 202.
86. OnlineCVsController bắt đầu getGenerationJob() để nhận mã CV và mã tác vụ.
87. OnlineCVsController gọi getGenerationJob() của OnlineCVsService.
88. OnlineCVsService gọi getGenerationState() của OnlineCvGenerationStateService.
89. OnlineCvGenerationStateService yêu cầu TypeORMRepository đọc CV để trả kết quả.
90. TypeORMRepository gọi findOne() trên OnlineCV, theo mã CV và chủ sở hữu, chỉ lấy CV chưa xóa.
91. TypeORMRepository chuyển bản ghi sang OnlineCV.
92. OnlineCV đóng gói các trường của bản ghi thành đối tượng OnlineCV.
93. OnlineCV trả OnlineCV cho TypeORMRepository.
94. TypeORMRepository trả OnlineCV cho OnlineCvGenerationStateService.
95. OnlineCvGenerationStateService trả CV và metadata khớp operationId cho OnlineCVsService.
96. OnlineCVsService trả draft, draftHash và expectedContentVersion cho OnlineCVsController.
97. OnlineCVsController trả HTTP 200 cùng draft, trạng thái COMPLETE và reviewStatus=PENDING cho Client.

## Ứng viên duyệt và lưu

Ứng viên xem bản nháp rồi chọn Lưu CV. PATCH mang nội dung đã duyệt và định danh của đúng bản nháp. Trong giao dịch duyệt, dịch vụ kiểm tra lại consent, thời hạn, phiên bản CV, draftHash và mã băm của nguồn hiện hành trước khi cập nhật.

98. Sau khi ứng viên xác nhận lưu, Client gửi PATCH /online-cvs/:id tới OnlineCVsController.
99. OnlineCVsController chuyển nội dung CV đã duyệt sang UpdateOnlineCVDto.
100. UpdateOnlineCVDto kiểm tra nội dung và expectedContentVersion.
101. UpdateOnlineCVDto trả dữ liệu cập nhật cho OnlineCVsController.
102. OnlineCVsController chuyển generationApproval lồng trong DTO sang GenerationApprovalDto.
103. GenerationApprovalDto kiểm tra operationId và draftHash.
104. GenerationApprovalDto trả xác nhận duyệt hợp lệ cho OnlineCVsController.
105. OnlineCVsController bắt đầu update() để nhận nội dung CV và xác nhận duyệt.
106. OnlineCVsController gọi update() của OnlineCVsService với mã CV, DTO và ứng viên.
107. OnlineCVsService yêu cầu TypeORMRepository đọc CV đang chờ duyệt.
108. TypeORMRepository gọi findOne() trên OnlineCV, theo mã CV, kiểm tra quyền sở hữu.
109. TypeORMRepository chuyển bản ghi sang OnlineCV.
110. OnlineCV đóng gói các trường của bản ghi thành đối tượng OnlineCV.
111. OnlineCV trả OnlineCV cho TypeORMRepository.
112. TypeORMRepository trả OnlineCV cho OnlineCVsService.
113. OnlineCVsService bắt đầu approvePendingDraft() để duyệt đúng bản nháp trong giao dịch.
114. OnlineCVsService yêu cầu TypeORMRepository khóa CV để duyệt.
115. TypeORMRepository gọi findOne() trên OnlineCV, theo mã CV, userId và isDeleted=false với khóa ghi.
116. TypeORMRepository chuyển bản ghi sang OnlineCV.
117. OnlineCV đóng gói các trường của bản ghi thành đối tượng OnlineCV.
118. OnlineCV trả OnlineCV cho TypeORMRepository.
119. TypeORMRepository trả OnlineCV cho OnlineCVsService.
120. OnlineCVsService yêu cầu TypeORMRepository đọc nguồn để đối chiếu phiên bản.
121. TypeORMRepository gọi findOne() trên CandidateCareerProfile, theo sourceProfileId và userId với khóa ghi.
122. TypeORMRepository chuyển bản ghi sang CandidateCareerProfile.
123. CandidateCareerProfile đóng gói các trường của bản ghi thành đối tượng CandidateCareerProfile.
124. CandidateCareerProfile trả CandidateCareerProfile cho TypeORMRepository.
125. TypeORMRepository trả CandidateCareerProfile cho OnlineCVsService.
126. OnlineCVsService gọi update(approved CV) của TypeORMRepository để ghi nội dung đã duyệt, bỏ pendingDraft, đặt APPROVED và tăng contentVersion từ 1 lên 2.
127. TypeORMRepository trả UpdateResult với affected=1 cho OnlineCVsService.
128. OnlineCVsService yêu cầu TypeORMRepository đọc lại CV đã duyệt.
129. TypeORMRepository gọi findOneOrFail() trên OnlineCV, theo mã CV, userId và isDeleted=false trong giao dịch.
130. TypeORMRepository chuyển bản ghi sang OnlineCV.
131. OnlineCV đóng gói các trường của bản ghi thành đối tượng OnlineCV.
132. OnlineCV trả OnlineCV cho TypeORMRepository.
133. TypeORMRepository trả OnlineCV cho OnlineCVsService.
134. OnlineCVsService trả OnlineCV đã commit, phiên bản 2 cho OnlineCVsController.
135. OnlineCVsController trả HTTP 200 cùng CV đã lưu, không kèm generationSnapshot cho Client.
