const BASE = process.env.BASE || 'http://localhost:3012';

async function req(method, path, opts = {}) {
  const r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  let json = null, text = null;
  try { json = await r.json(); } catch { text = await r.text(); }
  // capture set-cookie
  const setCookie = r.headers.get('set-cookie');
  return { status: r.status, json, text, setCookie };
}

let passed = 0, failed = 0;
function ok(cond, msg) { if (cond) { passed++; console.log('  PASS:', msg); } else { failed++; console.log('  FAIL:', msg); } }
function jwtPayload(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

// 1. login sets cookie, no refresh in body
const lr = await req('POST', '/api/auth/login', { body: { username: 'admin', password: 'ChangeMe!123' } });
ok(lr.status === 200, 'login 200');
ok(!!lr.json.token, 'access token in body');
ok(lr.json.user && lr.json.user.username === 'admin', 'login returns { token, user }');
const accessPayload = jwtPayload(lr.json.token);
ok(accessPayload.exp - accessPayload.iat === 900, 'access token lifetime is 15m (900s)');
ok(!lr.json.refreshToken, 'no refreshToken in body');
ok(!!lr.setCookie && lr.setCookie.includes('nabd_rt='), 'nabd_rt cookie set');
ok(lr.setCookie.includes('HttpOnly'), 'cookie HttpOnly');
ok(lr.setCookie.includes('SameSite=Strict'), 'cookie SameSite=Strict');
ok(lr.setCookie.includes('Path=/api/auth'), 'cookie Path=/api/auth');
ok(lr.setCookie.includes('Max-Age='), 'cookie has Max-Age matching the refresh TTL');
if (process.env.NODE_ENV !== 'production') {
  ok(!lr.setCookie.includes('Secure'), 'cookie not Secure outside production');
}
const cookie = lr.setCookie.split(';')[0];

// 2. refresh rotates
const r1 = await req('POST', '/api/auth/refresh', { headers: { Cookie: cookie } });
ok(r1.status === 200, 'refresh 200');
ok(!!r1.json.token, 'new access token');
ok(!r1.json.refreshToken, 'refresh response has no refreshToken in body');
const cookie2 = r1.setCookie ? r1.setCookie.split(';')[0] : null;
ok(!!cookie2, 'new cookie issued');
const refreshValue = cookie2.split('=')[1];
ok(refreshValue.length >= 43, 'refresh token is opaque 256-bit (43+ base64url chars)');
ok(!refreshValue.includes('.'), 'refresh token is opaque (not a JWT)');

// 3. old refresh token now -> 401 refresh_reuse_detected and family dead
const reuse = await req('POST', '/api/auth/refresh', { headers: { Cookie: cookie } });
ok(reuse.status === 401, 'reuse old token -> 401');
ok(reuse.json && reuse.json.code === 'refresh_reuse_detected', 'code refresh_reuse_detected');
ok(reuse.json && reuse.json.message !== 'refresh_reuse_detected', 'reuse message is user-facing');
ok(!!reuse.setCookie && reuse.setCookie.includes('nabd_rt=;'), 'reuse clears the stale cookie');

// new token also dead (family revoked)
const newDead = await req('POST', '/api/auth/refresh', { headers: { Cookie: cookie2 } });
ok(newDead.status === 401, 'new token also dead after reuse');

// 4. logout
const lr2 = await req('POST', '/api/auth/login', { body: { username: 'admin', password: 'ChangeMe!123' } });
const c2 = lr2.setCookie.split(';')[0];
const lo = await req('POST', '/api/auth/logout', { headers: { Cookie: c2, Authorization: 'Bearer ' + lr2.json.token } });
ok(lo.status === 200, 'logout 200');
ok(!!lo.setCookie && lo.setCookie.includes('nabd_rt=;'), 'logout clears the cookie');
const afterLogout = await req('POST', '/api/auth/refresh', { headers: { Cookie: c2 } });
ok(afterLogout.status === 401, 'refresh after logout -> 401');

// 5. logout-all invalidates access token
const lr3 = await req('POST', '/api/auth/login', { body: { username: 'admin', password: 'ChangeMe!123' } });
const t3 = lr3.json.token;
const c3 = lr3.setCookie.split(';')[0];
const la = await req('POST', '/api/auth/logout-all', { headers: { Cookie: c3, Authorization: 'Bearer ' + t3 } });
ok(la.status === 200, 'logout-all 200');
const me = await req('GET', '/api/auth/me', { headers: { Authorization: 'Bearer ' + t3 } });
ok(me.status === 401, 'access token invalid after logout-all');
const refreshAfterAll = await req('POST', '/api/auth/refresh', { headers: { Cookie: c3 } });
ok(refreshAfterAll.status === 401, 'refresh token dead after logout-all');

// 6. concurrent double-refresh: exactly one 200
const lr4 = await req('POST', '/api/auth/login', { body: { username: 'admin', password: 'ChangeMe!123' } });
const c4 = lr4.setCookie.split(';')[0];
const conc = await Promise.all([
  req('POST', '/api/auth/refresh', { headers: { Cookie: c4 } }),
  req('POST', '/api/auth/refresh', { headers: { Cookie: c4 } }),
]);
const oks = conc.filter((r) => r.status === 200).length;
ok(oks === 1, 'concurrent double-refresh exactly one 200 (got ' + oks + ')');
ok(conc.filter((r) => r.status === 401).length === 1, 'concurrent double-refresh loser gets 401');

// 7. expired/unknown token -> 401 refresh_invalid
const bad = await req('POST', '/api/auth/refresh', { headers: { Cookie: 'nabd_rt=notavalidtoken' } });
ok(bad.status === 401, 'unknown token -> 401');
ok(bad.json && bad.json.code === 'refresh_invalid', 'unknown token code refresh_invalid');
ok(bad.json && bad.json.message !== 'refresh_invalid', 'invalid message is user-facing');
ok(!!bad.setCookie && bad.setCookie.includes('nabd_rt=;'), 'invalid token clears the cookie');

console.log('\nPassed:', passed, 'Failed:', failed);
process.exit(failed > 0 ? 1 : 0);