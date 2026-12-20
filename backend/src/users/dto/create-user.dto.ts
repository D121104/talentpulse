import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsObject,
  IsOptional,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Role } from 'src/decorator/customize';

export class Company {
  @IsNotEmpty({ message: 'Mã công ty không được để trống' })
  _id: string;

  @IsOptional()
  name: string;

  @IsOptional()
  logo?: string;

  @IsOptional()
  isActive?: boolean;

  @IsOptional()
  scale?: string;

  @IsOptional()
  address?: string;

  @IsOptional()
  industry?: string;
}

export class RegisterUserDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'The email of the user',
  })
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  @IsNotEmpty({ message: 'Email không được để trống' })
  email: string;

  @ApiProperty({
    example: 'password123',
    description: 'The password of the user',
  })
  @IsNotEmpty({ message: 'Mật khẩu không được để trống' })
  @MinLength(8, { message: 'Mật khẩu phải có ít nhất 8 ký tự' })
  password: string;

  @ApiProperty({
    example: 'John Doe',
    description: 'The name of the user',
  })
  @IsNotEmpty({ message: 'Họ và tên không được để trống' })
  name: string;

  @ApiProperty({
    example: 30,
    description: 'The age of the user',
  })
  @IsOptional()
  age?: number;

  @ApiProperty({
    example: 'male',
    description: 'The gender of the user',
  })
  @IsOptional()
  gender?: string;

  @ApiProperty({
    example: 'Ha Noi',
    description: 'The address of the user',
  })
  @IsOptional()
  address?: string;

  @ApiProperty({
    example: 'USER',
    description: 'The role of the user',
    enum: Role,
  })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiProperty({
    example: {
      _id: '60d0fe4f5311236168a109ca',
      name: 'Glints',
    },
    description: 'The company of the user',
  })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => Company)
  company?: Company;
}

export class CreateUserDto {
  @ApiProperty({
    example: 'user@example.com',
    description: 'The email of the user',
  })
  @IsEmail({}, { message: 'Email không đúng định dạng' })
  @IsNotEmpty({ message: 'Email không được để trống' })
  email: string;

  @ApiProperty({
    example: 'password123',
    description: 'The password of the user',
  })
  @IsNotEmpty({ message: 'Mật khẩu không được để trống' })
  @MinLength(8, { message: 'Mật khẩu phải có ít nhất 8 ký tự' })
  password: string;

  @ApiProperty({
    example: 'John Doe',
    description: 'The name of the user',
  })
  @IsNotEmpty({ message: 'Họ và tên không được để trống' })
  name: string;

  @ApiProperty({
    example: 30,
    description: 'The age of the user',
  })
  @IsOptional()
  age?: number;

  @ApiProperty({
    example: 'male',
    description: 'The gender of the user',
  })
  @IsOptional()
  gender?: string;

  @ApiProperty({
    example: '123 Main St',
    description: 'The address of the user',
  })
  @IsOptional()
  address?: string;
}
