import { Controller, Get, Post, Patch, Delete, Param, Body, Query, ParseIntPipe, Req, Res, Headers, HttpCode } from '@nestjs/common';
import { Response } from 'express';
import { MedicinesService } from './medicines.service';
import { Perm } from '../common/decorators';
import { AuthedRequest } from '../common/request.types';

@Controller('medicines')
export class MedicinesController {
  constructor(private readonly svc: MedicinesService) {}

  @Perm('medicines')
  @Get('summary')
  summary() {
    return this.svc.summary();
  }

  @Perm('medicines')
  @Get()
  list(
    @Query('q') q?: string,
    @Query('active') active?: string,
    @Query('lowStock') lowStock?: string,
    @Query('expiringSoon') expiringSoon?: string,
    @Query('expired') expired?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.svc.list({ q, active, lowStock, expiringSoon, expired, limit, cursor });
  }

  @Perm('medicines.write')
  @Post()
  create(@Body() dto: Record<string, unknown>) {
    return this.svc.create(dto);
  }

  @Perm('medicines.write')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.update(id, dto);
  }

  @Perm('medicines.write')
  @HttpCode(200)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.deleteMedicine(id);
  }

  @Perm('medicines')
  @Get(':id/batches')
  batches(@Param('id', ParseIntPipe) id: number) {
    return this.svc.listBatches(id);
  }

  @Perm('medicines')
  @Get(':id/movements')
  movements(@Param('id', ParseIntPipe) id: number, @Query('limit') limit?: string, @Query('cursor') cursor?: string) {
    return this.svc.listMovements(id, limit, cursor);
  }

  @Perm('medicines.write')
  @Post(':id/batches')
  receive(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: Record<string, unknown>,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    const userId = req.user.id;
    return this.svc
      .receiveBatch(id, dto as { lot: string; expiry: string; qty: number; note?: string }, userId, idempotencyKey)
      .then((r) => {
        res.status(r.status);
        return r.body;
      });
  }
}

@Controller('medbatches')
export class MedBatchesController {
  constructor(private readonly svc: MedicinesService) {}

  @Perm('medicines')
  @Get()
  list() {
    return this.svc.listAllBatches();
  }

  @Perm('medicines.write')
  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: Record<string, unknown>) {
    const medId = Number(dto.med ?? dto.medicineId);
    return this.svc
      .receiveBatch(medId, dto as { lot: string; expiry: string; qty: number; note?: string }, req.user.id)
      .then((r) => r.body);
  }

  @Perm('medicines.write')
  @Patch(':id')
  patch(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchBatch(id, dto ?? {}, req.user.id);
  }

  @Perm('medicines.write')
  @HttpCode(200)
  @Delete(':id')
  remove(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.patchBatch(id, { qty: 0 }, req.user.id);
  }
}

@Controller('stocklog')
export class StockLogController {
  constructor(private readonly svc: MedicinesService) {}

  @Perm('medicines')
  @Get()
  list() {
    return this.svc.listAllMovements();
  }

  @Perm('medicines.write')
  @HttpCode(200)
  @Post()
  annotate(@Body() dto: Record<string, unknown>) {
    return this.svc.annotateMovement(dto ?? {});
  }
}
