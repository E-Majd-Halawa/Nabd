import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Prescription } from './prescription.entity';
import { RxController } from './rx.controller';
import { RxService } from './rx.service';
import { Notification } from '../../entities/ops.entities';
import { RealtimeModule } from '../../realtime/realtime.module';

@Module({
  imports: [TypeOrmModule.forFeature([Prescription, Notification]), RealtimeModule],
  controllers: [RxController],
  providers: [RxService],
  exports: [RxService],
})
export class RxModule {}
