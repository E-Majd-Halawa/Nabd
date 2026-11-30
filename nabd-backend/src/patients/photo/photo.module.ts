import { Module } from '@nestjs/common';
import { PhotoService } from './photo.service';
import { StorageModule } from '../../storage/storage.module';

@Module({
  imports: [StorageModule],
  providers: [PhotoService],
  exports: [PhotoService],
})
export class PhotoModule {}
