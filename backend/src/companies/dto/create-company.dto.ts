import { IsNotEmpty, IsOptional } from 'class-validator';

export class CreateCompanyDto {
  @IsNotEmpty({ message: 'Tên công ty không được để trống' })
  name: string;

  @IsOptional()
  description?: string;

  @IsOptional()
  address?: string;

  @IsOptional()
  lat?: number;

  @IsOptional()
  lon?: number;

  @IsOptional()
  website?: string;

  @IsOptional()
  logo?: string;

  @IsOptional()
  taxCode?: string;

  @IsOptional()
  scale?: string;

  @IsOptional()
  isActive?: boolean;
}
