import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Repository } from 'typeorm';
import { Appointment } from '../entities/clinical.entities';
import { SlotsService } from './slots.service';
import { SettingsService } from '../settings/settings.service';
import { today, isFriday } from '../common/dates';

type Row = { time: string; [key: string]: unknown };

function makeService(rows: Row[] = []) {
  const repo = {
    find: () => Promise.resolve(rows),
  } as unknown as Repository<Appointment>;
  return new SlotsService(repo);
}

const MONDAY = '2030-01-07';
const FRIDAY = '2030-01-04';
const PAST_MONDAY = '2000-01-03';

void test('free: Friday is closed', async () => {
  const svc = makeService();
  assert.deepEqual(await svc.free(1, FRIDAY), []);
});

void test('free: past dates are empty', async () => {
  const svc = makeService();
  assert.deepEqual(await svc.free(1, PAST_MONDAY), []);
});

void test('free: default hours produce 08:00-16:30 half-hour grid', async () => {
  const svc = makeService();
  const slots = await svc.free(1, MONDAY);
  assert.equal(slots.length, 18);
  assert.equal(slots[0], '08:00');
  assert.equal(slots[1], '08:30');
  assert.equal(slots[slots.length - 1], '16:30');
});

void test('free: booked slots are excluded', async () => {
  const svc = makeService([{ time: '09:00' }, { time: '16:30' }]);
  const slots = await svc.free(1, MONDAY);
  assert.equal(slots.length, 16);
  assert.equal(slots.includes('09:00'), false);
  assert.equal(slots.includes('16:30'), false);
  assert.equal(slots.includes('09:30'), true);
});

void test('free: custom hours from settings (via workHours override)', async () => {
  class CustomHoursSlots extends SlotsService {
    workHours() {
      return Promise.resolve({ open: 10, close: 12 });
    }
  }
  const repo = { find: () => Promise.resolve([]) } as unknown as Repository<Appointment>;
  const svc = new CustomHoursSlots(repo);
  assert.deepEqual(await svc.free(1, MONDAY), ['10:00', '10:30', '11:00', '11:30']);
});

void test('free: workHours come from unified SettingsService (ClinicSetting source)', async () => {
  const repo = { find: () => Promise.resolve([]) } as unknown as Repository<Appointment>;
  const settings = {
    getWorkHours: () => Promise.resolve({ open: 10, close: 12 }),
  } as unknown as SettingsService;
  const svc = new SlotsService(repo, settings);
  assert.deepEqual(await svc.free(1, MONDAY), ['10:00', '10:30', '11:00', '11:30']);
});

void test('free: today is bookable unless it is Friday', async () => {
  const svc = makeService();
  const slots = await svc.free(1, today());
  if (isFriday(today())) {
    assert.deepEqual(slots, []);
  } else {
    assert.equal(slots.length, 18);
  }
});

void test('grid: returns date, doctorId, free and booked rows', async () => {
  const booked = [{ id: 7, time: '08:00' }];
  const svc = makeService(booked);
  const grid = await svc.grid(3, MONDAY);
  assert.equal(grid.date, MONDAY);
  assert.equal(grid.doctorId, 3);
  assert.equal(grid.booked, booked);
  assert.equal(grid.free.length, 17);
  assert.equal(grid.free.includes('08:00'), false);
});
