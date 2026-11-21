import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BookingService } from './booking.service';
import { BookingController } from './booking.controller';
import { Doctor, Patient, Appointment } from '../entities/clinical.entities';

@Module({
  imports: [TypeOrmModule.forFeature([Doctor, Patient, Appointment])],
  controllers: [BookingController],
  providers: [BookingService],
})
export class BookingModule {}
