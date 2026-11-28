import { Controller, Post, HttpCode } from '@nestjs/common';
import { NoShowService } from '../appointments/no-show.service';
import { ExpiryService } from '../pharmacy/expiry.service';
import { Perm } from '../common/decorators';

@Controller('admin')
export class AdminController {
  constructor(
    private readonly noShow: NoShowService,
    private readonly expiry: ExpiryService,
  ) {}

  @Perm('manage')
  @Post('jobs/no-show')
  @HttpCode(200)
  async runNoShow() {
    return this.noShow.run();
  }

  @Perm('users')
  @Post('jobs/expiry')
  @HttpCode(200)
  async runExpiry() {
    return this.expiry.run();
  }
}
