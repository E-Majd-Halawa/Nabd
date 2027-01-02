import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('doctors')
export class Doctor {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ name: 'clinic_id', type: 'int', nullable: true })
  clinicId: number | null;

  @Column({ name: 'specialty_id', type: 'int', nullable: true })
  specialtyId: number | null;

  @Column({ default: true })
  active: boolean;

  /** Per-doctor weekly schedule: {days:[0..6], open, close, slotMinutes} or null = clinic hours. */
  @Column({ type: 'jsonb', nullable: true })
  schedule: { days?: number[]; open?: number; close?: number; slotMinutes?: number } | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('patients')
@Index('idx_patients_mobile_norm', ['mobileNorm'])
@Index('idx_patients_name_norm_birth', ['nameNorm', 'birth'])
export class Patient {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', nullable: true })
  mobile: string | null;

  @Column({ type: 'varchar', nullable: true })
  address: string | null;

  @Column({ type: 'varchar', nullable: true })
  gender: string | null;

  @Column({ type: 'date', nullable: true })
  birth: string | null;

  @Column({ name: 'reg_status', type: 'varchar', default: 'incomplete' })
  regStatus: string;

  @Column({ name: 'mobile_norm', type: 'varchar', length: 9, nullable: true })
  mobileNorm: string | null;

  @Column({ name: 'name_norm', type: 'text', default: '' })
  nameNorm: string;

  /** Free-text allergy list (frontend: patients.js `pAllergies`; flow.js `allergyHits`). */
  @Column({ type: 'text', default: '' })
  allergies: string;

  @Column({ name: 'national_id', type: 'varchar', length: 20, nullable: true })
  nationalId: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('appointments')
@Index('uq_slot', ['doctorId', 'date', 'time'], {
  unique: true,
  where: 'active = true',
})
@Index('idx_appt_date_time_id', ['date', 'time', 'id'])
@Index('idx_appt_patient_id', ['patientId'])
@Index('idx_appt_doctor_date', ['doctorId', 'date'])
@Index('uq_ticket_date', ['date', 'ticketNo'], { unique: true, where: 'ticket_no IS NOT NULL' })
export class Appointment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'doctor_id', type: 'int' })
  doctorId: number;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar' })
  time: string;

  @Column({ default: true })
  active: boolean;

  @Column({ type: 'varchar', nullable: true })
  status: string | null;

  @Column({ type: 'varchar', default: 'staff' })
  source: string;

  @Column({ name: 'booking_ref', type: 'varchar', nullable: true })
  bookingRef: string | null;

  @Column({ name: 'arrived_at', type: 'timestamptz', nullable: true })
  arrivedAt: Date | null;

  @Column({ name: 'ticket_no', type: 'int', nullable: true })
  ticketNo: number | null;

  @Column({ name: 'booking_note', type: 'varchar', nullable: true })
  bookingNote: string | null;

  @Column({ name: 'version', type: 'int', default: 1 })
  version: number;

  /** Panel metadata: noShowAt/autoNoShow/call log/rebooked/fromWait. */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  meta: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

/**
 * Doctor public-facing fields (intentionally empty – no DB columns added).
 * These are omitted from the public API on purpose; the frontend must hide
 * photo/bio/description when they are empty rather than showing placeholder
 * or broken content. A future decision (قرار مجد) may add columns and panel
 * inputs to fill them from admin settings.
 */
export const DOCTOR_PUBLIC_FIELDS_ABSENT = true;

// Canonical visit status strings (frontend: VISIT_ST in public/ClinicWeb/js/flow.js).
export const VISIT_STATUS = { RUNNING: 'جارٍ', DONE: 'مكتمل' } as const;

@Entity('visits')
@Index('uq_visit_appt', ['apptId'], {
  unique: true,
  where: 'appt_id IS NOT NULL',
})
export class Visit {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'appt_id', type: 'int', nullable: true })
  apptId: number | null;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ name: 'doctor_id', type: 'int', nullable: true })
  doctorId: number | null;

  /** Clinical diagnosis (frontend: visit.js `ex_diagnosis`). */
  @Column({ type: 'text', nullable: true })
  diagnosis: string | null;

  /** Chief complaint (frontend: visit.js `ex_complaint`). */
  @Column({ type: 'text', nullable: true })
  complaint: string | null;

  /** Medical history / exam notes (frontend: visit.js `ex_history`). */
  @Column({ type: 'text', nullable: true })
  history: string | null;

  /**
   * Vitals snapshot (frontend: visit.js `vt_*` inputs). Stored as a flat JSON object
   * with string values (e.g. { bp, pulse, temp, weight, spo2, height }).
   */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  vitals: Record<string, string>;

  /**
   * Doctor notes (frontend: visit.js `ex_notes`). The API name is `clinicalNotes`
   * (DB column stays `notes`) so the legacy private `notes` key stays hidden by
   * FIELD_ACCESS and the existing permission unit tests remain valid.
   */
  @Column({ name: 'notes', type: 'text', nullable: true })
  clinicalNotes: string | null;

  /** Follow-up date (frontend: visit.js `ex_followUp`, yyyy-mm-dd). */
  @Column({ name: 'follow_up', type: 'date', nullable: true })
  followUp: string | null;

  @Column({ name: 'version', type: 'int', default: 1 })
  version: number;

  /** Panel metadata: followNotified/followSkip/followBooked. */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  meta: Record<string, unknown>;

  @Column({ type: 'varchar', nullable: true })
  status: string | null;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ name: 'finished_at', type: 'timestamptz', nullable: true })
  finishedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

@Entity('invoices')
@Index('uq_invoice_visit', ['visitId'], {
  unique: true,
  where: 'visit_id IS NOT NULL',
})
@Index('idx_invoices_patient_id', ['patientId'])
export class Invoice {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'visit_id', type: 'int', nullable: true })
  visitId: number | null;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  total: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  discount: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  refunded: string;

  @Column({ name: 'closed_at', type: 'timestamp', nullable: true })
  closedAt: Date | null;

  @Column({ name: 'closed_by', type: 'int', nullable: true })
  closedBy: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  sum: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  net: string;

  @Column({ type: 'varchar', default: 'مفتوحة' })
  situation: string;

  @Column({ name: 'doctor_id', type: 'int', nullable: true })
  doctorId: number | null;

  @Column({ name: 'clinic_id', type: 'int', nullable: true })
  clinicId: number | null;

  @Column({ name: 'appt_id', type: 'int', nullable: true })
  apptId: number | null;

  @Column({ name: 'is_pre', type: 'boolean', default: false })
  isPre: boolean;

  @Column({ name: 'is_auto', type: 'boolean', default: false })
  isAuto: boolean;

  @Column({ type: 'varchar', length: 32, default: 'نقد' })
  type: string;

  @Column({ name: 'pay_ask', type: 'jsonb', nullable: true })
  payAsk: Record<string, unknown> | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  returns: Array<Record<string, unknown>>;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Column({ name: 'version', type: 'int', default: 1 })
  version: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}

/** Cash payment against an invoice (one row per accepted payment attempt). */
@Entity('payments')
@Index('idx_payments_invoice_id', ['invoiceId'])
@Index('idx_payments_created_at', ['createdAt'])
export class Payment {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'invoice_id', type: 'int', nullable: true })
  invoiceId: number | null;

  @Column({ name: 'patient_id', type: 'int', nullable: true })
  patientId: number | null;

  @Column({ name: 'user_id', type: 'int', nullable: true })
  userId: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  amount: string;

  @Column({ type: 'varchar', length: 64, default: '' })
  method: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  note: string | null;

  @Column({ name: 'is_void', type: 'boolean', default: false })
  isVoid: boolean;

  @Column({ name: 'void_reason', type: 'varchar', length: 255, nullable: true })
  voidReason: string | null;

  @Column({ name: 'void_by', type: 'int', nullable: true })
  voidBy: number | null;

  @Column({ name: 'void_at', type: 'timestamptz', nullable: true })
  voidAt: Date | null;

  @Column({ name: 'close_id', type: 'int', nullable: true })
  closeId: number | null;

  @Column({ name: 'is_auto', type: 'boolean', default: false })
  isAuto: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}

@Entity('invoice_lines')
@Index('idx_invoice_lines_invoice', ['invoiceId'])
@Index('idx_invoice_lines_invoice_src', ['invoiceId', 'src'])
export class InvoiceLine {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'invoice_id', type: 'int' })
  invoiceId: number;

  @Column({ type: 'varchar' })
  src: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'medicine_id', type: 'int', nullable: true })
  medicineId: number | null;

  @Column({ type: 'int', nullable: true })
  qty: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  price: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, default: 0 })
  total: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

/**
 * One line of a prescription (step 21). The medicine fields are a SNAPSHOT taken when the
 * prescription is created (frontend: visit.js `formLine` -> items[]), so later catalog edits
 * never rewrite an issued prescription.
 */
export interface RxItem {
  medicineId: number;
  name: string;
  strength: string | null;
  form: string | null;
  /** Unit price snapshot, 2 decimals (numeric(12,2) semantics). */
  price: string;
  units: number;
  /** Times per day (frontend: flow.js FREQS -> 1..4). */
  freq: number;
  days: number;
  /** Server-side total: units * freq * days. */
  qty: number;
  note: string | null;
  /** How much of this line was actually dispensed (steps 23-25). */
  dispensed: number;
  /** Batches consumed for this line (step 23). */
  batches: Array<{ batchId: number; lot: string; qty: number }>;
}

/**
 * One line of a lab request (step 29). Snapshot of the test at order time.
 */
export interface LabRequestItem {
  testId: number;
  name: string;
  unit: string | null;
  low: string | null;
  high: string | null;
  kind: 'number' | 'text';
  price: string;
  result?: string;
  flag?: string;
}

@Entity('lab_requests')
@Index('idx_lab_requests_visit', ['visitId'])
export class LabRequest {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'visit_id', type: 'int' })
  visitId: number;

  @Column({ name: 'patient_id', type: 'int' })
  patientId: number;

  @Column({ name: 'doctor_id', type: 'int' })
  doctorId: number;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'varchar', default: 'عادي' })
  priority: string;

  @Column({ type: 'text', nullable: true })
  clinical: string | null;

  @Column({ type: 'varchar', default: 'جديد' })
  status: string;

  @Column({ type: 'jsonb', default: '[]' })
  items: LabRequestItem[];

  @Column({ type: 'int', default: 1 })
  version: number;

  @Column({ name: 'done_at', type: 'timestamp', nullable: true })
  doneAt: Date | null;

  @Column({ name: 'done_by', type: 'int', nullable: true })
  doneBy: number | null;

  @Column({ name: 'amended_at', type: 'timestamp', nullable: true })
  amendedAt: Date | null;

  @Column({ name: 'amended_by', type: 'int', nullable: true })
  amendedBy: number | null;

  @Column({ name: 'amend_count', type: 'int', default: 0 })
  amendCount: number;

  @Column({ type: 'boolean', default: false })
  seen: boolean;

  @Column({ name: 'received_at', type: 'timestamptz', nullable: true })
  receivedAt: Date | null;

  @Column({ name: 'pay_warn', type: 'varchar', length: 32, nullable: true })
  payWarn: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
