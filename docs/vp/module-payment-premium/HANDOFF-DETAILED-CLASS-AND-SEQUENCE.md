# Hướng dẫn triển khai Detailed Class & Sequence Diagram — Module Thanh toán Premium

Tài liệu này cung cấp đầy đủ ngữ cảnh, danh sách skill, bản đồ mã nguồn thực tế (gồm cả phần VAT Invoice, email xác nhận, chế độ mock local và đồng bộ lịch sử) cùng quy trình kiểm định để agent tiếp theo tạo chính xác bộ **Detailed Class Diagram**, **Client/Server Sequence Diagrams** và **Kịch bản tiếng Việt** cho module **Thanh toán & gói Premium**.

---

## 1. Tài liệu & Skill BẮT BUỘC phải đọc trước khi thiết kế

Đọc theo đúng thứ tự dưới đây trước khi viết script sinh XML:

1. **Điều hướng mã nguồn bằng Graphify**: [SKILL.md](file:///.agents/skills/graphify/SKILL.md) — luôn chạy `graphify query` / `graphify explain` / `graphify path` trước khi grep rộng.
2. **Quy chuẩn viết tiếng Việt tự nhiên**: [SKILL.md](file:///.agents/skills/anti-ai-writing/SKILL.md) và [.agents/rules/anti-ai-writing.md](file:///.agents/rules/anti-ai-writing.md) — bắt buộc áp dụng khi viết file kịch bản `scenario-*.md` (không dùng từ sáo rỗng AI, không emoji, không bọc backtick tràn lan trong văn xuôi tiếng Việt).
3. **Môi trường Visual Paradigm nền & đường dẫn CLI**: [SKILL.md](file:///.agents/skills/visual-paradigm-uml/SKILL.md).
4. **Chuẩn Detailed Class Diagram**:
   - [SKILL.md](file:///.agents/skills/visual-paradigm-detailed-class/SKILL.md)
   - [vp-detailed-xml-spec.md](file:///.agents/skills/visual-paradigm-detailed-class/references/vp-detailed-xml-spec.md)
   - [detailed_class_builder.py](file:///.agents/skills/visual-paradigm-detailed-class/scripts/detailed_class_builder.py)
   - [module_application_split_example.py](file:///.agents/skills/visual-paradigm-detailed-class/examples/module_application_split_example.py) (mẫu chuẩn 3-package & 4-package)
5. **Chuẩn Sequence Diagram & Kịch bản 1-1**:
   - [SKILL.md](file:///.agents/skills/visual-paradigm-sequence/SKILL.md)
   - [vp-sequence-xml-spec.md](file:///.agents/skills/visual-paradigm-sequence/references/vp-sequence-xml-spec.md)
   - [sequence_diagram_builder.py](file:///.agents/skills/visual-paradigm-sequence/scripts/sequence_diagram_builder.py)
   - [module_sequence_example.py](file:///.agents/skills/visual-paradigm-sequence/examples/module_sequence_example.py)
6. **Bộ mẫu hoàn chỉnh cùng chuẩn trong repo** (tham chiếu cách đặt tên, phân tách Client/Server và giọng văn kịch bản):
   - `docs/vp/module-application-interview/detailed-class-candidate-apply.xml`
   - `docs/vp/module-application-interview/seq-candidate-apply-client.xml` & `scenario-candidate-apply-client.md`
   - `docs/vp/module-application-interview/seq-candidate-apply-server.xml` & `scenario-candidate-apply-server.md`

---

## 2. Phạm vi nghiệp vụ đã chốt (Baseline hiện có)

Ba sơ đồ nền tảng đã được cập nhật và kiểm định xong tại thư mục này:

- [uc-payment-premium.xml](./uc-payment-premium.xml): `5` Actor (`Candidate`, `HR`, `Guest`, `User`, `PayOS Gateway`) và `17` Use Case.
- [class-payment-premium.xml](./class-payment-premium.xml): `4` thực thể (`Company`, `User`, `PremiumPackage`, `PaymentOrder`) với `4` quan hệ `Shared` (`Company 0..1 <>-- 0..* User`, `PremiumPackage 0..1 <>-- 0..* User`, `User 1 <>-- 0..* PaymentOrder`, `PremiumPackage 0..1 <>-- 0..* PaymentOrder`).
- [orm-payment-premium.xml](./orm-payment-premium.xml): `4` bảng (`tblCompany`, `tblUser`, `tblPremiumPackage`, `tblPaymentOrder`, tổng `105` cột khớp `1-1` với Class Diagram) và `3` khóa ngoại (`companyId`, `userId`, `packageId`).

### Ranh giới bắt buộc tuân thủ
- **Loại bỏ hoàn toàn luồng Admin CRUD**: Không đưa `Admin`, `PremiumPackagesTab.tsx`, `PaymentsTab.tsx`, `adminApi.ts` hoặc các endpoint `/payments/admin/*` (`createPackage`, `updatePackage`, `togglePackageActive`, `deletePackage`, `getAdminTransactions`, `getAdminSubscriptions`, `manualExtendSubscription`, `manualCancelSubscription`, `getAdminRevenueStats`) vào Detailed Class hay Sequence.
- **Loại bỏ `Request Enterprise Custom Plan`**: Nút CTA trên `HrPremiumTab.tsx` gọi trực tiếp `handleSelectEnterpriseAnnual()` để mở checkout gói `HR_PREMIUM` chu kỳ `annual`, không có luồng form tư vấn riêng.
- **Chỉ dùng 3 Package (không có `AI-Service`)**: Module thanh toán không gọi FastAPI `ai-service`, nên Detailed Class chỉ gồm `Client`, `Model`, `Backend` (`3 <Package>`), cân đối khoảng cách `Backend` với `gap_y = 64px` để không thừa khoảng trắng.
- **Giữ đủ thực thể `Company` trong `Model`**: Khi user `HR` thanh toán thành công, `PaymentsService.handleWebhook()` cập nhật cả bảng `companies` (`isPremium`, `premiumExpiresAt`) trong transaction và `getVatDefaults()` truy vấn `Company` để điền sẵn VAT.

Trước khi sinh XML, hãy hỏi xác nhận ngắn với người dùng nếu còn băn khoăn về chi tiết trình bày (ví dụ: gộp toàn bộ luồng thanh toán trong `1` bộ Detailed Class + `1` cặp Client/Server Sequence hay tách nhánh, có thể hiện nhánh `opt`/`alt` cho chế độ demo `?mock=true` và fallback gửi mail khi tắt Redis hay chỉ tập trung luồng chuẩn).

---

## 3. Bản đồ Codebase thực tế để ánh xạ 1-1

Hãy inspect lại từng file dưới đây trước khi liệt kê thuộc tính/phương thức trong XML:

### 3.1 Package `Client` (`frontend/src/`)
Giữ đúng đuôi `.tsx` cho mọi lớp giao diện React và tiền tố thuộc tính UI (`-tbl`, `-btn`, `-in`, `-sel`, `-cb`, `-modal`, `-link`):

1. **Màn hình & Tab chọn gói**:
   - `frontend/src/pages/premium/PremiumPage.tsx`: Hiển thị bảng giá Candidate; nếu `user?.role === 'HR'` thì chuyển hướng `/dashboard?tab=premium`; nếu Guest (`!user || !accessToken`) bấm chọn gói thì điều hướng `/login?redirect=/premium`.
   - `frontend/src/pages/employer/tabs/HrPremiumTab.tsx`: Hiển thị trạng thái gói doanh nghiệp (`statsData`), `PremiumPricingTable` cho `HR`, nút CTA chọn gói năm (`handleSelectEnterpriseAnnual` lấy `packageId` từ `annualHrPkg`), truyền `defaultVatInfo` (`statsData.company`) vào `PremiumCheckoutModal` và `onPaymentSuccess={onRefreshStats}` vào `PaymentWaitingModal`.
   - `frontend/src/components/premium/PremiumPricingTable.tsx`: Gọi `paymentApi.getPublicPackages()`, chuyển chu kỳ (`monthly`, `semi_annual`, `annual`), bảng đối chiếu quyền lợi và kích hoạt `onSelectPlan`.
2. **Checkout, VAT & Chờ thanh toán**:
   - `frontend/src/components/premium/PremiumCheckoutModal.tsx`: Accordion VAT (`needVatInvoice`), tự điền thông tin doanh nghiệp cho HR (`defaultVatInfo` hoặc `paymentApi.getVatDefaults`), kiểm tra tên công ty và MST theo regex `^\d{10}(-\d{3})?$` kèm lỗi inline (`vatErrors`), gọi `paymentApi.createPaymentOrder`, mở `checkoutUrl` ở tab mới và mở `PaymentWaitingModal`.
   - `frontend/src/components/premium/PaymentWaitingModal.tsx`: Đếm ngược TTL (`useCountdown`), kết nối WebSocket `/payments` qua `getPaymentSocket()` (`emit('join')`, lắng nghe `payment:status-changed`), polling dự phòng `paymentApi.getOrderStatus` mỗi `4000ms` khi đang `PENDING`, gọi `paymentApi.expirePaymentOrder` khi hết giờ, gọi `refreshSession()` + `onPaymentSuccess` khi `PAID`, điều hướng lịch sử đúng role (`/dashboard?tab=payments` hoặc `/payment-history`).
3. **Xác nhận thanh toán & Lịch sử / In hóa đơn VAT**:
   - `frontend/src/pages/payment/PaymentVerifyPage.tsx`:
     - Nhánh `?mock=true`: tải `getOrderStatus`, hiển thị thông tin gói & VAT (nếu có), cho bấm **Xác nhận thanh toán thành công** hoặc **Hủy giao dịch này** qua `paymentApi.confirmMockPayment` -> `refreshSession()` -> chuyển hướng kèm `?orderCode=...&status=paid&openInvoice=true`.
     - Nhánh trả về từ PayOS thật: gọi `getOrderStatus` + `refreshSession()` -> chuyển hướng về trang lịch sử theo role.
   - `frontend/src/pages/payment/PaymentHistoryPage.tsx` (Candidate) & `frontend/src/pages/employer/tabs/HrPaymentHistoryTab.tsx` (HR): Tải danh sách qua `getPaymentHistory`, lắng nghe Socket.IO `payment:status-changed`, hủy đơn (`cancelPaymentOrder`), tìm kiếm theo `matchesPaymentSearch` (gồm mã đơn, mã giao dịch, tên công ty VAT, MST), tự mở modal hóa đơn khi vào link `?orderCode=...&openInvoice=true` từ email.
   - `frontend/src/components/premium/InvoiceDetailModal.tsx` + `frontend/src/index.css`: Component dùng chung `PaymentStatusBadge` và modal chứa `#vat-invoice-print-sheet` (khi bấm **In hóa đơn**, `@media print` cô lập đúng phiếu hóa đơn VAT để in).
4. **API Client (`<<API>>`) & WebSocket Helper**:
   - `paymentApi` (`frontend/src/lib/paymentApi.ts`): `getPublicPackages`, `getVatDefaults`, `createPaymentOrder`, `getOrderStatus`, `confirmMockPayment`, `getPaymentHistory`, `cancelPaymentOrder`, `expirePaymentOrder`, `getCycleLabel`, `matchesPaymentSearch`.
   - `AuthContext` (`frontend/src/auth/AuthContext.tsx` - nếu thể hiện bước `refreshSession()`) & `socket.ts` (`getPaymentSocket`).
5. **Frontend DTOs (`<<DTO>>`)**:
   - Từ `frontend/src/lib/paymentApi.ts` & `PaymentWaitingModal.tsx`: `CreatePaymentOrderInput`, `CreatePaymentOrderResult`, `PaymentOrder`, `VatDefaults`, `OrderStatusResult`, `ConfirmMockPaymentResult`, `WaitingPaymentInfo` (và `AdminPackageItem` nếu ánh xạ gói công khai từ `getPublicPackages`).

### 3.2 Package `Model`
- Sao chép **nguyên trạng 100%** `4` thực thể, toàn bộ thuộc tính PostgreSQL và `4` quan hệ `Shared` từ [class-payment-premium.xml](./class-payment-premium.xml):
  - `Company` (`23` thuộc tính)
  - `User` (`36` thuộc tính, có `companyId : UUID`)
  - `PremiumPackage` (`22` thuộc tính)
  - `PaymentOrder` (`24` thuộc tính)

### 3.3 Package `Backend` (`backend/src/`)
1. **`<<Controller>> PaymentsController`** (`backend/src/payments/payments.controller.ts`):
   - `getPublicPackages()` (`GET /payments/packages`)
   - `getVatDefaults(user)` (`GET /payments/vat-defaults`)
   - `createPaymentOrder(user, dto)` (`POST /payments/create-order`)
   - `getOrderStatus(user, orderCode)` (`GET /payments/orders/:orderCode/status`)
   - `confirmMockPayment(user, orderCode, body)` (`POST /payments/:orderCode/confirm-mock`)
   - `verifyPaymentOrder(orderCode, res)` (`GET /payments/verify/:orderCode`)
   - `handleWebhook(body)` (`POST /payments/webhook`)
   - `getPaymentHistory(user)` (`GET /payments/history`)
   - `cancelPaymentOrder(user, orderCode)` (`DELETE /payments/:orderCode`)
   - `expirePaymentOrder(user, orderCode)` (`POST /payments/:orderCode/expire`)
2. **`<<Service>> PaymentsService`** (`backend/src/payments/payments.service.ts`):
   - Các repository: `paymentOrderRepo : Repository<PaymentOrder>`, `userRepo : Repository<User>`, `packageRepo : Repository<PremiumPackage>`, `companyRepo : Repository<Company>`, cùng `redisService`, `paymentsGateway`, `mailQueue`, `mailService`.
   - Các phương thức nghiệp vụ trong phạm vi thanh toán (bỏ toàn bộ hàm `admin`).
3. **`<<Gateway>> PaymentsGateway`** (`backend/src/payments/payments.gateway.ts`):
   - `handleJoinRoom(client, payload)`
   - `emitPaymentStatusChanged(userId, data)`
4. **`<<DTO>>` Backend**:
   - `CreatePaymentOrderDto` (khai báo trong `backend/src/payments/payments.service.ts`)
   - `PremiumSuccessEmailJobData` (khai báo trong `backend/src/mail/mail.processor.ts` — chứa `userEmail`, `userName`, `userRole`, `orderCode`, `planType`, `billingCycle`, `durationDays`, `amount`, `expiryDate`, `paidAt`, `transactionReference`, `vatInvoiceRequested`, `vatCompanyName`, `vatTaxCode`, `vatAddress`).
5. **`<<Processor>> MailProcessor` & `<<Service>> MailService`**:
   - `MailProcessor` (`backend/src/mail/mail.processor.ts`): `handleSendPremiumSuccessEmail(job)`
   - `MailService` (`backend/src/mail/mail.service.ts`): `sendPremiumSuccessEmail(data)` render template `premium-success.hbs` (tự sinh `invoiceUrl` trỏ `/dashboard?tab=payments` hoặc `/payment-history` kèm `orderCode` và `openInvoice=true`, bật khối VAT khi `vatInvoiceRequested === true`).
6. **Thành phần hạ tầng dùng trong Sequence Server**:
   - `PayOSGateway` (tạo payment request `/v2/payment-requests`, kiểm tra trạng thái, hủy payment request, gửi webhook callback).
   - `RedisService` (`payment:pending:<orderCode>`, `payment:user_pending:<userId>` với TTL).
   - `BullMQQueue` (`mail-queue` nhận job `send-premium-success-email` bất đồng bộ).

---

## 4. Quy chuẩn kỹ thuật BẮT BUỘC khi dựng XML

### 4.1 Detailed Class (`detailed-class-payment-premium.xml`)
- Đường nối ngoài `Model` **bắt buộc dùng `<Association>` trơn không mũi tên** (`ShowNavigationArrows="0"`, `ShowDirection="false"`, cả `<FromEnd>` và `<ToEnd>` đều đặt `Navigable="Navigable"`, `AggregationKind="None"`, `Multiplicity="Unspecified"`). Tuyệt đối không tạo `<Dependency>` nét đứt có mũi tên.
- Dùng `detailed_class_builder.py` (`load_model_xml`, `PackageGridRouter`, `place_mult_rect`, `audit_detailed_xml`, `verify_with_vp_cli`) để đảm bảo:
  - Phân tách dải `ZOrder` (`Class` < `Package` < `Connector`).
  - Chiều cao `<Caption>` động (`34` cho lớp có stereotype, `20` cho lớp thường).
  - Kiểm toán hình học đạt: `non_ortho=0`, `box_hits=0`, `u_turns=0`, `col_overlaps=0`, `crossings=0`, `min_port_gap >= 12`.

### 4.2 Sequence Client & Server + Kịch bản tiếng Việt
Xuất đủ `5` tệp trong thư mục `docs/vp/module-payment-premium/`:
- `seq-payment-premium-client.xml` + `docs/images/seq-payment-premium-client.png` + `scenario-payment-premium-client.md`
- `seq-payment-premium-server.xml` + `docs/images/seq-payment-premium-server.png` + `scenario-payment-premium-server.md`

Kiểm tra các nguyên tắc bắt buộc trong `visual-paradigm-sequence`:
1. **Khớp 1-1 với Detailed Class**: Mọi lớp tham gia trong `Client` hoặc `Backend` + `Model` đều xuất hiện tương ứng và được gọi qua đúng tên phương thức (`unused == set()`). Client Sequence dùng Actor bên trái + `Server` lifeline ngoài cùng bên phải; Server Sequence dùng `Client` lifeline ngoài cùng bên trái.
2. **Không để thanh Activation của `Model` Entity hoặc `DTO` bị rỗng**: Mọi lần gọi tới Entity (`PaymentOrder`, `User`, `Company`, `PremiumPackage`) hoặc DTO (`CreatePaymentOrderInput`, `CreatePaymentOrderDto`, `PremiumSuccessEmailJobData`...) đều phải có Self Message đóng gói/validate/persist (ví dụ `package & validate DTO`, `package PaymentOrder()`, `save()`, `update & save()`).
3. **Tối ưu Activation & Viền `<Stroke />`**:
   - Call thường tạo bar `depth=0` (`Width="8"`), chỉ tạo bar lồng `depth=1 (+4px)` cho `Self Message`, không lồng `depth >= 2`.
   - Đóng thanh gửi ngay sau khi dispatch thông điệp bất đồng bộ (`Asynchronous="true"` tại `BullMQQueue -> MailProcessor`).
   - Mọi shape (`Activation`, `InteractionActor`, `InteractionLifeLine`, `CombinedFragment`, `InteractionOperand`) và `<Message>` đều phải có `<Line Cap="0" Color="rgb(0, 0, 0)" Transparency="0" Weight="1.0"><Stroke/></Line>`.
4. **Đánh số 1-1 giữa XML và `.md`**: Sinh cả XML lẫn `scenario-*.md` từ cùng một mảng `RAW_STEPS` để `SequenceNumber` trên ảnh khớp tuyệt đối với số thứ tự `1..N` trong file `.md`.

---

## 5. Checklist Test, Audit & Nghiệm thu bắt buộc cho Agent sau

Sau khi sinh XML và kịch bản, **phải** thực hiện đủ các bước kiểm tra sau trước khi bàn giao:

1. **Audit XML bằng script Python**:
   - Detailed Class: `audit_detailed_xml(...)` trả `non_ortho=0`, `box_hits=0`, `u_turns=0`, `col_overlaps=0`.
   - Sequence: kiểm tra `len(messages) == len(scenario_lines)`, `unused == set()`, không có `depth >= 2`, mọi `Activation` đều có `<Stroke/>`.
2. **Kiểm định xuất ảnh bằng Visual Paradigm CE 17.2 CLI** (chạy tại `cwd="C:\Program Files\Visual Paradigm CE 17.2\scripts"`):
   - `ImportXML.bat -project <tmp.vpp> -file <xml_path>` -> `returncode=0`
   - `ExportDiagramImage.bat -project <tmp.vpp> -out <exact_png_path> -diagram "<diagram_name>" -type png_with_background` -> `returncode=0`
   - Luôn copy sẵn `data.zip` vào `docs/vp/module-payment-premium/` nếu cần mở trực tiếp.
3. **Kiểm tra trực quan ảnh PNG xuất từ VP CLI**:
   - Đọc trực tiếp ảnh PNG bằng `read_file` (hoặc cắt từng vùng zoom độ phân giải cao bằng Pillow rồi `read_file`) để xác nhận không mất chữ, không chồng `[Guard]`, không đè đường nối lên hộp/chữ, rõ viền đen quanh `Activation` xanh cyan, rõ mũi tên rỗng ở nhánh bất đồng bộ `BullMQQueue -> MailProcessor`.
4. **Xác nhận hồi quy unit test & graphify** (nếu có chỉnh thêm mã nguồn):
   - Backend: `cd backend && npx jest tests/payments-vat-mail.spec.ts --no-cache && npm run build`
   - Frontend: `cd frontend && npm test && npm run build`
   - Cập nhật chỉ mục đồ thị: `graphify update .`
5. **Hướng dẫn người dùng mở lại trên Desktop**: Luôn nhắc mở qua **Project -> New -> Project -> Import -> XML...** và **không bấm Auto Layout**.
