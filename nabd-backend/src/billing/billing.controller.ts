import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { BillingService } from './billing.service';
import { Perm, CurrentUser } from '../common/decorators';

@Controller('invoices')
export class BillingController {
  constructor(private readonly svc: BillingService) {}

  @Perm('billing.view')
  @Get()
  list() {
    return this.svc.list();
  }

  @Perm('invoices.write')
  @Post()
  create(@Body() dto: Record<string, unknown>, @CurrentUser() user: { id: number }) {
    return this.svc.createPanel(dto ?? {}, user?.id ?? 0);
  }

  @Perm('invoices.write')
  @Patch(':id')
  patch(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchPanel(id, dto ?? {});
  }

  @Perm('invoices.write')
  @HttpCode(200)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.deleteInvoice(id);
  }

  @Perm('invoices.write')
  @Post(':id/recalc')
  recalc(@Param('id', ParseIntPipe) id: number) {
    return this.svc.recalc(id);
  }

  @Perm('invoices.write')
  @Patch(':id/items')
  patchItems(@Param('id', ParseIntPipe) id: number, @Body() dto: { items?: unknown; version?: unknown }) {
    return this.svc.patchItems(id, dto ?? {});
  }

  @Perm('billing.pay')
  @Post(':id/payments')
  pay(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { amount: number; method?: unknown; note?: unknown },
    @CurrentUser() user: { id: number },
    @Headers('idempotency-key') key?: string,
  ) {
    return this.svc.pay(id, Number(dto.amount), user?.id, key, dto.method, dto.note);
  }
}

@Controller('payments')
export class PaymentsController {
  constructor(private readonly svc: BillingService) {}

  @Perm('billing.view')
  @Get()
  list() {
    return this.svc.listPayments();
  }

  @Perm('billing.pay')
  @Post()
  create(@Body() dto: Record<string, unknown>, @CurrentUser() user: { id: number }) {
    return this.svc.createPayment(dto ?? {}, user?.id ?? 0);
  }

  @Perm('billing.pay')
  @Patch(':id')
  patch(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>, @CurrentUser() user: { id: number }) {
    return this.svc.patchPayment(id, dto ?? {}, user?.id ?? 0);
  }

  @Perm('billing.pay')
  @HttpCode(200)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: { id: number }) {
    return this.svc.patchPayment(id, { void: true }, user?.id ?? 0);
  }
}

@Controller('refunds')
export class RefundsController {
  constructor(private readonly svc: BillingService) {}

  @Perm('billing.view')
  @Get()
  list() {
    return this.svc.listRefunds();
  }

  @Perm('billing.pay')
  @Post()
  create(@Body() dto: Record<string, unknown>, @CurrentUser() user: { id: number }) {
    return this.svc.createRefund(dto ?? {}, user?.id ?? 0);
  }

  @Perm('billing.pay')
  @Patch(':id')
  patch(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchRefund(id, dto ?? {});
  }
}

@Controller('expenses')
export class ExpensesController {
  constructor(private readonly svc: BillingService) {}

  @Perm('billing.view')
  @Get()
  list() {
    return this.svc.listExpenses();
  }

  @Perm('billing.pay')
  @Post()
  create(@Body() dto: Record<string, unknown>, @CurrentUser() user: { id: number }) {
    return this.svc.createExpense(dto ?? {}, user?.id ?? 0);
  }

  @Perm('billing.pay')
  @Patch(':id')
  patch(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>, @CurrentUser() user: { id: number }) {
    return this.svc.patchExpense(id, dto ?? {}, user?.id ?? 0);
  }

  @Perm('billing.pay')
  @HttpCode(200)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: { id: number }) {
    return this.svc.patchExpense(id, { void: true }, user?.id ?? 0);
  }
}

@Controller('cash-closes')
export class CashClosesController {
  constructor(private readonly svc: BillingService) {}

  @Perm('billing.view')
  @Get()
  list() {
    return this.svc.listCashCloses();
  }

  @Perm('billing.pay')
  @Post()
  create(@Body() dto: Record<string, unknown>, @CurrentUser() user: { id: number }) {
    return this.svc.createCashClose(dto ?? {}, user?.id ?? 0);
  }

  @Perm('billing.pay')
  @Patch(':id')
  patch(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchCashClose(id, dto ?? {});
  }
}
