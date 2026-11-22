// Shared integration-test helpers. `BASE` is set by scripts/test-integration.mjs.
const DEFAULT_BASE = process.env.BASE || 'http://localhost:3000';
const CLINIC_TZ = process.env.CLINIC_TZ || 'Asia/Baghdad';

export async function call(method, path, opts = {}) {
  const base = opts.base || process.env.BASE || DEFAULT_BASE;
  const headers = { ...(opts.headers || {}) };
  if (opts.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (opts.token) headers.Authorization = 'Bearer ' + opts.token;

  const res = await fetch(base + path, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  let json = null;
  try {
    json = await res.json();
  } catch {
    // non-JSON response (e.g. proxy error)
  }
  return {
    status: res.status,
    json,
    setCookie: res.headers.get('set-cookie'),
    headers: res.headers,
  };
}

export async function login(username = 'admin', password = 'ChangeMe!123', opts = {}) {
  const res = await call('POST', '/api/auth/login', {
    ...opts,
    body: { username, password },
  });
  if (res.status !== 200 || !res.json || !res.json.token) {
    throw new Error(
      `login failed for ${username}: ${res.status} ${JSON.stringify(res.json)}`,
    );
  }
  return res.json.token;
}

export function clinicToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TZ }).format(new Date());
}

// Next workday date (YYYY-MM-DD), skipping Fridays (clinic closed).
// nextWorkday(1) = the next workday after today.
export function nextWorkday(n = 1) {
  const d = new Date(clinicToday() + 'T12:00:00Z');
  let added = 0;
  while (added < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 5) added += 1;
  }
  return d.toISOString().slice(0, 10);
}

export async function dbQuery(sql, params = []) {
  const { Client } = await import('pg');
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    return await c.query(sql, params);
  } finally {
    await c.end();
  }
}

let personSeq = 0;

// Distinct valid person for public booking (unique phone per call).
export function uniquePerson() {
  personSeq += 1;
  const stamp = Date.now().toString().slice(-7);
  const rand = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  const suffix = stamp + rand;
  return {
    name: `Test Person ${suffix}-${personSeq}`,
    phone: '05' + suffix,
  };
}
