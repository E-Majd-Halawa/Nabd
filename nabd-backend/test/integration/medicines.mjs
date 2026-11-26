import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';

const BASE = process.env.BASE || 'http://localhost:3000';

let passed = 0;
let failed = 0;
function check(label, cond) {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label); failed += 1; }
}

import bcrypt from 'bcryptjs';
const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');
const pharmHash = bcrypt.hashSync('Pharm#1234', 10);
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ('pharmacist_test', $1, 'pharmacist', 0, true) ON CONFLICT (username) DO NOTHING`, [pharmHash]);
const pharmacistToken = await login('pharmacist_test', 'Pharm#1234');

// create medicine
const m = await call('POST', '/api/medicines', {
  token: pharmacistToken,
  body: { name: 'Med A', strength: '500mg', form: 'tablet', price: 10.5, minStock: 5, allergyKeys: 'penicillin', active: true },
});
check('create medicine -> 201', m.status === 201);
const medId = m.json.id;

// duplicate active identity -> 409
const dup = await call('POST', '/api/medicines', {
  token: pharmacistToken,
  body: { name: 'Med A', strength: '500mg', form: 'tablet', price: 10.5 },
});
check('duplicate -> 409 medicine_exists', dup.status === 409 && dup.json?.code === 'medicine_exists');

// list
const list = await call('GET', '/api/medicines', { token: pharmacistToken });
check('list -> 200', list.status === 200);
check('list has items', Array.isArray(list.json?.items));

// summary
const sum = await call('GET', '/api/medicines/summary', { token: pharmacistToken });
check('summary -> 200', sum.status === 200);
check('summary has total', typeof sum.json?.total === 'number');

// role denials
const recList = await call('GET', '/api/medicines', { token: receptionToken });
check('reception list -> 403', recList.status === 403);
const docCreate = await call('POST', '/api/medicines', { token: doctorToken, body: { name: 'X', strength: '1', form: 't', price: 1 } });
check('doctor create -> 403', docCreate.status === 403);

// deactivate frees identity
const upd = await call('PATCH', `/api/medicines/${medId}`, { token: pharmacistToken, body: { active: false } });
check('deactivate -> 200', upd.status === 200);
const dup2 = await call('POST', '/api/medicines', {
  token: pharmacistToken,
  body: { name: 'Med A', strength: '500mg', form: 'tablet', price: 10.5 },
});
check('reactivate identity free -> 201', dup2.status === 201);

// price change audit (just ensure no crash)
const m2 = dup2.json.id;
const priceUpd = await call('PATCH', `/api/medicines/${m2}`, { token: pharmacistToken, body: { price: 20 } });
check('price update -> 200', priceUpd.status === 200);

// anonymous
const anon = await call('GET', '/api/medicines');
check('anonymous -> 401', anon.status === 401);

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
