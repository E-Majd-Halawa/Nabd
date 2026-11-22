import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WaitlistService } from './waitlist.service';
import { WaitlistController } from './waitlist.controller';
import { WaitlistEntry, Notification } from '../entities/ops.entities';
import { Patient, Doctor } from '../entities/clinical.entities';
import { AppointmentsModule } from '../appointments/appointments.module';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([WaitlistEntry, Notification, Patient, Doctor]),
    forwardRef(() => AppointmentsModule),
    RealtimeModule,
  ],
  controllers: [WaitlistController],
  providers: [WaitlistService],
  exports: [WaitlistService],
})
export class WaitlistModule {}