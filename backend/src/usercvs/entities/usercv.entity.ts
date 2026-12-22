import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from 'src/users/entities/user.entity';
import { CVParseStatus } from '../cv-parse-status';
import type { GroundedCVFact } from 'src/ai-matching/ai-service.match-parse';
import type { FindOptionsSelect } from 'typeorm';

@Entity('user_cvs')
export class UserCV {
  @PrimaryGeneratedColumn('uuid')
  _id: string;

  @Column()
  url: string;

  @Column({ nullable: true })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string;

  @Column({ default: 'pdf' })
  fileType: string;

  @Column({ type: 'text', nullable: true })
  parsedText: string;
  @Column({ type: 'jsonb', nullable: true, select: false })
  groundedFacts: GroundedCVFact[] | null;
  @Column({ type: 'varchar', length: 20, default: CVParseStatus.PENDING })
  parseStatus: CVParseStatus;

  @Column({ type: 'varchar', length: 64, nullable: true })
  contentHash: string;

  @Column({
    type: 'varchar',
    length: 64,
    default: () => 'uuid_generate_v4()::text',
  })
  contentVersion: string;

  @Column({ type: 'timestamptz', nullable: true })
  parsedAt: Date;

  @Column({ type: 'varchar', length: 80, nullable: true })
  parseErrorCode: string;

  @Column({ type: 'text', array: true, default: '{}' })
  skills: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  education: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  experience: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  certificates: string[];

  @Column({ type: 'text', array: true, default: '{}' })
  warnings: string[];

  @Column({ type: 'varchar', length: 80, nullable: true })
  parserVersion: string;

  @Column({ default: false })
  isPrimary: boolean;

  @Column({ default: true })
  isSearchable: boolean;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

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

/** Explicit projection for authorized AI snapshots; never use for public CV responses. */
export const USER_CV_AI_SELECT: FindOptionsSelect<UserCV> = {
  _id: true,
  userId: true,
  title: true,
  parsedText: true,
  groundedFacts: true,
  contentHash: true,
  contentVersion: true,
  parseStatus: true,
  parserVersion: true,
  skills: true,
  education: true,
  experience: true,
  certificates: true,
  isDeleted: true,
  deletedAt: true,
};
