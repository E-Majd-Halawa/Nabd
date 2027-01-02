import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole } from '../entities/core.entities';
import { can, filterFields, PERMS } from './permissions';

const ALL_ROLES = Object.values(UserRole);

const PATIENT = {
  id: 1,
  name: 'مريض تجريبي',
  phone: '0501112222',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
  passwordHash: 'secret-hash',
  nationalId: '123456789',
  notes: 'private note',
};

const VISIT = {
  id: 1,
  apptId: 2,
  patientId: 3,
  doctorId: 4,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
  diagnosis: 'private diagnosis',
  notes: 'private note',
  passwordHash: 'secret-hash',
};

const PATIENT_ALLOWED: Record<UserRole, string[]> = {
  [UserRole.ADMIN]: ['*'],
  [UserRole.RECEPTION]: ['id', 'name', 'phone', 'createdAt', 'updatedAt'],
  [UserRole.DOCTOR]: ['id', 'name', 'phone', 'createdAt', 'updatedAt'],
  [UserRole.PHARMACIST]: ['id', 'name'],
  [UserRole.LAB]: ['id', 'name'],
  [UserRole.PURCHASING]: [],
};

const VISIT_ALLOWED: Record<UserRole, string[]> = {
  [UserRole.ADMIN]: ['*'],
  [UserRole.RECEPTION]: ['id', 'apptId', 'patientId', 'doctorId', 'createdAt', 'updatedAt'],
  [UserRole.DOCTOR]: ['id', 'apptId', 'patientId', 'doctorId', 'createdAt', 'updatedAt', 'diagnosis'],
  [UserRole.PHARMACIST]: ['id', 'patientId', 'doctorId', 'diagnosis'],
  [UserRole.LAB]: ['id', 'patientId', 'doctorId'],
  [UserRole.PURCHASING]: [],
};

void test('can: admin has every permission', () => {
  for (const perm of Object.values(PERMS)) {
    assert.equal(can(UserRole.ADMIN, perm), true, perm);
  }
  assert.equal(can(UserRole.ADMIN, 'unknown.permission'), true);
});

void test('can: role matrix', () => {
  assert.equal(can(UserRole.RECEPTION, PERMS.PATIENT_EDIT), true);
  assert.equal(can(UserRole.RECEPTION, PERMS.BILLING_PAY), true);
  assert.equal(can(UserRole.RECEPTION, PERMS.VISIT_EDIT), false);
  assert.equal(can(UserRole.RECEPTION, PERMS.MANAGE), false);

  assert.equal(can(UserRole.DOCTOR, PERMS.VISIT_EDIT), true);
  assert.equal(can(UserRole.DOCTOR, PERMS.APPOINTMENT_EDIT), true);
  assert.equal(can(UserRole.DOCTOR, PERMS.BILLING_PAY), false);
  assert.equal(can(UserRole.DOCTOR, PERMS.PATIENT_EDIT), false);

  for (const role of [UserRole.PHARMACIST, UserRole.LAB]) {
    assert.equal(can(role, PERMS.PATIENT_VIEW), true);
    assert.equal(can(role, PERMS.VISIT_VIEW), true);
    assert.equal(can(role, PERMS.VISIT_EDIT), false);
    assert.equal(can(role, PERMS.BILLING_PAY), false);
  }

  // Purchasing: supplies + read-only catalog/brand/notifications for the
  // panel shell; no patient, visit, billing or clinical access.
  const purchasingAllowed = new Set<string>([
    PERMS.SUPPLIES,
    PERMS.SUPPLIES_WRITE,
    PERMS.NOTIFICATIONS,
    PERMS.CATALOG_VIEW,
    PERMS.BRAND_VIEW,
  ]);
  for (const perm of Object.values(PERMS)) {
    assert.equal(can(UserRole.PURCHASING, perm), purchasingAllowed.has(perm), perm);
  }
  // Doctor reads medicines/lab catalogs to prescribe/order, never billing.
  assert.equal(can(UserRole.DOCTOR, PERMS.MEDICINES), true);
  assert.equal(can(UserRole.DOCTOR, PERMS.LABTESTS), true);
  assert.equal(can(UserRole.DOCTOR, PERMS.BILLING_VIEW), false);
});

void test('filterFields: every role x patient/visit', () => {
  const cases = [
    { entity: 'patient', obj: PATIENT, allowed: PATIENT_ALLOWED },
    { entity: 'visit', obj: VISIT, allowed: VISIT_ALLOWED },
  ] as const;

  for (const role of ALL_ROLES) {
    for (const { entity, obj, allowed } of cases) {
      const out = filterFields(entity, role, obj);
      const expected = allowed[role].includes('*')
        ? Object.keys(obj)
        : allowed[role].filter((k) => Object.prototype.hasOwnProperty.call(obj, k));

      assert.deepEqual(Object.keys(out).sort(), expected.sort(), `${entity}/${role}`);
      assert.notEqual(out, obj, 'filterFields must return a copy');
      if (role !== UserRole.ADMIN) {
        assert.equal('passwordHash' in out, false, `${entity}/${role} must hide passwordHash`);
      }
    }
  }
});

void test('filterFields: forbidden fields are removed', () => {
  const receptionPatient = filterFields('patient', UserRole.RECEPTION, PATIENT);
  assert.equal('nationalId' in receptionPatient, false);
  assert.equal('notes' in receptionPatient, false);
  assert.equal('passwordHash' in receptionPatient, false);

  const labVisit = filterFields('visit', UserRole.LAB, VISIT);
  assert.equal('diagnosis' in labVisit, false);
  assert.equal('notes' in labVisit, false);
  assert.equal('passwordHash' in labVisit, false);
});

void test('filterFields: admin gets a copy with all fields', () => {
  const out = filterFields('patient', UserRole.ADMIN, PATIENT);
  assert.deepEqual(out, PATIENT);
  assert.notEqual(out, PATIENT);
});

void test('filterFields: unknown entity / null / primitive', () => {
  assert.deepEqual(filterFields('unknown', UserRole.ADMIN, PATIENT), {});
  assert.equal(filterFields('patient', UserRole.ADMIN, null), null);
  assert.equal(filterFields('patient', UserRole.ADMIN, 'text'), 'text');
});

void test('filterFields: does not mutate the input', () => {
  const snapshot = { ...PATIENT };
  filterFields('patient', UserRole.RECEPTION, PATIENT);
  assert.deepEqual(PATIENT, snapshot);
});
