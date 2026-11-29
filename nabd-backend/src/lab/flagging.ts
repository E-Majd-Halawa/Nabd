export type LabFlag = 'طبيعي' | 'مرتفع' | 'منخفض' | '';

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

function toAsciiDigits(s: string): string {
  let out = '';
  for (const ch of s) {
    const i = ARABIC_INDIC.indexOf(ch);
    if (i >= 0) {
      out += String(i);
      continue;
    }
    const j = PERSIAN.indexOf(ch);
    if (j >= 0) {
      out += String(j);
      continue;
    }
    out += ch;
  }
  return out;
}

export function normalizeNumberInput(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const s = toAsciiDigits(raw).trim().replace(/،/g, ',').replace(/\s+/g, '');
  const normalized = s.replace(',', '.');
  if (normalized === '' || normalized === '.' || normalized === '-' || normalized === '+') return null;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return n;
}

/**
 * Compute the flag for a lab result against the SNAPSHOT range.
 * - kind !== 'number' -> '' (no flag for text).
 * - empty/invalid result -> ''.
 * - missing bounds -> ''.
 * - inclusive bounds: value < low -> 'منخفض'; value > high -> 'مرتفع'; else 'طبيعي'.
 */
export function computeLabFlag(
  kind: string,
  result: string | null | undefined,
  low: string | null | undefined,
  high: string | null | undefined,
): LabFlag {
  if (kind !== 'number') return '';
  if (result === null || result === undefined) return '';
  const trimmed = String(result).trim();
  if (trimmed === '') return '';
  const n = normalizeNumberInput(trimmed);
  if (n === null) return '';
  const lo = low === null || low === undefined || String(low).trim() === '' ? null : normalizeNumberInput(String(low));
  const hi = high === null || high === undefined || String(high).trim() === '' ? null : normalizeNumberInput(String(high));
  if (lo === null || hi === null) return '';
  if (n < lo) return 'منخفض';
  if (n > hi) return 'مرتفع';
  return 'طبيعي';
}
