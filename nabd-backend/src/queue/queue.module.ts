import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QueueService } from './queue.service';
import { QueueController } from './queue.controller';
import { Appointment, Visit, Doctor, Patient } from '../entities/clinical.entities';

@Module({
  imports: [TypeOrmModule.forFeature([Appointment, Visit, Doctor, Patient])],
  controllers: [QueueController],
  providers: [QueueService],
  exports: [QueueService],
})
export class QueueModule {}
