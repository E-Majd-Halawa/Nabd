import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayOfWeek, isFriday, today } from './dates';

void test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-01-01', -1), '2026-12-31');
  assert.equal(addDays('2026-11-20', 10), '2026-11-30');
  assert.equal(addDays('2026-11-20', 0), '2026-11-20');
});

void test('addDays handles leap years', () => {
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2024-02-28', 2), '2024-03-01');
  assert.equal(addDays('2025-02-28', 1), '2025-03-01');
});

void test('dayOfWeek: 0=Sunday ... 6=Saturday', () => {
  assert.equal(dayOfWeek('2026-11-20'), 5);
  assert.equal(dayOfWeek('2026-11-21'), 6);
  assert.equal(dayOfWeek('2026-11-22'), 0);
  assert.equal(dayOfWeek('2026-11-23'), 1);
});

void test('isFriday', () => {
  assert.equal(isFriday('2026-11-20'), true);
  assert.equal(isFriday('2026-11-19'), false);
  assert.equal(isFriday('2026-11-21'), false);
});

void test('today returns a clinic-local YYYY-MM-DD string', () => {
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});
