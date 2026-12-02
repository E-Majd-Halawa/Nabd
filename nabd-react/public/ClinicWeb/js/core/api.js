import { API_BASE } from './config.js';

let accessToken = null;
let refreshPromise = null;

// A unique idempotency key per distinct action attempt. The server dedupes
// retries that reuse the same key (payment, dispense, create, ...).
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'idem-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

// Single-flight guard: while a mutation for `key` is in flight, further calls
// return the same promise instead of firing a duplicate request (double-submit).
const inflight = new Map();
export function singleFlight(key, fn) {
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = Promise.resolve()
    .then(fn)
    .finally(() => {
      if (inflight.get(key) === p) inflight.delete(key);
    });
  inflight.set(key, p);
  return p;
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function setAccessToken(token) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export async function logout() {
  try {
    await fetch(API_BASE + '/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: accessToken ? { Authorization: 'Bearer ' + accessToken } : {},
    });
  } catch {
    // ignore network errors; local state is still cleared
  }
  accessToken = null;
  refreshPromise = null;
}

async function doRefresh() {
  const res = await fetch(API_BASE + '/auth/refresh', { method: 'POST', credentials: 'include' });
  if (!res.ok) throw new Error('refresh_failed');
  const data = await res.json();
  accessToken = data.accessToken ?? data.token;
  return accessToken;
}

export async function request(method, path, opts = {}) {
  const url = API_BASE + path;
  const upper = String(method).toUpperCase();
  // One idempotency key per logical attempt; the 401-refresh retry below reuses it.
  const idempotencyKey =
    opts.idempotencyKey || (MUTATION_METHODS.has(upper) ? newIdempotencyKey() : undefined);
  const headers = { 'Content-Type': 'application/json' };
  if (accessToken) headers['Authorization'] = 'Bearer ' + accessToken;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  let res = await fetch(url, {
    method,
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'include',
  });

  if (res.status === 401 && accessToken) {
    if (!refreshPromise) {
      refreshPromise = doRefresh().finally(() => { refreshPromise = null; });
    }
    try {
      await refreshPromise;
      headers['Authorization'] = 'Bearer ' + accessToken;
      res = await fetch(url, {
        method,
        headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        credentials: 'include',
      });
    } catch {
      accessToken = null;
      window.dispatchEvent(new Event('session-expired'));
      throw new Error('session_expired');
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw { status: res.status, code: data.code || 'unknown', message: data.message || res.statusText, details: data.details, requestId: data.requestId };
  }
  return data;
}