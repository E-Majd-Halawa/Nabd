import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeLabFlag, normalizeNumberInput } from './flagging';

void test('flagging: within range -> طبيعي', () => {
  assert.equal(computeLabFlag('number', '14', '12', '16'), 'طبيعي');
  assert.equal(computeLabFlag('number', '12', '12', '16'), 'طبيعي');
  assert.equal(computeLabFlag('number', '16', '12', '16'), 'طبيعي');
});

void test('flagging: below low -> منخفض', () => {
  assert.equal(computeLabFlag('number', '10', '12', '16'), 'منخفض');
});

void test('flagging: above high -> مرتفع', () => {
  assert.equal(computeLabFlag('number', '18', '12', '16'), 'مرتفع');
});

void test('flagging: text kind -> empty', () => {
  assert.equal(computeLabFlag('text', 'positive', '12', '16'), '');
});

void test('flagging: missing bounds -> empty', () => {
  assert.equal(computeLabFlag('number', '14', null, null), '');
  assert.equal(computeLabFlag('number', '14', '', ''), '');
});

void test('flagging: empty result -> empty', () => {
  assert.equal(computeLabFlag('number', '', '12', '16'), '');
  assert.equal(computeLabFlag('number', null, '12', '16'), '');
});

void test('flagging: invalid number -> empty', () => {
  assert.equal(computeLabFlag('number', 'abc', '12', '16'), '');
});

void test('flagging: Arabic-Indic digits and decimal comma', () => {
  assert.equal(normalizeNumberInput('١٤,٥'), 14.5);
  assert.equal(computeLabFlag('number', '١٤,٥', '12', '16'), 'طبيعي');
});

void test('flagging: boundaries inclusive', () => {
  assert.equal(computeLabFlag('number', '12', '12', '16'), 'طبيعي');
  assert.equal(computeLabFlag('number', '16', '12', '16'), 'طبيعي');
});
