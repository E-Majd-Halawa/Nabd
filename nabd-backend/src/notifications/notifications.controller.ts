import { Controller, Get, Patch, Post, Param, Query, ParseIntPipe } from '@nestjs/common';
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
    return this.svc.listForUser(req.user.id, req.user.role, req.user.doctorId, {
      unread: unread === 'true',
      type,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Get('unread-count')
  count(@Req() req: AuthedRequest) {
    return this.svc.unreadCount(req.user.role).then((n) => ({ count: n }));
  }

  @Patch(':id/read')
  read(@Param('id', ParseIntPipe) id: number) {
    return this.svc.markRead(id).then(() => ({ ok: true }));
  }

  @Post('read-all')
  readAll(@Req() req: AuthedRequest) {
    return this.svc.readAll(req.user.role).then(() => ({ ok: true }));
  }
}
