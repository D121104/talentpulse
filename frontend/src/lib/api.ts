import type {
  AuthSession,
  LoginInput,
  RegisterHrInput,
  RegisterInput,
} from "../auth/types";

const LOCAL_API_URL = (
  import.meta.env.VITE_API_URL ?? "http://localhost:8000/api/v1"
).replace(/\/$/, "");

function isLocalBrowser() {
  return (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1")
  );
}

/** Production traffic stays same-origin so cookies and CloudFront routing remain aligned. */
export const API_URL = isLocalBrowser() ? LOCAL_API_URL : "/api/v1";

export interface ApiFieldError {
  field: string;
  messages: string[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string | null = null,
    public readonly errors: ApiFieldError[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const GENERIC_VALIDATION_MESSAGES = new Set([
  "Dữ liệu gửi lên không hợp lệ",
  "Bad Request",
  "Validation failed",
  "Unprocessable Entity",
]);

const EXACT_ERROR_TRANSLATIONS: Record<string, string> = {
  "Missing credentials": "Vui lòng nhập đầy đủ email và mật khẩu.",
  Unauthorized:
    "Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.",
  "Token không hợp lệ!":
    "Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.",
  "Forbidden resource": "Bạn không có quyền thực hiện thao tác này.",
  Forbidden: "Bạn không có quyền thực hiện thao tác này.",
  "Not Found": "Không tìm thấy dữ liệu hoặc đường dẫn yêu cầu.",
  "Bad Request": "Yêu cầu không hợp lệ. Vui lòng kiểm tra lại thông tin.",
  "Payload Too Large":
    "Tệp hoặc dữ liệu tải lên vượt quá dung lượng cho phép.",
  "Too Many Requests": "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
  "Internal server error":
    "Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.",
  "Internal Server Error":
    "Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.",
  "Service Unavailable": "Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau.",
  "Bad Gateway": "Không thể kết nối đến máy chủ dịch vụ. Vui lòng thử lại sau.",
  "Gateway Timeout": "Máy chủ phản hồi quá hạn. Vui lòng thử lại sau.",
};

function getHttpStatusFallbackMessage(status?: number): string {
  switch (status) {
    case 400:
    case 422:
      return "Thông tin gửi lên chưa hợp lệ. Vui lòng kiểm tra lại.";
    case 401:
      return "Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy dữ liệu yêu cầu.";
    case 409:
      return "Dữ liệu đã tồn tại hoặc xung đột với trạng thái hiện tại.";
    case 413:
      return "Tệp hoặc dữ liệu tải lên vượt quá dung lượng cho phép.";
    case 429:
      return "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.";
    default:
      if (typeof status === "number" && status >= 500) {
        return "Hệ thống đang gặp sự cố tạm thời. Vui lòng thử lại sau.";
      }
      return "Đã xảy ra lỗi. Vui lòng thử lại.";
  }
}

function normalizeServerErrorText(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (EXACT_ERROR_TRANSLATIONS[trimmed]) {
    return EXACT_ERROR_TRANSLATIONS[trimmed];
  }
  if (/^Cannot (GET|POST|PUT|PATCH|DELETE) /i.test(trimmed)) {
    return "Không tìm thấy chức năng hoặc đường dẫn API yêu cầu.";
  }
  return trimmed;
}

function normalizeFieldErrors(rawErrors: unknown): ApiFieldError[] {
  if (!Array.isArray(rawErrors)) return [];
  const normalized: ApiFieldError[] = [];
  for (const item of rawErrors) {
    if (!item || typeof item !== "object") continue;
    const record = item as { field?: unknown; messages?: unknown };
    const field = typeof record.field === "string" ? record.field.trim() : "";
    const messages = Array.isArray(record.messages)
      ? record.messages
          .filter((msg): msg is string => typeof msg === "string")
          .map((msg) => normalizeServerErrorText(msg))
          .filter(Boolean)
      : [];
    if (messages.length > 0) {
      normalized.push({ field, messages });
    }
  }
  return normalized;
}

/**
 * Extract user-facing error message, error code, and field errors from an API error body.
 */
export function extractApiError(
  payload: unknown,
  status?: number,
  fallbackMessage?: string,
): { message: string; code: string | null; errors: ApiFieldError[] } {
  const body = (
    payload && typeof payload === "object" ? payload : null
  ) as Record<string, unknown> | null;
  const nested =
    body?.data && typeof body.data === "object"
      ? (body.data as Record<string, unknown>)
      : null;

  const code =
    typeof body?.code === "string"
      ? body.code
      : typeof nested?.code === "string"
        ? nested.code
        : null;

  const errors = normalizeFieldErrors(body?.errors ?? nested?.errors);
  const uniqueFieldMessages: string[] = [];
  const seen = new Set<string>();
  for (const item of errors) {
    for (const msg of item.messages) {
      if (!seen.has(msg)) {
        seen.add(msg);
        uniqueFieldMessages.push(msg);
      }
    }
  }

  const rawMessageSource = body?.message ?? nested?.message ?? body?.error;
  const rawMessage = Array.isArray(rawMessageSource)
    ? rawMessageSource
        .filter((m): m is string => typeof m === "string")
        .map((m) => m.trim())
        .filter(Boolean)
        .join("; ")
    : typeof rawMessageSource === "string"
      ? rawMessageSource.trim()
      : "";

  const isGenericRaw =
    !rawMessage || GENERIC_VALIDATION_MESSAGES.has(rawMessage);
  let message = isGenericRaw ? "" : normalizeServerErrorText(rawMessage);

  if (!message && uniqueFieldMessages.length > 0) {
    const preview = uniqueFieldMessages.slice(0, 3).join("; ");
    message =
      uniqueFieldMessages.length > 3
        ? `${preview} (và ${uniqueFieldMessages.length - 3} lỗi khác)`
        : preview;
  }

  if (!message || GENERIC_VALIDATION_MESSAGES.has(message)) {
    message =
      fallbackMessage ||
      (rawMessage ? normalizeServerErrorText(rawMessage) : "") ||
      getHttpStatusFallbackMessage(status);
  }

  return { message, code, errors };
}

/**
 * Parse a failed Fetch Response into a structured ApiError without crashing on non-JSON payloads.
 */
export async function parseApiErrorResponse(
  response: Response,
  fallbackMessage?: string,
): Promise<ApiError> {
  const payload = await response.json().catch(() => null);
  const extracted = extractApiError(payload, response.status, fallbackMessage);
  return new ApiError(
    extracted.message,
    response.status,
    extracted.code,
    extracted.errors,
  );
}

type RequestOptions = Omit<RequestInit, "body"> & {
  body?: unknown;
  accessToken?: string | null;
  retryAfterRefresh?: boolean;
};

let refreshHandler: (() => Promise<string | null>) | null = null;

export function configureRefreshHandler(
  handler: (() => Promise<string | null>) | null,
) {
  refreshHandler = handler;
}

async function parseResponse<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => null);
  const data = payload?.data ?? payload;

  if (!response.ok) {
    const extracted = extractApiError(payload, response.status);
    throw new ApiError(
      extracted.message,
      response.status,
      extracted.code,
      extracted.errors,
    );
  }

  return data as T;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  return parseResponse<T>(await apiResponse(path, options));
}

/** Shared authenticated transport for JSON and streaming consumers. */
export async function apiResponse(
  path: string,
  options: RequestOptions = {},
): Promise<Response> {
  const {
    body,
    accessToken,
    retryAfterRefresh = true,
    headers,
    ...requestOptions
  } = options;
  const response = await fetch(`${API_URL}${path}`, {
    ...requestOptions,
    credentials: "include",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  if (response.status === 401 && retryAfterRefresh && refreshHandler) {
    const refreshedAccessToken = await refreshHandler();
    if (refreshedAccessToken) {
      return apiResponse(path, {
        ...options,
        accessToken: refreshedAccessToken,
        retryAfterRefresh: false,
      });
    }
  }

  return response;
}

export const authApi = {
  login: (input: LoginInput) =>
    apiRequest<AuthSession>("/auth/login", { method: "POST", body: input }),
  register: (input: RegisterInput) =>
    apiRequest<{ user: AuthSession["user"] }>("/auth/register", {
      method: "POST",
      body: input,
    }),
  registerHr: (input: RegisterHrInput) =>
    apiRequest<{ user: AuthSession["user"] }>("/auth/hr/register", {
      method: "POST",
      body: input,
    }),
  refresh: () =>
    apiRequest<AuthSession>("/auth/refresh", {
      method: "POST",
      retryAfterRefresh: false,
    }),
  account: (accessToken: string) =>
    apiRequest<{ user: AuthSession["user"] }>("/auth/account", { accessToken }),
  logout: (accessToken: string) =>
    apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
      accessToken,
    }),
  exchangeGoogleCode: (code: string) =>
    apiRequest<AuthSession>("/auth/google/exchange", {
      method: "POST",
      body: { code },
    }),
  verifyAccount: (token: string) =>
    apiRequest<{ message: string; user: AuthSession["user"] }>(
      "/auth/verify-account",
      {
        method: "POST",
        body: { token },
      },
    ),
  resendVerification: (data: { email?: string; userId?: string }) =>
    apiRequest<{ message: string }>("/auth/resend-verification", {
      method: "POST",
      body: data,
    }),
  forgotPassword: (email: string) =>
    apiRequest<{ message: string; email: string }>('/auth/forgot-password', {
      method: 'POST',
      body: { email },
    }),
  verifyOtp: (otp: string) =>
    apiRequest<{ message: string; email: string; token: string }>('/otps/verify-otp', {
      method: 'POST',
      body: { otp },
    }),
  resetPassword: (data: { token: string; password: string }) =>
    apiRequest<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: data,
    }),
};

export function getGoogleLoginUrl() {
  return `${API_URL}/auth/google`;
}
