import { Controller, Get, Post, Patch, Param, Body, Query, ParseIntPipe } from '@nestjs/common';
import { MedicinesService } from './medicines.service';
import { Perm } from '../common/decorators';

@Controller('medicines')
export class MedicinesController {
  constructor(private readonly svc: MedicinesService) {}

  @Perm('medicines')
  @Get('summary')
  summary() {
    return this.svc.summary();
  }

  @Perm('medicines')
  @Get()
  list(
    @Query('q') q?: string,
    @Query('active') active?: string,
    @Query('lowStock') lowStock?: string,
    @Query('expiringSoon') expiringSoon?: string,
    @Query('expired') expired?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.svc.list({ q, active, lowStock, expiringSoon, expired, limit, cursor });
  }

  @Perm('medicines.write')
  @Post()
  create(@Body() dto: Record<string, unknown>) {
    return this.svc.create(dto);
  }

  @Perm('medicines.write')
  @Patch(':id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.update(id, dto);
  }
}
