import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IntegrityReport } from '../entities/integrity.entity';
import { IntegrityService } from './integrity.service';
import { IntegrityController } from './integrity.controller';

@Module({
  imports: [TypeOrmModule.forFeature([IntegrityReport])],
  controllers: [IntegrityController],
  providers: [IntegrityService],
  exports: [IntegrityService],
})
export class IntegrityModule {}
