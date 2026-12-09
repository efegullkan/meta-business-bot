# REST API

The dashboard is a client of this JSON API, so you can automate the bot with the same endpoints.

- Base path: `/api`
- Auth: session cookie from `POST /api/auth/login`, or `Authorization: Bearer <token>` with the same token value.
- Successful responses: `{ "data": … }`
- Errors: `{ "error": { "code": "validation_error", "message": "…", "details": [{ "path": "keywords", "message": "must contain at least 1 item(s)" }] } }`
- Rate limit: 300 requests / minute / IP (`RateLimit-*` headers). Login: 10 attempts / 15 minutes.

## Public endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness probe: `{ status, version, uptimeSeconds }` |
| `GET` | `/webhook` | Meta verification handshake (`hub.mode`, `hub.verify_token`, `hub.challenge`) |
| `POST` | `/webhook` | Meta event delivery; requires a valid `X-Hub-Signature-256` |

## Auth

| Method | Path | Body | Description |
|---|---|---|---|
| `POST` | `/api/auth/login` | `{ "password": "…" }` | Sets the `mbb_session` cookie |
| `POST` | `/api/auth/logout` | – | Revokes the session |
| `GET` | `/api/auth/session` | – | `200` if authenticated, else `401` |

## Rules

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/rules` | All rules, highest priority first |
| `GET` | `/api/rules/:id` | One rule |
| `POST` | `/api/rules` | Create (`201`) |
| `PUT` | `/api/rules/:id` | Replace |
| `DELETE` | `/api/rules/:id` | Delete (`204`) |

Rule body:

```json
{
  "name": "Shipping",
  "enabled": true,
  "priority": 5,
  "matchType": "any",
  "keywords": ["shipping", "delivery", "kargo"],
  "responses": ["We ship within 1–2 business days, {name}!"],
  "channels": ["instagram_dm", "messenger"]
}
```

- `matchType`: `any` | `all` | `exact` | `regex`
- `channels`: any of `instagram_comment`, `instagram_dm`, `facebook_comment`, `messenger`. An empty array means all channels.

## Settings

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/settings` | Current settings |
| `PATCH` | `/api/settings` | Deep-merge partial update, e.g. `{ "bot": { "dryRun": true } }` |

Sections: `bot`, `channels`, `behavior`, `messages`, `businessHours`, `ai`. See `src/domain/schemas.js` for all fields, limits and defaults.

## Activity & stats

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/activity?limit=100&channel=&status=&q=` | Newest first. `status`: `sent` \| `dry_run` \| `failed` \| `skipped` |
| `DELETE` | `/api/activity` | Clear the log |
| `GET` | `/api/stats?days=7` | Totals, reply and automation rate, per-channel and per-source counts, daily series |

## System

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/status` | Version, uptime, dry-run state, Meta/AI configuration (no secrets) |
| `GET` | `/api/status/meta` | Live Graph API connectivity check |
| `POST` | `/api/playground` | `{ text, channel, senderName }` → the reply the bot would send (nothing is sent) |
| `GET` | `/api/backup` | Download settings + rules as JSON |
| `POST` | `/api/backup/restore` | `{ settings?, rules? }`, validated all-or-nothing |
| `GET` | `/api/logs?limit=200` | Recent log entries |
| `GET` | `/api/stream` | Server-Sent Events: `log` and `activity` events |

## Example

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
     -d '{"password":"…"}' http://localhost:3000/api/auth/login

curl -b cookies.txt -H 'Content-Type: application/json' \
     -d '{"text":"How much is shipping?","channel":"instagram_dm"}' \
     http://localhost:3000/api/playground
```
