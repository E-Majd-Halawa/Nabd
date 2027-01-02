import { Controller, Get, Patch, Post, Param, Query, ParseIntPipe, Body, BadRequestException } from '@nestjs/common';
import { AuthedRequest } from '../common/request.types';
import { Req } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@Perm('notifications')
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}

  @Get()
  list(@Req() req: AuthedRequest, @Query('unread') unread?: string, @Query('type') type?: string, @Query('limit') limit?: string) {
    const rawLimit = limit !== undefined && limit !== null ? Number(limit) : 50;
    const parsedLimit = isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 50;
    return this.svc.listForUser(req.user.id, req.user.role, req.user.doctorId, {
      unread: unread === 'true',
      type,
      limit: Math.min(Math.max(parsedLimit, 1), 200),
    });
  }

  @Get('unread-count')
  count(@Req() req: AuthedRequest) {
    return this.svc.unreadCount(req.user.role, req.user.id).then((n) => ({ count: n }));
  }

  @Patch(':id/read')
  read(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.markRead(id, req.user.role, req.user.id).then(() => ({ ok: true }));
  }

  @Post()
  async create(@Body() dto: Record<string, unknown>) {
    try {
      return await this.svc.createPanel(dto ?? {});
    } catch {
      throw new BadRequestException({ code: 'validation_failed' });
    }
  }

  @Post('read-all')
  readAll(@Req() req: AuthedRequest) {
    return this.svc.readAll(req.user.role, req.user.id).then(() => ({ ok: true }));
  }
}
