import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MedicalDocument } from './medical-document.entity';
import { Visit } from '../entities/clinical.entities';
import { DocumentsService } from './documents.service';
import { DocumentsController, DocumentsVisitController } from './documents.controller';

@Module({
  imports: [TypeOrmModule.forFeature([MedicalDocument, Visit])],
  controllers: [DocumentsController, DocumentsVisitController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
