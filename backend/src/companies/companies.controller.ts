import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Query,
  CacheTTL,
  Optional,
  Req,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { CompaniesService } from './companies.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import { IUser } from 'src/users/users.interface';
import { User, Roles, Role, ResponseMessage } from 'src/decorator/customize';
import { FollowCompanyDto } from './dto/follow-company.dto';
import { RequestJoinCompanyDto } from './dto/request-join-company.dto';
import { ApiTags } from '@nestjs/swagger';
import { RolesGuard } from 'src/guards/roles.guard';
import { ModerationService } from 'src/moderation/moderation.service';
import { SubmitCompanyRatingDto } from 'src/moderation/dto/moderation.dto';
import { requiredSecret } from 'src/auth/required-secret';

@Controller('companies')
@ApiTags('Companies Controller')
export class CompaniesController {
  constructor(
    private readonly companiesService: CompaniesService,
    @Optional() private readonly moderationService?: ModerationService,
    @Optional() private readonly jwtService?: JwtService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private extractOptionalUser(req: any): IUser | undefined {
    if (req?.user) return req.user;
    const authHeader = req?.headers?.authorization;
    if (typeof authHeader !== 'string' || !this.jwtService || !this.configService) {
      return undefined;
    }
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match) return undefined;
    try {
      return this.jwtService.verify<IUser>(match[1], {
        secret: requiredSecret(this.configService, 'JWT_SECRET'),
      });
    } catch {
      return undefined;
    }
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  @Post()
  create(@Body() createCompanyDto: CreateCompanyDto, @User() user: IUser) {
    return this.companiesService.createCompanyByHr(createCompanyDto, user);
  }

  @CacheTTL(60)
  @Get()
  findAll(@Query() query: string) {
    return this.companiesService.findAll(query);
  }

  @Get('hr/dashboard-stats')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.ADMIN)
  getHrDashboardStats(@User() user: IUser) {
    return this.companiesService.getHrDashboardStats(user);
  }

  @Get('hr/join-directory')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  getJoinDirectory(@Query() query: Record<string, any>, @User() user: IUser) {
    return this.companiesService.getJoinDirectory(query, user);
  }

  @Get('hr/my-join-requests')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  getMyJoinRequests(@User() user: IUser) {
    return this.companiesService.getMyJoinRequests(user);
  }

  @Get('top-hiring')
  getTopHiringCompanies(@Query('limit') limit?: string) {
    return this.companiesService.getTopHiringCompanies(
      limit ? parseInt(limit, 10) : 10,
    );
  }

  @Get(':id/trust-rating')
  @ResponseMessage('Lấy đánh giá độ tin cậy doanh nghiệp thành công')
  getTrustRating(@Param('id') id: string, @Req() req: any) {
    const user = this.extractOptionalUser(req);
    return this.moderationService?.getCompanyTrustRating(id, user?._id);
  }

  @UseGuards(JwtAuthGuard)
  @Post(':id/trust-rating')
  @ResponseMessage('Đã ghi nhận đánh giá độ tin cậy doanh nghiệp')
  submitTrustRating(
    @Param('id') id: string,
    @Body() dto: SubmitCompanyRatingDto,
    @User() user: IUser,
  ) {
    return this.moderationService?.submitCompanyTrustRating(id, dto, user);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.companiesService.findOne(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.HR)
  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateCompanyDto: UpdateCompanyDto,
    @User() user: IUser,
  ) {
    return this.companiesService.update(id, updateCompanyDto, user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Delete(':id')
  remove(@Param('id') id: string, @User() user: IUser) {
    return this.companiesService.remove(id, user);
  }

  // Follow a company + send notification to all HRs
  @UseGuards(JwtAuthGuard)
  @Post('/follow')
  followCompany(@Body() body: FollowCompanyDto, @User() user: IUser) {
    return this.companiesService.followCompany(body, user);
  }

  // Unfollow a company
  @UseGuards(JwtAuthGuard)
  @Post('/unfollow')
  unfollowCompany(@Body() body: FollowCompanyDto, @User() user: IUser) {
    return this.companiesService.unfollowCompany(body, user);
  }

  @Get('/record/count')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  countCompanies() {
    return this.companiesService.countCompanies();
  }

  @Post('/verify/:companyId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  verifyCompany(@Param('companyId') companyId: string) {
    return this.companiesService.verifyCompany(companyId);
  }

  @Get('/by-admin/all')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.HR)
  getAllByAdmin(@Query() qs: any) {
    return this.companiesService.getAllByAdmin(qs);
  }

  @Get(':id/hrs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.HR)
  getCompanyHrs(@Param('id') id: string, @User() user: IUser) {
    return this.companiesService.getCompanyHrs(id, user);
  }

  @Post('hr/create')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  createCompanyByHr(
    @Body() createCompanyDto: CreateCompanyDto,
    @User() user: IUser,
  ) {
    return this.companiesService.createCompanyByHr(createCompanyDto, user);
  }

  @Post(':id/request-join')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  requestJoinCompany(
    @Param('id') id: string,
    @Body() dto: RequestJoinCompanyDto,
    @User() user: IUser,
  ) {
    return this.companiesService.requestJoinCompany(id, user, dto);
  }

  @Delete(':id/request-join')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  cancelJoinRequest(@Param('id') id: string, @User() user: IUser) {
    return this.companiesService.cancelJoinRequest(id, user);
  }

  @Post(':id/approve-hr/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  approveHrRequest(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @User() user: IUser,
  ) {
    return this.companiesService.approveHrRequest(id, userId, user);
  }

  @Post(':id/reject-hr/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  rejectHrRequest(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @User() user: IUser,
  ) {
    return this.companiesService.rejectHrRequest(id, userId, user);
  }

  @Post(':id/transfer-lead/:targetHrId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR)
  transferLead(
    @Param('id') id: string,
    @Param('targetHrId') targetHrId: string,
    @User() user: IUser,
  ) {
    return this.companiesService.transferLead(id, targetHrId, user);
  }

  @Get(':id/pending-hrs')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.ADMIN)
  getPendingHrs(@Param('id') id: string, @User() user: IUser) {
    return this.companiesService.getPendingHrs(id, user);
  }

  @Get(':id/is-creator')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.HR, Role.ADMIN)
  isCompanyCreator(@Param('id') id: string, @User() user: IUser) {
    return this.companiesService.isCompanyCreator(id, user._id.toString());
  }
}
