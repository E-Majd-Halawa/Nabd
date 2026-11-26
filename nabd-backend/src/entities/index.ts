import { User, Session } from './core.entities';
import { Doctor, Patient, Appointment, Visit, Invoice } from './clinical.entities';
import { Clinic, Specialty, Nationality, Service } from './catalog.entities';
import { AppSetting, BrandSetting, WaitlistEntry, Notification, Medicine, MedBatch, StockMovement, IdempotencyKey } from './ops.entities';

export const ALL_ENTITIES = [
  User,
  Session,
  Doctor,
  Patient,
  Appointment,
  Visit,
  Invoice,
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
];
export * from './core.entities';
export * from './clinical.entities';
export * from './catalog.entities';
export * from './ops.entities';
