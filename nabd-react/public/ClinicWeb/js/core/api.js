import { API_BASE } from './config.js';

let accessToken = null;
let refreshPromise = null;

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
  const headers = { 'Content-Type': 'application/json' };
  if (accessToken) headers['Authorization'] = 'Bearer ' + accessToken;
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;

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