import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { AuthedRequest } from '../common/request.types';
import { TimelineService } from './timeline.service';

@Controller('patients')
export class TimelineController {
  constructor(private readonly svc: TimelineService) {}

  @Perm('timeline')
  @Get(':id/timeline')
  get(@Req() req: AuthedRequest, @Param('id', ParseIntPipe) id: number) {
    return this.svc.getTimeline(id, req.user);
  }
}