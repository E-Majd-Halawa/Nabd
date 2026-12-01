import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { Request, Response } from 'express';
import { IsString } from 'class-validator';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CurrentUser, Public } from '../common/decorators';
import { Throttle } from '@nestjs/throttler';
import { THROTTLE_LOGIN_LIMIT, THROTTLE_REFRESH_LIMIT } from '../common/throttle.config';

class LoginDto {
  @IsString() username: string;
  @IsString() password: string;
}

type AuthedRequest = Request & {
  user: { id: number; role: string; doctorId: number | null };
};

// Self-service auth routes: login/refresh are deliberately @Public();
// logout/logout-all/me are authenticated by JwtAuthGuard and intentionally
// require no role permission.
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: THROTTLE_LOGIN_LIMIT, ttl: 60000 } })
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto.username, dto.password, { userAgent: req.headers['user-agent'], ip: req.ip });
    res.cookie('nabd_rt', result.refreshToken, this.auth.getCookieOptions());
    return { token: result.token, accessToken: result.token, user: result.user };
  }

  @Public()
  @HttpCode(200)
  @Throttle({ default: { limit: THROTTLE_REFRESH_LIMIT, ttl: 60000 } })
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const rawPresented = (req.cookies as Record<string, unknown> | undefined)?.nabd_rt;
    const presented = typeof rawPresented === 'string' ? rawPresented : undefined;
    if (!presented) {
      res.clearCookie('nabd_rt', this.auth.getClearCookieOptions());
      throw new UnauthorizedException('refresh_invalid');
    }
    try {
      const result = await this.auth.refresh(presented, { userAgent: req.headers['user-agent'], ip: req.ip });
      res.cookie('nabd_rt', result.refreshToken, this.auth.getCookieOptions());
      return { token: result.token, accessToken: result.token, user: result.user };
    } catch (e) {
      if (e instanceof UnauthorizedException) {
        res.clearCookie('nabd_rt', this.auth.getClearCookieOptions());
      }
      throw e;
    }
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  @Post('logout')
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    const rawRefresh = (req.cookies as Record<string, unknown> | undefined)?.nabd_rt;
    await this.auth.logout(typeof rawRefresh === 'string' ? rawRefresh : undefined, req.user.id);
    res.clearCookie('nabd_rt', this.auth.getClearCookieOptions());
    return { ok: true };
  }

  @UseGuards(JwtAuthGuard)
  @HttpCode(200)
  @Post('logout-all')
  async logoutAll(@CurrentUser() user: { id: number }, @Res({ passthrough: true }) res: Response) {
    await this.auth.logoutAll(user.id);
    res.clearCookie('nabd_rt', this.auth.getClearCookieOptions());
    return { ok: true };
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: { id: number }) {
    return this.auth.me(user.id);
  }
}
