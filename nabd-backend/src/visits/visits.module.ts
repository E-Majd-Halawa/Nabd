import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VisitsService } from './visits.service';
import { VisitsController } from './visits.controller';
import { Visit, Invoice, Appointment } from '../entities/clinical.entities';

@Module({
  imports: [TypeOrmModule.forFeature([Visit, Invoice, Appointment])],
  controllers: [VisitsController],
  providers: [VisitsService],
  exports: [VisitsService],
})
export class VisitsModule {}
