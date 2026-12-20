import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { Notification } from 'src/notifications/entities/notification.entity';
import { User } from 'src/users/entities/user.entity';
import { Company } from 'src/companies/entities/company.entity';
import { Job } from 'src/jobs/entities/job.entity';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { UsersModule } from 'src/users/users.module';
import { RedisModule } from 'src/redis/redis.module';
import { ElasticsearchModule } from 'src/elasticsearch/elasticsearch.module';
import { JobIndexingModule } from 'src/job-indexing/job-indexing.module';
import { ModerationService } from './moderation.service';
import { SlackAlertService } from './slack-alert.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Notification, User, Company, Job]),
    BullModule.registerQueue({ name: 'job-sync-es' }),
    NotificationsModule,
    forwardRef(() => UsersModule),
    RedisModule,
    ElasticsearchModule,
    JobIndexingModule,
  ],
  providers: [
    ModerationService,
    SlackAlertService,
  ],
  exports: [ModerationService],
})
export class ModerationModule {}
