import 'dotenv/config';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { validateEnvironment } from './config/environment.validation';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { BullModule } from '@nestjs/bull';

import { AppController } from './app.controller';
import { AppService } from './app.service';

// Modules
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { JobsModule } from './jobs/jobs.module';
import { CompaniesModule } from './companies/companies.module';
import { UserCVsModule } from './usercvs/usercvs.module';
import { ApplicationsModule } from './applications/applications.module';
import { FilesModule } from './files/files.module';
import { SkillsModule } from './skills/skills.module';
import { OtpsModule } from './otps/otps.module';
import { SubscribersModule } from './subscribers/subscribers.module';
import { MailModule } from './mail/mail.module';
import { NotificationsModule } from './notifications/notifications.module';
import { RedisModule } from './redis/redis.module';
import { AIMatchingModule } from './ai-matching/ai-matching.module';
import { OnlineCVsModule } from './online-cvs/online-cvs.module';
import { CandidateCareerProfileModule } from './candidate-career-profile/candidate-career-profile.module';
import { ActiveJobsModule } from './active-jobs/active-jobs.module';
import { AiCvConsentsModule } from './ai-consents/ai-cv-consents.module';
import { PaymentsModule } from './payments/payments.module';
import { CandidateAccessModule } from './candidate-access/candidate-access.module';
import { CandidateAssistantModule } from './candidate-assistant/candidate-assistant.module';
import { ElasticsearchModule } from './elasticsearch/elasticsearch.module';
import { SavedJobsModule } from './saved-jobs/saved-jobs.module';
import { ChatModule } from './chat/chat.module';
import { AdminModule } from './admin/admin.module';
import { InterviewsModule } from './interviews/interviews.module';
import { ModerationModule } from './moderation/moderation.module';
import { areQueueWorkersEnabled, isRedisEnabled } from './config/runtime-flags';
import { createRedisConnectionOptions } from './redis/redis.module';
import { createPostgresSslOptions } from './database/postgres-ssl';
import { JobIndexingModule } from './job-indexing/job-indexing.module';
import { JobIndexingSubscriber } from './job-indexing/job-indexing.subscriber';
import { createPinoLoggerOptions } from './observability/observability.logger';
import { ObservabilityModule } from './observability/observability.module';

const redisEnabled = isRedisEnabled();
const queueWorkersEnabled = areQueueWorkersEnabled();

@Module({
  imports: [
    // Config
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnvironment,
    }),

    // Structured logging
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) =>
        createPinoLoggerOptions(configService),
      inject: [ConfigService],
    }),

    // Throttle (Rate limiting)
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),

    // Schedule (Cron jobs)
    ...(queueWorkersEnabled ? [ScheduleModule.forRoot()] : []),

    // Bull Queue with Redis
    ...(redisEnabled
      ? [
          BullModule.forRootAsync({
            imports: [ConfigModule],
            useFactory: async (configService: ConfigService) => ({
              redis: {
                ...createRedisConnectionOptions(configService),
              },
            }),
            inject: [ConfigService],
          }),
        ]
      : []),

    // PostgreSQL with TypeORM
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST', 'localhost'),
        port: configService.get<number>('DB_PORT', 5432),
        username: configService.get<string>('DB_USERNAME', 'postgres'),
        password: configService.get<string>('DB_PASSWORD', 'postgres123'),
        database: configService.get<string>('DB_DATABASE', 'recruitment_db'),
        autoLoadEntities: true,
        subscribers: [JobIndexingSubscriber],
        synchronize:
          configService.get<string>(
            'DB_SYNCHRONIZE',
            process.env.NODE_ENV === 'production' ? 'false' : 'true',
          ) === 'true',
        ssl: createPostgresSslOptions({
          NODE_ENV: configService.get<string>('NODE_ENV', 'development'),
          DB_SSL_CA_FILE: configService.get<string>('DB_SSL_CA_FILE'),
        }),
      }),
      inject: [ConfigService],
    }),

    // Feature modules
    UsersModule,
    AuthModule,
    JobsModule,
    CompaniesModule,
    UserCVsModule,
    ApplicationsModule,
    FilesModule,
    SkillsModule,
    OtpsModule,
    SubscribersModule,
    MailModule,
    NotificationsModule,
    RedisModule,
    AIMatchingModule,
    OnlineCVsModule,
    CandidateCareerProfileModule,
    ActiveJobsModule,
    AiCvConsentsModule,
    PaymentsModule,
    CandidateAccessModule,
    CandidateAssistantModule,
    JobIndexingModule,
    ElasticsearchModule,
    SavedJobsModule,
    ChatModule,
    AdminModule,
    ModerationModule,
    ObservabilityModule,
    InterviewsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
