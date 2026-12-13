// Test sahtesi: src/api/client. axios benzeri küçük istemci; istekleri test harness'ındaki GERÇEK
// backend route'larına (sahte DB + sahte RevenueCat) HTTP ile gönderir.
export const TOKEN_STORAGE_KEY = 'fitintel_token';
export const USER_STORAGE_KEY = 'fitintel_user';
export const API_BASE_URL = 'http://test';

let token = null;
export function setApiToken(t) {
  token = t;
}
export function setUnauthorizedHandler() {}

async function request(method, url, body) {
  const base = globalThis.__apiBase;
  if (!base) throw new Error('globalThis.__apiBase tanımlı değil');
  globalThis.__apiCalls?.push(`${method} ${url.split('?')[0]}`);
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (res.status >= 400) {
    const err = new Error(`HTTP ${res.status}`);
    err.response = { status: res.status, data };
    throw err;
  }
  return { status: res.status, data };
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body ?? {}),
  put: (url, body) => request('PUT', url, body ?? {}),
  delete: (url) => request('DELETE', url),
};
