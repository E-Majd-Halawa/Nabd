export type NotificationType =
  | 'patient_arrived'
  | 'booking_new'
  | 'waitlist_match'
  | 'rx_new'
  | 'rx_dispensed'
  | 'lab_new'
  | 'lab_done'
  | 'lab_amended'
  | 'low_stock'
  | 'expiry_warning'
  | 'visit_done'
  | 'integrity_alert'
  | 'panel';

export const NOTIFICATION_TYPES: NotificationType[] = [
  'patient_arrived',
  'booking_new',
  'waitlist_match',
  'rx_new',
  'rx_dispensed',
  'lab_new',
  'lab_done',
  'lab_amended',
  'low_stock',
  'expiry_warning',
  'visit_done',
  'integrity_alert',
  'panel',
];

export interface NotificationPayload {
  [key: string]: unknown;
}

export const ALLOWED_PAYLOAD_KEYS: Record<NotificationType, string[]> = {
  patient_arrived: ['patientId', 'visitId'],
  booking_new: ['appointmentId', 'patientId'],
  waitlist_match: ['entryId', 'slot'],
  rx_new: ['rxId', 'visitId', 'patientId'],
  rx_dispensed: ['rxId', 'visitId'],
  lab_new: ['requestId', 'visitId', 'patientId', 'tests', 'priority'],
  lab_done: ['requestId', 'visitId', 'patientId'],
  lab_amended: ['requestId', 'visitId', 'reason'],
  low_stock: ['medicineId', 'supplyId', 'stock', 'minStock'],
  expiry_warning: ['batchId', 'medicineId', 'expiry'],
  visit_done: ['visitId', 'patientId'],
  integrity_alert: ['reportId', 'findings'],
  panel: ['text', 'link', 'panelType'],
};

export function isValidType(type: string): type is NotificationType {
  return NOTIFICATION_TYPES.includes(type as NotificationType);
}

export function stripPayload(type: NotificationType, payload: Record<string, unknown>): Record<string, unknown> {
  const allowed = ALLOWED_PAYLOAD_KEYS[type] || [];
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(payload, key)) {
      out[key] = payload[key];
    }
  }
  return out;
}
