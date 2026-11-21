import { call } from '../helpers.mjs';

const THROTTLE_BASE = process.env.THROTTLE_BASE;
if (!THROTTLE_BASE) {
  console.error('THROTTLE_BASE is required (the runner starts a dedicated app instance).');
  process.exit(1);
}

let passed = 0;
let failed = 0;
function ok(cond, msg) {
  if (cond) {
    passed += 1;
    console.log('  PASS:', msg);
  } else {
    failed += 1;
    console.log('  FAIL:', msg);
  }
}

// Login limit = 3 on this dedicated instance. Failed logins still consume the quota.
for (let i = 0; i < 3; i += 1) {
  const res = await call('POST', '/api/auth/login', {
    base: THROTTLE_BASE,
    body: { username: 'no_such_user', password: 'wrong-password' },
  });
  ok(res.status === 401, `login attempt ${i + 1} -> 401 (got ${res.status})`);
}
const fourthLogin = await call('POST', '/api/auth/login', {
  base: THROTTLE_BASE,
  body: { username: 'no_such_user', password: 'wrong-password' },
});
ok(fourthLogin.status === 429, `4th login -> 429 (got ${fourthLogin.status})`);
ok(fourthLogin.json?.code === 'rate_limited', '4th login code is rate_limited');

// Public booking GET limit = 3 on this dedicated instance.
for (let i = 0; i < 3; i += 1) {
  const res = await call('GET', '/api/public/doctors', { base: THROTTLE_BASE });
  ok(res.status === 200, `public doctors ${i + 1} -> 200 (got ${res.status})`);
}
const fourthDoctors = await call('GET', '/api/public/doctors', { base: THROTTLE_BASE });
ok(fourthDoctors.status === 429, `4th public request -> 429 (got ${fourthDoctors.status})`);
ok(fourthDoctors.json?.code === 'rate_limited', '4th public request code is rate_limited');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
