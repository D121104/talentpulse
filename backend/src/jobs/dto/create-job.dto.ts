import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsNotEmpty,
  IsNotEmptyObject,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Company } from 'src/users/dto/create-user.dto';

export class CreateJobDto {
  @IsNotEmpty({ message: 'Tiêu đề công việc không được để trống' })
  name: string;

  @IsNotEmpty({ message: 'Mô tả công việc không được để trống' })
  description: string;

  @IsArray({ message: 'Danh sách kỹ năng phải là mảng' })
  @IsString({ each: true, message: 'Tên kỹ năng phải là chuỗi ký tự' })
  @IsNotEmpty({ message: 'Kỹ năng yêu cầu không được để trống' })
  skills: string[];

  @IsNotEmptyObject({}, { message: 'Thông tin công ty không được để trống' })
  @IsObject()
  @ValidateNested()
  @Type(() => Company)
  company: Company;

  @IsNumber({}, { message: 'Mức lương phải là số hợp lệ' })
  @IsNotEmpty({ message: 'Mức lương không được để trống' })
  salary: number;

  @IsNotEmpty({ message: 'Cấp bậc không được để trống' })
  level: string;

  @IsString()
  @IsOptional()
  workingModel?: string;

  @IsString()
  @IsOptional()
  education?: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  benefits?: string[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  categories?: string[];

  @IsDate({ message: 'Ngày bắt đầu không hợp lệ' })
  @Transform(({ value }) => new Date(value))
  @IsNotEmpty({ message: 'Ngày bắt đầu không được để trống' })
  startDate: Date;

  @IsNumber({}, { message: 'Số lượng tuyển phải là số hợp lệ' })
  @IsNotEmpty({ message: 'Số lượng tuyển không được để trống' })
  quantity: number;

  @IsNotEmpty({ message: 'Địa điểm làm việc không được để trống' })
  location: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  @IsOptional()
  lat?: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  @IsOptional()
  lon?: number;

  @Transform(({ value }) => new Date(value))
  @IsNotEmpty({ message: 'Ngày hết hạn không được để trống' })
  endDate: Date;

  @IsBoolean()
  @IsNotEmpty({ message: 'Trạng thái hiển thị không được để trống' })
  isActive: boolean;

  @IsBoolean()
  @IsOptional()
  isHot?: boolean;

  @IsDate()
  @IsOptional()
  @Transform(({ value }) => (value ? new Date(value) : undefined))
  boostedAt?: Date;
}
