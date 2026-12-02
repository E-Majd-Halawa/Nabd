// Centralized JWT configuration. Every module that needs the signing secret
// imports it from here so AppModule, AuthModule and RealtimeModule always share
// the same validated value instead of each carrying its own 'dev-secret' fallback.
//
// Production is fail-fast: a missing/empty/default secret aborts startup.
// Local/test runs without JWT_SECRET fall back to 'dev-secret' so the app boots.

export function resolveJwtSecret(): string {
  const raw = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!raw || raw.trim() === '' || raw === 'dev-secret') {
      throw new Error('JWT_SECRET must be set to a strong, non-default value in production');
    }
    return raw;
  }
  return raw || 'dev-secret';
}

export function resolveJwtExpires(): string {
  return process.env.JWT_EXPIRES || '15m';
}

// Resolved once at module load; imported by AppModule, AuthModule and RealtimeModule.
export const jwtSecret: string = resolveJwtSecret();
export const jwtExpires: string = resolveJwtExpires();
