import { call, login, nextWorkday, dbQuery } from '../helpers.mjs';
import bcrypt from 'bcryptjs';

let passed = 0;
let failed = 0;
function check(label, cond, extra = '') {
  if (cond) { console.log('  PASS:', label); passed += 1; }
  else { console.log('  FAIL:', label, extra); failed += 1; }
}

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123');
const doctorToken = await login('doctor', 'Demo#12345');

const stamp = Date.now();
const hash = bcrypt.hashSync('Role#1234', 10);
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'lab', 0, true) ON CONFLICT (username) DO NOTHING`, ['lt_lab', hash]);
const labToken = await login('lt_lab', 'Role#1234');
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'pharmacist', 0, true) ON CONFLICT (username) DO NOTHING`, ['lt_pharm', hash]);
const pharmToken = await login('lt_pharm', 'Role#1234');
await dbQuery(`INSERT INTO users (username, password_hash, role, token_version, is_active) VALUES ($1, $2, 'purchasing', 0, true) ON CONFLICT (username) DO NOTHING`, ['lt_purch', hash]);
const purchToken = await login('lt_purch', 'Role#1234');

// ---------------------------------------------------------------- validation: number kind requires low/high
const numNoBounds = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `T-${stamp}`, category: 'Hematology', kind: 'number', price: 10 } });
check('number kind without low/high -> 400', numNoBounds.status === 400);
const numBadRange = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `T2-${stamp}`, category: 'Hematology', kind: 'number', low: '5', high: '3', price: 10 } });
check('number kind low>high -> 400', numBadRange.status === 400);
const numBadLow = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `T3-${stamp}`, category: 'Hematology', kind: 'number', low: 'abc', high: '5', price: 10 } });
check('number kind non-numeric low -> 400', numBadLow.status === 400);
const badPrice = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `T4-${stamp}`, category: 'Hematology', kind: 'text', price: 100001 } });
check('price > 100000 -> 400', badPrice.status === 400);
const negPrice = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `T5-${stamp}`, category: 'Hematology', kind: 'text', price: -1 } });
check('price < 0 -> 400', negPrice.status === 400);
const badKind = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `T6-${stamp}`, category: 'Hematology', kind: 'foo', price: 10 } });
check('bad kind -> 400', badKind.status === 400);
const missingName = await call('POST', '/api/lab/tests', { token: labToken, body: { category: 'Hematology', kind: 'text', price: 10 } });
check('missing name -> 400', missingName.status === 400);
const missingCat = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `T7-${stamp}`, kind: 'text', price: 10 } });
check('missing category -> 400', missingCat.status === 400);

// ---------------------------------------------------------------- happy path
const ok = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `CBC-${stamp}`, category: 'Hematology', kind: 'number', unit: 'g/dL', low: '12', high: '16', price: 25.5 } });
check('create lab test -> 201', ok.status === 201);
const testId = ok.json?.id;
check('identityKey set', typeof ok.json?.identityKey === 'string' && ok.json.identityKey.length > 0);

// text kind ignores bounds
const textTest = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `Note-${stamp}`, category: 'General', kind: 'text', price: 5 } });
check('text kind create -> 201', textTest.status === 201);
check('text kind low/high null', textTest.json?.low === null && textTest.json?.high === null);

// ---------------------------------------------------------------- Arabic normalization identity uniqueness
const ar1 = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `أسبرين-${stamp}`, category: 'Hematology', kind: 'text', price: 1 } });
const ar2 = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `اسبرين-${stamp}`, category: 'Hematology', kind: 'text', price: 1 } });
check('Arabic alef variants share identity -> 409', ar1.status === 201 && ar2.status === 409);

// case-insensitive
const c1 = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `Foo-${stamp}`, category: 'Cat', kind: 'text', price: 1 } });
const c2 = await call('POST', '/api/lab/tests', { token: labToken, body: { name: `foo-${stamp}`, category: 'Cat', kind: 'text', price: 1 } });
check('case-insensitive identity -> 409', c1.status === 201 && c2.status === 409);

// ---------------------------------------------------------------- concurrent duplicate creates
const raceName = `Race-${stamp}`;
const raceResults = await Promise.all(Array.from({ length: 10 }, () => call('POST', '/api/lab/tests', { token: labToken, body: { name: raceName, category: 'RaceCat', kind: 'text', price: 1 } })));
check('concurrent duplicates: one 201, nine 409', raceResults.filter((r) => r.status === 201).length === 1 && raceResults.filter((r) => r.status === 409).length === 9);

// ---------------------------------------------------------------- update
const upd = await call('PATCH', `/api/lab/tests/${testId}`, { token: labToken, body: { price: 30, low: '13', high: '17' } });
check('update -> 200', upd.status === 200);
check('update price persisted', Number(upd.json?.price) === 30);
check('update range persisted', upd.json?.low === '13' && upd.json?.high === '17');

// soft deactivation
const deact = await call('PATCH', `/api/lab/tests/${testId}`, { token: labToken, body: { active: false } });
check('deactivate -> 200', deact.status === 200 && deact.json?.active === false);

// ---------------------------------------------------------------- GET /lab/tests
const list = await call('GET', '/api/lab/tests', { token: labToken });
check('GET /lab/tests -> 200', list.status === 200);
const listInactive = await call('GET', '/api/lab/tests?active=false', { token: labToken });
check('active=false filter works', listInactive.status === 200);

// ---------------------------------------------------------------- GET /lab/catalog (visit perm)
const catalog = await call('GET', '/api/lab/catalog', { token: doctorToken });
check('doctor GET /lab/catalog -> 200', catalog.status === 200);
check('catalog items have only id/name/category/unit/kind/price', (catalog.json || []).every((x) => Object.keys(x).sort().join(',') === ['category', 'id', 'kind', 'name', 'price', 'unit'].sort().join(',')));
// only active tests in catalog
check('catalog excludes deactivated', !(catalog.json || []).some((x) => x.id === testId));

// reception/pharmacist/purchasing 403 on catalog (no visit perm)
for (const [label, token] of [['reception', receptionToken], ['pharmacist', pharmToken], ['purchasing', purchToken]]) {
  const r = await call('GET', '/api/lab/catalog', { token });
  check(`${label} GET /lab/catalog -> 403`, r.status === 403);
}
const anonCat = await call('GET', '/api/lab/catalog');
check('anonymous GET /lab/catalog -> 401', anonCat.status === 401);

const labList = await call('GET', '/api/lab/tests', { token: labToken });
check('lab GET /lab/tests -> 200', labList.status === 200);
const anonList = await call('GET', '/api/lab/tests');
check('anonymous GET /lab/tests -> 401', anonList.status === 401);

// ---------------------------------------------------------------- pagination
const p1 = await call('GET', '/api/lab/tests?limit=1', { token: labToken });
check('pagination page1 has nextCursor', !!p1.json?.nextCursor);
const p2 = await call('GET', `/api/lab/tests?limit=1&cursor=${p1.json.nextCursor}`, { token: labToken });
check('pagination page2 advances', p2.json?.items?.length === 1 && p2.json.items[0].id !== p1.json.items[0].id);

// ---------------------------------------------------------------- role negatives on write
for (const [label, token] of [['reception', receptionToken], ['doctor', doctorToken], ['pharmacist', pharmToken], ['purchasing', purchToken]]) {
  const r = await call('POST', '/api/lab/tests', { token, body: { name: `X-${stamp}-${label}`, category: 'C', kind: 'text', price: 1 } });
  check(`${label} POST /lab/tests -> 403`, r.status === 403);
}

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
