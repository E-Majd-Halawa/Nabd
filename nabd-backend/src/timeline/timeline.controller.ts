import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { TimelineService } from './timeline.service';

@Controller('patients')
export class TimelineController {
  constructor(private readonly svc: TimelineService) {}

  @Perm('timeline')
  @Get(':id/timeline')
  get(@Param('id', ParseIntPipe) id: number) {
    return this.svc.getTimeline(id);
  }
}
