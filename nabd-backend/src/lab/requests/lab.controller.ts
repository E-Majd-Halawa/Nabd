import { Controller, Post, Param, Body, Req, ParseIntPipe } from '@nestjs/common';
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
}
