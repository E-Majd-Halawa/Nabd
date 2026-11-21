import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import { Response } from 'express';
import { AppointmentsService } from './appointments.service';
import { SlotsService } from './slots.service';
import { Perm } from '../common/decorators';
import { UserRole } from '../entities/core.entities';
import { Appointment } from '../entities/clinical.entities';
import { AuthedRequest } from '../common/request.types';

@Controller('appointments')
export class AppointmentsController {
  constructor(
    private readonly svc: AppointmentsService,
    private readonly slots: SlotsService,
  ) {}

  @Perm('appointment.view')
  @Get()
  list(
    @Req() req: { user: { role: UserRole; doctorId: number | null } },
    @Res({ passthrough: true }) res: Response,
    @Query('status') status?: string,
    @Query('patientId') patientId?: string,
    @Query('doctorId') doctorId?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const role = req.user.role;
    const forcedDoctor = role === UserRole.DOCTOR ? (req.user.doctorId ?? undefined) : doctorId ? Number(doctorId) : undefined;

    const paginated = limit !== undefined || cursor !== undefined;
    if (paginated) {
      return this.svc.listPaged({
        status,
        patientId: patientId ? Number(patientId) : undefined,
        doctorId: forcedDoctor,
        limit,
        cursor,
      });
    }

    res.setHeader('Deprecation', 'true');
    // TODO: remove legacy array mode in P11.1; pagination is opt-in via limit/cursor.
    return this.svc.list({
      status,
      patientId: patientId ? Number(patientId) : undefined,
      doctorId: forcedDoctor,
      limit: 1000,
    });
  }

  @Perm('appointment.view')
  @Get('slots')
  listSlots(@Query('doctorId') doctorId: string, @Query('date') date: string) {
    return this.slots.free(Number(doctorId), date);
  }

  @Perm('appointment.view')
  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.svc.get(id);
  }

  @Perm('appointment.edit')
  @Post()
  create(@Body() dto: Partial<Appointment>) {
    return this.svc.create(dto);
  }

  @Perm('appointment.edit')
  @Put(':id/reschedule')
  reschedule(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { date: string; time: string; version: number },
  ) {
    return this.svc.reschedule(id, dto.date, dto.time, dto.version, req.user.role);
  }

  @Perm('appointment.edit')
  @Patch(':id/status')
  status(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { status: string }) {
    return this.svc.transition(id, dto.status, req.user.role);
  }
}
