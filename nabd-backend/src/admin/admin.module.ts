import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { PharmacyModule } from '../pharmacy/pharmacy.module';
import { AdminController } from './admin.controller';

@Module({
  imports: [AppointmentsModule, PharmacyModule],
  controllers: [AdminController],
})
export class AdminModule {}
