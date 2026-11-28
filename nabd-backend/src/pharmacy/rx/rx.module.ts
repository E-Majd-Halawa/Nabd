import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Prescription } from './prescription.entity';
import { RxController, RxQueueController } from './rx.controller';
import { RxService } from './rx.service';
import { Notification } from '../../entities/ops.entities';
import { RealtimeModule } from '../../realtime/realtime.module';
import { IdempotencyModule } from '../../common/idempotency/idempotency.module';
import { BillingModule } from '../../billing/billing.module';
import { InteractionsModule } from '../interactions/interactions.module';

@Module({
  imports: [TypeOrmModule.forFeature([Prescription, Notification]), RealtimeModule, IdempotencyModule, BillingModule, InteractionsModule],
  controllers: [RxController, RxQueueController],
  providers: [RxService],
  exports: [RxService],
})
export class RxModule {}
