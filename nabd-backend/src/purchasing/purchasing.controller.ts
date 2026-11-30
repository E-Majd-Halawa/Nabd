import { Controller, Get, Post, Patch, Param, Body, ParseIntPipe, Req, HttpCode } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { AuthedRequest } from '../common/request.types';
import { PurchasingService } from './purchasing.service';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly svc: PurchasingService) {}

  @Perm('supplies')
  @Get()
  list() {
    return this.svc.listSuppliers();
  }

  @Perm('supplies.write')
  @Post()
  create(@Body() dto: { name?: string }) {
    return this.svc.createSupplier(dto ?? {});
  }

  @Perm('supplies.write')
  @Patch(':id')
  patch(@Param('id', ParseIntPipe) id: number, @Body() dto: { name?: string; active?: boolean }) {
    return this.svc.patchSupplier(id, dto ?? {});
  }
}

@Controller('supplies')
export class SuppliesController {
  constructor(private readonly svc: PurchasingService) {}

  @Perm('supplies')
  @Get()
  list() {
    return this.svc.listSupplies();
  }

  @Perm('supplies.write')
  @Post()
  create(@Body() dto: { name?: string; minStock?: number; cost?: number }) {
    return this.svc.createSupply(dto ?? {});
  }

  @Perm('supplies.write')
  @Patch(':id')
  patch(@Param('id', ParseIntPipe) id: number, @Body() dto: { name?: string; minStock?: number; cost?: number; active?: boolean }) {
    return this.svc.patchSupply(id, dto ?? {});
  }

  @Perm('supplies.write')
  @Post(':id/consume')
  consume(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { qty?: number; reason?: string }) {
    return this.svc.consume(id, dto ?? {}, req.user);
  }

  @Perm('supplies')
  @Get(':id/movements')
  movements(@Param('id', ParseIntPipe) id: number) {
    return this.svc.listMovements(id);
  }
}

@Controller('purchases')
export class PurchasesController {
  constructor(private readonly svc: PurchasingService) {}

  @Perm('supplies')
  @Get()
  list() {
    return this.svc.listPurchases();
  }

  @Perm('supplies.write')
  @Post()
  create(@Body() dto: { supplierId?: number; date?: string; invoiceNo?: string; lines?: unknown; note?: string }) {
    return this.svc.createPurchase(dto ?? {});
  }

  @Perm('supplies.write')
  @Patch(':id')
  patch(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { supplierId?: number; date?: string; invoiceNo?: string; lines?: unknown; note?: string; version?: number },
  ) {
    return this.svc.patchPurchase(id, dto ?? {});
  }

  @Perm('supplies.write')
  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@Param('id', ParseIntPipe) id: number) {
    return this.svc.cancelPurchase(id);
  }

  @Perm('supplies.write')
  @HttpCode(200)
  @Post(':id/receive')
  receive(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.receivePurchase(id, req.user);
  }
}

@Controller('purchases')
export class PurchasePrintController {
  constructor(private readonly svc: PurchasingService) {}

  @Perm('supplies')
  @Get(':id/print')
  print(@Param('id', ParseIntPipe) id: number) {
    return this.svc.printPurchase(id);
  }
}

@Controller('purchases')
export class PurchasePaymentsController {
  constructor(private readonly svc: PurchasingService) {}

  @Perm('supplies.write')
  @HttpCode(200)
  @Post(':id/payments')
  pay(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { amount?: number; method?: string }) {
    return this.svc.payPurchase(id, dto ?? {}, req.user);
  }

  @Perm('supplies')
  @Get(':id/payments')
  list(@Param('id', ParseIntPipe) id: number) {
    return this.svc.listPurchasePayments(id);
  }
}
