import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { AppointmentsService, CreateAppointmentDto } from './appointments.service';
import { SlotsService } from './slots.service';
import { Perm } from '../common/decorators';
import { UserRole } from '../entities/core.entities';
import { AuthedRequest } from '../common/request.types';
import { isValidDateStr } from '../common/dates';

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
    @Query('source') source?: string,
    @Query('regStatus') regStatus?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    const role = req.user.role;
    if (source && source !== 'staff' && source !== 'online') throw new BadRequestException({ code: 'bad_source' });
    if (regStatus && regStatus !== 'complete' && regStatus !== 'incomplete') throw new BadRequestException({ code: 'bad_reg_status' });
    const forcedDoctor = role === UserRole.DOCTOR ? (req.user.doctorId ?? undefined) : doctorId ? Number(doctorId) : undefined;
    const effectiveRegStatus = role === UserRole.DOCTOR ? undefined : regStatus;

    const paginated = limit !== undefined || cursor !== undefined;
    if (paginated) {
      return this.svc.listPaged({
        status,
        patientId: patientId ? Number(patientId) : undefined,
        doctorId: forcedDoctor,
        source,
        regStatus: effectiveRegStatus,
        limit,
        cursor,
      });
    }

    res.setHeader('Deprecation', 'true');
    return this.svc.list({
      status,
      patientId: patientId ? Number(patientId) : undefined,
      doctorId: forcedDoctor,
      source,
      regStatus: effectiveRegStatus,
      limit: 1000,
    });
  }

  @Perm('appointment.view')
  @Get('slots')
  listSlots(@Query('doctorId') doctorId: string, @Query('date') date: string) {
    const id = Number(doctorId);
    if (!Number.isInteger(id) || id <= 0) throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'doctorId' }] });
    if (!isValidDateStr(date)) throw new BadRequestException({ code: 'validation_failed', details: [{ field: 'date' }] });
    return this.slots.free(id, date);
  }

  @Perm('appointment.view')
  @Get('by-ref/:ref')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async byRef(@Req() req: AuthedRequest, @Param('ref') ref: string) {
    const role = req.user.role;
    if (role !== UserRole.ADMIN && role !== UserRole.RECEPTION) throw new ForbiddenException();
    const res = await this.svc.findByRef(ref);
    if (!res) throw new NotFoundException();
    return { appointment: res.appointment, patientName: res.patientName, patientMobile: res.patientMobile, regStatus: res.regStatus };
  }

  @Perm('appointment.view')
  @Get(':id/slip')
  async slip(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    return this.svc.slip(id, role, doctorId);
  }

  @Perm('appointment.view')
  @Get(':id')
  get(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.get(id, req.user.role, req.user.doctorId ?? null);
  }

  @Perm('appointment.edit')
  @Post()
  create(@Body() dto: CreateAppointmentDto) {
    return this.svc.create(dto);
  }

  @Perm('appointment.edit')
  @Put(':id/reschedule')
  reschedule(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: { date: string; time: string; version: number },
  ) {
    return this.svc.reschedule(id, dto.date, dto.time, dto.version, req.user.role, req.user.doctorId ?? null);
  }

  @Perm('appointment.edit')
  @Patch(':id/meta')
  meta(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.patchMeta(id, dto ?? {}, req.user.role, req.user.doctorId ?? null);
  }

  @Perm('appointment.edit')
  @Patch(':id/status')
  status(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number, @Body() dto: { status: string }) {
    return this.svc.transition(id, dto.status, req.user.role, req.user.doctorId ?? null);
  }
}
