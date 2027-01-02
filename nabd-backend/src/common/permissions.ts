import { UserRole } from '../entities/core.entities';

// Permission strings used by @Perm(...) decorator.
export const PERMS = {
  MANAGE: 'manage',
  PATIENT_VIEW: 'patient.view',
  PATIENT_EDIT: 'patient.edit',
  APPOINTMENT_VIEW: 'appointment.view',
  APPOINTMENT_EDIT: 'appointment.edit',
  VISIT_VIEW: 'visit.view',
  VISIT_LIST: 'visit.list',
  VISIT_EDIT: 'visit.edit',
  BILLING_VIEW: 'billing.view',
  BILLING_PAY: 'billing.pay',
  INVOICES_WRITE: 'invoices.write',
  CATALOG_VIEW: 'catalog.view',
  BRAND_VIEW: 'brand.view',
  QUEUE: 'queue',
  MEDICINES: 'medicines',
  MEDICINES_WRITE: 'medicines.write',
  SUPPLIES: 'supplies',
  SUPPLIES_WRITE: 'supplies.write',
  LABTESTS: 'labtests',
  LABTESTS_WRITE: 'labtests.write',
  LAB: 'lab',
  LAB_RESULTS: 'lab.results',
  LAB_PRINT: 'lab.print',
  LAB_OVERRIDE: 'lab.override',
  USERS: 'users',
  VISIT_WRITE: 'visit.write',
  VISIT: 'visit',
  RX: 'rx',
  RX_DISPENSE: 'rx.dispense',
  RX_PRINT: 'rx.print',
  RX_CANCEL: 'rx.cancel',
  TEMPLATES: 'templates',
  TEMPLATES_WRITE: 'templates.write',
  TEMPLATES_SHARED: 'templates.shared',
  TASKS: 'tasks',
  DOC_PRINT: 'doc.print',
  TIMELINE: 'timeline',
  REPORTS: 'reports',
  AUDIT: 'audit',
  NOTIFICATIONS: 'notifications',
  PANEL_CLINICAL: 'panel.clinical.read',
  // home page admin / moderation / AI connection
  REVIEW_LIST: 'review.list',
  REVIEW_APPROVE: 'review.approve',
  REVIEW_HIDE: 'review.hide',
  REVIEW_DELETE: 'review.delete',
  SETTINGS_CONTACT: 'settings.contact',
  SETTINGS_ADDRESS: 'settings.address',
  SETTINGS_HOURS: 'settings.hours',
  SETTINGS_MAP: 'settings.map',
  SETTINGS_CERTIFICATES: 'settings.certificates',
  SETTINGS_LOGO: 'settings.logo',
  SETTINGS_AI: 'settings.ai',
  SETTINGS_SECTIONS: 'settings.sections',
} as const;

// Role -> allowed permissions. Admin has everything.
const ROLE_PERMS: Record<UserRole, string[]> = {
  [UserRole.ADMIN]: Object.values(PERMS),
  [UserRole.RECEPTION]: [
    PERMS.PATIENT_VIEW,
    PERMS.PATIENT_EDIT,
    PERMS.APPOINTMENT_VIEW,
    PERMS.APPOINTMENT_EDIT,
    PERMS.VISIT_LIST,
    PERMS.BILLING_VIEW,
    PERMS.BILLING_PAY,
    PERMS.INVOICES_WRITE,
    PERMS.CATALOG_VIEW,
    PERMS.BRAND_VIEW,
    PERMS.QUEUE,
    PERMS.SUPPLIES,
    PERMS.NOTIFICATIONS,
    PERMS.PANEL_CLINICAL,
  ],
  [UserRole.DOCTOR]: [
    PERMS.PATIENT_VIEW,
    PERMS.APPOINTMENT_VIEW,
    PERMS.APPOINTMENT_EDIT,
    PERMS.VISIT_VIEW,
    PERMS.VISIT_LIST,
    PERMS.VISIT_EDIT,
    PERMS.VISIT_WRITE,
    PERMS.VISIT,
    PERMS.RX_PRINT,
    PERMS.LAB_PRINT,
    PERMS.RX_CANCEL,
    PERMS.TEMPLATES,
    PERMS.TEMPLATES_WRITE,
    PERMS.MEDICINES,
    PERMS.LABTESTS,
    PERMS.TASKS,
    PERMS.DOC_PRINT,
    PERMS.TIMELINE,
    PERMS.CATALOG_VIEW,
    PERMS.BRAND_VIEW,
    PERMS.NOTIFICATIONS,
    PERMS.PANEL_CLINICAL,
  ],
  [UserRole.PHARMACIST]: [
    PERMS.PATIENT_VIEW,
    PERMS.VISIT_VIEW,
    PERMS.CATALOG_VIEW,
    PERMS.BRAND_VIEW,
    PERMS.MEDICINES,
    PERMS.MEDICINES_WRITE,
    PERMS.SUPPLIES,
    PERMS.SUPPLIES_WRITE,
    PERMS.RX,
    PERMS.RX_DISPENSE,
    PERMS.RX_PRINT,
    PERMS.RX_CANCEL,
    PERMS.NOTIFICATIONS,
    PERMS.PANEL_CLINICAL,
  ],
  [UserRole.LAB]: [
    PERMS.PATIENT_VIEW,
    PERMS.VISIT_VIEW,
    PERMS.CATALOG_VIEW,
    PERMS.BRAND_VIEW,
    PERMS.LABTESTS,
    PERMS.LABTESTS_WRITE,
    PERMS.LAB,
    PERMS.LAB_RESULTS,
    PERMS.LAB_PRINT,
    PERMS.NOTIFICATIONS,
    PERMS.PANEL_CLINICAL,
  ],
  [UserRole.PURCHASING]: [PERMS.SUPPLIES, PERMS.SUPPLIES_WRITE, PERMS.NOTIFICATIONS, PERMS.CATALOG_VIEW, PERMS.BRAND_VIEW],
};

export function can(role: UserRole, perm: string): boolean {
  if (role === UserRole.ADMIN) return true;
  return (ROLE_PERMS[role] || []).includes(perm);
}

// Field-level access: which fields of an entity a role may see.
// '*' means all fields.
const FIELD_ACCESS: Record<string, Record<UserRole, string[]>> = {
  patient: {
    [UserRole.ADMIN]: ['*'],
    [UserRole.RECEPTION]: ['id', 'name', 'phone', 'address', 'createdAt', 'updatedAt'],
    [UserRole.DOCTOR]: ['id', 'name', 'phone', 'createdAt', 'updatedAt'],
    [UserRole.PHARMACIST]: ['id', 'name'],
    [UserRole.LAB]: ['id', 'name', 'gender'],
    [UserRole.PURCHASING]: [],
  },
  visit: {
    [UserRole.ADMIN]: ['*'],
    [UserRole.RECEPTION]: [
      'id',
      'apptId',
      'patientId',
      'doctorId',
      'date',
      'status',
      'startedAt',
      'finishedAt',
      'followUp',
      'version',
      'createdAt',
      'updatedAt',
    ],
    [UserRole.DOCTOR]: [
      'id',
      'apptId',
      'patientId',
      'doctorId',
      'date',
      'createdAt',
      'updatedAt',
      'diagnosis',
      'complaint',
      'history',
      'vitals',
      'clinicalNotes',
      'followUp',
      'version',
      'status',
      'startedAt',
      'finishedAt',
    ],
    [UserRole.PHARMACIST]: ['id', 'patientId', 'doctorId', 'diagnosis'],
    [UserRole.LAB]: ['id', 'patientId', 'doctorId'],
    [UserRole.PURCHASING]: [],
  },
  // Prescriptions (step 21+). The pharmacist queue needs the full line list; the doctor
  // only sees the prescriptions of their own visits (doctor scoping is applied separately).
  prescription: {
    [UserRole.ADMIN]: ['*'],
    [UserRole.RECEPTION]: [],
    [UserRole.DOCTOR]: ['id', 'visitId', 'patientId', 'doctorId', 'status', 'date', 'items', 'version', 'createdAt'],
    [UserRole.PHARMACIST]: ['*'],
    [UserRole.LAB]: [],
    [UserRole.PURCHASING]: [],
  },
  lab_request: {
    [UserRole.ADMIN]: ['*'],
    [UserRole.RECEPTION]: [],
    [UserRole.DOCTOR]: ['*'],
    [UserRole.PHARMACIST]: [],
    [UserRole.LAB]: ['*'],
    [UserRole.PURCHASING]: [],
  },
};

export function filterFields<T extends object>(entity: string, role: UserRole, obj: T): Partial<T>;
export function filterFields(entity: string, role: UserRole, obj: unknown): unknown;
export function filterFields(entity: string, role: UserRole, obj: unknown): unknown {
  if (obj === null || typeof obj !== 'object') return obj;
  const allowed = FIELD_ACCESS[entity]?.[role];
  if (!allowed) return {};
  if (allowed.includes('*')) return { ...obj };
  const src = obj as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of allowed) {
    if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
  }
  return out;
}
