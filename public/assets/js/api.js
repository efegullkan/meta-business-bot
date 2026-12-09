export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let unauthorizedHandler = () => {};
export const onUnauthorized = (fn) => {
  unauthorizedHandler = fn;
};

function formatError(error = {}) {
  const details = Array.isArray(error.details) ? error.details.map((d) => `• ${d.path}: ${d.message}`).join('\n') : '';
  return [error.message ?? 'Request failed', details].filter(Boolean).join('\n');
}

/** JSON API client. Session lives in an HttpOnly cookie, so no token handling is needed here. */
export async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') unauthorizedHandler();
    throw new ApiError(formatError(payload.error), res.status, payload.error?.details);
  }
  return payload.data ?? payload;
}
