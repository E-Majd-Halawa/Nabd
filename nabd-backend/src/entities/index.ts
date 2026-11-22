import { User, Session } from './core.entities';
import { Doctor, Patient, Appointment, Visit, Invoice } from './clinical.entities';
import { Clinic, Specialty, Nationality, Service } from './catalog.entities';
import { BrandSetting, WaitlistEntry, Notification } from './ops.entities';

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
  BrandSetting,
  WaitlistEntry,
  Notification,
];
export * from './core.entities';
export * from './clinical.entities';
export * from './catalog.entities';
export * from './ops.entities';
