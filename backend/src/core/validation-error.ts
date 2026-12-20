import { BadRequestException } from '@nestjs/common';
import { ValidationError } from 'class-validator';

export interface ValidationFieldError {
  field: string;
  messages: string[];
}

export interface ValidationErrorResponse {
  message: string;
  errors: ValidationFieldError[];
}

const GENERIC_VALIDATION_MESSAGE = 'Dữ liệu gửi lên không hợp lệ';

const FIELD_LABELS: Record<string, string> = {
  // Auth & User
  email: 'Email',
  password: 'Mật khẩu',
  newPassword: 'Mật khẩu mới',
  oldPassword: 'Mật khẩu hiện tại',
  currentPassword: 'Mật khẩu hiện tại',
  confirmPassword: 'Xác nhận mật khẩu',
  name: 'Họ và tên',
  fullName: 'Họ và tên',
  age: 'Tuổi',
  gender: 'Giới tính',
  phone: 'Số điện thoại',
  address: 'Địa chỉ',
  avatar: 'Ảnh đại diện',
  role: 'Vai trò',
  token: 'Mã xác thực',
  otp: 'Mã OTP',
  code: 'Mã xác thực',

  // Company & Job
  company: 'Thông tin công ty',
  companyId: 'Công ty',
  companyName: 'Tên công ty',
  taxCode: 'Mã số thuế',
  companyScale: 'Quy mô công ty',
  scale: 'Quy mô công ty',
  website: 'Website',
  logo: 'Logo công ty',
  industry: 'Lĩnh vực',
  jobId: 'Công việc',
  salary: 'Mức lương',
  level: 'Cấp bậc',
  workingModel: 'Hình thức làm việc',
  education: 'Học vấn',
  benefits: 'Phúc lợi',
  categories: 'Ngành nghề',
  skills: 'Kỹ năng',
  description: 'Mô tả',
  quantity: 'Số lượng tuyển',
  location: 'Địa điểm làm việc',
  lat: 'Vĩ độ',
  lon: 'Kinh độ',
  startDate: 'Ngày bắt đầu',
  endDate: 'Ngày hết hạn',

  // CV & Career Profile
  contentVersion: 'Phiên bản hồ sơ',
  expectedContentVersion: 'Phiên bản CV',
  expectedProfileVersion: 'Phiên bản hồ sơ dự kiến',
  expectedVersion: 'Phiên bản dữ liệu',
  title: 'Tiêu đề',
  position: 'Vị trí ứng tuyển',
  link: 'Liên kết',
  headline: 'Tiêu đề nghề nghiệp',
  objective: 'Mục tiêu nghề nghiệp',
  careerObjective: 'Mục tiêu nghề nghiệp',
  expectedSalaryVndMonthly: 'Lương mong muốn',
  templateType: 'Mẫu CV',
  locale: 'Ngôn ngữ',
  certificates: 'Chứng chỉ',
  issuer: 'Đơn vị cấp',
  projects: 'Dự án',
  experience: 'Kinh nghiệm',
  languages: 'Ngôn ngữ',
  awards: 'Giải thưởng',
  activities: 'Hoạt động',

  // Applications, Interviews, Payments & Moderation
  cvId: 'CV',
  cvSource: 'Nguồn CV',
  coverLetter: 'Thư giới thiệu',
  applicationId: 'Đơn ứng tuyển',
  roundType: 'Loại vòng phỏng vấn',
  roundNumber: 'Số thứ tự vòng',
  scheduledAt: 'Thời gian bắt đầu',
  scheduledEndAt: 'Thời gian kết thúc',
  meetingLink: 'Liên kết phòng họp',
  notes: 'Ghi chú',
  note: 'Ghi chú',
  interviewerIds: 'Người phỏng vấn',
  interviewerFeedback: 'Nhận xét phỏng vấn',
  score: 'Điểm đánh giá',
  rating: 'Số sao đánh giá',
  comment: 'Nhận xét',
  reason: 'Lý do',
  action: 'Hành động',
  planType: 'Loại gói',
  billingCycle: 'Chu kỳ thanh toán',
  price: 'Giá gói',
  originalPrice: 'Giá gốc',
  durationDays: 'Thời hạn gói',
  content: 'Nội dung',
  message: 'Nội dung tin nhắn',
  url: 'Đường dẫn tệp',
  fileType: 'Định dạng tệp',
};

const CONSTRAINT_MESSAGES: Record<string, string> = {
  isEmail: 'Email không đúng định dạng',
  isEnum: 'Giá trị không hợp lệ',
  isInt: 'Giá trị phải là số nguyên',
  isNumber: 'Giá trị phải là số hợp lệ',
  isBoolean: 'Giá trị phải là đúng/sai',
  isDate: 'Ngày giờ không hợp lệ',
  isArray: 'Giá trị phải là danh sách',
  isObject: 'Dữ liệu phải là đối tượng hợp lệ',
  isNotEmptyObject: 'Thông tin không được để trống',
  isString: 'Giá trị phải là chuỗi',
  isUUID: 'Mã định danh (UUID) không hợp lệ',
  isUrl: 'Đường dẫn (URL) không hợp lệ',
  isNotEmpty: 'không được để trống',
  isDefined: 'là bắt buộc',
  min: 'nhỏ hơn mức tối thiểu',
  max: 'lớn hơn mức tối đa',
  minLength: 'ngắn hơn mức tối thiểu',
  maxLength: 'dài hơn mức tối đa',
  length: 'có độ dài không hợp lệ',
  arrayMaxSize: 'có quá nhiều phần tử',
  matches: 'không đúng định dạng yêu cầu',
  whitelistValidation: 'Trường này không được phép cập nhật',
  profileAggregateLimit: 'Hồ sơ nghề nghiệp vượt quá giới hạn cho phép',
};

const RAW_ENGLISH_CLASS_VALIDATOR_PATTERNS = [
  /should not exist/i,
  /must be longer than/i,
  /must be shorter than/i,
  /must not be less than/i,
  /must not be greater than/i,
  /must contain no more than/i,
  /should not be empty/i,
  /should not be null or undefined/i,
  /must match .* regular expression/i,
  /must be an? (email|integer|number|boolean|string|array|object|uuid|date|enum|url)/i,
  /must be one of the following values/i,
  /must be a valid enum value/i,
  /each value in/i,
  /^.+ cannot be empty$/i,
  /^.+ is required$/i,
  /^Invalid .+$/i,
  /^.+ must be at least \d+/i,
];

function formatPath(parent: string, property: string): string {
  if (!parent) return property;
  return /^\d+$/.test(property)
    ? `${parent}[${property}]`
    : `${parent}.${property}`;
}

function fieldLabel(path: string): string {
  const property =
    path
      .split('.')
      .pop()
      ?.replace(/\[\d+\]$/, '') || path;
  return FIELD_LABELS[property] || 'Trường dữ liệu';
}

function hasSafeCustomVietnameseMessage(rawMessage?: string): boolean {
  if (!rawMessage || typeof rawMessage !== 'string') return false;
  const trimmed = rawMessage.trim();
  if (!trimmed) return false;
  if (
    RAW_ENGLISH_CLASS_VALIDATOR_PATTERNS.some((pattern) =>
      pattern.test(trimmed),
    )
  ) {
    return false;
  }
  return /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/.test(
    trimmed,
  );
}

function formatNumericConstraint(
  constraint: string,
  rawMessage: string,
  label: string,
): string | null {
  if (constraint === 'minLength') {
    const match = /longer than or equal to (\d+) characters/i.exec(rawMessage);
    if (match) return `${label} phải có ít nhất ${match[1]} ký tự`;
    return `${label} ngắn hơn mức tối thiểu`;
  }
  if (constraint === 'maxLength') {
    const match = /shorter than or equal to (\d+) characters/i.exec(rawMessage);
    if (match) return `${label} tối đa ${match[1]} ký tự`;
    return `${label} vượt quá độ dài tối đa`;
  }
  if (constraint === 'length') {
    const match =
      /longer than or equal to (\d+) and shorter than or equal to (\d+) characters/i.exec(
        rawMessage,
      );
    if (match) {
      return match[1] === match[2]
        ? `${label} phải có đúng ${match[1]} ký tự`
        : `${label} phải có từ ${match[1]} đến ${match[2]} ký tự`;
    }
    return `${label} có độ dài không hợp lệ`;
  }
  if (constraint === 'min') {
    const match = /must not be less than (-?\d+(?:\.\d+)?)/i.exec(rawMessage);
    if (match) return `${label} tối thiểu là ${match[1]}`;
    return `${label} nhỏ hơn giá trị tối thiểu`;
  }
  if (constraint === 'max') {
    const match = /must not be greater than (-?\d+(?:\.\d+)?)/i.exec(rawMessage);
    if (match) return `${label} tối đa là ${match[1]}`;
    return `${label} vượt quá giá trị tối đa`;
  }
  if (constraint === 'arrayMaxSize') {
    const match = /no more than (\d+) elements/i.exec(rawMessage);
    if (match) return `${label} chỉ được tối đa ${match[1]} mục`;
    return `${label} có quá nhiều phần tử`;
  }
  return null;
}

function messageForConstraint(
  constraint: string,
  error: ValidationError,
  path: string,
): string {
  const label = fieldLabel(path);
  const rawMessage = error.constraints?.[constraint] || '';

  if (constraint === 'whitelistValidation') {
    return label !== 'Trường dữ liệu'
      ? `${label} không được phép cập nhật`
      : 'Trường này không được phép cập nhật';
  }

  if (hasSafeCustomVietnameseMessage(rawMessage)) {
    return rawMessage.trim();
  }

  if (error.value === undefined) {
    return `${label} là bắt buộc`;
  }

  const numericMessage = formatNumericConstraint(constraint, rawMessage, label);
  if (numericMessage) {
    return numericMessage;
  }

  if (constraint === 'isEmail') return 'Email không đúng định dạng';
  if (constraint === 'isInt') return `${label} phải là số nguyên`;
  if (constraint === 'isNotEmpty' || constraint === 'isNotEmptyObject') {
    return `${label} không được để trống`;
  }
  if (constraint === 'isDefined') return `${label} là bắt buộc`;

  const suffix = CONSTRAINT_MESSAGES[constraint];
  if (suffix) {
    if (
      suffix.startsWith('Giá trị') ||
      suffix.startsWith('Dữ liệu') ||
      suffix.startsWith('Mã') ||
      suffix.startsWith('Đường dẫn') ||
      suffix.startsWith('Ngày') ||
      suffix.startsWith('Hồ sơ') ||
      suffix.startsWith('Email')
    ) {
      return label === 'Trường dữ liệu'
        ? suffix
        : `${label}: ${suffix.charAt(0).toLowerCase()}${suffix.slice(1)}`;
    }
    return `${label} ${suffix}`;
  }

  return `${label} không hợp lệ`;
}

const TYPE_VS_RANGE_SUPPRESSIONS: Record<string, string[]> = {
  isInt: ['min', 'max'],
  isNumber: ['min', 'max'],
  isString: ['minLength', 'maxLength', 'length', 'matches', 'isEmail', 'isUrl'],
  isArray: ['arrayMinSize', 'arrayMaxSize'],
};

function selectConstraintKeys(error: ValidationError): string[] {
  const keys = Object.keys(error.constraints ?? {});
  if (keys.length <= 1) return keys;

  if (keys.includes('whitelistValidation')) {
    return ['whitelistValidation'];
  }

  const isBlankValue =
    error.value === undefined || error.value === null || error.value === '';
  if (isBlankValue) {
    const presenceKeys = keys.filter(
      (k) =>
        k === 'isDefined' ||
        k === 'isNotEmpty' ||
        k === 'isNotEmptyObject',
    );
    if (presenceKeys.length > 0) {
      return [presenceKeys[0]];
    }
  }

  const suppressed = new Set<string>();
  for (const key of keys) {
    const targets = TYPE_VS_RANGE_SUPPRESSIONS[key];
    if (targets) {
      targets.forEach((target) => suppressed.add(target));
    }
  }

  const filtered = keys.filter((key) => !suppressed.has(key));
  return filtered.length > 0 ? filtered : keys;
}

/**
 * Converts class-validator internals into a stable, client-safe response.
 * Values and raw constraint internals are deliberately never returned.
 */
export function normalizeValidationErrors(
  errors: ValidationError[],
): ValidationErrorResponse {
  const byField = new Map<string, Set<string>>();

  const visit = (error: ValidationError, parent = ''): void => {
    const path = formatPath(parent, error.property);
    if (error.constraints) {
      const messages = byField.get(path) || new Set<string>();
      selectConstraintKeys(error).forEach((constraint) =>
        messages.add(messageForConstraint(constraint, error, path)),
      );
      byField.set(path, messages);
    }
    error.children?.forEach((child) => visit(child, path));
  };

  errors.forEach((error) => visit(error));

  const fieldErrors = Array.from(byField, ([field, messages]) => ({
    field,
    messages: Array.from(messages),
  }));

  const uniqueMessages = Array.from(
    new Set(fieldErrors.flatMap((item) => item.messages)),
  );
  const summaryMessage =
    uniqueMessages.length > 0
      ? uniqueMessages.slice(0, 3).join('. ')
      : GENERIC_VALIDATION_MESSAGE;

  return {
    message: summaryMessage,
    errors: fieldErrors,
  };
}

export function createValidationException(
  errors: ValidationError[],
): BadRequestException {
  return new BadRequestException(normalizeValidationErrors(errors));
}
