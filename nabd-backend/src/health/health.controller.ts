import { Controller, Get, Res } from '@nestjs/common';
import { Response } from 'express';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Public } from '../common/decorators';
import { SkipThrottle } from '@nestjs/throttler';

@Controller()
export class HealthController {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  @Public()
  @SkipThrottle()
  @Get('health')
  health() {
    return { ok: true };
  }

  @Public()
  @SkipThrottle()
  @Get('ready')
  async ready(@Res() res: Response) {
    try {
      await Promise.race([this.ds.query('SELECT 1'), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000))]);
      return res.status(200).json({ ok: true });
    } catch {
      return res.status(503).json({ ok: false, code: 'not_ready' });
    }
  }
}
