import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  IsIn,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SendAiChatMessageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  content: string;

  @IsUUID('4')
  clientMessageId: string;

  /** Supported locale; omission retains Accept-Language/Vietnamese fallback. */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(16)
  @IsIn(['vi', 'vi-VN', 'en', 'en-US'])
  locale?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  jobIds?: string[];

  @IsOptional()
  @IsUUID('4')
  cvId?: string;

  /** Omitted source retains the canonical UserCV ID contract. */
  @IsOptional()
  @IsIn(['upload', 'online'])
  cvSource?: 'upload' | 'online';

  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
}

export class ListAiChatMessagesDto {
  @IsOptional()
  @Type(() => Number)
  limit = 30;

  @IsOptional()
  @IsISO8601()
  before?: string;
}
