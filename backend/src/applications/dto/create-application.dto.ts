import { IsBoolean, IsIn, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CreateApplicationDto {
  @IsNotEmpty({ message: 'Vui lòng chọn CV!' })
  @IsUUID('4', { message: 'CV không hợp lệ' })
  cvId: string;

  @ApiPropertyOptional({
    enum: ['upload', 'online'],
    description: 'Explicit CV source when submitting uploaded CV vs Online CV.',
  })
  @IsOptional()
  @IsIn(['upload', 'online'])
  cvSource?: 'upload' | 'online';

  @IsNotEmpty({ message: 'Vui lòng chọn công việc!' })
  @IsUUID('4', { message: 'Công việc không hợp lệ' })
  jobId: string;

  @IsNotEmpty({ message: 'Vui lòng chọn công ty!' })
  @IsUUID('4', { message: 'Công ty không hợp lệ' })
  companyId: string;

  @IsOptional()
  coverLetter?: string;

  @ApiPropertyOptional({
    description:
      'Explicit candidate consent for AI analysis and ranking of the selected CV for this job application only. Only true authorizes AI matching; false or omitted records non-consent and skips AI scoring. Withdrawing removes the application and its AI matching results and prevents further matching for that application.',
  })
  @IsOptional()
  @IsBoolean()
  aiRankingConsent?: boolean;
}
