import { Controller, Post, Get, Patch, Param, Body, Req, ParseIntPipe, Query, HttpCode } from '@nestjs/common';
import { Perm } from '../../common/decorators';
import { AuthedRequest } from '../../common/request.types';
import { LabRequestsService } from './lab.service';

@Controller('visits')
export class LabRequestsController {
  constructor(private readonly svc: LabRequestsService) {}

  @Perm('visit.write')
  @Post(':id/lab')
  create(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { priority?: string; clinical?: string; tests?: unknown },
  ) {
    return this.svc.create(id, dto ?? {}, req.user);
  }

  @Perm('visit')
  @Get(':id/lab')
  listForVisit(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.listForVisit(id, req.user);
  }
}

@Controller('lab')
export class LabQueueController {
  constructor(private readonly svc: LabRequestsService) {}

  @Perm('lab')
  @Get()
  queue(
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.svc.listQueue(status, priority, cursor, limit);
  }

  @Perm('lab')
  @Get('requests')
  queueRequests(
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.svc.listQueue(status, priority, cursor, limit);
  }

  @Perm('lab')
  @Get('requests/:id')
  detail(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.detail(id, req.user);
  }

  @Perm('lab')
  @HttpCode(200)
  @Post('requests/:id/receive')
  receivePost(@Param('id', ParseIntPipe) id: number) {
    return this.svc.receive(id);
  }

  @Perm('lab')
  @Patch('requests/:id/receive')
  receivePatch(@Param('id', ParseIntPipe) id: number) {
    return this.svc.receive(id);
  }

  @Perm('lab')
  @Patch(':id/receive')
  receiveSpec(@Param('id', ParseIntPipe) id: number) {
    return this.svc.receive(id);
  }

  @Perm('visit.write')
  @HttpCode(200)
  @Post('requests/:id/cancel')
  cancelPost(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { reason?: string }) {
    return this.svc.cancel(id, dto?.reason, req.user);
  }

  @Perm('visit.write')
  @Patch('requests/:id/cancel')
  cancelPatch(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { reason?: string }) {
    return this.svc.cancel(id, dto?.reason, req.user);
  }
}
