import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreateSkillDto } from './dto/create-skill.dto';
import { UpdateSkillDto } from './dto/update-skill.dto';
import { Skill } from './entities/skill.entity';
import { IUser } from 'src/users/users.interface';
import aqp from 'api-query-params';

@Injectable()
export class SkillsService {
  constructor(
    @InjectRepository(Skill)
    private readonly skillRepo: Repository<Skill>,
  ) {}

  async create(createSkillDto: CreateSkillDto, user: IUser) {
    const normalizedName = createSkillDto.name.trim().toUpperCase();
    const isExist = await this.skillRepo.findOne({
      where: { name: normalizedName },
      withDeleted: true,
    });
    if (isExist) {
      if (!isExist.isDeleted && !isExist.deletedAt) {
        throw new BadRequestException('Kỹ năng này đã tồn tại trong từ điển');
      }
      await this.skillRepo.restore(isExist._id);
      await this.skillRepo.update(isExist._id, {
        name: normalizedName,
        isDeleted: false,
        deletedAt: null as any,
        deletedBy: null as any,
        updatedBy: {
          _id: user._id,
          email: user.email,
        },
      });
      return this.skillRepo.findOne({ where: { _id: isExist._id } });
    }

    const newSkill = this.skillRepo.create({
      ...createSkillDto,
      name: normalizedName,
      createdBy: {
        _id: user._id,
        email: user.email,
      },
    });

    return await this.skillRepo.save(newSkill);
  }

  async findAll(qs: any) {
    try {
      const { filter, sort } = aqp(qs);
      delete filter.current;
      delete filter.pageSize;

      const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
      const current = qs.current ? parseInt(qs.current) : 1;
      const skip = (current - 1) * limit;

      const queryBuilder = this.skillRepo
        .createQueryBuilder('skill')
        .where('skill.isDeleted = :isDeleted', { isDeleted: false });

      if (filter.name) {
        queryBuilder.andWhere('skill.name ILIKE :name', {
          name: `%${filter.name}%`,
        });
      }

      if (sort) {
        for (const [key, value] of Object.entries(sort)) {
          queryBuilder.addOrderBy(
            `skill.${key}`,
            (value as number) === 1 ? 'ASC' : 'DESC',
          );
        }
      } else {
        queryBuilder.orderBy('skill.createdAt', 'DESC');
      }

      const [skills, totalRecord] = await queryBuilder
        .skip(skip)
        .take(limit)
        .getManyAndCount();

      const totalPage = Math.ceil(totalRecord / limit);

      return {
        meta: {
          current,
          pageSize: limit,
          pages: totalPage,
          total: totalRecord,
        },
        result: skills,
      };
    } catch (err) {
      throw new BadRequestException(err.message);
    }
  }

  async findOne(id: string) {
    const skill = await this.skillRepo.findOne({
      where: { _id: id, isDeleted: false },
    });
    if (!skill) {
      throw new BadRequestException('Không tìm thấy kỹ năng');
    }
    return skill;
  }

  async update(id: string, updateSkillDto: UpdateSkillDto, user: IUser) {
    const isExist = await this.skillRepo.findOne({ where: { _id: id } });
    if (!isExist) {
      throw new BadRequestException('Không tìm thấy kỹ năng');
    }

    if (updateSkillDto.name) {
      const normalizedName = updateSkillDto.name.trim().toUpperCase();
      const duplicate = await this.skillRepo.findOne({
        where: { name: normalizedName },
        withDeleted: true,
      });
      if (duplicate && duplicate._id !== id) {
        throw new BadRequestException('Tên kỹ năng này đã tồn tại trong hệ thống');
      }
      updateSkillDto.name = normalizedName;
    }

    return await this.skillRepo.update(id, {
      ...updateSkillDto,
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
    });
  }

  async remove(id: string) {
    const isExist = await this.skillRepo.findOne({ where: { _id: id } });
    if (!isExist) {
      throw new BadRequestException('Không tìm thấy kỹ năng');
    }

    await this.skillRepo.update(id, { isDeleted: true, deletedAt: new Date() });
    return await this.skillRepo.softDelete(id);
  }
}
