import { Controller, Get, Post, Param, Body, ParseIntPipe, Req } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { AuthedRequest } from '../common/request.types';
import { DocumentsService } from './documents.service';

@Controller('visits')
export class DocumentsVisitController {
  constructor(private readonly svc: DocumentsService) {}

  @Perm('visit.write')
  @Post(':id/documents')
  create(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { kind?: string; data?: unknown }) {
    return this.svc.create(id, req.user, dto ?? {});
  }
}

@Controller('documents')
export class DocumentsController {
  constructor(private readonly svc: DocumentsService) {}

  @Perm('panel.clinical.read')
  @Get()
  list(@Req() req: AuthedRequest) {
    return this.svc.list(req.user);
  }

  @Perm('doc.print')
  @Get(':id')
  get(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.get(id, req.user);
  }

  @Perm('doc.print')
  @Post(':id/void')
  voidDoc(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { reason?: string }) {
    return this.svc.voidDoc(id, req.user, dto ?? {});
  }
}
