import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthedUser } from './request.types';

export const PERM_KEY = 'perm';
export const Public = () => SetMetadata('isPublic', true);
export const Perm = (perm: string) => SetMetadata(PERM_KEY, perm);
export const SkipThrottle = () => SetMetadata('skipThrottle', true);

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthedUser | undefined => {
  const req = ctx.switchToHttp().getRequest<{ user?: AuthedUser }>();
  return req.user;
});
