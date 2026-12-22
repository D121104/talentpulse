import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
export class CreateAiChatSessionDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(160) title?: string;
}
