import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class SubmitCompanyRatingDto {
  @Transform(({ value }) => Number(value))
  @IsInt({ message: 'Điểm đánh giá phải là số nguyên từ 1 đến 5' })
  @Min(1, { message: 'Điểm đánh giá tối thiểu là 1' })
  @Max(5, { message: 'Điểm đánh giá tối đa là 5' })
  rating: number;

  @IsOptional()
  @IsString({ message: 'Nhận xét phải là chuỗi' })
  @MaxLength(500, { message: 'Nhận xét tối đa 500 ký tự' })
  comment?: string;
}

export enum JobReportReason {
  SCAM_FEE = 'SCAM_FEE',
  FAKE_COMPANY = 'FAKE_COMPANY',
  WRONG_SALARY_OR_DESC = 'WRONG_SALARY_OR_DESC',
  OFF_PLATFORM_SOLICITATION = 'OFF_PLATFORM_SOLICITATION',
  INAPPROPRIATE_CONTENT = 'INAPPROPRIATE_CONTENT',
  OTHER = 'OTHER',
}

export class ReportJobDto {
  @IsNotEmpty({ message: 'Vui lòng chọn lý do báo cáo' })
  @IsEnum(JobReportReason, { message: 'Lý do báo cáo không hợp lệ' })
  reason: JobReportReason;

  @IsOptional()
  @IsString({ message: 'Mô tả chi tiết phải là chuỗi' })
  @MaxLength(600, { message: 'Mô tả chi tiết tối đa 600 ký tự' })
  note?: string;
}

export enum ResolveActionEnum {
  LOCK_COMPANY = 'LOCK_COMPANY',
  UNLOCK_COMPANY = 'UNLOCK_COMPANY',
  HIDE_JOB = 'HIDE_JOB',
  SHOW_JOB = 'SHOW_JOB',
  LOCK_USER = 'LOCK_USER',
  WARN_USER = 'WARN_USER',
  DISMISS = 'DISMISS',
}

export class ResolveModerationAlertDto {
  @IsNotEmpty({ message: 'Vui lòng chọn hành động xử lý' })
  @IsEnum(ResolveActionEnum, { message: 'Hành động xử lý không hợp lệ' })
  action: ResolveActionEnum;

  @IsNotEmpty({ message: 'Vui lòng nhập lý do hoặc ghi chú xử lý' })
  @IsString({ message: 'Ghi chú xử lý phải là chuỗi' })
  @MaxLength(500, { message: 'Ghi chú tối đa 500 ký tự' })
  note: string;
}

export class AdminToggleReasonDto {
  @IsOptional()
  @IsString({ message: 'Lý do phải là chuỗi' })
  @MaxLength(500, { message: 'Lý do tối đa 500 ký tự' })
  reason?: string;
}
