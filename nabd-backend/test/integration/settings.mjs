import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { call, login, nextWorkday, uniquePerson } from '../helpers.mjs';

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

// 6. Unified source (MODIFICATIONS-HOME item 4): Home admin ClinicSetting controls
// public hours, public logo and booking slots; brand hours/logo stay internal.
const ADMIN_LOGO = 'data:image/png;base64,' + Buffer.from('admin-logo-bytes').toString('base64');
const ADMIN_HERO = 'data:image/png;base64,' + Buffer.from('admin-hero-bytes').toString('base64');
const BRAND_LOGO = 'data:image/png;base64,' + Buffer.from('brand-logo-bytes').toString('base64');
const adminHours = await call('PUT', '/api/admin/settings/hours', {
  token: adminToken,
  body: { open_hr: 8, close_hr: 12 },
});
ok(adminHours.status === 200, `admin hours PUT -> 200 (got ${adminHours.status})`);
const adminLogo = await call('PUT', '/api/admin/settings/logo', { token: adminToken, body: { logo: ADMIN_LOGO } });
ok(adminLogo.status === 200 && adminLogo.json?.logo === ADMIN_LOGO, `admin logo PUT -> 200 (got ${adminLogo.status})`);
const adminHero = await call('PUT', '/api/admin/settings/hero-image', {
  token: adminToken,
  body: { heroImage: ADMIN_HERO },
});
ok(adminHero.status === 200 && adminHero.json?.heroImage === ADMIN_HERO, `admin hero image PUT -> 200 (got ${adminHero.status})`);
if (receptionToken) {
  const recHero = await call('PUT', '/api/admin/settings/hero-image', {
    token: receptionToken,
    body: { heroImage: ADMIN_HERO },
  });
  ok(recHero.status === 403, `reception PUT admin/settings/hero-image -> 403 (got ${recHero.status})`);
}
const badHero = await call('PUT', '/api/admin/settings/hero-image', {
  token: adminToken,
  body: { heroImage: 'data:image/svg+xml;base64,PHN2Zz4=' },
});
ok(
  badHero.status === 400 && badHero.json?.code === 'invalid_logo',
  `invalid hero image -> 400 invalid_logo (got ${badHero.status} ${badHero.json?.code})`,
);

// Brand exposes different hours/logo; neither may change public display or slots.
const brandOnly = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd Test', logo: BRAND_LOGO, open: 10, close: 14 },
});
ok(brandOnly.status === 200 && typeof brandOnly.json?.outsideHours === 'number', `brand hours PUT -> 200 (got ${brandOnly.status})`);

const futureDate = nextWorkday(7);
const slots = await call('GET', `/api/appointments/slots?doctorId=1&date=${futureDate}`, { token: adminToken });
ok(Array.isArray(slots.json), 'slots returns array');
const offered = slots.json || [];
// Slots use admin hours 8-12 (ignoring brand 10-14): 08:00..11:30 only.
ok(offered.includes('08:00') && offered.includes('11:30'), 'admin hours 8-12 generate 08:00..11:30 slots');
ok(!offered.includes('12:00') && !offered.includes('12:30'), 'no slots at/after 12:00 with admin close=12');
ok(!offered.includes('14:00'), 'brand close=14 does not leak into slots');

// 7. public endpoint works without auth, follows admin hours/logo (not brand)
const pub = await call('GET', '/api/public/settings');
ok(pub.status === 200, `public settings -> 200 (got ${pub.status})`);
ok(pub.json?.name === 'Nabd Test', 'public name matches brand name');
ok(
  pub.json?.open === 8 && pub.json?.close === 12 && pub.json?.open_hr === 8 && pub.json?.close_hr === 12,
  `public open/close follow admin hours, not brand (got ${pub.json?.open}/${pub.json?.close})`,
);
ok(pub.json?.logo === ADMIN_LOGO && pub.json?.logo !== BRAND_LOGO, 'public logo follows admin logo, not brand logo');
ok(pub.json?.hero_image === ADMIN_HERO, 'public hero image follows admin hero image');

const pubDocs = await call('GET', '/api/public/doctors');
ok(pubDocs.status === 200, `public doctors -> 200 (got ${pubDocs.status})`);
ok(
  pubDocs.json?.site?.open === 8 && pubDocs.json?.site?.close === 12,
  `public doctors site hours follow admin hours (got ${pubDocs.json?.site?.open}/${pubDocs.json?.site?.close})`,
);

// Actual public booking picks/displays slots inside the admin hours window.
const activeDoctor = (pubDocs.json?.doctors || [])[0];
if (activeDoctor) {
  const bookDate = nextWorkday(35);
  const freeRes = await call('GET', `/api/appointments/slots?doctorId=${activeDoctor.id}&date=${bookDate}`, { token: adminToken });
  const freeSlots = Array.isArray(freeRes.json) ? freeRes.json : [];
  const slot = freeSlots.find((s) => s >= '08:00' && s < '12:00');
  ok(!!slot && !freeSlots.some((s) => s >= '12:00'), 'booking slots stay inside admin 8-12');
  if (slot) {
    const person = uniquePerson();
    const booked = await call('POST', '/api/public/book', {
      body: { name: person.name, mobile: person.phone, doctorId: activeDoctor.id, date: bookDate, time: slot, consent: true },
    });
    ok(
      booked.status === 201 && booked.json?.ok === true && booked.json?.time === slot && slot < '12:00',
      `public booking succeeds inside admin hours (got ${booked.status} ${JSON.stringify(booked.json)})`,
    );
  }
} else {
  ok(false, 'active doctor exists for unified-hours booking check');
}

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

// 9. restore defaults (brand + home admin hours/logo)
const restoredAdminHours = await call('PUT', '/api/admin/settings/hours', {
  token: adminToken,
  body: { open_hr: 8, close_hr: 17 },
});
ok(restoredAdminHours.status === 200, 'admin hours restored (200)');
const restoredAdminLogo = await call('PUT', '/api/admin/settings/logo', { token: adminToken, body: { logo: '' } });
ok(restoredAdminLogo.status === 200, 'admin logo cleared (200)');
const restoredAdminHero = await call('PUT', '/api/admin/settings/hero-image', {
  token: adminToken,
  body: { heroImage: '' },
});
ok(restoredAdminHero.status === 200, 'admin hero image cleared (200)');
const restored = await call('PUT', '/api/settings/brand', {
  token: adminToken,
  body: { name: 'Nabd', logo: '', open: 8, close: 17 },
});
ok(restored.status === 200, 'defaults restored (200)');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
