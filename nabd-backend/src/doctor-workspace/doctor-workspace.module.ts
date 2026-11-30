import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DoctorNote } from './doctor-note.entity';
import { DoctorWorkspaceService } from './doctor-workspace.service';
import { DoctorWorkspaceController } from './doctor-workspace.controller';

@Module({
  imports: [TypeOrmModule.forFeature([DoctorNote])],
  controllers: [DoctorWorkspaceController],
  providers: [DoctorWorkspaceService],
  exports: [DoctorWorkspaceService],
})
export class DoctorWorkspaceModule {}
