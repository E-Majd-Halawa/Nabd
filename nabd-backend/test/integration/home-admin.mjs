import { call, login, dbQuery } from '../helpers.mjs';

const admin = await login('admin', 'ChangeMe!123');
const reception = await login('reception', 'Reception#123');
const doctor = await login('doctor', 'Demo#12345');

const PNG = 'data:image/png;base64,' + Buffer.from('integration-png-bytes').toString('base64');
const STAMP = Date.now();

let passed = 0;
let failed = 0;
function check(label, cond, detail = '') {
  if (cond) {
    passed += 1;
    console.log('  PASS:', label);
  } else {
    failed += 1;
    console.log('  FAIL:', label, detail);
  }
}
function codeOf(res) {
  return res?.json?.code;
}

const certIds = [];
const reviewIds = [];
let demoCertId = null;

// ------------------------------------------------------------------ auth & permissions
const unauthSettings = await call('GET', '/api/admin/settings');
check('anonymous GET admin/settings -> 401', unauthSettings.status === 401, `${unauthSettings.status}`);
const recSettings = await call('GET', '/api/admin/settings', { token: reception });
check('reception GET admin/settings -> 403', recSettings.status === 403, `${recSettings.status}`);
const docSettings = await call('GET', '/api/admin/settings', { token: doctor });
check('doctor GET admin/settings -> 403', docSettings.status === 403, `${docSettings.status}`);
const initialSettings = await call('GET', '/api/admin/settings', { token: admin });
check('admin GET admin/settings -> 200', initialSettings.status === 200, `${initialSettings.status}`);
check(
  'admin settings never include encrypted API key field',
  initialSettings.json &&
    !('aiApiKeyEnc' in initialSettings.json) &&
    !('apiKey' in initialSettings.json) &&
    !JSON.stringify(initialSettings.json).includes('ai_api_key_enc'),
  JSON.stringify(initialSettings.json),
);

// ------------------------------------------------------------------ contact
const recContact = await call('POST', '/api/admin/settings/contact', {
  token: reception,
  body: { phone: '+970 59 123 4567', email: 'clinic@example.com' },
});
check('reception POST admin/settings/contact -> 403', recContact.status === 403, `${recContact.status}`);
const contact = await call('POST', '/api/admin/settings/contact', {
  token: admin,
  body: { phone: '+970 59 123 4567', email: 'clinic@example.com', whatsapp: '+970 59 123 4567' },
});
check('admin POST admin/settings/contact -> 200', contact.status === 200, JSON.stringify(contact.json));
check('contact phone saved', contact.json?.contactPhone === '+970 59 123 4567', JSON.stringify(contact.json));
check('contact whatsapp normalized to digits', contact.json?.whatsapp === '970591234567', JSON.stringify(contact.json));
const mismatch = await call('POST', '/api/admin/settings/contact', {
  token: admin,
  body: { phone: '+970 59 123 4567', whatsapp: '+970 59 000 0000' },
});
check('whatsapp mismatch -> 400 whatsapp_mismatch', mismatch.status === 400 && codeOf(mismatch) === 'whatsapp_mismatch', JSON.stringify(mismatch.json));
const badEmail = await call('POST', '/api/admin/settings/contact', {
  token: admin,
  body: { phone: '+970 59 123 4567', email: 'not-an-email' },
});
check('invalid contact email -> 400 invalid_contact', badEmail.status === 400 && codeOf(badEmail) === 'invalid_contact', JSON.stringify(badEmail.json));

// ------------------------------------------------------------------ address
const recAddress = await call('PUT', '/api/admin/settings/address', {
  token: reception,
  body: { address_ar: 'غزة', address_en: 'Gaza' },
});
check('reception PUT admin/settings/address -> 403', recAddress.status === 403, `${recAddress.status}`);
const address = await call('PUT', '/api/admin/settings/address', {
  token: admin,
  body: { address_ar: 'غزة، فلسطين', address_en: 'Gaza <Center>, Palestine' },
});
check('admin PUT admin/settings/address -> 200', address.status === 200, JSON.stringify(address.json));
check('address escaped on output', address.json?.addressEn === 'Gaza &lt;Center&gt;, Palestine', JSON.stringify(address.json));

// ------------------------------------------------------------------ hours
const recHours = await call('PUT', '/api/admin/settings/hours', {
  token: reception,
  body: { hours_ar: 'x', hours_en: 'x' },
});
check('reception PUT admin/settings/hours -> 403', recHours.status === 403, `${recHours.status}`);
const hours = await call('PUT', '/api/admin/settings/hours', {
  token: admin,
  body: {
    hours_ar: 'السبت–الخميس 9ص–5م',
    hours_en: 'Sat–Thu 9am–5pm',
    emergency_hours_ar: 'الطوارئ 24 ساعة',
    emergency_hours_en: 'Emergency 24h',
    open_hr: 9,
    close_hr: 17,
  },
});
check('admin PUT admin/settings/hours -> 200', hours.status === 200, JSON.stringify(hours.json));
check('hours saved', hours.json?.openHr === 9 && hours.json?.closeHr === 17 && hours.json?.hoursEn === 'Sat–Thu 9am–5pm', JSON.stringify(hours.json));
const badHours = await call('PUT', '/api/admin/settings/hours', {
  token: admin,
  body: { hours_ar: 'x', hours_en: 'x', open_hr: 18, close_hr: 17 },
});
check('open >= close -> 400 invalid_hours', badHours.status === 400 && codeOf(badHours) === 'invalid_hours', JSON.stringify(badHours.json));

// ------------------------------------------------------------------ map
const badMap = await call('PUT', '/api/admin/settings/map', {
  token: admin,
  body: { lat: 91, lng: 34.4 },
});
check('lat 91 -> 400 invalid_map', badMap.status === 400 && codeOf(badMap) === 'invalid_map', JSON.stringify(badMap.json));
const halfMap = await call('PUT', '/api/admin/settings/map', {
  token: admin,
  body: { lat: 31.5, lng: null },
});
check('half-null map -> 400 invalid_map', halfMap.status === 400 && codeOf(halfMap) === 'invalid_map', JSON.stringify(halfMap.json));
const map = await call('PUT', '/api/admin/settings/map', {
  token: admin,
  body: { lat: 31.5017, lng: 34.4668 },
});
check('admin PUT admin/settings/map -> 200', map.status === 200 && map.json?.mapLat === 31.5017 && map.json?.mapLng === 34.4668, JSON.stringify(map.json));

// ------------------------------------------------------------------ logo
const recLogo = await call('PUT', '/api/admin/settings/logo', {
  token: reception,
  body: { logo: PNG },
});
check('reception PUT admin/settings/logo -> 403', recLogo.status === 403, `${recLogo.status}`);
const logo = await call('PUT', '/api/admin/settings/logo', { token: admin, body: { logo: PNG } });
check('admin PUT admin/settings/logo -> 200', logo.status === 200 && logo.json?.logo === PNG, JSON.stringify(logo.json).slice(0, 120));
const badLogo = await call('PUT', '/api/admin/settings/logo', {
  token: admin,
  body: { logo: 'data:image/svg+xml;base64,PHN2Zz4=' },
});
check('svg logo -> 400 invalid_logo', badLogo.status === 400 && codeOf(badLogo) === 'invalid_logo', JSON.stringify(badLogo.json));

// ------------------------------------------------------------------ about
const about = await call('PUT', '/api/admin/settings/about', {
  token: admin,
  body: { about_ar: 'نحن عيادة نبض لرعاية صحية متكاملة', about_en: 'We <b>care</b> for you' },
});
check('admin PUT admin/settings/about -> 200', about.status === 200, JSON.stringify(about.json));
check('about escaped in response', about.json?.aboutEn === 'We &lt;b&gt;care&lt;/b&gt; for you', JSON.stringify(about.json));

// ------------------------------------------------------------------ certificates
const recCert = await call('POST', '/api/admin/certificates', {
  token: reception,
  body: { title: 'No permission', issuer: 'x' },
});
check('reception POST admin/certificates -> 403', recCert.status === 403, `${recCert.status}`);
const cert = await call('POST', '/api/admin/certificates', {
  token: admin,
  body: { title: `ISO <Cert> ${STAMP}`, issuer: 'Ministry of Health', image: PNG },
});
check('admin POST admin/certificates -> 201', cert.status === 201, JSON.stringify(cert.json));
check('certificate id/title/image returned escaped', Number.isInteger(cert.json?.id) && cert.json?.title === `ISO &lt;Cert&gt; ${STAMP}` && cert.json?.image === PNG, JSON.stringify(cert.json));
check('admin-created certificate is not demo', cert.json?.isDemo === false, JSON.stringify(cert.json));
if (Number.isInteger(cert.json?.id)) certIds.push(cert.json.id);
const demoCert = await call('POST', '/api/admin/certificates', {
  token: admin,
  body: { title: `Demo Cert ${STAMP}`, issuer: 'Demo', isDemo: true },
});
check('admin create demo certificate -> 201', demoCert.status === 201 && demoCert.json?.isDemo === true, JSON.stringify(demoCert.json));
if (Number.isInteger(demoCert.json?.id)) demoCertId = demoCert.json.id;
const badCertTitle = await call('POST', '/api/admin/certificates', {
  token: admin,
  body: { title: '   ', issuer: 'x' },
});
check('blank certificate title -> 400 invalid_certificate', badCertTitle.status === 400 && codeOf(badCertTitle) === 'invalid_certificate', JSON.stringify(badCertTitle.json));
const badCertImg = await call('POST', '/api/admin/certificates', {
  token: admin,
  body: { title: `Bad Img ${STAMP}`, image: 'data:image/svg+xml;base64,PHN2Zz4=' },
});
check('svg certificate image -> 400 invalid_certificate', badCertImg.status === 400 && codeOf(badCertImg) === 'invalid_certificate', JSON.stringify(badCertImg.json));
const certList = await call('GET', '/api/admin/certificates', { token: admin });
check(
  'admin GET certificates includes created rows',
  certList.status === 200 &&
    certList.json?.items?.some((c) => c.id === cert.json?.id) &&
    certList.json?.items?.some((c) => c.id === demoCertId),
  JSON.stringify(certList.json),
);
const missingCert = await call('DELETE', '/api/admin/certificates/99999999', { token: admin });
check('delete missing certificate -> 404 certificate_not_found', missingCert.status === 404 && codeOf(missingCert) === 'certificate_not_found', JSON.stringify(missingCert.json));
const deleteDemo = await call('DELETE', '/api/admin/certificates/demo', { token: admin });
check('DELETE admin/certificates/demo -> 200', deleteDemo.status === 200 && deleteDemo.json?.deleted >= 1, JSON.stringify(deleteDemo.json));
const afterDemo = await call('GET', '/api/admin/certificates', { token: admin });
check('demo certificate removed', afterDemo.status === 200 && !afterDemo.json?.items?.some((c) => c.id === demoCertId), JSON.stringify(afterDemo.json));

// ------------------------------------------------------------------ AI settings (encrypted key + SSRF guard)
const aiGet = await call('GET', '/api/admin/settings/ai', { token: admin });
check(
  'GET admin/settings/ai initial has no key',
  aiGet.status === 200 && aiGet.json?.hasApiKey === false && !('apiKey' in (aiGet.json || {})) && !('aiApiKeyEnc' in (aiGet.json || {})),
  JSON.stringify(aiGet.json),
);
const recAi = await call('PUT', '/api/admin/settings/ai', {
  token: reception,
  body: { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-nope', enabled: true },
});
check('reception PUT admin/settings/ai -> 403', recAi.status === 403, `${recAi.status}`);
for (const badUrl of [
  'http://api.openai.com/v1',
  'ftp://api.openai.com/v1',
  'https://localhost/v1',
  'https://127.0.0.1/v1',
  'https://10.0.0.5/v1',
  'https://172.16.0.5/v1',
  'https://192.168.1.5/v1',
  'https://169.254.169.254/latest/meta-data',
  'https://[::1]/v1',
  'https://[fe80::1]/v1',
  'https://user:pass@api.openai.com/v1',
  'https://api.openai.com/v1?x=1',
  'https://metadata.google.internal/v1',
]) {
  const res = await call('PUT', '/api/admin/settings/ai', { token: admin, body: { baseUrl: badUrl } });
  check(`AI base URL rejected: ${badUrl}`, res.status === 400 && codeOf(res) === 'invalid_ai_base_url', JSON.stringify(res.json));
}
const SECRET = `sk-SECRET-${STAMP}-value`;
const aiSet = await call('PUT', '/api/admin/settings/ai', {
  token: admin,
  body: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: SECRET, enabled: true },
});
check('admin PUT admin/settings/ai -> 200', aiSet.status === 200, JSON.stringify(aiSet.json));
check(
  'AI save returns config flags but never the key',
  aiSet.json?.aiEnabled === true &&
    aiSet.json?.aiBaseUrl === 'https://api.openai.com/v1' &&
    aiSet.json?.aiModel === 'gpt-4o-mini' &&
    aiSet.json?.hasApiKey === true &&
    !('apiKey' in (aiSet.json || {})) &&
    !JSON.stringify(aiSet.json).includes(SECRET),
  JSON.stringify(aiSet.json),
);
const dbKey = await dbQuery(`SELECT ai_api_key_enc FROM clinic_settings WHERE id = 1`);
const storedKey = dbKey.rows[0]?.ai_api_key_enc;
check(
  'AI key stored encrypted at rest',
  typeof storedKey === 'string' && storedKey.startsWith('v1:') && storedKey !== SECRET && !storedKey.includes(SECRET),
  String(storedKey).slice(0, 16),
);

// ------------------------------------------------------------------ expanded public settings
const pub = await call('GET', '/api/public/settings');
const pubText = JSON.stringify(pub.json);
check('GET public/settings -> 200', pub.status === 200, `${pub.status}`);
check('public settings keeps brand name/open/close', typeof pub.json?.name === 'string' && Number.isInteger(pub.json?.open) && Number.isInteger(pub.json?.close), pubText.slice(0, 200));
check(
  'public settings publishes admin logo and unified admin hours',
  pub.json?.logo === PNG && pub.json?.open === 9 && pub.json?.close === 17 && pub.json?.open_hr === 9 && pub.json?.close_hr === 17,
  pubText.slice(0, 200),
);
check('public settings never exposes AI secret/encrypted fields', !pubText.includes(SECRET) && !('aiApiKeyEnc' in (pub.json || {})) && !('aiBaseUrl' in (pub.json || {})) && !('apiKey' in (pub.json || {})), pubText.slice(0, 400));
check(
  'public settings exposes contact/address/hours/map',
  pub.json?.contact_phone === '+970 59 123 4567' &&
    pub.json?.contact_email === 'clinic@example.com' &&
    pub.json?.whatsapp === '970591234567' &&
    pub.json?.address_ar === 'غزة، فلسطين' &&
    pub.json?.address_en === 'Gaza &lt;Center&gt;, Palestine' &&
    pub.json?.map_lat === 31.5017 &&
    pub.json?.map_lng === 34.4668 &&
    pub.json?.map_url === 'https://www.google.com/maps?q=31.5017,34.4668' &&
    pub.json?.hours_ar === 'السبت–الخميس 9ص–5م' &&
    pub.json?.hours_en === 'Sat–Thu 9am–5pm' &&
    pub.json?.emergency_hours_ar === 'الطوارئ 24 ساعة' &&
    pub.json?.emergency_hours_en === 'Emergency 24h' &&
    pub.json?.open_hr === 9 &&
    pub.json?.close_hr === 17,
  pubText.slice(0, 600),
);
check(
  'public settings exposes escaped about and certificates',
  pub.json?.about_ar === 'نحن عيادة نبض لرعاية صحية متكاملة' &&
    pub.json?.about_en === 'We &lt;b&gt;care&lt;/b&gt; for you' &&
    Array.isArray(pub.json?.certificates) &&
    pub.json.certificates.some((c) => c.id === cert.json?.id && c.title === `ISO &lt;Cert&gt; ${STAMP}` && c.image === PNG) &&
    !pub.json.certificates.some((c) => c.id === demoCertId),
  pubText.slice(0, 900),
);
check('public settings ai_enabled true when connected and enabled', pub.json?.ai_enabled === true, pubText.slice(0, 200));
check(
  'public settings has no reviews before approval',
  Array.isArray(pub.json?.reviews) && pub.json.reviews.length === 0 && pub.json.average_rating === 0 && pub.json.total_reviews === 0,
  JSON.stringify({ reviews: pub.json?.reviews, average_rating: pub.json?.average_rating, total_reviews: pub.json?.total_reviews }),
);

// ------------------------------------------------------------------ AI audit log has no secret
const audit = await call('GET', '/api/admin/settings/audit?limit=100', { token: admin });
const auditText = JSON.stringify(audit.json);
check('admin GET settings/audit -> 200', audit.status === 200 && Array.isArray(audit.json?.items), `${audit.status}`);
check('audit log never contains API key plaintext', !auditText.includes(SECRET) && !auditText.includes('aiApiKeyEnc'), auditText.slice(0, 300));
const auditKeys = new Set((audit.json?.items || []).map((r) => r.key));
for (const key of ['contact', 'address', 'hours', 'map', 'logo', 'about', 'ai', 'certificates']) {
  check(`audit log has ${key} mutation`, auditKeys.has(key), [...auditKeys].join(','));
}
const aiAudit = (audit.json?.items || []).find((r) => r.key === 'ai');
const aiAuditNew = typeof aiAudit?.new_value === 'string' ? JSON.parse(aiAudit.new_value) : aiAudit?.new_value;
check('AI audit stores only hasApiKey/config flags', aiAuditNew?.hasApiKey === true && aiAuditNew?.aiBaseUrl === 'https://api.openai.com/v1' && !('apiKey' in (aiAuditNew || {})), JSON.stringify(aiAuditNew));

// disable without key must fail; clearing key disables and removes key
const clearAndKey = await call('PUT', '/api/admin/settings/ai', {
  token: admin,
  body: { clearApiKey: true, apiKey: SECRET },
});
check('clearApiKey + apiKey -> 400 invalid_ai_config', clearAndKey.status === 400 && codeOf(clearAndKey) === 'invalid_ai_config', JSON.stringify(clearAndKey.json));
const clearKey = await call('PUT', '/api/admin/settings/ai', { token: admin, body: { clearApiKey: true } });
check('clear API key -> 200 and disabled', clearKey.status === 200 && clearKey.json?.hasApiKey === false && clearKey.json?.aiEnabled === false, JSON.stringify(clearKey.json));
const enableNoKey = await call('PUT', '/api/admin/settings/ai', { token: admin, body: { enabled: true } });
check('enable without configured key -> 400 ai_not_configured', enableNoKey.status === 400 && codeOf(enableNoKey) === 'ai_not_configured', JSON.stringify(enableNoKey.json));
const dbCleared = await dbQuery(`SELECT ai_api_key_enc, ai_enabled FROM clinic_settings WHERE id = 1`);
check('cleared key removed from database', dbCleared.rows[0]?.ai_api_key_enc === null && dbCleared.rows[0]?.ai_enabled === false, JSON.stringify(dbCleared.rows[0]));
const pubAfterClear = await call('GET', '/api/public/settings');
check('public ai_enabled false after key cleared', pubAfterClear.json?.ai_enabled === false, JSON.stringify({ ai_enabled: pubAfterClear.json?.ai_enabled }));

// ------------------------------------------------------------------ reviews: moderation + approval flow
const unauthReviews = await call('GET', '/api/admin/reviews');
check('anonymous GET admin/reviews -> 401', unauthReviews.status === 401, `${unauthReviews.status}`);
const recReviews = await call('GET', '/api/admin/reviews', { token: reception });
check('reception GET admin/reviews -> 403', recReviews.status === 403, `${recReviews.status}`);
const docReviews = await call('GET', '/api/admin/reviews', { token: doctor });
check('doctor GET admin/reviews -> 403', docReviews.status === 403, `${docReviews.status}`);
const adminReviews = await call('GET', '/api/admin/reviews', { token: admin });
check(
  'admin GET admin/reviews -> 200 with filter counts',
  adminReviews.status === 200 &&
    Array.isArray(adminReviews.json?.items) &&
    typeof adminReviews.json?.counts?.pending === 'number' &&
    typeof adminReviews.json?.counts?.confirmed === 'number' &&
    typeof adminReviews.json?.counts?.hidden === 'number',
  JSON.stringify(adminReviews.json).slice(0, 300),
);

const xssName = `زائر <script>${STAMP}</script>`;
const xssComment = `خدمة ممتازة <img src=x onerror=alert(1)> ${STAMP}`;
const r1 = await call('POST', '/api/public/reviews', {
  body: { name: xssName, rating: 5, comment: xssComment },
});
check('public review submit -> 201 pending', r1.status === 201 && r1.json?.status === 'pending' && Number.isInteger(r1.json?.id), JSON.stringify(r1.json));
if (Number.isInteger(r1.json?.id)) reviewIds.push(r1.json.id);
check('public review response does not echo content', r1.json && !('comment' in r1.json) && !('name' in r1.json), JSON.stringify(r1.json));

const dup = await call('POST', '/api/public/reviews', {
  body: { name: xssName, rating: 5, comment: xssComment },
});
check('duplicate review -> 409 duplicate_review', dup.status === 409 && codeOf(dup) === 'duplicate_review', JSON.stringify(dup.json));

const honeypotName = `Bot ${STAMP}`;
const honey = await call('POST', '/api/public/reviews', {
  body: { name: honeypotName, rating: 4, comment: 'spam message', website: 'http://spam.example' },
});
check('honeypot review -> 400 invalid_review', honey.status === 400 && codeOf(honey) === 'invalid_review', JSON.stringify(honey.json));
const honeyRows = await dbQuery(`SELECT COUNT(*)::int AS n FROM reviews WHERE name = $1`, [honeypotName]);
check('honeypot review not persisted', honeyRows.rows[0]?.n === 0, JSON.stringify(honeyRows.rows[0]));

const badRating = await call('POST', '/api/public/reviews', {
  body: { name: `Bad Rating ${STAMP}`, rating: 6, comment: 'rating out of range' },
});
check('rating 6 -> 400', badRating.status === 400, JSON.stringify(badRating.json));
const shortComment = await call('POST', '/api/public/reviews', {
  body: { name: `Short ${STAMP}`, rating: 3, comment: 'x' },
});
check('too-short comment -> 400 invalid_review', shortComment.status === 400 && codeOf(shortComment) === 'invalid_review', JSON.stringify(shortComment.json));

const r2 = await call('POST', '/api/public/reviews', {
  body: { name: `Pending One ${STAMP}`, rating: 1, comment: `لم تتم الموافقة ${STAMP}` },
});
if (Number.isInteger(r2.json?.id)) reviewIds.push(r2.json.id);
const r3 = await call('POST', '/api/public/reviews', {
  body: { name: `Hidden One ${STAMP}`, rating: 4, comment: `سيتم إخفاؤه ${STAMP}` },
});
if (Number.isInteger(r3.json?.id)) reviewIds.push(r3.json.id);
check('extra pending reviews created', r2.status === 201 && r3.status === 201, `${r2.status}/${r3.status}`);

const pendingBefore = await call('GET', '/api/public/settings');
check(
  'pending reviews are not shown publicly',
  pendingBefore.json?.reviews?.length === 0 && pendingBefore.json?.average_rating === 0 && pendingBefore.json?.total_reviews === 0,
  JSON.stringify({ reviews: pendingBefore.json?.reviews, average: pendingBefore.json?.average_rating, total: pendingBefore.json?.total_reviews }),
);

const listPending = await call('GET', `/api/admin/reviews?status=pending&q=${encodeURIComponent(`<script>${STAMP}`)}`, { token: admin });
check(
  'admin review search by escaped text finds pending row',
  listPending.status === 200 && listPending.json?.items?.some((r) => r.id === r1.json?.id) && listPending.json?.items?.[0]?.name === `زائر &lt;script&gt;${STAMP}&lt;/script&gt;`,
  JSON.stringify(listPending.json).slice(0, 500),
);
check(
  'admin review list escapes comment HTML',
  listPending.json?.items?.some((r) => r.id === r1.json?.id && String(r.comment).includes('&lt;img src=x onerror=alert(1)&gt;') && !String(r.comment).includes('<img')),
  JSON.stringify(listPending.json).slice(0, 500),
);
const page1 = await call('GET', '/api/admin/reviews?status=pending&page=1&pageSize=2', { token: admin });
const page2 = await call('GET', '/api/admin/reviews?status=pending&page=2&pageSize=2', { token: admin });
check(
  'admin review pagination limits page size and splits pages',
  page1.status === 200 &&
    page1.json?.pageSize === 2 &&
    page1.json?.items?.length === 2 &&
    page1.json?.total >= 3 &&
    page2.status === 200 &&
    page2.json?.page === 2 &&
    page2.json?.items?.length >= 1 &&
    page1.json?.items?.[0]?.id !== page2.json?.items?.[0]?.id,
  JSON.stringify({ p1: page1.json?.items?.length, p2: page2.json?.items?.length, total: page1.json?.total }),
);
const badStatus = await call('GET', '/api/admin/reviews?status=nope', { token: admin });
check('invalid review status filter -> 400 bad_status', badStatus.status === 400 && codeOf(badStatus) === 'bad_status', JSON.stringify(badStatus.json));
const badPage = await call('GET', '/api/admin/reviews?page=0', { token: admin });
check('invalid review page -> 400 invalid_review', badPage.status === 400 && codeOf(badPage) === 'invalid_review', JSON.stringify(badPage.json));
const ratingFilter = await call('GET', '/api/admin/reviews?rating=5', { token: admin });
check(
  'rating filter only returns rating 5 rows',
  ratingFilter.status === 200 && ratingFilter.json?.items?.length >= 1 && ratingFilter.json?.items?.every((r) => r.rating === 5),
  JSON.stringify(ratingFilter.json).slice(0, 300),
);
const dateFilter = await call('GET', `/api/admin/reviews?from=2000-01-01&to=2099-12-31&q=${STAMP}`, { token: admin });
check('date filter accepts valid range and finds rows', dateFilter.status === 200 && dateFilter.json?.total >= 1, JSON.stringify(dateFilter.json).slice(0, 300));

const recApprove = await call('PUT', `/api/admin/reviews/${r1.json?.id}/approve`, { token: reception });
check('reception approve review -> 403', recApprove.status === 403, `${recApprove.status}`);
const docHide = await call('PUT', `/api/admin/reviews/${r1.json?.id}/hide`, { token: doctor });
check('doctor hide review -> 403', docHide.status === 403, `${docHide.status}`);
const approve1 = await call('PUT', `/api/admin/reviews/${r1.json?.id}/approve`, { token: admin });
check('admin approve review -> 200 confirmed', approve1.status === 200 && approve1.json?.status === 'confirmed', JSON.stringify(approve1.json));
const approve3 = await call('PUT', `/api/admin/reviews/${r3.json?.id}/approve`, { token: admin });
check('admin approve second review -> 200', approve3.status === 200 && approve3.json?.status === 'confirmed', JSON.stringify(approve3.json));
const hide3 = await call('PUT', `/api/admin/reviews/${r3.json?.id}/hide`, { token: admin });
check('admin hide review -> 200 hidden', hide3.status === 200 && hide3.json?.status === 'hidden', JSON.stringify(hide3.json));

const pubOne = await call('GET', '/api/public/settings');
check(
  'public shows only approved review escaped and average from approved only',
  pubOne.json?.reviews?.length === 1 &&
    pubOne.json?.reviews?.[0]?.id === r1.json?.id &&
    pubOne.json?.reviews?.[0]?.name === `زائر &lt;script&gt;${STAMP}&lt;/script&gt;` &&
    String(pubOne.json?.reviews?.[0]?.comment).includes('&lt;img src=x onerror=alert(1)&gt;') &&
    pubOne.json?.average_rating === 5 &&
    pubOne.json?.total_reviews === 1,
  JSON.stringify(pubOne.json?.reviews),
);

const approveMissing = await call('PUT', '/api/admin/reviews/99999999/approve', { token: admin });
check('approve missing review -> 404 review_not_found', approveMissing.status === 404 && codeOf(approveMissing) === 'review_not_found', JSON.stringify(approveMissing.json));
const hideMissing = await call('PUT', '/api/admin/reviews/99999999/hide', { token: admin });
check('hide missing review -> 404 review_not_found', hideMissing.status === 404 && codeOf(hideMissing) === 'review_not_found', JSON.stringify(hideMissing.json));
const deleteMissing = await call('DELETE', '/api/admin/reviews/99999999', { token: admin });
check('delete missing review -> 404 review_not_found', deleteMissing.status === 404 && codeOf(deleteMissing) === 'review_not_found', JSON.stringify(deleteMissing.json));

const r4 = await call('POST', '/api/public/reviews', {
  body: { name: `Bulk Four ${STAMP}`, rating: 2, comment: `تقييم رابع ${STAMP}` },
});
const r5 = await call('POST', '/api/public/reviews', {
  body: { name: `Bulk Five ${STAMP}`, rating: 3, comment: `تقييم خامس ${STAMP}` },
});
if (Number.isInteger(r4.json?.id)) reviewIds.push(r4.json.id);
if (Number.isInteger(r5.json?.id)) reviewIds.push(r5.json.id);
check('bulk fixture reviews created', r4.status === 201 && r5.status === 201, `${r4.status}/${r5.status}`);

const recBulk = await call('POST', '/api/admin/reviews/bulk', {
  token: reception,
  body: { action: 'approve', ids: [r4.json?.id, r5.json?.id] },
});
check('reception bulk review action -> 403', recBulk.status === 403, `${recBulk.status}`);
const bulkApprove = await call('POST', '/api/admin/reviews/bulk', {
  token: admin,
  body: { action: 'approve', ids: [r4.json?.id, r5.json?.id] },
});
check('admin bulk approve -> 200 affected 2', bulkApprove.status === 200 && bulkApprove.json?.affected === 2 && bulkApprove.json?.status === 'confirmed', JSON.stringify(bulkApprove.json));
const pubThree = await call('GET', '/api/public/settings');
check(
  'public average computed only from approved reviews (rounded to 2 decimals)',
  pubThree.json?.reviews?.length === 3 &&
    pubThree.json?.total_reviews === 3 &&
    pubThree.json?.average_rating === 3.33 &&
    !pubThree.json?.reviews?.some((r) => r.id === r2.json?.id || r.id === r3.json?.id),
  JSON.stringify({ avg: pubThree.json?.average_rating, total: pubThree.json?.total_reviews, ids: pubThree.json?.reviews?.map((r) => r.id) }),
);
const bulkHide = await call('POST', '/api/admin/reviews/bulk', {
  token: admin,
  body: { action: 'hide', ids: [r2.json?.id, r4.json?.id] },
});
check('admin bulk hide pending+approved -> 200 affected 2', bulkHide.status === 200 && bulkHide.json?.affected === 2 && bulkHide.json?.status === 'hidden', JSON.stringify(bulkHide.json));
const pubTwo = await call('GET', '/api/public/settings');
check(
  'hidden rows do not affect public reviews/average',
  pubTwo.json?.reviews?.length === 2 && pubTwo.json?.average_rating === 4 && pubTwo.json?.total_reviews === 2,
  JSON.stringify({ avg: pubTwo.json?.average_rating, total: pubTwo.json?.total_reviews }),
);
const bulkDelete = await call('POST', '/api/admin/reviews/bulk', {
  token: admin,
  body: { action: 'delete', ids: [r2.json?.id, r4.json?.id] },
});
check('admin bulk delete -> 200 affected 2', bulkDelete.status === 200 && bulkDelete.json?.affected === 2, JSON.stringify(bulkDelete.json));
const bulkMissing = await call('POST', '/api/admin/reviews/bulk', {
  token: admin,
  body: { action: 'hide', ids: [r2.json?.id] },
});
check('bulk action with missing id -> 404 review_not_found', bulkMissing.status === 404 && codeOf(bulkMissing) === 'review_not_found', JSON.stringify(bulkMissing.json));
const bulkBadAction = await call('POST', '/api/admin/reviews/bulk', {
  token: admin,
  body: { action: 'nope', ids: [r1.json?.id] },
});
check('bulk invalid action -> 400', bulkBadAction.status === 400, JSON.stringify(bulkBadAction.json));
const bulkEmpty = await call('POST', '/api/admin/reviews/bulk', {
  token: admin,
  body: { action: 'hide', ids: [] },
});
check('bulk empty ids -> 400', bulkEmpty.status === 400, JSON.stringify(bulkEmpty.json));

const singleDelete = await call('DELETE', `/api/admin/reviews/${r5.json?.id}`, { token: admin });
check('admin delete review -> 200', singleDelete.status === 200 && singleDelete.json?.deleted === r5.json?.id, JSON.stringify(singleDelete.json));
const pubFinal = await call('GET', '/api/public/settings');
check('deleted review removed from public', pubFinal.json?.reviews?.length === 1 && pubFinal.json?.total_reviews === 1 && pubFinal.json?.average_rating === 5, JSON.stringify({ total: pubFinal.json?.total_reviews, avg: pubFinal.json?.average_rating }));

const auditAfter = await call('GET', '/api/admin/settings/audit?limit=100', { token: admin });
const reviewAudit = (auditAfter.json?.items || []).filter((r) => r.key === 'reviews');
check(
  'review moderation changes audited (update + delete)',
  reviewAudit.some((r) => r.action === 'UPDATE') && reviewAudit.some((r) => r.action === 'DELETE'),
  JSON.stringify(reviewAudit.slice(0, 3)),
);
check('audit log still contains no API key secret', !JSON.stringify(auditAfter.json).includes(SECRET));

// ------------------------------------------------------------------ cleanup restore defaults
async function safe(method, path, body) {
  return call(method, path, { token: admin, body });
}
try {
  for (const id of certIds) await safe('DELETE', `/api/admin/certificates/${id}`);
  for (const id of reviewIds) await safe('DELETE', `/api/admin/reviews/${id}`);
  await safe('POST', '/api/admin/settings/contact', { phone: null, email: null, whatsapp: null });
  await safe('PUT', '/api/admin/settings/address', { address_ar: '', address_en: '' });
  await safe('PUT', '/api/admin/settings/hours', {
    hours_ar: '',
    hours_en: '',
    emergency_hours_ar: '',
    emergency_hours_en: '',
    open_hr: 8,
    close_hr: 17,
  });
  await safe('PUT', '/api/admin/settings/map', { lat: null, lng: null });
  await safe('PUT', '/api/admin/settings/logo', { logo: '' });
  await safe('PUT', '/api/admin/settings/about', { about_ar: '', about_en: '' });
  await safe('PUT', '/api/admin/settings/ai', { clearApiKey: true, baseUrl: null, model: null, enabled: false });
} catch (err) {
  check('cleanup completed', false, String(err));
}

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
