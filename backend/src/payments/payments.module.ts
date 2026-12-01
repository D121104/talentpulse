import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentOrder } from './entities/payment-order.entity';
import { PremiumPackage } from './entities/premium-package.entity';
import { User } from '../users/entities/user.entity';
import { Company } from 'src/companies/entities/company.entity';
import { PaymentsService } from './payments.service';
import { PaymentsController } from './payments.controller';
import { PaymentsGateway } from './payments.gateway';
import { UsersModule } from '../users/users.module';
import { RedisModule } from '../redis/redis.module';
import { MailModule } from '../mail/mail.module';
import { areQueueWorkersEnabled } from 'src/config/runtime-flags';
import { createNoopQueueProvider } from 'src/queues/queue-runtime';

const queueWorkersEnabled = areQueueWorkersEnabled();

@Module({
  imports: [
    TypeOrmModule.forFeature([PaymentOrder, User, PremiumPackage, Company]),
    UsersModule,
    RedisModule,
    MailModule,
  ],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentsGateway,
    ...(queueWorkersEnabled ? [] : [createNoopQueueProvider('mail-queue')]),
  ],
  exports: [PaymentsService, PaymentsGateway],
})
export class PaymentsModule {}
