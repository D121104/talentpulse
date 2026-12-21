import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RegisterUserDto } from './dto/create-user.dto';
import { UpdateUserDto, UpdateUserPasswordDto } from './dto/update-user.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { User, PremiumPlan } from './entities/user.entity';
import { Company } from 'src/companies/entities/company.entity';
import { PremiumPackage } from 'src/payments/entities/premium-package.entity';
import * as bcrypt from 'bcryptjs';
import aqp from 'api-query-params';
import { IUser } from './users.interface';
import { OtpsService } from 'src/otps/otps.service';
import { MailService } from 'src/mail/mail.service';
import { Role } from 'src/decorator/customize';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(PremiumPackage)
    private readonly packageRepo: Repository<PremiumPackage>,
    @Inject(forwardRef(() => OtpsService))
    private readonly otpService: OtpsService,
    private readonly mailService: MailService,
  ) {}

  hashPassword = (password: string) => {
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(password, salt);
    return hash;
  };

  checkPassword = (password: string, hash: string) => {
    return bcrypt.compareSync(password, hash);
  };

  generateOtp = (length: number) => {
    const digits = '0123456789';
    let OTP = '';
    for (let i = 0; i < length; i++) {
      OTP += digits[Math.floor(Math.random() * 10)];
    }
    return OTP;
  };

  async create(registerUserDto: RegisterUserDto) {
    const isExist = await this.userRepo.findOne({
      where: { email: registerUserDto.email },
    });
    if (isExist) {
      throw new BadRequestException('Email đã được sử dụng');
    }
    const hashedPassword = this.hashPassword(registerUserDto.password);

    const user = this.userRepo.create({
      ...registerUserDto,
      password: hashedPassword,
      role: registerUserDto.role || Role.USER,
    });

    const savedUser = await this.userRepo.save(user);
    return {
      _id: savedUser._id,
      createdAt: savedUser.createdAt,
    };
  }

  async findAll(qs: any) {
    const { filter, sort } = aqp(qs);
    delete filter.current;
    delete filter.pageSize;

    const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
    const current = qs.current ? parseInt(qs.current) : 1;
    const skip = (current - 1) * limit;

    const queryBuilder = this.userRepo
      .createQueryBuilder('user')
      .where('user.isDeleted = :isDeleted', { isDeleted: false });

    if (qs?.pendingHr === 'true' || qs?.pendingHr === true) {
      queryBuilder
        .andWhere('user.role = :hrRole', { hrRole: Role.HR })
        .andWhere('user.isApproved = false');
    } else if (filter.role) {
      queryBuilder.andWhere('user.role = :role', { role: filter.role });
    }
    const search =
      typeof qs?.search === 'string' ? qs.search.trim() : '';
    if (search) {
      queryBuilder.andWhere(
        `(user.name ILIKE :search OR user.email ILIKE :search OR "user"."company"->>'name' ILIKE :search OR "user"."registrationCompany"->>'name' ILIKE :search)`,
        { search: `%${search}%` },
      );
    }
    if (filter.email) {
      queryBuilder.andWhere('user.email ILIKE :email', {
        email: `%${filter.email}%`,
      });
    }
    if (filter.name) {
      queryBuilder.andWhere('user.name ILIKE :name', {
        name: `%${filter.name}%`,
      });
    }

    if (sort) {
      for (const [key, value] of Object.entries(sort)) {
        queryBuilder.addOrderBy(
          `user.${key}`,
          (value as number) === 1 ? 'ASC' : 'DESC',
        );
      }
    } else {
      queryBuilder.orderBy('user.createdAt', 'DESC');
    }

    const [users, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const totalPage = Math.ceil(totalRecord / limit);

    // Remove sensitive fields and expose resolved company name for Admin listing
    const sanitizedUsers = users.map((u) => {
      const { password, refreshToken, verificationToken, ...rest } = u;
      return {
        ...rest,
        companyName: u.company?.name || u.registrationCompany?.name || null,
      };
    });

    return {
      meta: {
        current: current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: sanitizedUsers,
    };
  }

  async findOneByEmail(email: string) {
    return await this.userRepo.findOne({
      where: { email, isDeleted: false },
    });
  }

  async findByCompanyId(companyId: string) {
    const rows = await this.userRepo.query(
      `SELECT * FROM users WHERE company->>'_id' = $1 AND "isDeleted" = false LIMIT 1`,
      [companyId],
    );
    return rows && rows.length > 0 ? rows[0] : null;
  }

  async findAllByCompanyId(companyId: string) {
    return await this.userRepo.query(
      `SELECT * FROM users WHERE company->>'_id' = $1 AND "isDeleted" = false ORDER BY "createdAt" ASC`,
      [companyId],
    );
  }

  async findOne(id: string) {
    const user = await this.userRepo.findOne({
      where: { _id: id },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const { password, refreshToken, ...rest } = user;
    return rest;
  }

  async findUserByUsername(username: string) {
    return await this.userRepo.findOne({
      where: { email: username, isDeleted: false },
    });
  }

  async findUserByName(name: string) {
    return await this.userRepo.findOne({
      where: { name },
    });
  }

  async update(id: string, updateUserDto: UpdateUserDto, user: IUser) {
    const existing = await this.userRepo.findOne({ where: { _id: id } });
    if (!existing) {
      throw new NotFoundException('User not found');
    }

    // The legacy endpoint is still used by administrators. Never spread a
    // candidate-controlled DTO into the entity: role, email and company are
    // authorization/ownership fields and must remain server-owned.
    const updatePayload =
      user.role === Role.ADMIN
        ? { ...updateUserDto }
        : this.profileUpdatePayload(updateUserDto);

    return await this.userRepo.update(id, {
      ...updatePayload,
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
    });
  }

  async updateProfile(userId: string, dto: UpdateProfileDto, user: IUser) {
    const existing = await this.userRepo.findOne({
      where: { _id: userId, isDeleted: false },
    });
    if (!existing) throw new NotFoundException('Không tìm thấy người dùng');

    await this.userRepo.update(userId, {
      ...this.profileUpdatePayload(dto),
      updatedBy: { _id: user._id, email: user.email },
    });
    return this.findOne(userId);
  }

  private profileUpdatePayload(
    dto: Pick<
      UpdateProfileDto,
      'name' | 'age' | 'gender' | 'address' | 'avatar'
    >,
  ): Partial<User> {
    const payload: Partial<User> = {};
    if (dto.name !== undefined) payload.name = dto.name;
    if (dto.age !== undefined) payload.age = dto.age;
    if (dto.gender !== undefined) payload.gender = dto.gender;
    if (dto.address !== undefined) payload.address = dto.address;
    if (dto.avatar !== undefined) payload.avatar = dto.avatar;
    return payload;
  }

  async updateUserCompany(
    userId: string,
    company: { _id: string; name: string; isActive?: boolean },
  ) {
    return await this.userRepo.update(userId, { company });
  }

  async updateUserRole(userId: string, role: Role) {
    return await this.userRepo.update(userId, { role });
  }

  async remove(id: string) {
    await this.userRepo.update(id, { isDeleted: true, deletedAt: new Date() });
    return await this.userRepo.softDelete(id);
  }

  updateUserToken = async (refreshToken: string, _id: string) => {
    await this.userRepo.update(_id, { refreshToken });
  };

  updatePassword = async (id: string, updateUserDto: UpdateUserPasswordDto) => {
    const user = await this.userRepo.findOne({ where: { _id: id } });
    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    const oldPass = updateUserDto.oldPassword || updateUserDto.currentPassword;
    if (!oldPass) {
      throw new BadRequestException('Mật khẩu hiện tại không được để trống');
    }

    if (!this.checkPassword(oldPass, user.password)) {
      throw new BadRequestException('Mật khẩu hiện tại không chính xác');
    }

    if (!updateUserDto.newPassword || updateUserDto.newPassword.length < 6) {
      throw new BadRequestException('Mật khẩu mới phải có ít nhất 6 ký tự');
    }

    await this.userRepo.update(id, {
      password: this.hashPassword(updateUserDto.newPassword),
    });

    return { message: 'Đổi mật khẩu thành công' };
  };

  async requestForgotPasswordOtp(email: string) {
    return await this.otpService.create({ email });
  }

  async forgotPassword(token: string) {
    const otpUser = await this.otpService.checkToken(token);

    if (!otpUser || !otpUser.email) {
      throw new BadRequestException('Mã xác thực không hợp lệ hoặc đã hết hạn');
    }

    await this.otpService.remove(token);

    const user = await this.userRepo.findOne({
      where: { email: otpUser.email, isDeleted: false },
    });

    if (!user) {
      throw new BadRequestException('Không tìm thấy tài khoản người dùng');
    }

    return user;
  }

  async countUser() {
    return await this.userRepo.count({ where: { isDeleted: false } });
  }

  // Remove HR from company (only company creator or admin)
  async removeHrFromCompany(hrId: string, companyId: string, requester: IUser) {
    if (requester.role !== Role.ADMIN) {
      const company = await this.companyRepo.findOne({
        where: { _id: companyId },
      });
      if (!company) {
        throw new NotFoundException('Công ty không tồn tại');
      }
      if (company.createdBy?._id?.toString() !== requester._id.toString()) {
        throw new BadRequestException(
          'Chỉ HR Trưởng (người tạo công ty) mới có quyền xóa HR khác khỏi công ty',
        );
      }
    }

    if (hrId === requester._id.toString()) {
      throw new BadRequestException(
        'HR Trưởng không thể tự xóa chính mình khỏi công ty',
      );
    }

    const hr = await this.userRepo.findOne({
      where: { _id: hrId, role: Role.HR, isDeleted: false },
    });
    if (!hr) {
      throw new NotFoundException('HR not found');
    }

    if (!hr.company || hr.company._id.toString() !== companyId) {
      throw new BadRequestException('HR không thuộc công ty này');
    }

    await this.userRepo.update(hrId, {
      company: null as any,
      isPremium: false,
      premiumPlan: PremiumPlan.FREE,
      premiumExpiresAt: null as any,
      premiumPackageId: null as any,
    });

    return { message: 'Xóa HR khỏi công ty thành công' };
  }

  // Leave company (for non-creator HRs)
  async leaveCompany(user: IUser) {
    const currentUser = await this.userRepo.findOne({
      where: { _id: user._id, isDeleted: false },
    });
    if (!currentUser) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    if (!currentUser.company) {
      throw new BadRequestException('Bạn hiện không thuộc công ty nào');
    }

    const companyId = currentUser.company._id.toString();
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) {
      throw new NotFoundException('Công ty không tồn tại');
    }

    if (company.createdBy?._id?.toString() === user._id.toString()) {
      throw new BadRequestException(
        'HR Trưởng (người tạo công ty) không được quyền rời công ty. Hãy chuyển giao quyền quản lý hoặc giải thể công ty.',
      );
    }

    await this.userRepo.update(user._id, {
      company: null as any,
      isPremium: false,
      premiumPlan: PremiumPlan.FREE,
      premiumExpiresAt: null as any,
      premiumPackageId: null as any,
    });

    return { message: 'Rời công ty thành công' };
  }

  // Lock user account (Admin only)
  async lockUser(userId: string, reason: string, adminUser: IUser) {
    const user = await this.userRepo.findOne({
      where: { _id: userId, isDeleted: false },
    });
    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    if (user.role === Role.ADMIN) {
      throw new BadRequestException('Không thể khóa tài khoản Admin');
    }

    if (user.isLocked) {
      throw new BadRequestException('Tài khoản này đã bị khóa');
    }

    await this.userRepo.update(userId, {
      isLocked: true,
      lockedAt: new Date(),
      lockedReason: reason || 'Vi phạm quy định của hệ thống',
      updatedBy: {
        _id: adminUser._id,
        email: adminUser.email,
      },
    });

    return { message: 'Khóa tài khoản thành công' };
  }

  // Unlock user account (Admin only)
  async unlockUser(userId: string, adminUser: IUser) {
    const user = await this.userRepo.findOne({
      where: { _id: userId, isDeleted: false },
    });
    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    if (!user.isLocked) {
      throw new BadRequestException('Tài khoản này chưa bị khóa');
    }

    await this.userRepo.update(userId, {
      isLocked: false,
      lockedAt: null as any,
      lockedReason: null as any,
      updatedBy: {
        _id: adminUser._id,
        email: adminUser.email,
      },
    });

    return { message: 'Mở khóa tài khoản thành công' };
  }

  // Approve HR account (Admin only)
  async approveHr(userId: string, adminUser: IUser) {
    const user = await this.userRepo.findOne({
      where: { _id: userId, isDeleted: false },
    });
    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    if (user.role !== Role.HR) {
      throw new BadRequestException('Người dùng không phải HR');
    }

    if (user.isApproved) {
      throw new BadRequestException('Tài khoản HR đã được duyệt');
    }

    await this.userRepo.update(userId, {
      isApproved: true,
      updatedBy: {
        _id: adminUser._id,
        email: adminUser.email,
      },
    });

    return { message: 'Duyệt tài khoản HR thành công' };
  }

  // Get all admin users
  async findAllAdmins() {
    return await this.userRepo.find({
      where: { role: Role.ADMIN, isDeleted: false },
    });
  }

  // Get pending HR accounts (Admin only)
  async findPendingHrs() {
    return await this.userRepo.find({
      where: { role: Role.HR, isApproved: false, isDeleted: false },
      order: { createdAt: 'DESC' },
    });
  }

  // Get all candidates (USER role only) for Admin
  async findAllCandidates(qs: any) {
    const { filter, sort } = aqp(qs);
    delete filter.current;
    delete filter.pageSize;

    const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
    const current = qs.current ? parseInt(qs.current) : 1;
    const skip = (current - 1) * limit;

    const queryBuilder = this.userRepo
      .createQueryBuilder('user')
      .where('user.role = :role', { role: Role.USER })
      .andWhere('user.isDeleted = :isDeleted', { isDeleted: false });

    if (filter.email) {
      queryBuilder.andWhere('user.email ILIKE :email', {
        email: `%${filter.email}%`,
      });
    }
    if (filter.name) {
      queryBuilder.andWhere('user.name ILIKE :name', {
        name: `%${filter.name}%`,
      });
    }

    if (sort) {
      for (const [key, value] of Object.entries(sort)) {
        queryBuilder.addOrderBy(
          `user.${key}`,
          (value as number) === 1 ? 'ASC' : 'DESC',
        );
      }
      queryBuilder.addOrderBy('user._id', 'DESC');
    } else {
      queryBuilder
        .addSelect(
          `(CASE WHEN user.boostExpiresAt > NOW() THEN 1 ELSE 0 END)`,
          'candidate_boosted',
        )
        .orderBy('candidate_boosted', 'DESC')
        .addOrderBy('user.isPremium', 'DESC')
        .addOrderBy('user.isVerified', 'DESC')
        .addOrderBy('user.createdAt', 'DESC')
        .addOrderBy('user._id', 'DESC');
    }

    const [users, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const totalPage = Math.ceil(totalRecord / limit);

    const sanitizedUsers = users.map((u) => {
      const { password, refreshToken, ...rest } = u;
      return rest;
    });

    return {
      meta: {
        current: current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: sanitizedUsers,
    };
  }

  /**
   * Kiểm tra xem người dùng có đang sở hữu gói Premium hợp lệ (hoặc là ADMIN) không
   */
  isUserPremium(user: User | IUser | any): boolean {
    if (!user) return false;
    if (user.role === Role.ADMIN) return true;
    const isPrem =
      user.isPremium === true ||
      user.isPremium === 'true' ||
      user.isPremium === 1 ||
      (user.premiumPlan && user.premiumPlan !== PremiumPlan.FREE);
    if (!isPrem) return false;
    if (!user.premiumExpiresAt) return true; // Gói vĩnh viễn hoặc chưa hết hạn
    try {
      return new Date(user.premiumExpiresAt).getTime() > Date.now();
    } catch {
      return true;
    }
  }

  isCompanyPremiumActive(
    company?: { isPremium?: boolean; premiumExpiresAt?: Date | string | null } | null,
  ): boolean {
    if (!company || !company.isPremium) return false;
    if (!company.premiumExpiresAt) return true;
    try {
      return new Date(company.premiumExpiresAt).getTime() > Date.now();
    } catch {
      return true;
    }
  }

  async resolveCompanyHrPackageId(companyId: string): Promise<string | null> {
    if (this.userRepo && typeof this.userRepo.createQueryBuilder === 'function') {
      const peer = await this.userRepo
        .createQueryBuilder('u')
        .select(['u._id', 'u.premiumPackageId'])
        .where("u.company->>'_id' = :companyId", { companyId })
        .andWhere('u.role = :role', { role: Role.HR })
        .andWhere('u.isDeleted = false')
        .andWhere('u.premiumPackageId IS NOT NULL')
        .orderBy('u.premiumExpiresAt', 'DESC')
        .getOne();
      if (peer?.premiumPackageId) {
        return peer.premiumPackageId;
      }
    }

    if (this.packageRepo && typeof this.packageRepo.findOne === 'function') {
      const fallbackPkg = await this.packageRepo.findOne({
        where: {
          planType: PremiumPlan.HR_PREMIUM,
          isActive: true,
          isDeleted: false,
        },
        order: { durationDays: 'DESC' },
      });
      if (fallbackPkg?._id) {
        return fallbackPkg._id;
      }
    }

    return null;
  }

  async syncAllCompanyHrsPremium(
    companyId: string,
    premiumExpiresAt: Date | null,
    packageId?: string | null,
  ): Promise<void> {
    if (!this.userRepo || typeof this.userRepo.createQueryBuilder !== 'function') {
      return;
    }
    const patch: Record<string, any> = {
      isPremium: true,
      premiumPlan: PremiumPlan.HR_PREMIUM,
      premiumExpiresAt,
    };
    if (packageId) {
      patch.premiumPackageId = packageId;
    }
    await this.userRepo
      .createQueryBuilder()
      .update(User)
      .set(patch)
      .where("company->>'_id' = :companyId", { companyId })
      .andWhere('role = :role', { role: Role.HR })
      .andWhere('"isDeleted" = false')
      .execute();
  }

  async resolveEffectiveHrUser<T extends Record<string, any>>(
    user: T,
    companyOverride?: Company | null,
  ): Promise<T> {
    const hr = user as any;
    if (!hr || hr.role !== Role.HR || !hr.company?._id) {
      return user;
    }

    const company =
      companyOverride ??
      (this.companyRepo && typeof this.companyRepo.findOne === 'function'
        ? await this.companyRepo.findOne({
            where: { _id: hr.company._id, isDeleted: false },
          })
        : null);

    if (!this.isCompanyPremiumActive(company)) {
      return user;
    }

    const companyExpiry = company?.premiumExpiresAt
      ? new Date(company.premiumExpiresAt)
      : null;
    const userExpiry = hr.premiumExpiresAt
      ? new Date(hr.premiumExpiresAt)
      : null;

    let effectiveExpiry: Date | null = companyExpiry;
    if (userExpiry && (!companyExpiry || userExpiry > companyExpiry)) {
      effectiveExpiry = userExpiry;
    }

    const pkgId =
      hr.premiumPackageId ||
      (await this.resolveCompanyHrPackageId(hr.company._id));

    const needsSync =
      !hr.isPremium ||
      hr.premiumPlan !== PremiumPlan.HR_PREMIUM ||
      (effectiveExpiry &&
        (!userExpiry || effectiveExpiry.getTime() > userExpiry.getTime())) ||
      (!hr.premiumPackageId && Boolean(pkgId));

    if (
      needsSync &&
      hr._id &&
      this.userRepo &&
      typeof this.userRepo.update === 'function'
    ) {
      await this.userRepo
        .update(hr._id, {
          isPremium: true,
          premiumPlan: PremiumPlan.HR_PREMIUM,
          premiumExpiresAt: effectiveExpiry as any,
          ...(pkgId ? { premiumPackageId: pkgId } : {}),
        })
        .catch(() => undefined);
    }

    return {
      ...(hr as object),
      isPremium: true,
      premiumPlan: PremiumPlan.HR_PREMIUM,
      premiumExpiresAt: effectiveExpiry,
      ...(pkgId ? { premiumPackageId: pkgId } : {}),
    } as unknown as T;
  }

  /**
   * Kiểm tra xem tài khoản có quyền HR Premium (hoặc Admin) không
   */
  isHrPremium(user: User | IUser | any): boolean {
    if (!user) return false;
    if (user.role === Role.ADMIN) return true;
    if (!this.isUserPremium(user)) return false;
    return user.premiumPlan === PremiumPlan.HR_PREMIUM || user.role === Role.HR;
  }

  /**
   * Kiểm tra xem ứng viên có quyền Candidate Premium không
   */
  isCandidatePremium(user: User | IUser | any): boolean {
    if (!user) return false;
    if (user.role === Role.ADMIN) return true;
    if (!this.isUserPremium(user)) return false;
    if (user.premiumPlan === PremiumPlan.CANDIDATE_PREMIUM) return true;
    if (user.role === Role.USER) return true;
    if (
      user.premiumPlan &&
      String(user.premiumPlan).toUpperCase().includes('CANDIDATE')
    ) {
      return true;
    }
    return user.role !== Role.HR;
  }

  /**
   * Tra cứu gói Premium tương ứng từ cơ sở dữ liệu (premium_packages)
   */
  async getUserPackage(
    user: User | IUser | any,
  ): Promise<PremiumPackage | null> {
    if (!user) return null;

    let packageId = user.premiumPackageId;
    let plan = user.premiumPlan;

    if (!packageId && user._id) {
      const dbUser = await this.userRepo.findOne({
        where: { _id: user._id, isDeleted: false },
      });
      if (dbUser) {
        packageId = dbUser.premiumPackageId;
        plan = dbUser.premiumPlan;
      }
    }

    if (packageId) {
      const pkg = await this.packageRepo.findOne({
        where: { _id: packageId, planType: plan },
        withDeleted: true,
      });
      if (pkg) return pkg;
    }

    return null;
  }

  /**
   * Giới hạn số lượng tin HOT cùng lúc được phép (áp dụng cho HR)
   * - Admin: 999999
   * - HR Standard: 1
   * - HR Premium: Đọc trực tiếp từ premium_packages.hot_job_limit (ví dụ 3, 5, 10...)
   */
  async getUserHotJobLimit(user: User | IUser | any): Promise<number> {
    if (!user) return 1;
    if (user.role === Role.ADMIN) return 999999;
    if (!this.isHrPremium(user)) return 1;

    const pkg = await this.getUserPackage(user);
    if (pkg && typeof pkg.hotJobLimit === 'number' && pkg.hotJobLimit >= 0) {
      return pkg.hotJobLimit;
    }

    return 5;
  }

  /**
   * Giới hạn số lượt tìm kiếm / mở khóa CV ứng viên hàng ngày (áp dụng cho HR)
   * - Admin: 999999
   * - HR Standard: 5
   * - HR Premium: Đọc trực tiếp từ premium_packages.candidate_search_limit (ví dụ 50, 100, 999999...)
   */
  async getUserCandidateSearchLimit(user: User | IUser | any): Promise<number> {
    if (!user) return 5;
    if (user.role === Role.ADMIN) return 999999;
    if (!this.isHrPremium(user)) return 5;

    const pkg = await this.getUserPackage(user);
    if (
      pkg &&
      typeof pkg.candidateSearchLimit === 'number' &&
      pkg.candidateSearchLimit >= 0
    ) {
      return pkg.candidateSearchLimit;
    }

    return 50;
  }

  /**
   * Lấy giới hạn số lượng tin tuyển dụng đang hoạt động tối đa
   * - HR Standard (Free): 6 tin đang hoạt động cùng lúc (còn hạn, chưa bị xóa)
   * - HR Premium / Admin: Không giới hạn (999999)
   */
  getUserMaxActiveJobs(user: User | IUser | any): number {
    if (!user) return 6;
    if (user.role === Role.ADMIN || this.isHrPremium(user)) {
      return 999999;
    }
    return 6;
  }

  getUserMaxDailyJobs(user: User | IUser | any): number {
    return this.getUserMaxActiveJobs(user);
  }

  /**
   * Giới hạn số lượng Online CV tối đa của ứng viên
   * - Admin / Candidate Premium: 9999 (không giới hạn)
   * - Đã xác thực (Verified): 6
   * - Thường (Free): 3
   */
  getUserMaxCvLimit(user: User | IUser | any): number {
    if (!user) return 3;
    if (user.role === Role.ADMIN || this.isCandidatePremium(user)) {
      return 9999;
    }
    if (user.isVerified) {
      return 6;
    }
    return 3;
  }

  /**
   * Giới hạn số lượt xem số lượng người ứng tuyển công việc hàng tuần cho ứng viên
   * - Admin / Mọi gói Candidate Premium: 999999 (không giới hạn)
   * - Free: 0
   */
  async getUserCandidateWeeklyApplicantLimit(
    user: User | IUser | any,
  ): Promise<number> {
    if (!user) return 0;
    if (user.role === Role.ADMIN || this.isCandidatePremium(user)) {
      return 999999;
    }
    return 0;
  }

  /**
   * Lấy chi tiết toàn bộ quyền lợi (entitlements) động từ database cho tài khoản
   */
  async getUserEntitlements(userIdOrUser: string | User | IUser | any) {
    let user: User | null = null;
    if (typeof userIdOrUser === 'string') {
      user = await this.userRepo.findOne({
        where: { _id: userIdOrUser, isDeleted: false },
      });
    } else if (userIdOrUser?._id) {
      user = await this.userRepo.findOne({
        where: { _id: userIdOrUser._id, isDeleted: false },
      });
    }

    if (user && user.role === Role.HR) {
      user = await this.resolveEffectiveHrUser(user);
    }

    const isPremium = this.isUserPremium(user);
    const isHr = this.isHrPremium(user);
    const isCandidate = this.isCandidatePremium(user);
    const pkg = await this.getUserPackage(user);

    const hotJobLimit = await this.getUserHotJobLimit(user);
    const candidateSearchLimit = await this.getUserCandidateSearchLimit(user);
    const maxActiveJobs = this.getUserMaxActiveJobs(user);
    const maxCvLimit = this.getUserMaxCvLimit(user);

    return {
      userId: user?._id,
      email: user?.email,
      role: user?.role,
      isPremium,
      premiumPlan: user?.premiumPlan || PremiumPlan.FREE,
      premiumExpiresAt: user?.premiumExpiresAt || null,
      package: pkg
        ? {
            id: pkg._id,
            code: pkg.code,
            name: pkg.name,
            billingCycle: pkg.billingCycle,
            features: pkg.features,
            hotJobLimit: pkg.hotJobLimit,
            candidateSearchLimit: pkg.candidateSearchLimit,
            chatbotDailyLimit: pkg.chatbotDailyLimit,
          }
        : null,
      limits: {
        canViewAiRanking: user?.role === Role.HR || user?.role === Role.ADMIN,
        canExportAiScores: user?.role === Role.HR || user?.role === Role.ADMIN,
        canUseAdvancedCandidateSearch:
          (user?.role === Role.HR || user?.role === Role.ADMIN) && isHr,
        canUseAutomaticCandidateMatching:
          (user?.role === Role.HR || user?.role === Role.ADMIN) && isHr,
        canViewCandidateAiAnalysis:
          (user?.role === Role.HR || user?.role === Role.ADMIN) && isHr,
        hotJobLimit,
        candidateSearchLimit,
        maxActiveJobs,
        maxCvLimit,
        canUsePremiumTemplates: isCandidate || user?.role === Role.ADMIN,
        boostCooldownMs: isCandidate
          ? 24 * 60 * 60 * 1000
          : 30 * 24 * 60 * 60 * 1000,
        canViewApplicantCount: isCandidate || user?.role === Role.ADMIN,
        weeklyApplicantCountLimit:
          await this.getUserCandidateWeeklyApplicantLimit(user),
      },
    };
  }

  /**
   * Gia hạn gói hiện tại hoặc chuyển sang gói được chỉ định.
   */
  async upgradePremiumPlan(
    userId: string,
    plan: string,
    durationDays: number,
    packageId?: string,
  ): Promise<any> {
    const user = await this.userRepo.findOne({ where: { _id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!Number.isInteger(durationDays) || durationDays < 1)
      throw new BadRequestException('Invalid subscription duration');
    const resolvedId = packageId || user.premiumPackageId;
    if (!resolvedId)
      throw new BadRequestException(
        'Explicit subscription package is required',
      );
    const pkg = await this.packageRepo.findOne({
      where: {
        _id: resolvedId,
        planType: plan as PremiumPlan,
        ...(packageId ? { isActive: true, isDeleted: false } : {}),
      },
      withDeleted: !packageId,
    });
    if (
      !pkg ||
      pkg.planType === PremiumPlan.FREE ||
      (user.role === Role.HR && pkg.planType !== PremiumPlan.HR_PREMIUM) ||
      (user.role === Role.USER &&
        pkg.planType !== PremiumPlan.CANDIDATE_PREMIUM)
    ) {
      throw new BadRequestException('Invalid subscription package association');
    }
    const now = new Date();
    const existingCompany =
      user.company?._id &&
      plan === PremiumPlan.HR_PREMIUM &&
      this.companyRepo &&
      typeof this.companyRepo.findOne === 'function'
        ? await this.companyRepo.findOne({ where: { _id: user.company._id } })
        : null;

    let baseExpiry =
      user.premiumExpiresAt && new Date(user.premiumExpiresAt) > now
        ? new Date(user.premiumExpiresAt)
        : now;
    if (
      existingCompany?.isPremium &&
      existingCompany.premiumExpiresAt &&
      new Date(existingCompany.premiumExpiresAt) > baseExpiry
    ) {
      baseExpiry = new Date(existingCompany.premiumExpiresAt);
    }

    const newExpiry = new Date(
      baseExpiry.getTime() + durationDays * 24 * 60 * 60 * 1000,
    );

    user.isPremium = true;
    user.premiumPlan = plan as any;
    user.premiumExpiresAt = newExpiry;

    user.premiumPackageId = pkg._id;

    const savedUser = await this.userRepo.save(user);

    if (user.company?._id && plan === PremiumPlan.HR_PREMIUM) {
      await this.companyRepo.update(user.company._id, {
        isPremium: true,
        premiumExpiresAt: newExpiry,
      });
      await this.syncAllCompanyHrsPremium(
        user.company._id,
        newExpiry,
        pkg._id,
      );
    }

    const { password, refreshToken, ...rest } = savedUser;
    return rest;
  }

  /**
   * Đẩy Top hồ sơ ứng viên (Profile Boosting)
   * - Candidate Premium: 1 lần / ngày (cooldown 24h, boost 24h)
   * - Đã Xác Thực (Non-Premium): 1 lần / tháng (cooldown 30 ngày, boost 24h)
   * - Thường (chưa xác thực): Bị chặn
   */
  async boostProfile(userId: string) {
    const user = await this.userRepo.findOne({ where: { _id: userId } });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    if (user.role !== Role.USER) {
      throw new BadRequestException(
        'Tính năng Đẩy Top chỉ dành cho tài khoản Ứng viên (Candidate)',
      );
    }

    const isPremium = this.isCandidatePremium(user);
    const isVerified = user.isVerified || false;

    if (!isPremium && !isVerified) {
      throw new ForbiddenException(
        'Tính năng Đẩy Top hồ sơ yêu cầu tài khoản Đã Xác Thực (1 lần/tháng) hoặc Candidate Premium (1 lần/ngày). Vui lòng xác thực email hoặc nâng cấp gói Premium.',
      );
    }

    const now = Date.now();
    const cooldownMs = isPremium
      ? 24 * 60 * 60 * 1000 // 24 hours for Premium
      : 30 * 24 * 60 * 60 * 1000; // 30 days (1 month) for Non-Premium / Verified

    const boostDurationMs = isPremium
      ? 24 * 60 * 60 * 1000 // 24 hours boost for Premium
      : 24 * 60 * 60 * 1000; // 24 hours boost for Non-Premium / Verified

    if (user.lastBoostedAt) {
      const elapsedMs = now - new Date(user.lastBoostedAt).getTime();
      if (elapsedMs < cooldownMs) {
        const remainingSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000);
        const days = Math.floor(remainingSeconds / 86400);
        const hours = Math.floor((remainingSeconds % 86400) / 3600);
        const minutes = Math.floor((remainingSeconds % 3600) / 60);

        let remainingText = '';
        if (days > 0) remainingText += `${days} ngày `;
        if (hours > 0) remainingText += `${hours} giờ `;
        remainingText += `${minutes} phút`;

        throw new BadRequestException(
          `Bạn đang trong thời gian hồi chiêu lượt đẩy top. Vui lòng thử lại sau ${remainingText.trim()}.`,
        );
      }
    }

    const boostExpiresAt = new Date(now + boostDurationMs);
    user.lastBoostedAt = new Date(now);
    user.boostExpiresAt = boostExpiresAt;

    await this.userRepo.save(user);

    return {
      message:
        '🚀 Đẩy top hồ sơ thành công! Hồ sơ của bạn đã được đưa lên vị trí ưu tiên hàng đầu trong tìm kiếm CV của Nhà Tuyển Dụng.',
      lastBoostedAt: user.lastBoostedAt,
      boostExpiresAt: user.boostExpiresAt,
      isBoosted: true,
    };
  }

  /**
   * Lấy trạng thái Đẩy Top hồ sơ hiện tại của ứng viên
   */
  async getBoostStatus(userId: string) {
    const user = await this.userRepo.findOne({ where: { _id: userId } });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    const isPremium = this.isCandidatePremium(user);
    const isVerified = user.isVerified || false;

    const tier = isPremium ? 'PREMIUM' : isVerified ? 'VERIFIED' : 'FREE';
    const boostLimitText = isPremium
      ? '1 lần / ngày (Ưu tiên Top 1 - 24 giờ)'
      : isVerified
      ? '1 lần / tháng (Hiệu lực 24 giờ)'
      : 'Không khả dụng (Cần xác thực email hoặc mua gói Premium)';

    const now = Date.now();
    const isBoosted = Boolean(
      user.boostExpiresAt && new Date(user.boostExpiresAt).getTime() > now,
    );

    let canBoost = false;
    let remainingCooldownSeconds = 0;
    let remainingCooldownText = '';

    if (isPremium || isVerified) {
      const cooldownMs = isPremium
        ? 24 * 60 * 60 * 1000
        : 30 * 24 * 60 * 60 * 1000;

      if (!user.lastBoostedAt) {
        canBoost = true;
      } else {
        const elapsedMs = now - new Date(user.lastBoostedAt).getTime();
        if (elapsedMs >= cooldownMs) {
          canBoost = true;
        } else {
          remainingCooldownSeconds = Math.ceil((cooldownMs - elapsedMs) / 1000);
          const days = Math.floor(remainingCooldownSeconds / 86400);
          const hours = Math.floor((remainingCooldownSeconds % 86400) / 3600);
          const minutes = Math.floor((remainingCooldownSeconds % 3600) / 60);

          if (days > 0) remainingCooldownText += `${days} ngày `;
          if (hours > 0) remainingCooldownText += `${hours} giờ `;
          remainingCooldownText += `${minutes} phút`;
          remainingCooldownText = remainingCooldownText.trim();
        }
      }
    }

    return {
      tier,
      isVerified,
      isPremium,
      isBoosted,
      canBoost,
      lastBoostedAt: user.lastBoostedAt || null,
      boostExpiresAt: user.boostExpiresAt || null,
      remainingCooldownSeconds,
      remainingCooldownText,
      boostLimitText,
    };
  }

  /**
   * Lấy cài đặt hiển thị và tìm kiếm việc của ứng viên
   */
  async getCandidateSettings(userId: string) {
    const user = await this.userRepo.findOne({ where: { _id: userId } });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    return {
      isJobSeeking: user.isJobSeeking ?? true,
      isJobRecommendation: user.isJobRecommendation ?? true,
      allowRecruiterSearch: user.allowRecruiterSearch ?? true,
    };
  }

  /**
   * Cập nhật cài đặt hiển thị và tìm kiếm việc của ứng viên
   */
  async updateCandidateSettings(
    userId: string,
    settings: {
      isJobSeeking?: boolean;
      isJobRecommendation?: boolean;
      allowRecruiterSearch?: boolean;
    },
  ) {
    const user = await this.userRepo.findOne({ where: { _id: userId } });
    if (!user) {
      throw new NotFoundException('Không tìm thấy người dùng');
    }

    if (settings.isJobSeeking !== undefined) {
      user.isJobSeeking = settings.isJobSeeking;
    }
    if (settings.isJobRecommendation !== undefined) {
      user.isJobRecommendation = settings.isJobRecommendation;
    }
    if (settings.allowRecruiterSearch !== undefined) {
      user.allowRecruiterSearch = settings.allowRecruiterSearch;
    }

    await this.userRepo.save(user);

    return {
      message: 'Cập nhật cài đặt tìm việc thành công',
      settings: {
        isJobSeeking: user.isJobSeeking,
        isJobRecommendation: user.isJobRecommendation,
        allowRecruiterSearch: user.allowRecruiterSearch,
      },
    };
  }
}
