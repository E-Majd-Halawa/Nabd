import { Controller, Get, Post, Patch, Delete, Param, Body, ParseIntPipe, NotFoundException } from '@nestjs/common';
import { Perm } from '../../common/decorators';
import { InteractionsService } from './interactions.service';

@Controller('interactions')
export class InteractionsController {
  constructor(private readonly svc: InteractionsService) {}

  @Perm('medicines')
  @Get()
  list() {
    return this.svc.list();
  }

  @Perm('manage')
  @Post()
  create(@Body() dto: { keyA: string; keyB: string; severity: string; note?: string | null }) {
    return this.svc.create(dto);
  }

  @Perm('manage')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: { keyA?: string; keyB?: string; severity?: string; note?: string | null }) {
    return this.svc.update(id, dto);
  }

  @Perm('manage')
  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    const ok = await this.svc.remove(id);
    if (!ok) throw new NotFoundException();
    return { ok: true };
  }
}
