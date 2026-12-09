import crypto from 'node:crypto';
import { sleep } from '../../utils/object.js';

export class GraphApiError extends Error {
  constructor(message, { status = 0, code, subcode, type, fbtraceId } = {}) {
    super(message);
    this.name = 'GraphApiError';
    this.status = status;
    this.code = code;
    this.subcode = subcode;
    this.type = type;
    this.fbtraceId = fbtraceId;
  }

  /** Transient errors worth retrying (server errors, throttling, network failures). */
  get isRetryable() {
    return this.status >= 500 || this.status === 429 || this.code === 'network_error' || [1, 2, 4, 17, 32, 613].includes(this.code);
  }
}

const safeJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
};

/**
 * Thin client for the Meta Graph API.
 * - Token is sent in the Authorization header (never in URLs/logs)
 * - Adds `appsecret_proof` when the app secret is known
 * - Retries transient failures with exponential backoff
 */
export function createGraphClient({
  version,
  accessToken,
  appSecret,
  fetchImpl = globalThis.fetch,
  logger,
  maxRetries = 2,
  timeoutMs = 10_000,
  baseUrl = 'https://graph.facebook.com',
}) {
  const root = `${baseUrl}/${version}`;
  const proof = accessToken && appSecret ? crypto.createHmac('sha256', appSecret).update(accessToken).digest('hex') : null;

  async function request(method, endpoint, { query = {}, body } = {}) {
    if (!accessToken) throw new GraphApiError('Meta access token is not configured', { code: 'not_configured' });

    const url = new URL(`${root}/${String(endpoint).replace(/^\/+/, '')}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
    }
    if (proof) url.searchParams.set('appsecret_proof', proof);

    for (let attempt = 0; ; attempt++) {
      try {
        const res = await fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${accessToken}`,
            ...(body !== undefined && { 'Content-Type': 'application/json' }),
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        });
        const text = await res.text();
        const data = text ? safeJson(text) : {};
        if (!res.ok || data?.error) {
          const e = data?.error ?? {};
          throw new GraphApiError(e.message || `Graph API request failed with status ${res.status}`, {
            status: res.status,
            code: e.code,
            subcode: e.error_subcode,
            type: e.type,
            fbtraceId: e.fbtrace_id,
          });
        }
        return data;
      } catch (err) {
        const error =
          err instanceof GraphApiError
            ? err
            : new GraphApiError(err.name === 'TimeoutError' ? 'Graph API request timed out' : err.message, {
                code: 'network_error',
              });
        if (attempt < maxRetries && error.isRetryable) {
          logger?.warn('Graph API request failed, retrying', { endpoint, attempt: attempt + 1, error: error.message });
          await sleep(300 * 2 ** attempt);
          continue;
        }
        throw error;
      }
    }
  }

  return {
    isConfigured: Boolean(accessToken),
    request,
    get: (endpoint, query) => request('GET', endpoint, { query }),
    post: (endpoint, body, query) => request('POST', endpoint, { body, query }),
  };
}
