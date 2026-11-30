import { Controller, Post, Query, Body, HttpCode } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { ImportService } from './import.service';

@Controller('admin')
export class ImportController {
  constructor(private readonly svc: ImportService) {}

  @Perm('users')
  @Post('import')
  @HttpCode(200)
  async import(@Query('dryRun') dryRun?: string, @Body() body?: unknown) {
    return this.svc.importData(body, dryRun === 'true');
  }
}