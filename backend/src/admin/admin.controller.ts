import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';
import { Roles, Role, ResponseMessage, User } from '../decorator/customize';
import { IUser } from '../users/users.interface';
import { AdminService } from './admin.service';
import { ModerationService } from '../moderation/moderation.service';
import {
  AdminToggleReasonDto,
  ResolveModerationAlertDto,
} from '../moderation/dto/moderation.dto';

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    private readonly moderationService: ModerationService,
  ) {}

  @Get('dashboard/stats')
  @ResponseMessage('Lấy thông tin thống kê Dashboard Admin thành công')
  getDashboardStats() {
    return this.adminService.getDashboardStats();
  }

  @Get('users/:id/detail')
  @ResponseMessage('Lấy thông tin chi tiết người dùng thành công')
  getUserDetail(@Param('id') id: string) {
    return this.adminService.getUserDetail(id);
  }

  @Get('jobs')
  @ResponseMessage('Lấy danh sách tin tuyển dụng cho Admin thành công')
  getJobs(@Query() qs: any) {
    return this.adminService.getJobs(qs);
  }

  @Patch('jobs/:id/toggle-active')
  @ResponseMessage('Thay đổi trạng thái hiển thị tin tuyển dụng thành công')
  toggleJobActive(
    @Param('id') id: string,
    @Body() dto?: AdminToggleReasonDto,
    @User() admin?: IUser,
  ) {
    return this.adminService.toggleJobActive(id, dto?.reason, admin);
  }

  @Patch('companies/:id/toggle-active')
  @ResponseMessage('Thay đổi trạng thái doanh nghiệp thành công')
  toggleCompanyActive(
    @Param('id') id: string,
    @Body() dto?: AdminToggleReasonDto,
    @User() admin?: IUser,
  ) {
    return this.adminService.toggleCompanyActive(id, dto?.reason, admin);
  }

  @Get('moderation/summary')
  @ResponseMessage('Lấy tổng hợp cảnh báo kiểm duyệt thành công')
  getModerationSummary() {
    return this.moderationService.getModerationSummary();
  }

  @Get('moderation/alerts')
  @ResponseMessage('Lấy danh sách cảnh báo kiểm duyệt thành công')
  getModerationAlerts(@Query() qs: any) {
    return this.moderationService.getModerationAlerts(qs);
  }

  @Post('moderation/alerts/:alertId/resolve')
  @ResponseMessage('Xử lý cảnh báo kiểm duyệt thành công')
  resolveModerationAlert(
    @Param('alertId') alertId: string,
    @Body() dto: ResolveModerationAlertDto,
    @User() admin: IUser,
  ) {
    return this.moderationService.resolveAlert(alertId, dto, admin);
  }

  @Get('companies/:id/feedbacks')
  @ResponseMessage('Lấy chi tiết đánh giá doanh nghiệp thành công')
  getCompanyFeedbacks(@Param('id') id: string) {
    return this.moderationService.getCompanyFeedbacksForAdmin(id);
  }

  @Patch('companies/:id/feedbacks/:userId/toggle-hide')
  @ResponseMessage('Cập nhật trạng thái hiển thị đánh giá thành công')
  toggleHideCompanyFeedback(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @User() admin: IUser,
  ) {
    return this.moderationService.toggleHideCompanyFeedback(id, userId, admin);
  }

  @Get('audit-logs')
  @ResponseMessage('Lấy nhật ký thao tác Admin thành công')
  getAuditLogs(@Query() qs: any) {
    return this.moderationService.getAuditLogs(qs);
  }
}
