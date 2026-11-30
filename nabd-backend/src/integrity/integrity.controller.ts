import { Controller, Get, Post, HttpCode } from '@nestjs/common';
import { Perm } from '../common/decorators';
import { IntegrityService } from './integrity.service';
import { IntegrityReport } from '../entities/integrity.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

@Controller('admin')
export class IntegrityController {
  constructor(
    private readonly svc: IntegrityService,
    @InjectRepository(IntegrityReport) private readonly reports: Repository<IntegrityReport>,
  ) {}

  @Perm('users')
  @Post('jobs/integrity')
  @HttpCode(200)
  async run() {
    return this.svc.run();
  }

  @Perm('users')
  @Get('integrity/latest')
  async latest() {
    return this.reports.findOne({ order: { runAt: 'DESC' } });
  }
}
