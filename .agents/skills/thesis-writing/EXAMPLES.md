# Vietnamese academic writing examples: AI slop vs thesis standard

Use these side-by-side examples to calibrate tone, sentence structure, and technical precision when drafting or reviewing thesis chapters.

## 1. Mở đầu (Opening paragraph)

- **AI Slop**:
  > Trong kỷ nguyên chuyển đổi số không ngừng phát triển hiện nay, thị trường tuyển dụng trực tuyến đang chứng kiến những bước chuyển mình mang tính cách mạng. Tuy nhiên, bức tranh toàn cảnh của các nền tảng tuyển dụng truyền thống vẫn còn nhiều bất cập, đóng vai trò như rào cản lớn đối với cả ứng viên và doanh nghiệp. Xuất phát từ thực tế đó, đồ án được thực hiện nhằm xây dựng một giải pháp đột phá, tích hợp liền mạch trí tuệ nhân tạo để nâng tầm trải nghiệm tuyển dụng và mở ra kỷ nguyên mới cho việc kết nối nhân tài.

- **Thesis Standard**:
  > Trên các nền tảng tuyển dụng trực tuyến hiện nay, quy trình tìm việc và sàng lọc hồ sơ vẫn chủ yếu dựa vào đối sánh từ khóa chính xác. Cách tiếp cận này khiến nhà tuyển dụng mất nhiều thời gian đọc thủ công các CV có cấu trúc khác nhau và dễ bỏ sót ứng viên phù hợp khi kỹ năng được diễn đạt khác với bản mô tả công việc. Ở chiều ngược lại, người tìm việc khó đánh giá mức độ đáp ứng của hồ sơ cá nhân trước khi nộp đơn và thiếu thông tin cụ thể về các kỹ năng còn thiếu. Ngoài ra, việc tìm kiếm cơ hội theo khu vực địa lý hay trao đổi trực tiếp với nhà tuyển dụng thường bị phân tán qua nhiều công cụ rời rạc.

## 2. Giới thiệu giải pháp (Project goal)

- **AI Slop**:
  > Hệ thống không chỉ giúp doanh nghiệp tìm kiếm ứng viên nhanh chóng, chính xác và hiệu quả mà còn đóng vai trò là người bạn đồng hành đáng tin cậy của người lao động, qua đó khẳng định sức mạnh của công nghệ AI trong việc thúc đẩy thị trường lao động phát triển bền vững.

- **Thesis Standard**:
  > Đồ án "Xây dựng hệ thống tuyển dụng trực tuyến ứng dụng mô hình RAG và Elasticsearch" hướng tới xây dựng một nền tảng web thống nhất cho ba nhóm người dùng: Ứng viên, Nhà tuyển dụng và Quản trị viên. Hệ thống kết hợp các nghiệp vụ quản lý tuyển dụng cơ bản với công cụ tìm kiếm toàn văn trên Elasticsearch, tìm kiếm theo vị trí địa lý trên PostGIS, chấm điểm tương đồng ngữ nghĩa giữa CV và tin tuyển dụng qua Qdrant, cùng trợ lý nghề nghiệp dựa trên mô hình RAG để phân tích hồ sơ và gợi ý kỹ năng còn thiếu từ dữ liệu thực tế.

## 3. Mô tả kiến trúc & module (Chapter 2 & 3)

- **AI Slop**:
  > Module `PaymentsService` đóng vai trò then chốt trong việc vận hành dòng tiền của nền tảng, phối hợp nhịp nhàng và tinh tế với cổng PayOS nhằm đảm bảo tính toàn vẹn dữ liệu, mang lại sự an tâm tuyệt đối cho người dùng.

- **Thesis Standard**:
  > `PaymentsService` xử lý việc tạo liên kết thanh toán qua cổng PayOS và tiếp nhận kết quả giao dịch thông qua webhook. Khi nhận thông báo thanh toán thành công có chữ ký HMAC-SHA256 hợp lệ, hệ thống cập nhật trạng thái đơn hàng trong PostgreSQL, gia hạn thời hạn gói dịch vụ và cộng hạn mức sử dụng AI cho tài khoản tương ứng. Các đơn hàng ở trạng thái chờ quá thời gian quy định được tác vụ định kỳ chuyển sang trạng thái hết hạn.

## 4. Kết quả và hạn chế (Chapter 3)

- **AI Slop**:
  > Nhìn chung, hệ thống đã đạt được những thành công vượt mong đợi, mang lại một sản phẩm hoàn thiện, bảo mật và sẵn sàng mở rộng không giới hạn trong tương lai. Dù vẫn còn một số thách thức nhỏ của hệ thống phân tán, đồ án là minh chứng rõ nét cho khả năng làm chủ công nghệ của nhóm thực hiện.

- **Thesis Standard**:
  > Qua quá trình xây dựng và triển khai thử nghiệm trên hạ tầng Docker Compose kết hợp CloudFront và EC2, hệ thống đã đáp ứng các chức năng cốt lõi đề ra ở Chương 2 cho ba vai trò người dùng. Luồng đồng bộ dữ liệu tin tuyển dụng từ PostgreSQL sang Elasticsearch và Qdrant hoạt động bất đồng bộ thông qua outbox và hàng đợi, đảm bảo tách biệt xử lý nghiệp vụ với tác vụ lập chỉ mục. Phiên bản hiện tại mới hỗ trợ trích xuất văn bản từ các tệp CV định dạng PDF/DOCX có lớp chữ, chưa tích hợp nhận dạng ký tự quang học (OCR) đối với tệp dạng ảnh quét.
