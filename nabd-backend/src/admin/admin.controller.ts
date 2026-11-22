import { Controller, Post, HttpCode } from '@nestjs/common';
import { NoShowService } from '../appointments/no-show.service';
import { Perm } from '../common/decorators';

@Controller('admin')
export class AdminController {
  constructor(private readonly noShow: NoShowService) {}

  @Perm('manage')
  @Post('jobs/no-show')
  @HttpCode(200)
  async runNoShow() {
    return this.noShow.run();
  }
}
