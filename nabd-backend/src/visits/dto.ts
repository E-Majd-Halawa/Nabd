import { BadRequestException } from '@nestjs/common';

/** Max lengths chosen to match UI textareas (generous, but bounded). */
const LIMITS = {
  diagnosis: 4000,
  complaint: 4000,
  history: 4000,
  notes: 4000,
} as const;

const VITAL_KEYS = new Set(['bp', 'pulse', 'temp', 'weight', 'spo2', 'height']);
const VITAL_MAX = 32;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function asTrimmedString(value: unknown, field: string, max: number): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new BadRequestException({ code: 'validation_failed', field, message: `${field} must be a string` });
  }
  const v = value.trim();
  if (v.length > max) {
    throw new BadRequestException({ code: 'validation_failed', field, message: `${field} too long` });
  }
  return v === '' ? null : v;
}

function asFollowUp(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new BadRequestException({ code: 'validation_failed', field: 'followUp', message: 'followUp must be a string' });
  }
  const v = value.trim();
  if (v === '') return null;
  if (!DATE_RE.test(v)) {
    throw new BadRequestException({ code: 'validation_failed', field: 'followUp', message: 'followUp must be YYYY-MM-DD' });
  }
  const [year, month, day] = v.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth) {
    throw new BadRequestException({ code: 'validation_failed', field: 'followUp', message: 'followUp is not a valid date' });
  }
  return v;
}

function asVitals(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException({ code: 'validation_failed', field: 'vitals', message: 'vitals must be an object' });
  }
  const src = value as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [k, raw] of Object.entries(src)) {
    if (!VITAL_KEYS.has(k)) {
      throw new BadRequestException({ code: 'validation_failed', field: 'vitals', message: `unknown vital: ${k}` });
    }
    if (typeof raw !== 'string' && typeof raw !== 'number') {
      throw new BadRequestException({ code: 'validation_failed', field: `vitals.${k}`, message: 'vital must be string/number' });
    }
    const v = String(raw).trim();
    if (v.length > VITAL_MAX) {
      throw new BadRequestException({ code: 'validation_failed', field: `vitals.${k}`, message: 'vital too long' });
    }
    if (v !== '') out[k] = v;
  }
  return out;
}

export interface VisitPatch {
  version?: number;
  diagnosis?: string | null;
  complaint?: string | null;
  history?: string | null;
  vitals?: Record<string, string>;
  /** API name for the DB `notes` column (kept distinct from the legacy hidden key). */
  clinicalNotes?: string | null;
  followUp?: string | null;
}

export function parseVisitPatch(dto: unknown): VisitPatch {
  if (dto === null || typeof dto !== 'object' || Array.isArray(dto)) {
    throw new BadRequestException({ code: 'validation_failed', message: 'body must be an object' });
  }
  const src = dto as Record<string, unknown>;
  const out: VisitPatch = {};

  if (Object.prototype.hasOwnProperty.call(src, 'version')) {
    const v = src.version;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
      throw new BadRequestException({ code: 'validation_failed', field: 'version', message: 'version must be a positive integer' });
    }
    out.version = v;
  }

  const stringFields = ['diagnosis', 'complaint', 'history'] as const;
  for (const f of stringFields) {
    if (Object.prototype.hasOwnProperty.call(src, f)) {
      (out as Record<string, unknown>)[f] = asTrimmedString(src[f], f, LIMITS[f]);
    }
  }
  // Accept the frontend key `notes` and the API-safe alias `clinicalNotes`.
  if (Object.prototype.hasOwnProperty.call(src, 'clinicalNotes')) {
    out.clinicalNotes = asTrimmedString(src.clinicalNotes, 'notes', LIMITS.notes);
  } else if (Object.prototype.hasOwnProperty.call(src, 'notes')) {
    out.clinicalNotes = asTrimmedString(src.notes, 'notes', LIMITS.notes);
  }
  if (Object.prototype.hasOwnProperty.call(src, 'followUp')) {
    out.followUp = asFollowUp(src.followUp);
  }
  if (Object.prototype.hasOwnProperty.call(src, 'vitals')) {
    out.vitals = asVitals(src.vitals);
  }

  return out;
}

export type VisitPatchSet = {
  diagnosis?: string | null;
  complaint?: string | null;
  history?: string | null;
  vitals?: Record<string, string>;
  clinicalNotes?: string | null;
  followUp?: string | null;
};

export function toVisitPatchSet(patch: VisitPatch): VisitPatchSet {
  const set: VisitPatchSet = {};
  if (patch.diagnosis !== undefined) set.diagnosis = patch.diagnosis;
  if (patch.complaint !== undefined) set.complaint = patch.complaint;
  if (patch.history !== undefined) set.history = patch.history;
  if (patch.vitals !== undefined) set.vitals = patch.vitals;
  if (patch.clinicalNotes !== undefined) set.clinicalNotes = patch.clinicalNotes;
  if (patch.followUp !== undefined) set.followUp = patch.followUp;
  return set;
}
