import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { BillingService } from './billing.service';
import { Perm } from '../common/decorators';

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
  create(@Body() dto: { patientId?: unknown; visitId?: unknown; items?: unknown }) {
    return this.svc.create(dto ?? {}, null);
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
  pay(@Param('id', ParseIntPipe) id: number, @Body() dto: { amount: number }) {
    return this.svc.pay(id, Number(dto.amount));
  }
}
