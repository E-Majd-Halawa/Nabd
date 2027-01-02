import { Body, Controller, Delete, ForbiddenException, Get, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { WaitlistService } from './waitlist.service';
import { Perm } from '../common/decorators';

@Controller('waitlist')
export class WaitlistController {
  constructor(private readonly svc: WaitlistService) {}

  @Perm('appointment.view')
  @Get()
  list(@Req() req: { user: { role: string } }, @Query('status') status?: string) {
    if (req.user.role !== 'admin' && req.user.role !== 'reception') throw new ForbiddenException();
    return this.svc.list(status);
  }

  @Perm('appointment.edit')
  @Post()
  create(@Req() req: { user: { id: number; role: string } }, @Body() dto: Record<string, unknown>) {
    if (req.user.role !== 'reception' && req.user.role !== 'admin') throw new ForbiddenException();
    return this.svc.create(dto, req.user.id);
  }

  @Perm('appointment.edit')
  @Patch(':id')
  update(@Req() req: { user: { role: string } }, @Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    if (req.user.role !== 'reception' && req.user.role !== 'admin') throw new ForbiddenException();
    return this.svc.update(id, dto);
  }

  @Perm('appointment.edit')
  @Delete(':id')
  remove(@Req() req: { user: { role: string } }, @Param('id', ParseIntPipe) id: number) {
    if (req.user.role !== 'reception' && req.user.role !== 'admin') throw new ForbiddenException();
    return this.svc.remove(id);
  }
}
