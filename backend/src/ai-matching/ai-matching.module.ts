import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bull';
import { CVProcessingService } from './cv-processing.service';
import { CVProcessingProcessor } from './cv-processing.processor';
import { CVMatchResult } from './entities/cv-match-result.entity';
import { AiServiceClient } from './ai-service.client';
import { UserCV } from 'src/usercvs/entities/usercv.entity';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';
import { Job } from 'src/jobs/entities/job.entity';
import { Application } from 'src/applications/entities/application.entity';
import { Company } from 'src/companies/entities/company.entity';
import { areQueueWorkersEnabled } from 'src/config/runtime-flags';
import { createNoopQueueProvider } from 'src/queues/queue-runtime';

const queueWorkersEnabled = areQueueWorkersEnabled();

@Module({
  imports: [
    TypeOrmModule.forFeature([
      CVMatchResult,
      UserCV,
      OnlineCV,
      Job,
      Company,
      Application,
    ]),
    ...(queueWorkersEnabled
      ? [BullModule.registerQueue({ name: 'cv-processing' })]
      : []),
  ],
  providers: [
    AiServiceClient,
    CVProcessingService,
    ...(queueWorkersEnabled
      ? [CVProcessingProcessor]
      : [createNoopQueueProvider('cv-processing')]),
  ],
  exports: [AiServiceClient, CVProcessingService],
})
export class AIMatchingModule {}
