import { test } from 'node:test';
import assert from 'node:assert/strict';
import { norm, normPhone } from './norm';

void test('norm: strips tashkeel and tatweel', () => {
  assert.equal(norm('أَحْمَد'), 'احمد');
  assert.equal(norm('مُحَمَّــد'), 'محمد');
  assert.equal(norm('محمـد'), 'محمد');
});

void test('norm: unifies hamza forms', () => {
  assert.equal(norm('أحمد'), 'احمد');
  assert.equal(norm('إبراهيم'), 'ابراهيم');
  assert.equal(norm('آية'), 'ايه');
  assert.equal(norm('ٱسلام'), 'اسلام');
});

void test('norm: unifies ya/alef-maqsura and ta-marbuta', () => {
  assert.equal(norm('على'), 'علي');
  assert.equal(norm('مصطفى'), 'مصطفي');
  assert.equal(norm('فاطمة'), 'فاطمه');
  assert.equal(norm('حمزة'), 'حمزه');
});

void test('norm: lowercase, null and numbers', () => {
  assert.equal(norm('ABC'), 'abc');
  assert.equal(norm(null), '');
  assert.equal(norm(undefined), '');
  assert.equal(norm(123), '123');
});

void test('normPhone: Arabic-Indic digits', () => {
  assert.equal(normPhone('٠٥٩٩١١١٢٢٢'), '599111222');
  assert.equal(normPhone('٠٠٩٧٠٥٩٩١١١٢٢٢'), '599111222');
});

void test('normPhone: Persian digits', () => {
  assert.equal(normPhone('۰۵۹۹۱۱۱۲۲۲'), '599111222');
});

void test('normPhone: strips separators and international prefixes', () => {
  assert.equal(normPhone('+970 599 111 222'), '599111222');
  assert.equal(normPhone('00972599111222'), '599111222');
  assert.equal(normPhone('0599-111-222'), '599111222');
});

void test('normPhone: fewer than 7 digits is empty', () => {
  assert.equal(normPhone('123456'), '');
  assert.equal(normPhone(''), '');
  assert.equal(normPhone(null), '');
  assert.equal(normPhone('هاتف'), '');
});
