// Environment-configurable throttle limits. Defaults must stay unchanged.
// A non-numeric / non-positive value falls back to the documented default.
function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && Number.isInteger(n) && n > 0 ? n : fallback;
}

export const THROTTLE_GLOBAL_LIMIT = positiveInt(process.env.THROTTLE_GLOBAL_LIMIT, 200);
export const THROTTLE_LOGIN_LIMIT = positiveInt(process.env.THROTTLE_LOGIN_LIMIT, 8);
export const THROTTLE_PUBLIC_BOOK_LIMIT = positiveInt(process.env.THROTTLE_PUBLIC_BOOK_LIMIT, 6);
export const THROTTLE_REFRESH_LIMIT = positiveInt(process.env.THROTTLE_REFRESH_LIMIT, 20);
export const THROTTLE_PUBLIC_REVIEW_LIMIT = positiveInt(process.env.THROTTLE_PUBLIC_REVIEW_LIMIT, 20);
export const THROTTLE_PUBLIC_SETTINGS_LIMIT = positiveInt(process.env.THROTTLE_PUBLIC_SETTINGS_LIMIT, 60);
