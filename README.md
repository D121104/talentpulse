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

Kế hoạch demo là chạy web, API, AI và các kho dữ liệu trên **một EC2 bằng Docker Compose**. Nginx phục vụ bản build React và nhận HTTPS trên cùng một domain. Kế hoạch này không cần CloudFront, S3 để host web, RDS hay Qdrant Cloud. Dịch vụ bên ngoài như Cloudinary, PayOS hoặc API mô hình AI vẫn có thể dùng nếu tính năng tương ứng được bật.

```mermaid
flowchart LR
    Browser[Trình duyệt] -->|HTTPS| Nginx
    subgraph EC2[EC2 - Docker Compose]
        Nginx[Nginx] --> Web[React SPA]
        Nginx -->|/api/v1 và /socket.io/| API[NestJS + Bull worker]
        API --> PG[(PostgreSQL + PostGIS)]
        API --> Valkey[(Valkey)]
        API --> AI[FastAPI]
        AI --> Qdrant[(Qdrant)]
    end
    AI -.-> Provider[API mô hình nếu được cấu hình]
```

### Cấu hình repo hiện có

[`infra/ec2-demo/`](infra/ec2-demo/) vẫn là cấu hình demo cũ: CloudFront và private S3 phục vụ web; EC2 chạy Nginx, NestJS, FastAPI và Valkey; PostgreSQL nằm trên RDS, Qdrant dùng Qdrant Cloud. Nginx trong cấu hình này chỉ proxy API và Socket.IO, không phục vụ SPA. Repo chưa có bộ Compose triển khai đầy đủ cho mô hình một EC2. Compose local cũng không phải cấu hình để mở ra Internet.

### Việc cần làm trước khi deploy

1. Trong `frontend/`, chạy `VITE_API_URL=/api/v1 npm run build`. Đưa `frontend/dist/` vào Nginx, cấu hình fallback về `index.html` cho route SPA và chuyển tiếp `/api/`, `/socket.io/` sang NestJS. Web gọi API và Socket.IO cùng origin.
2. Hoàn thiện Compose cho EC2: thêm PostgreSQL/PostGIS và Qdrant, dùng volume bền vững cho PostgreSQL, Qdrant và Valkey. Cấu hình ứng dụng để kết nối bằng tên service trong mạng Compose. Cấp secrets ngoài image và repo; giữ xác thực giữa NestJS và FastAPI.
3. Trỏ DNS về EC2 và cấu hình TLS trên Nginx. Chỉ công khai cổng web `80`/`443`; giữ FastAPI, PostgreSQL, Qdrant và Valkey trong mạng nội bộ.
4. Chạy migration PostgreSQL và khởi tạo chỉ mục Qdrant theo model embedding đã chọn. Kiểm tra `/api/v1/health/ready`, `/health/ready` của FastAPI từ mạng nội bộ, tải lại một route SPA, kết nối Socket.IO và thử luồng tìm việc bằng AI.

Một EC2 là điểm lỗi duy nhất: khi máy hoặc ổ đĩa gặp sự cố, toàn bộ hệ thống có thể ngừng. Lưu bản sao PostgreSQL ngoài EC2, thử khôi phục trước khi dùng dữ liệu thật và theo dõi RAM, CPU, dung lượng đĩa. Nếu chạy Ollama cùng máy, đo tải với model đã chọn trước khi chốt cấu hình EC2.

## Cấu trúc repo

```text
frontend/             React / Vite
backend/              NestJS, TypeORM, Bull và API nghiệp vụ
backend/environment/  Compose cho dependency local và giám sát
ai-service/           FastAPI, xử lý CV, truy xuất và sinh nội dung
infra/ec2-demo/       Cấu hình triển khai demo cũ
scripts/              Script khởi động local
```

Dự án phục vụ mục đích học tập và nghiên cứu. Mọi quyền được bảo lưu.
