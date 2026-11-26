import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import { PatientsService } from './patients.service';
import { Perm } from '../common/decorators';
import { filterFields } from '../common/permissions';
import { Patient } from '../entities/clinical.entities';
import { AuthedRequest } from '../common/request.types';

@Controller('patients')
export class PatientsController {
  constructor(private readonly svc: PatientsService) {}

  @Perm('patient.view')
  @Get('duplicates')
  async duplicates(
    @Req() req: AuthedRequest,
    @Query('name') name?: string,
    @Query('mobile') mobile?: string,
    @Query('birth') birth?: string,
  ) {
    const role = req.user.role;
    const res = await this.svc.findDuplicates(name ?? '', mobile ?? '', birth ?? null, role);
    return res;
  }

  @Perm('patient.view')
  @Get()
  async list(@Req() req: AuthedRequest, @Query('q') q?: string, @Query('limit') limit?: string, @Query('offset') offset?: string) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const res = await this.svc.list(role, req.user.id, doctorId, q, limit ? Number(limit) : 50, offset ? Number(offset) : 0);
    return { items: res.items.map((p) => filterFields('patient', role, p)), total: res.total };
  }

  @Perm('patient.view')
  @Get(':id/card')
  async card(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    return this.svc.card(id, role, doctorId, req.user.id);
  }

  @Perm('patient.view')
  @Get(':id')
  async get(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const p = await this.svc.get(id, role, doctorId);
    return filterFields('patient', role, p);
  }

  @Perm('patient.edit')
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: Partial<Patient>, @Query('force') force?: string) {
    const role = req.user.role;
    const p = await this.svc.create(dto, role, force === 'true');
    return filterFields('patient', role, p);
  }

  @Perm('patient.edit')
  @Put(':id')
  async update(
    @Req() req: AuthedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: Partial<Patient>,
    @Query('force') force?: string,
  ) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    const p = await this.svc.update(id, dto, role, doctorId, force === 'true');
    return filterFields('patient', role, p);
  }

  @Perm('patient.edit')
  @Delete(':id')
  async remove(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    const role = req.user.role;
    const doctorId = req.user.doctorId ?? null;
    return this.svc.remove(id, role, doctorId);
  }
}
