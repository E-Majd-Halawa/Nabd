import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dayOfWeek, isFriday, isValidDateStr, isValidTimeStr, nowMinutes, today } from './dates';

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

void test('nowMinutes returns a clinic-local minute of day', () => {
  const value = nowMinutes();
  assert.ok(Number.isInteger(value));
  assert.ok(value >= 0 && value < 24 * 60);
});

void test('isValidDateStr rejects impossible calendar dates and non-strings', () => {
  assert.equal(isValidDateStr('2026-12-03'), true);
  assert.equal(isValidDateStr('2024-02-29'), true);
  assert.equal(isValidDateStr('2025-02-29'), false);
  assert.equal(isValidDateStr('2026-13-01'), false);
  assert.equal(isValidDateStr('2026-00-10'), false);
  assert.equal(isValidDateStr('2026-04-31'), false);
  assert.equal(isValidDateStr('2026-4-3'), false);
  assert.equal(isValidDateStr('not-a-date'), false);
  assert.equal(isValidDateStr(20261203), false);
  assert.equal(isValidDateStr(null), false);
});

void test('isValidTimeStr only accepts 24-hour HH:MM', () => {
  assert.equal(isValidTimeStr('00:00'), true);
  assert.equal(isValidTimeStr('09:30'), true);
  assert.equal(isValidTimeStr('23:59'), true);
  assert.equal(isValidTimeStr('24:00'), false);
  assert.equal(isValidTimeStr('99:99'), false);
  assert.equal(isValidTimeStr('9:30'), false);
  assert.equal(isValidTimeStr('09:60'), false);
  assert.equal(isValidTimeStr('09:30:00'), false);
  assert.equal(isValidTimeStr(930), false);
  assert.equal(isValidTimeStr(undefined), false);
});
