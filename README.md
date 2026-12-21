# TalentPulse

<img src="frontend/public/logo-lightmode.svg" alt="TalentPulse" width="280" />

TalentPulse là ứng dụng web tuyển dụng. Ứng viên có thể tìm việc, nộp hồ sơ, tạo CV từ hồ sơ nghề nghiệp và dùng trợ lý AI để tìm việc hoặc phân tích CV. Nhà tuyển dụng có thể đăng tin, quản lý hồ sơ ứng tuyển và xem điểm phù hợp giữa CV và công việc. Ứng viên và nhà tuyển dụng nhắn tin qua Socket.IO.

[Kiến trúc](#kiến-trúc) · [Chạy local](#chạy-local) · [Triển khai trên một EC2](#triển-khai-trên-một-ec2) · [Cấu trúc repo](#cấu-trúc-repo)

## Kiến trúc

| Thành phần | Trách nhiệm |
| --- | --- |
| React / Vite | Giao diện web; gọi NestJS qua REST và Socket.IO. |
| NestJS / TypeORM | Xác thực, phân quyền, API tuyển dụng, dữ liệu nghiệp vụ và worker Bull. Điều phối cập nhật chỉ mục việc làm. |
| FastAPI | Đọc và phân tích CV, tính điểm CV–việc làm, tạo bản nháp CV, truy xuất và sinh câu trả lời RAG. Chỉ NestJS gọi API nội bộ của FastAPI. |
| PostgreSQL / PostGIS | Nguồn dữ liệu gốc cho tài khoản, tin tuyển dụng, hồ sơ ứng tuyển và tìm việc theo vị trí. |
| Redis hoặc Valkey | Cache và hàng đợi Bull. |
| Qdrant | Chỉ mục vector cho tìm kiếm ngữ nghĩa và RAG; có thể dựng lại từ dữ liệu gốc. |

Xem thêm [đặc tả chức năng](FEATURES.md) và [tài liệu AI service](ai-service/README.md). Phần triển khai trong `FEATURES.md` vẫn mô tả cấu hình demo cũ; kế hoạch hiện tại được ghi bên dưới.

## Chạy local

Cần Linux hoặc WSL, Node.js 20 trở lên với `npm`, Python 3.12 hoặc 3.13 với `uv`, Docker đang chạy với Compose v2, `openssl` và `curl`.

Chạy từ thư mục gốc:

```bash
npm ci --prefix backend
npm ci --prefix frontend
(cd ai-service && uv sync --locked)
./scripts/start-local.sh
```

Script khởi động PostgreSQL/PostGIS và Redis bằng [Compose local](backend/environment/docker-compose.yml), sau đó chạy FastAPI, NestJS và Vite. Nếu chưa có `backend/.env` hoặc `ai-service/.env`, script tạo từ file mẫu và giữ nguyên các file đã có.

| Dịch vụ | Địa chỉ local |
| --- | --- |
| Web | `http://localhost:5173` |
| NestJS API | `http://localhost:8000/api/v1` |
| NestJS readiness | `http://localhost:8000/api/v1/health/ready` |
| FastAPI readiness | `https://127.0.0.1:8001/health/ready` (TLS local) |
| PostgreSQL / Redis | `localhost:5432` / `localhost:6379` |

Profile mặc định `deterministic` dùng AI giả lập và truy xuất in-memory, không khởi động Ollama hay Qdrant. Dùng `./scripts/start-local.sh --help` để xem các profile `ollama`, `gemini`, `bedrock` và tùy chọn OCR hoặc lập chỉ mục. `Ctrl+C` dừng ba tiến trình ứng dụng; các container phụ thuộc vẫn chạy. Xem [hướng dẫn script](scripts/README.md) để biết cách dừng container và xử lý lỗi.

## Triển khai trên một EC2

Môi trường demo chạy web, API, AI và các kho dữ liệu trên **một EC2 bằng Docker Compose**. Caddy phục vụ React, cấp TLS tự động và proxy API/Socket.IO trên cùng một domain. Không cần CloudFront, S3 để host web, RDS hay Qdrant Cloud. Cloudinary, PayOS, SMTP và Google OAuth vẫn cần cấu hình riêng nếu sử dụng.

```mermaid
flowchart LR
    Browser[Trình duyệt] -->|HTTPS| Caddy
    subgraph EC2[EC2 - Docker Compose]
        Caddy --> Web[React SPA]
        Caddy -->|/api/v1 và /socket.io/| API[NestJS + Bull worker]
        API --> PG[(PostgreSQL + PostGIS)]
        API --> Valkey[(Valkey)]
        API --> ES[(Elasticsearch)]
        API --> AI[FastAPI]
        AI --> Qdrant[(Qdrant)]
        AI --> Ollama[Ollama]
    end
    AI -.-> Provider[API mô hình nếu được cấu hình]
```

### Thiết lập một lần

1. Chuẩn bị EC2 Linux `x86_64`, Docker Engine + Compose v2 mới, AWS CLI, OpenSSL và SSM Agent online. Trỏ DNS về Elastic IP; chỉ mở TCP `80/443` inbound cho web. Dùng Session Manager thay cho SSH. Giữ IMDSv2 bắt buộc với hop limit `1`. Instance role cần quyền SSM managed node và đọc ba repo ECR.
2. Trên EC2, chạy từ checkout (hoặc dùng riêng script thiết lập qua SSM):

   ```bash
   sudo install -d -m 0700 /opt/talentpulse-ec2
   sudo bash infra/ec2/setup-runtime.sh /opt/talentpulse-ec2/runtime talentpulse.example.com ap-southeast-2
   ```

3. Thêm `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` vào `/opt/talentpulse-ec2/runtime/backend.env` vì backend hiện khởi tạo Google Strategy khi start. Đăng ký URL callback mà script tạo (`https://<domain>/api/v1/auth/google/callback`) trong Google Cloud Console. Với các tích hợp tùy chọn khác, xem [`backend/.env.example`](backend/.env.example). Script chỉ chạy một lần: nó tạo mật khẩu DB/Valkey và vật liệu JWT/TLS nội bộ. Giữ thư mục runtime ngoài repo, sao lưu an toàn và lên lịch xoay chứng thư nội bộ trước khi hết hạn.
4. Tạo ba repo ECR riêng cho frontend/backend/AI, bật **tag immutability** và **ECR Basic scan-on-push**, giữ các digest release gần nhất. Tạo GitHub Environment `demo`, chỉ cho nhánh `deploy` và nên yêu cầu duyệt. Thêm variables: `AWS_REGION`, `DEMO_AWS_ACCOUNT_ID`, `DEMO_DEPLOY_ROLE_ARN`, `DEMO_INSTANCE_ID`, `DEMO_FRONTEND_REPOSITORY`, `DEMO_BACKEND_REPOSITORY`, `DEMO_AI_REPOSITORY`. Role OIDC phải giới hạn vào Environment của repo này, có quyền publish và tra digest trên ba repo ECR, và chạy `AWS-RunShellScript` trên đúng EC2 đích. Để chạy smoke test bằng chính image trên ECR, cấp thêm `ecr:BatchGetImage` và `ecr:GetDownloadUrlForLayer` trên đúng ba repo này nếu role chưa có.

### Chạy pipeline

- [TalentPulse EC2](.github/workflows/ec2.yml) chạy CI khi push hoặc mở PR. PR chỉ chạy các nhóm kiểm tra liên quan và hủy lượt cũ khi có commit mới. Nhánh `deploy` vẫn kiểm tra toàn bộ mã nguồn trước mỗi release. Docker Bake build song song các image chưa có trên ECR, dùng tag theo nội dung đầu vào và cache BuildKit riêng cho từng service. Khi cần cập nhật base image, đổi phiên bản hoặc digest trong Dockerfile để tạo tag mới.
- Sau khi file workflow có trên nhánh mặc định, vào **Actions → TalentPulse EC2 → Run workflow**, chọn nhánh `deploy` để triển khai thủ công. CD lấy digest và smoke test đúng image trước khi gửi lệnh SSM. Kiểm tra phát hiện lỗ hổng trong ECR riêng; workflow không chờ hoặc chặn theo kết quả quét. Rollout đang chạy không bị ngắt khi có commit mới. EC2 pull image theo digest, khởi tạo Qdrant, chạy bootstrap/migration PostgreSQL rồi đợi health check. Nếu rollout lỗi, script thử trả lại image ứng dụng trước đó; không tự đảo migration.
- Ollama không được cài hoặc chạy. Mặc định embedding dùng Cohere Embed v4 (`global.cohere.embed-v4:0`, 1536 chiều) và sinh nội dung dùng Kimi K3.1 (`global.moonshotai.kimi-k3.1`) qua Bedrock; EC2 instance role cần quyền gọi cả hai model trong region đã truyền cho script. Khi đổi embedding, dùng collection/version mới và đồng bộ `AI_JOB_INDEX_REPRESENTATION_VERSION` ở backend, sau đó reindex từ PostgreSQL.
- Kiểm tra domain HTTPS, `/api/v1/health/ready`, tải lại một route React và thử kết nối Socket.IO. Bản cài mới không tự tạo tài khoản hoặc sao chép dữ liệu demo cũ. Nếu chuyển từ RDS, sao lưu và khôi phục PostgreSQL có lịch sử TypeORM hợp lệ trước khi mở traffic; xây lại chỉ mục Qdrant và Elasticsearch từ dữ liệu nguồn.

Một EC2 là điểm lỗi duy nhất. Lưu bản sao PostgreSQL ngoài máy, thử khôi phục và theo dõi RAM, CPU, dung lượng EBS. Không chạy `docker compose down -v` trên EC2; lệnh đó xóa volume dữ liệu. [`infra/ec2-demo/`](infra/ec2-demo/) là hạ tầng cũ, không còn được workflow gọi.

## Cấu trúc repo

```text
frontend/             React / Vite
backend/              NestJS, TypeORM, Bull và API nghiệp vụ
backend/environment/  Compose cho dependency local và giám sát
ai-service/           FastAPI, xử lý CV, truy xuất và sinh nội dung
infra/ec2/            Docker Compose và rollout một EC2
infra/ec2-demo/       Cấu hình AWS demo cũ (không dùng trong CI/CD mới)
scripts/              Script khởi động local
```

Dự án phục vụ mục đích học tập và nghiên cứu. Mọi quyền được bảo lưu.
