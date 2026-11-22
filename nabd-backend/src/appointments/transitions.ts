import { UserRole } from '../entities/core.entities';

export const APPT_STATUSES = ['محجوز', 'تم الحضور', 'ملغي', 'لم يحضر'] as const;
export type ApptStatus = (typeof APPT_STATUSES)[number];

type TransitionRow = Record<ApptStatus, ApptStatus[]>;

// Staff (admin/reception) transitions as implemented before Step 16.
const STAFF: TransitionRow = {
  محجوز: ['تم الحضور', 'ملغي', 'لم يحضر'],
  'تم الحضور': ['ملغي'],
  ملغي: [],
  'لم يحضر': ['محجوز'],
};

const NONE: TransitionRow = {
  محجوز: [],
  'تم الحضور': [],
  ملغي: [],
  'لم يحضر': [],
};

// Doctor evidence: public/ClinicWeb/js/myday.js:startVisit sets the appointment
// to 'تم الحضور' when the doctor starts the visit; dashboard.js:184 explicitly
// keeps status actions out of the doctor dashboard ("الطبيب يبدأ كشفه من قائمة اليوم").
// Keep the narrower existing rule; never widen beyond this evidence.
export const ALLOWED: Record<UserRole, TransitionRow> = {
  [UserRole.ADMIN]: STAFF,
  [UserRole.RECEPTION]: STAFF,
  [UserRole.DOCTOR]: { ...NONE, محجوز: ['تم الحضور'] },
  [UserRole.PHARMACIST]: NONE,
  [UserRole.LAB]: NONE,
  [UserRole.PURCHASING]: NONE,
};

export function canTransition(role: UserRole, from: string | null, to: string): boolean {
  const fromStatus = (from || 'محجوز') as ApptStatus;
  if (!APPT_STATUSES.includes(fromStatus) || !APPT_STATUSES.includes(to as ApptStatus)) return false;
  return ALLOWED[role]?.[fromStatus]?.includes(to as ApptStatus) ?? false;
}

// True when at least one role may perform the pair (used to distinguish
// bad_transition from forbidden_transition).
export function isKnownTransition(from: string | null, to: string): boolean {
  const fromStatus = (from || 'محجوز') as ApptStatus;
  if (!APPT_STATUSES.includes(fromStatus) || !APPT_STATUSES.includes(to as ApptStatus)) return false;
  return Object.values(ALLOWED).some((row) => row[fromStatus].includes(to as ApptStatus));
}
