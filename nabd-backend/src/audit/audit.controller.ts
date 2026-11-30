import { Controller, Get, Query } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { AuditService } from './audit.service';

@Controller('audit')
export class AuditController {
  constructor(private readonly svc: AuditService) {}

  @Perm('audit')
  @Get()
  list(
    @Query('userId') userId?: string,
    @Query('action') action?: string,
    @Query('entity') entity?: string,
    @Query('entityId') entityId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.svc.list({
      userId: userId ? Number(userId) : undefined,
      action,
      entity,
      entityId: entityId ? Number(entityId) : undefined,
      from,
      to,
      limit: limit ? Number(limit) : 50,
    });
  }
}
