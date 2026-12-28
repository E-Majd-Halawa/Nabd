import { Injectable, UnauthorizedException, ForbiddenException, BadRequestException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager, LessThan } from 'typeorm';
import { User, Session } from '../entities/core.entities';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';

const DUMMY_HASH = '$2a$12$' + 'a'.repeat(53);
const REFRESH_TTL_DAYS = Number(process.env.REFRESH_TTL_DAYS || 14);
const REFRESH_TTL_MS = REFRESH_TTL_DAYS * 86400000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Session) private readonly sessionRepo: Repository<Session>,
    @InjectDataSource() private readonly ds: DataSource,
    private readonly jwt: JwtService,
  ) {}

  private sha256(s: string): string {
    return crypto.createHash('sha256').update(s).digest('hex');
  }

  private safeEqualHex(a: string, b: string): boolean {
    const left = Buffer.from(a, 'utf8');
    const right = Buffer.from(b, 'utf8');
    if (left.length !== right.length) return false;
    return crypto.timingSafeEqual(left, right);
  }

  private newRefreshToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  getCookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'strict' as const,
      path: '/api/auth',
      secure: process.env.NODE_ENV === 'production',
      maxAge: REFRESH_TTL_MS,
    };
  }

  getClearCookieOptions() {
    return {
      httpOnly: true,
      sameSite: 'strict' as const,
      path: '/api/auth',
      secure: process.env.NODE_ENV === 'production',
    };
  }

  async login(username: string, password: string, meta: { userAgent?: string; ip?: string }) {
    const user = await this.userRepo.findOne({ where: { username } });
    const hash = user?.passwordHash ?? DUMMY_HASH;
    const ok = await bcrypt.compare(password, hash);
    if (!user || !user.isActive || !ok) {
      this.logger.warn({ event: 'login_failed', usernameHash: this.sha256(username).slice(0, 8) }, 'failed login');
      throw new UnauthorizedException('invalid_credentials');
    }
    const familyId = crypto.randomUUID();
    const raw = this.newRefreshToken();
    const session = this.sessionRepo.create({
      userId: user.id,
      familyId,
      tokenHash: this.sha256(raw),
      tokenVersion: user.tokenVersion,
      userAgent: meta.userAgent ?? null,
      ip: meta.ip ?? null,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      rotatedAt: null,
      revokedAt: null,
    });
    await this.sessionRepo.save(session);

    const token = this.jwt.sign({
      sub: user.id,
      role: user.role,
      did: user.doctorId ?? null,
      tv: user.tokenVersion,
    });
    return { token, user: { id: user.id, username: user.username, role: user.role }, refreshToken: raw };
  }

  async refresh(presented: string, meta: { userAgent?: string; ip?: string }) {
    const presentedHash = this.sha256(presented);
    let rejectCode: 'refresh_invalid' | 'refresh_reuse_detected' | null = null;
    let reuseFamilyId: string | null = null;

    const result = await this.ds.transaction(async (m) => {
      const sessionRepo = m.getRepository(Session);
      const userRepo = m.getRepository(User);

      const session = await sessionRepo
        .createQueryBuilder('s')
        .setLock('pessimistic_write')
        .where('s.token_hash = :h', { h: presentedHash })
        .getOne();

      if (!session) throw new UnauthorizedException('refresh_invalid');

      // The indexed lookup already matched the hash. Keep the constant-time
      // comparison required by the refresh-token contract; it also keeps the
      // comparison safe if the lookup predicate ever changes.
      if (!this.safeEqualHex(session.tokenHash, presentedHash)) {
        throw new UnauthorizedException('refresh_invalid');
      }

      if (session.rotatedAt || session.revokedAt) {
        // Revoke the whole family inside the same transaction so a crash
        // cannot leave a reused family alive after the client gets a 401.
        await sessionRepo.update({ familyId: session.familyId }, { revokedAt: new Date() });
        reuseFamilyId = session.familyId;
        rejectCode = 'refresh_reuse_detected';
        return null;
      }

      const user = await userRepo.findOne({ where: { id: session.userId } });
      if (!user || !user.isActive || session.tokenVersion !== user.tokenVersion) {
        await sessionRepo.update({ familyId: session.familyId }, { revokedAt: new Date() });
        rejectCode = 'refresh_invalid';
        return null;
      }

      if (session.expiresAt < new Date()) {
        session.revokedAt = new Date();
        await sessionRepo.save(session);
        rejectCode = 'refresh_invalid';
        return null;
      }

      session.rotatedAt = new Date();
      await sessionRepo.save(session);

      const raw = this.newRefreshToken();
      const newSession = sessionRepo.create({
        userId: user.id,
        familyId: session.familyId,
        tokenHash: this.sha256(raw),
        tokenVersion: user.tokenVersion,
        userAgent: meta.userAgent ?? null,
        ip: meta.ip ?? null,
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
        rotatedAt: null,
        revokedAt: null,
      });
      await sessionRepo.save(newSession);

      const token = this.jwt.sign({
        sub: user.id,
        role: user.role,
        did: user.doctorId ?? null,
        tv: user.tokenVersion,
      });

      return { token, user: { id: user.id, username: user.username, role: user.role }, refreshToken: raw };
    });

    if (reuseFamilyId) {
      this.logger.warn({ event: 'refresh_reuse_detected', familyId: reuseFamilyId }, 'refresh token reuse detected');
    }
    if (rejectCode) throw new UnauthorizedException(rejectCode);
    if (!result) throw new UnauthorizedException('refresh_invalid');
    return result;
  }

  async logout(refreshToken: string | undefined, userId: number) {
    if (!refreshToken) return;
    const hash = this.sha256(refreshToken);
    await this.ds.transaction(async (m) => {
      const sessionRepo = m.getRepository(Session);
      const session = await sessionRepo
        .createQueryBuilder('s')
        .setLock('pessimistic_write')
        .where('s.token_hash = :h', { h: hash })
        .getOne();
      if (!session || session.userId !== userId) return;
      await sessionRepo.update({ familyId: session.familyId }, { revokedAt: new Date() });
    });
  }

  private async revokeAllSessionsInTx(m: EntityManager, userId: number) {
    const userRepo = m.getRepository(User);
    const sessionRepo = m.getRepository(Session);
    const user = await userRepo.createQueryBuilder('u').setLock('pessimistic_write').where('u.id = :id', { id: userId }).getOne();
    if (!user) return;
    await sessionRepo.update({ userId }, { revokedAt: new Date() });
    await userRepo.increment({ id: userId }, 'tokenVersion', 1);
  }

  async logoutAll(userId: number) {
    await this.ds.transaction((m) => this.revokeAllSessionsInTx(m, userId));
  }

  // Explicit app-level invalidation for future user-management flows. The
  // users trigger also covers password/role/status changes at the DB level.
  async revokeUserSessions(userId: number) {
    await this.ds.transaction((m) => this.revokeAllSessionsInTx(m, userId));
  }

  async cleanupExpired() {
    const cutoff = new Date(Date.now() - 7 * 86400000);
    await this.sessionRepo.delete({ expiresAt: LessThan(cutoff) });
  }

  // Self-service password change for the signed-in user. The current
  // password must be proven first; a wrong one is a 403 (not 401) so the
  // ClinicWeb client does not treat it as an expired session and bounce
  // the user to the login page. On success every session is revoked (the
  // users trigger also bumps tokenVersion), so the user signs in again
  // with the new password everywhere.
  async changePassword(userId: number, currentPassword: string, newPassword: string) {
    if (!newPassword || newPassword.length < 8) {
      throw new BadRequestException({ code: 'password_too_short' });
    }
    if (newPassword === currentPassword) {
      throw new BadRequestException({ code: 'password_unchanged' });
    }
    await this.ds.transaction(async (m) => {
      const userRepo = m.getRepository(User);
      const sessionRepo = m.getRepository(Session);
      const user = await userRepo.createQueryBuilder('u').setLock('pessimistic_write').where('u.id = :id', { id: userId }).getOne();
      if (!user || !user.isActive) throw new UnauthorizedException();
      const ok = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!ok) throw new ForbiddenException({ code: 'current_password_incorrect' });
      // Same cost factor as admin-side user creation/update (catalog).
      const passwordHash = await bcrypt.hash(newPassword, 10);
      await userRepo.update({ id: userId }, { passwordHash });
      await sessionRepo.update({ userId }, { revokedAt: new Date() });
    });
    return { ok: true };
  }

  async me(userId: number) {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user || !user.isActive) throw new UnauthorizedException();
    return { id: user.id, username: user.username, role: user.role };
  }
}
