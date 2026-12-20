import { IsNotEmpty } from 'class-validator';

export class FollowCompanyDto {
  @IsNotEmpty({ message: 'Mã công ty không được để trống' })
  companyId: string;
}
