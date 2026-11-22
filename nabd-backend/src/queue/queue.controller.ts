import { Controller, Get } from '@nestjs/common';
import { QueueService } from './queue.service';
import { Perm } from '../common/decorators';

@Controller('queue')
export class QueueController {
  constructor(private readonly svc: QueueService) {}

  @Perm('queue')
  @Get('today')
  today() {
    return this.svc.today();
  }
}
