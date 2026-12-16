// Talks to the Worker. Every call answers in one shape, { ok, status, data, error }, and never
// throws, so a view only reads the result:
//   ok      true for a 2xx answer with a JSON body or no body at all (204)
//   status  the HTTP status, or 0 when the Worker could not be reached
//   data    the parsed JSON body, or null (no body, or one that is not JSON)
//   error   null when ok; else the Worker's code ('invalid', 'not_found', ...), 'offline' (no
//           answer within REQUEST_TIMEOUT_MS, or no Worker address), 'bad_response' (a 2xx
//           whose body is not JSON) or 'server'
// A call may ask for { auth: 'admin' } or { auth: 'person' }: the stored token goes in an
// Authorization: Bearer header. A 401 on an admin call clears the stored admin token, so the
// site stops offering the admin pages. { headers } adds more headers.
// The Worker's address is window.APP_CONFIG.api, set by config.js.
// uploadImage sends a picture (a JPEG Blob) as it is, in the same result shape; imageUrl is a
// stored picture's address, for an img's src.

import { getAdminToken, setAdminToken, getPersonToken } from './store.js';
import { IMAGE_TYPE } from './limits.js';

// How long a call waits for the Worker before it counts as offline, so a Worker that never
// answers cannot leave a view on "Saving..." for ever. A call may pass its own ({ timeout }).
const REQUEST_TIMEOUT_MS = 15000;
// A picture of up to 1 MB on a slow line takes longer than a JSON call.
const UPLOAD_TIMEOUT_MS = 60000;

const OFFLINE = { ok: false, status: 0, data: null, error: 'offline' };

// The Worker's address without a trailing slash, or '' when none is set.
function apiBase() {
  const config = typeof window !== 'undefined' ? window.APP_CONFIG : undefined;
  const api = config && typeof config.api === 'string' ? config.api.trim() : '';
  return api.replace(/\/+$/, '');
}

// A stored picture's address (GET /api/images/:id needs no sign-in).
export const imageUrl = (id) => `${apiBase()}/api/images/${encodeURIComponent(id)}`;

// A JSON call: `body` (when given) is sent as JSON.
export function request(method, path, body, options = {}) {
  return send(method, path, body === undefined ? undefined : { type: 'application/json', data: JSON.stringify(body) }, options);
}

// Stores a picture (the JPEG the browser shrank) for the signed-in admin: 201 { id, width, height }.
export function uploadImage(blob, { timeout = UPLOAD_TIMEOUT_MS } = {}) {
  return send('POST', '/api/images', { type: IMAGE_TYPE, data: blob }, { timeout, auth: 'admin' });
}

// One call to the Worker; `payload` is { type, data } (the Content-Type and the body), or undefined.
async function send(method, path, payload, { timeout = REQUEST_TIMEOUT_MS, auth, headers } = {}) {
  const base = apiBase();
  if (!base) return { ...OFFLINE };
  const init = { method, headers: { ...headers }, signal: AbortSignal.timeout(timeout) };
  const token = auth === 'admin' ? getAdminToken() : auth === 'person' ? getPersonToken() : null;
  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (payload) {
    init.headers['Content-Type'] = payload.type;
    init.body = payload.data;
  }
  // No answer, the time limit, or the answer cut off while it is read: offline.
  let res;
  let raw;
  try {
    res = await fetch(base + path, init);
    raw = await res.text();
  } catch {
    return { ...OFFLINE };
  }
  let data = null;
  let parsed = true;
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      parsed = false;
    }
  }
  if (res.ok) {
    return parsed ? { ok: true, status: res.status, data, error: null } : { ok: false, status: res.status, data: null, error: 'bad_response' };
  }
  if (res.status === 401 && auth === 'admin') setAdminToken(null);
  const code = data && typeof data.error === 'string' ? data.error : 'server';
  return { ok: false, status: res.status, data, error: code };
}
