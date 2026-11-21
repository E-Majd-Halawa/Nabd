import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { SlotsService } from './slots.service';
import { Appointment } from '../entities/clinical.entities';
import { SettingsModule } from '../settings/settings.module';

@Module({
  imports: [TypeOrmModule.forFeature([Appointment]), SettingsModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, SlotsService],
  exports: [AppointmentsService, SlotsService],
})
export class AppointmentsModule {}
