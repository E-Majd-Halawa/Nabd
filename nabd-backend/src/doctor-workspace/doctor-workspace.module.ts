import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorNote, DoctorTask } from './doctor-note.entity';
import { DoctorWorkspaceService } from './doctor-workspace.service';
import { DoctorWorkspaceController } from './doctor-workspace.controller';

@Module({
  imports: [TypeOrmModule.forFeature([DoctorNote, DoctorTask])],
  controllers: [DoctorWorkspaceController],
  providers: [DoctorWorkspaceService],
  exports: [DoctorWorkspaceService],
})
export class DoctorWorkspaceModule {}
