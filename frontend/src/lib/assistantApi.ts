import { apiRequest, ApiError } from "./api";
import type { OnlineCV, UserCV } from "./cvTypes";

export type AssistantMode =
  | "JOB_SEARCH"
  | "CV_ANALYSIS"
  | "CV_JOB_COMPARISON"
  | "ADVICE";
export type AssistantState = "READY" | "DEGRADED" | "NO_EVIDENCE";

export const SUPPORTED_ASSISTANT_LOCALES = [
  "vi",
  "vi-VN",
  "en",
  "en-US",
] as const;
export type AssistantLocale = (typeof SUPPORTED_ASSISTANT_LOCALES)[number];
export const DEFAULT_ASSISTANT_LOCALE = "vi" as const;

/** Validate locale tags accepted by both the UI and assistant API. */
export function normalizeAssistantLocale(
  locale?: string,
): AssistantLocale | undefined {
  if (locale === undefined) return undefined;
  const normalized = locale.trim().toLowerCase();
  const supported = SUPPORTED_ASSISTANT_LOCALES.find(
    (candidate) => candidate.toLowerCase() === normalized,
  );
  if (!supported) throw new Error(`Unsupported assistant locale: ${locale}`);
  return supported;
}

/** Resolve i18next's selected language to the API's canonical base locale. */
export function assistantLocaleForUi(language?: string): "vi" | "en" {
  if (!language) return DEFAULT_ASSISTANT_LOCALE;
  const normalized = language.trim().toLowerCase();
  const supported = SUPPORTED_ASSISTANT_LOCALES.some(
    (candidate) => candidate.toLowerCase() === normalized,
  );
  if (!supported) return DEFAULT_ASSISTANT_LOCALE;
  return normalized.startsWith("en") ? "en" : "vi";
}

export interface AssistantFilterInput {
  location?: string;
  workMode?: "onsite" | "hybrid" | "remote";
  employmentType?: string;
  experienceLevel?: string;
  minSalary?: number;
  maxSalary?: number;
  skills?: string[];
}

export interface AssistantCitation {
  sourceId: string;
  sourceType: "JOB" | "CV" | "APPLICATION";
  label?: string;
}

export interface AssistantBlock {
  type: string;
  text?: string;
  data?: Record<string, unknown>;
}

export interface AssistantGenerationMetadata {
  source: "llm" | "deterministic_fallback";
  fallbackReason: null | "provider_error" | "validation_error" | "locale_mismatch" | "insufficient_evidence" | "empty_answer";
}

export interface AssistantMessage {
  _id: string;
  role: "USER" | "ASSISTANT";
  status: "PROCESSING" | "COMPLETED" | "FAILED";
  content: string | null;
  clientMessageId: string | null;
  blocks: AssistantBlock[] | null;
  citations: AssistantCitation[] | null;
  generationMetadata: AssistantGenerationMetadata | null;
  filterState?: Record<string, unknown> | null;
  errorCode?: string | null;
  createdAt: string;
}

export interface AssistantSession {
  _id: string;
  mode: AssistantMode;
  title?: string | null;
  archivedAt?: string | null;
}

export interface AssistantSessionResponse {
  userMessage: AssistantMessage;
  assistantMessage?: AssistantMessage;
}

export interface AssistantCvOption {
  key: string;
  id: string;
  title: string;
  source: "online" | "upload";
  disabled: boolean;
  status?: string;
}

export interface AssistantConsentPolicy {
  purpose: string;
  consentVersion: string;
  policyHash: string;
}

export interface AssistantConsent {
  _id: string;
  consentVersion: string;
  policyHash: string;
  status: "GRANTED" | "REVOKED";
  grantedAt?: string | null;
  revokedAt?: string | null;
}

export interface AssistantQuota {
  usedToday: number;
  limit: number | null;
  remaining: number | null;
  isUnlimited: boolean;
  timezone: string;
}

export interface AssistantConsentMutation extends Pick<AssistantConsentPolicy, "consentVersion" | "policyHash"> {
  source: string;
  sourceMetadata?: Record<string, string>;
}

export const assistantApi = {
  createSession: (mode: AssistantMode, accessToken: string) =>
    apiRequest<AssistantSession>("/ai/candidate-assistant/sessions", {
      method: "POST",
      body: { mode },
      accessToken,
    }),

  sendMessage: (
    sessionId: string,
    input: {
      content: string;
      clientMessageId: string;
      jobIds?: string[];
      cvId?: string;
      cvSource?: "upload" | "online";
      filters?: AssistantFilterInput;
      /** Optional for backwards compatibility; UI callers send an explicit locale. */
      locale?: string;
    },
    accessToken: string
  ) => {
    const locale = normalizeAssistantLocale(input.locale);
    return apiRequest<AssistantSessionResponse>(
      `/ai/candidate-assistant/sessions/${encodeURIComponent(
        sessionId
      )}/messages`,
      {
        method: "POST",
        body: locale ? { ...input, locale } : input,
        accessToken,
      },
    );
  },

  quota: (accessToken: string) =>
    apiRequest<AssistantQuota>("/ai/candidate-assistant/quota", {
      accessToken,
    }),

  listCvOptions: async (accessToken: string): Promise<AssistantCvOption[]> => {
    const [uploaded, online] = await Promise.all([
      apiRequest<UserCV[]>("/user-cvs", { accessToken }),
      apiRequest<OnlineCV[]>("/online-cvs", { accessToken }),
    ]);
    return [
      ...uploaded.map((cv): AssistantCvOption => {
        const ready =
          cv.parseStatus === "READY" &&
          Boolean(cv.contentHash?.trim()) &&
          Boolean(cv.parsedText?.trim());
        const status = ready
          ? undefined
          : cv.parseStatus === "PENDING"
            ? "Đang chờ xử lý"
            : cv.parseStatus === "PROCESSING"
              ? "Đang xử lý"
              : cv.parseStatus === "FAILED"
                ? "Xử lý thất bại · hãy tải lại CV"
                : "Không đọc được nội dung · hãy tải lại CV";
        return {
          key: `upload:${cv._id}`,
          id: cv._id,
          title: cv.title || "CV của tôi",
          source: "upload",
          disabled: !ready,
          status,
        };
      }),
      ...online.map((cv): AssistantCvOption => ({
        key: `online:${cv._id}`,
        id: cv._id,
        title: cv.title || cv.fullName || "CV online",
        source: "online",
        disabled: false,
      })),
    ];
  },

  consentPolicy: (accessToken: string) =>
    apiRequest<AssistantConsentPolicy>(
      "/ai/candidate-assistant/consent/policy",
      { accessToken }
    ),

  currentConsent: (accessToken: string) =>
    apiRequest<AssistantConsent | null>(
      "/ai/candidate-assistant/consent/current",
      { accessToken }
    ),

  grantConsent: (input: AssistantConsentMutation, accessToken: string) =>
    apiRequest<AssistantConsent>("/ai/candidate-assistant/consent/grant", {
      method: "POST",
      body: input,
      accessToken,
    }),

  revokeConsent: (input: AssistantConsentMutation, accessToken: string) =>
    apiRequest<AssistantConsent>("/ai/candidate-assistant/consent/revoke", {
      method: "POST",
      body: input,
      accessToken,
    }),
};

export function isAssistantUnavailable(error: unknown): boolean {
  return error instanceof ApiError && !error.code && [404, 405, 501].includes(error.status);
}

export function assistantErrorFeedback(error: unknown, operation: "setup" | "send" = "send"): { message: string; retry: boolean; retryLabel?: string } {
  const code = getAssistantErrorCode(error);
  const known: Record<string, [string, boolean]> = {
    AI_INVALID_RESPONSE: ["AI trả về câu trả lời không hợp lệ. Hãy thử tạo lại câu trả lời.", true],
    AI_PROVIDER_ERROR: ["Dịch vụ AI gặp lỗi khi tạo câu trả lời. Hãy thử lại sau ít phút.", true],
    AI_TIMEOUT: ["AI phản hồi quá thời gian chờ. Bạn có thể thử lại.", true],
    AI_RATE_LIMITED: ["Dịch vụ AI đang nhận quá nhiều yêu cầu. Hãy chờ ít phút rồi thử lại.", true],
    AI_UNAVAILABLE: ["Dịch vụ AI tạm thời không khả dụng. Hãy thử lại sau.", true],
    AI_REQUEST_INTERRUPTED: ["Yêu cầu đã bị gián đoạn. Bạn có thể thử lại.", true],
    REQUEST_INTERRUPTED: ["Yêu cầu đã bị gián đoạn. Bạn có thể thử lại.", true],
    AI_CONSENT_REQUIRED: ["Đồng ý trợ lý AI không còn hiệu lực. Hãy kiểm tra lại phần quản lý CV.", false],
    AI_DAILY_QUOTA_EXCEEDED: ["Bạn đã dùng hết hạn mức trợ lý AI hôm nay. Hãy quay lại vào ngày mai hoặc nâng cấp gói.", false],
    CV_NOT_READY: ["CV chưa có nội dung đọc được để phân tích. Với CV online, hãy bổ sung nội dung; với tệp tải lên, hãy kiểm tra trạng thái xử lý tại Quản lý CV.", false],
    ASSISTANT_JOB_REQUIRED: ["Hãy chọn một việc làm còn hoạt động bằng mã việc làm để so sánh với CV.", false],
    ASSISTANT_CV_REQUIRED: ["Hãy chọn CV trong phần CV, việc làm & bộ lọc trước khi gửi câu hỏi.", false],
    ASSISTANT_INVALID_SALARY: ["Bộ lọc mức lương chưa hợp lệ. Mức lương phải không âm và mức tối thiểu không được lớn hơn mức tối đa.", false],
    AI_SESSION_ARCHIVED: ["Cuộc trò chuyện đã được lưu trữ. Hãy đổi chế độ để bắt đầu cuộc trò chuyện mới.", false],
    AI_RESPONSE_MISSING: ["Máy chủ chưa trả về câu trả lời. Bạn có thể kiểm tra lại yêu cầu.", true],
    AI_REQUEST_PROCESSING: ["Yêu cầu vẫn đang được xử lý. Hãy chờ một lát rồi kiểm tra lại.", true],
  };
  if (code && Object.prototype.hasOwnProperty.call(known, code)) {
    const [message, retry] = known[code];
    return { message, retry, ...(code === "AI_REQUEST_PROCESSING" || code === "AI_RESPONSE_MISSING" ? { retryLabel: "Kiểm tra lại" } : {}) };
  }
  if (error instanceof ApiError) {
    if (operation === "send" && error.status === 404) return { message: error.message === "Chat session not found"
      ? "Không tìm thấy cuộc trò chuyện. Hãy đổi chế độ để bắt đầu cuộc trò chuyện mới."
      : "Không tìm thấy cuộc trò chuyện hoặc dữ liệu đã chọn. Hãy kiểm tra CV, việc làm hoặc đổi chế độ để bắt đầu cuộc trò chuyện mới.", retry: false };
    if (error.status === 409) return /already active/i.test(error.message)
      ? { message: "Yêu cầu vẫn đang được xử lý. Hãy chờ một lát rồi kiểm tra lại.", retry: true, retryLabel: "Kiểm tra lại" }
      : { message: "Cuộc trò chuyện đã lưu trữ hoặc trạng thái yêu cầu đã thay đổi. Hãy đổi chế độ để bắt đầu cuộc trò chuyện mới.", retry: false };
    if ([400, 422].includes(error.status)) return { message: "Thông tin gửi lên chưa hợp lệ. Hãy kiểm tra câu hỏi, bộ lọc và CV đã chọn; chế độ Hỏi về việc cần một mã việc làm còn hoạt động.", retry: false };
    if (error.status === 401) return { message: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.", retry: false };
    if (error.status === 403) return { message: "Bạn không có quyền dùng trợ lý hoặc dữ liệu đã chọn. Hãy kiểm tra quyền truy cập và CV.", retry: false };
    if (isAssistantUnavailable(error)) return { message: "Trợ lý AI chưa được bật ở môi trường này.", retry: false };
    if (error.status === 429) return { message: "Có quá nhiều yêu cầu. Hãy chờ ít phút rồi thử lại.", retry: true };
    if (error.status >= 500) return { message: "Máy chủ gặp sự cố khi xử lý yêu cầu. Hãy thử lại sau.", retry: true };
  }
  if (error instanceof TypeError && /fetch|network|load failed/i.test(error.message)) return { message: "Không thể kết nối máy chủ. Hãy kiểm tra kết nối mạng rồi thử lại.", retry: true };
  return { message: "Không thể hoàn tất yêu cầu trợ lý. Hãy thử lại sau.", retry: true };
}

export function getAssistantErrorCode(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  return error.code ?? null;
}
