import { Clock, ExternalLink, MapPin, Users, Video } from 'lucide-react';
import type { HrMember } from '../../lib/employerApi';
import { getDurationMinutesBetweenTimes } from '../../lib/interviewScheduleHelpers';

export type OnlineChannelType = 'TALENTPULSE' | 'EXTERNAL';

const QUICK_DURATIONS = [60, 90, 120] as const;

interface DurationQuickBarProps {
  startTime: string;
  endTime: string;
  onSelectDuration: (minutes: number) => void;
}

export function DurationQuickBar({
  startTime,
  endTime,
  onSelectDuration,
}: DurationQuickBarProps) {
  const activeDuration = getDurationMinutesBetweenTimes(startTime, endTime);

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
        <Clock className="h-3.5 w-3.5" />
        <span>Chọn nhanh:</span>
      </span>
      {QUICK_DURATIONS.map((mins) => {
        const isActive = activeDuration === mins;
        return (
          <button
            key={mins}
            type="button"
            onClick={() => onSelectDuration(mins)}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
              isActive
                ? 'bg-primary text-white shadow-xs'
                : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
            }`}
          >
            {mins}p
          </button>
        );
      })}
      {activeDuration !== null && activeDuration > 0 && (
        <span className="ml-auto text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Thời lượng: <strong>{activeDuration} phút</strong>
        </span>
      )}
    </div>
  );
}

interface InterviewModeFieldsProps {
  isOnline: boolean;
  onChangeMode: (nextIsOnline: boolean) => void;
  onlineChannel: OnlineChannelType;
  onChangeOnlineChannel: (channel: OnlineChannelType) => void;
  externalMeetingLink: string;
  onChangeExternalMeetingLink: (val: string) => void;
  location: string;
  onChangeLocation: (val: string) => void;
  companyAddress?: string;
}

export function InterviewModeFields({
  isOnline,
  onChangeMode,
  onlineChannel,
  onChangeOnlineChannel,
  externalMeetingLink,
  onChangeExternalMeetingLink,
  location,
  onChangeLocation,
  companyAddress,
}: InterviewModeFieldsProps) {
  return (
    <div className="rounded-xl border border-slate-200 p-3.5 space-y-3 dark:border-slate-700">
      <div>
        <span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
          Hình thức phỏng vấn
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={isOnline}
            onClick={() => onChangeMode(true)}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
              isOnline
                ? 'border-primary bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
            }`}
          >
            <Video className="h-4 w-4 shrink-0" />
            <span>Phỏng vấn trực tuyến</span>
          </button>

          <button
            type="button"
            aria-pressed={!isOnline}
            onClick={() => onChangeMode(false)}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
              !isOnline
                ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
            }`}
          >
            <MapPin className="h-4 w-4 shrink-0" />
            <span>Phỏng vấn trực tiếp</span>
          </button>
        </div>
      </div>

      {isOnline ? (
        <div className="space-y-2.5 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/40">
          <div className="flex flex-wrap gap-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="radio"
                checked={onlineChannel === 'TALENTPULSE'}
                onChange={() => onChangeOnlineChannel('TALENTPULSE')}
                className="text-primary focus:ring-primary"
              />
              <span>Phòng video tích hợp TalentPulse</span>
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="radio"
                checked={onlineChannel === 'EXTERNAL'}
                onChange={() => onChangeOnlineChannel('EXTERNAL')}
                className="text-primary focus:ring-primary"
              />
              <span className="inline-flex items-center gap-1">
                <span>Link họp ngoài (Google Meet / Zoom / Teams)</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </span>
            </label>
          </div>

          {onlineChannel === 'EXTERNAL' && (
            <div>
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Đường dẫn cuộc họp <span className="text-rose-500">*</span>
              </label>
              <input
                type="url"
                value={externalMeetingLink}
                onChange={(e) => onChangeExternalMeetingLink(e.target.value)}
                placeholder="https://meet.google.com/abc-defg-hij"
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
              Địa điểm phỏng vấn trực tiếp <span className="text-rose-500">*</span>
            </label>
            {companyAddress && (
              <button
                type="button"
                onClick={() => onChangeLocation(companyAddress)}
                className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
              >
                Dùng địa chỉ công ty
              </button>
            )}
          </div>
          <input
            type="text"
            value={location}
            onChange={(e) => onChangeLocation(e.target.value)}
            placeholder="VD: Phòng họp 405, Tầng 4, Tòa nhà Bitexco, Q.1, TP.HCM"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>
      )}
    </div>
  );
}

interface InterviewerPickerProps {
  hrs: HrMember[];
  selectedIds: string[];
  onToggleId: (hrId: string) => void;
  isLoading?: boolean;
  busyReasonByHrId?: Record<string, string>;
  suggestionNotice?: string | null;
}

export function InterviewerPicker({
  hrs,
  selectedIds,
  onToggleId,
  isLoading,
  busyReasonByHrId = {},
  suggestionNotice,
}: InterviewerPickerProps) {
  return (
    <div className="rounded-xl border border-slate-200 p-3 space-y-2 dark:border-slate-700">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
          <Users className="h-3.5 w-3.5 text-primary" />
          <span>Người phỏng vấn ({selectedIds.length} đã chọn)</span>
        </span>
      </div>

      {suggestionNotice && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200">
          {suggestionNotice}
        </p>
      )}

      {isLoading ? (
        <p className="text-[11px] text-slate-400">Đang tải danh sách nhân sự HR...</p>
      ) : hrs.length === 0 ? (
        <p className="text-[11px] text-slate-400">
          Mặc định gán cho bạn (người tạo lịch).
        </p>
      ) : (
        <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto">
          {hrs.map((hr) => {
            const checked = selectedIds.includes(hr._id);
            const busyReason = busyReasonByHrId[hr._id];
            return (
              <label
                key={hr._id}
                title={busyReason || undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  checked && busyReason
                    ? 'border-amber-500 bg-amber-50 text-amber-900 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                    : checked
                      ? 'border-primary bg-primary/10 text-primary-dark dark:bg-primary/20 dark:text-blue-200'
                      : busyReason
                        ? 'border-amber-200 bg-amber-50/50 text-slate-600 hover:bg-amber-50 dark:border-amber-900/60 dark:bg-slate-800/60 dark:text-slate-300'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleId(hr._id)}
                  className="rounded text-primary focus:ring-primary h-3.5 w-3.5"
                />
                <span>{hr.name || hr.email}</span>
                {busyReason && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-900/70 dark:text-amber-200">
                    Đang bận giờ này
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
