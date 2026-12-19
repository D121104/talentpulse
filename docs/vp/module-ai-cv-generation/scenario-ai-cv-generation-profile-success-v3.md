# Kịch bản tạo CV AI từ hồ sơ nghề nghiệp, luồng thành công v3

## Phạm vi và điều kiện

Ứng viên đã đăng nhập với role USER, hồ sơ nghề nghiệp đã lưu và không còn thay đổi chưa lưu. Hồ sơ đủ dữ liệu để AI sinh bản nháp không có omission hoặc warning. Ứng viên chọn template1, tiếng Anh (en-US), không chọn tin tuyển dụng. Đã có CV trong tài khoản, nhưng số CV còn dưới hạn mức; Idempotency-Key của yêu cầu là khóa mới. Consent CV_GENERATION và dữ liệu nguồn giữ nguyên đến lúc duyệt; tác vụ và bản nháp chưa hết hạn. Redis và worker đã bật; đường đi chọn BedrockNovaGenerationAdapter với model Kimi hỗ trợ structured output.

Đường đi được chọn gồm tiếp nhận 202, editor đọc CV tạm, worker sinh bản nháp COMPLETE, lần thăm dò nhận kết quả hoàn tất và ứng viên duyệt lưu. Không thể hiện các lần thăm dò trung gian, nhánh lỗi, hủy, tạo lại, chọn job, cấp consent, chỉnh sửa hồ sơ hoặc xuất PDF. Worker có thể chạy xen kẽ các HTTP request; thứ tự vẽ chọn trường hợp editor đọc CV tạm trước khi worker bắt đầu. HTTP 202 chỉ xác nhận đã xếp hàng, không chứa kết quả AI.

## Quy ước và đối chiếu

- Mỗi dòng đánh số tương ứng đúng một message của XML; Client và Server đánh số riêng từ 1, Automatic + Single Level trên CE18.
- DTO/interface TypeScript và entity hydration là thao tác mô hình hóa dữ liệu, không phải constructor hay method runtime do ứng dụng tự khai báo. Validation thực tế do NestJS ValidationPipe/class-validator, validateCvDraftRequest(), validateCvDraftReviewResponse() và Pydantic thực hiện.
- TypeORMRepository là abstraction có sẵn trong Detailed Class, đại diện cho repository theo entity và EntityManager trong giao dịch. Truy vấn đi service -> repository -> self-method repository -> entity mapping -> repository -> service; count/query/update chỉ trả kết quả tương ứng, không giả làm entity.
- Self-message gắn cả hai đầu vào overlap; overlap kéo dài qua các lời gọi xuống dưới và đóng ngầm, không có dashed self-return. Chuỗi helper lồng nhau trên cùng invocation dùng chung một overlap để không chồng quá hai tầng; callback vào service có activation riêng và không đóng invocation ngoài.
- Hàng đợi thực tế dùng @nestjs/bull và package bull, tên online-cv-generation, process generate-cv. BullQueue là participant hạ tầng bổ sung; không đổi ứng dụng sang BullMQ. Dispatch là bất đồng bộ, không có phản hồi HTTP từ worker; activation bên gửi đóng ngay sau dispatch.
- Baseline là detailed-class-ai-cv-generation-template-v2.xml và orm-ai-cv-generation-schema-v2.xml. CvDraftRequest được ghi kèm NestJS/Pydantic để phân biệt hai kiểu cùng tên. UpdateOnlineCVDto phía frontend có trong cvTypes.ts nhưng thiếu class riêng trong package Client; dùng nhãn UpdateOnlineCVDto (Client), không sửa sơ đồ lớp cũ.
- Detailed Class rút gọn các private helper, API findOne() và UsersService.getUserMaxCvLimit(). Các tên trong kịch bản được đối chiếu mã nguồn; lời gọi provider được thể hiện qua BedrockNovaGenerationAdapter.generate_structured(). StructuredModelPort là protocol của adapter, không phải provider và không được thêm như một đối tượng gọi trung gian. Các thao tác render, state và effect của React được mô hình hóa nội bộ component, không giả định đó là method class runtime.
- Việc tạo CV tạm là create() rồi save(); staging chỉ ghi pendingDraft và revision. stageCareerProfileAgentDraft() đã đặt metadata COMPLETE, vì vậy finishGeneration() đọc trạng thái rồi kết thúc, không có update COMPLETE thứ hai. Chỉ PATCH có generationApproval sau thao tác Lưu CV mới ghi nội dung đã duyệt; EDITOR_ONLY được giữ nguyên, không ghi đè CV khác.
- invalidateUserCvSkillsCache() là helper gọi Redis best-effort sau commit; sơ đồ giữ ở mức self-method vì cache không có class riêng trong baseline. Các helper thuần tính toán và plumbing framework khác không được khai triển thành participant mới.

## Cơ sở mã nguồn

- frontend/src/pages/cv/CareerProfilePage.tsx: handleGenerate().
- frontend/src/pages/cv/CVEditorPage.tsx: effect tải CV, pollGenerationJob(), applyTerminalGenerationResult(), applyGeneratedDraft(), buildCvPayload(), persistCv(), handleSaveCV().
- frontend/src/lib/careerProfileApi.ts, frontend/src/lib/cvApi.ts, frontend/src/lib/careerProfileTypes.ts, frontend/src/lib/cvTypes.ts.
- backend/src/online-cvs/online-cvs.controller.ts; backend/src/online-cvs/online-cvs.service.ts: reserveGenerationFromCareerProfile(), generateProfileWithinDeadline(), stageCareerProfileAgentDraft(), approvePendingDraft().
- backend/src/online-cvs/online-cv-generation.processor.ts, online-cv-generation-worker.service.ts, online-cv-generation-state.service.ts và async-cv-generation.types.ts.
- backend/src/ai-consents/ai-cv-consents.service.ts; backend/src/candidate-career-profile/candidate-career-profile.service.ts; backend/src/online-cvs/dto/update-online-cv.dto.ts.
- backend/src/ai-matching/ai-service.client.ts, ai-service.transport.ts và ai-service.cv-draft.ts.
- ai-service/src/talentpulse_ai/modules/cv_generator/router.py, agent.py và schemas.py; ai-service/src/talentpulse_ai/agent_foundation/execution.py, model.py và contracts.py.
- ai-service/src/talentpulse_ai/main.py: CvGenerationAgent nhận AgentModelAdapter(direct_output=True); ai-service/src/talentpulse_ai/infrastructure/llm/bedrock.py: generate_structured() chỉ chấp nhận các model Kimi trong allowlist.

## Kịch bản Client

Sơ đồ: [seq-ai-cv-generation-client-profile-success-v3.xml](./seq-ai-cv-generation-client-profile-success-v3.xml); ảnh: [seq-ai-cv-generation-client-profile-success-v3.png](./seq-ai-cv-generation-client-profile-success-v3.png). Tổng 53 thông điệp.

1. Ứng viên chọn mẫu template1, chọn tiếng Anh (en-US) và nhấn Tạo CV bằng AI trên CareerProfilePage.tsx.
2. CareerProfilePage.tsx chạy handleGenerate() để chuẩn bị yêu cầu tạo CV từ hồ sơ đã lưu.
3. CareerProfilePage.tsx chuyển mẫu CV, ngôn ngữ và phiên bản của hồ sơ đã lưu sang GenerateCareerProfileCvRequest.
4. GenerateCareerProfileCvRequest đóng gói templateType=template1, locale=en-US và expectedProfileVersion.
5. GenerateCareerProfileCvRequest trả yêu cầu tạo CV cho CareerProfilePage.tsx.
6. CareerProfilePage.tsx gọi careerProfileApi.generateCvJob() với yêu cầu tạo CV, Idempotency-Key mới và thông tin xác thực.
7. careerProfileApi gửi POST /online-cvs/generation-jobs/from-career-profile tới Server, kèm yêu cầu tạo CV và header Idempotency-Key.
8. Server trả HTTP 202 Accepted cho careerProfileApi với onlineCvId, operationId, status=QUEUED, pollAfterSeconds=5 và acceptedAt. Phản hồi xác nhận đã xếp hàng và không kèm bản nháp.
9. careerProfileApi chuyển dữ liệu phản hồi sang GenerateOnlineCVJobAcceptedResponse.
10. GenerateOnlineCVJobAcceptedResponse đọc onlineCvId, operationId, status, pollAfterSeconds và acceptedAt.
11. GenerateOnlineCVJobAcceptedResponse trả thông tin tác vụ đã tiếp nhận cho careerProfileApi.
12. careerProfileApi trả GenerateOnlineCVJobAcceptedResponse cho CareerProfilePage.tsx.
13. CareerProfilePage.tsx gọi navigate() tới /cv-editor/:onlineCvId?generation=:operationId.
14. CareerProfilePage.tsx đưa ứng viên sang trình chỉnh sửa CV và hiển thị thông báo đã tiếp nhận yêu cầu.
15. Ứng viên xem tiến độ tạo CV trên CVEditorPage.tsx.
16. CVEditorPage.tsx chạy useEffect để tải CV theo mã trên URL.
17. CVEditorPage.tsx gọi onlineCvApi.findOne() với onlineCvId.
18. onlineCvApi gửi GET /online-cvs/:id tới Server.
19. Server trả HTTP 200 với CV tạm của ứng viên cho onlineCvApi.
20. onlineCvApi trả OnlineCV tạm, gồm contentVersion và locale trong revision, cho CVEditorPage.tsx.
21. CVEditorPage.tsx chạy pollGenerationJob() để kiểm tra trạng thái tác vụ.
22. CVEditorPage.tsx gọi onlineCvApi.getGenerationJob() với onlineCvId và operationId.
23. onlineCvApi gửi GET /online-cvs/:id/generation-jobs/:operationId tới Server ở lần thăm dò nhận kết quả hoàn tất.
24. Server trả HTTP 200 cho onlineCvApi với status=COMPLETE, reviewStatus=PENDING, operationId, draft, current, draftHash, contentVersion và reviewMetadata.
25. onlineCvApi chuyển dữ liệu phản hồi sang GenerateOnlineCVJobStatusResponse.
26. GenerateOnlineCVJobStatusResponse đọc trạng thái COMPLETE cùng draft, current, contentVersion, operationId, draftHash và reviewMetadata của bản nháp chờ duyệt.
27. GenerateOnlineCVJobStatusResponse trả kết quả tạo CV cho onlineCvApi.
28. onlineCvApi trả GenerateOnlineCVJobStatusResponse cho CVEditorPage.tsx.
29. CVEditorPage.tsx chạy applyTerminalGenerationResult() để xử lý kết quả COMPLETE.
30. CVEditorPage.tsx chạy applyGeneratedDraft() để chuẩn bị đưa bản nháp lên trình chỉnh sửa.
31. CVEditorPage.tsx chuyển operationId và draftHash sang GenerationApproval.
32. GenerationApproval đóng gói operationId và draftHash để gửi khi ứng viên duyệt lưu.
33. GenerationApproval trả thông tin xác nhận bản nháp cho CVEditorPage.tsx.
34. CVEditorPage.tsx chuyển fieldOriginsByPath và omissionsByPath sang CVGenerationReviewMetadata.
35. CVGenerationReviewMetadata đọc nguồn của từng trường từ fieldOriginsByPath và lý do lược bỏ từ omissionsByPath.
36. CVGenerationReviewMetadata trả thông tin rà soát cho CVEditorPage.tsx.
37. CVEditorPage.tsx gọi mapGeneratedDraftResponse() để đọc các trường của draft rồi điền bản nháp vào biểu mẫu, giữ thông tin liên hệ đã tải từ CV tạm.
38. CVEditorPage.tsx dừng thăm dò và xóa tham số generation khỏi URL. Bản nháp vẫn chờ duyệt.
39. CVEditorPage.tsx hiển thị bản nháp và thông tin rà soát cho ứng viên.
40. Ứng viên rà soát bản nháp và nhấn Lưu CV trên CVEditorPage.tsx.
41. CVEditorPage.tsx chạy handleSaveCV() để xử lý thao tác lưu.
42. CVEditorPage.tsx gọi persistCv(true) để lưu CV và về danh sách sau khi lưu.
43. CVEditorPage.tsx gọi buildCvPayload() để lấy nội dung đã duyệt từ biểu mẫu. Dữ liệu gửi đi không chứa generationMode=EDITOR_ONLY hay htmlContent.
44. CVEditorPage.tsx chuyển nội dung CV, expectedContentVersion và generationApproval sang UpdateOnlineCVDto (Client).
45. UpdateOnlineCVDto (Client) đóng gói nội dung cần lưu cùng expectedContentVersion và generationApproval.
46. UpdateOnlineCVDto (Client) trả dữ liệu cập nhật CV cho CVEditorPage.tsx.
47. CVEditorPage.tsx gọi onlineCvApi.update() với onlineCvId và UpdateOnlineCVDto (Client).
48. onlineCvApi gửi PATCH /online-cvs/:id tới Server, kèm nội dung đã duyệt, expectedContentVersion và generationApproval.
49. Server trả HTTP 200 với CV đã lưu cho onlineCvApi.
50. onlineCvApi trả OnlineCV đã lưu, gồm contentVersion mới, cho CVEditorPage.tsx.
51. CVEditorPage.tsx cập nhật contentVersion, xóa pendingApproval và pendingReviewMetadata, rồi đánh dấu CV đã lưu.
52. CVEditorPage.tsx gọi navigate() tới /my-cv kèm thông báo lưu thành công.
53. CVEditorPage.tsx đưa ứng viên về danh sách CV, nơi hiển thị thông báo lưu thành công.

## Kịch bản Server

Sơ đồ: [seq-ai-cv-generation-server-profile-success-v3.xml](./seq-ai-cv-generation-server-profile-success-v3.xml); ảnh: [seq-ai-cv-generation-server-profile-success-v3.png](./seq-ai-cv-generation-server-profile-success-v3.png). Tổng 358 thông điệp.

Bản Server đã rút gọn 47 self-message nội bộ của service/controller và AI orchestration, gồm các wrapper approvePendingDraft(), assertGenerationPrerequisites(), chuẩn hóa, kiểm tra và bookkeeping. Các self-method helper trong phần quy ước chung không được vẽ riêng ở bản Server này, kể cả invalidateUserCvSkillsCache() và validateCvDraftRequest() nội bộ AiServiceClient; mã nguồn vẫn thực hiện các thao tác đó. Giữ nguyên mọi tương tác liên đối tượng, toàn bộ 40 self-method repository, 32 bước đóng gói/hydrate entity và 23 bước DTO/schema đóng gói hoặc kiểm tra. Các lời gọi xuống dưới trực thuộc invocation bên ngoài; chỉ Repository, Entity và DTO/schema còn overlap cho self-message.

1. Client gọi POST /online-cvs/generation-jobs/from-career-profile tới OnlineCVsController với Idempotency-Key mới.
2. OnlineCVsController chuyển templateType=template1, locale=en-US và expectedProfileVersion sang GenerateFromCareerProfileDto.
3. GenerateFromCareerProfileDto được ValidationPipe của NestJS chuyển đổi và kiểm tra templateType, locale, expectedProfileVersion trước handler.
4. GenerateFromCareerProfileDto trả dữ liệu đã xử lý cho OnlineCVsController.
5. OnlineCVsController gọi enqueueGenerationFromCareerProfile() của OnlineCVsService với DTO hợp lệ, ứng viên và Idempotency-Key.
6. OnlineCVsService gọi lockScope() của AiCvConsentsService với manager, userId và scope=CV_GENERATION trong giao dịch.
7. AiCvConsentsService gọi query() của TypeORMRepository với EntityManager, SELECT pg_advisory_xact_lock và tham số userId, scope.
8. TypeORMRepository thực hiện query() qua EntityManager để lấy khóa giao dịch cho phạm vi consent.
9. TypeORMRepository trả kết quả lấy khóa cho AiCvConsentsService.
10. AiCvConsentsService trả điều khiển sau khi lấy khóa cho OnlineCVsService.
11. OnlineCVsService gọi hasValidConsent() của AiCvConsentsService với userId, scope, consentVersion, policyHash, manager của giao dịch.
12. AiCvConsentsService gọi findOne() của TypeORMRepository với repository của AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
13. TypeORMRepository thực hiện phương thức findOne() trên AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
14. TypeORMRepository chuyển dữ liệu truy xuất sang AiCvConsent.
15. AiCvConsent đóng gói dữ liệu bản ghi thành đối tượng AiCvConsent.
16. AiCvConsent trả đối tượng AiCvConsent đã ánh xạ cho TypeORMRepository.
17. TypeORMRepository trả đối tượng AiCvConsent cho AiCvConsentsService.
18. AiCvConsentsService trả true cho OnlineCVsService.
19. OnlineCVsService gọi findOne() của TypeORMRepository với repository của User, user._id, isDeleted=false, pessimistic_write trong giao dịch.
20. TypeORMRepository thực hiện phương thức findOne() trên User, user._id, isDeleted=false, pessimistic_write trong giao dịch.
21. TypeORMRepository chuyển dữ liệu truy xuất sang User.
22. User đóng gói dữ liệu bản ghi thành đối tượng User.
23. User trả đối tượng User đã ánh xạ cho TypeORMRepository.
24. TypeORMRepository trả đối tượng User cho OnlineCVsService.
25. OnlineCVsService gọi findOne() của TypeORMRepository với repository của CandidateCareerProfile, userId=user._id, pessimistic_write trong giao dịch.
26. TypeORMRepository thực hiện phương thức findOne() trên CandidateCareerProfile, userId=user._id, pessimistic_write trong giao dịch.
27. TypeORMRepository chuyển dữ liệu truy xuất sang CandidateCareerProfile.
28. CandidateCareerProfile đóng gói dữ liệu bản ghi thành đối tượng CandidateCareerProfile.
29. CandidateCareerProfile trả đối tượng CandidateCareerProfile đã ánh xạ cho TypeORMRepository.
30. TypeORMRepository trả đối tượng CandidateCareerProfile cho OnlineCVsService.
31. OnlineCVsService gọi find() của TypeORMRepository với repository của OnlineCV, userId=user._id, isDeleted=false trong giao dịch.
32. TypeORMRepository thực hiện phương thức find() trên OnlineCV, userId=user._id, isDeleted=false trong giao dịch.
33. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
34. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV trong danh sách.
35. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
36. TypeORMRepository trả danh sách CV hiện có để kiểm tra Idempotency-Key chưa dùng cho OnlineCVsService.
37. OnlineCVsService gọi count() của TypeORMRepository với repository của OnlineCV, userId=user._id, isDeleted=false trong giao dịch.
38. TypeORMRepository thực hiện phương thức count() trên OnlineCV, userId=user._id, isDeleted=false trong giao dịch.
39. TypeORMRepository trả số CV chưa vượt hạn mức cho OnlineCVsService.
40. OnlineCVsService gọi getUserMaxCvLimit() của UsersService với userInDb.
41. UsersService trả hạn mức CV để đối chiếu số CV hiện tại cho OnlineCVsService.
42. OnlineCVsService chuyển operationId mới, idempotencyKeyHash, cvId mới, kind=CAREER_PROFILE, status=QUEUED, userId, sourceProfileId, sourceProfileVersion, expectedContentVersion=1, sourceVersion, consentVersion, consentPolicyHash, templateType, locale, targetJobId=null, attempts=1 và createdAt sang CvGenerationMetadata.
43. CvGenerationMetadata đóng gói dữ liệu gồm operationId mới, idempotencyKeyHash, cvId mới, kind=CAREER_PROFILE, status=QUEUED, userId, sourceProfileId, sourceProfileVersion, expectedContentVersion=1, sourceVersion, consentVersion, consentPolicyHash, templateType, locale, targetJobId=null, attempts=1 và createdAt.
44. CvGenerationMetadata trả dữ liệu đã xử lý cho OnlineCVsService.
45. OnlineCVsService gọi create() của TypeORMRepository với repository của OnlineCV và dữ liệu CV tạm EDITOR_ONLY, contentVersion=1, generationSnapshot nguồn, revision.sourceTrace.generation=QUEUED.
46. TypeORMRepository thực hiện create() để dựng OnlineCV trong bộ nhớ, chưa ghi PostgreSQL.
47. TypeORMRepository chuyển mã CV, chủ sở hữu, dữ liệu nguồn, templateType, contentVersion và revision sang OnlineCV.
48. OnlineCV đóng gói dữ liệu thành thực thể CV tạm trong bộ nhớ.
49. OnlineCV trả dữ liệu đã xử lý cho TypeORMRepository.
50. TypeORMRepository trả OnlineCV tạm chưa lưu cho OnlineCVsService.
51. OnlineCVsService gọi save() của TypeORMRepository với repository của OnlineCV và CV tạm vừa tạo trong giao dịch.
52. TypeORMRepository thực hiện save() để lưu CV tạm mới vào PostgreSQL trong giao dịch.
53. TypeORMRepository chuyển dữ liệu thực thể đã lưu sang OnlineCV.
54. OnlineCV đóng gói thực thể đã lưu cùng các trường do cơ sở dữ liệu cung cấp.
55. OnlineCV trả dữ liệu đã xử lý cho TypeORMRepository.
56. TypeORMRepository trả OnlineCV đã lưu, gồm _id cho OnlineCVsService.
57. OnlineCVsService chuyển operationId, idempotencyKeyHash, userId, cvId, kind=CAREER_PROFILE, sourceProfileId, sourceProfileVersion, expectedContentVersion=1, sourceVersion, consentVersion, consentPolicyHash, templateType, locale và targetJobId=null sang CvGenerationJobData.
58. CvGenerationJobData đóng gói dữ liệu gồm operationId, idempotencyKeyHash, userId, cvId, kind=CAREER_PROFILE, sourceProfileId, sourceProfileVersion, expectedContentVersion=1, sourceVersion, consentVersion, consentPolicyHash, templateType, locale và targetJobId=null.
59. CvGenerationJobData trả dữ liệu đã xử lý cho OnlineCVsService.
60. OnlineCVsService gọi add(generate-cv) của BullQueue với CvGenerationJobData, jobId=operationId, attempts=1 trên queue online-cv-generation.
61. BullQueue trả xác nhận tác vụ đã được xếp hàng cho OnlineCVsService.
62. OnlineCVsService trả phản hồi tiếp nhận QUEUED cho OnlineCVsController.
63. OnlineCVsController trả HTTP 202 Accepted, onlineCvId, operationId, status=QUEUED và pollAfterSeconds=5 cho Client.
64. Client gọi GET /online-cvs/:id tới OnlineCVsController khi editor mở.
65. OnlineCVsController gọi findOne() của OnlineCVsService với mã CV và ứng viên hiện tại.
66. OnlineCVsService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=id, userId=user._id, isDeleted=false.
67. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=id, userId=user._id, isDeleted=false.
68. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
69. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
70. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
71. TypeORMRepository trả đối tượng OnlineCV cho OnlineCVsService.
72. OnlineCVsService trả CV tạm thuộc ứng viên cho OnlineCVsController.
73. OnlineCVsController trả HTTP 200 cùng CV tạm, contentVersion và revision cho Client.
74. BullQueue giao tác vụ generate-cv bất đồng bộ cho OnlineCvGenerationProcessor.handleGeneration().
75. OnlineCvGenerationProcessor gọi processGenerationJob() của OnlineCVsService với job.data.
76. OnlineCVsService gọi processGenerationJob() của OnlineCvGenerationWorkerService với CvGenerationJobData và handlers.generateFromCareerProfile.
77. OnlineCvGenerationWorkerService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
78. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
79. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
80. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
81. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
82. TypeORMRepository trả đối tượng OnlineCV cho OnlineCvGenerationWorkerService.
83. OnlineCvGenerationWorkerService gọi findOne() của TypeORMRepository với repository của User, _id=data.userId, isDeleted=false.
84. TypeORMRepository thực hiện phương thức findOne() trên User, _id=data.userId, isDeleted=false.
85. TypeORMRepository chuyển dữ liệu truy xuất sang User.
86. User đóng gói dữ liệu bản ghi thành đối tượng User.
87. User trả đối tượng User đã ánh xạ cho TypeORMRepository.
88. TypeORMRepository trả đối tượng User cho OnlineCvGenerationWorkerService.
89. OnlineCvGenerationWorkerService gọi hasValidConsent() của AiCvConsentsService với userId, scope, consentVersion, policyHash.
90. AiCvConsentsService gọi findOne() của TypeORMRepository với repository của AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED.
91. TypeORMRepository thực hiện phương thức findOne() trên AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED.
92. TypeORMRepository chuyển dữ liệu truy xuất sang AiCvConsent.
93. AiCvConsent đóng gói dữ liệu bản ghi thành đối tượng AiCvConsent.
94. AiCvConsent trả đối tượng AiCvConsent đã ánh xạ cho TypeORMRepository.
95. TypeORMRepository trả đối tượng AiCvConsent cho AiCvConsentsService.
96. AiCvConsentsService trả true cho OnlineCvGenerationWorkerService.
97. OnlineCvGenerationWorkerService gọi requireMine() của CandidateCareerProfileService với ứng viên hiện tại.
98. CandidateCareerProfileService gọi findOne() của TypeORMRepository với repository của CandidateCareerProfile, userId=user._id.
99. TypeORMRepository thực hiện phương thức findOne() trên CandidateCareerProfile, userId=user._id.
100. TypeORMRepository chuyển dữ liệu truy xuất sang CandidateCareerProfile.
101. CandidateCareerProfile đóng gói dữ liệu bản ghi thành đối tượng CandidateCareerProfile.
102. CandidateCareerProfile trả đối tượng CandidateCareerProfile đã ánh xạ cho TypeORMRepository.
103. TypeORMRepository trả đối tượng CandidateCareerProfile cho CandidateCareerProfileService.
104. CandidateCareerProfileService trả hồ sơ nghề nghiệp và contentVersion cho OnlineCvGenerationWorkerService.
105. OnlineCvGenerationWorkerService gọi setGenerationStatus() của OnlineCvGenerationStateService với CvGenerationJobData và RUNNING.
106. OnlineCvGenerationStateService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
107. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
108. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
109. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
110. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
111. TypeORMRepository trả đối tượng OnlineCV cho OnlineCvGenerationStateService.
112. OnlineCvGenerationStateService gọi update() của TypeORMRepository với repository của OnlineCV, ghi revision với status=RUNNING và startedAt theo generationWriteCriteria(cv).
113. TypeORMRepository thực hiện phương thức update() để ghi revision với status=RUNNING và startedAt theo generationWriteCriteria(cv).
114. TypeORMRepository trả UpdateResult với affected=1 cho OnlineCvGenerationStateService.
115. OnlineCvGenerationStateService trả true sau khi cập nhật RUNNING cho OnlineCvGenerationWorkerService.
116. OnlineCvGenerationWorkerService chuyển templateType, locale, jobId=undefined và expectedProfileVersion=sourceProfileVersion sang GenerateFromCareerProfileDto.
117. GenerateFromCareerProfileDto đóng gói dữ liệu gồm templateType, locale, jobId=undefined và expectedProfileVersion=sourceProfileVersion.
118. GenerateFromCareerProfileDto trả dữ liệu đã xử lý cho OnlineCvGenerationWorkerService.
119. OnlineCvGenerationWorkerService gọi generateFromCareerProfile() của OnlineCVsService với DTO, ứng viên, cvId, operationId, sourceVersion và thời gian còn lại qua handler.
120. OnlineCVsService gọi requireMine() của CandidateCareerProfileService với ứng viên hiện tại.
121. CandidateCareerProfileService gọi findOne() của TypeORMRepository với repository của CandidateCareerProfile, userId=user._id.
122. TypeORMRepository thực hiện phương thức findOne() trên CandidateCareerProfile, userId=user._id.
123. TypeORMRepository chuyển dữ liệu truy xuất sang CandidateCareerProfile.
124. CandidateCareerProfile đóng gói dữ liệu bản ghi thành đối tượng CandidateCareerProfile.
125. CandidateCareerProfile trả đối tượng CandidateCareerProfile đã ánh xạ cho TypeORMRepository.
126. TypeORMRepository trả đối tượng CandidateCareerProfile cho CandidateCareerProfileService.
127. CandidateCareerProfileService trả hồ sơ nghề nghiệp và contentVersion cho OnlineCVsService.
128. OnlineCVsService gọi hasValidConsent() của AiCvConsentsService với userId, scope, consentVersion, policyHash.
129. AiCvConsentsService gọi findOne() của TypeORMRepository với repository của AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED.
130. TypeORMRepository thực hiện phương thức findOne() trên AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED.
131. TypeORMRepository chuyển dữ liệu truy xuất sang AiCvConsent.
132. AiCvConsent đóng gói dữ liệu bản ghi thành đối tượng AiCvConsent.
133. AiCvConsent trả đối tượng AiCvConsent đã ánh xạ cho TypeORMRepository.
134. TypeORMRepository trả đối tượng AiCvConsent cho AiCvConsentsService.
135. AiCvConsentsService trả true cho OnlineCVsService.
136. OnlineCVsService gọi findOne() của TypeORMRepository với repository của User, _id=user._id, isDeleted=false.
137. TypeORMRepository thực hiện phương thức findOne() trên User, _id=user._id, isDeleted=false.
138. TypeORMRepository chuyển dữ liệu truy xuất sang User.
139. User đóng gói dữ liệu bản ghi thành đối tượng User.
140. User trả đối tượng User đã ánh xạ cho TypeORMRepository.
141. TypeORMRepository trả đối tượng User cho OnlineCVsService.
142. OnlineCVsService gọi getUserMaxCvLimit() của UsersService với userInDb.
143. UsersService trả hạn mức CV của tài khoản cho OnlineCVsService.
144. OnlineCVsService gọi count() của TypeORMRepository với repository của OnlineCV, userId=user._id, isDeleted=false, _id khác targetCvId.
145. TypeORMRepository thực hiện phương thức count() trên OnlineCV, userId=user._id, isDeleted=false, _id khác targetCvId.
146. TypeORMRepository trả số CV khác chưa vượt hạn mức cho OnlineCVsService.
147. OnlineCVsService chuyển identity, candidate, job, template_type, locale, source_version, content_version=1 và consent_version sang CvDraftRequest (NestJS).
148. CvDraftRequest (NestJS) đóng gói hồ sơ đã giảm dữ liệu định danh; full_name=Candidate, email, phone, link, address=null; job.job_id dùng mã hồ sơ nguồn.
149. CvDraftRequest (NestJS) trả dữ liệu đã xử lý cho OnlineCVsService.
150. OnlineCVsService gọi generateCvDraftReview() của AiServiceClient với CvDraftRequest và timeoutMs còn lại.
151. AiServiceClient gọi post() của AiServiceTransport với đường dẫn /internal/v1/cv/draft, scope tạo CV, timeout và tùy chọn review=true.
152. AiServiceTransport gọi POST /internal/v1/cv/draft tới cv_generator.router với X-Cv-Review-Metadata=true và thời gian còn lại.
153. cv_generator.router chuyển identity, candidate, job, template_type, locale, source_version, content_version và consent_version sang CvDraftRequest (Pydantic).
154. CvDraftRequest (Pydantic) được FastAPI/Pydantic chuyển đổi và kiểm tra, gồm candidate và job lồng bên trong, trước generate_draft().
155. CvDraftRequest (Pydantic) trả dữ liệu đã xử lý cho cv_generator.router.
156. cv_generator.router gọi generate_with_review() của CvGenerationAgent với CvDraftRequest và timeout_seconds.
157. CvGenerationAgent chuyển run_id, correlation_id, capability_id=cv_generation, prompt, input, authorized_context và locale sang AgentRequest.
158. AgentRequest đóng gói dữ liệu gồm run_id, correlation_id, capability_id=cv_generation, prompt, input, authorized_context và locale.
159. AgentRequest trả dữ liệu đã xử lý cho CvGenerationAgent.
160. CvGenerationAgent chuyển max_steps=2, max_model_calls=1, max_tool_calls=0 và timeout_seconds sang ExecutionPolicy.
161. ExecutionPolicy đóng gói dữ liệu gồm max_steps=2, max_model_calls=1, max_tool_calls=0 và timeout_seconds.
162. ExecutionPolicy trả dữ liệu đã xử lý cho CvGenerationAgent.
163. CvGenerationAgent chuyển capability_id, model_profile, output_model=CvGenerationContent và execution_policy sang AgentDefinition.
164. AgentDefinition đóng gói dữ liệu gồm capability_id, model_profile, output_model=CvGenerationContent và execution_policy.
165. AgentDefinition trả dữ liệu đã xử lý cho CvGenerationAgent.
166. CvGenerationAgent gọi execute_agent() của execute_agent với AgentRequest, AgentDefinition và AgentModelAdapter.
167. execute_agent gọi decide() của AgentModelAdapter với prompt, final_output_schema=CvGenerationContent.model_json_schema(), timeout và không có tool.
168. AgentModelAdapter gọi generate_structured() của BedrockNovaGenerationAdapter với prompt, schema và timeout của model Bedrock hỗ trợ structured output.
169. BedrockNovaGenerationAdapter trả nội dung CV có cấu trúc theo schema cho AgentModelAdapter.
170. AgentModelAdapter trả FinalDecision với output có cấu trúc cho execute_agent.
171. execute_agent chuyển output của FinalDecision sang CvGenerationContent.
172. CvGenerationContent kiểm tra output bằng model_validate() trong validate_finalize().
173. CvGenerationContent trả dữ liệu đã xử lý cho execute_agent.
174. execute_agent chuyển run_id, correlation_id, capability_id, status=COMPLETE, output, usage và error=None sang AgentResult.
175. AgentResult đóng gói dữ liệu gồm run_id, correlation_id, capability_id, status=COMPLETE, output, usage và error=None.
176. AgentResult trả dữ liệu đã xử lý cho execute_agent.
177. execute_agent trả AgentResult chứa output đã kiểm tra và usage cho CvGenerationAgent.
178. CvGenerationAgent chuyển AgentResult.output sang CvGenerationContent.
179. CvGenerationContent kiểm tra AgentResult.output bằng model_validate().
180. CvGenerationContent trả dữ liệu đã xử lý cho CvGenerationAgent.
181. CvGenerationAgent chuyển identity, candidate_id, target_job_id, template_type, locale, nội dung CV, source_version, content_version và generated_by sang CvDraft.
182. CvDraft đóng gói nội dung sinh, các trường từ nguồn và generation_mode=EDITOR_ONLY.
183. CvDraft trả dữ liệu đã xử lý cho CvGenerationAgent.
184. CvGenerationAgent chuyển source_refs_by_path, field_origins_by_path và omissions_by_path sang CvDraftReviewMetadata.
185. CvDraftReviewMetadata đóng gói nguồn từng trường và lý do lược bỏ; đường đi này không có omission.
186. CvDraftReviewMetadata trả dữ liệu đã xử lý cho CvGenerationAgent.
187. CvGenerationAgent chuyển draft, review_metadata, model_calls, tool_calls và elapsed_ms sang CvGenerationReviewResult.
188. CvGenerationReviewResult đóng gói dữ liệu gồm draft, review_metadata, model_calls, tool_calls và elapsed_ms.
189. CvGenerationReviewResult trả dữ liệu đã xử lý cho CvGenerationAgent.
190. CvGenerationAgent trả CvGenerationReviewResult cho cv_generator.router.
191. cv_generator.router chuyển result.review_metadata sang CvDraftReviewMetadata.
192. CvDraftReviewMetadata kiểm tra result.review_metadata bằng model_validate().
193. CvDraftReviewMetadata trả dữ liệu đã xử lý cho cv_generator.router.
194. cv_generator.router chuyển implementation=agent, draft và review_metadata sang CvDraftReviewEnvelope.
195. CvDraftReviewEnvelope đóng gói dữ liệu gồm implementation=agent, draft và review_metadata.
196. CvDraftReviewEnvelope trả dữ liệu đã xử lý cho cv_generator.router.
197. cv_generator.router chuyển đối tượng phản hồi sang CvDraftReviewEnvelope.
198. CvDraftReviewEnvelope thực hiện model_dump(mode="json") để chuyển phản hồi sang dữ liệu JSON.
199. CvDraftReviewEnvelope trả dữ liệu đã xử lý cho cv_generator.router.
200. cv_generator.router trả HTTP 200 cùng CvDraftReviewEnvelope cho AiServiceTransport.
201. AiServiceTransport trả payload phản hồi JSON cho AiServiceClient.
202. AiServiceClient chuyển payload phản hồi và yêu cầu ban đầu sang CvDraftReviewResponse.
203. CvDraftReviewResponse được validateCvDraftReviewResponse() kiểm tra implementation, draft, review_metadata và tính khớp với yêu cầu ban đầu.
204. CvDraftReviewResponse trả dữ liệu đã xử lý cho AiServiceClient.
205. AiServiceClient trả CvDraftReviewResponse hợp lệ cho OnlineCVsService.
206. OnlineCVsService gọi requireMine() của CandidateCareerProfileService với ứng viên hiện tại.
207. CandidateCareerProfileService gọi findOne() của TypeORMRepository với repository của CandidateCareerProfile, userId=user._id.
208. TypeORMRepository thực hiện phương thức findOne() trên CandidateCareerProfile, userId=user._id.
209. TypeORMRepository chuyển dữ liệu truy xuất sang CandidateCareerProfile.
210. CandidateCareerProfile đóng gói dữ liệu bản ghi thành đối tượng CandidateCareerProfile.
211. CandidateCareerProfile trả đối tượng CandidateCareerProfile đã ánh xạ cho TypeORMRepository.
212. TypeORMRepository trả đối tượng CandidateCareerProfile cho CandidateCareerProfileService.
213. CandidateCareerProfileService trả hồ sơ nghề nghiệp và contentVersion cho OnlineCVsService.
214. OnlineCVsService gọi lockScope() của AiCvConsentsService với manager, userId và scope=CV_GENERATION trong giao dịch.
215. AiCvConsentsService gọi query() của TypeORMRepository với EntityManager, SELECT pg_advisory_xact_lock và tham số userId, scope.
216. TypeORMRepository thực hiện query() qua EntityManager để lấy khóa giao dịch cho phạm vi consent.
217. TypeORMRepository trả kết quả lấy khóa cho AiCvConsentsService.
218. AiCvConsentsService trả điều khiển sau khi lấy khóa cho OnlineCVsService.
219. OnlineCVsService gọi hasValidConsent() của AiCvConsentsService với userId, scope, consentVersion, policyHash, manager của giao dịch.
220. AiCvConsentsService gọi findOne() của TypeORMRepository với repository của AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
221. TypeORMRepository thực hiện phương thức findOne() trên AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
222. TypeORMRepository chuyển dữ liệu truy xuất sang AiCvConsent.
223. AiCvConsent đóng gói dữ liệu bản ghi thành đối tượng AiCvConsent.
224. AiCvConsent trả đối tượng AiCvConsent đã ánh xạ cho TypeORMRepository.
225. TypeORMRepository trả đối tượng AiCvConsent cho AiCvConsentsService.
226. AiCvConsentsService trả true cho OnlineCVsService.
227. OnlineCVsService gọi findOne() của TypeORMRepository với repository của User, user._id, isDeleted=false, pessimistic_write trong giao dịch.
228. TypeORMRepository thực hiện phương thức findOne() trên User, user._id, isDeleted=false, pessimistic_write trong giao dịch.
229. TypeORMRepository chuyển dữ liệu truy xuất sang User.
230. User đóng gói dữ liệu bản ghi thành đối tượng User.
231. User trả đối tượng User đã ánh xạ cho TypeORMRepository.
232. TypeORMRepository trả đối tượng User cho OnlineCVsService.
233. OnlineCVsService gọi findOne() của TypeORMRepository với repository của CandidateCareerProfile, _id=profile._id, userId=user._id, pessimistic_write trong giao dịch.
234. TypeORMRepository thực hiện phương thức findOne() trên CandidateCareerProfile, _id=profile._id, userId=user._id, pessimistic_write trong giao dịch.
235. TypeORMRepository chuyển dữ liệu truy xuất sang CandidateCareerProfile.
236. CandidateCareerProfile đóng gói dữ liệu bản ghi thành đối tượng CandidateCareerProfile.
237. CandidateCareerProfile trả đối tượng CandidateCareerProfile đã ánh xạ cho TypeORMRepository.
238. TypeORMRepository trả đối tượng CandidateCareerProfile cho OnlineCVsService.
239. OnlineCVsService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=targetCvId, userId=user._id, isDeleted=false, pessimistic_write trong giao dịch.
240. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=targetCvId, userId=user._id, isDeleted=false, pessimistic_write trong giao dịch.
241. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
242. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
243. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
244. TypeORMRepository trả đối tượng OnlineCV cho OnlineCVsService.
245. OnlineCVsService chuyển metadata tác vụ hiện tại, status=COMPLETE, implementation=agent, reviewStatus=PENDING, draftHash, startedAt, finishedAt và warnings rỗng sang CvGenerationMetadata.
246. CvGenerationMetadata đóng gói dữ liệu gồm metadata tác vụ hiện tại, status=COMPLETE, implementation=agent, reviewStatus=PENDING, draftHash, startedAt, finishedAt và warnings rỗng.
247. CvGenerationMetadata trả dữ liệu đã xử lý cho OnlineCVsService.
248. OnlineCVsService gọi update() của TypeORMRepository với repository của OnlineCV, ghi generationSnapshot.pendingDraft và revision theo generationWriteCriteria(current,true), không ghi nội dung AI vào các trường CV chính thức.
249. TypeORMRepository thực hiện phương thức update() để ghi generationSnapshot.pendingDraft và revision theo generationWriteCriteria(current,true), không ghi nội dung AI vào các trường CV chính thức.
250. TypeORMRepository trả UpdateResult với affected=1 cho OnlineCVsService.
251. OnlineCVsService gọi findOneOrFail() của TypeORMRepository với repository của OnlineCV, _id=current._id, userId=user._id, isDeleted=false trong giao dịch.
252. TypeORMRepository thực hiện phương thức findOneOrFail() trên OnlineCV, _id=current._id, userId=user._id, isDeleted=false trong giao dịch.
253. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
254. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
255. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
256. TypeORMRepository trả đối tượng OnlineCV cho OnlineCVsService.
257. OnlineCVsService trả kết quả bản nháp đã staging; nội dung CV chính thức chưa được duyệt cho OnlineCvGenerationWorkerService.
258. OnlineCvGenerationWorkerService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
259. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
260. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
261. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
262. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
263. TypeORMRepository trả đối tượng OnlineCV cho OnlineCvGenerationWorkerService.
264. OnlineCvGenerationWorkerService gọi finishGeneration() của OnlineCvGenerationStateService với CvGenerationJobData, COMPLETE và warnings rỗng.
265. OnlineCvGenerationStateService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
266. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=data.cvId, userId=data.userId, isDeleted=false.
267. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
268. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
269. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
270. TypeORMRepository trả đối tượng OnlineCV cho OnlineCvGenerationStateService.
271. OnlineCvGenerationStateService trả điều khiển, không có lần ghi COMPLETE thứ hai cho OnlineCvGenerationWorkerService.
272. OnlineCvGenerationWorkerService trả điều khiển sau khi worker hoàn tất cho OnlineCVsService.
273. OnlineCVsService trả điều khiển để kết thúc handleGeneration() cho OnlineCvGenerationProcessor.
274. Client gọi GET /online-cvs/:id/generation-jobs/:operationId tới OnlineCVsController trong lần thăm dò hoàn tất.
275. OnlineCVsController gọi getGenerationJob() của OnlineCVsService với mã CV, operationId và ứng viên.
276. OnlineCVsService gọi getGenerationState() của OnlineCvGenerationStateService với mã CV, operationId và ứng viên.
277. OnlineCvGenerationStateService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=id, userId=user._id, isDeleted=false.
278. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=id, userId=user._id, isDeleted=false.
279. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
280. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
281. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
282. TypeORMRepository trả đối tượng OnlineCV cho OnlineCvGenerationStateService.
283. OnlineCvGenerationStateService trả cv và metadata của operationId, status=COMPLETE cho OnlineCVsService.
284. OnlineCVsService trả kết quả COMPLETE, draft, current, contentVersion, draftHash và reviewMetadata cho OnlineCVsController.
285. OnlineCVsController trả HTTP 200 với kết quả COMPLETE và reviewStatus=PENDING cho Client.
286. Client gọi PATCH /online-cvs/:id tới OnlineCVsController với nội dung đã duyệt, expectedContentVersion và generationApproval.
287. OnlineCVsController chuyển phần thân JSON sang UpdateOnlineCVDto qua ValidationPipe trước handler.
288. UpdateOnlineCVDto được ValidationPipe chuyển đổi và kiểm tra các trường CV cùng expectedContentVersion là số nguyên từ 1 đến 2147483647.
289. UpdateOnlineCVDto chuyển generationApproval.operationId và generationApproval.draftHash sang GenerationApprovalDto.
290. GenerationApprovalDto được class-transformer ánh xạ và class-validator kiểm tra operationId là UUID, draftHash gồm 64 ký tự hex viết thường.
291. GenerationApprovalDto trả dữ liệu đã xử lý cho UpdateOnlineCVDto.
292. UpdateOnlineCVDto trả UpdateOnlineCVDto hợp lệ chứa GenerationApprovalDto cho OnlineCVsController.
293. OnlineCVsController gọi update() của OnlineCVsService với mã CV, UpdateOnlineCVDto và ứng viên.
294. OnlineCVsService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=id, userId=user._id, isDeleted=false.
295. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=id, userId=user._id, isDeleted=false.
296. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
297. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
298. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
299. TypeORMRepository trả đối tượng OnlineCV cho OnlineCVsService.
300. OnlineCVsService gọi lockScope() của AiCvConsentsService với manager, userId và scope=CV_GENERATION trong giao dịch.
301. AiCvConsentsService gọi query() của TypeORMRepository với EntityManager, SELECT pg_advisory_xact_lock và tham số userId, scope.
302. TypeORMRepository thực hiện query() qua EntityManager để lấy khóa giao dịch cho phạm vi consent.
303. TypeORMRepository trả kết quả lấy khóa cho AiCvConsentsService.
304. AiCvConsentsService trả điều khiển sau khi lấy khóa cho OnlineCVsService.
305. OnlineCVsService gọi hasValidConsent() của AiCvConsentsService với userId, scope, consentVersion, policyHash, manager của giao dịch.
306. AiCvConsentsService gọi findOne() của TypeORMRepository với repository của AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
307. TypeORMRepository thực hiện phương thức findOne() trên AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
308. TypeORMRepository chuyển dữ liệu truy xuất sang AiCvConsent.
309. AiCvConsent đóng gói dữ liệu bản ghi thành đối tượng AiCvConsent.
310. AiCvConsent trả đối tượng AiCvConsent đã ánh xạ cho TypeORMRepository.
311. TypeORMRepository trả đối tượng AiCvConsent cho AiCvConsentsService.
312. AiCvConsentsService trả true cho OnlineCVsService.
313. OnlineCVsService gọi findOne() của TypeORMRepository với repository của User, user._id, isDeleted=false, pessimistic_write trong giao dịch.
314. TypeORMRepository thực hiện phương thức findOne() trên User, user._id, isDeleted=false, pessimistic_write trong giao dịch.
315. TypeORMRepository chuyển dữ liệu truy xuất sang User.
316. User đóng gói dữ liệu bản ghi thành đối tượng User.
317. User trả đối tượng User đã ánh xạ cho TypeORMRepository.
318. TypeORMRepository trả đối tượng User cho OnlineCVsService.
319. OnlineCVsService gọi findOne() của TypeORMRepository với repository của OnlineCV, _id=id, userId=user._id, isDeleted=false, pessimistic_write trong giao dịch.
320. TypeORMRepository thực hiện phương thức findOne() trên OnlineCV, _id=id, userId=user._id, isDeleted=false, pessimistic_write trong giao dịch.
321. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
322. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
323. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
324. TypeORMRepository trả đối tượng OnlineCV cho OnlineCVsService.
325. OnlineCVsService gọi hasValidConsent() của AiCvConsentsService với userId, scope, consentVersion, policyHash, manager của giao dịch.
326. AiCvConsentsService gọi findOne() của TypeORMRepository với repository của AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
327. TypeORMRepository thực hiện phương thức findOne() trên AiCvConsent, userId, scope=CV_GENERATION, status=GRANTED, cùng giao dịch.
328. TypeORMRepository chuyển dữ liệu truy xuất sang AiCvConsent.
329. AiCvConsent đóng gói dữ liệu bản ghi thành đối tượng AiCvConsent.
330. AiCvConsent trả đối tượng AiCvConsent đã ánh xạ cho TypeORMRepository.
331. TypeORMRepository trả đối tượng AiCvConsent cho AiCvConsentsService.
332. AiCvConsentsService trả true cho OnlineCVsService.
333. OnlineCVsService gọi findOne() của TypeORMRepository với repository của CandidateCareerProfile, _id=generation.sourceProfileId, userId=user._id, pessimistic_write trong giao dịch.
334. TypeORMRepository thực hiện phương thức findOne() trên CandidateCareerProfile, _id=generation.sourceProfileId, userId=user._id, pessimistic_write trong giao dịch.
335. TypeORMRepository chuyển dữ liệu truy xuất sang CandidateCareerProfile.
336. CandidateCareerProfile đóng gói dữ liệu bản ghi thành đối tượng CandidateCareerProfile.
337. CandidateCareerProfile trả đối tượng CandidateCareerProfile đã ánh xạ cho TypeORMRepository.
338. TypeORMRepository trả đối tượng CandidateCareerProfile cho OnlineCVsService.
339. OnlineCVsService gọi findOne() của TypeORMRepository với repository của User, _id=user._id, isDeleted=false, pessimistic_write trong giao dịch.
340. TypeORMRepository thực hiện phương thức findOne() trên User, _id=user._id, isDeleted=false, pessimistic_write trong giao dịch.
341. TypeORMRepository chuyển dữ liệu truy xuất sang User.
342. User đóng gói dữ liệu bản ghi thành đối tượng User.
343. User trả đối tượng User đã ánh xạ cho TypeORMRepository.
344. TypeORMRepository trả đối tượng User cho OnlineCVsService.
345. OnlineCVsService chuyển metadata tác vụ hiện tại, reviewStatus=APPROVED, draftHash và finishedAt mới sang CvGenerationMetadata.
346. CvGenerationMetadata đóng gói dữ liệu gồm metadata tác vụ hiện tại, reviewStatus=APPROVED, draftHash và finishedAt mới.
347. CvGenerationMetadata trả dữ liệu đã xử lý cho OnlineCVsService.
348. OnlineCVsService gọi update() của TypeORMRepository với repository của OnlineCV, ghi nội dung đã duyệt, tăng contentVersion, xóa pendingDraft và đặt reviewStatus=APPROVED theo generationWriteCriteria(current,true).
349. TypeORMRepository thực hiện phương thức update() để ghi nội dung đã duyệt, tăng contentVersion, xóa pendingDraft và đặt reviewStatus=APPROVED theo generationWriteCriteria(current,true).
350. TypeORMRepository trả UpdateResult với affected=1 cho OnlineCVsService.
351. OnlineCVsService gọi findOneOrFail() của TypeORMRepository với repository của OnlineCV, _id=id, userId=user._id, isDeleted=false trong giao dịch.
352. TypeORMRepository thực hiện phương thức findOneOrFail() trên OnlineCV, _id=id, userId=user._id, isDeleted=false trong giao dịch.
353. TypeORMRepository chuyển dữ liệu truy xuất sang OnlineCV.
354. OnlineCV đóng gói dữ liệu bản ghi thành đối tượng OnlineCV.
355. OnlineCV trả đối tượng OnlineCV đã ánh xạ cho TypeORMRepository.
356. TypeORMRepository trả đối tượng OnlineCV cho OnlineCVsService.
357. OnlineCVsService trả OnlineCV đã lưu với contentVersion mới cho OnlineCVsController.
358. OnlineCVsController trả HTTP 200 cùng CV đã lưu sau duyệt cho Client.


## Kiểm chứng bộ v3

Đã import từng XML vào một project .vpp tạm mới bằng Visual Paradigm CE 18.0, kèm bản sao data.zip, rồi ExportXML để kiểm tra roundtrip. CE18 cấp lại ID nội bộ và dịch gốc tọa độ; số thứ tự, nhãn, loại message, participant và liên kết activation sau chuẩn hóa không thay đổi.

| Kiểm tra | Client | Server |
| --- | ---: | ---: |
| Thông điệp và dòng kịch bản | 53 | 358 |
| Participant được sử dụng | 12 | 39 |
| Call liên participant | 17 | 131 |
| Return liên participant | 17 | 131 |
| Self-message | 19 | 95 |
| Dispatch bất đồng bộ | 0 | 1 |
| Combined fragment | 0 | 0 |
| Kích thước PNG native | 2722 x 2665 | 8571 x 16387 |

Sau rút gọn Server, đã kiểm tra lại đúng endpoint, thứ tự bốn HTTP request và response ở hai góc nhìn; đúng invocation và caller activation của từng return; self-message không có self-return; overlap không vượt depth=1 và chứa các lời gọi xuống dưới. Đã xem ảnh tổng thể và crop native của repository/entity, dispatch, structured output và giao dịch duyệt; các caption header và self-message không đè lifeline kế tiếp.

ExportXML xuất đủ XML roundtrip nhưng gặp lỗi quyền chạy helper vp_windows/ci khi tạo preview phụ cho sơ đồ Server lớn. Hai PNG bàn giao được xuất thành công bằng ExportDiagramImage -type png_with_background từ chính project native đã kiểm chứng, không dùng ảnh dựng thay thế.

26 tệp cũ trong thư mục module, gồm data.zip và các baseline lớp/ERD, giữ nguyên SHA-256 so với trước khi tạo bộ v3. Không gọi API nghiệp vụ, không chạy model hay sửa mã nguồn ứng dụng.

## Mở trong Visual Paradigm

Chọn Project -> New, sau đó Project -> Import -> XML... và chọn từng XML mới với data.zip sẵn có trong cùng thư mục. Không dùng Auto Layout.
