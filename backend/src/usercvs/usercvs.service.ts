import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { InjectRepository } from '@nestjs/typeorm';
import { Queue } from 'bull';
import { createHash, randomUUID } from 'crypto';
import { IsNull, Repository } from 'typeorm';
import { isUUID } from 'class-validator';
import { UserCV, USER_CV_AI_SELECT } from './entities/usercv.entity';
import type { GroundedCVFact } from 'src/ai-matching/ai-service.match-parse';
import { IUser } from 'src/users/users.interface';
import { CreateUserCVDto } from './dto/create-usercv.dto';
import { UpdateUserCVDto } from './dto/update-usercv.dto';
import { CVParseStatus } from './cv-parse-status';
import { AiCvConsentsService } from 'src/ai-consents/ai-cv-consents.service';
import { UserCvParseJobData } from './cv-parse.processor';
import { areQueueWorkersEnabled } from 'src/config/runtime-flags';
import { AI_CV_CONSENT_ERROR_MESSAGES } from 'src/ai-consents/ai-cv-consent.policy';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';
import {
  buildOnlineCvText,
  extractOnlineCvStructuredFields,
  onlineCvContentHash,
  onlineCvContentVersion,
  onlineCvGroundedFacts,
} from 'src/online-cvs/online-cv-snapshot.utils';

export interface CandidateCvSnapshot {
  cvId: string;
  contentHash: string;
  contentVersion: string;
  title: string | null;
  target: string | null;
  skills: string[];
  education: string[];
  experience: string[];
  certificates: string[];
  sanitizedText: string;
  groundedFacts?: GroundedCVFact[];
}

@Injectable()
export class UserCVsService {
  constructor(
    @InjectRepository(UserCV)
    private readonly userCVRepo: Repository<UserCV>,
    @InjectQueue('user-cv-parse')
    private readonly cvParseQueue: Queue<UserCvParseJobData>,
    private readonly aiCvConsentsService: AiCvConsentsService,
    @InjectRepository(OnlineCV)
    private readonly onlineCVRepo: Repository<OnlineCV>,
  ) {}

  private getUploadedFileType(url: string): 'pdf' | 'docx' {
    const cleanUrl = url.toLowerCase().split('?')[0].split('#')[0];
    if (cleanUrl.endsWith('.pdf')) return 'pdf';
    if (cleanUrl.endsWith('.docx')) return 'docx';
    throw new BadRequestException(
      'Chỉ chấp nhận file PDF hoặc DOCX. Vui lòng tải lên đúng định dạng.',
    );
  }

  async create(createUserCVDto: CreateUserCVDto, user: IUser) {
    const url = createUserCVDto.url?.trim() || '';
    const fileType = this.getUploadedFileType(url);

    const existingCVs = await this.userCVRepo.count({
      where: { userId: user._id, isDeleted: false },
    });
    const isPrimary = existingCVs === 0 || createUserCVDto.isPrimary === true;

    if (isPrimary) {
      await this.userCVRepo.update(
        { userId: user._id, isPrimary: true },
        { isPrimary: false },
      );
    }

    const newCV = this.userCVRepo.create({
      url,
      title: createUserCVDto.title,
      description: createUserCVDto.description,
      fileType,
      skills: [],
      education: [],
      experience: [],
      certificates: [],
      parsedText: null,
      groundedFacts: null,
      parseStatus: CVParseStatus.PENDING,
      parsedAt: null,
      contentHash: null,
      contentVersion: randomUUID(),
      userId: user._id,
      isPrimary,
      createdBy: { _id: user._id, email: user.email },
    });

    const savedCV = await this.userCVRepo.save(newCV);
    if (areQueueWorkersEnabled()) {
      await this.enqueueParse(savedCV._id, url, savedCV.contentVersion);
    }

    return {
      _id: savedCV._id,
      url: savedCV.url,
      title: savedCV.title,
      isPrimary: savedCV.isPrimary,
      fileType: savedCV.fileType,
      parseStatus: savedCV.parseStatus,
      createdAt: savedCV.createdAt,
    };
  }

  private async enqueueParse(
    cvId: string,
    fileUrl: string,
    contentVersion: string,
  ): Promise<void> {
    try {
      await this.cvParseQueue.add(
        'parse-cv',
        { cvId, fileUrl, expectedUrl: fileUrl, contentVersion },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: true,
          removeOnFail: false,
        },
      );
    } catch {
      await this.userCVRepo.update(
        {
          _id: cvId,
          url: fileUrl,
          contentVersion,
          isDeleted: false,
          deletedAt: IsNull(),
        },
        {
          parseStatus: CVParseStatus.FAILED,
          parseErrorCode: 'QUEUE_ENQUEUE_FAILED',
        },
      );
    }
  }

  async createAiSnapshot(
    userId: string,
    cvId: string,
    scope: string,
    consentVersion: string,
    policyHash: string,
  ): Promise<CandidateCvSnapshot> {
    if (!isUUID(userId)) {
      throw new BadRequestException('Invalid user id');
    }
    if (!isUUID(cvId)) {
      throw new BadRequestException('Invalid CV id');
    }
    const cv = await this.userCVRepo.findOne({
      where: { _id: cvId, userId, isDeleted: false, deletedAt: IsNull() },
      select: USER_CV_AI_SELECT,
    });
    if (!cv) {
      throw new NotFoundException('CV không tồn tại hoặc không thuộc về bạn');
    }
    if (
      cv.parseStatus !== CVParseStatus.READY ||
      typeof cv.contentHash !== 'string' ||
      !cv.contentHash.trim()
    ) {
      throw new ConflictException('CV chưa sẵn sàng để xử lý AI');
    }
    if (
      !(await this.aiCvConsentsService.hasValidConsent(
        userId,
        scope,
        consentVersion,
        policyHash,
      ))
    ) {
      throw new BadRequestException(
        AI_CV_CONSENT_ERROR_MESSAGES.INVALID_CONSENT,
      );
    }

    return {
      cvId: cv._id,
      contentHash: cv.contentHash,
      contentVersion: cv.contentVersion,
      title: cv.title || null,
      target: null,
      skills: [...(cv.skills || [])],
      education: [...(cv.education || [])],
      experience: [...(cv.experience || [])],
      certificates: [...(cv.certificates || [])],
      sanitizedText: (cv.parsedText || '').slice(0, 12000),
      groundedFacts: cv.parserVersion?.startsWith('llm-facts-v2')
        ? cv.groundedFacts ?? undefined
        : undefined,
    };
  }

  /**
   * Candidate-assistant snapshot boundary. Ownership and parsing readiness are
   * checked here; the caller is responsible for the separate assistant consent.
   */
  async createCandidateAssistantSnapshot(
    userId: string,
    cvId: string,
    source: 'upload' | 'online' = 'upload',
    _actorEmail = '',
  ): Promise<CandidateCvSnapshot> {
    if (!isUUID(userId) || !isUUID(cvId)) {
      throw new BadRequestException('Invalid user or CV id');
    }
    if (source === 'online') {
      const onlineCv = await this.onlineCVRepo.findOne({
        where: {
          _id: cvId,
          userId,
          isDeleted: false,
          deletedAt: IsNull(),
        },
      });
      if (!onlineCv) {
        throw new NotFoundException('CV không tồn tại hoặc không thuộc về bạn');
      }
      const fields = extractOnlineCvStructuredFields(onlineCv);
      const parsedText = buildOnlineCvText(onlineCv, fields);
      if (!parsedText.trim()) {
        throw new ConflictException({
          code: 'CV_NOT_READY',
          message: 'CV chưa sẵn sàng để xử lý AI',
        });
      }
      return {
        cvId: onlineCv._id,
        contentHash: onlineCvContentHash(onlineCv),
        contentVersion: onlineCvContentVersion(onlineCv),
        title: fields.title || null,
        target: onlineCv.position?.trim() || null,
        skills: [...fields.skills],
        education: [...fields.education],
        experience: [...fields.experience],
        certificates: [...fields.certificates],
        sanitizedText: parsedText.slice(0, 12000),
        groundedFacts: onlineCvGroundedFacts(
          onlineCv,
          parsedText.slice(0, 12000),
        ),
      };
    }

    const cv = await this.userCVRepo.findOne({
      where: { _id: cvId, userId, isDeleted: false, deletedAt: IsNull() },
      select: USER_CV_AI_SELECT,
    });
    if (!cv) {
      throw new NotFoundException('CV không tồn tại hoặc không thuộc về bạn');
    }
    if (
      cv.parseStatus !== CVParseStatus.READY ||
      typeof cv.contentHash !== 'string' ||
      !cv.contentHash.trim() ||
      typeof cv.parsedText !== 'string' ||
      !cv.parsedText.trim()
    ) {
      throw new ConflictException({
        code: 'CV_NOT_READY',
        message: 'CV chưa sẵn sàng để xử lý AI',
      });
    }
    return {
      cvId: cv._id,
      contentHash: cv.contentHash,
      contentVersion: cv.contentVersion,
      title: cv.title || null,
      target: null,
      skills: [...(cv.skills || [])],
      education: [...(cv.education || [])],
      experience: [...(cv.experience || [])],
      certificates: [...(cv.certificates || [])],
      sanitizedText: (cv.parsedText || '').slice(0, 12000),
      groundedFacts: cv.parserVersion?.startsWith('llm-facts-v2')
        ? cv.groundedFacts ?? undefined
        : undefined,
    };
  }

  async updateParsedData(
    cvId: string,
    data: {
      parsedText: string;
      skills?: string[];
      education?: string[];
      experience?: string[];
      certificates?: string[];
      parseStatus?: CVParseStatus;
    },
  ) {
    const updatePayload: Partial<UserCV> = {
      parsedText: data.parsedText,
      groundedFacts: null,
      parseStatus: data.parseStatus || CVParseStatus.READY,
      parsedAt: new Date(),
    };
    if (data.skills) updatePayload.skills = data.skills;
    if (data.education) updatePayload.education = data.education;
    if (data.experience) updatePayload.experience = data.experience;
    if (data.certificates) updatePayload.certificates = data.certificates;
    if (data.parsedText) {
      updatePayload.contentHash = createHash('sha256')
        .update(data.parsedText, 'utf8')
        .digest('hex');
    }

    await this.userCVRepo.update(cvId, updatePayload);
  }

  async findByUser(user: IUser) {
    return this.userCVRepo.find({
      where: { userId: user._id, isDeleted: false },
      order: { isPrimary: 'DESC', createdAt: 'DESC' },
    });
  }

  async getCVsForApplication(user: IUser) {
    return this.findByUser(user);
  }

  async findOne(id: string, user: IUser) {
    const cv = await this.userCVRepo.findOne({
      where: { _id: id, userId: user._id, isDeleted: false },
    });
    if (!cv) {
      throw new NotFoundException('CV không tồn tại hoặc không thuộc về bạn');
    }
    return cv;
  }

  async update(id: string, updateUserCVDto: UpdateUserCVDto, user: IUser) {
    const cv = await this.findOne(id, user);
    if (updateUserCVDto.isPrimary === true) {
      await this.userCVRepo.update(
        { userId: user._id, isPrimary: true },
        { isPrimary: false },
      );
    }
    const nextUrl = updateUserCVDto.url?.trim();
    const sourceChanged = nextUrl !== undefined && nextUrl !== cv.url;
    const updatePayload: Partial<UserCV> = {
      title: updateUserCVDto.title,
      description: updateUserCVDto.description,
      isPrimary: updateUserCVDto.isPrimary,
      updatedBy: { _id: user._id, email: user.email },
    };

    if (sourceChanged) {
      const fileType = this.getUploadedFileType(nextUrl);
      updatePayload.url = nextUrl;
      updatePayload.fileType = fileType;
      updatePayload.contentVersion = randomUUID();
      updatePayload.parsedText = null;
      updatePayload.groundedFacts = null;
      updatePayload.contentHash = null;
      updatePayload.skills = [];
      updatePayload.education = [];
      updatePayload.experience = [];
      updatePayload.certificates = [];
      updatePayload.parseStatus = CVParseStatus.PENDING;
      updatePayload.parseErrorCode = null;
      updatePayload.parsedAt = null;
    }

    await this.userCVRepo.update(id, updatePayload);
    const updatedCV = await this.userCVRepo.findOne({ where: { _id: cv._id } });

    if (sourceChanged && updatedCV && areQueueWorkersEnabled()) {
      await this.enqueueParse(
        updatedCV._id,
        updatedCV.url,
        updatedCV.contentVersion,
      );
    }

    return updatedCV;
  }

  async setPrimary(id: string, user: IUser) {
    await this.findOne(id, user);
    await this.userCVRepo.update(
      { userId: user._id, isPrimary: true },
      { isPrimary: false },
    );
    await this.userCVRepo.update(id, {
      isPrimary: true,
      updatedBy: { _id: user._id, email: user.email },
    });
    return { message: 'Đã đặt làm CV chính' };
  }

  // Toggle allow recruiter to search this CV
  async toggleSearchable(id: string, user: IUser, isSearchable?: boolean) {
    const cv = await this.findOne(id, user);
    const newSearchable =
      isSearchable !== undefined ? Boolean(isSearchable) : !cv.isSearchable;

    await this.userCVRepo.update(id, {
      isSearchable: newSearchable,
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
    });

    return {
      _id: cv._id,
      isSearchable: newSearchable,
      message: newSearchable
        ? 'Đã bật cho phép Nhà Tuyển Dụng tìm kiếm CV này'
        : 'Đã tắt cho phép Nhà Tuyển Dụng tìm kiếm CV này',
    };
  }

  async remove(id: string, user: IUser) {
    const cv = await this.findOne(id, user);
    await this.userCVRepo.update(id, {
      isDeleted: true,
      deletedAt: new Date(),
      deletedBy: { _id: user._id, email: user.email },
    });
    const result = await this.userCVRepo.softDelete(id);
    if (cv.isPrimary) {
      const nextCV = await this.userCVRepo.findOne({
        where: { userId: user._id, isDeleted: false },
        order: { createdAt: 'DESC' },
      });
      if (nextCV) await this.userCVRepo.update(nextCV._id, { isPrimary: true });
    }
    return result;
  }

  async getPrimaryCV(userId: string) {
    return this.userCVRepo.findOne({
      where: { userId, isPrimary: true, isDeleted: false },
    });
  }

  async countByUser(userId: string) {
    return this.userCVRepo.count({ where: { userId, isDeleted: false } });
  }

  async findByUserId(userId: string) {
    return this.userCVRepo.find({
      where: { userId, isDeleted: false },
      order: { isPrimary: 'DESC', createdAt: 'DESC' },
    });
  }
}
