import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BillingService } from './billing.service';
import { BillingController, PaymentsController, RefundsController, ExpensesController, CashClosesController } from './billing.controller';
import { Refund, Expense, CashClose } from './finance.entities';
import { Payment } from '../entities/clinical.entities';
import { Invoice } from '../entities/clinical.entities';
import { InvoicesService } from './invoices.service';
import { IdempotencyModule } from '../common/idempotency/idempotency.module';

@Module({
  imports: [TypeOrmModule.forFeature([Invoice, Payment, Refund, Expense, CashClose]), IdempotencyModule],
  controllers: [BillingController, PaymentsController, RefundsController, ExpensesController, CashClosesController],
  providers: [BillingService, InvoicesService],
  exports: [InvoicesService],
})
export class BillingModule {}
