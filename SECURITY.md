# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems.
Report them privately through [GitHub Security Advisories](https://github.com/efegullkan/meta-business-bot/security/advisories/new). You will get a response within a few days.

## Security model

- **Webhook authenticity:** every `POST /webhook` must carry a valid `X-Hub-Signature-256` HMAC computed with `META_APP_SECRET`. In production the app refuses to start without the secret.
- **Dashboard access:** one admin password, compared in constant time. Sessions are HMAC-signed, expiring tokens stored in `HttpOnly`, `SameSite=Strict` cookies (`Secure` in production). Login attempts are rate limited.
- **Secrets** are only read from environment variables. They are never returned by the API, written to `data/` or logged. Graph API tokens are sent in the `Authorization` header, never in URLs.
- **Browser hardening:** a strict Content Security Policy (no inline scripts), `X-Frame-Options: DENY`, `nosniff` and `no-referrer`. The dashboard renders all user content as text nodes.
- **Abuse protection:** per-IP rate limits on the API and webhook, and per-customer reply limits in the bot.
- **AI:** customer messages are treated as untrusted input in prompts, and model output is length-limited and stripped of markdown before posting.

## Deployment checklist

- [ ] `NODE_ENV=production`
- [ ] Strong `ADMIN_PASSWORD` and `SESSION_SECRET`
- [ ] `META_APP_SECRET` set
- [ ] Served over HTTPS (reverse proxy) with `TRUST_PROXY=true` if behind one
- [ ] `data/` volume backed up and not publicly accessible
