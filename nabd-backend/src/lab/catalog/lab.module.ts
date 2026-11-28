import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LabTest } from './labtest.entity';
import { LabCatalogController } from './lab.controller';
import { LabCatalogService } from './lab.service';

@Module({
  imports: [TypeOrmModule.forFeature([LabTest])],
  controllers: [LabCatalogController],
  providers: [LabCatalogService],
  exports: [LabCatalogService],
})
export class LabCatalogModule {}
