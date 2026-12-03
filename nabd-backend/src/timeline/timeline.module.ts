import { Module } from '@nestjs/common';
import { PatientsModule } from '../patients/patients.module';
import { TimelineService } from './timeline.service';
import { TimelineController } from './timeline.controller';

@Module({
  imports: [PatientsModule],
  providers: [TimelineService],
  controllers: [TimelineController],
})
export class TimelineModule {}
