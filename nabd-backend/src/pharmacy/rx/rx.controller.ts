import { Controller, Post, Get, Patch, Param, Body, Req, ParseIntPipe, Query, Headers, HttpCode } from '@nestjs/common';
import { Perm } from '../../common/decorators';
import { AuthedRequest } from '../../common/request.types';
import { RxService, CreateRxBody } from './rx.service';

@Controller('visits')
export class RxController {
  constructor(private readonly svc: RxService) {}

  @Perm('visit.write')
  @Post(':id/rx')
  create(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: CreateRxBody) {
    return this.svc.create(id, dto ?? {}, req.user);
  }

  @Perm('visit')
  @Get(':id/rx')
  listForVisit(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.listForVisit(id, req.user);
  }
}

@Controller('rx')
export class RxQueueController {
  constructor(private readonly svc: RxService) {}

  @Perm('panel.clinical.read')
  @Get('panel')
  panel(@Req() req: AuthedRequest) {
    return this.svc.listPanel(req.user);
  }

  @Perm('panel.clinical.read')
  @Patch(':id')
  patchPanel(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchPanel(id, dto ?? {}, req.user);
  }

  @Perm('rx')
  @Get()
  queue(@Query('status') status?: string, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.svc.queue(status, cursor, limit);
  }

  @Perm('rx.cancel')
  @HttpCode(200)
  @Post(':id/cancel')
  cancel(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { reason?: string }) {
    return this.svc.cancel(id, dto?.reason ?? '', req.user);
  }

  @Perm('rx.dispense')
  @Get(':id/labels')
  labels(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.labels(id);
  }

  @Perm('rx.print')
  @Get(':id/print')
  print(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.print(id, req.user);
  }

  @Perm('rx.dispense')
  @HttpCode(200)
  @Post(':id/dispense')
  dispense(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { items?: unknown; confirmAllergy?: unknown },
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.svc.dispense(id, dto ?? {}, req.user.id, idempotencyKey);
  }
}
