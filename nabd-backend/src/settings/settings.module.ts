import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SettingsController, PublicSettingsController } from './settings.controller';
import { SettingsService } from './settings.service';
import { AdminHomeController } from './home-admin.controller';
import { AdminReviewsController, PublicReviewsController } from './reviews.controller';
import { HomeSettingsService } from './home-settings.service';
import { ReviewsService } from './reviews.service';
import {
  AppSetting,
  BrandSetting,
  Certificate,
  ClinicSetting,
  Review,
  SettingsAuditLog,
} from '../entities/ops.entities';
import { Service } from '../entities/catalog.entities';
import { RealtimeModule } from '../realtime/realtime.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      BrandSetting,
      AppSetting,
      Service,
      ClinicSetting,
      Certificate,
      Review,
      SettingsAuditLog,
    ]),
    RealtimeModule,
  ],
  controllers: [
    SettingsController,
    PublicSettingsController,
    AdminHomeController,
    AdminReviewsController,
    PublicReviewsController,
  ],
  providers: [SettingsService, HomeSettingsService, ReviewsService],
  exports: [SettingsService],
})
export class SettingsModule {}
