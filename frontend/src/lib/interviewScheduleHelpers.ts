import type { HrMember, InterviewParticipantItem, InterviewRoundItem } from './employerApi';

export const DEFAULT_ONLINE_INTERNAL_LABEL = 'Trực tuyến qua TalentPulse Meeting';
export const DEFAULT_ONLINE_EXTERNAL_LABEL = 'Trực tuyến qua liên kết họp ngoài';

export function isExternalMeetingUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\/\S+/i.test(url.trim());
}

export function isDefaultOnlineLocationText(location?: string | null): boolean {
  if (!location || typeof location !== 'string') return true;
  const normalized = location.trim().toLowerCase();
  if (!normalized) return true;
  return (
    normalized === DEFAULT_ONLINE_INTERNAL_LABEL.toLowerCase() ||
    normalized === DEFAULT_ONLINE_EXTERNAL_LABEL.toLowerCase()
  );
}

export function addMinutesToTimeString(
  timeStr: string,
  minutesToAdd: number,
): string {
  const [hStr, mStr] = (timeStr || '09:00').split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return '10:00';
  const totalMinutes = Math.min(23 * 60 + 59, Math.max(0, h * 60 + m + minutesToAdd));
  const nextH = Math.floor(totalMinutes / 60);
  const nextM = totalMinutes % 60;
  return `${String(nextH).padStart(2, '0')}:${String(nextM).padStart(2, '0')}`;
}

export function getDurationMinutesBetweenTimes(
  startTime: string,
  endTime: string,
): number | null {
  const [sh, sm] = (startTime || '').split(':').map(Number);
  const [eh, em] = (endTime || '').split(':').map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return null;
  return eh * 60 + em - (sh * 60 + sm);
}

export function buildGoogleMapsUrl(location: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.trim())}`;
}

/**
 * Formats a Date into `YYYY-MM-DD` strictly in local browser time
 * (avoids UTC timezone drift from `.toISOString().split('T')[0]`).
 */
export function toLocalDateInputValue(dateInput: Date | string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function toLocalTimeInputValue(dateInput: Date | string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '09:00';
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}

export function formatVietnamShortDateTime(dateInput: Date | string): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${min} ngày ${dd}/${mm}/${yyyy}`;
}

export function getMondayOfWeek(dateInput: Date | string): Date {
  const base = dateInput instanceof Date ? new Date(dateInput) : new Date(dateInput);
  const day = base.getDay();
  const diff = base.getDate() - day + (day === 0 ? -6 : 1);
  base.setDate(diff);
  base.setHours(0, 0, 0, 0);
  return base;
}

export interface ClientRoomReadiness {
  ready: boolean;
  code?:
    | 'INTERVIEW_OFFLINE'
    | 'INTERVIEW_CANCELLED'
    | 'INTERVIEW_COMPLETED'
    | 'INTERVIEW_DECLINED'
    | 'INTERVIEW_NOT_CONFIRMED'
    | 'INTERVIEW_NOT_STARTED'
    | 'INTERVIEW_ENDED';
  message?: string;
}

export function evaluateClientRoomJoinReadiness(
  round: Pick<
    InterviewRoundItem,
    'status' | 'scheduledAt' | 'scheduledEndAt' | 'isOnline'
  >,
  now: Date = new Date(),
): ClientRoomReadiness {
  if (!round.isOnline) {
    return {
      ready: false,
      code: 'INTERVIEW_OFFLINE',
      message:
        'Buổi phỏng vấn này theo hình thức trực tiếp (offline), không sử dụng phòng trực tuyến.',
    };
  }

  if (round.status === 'CANCELLED') {
    return {
      ready: false,
      code: 'INTERVIEW_CANCELLED',
      message: 'Lịch phỏng vấn này đã bị hủy.',
    };
  }

  if (round.status === 'COMPLETED' || round.status === 'NO_SHOW') {
    return {
      ready: false,
      code: 'INTERVIEW_COMPLETED',
      message: 'Buổi phỏng vấn này đã kết thúc.',
    };
  }

  if (round.status === 'DECLINED') {
    return {
      ready: false,
      code: 'INTERVIEW_DECLINED',
      message: 'Ứng viên đã từ chối lịch phỏng vấn này.',
    };
  }

  if (
    round.status === 'PENDING_CONFIRMATION' ||
    round.status === 'RESCHEDULED'
  ) {
    return {
      ready: false,
      code: 'INTERVIEW_NOT_CONFIRMED',
      message: `Lịch phỏng vấn đang chờ ứng viên xác nhận (${formatVietnamShortDateTime(round.scheduledAt)}).`,
    };
  }

  const start = new Date(round.scheduledAt);
  const end = new Date(round.scheduledEndAt);
  if (!Number.isNaN(start.getTime()) && now.getTime() < start.getTime()) {
    return {
      ready: false,
      code: 'INTERVIEW_NOT_STARTED',
      message: `Chưa đến giờ phỏng vấn. Phòng phỏng vấn chỉ mở đúng lúc ${formatVietnamShortDateTime(start)}.`,
    };
  }

  if (!Number.isNaN(end.getTime()) && now.getTime() > end.getTime()) {
    return {
      ready: false,
      code: 'INTERVIEW_ENDED',
      message: `Đã quá thời gian phỏng vấn (${formatVietnamShortDateTime(end)}). Phòng phỏng vấn đã tự động đóng.`,
    };
  }

  return { ready: true };
}

const ACTIVE_INTERVIEW_STATUSES = new Set([
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'IN_PROGRESS',
  'RESCHEDULED',
]);

export function getRoundInterviewerParticipants(
  round: InterviewRoundItem,
): InterviewParticipantItem[] {
  return (round.participants || []).filter(
    (p) => !p.isDeleted && (p.role === 'INTERVIEWER' || p.role === 'OBSERVER'),
  );
}

export function getRoundInterviewerIds(round: InterviewRoundItem): string[] {
  const fromParticipants = getRoundInterviewerParticipants(round)
    .map((p) => p.userId)
    .filter(Boolean);
  if (fromParticipants.length > 0) {
    return Array.from(new Set(fromParticipants));
  }
  const fallbackCreatorId = (round as { createdBy?: { _id?: string } }).createdBy?._id;
  return fallbackCreatorId ? [fallbackCreatorId] : [];
}

export function formatInterviewerSummary(
  round: InterviewRoundItem,
  hrsList: HrMember[] = [],
): { primaryName: string | null; extraCount: number; allNames: string[] } {
  const hrLookup = new Map(hrsList.map((hr) => [hr._id, hr.name || hr.email]));
  const names: string[] = [];

  for (const p of getRoundInterviewerParticipants(round)) {
    const resolved = p.user?.name || hrLookup.get(p.userId) || p.user?.email;
    if (resolved && !names.includes(resolved)) {
      names.push(resolved);
    }
  }

  if (names.length === 0) {
    const fallbackCreatorId = (round as { createdBy?: { _id?: string } }).createdBy?._id;
    const creatorName = fallbackCreatorId ? hrLookup.get(fallbackCreatorId) : undefined;
    if (creatorName) names.push(creatorName);
  }

  return {
    primaryName: names[0] || null,
    extraCount: Math.max(0, names.length - 1),
    allNames: names,
  };
}

export function findBusyInterviewersInWindow(
  rounds: InterviewRoundItem[],
  start: Date,
  end: Date,
  excludeRoundId?: string,
): Record<string, string> {
  const busyReasonByHrId: Record<string, string> = {};
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return busyReasonByHrId;
  }

  for (const round of rounds) {
    if (excludeRoundId && round._id === excludeRoundId) continue;
    if (!ACTIVE_INTERVIEW_STATUSES.has(round.status)) continue;

    const rStart = new Date(round.scheduledAt);
    const rEnd = new Date(round.scheduledEndAt);
    if (Number.isNaN(rStart.getTime()) || Number.isNaN(rEnd.getTime())) continue;

    if (rStart < end && rEnd > start) {
      const candidateLabel = round.application?.user?.name || round.title;
      const reason = `Bận ${toLocalTimeInputValue(rStart)}–${toLocalTimeInputValue(rEnd)} (${candidateLabel})`;
      for (const uid of getRoundInterviewerIds(round)) {
        if (!busyReasonByHrId[uid]) {
          busyReasonByHrId[uid] = reason;
        }
      }
    }
  }

  return busyReasonByHrId;
}

export function getRoundCandidateUserId(round: InterviewRoundItem): string | null {
  if (round.application?.user?._id) {
    return round.application.user._id;
  }
  const candidateParticipant = (round.participants || []).find(
    (p) => !p.isDeleted && p.role === 'CANDIDATE',
  );
  return candidateParticipant?.userId || null;
}

export function findCandidateConflictInWindow(
  rounds: InterviewRoundItem[],
  target: { applicationId?: string; candidateUserId?: string },
  start: Date,
  end: Date,
  excludeRoundId?: string,
): { round: InterviewRoundItem; reason: string } | null {
  if (
    (!target.applicationId && !target.candidateUserId) ||
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end <= start
  ) {
    return null;
  }

  for (const round of rounds) {
    if (excludeRoundId && round._id === excludeRoundId) continue;
    if (!ACTIVE_INTERVIEW_STATUSES.has(round.status)) continue;

    const rStart = new Date(round.scheduledAt);
    const rEnd = new Date(round.scheduledEndAt);
    if (Number.isNaN(rStart.getTime()) || Number.isNaN(rEnd.getTime())) continue;

    if (rStart < end && rEnd > start) {
      const matchesApp = Boolean(
        target.applicationId && round.applicationId === target.applicationId,
      );
      const matchesUser = Boolean(
        target.candidateUserId &&
          getRoundCandidateUserId(round) === target.candidateUserId,
      );
      if (matchesApp || matchesUser) {
        const jobTitle = round.application?.job?.name
          ? ` (${round.application.job.name})`
          : '';
        return {
          round,
          reason: `Ứng viên đã có lịch "${round.title}"${jobTitle} lúc ${toLocalTimeInputValue(rStart)}–${toLocalTimeInputValue(rEnd)}.`,
        };
      }
    }
  }

  return null;
}

export function validateScheduleWindowClient(
  start: Date,
  end: Date,
  now: Date = new Date(),
): string | null {
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 'Thời gian phỏng vấn không hợp lệ';
  }
  if (start.getTime() < now.getTime() - 5 * 60 * 1000) {
    return 'Thời gian bắt đầu phỏng vấn không được nằm trong quá khứ';
  }
  if (start.getTime() > now.getTime() + 365 * 24 * 60 * 60 * 1000) {
    return 'Không thể đặt lịch phỏng vấn quá 365 ngày kể từ hiện tại';
  }
  if (end <= start) {
    return 'Thời gian kết thúc phải diễn ra sau thời gian bắt đầu (không hỗ trợ lịch vắt qua nửa đêm trong cùng 1 ngày)';
  }
  const durationMs = end.getTime() - start.getTime();
  if (durationMs < 60 * 60 * 1000) {
    return 'Thời lượng mỗi buổi phỏng vấn tối thiểu là 1 giờ (60 phút)';
  }
  if (durationMs > 8 * 60 * 60 * 1000) {
    return 'Thời lượng mỗi buổi phỏng vấn tối đa là 8 giờ (480 phút)';
  }
  return null;
}

export function mergeRoundsById(
  primary: InterviewRoundItem[],
  secondary: InterviewRoundItem[],
): InterviewRoundItem[] {
  const byId = new Map<string, InterviewRoundItem>();
  for (const r of primary) {
    byId.set(r._id, r);
  }
  for (const r of secondary) {
    if (!byId.has(r._id)) {
      byId.set(r._id, r);
    }
  }
  return Array.from(byId.values());
}
