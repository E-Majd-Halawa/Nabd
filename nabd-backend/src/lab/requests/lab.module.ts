import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LabRequest } from '../../entities/clinical.entities';
import { LabTest } from '../catalog/labtest.entity';
import { LabRequestsController, LabQueueController } from './lab.controller';
import { LabRequestsService } from './lab.service';
import { Notification } from '../../entities/ops.entities';
import { BillingModule } from '../../billing/billing.module';
import { RealtimeModule } from '../../realtime/realtime.module';

@Module({
  imports: [TypeOrmModule.forFeature([LabRequest, LabTest, Notification]), BillingModule, RealtimeModule],
  controllers: [LabRequestsController, LabQueueController],
  providers: [LabRequestsService],
  exports: [LabRequestsService],
})
export class LabRequestsModule {}
