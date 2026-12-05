import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import { User, PremiumPlan } from '../users/entities/user.entity';
import { Role } from '../decorator/customize';
import { PremiumPackage } from '../payments/entities/premium-package.entity';
import { PaymentBillingCycle } from '../payments/entities/payment-order.entity';

dotenv.config();

const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USERNAME || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres123',
  database: process.env.DB_DATABASE || 'recruitment_db',
  entities: [User, PremiumPackage],
  synchronize: false,
});

async function runSeedAdmin() {
  console.log('--- Đang kết nối Cơ sở dữ liệu để seed Admin ---');
  await AppDataSource.initialize();
  console.log('✓ Kết nối DB thành công!');

  const userRepo = AppDataSource.getRepository(User);
  const packageRepo = AppDataSource.getRepository(PremiumPackage);

  const adminEmail = 'admin@talentpulse.com';
  const hashedPassword = bcrypt.hashSync('12345678', bcrypt.genSaltSync(10));

  let adminUser = await userRepo.findOne({ where: { email: adminEmail } });

  if (!adminUser) {
    adminUser = userRepo.create({
      email: adminEmail,
      password: hashedPassword,
      name: 'Quản Trị Viên Hệ Thống (TalentPulse Admin)',
      role: Role.ADMIN,
      isApproved: true,
      isVerified: true,
      isLocked: false,
      avatar:
        'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    });
    await userRepo.save(adminUser);
    console.log(
      `✓ Đã tạo mới tài khoản Admin: ${adminEmail} (Mật khẩu: 12345678)`,
    );
  } else {
    adminUser.role = Role.ADMIN;
    adminUser.password = hashedPassword;
    adminUser.isApproved = true;
    adminUser.isVerified = true;
    adminUser.isLocked = false;
    await userRepo.save(adminUser);
    console.log(
      `✓ Đã cập nhật quyền ADMIN và mật khẩu cho tài khoản: ${adminEmail}`,
    );
  }

  // Seed default packages if empty
  const packageCount = await packageRepo.count({ where: { isDeleted: false } });
  const free = await packageRepo.findOne({
    where: { code: 'FREE_DEFAULT' },
    withDeleted: true,
  });
  if (!free) {
    await packageRepo.save(
      packageRepo.create({
        code: 'FREE_DEFAULT',
        planType: PremiumPlan.FREE,
        billingCycle: PaymentBillingCycle.MONTHLY,
        name: 'Free',
        price: 0,
        durationDays: 30,
        chatbotDailyLimit: 10,
        features: [],
        isActive: true,
      }),
    );
  }
  if (packageCount === (free && !free.isDeleted ? 1 : 0)) {
    console.log('Đang khởi tạo các gói Premium mặc định...');
    const defaultPackages: Partial<PremiumPackage>[] = [
      {
        code: 'CANDIDATE_MONTHLY',
        planType: PremiumPlan.CANDIDATE_PREMIUM,
        billingCycle: PaymentBillingCycle.MONTHLY,
        name: 'Candidate Premium (1 Tháng)',
        description:
          'Tối ưu hồ sơ và nâng cao khả năng tiếp cận nhà tuyển dụng',
        price: 49000,
        originalPrice: 49000,
        durationDays: 30,
        chatbotDailyLimit: null,
        badge: null,
        features: [
          'Tạo không giới hạn CV trực tuyến (gỡ giới hạn 3–6 CV)',
          'Mở khóa mẫu CV Cao Cấp và xuất PDF không watermark',
          'Đẩy Top hồ sơ 1 lần/ngày (giữ vị trí ưu tiên 24 giờ)',
          'Tìm việc theo bản đồ GPS & xem số người ứng tuyển không giới hạn',
          'AI Career Assistant: Không giới hạn tin nhắn trong thời hạn Premium',
        ],
        hotJobLimit: 0,
        candidateSearchLimit: 0,
        isActive: true,
        displayOrder: 1,
      },
      {
        code: 'CANDIDATE_SEMI_ANNUAL',
        planType: PremiumPlan.CANDIDATE_PREMIUM,
        billingCycle: PaymentBillingCycle.SEMI_ANNUAL,
        name: 'Candidate Premium (6 Tháng)',
        description: 'Tiết kiệm 15% với thời hạn sử dụng dài hơn trong 6 tháng',
        price: 249000,
        originalPrice: 294000,
        durationDays: 180,
        chatbotDailyLimit: null,
        badge: 'Tiết kiệm 15%',
        features: [
          'Tạo không giới hạn CV trực tuyến & mẫu CV Cao Cấp không watermark',
          'Đẩy Top hồ sơ 1 lần/ngày (giữ vị trí ưu tiên 24 giờ)',
          'Tìm việc theo bản đồ GPS & xem số người ứng tuyển không giới hạn',
          'AI Career Assistant: Không giới hạn tin nhắn trong thời hạn Premium',
        ],
        hotJobLimit: 0,
        candidateSearchLimit: 0,
        isActive: true,
        displayOrder: 2,
      },
      {
        code: 'CANDIDATE_ANNUAL',
        planType: PremiumPlan.CANDIDATE_PREMIUM,
        billingCycle: PaymentBillingCycle.ANNUAL,
        name: 'Candidate Premium (1 Năm)',
        description: 'Gói 12 tháng tiết kiệm 32% với hạn mức cao nhất',
        price: 399000,
        originalPrice: 588000,
        durationDays: 365,
        chatbotDailyLimit: null,
        badge: 'Phổ biến nhất',
        features: [
          'Tạo không giới hạn CV trực tuyến & mẫu CV Cao Cấp không watermark',
          'Đẩy Top hồ sơ 1 lần/ngày trong 365 ngày',
          'Tìm việc theo bản đồ GPS & xem số người ứng tuyển không giới hạn/tuần',
          'AI Career Assistant: Không giới hạn tin nhắn trong thời hạn Premium',
        ],
        hotJobLimit: 0,
        candidateSearchLimit: 0,
        isActive: true,
        displayOrder: 3,
      },
      {
        code: 'HR_MONTHLY',
        planType: PremiumPlan.HR_PREMIUM,
        billingCycle: PaymentBillingCycle.MONTHLY,
        name: 'HR Premium (1 Tháng)',
        description: 'Đăng tin không giới hạn và tìm kiếm ứng viên nâng cao',
        price: 299000,
        originalPrice: 299000,
        durationDays: 30,
        chatbotDailyLimit: 0,
        badge: null,
        features: [
          'Đăng tin tuyển dụng không giới hạn tin đang hoạt động',
          'Đẩy HOT tối đa 3 tin tuyển dụng cùng lúc (24 giờ/lượt)',
          'Mở khóa 50 lượt xem liên hệ & tải CV ứng viên/ngày',
          'Bộ lọc tìm kiếm ứng viên nâng cao & phân tích AI chi tiết',
        ],
        hotJobLimit: 3,
        candidateSearchLimit: 50,
        isActive: true,
        displayOrder: 4,
      },
      {
        code: 'HR_SEMI_ANNUAL',
        planType: PremiumPlan.HR_PREMIUM,
        billingCycle: PaymentBillingCycle.SEMI_ANNUAL,
        name: 'HR Premium (6 Tháng)',
        description: 'Tiết kiệm 17% với hạn mức đẩy HOT và mở khóa CV lớn hơn',
        price: 1490000,
        originalPrice: 1794000,
        durationDays: 180,
        chatbotDailyLimit: 0,
        badge: 'Tiết kiệm 17%',
        features: [
          'Đăng tin tuyển dụng không giới hạn tin đang hoạt động',
          'Đẩy HOT tối đa 5 tin tuyển dụng cùng lúc (24 giờ/lượt)',
          'Mở khóa 100 lượt xem liên hệ & tải CV ứng viên/ngày',
          'Bộ lọc tìm kiếm ứng viên nâng cao & phân tích AI chi tiết',
        ],
        hotJobLimit: 5,
        candidateSearchLimit: 100,
        isActive: true,
        displayOrder: 5,
      },
      {
        code: 'HR_ANNUAL',
        planType: PremiumPlan.HR_PREMIUM,
        billingCycle: PaymentBillingCycle.ANNUAL,
        name: 'HR Premium (1 Năm)',
        description:
          'Giải pháp 12 tháng cho doanh nghiệp tuyển dụng thường xuyên',
        price: 2390000,
        originalPrice: 3588000,
        durationDays: 365,
        chatbotDailyLimit: 0,
        badge: 'Phổ biến nhất',
        features: [
          'Đăng tin tuyển dụng không giới hạn suốt 365 ngày',
          'Đẩy HOT tối đa 10 tin tuyển dụng cùng lúc (24 giờ/lượt)',
          'Không giới hạn lượt mở khóa liên hệ & tải CV ứng viên/ngày',
          'Bộ lọc tìm kiếm ứng viên nâng cao & phân tích AI chi tiết',
        ],
        hotJobLimit: 10,
        candidateSearchLimit: 999999,
        isActive: true,
        displayOrder: 6,
      },
    ];

    for (const pkg of defaultPackages) {
      await packageRepo.save(packageRepo.create(pkg));
    }
    console.log(`✓ Đã tạo ${defaultPackages.length} gói Premium mặc định.`);
  } else {
    console.log(`✓ Đã có ${packageCount} gói Premium trong database.`);
  }

  await AppDataSource.destroy();
  console.log('--- Hoàn tất seed Admin và Gói Premium! ---');
}

runSeedAdmin().catch((err) => {
  console.error('Lỗi khi seed admin:', err);
  process.exit(1);
});
