import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [AppointmentsModule],
  controllers: [AdminController],
})
export class AdminModule {}
