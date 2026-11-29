# Chapter structure and section guide

This guide details the expected content and transitions for each part of the thesis while preserving the 3-chapter layout.

## Mở đầu (Introduction)

Target length: 400 to 650 words. Keep it in narrative paragraphs without bullet walls.

1. **Bối cảnh và vấn đề thực tế (1 paragraph)**:
   - Describe how the domain currently operates and point out concrete bottlenecks (manual workflows, keyword-only search limitations, disconnected tools, lack of actionable feedback).
   - State facts directly without hyperbolic openers like "Trong thời đại 4.0..." or "Trong bối cảnh công nghệ không ngừng biến đổi...".
2. **Mục tiêu và ý tưởng cốt lõi của đề tài (1 to 2 paragraphs)**:
   - Name the exact thesis topic as registered.
   - State the core idea: what the unified system integrates, who uses it, and which main techniques/technologies solve the bottlenecks identified above.
   - Summarize the system's architectural approach at a high level without turning the introduction into a dependency dump.
3. **Giới thiệu bố cục báo cáo (1 short lead-in + 3 chapter summaries)**:
   - State that the report covers the process from domain analysis and technology selection to system design, implementation, and deployment.
   - Summarize **Chương 1**, **Chương 2**, and **Chương 3** in 2 to 4 sentences each, matching the exact scope of each chapter below.

---

## Chương 1: Giới thiệu [Tên đề tài / hệ thống]

Goal: Explain *why* the system is needed, *what* it solves, and *which* technologies are selected.

1. **1.1. Bối cảnh và thực trạng bài toán**:
   - Analyze current workflows in the target domain using concrete observations.
   - Identify specific pain points for each user group.
2. **1.2. Khảo sát các giải pháp hiện có**:
   - Survey 2 to 4 real, relevant platforms or software products in the domain.
   - Compare them in a structured table across clear criteria (features, search capability, automation/AI support, integration, limitations).
   - Conclude with the gap that existing tools leave open.
3. **1.3. Sự cần thiết của đề tài**:
   - Connect the survey findings directly to why a unified system with the chosen techniques is needed.
4. **1.4. Mục tiêu và phạm vi đề tài**:
   - **Mục tiêu**: Clear, verifiable functional and technical goals.
   - **Đối tượng sử dụng**: List user roles and their main responsibilities.
   - **Phạm vi xử lý**: Explicitly state what is included in the current version and what is outside scope (for example, OCR for scanned image-only PDFs if not implemented).
5. **1.5. Cơ sở lựa chọn công nghệ**:
   - Compare candidate technologies where a real choice exists (for example: full-text search vs relational `ILIKE`, vector database vs relational scan, framework choice).
   - Justify each choice based on technical requirements (latency, schema flexibility, typing, ecosystem, deployment constraints).

---

## Chương 2: Phân tích và thiết kế hệ thống

Goal: Produce a complete, consistent blueprint that explains how the system works and serves as the specification for Chapter 3.

1. **2.1. Kiến trúc tổng thể và luồng hoạt động**:
   - Present the high-level architecture diagram (Client, API Gateway/Reverse Proxy, Backend, AI Service, Databases, Cache/Queue, Storage, Observability).
   - Trace 2 to 3 key end-to-end runtime flows (for example: request lifecycle, async job indexing flow, AI matching/RAG pipeline).
2. **2.2. Phân tích yêu cầu nghiệp vụ**:
   - **Yêu cầu chức năng**: Group by actor or domain module.
   - **Yêu cầu phi chức năng**: Cover security, authorization, performance, data consistency, and observability with concrete mechanisms (JWT, RBAC, rate limiting, transactional outbox, soft delete).
3. **2.3. Tác nhân và thiết kế Use Case**:
   - List actors and their permissions.
   - Provide an overview Use Case diagram plus detailed diagrams per actor group.
   - Write structured Use Case specifications (Tên, Tác nhân, Tiền điều kiện, Luồng chính, Luồng rẽ nhánh/ngoại lệ, Hậu điều kiện) for core workflows.
4. **2.4. Thiết kế lớp thực thể và cơ sở dữ liệu**:
   - **Sơ đồ lớp thực thể (Class / Domain model)**: Key entities, attributes, and relationships.
   - **Cơ sở dữ liệu quan hệ**: ERD and table-by-table dictionary (column, data type, constraints, foreign keys) verified directly against TypeORM entities/migrations.
   - **Cấu trúc chỉ mục tìm kiếm và vector** (if applicable): Document Elasticsearch index mappings and Qdrant vector payload/collection layout.
5. **2.5. Thiết kế chi tiết một số module quan trọng**:
   - Deep dive into the core algorithmic or architectural modules of the thesis (sequence diagrams, activity diagrams, scoring formulas, retrieval/generation guards, webhook state machines).

---

## Chương 3: Xây dựng và triển khai hệ thống

Goal: Show how Chapter 1's technologies and Chapter 2's design are implemented, deployed to the Internet, and verified.

1. **3.1. Công nghệ sử dụng và tổ chức mã nguồn**:
   - Summarize the actual stack and versions from `package.json` / `requirements.txt` (matching Chapter 1).
   - Document the repository folder structure and module boundaries across Frontend, Backend, AI Service, and Infrastructure.
2. **3.2. Hiện thực hóa các chức năng chính**:
   - Explain key implementation details, code structure, background workers, caching, and error/degradation handling.
   - Include concise code snippets or configuration excerpts only where they clarify non-trivial logic.
3. **3.3. Triển khai hệ thống lên môi trường Internet**:
   - Present deployment topology (DNS/CDN edge, reverse proxy, container orchestration with Docker Compose, managed database/vector services, SSL/HTTPS, secrets handling).
   - Document CI/build/migration steps and monitoring setup (metrics, logs, health checks, alerting).
4. **3.4. Kết quả đạt được và đánh giá**:
   - Present annotated screenshots of the running system across key screens and roles.
   - Summarize test coverage (unit, integration, end-to-end) and real observed behavior.
   - Cross-check implemented features against Chapter 2's design and Chapter 1's objectives, noting known limitations truthfully.
