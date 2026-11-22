import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { SlotsService } from './slots.service';
import { NoShowService } from './no-show.service';
import { Appointment, Visit, Patient } from '../entities/clinical.entities';
import { SettingsModule } from '../settings/settings.module';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [TypeOrmModule.forFeature([Appointment, Visit, Patient]), SettingsModule, RealtimeModule],
  controllers: [AppointmentsController],
  providers: [AppointmentsService, SlotsService, NoShowService],
  exports: [AppointmentsService, SlotsService, NoShowService],
})
export class AppointmentsModule {}
