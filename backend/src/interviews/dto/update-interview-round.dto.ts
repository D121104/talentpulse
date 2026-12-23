import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  InterviewResult,
  InterviewRoundStatus,
  InterviewRoundType,
} from '../entities/interview-round.entity';

export class UpdateInterviewRoundDto {
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Tiêu đề phải là chuỗi' })
  @ValidateIf((_, value) => value !== undefined)
  @MaxLength(255, { message: 'Tiêu đề vòng phỏng vấn tối đa 255 ký tự' })
  title?: string;

  @IsOptional()
  @IsDateString({}, { message: 'Thời gian bắt đầu phải là định dạng ISO 8601' })
  scheduledAt?: string;

  @IsOptional()
  @IsDateString(
    {},
    { message: 'Thời gian kết thúc phải là định dạng ISO 8601' },
  )
  scheduledEndAt?: string;

  @IsOptional()
  @IsEnum(InterviewRoundType, { message: 'Loại vòng phỏng vấn không hợp lệ' })
  roundType?: InterviewRoundType;

  @IsOptional()
  @IsEnum(InterviewRoundStatus, { message: 'Trạng thái không hợp lệ' })
  status?: InterviewRoundStatus;

  @IsOptional()
  @IsEnum(InterviewResult, { message: 'Kết quả không hợp lệ' })
  result?: InterviewResult;

  @IsOptional()
  @IsString({ message: 'Địa điểm phải là chuỗi' })
  location?: string;

  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((_, value) => value !== undefined && value !== null && value !== '')
  @IsUrl(
    { protocols: ['http', 'https'], require_protocol: true },
    { message: 'Link họp ngoài phải bắt đầu bằng http:// hoặc https://' },
  )
  @MaxLength(500, { message: 'Link họp ngoài tối đa 500 ký tự' })
  meetingLink?: string;

  @IsOptional()
  @IsString({ message: 'Ghi chú phải là chuỗi' })
  notes?: string;

  @IsOptional()
  @IsString({ message: 'Đánh giá người phỏng vấn phải là chuỗi' })
  interviewerFeedback?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Điểm đánh giá phải là số' })
  @Min(0, { message: 'Điểm tối thiểu là 0' })
  @Max(100, { message: 'Điểm tối đa là 100' })
  score?: number;

  @IsOptional()
  @IsBoolean({ message: 'isOnline phải là boolean' })
  isOnline?: boolean;

  @IsOptional()
  @IsArray({ message: 'Danh sách người phỏng vấn phải là mảng' })
  @IsUUID('4', { each: true, message: 'ID người phỏng vấn phải là UUID' })
  interviewerIds?: string[];

  @IsOptional()
  @IsBoolean({ message: 'sendEmailInvite phải là boolean' })
  sendEmailInvite?: boolean;

  @IsOptional()
  @IsString({ message: 'Lý do đổi lịch phải là chuỗi' })
  rescheduleReason?: string;

  @IsOptional()
  @IsNumber({}, { message: 'Phiên bản không hợp lệ' })
  expectedVersion?: number;
}
