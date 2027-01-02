import { Controller, Get, Post, Patch, Delete, Param, Body, Query, ParseIntPipe, HttpCode } from '@nestjs/common';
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

  @Perm('labtests.write')
  @HttpCode(200)
  @Delete('tests/:id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.svc.remove(id);
  }

  @Perm('visit')
  @Get('catalog')
  catalog() {
    return this.svc.catalog();
  }
}
