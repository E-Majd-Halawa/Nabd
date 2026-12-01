import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { call } from '../helpers.mjs';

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

const BASE = process.env.BASE;

// 1. Health endpoints
const health = await call('GET', '/api/health');
ok(health.status === 200, `/api/health -> 200 (got ${health.status})`);
ok(health.json?.ok === true, '/api/health body ok:true');

const ready = await call('GET', '/api/ready');
ok(ready.status === 200, `/api/ready -> 200 (got ${ready.status})`);
ok(ready.json?.ok === true, '/api/ready body ok:true');

// 2. X-Request-Id echo
const goodId = 'abcdef123456';
const echoRes = await fetch(BASE + '/api/health', {
  headers: { 'X-Request-Id': goodId },
});
ok(echoRes.headers.get('x-request-id') === goodId, 'X-Request-Id echoed for valid inbound id');

// 3. Hostile inbound id is replaced
const hostile = 'bad id with spaces!';
const hostileRes = await fetch(BASE + '/api/health', {
  headers: { 'X-Request-Id': hostile },
});
const hostileReturned = hostileRes.headers.get('x-request-id');
ok(hostileReturned !== hostile, 'hostile X-Request-Id is not echoed');
ok(/^[A-Za-z0-9_-]{8,64}$/.test(hostileReturned || ''), 'replaced id is a valid id');

// 4. Error envelope carries the same requestId
const reqId = 'err-envelope-12345';
const errRes = await fetch(BASE + '/api/visits/999999', {
  headers: { 'X-Request-Id': reqId, Authorization: 'Bearer nope' },
});
const errJson = await errRes.json().catch(() => ({}));
ok(errRes.headers.get('x-request-id') === reqId, 'error response echoes X-Request-Id');
ok(errJson.requestId === reqId, 'error envelope carries requestId');

// 5. Log capture: a wrong-password login must not leak the password.
const SECRET_PASSWORD = 'WrongPass!Step7#Secret';
function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => resolve(p));
    });
  });
}

const port = await freePort();
const child = spawn(process.execPath, ['dist/main.js'], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(port),
    NODE_ENV: 'production',
    JWT_SECRET: 'logging-test-secret-not-dev',
    LOG_LEVEL: 'info',
    THROTTLE_GLOBAL_LIMIT: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let stdout = '';
let stderr = '';
child.stdout.on('data', (d) => {
  stdout += d.toString();
});
child.stderr.on('data', (d) => {
  stderr += d.toString();
});

// wait for ready
const readyUrl = `http://127.0.0.1:${port}/api/health`;
const deadline = Date.now() + 30000;
let readyOk = false;
while (Date.now() < deadline) {
  try {
    const r = await fetch(readyUrl);
    if (r.status === 200) {
      readyOk = true;
      break;
    }
  } catch {
    // not ready yet
  }
  await new Promise((r) => setTimeout(r, 200));
}
if (!readyOk) {
  console.log('  STDOUT:', stdout.slice(-500));
  console.log('  STDERR:', stderr.slice(-1000));
}

// SkipThrottle: global limit is 1, so a non-skipped route would 429 on the 2nd call.
try {
  for (let i = 0; i < 5; i += 1) {
    const r = await fetch(readyUrl);
    ok(r.status === 200, `SkipThrottle /api/health request ${i + 1} -> 200 (got ${r.status})`);
  }
  for (let i = 0; i < 5; i += 1) {
    const r = await fetch(`http://127.0.0.1:${port}/api/ready`);
    ok(r.status === 200, `SkipThrottle /api/ready request ${i + 1} -> 200 (got ${r.status})`);
  }
} catch (e) {
  console.log('  SKIP-THROTTLE ERROR:', e && e.message);
  console.log('  STDERR:', stderr.slice(-1000));
}

const loginReqId = 'login-log-req-12345';
const loginRes = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Request-Id': loginReqId },
  body: JSON.stringify({ username: 'admin', password: SECRET_PASSWORD }),
});

// give the logger a moment to flush
await new Promise((r) => setTimeout(r, 500));

if (stderr) console.log('  STDERR:', stderr.slice(-500));

child.kill();
await new Promise((resolve) => child.on('exit', resolve));

const combined = stdout + '\n' + stderr;
ok(!combined.includes(SECRET_PASSWORD), 'wrong-password login log does not contain the password');
ok(combined.includes('login_failed'), 'login failure emits login_failed event');
ok(combined.includes('usernameHash'), 'login failure log includes usernameHash');

// Parse JSON log lines and verify requestId + field allowlist.
const logLines = stdout
  .split(/\n/)
  .map((l) => l.trim())
  .filter((l) => l.startsWith('{'));
let foundRequestId = false;
let foundLoginFailed = false;
let allowlistOk = true;
const allowedFields = new Set([
  'level',
  'time',
  'requestId',
  'userId',
  'role',
  'req',
  'res',
  'responseTime',
  'msg',
  'event',
  'usernameHash',
  'familyId',
  'context',
  'pid',
  'hostname',
  'context',
]);
for (const line of logLines) {
  let obj;
  try {
    obj = JSON.parse(line);
  } catch {
    continue;
  }
  if (obj.requestId === loginReqId) foundRequestId = true;
  if (obj.event === 'login_failed') foundLoginFailed = true;
  for (const key of Object.keys(obj)) {
    if (!allowedFields.has(key)) allowlistOk = false;
  }
}
ok(foundRequestId, 'captured log line carries the requestId');
ok(foundLoginFailed, 'captured log line has login_failed event');
ok(allowlistOk, 'captured log lines only use the allowed field set');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
