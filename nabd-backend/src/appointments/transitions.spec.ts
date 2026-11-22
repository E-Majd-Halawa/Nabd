import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UserRole } from '../entities/core.entities';
import { ALLOWED, APPT_STATUSES, ApptStatus, canTransition, isKnownTransition } from './transitions';

type Matrix = Record<ApptStatus, ApptStatus[]>;

const EXPECTED: Record<UserRole, Matrix> = {
  [UserRole.ADMIN]: {
    محجوز: ['تم الحضور', 'ملغي', 'لم يحضر'],
    'تم الحضور': ['ملغي'],
    ملغي: [],
    'لم يحضر': ['محجوز'],
  },
  [UserRole.RECEPTION]: {
    محجوز: ['تم الحضور', 'ملغي', 'لم يحضر'],
    'تم الحضور': ['ملغي'],
    ملغي: [],
    'لم يحضر': ['محجوز'],
  },
  [UserRole.DOCTOR]: {
    محجوز: ['تم الحضور'],
    'تم الحضور': [],
    ملغي: [],
    'لم يحضر': [],
  },
  [UserRole.PHARMACIST]: { محجوز: [], 'تم الحضور': [], ملغي: [], 'لم يحضر': [] },
  [UserRole.LAB]: { محجوز: [], 'تم الحضور': [], ملغي: [], 'لم يحضر': [] },
  [UserRole.PURCHASING]: { محجوز: [], 'تم الحضور': [], ملغي: [], 'لم يحضر': [] },
};

void test('transitions: every role x from x to combination', () => {
  for (const role of Object.values(UserRole)) {
    for (const from of APPT_STATUSES) {
      for (const to of APPT_STATUSES) {
        const expected = EXPECTED[role][from].includes(to);
        assert.equal(canTransition(role, from, to), expected, `${role}: ${from} -> ${to}`);
      }
    }
  }
});

void test('transitions: table matches the explicit matrix', () => {
  for (const role of Object.values(UserRole)) {
    for (const from of APPT_STATUSES) {
      assert.deepEqual(ALLOWED[role][from].slice().sort(), EXPECTED[role][from].slice().sort(), `${role}/${from}`);
    }
  }
});

void test('transitions: known pairs are exactly the union of all role rows', () => {
  for (const from of APPT_STATUSES) {
    for (const to of APPT_STATUSES) {
      const expected = Object.values(EXPECTED).some((row) => row[from].includes(to));
      assert.equal(isKnownTransition(from, to), expected, `${from} -> ${to}`);
    }
  }
});

void test('transitions: unknown status and null from are rejected', () => {
  assert.equal(canTransition(UserRole.ADMIN, null, 'foo'), false);
  assert.equal(canTransition(UserRole.ADMIN, 'foo', 'محجوز'), false);
  assert.equal(isKnownTransition('foo', 'ملغي'), false);
  assert.equal(canTransition(UserRole.ADMIN, null, 'ملغي'), true);
});

void test('transitions: doctor can only mark arrival', () => {
  assert.equal(canTransition(UserRole.DOCTOR, 'محجوز', 'تم الحضور'), true);
  for (const from of APPT_STATUSES) {
    for (const to of APPT_STATUSES) {
      if (from === 'محجوز' && to === 'تم الحضور') continue;
      assert.equal(canTransition(UserRole.DOCTOR, from, to), false, `${from} -> ${to}`);
    }
  }
});
