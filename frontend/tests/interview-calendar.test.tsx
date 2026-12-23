import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { InterviewCalendarTab } from '../src/pages/employer/tabs/InterviewCalendarTab';
import AppliedJobsPage from '../src/pages/candidate/AppliedJobsPage';
import { employerApi, InterviewRoundItem } from '../src/lib/employerApi';
import { applicationsApi } from '../src/lib/applicationsApi';
import {
  evaluateClientRoomJoinReadiness,
  findCandidateConflictInWindow,
  getMondayOfWeek,
  toLocalDateInputValue,
  validateScheduleWindowClient,
} from '../src/lib/interviewScheduleHelpers';

const mockNavigate = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();

const socketHandlers: Record<string, Array<(...args: any[]) => void>> = {};
const mockSocket = {
  on: vi.fn((event: string, cb: (...args: any[]) => void) => {
    socketHandlers[event] = socketHandlers[event] || [];
    socketHandlers[event].push(cb);
  }),
  off: vi.fn((event: string, cb: (...args: any[]) => void) => {
    socketHandlers[event] = (socketHandlers[event] || []).filter((fn) => fn !== cb);
  }),
  emit: vi.fn(),
  connected: true,
};

let currentUser: any = {
  _id: 'hr-1',
  role: 'HR',
  email: 'hr@talentpulse.vn',
  name: 'Minh HR',
};

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom',
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: currentUser,
    accessToken: 'token-123',
    status: 'authenticated',
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    info: mockToastInfo,
  }),
}));

vi.mock('../src/lib/socket', () => ({
  getNotificationSocket: () => mockSocket,
}));

vi.mock('../src/components/layout/Header', () => ({
  default: () => <div data-testid="mock-header" />,
}));

vi.mock('../src/components/layout/Footer', () => ({
  default: () => <div data-testid="mock-footer" />,
}));

vi.mock('../src/lib/cvApi', () => ({
  userCvApi: { findAll: vi.fn(async () => []) },
  onlineCvApi: { findAll: vi.fn(async () => []) },
}));

describe('Interview Scheduling Calendar, Time Gates & Reschedule Flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    Object.keys(socketHandlers).forEach((k) => {
      delete socketHandlers[k];
    });
    currentUser = {
      _id: 'hr-1',
      role: 'HR',
      email: 'hr@talentpulse.vn',
      name: 'Minh HR',
    };
  });

  it('computes local YYYY-MM-DD cleanly without UTC day shift', () => {
    // 00:15 local time should still stay on the same local calendar day
    const localMidnight = new Date(2026, 11, 10, 0, 15, 0);
    expect(toLocalDateInputValue(localMidnight)).toBe('2026-12-10');

    const monday = getMondayOfWeek(localMidnight);
    expect(toLocalDateInputValue(monday)).toBe('2026-12-07');
  });

  it('blocks premature client join readiness when confirmed before scheduledAt', () => {
    const start = new Date('2026-12-10T11:00:00');
    const end = new Date('2026-12-10T12:00:00');
    const before = new Date('2026-12-10T10:30:00');

    const check = evaluateClientRoomJoinReadiness(
      {
        status: 'CONFIRMED',
        scheduledAt: start.toISOString(),
        scheduledEndAt: end.toISOString(),
        isOnline: true,
      },
      before,
    );
    expect(check.ready).toBe(false);
    expect(check.code).toBe('INTERVIEW_NOT_STARTED');
    expect(check.message).toContain('Chưa đến giờ phỏng vấn');

    const during = new Date('2026-12-10T11:15:00');
    expect(
      evaluateClientRoomJoinReadiness(
        {
          status: 'CONFIRMED',
          scheduledAt: start.toISOString(),
          scheduledEndAt: end.toISOString(),
          isOnline: true,
        },
        during,
      ).ready,
    ).toBe(true);
  });

  it('contains scheduled card strictly inside its day square, prefills clicked date cleanly, and prompts reschedule on premature HR action', async () => {
    const todayMonday = getMondayOfWeek(new Date());
    const thursday = new Date(todayMonday);
    thursday.setDate(todayMonday.getDate() + 3);
    thursday.setHours(11, 0, 0, 0);
    const thursdayEnd = new Date(thursday.getTime() + 60 * 60 * 1000);
    // Shift 1 week forward so scheduledAt is guaranteed in the future
    const futureThursday = new Date(thursday.getTime() + 7 * 24 * 60 * 60 * 1000);
    const futureThursdayEnd = new Date(futureThursday.getTime() + 60 * 60 * 1000);
    // Keep same week Thursday at 23:00 or click future day after navigating next week
    const thursdayDateStr = toLocalDateInputValue(thursday);

    const sampleRound: InterviewRoundItem = {
      _id: 'round-1',
      applicationId: 'app-1',
      companyId: 'comp-1',
      roundNumber: 1,
      title:
        'Phòng vấn chuyên môn - Nguyễn Văn Talent (Candidate Premium) (Senior Fullstack Engineer)',
      roundType: 'TECHNICAL',
      status: 'CONFIRMED',
      scheduledAt: thursday.toISOString(),
      scheduledEndAt: thursdayEnd.toISOString(),
      durationMinutes: 60,
      roomId: 'room-tp-100',
      isOnline: true,
      result: 'PENDING',
      version: 1,
      application: {
        _id: 'app-1',
        status: 'INTERVIEWING',
        job: { _id: 'job-1', name: 'Senior Fullstack Engineer (NestJS / React)' },
        user: {
          _id: 'cand-1',
          name: 'Nguyễn Văn Talent (Candidate Premium)',
          email: 'talent@talentpulse.vn',
        },
      },
    };

    vi.spyOn(employerApi, 'getCalendarInterviews').mockResolvedValue([sampleRound]);
    vi.spyOn(employerApi, 'getApplicationsByCompany').mockResolvedValue({
      result: [],
    } as any);
    vi.spyOn(employerApi, 'sendOnlineInterviewInvite').mockRejectedValue(
      new Error(
        'Chưa đến giờ phỏng vấn. Phòng phỏng vấn chỉ mở đúng khung giờ 11:00 - 12:00.',
      ),
    );
    const getRoomSpy = vi
      .spyOn(employerApi, 'getInterviewRoom')
      .mockRejectedValue(
        new Error('Chưa đến giờ phỏng vấn. Phòng phỏng vấn chỉ mở đúng giờ hẹn.'),
      );
    const rescheduleSpy = vi
      .spyOn(employerApi, 'rescheduleInterviewRound')
      .mockResolvedValue({
        ...sampleRound,
        status: 'PENDING_CONFIRMATION',
        scheduledAt: futureThursday.toISOString(),
        scheduledEndAt: futureThursdayEnd.toISOString(),
      });

    render(
      <MemoryRouter>
        <InterviewCalendarTab
          company={{ _id: 'comp-1', name: 'TalentPulse Corp' }}
          hasCompany={true}
          accessToken="token-123"
        />
      </MemoryRouter>,
    );

    // 1. Card must be rendered strictly inside Thursday's cell with min-w-0 & overflow-hidden
    const card = await screen.findByTestId('interview-card-round-1');
    const thursdayCell = screen.getByTestId(`calendar-cell-${thursdayDateStr}-11:00`);
    expect(thursdayCell.contains(card)).toBe(true);
    expect(thursdayCell.className).toContain('min-w-0');
    expect(thursdayCell.className).toContain('overflow-hidden');
    expect(card.className).toContain('min-w-0');
    expect(card.className).toContain('overflow-hidden');

    // Adjacent Wednesday cell on the same hour must NOT contain the card
    const wednesday = new Date(thursday);
    wednesday.setDate(thursday.getDate() - 1);
    const wedCell = screen.getByTestId(
      `calendar-cell-${toLocalDateInputValue(wednesday)}-11:00`,
    );
    expect(wedCell.contains(card)).toBe(false);

    // Clicking empty cell on Wednesday prefills Wednesday's exact local date
    fireEvent.click(wedCell);
    const dateInput = await screen.findByDisplayValue(
      toLocalDateInputValue(wednesday),
    );
    expect(dateInput).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    // 2. Click card -> Click "Vào phòng phỏng vấn" prematurely -> shows error + "Bạn có muốn đổi lịch phỏng vấn cho ứng viên không?"
    fireEvent.click(card);
    fireEvent.click(screen.getByRole('button', { name: /Vào phòng phỏng vấn/i }));

    await waitFor(() => {
      expect(getRoomSpy).toHaveBeenCalledWith('room-tp-100', 'token-123');
      expect(mockToastError).toHaveBeenCalledWith(
        expect.stringContaining('Chưa đến giờ phỏng vấn'),
      );
      expect(
        screen.getByText(/Bạn có muốn đổi lịch phỏng vấn cho ứng viên không\?/i),
      ).toBeTruthy();
    });
    expect(mockNavigate).not.toHaveBeenCalled();

    // 3. Click "Gửi lời mời trực tuyến ngay" prematurely -> also shows error + reschedule prompt
    fireEvent.click(
      screen.getByRole('button', { name: /Gửi lời mời trực tuyến ngay/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Bạn có muốn đổi lịch phỏng vấn cho ứng viên không\?/i),
      ).toBeTruthy();
    });

    // 4. Accept "Có, đổi lịch ngay" -> submit reschedule -> calls API & sends realtime notification notice
    fireEvent.click(screen.getByRole('button', { name: /Có, đổi lịch ngay/i }));
    const futureDateInput = screen.getByDisplayValue(thursdayDateStr);
    fireEvent.change(futureDateInput, {
      target: { value: toLocalDateInputValue(futureThursday) },
    });
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận đổi lịch/i }));

    await waitFor(() => {
      expect(rescheduleSpy).toHaveBeenCalledTimes(1);
      expect(mockToastSuccess).toHaveBeenCalledWith(
        expect.stringContaining('chờ ứng viên xác nhận lại'),
      );
    });
  });

  it('keeps Candidate out of room before scheduled time and updates realtime when HR reschedules', async () => {
    currentUser = {
      _id: 'cand-1',
      role: 'USER',
      email: 'talent@talentpulse.vn',
      name: 'Nguyễn Văn Talent',
    };

    const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const futureEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);

    const confirmedRound: InterviewRoundItem = {
      _id: 'round-cand-1',
      applicationId: 'app-cand-1',
      companyId: 'comp-1',
      roundNumber: 1,
      title: 'Phỏng vấn Frontend',
      roundType: 'TECHNICAL',
      status: 'CONFIRMED',
      scheduledAt: futureStart.toISOString(),
      scheduledEndAt: futureEnd.toISOString(),
      durationMinutes: 60,
      roomId: 'room-cand-1',
      isOnline: true,
      result: 'PENDING',
      version: 1,
    };

    vi.spyOn(applicationsApi, 'mine').mockResolvedValue([
      {
        _id: 'app-cand-1',
        status: 'INTERVIEWING',
        createdAt: new Date().toISOString(),
        jobId: { _id: 'job-1', name: 'Frontend Developer' },
        companyId: { _id: 'comp-1', name: 'TalentPulse Corp' },
      },
    ] as any);

    const getInterviewsSpy = vi
      .spyOn(employerApi, 'getInterviews')
      .mockResolvedValueOnce([confirmedRound])
      .mockResolvedValueOnce([
        {
          ...confirmedRound,
          status: 'PENDING_CONFIRMATION',
          scheduledAt: new Date(futureStart.getTime() + 48 * 60 * 60 * 1000).toISOString(),
          scheduledEndAt: new Date(futureEnd.getTime() + 48 * 60 * 60 * 1000).toISOString(),
        },
      ]);

    render(
      <MemoryRouter>
        <AppliedJobsPage />
      </MemoryRouter>,
    );

    const joinBtn = await screen.findByRole('button', {
      name: /Vào phòng phỏng vấn/i,
    });
    fireEvent.click(joinBtn);

    expect(mockToastError).toHaveBeenCalledWith(
      'Chưa thể vào phòng phỏng vấn',
      expect.stringContaining('Chưa đến giờ phỏng vấn'),
    );
    expect(mockNavigate).not.toHaveBeenCalled();

    // Simulate realtime socket 'interview:updated' from HR reschedule
    const syncCallbacks = socketHandlers['interview:updated'] || [];
    expect(syncCallbacks.length).toBeGreaterThan(0);
    syncCallbacks.forEach((cb) => cb({ action: 'RESCHEDULED' }));

    await waitFor(() => {
      expect(getInterviewsSpy).toHaveBeenCalledTimes(2);
      expect(screen.getByText('Chờ bạn xác nhận')).toBeTruthy();
      expect(
        screen.getByRole('button', { name: /Đồng ý tham gia/i }),
      ).toBeTruthy();
    });
  });

  it('supports Online/Offline switch with address autofill, external meeting link, 90m quick duration, roundNumber auto-suggest, and HR interviewers', async () => {
    const todayMonday = getMondayOfWeek(new Date());
    const friday = new Date(todayMonday);
    friday.setDate(todayMonday.getDate() + 4);
    friday.setHours(14, 0, 0, 0);
    const fridayEnd = new Date(friday.getTime() + 60 * 60 * 1000);

    const existingRound: InterviewRoundItem = {
      _id: 'round-live-1',
      applicationId: 'app-1',
      companyId: 'comp-1',
      roundNumber: 1,
      title: 'Phỏng vấn Sàng lọc',
      roundType: 'HR',
      status: 'IN_PROGRESS',
      scheduledAt: friday.toISOString(),
      scheduledEndAt: fridayEnd.toISOString(),
      durationMinutes: 60,
      roomId: 'room-101',
      isOnline: true,
      result: 'PENDING',
      version: 1,
      application: {
        _id: 'app-1',
        status: 'INTERVIEWING',
        job: { _id: 'job-1', name: 'Backend Dev' },
        user: { _id: 'cand-1', name: 'Trần Văn Minh', email: 'minh@tp.vn' },
      },
    };

    vi.spyOn(employerApi, 'getCalendarInterviews').mockResolvedValue([existingRound]);
    vi.spyOn(employerApi, 'getApplicationsByCompany').mockResolvedValue({
      result: [
        {
          _id: 'app-1',
          status: 'INTERVIEWING',
          userId: { _id: 'cand-1', name: 'Trần Văn Minh', email: 'minh@tp.vn' },
          jobId: { _id: 'job-1', name: 'Backend Dev' },
        },
      ],
    } as any);
    vi.spyOn(employerApi, 'getCompanyHrs').mockResolvedValue([
      { _id: 'hr-1', name: 'Minh HR', email: 'hr@talentpulse.vn', role: 'HR', createdAt: '' },
      { _id: 'hr-2', name: 'Lan HR', email: 'lan@talentpulse.vn', role: 'HR', createdAt: '' },
    ]);
    vi.spyOn(employerApi, 'getInterviews').mockResolvedValue([existingRound]);
    const createSpy = vi
      .spyOn(employerApi, 'createInterviewRound')
      .mockResolvedValue({ ...existingRound, _id: 'round-2', roundNumber: 2, isOnline: false });

    render(
      <MemoryRouter>
        <InterviewCalendarTab
          company={{
            _id: 'comp-1',
            name: 'TalentPulse Corp',
            address: 'Tòa nhà Landmark 81, Bình Thạnh, TP.HCM',
          }}
          hasCompany={true}
          accessToken="token-123"
        />
      </MemoryRouter>,
    );

    // IN_PROGRESS card must say "Đang diễn ra", never "Trực tiếp"
    const liveCard = await screen.findByTestId('interview-card-round-live-1');
    expect(liveCard.textContent).toContain('Đang diễn ra');
    expect(liveCard.textContent).toContain('Online');

    // Mode filter hides online card when filtering Offline
    fireEvent.click(screen.getByRole('button', { name: /^Trực tiếp$/i }));
    expect(screen.queryByTestId('interview-card-round-live-1')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Tất cả hình thức/i }));
    expect(screen.getByTestId('interview-card-round-live-1')).toBeTruthy();

    // Open Create Modal
    fireEvent.click(screen.getByRole('button', { name: /Lên lịch phỏng vấn mới/i }));

    // Select candidate -> auto suggests roundNumber = 2
    const candidateSelect = await screen.findByLabelText('Chọn ứng viên');
    await waitFor(() => {
      expect(
        candidateSelect.querySelector('option[value="app-1"]'),
      ).toBeTruthy();
    });
    fireEvent.change(candidateSelect, { target: { value: 'app-1' } });

    await waitFor(() => {
      const roundNumInput = document.querySelector(
        'input[type="number"][min="1"][max="20"]',
      ) as HTMLInputElement;
      expect(roundNumInput.value).toBe('2');
    });

    // Pick future date and 90p quick duration
    const futureDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const futureDateStr = toLocalDateInputValue(futureDate);
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: futureDateStr } });
    fireEvent.click(screen.getByRole('button', { name: '90p' }));

    // Verify Online external link selection then switch to Offline
    fireEvent.click(screen.getByLabelText(/Link họp ngoài/i));
    const urlInput = screen.getByPlaceholderText(/meet\.google\.com/i) as HTMLInputElement;
    fireEvent.change(urlInput, {
      target: { value: 'https://meet.google.com/abc-defg-hij' },
    });

    // Switch to Phỏng vấn trực tiếp -> auto-fills company address & clears online text
    fireEvent.click(screen.getByRole('button', { name: /Phỏng vấn trực tiếp/i }));
    const addressInput = screen.getByDisplayValue(
      'Tòa nhà Landmark 81, Bình Thạnh, TP.HCM',
    ) as HTMLInputElement;
    expect(addressInput).toBeTruthy();

    // Assign second interviewer Lan HR
    const lanCheckbox = await screen.findByLabelText('Lan HR');
    fireEvent.click(lanCheckbox);

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận tạo lịch/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      const payload = createSpy.mock.calls[0][0];
      expect(payload.applicationId).toBe('app-1');
      expect(payload.roundNumber).toBe(2);
      expect(payload.isOnline).toBe(false);
      expect(payload.location).toBe('Tòa nhà Landmark 81, Bình Thạnh, TP.HCM');
      expect(payload.meetingLink).toBeUndefined();
      expect(payload.interviewerIds).toEqual(expect.arrayContaining(['hr-1', 'hr-2']));
      const diffMins =
        (new Date(payload.scheduledEndAt).getTime() -
          new Date(payload.scheduledAt).getTime()) /
        60000;
      expect(diffMins).toBe(90);
    });
  });

  it('submits HR interview evaluation (PASSED, score, interviewerFeedback) and quick-finalizes application', async () => {
    const todayMonday = getMondayOfWeek(new Date());
    const tuesday = new Date(todayMonday);
    tuesday.setDate(todayMonday.getDate() + 1);
    tuesday.setHours(10, 0, 0, 0);
    const tuesdayEnd = new Date(tuesday.getTime() + 60 * 60 * 1000);

    const completedRound: InterviewRoundItem = {
      _id: 'round-eval-1',
      applicationId: 'app-eval-1',
      companyId: 'comp-1',
      roundNumber: 1,
      title: 'Phỏng vấn Trực tiếp Kỹ thuật',
      roundType: 'TECHNICAL',
      status: 'COMPLETED',
      scheduledAt: tuesday.toISOString(),
      scheduledEndAt: tuesdayEnd.toISOString(),
      durationMinutes: 60,
      roomId: 'room-eval-1',
      isOnline: false,
      location: 'Phòng A2, Tầng 3',
      result: 'PENDING',
      version: 1,
      application: {
        _id: 'app-eval-1',
        status: 'INTERVIEWING',
        job: { _id: 'job-1', name: 'Fullstack Dev' },
        user: { _id: 'cand-1', name: 'Lê Hoàng Nam', email: 'nam@tp.vn' },
      },
    };

    vi.spyOn(employerApi, 'getCalendarInterviews').mockResolvedValue([completedRound]);
    const updateSpy = vi
      .spyOn(employerApi, 'updateInterviewRound')
      .mockResolvedValue({
        ...completedRound,
        result: 'PASSED',
        score: 90,
        interviewerFeedback: 'Giao tiếp tốt, nắm vững kiến thức.',
        version: 2,
      });
    const statusSpy = vi
      .spyOn(employerApi, 'updateApplicationStatus')
      .mockResolvedValue({} as any);

    render(
      <MemoryRouter>
        <InterviewCalendarTab
          company={{ _id: 'comp-1', name: 'TalentPulse Corp' }}
          hasCompany={true}
          accessToken="token-123"
        />
      </MemoryRouter>,
    );

    const card = await screen.findByTestId('interview-card-round-eval-1');
    fireEvent.click(card);

    expect(screen.getByText(/Đánh giá kết quả phỏng vấn/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Đạt yêu cầu' }));

    const scoreInput = screen.getByPlaceholderText('VD: 85');
    fireEvent.change(scoreInput, { target: { value: '90' } });

    const feedbackTextarea = screen.getByPlaceholderText(
      /Nhận xét năng lực chuyên môn/i,
    );
    fireEvent.change(feedbackTextarea, {
      target: { value: 'Giao tiếp tốt, nắm vững kiến thức.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Lưu đánh giá/i }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        'round-eval-1',
        expect.objectContaining({
          result: 'PASSED',
          score: 90,
          interviewerFeedback: 'Giao tiếp tốt, nắm vững kiến thức.',
        }),
        'token-123',
      );
    });

    const finalizeSuitableBtn = await screen.findByRole('button', {
      name: /Chốt hồ sơ Phù hợp/i,
    });
    fireEvent.click(finalizeSuitableBtn);

    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith(
        'app-eval-1',
        'SUITABLE',
        'token-123',
        { note: 'Giao tiếp tốt, nắm vững kiến thức.' },
      );
    });
  });

  it('displays offline address + Google Maps, external meeting link, notes and feedback cleanly on Candidate AppliedJobsPage', async () => {
    currentUser = {
      _id: 'cand-1',
      role: 'USER',
      email: 'talent@talentpulse.vn',
      name: 'Nguyễn Văn Talent',
    };

    const futureStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const futureEnd = new Date(futureStart.getTime() + 45 * 60 * 1000);
    const pastStart = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const pastEnd = new Date(pastStart.getTime() + 60 * 60 * 1000);

    vi.spyOn(applicationsApi, 'mine').mockResolvedValue([
      {
        _id: 'app-cand-full',
        status: 'INTERVIEWING',
        createdAt: new Date().toISOString(),
        jobId: { _id: 'job-1', name: 'Backend Engineer' },
        companyId: { _id: 'comp-1', name: 'TalentPulse Corp' },
      },
    ] as any);

    vi.spyOn(employerApi, 'getInterviews').mockResolvedValue([
      {
        _id: 'iv-offline',
        applicationId: 'app-cand-full',
        companyId: 'comp-1',
        roundNumber: 1,
        title: 'Vòng 1 Trực tiếp',
        roundType: 'TECHNICAL',
        status: 'CONFIRMED',
        scheduledAt: futureStart.toISOString(),
        scheduledEndAt: futureEnd.toISOString(),
        durationMinutes: 45,
        roomId: 'room-off-1',
        isOnline: false,
        location: '123 Nguyễn Huệ, Q.1, TP.HCM',
        notes: 'Mang theo laptop cá nhân',
        result: 'PENDING',
        version: 1,
      },
      {
        _id: 'iv-external',
        applicationId: 'app-cand-full',
        companyId: 'comp-1',
        roundNumber: 2,
        title: 'Vòng 2 Google Meet',
        roundType: 'CULTURE',
        status: 'CONFIRMED',
        scheduledAt: futureStart.toISOString(),
        scheduledEndAt: futureEnd.toISOString(),
        durationMinutes: 30,
        roomId: 'room-ext-2',
        meetingLink: 'https://meet.google.com/abc-defg-hij',
        isOnline: true,
        result: 'PENDING',
        version: 1,
      },
      {
        _id: 'iv-done',
        applicationId: 'app-cand-full',
        companyId: 'comp-1',
        roundNumber: 0,
        title: 'Vòng Sàng lọc Đã Xong',
        roundType: 'HR',
        status: 'COMPLETED',
        scheduledAt: pastStart.toISOString(),
        scheduledEndAt: pastEnd.toISOString(),
        durationMinutes: 30,
        roomId: 'room-done-0',
        isOnline: false,
        location: 'Văn phòng Q.1',
        result: 'PASSED',
        score: 92,
        interviewerFeedback: 'Rất phù hợp với định hướng team.',
        version: 2,
      },
    ]);

    render(
      <MemoryRouter>
        <AppliedJobsPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Xác nhận phỏng vấn trực tiếp/i),
    ).toBeTruthy();
    expect(screen.getAllByText(/123 Nguyễn Huệ, Q\.1, TP\.HCM/).length).toBeGreaterThan(0);
    expect(screen.getByText('Mang theo laptop cá nhân')).toBeTruthy();

    const mapsLink = screen.getByRole('link', {
      name: /Xem bản đồ Google Maps/i,
    }) as HTMLAnchorElement;
    expect(mapsLink.href).toContain('google.com/maps/search/?api=1');

    const extMeetingLink = screen.getByRole('link', {
      name: /Mở cuộc họp trực tuyến/i,
    }) as HTMLAnchorElement;
    expect(extMeetingLink.href).toBe('https://meet.google.com/abc-defg-hij');

    expect(screen.getByText('Điểm: 92/100')).toBeTruthy();
    expect(
      screen.getByText(/Rất phù hợp với định hướng team\./),
    ).toBeTruthy();
  });

  it('allows easy scheduling in occupied slots, caps visible cards at 2 with +Xem thêm modal, filters by HR, and auto-picks a free HR when current HR is busy', async () => {
    const todayMonday = getMondayOfWeek(new Date());
    const saturday = new Date(todayMonday);
    saturday.setDate(todayMonday.getDate() + 5);
    saturday.setHours(14, 0, 0, 0);
    const saturdayEnd = new Date(saturday.getTime() + 60 * 60 * 1000);
    const satStr = toLocalDateInputValue(saturday);

    const makeParallelRound = (
      id: string,
      title: string,
      hrId: string,
      hrName: string,
      candName: string,
    ): InterviewRoundItem => ({
      _id: id,
      applicationId: `app-${id}`,
      companyId: 'comp-1',
      roundNumber: 1,
      title,
      roundType: 'TECHNICAL',
      status: 'CONFIRMED',
      scheduledAt: saturday.toISOString(),
      scheduledEndAt: saturdayEnd.toISOString(),
      durationMinutes: 60,
      roomId: `room-${id}`,
      isOnline: true,
      result: 'PENDING',
      version: 1,
      application: {
        _id: `app-${id}`,
        status: 'INTERVIEWING',
        job: { _id: 'job-1', name: 'Backend Dev' },
        user: { _id: `cand-${id}`, name: candName, email: `${id}@tp.vn` },
      },
      participants: [
        {
          _id: `part-${id}`,
          roundId: id,
          userId: hrId,
          role: 'INTERVIEWER',
          user: { _id: hrId, name: hrName, email: `${hrId}@tp.vn` },
        },
      ],
    });

    const parallelRounds = [
      makeParallelRound('p-1', 'Phỏng vấn React #1', 'hr-1', 'Minh HR', 'Ứng viên A'),
      makeParallelRound('p-2', 'Phỏng vấn NodeJS #2', 'hr-2', 'Lan HR', 'Ứng viên B'),
      makeParallelRound('p-3', 'Phỏng vấn QA #3', 'hr-3', 'Hùng HR', 'Ứng viên C'),
    ];

    vi.spyOn(employerApi, 'getCalendarInterviews').mockResolvedValue(parallelRounds);
    vi.spyOn(employerApi, 'getCompanyHrs').mockResolvedValue([
      { _id: 'hr-1', name: 'Minh HR', email: 'hr@talentpulse.vn', role: 'HR', createdAt: '' },
      { _id: 'hr-2', name: 'Lan HR', email: 'lan@talentpulse.vn', role: 'HR', createdAt: '' },
      { _id: 'hr-3', name: 'Hùng HR', email: 'hung@talentpulse.vn', role: 'HR', createdAt: '' },
      { _id: 'hr-4', name: 'Ngọc HR', email: 'ngoc@talentpulse.vn', role: 'HR', createdAt: '' },
    ]);
    vi.spyOn(employerApi, 'getApplicationsByCompany').mockResolvedValue({
      result: [],
    } as any);

    render(
      <MemoryRouter>
        <InterviewCalendarTab
          company={{ _id: 'comp-1', name: 'TalentPulse Corp' }}
          hasCompany={true}
          accessToken="token-123"
        />
      </MemoryRouter>,
    );

    const satCell = await screen.findByTestId(`calendar-cell-${satStr}-14:00`);
    expect(satCell).toBeTruthy();

    // Displays up to 2 cards directly + "+Xem thêm (1)" button + "Thêm lịch" button
    expect(screen.getByTestId('interview-card-p-1')).toBeTruthy();
    expect(screen.getByTestId('interview-card-p-2')).toBeTruthy();
    expect(screen.queryByTestId('interview-card-p-3')).toBeNull();

    const showMoreBtn = screen.getByRole('button', { name: /\+Xem thêm \(1\)/i });
    const addSlotBtn = screen.getByTestId(`add-slot-btn-${satStr}-14:00`);
    expect(satCell.contains(addSlotBtn)).toBe(true);

    // Clicking "+Xem thêm (1)" opens Slot Overview Modal with all 3 parallel interviews
    fireEvent.click(showMoreBtn);
    expect(screen.getByText('Lịch phỏng vấn lúc 14:00')).toBeTruthy();
    expect(screen.getByText('Phỏng vấn QA #3')).toBeTruthy();

    // Clicking "Thêm lịch khung giờ này" opens Schedule Modal where busy HRs show badge & free HR (Ngọc HR) is pre-selected
    fireEvent.click(screen.getByRole('button', { name: /Thêm lịch khung giờ này/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Đang bận giờ này').length).toBe(3);
      const ngocCheckbox = screen.getByLabelText('Ngọc HR') as HTMLInputElement;
      expect(ngocCheckbox.checked).toBe(true);
      const minhCheckbox = screen.getByLabelText(/Minh HR/i) as HTMLInputElement;
      expect(minhCheckbox.checked).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    // Test HR filter dropdown: filter by "Lịch của tôi" (hr-1 -> only p-1)
    const hrFilterSelect = screen.getByLabelText('Lọc theo người phỏng vấn') as HTMLSelectElement;
    fireEvent.change(hrFilterSelect, { target: { value: 'MINE' } });
    expect(screen.getByTestId('interview-card-p-1')).toBeTruthy();
    expect(screen.queryByTestId('interview-card-p-2')).toBeNull();

    // Reset filter to ALL -> cards return
    fireEvent.change(hrFilterSelect, { target: { value: 'ALL' } });
    expect(screen.getByTestId('interview-card-p-2')).toBeTruthy();
  });

  it('validates schedule time bounds, filters terminal candidates, flags candidate overlap across jobs, and checks off-week dates', async () => {
    const now = new Date('2026-12-24T09:00:00');
    // Overnight / end <= start rejected
    expect(
      validateScheduleWindowClient(
        new Date('2026-12-25T23:30:00'),
        new Date('2026-12-25T00:30:00'),
        now,
      ),
    ).toContain('sau thời gian bắt đầu');
    // Over 8h rejected
    expect(
      validateScheduleWindowClient(
        new Date('2026-12-25T08:00:00'),
        new Date('2026-12-25T17:00:00'),
        now,
      ),
    ).toContain('tối đa là 8 giờ');
    // Valid 2h slot accepted
    expect(
      validateScheduleWindowClient(
        new Date('2026-12-25T09:00:00'),
        new Date('2026-12-25T11:00:00'),
        now,
      ),
    ).toBeNull();

    // Candidate conflict helper detects same userId on different job when overlapping, allows touching boundary
    const existingApp1Round: InterviewRoundItem = {
      _id: 'r-cand-busy',
      applicationId: 'app-1',
      companyId: 'comp-1',
      roundNumber: 1,
      title: 'Phỏng vấn Backend V1',
      roundType: 'TECHNICAL',
      status: 'CONFIRMED',
      scheduledAt: '2026-12-26T09:00:00',
      scheduledEndAt: '2026-12-26T10:00:00',
      durationMinutes: 60,
      roomId: 'room-cb-1',
      isOnline: true,
      result: 'PENDING',
      version: 1,
      application: {
        _id: 'app-1',
        status: 'INTERVIEWING',
        job: { _id: 'job-1', name: 'Backend Dev' },
        user: { _id: 'cand-1', name: 'Nguyễn Văn A', email: 'a@tp.vn' },
      },
    };
    expect(
      findCandidateConflictInWindow(
        [existingApp1Round],
        { applicationId: 'app-2', candidateUserId: 'cand-1' },
        new Date('2026-12-26T09:30:00'),
        new Date('2026-12-26T10:30:00'),
      )?.reason,
    ).toContain('Phỏng vấn Backend V1');
    expect(
      findCandidateConflictInWindow(
        [existingApp1Round],
        { applicationId: 'app-2', candidateUserId: 'cand-1' },
        new Date('2026-12-26T10:00:00'),
        new Date('2026-12-26T11:00:00'),
      ),
    ).toBeNull();

    // UI flow: off-week date fetch + terminal candidate exclusion + inline candidate conflict alert blocks submit
    const nextWeekDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000);
    nextWeekDate.setHours(10, 0, 0, 0);
    const nextWeekEnd = new Date(nextWeekDate.getTime() + 60 * 60 * 1000);
    const nextWeekStr = toLocalDateInputValue(nextWeekDate);

    const offWeekConflictRound: InterviewRoundItem = {
      ...existingApp1Round,
      _id: 'r-offweek',
      scheduledAt: nextWeekDate.toISOString(),
      scheduledEndAt: nextWeekEnd.toISOString(),
      participants: [
        {
          _id: 'part-off-1',
          roundId: 'r-offweek',
          userId: 'hr-1',
          role: 'INTERVIEWER',
          user: { _id: 'hr-1', name: 'Minh HR', email: 'hr@talentpulse.vn' },
        },
      ],
    };

    vi.spyOn(employerApi, 'getCalendarInterviews').mockImplementation(
      async (params) => {
        if (
          params.startDate &&
          toLocalDateInputValue(params.startDate) === nextWeekStr
        ) {
          return [offWeekConflictRound];
        }
        return [];
      },
    );
    vi.spyOn(employerApi, 'getCompanyHrs').mockResolvedValue([
      { _id: 'hr-1', name: 'Minh HR', email: 'hr@talentpulse.vn', role: 'HR', createdAt: '' },
      { _id: 'hr-2', name: 'Lan HR', email: 'lan@talentpulse.vn', role: 'HR', createdAt: '' },
    ]);
    vi.spyOn(employerApi, 'getApplicationsByCompany').mockResolvedValue({
      result: [
        {
          _id: 'app-2',
          status: 'REVIEWING',
          userId: { _id: 'cand-1', name: 'Nguyễn Văn A', email: 'a@tp.vn' },
          jobId: { _id: 'job-2', name: 'Fullstack Dev' },
        },
        {
          _id: 'app-suitable',
          status: 'SUITABLE',
          userId: { _id: 'cand-2', name: 'Trần Văn B', email: 'b@tp.vn' },
          jobId: { _id: 'job-2', name: 'Fullstack Dev' },
        },
      ],
    } as any);
    const createSpy = vi.spyOn(employerApi, 'createInterviewRound');

    render(
      <MemoryRouter>
        <InterviewCalendarTab
          company={{ _id: 'comp-1', name: 'TalentPulse Corp' }}
          hasCompany={true}
          accessToken="token-123"
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Lên lịch phỏng vấn mới/i }));

    const candidateSelect = await screen.findByLabelText('Chọn ứng viên');
    await waitFor(() => {
      expect(candidateSelect.querySelector('option[value="app-2"]')).toBeTruthy();
      expect(candidateSelect.querySelector('option[value="app-suitable"]')).toBeNull();
    });

    fireEvent.change(candidateSelect, { target: { value: 'app-2' } });
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: nextWeekStr } });
    const timeInputs = document.querySelectorAll('input[type="time"]');
    fireEvent.change(timeInputs[0], { target: { value: '10:00' } });
    fireEvent.change(timeInputs[1], { target: { value: '11:00' } });

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Phỏng vấn Backend V1');
      expect(screen.getByText('Đang bận giờ này')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Xác nhận tạo lịch/i }));
    expect(createSpy).not.toHaveBeenCalled();
  });
});
