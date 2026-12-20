import { call, login } from '../helpers.mjs';

const admin = await login('admin', 'ChangeMe!123');
const reception = await login('reception', 'Reception#123');
const doctor = await login('doctor', 'Demo#12345');

const PNG = 'data:image/png;base64,' + Buffer.from('section-image-bytes').toString('base64');
const JPEG = 'data:image/jpeg;base64,' + Buffer.from('section-jpeg-bytes').toString('base64');
const STAMP = Date.now();
const SECRET = `sk-SECTION-${STAMP}-secret`;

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
const codeOf = (res) => res?.json?.code;

// ------------------------------------------------------------------ auth / permissions
const anon = await call('PUT', '/api/admin/settings/discover', { body: { titleAr: 'x' } });
check('anonymous PUT admin/settings/discover -> 401', anon.status === 401, `${anon.status}`);
const recDiscover = await call('PUT', '/api/admin/settings/discover', {
  token: reception,
  body: { titleAr: 'x' },
});
check('reception PUT admin/settings/discover -> 403', recDiscover.status === 403, `${recDiscover.status}`);
const docTech = await call('PUT', '/api/admin/settings/tech', {
  token: doctor,
  body: { titleAr: 'x' },
});
check('doctor PUT admin/settings/tech -> 403', docTech.status === 403, `${docTech.status}`);

// ------------------------------------------------------------------ social links (Decision 1)
const badSocial = await call('POST', '/api/admin/settings/contact', {
  token: admin,
  body: { facebook: 'javascript:alert(1)' },
});
check('javascript social URL -> 400 invalid_contact', badSocial.status === 400 && codeOf(badSocial) === 'invalid_contact', JSON.stringify(badSocial.json));
const badSocial2 = await call('POST', '/api/admin/settings/contact', {
  token: admin,
  body: { instagram: 'https://user:pass@instagram.com/clinic' },
});
check('credentialed social URL -> 400 invalid_contact', badSocial2.status === 400 && codeOf(badSocial2) === 'invalid_contact', JSON.stringify(badSocial2.json));
const contact = await call('POST', '/api/admin/settings/contact', {
  token: admin,
  body: {
    phone: '+970 59 111 2233',
    email: 'hello@clinic.example',
    whatsapp: '+970 59 111 2233',
    facebook: 'https://facebook.com/clinic?a=1&b=2',
    instagram: 'https://instagram.com/clinic',
    twitter: null,
    tiktok: '',
    youtube: 'https://youtube.com/@clinic',
  },
});
check('admin POST contact with socials -> 200', contact.status === 200, JSON.stringify(contact.json));
check(
  'social links saved on admin view',
  contact.json?.socialLinks?.facebook === 'https://facebook.com/clinic?a=1&amp;b=2' &&
    contact.json?.socialLinks?.instagram === 'https://instagram.com/clinic' &&
    contact.json?.socialLinks?.twitter === null &&
    contact.json?.socialLinks?.tiktok === null &&
    contact.json?.socialLinks?.youtube === 'https://youtube.com/@clinic',
  JSON.stringify(contact.json?.socialLinks),
);
const adminWithSocials = await call('GET', '/api/admin/settings', { token: admin });
check(
  'GET admin/settings returns saved social links',
  adminWithSocials.status === 200 &&
    adminWithSocials.json?.socialLinks?.instagram === 'https://instagram.com/clinic' &&
    adminWithSocials.json?.contactEmail === 'hello@clinic.example',
  JSON.stringify(adminWithSocials.json?.socialLinks),
);
const pubSocials = await call('GET', '/api/public/settings');
check(
  'public settings exposes escaped social links',
  pubSocials.status === 200 &&
    pubSocials.json?.social_links?.facebook === 'https://facebook.com/clinic?a=1&amp;b=2' &&
    pubSocials.json?.social_links?.twitter === '' &&
    pubSocials.json?.contact_email === 'hello@clinic.example',
  JSON.stringify(pubSocials.json?.social_links),
);

// ------------------------------------------------------------------ Decision 7: discover section
const badDiscoverTitle = await call('PUT', '/api/admin/settings/discover', {
  token: admin,
  body: { titleAr: 'x'.repeat(121) },
});
check('overlong section title -> 400 validation_failed', badDiscoverTitle.status === 400 && codeOf(badDiscoverTitle) === 'validation_failed', JSON.stringify(badDiscoverTitle.json));
const badDiscoverSvg = await call('PUT', '/api/admin/settings/discover', {
  token: admin,
  body: { titleAr: 'x', photos: ['data:image/svg+xml;base64,PHN2Zz4='] },
});
check('SVG section photo -> 400 invalid_section', badDiscoverSvg.status === 400 && codeOf(badDiscoverSvg) === 'invalid_section', JSON.stringify(badDiscoverSvg.json));
const badDiscoverOversize = await call('PUT', '/api/admin/settings/tech', {
  token: admin,
  body: { photos: ['data:image/png;base64,' + Buffer.alloc(513 * 1024).toString('base64')] },
});
check('oversize section photo -> 400 invalid_section', badDiscoverOversize.status === 400 && codeOf(badDiscoverOversize) === 'invalid_section', JSON.stringify(badDiscoverOversize.json));
const tooManyPhotos = await call('PUT', '/api/admin/settings/discover', {
  token: admin,
  body: { photos: Array.from({ length: 7 }, () => PNG) },
});
check('7 section photos -> 400 validation_failed', tooManyPhotos.status === 400 && codeOf(tooManyPhotos) === 'validation_failed', JSON.stringify(tooManyPhotos.json));

const discoverTitleAr = `تعرّف على مكانك <b>${STAMP}</b>`;
const discoverTitleEn = `Discover <place> ${STAMP}`;
const discoverTextAr = `نص عربي متعدد الأسطر\nالسطر الثاني ${STAMP}`;
const discoverTextEn = `English line one\nEnglish line two ${STAMP}`;
const discover = await call('PUT', '/api/admin/settings/discover', {
  token: admin,
  body: {
    titleAr: discoverTitleAr,
    titleEn: discoverTitleEn,
    textAr: discoverTextAr,
    textEn: discoverTextEn,
    photos: [PNG, JPEG],
  },
});
check('admin PUT admin/settings/discover -> 200', discover.status === 200, JSON.stringify(discover.json).slice(0, 400));
check(
  'discover fields escaped on admin response',
  discover.json?.discoverTitleAr === `تعرّف على مكانك &lt;b&gt;${STAMP}&lt;/b&gt;` &&
    discover.json?.discoverTitleEn === `Discover &lt;place&gt; ${STAMP}` &&
    discover.json?.discoverTextAr === `نص عربي متعدد الأسطر\nالسطر الثاني ${STAMP}` &&
    Array.isArray(discover.json?.discoverPhotos) &&
    discover.json.discoverPhotos.length === 2 &&
    discover.json.discoverPhotos[0] === PNG &&
    discover.json.discoverPhotos[1] === JPEG,
  JSON.stringify(discover.json).slice(0, 600),
);

const tech = await call('PUT', '/api/admin/settings/tech', {
  token: admin,
  body: {
    title_ar: 'أحدث الأجهزة والتقنيات',
    title_en: 'Latest <Devices> & Tech',
    text_ar: 'أحدث أجهزة التشخيص',
    text_en: 'Modern diagnostic <devices>',
    photos: [PNG],
  },
});
check('admin PUT admin/settings/tech (snake aliases) -> 200', tech.status === 200, JSON.stringify(tech.json).slice(0, 300));
check(
  'tech fields saved and escaped',
  tech.json?.techTitleAr === 'أحدث الأجهزة والتقنيات' &&
    tech.json?.techTitleEn === 'Latest &lt;Devices&gt; &amp; Tech' &&
    tech.json?.techTextEn === 'Modern diagnostic &lt;devices&gt;' &&
    Array.isArray(tech.json?.techPhotos) &&
    tech.json.techPhotos.length === 1,
  JSON.stringify(tech.json).slice(0, 400),
);

const pubSections = await call('GET', '/api/public/settings');
check(
  'public settings returns escaped discover/tech sections and photos',
  pubSections.status === 200 &&
    pubSections.json?.discover_title_ar === `تعرّف على مكانك &lt;b&gt;${STAMP}&lt;/b&gt;` &&
    pubSections.json?.discover_title_en === `Discover &lt;place&gt; ${STAMP}` &&
    pubSections.json?.discover_text_ar === `نص عربي متعدد الأسطر\nالسطر الثاني ${STAMP}` &&
    Array.isArray(pubSections.json?.discover_photos) &&
    pubSections.json.discover_photos.length === 2 &&
    pubSections.json?.tech_title_ar === 'أحدث الأجهزة والتقنيات' &&
    pubSections.json?.tech_title_en === 'Latest &lt;Devices&gt; &amp; Tech' &&
    pubSections.json?.tech_text_en === 'Modern diagnostic &lt;devices&gt;' &&
    Array.isArray(pubSections.json?.tech_photos) &&
    pubSections.json.tech_photos.length === 1,
  JSON.stringify({ discover: pubSections.json?.discover_title_ar, tech: pubSections.json?.tech_title_en }).slice(0, 500),
);

// ------------------------------------------------------------------ audit rows (no raw photos/secrets)
const audit = await call('GET', '/api/admin/settings/audit?limit=50', { token: admin });
const auditItems = audit.json?.items || [];
const discoverAudit = auditItems.find((r) => r.key === 'discover');
const techAudit = auditItems.find((r) => r.key === 'tech');
check('audit log records discover and tech updates', audit.status === 200 && !!discoverAudit && !!techAudit, JSON.stringify(auditItems.slice(0, 3)));
const discoverNew = typeof discoverAudit?.new_value === 'string' ? JSON.parse(discoverAudit.new_value) : discoverAudit?.new_value;
check(
  'section audit stores photoCount and no image data',
  discoverNew?.photoCount === 2 &&
    !('photos' in (discoverNew || {})) &&
    !JSON.stringify(audit.json).includes(PNG) &&
    !JSON.stringify(audit.json).includes(SECRET),
  JSON.stringify(discoverNew).slice(0, 300),
);

// ------------------------------------------------------------------ partial update + clear
const partial = await call('PUT', '/api/admin/settings/discover', {
  token: admin,
  body: { titleEn: 'Updated EN only' },
});
check(
  'partial discover update keeps other fields/photos',
  partial.status === 200 &&
    partial.json?.discoverTitleEn === 'Updated EN only' &&
    partial.json?.discoverTextAr === discoverTextAr &&
    partial.json?.discoverPhotos?.length === 2,
  JSON.stringify(partial.json).slice(0, 400),
);

const clearDiscover = await call('PUT', '/api/admin/settings/discover', {
  token: admin,
  body: { titleAr: '', titleEn: '', textAr: '', textEn: '', photos: [] },
});
const clearTech = await call('PUT', '/api/admin/settings/tech', {
  token: admin,
  body: { titleAr: '', titleEn: '', textAr: '', textEn: '', photos: [] },
});
check('clearing sections -> 200', clearDiscover.status === 200 && clearTech.status === 200, `${clearDiscover.status}/${clearTech.status}`);
const pubEmpty = await call('GET', '/api/public/settings');
check(
  'cleared sections return empty strings/arrays publicly',
  pubEmpty.json?.discover_title_ar === '' &&
    pubEmpty.json?.discover_title_en === '' &&
    pubEmpty.json?.discover_text_ar === '' &&
    pubEmpty.json?.discover_text_en === '' &&
    Array.isArray(pubEmpty.json?.discover_photos) &&
    pubEmpty.json.discover_photos.length === 0 &&
    pubEmpty.json?.tech_title_ar === '' &&
    Array.isArray(pubEmpty.json?.tech_photos) &&
    pubEmpty.json.tech_photos.length === 0,
  JSON.stringify({ d: pubEmpty.json?.discover_photos, t: pubEmpty.json?.tech_photos }),
);

// ------------------------------------------------------------------ cleanup restore contact/socials
const cleanup = await call('POST', '/api/admin/settings/contact', {
  token: admin,
  body: {
    phone: null,
    email: null,
    whatsapp: null,
    facebook: null,
    instagram: null,
    twitter: null,
    tiktok: null,
    youtube: null,
  },
});
check('cleanup contact/socials -> 200', cleanup.status === 200, JSON.stringify(cleanup.json));

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);
