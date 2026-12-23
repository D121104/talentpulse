import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InterviewsService } from 'src/interviews/interviews.service';
import { InterviewRoomGateway } from 'src/interviews/interview-room.gateway';
import {
  evaluateInterviewRoomAccess,
  evaluatePrematureProgressMutation,
} from 'src/interviews/interview-schedule.utils';
import {
  InterviewResult,
  InterviewRoundStatus,
} from 'src/interviews/entities/interview-round.entity';
import { ParticipantRole } from 'src/interviews/entities/interview-participant.entity';
import { ApplicationStatus } from 'src/applications/entities/application.entity';
import { Role } from 'src/decorator/customize';

describe('Interview Schedule, Room Time-Gating & Reschedule Flow', () => {
  const hrUser: any = {
    _id: 'hr-1',
    email: 'hr@talentpulse.vn',
    name: 'Minh HR',
    role: Role.HR,
    company: { _id: 'comp-1', name: 'TalentPulse Corp' },
  };

  const candUser: any = {
    _id: 'cand-1',
    email: 'talent@talentpulse.vn',
    name: 'Nguyen Van Talent',
    role: Role.USER,
  };

  function createServiceHarness(
    initialRounds: any[] = [],
    options?: { userRepo?: any; dataSource?: any },
  ) {
    const rounds = initialRounds.map((r) => ({ ...r }));
    const savedNotifications: any[] = [];
    const emittedSocketEvents: Array<{
      userId: string;
      event: string;
      data: any;
    }> = [];
    const queuedEmails: Array<{ name: string; data: any }> = [];

    const recordedClauses: Array<{ clause: string; params?: any }> = [];
    const mockQb: any = {
      _excludeId: null as string | null,
      leftJoinAndSelect() {
        return this;
      },
      orderBy() {
        return this;
      },
      where() {
        return this;
      },
      andWhere(clause: string, params?: any) {
        recordedClauses.push({ clause, params });
        if (clause.includes('excludeRoundId') && params?.excludeRoundId) {
          this._excludeId = params.excludeRoundId;
        }
        return this;
      },
      async getOne() {
        return null;
      },
      async getMany() {
        return rounds.filter((r) => !r.isDeleted);
      },
    };

    const savedParticipants: any[] = [];
    const participantRepo: any = {
      create: jest.fn((d: any) => d),
      save: jest.fn(async (d: any) => {
        savedParticipants.push(d);
        return d;
      }),
    };

    const applicationRepo: any = {
      findOne: jest.fn(async () => null),
    };

    const roundRepo: any = {
      findOne: jest.fn(async ({ where, relations }: any) => {
        const found =
          rounds.find(
            (r) =>
              !r.isDeleted &&
              (where._id ? r._id === where._id : true) &&
              (where.roomId ? r.roomId === where.roomId : true),
          ) || null;
        if (!found) return null;
        if (
          !found.application &&
          found.applicationId &&
          Array.isArray(relations) &&
          relations.includes('application')
        ) {
          found.application = await applicationRepo.findOne({
            where: { _id: found.applicationId, isDeleted: false },
          });
        }
        if (
          Array.isArray(relations) &&
          relations.includes('participants') &&
          !found.participants
        ) {
          found.participants = savedParticipants.filter(
            (p) => p.roundId === found._id && !p.isDeleted,
          );
        }
        return found;
      }),
      save: jest.fn(async (entity: any) => {
        const saveOne = (item: any) => {
          const idx = rounds.findIndex((r) => r._id === item._id);
          const stored = { ...item, version: (item.version || 1) + 1 };
          if (idx >= 0) rounds[idx] = stored;
          else rounds.push(stored);
          return stored;
        };
        return Array.isArray(entity) ? entity.map(saveOne) : saveOne(entity);
      }),
      create: jest.fn((data: any) => ({
        _id: `round-new-${rounds.length + 1}`,
        version: 1,
        ...data,
      })),
      createQueryBuilder: jest.fn(() => mockQb),
    };

    const applicationsService: any = {
      markAsViewed: jest.fn(async () => ({})),
      updateStatus: jest.fn(async () => ({})),
    };

    const notificationsService: any = {
      create: jest.fn(async (dto: any) => {
        const created = {
          _id: `notif-${savedNotifications.length + 1}`,
          ...dto,
        };
        savedNotifications.push(created);
        return created;
      }),
    };

    const usersService: any = {
      findOne: jest.fn(async (id: string) =>
        id === candUser._id ? candUser : hrUser,
      ),
      findAllByCompanyId: jest.fn(async () => [hrUser]),
    };

    const mailQueue: any = {
      add: jest.fn(async (name: string, data: any) => {
        queuedEmails.push({ name, data });
        return {};
      }),
    };

    const notificationsGateway: any = {
      sendToUser: jest.fn((userId: string, event: string, data: any) => {
        emittedSocketEvents.push({ userId, event, data });
      }),
    };

    const userRepo: any = options?.userRepo;
    const dataSource: any = options?.dataSource;

    const service = new InterviewsService(
      roundRepo,
      participantRepo,
      applicationRepo,
      applicationsService,
      notificationsService,
      usersService,
      mailQueue,
      notificationsGateway,
      undefined,
      undefined,
      userRepo,
      dataSource,
    );

    return {
      service,
      roundRepo,
      participantRepo,
      applicationRepo,
      applicationsService,
      rounds,
      mockQb,
      recordedClauses,
      savedParticipants,
      savedNotifications,
      emittedSocketEvents,
      queuedEmails,
    };
  }

  describe('evaluateInterviewRoomAccess & evaluatePrematureProgressMutation', () => {
    const start = new Date('2026-12-10T04:00:00.000Z'); // 11:00 VN
    const end = new Date('2026-12-10T05:00:00.000Z'); // 12:00 VN

    it('blocks CONFIRMED round before scheduledAt', () => {
      const beforeStart = new Date('2026-12-10T03:59:59.000Z');
      const res = evaluateInterviewRoomAccess(
        {
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: start,
          scheduledEndAt: end,
          isOnline: true,
        },
        beforeStart,
      );
      expect(res.allowed).toBe(false);
      expect(res.code).toBe('INTERVIEW_NOT_STARTED');
      expect(res.canReschedule).toBe(true);
    });

    it('allows CONFIRMED round strictly inside [scheduledAt, scheduledEndAt]', () => {
      const during = new Date('2026-12-10T04:15:00.000Z');
      const res = evaluateInterviewRoomAccess(
        {
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: start,
          scheduledEndAt: end,
          isOnline: true,
        },
        during,
      );
      expect(res.allowed).toBe(true);
    });

    it('blocks PENDING_CONFIRMATION and DECLINED rounds cleanly', () => {
      const during = new Date('2026-12-10T04:15:00.000Z');
      const pending = evaluateInterviewRoomAccess(
        {
          status: InterviewRoundStatus.PENDING_CONFIRMATION,
          scheduledAt: start,
          scheduledEndAt: end,
          isOnline: true,
        },
        during,
      );
      expect(pending.allowed).toBe(false);
      expect(pending.code).toBe('INTERVIEW_NOT_CONFIRMED');
      expect(pending.canReschedule).toBe(true);

      const declined = evaluateInterviewRoomAccess(
        {
          status: InterviewRoundStatus.DECLINED,
          scheduledAt: start,
          scheduledEndAt: end,
          isOnline: true,
        },
        during,
      );
      expect(declined.allowed).toBe(false);
      expect(declined.code).toBe('INTERVIEW_DECLINED');
      expect(declined.canReschedule).toBe(true);
    });

    it('blocks premature COMPLETED/PASSED mutations before start while allowing CANCELLED', () => {
      const before = new Date('2026-12-10T01:00:00.000Z');
      const blocked = evaluatePrematureProgressMutation(
        {
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: start,
          scheduledEndAt: end,
        },
        { status: InterviewRoundStatus.COMPLETED },
        before,
      );
      expect(blocked.allowed).toBe(false);
      expect(blocked.code).toBe('INTERVIEW_NOT_STARTED');

      const cancelOk = evaluatePrematureProgressMutation(
        {
          status: InterviewRoundStatus.PENDING_CONFIRMATION,
          scheduledAt: start,
          scheduledEndAt: end,
        },
        { status: InterviewRoundStatus.CANCELLED },
        before,
      );
      expect(cancelOk.allowed).toBe(true);
    });
  });

  describe('InterviewsService lifecycle', () => {
    it('candidate confirm keeps status CONFIRMED without opening room early and blocks premature room & invite access', async () => {
      const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const futureEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);
      const round = {
        _id: 'round-1',
        applicationId: 'app-1',
        companyId: 'comp-1',
        title: 'Phỏng vấn chuyên môn',
        status: InterviewRoundStatus.PENDING_CONFIRMATION,
        scheduledAt: futureStart,
        scheduledEndAt: futureEnd,
        durationMinutes: 60,
        roomId: 'room-abc123',
        meetingLink: '/interview-room/room-abc123',
        isOnline: true,
        result: InterviewResult.PENDING,
        version: 1,
        isDeleted: false,
        application: {
          _id: 'app-1',
          userId: candUser._id,
          jobId: 'job-1',
          job: { _id: 'job-1', name: 'Senior Fullstack' },
          user: candUser,
        },
        company: { _id: 'comp-1', name: 'TalentPulse Corp' },
      };

      const { service, rounds, emittedSocketEvents } = createServiceHarness([
        round,
      ]);

      const confirmed = await service.confirm(
        'round-1',
        { action: 'CONFIRM' },
        candUser,
      );
      expect(confirmed.status).toBe(InterviewRoundStatus.CONFIRMED);
      expect(rounds[0].startedAt).toBeUndefined();
      expect(
        emittedSocketEvents.some(
          (e) => e.userId === hrUser._id && e.event === 'interview:updated',
        ),
      ).toBe(true);

      // Candidate and HR both blocked before scheduledAt
      await expect(
        service.findByRoomId('room-abc123', candUser),
      ).rejects.toThrow(BadRequestException);
      await expect(service.findByRoomId('room-abc123', hrUser)).rejects.toThrow(
        BadRequestException,
      );

      // HR blocked when clicking "Gửi lời mời trực tuyến ngay" before scheduledAt
      await expect(
        service.sendOnlineInvite('round-1', {}, hrUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('reschedule resets round to PENDING_CONFIRMATION, rotates roomId, persists DB notification, emits realtime sync and queues email', async () => {
      const oldStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const oldEnd = new Date(oldStart.getTime() + 60 * 60 * 1000);
      const round = {
        _id: 'round-resched',
        applicationId: 'app-1',
        companyId: 'comp-1',
        title: 'Phỏng vấn hệ thống',
        status: InterviewRoundStatus.CONFIRMED,
        scheduledAt: oldStart,
        scheduledEndAt: oldEnd,
        durationMinutes: 60,
        roomId: 'room-old-111',
        meetingLink: '/interview-room/room-old-111',
        confirmedAt: new Date(),
        inviteSentAt: new Date(),
        candidateFeedback: 'OK',
        isOnline: true,
        result: InterviewResult.PENDING,
        version: 2,
        isDeleted: false,
        application: {
          _id: 'app-1',
          userId: candUser._id,
          jobId: 'job-1',
          job: { _id: 'job-1', name: 'Backend Engineer' },
          user: candUser,
          status: ApplicationStatus.INTERVIEWING,
        },
        company: { _id: 'comp-1', name: 'TalentPulse Corp' },
      };

      const {
        service,
        rounds,
        savedNotifications,
        emittedSocketEvents,
        queuedEmails,
      } = createServiceHarness([round]);

      const newStart = new Date(Date.now() + 72 * 60 * 60 * 1000);
      const newEnd = new Date(newStart.getTime() + 90 * 60 * 1000);

      const updated = await service.reschedule(
        'round-resched',
        {
          scheduledAt: newStart.toISOString(),
          scheduledEndAt: newEnd.toISOString(),
          rescheduleReason: 'Hội đồng bận họp đột xuất',
          sendEmailInvite: true,
          expectedVersion: 2,
        },
        hrUser,
      );

      expect(updated.status).toBe(InterviewRoundStatus.PENDING_CONFIRMATION);
      expect(updated.roomId).not.toBe('room-old-111');
      expect(rounds[0].confirmedAt).toBeNull();
      expect(rounds[0].inviteSentAt).toBeNull();
      expect(rounds[0].candidateFeedback).toBeNull();
      expect(rounds[0].durationMinutes).toBe(90);

      // Saved DB notification for candidate with allowDirectRoomJoin=false
      expect(savedNotifications).toHaveLength(1);
      expect(savedNotifications[0].userId).toBe(candUser._id);
      expect(savedNotifications[0].title).toBe(
        'Lịch phỏng vấn đã được thay đổi',
      );
      expect(savedNotifications[0].data.allowDirectRoomJoin).toBe(false);
      expect(savedNotifications[0].data.action).toBe('RESCHEDULED_INTERVIEW');

      // Realtime WebSocket update emitted for candidate and HR
      expect(
        emittedSocketEvents.some(
          (e) =>
            e.userId === candUser._id &&
            e.event === 'interview:updated' &&
            e.data.action === 'RESCHEDULED',
        ),
      ).toBe(true);
      expect(
        emittedSocketEvents.some(
          (e) =>
            e.userId === hrUser._id &&
            e.event === 'interview:updated' &&
            e.data.action === 'RESCHEDULED',
        ),
      ).toBe(true);

      // Email queued
      expect(queuedEmails).toHaveLength(1);
      expect(queuedEmails[0].name).toBe('send-application-status-email');

      // Candidate can confirm again after reschedule
      const reconfirmed = await service.confirm(
        'round-resched',
        { action: 'CONFIRM' },
        candUser,
      );
      expect(reconfirmed.status).toBe(InterviewRoundStatus.CONFIRMED);
    });

    it('rejects overlap with another round during reschedule', async () => {
      const start = new Date(Date.now() + 48 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const { service, mockQb } = createServiceHarness([
        {
          _id: 'round-1',
          companyId: 'comp-1',
          title: 'Round 1',
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: start,
          scheduledEndAt: end,
          isOnline: true,
          result: InterviewResult.PENDING,
          isDeleted: false,
          application: { userId: candUser._id },
          company: { name: 'TalentPulse' },
        },
      ]);

      mockQb.getOne = jest.fn(async () => ({
        _id: 'round-other',
        title: 'Conflict Round',
        scheduledAt: start,
        scheduledEndAt: end,
      }));

      await expect(
        service.reschedule(
          'round-1',
          {
            scheduledAt: start.toISOString(),
            scheduledEndAt: end.toISOString(),
          },
          hrUser,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('allows HR to open invite & join room only during live [scheduledAt, scheduledEndAt] window after CONFIRMED', async () => {
      const now = Date.now();
      const start = new Date(now - 5 * 60 * 1000);
      const end = new Date(now + 55 * 60 * 1000);
      const { service } = createServiceHarness([
        {
          _id: 'round-live',
          applicationId: 'app-1',
          companyId: 'comp-1',
          title: 'Live Round',
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: start,
          scheduledEndAt: end,
          durationMinutes: 60,
          roomId: 'room-live-999',
          meetingLink: '/interview-room/room-live-999',
          isOnline: true,
          result: InterviewResult.PENDING,
          isDeleted: false,
          application: { _id: 'app-1', userId: candUser._id },
          company: { _id: 'comp-1', name: 'TalentPulse' },
          participants: [],
        },
      ]);

      const hrAccess = await service.findByRoomId('room-live-999', hrUser);
      expect(hrAccess.userRoleInRoom).toBe('INTERVIEWER');
      expect(Array.isArray(hrAccess.iceServers)).toBe(true);
      expect(hrAccess.turnEnabled).toBe(false);

      const candAccess = await service.findByRoomId('room-live-999', candUser);
      expect(candAccess.userRoleInRoom).toBe('CANDIDATE');

      const otherUser: any = { _id: 'stranger', role: Role.USER };
      await expect(
        service.findByRoomId('room-live-999', otherUser),
      ).rejects.toThrow(ForbiddenException);

      const invited = await service.sendOnlineInvite('round-live', {}, hrUser);
      expect(invited.status).toBe(InterviewRoundStatus.IN_PROGRESS);
    });

    it('supports offline scheduling with required office address, clears meetingLink, blocks room access and tailors confirm notice', async () => {
      const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const { service, applicationRepo, rounds, savedNotifications } =
        createServiceHarness();

      applicationRepo.findOne.mockResolvedValue({
        _id: 'app-offline',
        companyId: 'comp-1',
        userId: candUser._id,
        jobId: 'job-1',
        status: ApplicationStatus.REVIEWING,
        job: { _id: 'job-1', name: 'QA Engineer' },
        company: { _id: 'comp-1', name: 'TalentPulse Corp' },
        user: candUser,
      });

      // Missing / online-default location rejected
      await expect(
        service.create(
          {
            applicationId: 'app-offline',
            title: 'Phỏng vấn trực tiếp',
            scheduledAt: start.toISOString(),
            scheduledEndAt: end.toISOString(),
            isOnline: false,
            location: 'Trực tuyến qua TalentPulse Meeting',
          },
          hrUser,
        ),
      ).rejects.toThrow(BadRequestException);

      // Valid offline creation
      const created = await service.create(
        {
          applicationId: 'app-offline',
          title: 'Phỏng vấn trực tiếp',
          scheduledAt: start.toISOString(),
          scheduledEndAt: end.toISOString(),
          isOnline: false,
          location: 'Tầng 5, 123 Nguyễn Huệ, Q.1, TP.HCM',
        },
        hrUser,
      );

      expect(created.isOnline).toBe(false);
      expect(created.meetingLink).toBeNull();
      expect(created.location).toBe('Tầng 5, 123 Nguyễn Huệ, Q.1, TP.HCM');
      expect(created.durationMinutes).toBe(60);

      await expect(
        service.findByRoomId(rounds[0].roomId, hrUser),
      ).rejects.toThrow(BadRequestException);

      await service.confirm(created._id, { action: 'CONFIRM' }, candUser);
      const hrConfirmNotice = savedNotifications.find(
        (n) => n.userId === hrUser._id,
      );
      expect(hrConfirmNotice?.content).toContain('Tầng 5, 123 Nguyễn Huệ');
      expect(hrConfirmNotice?.content).not.toContain('Phòng phỏng vấn sẽ mở');
    });

    it('supports external online meeting link, rejects invalid URLs and blocks internal room endpoint', async () => {
      const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const { service, applicationRepo, queuedEmails } = createServiceHarness();

      applicationRepo.findOne.mockResolvedValue({
        _id: 'app-ext',
        companyId: 'comp-1',
        userId: candUser._id,
        jobId: 'job-1',
        status: ApplicationStatus.REVIEWING,
        job: { _id: 'job-1', name: 'DevOps Engineer' },
        company: { _id: 'comp-1', name: 'TalentPulse Corp' },
        user: candUser,
      });

      await expect(
        service.create(
          {
            applicationId: 'app-ext',
            title: 'Online External Invalid',
            scheduledAt: start.toISOString(),
            scheduledEndAt: end.toISOString(),
            isOnline: true,
            meetingLink: 'ftp://invalid-link',
          },
          hrUser,
        ),
      ).rejects.toThrow(BadRequestException);

      const created = await service.create(
        {
          applicationId: 'app-ext',
          title: 'Online Google Meet',
          scheduledAt: start.toISOString(),
          scheduledEndAt: end.toISOString(),
          isOnline: true,
          meetingLink: 'https://meet.google.com/abc-defg-hij',
        },
        hrUser,
      );

      expect(created.meetingLink).toBe('https://meet.google.com/abc-defg-hij');
      expect(created.durationMinutes).toBe(60);
      expect(queuedEmails[0].data.customContent).toContain(
        'https://meet.google.com/abc-defg-hij',
      );

      await expect(
        service.findByRoomId(created.roomId, candUser),
      ).rejects.toThrow(BadRequestException);
    });

    it('enforces minimum 60 minutes and scopes overlap checks to candidate/interviewers', async () => {
      const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const tooShortEnd = new Date(start.getTime() + 45 * 60 * 1000);
      const validEnd = new Date(start.getTime() + 60 * 60 * 1000);
      const { service, applicationRepo, mockQb, recordedClauses } =
        createServiceHarness();

      applicationRepo.findOne.mockImplementation(async ({ where }: any) => ({
        _id: where._id,
        companyId: 'comp-1',
        userId: candUser._id,
        jobId: 'job-1',
        status: ApplicationStatus.REVIEWING,
        job: { _id: 'job-1', name: 'Backend Dev' },
        company: { _id: 'comp-1', name: 'TalentPulse Corp' },
        user: candUser,
      }));

      await expect(
        service.create(
          {
            applicationId: 'app-1',
            title: 'Too Short Round',
            scheduledAt: start.toISOString(),
            scheduledEndAt: tooShortEnd.toISOString(),
          },
          hrUser,
        ),
      ).rejects.toThrow(BadRequestException);

      // Simulate active conflict only when hr-1 or app-1 participates
      const hr2: any = {
        ...hrUser,
        _id: 'hr-2',
        email: 'hr2@talentpulse.vn',
      };
      mockQb.getOne = jest.fn(async () => {
        const scopeEntry = recordedClauses.find(
          (c) =>
            c.params?.applicationId !== undefined ||
            c.params?.interviewerIds !== undefined,
        );
        const ids: string[] = scopeEntry?.params?.interviewerIds || [];
        const appId: string | undefined = scopeEntry?.params?.applicationId;
        if (appId === 'app-1' || ids.includes('hr-1')) {
          return {
            _id: 'round-busy',
            applicationId: 'app-1',
            title: 'Busy Interview',
            scheduledAt: start,
            scheduledEndAt: validEnd,
          };
        }
        return null;
      });

      // Same interviewer hr-1 blocked
      await expect(
        service.create(
          {
            applicationId: 'app-2',
            title: 'Parallel Round HR-1',
            scheduledAt: start.toISOString(),
            scheduledEndAt: validEnd.toISOString(),
            interviewerIds: ['hr-1'],
          },
          hrUser,
        ),
      ).rejects.toThrow(BadRequestException);

      // Different HR (hr-2) & different candidate (app-2) allowed at same time!
      recordedClauses.length = 0;
      const parallelOk = await service.create(
        {
          applicationId: 'app-2',
          title: 'Parallel Round HR-2',
          scheduledAt: start.toISOString(),
          scheduledEndAt: validEnd.toISOString(),
          interviewerIds: ['hr-2'],
        },
        hr2,
      );
      expect(parallelOk.title).toBe('Parallel Round HR-2');
      expect(parallelOk.durationMinutes).toBe(60);
    });

    it('transitions PENDING application through REVIEWING -> INTERVIEWING when creating a round', async () => {
      const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const { service, applicationRepo, applicationsService } =
        createServiceHarness();

      applicationRepo.findOne.mockResolvedValue({
        _id: 'app-pending',
        companyId: 'comp-1',
        userId: candUser._id,
        jobId: 'job-1',
        status: ApplicationStatus.PENDING,
        job: { _id: 'job-1', name: 'Mobile Dev' },
        company: { _id: 'comp-1', name: 'TalentPulse Corp' },
        user: candUser,
      });

      await service.create(
        {
          applicationId: 'app-pending',
          title: 'Initial Screening',
          scheduledAt: start.toISOString(),
          scheduledEndAt: end.toISOString(),
        },
        hrUser,
      );

      expect(applicationsService.markAsViewed).toHaveBeenCalledWith(
        'app-pending',
        hrUser,
      );
      expect(applicationsService.updateStatus).toHaveBeenCalledWith(
        'app-pending',
        expect.objectContaining({ status: ApplicationStatus.INTERVIEWING }),
        hrUser,
      );
    });

    it('only auto-completes expired CONFIRMED and IN_PROGRESS rounds and leaves PENDING_CONFIRMATION/DECLINED untouched', async () => {
      const pastStart = new Date(Date.now() - 3 * 60 * 60 * 1000);
      const pastEnd = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const { service, rounds } = createServiceHarness([
        {
          _id: 'r-confirmed',
          companyId: 'comp-1',
          title: 'Confirmed Past',
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: pastStart,
          scheduledEndAt: pastEnd,
          isDeleted: false,
        },
        {
          _id: 'r-pending',
          companyId: 'comp-1',
          title: 'Unconfirmed Past',
          status: InterviewRoundStatus.PENDING_CONFIRMATION,
          scheduledAt: pastStart,
          scheduledEndAt: pastEnd,
          isDeleted: false,
        },
        {
          _id: 'r-declined',
          companyId: 'comp-1',
          title: 'Declined Past',
          status: InterviewRoundStatus.DECLINED,
          scheduledAt: pastStart,
          scheduledEndAt: pastEnd,
          isDeleted: false,
        },
      ]);

      await service.findAll({}, hrUser);

      expect(rounds.find((r) => r._id === 'r-confirmed')?.status).toBe(
        InterviewRoundStatus.COMPLETED,
      );
      expect(rounds.find((r) => r._id === 'r-pending')?.status).toBe(
        InterviewRoundStatus.PENDING_CONFIRMATION,
      );
      expect(rounds.find((r) => r._id === 'r-declined')?.status).toBe(
        InterviewRoundStatus.DECLINED,
      );
    });

    it('saves interview evaluation (result, score, interviewerFeedback) once interview starts', async () => {
      const started = new Date(Date.now() - 30 * 60 * 1000);
      const end = new Date(Date.now() + 30 * 60 * 1000);
      const { service } = createServiceHarness([
        {
          _id: 'r-eval',
          applicationId: 'app-1',
          companyId: 'comp-1',
          title: 'System Design',
          status: InterviewRoundStatus.IN_PROGRESS,
          scheduledAt: started,
          scheduledEndAt: end,
          isOnline: false,
          location: 'Phòng A1',
          result: InterviewResult.PENDING,
          version: 1,
          isDeleted: false,
          application: { userId: candUser._id },
        },
      ]);

      const updated = await service.update(
        'r-eval',
        {
          result: InterviewResult.PASSED,
          score: 88,
          interviewerFeedback: 'Nắm vững kiến trúc microservices.',
          status: InterviewRoundStatus.COMPLETED,
          expectedVersion: 1,
        },
        hrUser,
      );

      expect(updated.result).toBe(InterviewResult.PASSED);
      expect(updated.score).toBe(88);
      expect(updated.interviewerFeedback).toBe(
        'Nắm vững kiến trúc microservices.',
      );
      expect(updated.status).toBe(InterviewRoundStatus.COMPLETED);
    });

    it('blocks overlapping schedule for same candidate userId across different job applications in same company and across companies without leaking details', async () => {
      const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const { service, applicationRepo, mockQb, recordedClauses } =
        createServiceHarness();

      applicationRepo.findOne.mockImplementation(async ({ where }: any) => ({
        _id: where._id,
        companyId: where._id === 'app-other-comp' ? 'comp-2' : 'comp-1',
        userId: candUser._id,
        jobId: 'job-2',
        status: ApplicationStatus.REVIEWING,
        job: { _id: 'job-2', name: 'Fullstack Engineer' },
        company: {
          _id: where._id === 'app-other-comp' ? 'comp-2' : 'comp-1',
          name: 'Other Corp',
        },
        user: candUser,
      }));

      // Same company, different applicationId -> must pass candidateUserId & detect candidate overlap
      mockQb.getOne = jest.fn(async () => ({
        _id: 'round-app1',
        applicationId: 'app-1',
        companyId: 'comp-1',
        title: 'Backend Vòng 1',
        scheduledAt: start,
        scheduledEndAt: end,
        application: { userId: candUser._id },
      }));

      const hr2: any = { ...hrUser, _id: 'hr-2', email: 'hr2@talentpulse.vn' };
      await expect(
        service.create(
          {
            applicationId: 'app-2',
            title: 'Fullstack Vòng 1',
            scheduledAt: start.toISOString(),
            scheduledEndAt: end.toISOString(),
            interviewerIds: ['hr-2'],
          },
          hr2,
        ),
      ).rejects.toThrow('Ứng viên này đã có lịch phỏng vấn "Backend Vòng 1"');

      expect(
        recordedClauses.some((c) => c.params?.candidateUserId === candUser._id),
      ).toBe(true);

      // Cross-company confirmed round -> privacy-preserving message without revealing other company title
      mockQb.getOne = jest.fn(async () => ({
        _id: 'round-secret',
        applicationId: 'app-1',
        companyId: 'comp-1',
        title: 'Secret Internal Round',
        scheduledAt: start,
        scheduledEndAt: end,
        application: { userId: candUser._id },
      }));

      const otherCompanyHr: any = {
        _id: 'hr-other-comp',
        email: 'hr@other.vn',
        role: Role.HR,
        company: { _id: 'comp-2', name: 'Other Corp' },
      };

      let caughtMsg = '';
      try {
        await service.create(
          {
            applicationId: 'app-other-comp',
            title: 'Other Corp Screening',
            scheduledAt: start.toISOString(),
            scheduledEndAt: end.toISOString(),
            interviewerIds: ['hr-other-comp'],
          },
          otherCompanyHr,
        );
      } catch (err: any) {
        caughtMsg = err.message;
      }
      expect(caughtMsg).toContain('nhà tuyển dụng khác');
      expect(caughtMsg).not.toContain('Secret Internal Round');
    });

    it('blocks candidate from confirming overlapping or expired interview rounds', async () => {
      const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const futureEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);
      const pastStart = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const pastEnd = new Date(Date.now() - 60 * 60 * 1000);

      const { service, mockQb } = createServiceHarness([
        {
          _id: 'round-pending-overlap',
          applicationId: 'app-2',
          companyId: 'comp-2',
          title: 'Second Company Interview',
          status: InterviewRoundStatus.PENDING_CONFIRMATION,
          scheduledAt: futureStart,
          scheduledEndAt: futureEnd,
          isOnline: true,
          isDeleted: false,
          application: { userId: candUser._id },
          company: { name: 'Comp 2' },
        },
        {
          _id: 'round-expired',
          applicationId: 'app-3',
          companyId: 'comp-1',
          title: 'Expired Interview',
          status: InterviewRoundStatus.PENDING_CONFIRMATION,
          scheduledAt: pastStart,
          scheduledEndAt: pastEnd,
          isOnline: true,
          isDeleted: false,
          application: { userId: candUser._id },
          company: { name: 'Comp 1' },
        },
      ]);

      await expect(
        service.confirm('round-expired', { action: 'CONFIRM' }, candUser),
      ).rejects.toThrow('Khung giờ phỏng vấn này đã qua');

      mockQb.getOne = jest.fn(async () => ({
        _id: 'round-already-confirmed',
        title: 'First Company Interview',
        scheduledAt: futureStart,
        scheduledEndAt: futureEnd,
      }));

      await expect(
        service.confirm(
          'round-pending-overlap',
          { action: 'CONFIRM' },
          candUser,
        ),
      ).rejects.toThrow('Bạn đã xác nhận lịch phỏng vấn');
    });

    it('checks interviewer conflict when updating interviewerIds via PATCH without time changes and allows adding free HR to live round', async () => {
      const liveStart = new Date(Date.now() - 15 * 60 * 1000);
      const liveEnd = new Date(Date.now() + 45 * 60 * 1000);
      const { service, mockQb, savedParticipants } = createServiceHarness([
        {
          _id: 'round-live-edit',
          applicationId: 'app-1',
          companyId: 'comp-1',
          title: 'Live Technical',
          status: InterviewRoundStatus.IN_PROGRESS,
          scheduledAt: liveStart,
          scheduledEndAt: liveEnd,
          isOnline: true,
          result: InterviewResult.PENDING,
          version: 1,
          isDeleted: false,
          application: { userId: candUser._id },
          participants: [
            {
              _id: 'p-1',
              roundId: 'round-live-edit',
              userId: 'hr-1',
              role: ParticipantRole.INTERVIEWER,
              isDeleted: false,
            },
          ],
        },
      ]);

      // Empty interviewerIds rejected
      await expect(
        service.update('round-live-edit', { interviewerIds: [] }, hrUser),
      ).rejects.toThrow('Cần chọn ít nhất 1 người phỏng vấn');

      // Busy hr-2 rejected even though scheduledAt/scheduledEndAt were not sent
      mockQb.getOne = jest.fn(async () => ({
        _id: 'round-other-hr2',
        applicationId: 'app-9',
        companyId: 'comp-1',
        title: 'HR-2 Busy Round',
        scheduledAt: liveStart,
        scheduledEndAt: liveEnd,
        application: { userId: 'cand-9' },
      }));

      await expect(
        service.update(
          'round-live-edit',
          { interviewerIds: ['hr-1', 'hr-2'] },
          hrUser,
        ),
      ).rejects.toThrow('Người phỏng vấn được chọn đang bận lịch');

      // Free hr-2 allowed even though liveStart is 15 mins in the past (checkPastStartTime=false)
      mockQb.getOne = jest.fn(async () => null);
      await service.update(
        'round-live-edit',
        { interviewerIds: ['hr-1', 'hr-2'] },
        hrUser,
      );
      expect(
        savedParticipants.some(
          (p) =>
            p.roundId === 'round-live-edit' &&
            p.userId === 'hr-2' &&
            p.role === ParticipantRole.INTERVIEWER,
        ),
      ).toBe(true);
    });

    it('rejects terminal applications, invalid interviewers, >8h durations, and >365d horizon; acquires sorted advisory locks', async () => {
      const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
      const validEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);

      const lockQueries: Array<{ sql: string; params: any[] }> = [];
      const userRepoMock: any = {
        find: jest.fn(async () => [
          {
            _id: 'hr-z',
            email: 'hrz@tp.vn',
            name: 'HR Z',
            role: Role.HR,
            company: { _id: 'comp-1' },
            isLocked: false,
          },
          {
            _id: 'hr-a',
            email: 'hra@tp.vn',
            name: 'HR A',
            role: Role.HR,
            company: { _id: 'comp-1' },
            isLocked: false,
          },
        ]),
      };

      const { service, applicationRepo } = createServiceHarness([], {
        userRepo: userRepoMock,
        dataSource: {
          transaction: async (cb: (manager: any) => Promise<any>) => {
            const manager = {
              query: jest.fn(async (sql: string, params: any[]) => {
                lockQueries.push({ sql, params });
                return [];
              }),
              getRepository: (entity: any) => {
                const name = entity?.name;
                if (name === 'User') return userRepoMock;
                if (name === 'InterviewRound') return (service as any).roundRepo;
                if (name === 'InterviewParticipant')
                  return (service as any).participantRepo;
                return (service as any).applicationRepo;
              },
            };
            return cb(manager);
          },
        },
      });

      // Terminal application statuses rejected
      for (const terminalStatus of [
        ApplicationStatus.WITHDRAWN,
        ApplicationStatus.REJECTED,
        ApplicationStatus.SUITABLE,
      ]) {
        applicationRepo.findOne.mockResolvedValueOnce({
          _id: `app-${terminalStatus}`,
          companyId: 'comp-1',
          userId: candUser._id,
          status: terminalStatus,
        });
        await expect(
          service.create(
            {
              applicationId: `app-${terminalStatus}`,
              title: 'Blocked Terminal',
              scheduledAt: futureStart.toISOString(),
              scheduledEndAt: validEnd.toISOString(),
            },
            hrUser,
          ),
        ).rejects.toThrow(BadRequestException);
      }

      // Active application with >8h duration rejected
      applicationRepo.findOne.mockResolvedValue({
        _id: 'app-ok',
        companyId: 'comp-1',
        userId: candUser._id,
        jobId: 'job-1',
        status: ApplicationStatus.REVIEWING,
        job: { _id: 'job-1', name: 'Engineer' },
        company: { _id: 'comp-1', name: 'TalentPulse' },
        user: candUser,
      });

      const tooLongEnd = new Date(futureStart.getTime() + 9 * 60 * 60 * 1000);
      await expect(
        service.create(
          {
            applicationId: 'app-ok',
            title: 'Too Long',
            scheduledAt: futureStart.toISOString(),
            scheduledEndAt: tooLongEnd.toISOString(),
            interviewerIds: ['hr-a'],
          },
          hrUser,
        ),
      ).rejects.toThrow('tối đa là 8 giờ');

      // >365 days in future rejected
      const tooFarStart = new Date(Date.now() + 400 * 24 * 60 * 60 * 1000);
      const tooFarEnd = new Date(tooFarStart.getTime() + 60 * 60 * 1000);
      await expect(
        service.create(
          {
            applicationId: 'app-ok',
            title: 'Too Far',
            scheduledAt: tooFarStart.toISOString(),
            scheduledEndAt: tooFarEnd.toISOString(),
            interviewerIds: ['hr-a'],
          },
          hrUser,
        ),
      ).rejects.toThrow('quá 365 ngày');

      // Cross-company or non-HR interviewer rejected
      userRepoMock.find.mockResolvedValueOnce([
        {
          _id: 'hr-foreign',
          email: 'foreign@other.vn',
          name: 'Foreign HR',
          role: Role.HR,
          company: { _id: 'comp-99' },
          isLocked: false,
        },
      ]);
      await expect(
        service.create(
          {
            applicationId: 'app-ok',
            title: 'Foreign HR Test',
            scheduledAt: futureStart.toISOString(),
            scheduledEndAt: validEnd.toISOString(),
            interviewerIds: ['hr-foreign'],
          },
          hrUser,
        ),
      ).rejects.toThrow('không thuộc công ty');

      // Valid creation acquires sorted advisory locks
      lockQueries.length = 0;
      await service.create(
        {
          applicationId: 'app-ok',
          title: 'Sorted Lock Test',
          scheduledAt: futureStart.toISOString(),
          scheduledEndAt: validEnd.toISOString(),
          interviewerIds: ['hr-z', 'hr-a'],
        },
        hrUser,
      );
      const lockArgs = lockQueries.map((q) => q.params[0]);
      expect(lockArgs).toEqual([
        'interview_app:app-ok',
        `interview_cand:${candUser._id}`,
        'interview_hr:hr-a',
        'interview_hr:hr-z',
      ]);
    });
  });

  describe('InterviewRoomGateway WebSocket join-room gate', () => {
    it('blocks premature join-room over WebSocket with room-access-denied', async () => {
      const futureStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
      const futureEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);
      const interviewsServiceMock: any = {
        findRawByRoomId: jest.fn(async () => ({
          _id: 'r-future',
          roomId: 'room-future',
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: futureStart,
          scheduledEndAt: futureEnd,
          isOnline: true,
        })),
        internalCompleteRoundByRoomId: jest.fn(),
      };

      const gateway = new InterviewRoomGateway(interviewsServiceMock);
      const client: any = {
        id: 'sock-1',
        emit: jest.fn(),
        join: jest.fn(),
        leave: jest.fn(),
        to: jest.fn(() => ({ emit: jest.fn() })),
      };

      const result = await gateway.handleJoinRoom(client, {
        roomId: 'room-future',
        userId: 'cand-1',
        userName: 'Candidate',
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('INTERVIEW_NOT_STARTED');
      expect(client.join).not.toHaveBeenCalled();
      expect(client.emit).toHaveBeenCalledWith(
        'room-access-denied',
        expect.objectContaining({ code: 'INTERVIEW_NOT_STARTED' }),
      );
    });

    it('rejects unauthorized user in join-room when canUserJoinRoom returns allowed=false', async () => {
      const activeStart = new Date(Date.now() - 10 * 60 * 1000);
      const activeEnd = new Date(Date.now() + 50 * 60 * 1000);
      const interviewsServiceMock: any = {
        findRawByRoomId: jest.fn(async () => ({
          _id: 'r-auth',
          roomId: 'room-auth',
          status: InterviewRoundStatus.CONFIRMED,
          scheduledAt: activeStart,
          scheduledEndAt: activeEnd,
          isOnline: true,
        })),
        canUserJoinRoom: jest.fn(async () => ({ allowed: false })),
        internalCompleteRoundByRoomId: jest.fn(),
      };

      const gateway = new InterviewRoomGateway(interviewsServiceMock);
      const client: any = {
        id: 'sock-unauth',
        emit: jest.fn(),
        join: jest.fn(),
        leave: jest.fn(),
        to: jest.fn(() => ({ emit: jest.fn() })),
      };

      const result = await gateway.handleJoinRoom(client, {
        roomId: 'room-auth',
        userId: 'intruder-1',
        userName: 'Stranger',
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('INTERVIEW_FORBIDDEN');
      expect(client.join).not.toHaveBeenCalled();
      expect(client.emit).toHaveBeenCalledWith(
        'room-access-denied',
        expect.objectContaining({ code: 'INTERVIEW_FORBIDDEN' }),
      );
    });

    it('restricts end-room strictly to INTERVIEWER and persists ephemeral chat history until room empties', async () => {
      const activeStart = new Date(Date.now() - 10 * 60 * 1000);
      const activeEnd = new Date(Date.now() + 50 * 60 * 1000);
      const roomBroadcastEmit = jest.fn();
      const serverMock: any = {
        to: jest.fn(() => ({ emit: roomBroadcastEmit })),
      };
      const interviewsServiceMock: any = {
        findRawByRoomId: jest.fn(async () => ({
          _id: 'r-live',
          roomId: 'room-live',
          status: InterviewRoundStatus.IN_PROGRESS,
          scheduledAt: activeStart,
          scheduledEndAt: activeEnd,
          isOnline: true,
        })),
        canUserJoinRoom: jest.fn(async (_round: any, uid: string) => ({
          allowed: true,
          roleInRoom: uid === 'hr-1' ? 'INTERVIEWER' : 'CANDIDATE',
        })),
        internalCompleteRoundByRoomId: jest.fn(async () => ({})),
      };

      const gateway = new InterviewRoomGateway(interviewsServiceMock);
      (gateway as any).server = serverMock;

      const hrClient: any = {
        id: 'sock-hr',
        emit: jest.fn(),
        join: jest.fn(),
        leave: jest.fn(),
        to: jest.fn(() => ({ emit: jest.fn() })),
      };
      const candClient: any = {
        id: 'sock-cand',
        emit: jest.fn(),
        join: jest.fn(),
        leave: jest.fn(),
        to: jest.fn(() => ({ emit: jest.fn() })),
      };

      await gateway.handleJoinRoom(hrClient, {
        roomId: 'room-live',
        userId: 'hr-1',
        userName: 'Minh HR',
        userRole: 'CANDIDATE', // should be overridden authoritatively by INTERVIEWER
      });
      await gateway.handleJoinRoom(candClient, {
        roomId: 'room-live',
        userId: 'cand-1',
        userName: 'Lan Anh',
        userRole: 'INTERVIEWER', // should be overridden authoritatively by CANDIDATE
      });

      // Chat message records senderId & authoritative role
      gateway.handleChatMessage(hrClient, {
        roomId: 'room-live',
        message: 'Chào bạn, mời bạn gửi link portfolio nhé',
        senderName: 'Spoofed',
      });
      expect(roomBroadcastEmit).toHaveBeenCalledWith(
        'chat-message',
        expect.objectContaining({
          senderId: 'hr-1',
          senderName: 'Minh HR',
          senderRole: 'INTERVIEWER',
          message: 'Chào bạn, mời bạn gửi link portfolio nhé',
        }),
      );

      // Reconnecting/late peer with same userId evicts stale sock-cand and never duplicates participants (count stays 2, not 3)
      const lateRoomEmit = jest.fn();
      const lateClient: any = {
        id: 'sock-cand-2',
        emit: jest.fn(),
        join: jest.fn(),
        leave: jest.fn(),
        to: jest.fn(() => ({ emit: lateRoomEmit })),
      };
      const lateJoinRes = await gateway.handleJoinRoom(lateClient, {
        roomId: 'room-live',
        userId: 'cand-1',
        userName: 'Lan Anh',
      });
      expect(lateJoinRes).toEqual({ success: true, participantCount: 2 });
      expect(lateRoomEmit).toHaveBeenCalledWith(
        'user-left',
        expect.objectContaining({ socketId: 'sock-cand', userId: 'cand-1' }),
      );
      expect(lateClient.emit).toHaveBeenCalledWith(
        'room-users',
        expect.objectContaining({
          participants: [expect.objectContaining({ userId: 'hr-1' })],
          chatHistory: expect.arrayContaining([
            expect.objectContaining({ senderId: 'hr-1' }),
          ]),
          serverNow: expect.any(String),
        }),
      );

      // Candidate cannot end room
      const candEndRes = await gateway.handleEndRoom(lateClient, {
        roomId: 'room-live',
      });
      expect(candEndRes).toEqual(
        expect.objectContaining({ success: false, code: 'FORBIDDEN' }),
      );

      // HR can end room and broadcast room-ended
      const hrEndRes = await gateway.handleEndRoom(hrClient, {
        roomId: 'room-live',
      });
      expect(hrEndRes).toEqual({ success: true });
      expect(roomBroadcastEmit).toHaveBeenCalledWith(
        'room-ended',
        expect.objectContaining({ endedBy: 'Minh HR' }),
      );
      expect(interviewsServiceMock.internalCompleteRoundByRoomId).toHaveBeenCalled();

      gateway.handleLeave(hrClient);
      gateway.handleLeave(candClient);
      gateway.handleLeave(lateClient);
    });
  });
});
