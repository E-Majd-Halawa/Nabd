import { UserRole } from '../entities/core.entities';

export interface AuthedUser {
  id: number;
  role: UserRole;
  doctorId: number | null;
}

/** Express request after JwtAuthGuard has attached the authenticated user. */
export interface AuthedRequest {
  user: AuthedUser;
}

/** Shape of the access-token payload signed in AuthService. */
export interface JwtPayload {
  sub: number;
  role: UserRole;
  did: number | null;
  tv: number;
}
