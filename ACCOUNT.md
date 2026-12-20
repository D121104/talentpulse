1. Tài khoản Admin
   admin@talentpulse.vn (Role: ADMIN)
2. Các tài khoản HR Premium (10 tài khoản)
   hr.viettel@talentpulse.vn — Viettel Solutions (HR_ANNUAL)
   hr.fpt@talentpulse.vn — FPT Software (HR_ANNUAL)
   hr.tcb@talentpulse.vn — Techcombank Digital (HR_SEMI_ANNUAL)
   hr.momo@talentpulse.vn — MoMo Fintech (HR_MONTHLY)
   hr.vng@talentpulse.vn — VNG Corporation (HR_ANNUAL)
   hr.tiki@talentpulse.vn — Tiki Technology (HR_MONTHLY)
   hr.mbbank@talentpulse.vn — MB Bank Digital Lab (HR_SEMI_ANNUAL)
   hr.ghtk@talentpulse.vn — Giao Hàng Tiết Kiệm (HR_ANNUAL)
   hr.misa@talentpulse.vn — MISA Software (HR_SEMI_ANNUAL)
   hr.dncloud@talentpulse.vn — Da Nang Cloud Lab (HR_MONTHLY)
   Mật khẩu mặc định
   Nếu backend.env trên EC2 không đặt SEED_ADMIN_PASSWORD, mật khẩu của các tài khoản tạo mới trên là test123456 (còn nếu SEED_ADMIN_PASSWORD đã được đặt thì dùng theo giá trị biến đó).
   Nếu email đã tồn tại sẵn trong DB trước lúc seed thì script giữ nguyên mật khẩu cũ, không ghi đè.

(Tham khảo thêm nếu cần test đủ các vai trò khác: Candidate Premium là candidate.pro1@talentpulse.vn, candidate.pro2@talentpulse.vn, candidate.pro3@talentpulse.vn; HR thường là hr.zalopay@talentpulse.vn … hr.base@talentpulse.vn; Candidate thường là candidate.free1@talentpulse.vn, candidate.free2@talentpulse.vn, candidate.unverified@talentpulse.vn — mặc định cũng dùng test123456 nếu không set SEED_DEMO_PASSWORD.)
