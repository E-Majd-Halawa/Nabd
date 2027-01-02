import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put, Query, Req } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { HomeSettingsService } from './home-settings.service';
import {
  AboutDto,
  AddressDto,
  AiSettingsDto,
  CertificateDto,
  CertificateUpdateDto,
  ContactDto,
  HeroImageDto,
  HoursDto,
  LogoDto,
  MapDto,
  SectionDto,
} from './site.dto';

type AuthedReq = { user: { id: number } };

@Controller('admin')
export class AdminHomeController {
  constructor(private readonly svc: HomeSettingsService) {}

  @Perm('manage')
  @Get('settings')
  settings() {
    return this.svc.getAdminSettings();
  }

  @Perm('manage')
  @Get('settings/ai')
  aiSettings() {
    return this.svc.getAiSettings();
  }

  @Perm('manage')
  @Get('settings/audit')
  audit(@Query('limit') limit?: string) {
    return this.svc.listAudit(limit);
  }

  @Perm('settings.contact')
  @Post('settings/contact')
  @HttpCode(200)
  updateContact(@Req() req: AuthedReq, @Body() dto: ContactDto) {
    return this.svc.updateContact(req.user.id, dto);
  }

  @Perm('settings.address')
  @Put('settings/address')
  updateAddress(@Req() req: AuthedReq, @Body() dto: AddressDto) {
    return this.svc.updateAddress(req.user.id, dto);
  }

  @Perm('settings.hours')
  @Put('settings/hours')
  updateHours(@Req() req: AuthedReq, @Body() dto: HoursDto) {
    return this.svc.updateHours(req.user.id, dto);
  }

  @Perm('settings.map')
  @Put('settings/map')
  updateMap(@Req() req: AuthedReq, @Body() dto: MapDto) {
    return this.svc.updateMap(req.user.id, dto);
  }

  @Perm('settings.logo')
  @Put('settings/logo')
  updateLogo(@Req() req: AuthedReq, @Body() dto: LogoDto) {
    return this.svc.updateLogo(req.user.id, dto);
  }

  @Perm('settings.logo')
  @Put('settings/hero-image')
  updateHeroImage(@Req() req: AuthedReq, @Body() dto: HeroImageDto) {
    return this.svc.updateHeroImage(req.user.id, dto);
  }

  @Perm('manage')
  @Put('settings/about')
  updateAbout(@Req() req: AuthedReq, @Body() dto: AboutDto) {
    return this.svc.updateAbout(req.user.id, dto);
  }

  @Perm('settings.sections')
  @Put('settings/discover')
  updateDiscover(@Req() req: AuthedReq, @Body() dto: SectionDto) {
    return this.svc.updateSection(req.user.id, 'discover', dto);
  }

  @Perm('settings.sections')
  @Put('settings/tech')
  updateTech(@Req() req: AuthedReq, @Body() dto: SectionDto) {
    return this.svc.updateSection(req.user.id, 'tech', dto);
  }

  @Perm('settings.ai')
  @Put('settings/ai')
  updateAi(@Req() req: AuthedReq, @Body() dto: AiSettingsDto) {
    return this.svc.updateAi(req.user.id, dto);
  }

  @Perm('settings.certificates')
  @Get('certificates')
  listCertificates() {
    return this.svc.listCertificates();
  }

  @Perm('settings.certificates')
  @Post('certificates')
  createCertificate(@Req() req: AuthedReq, @Body() dto: CertificateDto) {
    return this.svc.createCertificate(req.user.id, dto);
  }

  @Perm('settings.certificates')
  @Put('certificates/:id')
  updateCertificate(@Req() req: AuthedReq, @Param('id', ParseIntPipe) id: number, @Body() dto: CertificateUpdateDto) {
    return this.svc.updateCertificate(req.user.id, id, dto);
  }

  @Perm('settings.certificates')
  @Delete('certificates/demo')
  deleteDemoCertificates(@Req() req: AuthedReq) {
    return this.svc.deleteDemoCertificates(req.user.id);
  }

  @Perm('settings.certificates')
  @Delete('certificates/:id')
  deleteCertificate(@Req() req: AuthedReq, @Param('id', ParseIntPipe) id: number) {
    return this.svc.deleteCertificate(req.user.id, id);
  }
}
