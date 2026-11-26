import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Medicine, MedBatch, StockMovement, AppSetting } from '../entities/ops.entities';
import { MedicinesController } from './medicines.controller';
import { MedicinesService } from './medicines.service';
import { SettingsModule } from '../settings/settings.module';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';

@Module({
  imports: [TypeOrmModule.forFeature([Medicine, MedBatch, StockMovement, AppSetting]), SettingsModule, IdempotencyModule],
  controllers: [MedicinesController],
  providers: [MedicinesService],
  exports: [MedicinesService],
})
export class PharmacyModule {}
