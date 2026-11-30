import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { PharmacyModule } from '../pharmacy/pharmacy.module';
import { AdminController } from './admin.controller';
import { IntegrityModule } from '../integrity/integrity.module';
import { ImportService } from './import.service';
import { ImportController } from './import.controller';
import { PatientDataController } from './patient-data.controller';

@Module({
  imports: [AppointmentsModule, PharmacyModule, IntegrityModule],
  controllers: [AdminController, ImportController, PatientDataController],
  providers: [ImportService],
})
export class AdminModule {}
