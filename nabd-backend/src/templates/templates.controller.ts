import { Controller, Get, Post, Patch, Delete, Param, Body, ParseIntPipe, Query, Req } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { AuthedRequest } from '../common/request.types';
import { TemplatesService } from './templates.service';

@Controller('templates')
export class TemplatesController {
  constructor(private readonly svc: TemplatesService) {}

  @Perm('templates')
  @Get()
  list(@Req() req: AuthedRequest, @Query('kind') kind?: string) {
    return this.svc.list(req.user, kind);
  }

  @Perm('templates.write')
  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: { kind?: string; name?: string; data?: unknown; shared?: boolean }) {
    return this.svc.create(req.user, dto ?? {});
  }

  @Perm('templates.write')
  @Patch(':id')
  update(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { name?: string; data?: unknown; shared?: boolean },
  ) {
    return this.svc.update(id, req.user, dto ?? {});
  }

  @Perm('templates.write')
  @Delete(':id')
  remove(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(id, req.user);
  }
}
