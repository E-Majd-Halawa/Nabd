import { User, Session } from './core.entities';
import { Doctor, Patient, Appointment, Visit, Invoice, InvoiceLine, LabRequest } from './clinical.entities';
import { Clinic, Specialty, Nationality, Service } from './catalog.entities';
import { AppSetting, BrandSetting, WaitlistEntry, Notification, Medicine, MedBatch, StockMovement, IdempotencyKey } from './ops.entities';
import { Prescription } from '../pharmacy/rx/prescription.entity';
import { DrugInteraction } from '../pharmacy/interactions/interaction.entity';
import { LabTest } from '../lab/catalog/labtest.entity';
import { IntegrityReport } from './integrity.entity';

export const ALL_ENTITIES = [
  User,
  Session,
  Doctor,
  Patient,
  Appointment,
  Visit,
  Invoice,
  InvoiceLine,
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
];
export * from './core.entities';
export * from './clinical.entities';
export * from './catalog.entities';
export * from './ops.entities';
export { Prescription } from '../pharmacy/rx/prescription.entity';
export { DrugInteraction } from '../pharmacy/interactions/interaction.entity';
export { LabTest } from '../lab/catalog/labtest.entity';
export { IntegrityReport } from './integrity.entity';
