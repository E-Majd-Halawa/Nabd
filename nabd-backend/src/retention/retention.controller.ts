import { Controller, Get, Post, HttpCode } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { RetentionService } from './retention.service';

@Controller('admin')
export class RetentionController {
  constructor(private readonly svc: RetentionService) {}

  @Perm('users')
  @Get('retention')
  get() {
    return this.svc.getPolicy();
  }

  @Perm('users')
  @Post('jobs/retention')
  @HttpCode(200)
  run() {
    return this.svc.run();
  }
}
