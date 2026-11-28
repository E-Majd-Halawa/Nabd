import { Controller, Post, Param, Body, Req, ParseIntPipe } from '@nestjs/common';
import { Perm } from '../../common/decorators';
import { AuthedRequest } from '../../common/request.types';
import { RxService, CreateRxBody } from './rx.service';

@Controller('visits')
export class RxController {
  constructor(private readonly svc: RxService) {}

  /**
   * POST /visits/:id/rx — create a prescription for a visit.
   * Only the doctor who owns the visit may prescribe (a foreign visit is a 404).
   */
  @Perm('visit.write')
  @Post(':id/rx')
  create(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: CreateRxBody) {
    return this.svc.create(id, dto ?? {}, req.user);
  }
}
