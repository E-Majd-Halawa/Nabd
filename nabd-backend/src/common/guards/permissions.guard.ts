import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERM_KEY } from '../decorators';
import { can } from '../permissions';
import { UserRole } from '../../entities/core.entities';

@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const perm = this.reflector.getAllAndOverride<string | undefined>(PERM_KEY, [context.getHandler(), context.getClass()]);
    if (!perm) return true;
    const req = context.switchToHttp().getRequest<{ user?: { id: number; role: UserRole } }>();
    const user = req.user;
    if (!user) return false;
    const allowed = can(user.role, perm);
    if (!allowed) {
      this.logger.warn({ event: 'forbidden_access', userId: user.id, role: user.role, perm }, 'forbidden access');
    }
    return allowed;
  }
}
