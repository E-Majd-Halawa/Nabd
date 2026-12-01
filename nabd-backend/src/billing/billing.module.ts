import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillingService } from './billing.service';
import { BillingController } from './billing.controller';
import { Invoice } from '../entities/clinical.entities';
import { InvoicesService } from './invoices.service';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';

@Module({
  imports: [TypeOrmModule.forFeature([Invoice]), IdempotencyModule],
  controllers: [BillingController],
  providers: [BillingService, InvoicesService],
  exports: [InvoicesService],
})
export class BillingModule {}
