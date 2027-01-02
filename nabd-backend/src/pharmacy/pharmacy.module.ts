import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Medicine, MedBatch, StockMovement, AppSetting, Notification } from '../entities/ops.entities';
import { MedicinesController, MedBatchesController, StockLogController } from './medicines.controller';
import { MedicinesService } from './medicines.service';
import { ExpiryService } from './expiry.service';
import { SettingsModule } from '../settings/settings.module';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Medicine, MedBatch, StockMovement, AppSetting, Notification]),
    SettingsModule,
    IdempotencyModule,
    RealtimeModule,
  ],
  controllers: [MedicinesController, MedBatchesController, StockLogController],
  providers: [MedicinesService, ExpiryService],
  exports: [MedicinesService, ExpiryService],
})
export class PharmacyModule {}
