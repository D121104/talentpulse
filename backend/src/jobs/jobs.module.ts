import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { JobsService } from './jobs.service';
import { JobsController } from './jobs.controller';
import { MapRoutingService } from './map-routing.service';
import { Job } from './entities/job.entity';
import { JobApplicantView } from './entities/job-applicant-view.entity';
import { Company } from 'src/companies/entities/company.entity';
import { User } from 'src/users/entities/user.entity';
import { Application } from 'src/applications/entities/application.entity';
import { UserCV } from 'src/usercvs/entities/usercv.entity';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';
import { CandidateCareerProfile } from 'src/candidate-career-profile/entities/candidate-career-profile.entity';
import { Subscriber } from 'src/subscribers/entities/subscriber.entity';
import { RedisModule } from 'src/redis/redis.module';
import { UsersModule } from 'src/users/users.module';
import { NotificationsModule } from 'src/notifications/notifications.module';
import { AIMatchingModule } from 'src/ai-matching/ai-matching.module';
import { ActiveJobsModule } from 'src/active-jobs/active-jobs.module';
import { JobIndexingModule } from 'src/job-indexing/job-indexing.module';
import { ElasticsearchModule } from 'src/elasticsearch/elasticsearch.module';
import { JwtModule } from '@nestjs/jwt';
import { ModerationModule } from 'src/moderation/moderation.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Job,
      JobApplicantView,
      Company,
      User,
      Application,
      UserCV,
      OnlineCV,
      CandidateCareerProfile,
      Subscriber,
    ]),
    BullModule.registerQueue({
      name: 'job-sync-es',
    }),
    ElasticsearchModule,
    RedisModule,
    NotificationsModule,
    AIMatchingModule,
    ActiveJobsModule,
    JobIndexingModule,
    ModerationModule,
    forwardRef(() => UsersModule),
    JwtModule.register({}),
  ],
  controllers: [JobsController],
  providers: [JobsService, MapRoutingService],
  exports: [JobsService, MapRoutingService, JobsModule],
})
export class JobsModule {}
