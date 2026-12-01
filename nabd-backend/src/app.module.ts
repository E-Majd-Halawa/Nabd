import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { LoggerModule } from 'nestjs-pino';
import { getDataSourceOptions } from './data-source';
import { isSchedulerDisabled } from './common/scheduler';
import { buildPinoOptions } from './common/logging';
import { HealthModule } from './health/health.module';
import { SettingsModule } from './settings/settings.module';
import { User } from './entities/core.entities';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { PatientsModule } from './patients/patients.module';
import { AppointmentsModule } from './appointments/appointments.module';
import { BookingModule } from './booking/booking.module';
import { VisitsModule } from './visits/visits.module';
import { BillingModule } from './billing/billing.module';
import { RealtimeModule } from './realtime/realtime.module';
import { AdminModule } from './admin/admin.module';
import { WaitlistModule } from './waitlist/waitlist.module';
import { QueueModule } from './queue/queue.module';
import { PharmacyModule } from './pharmacy/pharmacy.module';
import { RxModule } from './pharmacy/rx/rx.module';
import { InteractionsModule } from './pharmacy/interactions/interactions.module';
import { LabCatalogModule } from './lab/catalog/lab.module';
import { LabRequestsModule } from './lab/requests/lab.module';
import { ReportsModule } from './reports/reports.module';
import { TemplatesModule } from './templates/templates.module';
import { DoctorWorkspaceModule } from './doctor-workspace/doctor-workspace.module';
import { DocumentsModule } from './documents/documents.module';
import { TimelineModule } from './timeline/timeline.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuditModule } from './audit/audit.module';
import { RetentionModule } from './retention/retention.module';
import { StorageModule } from './storage/storage.module';
import { ScanModule } from './storage/scan/scan.module';
import { PhotoModule } from './patients/photo/photo.module';
import { RedisModule } from './common/redis/redis.module';
import { PurchasingModule } from './purchasing/purchasing.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { THROTTLE_GLOBAL_LIMIT } from './common/throttle.config';

// Fail fast in production if JWT_SECRET is missing/empty/dev fallback.
const __jwtSecret = process.env.JWT_SECRET;
if (process.env.NODE_ENV === 'production' && (!__jwtSecret || __jwtSecret.trim() === '' || __jwtSecret === 'dev-secret')) {
  throw new Error('JWT_SECRET must be set to a strong, non-default value in production');
}

@Module({
  imports: [
    LoggerModule.forRoot({ pinoHttp: buildPinoOptions() }),
    TypeOrmModule.forRoot(getDataSourceOptions()),
    TypeOrmModule.forFeature([User]),
    JwtModule.register({ secret: __jwtSecret || 'dev-secret', signOptions: { expiresIn: process.env.JWT_EXPIRES || '15m' } }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: THROTTLE_GLOBAL_LIMIT }]),
    AuthModule,
    CatalogModule,
    PatientsModule,
    AppointmentsModule,
    BookingModule,
    VisitsModule,
    BillingModule,
    RealtimeModule,
    HealthModule,
    SettingsModule,
    AdminModule,
    WaitlistModule,
    QueueModule,
    ReportsModule,
    PharmacyModule,
    RxModule,
    InteractionsModule,
    LabCatalogModule,
    LabRequestsModule,
    PurchasingModule,
    NotificationsModule,
    AuditModule,
    RetentionModule,
    StorageModule,
    ScanModule,
    PhotoModule,
    RedisModule,
    TemplatesModule,
    DoctorWorkspaceModule,
    DocumentsModule,
    TimelineModule,
    ...(isSchedulerDisabled() ? [] : [ScheduleModule.forRoot()]),
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
