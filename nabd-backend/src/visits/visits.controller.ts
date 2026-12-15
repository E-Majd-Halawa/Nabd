import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { VisitsService } from './visits.service';
import { Perm } from '../common/decorators';
import { filterFields } from '../common/permissions';
import { AuthedRequest } from '../common/request.types';

@Controller('visits')
export class VisitsController {
  constructor(private readonly svc: VisitsService) {}

  @Perm('visit.view')
  @Post('start/:apptId')
  async start(@Req() req: AuthedRequest, @Param('apptId', ParseIntPipe) apptId: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const v = await this.svc.start(apptId, role, doctorId);
    return filterFields('visit', role, v);
  }

  @Perm('visit.list')
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: Record<string, string | undefined>) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const result = await this.svc.list(query, role, doctorId);
    return {
      ...result,
      items: result.items.map((v) => filterFields('visit', role, v)),
    };
  }

  @Perm('visit.view')
  @Get(':id')
  async get(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const v = await this.svc.get(id, role, doctorId);
    return filterFields('visit', role, v);
  }

  @Perm('visit.edit')
  @Patch(':id')
  async patch(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: unknown) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const v = await this.svc.patch(id, dto, role, doctorId);
    return filterFields('visit', role, v);
  }

  @Perm('visit.edit')
  @Post(':id/finish')
  async finish(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const v = await this.svc.finish(id, role, doctorId);
    return filterFields('visit', role, v);
  }

  @Perm('visit.edit')
  @Post(':id/reopen')
  async reopen(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const v = await this.svc.reopen(id, role, doctorId);
    return filterFields('visit', role, v);
  }
}
