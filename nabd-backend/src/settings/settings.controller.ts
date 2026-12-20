import { Body, Controller, Get, Put, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SettingsService } from './settings.service';
import { BrandDto } from './brand.dto';
import { BillingDto } from './billing.dto';
import { Perm, Public } from '../common/decorators';
import { THROTTLE_PUBLIC_SETTINGS_LIMIT } from '../common/throttle.config';

@Controller()
export class SettingsController {
  constructor(private readonly svc: SettingsService) {}

  @Perm('brand.view')
  @Get('settings/brand')
  brand() {
    return this.svc.getBrand();
  }

  @Perm('manage')
  @Put('settings/brand')
  update(@Req() req: { user: { id: number } }, @Body() dto: BrandDto) {
    return this.svc.updateBrand(req.user.id, dto);
  }

  @Perm('brand.view')
  @Get('settings/billing')
  billing() {
    return this.svc.getBilling();
  }

  @Perm('manage')
  @Put('settings/billing')
  updateBilling(@Req() req: { user: { id: number } }, @Body() dto: BillingDto) {
    return this.svc.updateBilling(req.user.id, dto);
  }
}

@Controller('public')
export class PublicSettingsController {
  constructor(private readonly svc: SettingsService) {}

  @Public()
  @Throttle({ default: { limit: THROTTLE_PUBLIC_SETTINGS_LIMIT, ttl: 600000 } })
  @Get('settings')
  settings() {
    return this.svc.getPublic();
  }
}
