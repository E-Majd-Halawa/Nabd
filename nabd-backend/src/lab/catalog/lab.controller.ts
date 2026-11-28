import { Controller, Get, Post, Patch, Param, Body, Query, ParseIntPipe } from '@nestjs/common';
import { Perm } from '../../common/decorators';
import { LabCatalogService } from './lab.service';

@Controller('lab')
export class LabCatalogController {
  constructor(private readonly svc: LabCatalogService) {}

  @Perm('labtests')
  @Get('tests')
  list(
    @Query('q') q?: string,
    @Query('category') category?: string,
    @Query('active') active?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.svc.list(q, category, active, cursor, limit);
  }

  @Perm('labtests.write')
  @Post('tests')
  create(@Body() dto: Record<string, unknown>) {
    return this.svc.create(dto);
  }

  @Perm('labtests.write')
  @Patch('tests/:id')
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: Record<string, unknown>) {
    return this.svc.update(id, dto);
  }

  @Perm('visit')
  @Get('catalog')
  catalog() {
    return this.svc.catalog();
  }
}
