// Arabic text normalization used for duplicate-patient matching and medicine identity.
// Ported from the frontend reference (frontend/public/ClinicWeb/js/core/{helpers}.js).

/** Safe string coercion for untrusted JSON values (objects become ''). */
export function textOf(s: unknown): string {
  return toText(s);
}

function toText(s: unknown): string {
  if (typeof s === 'string') return s;
  if (typeof s === 'number' || typeof s === 'boolean' || typeof s === 'bigint') return String(s);
  return '';
}

export function norm(s: unknown): string {
  return toText(s)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

export function normPhone(s: unknown): string {
  const digits = toText(s)
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/\D/g, '');
  return digits.length >= 7 ? digits.slice(-9) : '';
}
