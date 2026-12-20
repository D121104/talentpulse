import { IsNotEmpty } from 'class-validator';

export class CreateSkillDto {
  @IsNotEmpty({ message: 'Tên kỹ năng không được để trống' })
  name: string;
}
