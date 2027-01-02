import { Controller, Post, Get, Patch, Put, Param, Body, Req, ParseIntPipe, Query, HttpCode } from '@nestjs/common';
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

  @Perm('panel.clinical.read')
  @Get('panel')
  panel(@Req() req: AuthedRequest) {
    return this.svc.listPanel(req.user);
  }

  @Perm('panel.clinical.read')
  @Patch('requests/:id')
  patchPanel(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchPanel(id, dto ?? {}, req.user);
  }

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
  receivePost(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.receive(id, req.user);
  }

  @Perm('lab')
  @Patch('requests/:id/receive')
  receivePatch(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.receive(id, req.user);
  }

  @Perm('lab.results')
  @HttpCode(200)
  @Patch(':id/receive')
  receiveSpec(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.receive(id, req.user);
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

  @Perm('lab.print')
  @Get(':id/report')
  reportGet(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.report(id, req.user);
  }

  @Perm('lab.print')
  @Get('requests/:id/report')
  reportGetAlias(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.report(id, req.user);
  }

  @Perm('lab.results')
  @HttpCode(200)
  @Put(':id/results')
  resultsPut(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { items?: unknown; version?: unknown }) {
    return this.svc.results(id, dto ?? {}, req.user);
  }

  @Perm('lab.results')
  @HttpCode(200)
  @Post(':id/approve')
  approvePost(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { version?: unknown }) {
    return this.svc.approve(id, dto ?? {}, req.user);
  }

  @Perm('lab.results')
  @HttpCode(200)
  @Put('requests/:id/results')
  resultsPutAlias(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { items?: unknown; version?: unknown }) {
    return this.svc.results(id, dto ?? {}, req.user);
  }

  @Perm('lab.results')
  @HttpCode(200)
  @Post('requests/:id/approve')
  approvePostAlias(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { version?: unknown }) {
    return this.svc.approve(id, dto ?? {}, req.user);
  }
}
