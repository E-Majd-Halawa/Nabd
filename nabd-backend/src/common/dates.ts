// Clinic timezone date helpers. "Today" must come from here, never new Date() directly.
export const CLINIC_TZ = process.env.CLINIC_TZ || 'Asia/Baghdad';
const TZ = CLINIC_TZ;

export function today(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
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
