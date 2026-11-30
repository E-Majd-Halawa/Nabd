import { Controller, Get, Post, Patch, Param, Body, ParseIntPipe, Req } from '@nestjs/common';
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
