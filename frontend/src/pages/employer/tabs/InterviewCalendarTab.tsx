import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Award,
  Calendar as CalendarIcon,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Plus,
  Clock,
  Video,
  MapPin,
  User,
  Users,
  CheckCircle2,
  Send,
  RefreshCw,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  employerApi,
  HrMember,
  InterviewResult,
  InterviewRoundItem,
  ApplicationItem,
} from '../../../lib/employerApi';
import { useAuth } from '../../../auth/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { useNavigate } from 'react-router-dom';
import { getNotificationSocket } from '../../../lib/socket';
import {
  addMinutesToTimeString,
  buildGoogleMapsUrl,
  DEFAULT_ONLINE_EXTERNAL_LABEL,
  DEFAULT_ONLINE_INTERNAL_LABEL,
  findBusyInterviewersInWindow,
  findCandidateConflictInWindow,
  formatInterviewerSummary,
  formatVietnamShortDateTime,
  getMondayOfWeek,
  getRoundCandidateUserId,
  getRoundInterviewerIds,
  isDefaultOnlineLocationText,
  isExternalMeetingUrl,
  mergeRoundsById,
  toLocalDateInputValue,
  toLocalTimeInputValue,
  validateScheduleWindowClient,
} from '../../../lib/interviewScheduleHelpers';
import {
  DurationQuickBar,
  InterviewModeFields,
  InterviewerPicker,
  OnlineChannelType,
} from '../../../components/interviews/InterviewScheduleFields';
import { CompanyRequiredGate } from '../components/CompanyRequiredGate';

interface InterviewCalendarTabProps {
  company: any;
  hasCompany: boolean;
  accessToken: string;
  scheduleApplicationId?: string | null;
  openScheduleModal?: boolean;
  onScheduleIntentConsumed?: () => void;
  onNavigateTab?: (tab: string, extraData?: any) => void;
}

// Hours matrix: 07:00 to 23:00 (matches reference matrix)
const TIME_SLOTS = Array.from({ length: 17 }, (_, i) => {
  const hour = i + 7;
  return `${hour.toString().padStart(2, '0')}:00`;
});

const DAY_NAMES = [
  'Thứ 2',
  'Thứ 3',
  'Thứ 4',
  'Thứ 5',
  'Thứ 6',
  'Thứ 7',
  'Chủ Nhật',
];

export function InterviewCalendarTab({
  company,
  hasCompany,
  accessToken,
  scheduleApplicationId,
  openScheduleModal,
  onScheduleIntentConsumed,
  onNavigateTab: _onNavigateTab,
}: InterviewCalendarTabProps) {
  const { user } = useAuth();
  const { success, error, info } = useToast();
  const navigate = useNavigate();

  // Current selected reference date (start of week: Monday)
  const [currentDate, setCurrentDate] = useState<Date>(() =>
    getMondayOfWeek(new Date()),
  );

  const [rounds, setRounds] = useState<InterviewRoundItem[]>([]);
  const [modalDateRounds, setModalDateRounds] = useState<InterviewRoundItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'PENDING' | 'COMPLETED'>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | 'ONLINE' | 'OFFLINE'>('ALL');
  const [interviewerFilter, setInterviewerFilter] = useState<string>('ALL');

  // Company HR members for interviewer assignment & filter
  const [companyHrs, setCompanyHrs] = useState<HrMember[]>([]);
  const [isLoadingHrs, setIsLoadingHrs] = useState(false);

  // Modal & action states
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [selectedRound, setSelectedRound] = useState<InterviewRoundItem | null>(null);
  const [slotOverview, setSlotOverview] = useState<{
    dateStr: string;
    timeSlot: string;
  } | null>(null);
  const [hasTouchedCreateInterviewers, setHasTouchedCreateInterviewers] =
    useState(false);
  const hasTouchedCreateInterviewersRef = useRef(false);
  const [isSendingInvite, setIsSendingInvite] = useState(false);
  const [isJoiningRoom, setIsJoiningRoom] = useState(false);
  const [isUpdatingRound, setIsUpdatingRound] = useState(false);
  const [reschedulePrompt, setReschedulePrompt] = useState<{
    round: InterviewRoundItem;
    reason: string;
  } | null>(null);

  // Post-interview evaluation form state
  const [evalResult, setEvalResult] = useState<InterviewResult>('PENDING');
  const [evalScore, setEvalScore] = useState('');
  const [evalFeedback, setEvalFeedback] = useState('');
  const [isSavingEvaluation, setIsSavingEvaluation] = useState(false);
  const [isUpdatingAppStatus, setIsUpdatingAppStatus] = useState(false);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState<InterviewRoundItem | null>(null);
  const [rescheduleTitle, setRescheduleTitle] = useState('');
  const [rescheduleDate, setRescheduleDate] = useState(() =>
    toLocalDateInputValue(new Date()),
  );
  const [rescheduleStartTime, setRescheduleStartTime] = useState('09:00');
  const [rescheduleEndTime, setRescheduleEndTime] = useState('10:00');
  const [rescheduleIsOnline, setRescheduleIsOnline] = useState(true);
  const [rescheduleOnlineChannel, setRescheduleOnlineChannel] =
    useState<OnlineChannelType>('TALENTPULSE');
  const [rescheduleExternalLink, setRescheduleExternalLink] = useState('');
  const [rescheduleLocation, setRescheduleLocation] = useState(
    DEFAULT_ONLINE_INTERNAL_LABEL,
  );
  const [rescheduleInterviewerIds, setRescheduleInterviewerIds] = useState<string[]>([]);
  const [rescheduleNotes, setRescheduleNotes] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');
  const [rescheduleSendEmail, setRescheduleSendEmail] = useState(true);
  const [isSubmittingReschedule, setIsSubmittingReschedule] = useState(false);

  // New interview form state
  const [candidatesList, setCandidatesList] = useState<ApplicationItem[]>([]);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);
  const [selectedAppId, setSelectedAppId] = useState('');
  const [title, setTitle] = useState('');
  const [roundNumber, setRoundNumber] = useState(1);
  const [roundType, setRoundType] = useState<'TECHNICAL' | 'HR' | 'CULTURE' | 'FINAL'>('TECHNICAL');
  const [scheduleDate, setScheduleDate] = useState(() =>
    toLocalDateInputValue(new Date()),
  );
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [isOnline, setIsOnline] = useState(true);
  const [onlineChannel, setOnlineChannel] = useState<OnlineChannelType>('TALENTPULSE');
  const [externalMeetingLink, setExternalMeetingLink] = useState('');
  const [location, setLocation] = useState(DEFAULT_ONLINE_INTERNAL_LABEL);
  const [selectedInterviewerIds, setSelectedInterviewerIds] = useState<string[]>(() =>
    user?._id ? [user._id] : [],
  );
  const [notes, setNotes] = useState('');
  const [sendEmailInvite, setSendEmailInvite] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Calculate the 7 days of current week
  const weekDays = useMemo(() => {
    const days: Date[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(currentDate);
      d.setDate(currentDate.getDate() + i);
      days.push(d);
    }
    return days;
  }, [currentDate]);

  const startDateStr = useMemo(() => {
    const d = new Date(weekDays[0]);
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }, [weekDays]);

  const endDateStr = useMemo(() => {
    const d = new Date(weekDays[6]);
    d.setHours(23, 59, 59, 999);
    return d.toISOString();
  }, [weekDays]);

  // Fetch interviews for current week
  const fetchCalendar = useCallback(async () => {
    if (!accessToken || !hasCompany) return;
    setIsLoading(true);
    try {
      const data = await employerApi.getCalendarInterviews(
        { startDate: startDateStr, endDate: endDateStr },
        accessToken,
      );
      setRounds(data || []);
    } catch (err: any) {
      console.error('Lỗi khi tải dữ liệu lịch phỏng vấn', err);
      error(err?.message || 'Không thể tải lịch phỏng vấn');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, hasCompany, startDateStr, endDateStr, error]);

  useEffect(() => {
    void fetchCalendar();
  }, [fetchCalendar]);

  // Realtime WebSocket sync when candidate confirms/declines or interview changes
  useEffect(() => {
    if (!user?._id) return;
    const socket = getNotificationSocket(user._id);

    const handleInterviewSync = (payload: any) => {
      void fetchCalendar();
      if (payload?.round?._id) {
        setSelectedRound((prev) =>
          prev && prev._id === payload.round._id ? payload.round : prev,
        );
      }
    };

    const handleNotificationSync = (notif: any) => {
      if (notif?.type === 'INTERVIEW' || notif?.targetType === 'INTERVIEW') {
        void fetchCalendar();
      }
    };

    socket.on('interview:updated', handleInterviewSync);
    socket.on('notification', handleNotificationSync);

    return () => {
      socket.off('interview:updated', handleInterviewSync);
      socket.off('notification', handleNotificationSync);
    };
  }, [user?._id, fetchCalendar]);

  // Sync evaluation inputs whenever a different round is selected
  useEffect(() => {
    if (!selectedRound) return;
    setEvalResult(selectedRound.result || 'PENDING');
    setEvalScore(
      selectedRound.score !== undefined && selectedRound.score !== null
        ? String(selectedRound.score)
        : '',
    );
    setEvalFeedback(selectedRound.interviewerFeedback || '');
  }, [selectedRound]);

  // Fetch company HRs for interviewer selection
  const fetchCompanyHrs = useCallback(async () => {
    if (!accessToken || !hasCompany || !company?._id) {
      if (user?._id) {
        setCompanyHrs([
          {
            _id: user._id,
            name: user.name || user.email || 'Bạn',
            email: user.email || '',
            role: user.role || 'HR',
            createdAt: '',
          },
        ]);
      }
      return;
    }
    if (typeof employerApi.getCompanyHrs !== 'function') return;
    setIsLoadingHrs(true);
    try {
      const list = await employerApi.getCompanyHrs(company._id, accessToken);
      if (Array.isArray(list) && list.length > 0) {
        setCompanyHrs(list);
      } else if (user?._id) {
        setCompanyHrs([
          {
            _id: user._id,
            name: user.name || user.email || 'Bạn',
            email: user.email || '',
            role: user.role || 'HR',
            createdAt: '',
          },
        ]);
      }
    } catch {
      if (user?._id) {
        setCompanyHrs([
          {
            _id: user._id,
            name: user.name || user.email || 'Bạn',
            email: user.email || '',
            role: user.role || 'HR',
            createdAt: '',
          },
        ]);
      }
    } finally {
      setIsLoadingHrs(false);
    }
  }, [accessToken, hasCompany, company?._id, user?._id, user?.name, user?.email, user?.role]);

  useEffect(() => {
    void fetchCompanyHrs();
  }, [fetchCompanyHrs]);

  const conflictCheckRounds = useMemo(
    () => mergeRoundsById(rounds, modalDateRounds),
    [rounds, modalDateRounds],
  );

  // Fetch rounds for off-week target date when Create or Reschedule modal picks a different week
  useEffect(() => {
    if (!accessToken || !hasCompany) return;
    const targetDateStr = rescheduleTarget
      ? rescheduleDate
      : isScheduleModalOpen
        ? scheduleDate
        : null;
    if (!targetDateStr) {
      setModalDateRounds((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const inLoadedWeek = weekDays.some(
      (d) => toLocalDateInputValue(d) === targetDateStr,
    );
    if (inLoadedWeek) {
      setModalDateRounds((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const dayStart = new Date(`${targetDateStr}T00:00:00`);
    const dayEnd = new Date(`${targetDateStr}T23:59:59.999`);
    if (Number.isNaN(dayStart.getTime()) || Number.isNaN(dayEnd.getTime())) {
      return;
    }

    let cancelled = false;
    void employerApi
      .getCalendarInterviews(
        { startDate: dayStart.toISOString(), endDate: dayEnd.toISOString() },
        accessToken,
      )
      .then((data) => {
        if (!cancelled) {
          setModalDateRounds(data || []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setModalDateRounds([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    accessToken,
    hasCompany,
    isScheduleModalOpen,
    rescheduleTarget,
    scheduleDate,
    rescheduleDate,
    weekDays,
  ]);

  // Busy interviewer & candidate conflict maps for active time windows in Create & Reschedule modals
  const createBusyReasonByHrId = useMemo(() => {
    const start = new Date(`${scheduleDate}T${startTime}:00`);
    const end = new Date(`${scheduleDate}T${endTime}:00`);
    return findBusyInterviewersInWindow(conflictCheckRounds, start, end);
  }, [conflictCheckRounds, scheduleDate, startTime, endTime]);

  const createCandidateConflict = useMemo(() => {
    if (!selectedAppId) return null;
    const matchedApp = candidatesList.find((c) => c._id === selectedAppId);
    const start = new Date(`${scheduleDate}T${startTime}:00`);
    const end = new Date(`${scheduleDate}T${endTime}:00`);
    return findCandidateConflictInWindow(
      conflictCheckRounds,
      {
        applicationId: selectedAppId,
        candidateUserId: matchedApp?.userId?._id,
      },
      start,
      end,
    );
  }, [
    conflictCheckRounds,
    selectedAppId,
    candidatesList,
    scheduleDate,
    startTime,
    endTime,
  ]);

  const rescheduleBusyReasonByHrId = useMemo(() => {
    if (!rescheduleTarget) return {};
    const start = new Date(`${rescheduleDate}T${rescheduleStartTime}:00`);
    const end = new Date(`${rescheduleDate}T${rescheduleEndTime}:00`);
    return findBusyInterviewersInWindow(
      conflictCheckRounds,
      start,
      end,
      rescheduleTarget._id,
    );
  }, [
    conflictCheckRounds,
    rescheduleTarget,
    rescheduleDate,
    rescheduleStartTime,
    rescheduleEndTime,
  ]);

  const rescheduleCandidateConflict = useMemo(() => {
    if (!rescheduleTarget) return null;
    const start = new Date(`${rescheduleDate}T${rescheduleStartTime}:00`);
    const end = new Date(`${rescheduleDate}T${rescheduleEndTime}:00`);
    return findCandidateConflictInWindow(
      conflictCheckRounds,
      {
        applicationId: rescheduleTarget.applicationId,
        candidateUserId: getRoundCandidateUserId(rescheduleTarget) || undefined,
      },
      start,
      end,
      rescheduleTarget._id,
    );
  }, [
    conflictCheckRounds,
    rescheduleTarget,
    rescheduleDate,
    rescheduleStartTime,
    rescheduleEndTime,
  ]);

  const createInterviewerSuggestionNotice = useMemo(() => {
    if (companyHrs.length === 0) return null;
    if (user?._id && createBusyReasonByHrId[user._id]) {
      const hasFreeHr = companyHrs.some((hr) => !createBusyReasonByHrId[hr._id]);
      if (hasFreeHr) {
        return 'Bạn đang bận ở khung giờ này — đã ưu tiên gợi ý HR còn trống bên dưới (có thể chọn lại tùy ý).';
      }
      return 'Tất cả HR đều đang có lịch trong khung giờ này. Vui lòng đổi giờ hoặc điều chỉnh người phỏng vấn.';
    }
    return null;
  }, [companyHrs, user?._id, createBusyReasonByHrId]);

  // Keep default free interviewer in sync until user manually edits interviewer checkboxes
  useEffect(() => {
    if (
      !isScheduleModalOpen ||
      hasTouchedCreateInterviewers ||
      hasTouchedCreateInterviewersRef.current
    ) {
      return;
    }
    let nextDefaultId: string | null = null;
    if (companyHrs.length === 0) {
      nextDefaultId = user?._id || null;
    } else if (user?._id && !createBusyReasonByHrId[user._id]) {
      nextDefaultId = user._id;
    } else {
      const freeHr = companyHrs.find((hr) => !createBusyReasonByHrId[hr._id]);
      nextDefaultId = freeHr?._id || user?._id || null;
    }
    if (!nextDefaultId) return;
    setSelectedInterviewerIds((prev) =>
      prev.length === 1 && prev[0] === nextDefaultId ? prev : [nextDefaultId],
    );
  }, [
    isScheduleModalOpen,
    hasTouchedCreateInterviewers,
    companyHrs,
    createBusyReasonByHrId,
    user?._id,
  ]);

  // Suggest next roundNumber for an application (local rounds + optional API check across weeks)
  const suggestNextRoundNumber = useCallback(
    async (appId: string) => {
      if (!appId) {
        setRoundNumber(1);
        return;
      }
      const localMax = rounds
        .filter((r) => r.applicationId === appId && r.status !== 'CANCELLED')
        .reduce((acc, r) => Math.max(acc, r.roundNumber || 1), 0);
      setRoundNumber(localMax + 1);

      if (accessToken && typeof employerApi.getInterviews === 'function') {
        try {
          const allForApp = await employerApi.getInterviews(
            { applicationId: appId },
            accessToken,
          );
          if (Array.isArray(allForApp)) {
            const remoteMax = allForApp
              .filter((r) => r.status !== 'CANCELLED')
              .reduce((acc, r) => Math.max(acc, r.roundNumber || 1), localMax);
            setRoundNumber(remoteMax + 1);
          }
        } catch {
          // Keep local estimate on silent failure
        }
      }
    },
    [rounds, accessToken],
  );

  // Fetch candidates available for scheduling
  const fetchCandidates = useCallback(async () => {
    if (!accessToken || !hasCompany) return;
    setIsLoadingCandidates(true);
    try {
      const res = await employerApi.getApplicationsByCompany(
        { current: 1, pageSize: 100 },
        accessToken,
      );
      const apps = res?.result || [];
      // Candidates suitable for interview (exclude terminal statuses per ApplicationStateMachine)
      const valid = apps.filter(
        (a: ApplicationItem) =>
          !['WITHDRAWN', 'REJECTED', 'SUITABLE', 'APPROVED'].includes(a.status),
      );
      setCandidatesList(valid);
    } catch (err) {
      console.error('Lỗi khi tải danh sách ứng viên', err);
    } finally {
      setIsLoadingCandidates(false);
    }
  }, [accessToken, hasCompany]);

  const handleOpenScheduleModal = useCallback(
    (
      prefillDate?: string,
      prefillTime?: string,
      prefillAppId?: string,
      prefillRoundNumber?: number,
      prefillTitle?: string,
    ) => {
      const targetDate = prefillDate || scheduleDate;
      const targetStart = prefillTime || startTime;
      const targetEnd = prefillTime
        ? addMinutesToTimeString(prefillTime, 60)
        : endTime;

      if (prefillDate) setScheduleDate(prefillDate);
      if (prefillTime) {
        setStartTime(prefillTime);
        setEndTime(targetEnd);
      }
      if (prefillAppId) {
        setSelectedAppId(prefillAppId);
        if (prefillRoundNumber) {
          setRoundNumber(prefillRoundNumber);
        } else {
          void suggestNextRoundNumber(prefillAppId);
        }
      } else {
        setRoundNumber(1);
      }
      if (prefillTitle) {
        setTitle(prefillTitle);
      }

      const busyInSlot = findBusyInterviewersInWindow(
        rounds,
        new Date(`${targetDate}T${targetStart}:00`),
        new Date(`${targetDate}T${targetEnd}:00`),
      );
      hasTouchedCreateInterviewersRef.current = false;
      setHasTouchedCreateInterviewers(false);
      if (user?._id && busyInSlot[user._id] && companyHrs.length > 0) {
        const freeHr = companyHrs.find((hr) => !busyInSlot[hr._id]);
        setSelectedInterviewerIds(freeHr ? [freeHr._id] : [user._id]);
      } else if (user?._id) {
        setSelectedInterviewerIds([user._id]);
      }

      setIsScheduleModalOpen(true);
      void fetchCandidates();
      void fetchCompanyHrs();
    },
    [
      scheduleDate,
      startTime,
      endTime,
      rounds,
      companyHrs,
      fetchCandidates,
      fetchCompanyHrs,
      suggestNextRoundNumber,
      user?._id,
    ],
  );

  // Auto-open schedule modal when navigated from CandidateManagementTab
  useEffect(() => {
    if (!openScheduleModal) return;
    handleOpenScheduleModal(
      undefined,
      undefined,
      scheduleApplicationId || undefined,
    );
    onScheduleIntentConsumed?.();
  }, [
    openScheduleModal,
    scheduleApplicationId,
    handleOpenScheduleModal,
    onScheduleIntentConsumed,
  ]);

  // Autofill title when preselected candidate finishes loading
  useEffect(() => {
    if (!isScheduleModalOpen || !selectedAppId || title.trim()) return;
    const matched = candidatesList.find((c) => c._id === selectedAppId);
    if (matched) {
      const candidateName = matched.userId?.name || 'Ứng viên';
      setTitle(
        roundNumber > 1
          ? `Phỏng vấn Vòng ${roundNumber} - ${candidateName}`
          : `Phỏng vấn chuyên môn - ${candidateName}`,
      );
    }
  }, [isScheduleModalOpen, selectedAppId, candidatesList, title, roundNumber]);

  // Week navigation
  const handlePrevWeek = () => {
    const prev = new Date(currentDate);
    prev.setDate(currentDate.getDate() - 7);
    setCurrentDate(prev);
  };

  const handleNextWeek = () => {
    const next = new Date(currentDate);
    next.setDate(currentDate.getDate() + 7);
    setCurrentDate(next);
  };

  const handleToday = () => {
    setCurrentDate(getMondayOfWeek(new Date()));
  };

  // Filtered rounds based on status, interview mode, and interviewer toggle
  const filteredRounds = useMemo(() => {
    return rounds.filter((r) => {
      if (statusFilter === 'ACTIVE' && r.status !== 'CONFIRMED' && r.status !== 'IN_PROGRESS') {
        return false;
      }
      if (
        statusFilter === 'PENDING' &&
        r.status !== 'PENDING_CONFIRMATION' &&
        r.status !== 'RESCHEDULED'
      ) {
        return false;
      }
      if (statusFilter === 'COMPLETED' && r.status !== 'COMPLETED' && r.status !== 'NO_SHOW') {
        return false;
      }
      if (modeFilter === 'ONLINE' && !r.isOnline) return false;
      if (modeFilter === 'OFFLINE' && r.isOnline) return false;
      if (interviewerFilter === 'MINE') {
        if (!user?._id || !getRoundInterviewerIds(r).includes(user._id)) {
          return false;
        }
      } else if (interviewerFilter !== 'ALL') {
        if (!getRoundInterviewerIds(r).includes(interviewerFilter)) {
          return false;
        }
      }
      return true;
    });
  }, [rounds, statusFilter, modeFilter, interviewerFilter, user?._id]);

  // All rounds matching the currently open slot overview modal
  const slotOverviewRounds = useMemo(() => {
    if (!slotOverview) return [];
    const targetHour = parseInt(slotOverview.timeSlot.split(':')[0], 10);
    return filteredRounds.filter((r) => {
      if (toLocalDateInputValue(r.scheduledAt) !== slotOverview.dateStr) {
        return false;
      }
      const rStartHour = new Date(r.scheduledAt).getHours();
      return rStartHour === targetHour || (targetHour === 7 && rStartHour < 7);
    });
  }, [slotOverview, filteredRounds]);

  // Group rounds by day index (0 = Monday, ..., 6 = Sunday)
  const roundsByDay = useMemo(() => {
    const map: { [dayIndex: number]: InterviewRoundItem[] } = {
      0: [],
      1: [],
      2: [],
      3: [],
      4: [],
      5: [],
      6: [],
    };

    filteredRounds.forEach((round) => {
      const roundDateStr = toLocalDateInputValue(round.scheduledAt);
      const matchedIndex = weekDays.findIndex(
        (w) => toLocalDateInputValue(w) === roundDateStr,
      );
      if (matchedIndex !== -1) {
        map[matchedIndex].push(round);
      }
    });

    return map;
  }, [filteredRounds, weekDays]);

  const handleCreateModeChange = (nextIsOnline: boolean) => {
    setIsOnline(nextIsOnline);
    if (!nextIsOnline) {
      if (!location.trim() || isDefaultOnlineLocationText(location)) {
        setLocation(company?.address || '');
      }
    } else if (
      !location.trim() ||
      (company?.address && location.trim() === company.address.trim()) ||
      isDefaultOnlineLocationText(location)
    ) {
      setLocation(
        onlineChannel === 'EXTERNAL'
          ? DEFAULT_ONLINE_EXTERNAL_LABEL
          : DEFAULT_ONLINE_INTERNAL_LABEL,
      );
    }
  };

  const handleToggleCreateInterviewer = (hrId: string) => {
    hasTouchedCreateInterviewersRef.current = true;
    setHasTouchedCreateInterviewers(true);
    setSelectedInterviewerIds((prev) => {
      if (prev.includes(hrId)) {
        if (prev.length === 1) {
          info('Cần giữ ít nhất 1 người phỏng vấn');
          return prev;
        }
        return prev.filter((id) => id !== hrId);
      }
      return [...prev, hrId];
    });
  };

  // Submit new interview
  const handleCreateInterview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAppId) {
      info('Vui lòng chọn ứng viên');
      return;
    }
    if (!title.trim()) {
      info('Vui lòng nhập tiêu đề buổi phỏng vấn');
      return;
    }

    const start = new Date(`${scheduleDate}T${startTime}:00`);
    const end = new Date(`${scheduleDate}T${endTime}:00`);

    const timeError = validateScheduleWindowClient(start, end);
    if (timeError) {
      error(timeError);
      return;
    }

    if (createCandidateConflict) {
      error(createCandidateConflict.reason);
      return;
    }

    if (!isOnline && (!location.trim() || isDefaultOnlineLocationText(location))) {
      error('Vui lòng nhập địa điểm phỏng vấn trực tiếp');
      return;
    }

    if (isOnline && onlineChannel === 'EXTERNAL' && !isExternalMeetingUrl(externalMeetingLink)) {
      error('Vui lòng nhập link họp ngoài hợp lệ (bắt đầu bằng http:// hoặc https://)');
      return;
    }

    setIsSubmitting(true);
    try {
      await employerApi.createInterviewRound(
        {
          applicationId: selectedAppId,
          title: title.trim(),
          roundNumber: Math.max(1, roundNumber || 1),
          roundType,
          scheduledAt: start.toISOString(),
          scheduledEndAt: end.toISOString(),
          isOnline,
          location: isOnline
            ? onlineChannel === 'EXTERNAL'
              ? DEFAULT_ONLINE_EXTERNAL_LABEL
              : DEFAULT_ONLINE_INTERNAL_LABEL
            : location.trim(),
          meetingLink:
            isOnline && onlineChannel === 'EXTERNAL'
              ? externalMeetingLink.trim()
              : undefined,
          interviewerIds:
            selectedInterviewerIds.length > 0 ? selectedInterviewerIds : undefined,
          notes: notes.trim() || undefined,
          sendEmailInvite,
        },
        accessToken,
      );

      success('Đã tạo lịch phỏng vấn và gửi thông báo xác nhận tới ứng viên');
      setIsScheduleModalOpen(false);
      setCurrentDate(getMondayOfWeek(start));
      // Reset form
      setTitle('');
      setSelectedAppId('');
      setRoundNumber(1);
      setNotes('');
      setExternalMeetingLink('');
      setOnlineChannel('TALENTPULSE');
      setIsOnline(true);
      setLocation(DEFAULT_ONLINE_INTERNAL_LABEL);
      void fetchCalendar();
    } catch (err: any) {
      console.error('Lỗi khi tạo lịch phỏng vấn', err);
      error(err?.message || 'Không thể tạo lịch phỏng vấn');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Helper to prompt HR cleanly when a premature/invalid room action occurs
  const openRescheduleModal = (round: InterviewRoundItem) => {
    const usesExternal = round.isOnline && isExternalMeetingUrl(round.meetingLink);
    setReschedulePrompt(null);
    setRescheduleTarget(round);
    setRescheduleTitle(round.title || '');
    setRescheduleDate(toLocalDateInputValue(round.scheduledAt));
    setRescheduleStartTime(toLocalTimeInputValue(round.scheduledAt));
    setRescheduleEndTime(toLocalTimeInputValue(round.scheduledEndAt));
    setRescheduleIsOnline(round.isOnline);
    setRescheduleOnlineChannel(usesExternal ? 'EXTERNAL' : 'TALENTPULSE');
    setRescheduleExternalLink(usesExternal ? round.meetingLink || '' : '');
    setRescheduleLocation(
      round.isOnline
        ? round.location ||
            (usesExternal
              ? DEFAULT_ONLINE_EXTERNAL_LABEL
              : DEFAULT_ONLINE_INTERNAL_LABEL)
        : !isDefaultOnlineLocationText(round.location)
          ? round.location || company?.address || ''
          : company?.address || '',
    );
    const existingInterviewers = (round.participants || [])
      .filter((p) => !p.isDeleted && p.role === 'INTERVIEWER')
      .map((p) => p.userId);
    setRescheduleInterviewerIds(
      existingInterviewers.length > 0
        ? existingInterviewers
        : user?._id
          ? [user._id]
          : [],
    );
    setRescheduleNotes(round.notes || '');
    setRescheduleReason('');
    setRescheduleSendEmail(true);
    void fetchCompanyHrs();
  };

  const handleRescheduleModeChange = (nextIsOnline: boolean) => {
    setRescheduleIsOnline(nextIsOnline);
    if (!nextIsOnline) {
      if (!rescheduleLocation.trim() || isDefaultOnlineLocationText(rescheduleLocation)) {
        setRescheduleLocation(company?.address || '');
      }
    } else if (
      !rescheduleLocation.trim() ||
      (company?.address && rescheduleLocation.trim() === company.address.trim()) ||
      isDefaultOnlineLocationText(rescheduleLocation)
    ) {
      setRescheduleLocation(
        rescheduleOnlineChannel === 'EXTERNAL'
          ? DEFAULT_ONLINE_EXTERNAL_LABEL
          : DEFAULT_ONLINE_INTERNAL_LABEL,
      );
    }
  };

  const handleToggleRescheduleInterviewer = (hrId: string) => {
    setRescheduleInterviewerIds((prev) => {
      if (prev.includes(hrId)) {
        if (prev.length === 1) {
          info('Cần giữ ít nhất 1 người phỏng vấn');
          return prev;
        }
        return prev.filter((id) => id !== hrId);
      }
      return [...prev, hrId];
    });
  };

  const triggerPrematureActionReschedulePrompt = (
    round: InterviewRoundItem,
    errMessage: string,
  ) => {
    error(errMessage);
    if (round.status !== 'CANCELLED') {
      setReschedulePrompt({ round, reason: errMessage });
    }
  };

  // HR manually sends online invite when interview time arrives
  const handleSendOnlineInvite = async (round: InterviewRoundItem) => {
    setIsSendingInvite(true);
    setReschedulePrompt(null);
    try {
      const updated = await employerApi.sendOnlineInterviewInvite(
        round._id,
        'HR đã mở phòng phỏng vấn. Vui lòng tham gia ngay.',
        accessToken,
      );
      success('Đã gửi thông báo mời ứng viên tham gia phòng phỏng vấn trực tuyến');
      void fetchCalendar();
      if (selectedRound && selectedRound._id === round._id) {
        setSelectedRound(updated || { ...round, status: 'IN_PROGRESS' });
      }
    } catch (err: any) {
      triggerPrematureActionReschedulePrompt(
        round,
        err?.message || 'Không thể gửi lời mời trực tuyến lúc này',
      );
    } finally {
      setIsSendingInvite(false);
    }
  };

  // Validate room window on backend before joining meeting room
  const handleJoinMeeting = async (round: InterviewRoundItem) => {
    if (!accessToken) return;
    setIsJoiningRoom(true);
    setReschedulePrompt(null);
    try {
      await employerApi.getInterviewRoom(round.roomId, accessToken);
      navigate(`/interview-room/${round.roomId}`);
    } catch (err: any) {
      triggerPrematureActionReschedulePrompt(
        round,
        err?.message || 'Chưa thể vào phòng phỏng vấn lúc này',
      );
    } finally {
      setIsJoiningRoom(false);
    }
  };

  // Mark interview round completed (enforced against premature completion)
  const handleMarkCompleted = async (round: InterviewRoundItem) => {
    if (!accessToken) return;
    setIsUpdatingRound(true);
    setReschedulePrompt(null);
    try {
      const updated = await employerApi.updateInterviewRound(
        round._id,
        { status: 'COMPLETED', expectedVersion: round.version },
        accessToken,
      );
      success('Đã cập nhật trạng thái hoàn thành buổi phỏng vấn');
      setSelectedRound(updated);
      void fetchCalendar();
    } catch (err: any) {
      triggerPrematureActionReschedulePrompt(
        round,
        err?.message || 'Chưa thể đánh dấu hoàn thành trước giờ phỏng vấn',
      );
    } finally {
      setIsUpdatingRound(false);
    }
  };

  // Cancel interview round cleanly
  const handleCancelRound = async (round: InterviewRoundItem) => {
    if (!accessToken) return;
    setIsUpdatingRound(true);
    setReschedulePrompt(null);
    try {
      const updated = await employerApi.updateInterviewRound(
        round._id,
        { status: 'CANCELLED', expectedVersion: round.version },
        accessToken,
      );
      success('Đã hủy lịch phỏng vấn');
      setSelectedRound(updated);
      void fetchCalendar();
    } catch (err: any) {
      error(err?.message || 'Không thể hủy lịch phỏng vấn');
    } finally {
      setIsUpdatingRound(false);
    }
  };

  // Submit rescheduled date/time -> resets status to PENDING_CONFIRMATION & notifies candidate in realtime
  const handleSubmitReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !accessToken) return;

    const start = new Date(`${rescheduleDate}T${rescheduleStartTime}:00`);
    const end = new Date(`${rescheduleDate}T${rescheduleEndTime}:00`);

    const timeError = validateScheduleWindowClient(start, end);
    if (timeError) {
      error(timeError);
      return;
    }

    if (rescheduleCandidateConflict) {
      error(rescheduleCandidateConflict.reason);
      return;
    }

    if (
      !rescheduleIsOnline &&
      (!rescheduleLocation.trim() || isDefaultOnlineLocationText(rescheduleLocation))
    ) {
      error('Vui lòng nhập địa điểm phỏng vấn trực tiếp');
      return;
    }

    if (
      rescheduleIsOnline &&
      rescheduleOnlineChannel === 'EXTERNAL' &&
      !isExternalMeetingUrl(rescheduleExternalLink)
    ) {
      error('Vui lòng nhập link họp ngoài hợp lệ (bắt đầu bằng http:// hoặc https://)');
      return;
    }

    setIsSubmittingReschedule(true);
    try {
      const updated = await employerApi.rescheduleInterviewRound(
        rescheduleTarget._id,
        {
          title: rescheduleTitle.trim() || rescheduleTarget.title,
          scheduledAt: start.toISOString(),
          scheduledEndAt: end.toISOString(),
          isOnline: rescheduleIsOnline,
          location: rescheduleIsOnline
            ? rescheduleOnlineChannel === 'EXTERNAL'
              ? DEFAULT_ONLINE_EXTERNAL_LABEL
              : DEFAULT_ONLINE_INTERNAL_LABEL
            : rescheduleLocation.trim(),
          meetingLink: !rescheduleIsOnline
            ? undefined
            : rescheduleOnlineChannel === 'EXTERNAL'
              ? rescheduleExternalLink.trim()
              : '',
          interviewerIds:
            rescheduleInterviewerIds.length > 0
              ? rescheduleInterviewerIds
              : undefined,
          notes: rescheduleNotes.trim() || undefined,
          rescheduleReason: rescheduleReason.trim() || undefined,
          sendEmailInvite: rescheduleSendEmail,
          expectedVersion: rescheduleTarget.version,
        },
        accessToken,
      );

      success(
        `Đã đổi lịch sang ${formatVietnamShortDateTime(start)} và gửi thông báo realtime chờ ứng viên xác nhận lại.`,
      );
      setRescheduleTarget(null);
      setReschedulePrompt(null);
      setSelectedRound(updated);
      setCurrentDate(getMondayOfWeek(start));
      void fetchCalendar();
    } catch (err: any) {
      error(err?.message || 'Không thể đổi lịch phỏng vấn');
    } finally {
      setIsSubmittingReschedule(false);
    }
  };

  const handleSaveEvaluation = async (round: InterviewRoundItem) => {
    if (!accessToken) return;
    if (evalResult === 'PENDING') {
      info('Vui lòng chọn kết quả đánh giá (Đạt / Cân nhắc / Chưa đạt)');
      return;
    }
    let parsedScore: number | undefined;
    if (evalScore.trim() !== '') {
      const n = Number(evalScore);
      if (Number.isNaN(n) || n < 0 || n > 100) {
        error('Điểm đánh giá phải từ 0 đến 100');
        return;
      }
      parsedScore = Math.round(n);
    }

    setIsSavingEvaluation(true);
    try {
      const updated = await employerApi.updateInterviewRound(
        round._id,
        {
          result: evalResult,
          score: parsedScore,
          interviewerFeedback: evalFeedback.trim() || undefined,
          status: round.status === 'COMPLETED' ? undefined : 'COMPLETED',
          expectedVersion: round.version,
        },
        accessToken,
      );
      success('Đã lưu đánh giá kết quả phỏng vấn');
      setSelectedRound(updated);
      void fetchCalendar();
    } catch (err: any) {
      error(err?.message || 'Không thể lưu đánh giá phỏng vấn');
    } finally {
      setIsSavingEvaluation(false);
    }
  };

  const handleQuickFinalizeApplication = async (
    round: InterviewRoundItem,
    nextStatus: 'SUITABLE' | 'REJECTED',
  ) => {
    if (!accessToken || !round.applicationId) return;
    setIsUpdatingAppStatus(true);
    try {
      const note =
        round.interviewerFeedback?.trim() ||
        (nextStatus === 'SUITABLE'
          ? `Đạt kết quả phỏng vấn (${round.title})`
          : `Chưa đạt yêu cầu qua phỏng vấn (${round.title})`);
      await employerApi.updateApplicationStatus(
        round.applicationId,
        nextStatus,
        accessToken,
        { note },
      );
      success(
        nextStatus === 'SUITABLE'
          ? 'Đã chuyển hồ sơ ứng viên sang trạng thái Phù hợp'
          : 'Đã chốt hồ sơ ứng viên Chưa phù hợp',
      );
      setSelectedRound((prev) =>
        prev && prev._id === round._id && prev.application
          ? {
              ...prev,
              application: {
                ...prev.application,
                status: nextStatus,
              },
            }
          : prev,
      );
      void fetchCalendar();
    } catch (err: any) {
      error(err?.message || 'Không thể cập nhật trạng thái hồ sơ');
    } finally {
      setIsUpdatingAppStatus(false);
    }
  };

  // Active statistics summary
  const activeCount = useMemo(
    () =>
      rounds.filter(
        (r) => r.status === 'CONFIRMED' || r.status === 'IN_PROGRESS',
      ).length,
    [rounds],
  );

  const pendingCount = useMemo(
    () => rounds.filter((r) => r.status === 'PENDING_CONFIRMATION').length,
    [rounds],
  );

  const completedCount = useMemo(
    () => rounds.filter((r) => r.status === 'COMPLETED').length,
    [rounds],
  );

  if (!hasCompany) {
    return (
      <CompanyRequiredGate
        title="Lịch phỏng vấn tuyển dụng"
        description="Lịch phỏng vấn tuần và phòng phỏng vấn trực tuyến chỉ khả dụng khi bạn đã tham gia hoặc khởi tạo doanh nghiệp."
        onNavigateTab={_onNavigateTab || (() => {})}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/20">
              <CalendarIcon className="h-5 w-5 text-primary" />
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Lịch phỏng vấn tuyển dụng
            </h1>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hiển thị ma trận tuần theo khung giờ 07:00 – 23:00. Lịch chỉ kích hoạt chính thức khi ứng viên xác nhận đồng ý.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Status filter buttons */}
          <div className="flex flex-wrap rounded-xl bg-slate-100 p-1 dark:bg-slate-800 gap-0.5">
            <button
              onClick={() => setStatusFilter('ALL')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Tất cả ({rounds.length})
            </button>
            <button
              onClick={() => setStatusFilter('ACTIVE')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === 'ACTIVE'
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Đã xác nhận ({activeCount})
            </button>
            <button
              onClick={() => setStatusFilter('PENDING')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === 'PENDING'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Chờ xác nhận ({pendingCount})
            </button>
            <button
              onClick={() => setStatusFilter('COMPLETED')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === 'COMPLETED'
                  ? 'bg-slate-700 text-white shadow-xs dark:bg-slate-600'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Đã kết thúc ({completedCount})
            </button>
          </div>

          {/* Mode filter buttons */}
          <div className="flex flex-wrap rounded-xl bg-slate-100 p-1 dark:bg-slate-800 gap-0.5">
            <button
              type="button"
              onClick={() => setModeFilter('ALL')}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                modeFilter === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              Tất cả hình thức
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('ONLINE')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                modeFilter === 'ONLINE'
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Video className="h-3 w-3" />
              <span>Trực tuyến</span>
            </button>
            <button
              type="button"
              onClick={() => setModeFilter('OFFLINE')}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                modeFilter === 'OFFLINE'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <MapPin className="h-3 w-3" />
              <span>Trực tiếp</span>
            </button>
          </div>

          {/* Interviewer filter select */}
          <select
            aria-label="Lọc theo người phỏng vấn"
            value={interviewerFilter}
            onChange={(e) => setInterviewerFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-xs focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <option value="ALL">Tất cả HR</option>
            {user?._id && <option value="MINE">Lịch của tôi</option>}
            {companyHrs.map((hr) => (
              <option key={hr._id} value={hr._id}>
                {hr.name || hr.email}
              </option>
            ))}
          </select>

          <button
            onClick={() => void fetchCalendar()}
            disabled={isLoading}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 cursor-pointer"
            title="Tải lại lịch"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin text-primary' : ''}`} />
          </button>

          <button
            onClick={() => handleOpenScheduleModal()}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary-dark cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Lên lịch phỏng vấn mới</span>
          </button>
        </div>
      </div>

      {/* Week Navigator Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <button
            onClick={handlePrevWeek}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            title="Tuần trước"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={handleToday}
            className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            Hôm nay
          </button>
          <button
            onClick={handleNextWeek}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            title="Tuần sau"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <span className="ml-3 text-xs font-extrabold text-slate-800 dark:text-slate-200">
            Tuần từ {weekDays[0].toLocaleDateString('vi-VN')} đến {weekDays[6].toLocaleDateString('vi-VN')}
          </span>
        </div>

        {/* Legend notes */}
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-primary bg-blue-100 dark:bg-blue-900/60"></span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Đã xác nhận (Chờ đúng giờ)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-dashed border-amber-400 bg-amber-50 dark:bg-amber-950/40"></span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Chờ ứng viên xác nhận</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs bg-blue-600"></span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Đang diễn ra</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-xs border border-rose-400 bg-rose-50 dark:bg-rose-950/40"></span>
            <span className="text-slate-600 dark:text-slate-400 font-medium">Đã từ chối</span>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CALENDAR MATRIX TABLE                                                     */}
      {/* Layout strictly follows the reference image:                             */}
      {/* Columns: Days (Thứ 2 - Chủ Nhật), Rows: 07:00 - 23:00, Right/Left Hours  */}
      {/* ========================================================================= */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200/90 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-[980px]">
          {/* Header Row: 7 Equal Days */}
          <div className="grid grid-cols-[76px_repeat(7,minmax(0,1fr))] border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/80 sticky top-0 z-10">
            {/* Top-left corner time label */}
            <div className="p-3 text-center text-xs font-extrabold text-slate-500 border-r border-slate-200 dark:border-slate-800 dark:text-slate-400">
              Giờ
            </div>

            {/* 7 Days Headers */}
            {weekDays.map((day, idx) => {
              const isToday = day.toDateString() === new Date().toDateString();
              const dateFormatted = `${day.getDate().toString().padStart(2, '0')}/${(
                day.getMonth() + 1
              )
                .toString()
                .padStart(2, '0')}`;

              return (
                <div
                  key={idx}
                  className={`p-3 text-center border-r last:border-r-0 border-slate-200 dark:border-slate-800 transition-colors min-w-0 ${
                    isToday
                      ? 'bg-blue-50/80 dark:bg-blue-950/30'
                      : ''
                  }`}
                >
                  <div
                    className={`text-xs font-extrabold truncate ${
                      isToday
                        ? 'text-primary dark:text-primary-light'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {DAY_NAMES[idx]}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    ({dateFormatted})
                  </div>
                </div>
              );
            })}
          </div>

          {/* Body: 17 Time Slots (07:00 to 23:00) */}
          <div className="relative divide-y divide-slate-100 dark:divide-slate-800/60">
            {TIME_SLOTS.map((timeSlot) => {
              const currentHour = parseInt(timeSlot.split(':')[0], 10);

              return (
                <div
                  key={timeSlot}
                  className="grid grid-cols-[76px_repeat(7,minmax(0,1fr))] min-h-[76px]"
                >
                  {/* Left Hour Label */}
                  <div className="flex items-start justify-center p-2 text-xs font-mono font-bold text-slate-500 border-r border-slate-200/90 dark:border-slate-800 dark:text-slate-400 bg-slate-50/40 dark:bg-slate-900/40">
                    {timeSlot}
                  </div>

                  {/* 7 Equal Day Columns — strictly bounded per square cell */}
                  {weekDays.map((day, dayIdx) => {
                    const dayRounds = roundsByDay[dayIdx] || [];
                    const startingRounds = dayRounds.filter((r) => {
                      const rStartHour = new Date(r.scheduledAt).getHours();
                      return (
                        rStartHour === currentHour ||
                        (currentHour === 7 && rStartHour < 7)
                      );
                    });

                    const dateStr = toLocalDateInputValue(day);
                    const visibleRounds = startingRounds.slice(0, 2);
                    const hiddenCount = Math.max(0, startingRounds.length - visibleRounds.length);

                    return (
                      <div
                        key={dayIdx}
                        data-testid={`calendar-cell-${dateStr}-${timeSlot}`}
                        onClick={(e) => {
                          if (e.target === e.currentTarget) {
                            handleOpenScheduleModal(dateStr, timeSlot);
                          }
                        }}
                        className="relative flex flex-col gap-1.5 min-w-0 w-full overflow-hidden p-1.5 border-r last:border-r-0 border-slate-200/70 dark:border-slate-800/70 hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors group cursor-pointer"
                        title={`Nhấp để lên lịch lúc ${timeSlot} ${DAY_NAMES[dayIdx]} (${dateStr})`}
                      >
                        {startingRounds.length === 0 ? (
                          <span className="pointer-events-none m-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 dark:text-slate-500">
                            <Plus className="h-3 w-3" />
                            <span>Thêm lịch</span>
                          </span>
                        ) : (
                          <>
                            {/* Up to 2 compact interview cards inside this day square */}
                            {visibleRounds.map((round) => {
                              const isCompleted = round.status === 'COMPLETED' || round.status === 'NO_SHOW';
                              const isLive = round.status === 'IN_PROGRESS';
                              const isActive = round.status === 'CONFIRMED';
                              const isPending = round.status === 'PENDING_CONFIRMATION' || round.status === 'RESCHEDULED';
                              const isDeclined = round.status === 'DECLINED';
                              const isCancelled = round.status === 'CANCELLED';
                              const isOverdueUnconfirmed =
                                isPending &&
                                Boolean(round.scheduledEndAt) &&
                                new Date(round.scheduledEndAt).getTime() < Date.now();
                              const interviewerSummary = formatInterviewerSummary(round, companyHrs);

                              const startTimeFormatted = toLocalTimeInputValue(round.scheduledAt);
                              const endTimeFormatted = toLocalTimeInputValue(round.scheduledEndAt);

                              return (
                                <button
                                  type="button"
                                  key={round._id}
                                  data-testid={`interview-card-${round._id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setReschedulePrompt(null);
                                    setSelectedRound(round);
                                  }}
                                  className={`block w-full max-w-full min-w-0 overflow-hidden box-border rounded-xl p-1.5 transition-all duration-200 shadow-xs text-left cursor-pointer ${
                                    isLive
                                      ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 border border-blue-500'
                                      : isCompleted
                                      ? 'bg-slate-100/90 text-slate-700 border border-slate-300 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700 hover:border-slate-400'
                                      : isActive
                                      ? 'bg-blue-50/90 text-slate-800 border-2 border-primary/70 hover:border-primary hover:shadow-md dark:bg-blue-950/40 dark:text-slate-100 dark:border-blue-600'
                                      : isPending
                                      ? 'bg-amber-50/90 text-slate-800 border-2 border-dashed border-amber-400 hover:border-amber-500 dark:bg-amber-950/30 dark:text-slate-200 dark:border-amber-600'
                                      : isDeclined
                                      ? 'bg-rose-50/90 text-rose-900 border border-rose-300 hover:border-rose-400 dark:bg-rose-950/30 dark:text-rose-200 dark:border-rose-700'
                                      : 'bg-slate-100 text-slate-500 border border-slate-200 opacity-75 dark:bg-slate-800 dark:text-slate-400'
                                  }`}
                                >
                                  {/* Line 1: Title & Status Pill */}
                                  <div className="flex items-center justify-between gap-1 min-w-0">
                                    <span
                                      className={`min-w-0 flex-1 truncate text-[11px] font-bold leading-tight ${
                                        isLive
                                          ? 'text-white'
                                          : isCompleted
                                          ? 'text-slate-600 dark:text-slate-300'
                                          : isActive
                                          ? 'text-primary-dark dark:text-blue-200 font-extrabold'
                                          : isDeclined
                                          ? 'text-rose-800 dark:text-rose-200'
                                          : 'text-amber-800 dark:text-amber-300'
                                      }`}
                                      title={round.title}
                                    >
                                      {round.title}
                                    </span>
                                    <span
                                      className={`shrink-0 px-1 py-0.5 rounded-xs text-[8px] font-extrabold uppercase ${
                                        isLive
                                          ? 'bg-white text-blue-700'
                                          : isCompleted
                                          ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                                          : isActive
                                          ? 'bg-primary/10 text-primary dark:bg-blue-900 dark:text-blue-200'
                                          : isDeclined
                                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200'
                                          : isCancelled
                                          ? 'bg-slate-200 text-slate-600'
                                          : isOverdueUnconfirmed
                                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-200'
                                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200'
                                      }`}
                                    >
                                      {isLive
                                        ? 'Đang diễn ra'
                                        : isCompleted
                                        ? 'Đã kết thúc'
                                        : isActive
                                        ? 'Đã xác nhận'
                                        : isDeclined
                                        ? 'Đã từ chối'
                                        : isCancelled
                                        ? 'Đã hủy'
                                        : isOverdueUnconfirmed
                                        ? 'Quá giờ chờ'
                                        : 'Chờ xác nhận'}
                                    </span>
                                  </div>

                                  {/* Line 2: Candidate & Mode Tag */}
                                  <div className="mt-1 flex items-center justify-between gap-1 min-w-0 text-[10px]">
                                    <span
                                      className="flex items-center gap-1 min-w-0 flex-1 truncate font-semibold opacity-95"
                                      title={`${round.application?.user?.name || 'Ứng viên'}${round.application?.job?.name ? ` (${round.application.job.name})` : ''}`}
                                    >
                                      <User className="h-2.5 w-2.5 shrink-0" />
                                      <span className="truncate">
                                        {round.application?.user?.name || 'Ứng viên'}
                                      </span>
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-0.5 shrink-0 rounded px-1 py-0.2 text-[9px] font-bold ${
                                        isLive
                                          ? 'bg-white/20 text-white'
                                          : round.isOnline
                                            ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/70 dark:text-blue-200'
                                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200'
                                      }`}
                                    >
                                      {round.isOnline ? (
                                        <Video className="h-2.5 w-2.5" />
                                      ) : (
                                        <MapPin className="h-2.5 w-2.5" />
                                      )}
                                      <span>{round.isOnline ? 'Online' : 'Trực tiếp'}</span>
                                    </span>
                                  </div>

                                  {/* Line 3: Time Range & Assigned Interviewer */}
                                  <div className="mt-1 flex items-center justify-between gap-1 pt-1 border-t border-current/15 text-[9px] min-w-0">
                                    <span className="flex items-center gap-0.5 font-mono whitespace-nowrap">
                                      <Clock className="h-2.5 w-2.5 shrink-0" />
                                      <span>{startTimeFormatted}→{endTimeFormatted}</span>
                                    </span>
                                    {interviewerSummary.primaryName && (
                                      <span
                                        className="flex items-center gap-0.5 min-w-0 truncate font-medium opacity-90"
                                        title={`Người phỏng vấn: ${interviewerSummary.allNames.join(', ')}`}
                                      >
                                        <Users className="h-2.5 w-2.5 shrink-0" />
                                        <span className="truncate">
                                          {interviewerSummary.primaryName}
                                          {interviewerSummary.extraCount > 0
                                            ? ` +${interviewerSummary.extraCount}`
                                            : ''}
                                        </span>
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}

                            {hiddenCount > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSlotOverview({ dateStr, timeSlot });
                                }}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-primary transition hover:bg-primary/10 dark:border-slate-700 dark:bg-slate-800 dark:text-blue-300 cursor-pointer"
                              >
                                +Xem thêm ({hiddenCount})
                              </button>
                            )}

                            <button
                              type="button"
                              data-testid={`add-slot-btn-${dateStr}-${timeSlot}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenScheduleModal(dateStr, timeSlot);
                              }}
                              className="mt-auto flex w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300/80 py-1 text-[10px] font-bold text-slate-500 transition hover:border-primary hover:bg-primary/5 hover:text-primary dark:border-slate-700 dark:text-slate-400 dark:hover:border-primary dark:hover:text-blue-300 cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Thêm lịch</span>
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* DETAIL MODAL FOR SELECTED INTERVIEW ROUND                                 */}
      {/* ========================================================================= */}
      {selectedRound && (() => {
        const selectedUsesExternal =
          selectedRound.isOnline && isExternalMeetingUrl(selectedRound.meetingLink);
        const isPendingConfirmation =
          selectedRound.status === 'PENDING_CONFIRMATION' ||
          selectedRound.status === 'RESCHEDULED';
        const isOverduePending =
          isPendingConfirmation &&
          Boolean(selectedRound.scheduledEndAt) &&
          new Date(selectedRound.scheduledEndAt).getTime() < Date.now();
        const assignedInterviewers = (selectedRound.participants || []).filter(
          (p) => !p.isDeleted && (p.role === 'INTERVIEWER' || p.role === 'OBSERVER'),
        );
        const canEvaluateRound =
          selectedRound.status === 'IN_PROGRESS' ||
          selectedRound.status === 'COMPLETED' ||
          (selectedRound.status === 'CONFIRMED' &&
            new Date(selectedRound.scheduledAt).getTime() <= Date.now());
        const appStatus = selectedRound.application?.status;
        const canFinalizeApp =
          Boolean(selectedRound.result && selectedRound.result !== 'PENDING') &&
          appStatus !== 'SUITABLE' &&
          appStatus !== 'APPROVED' &&
          appStatus !== 'REJECTED' &&
          appStatus !== 'WITHDRAWN';

        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <span
                  className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                    selectedRound.status === 'CONFIRMED'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : isPendingConfirmation
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : selectedRound.status === 'IN_PROGRESS'
                      ? 'bg-blue-600 text-white animate-pulse'
                      : selectedRound.status === 'DECLINED'
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      : selectedRound.status === 'COMPLETED' ||
                        selectedRound.status === 'NO_SHOW'
                      ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {selectedRound.status === 'CONFIRMED'
                    ? selectedRound.isOnline
                      ? selectedUsesExternal
                        ? 'Đã xác nhận (Chờ đúng giờ họp)'
                        : 'Đã xác nhận (Chờ đúng giờ mở phòng)'
                      : 'Đã xác nhận (Phỏng vấn trực tiếp)'
                    : isPendingConfirmation
                    ? isOverduePending
                      ? 'Chờ ứng viên xác nhận (Đã quá giờ hẹn)'
                      : 'Chờ ứng viên xác nhận'
                    : selectedRound.status === 'IN_PROGRESS'
                    ? selectedRound.isOnline
                      ? 'Đang diễn ra trực tuyến'
                      : 'Đang diễn ra trực tiếp'
                    : selectedRound.status === 'DECLINED'
                    ? 'Ứng viên đã từ chối'
                    : selectedRound.status === 'CANCELLED'
                    ? 'Đã hủy'
                    : selectedRound.status === 'COMPLETED' ||
                      selectedRound.status === 'NO_SHOW'
                    ? 'Đã kết thúc'
                    : selectedRound.status}
                </span>
                <h3 className="mt-1.5 text-base font-extrabold text-slate-900 dark:text-white">
                  {selectedRound.title}
                </h3>
              </div>
              <button
                onClick={() => setSelectedRound(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
                <div>
                  <span className="text-[11px] text-slate-400 font-medium">Ứng viên:</span>
                  <p className="font-bold text-slate-800 dark:text-slate-200">
                    {selectedRound.application?.user?.name || 'Không rõ'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedRound.application?.user?.email}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-slate-400 font-medium">Vị trí ứng tuyển:</span>
                  <p className="font-bold text-slate-800 dark:text-slate-200">
                    {selectedRound.application?.job?.name || 'Vị trí'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Vòng {selectedRound.roundNumber} ({selectedRound.roundType})
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Clock className="h-4 w-4 text-primary shrink-0" />
                <span>
                  <strong>Thời gian:</strong>{' '}
                  {new Date(selectedRound.scheduledAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  -{' '}
                  {new Date(selectedRound.scheduledEndAt).toLocaleTimeString('vi-VN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  ngày {new Date(selectedRound.scheduledAt).toLocaleDateString('vi-VN')} ({selectedRound.durationMinutes} phút)
                </span>
              </div>

              <div className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
                {selectedRound.isOnline ? (
                  <Video className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                ) : (
                  <MapPin className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1">
                  <strong>Hình thức:</strong>{' '}
                  {selectedRound.isOnline ? (
                    selectedUsesExternal ? (
                      <div className="mt-0.5 space-y-1">
                        <span>Trực tuyến qua liên kết họp ngoài</span>
                        <div>
                          <a
                            href={selectedRound.meetingLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 break-all font-semibold text-primary hover:underline"
                          >
                            <span>{selectedRound.meetingLink}</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </div>
                      </div>
                    ) : (
                      <span>Trực tuyến (Phòng video tích hợp TalentPulse)</span>
                    )
                  ) : (
                    <div className="mt-0.5 space-y-1">
                      <span>Trực tiếp tại {selectedRound.location || 'Văn phòng công ty'}</span>
                      {selectedRound.location && (
                        <div>
                          <a
                            href={buildGoogleMapsUrl(selectedRound.location)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                          >
                            <span>Mở bản đồ Google Maps</span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {assignedInterviewers.length > 0 && (
                <div className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
                  <Users className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong>Người phỏng vấn:</strong>
                    {assignedInterviewers.map((p) => (
                      <span
                        key={p._id || p.userId}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {p.user?.name || p.user?.email || p.userId}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedRound.candidateFeedback && (
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                  <span className="font-bold text-slate-700 dark:text-slate-300">
                    Phản hồi từ ứng viên:
                  </span>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    {selectedRound.candidateFeedback}
                  </p>
                </div>
              )}

              {selectedRound.notes && (
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/40">
                  <span className="font-bold text-slate-600 dark:text-slate-400">Ghi chú:</span>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">{selectedRound.notes}</p>
                </div>
              )}

              {/* Post-interview evaluation section */}
              {canEvaluateRound && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 dark:border-slate-700 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-800 dark:text-white">
                      <Award className="h-4 w-4 text-primary" />
                      <span>Đánh giá kết quả phỏng vấn</span>
                    </span>
                    {selectedRound.result && selectedRound.result !== 'PENDING' && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          selectedRound.result === 'PASSED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : selectedRound.result === 'FAILED'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        }`}
                      >
                        {selectedRound.result === 'PASSED'
                          ? 'Đạt yêu cầu'
                          : selectedRound.result === 'FAILED'
                            ? 'Chưa đạt'
                            : 'Cân nhắc thêm'}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { value: 'PASSED', label: 'Đạt yêu cầu', active: 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200' },
                        { value: 'ON_HOLD', label: 'Cân nhắc thêm', active: 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200' },
                        { value: 'FAILED', label: 'Chưa đạt', active: 'border-rose-600 bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEvalResult(opt.value)}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                          evalResult === opt.value
                            ? opt.active
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Điểm (0–100)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={evalScore}
                        onChange={(e) => setEvalScore(e.target.value)}
                        placeholder="VD: 85"
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        Nhận xét của người phỏng vấn
                      </label>
                      <textarea
                        rows={2}
                        value={evalFeedback}
                        onChange={(e) => setEvalFeedback(e.target.value)}
                        placeholder="Nhận xét năng lực chuyên môn, giao tiếp..."
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white p-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveEvaluation(selectedRound)}
                      disabled={isSavingEvaluation}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50 dark:bg-primary dark:hover:bg-primary-dark cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{isSavingEvaluation ? 'Đang lưu...' : 'Lưu đánh giá'}</span>
                    </button>

                    {canFinalizeApp && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(selectedRound.result === 'PASSED' ||
                          selectedRound.result === 'ON_HOLD') && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextRound = (selectedRound.roundNumber || 1) + 1;
                              const candidateName =
                                selectedRound.application?.user?.name || 'Ứng viên';
                              const appId = selectedRound.applicationId;
                              setSelectedRound(null);
                              handleOpenScheduleModal(
                                undefined,
                                undefined,
                                appId,
                                nextRound,
                                `Phỏng vấn Vòng ${nextRound} - ${candidateName}`,
                              );
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-primary bg-primary/10 px-2.5 py-1.5 text-[11px] font-bold text-primary transition hover:bg-primary/20 cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Lên lịch vòng tiếp theo</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isUpdatingAppStatus}
                          onClick={() =>
                            handleQuickFinalizeApplication(selectedRound, 'SUITABLE')
                          }
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-200 cursor-pointer"
                        >
                          Chốt hồ sơ Phù hợp
                        </button>
                        <button
                          type="button"
                          disabled={isUpdatingAppStatus}
                          onClick={() =>
                            handleQuickFinalizeApplication(selectedRound, 'REJECTED')
                          }
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 cursor-pointer"
                        >
                          Chốt hồ sơ Chưa phù hợp
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Premature / Blocked Action Alert + "Bạn có muốn đổi lịch?" prompt */}
            {(reschedulePrompt?.round._id === selectedRound._id ||
              selectedRound.status === 'DECLINED') && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs dark:border-amber-800 dark:bg-amber-950/40"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-2">
                    <p className="font-semibold text-amber-900 dark:text-amber-200">
                      {reschedulePrompt?.round._id === selectedRound._id
                        ? reschedulePrompt.reason
                        : 'Ứng viên đã từ chối khung giờ phỏng vấn này.'}
                    </p>
                    <p className="font-bold text-slate-900 dark:text-white">
                      Bạn có muốn đổi lịch phỏng vấn cho ứng viên không?
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openRescheduleModal(selectedRound)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-amber-700 cursor-pointer"
                      >
                        <CalendarClock className="h-3.5 w-3.5" />
                        <span>Có, đổi lịch ngay</span>
                      </button>
                      {reschedulePrompt?.round._id === selectedRound._id && (
                        <button
                          type="button"
                          onClick={() => setReschedulePrompt(null)}
                          className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-900/40 cursor-pointer"
                        >
                          Để sau
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              {selectedRound.status === 'CANCELLED' ? (
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium mr-auto">
                  <X className="h-4 w-4 text-rose-500" />
                  <span>Lịch phỏng vấn này đã bị hủy</span>
                </div>
              ) : selectedRound.status === 'COMPLETED' ||
                selectedRound.status === 'NO_SHOW' ? (
                <>
                  <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-medium mr-auto">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <span>
                      {selectedRound.isOnline
                        ? 'Buổi phỏng vấn trực tuyến đã kết thúc'
                        : 'Buổi phỏng vấn trực tiếp đã kết thúc'}
                    </span>
                  </div>
                  {(!selectedRound.result || selectedRound.result === 'PENDING') && (
                    <button
                      type="button"
                      onClick={() => openRescheduleModal(selectedRound)}
                      className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 cursor-pointer"
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      <span>Đổi lịch lại</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => handleCancelRound(selectedRound)}
                    disabled={isUpdatingRound}
                    className="mr-auto rounded-xl border border-rose-200 px-3 py-2 text-xs font-bold text-rose-600 transition hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/30 disabled:opacity-50 cursor-pointer"
                  >
                    Hủy lịch
                  </button>

                  <button
                    type="button"
                    onClick={() => openRescheduleModal(selectedRound)}
                    className="flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 cursor-pointer"
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    <span>Đổi lịch</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleMarkCompleted(selectedRound)}
                    disabled={isUpdatingRound}
                    className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Hoàn thành</span>
                  </button>

                  {/* Online room actions — server-enforced, prompts reschedule when premature */}
                  {selectedRound.isOnline && (
                    <button
                      type="button"
                      onClick={() => handleSendOnlineInvite(selectedRound)}
                      disabled={isSendingInvite}
                      className="flex items-center gap-1.5 rounded-xl border border-primary bg-primary/5 px-3.5 py-2 text-xs font-bold text-primary transition hover:bg-primary/15 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{isSendingInvite ? 'Đang gửi...' : 'Gửi lời mời trực tuyến ngay'}</span>
                    </button>
                  )}

                  {selectedRound.isOnline &&
                    (selectedUsesExternal ? (
                      <a
                        href={selectedRound.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary-dark cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Mở cuộc họp ngoài</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleJoinMeeting(selectedRound)}
                        disabled={isJoiningRoom}
                        className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary-dark disabled:opacity-50 cursor-pointer"
                      >
                        <Video className="h-3.5 w-3.5" />
                        <span>{isJoiningRoom ? 'Đang kiểm tra...' : 'Vào phòng phỏng vấn'}</span>
                      </button>
                    ))}
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setReschedulePrompt(null);
                  setSelectedRound(null);
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL: SCHEDULE NEW INTERVIEW ROUND                                       */}
      {/* ========================================================================= */}
      {isScheduleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <CalendarIcon className="h-4 w-4" />
                </span>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Lên lịch phỏng vấn mới
                </h3>
              </div>
              <button
                onClick={() => setIsScheduleModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateInterview} className="mt-4 space-y-4 text-xs">
              {/* Candidate Selection */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300">
                  Chọn ứng viên <span className="text-rose-500">*</span>
                </label>
                {isLoadingCandidates ? (
                  <div className="mt-1 flex items-center gap-2 text-slate-400 text-xs py-2">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang tải danh sách ứng viên...</span>
                  </div>
                ) : (
                  <select
                    aria-label="Chọn ứng viên"
                    value={selectedAppId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedAppId(nextId);
                      void suggestNextRoundNumber(nextId);
                      const selected = candidatesList.find((c) => c._id === nextId);
                      if (selected && !title) {
                        setTitle(`Phỏng vấn chuyên môn - ${selected.userId?.name || 'Ứng viên'}`);
                      }
                    }}
                    required
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 shadow-xs focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white cursor-pointer"
                  >
                    <option value="">-- Chọn hồ sơ ứng tuyển --</option>
                    {candidatesList.map((app) => (
                      <option key={app._id} value={app._id}>
                        {app.userId?.name || 'Ứng viên'} - {app.jobId?.name || 'Vị trí'} (Trạng thái: {app.status})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Title, Round Type & Round Number */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-6">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">
                    Tiêu đề buổi phỏng vấn <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="VD: Phỏng vấn kỹ thuật Backend Vòng 1"
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">
                    Loại vòng phỏng vấn
                  </label>
                  <select
                    value={roundType}
                    onChange={(e: any) => setRoundType(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white cursor-pointer"
                  >
                    <option value="TECHNICAL">Kỹ thuật / Chuyên môn</option>
                    <option value="HR">Phỏng vấn HR / Phù hợp</option>
                    <option value="CULTURE">Văn hóa doanh nghiệp</option>
                    <option value="FINAL">Vòng chung kết / Ban giám đốc</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 dark:text-slate-300">
                    Vòng số
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={roundNumber}
                    onChange={(e) => setRoundNumber(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              {/* Date & Time (duration minimum 1h) */}
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Ngày phỏng vấn <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      min={toLocalDateInputValue(new Date())}
                      value={scheduleDate}
                      onChange={(e) => setScheduleDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Bắt đầu <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Kết thúc (tối thiểu 1h) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
                <DurationQuickBar
                  startTime={startTime}
                  endTime={endTime}
                  onSelectDuration={(mins) =>
                    setEndTime(addMinutesToTimeString(startTime, mins))
                  }
                />
                {createCandidateConflict && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{createCandidateConflict.reason}</span>
                  </div>
                )}
              </div>

              {/* Online / Offline Switch & Link/Location */}
              <InterviewModeFields
                isOnline={isOnline}
                onChangeMode={handleCreateModeChange}
                onlineChannel={onlineChannel}
                onChangeOnlineChannel={(ch) => {
                  setOnlineChannel(ch);
                  if (isOnline && isDefaultOnlineLocationText(location)) {
                    setLocation(
                      ch === 'EXTERNAL'
                        ? DEFAULT_ONLINE_EXTERNAL_LABEL
                        : DEFAULT_ONLINE_INTERNAL_LABEL,
                    );
                  }
                }}
                externalMeetingLink={externalMeetingLink}
                onChangeExternalMeetingLink={setExternalMeetingLink}
                location={location}
                onChangeLocation={setLocation}
                companyAddress={company?.address}
              />

              {/* Interviewer Selection */}
              <InterviewerPicker
                hrs={companyHrs}
                selectedIds={selectedInterviewerIds}
                onToggleId={handleToggleCreateInterviewer}
                isLoading={isLoadingHrs}
                busyReasonByHrId={createBusyReasonByHrId}
                suggestionNotice={createInterviewerSuggestionNotice}
              />

              {/* Notes */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300">
                  Ghi chú nội bộ
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú thêm về nội dung cần phỏng vấn..."
                  className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Email Notification Checkbox */}
              <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendEmailInvite}
                  onChange={(e) => setSendEmailInvite(e.target.checked)}
                  className="rounded text-primary focus:ring-primary h-4 w-4"
                />
                <span>Đồng thời gửi email thông báo chi tiết đến hòm thư ứng viên</span>
              </label>

              {/* Submit Buttons */}
              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsScheduleModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary-dark disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Đang lưu lịch...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Xác nhận tạo lịch</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: RESCHEDULE INTERVIEW ROUND (ĐỔI LỊCH & CHỜ XÁC NHẬN LẠI)          */}
      {/* ========================================================================= */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                  <CalendarClock className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Đổi lịch phỏng vấn
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {rescheduleTarget.application?.user?.name || 'Ứng viên'} •{' '}
                    {rescheduleTarget.application?.job?.name || 'Vị trí tuyển dụng'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/70 p-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
              Sau khi đổi lịch, hệ thống sẽ đặt lại trạng thái sang{' '}
              <strong>Chờ ứng viên xác nhận</strong>, lưu thông báo mới và gửi cập nhật realtime đến ứng viên.
            </div>

            <form onSubmit={handleSubmitReschedule} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300">
                  Tiêu đề buổi phỏng vấn <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={rescheduleTitle}
                  onChange={(e) => setRescheduleTitle(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Ngày mới <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      min={toLocalDateInputValue(new Date())}
                      value={rescheduleDate}
                      onChange={(e) => setRescheduleDate(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Bắt đầu mới <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="time"
                      required
                      value={rescheduleStartTime}
                      onChange={(e) => setRescheduleStartTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300">
                      Kết thúc (tối thiểu 1h) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="time"
                      required
                      value={rescheduleEndTime}
                      onChange={(e) => setRescheduleEndTime(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                </div>
                <DurationQuickBar
                  startTime={rescheduleStartTime}
                  endTime={rescheduleEndTime}
                  onSelectDuration={(mins) =>
                    setRescheduleEndTime(
                      addMinutesToTimeString(rescheduleStartTime, mins),
                    )
                  }
                />
                {rescheduleCandidateConflict && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <span>{rescheduleCandidateConflict.reason}</span>
                  </div>
                )}
              </div>

              <InterviewModeFields
                isOnline={rescheduleIsOnline}
                onChangeMode={handleRescheduleModeChange}
                onlineChannel={rescheduleOnlineChannel}
                onChangeOnlineChannel={(ch) => {
                  setRescheduleOnlineChannel(ch);
                  if (
                    rescheduleIsOnline &&
                    isDefaultOnlineLocationText(rescheduleLocation)
                  ) {
                    setRescheduleLocation(
                      ch === 'EXTERNAL'
                        ? DEFAULT_ONLINE_EXTERNAL_LABEL
                        : DEFAULT_ONLINE_INTERNAL_LABEL,
                    );
                  }
                }}
                externalMeetingLink={rescheduleExternalLink}
                onChangeExternalMeetingLink={setRescheduleExternalLink}
                location={rescheduleLocation}
                onChangeLocation={setRescheduleLocation}
                companyAddress={company?.address}
              />

              <InterviewerPicker
                hrs={companyHrs}
                selectedIds={rescheduleInterviewerIds}
                onToggleId={handleToggleRescheduleInterviewer}
                isLoading={isLoadingHrs}
                busyReasonByHrId={rescheduleBusyReasonByHrId}
              />

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300">
                  Lý do đổi lịch (hiển thị cho ứng viên)
                </label>
                <input
                  type="text"
                  value={rescheduleReason}
                  onChange={(e) => setRescheduleReason(e.target.value)}
                  placeholder="VD: Hội đồng phỏng vấn có lịch họp đột xuất, dời sang khung giờ phù hợp hơn"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300">
                  Ghi chú nội bộ
                </label>
                <textarea
                  rows={2}
                  value={rescheduleNotes}
                  onChange={(e) => setRescheduleNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rescheduleSendEmail}
                  onChange={(e) => setRescheduleSendEmail(e.target.checked)}
                  className="rounded text-primary focus:ring-primary h-4 w-4"
                />
                <span>Đồng thời gửi email thông báo lịch mới đến hòm thư ứng viên</span>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingReschedule}
                  className="flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-white shadow-md shadow-primary/25 transition hover:bg-primary-dark disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingReschedule ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                      <span>Đang lưu thay đổi...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Xác nhận đổi lịch</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SLOT OVERVIEW (ALL PARALLEL ROUNDS IN SAME HOUR)                   */}
      {/* ========================================================================= */}
      {slotOverview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Lịch phỏng vấn lúc {slotOverview.timeSlot}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Ngày {slotOverview.dateStr.split('-').reverse().join('/')} • {slotOverviewRounds.length} buổi phỏng vấn
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlotOverview(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {slotOverviewRounds.map((round) => {
                const interviewerSummary = formatInterviewerSummary(round, companyHrs);
                return (
                  <button
                    key={round._id}
                    type="button"
                    onClick={() => {
                      setSlotOverview(null);
                      setReschedulePrompt(null);
                      setSelectedRound(round);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-primary hover:bg-primary/5 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-primary cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {round.title}
                      </span>
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                        {toLocalTimeInputValue(round.scheduledAt)} → {toLocalTimeInputValue(round.scheduledEndAt)}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <User className="h-3 w-3 text-primary" />
                        <span>{round.application?.user?.name || 'Ứng viên'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        {round.isOnline ? (
                          <Video className="h-3 w-3 text-primary" />
                        ) : (
                          <MapPin className="h-3 w-3 text-emerald-600" />
                        )}
                        <span>{round.isOnline ? 'Online' : round.location || 'Trực tiếp'}</span>
                      </span>
                      {interviewerSummary.allNames.length > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3 text-slate-400" />
                          <span>{interviewerSummary.allNames.join(', ')}</span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const target = slotOverview;
                  setSlotOverview(null);
                  handleOpenScheduleModal(target.dateStr, target.timeSlot);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-primary-dark transition cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm lịch khung giờ này</span>
              </button>
              <button
                type="button"
                onClick={() => setSlotOverview(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
