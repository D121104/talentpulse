# Tài liệu bàn giao thiết kế UML: Từ Module 2.5.2–2.5.3 sang 2.5.4–2.5.6

Tài liệu này lưu lại toàn bộ kết quả đã triển khai, các quy chuẩn Visual Paradigm 16.1.1 vừa được sửa và cập nhật vào skill, cùng bối cảnh chi tiết để agent tiếp theo thực hiện **6 sơ đồ** (3 biểu đồ Use Case chi tiết và 3 sơ đồ Entity Class) cho các module **2.5.4, 2.5.5, 2.5.6**.

> **Lưu ý phạm vi cho lượt tiếp theo**: Yêu cầu của người dùng là chuẩn bị đầy đủ ngữ cảnh để làm **3 module AI (2.5.4, 2.5.5, 2.5.6)** với **tổng 6 sơ đồ gồm 3 Use Case chi tiết (Mục 2.3.2) và 3 Entity Class (Mục 2.5)**, không vẽ ERD con, Detailed Class hay Sequence Diagram trừ khi người dùng yêu cầu thêm.

---

## 1. Công việc đã hoàn thành

### 1.1. Hai module đã xuất XML và kiểm tra trực quan

| Module | Thư mục | File đã tạo (kèm `data.zip`) | Ảnh xem trước | Số lượng phần tử (đã audit 0 lỗi) |
| :--- | :--- | :--- | :--- | :--- |
| 2.5.2 Quy trình ứng tuyển & Xếp lịch phỏng vấn *(bỏ WebRTC)* | `docs/vp/module-application-interview/` | `uc-application-interview.xml`<br>`class-application-interview.xml`<br>`data.zip` | `docs/images/uc-application-interview.png`<br>`docs/images/class-application-interview.png` | **UC**: 21 UseCase, 4 Actor shape, 1 `<<Include>>`, 10 `<<Extend>>`, 7 `Generalization`, 5 `Association`<br>**Class**: 9 Entity (`OnlineCV`, `UserCV`, `Job`, `Notification`, `User`, `Company`, `InterviewParticipant`, `InterviewRound`, `Application`), 14 `Association` |
| 2.5.3 Thanh toán PayOS & gói Premium *(luồng User/Candidate/HR)* | `docs/vp/module-payment-premium/` | `uc-payment-premium.xml`<br>`class-payment-premium.xml`<br>`data.zip` | `docs/images/uc-payment-premium.png`<br>`docs/images/class-payment-premium.png` | **UC**: 14 UseCase, 4 Actor shape, 2 `<<Include>>`, 6 `<<Extend>>`, 2 `Generalization`, 8 `Association`<br>**Class**: 4 Entity (`User`, `PremiumPackage`, `Company`, `PaymentOrder`), 4 `Association` |

### 1.2. Script và skill đã cập nhật

- Skill chính: `.agents/skills/visual-paradigm-uml/SKILL.md`
- Tài liệu cấu trúc XML: `.agents/skills/visual-paradigm-uml/references/vp-xml-spec.md`
- Công cụ kiểm tra & định tuyến: `.agents/skills/visual-paradigm-uml/scripts/vp_ortho_router.py` và `scripts/extract_typeorm_entities.py`
- Script generator đã hoàn thiện cho module UC & Entity Class (có sẵn `UcRouter`, `build_usecase_diagram`, `build_class_diagram` và render SVG -> Chrome PNG):
  `C:/Users/PCM/.gemini/antigravity/brain/ec69e189-757a-4068-93b5-90bf3044fe91/scratch/build_module_diagrams.py`

---

## 2. Quy chuẩn kỹ thuật bắt buộc (tránh lặp lại các lỗi đã sửa)

Agent tiếp theo **bắt buộc** đọc lại `.agents/skills/visual-paradigm-uml/SKILL.md` và `references/vp-xml-spec.md` trước khi sinh XML, đặc biệt lưu ý 5 điểm sau:

1. **Chiều mũi tên `Generalization` trong Visual Paradigm XML (`From=Parent`, `To=Child`)**:
   - Đã kiểm chứng trực tiếp qua `docs/vp/project.sample-backup.xml`, tài liệu Visual Paradigm Open API và thực tế import trên Visual Paradigm 16.1.1: thẻ `<Generalization From="<parent>" To="<child>"/>` đặt **Parent/Superclass ở `From`** (`User`, base UseCase) và **Child/Subclass ở `To`** (`Candidate`, `HR`, specialized UseCase).
   - Đặt `<FromSimpleRelationships><Generalization Idref="..."/>` trên **model Cha**, `<ToSimpleRelationships><Generalization Idref="..."/>` trên **model Con**, và xếp `<Points>` theo thứ tự từ **Cha (`pts[0]`) đến Con (`pts[-1]`)**.
   - Visual Paradigm vẽ đầu tam giác rỗng tại `From` (Cha), tức mũi tên trên giao diện chạy **từ Con hướng vào Cha** (`HR -> User`). Khi render SVG preview, đảo ngược list `pts` trước khi gắn `marker-end="url(#genArrow)"` để ảnh PNG khớp đúng giao diện VP.
   - Cảnh báo: các file phân hệ cũ `docs/vp/phan-he-2.xml` đến `docs/vp/phan-he-7.xml` đang bị ngược (`From=child`, `To=parent`). Không lấy làm mẫu `Generalization`.

2. **Chiều mũi tên `<<Extend>>` và `<<Include>>`**:
   - `<Extend From="<base_usecase>" To="<extending_usecase>">`: `<ExtensionPoint>` gắn trong `<Extend>`, `<Points>` đi từ `base` (`pts[0]`) tới `extending` (`pts[-1]`); VP vẽ mũi tên nét đứt từ `extending -> base`.
   - `<Include From="<base_usecase>" To="<included_usecase>">`: `<Points>` đi từ `base` tới `included`; VP vẽ mũi tên từ `base -> included`.

3. **Chuẩn ngữ nghĩa Use Case theo OMG UML 2.5.1 (Clause 18)**:
   - **Actor-observable value test (Section 18.2.4)**: Chỉ vẽ Use Case mang lại kết quả quan sát được cho Actor. Tuyệt đối **không** biến các bước chạy ngầm ở backend (transaction idempotent, pessimistic lock, kiểm tra guard/role/state machine nội bộ, xóa cache Redis, đẩy job BullMQ, xử lý outbox nội bộ không có tương tác Actor) thành hình oval nối bằng `<<Include>>`. Những bước đó thuộc về Sequence Diagram / Activity Diagram / Flow of Events.
   - **No functional decomposition via `<<Include>>` (Section 18.1.3.3)**: Chỉ tách Use Case `<<Include>>` khi hành vi được dùng chung bởi **từ 2 Use Case trở lên**, hoặc tối đa 1 cấp cho nhánh tương tác UI có nhiều biến thể. Không dùng `<<Include>>` đơn lẻ trỏ vào hàm xử lý backend và không lồng sâu quá 1 cấp (`A -> B -> C`).

4. **Chuẩn Entity Class Diagram (Mục 2.5, không phải Detailed Class)**:
   - Mỗi module chỉ trích **đúng các entity thực sự phục vụ luồng nghiệp vụ của module đó** (giữ tên cột và quan hệ khớp code TypeORM, loại các cột rác/không dùng theo `--audit-usage`).
   - Kiểu dữ liệu SQL PostgreSQL (`UUID`, `String`, `Integer`, `Long`, `Float`, `Decimal`, `Boolean`, `Date`, `DateTime`, `Geometry`, `Object`), PK `id : UUID`.
   - Quan hệ `1 - N`: đặt phía cha/`1` (`1` hoặc `0..1`, `AggregationKind="Composited"|"Shared"`) ở `FromEnd` và phía con/`N` (`0..*` hoặc `1..*`, `AggregationKind="None"`) ở `ToEnd`; xuất đủ shape multiplicity (`HasMultiplicityAShape="true"`, `HasMultiplicityBShape="true"`, `MultiplicityARectangle`, `MultiplicityBRectangle`, `RoleA`/`RoleB`) theo mẫu `docs/vp/class-diagram/project.xml` và `build_module_diagrams.py`.

5. **Quy trình kiểm tra & bàn giao**:
   - Đặt output vào thư mục riêng `docs/vp/module-<ten>/` kèm bản sao `docs/vp/data.zip`.
   - Chạy `vp_ortho_router.py --audit-xml` đảm bảo `non_ortho=0`, `box_hits=0`, `u_turns=0`, `col_overlaps=0`.
   - Xuất ảnh SVG -> Chrome headless PNG vào `docs/images/` và kiểm tra trực quan bằng `read_file`.
   - Hướng dẫn người dùng: mở **Project -> New** rồi **Project -> Import -> XML...**, không bấm **Auto Layout**.

---

## 3. Kế hoạch chi tiết cho 3 module AI cần làm tiếp (6 sơ đồ)

Phân hệ gốc tham chiếu: Phân hệ 7 (`docs/vp/phan-he-7.xml`) và bảng kế hoạch tổng tại `feature.md` (dòng 14–19).
Các Use Case hiện có trong `phan-he-7.xml` ở mức tổng quan: `Parse Uploaded CV`, `Manage AI Consents`, `Grant AI Consent`, `Revoke AI Consent`, `Generate AI CV Draft`, `Regenerate CV Section`, `Review AI CV Draft`, `Chat with AI Career Assistant`, `Review CV with Assistant`, `Compare CV-Job & Gaps`, `Verify AI CV Consent`, `Verify Assistant Consent`, `Check Daily Quota`, `Compute CV-JD Match Score`, `Rank Candidates with AI`, `Analyze CV-JD Match`.

*(Khi thiết kế Use Case chi tiết cho 2.5.4–2.5.6, kiểm tra lại từng oval theo Section 18.2.4: tách rõ tương tác của `User`/`Candidate`/`HR` và luồng nền tự động nếu có theo đúng chuẩn UML 2.5.1, không copy mù quáng các bước guard nội bộ kiểu `Check ...` hay `Verify ...` thành `<<Include>>` đơn lẻ).*

### 3.1. Module 2.5.4: Trích xuất CV, Chấm điểm AI Matching và Xếp hạng ứng viên

- **Đầu ra dự kiến** (thư mục `docs/vp/module-ai-matching/`):
  - `uc-ai-matching.xml` + `docs/images/uc-ai-matching.png`
  - `class-ai-matching.xml` + `docs/images/class-ai-matching.png`
  - `data.zip`
- **Phạm vi nghiệp vụ (cần đối chiếu code trước khi chốt)**:
  - Quản lý consent `cv_matching` (cấp / thu hồi / kiểm tra trạng thái).
  - Upload và trích xuất dữ liệu CV (`PDF`/`DOCX`) phục vụ matching.
  - Ứng viên nộp đơn và chấm điểm matching trên cặp CV–Job (deterministic `semantic` / `skills` / `experience`).
  - HR xem bảng xếp hạng ứng viên theo điểm matching và yêu cầu phân tích / giải thích chi tiết (`LLM Match Narrative` qua `/cv/match-analysis`).
- **Tệp nguồn cần đọc để xác minh trước khi vẽ**:
  - Entities (`backend/src`):
    - `backend/src/ai-matching/entities/cv-match-result.entity.ts` (`CVMatchResult`)
    - `backend/src/ai-consents/entities/ai-cv-consent.entity.ts` (`AiCvConsent`)
    - `backend/src/ai-consents/entities/ai-cv-consent-event.entity.ts` (`AiCvConsentEvent`)
    - `backend/src/applications/entities/application-ai-consent-event.entity.ts` (`ApplicationAiConsentEvent`)
    - `backend/src/applications/entities/application.entity.ts` (`Application`)
    - `backend/src/usercvs/entities/usercv.entity.ts` (`UserCV`)
    - `backend/src/online-cvs/entities/online-cv.entity.ts` (`OnlineCV`)
    - `backend/src/jobs/entities/job.entity.ts` (`Job`)
    - `backend/src/users/entities/user.entity.ts` (`User`)
    - `backend/src/companies/entities/company.entity.ts` (`Company`, nếu liên kết quyền HR/Job)
  - Controllers / Services / AI service:
    - `backend/src/ai-matching/` (`cv-processing.service.ts`, `cv-processing.processor.ts`, `ai-service.match-parse.ts`, `hr-matching-analysis.ts`, `match-narrative.ts`)
    - `backend/src/ai-consents/` (`ai-cv-consents.controller.ts`, `ai-cv-consents.service.ts`, `ai-cv-consent.policy.ts`)
    - `backend/src/usercvs/` (`usercvs.controller.ts`, `cv-parse.processor.ts`)
    - `backend/src/applications/` (`applications.controller.ts`, `applications.service.ts`, `application-ai-consent.policy.ts`)
    - `ai-service/src/talentpulse_ai/modules/cv_analysis/` (`router.py`, `parser.py`, `matching.py`, `analysis.py`, `schemas.py`)
    - `ai-service/ERD.md`

### 3.2. Module 2.5.5: Trợ lý nghề nghiệp AI theo mô hình RAG (`RAG Career Assistant`)

- **Đầu ra dự kiến** (thư mục `docs/vp/module-rag-assistant/`):
  - `uc-rag-assistant.xml` + `docs/images/uc-rag-assistant.png`
  - `class-rag-assistant.xml` + `docs/images/class-rag-assistant.png`
  - `data.zip`
- **Phạm vi nghiệp vụ (cần đối chiếu code trước khi vẽ)**:
  - Quản lý consent trợ lý nghề nghiệp AI (`AiCandidateAssistantConsent` + audit event).
  - Theo dõi hạn mức (Quota theo ngày UTC+7).
  - Tạo/quản lý phiên hội thoại và chat theo 4 chế độ (`JOB_SEARCH`, `ADVICE`, `CV_ANALYSIS`, `CV_JOB_COMPARISON`).
  - Luồng Outbox đồng bộ vector tin tuyển dụng sang Qdrant (`JobIndexOutbox` / `job-indexing`): cần đọc `job-indexing.service.ts`, `job-indexing.processor.ts` và `ai-service/ERD.md` để xác định xem có thao tác Actor nào (như Admin reindex/status hay hoàn toàn chạy nền Outbox) để xử lý đúng chuẩn UML 2.5.1.
- **Tệp nguồn cần đọc để xác minh trước khi vẽ**:
  - Entities (`backend/src`):
    - `backend/src/candidate-assistant/entities/ai-candidate-assistant-consent.entity.ts` (`AiCandidateAssistantConsent`)
    - `backend/src/candidate-assistant/entities/ai-candidate-assistant-consent-event.entity.ts` (`AiCandidateAssistantConsentEvent`)
    - `backend/src/candidate-assistant/entities/ai-chat-session.entity.ts` (`AiChatSession`)
    - `backend/src/candidate-assistant/entities/ai-chat-message.entity.ts` (`AiChatMessage`)
    - `backend/src/candidate-assistant/entities/ai-chat-quota-ledger.entity.ts` (`AiChatQuotaLedger`)
    - `backend/src/job-indexing/entities/job-index-outbox.entity.ts` (`JobIndexOutbox`)
    - `backend/src/jobs/entities/job.entity.ts` (`Job`)
    - `backend/src/usercvs/entities/usercv.entity.ts` (`UserCV`)
    - `backend/src/online-cvs/entities/online-cv.entity.ts` (`OnlineCV`)
    - `backend/src/users/entities/user.entity.ts` (`User`)
    - Kiểm tra `ai-service/ERD.md` (xem bảng/collection như `JobVectorPoint`, `AgentCheckpointThread` có nằm trong scope Persistence/Entity Class của module hay không).
  - Controllers / Services / AI service:
    - `backend/src/candidate-assistant/` (`candidate-assistant.controller.ts`, `candidate-assistant-consent.controller.ts`, `candidate-assistant.service.ts`, `candidate-assistant-quota.service.ts`, `candidate-assistant-ai.client.ts`)
    - `backend/src/job-indexing/` (`job-indexing.service.ts`, `job-indexing.subscriber.ts`, `job-indexing.processor.ts`)
    - `ai-service/src/talentpulse_ai/modules/rag_chatbot/` (`router.py`, `service.py`, `agent.py`, `agent_tools.py`, `schemas.py`, `retrieval/*`, `generation/*`)
    - `ai-service/src/talentpulse_ai/modules/job_indexing/` (`router.py`, `admin.py`, `schemas.py`)

### 3.3. Module 2.5.6: Tạo bản nháp CV bằng AI (`AI CV Draft Generation`)

- **Đầu ra dự kiến** (thư mục `docs/vp/module-ai-cv-draft/`):
  - `uc-ai-cv-draft.xml` + `docs/images/uc-ai-cv-draft.png`
  - `class-ai-cv-draft.xml` + `docs/images/class-ai-cv-draft.png`
  - `data.zip`
- **Phạm vi nghiệp vụ (liên thông Phân hệ 2, cần đối chiếu code trước khi vẽ)**:
  - Quản lý consent `cv_generation`.
  - Khởi chạy tác vụ tạo bản nháp CV bất đồng bộ từ `CandidateCareerProfile` hoặc từ `CVEditor` (có thể gắn `targetJobId` nếu nhắm tới một tin tuyển dụng cụ thể).
  - Tái tạo từng mục riêng lẻ (`regenerationTarget`).
  - Xem kết quả / cảnh báo nguồn dữ liệu (provenance) và thao tác duyệt áp dụng hoặc hủy bản nháp trên `OnlineCV`.
- **Tệp nguồn cần đọc để xác minh trước khi vẽ**:
  - Entities (`backend/src`):
    - `backend/src/ai-consents/entities/ai-cv-consent.entity.ts` (`AiCvConsent`)
    - `backend/src/ai-consents/entities/ai-cv-consent-event.entity.ts` (`AiCvConsentEvent`)
    - `backend/src/candidate-career-profile/entities/candidate-career-profile.entity.ts` (`CandidateCareerProfile`)
    - `backend/src/online-cvs/entities/online-cv.entity.ts` (`OnlineCV`)
    - `backend/src/jobs/entities/job.entity.ts` (`Job`, thông qua `targetJobId`)
    - `backend/src/users/entities/user.entity.ts` (`User`)
  - Controllers / Services / AI service:
    - `backend/src/online-cvs/` (`online-cvs.controller.ts`, `online-cvs.service.ts`, `online-cv-draft-lifecycle.service.ts`, `online-cv-generation-state.service.ts`, `online-cv-generation.processor.ts`, `online-cv-generation-worker.service.ts`)
    - `backend/src/ai-matching/ai-service.cv-draft.ts`
    - `backend/src/ai-consents/` (`ai-cv-consents.controller.ts`, `ai-cv-consents.service.ts`)
    - `ai-service/src/talentpulse_ai/modules/cv_generator/` (`router.py`, `agent.py`, `schemas.py`)
    - `frontend/src/` (kiểm tra các trang/modal gọi generate draft, regenerate section, apply/discard draft để bảo đảm tên và luồng Use Case đúng giao diện thực tế).
