import { Controller, Get, Query } from '@nestjs/common';
import { ReportsService } from './reports.service';
import { Perm } from '../common/decorators';

@Controller('reports')
export class ReportsController {
  constructor(private readonly svc: ReportsService) {}

  @Perm('billing.view')
  @Get('daily')
  daily(@Query('date') date?: string) {
    return this.svc.daily(date);
  }
}
