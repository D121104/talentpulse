import {
  Entity,
  PrimaryGeneratedColumn,
  Check,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  VersionColumn,
} from 'typeorm';
import { UserCV } from 'src/usercvs/entities/usercv.entity';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';
import { User } from 'src/users/entities/user.entity';
import { Company } from 'src/companies/entities/company.entity';
import { Job } from 'src/jobs/entities/job.entity';

export enum ApplicationStatus {
  PENDING = 'PENDING',
  REVIEWING = 'REVIEWING',
  CONSIDERING = 'CONSIDERING',
  INTERVIEWING = 'INTERVIEWING',
  SUITABLE = 'SUITABLE',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  WITHDRAWN = 'WITHDRAWN',
}

@Entity('applications')
@Check(
  'CHK_applications_ai_consent_snapshot',
  '"aiRankingConsentGranted" IS DISTINCT FROM TRUE OR ("aiRankingConsentVersion" IS NOT NULL AND "aiRankingConsentPolicyHash" IS NOT NULL AND "aiRankingConsentAt" IS NOT NULL)',
)
@Check(
  'CHK_applications_cv_exclusive',
  '"cvId" IS NULL OR "onlineCvId" IS NULL',
)
export class Application {
  @PrimaryGeneratedColumn('uuid')
  _id: string;

  @Column({ type: 'uuid', nullable: true })
  cvId: string | null;

  @ManyToOne(() => UserCV, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'cvId' })
  cv: UserCV | null;

  @Column({ type: 'uuid', nullable: true })
  onlineCvId: string | null;

  @ManyToOne(() => OnlineCV, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'onlineCvId' })
  onlineCv: OnlineCV | null;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'uuid' })
  companyId: string;

  @ManyToOne(() => Company, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId' })
  company: Company;

  @Column({ type: 'uuid' })
  jobId: string;

  @ManyToOne(() => Job, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'jobId' })
  job: Job;

  @Column({ type: 'text', nullable: true })
  coverLetter: string;

  @Column({ type: 'boolean', nullable: true })
  aiRankingConsentGranted: boolean | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  aiRankingConsentVersion: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  aiRankingConsentPolicyHash: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  aiRankingConsentAt: Date | null;

  @Column({
    type: 'enum',
    enum: ApplicationStatus,
    default: ApplicationStatus.PENDING,
  })
  status: ApplicationStatus;

  @VersionColumn({ default: 1 })
  version: number;

  @Column({ type: 'timestamp', nullable: true })
  withdrawnAt: Date;

  @Column({ type: 'text', nullable: true })
  withdrawReason: string;

  @Column({ type: 'jsonb', default: '[]' })
  history: {
    status: string;
    updatedAt: Date;
    updatedBy: {
      _id: string;
      email: string;
    };
    reason?: string;
    note?: string;
  }[];

  @Column({ default: false })
  isDeleted: boolean;

  @Column({ type: 'jsonb', nullable: true })
  createdBy: {
    _id: string;
    email: string;
  };

  @Column({ type: 'jsonb', nullable: true })
  updatedBy: {
    _id: string;
    email: string;
  };

  @Column({ type: 'jsonb', nullable: true })
  deletedBy: {
    _id: string;
    email: string;
  };

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @DeleteDateColumn({ nullable: true })
  deletedAt: Date;
}
