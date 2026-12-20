import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, LessThan, MoreThan, Not, Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import {
  InterviewRound,
  InterviewRoundStatus,
  InterviewRoundType,
  InterviewResult,
} from './entities/interview-round.entity';
import {
  InterviewParticipant,
  ParticipantRole,
} from './entities/interview-participant.entity';
import { CreateInterviewRoundDto } from './dto/create-interview-round.dto';
import { UpdateInterviewRoundDto } from './dto/update-interview-round.dto';
import {
  ConfirmInterviewDto,
  InterviewFilterDto,
  SendInterviewInviteDto,
} from './dto/confirm-interview.dto';
import { IUser } from 'src/users/users.interface';
import { Role } from 'src/decorator/customize';
import {
  Application,
  ApplicationStatus,
} from 'src/applications/entities/application.entity';
import { ApplicationsService } from 'src/applications/applications.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import { NotificationsGateway } from 'src/notifications/notifications.gateway';
import {
  DEFAULT_EXTERNAL_ONLINE_LOCATION,
  DEFAULT_INTERNAL_ONLINE_LOCATION,
  evaluateInterviewRoomAccess,
  evaluatePrematureProgressMutation,
  formatVietnamWindowLabel,
  isDefaultOnlineLocationLabel,
  isExternalMeetingLink,
} from './interview-schedule.utils';
import {
  NotificationTargetType,
  NotificationType,
} from 'src/notifications/entities/notification.entity';
import { UsersService } from 'src/users/users.service';
import { InterviewRoomGateway } from './interview-room.gateway';
import {
  DEFAULT_STUN_ICE_SERVERS,
  WebRtcIceService,
} from './webrtc-ice.service';

@Injectable()
export class InterviewsService {
  private readonly logger = new Logger(InterviewsService.name);

  constructor(
    @InjectRepository(InterviewRound)
    private readonly roundRepo: Repository<InterviewRound>,

    @InjectRepository(InterviewParticipant)
    private readonly participantRepo: Repository<InterviewParticipant>,

    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,

    @Inject(forwardRef(() => ApplicationsService))
    private readonly applicationsService: ApplicationsService,

    private readonly notificationsService: NotificationsService,
    private readonly usersService: UsersService,

    @InjectQueue('mail-queue')
    private readonly mailQueue: Queue,

    @Optional()
    private readonly notificationsGateway?: NotificationsGateway,

    @Optional()
    @Inject(forwardRef(() => InterviewRoomGateway))
    private readonly roomGateway?: InterviewRoomGateway,

    @Optional()
    private readonly webrtcIceService?: WebRtcIceService,
  ) {}

  // 1. Create a new interview round
  async create(createDto: CreateInterviewRoundDto, user: IUser) {
    const application = await this.applicationRepo.findOne({
      where: { _id: createDto.applicationId, isDeleted: false },
      relations: ['job', 'company', 'user'],
    });

    if (!application) {
      throw new NotFoundException('Đơn ứng tuyển không tồn tại');
    }

    // Company boundary check for HR
    if (user.role === Role.HR) {
      const userCompanyId = user.company?._id;
      if (!userCompanyId || application.companyId !== userCompanyId) {
        throw new ForbiddenException(
          'Bạn không có quyền lên lịch phỏng vấn cho ứng viên của công ty khác.',
        );
      }
    }

    const effectiveInterviewerIds =
      createDto.interviewerIds && createDto.interviewerIds.length > 0
        ? Array.from(new Set(createDto.interviewerIds.filter(Boolean)))
        : [user._id];

    // Validate times & candidate/interviewer overlap via shared helper
    const start = new Date(createDto.scheduledAt);
    const end = new Date(createDto.scheduledEndAt);
    const durationMinutes = await this.validateTimeSlotAndOverlap(
      application.companyId,
      start,
      end,
      {
        applicationId: application._id,
        interviewerIds: effectiveInterviewerIds,
      },
    );

    // Generate unique roomId (required NOT NULL unique column) and resolve online/offline links
    const roomId = `room-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const isOnline =
      createDto.isOnline !== undefined ? createDto.isOnline : true;
    const modeFields = this.resolveRoundModeFields({
      isOnline,
      roomId,
      locationInput: createDto.location,
      meetingLinkInput: createDto.meetingLink,
    });

    // Create Round record
    const round = this.roundRepo.create({
      applicationId: application._id,
      companyId: application.companyId,
      title: createDto.title,
      roundNumber: createDto.roundNumber || 1,
      roundType: createDto.roundType || InterviewRoundType.TECHNICAL,
      status: InterviewRoundStatus.PENDING_CONFIRMATION,
      scheduledAt: start,
      scheduledEndAt: end,
      durationMinutes,
      roomId,
      meetingLink: modeFields.meetingLink as any,
      location: modeFields.location,
      isOnline: modeFields.isOnline,
      notes: createDto.notes,
      result: InterviewResult.PENDING,
      createdBy: {
        _id: user._id,
        email: user.email,
      },
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const savedRound = await this.roundRepo.save(round);

    // Add Candidate Participant
    const candidateParticipant = this.participantRepo.create({
      roundId: savedRound._id,
      userId: application.userId,
      role: ParticipantRole.CANDIDATE,
    });
    await this.participantRepo.save(candidateParticipant);

    // Add Assigned Interviewers
    for (const interviewerId of effectiveInterviewerIds) {
      const participant = this.participantRepo.create({
        roundId: savedRound._id,
        userId: interviewerId,
        role: ParticipantRole.INTERVIEWER,
      });
      await this.participantRepo.save(participant);
    }

    // Move application through REVIEWING -> INTERVIEWING cleanly per state machine
    if (application.status === ApplicationStatus.PENDING) {
      try {
        if (typeof this.applicationsService.markAsViewed === 'function') {
          await this.applicationsService.markAsViewed(application._id, user);
        } else {
          await this.applicationsService.updateStatus(
            application._id,
            {
              status: ApplicationStatus.REVIEWING,
              note: 'Đã tiếp nhận hồ sơ để lên lịch phỏng vấn',
              sendEmail: false,
            },
            user,
          );
        }
      } catch (err) {
        this.logger.warn(
          `Auto-marking PENDING application as REVIEWING bypassed: ${err.message}`,
        );
      }
    }

    if (
      application.status === ApplicationStatus.PENDING ||
      application.status === ApplicationStatus.REVIEWING ||
      application.status === ApplicationStatus.CONSIDERING
    ) {
      try {
        await this.applicationsService.updateStatus(
          application._id,
          {
            status: ApplicationStatus.INTERVIEWING,
            note: `Đã lên lịch phỏng vấn: ${savedRound.title}`,
            sendEmail: false,
          },
          user,
        );
      } catch (err) {
        this.logger.warn(
          `Auto-updating application to INTERVIEWING bypassed: ${err.message}`,
        );
      }
    }

    // Format scheduled window consistently in Asia/Ho_Chi_Minh timezone
    const formattedTime = formatVietnamWindowLabel(start, end);

    // Dispatch In-App Notification to candidate
    try {
      const modeDetail = savedRound.isOnline
        ? isExternalMeetingLink(savedRound.meetingLink)
          ? ' (Trực tuyến qua liên kết họp ngoài)'
          : ' (Trực tuyến qua TalentPulse Meeting)'
        : savedRound.location
          ? ` tại ${savedRound.location}`
          : ' (Phỏng vấn trực tiếp)';

      await this.notificationsService.create({
        userId: application.userId,
        title: 'Lời mời xác nhận lịch phỏng vấn',
        content: `Nhà tuyển dụng từ công ty ${
          application.company?.name || ''
        } đã gửi lịch phỏng vấn "${
          savedRound.title
        }" vào lúc ${formattedTime}${modeDetail}. Vui lòng xác nhận tham gia.`,
        type: NotificationType.INTERVIEW,
        targetType: NotificationTargetType.INTERVIEW,
        targetId: savedRound._id,
        data: {
          roundId: savedRound._id,
          applicationId: application._id,
          jobId: application.jobId,
          scheduledAt: savedRound.scheduledAt,
          durationMinutes: savedRound.durationMinutes,
          isOnline: savedRound.isOnline,
          location: savedRound.location,
          meetingLink: savedRound.meetingLink,
        },
      });
    } catch (err) {
      this.logger.error(
        `Failed to send interview notification: ${err.message}`,
      );
    }

    // Optional email invitation to candidate
    if (createDto.sendEmailInvite !== false) {
      try {
        const candidateUser =
          application.user ||
          (await this.usersService.findOne(application.userId));
        if (candidateUser?.email) {
          const emailSubject = `[TalentPulse] Lời mời phỏng vấn vị trí ${
            application.job?.name || ''
          } - ${application.company?.name || ''}`;
          const emailBody = `Thông tin chi tiết buổi phỏng vấn:<br/>
• <strong>Vòng phỏng vấn:</strong> ${this.escapeHtml(savedRound.title)}<br/>
• <strong>Thời gian:</strong> ${formattedTime} (Dự kiến ${durationMinutes} phút)<br/>
• <strong>Hình thức:</strong> ${this.formatEmailModeSummary(savedRound)}${
            savedRound.notes
              ? `<br/>• <strong>Ghi chú:</strong> ${this.escapeHtml(savedRound.notes)}`
              : ''
          }`;

          await this.mailQueue.add(
            'send-application-status-email',
            {
              candidateEmail: candidateUser.email,
              candidateName: candidateUser.name || 'Ứng viên',
              jobTitle: application.job?.name || 'Vị trí tuyển dụng',
              companyName: application.company?.name || 'Doanh nghiệp',
              status: ApplicationStatus.INTERVIEWING,
              customSubject: emailSubject,
              customContent: emailBody,
            },
            {
              attempts: 3,
              backoff: { type: 'exponential', delay: 2000 },
              removeOnComplete: true,
            },
          );
        }
      } catch (err) {
        this.logger.error(
          `Failed to enqueue interview email invite: ${err.message}`,
        );
      }
    }

    const createdRound = await this.findOne(savedRound._id, user);
    await this.emitInterviewRealtimeEvent(
      application.companyId,
      application.userId,
      'CREATED',
      createdRound,
    );
    return createdRound;
  }

  // 2. Candidate confirms or declines interview invitation
  async confirm(id: string, confirmDto: ConfirmInterviewDto, user: IUser) {
    const round = await this.roundRepo.findOne({
      where: { _id: id, isDeleted: false },
      relations: ['application', 'company', 'participants'],
    });

    if (!round) {
      throw new NotFoundException('Lịch phỏng vấn không tồn tại');
    }

    // Verify ownership: user must be the candidate of the application
    if (round.application?.userId !== user._id && user.role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Bạn không có quyền xác nhận lịch phỏng vấn này.',
      );
    }

    if (
      round.status !== InterviewRoundStatus.PENDING_CONFIRMATION &&
      round.status !== InterviewRoundStatus.RESCHEDULED
    ) {
      throw new BadRequestException(
        `Lịch phỏng vấn này hiện ở trạng thái ${round.status}, không thể thay đổi xác nhận.`,
      );
    }

    const isConfirm = confirmDto.action === 'CONFIRM';
    round.status = isConfirm
      ? InterviewRoundStatus.CONFIRMED
      : InterviewRoundStatus.DECLINED;

    if (isConfirm) {
      round.confirmedAt = new Date();
    } else {
      round.declinedAt = new Date();
    }

    if (confirmDto.feedback) {
      round.candidateFeedback = confirmDto.feedback;
    }

    round.updatedBy = {
      _id: user._id,
      email: user.email,
    };

    await this.roundRepo.save(round);

    // Notify HR of candidate confirmation or decline
    const updatedRound = await this.findOne(id, user);
    try {
      const hrUsers = await this.usersService.findAllByCompanyId(
        round.companyId,
      );
      const formattedWindow = formatVietnamWindowLabel(
        round.scheduledAt,
        round.scheduledEndAt,
      );
      const title = isConfirm
        ? 'Ứng viên đã xác nhận tham gia phỏng vấn'
        : 'Ứng viên từ chối lịch phỏng vấn';
      const confirmDetail = !round.isOnline
        ? `tại ${round.location || 'văn phòng công ty'}.`
        : isExternalMeetingLink(round.meetingLink)
          ? 'Vui lòng mở liên kết họp ngoài đúng giờ đã hẹn.'
          : 'Phòng phỏng vấn sẽ mở đúng khung giờ đã hẹn.';
      const content = isConfirm
        ? `Ứng viên ${user.name} đã đồng ý tham gia buổi phỏng vấn "${round.title}" vào lúc ${formattedWindow}. ${confirmDetail}`
        : `Ứng viên ${user.name} đã từ chối lịch phỏng vấn "${
            round.title
          }" (${formattedWindow}). Lý do: ${
            confirmDto.feedback || 'Không nêu lý do'
          }.`;

      for (const hr of hrUsers) {
        await this.notificationsService.create({
          userId: hr._id,
          title,
          content,
          type: NotificationType.INTERVIEW,
          targetType: NotificationTargetType.INTERVIEW,
          targetId: round._id,
          data: {
            roundId: round._id,
            status: round.status,
            action: confirmDto.action,
          },
        });
        this.notificationsGateway?.sendToUser(hr._id, 'interview:updated', {
          action: isConfirm ? 'CONFIRMED' : 'DECLINED',
          roundId: round._id,
          round: updatedRound,
        });
      }
      if (round.application?.userId) {
        this.notificationsGateway?.sendToUser(
          round.application.userId,
          'interview:updated',
          {
            action: isConfirm ? 'CONFIRMED' : 'DECLINED',
            roundId: round._id,
            round: updatedRound,
          },
        );
      }
    } catch (err) {
      this.logger.error(
        `Failed to notify HR of interview action: ${err.message}`,
      );
    }

    return updatedRound;
  }

  // 3. HR manually sends online invite when interview time arrives
  async sendOnlineInvite(
    id: string,
    inviteDto: SendInterviewInviteDto,
    user: IUser,
  ) {
    const round = await this.roundRepo.findOne({
      where: { _id: id, isDeleted: false },
      relations: ['application', 'company', 'participants'],
    });

    if (!round) {
      throw new NotFoundException('Lịch phỏng vấn không tồn tại');
    }

    if (user.role === Role.HR) {
      const userCompanyId = user.company?._id;
      if (!userCompanyId || round.companyId !== userCompanyId) {
        throw new ForbiddenException(
          'Bạn không có quyền gửi lời mời phỏng vấn cho ứng viên của công ty khác.',
        );
      }
    }

    const now = new Date();
    const access = evaluateInterviewRoomAccess(round, now, {
      requireOnline: true,
    });

    if (!access.allowed) {
      if (
        access.code === 'INTERVIEW_ENDED' &&
        round.status !== InterviewRoundStatus.COMPLETED &&
        round.status !== InterviewRoundStatus.CANCELLED
      ) {
        round.status = InterviewRoundStatus.COMPLETED;
        if (!round.endedAt) round.endedAt = round.scheduledEndAt;
        await this.roundRepo.save(round);
      }
      throw new BadRequestException({
        message: access.message,
        code: access.code,
        canReschedule: access.canReschedule,
        scheduledAt: access.scheduledAt,
        scheduledEndAt: access.scheduledEndAt,
      });
    }

    round.inviteSentAt = now;
    round.status = InterviewRoundStatus.IN_PROGRESS;
    round.startedAt = round.startedAt || now;
    round.updatedBy = {
      _id: user._id,
      email: user.email,
    };

    await this.roundRepo.save(round);
    const updatedRound = await this.findOne(id, user);

    // Notify candidate with high-priority invite containing direct meeting link (allowed because window is live)
    try {
      const candidateId = round.application?.userId;
      const usesExternalLink = isExternalMeetingLink(round.meetingLink);
      if (candidateId) {
        await this.notificationsService.create({
          userId: candidateId,
          title: usesExternalLink
            ? 'Buổi phỏng vấn trực tuyến đã sẵn sàng'
            : 'Phòng phỏng vấn trực tuyến đã mở',
          content: usesExternalLink
            ? `Nhà tuyển dụng đã gửi lời mời bắt đầu buổi phỏng vấn "${
                round.title
              }". Vui lòng mở liên kết họp (${round.meetingLink}) ngay.${
                inviteDto?.customMessage
                  ? ` Lời nhắn: ${inviteDto.customMessage}`
                  : ''
              }`
            : `Nhà tuyển dụng đã mở phòng phỏng vấn cho buổi "${
                round.title
              }". Vui lòng nhấp vào đây để vào phòng ngay.${
                inviteDto?.customMessage
                  ? ` Lời nhắn: ${inviteDto.customMessage}`
                  : ''
              }`,
          type: NotificationType.INTERVIEW,
          targetType: NotificationTargetType.INTERVIEW,
          targetId: round._id,
          data: {
            roundId: round._id,
            roomId: round.roomId,
            meetingLink: round.meetingLink,
            isExternalMeetingLink: usesExternalLink,
            action: 'JOIN_ONLINE_INTERVIEW',
            allowDirectRoomJoin: true,
          },
        });
      }
      await this.emitInterviewRealtimeEvent(
        round.companyId,
        candidateId,
        'INVITED',
        updatedRound,
      );
    } catch (err) {
      this.logger.error(`Failed to send online room invite: ${err.message}`);
    }

    return updatedRound;
  }

  // 4. Update interview round details, result, or delegate reschedule
  async update(id: string, updateDto: UpdateInterviewRoundDto, user: IUser) {
    if (
      updateDto.scheduledAt !== undefined ||
      updateDto.scheduledEndAt !== undefined
    ) {
      return this.reschedule(id, updateDto, user);
    }

    const round = await this.roundRepo.findOne({
      where: { _id: id, isDeleted: false },
      relations: ['application', 'company', 'participants'],
    });

    if (!round) {
      throw new NotFoundException('Lịch phỏng vấn không tồn tại');
    }

    if (user.role === Role.HR) {
      const userCompanyId = user.company?._id;
      if (!userCompanyId || round.companyId !== userCompanyId) {
        throw new ForbiddenException(
          'Bạn không có quyền chỉnh sửa lịch phỏng vấn của công ty khác.',
        );
      }
    }

    if (
      updateDto.expectedVersion !== undefined &&
      round.version !== updateDto.expectedVersion
    ) {
      throw new ConflictException(
        `Lịch phỏng vấn đã bị thay đổi bởi phiên khác (phiên bản: ${round.version}). Vui lòng tải lại trang.`,
      );
    }

    const progressCheck = evaluatePrematureProgressMutation(
      round,
      { status: updateDto.status, result: updateDto.result },
      new Date(),
    );
    if (!progressCheck.allowed) {
      throw new BadRequestException({
        message: progressCheck.message,
        code: progressCheck.code,
        canReschedule: progressCheck.canReschedule,
        scheduledAt: progressCheck.scheduledAt,
      });
    }

    if (updateDto.title !== undefined) round.title = updateDto.title;
    if (updateDto.roundType !== undefined)
      round.roundType = updateDto.roundType;
    if (updateDto.status !== undefined) {
      round.status = updateDto.status;
      if (
        updateDto.status === InterviewRoundStatus.COMPLETED &&
        !round.endedAt
      ) {
        round.endedAt = new Date();
      }
    }
    if (updateDto.result !== undefined) round.result = updateDto.result;

    if (
      updateDto.isOnline !== undefined ||
      updateDto.location !== undefined ||
      updateDto.meetingLink !== undefined
    ) {
      const nextIsOnline =
        updateDto.isOnline !== undefined ? updateDto.isOnline : round.isOnline;
      if (!round.roomId) {
        round.roomId = `room-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      }
      const modeFields = this.resolveRoundModeFields({
        isOnline: nextIsOnline,
        roomId: round.roomId,
        locationInput: updateDto.location,
        meetingLinkInput: updateDto.meetingLink,
        previousIsOnline: round.isOnline,
        previousLocation: round.location,
        previousMeetingLink: round.meetingLink,
      });
      round.isOnline = modeFields.isOnline;
      round.location = modeFields.location;
      round.meetingLink = modeFields.meetingLink as any;
    }

    if (updateDto.notes !== undefined) round.notes = updateDto.notes;
    if (updateDto.interviewerFeedback !== undefined) {
      round.interviewerFeedback = updateDto.interviewerFeedback;
    }
    if (updateDto.score !== undefined) round.score = updateDto.score;

    round.updatedBy = {
      _id: user._id,
      email: user.email,
    };

    await this.roundRepo.save(round);
    if (
      Array.isArray(updateDto.interviewerIds) &&
      updateDto.interviewerIds.length > 0
    ) {
      await this.syncInterviewerParticipants(
        round._id,
        round.participants,
        updateDto.interviewerIds,
      );
    }
    const updatedRound = await this.findOne(id, user);
    await this.emitInterviewRealtimeEvent(
      round.companyId,
      round.application?.userId,
      'UPDATED',
      updatedRound,
    );
    return updatedRound;
  }

  // 4b. Reschedule interview round: validates slot/conflicts, resets confirmation & notifies candidate in realtime
  async reschedule(
    id: string,
    updateDto: UpdateInterviewRoundDto,
    user: IUser,
  ) {
    const round = await this.roundRepo.findOne({
      where: { _id: id, isDeleted: false },
      relations: [
        'application',
        'application.job',
        'application.user',
        'company',
        'participants',
      ],
    });

    if (!round) {
      throw new NotFoundException('Lịch phỏng vấn không tồn tại');
    }

    if (user.role === Role.HR) {
      const userCompanyId = user.company?._id;
      if (!userCompanyId || round.companyId !== userCompanyId) {
        throw new ForbiddenException(
          'Bạn không có quyền đổi lịch phỏng vấn của công ty khác.',
        );
      }
    }

    if (
      updateDto.expectedVersion !== undefined &&
      round.version !== updateDto.expectedVersion
    ) {
      throw new ConflictException(
        `Lịch phỏng vấn đã bị thay đổi bởi phiên khác (phiên bản: ${round.version}). Vui lòng tải lại trang.`,
      );
    }

    if (round.status === InterviewRoundStatus.CANCELLED) {
      throw new BadRequestException(
        'Lịch phỏng vấn đã bị hủy, không thể đổi lịch.',
      );
    }

    if (
      round.status === InterviewRoundStatus.COMPLETED &&
      round.result !== InterviewResult.PENDING
    ) {
      throw new BadRequestException(
        'Buổi phỏng vấn đã hoàn thành và có kết quả đánh giá, không thể đổi lịch.',
      );
    }

    const requestedInterviewers =
      Array.isArray(updateDto.interviewerIds) &&
      updateDto.interviewerIds.length > 0
        ? Array.from(new Set(updateDto.interviewerIds.filter(Boolean)))
        : (round.participants || [])
            .filter(
              (p) => !p.isDeleted && p.role === ParticipantRole.INTERVIEWER,
            )
            .map((p) => p.userId);
    const effectiveInterviewerIds =
      requestedInterviewers.length > 0
        ? requestedInterviewers
        : [round.createdBy?._id || user._id];

    const start = new Date(updateDto.scheduledAt ?? round.scheduledAt);
    const end = new Date(updateDto.scheduledEndAt ?? round.scheduledEndAt);
    const durationMinutes = await this.validateTimeSlotAndOverlap(
      round.companyId,
      start,
      end,
      {
        excludeRoundId: round._id,
        applicationId: round.applicationId,
        interviewerIds: effectiveInterviewerIds,
      },
    );

    if (updateDto.title !== undefined) round.title = updateDto.title;
    if (updateDto.roundType !== undefined)
      round.roundType = updateDto.roundType;
    if (updateDto.notes !== undefined) round.notes = updateDto.notes;

    // Rotate roomId so old internal room timers/links cannot affect the new schedule
    const nextRoomId = `room-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
    const nextIsOnline =
      updateDto.isOnline !== undefined ? updateDto.isOnline : round.isOnline;
    const modeFields = this.resolveRoundModeFields({
      isOnline: nextIsOnline,
      roomId: nextRoomId,
      locationInput: updateDto.location,
      meetingLinkInput: updateDto.meetingLink,
      previousIsOnline: round.isOnline,
      previousLocation: round.location,
      previousMeetingLink: round.meetingLink,
    });

    round.roomId = nextRoomId;
    round.isOnline = modeFields.isOnline;
    round.location = modeFields.location;
    round.meetingLink = modeFields.meetingLink as any;

    round.scheduledAt = start;
    round.scheduledEndAt = end;
    round.durationMinutes = durationMinutes;

    // Reset back to waiting for candidate confirmation
    round.status = InterviewRoundStatus.PENDING_CONFIRMATION;
    round.confirmedAt = null as any;
    round.declinedAt = null as any;
    round.startedAt = null as any;
    round.endedAt = null as any;
    round.inviteSentAt = null as any;
    round.candidateFeedback = null as any;
    round.result = InterviewResult.PENDING;

    round.updatedBy = {
      _id: user._id,
      email: user.email,
    };

    await this.roundRepo.save(round);
    if (
      Array.isArray(updateDto.interviewerIds) &&
      updateDto.interviewerIds.length > 0
    ) {
      await this.syncInterviewerParticipants(
        round._id,
        round.participants,
        updateDto.interviewerIds,
      );
    }
    const updatedRound = await this.findOne(id, user);

    const formattedWindow = formatVietnamWindowLabel(start, end);
    const reasonText = updateDto.rescheduleReason?.trim();
    const companyName = round.company?.name || 'Nhà tuyển dụng';
    const candidateId = round.application?.userId;

    if (candidateId) {
      try {
        await this.notificationsService.create({
          userId: candidateId,
          title: 'Lịch phỏng vấn đã được thay đổi',
          content: `${companyName} đã đổi lịch buổi "${
            round.title
          }" sang ${formattedWindow}.${
            reasonText ? ` Lý do: ${reasonText}.` : ''
          } Vui lòng xác nhận lại lịch tham gia.`,
          type: NotificationType.INTERVIEW,
          targetType: NotificationTargetType.INTERVIEW,
          targetId: round._id,
          data: {
            roundId: round._id,
            applicationId: round.applicationId,
            jobId: round.application?.jobId,
            companyId: round.companyId,
            scheduledAt: round.scheduledAt,
            scheduledEndAt: round.scheduledEndAt,
            durationMinutes: round.durationMinutes,
            status: round.status,
            isOnline: round.isOnline,
            location: round.location,
            meetingLink: round.meetingLink,
            action: 'RESCHEDULED_INTERVIEW',
            allowDirectRoomJoin: false,
            rescheduleReason: reasonText || undefined,
          },
        });
      } catch (err) {
        this.logger.error(
          `Failed to persist reschedule notification: ${err.message}`,
        );
      }
    }

    await this.emitInterviewRealtimeEvent(
      round.companyId,
      candidateId,
      'RESCHEDULED',
      updatedRound,
    );

    if (updateDto.sendEmailInvite !== false && candidateId) {
      try {
        const candidateUser =
          round.application?.user ||
          (await this.usersService.findOne(candidateId));
        if (candidateUser?.email) {
          const emailSubject = `[TalentPulse] Thông báo đổi lịch phỏng vấn - ${
            round.application?.job?.name || round.title
          } (${companyName})`;
          const emailBody = `Nhà tuyển dụng đã cập nhật thời gian phỏng vấn mới. Vui lòng xem chi tiết và xác nhận lại lịch tham gia:<br/>
• <strong>Vòng phỏng vấn:</strong> ${this.escapeHtml(round.title)}<br/>
• <strong>Thời gian mới:</strong> ${formattedWindow} (Dự kiến ${durationMinutes} phút)<br/>
• <strong>Hình thức:</strong> ${this.formatEmailModeSummary(round)}${
            reasonText
              ? `<br/>• <strong>Lý do đổi lịch:</strong> ${this.escapeHtml(reasonText)}`
              : ''
          }${
            round.notes
              ? `<br/>• <strong>Ghi chú:</strong> ${this.escapeHtml(round.notes)}`
              : ''
          }`;

          await this.mailQueue.add(
            'send-application-status-email',
            {
              candidateEmail: candidateUser.email,
              candidateName: candidateUser.name || 'Ứng viên',
              jobTitle: round.application?.job?.name || 'Vị trí tuyển dụng',
              companyName,
              status: ApplicationStatus.INTERVIEWING,
              customSubject: emailSubject,
              customContent: emailBody,
            },
            {
              attempts: 3,
              backoff: { type: 'exponential', delay: 2000 },
              removeOnComplete: true,
            },
          );
        }
      } catch (err) {
        this.logger.error(`Failed to enqueue reschedule email: ${err.message}`);
      }
    }

    return updatedRound;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private validateAndNormalizeExternalLink(
    raw?: string | null,
  ): string | '' | undefined {
    if (raw === undefined || raw === null) return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return '';
    if (trimmed.length > 500) {
      throw new BadRequestException('Link họp ngoài tối đa 500 ký tự.');
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Invalid protocol');
      }
    } catch {
      throw new BadRequestException(
        'Link họp ngoài phải là URL hợp lệ bắt đầu bằng http:// hoặc https://.',
      );
    }
    return trimmed;
  }

  private resolveRoundModeFields(params: {
    isOnline: boolean;
    roomId: string;
    locationInput?: string;
    meetingLinkInput?: string | null;
    previousIsOnline?: boolean;
    previousLocation?: string | null;
    previousMeetingLink?: string | null;
  }): { isOnline: boolean; location: string; meetingLink: string | null } {
    if (!params.isOnline) {
      const candidateLocation =
        params.locationInput !== undefined
          ? params.locationInput
          : params.previousIsOnline
            ? ''
            : params.previousLocation || '';
      const trimmedLocation = candidateLocation.trim();
      if (!trimmedLocation || isDefaultOnlineLocationLabel(trimmedLocation)) {
        throw new BadRequestException(
          'Vui lòng nhập địa điểm phỏng vấn trực tiếp.',
        );
      }
      return {
        isOnline: false,
        location: trimmedLocation,
        meetingLink: null,
      };
    }

    const normalizedExternal = this.validateAndNormalizeExternalLink(
      params.meetingLinkInput,
    );

    let resolvedMeetingLink: string;
    if (typeof normalizedExternal === 'string' && normalizedExternal.length > 0) {
      resolvedMeetingLink = normalizedExternal;
    } else if (normalizedExternal === '') {
      resolvedMeetingLink = `/interview-room/${params.roomId}`;
    } else if (
      params.previousIsOnline &&
      isExternalMeetingLink(params.previousMeetingLink)
    ) {
      resolvedMeetingLink = params.previousMeetingLink!.trim();
    } else {
      resolvedMeetingLink = `/interview-room/${params.roomId}`;
    }

    const usesExternal = isExternalMeetingLink(resolvedMeetingLink);
    const defaultOnlineLabel = usesExternal
      ? DEFAULT_EXTERNAL_ONLINE_LOCATION
      : DEFAULT_INTERNAL_ONLINE_LOCATION;

    let resolvedLocation: string;
    if (params.locationInput !== undefined) {
      resolvedLocation = params.locationInput.trim() || defaultOnlineLabel;
    } else if (
      params.previousIsOnline === false ||
      !params.previousLocation ||
      isDefaultOnlineLocationLabel(params.previousLocation)
    ) {
      resolvedLocation = defaultOnlineLabel;
    } else {
      resolvedLocation = params.previousLocation.trim();
    }

    return {
      isOnline: true,
      location: resolvedLocation,
      meetingLink: resolvedMeetingLink,
    };
  }

  private formatEmailModeSummary(round: {
    isOnline: boolean;
    location?: string | null;
    meetingLink?: string | null;
  }): string {
    if (round.isOnline) {
      if (isExternalMeetingLink(round.meetingLink)) {
        const safeUrl = this.escapeHtml(round.meetingLink!.trim());
        return `Trực tuyến qua liên kết họp ngoài: <a href="${safeUrl}">${safeUrl}</a>`;
      }
      return 'Trực tuyến qua phòng phỏng vấn TalentPulse Meeting';
    }
    return `Trực tiếp tại ${this.escapeHtml(round.location || 'Văn phòng công ty')}`;
  }

  private async syncInterviewerParticipants(
    roundId: string,
    existingParticipants: InterviewParticipant[] | undefined,
    nextInterviewerIds: string[],
  ): Promise<void> {
    const uniqueIds = Array.from(new Set(nextInterviewerIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const existingInterviewers = (existingParticipants || []).filter(
      (p) => p.role === ParticipantRole.INTERVIEWER,
    );

    for (const existing of existingInterviewers) {
      const shouldKeep = uniqueIds.includes(existing.userId);
      if (shouldKeep && existing.isDeleted) {
        existing.isDeleted = false;
        await this.participantRepo.save(existing);
      } else if (!shouldKeep && !existing.isDeleted) {
        existing.isDeleted = true;
        await this.participantRepo.save(existing);
      }
    }

    const existingUserIds = new Set(existingInterviewers.map((p) => p.userId));
    for (const userId of uniqueIds) {
      if (!existingUserIds.has(userId)) {
        const participant = this.participantRepo.create({
          roundId,
          userId,
          role: ParticipantRole.INTERVIEWER,
        });
        await this.participantRepo.save(participant);
      }
    }
  }

  private async autoCompleteExpiredRounds(
    rounds: InterviewRound[],
    now: Date = new Date(),
  ): Promise<void> {
    const expiredRounds = rounds.filter(
      (r) =>
        Boolean(r.scheduledEndAt) &&
        new Date(r.scheduledEndAt) < now &&
        (r.status === InterviewRoundStatus.CONFIRMED ||
          r.status === InterviewRoundStatus.IN_PROGRESS),
    );

    if (expiredRounds.length === 0) return;

    for (const r of expiredRounds) {
      r.status = InterviewRoundStatus.COMPLETED;
      if (!r.endedAt) r.endedAt = r.scheduledEndAt;
    }
    await this.roundRepo.save(expiredRounds);
  }

  private async validateTimeSlotAndOverlap(
    companyId: string,
    start: Date,
    end: Date,
    options?: {
      excludeRoundId?: string;
      applicationId?: string;
      interviewerIds?: string[];
    },
  ): Promise<number> {
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new BadRequestException('Thời gian phỏng vấn không hợp lệ.');
    }

    const now = new Date();
    if (start.getTime() < now.getTime() - 5 * 60 * 1000) {
      throw new BadRequestException(
        'Thời gian bắt đầu phỏng vấn không được nằm trong quá khứ.',
      );
    }

    if (end <= start) {
      throw new BadRequestException(
        'Thời gian kết thúc phải diễn ra sau thời gian bắt đầu.',
      );
    }

    const durationMs = end.getTime() - start.getTime();
    const minMs = 60 * 60 * 1000;
    if (durationMs < minMs) {
      throw new BadRequestException(
        'Thời lượng buổi phỏng vấn tối thiểu là 1 giờ (60 phút).',
      );
    }

    const qb = this.roundRepo
      .createQueryBuilder('round')
      .where('round.companyId = :companyId', { companyId })
      .andWhere('round.isDeleted = false')
      .andWhere('round.status IN (:...activeStatuses)', {
        activeStatuses: [
          InterviewRoundStatus.PENDING_CONFIRMATION,
          InterviewRoundStatus.CONFIRMED,
          InterviewRoundStatus.IN_PROGRESS,
          InterviewRoundStatus.RESCHEDULED,
        ],
      })
      .andWhere('round.scheduledAt < :end', { end })
      .andWhere('round.scheduledEndAt > :start', { start });

    const applicationId = options?.applicationId;
    const interviewerIds = Array.from(
      new Set((options?.interviewerIds || []).filter(Boolean)),
    );

    if (applicationId || interviewerIds.length > 0) {
      qb.andWhere(
        `(
          ${applicationId ? 'round.applicationId = :applicationId' : 'FALSE'}
          OR ${
            interviewerIds.length > 0
              ? `(EXISTS (
                  SELECT 1 FROM interview_participants ip
                  WHERE ip."roundId" = round._id
                    AND ip."isDeleted" = false
                    AND ip.role IN (:...interviewerRoles)
                    AND ip."userId" IN (:...interviewerIds)
                ) OR (
                  NOT EXISTS (
                    SELECT 1 FROM interview_participants ip2
                    WHERE ip2."roundId" = round._id
                      AND ip2."isDeleted" = false
                      AND ip2.role IN (:...interviewerRoles)
                  ) AND round."createdBy"->>'_id' IN (:...interviewerIds)
                ))`
              : 'FALSE'
          }
        )`,
        {
          ...(applicationId ? { applicationId } : {}),
          ...(interviewerIds.length > 0
            ? {
                interviewerIds,
                interviewerRoles: [
                  ParticipantRole.INTERVIEWER,
                  ParticipantRole.OBSERVER,
                ],
              }
            : {}),
        },
      );
    }

    if (options?.excludeRoundId) {
      qb.andWhere('round._id != :excludeRoundId', {
        excludeRoundId: options.excludeRoundId,
      });
    }

    const overlapping = await qb.getOne();
    if (overlapping) {
      const windowLabel = formatVietnamWindowLabel(
        overlapping.scheduledAt,
        overlapping.scheduledEndAt,
      );
      if (applicationId && overlapping.applicationId === applicationId) {
        throw new BadRequestException(
          `Ứng viên này đã có lịch phỏng vấn "${overlapping.title}" trong khung giờ ${windowLabel}.`,
        );
      }
      throw new BadRequestException(
        `Người phỏng vấn được chọn đang bận lịch "${overlapping.title}" trong khung giờ ${windowLabel}. Vui lòng chọn khung giờ hoặc người phỏng vấn khác.`,
      );
    }

    return Math.round(durationMs / 60000);
  }

  private async emitInterviewRealtimeEvent(
    companyId: string,
    candidateUserId: string | undefined,
    action: string,
    round: InterviewRound,
  ) {
    if (!this.notificationsGateway) return;

    const payload = {
      action,
      roundId: round._id,
      applicationId: round.applicationId,
      status: round.status,
      round,
    };

    try {
      if (candidateUserId) {
        this.notificationsGateway.sendToUser(
          candidateUserId,
          'interview:updated',
          payload,
        );
      }

      const hrUsers = await this.usersService.findAllByCompanyId(companyId);
      for (const hr of hrUsers) {
        this.notificationsGateway.sendToUser(
          hr._id,
          'interview:updated',
          payload,
        );
      }
    } catch (err) {
      this.logger.error(
        `Failed to emit interview realtime update: ${err.message}`,
      );
    }
  }

  // 5. Query interview rounds for Calendar matrix view
  async getCalendarMatrix(
    companyId: string,
    startDate?: string,
    endDate?: string,
  ) {
    const qb = this.roundRepo
      .createQueryBuilder('round')
      .leftJoinAndSelect('round.application', 'application')
      .leftJoinAndSelect('application.job', 'job')
      .leftJoinAndSelect('application.user', 'candidate')
      .leftJoinAndSelect('round.participants', 'participants')
      .leftJoinAndSelect('participants.user', 'participantUser')
      .where('round.companyId = :companyId', { companyId })
      .andWhere('round.isDeleted = false');

    if (startDate) {
      qb.andWhere('round.scheduledAt >= :startDate', {
        startDate: new Date(startDate),
      });
    }

    if (endDate) {
      qb.andWhere('round.scheduledEndAt <= :endDate', {
        endDate: new Date(endDate),
      });
    }

    qb.orderBy('round.scheduledAt', 'ASC');

    const rounds = await qb.getMany();
    await this.autoCompleteExpiredRounds(rounds);

    return rounds;
  }

  // 6. Find all rounds with filtering
  async findAll(filter: InterviewFilterDto, user: IUser) {
    const qb = this.roundRepo
      .createQueryBuilder('round')
      .leftJoinAndSelect('round.application', 'application')
      .leftJoinAndSelect('application.job', 'job')
      .leftJoinAndSelect('application.user', 'candidate')
      .leftJoinAndSelect('round.participants', 'participants')
      .where('round.isDeleted = false');

    if (user.role === Role.HR) {
      if (user.company?._id) {
        qb.andWhere('round.companyId = :companyId', {
          companyId: user.company._id,
        });
      }
    } else if (user.role === Role.USER) {
      qb.andWhere('application.userId = :userId', { userId: user._id });
    }

    if (filter.applicationId) {
      qb.andWhere('round.applicationId = :applicationId', {
        applicationId: filter.applicationId,
      });
    }

    if (filter.status) {
      qb.andWhere('round.status = :status', { status: filter.status });
    }

    if (filter.startDate) {
      qb.andWhere('round.scheduledAt >= :startDate', {
        startDate: new Date(filter.startDate),
      });
    }

    if (filter.endDate) {
      qb.andWhere('round.scheduledEndAt <= :endDate', {
        endDate: new Date(filter.endDate),
      });
    }

    qb.orderBy('round.scheduledAt', 'ASC');

    const rounds = await qb.getMany();
    await this.autoCompleteExpiredRounds(rounds);

    return rounds;
  }

  // 7. Find single round by ID
  async findOne(id: string, user: IUser) {
    const round = await this.roundRepo.findOne({
      where: { _id: id, isDeleted: false },
      relations: [
        'application',
        'application.job',
        'application.user',
        'company',
        'participants',
        'participants.user',
      ],
    });

    if (!round) {
      throw new NotFoundException('Lịch phỏng vấn không tồn tại');
    }

    await this.autoCompleteExpiredRounds([round]);

    // Role check
    if (user.role === Role.USER && round.application?.userId !== user._id) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập lịch phỏng vấn này.',
      );
    }

    if (user.role === Role.HR) {
      const userCompanyId = user.company?._id;
      if (!userCompanyId || round.companyId !== userCompanyId) {
        throw new ForbiddenException(
          'Bạn không có quyền truy cập lịch phỏng vấn của công ty khác.',
        );
      }
    }

    return round;
  }

  // 8. Find round by roomId for online meeting room
  async findByRoomId(roomId: string, user: IUser) {
    const round = await this.roundRepo.findOne({
      where: { roomId, isDeleted: false },
      relations: [
        'application',
        'application.job',
        'application.user',
        'company',
        'participants',
        'participants.user',
      ],
    });

    if (!round) {
      throw new NotFoundException('Phòng phỏng vấn không tồn tại');
    }

    // Candidate or company HR can access
    const isCandidate = round.application?.userId === user._id;
    const isHR =
      (user.role === Role.HR && user.company?._id === round.companyId) ||
      user.role === Role.ADMIN;
    const isAssignedInterviewer = round.participants?.some(
      (p) => p.userId === user._id,
    );

    if (!isCandidate && !isHR && !isAssignedInterviewer) {
      throw new ForbiddenException(
        'Bạn không được phân quyền tham gia phòng phỏng vấn này.',
      );
    }

    const now = new Date();
    await this.autoCompleteExpiredRounds([round], now);

    if (round.isOnline !== false && isExternalMeetingLink(round.meetingLink)) {
      throw new BadRequestException({
        message: `Buổi phỏng vấn trực tuyến này sử dụng liên kết họp ngoài (${round.meetingLink}), không sử dụng phòng video nội bộ TalentPulse.`,
        code: 'INTERVIEW_EXTERNAL_LINK',
        meetingLink: round.meetingLink,
        canReschedule: false,
        scheduledAt: round.scheduledAt
          ? new Date(round.scheduledAt).toISOString()
          : undefined,
        scheduledEndAt: round.scheduledEndAt
          ? new Date(round.scheduledEndAt).toISOString()
          : undefined,
      });
    }

    const access = evaluateInterviewRoomAccess(round, now, {
      requireOnline: true,
    });
    if (!access.allowed) {
      throw new BadRequestException({
        message: access.message,
        code: access.code,
        canReschedule:
          isHR || isAssignedInterviewer ? access.canReschedule : false,
        scheduledAt: access.scheduledAt,
        scheduledEndAt: access.scheduledEndAt,
      });
    }

    const iceConfig = this.webrtcIceService
      ? await this.webrtcIceService.getIceConfig()
      : {
          iceServers: DEFAULT_STUN_ICE_SERVERS,
          turnEnabled: false,
        };

    return {
      round,
      userRoleInRoom: isCandidate ? 'CANDIDATE' : 'INTERVIEWER',
      serverNow: new Date().toISOString(),
      iceServers: iceConfig.iceServers,
      turnEnabled: iceConfig.turnEnabled,
    };
  }

  // 9. HR ends meeting room immediately for all participants
  async endMeetingByRoomId(roomId: string, user: IUser) {
    const round = await this.roundRepo.findOne({
      where: { roomId, isDeleted: false },
      relations: ['application', 'company'],
    });

    if (!round) {
      throw new NotFoundException('Phòng phỏng vấn không tồn tại');
    }

    if (user.role === Role.HR) {
      const userCompanyId = user.company?._id;
      if (!userCompanyId || round.companyId !== userCompanyId) {
        throw new ForbiddenException(
          'Bạn không có quyền kết thúc buổi phỏng vấn này.',
        );
      }
    }

    round.status = InterviewRoundStatus.COMPLETED;
    round.endedAt = new Date();
    round.updatedBy = {
      _id: user._id,
      email: user.email,
    };

    await this.roundRepo.save(round);
    this.roomGateway?.broadcastRoomEnded(
      roomId,
      user.name || 'Người phỏng vấn (HR)',
    );
    const updatedRound = await this.findOne(round._id, user);
    await this.emitInterviewRealtimeEvent(
      round.companyId,
      round.application?.userId,
      'ENDED',
      updatedRound,
    );

    return {
      success: true,
      message: 'Buổi phỏng vấn đã được kết thúc thành công.',
      round: updatedRound,
    };
  }

  // 10. Direct raw lookup by roomId for WebSocket gateway checks
  async findRawByRoomId(roomId: string): Promise<InterviewRound | null> {
    return this.roundRepo.findOne({
      where: { roomId, isDeleted: false },
      relations: ['application', 'participants'],
    });
  }

  async canUserJoinRoom(
    round: InterviewRound,
    userId: string,
  ): Promise<{ allowed: boolean; roleInRoom?: 'INTERVIEWER' | 'CANDIDATE' }> {
    if (!userId) return { allowed: false };
    if (round.application?.userId === userId) {
      return { allowed: true, roleInRoom: 'CANDIDATE' };
    }
    const isParticipantInterviewer = round.participants?.some(
      (p) =>
        !p.isDeleted &&
        p.userId === userId &&
        (p.role === ParticipantRole.INTERVIEWER ||
          p.role === ParticipantRole.OBSERVER),
    );
    if (isParticipantInterviewer) {
      return { allowed: true, roleInRoom: 'INTERVIEWER' };
    }
    try {
      const dbUser = await this.usersService.findOne(userId);
      if (
        dbUser &&
        (dbUser.role === Role.ADMIN ||
          (dbUser.role === Role.HR && dbUser.company?._id === round.companyId))
      ) {
        return { allowed: true, roleInRoom: 'INTERVIEWER' };
      }
    } catch {
      return { allowed: false };
    }
    return { allowed: false };
  }

  // 11. Internal completion helper when expired or room closed via gateway
  async internalCompleteRoundByRoomId(
    roomId: string,
    note?: string,
  ): Promise<InterviewRound | null> {
    const round = await this.roundRepo.findOne({
      where: { roomId, isDeleted: false },
    });
    if (!round) return null;

    if (round.status !== InterviewRoundStatus.COMPLETED) {
      round.status = InterviewRoundStatus.COMPLETED;
      round.endedAt =
        round.scheduledEndAt && new Date() > new Date(round.scheduledEndAt)
          ? round.scheduledEndAt
          : new Date();
      if (note && !round.notes) {
        round.notes = note;
      }
      await this.roundRepo.save(round);
    }
    return round;
  }
}
