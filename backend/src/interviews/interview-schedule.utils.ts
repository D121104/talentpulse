import {
  InterviewResult,
  InterviewRoundStatus,
} from './entities/interview-round.entity';

export type InterviewAccessErrorCode =
  | 'INTERVIEW_OFFLINE'
  | 'INTERVIEW_EXTERNAL_LINK'
  | 'INTERVIEW_CANCELLED'
  | 'INTERVIEW_COMPLETED'
  | 'INTERVIEW_DECLINED'
  | 'INTERVIEW_NOT_CONFIRMED'
  | 'INTERVIEW_NOT_STARTED'
  | 'INTERVIEW_ENDED';

export const DEFAULT_INTERNAL_ONLINE_LOCATION =
  'Trực tuyến qua TalentPulse Meeting';
export const DEFAULT_EXTERNAL_ONLINE_LOCATION =
  'Trực tuyến qua liên kết họp ngoài';

/**
 * Returns true when an interview uses an external HTTP(S) meeting URL
 * (such as Google Meet, Zoom, or Microsoft Teams) instead of an internal room.
 */
export function isExternalMeetingLink(meetingLink?: string | null): boolean {
  if (!meetingLink || typeof meetingLink !== 'string') return false;
  return /^https?:\/\/\S+/i.test(meetingLink.trim());
}

/**
 * Checks whether a location string is empty or still holds one of the default
 * online placeholder labels so offline scheduling requires a real address.
 */
export function isDefaultOnlineLocationLabel(location?: string | null): boolean {
  if (!location || typeof location !== 'string') return true;
  const normalized = location.trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized === DEFAULT_INTERNAL_ONLINE_LOCATION.toLowerCase() ||
    normalized === DEFAULT_EXTERNAL_ONLINE_LOCATION.toLowerCase()
  );
}

export interface InterviewRoomAccessEvaluation {
  allowed: boolean;
  code?: InterviewAccessErrorCode;
  message?: string;
  canReschedule?: boolean;
  scheduledAt?: string;
  scheduledEndAt?: string;
}

/**
 * Formats a timestamp strictly in Asia/Ho_Chi_Minh timezone so error messages
 * and notifications match Vietnam business hours regardless of server TZ.
 */
export function formatVietnamDateTime(dateInput: Date | string): {
  timeStr: string;
  dateStr: string;
  fullStr: string;
} {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    return {
      timeStr: '--:--',
      dateStr: '--/--/----',
      fullStr: 'không xác định',
    };
  }

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const dateParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);

  const pick = (parts: Intl.DateTimeFormatPart[], type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const timeStr = `${pick(timeParts, 'hour')}:${pick(timeParts, 'minute')}`;
  const dateStr = `${pick(dateParts, 'day')}/${pick(dateParts, 'month')}/${pick(
    dateParts,
    'year',
  )}`;

  return {
    timeStr,
    dateStr,
    fullStr: `${timeStr} ngày ${dateStr}`,
  };
}

export function formatVietnamWindowLabel(
  scheduledAt: Date | string,
  scheduledEndAt?: Date | string,
): string {
  const start = formatVietnamDateTime(scheduledAt);
  if (!scheduledEndAt) return start.fullStr;
  const end = formatVietnamDateTime(scheduledEndAt);
  if (start.dateStr === end.dateStr) {
    return `${start.timeStr} - ${end.timeStr} ngày ${start.dateStr}`;
  }
  return `${start.fullStr} đến ${end.fullStr}`;
}

/**
 * Evaluates whether a participant (HR or Candidate) can currently access an
 * online room or dispatch a live room invite.
 *
 * Room entry is strictly gated to `[scheduledAt, scheduledEndAt]` AND requires
 * candidate confirmation (`CONFIRMED` or already `IN_PROGRESS`).
 */
export function evaluateInterviewRoomAccess(
  round: {
    status: InterviewRoundStatus;
    scheduledAt: Date | string;
    scheduledEndAt: Date | string;
    isOnline?: boolean;
    result?: InterviewResult;
  },
  now: Date = new Date(),
  options: { requireOnline?: boolean } = {},
): InterviewRoomAccessEvaluation {
  const requireOnline = options.requireOnline !== false;
  const start = new Date(round.scheduledAt);
  const end = new Date(round.scheduledEndAt);
  const scheduledAtIso = Number.isNaN(start.getTime())
    ? undefined
    : start.toISOString();
  const scheduledEndAtIso = Number.isNaN(end.getTime())
    ? undefined
    : end.toISOString();

  if (requireOnline && round.isOnline === false) {
    return {
      allowed: false,
      code: 'INTERVIEW_OFFLINE',
      message:
        'Buổi phỏng vấn này theo hình thức trực tiếp (offline), không sử dụng phòng phỏng vấn trực tuyến.',
      canReschedule:
        round.status !== InterviewRoundStatus.COMPLETED &&
        round.status !== InterviewRoundStatus.CANCELLED,
      scheduledAt: scheduledAtIso,
      scheduledEndAt: scheduledEndAtIso,
    };
  }

  if (round.status === InterviewRoundStatus.CANCELLED) {
    return {
      allowed: false,
      code: 'INTERVIEW_CANCELLED',
      message: 'Lịch phỏng vấn này đã bị hủy.',
      canReschedule: false,
      scheduledAt: scheduledAtIso,
      scheduledEndAt: scheduledEndAtIso,
    };
  }

  if (
    round.status === InterviewRoundStatus.COMPLETED ||
    round.status === InterviewRoundStatus.NO_SHOW
  ) {
    return {
      allowed: false,
      code: 'INTERVIEW_COMPLETED',
      message: 'Buổi phỏng vấn này đã kết thúc.',
      canReschedule:
        round.status === InterviewRoundStatus.NO_SHOW ||
        !round.result ||
        round.result === InterviewResult.PENDING,
      scheduledAt: scheduledAtIso,
      scheduledEndAt: scheduledEndAtIso,
    };
  }

  if (round.status === InterviewRoundStatus.DECLINED) {
    return {
      allowed: false,
      code: 'INTERVIEW_DECLINED',
      message:
        'Ứng viên đã từ chối lịch phỏng vấn này. Vui lòng đổi sang khung giờ phù hợp hơn.',
      canReschedule: true,
      scheduledAt: scheduledAtIso,
      scheduledEndAt: scheduledEndAtIso,
    };
  }

  if (
    round.status === InterviewRoundStatus.PENDING_CONFIRMATION ||
    round.status === InterviewRoundStatus.RESCHEDULED
  ) {
    const startLabel = formatVietnamDateTime(round.scheduledAt).fullStr;
    return {
      allowed: false,
      code: 'INTERVIEW_NOT_CONFIRMED',
      message: `Ứng viên chưa xác nhận lịch phỏng vấn (${startLabel}). Phòng chỉ khả dụng sau khi ứng viên đồng ý và đến đúng giờ hẹn.`,
      canReschedule: true,
      scheduledAt: scheduledAtIso,
      scheduledEndAt: scheduledEndAtIso,
    };
  }

  // Status is CONFIRMED or IN_PROGRESS -> strictly enforce scheduled time window
  const nowMs = now.getTime();
  if (!Number.isNaN(start.getTime()) && nowMs < start.getTime()) {
    const windowLabel = formatVietnamWindowLabel(start, end);
    return {
      allowed: false,
      code: 'INTERVIEW_NOT_STARTED',
      message: `Chưa đến giờ phỏng vấn. Phòng phỏng vấn chỉ mở đúng khung giờ ${windowLabel}.`,
      canReschedule: true,
      scheduledAt: scheduledAtIso,
      scheduledEndAt: scheduledEndAtIso,
    };
  }

  if (!Number.isNaN(end.getTime()) && nowMs > end.getTime()) {
    const endLabel = formatVietnamDateTime(end).fullStr;
    return {
      allowed: false,
      code: 'INTERVIEW_ENDED',
      message: `Đã quá thời gian phỏng vấn (${endLabel}). Phòng phỏng vấn đã tự động đóng.`,
      canReschedule: true,
      scheduledAt: scheduledAtIso,
      scheduledEndAt: scheduledEndAtIso,
    };
  }

  return { allowed: true };
}

/**
 * Prevents premature status advancement (`IN_PROGRESS`, `COMPLETED`, `NO_SHOW`)
 * or evaluation (`PASSED`, `FAILED`) before candidate confirmation / start time.
 */
export function evaluatePrematureProgressMutation(
  round: {
    status: InterviewRoundStatus;
    scheduledAt: Date | string;
    scheduledEndAt: Date | string;
  },
  mutation: {
    status?: InterviewRoundStatus;
    result?: InterviewResult;
  },
  now: Date = new Date(),
): InterviewRoomAccessEvaluation {
  const advancesExecution =
    mutation.status === InterviewRoundStatus.IN_PROGRESS ||
    mutation.status === InterviewRoundStatus.COMPLETED ||
    mutation.status === InterviewRoundStatus.NO_SHOW ||
    (mutation.result !== undefined &&
      mutation.result !== InterviewResult.PENDING);

  if (!advancesExecution) {
    return { allowed: true };
  }

  if (round.status === InterviewRoundStatus.CANCELLED) {
    return {
      allowed: false,
      code: 'INTERVIEW_CANCELLED',
      message: 'Lịch phỏng vấn này đã bị hủy.',
      canReschedule: false,
    };
  }

  if (round.status === InterviewRoundStatus.DECLINED) {
    return {
      allowed: false,
      code: 'INTERVIEW_DECLINED',
      message:
        'Ứng viên đã từ chối lịch phỏng vấn này, không thể cập nhật kết quả hoặc bắt đầu buổi phỏng vấn.',
      canReschedule: true,
    };
  }

  if (
    round.status === InterviewRoundStatus.PENDING_CONFIRMATION ||
    round.status === InterviewRoundStatus.RESCHEDULED
  ) {
    return {
      allowed: false,
      code: 'INTERVIEW_NOT_CONFIRMED',
      message:
        'Ứng viên chưa xác nhận lịch phỏng vấn, không thể bắt đầu hoặc chốt kết quả trước khi phỏng vấn diễn ra.',
      canReschedule: true,
    };
  }

  const start = new Date(round.scheduledAt);
  if (!Number.isNaN(start.getTime()) && now.getTime() < start.getTime()) {
    return {
      allowed: false,
      code: 'INTERVIEW_NOT_STARTED',
      message: `Chưa đến giờ phỏng vấn (${
        formatVietnamDateTime(start).fullStr
      }), không thể bắt đầu hoặc chốt kết quả lúc này.`,
      canReschedule: true,
      scheduledAt: start.toISOString(),
    };
  }

  return { allowed: true };
}
