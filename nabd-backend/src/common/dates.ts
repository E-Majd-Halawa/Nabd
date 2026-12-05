// Clinic timezone date helpers. "Today" must come from here, never new Date() directly.
export const CLINIC_TZ = process.env.CLINIC_TZ || 'Asia/Baghdad';
const TZ = CLINIC_TZ;

export function today(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
}

/** Clinic-local minutes since midnight (0..1439). */
export function nowMinutes(): number {
  const value = new Date().toLocaleTimeString('en-GB', {
    timeZone: TZ,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
}

export function addDays(dateStr: string, n: number): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dayOfWeek(dateStr: string): number {
  // 0 = Sunday ... 6 = Saturday
  const d = new Date(dateStr + 'T00:00:00Z');
  return d.getUTCDay();
}

export function isFriday(dateStr: string): boolean {
  return dayOfWeek(dateStr) === 5;
}

/** True only for a real calendar date in YYYY-MM-DD form. */
export function isValidDateStr(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** True only for a 24-hour HH:MM time (00:00..23:59). */
export function isValidTimeStr(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}
