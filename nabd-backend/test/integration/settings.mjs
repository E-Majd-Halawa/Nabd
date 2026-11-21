import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { call, login, nextWorkday } from '../helpers.mjs';

const BASE = process.env.BASE || 'http://localhost:3000';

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

const adminToken = await login('admin', 'ChangeMe!123');
const receptionToken = await login('reception', 'Reception#123').catch(() => null);
const receptionTok = receptionToken || adminToken;

// 1. reception PUT -> 403 (if reception exists)
if (receptionToken) {
  const r = await call('PUT', '/api/settings/brand', {
    token: receptionToken,
    body: { name: 'X', logo: '', open: 8, close: 17 },
  });
  ok(r.status === 403, `reception PUT -> 403 (got ${r.status})`);
}

// 2. admin PUT valid -> 200
const validPut = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd Test', logo: '', open: 8, close: 17 },
});
ok(validPut.status === 200, `admin PUT valid -> 200 (got ${validPut.status})`);
ok(validPut.json?.name === 'Nabd Test', 'saved name returned');

// 3. open >= close -> 400 invalid_hours
const badHours = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd Test', logo: '', open: 12, close: 12 },
});
ok(badHours.status === 400, `open>=close -> 400 (got ${badHours.status})`);
ok(badHours.json?.code === 'invalid_hours', `code invalid_hours (got ${badHours.json?.code})`);

// 4. SVG logo -> 400
const svgLogo = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd Test', logo: 'data:image/svg+xml;base64,PHN2Zz4=', open: 8, close: 17 },
});
ok(svgLogo.status === 400, `SVG logo -> 400 (got ${svgLogo.status})`);

// 5. oversize logo -> 400
const bigBuf = Buffer.alloc(513 * 1024).toString('base64');
const oversizeLogo = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd Test', logo: `data:image/png;base64,${bigBuf}`, open: 8, close: 17 },
});
ok(oversizeLogo.status === 400, `oversize logo -> 400 (got ${oversizeLogo.status})`);

// 6. after setting close:12, slots for a future workday no longer offer >= 11:30
const narrow = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd Test', logo: '', open: 8, close: 12 },
});
ok(narrow.status === 200, `narrow hours PUT -> 200 (got ${narrow.status})`);
ok(typeof narrow.json?.outsideHours === 'number', 'outsideHours is a number');

const futureDate = nextWorkday(7);
const slots = await call('GET', `/api/appointments/slots?doctorId=1&date=${futureDate}`, { token: adminToken });
ok(Array.isArray(slots.json), 'slots returns array');
const offered = slots.json || [];
// Frontend generates slots with `m < CLOSE`, so close=12 keeps 11:30 (ends 12:00)
// and excludes 12:00 and later.
ok(!offered.includes('12:00') && !offered.includes('12:30'), 'no slots at/after 12:00 with close=12');
ok(offered.includes('11:30'), '11:30 still offered (ends at close)');

// 7. public endpoint works without auth and omits logo
const pub = await call('GET', '/api/public/settings');
ok(pub.status === 200, `public settings -> 200 (got ${pub.status})`);
ok(pub.json?.name === 'Nabd Test', 'public name matches');
ok(!('logo' in (pub.json || {})), 'public omits logo');

// 8. connected reception socket receives settings upsert
let socketEvent = null;
const nsSocket = io(BASE + '/realtime', {
  transports: ['websocket'],
  auth: { token: receptionTok },
});

const received = new Promise((resolve) => {
  const timer = setTimeout(() => resolve(null), 5000);
  nsSocket.on('doc:upsert', (data) => {
    if (data && data.tbl === 'settings') {
      clearTimeout(timer);
      resolve(data);
    }
  });
  nsSocket.on('connect_error', (e) => {
    // ignore
  });
});

// trigger an update
await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd Test', logo: '', open: 8, close: 17 },
});

const evt = await received;
ok(!!evt, 'reception socket received settings upsert');
if (evt) {
  ok(evt.doc?.key === 'brand', 'upsert doc key is brand');
}

nsSocket.close();

// 9. restore defaults
const restored = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd', logo: '', open: 8, close: 17 },
});
ok(restored.status === 200, 'defaults restored (200)');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
