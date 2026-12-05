import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';
import { Doctor, Patient, Appointment } from '../entities/clinical.entities';
import { Clinic, Specialty, Service } from '../entities/catalog.entities';
import { SettingsModule } from '../settings/settings.module';
import { AppointmentsModule } from '../appointments/appointments.module';

@Module({
  imports: [TypeOrmModule.forFeature([Doctor, Patient, Appointment, Clinic, Specialty, Service]), SettingsModule, AppointmentsModule],
  controllers: [BookingController],
  providers: [BookingService],
})
export class BookingModule {}
