import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogService } from './catalog.service';
import { CatalogController } from './catalog.controller';
import { Clinic, Specialty, Nationality, Service } from '../entities/catalog.entities';
import { Doctor } from '../entities/clinical.entities';

@Module({
  imports: [TypeOrmModule.forFeature([Clinic, Specialty, Nationality, Service, Doctor])],
  controllers: [CatalogController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
