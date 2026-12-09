import crypto from 'node:crypto';
import path from 'node:path';

/**
 * Loads and validates configuration from environment variables.
 * Fails fast with a readable message instead of crashing later at runtime.
 */

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

const LOG_LEVELS = ['debug', 'info', 'warn', 'error'];
const AI_PROVIDERS = ['none', 'openai', 'anthropic'];
const TUNNEL_PROVIDERS = ['none', 'ngrok'];

const str = (value, fallback = '') =>
  value === undefined || value === null ? fallback : String(value).trim();

const bool = (value, fallback = false) => {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

const int = (value, fallback) => {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
};

const optionalNumber = (value) => {
  if (value === undefined || String(value).trim() === '') return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

const randomSecret = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');

export function loadConfig(env = process.env) {
  const nodeEnv = str(env.NODE_ENV, 'development');
  const isProduction = nodeEnv === 'production';
  const isTest = nodeEnv === 'test';
  const errors = [];
  const warnings = [];

  const config = {
    env: nodeEnv,
    isProduction,
    isTest,
    server: {
      port: int(env.PORT, 3000),
      host: str(env.HOST, '0.0.0.0'),
      trustProxy: bool(env.TRUST_PROXY, false),
      publicUrl: str(env.PUBLIC_URL).replace(/\/+$/, ''),
    },
    log: {
      level: str(env.LOG_LEVEL, 'info').toLowerCase(),
      format: str(env.LOG_FORMAT, isProduction ? 'json' : 'pretty').toLowerCase(),
    },
    dataDir: path.resolve(str(env.DATA_DIR, 'data')),
    meta: {
      graphVersion: str(env.META_GRAPH_VERSION, 'v24.0'),
      pageAccessToken: str(env.META_PAGE_ACCESS_TOKEN),
      pageId: str(env.META_PAGE_ID),
      igAccountId: str(env.META_IG_ACCOUNT_ID),
      appSecret: str(env.META_APP_SECRET),
      verifyToken: str(env.META_VERIFY_TOKEN),
      generatedVerifyToken: false,
    },
    auth: {
      adminPassword: str(env.ADMIN_PASSWORD),
      sessionSecret: str(env.SESSION_SECRET),
      sessionTtlHours: int(env.SESSION_TTL_HOURS, 12),
      cookieSecure: bool(env.COOKIE_SECURE, isProduction),
      generatedPassword: false,
    },
    ai: {
      provider: str(env.AI_PROVIDER, 'none').toLowerCase(),
      apiKey: str(env.AI_API_KEY),
      model: str(env.AI_MODEL),
      baseUrl: str(env.AI_BASE_URL).replace(/\/+$/, ''),
      timeoutMs: int(env.AI_TIMEOUT_MS, 15000),
      maxTokens: int(env.AI_MAX_TOKENS, 300),
      temperature: optionalNumber(env.AI_TEMPERATURE),
    },
    tunnel: {
      provider: str(env.TUNNEL, 'none').toLowerCase(),
      authtoken: str(env.NGROK_AUTHTOKEN || env.NGROK_AUTH_TOKEN),
      domain: str(env.NGROK_DOMAIN),
    },
    warnings,
  };

  // --- Server -------------------------------------------------------------
  if (config.server.port < 0 || config.server.port > 65535) {
    errors.push('PORT must be between 0 and 65535');
  }
  if (!LOG_LEVELS.includes(config.log.level)) {
    errors.push(`LOG_LEVEL must be one of: ${LOG_LEVELS.join(', ')}`);
  }
  if (!['pretty', 'json'].includes(config.log.format)) {
    errors.push('LOG_FORMAT must be "pretty" or "json"');
  }

  // --- Meta ---------------------------------------------------------------
  if (!/^v\d+\.\d+$/.test(config.meta.graphVersion)) {
    errors.push('META_GRAPH_VERSION must look like "v24.0"');
  }
  if (!config.meta.verifyToken) {
    if (isProduction) errors.push('META_VERIFY_TOKEN is required in production');
    else {
      config.meta.verifyToken = randomSecret(12);
      config.meta.generatedVerifyToken = true;
    }
  }
  if (!config.meta.appSecret) {
    if (isProduction) errors.push('META_APP_SECRET is required in production (webhook signature verification)');
    else if (!isTest) warnings.push('META_APP_SECRET is not set — webhook signature verification is DISABLED (development only).');
  }
  if (!config.meta.pageAccessToken || !config.meta.pageId) {
    if (!isTest) warnings.push('META_PAGE_ACCESS_TOKEN / META_PAGE_ID are not set — running in dry-run mode, replies will not be sent.');
  }

  // --- Auth ---------------------------------------------------------------
  if (!config.auth.adminPassword) {
    if (isProduction) errors.push('ADMIN_PASSWORD is required in production');
    else {
      config.auth.adminPassword = randomSecret(9);
      config.auth.generatedPassword = true;
    }
  } else if (isProduction && config.auth.adminPassword.length < 10) {
    errors.push('ADMIN_PASSWORD must be at least 10 characters in production');
  }
  if (!config.auth.sessionSecret) {
    if (isProduction) errors.push('SESSION_SECRET is required in production');
    config.auth.sessionSecret = randomSecret(32);
  }
  if (config.auth.sessionTtlHours < 1) errors.push('SESSION_TTL_HOURS must be at least 1');

  // --- AI -----------------------------------------------------------------
  if (!AI_PROVIDERS.includes(config.ai.provider)) {
    errors.push(`AI_PROVIDER must be one of: ${AI_PROVIDERS.join(', ')}`);
  } else if (config.ai.provider !== 'none') {
    if (!config.ai.model) errors.push('AI_MODEL is required when AI_PROVIDER is set');
    const needsKey = config.ai.provider === 'anthropic' || !config.ai.baseUrl;
    if (needsKey && !config.ai.apiKey) errors.push('AI_API_KEY is required for the selected AI_PROVIDER');
  }

  // --- Tunnel -------------------------------------------------------------
  if (!TUNNEL_PROVIDERS.includes(config.tunnel.provider)) {
    errors.push(`TUNNEL must be one of: ${TUNNEL_PROVIDERS.join(', ')}`);
  }

  if (errors.length > 0) {
    throw new ConfigError(`Invalid configuration:\n  - ${errors.join('\n  - ')}`);
  }

  return config;
}
