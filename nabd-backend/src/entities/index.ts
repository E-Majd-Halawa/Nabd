import { User, Session } from './core.entities';
import { Doctor, Patient, Appointment, Visit, Invoice, InvoiceLine, Payment, LabRequest } from './clinical.entities';
import { Clinic, Specialty, Nationality, Service } from './catalog.entities';
import {
  AppSetting,
  BrandSetting,
  WaitlistEntry,
  Notification,
  Medicine,
  MedBatch,
  StockMovement,
  IdempotencyKey,
  Review,
  ClinicSetting,
  Certificate,
  SettingsAuditLog,
} from './ops.entities';
import { Prescription } from '../pharmacy/rx/prescription.entity';
import { DrugInteraction } from '../pharmacy/interactions/interaction.entity';
import { LabTest } from '../lab/catalog/labtest.entity';
import { IntegrityReport } from './integrity.entity';
import { Template } from '../templates/template.entity';
import { DoctorNote, DoctorTask } from '../doctor-workspace/doctor-note.entity';
import { MedicalDocument } from '../documents/medical-document.entity';
import { Supplier } from '../purchasing/supplier.entity';
import { Supply } from '../purchasing/supply.entity';
import { SupplyMovement } from '../purchasing/supply-movement.entity';
import { Purchase } from '../purchasing/purchase.entity';
import { PurchasePayment } from '../purchasing/purchase-payment.entity';
import { Refund, Expense, CashClose } from '../billing/finance.entities';

export const ALL_ENTITIES = [
  User,
  Session,
  Doctor,
  Patient,
  Appointment,
  Visit,
  Invoice,
  InvoiceLine,
  Payment,
  LabRequest,
  Clinic,
  Specialty,
  Nationality,
  Service,
  AppSetting,
  BrandSetting,
  WaitlistEntry,
  Notification,
  Medicine,
  MedBatch,
  StockMovement,
  IdempotencyKey,
  Prescription,
  DrugInteraction,
  LabTest,
  IntegrityReport,
  Template,
  DoctorNote,
  DoctorTask,
  MedicalDocument,
  Supplier,
  Supply,
  SupplyMovement,
  Purchase,
  PurchasePayment,
  Review,
  ClinicSetting,
  Certificate,
  SettingsAuditLog,
  Refund,
  Expense,
  CashClose,
];
export * from './core.entities';
export * from './clinical.entities';
export * from './catalog.entities';
export * from './ops.entities';
export { Prescription } from '../pharmacy/rx/prescription.entity';
export { DrugInteraction } from '../pharmacy/interactions/interaction.entity';
export { LabTest } from '../lab/catalog/labtest.entity';
export { IntegrityReport } from './integrity.entity';
export { Template } from '../templates/template.entity';
export { DoctorNote, DoctorTask } from '../doctor-workspace/doctor-note.entity';
export { MedicalDocument } from '../documents/medical-document.entity';
