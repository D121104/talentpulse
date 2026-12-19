# Kịch bản chatbot AI tìm việc cho ứng viên

Điều kiện ban đầu: Ứng viên đã đăng nhập, đã đồng ý sử dụng trợ lý AI, còn lượt sử dụng trong gói miễn phí và đang mở phiên JOB_SEARCH chưa lưu trữ. Ứng viên gửi câu hỏi mới, chẳng hạn “Tìm việc Backend tại Hà Nội”, không đính kèm CV và không chọn tin tuyển dụng cụ thể. Kịch bản ghi một lượt gửi và nhận câu trả lời thành công qua cùng yêu cầu HTTP.

Quy ước khi vẽ: Với DTO hoặc schema, vẽ riêng bước nhận dữ liệu, self-message đóng gói hoặc kiểm tra, và bước trả kết quả. Với interface TypeScript, self-message chỉ biểu diễn thao tác trên sơ đồ, không phải phương thức runtime. Với thực thể, self-message ánh xạ bản ghi biểu diễn thao tác của TypeORM.

## Kịch bản Client

1. Ứng viên nhập câu hỏi và nhấn Gửi trên CandidateAssistant.tsx.
2. CandidateAssistant.tsx chạy sendMessage() để bỏ khoảng trắng ở hai đầu, kiểm tra phiên đang mở và tạo clientMessageId cho câu hỏi mới.
3. CandidateAssistant.tsx thêm câu hỏi vào lịch sử hiển thị và bật trạng thái đang chờ phản hồi.
4. CandidateAssistant.tsx chuyển giá trị bộ lọc hiện tại sang AssistantFilterInput.
5. AssistantFilterInput thực hiện đóng gói các trường lọc của giao diện.
6. AssistantFilterInput trả đối tượng filters cho CandidateAssistant.tsx.
7. CandidateAssistant.tsx gọi assistantApi.sendMessage() với sessionId, nội dung, clientMessageId, filters, locale và thông tin xác thực.
8. assistantApi chuẩn hóa locale và chuẩn bị phần thân JSON. Payload này là kiểu tham số nội tuyến của sendMessage(), không phải một lớp DTO riêng ở Client.
9. assistantApi gửi POST /ai/candidate-assistant/sessions/:id/messages tới Server.
10. Server trả HTTP 201 Created với dữ liệu chứa userMessage và assistantMessage đã lưu.
11. assistantApi chuyển dữ liệu phản hồi sang AssistantSessionResponse.
12. AssistantSessionResponse đọc userMessage và assistantMessage từ phần dữ liệu của phản hồi.
13. AssistantSessionResponse trả cặp tin nhắn cho assistantApi.
14. assistantApi trả AssistantSessionResponse cho CandidateAssistant.tsx.
15. CandidateAssistant.tsx chuyển assistantMessage sang AssistantMessage để đọc nội dung hiển thị.
16. AssistantMessage đọc mã tin nhắn, trạng thái, nội dung, citations và generationMetadata.
17. AssistantMessage trả dữ liệu câu trả lời cho CandidateAssistant.tsx.
18. CandidateAssistant.tsx thêm câu trả lời vào lịch sử trò chuyện.
19. CandidateAssistant.tsx tắt trạng thái đang chờ phản hồi.
20. CandidateAssistant.tsx hiển thị câu trả lời cùng liên kết đến tin tuyển dụng được trích dẫn.

## Kịch bản Server

Sơ đồ tham chiếu: [project.xml](./project.xml). Kịch bản chỉ mô tả một lượt JOB_SEARCH thành công, với CareerChatAgent được bật và trả COMPLETE. Các nội bộ dùng chung của loadJobs() như đọc Company và tính phiên bản nguồn không thuộc phạm vi chức năng này; việc lược bỏ trên sơ đồ không thay đổi mã nguồn.

Mỗi dòng bên dưới tương ứng một thông điệp, theo vị trí mũi tên từ trên xuống trong XML. Số thứ tự liên tục từ 1 đến 226, dùng chế độ Automatic + Single Level của Visual Paradigm; self-message không tạo số phân cấp có dấu chấm.

Phạm vi thực thi: Self-method dùng Self Message, gắn cả hai đầu vào chính activation overlap của phương thức; không vẽ mũi tên tự trả về trên cùng lifeline. Activation overlap bắt đầu tại self-method, chứa các lời gọi xuống dưới và các kết quả trả về tương ứng, rồi kết thúc ngầm sau công việc cuối cùng. Khi scope con đã kết thúc, return giữa hai đối tượng đi từ activation gọi bao ngoài về đúng scope của bên gọi. Các thao tác cục bộ như đặt timer, normalizeHistory(), boundFilters(), ánh xạ entity và đóng gói DTO có overlap ngắn, kết thúc trước thông điệp kế tiếp. post() vẫn là wrapper bên trong retrieveRag()/generateRag(); ranh giới HTTP bao hàm AiServiceTransport.post(), không mở thêm lifeline transport.

TypeORMRepository đại diện cho các repository được tiêm vào service hoặc lấy từ DataSource/EntityManager, không phải lớp bổ sung trong mã nguồn. Các self-message trên entity mô hình hóa ánh xạ, khởi tạo trong bộ nhớ hoặc ghi dữ liệu; tên như AiChatMessage() không khẳng định có phương thức khởi tạo được gọi trực tiếp. Khi truy vấn không có bản ghi, kết quả là null và không có entity để ánh xạ. update() trả UpdateResult, không tải lại entity. Self-message của DTO/interface là quy ước đóng gói; NestJS ValidationPipe và FastAPI/Pydantic mới là các bộ kiểm tra dữ liệu thực tế. Đoạn send() rồi đến DTO biểu diễn xử lý tại ranh giới Controller, không khẳng định thân send() chạy trước ValidationPipe.

Các điểm trong sơ đồ cần phân biệt với mã nguồn, được giữ nguyên khi viết kịch bản:
- Bước 32 ghi `reverve()`, nhưng phương thức thực tế là `CandidateAssistantQuotaService.reserve()`.
- Bước 97 ghi `TypeORMRepository.getAll()`, nhưng thao tác thực tế là `getMany()` trên truy vấn của `ActiveJobQueryService.createActiveQuery()`; `getAll()` thuộc JobsService.
- Đoạn 49–54 thể hiện tra cứu giữ lượt, còn 55 đã dùng bản ghi được lưu. XML chưa vẽ riêng khóa giao dịch, count(), create() và save() mà reserve() thực hiện trước toReservation(). Kịch bản không thêm thông điệp để che khoảng thiếu này; bản ghi ở bước 55 là kết quả của phần xử lý chưa được tách trên sơ đồ.
- Các self-message ở 28 và 52 vẫn có nhãn entity, dù nhánh gửi mới trả null. Bước 88 cũng dùng nhãn entity cho thao tác update(). Những bước này được diễn giải theo kết quả thực tế, không coi là tạo hoặc tải lại entity.

1. Client gọi tới phương thức send() của CandidateAssistantController.
2. CandidateAssistantController thực hiện phương thức send() xử lý lượt gửi của người dùng.
3. CandidateAssistantController chuyển dữ liệu đầu vào sang SendAiChatMessageDto.
4. SendAiChatMessageDto đóng gói dữ liệu.
5. SendAiChatMessageDto trả dữ liệu hợp lệ cho CandidateAssistantController.send().
6. CandidateAssistantController.send() tạo AbortController và gọi response.once('close', onClose) để theo dõi đóng kết nối.
7. CandidateAssistantController gọi CandidateAssistantService.sendMessage(id, dto, user, acceptLanguage, signal).
8. CandidateAssistantService bắt đầu thực hiện sendMessage().
9. CandidateAssistantService gọi getOwnedSession(id, user) để kiểm tra người dùng và lấy phiên thuộc quyền sở hữu.
10. CandidateAssistantService gọi sessionRepo.findOne() qua TypeORMRepository trong getOwnedSession().
11. TypeORMRepository thực hiện findOne() với điều kiện _id bằng mã phiên và userId bằng mã người dùng.
12. TypeORMRepository gọi AiChatSession để đóng gói dữ liệu.
13. AiChatSession thực hiện đóng gói dữ liệu.
14. AiChatSession trả đối tượng cho TypeORMRepository.
15. TypeORMRepository trả AiChatSession cho CandidateAssistantService.getOwnedSession().
16. CandidateAssistantService gọi hasValidConsent(userId) của CandidateAssistantConsentService trước khi xử lý câu hỏi.
17. CandidateAssistantConsentService thực hiện hasValidConsent(), kiểm tra mã người dùng và lấy chính sách hiện hành.
18. CandidateAssistantConsentService gọi consentRepo.findOne() qua TypeORMRepository.
19. TypeORMRepository thực hiện findOne() theo userId và trạng thái GRANTED của quyền sử dụng trợ lý.
20. TypeORMRepository gọi AiCandidateAssistantConsent để đóng gói dữ liệu quyền sử dụng.
21. AiCandidateAssistantConsent thực hiện đóng gói dữ liệu quyền sử dụng.
22. AiCandidateAssistantConsent trả đối tượng cho TypeORMRepository.
23. TypeORMRepository trả AiCandidateAssistantConsent cho CandidateAssistantConsentService.hasValidConsent().
24. CandidateAssistantConsentService đối chiếu chính sách và thời điểm cấp, thu hồi quyền, rồi trả true cho CandidateAssistantService.
25. CandidateAssistantService gọi messageRepo.findOne() qua TypeORMRepository để kiểm tra yêu cầu trùng.
26. TypeORMRepository thực hiện findOne() theo sessionId và clientMessageId.
27. TypeORMRepository chuyển kết quả tra cứu sang AiChatMessage.
28. AiChatMessage nhận kết quả tra cứu không có bản ghi.
29. AiChatMessage trả null cho TypeORMRepository.
30. TypeORMRepository trả null cho CandidateAssistantService.sendMessage(), xác nhận đây là yêu cầu mới.
31. CandidateAssistantService gọi CandidateAssistantQuotaService.reserve(userId, reservationKey), với khóa ghép từ mã phiên và clientMessageId.
32. CandidateAssistantQuotaService thực hiện reserve() và gọi getUtcPlusSevenDate(now) để lấy ngày tính lượt.
33. CandidateAssistantQuotaService gọi getDailyLimit(userId, now) để xác định hạn mức của người dùng.
34. CandidateAssistantQuotaService gọi UsersService.findOne(userId) để lấy thông tin tài khoản.
35. UsersService bắt đầu thực hiện findOne(userId).
36. UsersService gọi userRepo.findOne() qua TypeORMRepository.
37. TypeORMRepository thực hiện findOne() theo mã người dùng.
38. TypeORMRepository gọi User để đóng gói dữ liệu tài khoản.
39. User thực hiện đóng gói dữ liệu tài khoản.
40. User trả đối tượng cho TypeORMRepository.
41. TypeORMRepository trả User cho UsersService.findOne().
42. UsersService.findOne() trả thông tin tài khoản cho CandidateAssistantQuotaService.getDailyLimit().
43. CandidateAssistantQuotaService gọi dataSource.getRepository(PremiumPackage).findOne() qua TypeORMRepository để lấy chính sách gói miễn phí.
44. TypeORMRepository thực hiện findOne() với code FREE_DEFAULT, planType FREE và isDeleted bằng false.
45. TypeORMRepository gọi PremiumPackage để đóng gói dữ liệu gói miễn phí.
46. PremiumPackage thực hiện đóng gói dữ liệu gói miễn phí.
47. PremiumPackage trả đối tượng cho TypeORMRepository.
48. TypeORMRepository trả PremiumPackage cho CandidateAssistantQuotaService.getDailyLimit() để lấy chatbotDailyLimit.
49. CandidateAssistantQuotaService gọi repo.findOne() qua TypeORMRepository trong giao dịch giữ lượt của reserve().
50. TypeORMRepository thực hiện findOne() theo userId, quotaDate và reservationKey.
51. TypeORMRepository chuyển kết quả tra cứu sang AiChatQuotaLedger.
52. AiChatQuotaLedger nhận kết quả findOne() không có bản ghi.
53. AiChatQuotaLedger trả null cho TypeORMRepository.
54. TypeORMRepository trả kết quả tra cứu null cho CandidateAssistantQuotaService.reserve().
55. CandidateAssistantQuotaService chuyển bản ghi giữ lượt đã lưu qua toReservation() sang AiQuotaReservation.
56. AiQuotaReservation đóng gói id, userId, quotaDate, reservationKey và reused bằng false từ bản ghi giữ lượt.
57. AiQuotaReservation trả dữ liệu giữ lượt đã đóng gói cho CandidateAssistantQuotaService.
58. CandidateAssistantQuotaService.reserve() trả AiQuotaReservation cho CandidateAssistantService.sendMessage().
59. CandidateAssistantService gọi messageRepo.create() qua TypeORMRepository với dữ liệu tin nhắn người dùng.
60. TypeORMRepository thực hiện create() để chuẩn bị AiChatMessage trong bộ nhớ, chưa ghi PostgreSQL.
61. TypeORMRepository gọi AiChatMessage để đóng gói dữ liệu tin nhắn người dùng.
62. AiChatMessage đóng gói role USER, status COMPLETED, content, clientMessageId và bộ lọc đã giới hạn.
63. AiChatMessage trả đối tượng tin nhắn USER chưa lưu cho TypeORMRepository.
64. TypeORMRepository trả AiChatMessage USER chưa lưu cho CandidateAssistantService.
65. CandidateAssistantService gọi messageRepo.save() qua TypeORMRepository với tin nhắn USER vừa tạo.
66. TypeORMRepository thực hiện save() để lưu tin nhắn người dùng.
67. TypeORMRepository gọi AiChatMessage để đóng gói dữ liệu tin nhắn đã lưu.
68. AiChatMessage đóng gói tin nhắn USER đã lưu ở trạng thái COMPLETED.
69. AiChatMessage trả tin nhắn USER đã lưu cho TypeORMRepository.
70. TypeORMRepository trả tin nhắn USER đã lưu, có mã định danh, cho CandidateAssistantService.
71. CandidateAssistantService gọi messageRepo.create() qua TypeORMRepository với dữ liệu tin nhắn trợ lý.
72. TypeORMRepository thực hiện create() để chuẩn bị tin nhắn trợ lý trong bộ nhớ.
73. TypeORMRepository gọi AiChatMessage để đóng gói dữ liệu tin nhắn trợ lý.
74. AiChatMessage đóng gói tin nhắn ASSISTANT, trạng thái PROCESSING và parentMessageId trỏ tới tin nhắn USER đã lưu.
75. AiChatMessage trả đối tượng tin nhắn ASSISTANT chưa lưu cho TypeORMRepository.
76. TypeORMRepository trả AiChatMessage ASSISTANT chưa lưu cho CandidateAssistantService.
77. CandidateAssistantService gọi messageRepo.save() qua TypeORMRepository với tin nhắn ASSISTANT.
78. TypeORMRepository thực hiện save() để lưu tin nhắn trợ lý ở trạng thái PROCESSING.
79. TypeORMRepository gọi AiChatMessage để đóng gói dữ liệu tin nhắn đã lưu.
80. AiChatMessage đóng gói tin nhắn ASSISTANT đã lưu với trạng thái PROCESSING và parentMessageId.
81. AiChatMessage trả tin nhắn ASSISTANT đã lưu cho TypeORMRepository.
82. TypeORMRepository trả AiChatMessage ASSISTANT đã lưu, có mã định danh, cho CandidateAssistantService.
83. CandidateAssistantService gọi CandidateAssistantQuotaService.acquireLease(reservation, owner, context) với mã phiên và mã hai tin nhắn.
84. CandidateAssistantQuotaService thực hiện acquireLease(reservation, owner, context) để nhận quyền xử lý lượt gửi.
85. CandidateAssistantQuotaService gọi ledgerRepo.update() qua TypeORMRepository trong acquireLease().
86. TypeORMRepository thực hiện update() với điều kiện bản ghi còn RESERVED và chưa có chủ lease.
87. TypeORMRepository chuyển dữ liệu chủ lease, thời hạn, mã phiên và mã hai tin nhắn sang AiChatQuotaLedger.
88. AiChatQuotaLedger cập nhật bản ghi giữ lượt.
89. AiChatQuotaLedger trả UpdateResult cho TypeORMRepository.
90. TypeORMRepository trả UpdateResult với affected bằng 1 cho CandidateAssistantQuotaService.acquireLease().
91. CandidateAssistantQuotaService.acquireLease() trả lease cho CandidateAssistantService.sendMessage().
92. CandidateAssistantService đặt setInterval() để gọi renewLease() trong thời gian xử lý câu hỏi.
93. CandidateAssistantService gọi loadJobs(dto.jobIds) để lấy ngữ cảnh tìm việc; yêu cầu không chỉ định mã tin.
94. CandidateAssistantService.loadJobs() gọi JobsService.getAll().
95. JobsService thực hiện phương thức getAll() để lấy các tin tuyển dụng đang hoạt động.
96. JobsService chuyển truy vấn từ ActiveJobQueryService.createActiveQuery() sang TypeORMRepository.
97. TypeORMRepository thực hiện getMany() trên truy vấn tin đang hoạt động.
98. TypeORMRepository gọi Job để đóng gói dữ liệu tin tuyển dụng.
99. Job thực hiện đóng gói danh sách tin tuyển dụng.
100. Job trả danh sách tin tuyển dụng cho TypeORMRepository.
101. TypeORMRepository trả danh sách Job cho JobsService.getAll().
102. JobsService.getAll() trả danh sách Job cho CandidateAssistantService.loadJobs().
103. CandidateAssistantService chuyển dữ liệu Job cần cho tìm việc: mã tin, tiêu đề, kỹ năng, địa điểm, cấp bậc và lương sang CandidateAssistantJobContext.
104. CandidateAssistantJobContext đóng gói dữ liệu Job.
105. CandidateAssistantJobContext trả dữ liệu đã đóng gói cho CandidateAssistantService.
106. CandidateAssistantService gọi messageRepo.find() qua TypeORMRepository để lấy lịch sử của phiên.
107. TypeORMRepository thực hiện messageRepo.find() theo sessionId, sắp xếp createdAt giảm dần và lấy tối đa 12 tin nhắn.
108. TypeORMRepository gọi AiChatMessage để đóng gói dữ liệu lịch sử.
109. AiChatMessage thực hiện đóng gói danh sách tin nhắn.
110. AiChatMessage trả danh sách tin nhắn cho TypeORMRepository.
111. TypeORMRepository trả danh sách AiChatMessage cho CandidateAssistantService.
112. CandidateAssistantService gọi normalizeHistory(history) để chọn lịch sử hợp lệ cho lượt gửi.
113. CandidateAssistantService gọi boundFilters(dto.filters) để giới hạn bộ lọc tìm việc.
114. CandidateAssistantService chuyển định danh lượt gửi, câu hỏi, locale, lịch sử, bộ lọc, ngữ cảnh Job và mode JOB_SEARCH sang CandidateAssistantAiRequest.
115. CandidateAssistantAiRequest đóng gói dữ liệu yêu cầu JOB_SEARCH.
116. CandidateAssistantAiRequest trả dữ liệu đã đóng gói cho CandidateAssistantService.
117. CandidateAssistantService gọi generateWithCancellation() với yêu cầu tìm việc và tín hiệu hủy.
118. CandidateAssistantService.generateWithCancellation() gọi CandidateAssistantAiServiceClient.generate(request, { signal }).
119. CandidateAssistantAiServiceClient thực hiện generate(request, { signal }) cho JOB_SEARCH.
120. CandidateAssistantAiServiceClient gọi toFilterState() và chuẩn bị explicit_filters, policy cùng tối đa 8 nội dung lịch sử.
121. CandidateAssistantAiServiceClient chuyển identity, normalized_user_message, locale, recent_history, filter_state, explicit_filters và policy PUBLIC_ACTIVE_JOBS sang RagRetrieveRequest.
122. RagRetrieveRequest đóng gói dữ liệu truy hồi.
123. RagRetrieveRequest trả dữ liệu đã đóng gói cho CandidateAssistantAiServiceClient.
124. CandidateAssistantAiServiceClient gọi AiServiceClient.retrieveRag(request, options) với payload truy hồi đã đóng gói.
125. AiServiceClient thực hiện retrieveRag(request, options).
126. AiServiceClient thực hiện post() trong retrieveRag() và chuyển yêu cầu qua AiServiceTransport.post().
127. AiServiceClient gửi POST /internal/v1/rag/retrieve tới rag_chatbot.router.
128. rag_chatbot.router chuyển dữ liệu JSON đầu vào sang RagRetrieveRequest.
129. RagRetrieveRequest kiểm tra và chuyển đổi dữ liệu bằng Pydantic.
130. RagRetrieveRequest trả dữ liệu hợp lệ cho rag_chatbot.router.
131. rag_chatbot.router thực hiện retrieve(payload, request).
132. rag_chatbot.router.retrieve() gọi RetrievalService.retrieve(payload).
133. RetrievalService thực hiện retrieve(payload) với phạm vi PUBLIC_ACTIVE_JOBS.
134. RetrievalService gọi translate_filters() để tạo điều kiện lọc có cấu trúc.
135. RetrievalService gọi EmbeddingProvider.embed_query() với câu hỏi đã chuẩn hóa.
136. EmbeddingProvider thực hiện embed_query() cho câu hỏi đã chuẩn hóa.
137. EmbeddingProvider trả vector câu hỏi cho RetrievalService.
138. RetrievalService gọi QdrantVectorRetriever.search(vector, query_filter, MAX_CANDIDATES).
139. QdrantVectorRetriever thực hiện search(vector, query_filter, MAX_CANDIDATES).
140. QdrantVectorRetriever trả các đoạn kết quả cùng điểm tìm kiếm cho RetrievalService.
141. RetrievalService gọi retrieve_candidates() để kiểm tra tin còn hoạt động, loại trùng và xếp hạng.
142. RetrievalService chuyển request_id, trace_id, job_ids, results và applied_filters sang RagRetrieveResponse.
143. RagRetrieveResponse đóng gói dữ liệu truy hồi.
144. RagRetrieveResponse trả dữ liệu đã đóng gói cho RetrievalService.
145. RetrievalService trả RagRetrieveResponse cho rag_chatbot.router.retrieve().
146. rag_chatbot.router trả HTTP 200 với RagRetrieveResponse cho AiServiceClient.
147. AiServiceClient.retrieveRag() trả RagRetrieveResponse cho CandidateAssistantAiServiceClient.
148. CandidateAssistantAiServiceClient gọi validateRetrievalResponse(), đối chiếu request_id và trace_id.
149. CandidateAssistantAiServiceClient ghép Job truy hồi với Job gốc, bổ sung các Job còn lại, loại trùng và giữ tối đa 8 Job.
150. CandidateAssistantAiServiceClient tạo retrieval_evidence gồm job_id, rank, score và citation_key cho các Job được phép dùng.
151. CandidateAssistantAiServiceClient chuyển identity, câu hỏi, locale, lịch sử, bộ lọc, intent JOB_SEARCH, canonical_active_job_context, retrieval_evidence và policy sang RagGenerateRequest.
152. RagGenerateRequest đóng gói dữ liệu sinh câu trả lời.
153. RagGenerateRequest trả dữ liệu đã đóng gói cho CandidateAssistantAiServiceClient.
154. CandidateAssistantAiServiceClient gọi AiServiceClient.generateRag(request, options) với payload sinh câu trả lời.
155. AiServiceClient thực hiện generateRag(request, options).
156. AiServiceClient thực hiện post() trong generateRag() và chuyển yêu cầu qua AiServiceTransport.post().
157. AiServiceClient gửi POST /internal/v1/rag/generate tới rag_chatbot.router.
158. rag_chatbot.router chuyển dữ liệu JSON đầu vào sang RagGenerateRequest.
159. RagGenerateRequest kiểm tra và chuyển đổi dữ liệu JOB_SEARCH bằng Pydantic.
160. RagGenerateRequest trả dữ liệu hợp lệ cho rag_chatbot.router.
161. rag_chatbot.router thực hiện generate(payload, request).
162. rag_chatbot.router.generate() gọi CapabilityImplementationSelector.select() cho khả năng rag.generate.
163. CapabilityImplementationSelector thực hiện select() cho rag.generate với triển khai agent đang bật.
164. CapabilityImplementationSelector trả triển khai CareerChatAgent cho rag_chatbot.router.
165. rag_chatbot.router.generate() gọi CareerChatAgent.generate(payload) với triển khai agent đã chọn.
166. CareerChatAgent thực hiện generate(payload) với ngữ cảnh tìm việc.
167. CareerChatAgent gọi build_agent_request(request) để chuẩn bị yêu cầu thực thi.
168. CareerChatAgent gọi execute_agent().
169. execute_agent thực hiện hàm execute_agent() với định nghĩa agent, mô hình và bộ công cụ đã cấu hình cho JOB_SEARCH.
170. execute_agent trả trạng thái COMPLETE cùng đầu ra có cấu trúc cho CareerChatAgent.
171. CareerChatAgent gọi GenerationService.finalize_agent_output() để kiểm tra đầu ra của agent.
172. GenerationService thực hiện finalize_agent_output() để kiểm tra nội dung và nguồn trích dẫn theo ngữ cảnh đầu vào.
173. GenerationService chuyển nội dung, trích dẫn, mã Job được tham chiếu, answer_status COMPLETE, source llm và metadata sang RagGenerateResponse.
174. RagGenerateResponse đóng gói dữ liệu câu trả lời.
175. RagGenerateResponse trả dữ liệu đã đóng gói cho GenerationService.
176. GenerationService.finalize_agent_output() trả RagGenerateResponse cho CareerChatAgent.
177. CareerChatAgent.generate() trả RagGenerateResponse cho rag_chatbot.router.generate().
178. rag_chatbot.router trả HTTP 200 với RagGenerateResponse cho AiServiceClient.
179. AiServiceClient.generateRag() trả RagGenerateResponse cho CandidateAssistantAiServiceClient.
180. CandidateAssistantAiServiceClient gọi toResponse() để kiểm tra dữ liệu câu trả lời và mã trích dẫn được phép dùng.
181. CandidateAssistantAiServiceClient chuyển blocks, citations, filterState và thông tin nguồn sinh câu trả lời sang CandidateAssistantResponse.
182. CandidateAssistantResponse đóng gói dữ liệu phản hồi.
183. CandidateAssistantResponse trả dữ liệu đã đóng gói cho CandidateAssistantAiServiceClient.
184. CandidateAssistantAiServiceClient.generate() trả CandidateAssistantResponse cho CandidateAssistantService.generateWithCancellation().
185. CandidateAssistantService gọi boundResponse() để giới hạn dữ liệu câu trả lời.
186. CandidateAssistantService gọi CandidateAssistantQuotaService.renewLease(reservation, lease.owner) trước khi lưu kết quả.
187. CandidateAssistantQuotaService thực hiện renewLease(reservation, lease.owner) trước khi ghi kết quả.
188. CandidateAssistantQuotaService gọi ledgerRepo.update() qua TypeORMRepository để gia hạn lease.
189. TypeORMRepository thực hiện ledgerRepo.update() với điều kiện bản ghi còn RESERVED và thuộc đúng chủ lease.
190. TypeORMRepository chuyển dữ liệu gia hạn sang AiChatQuotaLedger.
191. AiChatQuotaLedger cập nhật leaseExpiresAt.
192. AiChatQuotaLedger trả UpdateResult cho TypeORMRepository.
193. TypeORMRepository trả UpdateResult với affected bằng 1 cho CandidateAssistantQuotaService.renewLease().
194. CandidateAssistantQuotaService.renewLease() trả true cho CandidateAssistantService.
195. CandidateAssistantService gọi assistantText(response) để lấy nội dung tin nhắn trợ lý.
196. CandidateAssistantService gọi hàm generationMetadata() để đóng gói nguồn sinh câu trả lời.
197. CandidateAssistantService gán COMPLETED, content, blocks, citations, filterState và metadata lên tin nhắn trợ lý đã có.
198. CandidateAssistantService gọi CandidateAssistantQuotaService.commit(reservation, messageId, assistantUpdates).
199. CandidateAssistantQuotaService thực hiện commit(reservation, messageId, assistantUpdates).
200. CandidateAssistantQuotaService gọi dataSource.transaction() để cập nhật hạn mức và tin nhắn trong cùng giao dịch.
201. CandidateAssistantQuotaService gọi ledger.update() qua TypeORMRepository do EntityManager cấp trong giao dịch commit().
202. TypeORMRepository thực hiện ledger.update() từ repository do EntityManager cấp trong giao dịch commit().
203. TypeORMRepository chuyển dữ liệu hoàn tất lượt dùng sang AiChatQuotaLedger.
204. AiChatQuotaLedger ghi COMMITTED, messageId, finalizedAt và xóa các trường lease trong giao dịch.
205. AiChatQuotaLedger trả UpdateResult cho TypeORMRepository.
206. TypeORMRepository trả UpdateResult với affected bằng 1 cho CandidateAssistantQuotaService.commit().
207. CandidateAssistantQuotaService gọi manager.getRepository(AiChatMessage).update() qua TypeORMRepository trong cùng giao dịch commit().
208. TypeORMRepository thực hiện manager.getRepository(AiChatMessage).update() trong cùng giao dịch commit().
209. TypeORMRepository chuyển assistantUpdates sang AiChatMessage theo mã tin nhắn, chỉ khi trạng thái còn PROCESSING.
210. AiChatMessage cập nhật content, blocks, citations, filterState, metadata và trạng thái COMPLETED.
211. AiChatMessage trả UpdateResult cho TypeORMRepository.
212. TypeORMRepository trả UpdateResult với affected bằng 1 cho CandidateAssistantQuotaService.commit().
213. CandidateAssistantQuotaService.commit() trả true cho CandidateAssistantService sau khi giao dịch hoàn tất.
214. CandidateAssistantService gọi sessionRepo.save() qua TypeORMRepository để cập nhật thời điểm hoạt động của phiên.
215. TypeORMRepository thực hiện sessionRepo.save() để lưu updatedAt mới của phiên.
216. TypeORMRepository gọi AiChatSession để đóng gói dữ liệu phiên.
217. AiChatSession đóng gói dữ liệu phiên đã lưu với updatedAt mới.
218. AiChatSession trả đối tượng đã lưu cho TypeORMRepository.
219. TypeORMRepository trả AiChatSession đã lưu cho CandidateAssistantService.
220. CandidateAssistantService đóng gói userMessage và assistantMessage từ các đối tượng đã có.
221. CandidateAssistantService gọi clearInterval() trong finally để dọn bộ hẹn giờ lease.
222. CandidateAssistantService gọi callerSignal.removeEventListener() để gỡ bộ lắng nghe hủy yêu cầu trong finally.
223. CandidateAssistantService trả userMessage và assistantMessage cho CandidateAssistantController.send().
224. CandidateAssistantController gọi response.removeListener('close', onClose) để gỡ bộ lắng nghe đóng kết nối trong finally.
225. TransformInterceptor đóng gói cặp tin nhắn vào trường data của phản hồi từ CandidateAssistantController.
226. CandidateAssistantController trả HTTP 201 Created với userMessage và assistantMessage cho Client.
