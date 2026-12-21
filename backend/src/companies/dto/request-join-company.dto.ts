import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RequestJoinCompanyDto {
  @IsOptional()
  @IsString({ message: 'Lời nhắn không hợp lệ' })
  @MaxLength(500, { message: 'Lời nhắn giới thiệu tối đa 500 ký tự' })
  note?: string;
}
