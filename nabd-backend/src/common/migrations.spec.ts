import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PENDING_MIGRATIONS_MESSAGE, shouldEnforceMigrations } from './migrations';

void test('migrations gate: enforced for a normal server start', () => {
  assert.equal(shouldEnforceMigrations({ NODE_ENV: 'production' }), true);
  assert.equal(shouldEnforceMigrations({}), true);
});

void test('migrations gate: skipped for the integration test runner', () => {
  assert.equal(shouldEnforceMigrations({ NODE_ENV: 'test' }), false);
});

void test('migrations gate: explicit opt-out and synchronize mode are skipped', () => {
  assert.equal(shouldEnforceMigrations({ MIGRATIONS_STRICT: 'false' }), false);
  assert.equal(shouldEnforceMigrations({ DB_SYNC: 'true' }), false);
});

void test('migrations gate: pending message names the fix command', () => {
  assert.match(PENDING_MIGRATIONS_MESSAGE, /npm run migration:run/);
});
