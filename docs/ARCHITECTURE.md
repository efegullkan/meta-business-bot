# Architecture

Meta Business Bot is a single Node.js process with a layered architecture. All dependencies are wired explicitly in one place (`src/container.js`), which keeps modules small, testable and free of hidden global state.

```
            ┌──────────────────────────── HTTP layer (src/http) ───────────────────────────┐
 Meta  ───▶ │ /webhook  → signature check → webhookParser → EventProcessor (async)          │
 Admin ───▶ │ /api/*    → auth → validation → repositories / services                      │
            │ /         → static dashboard (public/)                                        │
            └───────────────────────────────────────────────────────────────────────────────┘
                     │                                     │
            ┌────────▼─────────┐                 ┌─────────▼──────────┐
            │  Services        │                 │  Storage           │
            │  EventProcessor  │───────────────▶ │  SettingsRepository│
            │  ReplyEngine     │                 │  RulesRepository   │
            │  RuleMatcher     │                 │  ActivityRepository│
            │  AI providers    │                 │  DedupeStore       │
            │  MetaService ────┼──▶ Graph API    │  (atomic JSON)     │
            └──────────────────┘                 └────────────────────┘
```

## Request lifecycle

1. **Meta** sends `POST /webhook` with an `X-Hub-Signature-256` header.
2. `verifyMetaSignature` recomputes the HMAC over the **raw** request bytes (kept by the JSON parser's `verify` hook) and compares it in constant time.
3. `parseWebhook` converts the four payload shapes (IG comments, IG messaging, Page `feed`, Page messaging) into one **normalised event** format and drops echoes and anything authored by our own Page or IG account.
4. The route **responds `200` immediately**. Meta expects a fast answer and retries slow endpoints, which would otherwise create duplicate events.
5. `EventProcessor` runs in the background:
   - **De-duplication** (`DedupeStore`, persisted, 7-day TTL) ensures Meta's retries never cause double replies, even across restarts.
   - **Guards:** bot enabled, channel enabled, empty or attachment-only message, comment-thread replies.
   - **Per-user rate limit:** cooldown plus hourly cap, keyed by `channel:senderId`.
   - `ReplyEngine.decide()` → rule → away message → AI → fallback.
   - A human-like delay, then `MetaService.reply()` (or *dry-run*).
   - The result is written to the `ActivityRepository` and broadcast on the `EventBus` to the dashboard (SSE).

## Key decisions

| Decision | Why |
|---|---|
| **Webhooks only, no polling** | v1 polled the Graph API every 30 s with no memory of what it had answered, so it replied to the same comments repeatedly. Webhooks are real-time, cheaper and rate-limit friendly. |
| **`ReplyEngine` (what) vs `EventProcessor` (whether/when)** | The decision logic is pure and reusable. The Playground calls the same `decide()` without sending anything. |
| **Rule matcher with token-level matching** | Substring matching produced false positives. Phrases must appear as consecutive words. Words of 4 or more characters tolerate suffixes (`kargo` → `kargom`), which suits agglutinative languages like Turkish. Text is folded for case and diacritics. |
| **Provider abstraction for AI** | One small interface (`generate({ system, user })`). The OpenAI-compatible provider covers most vendors, including local models via Ollama. |
| **JSON files with atomic writes** | Zero infrastructure for small businesses. Writes go to a temp file followed by `rename`, all mutations are serialised through a lock, and corrupt files are backed up and replaced instead of crashing the app. Repositories isolate storage, so a SQL adapter can be added without touching services. |
| **Stateless signed sessions** | A single admin user does not need a session store. Tokens are `v1.<exp>.<nonce>.<hmac>` in an HttpOnly, SameSite=Strict cookie. Logout revokes the token in memory. |
| **Dependency-free validation** | A ~100-line schema helper (`core/validation.js`) gives per-field error messages without pulling in a validation library. |
| **Vanilla JS dashboard, no build step** | It is easy to audit and allows a strict CSP (`script-src 'self'`). All dynamic content goes through `h()`, which only creates text nodes, so it is XSS-safe by construction. |
| **Composition root** | `createContainer(config, overrides)` lets tests inject a fake Graph client, a fake AI, a silent logger and a fake clock/sleep. |

## Storage files (`DATA_DIR`)

| File | Content |
|---|---|
| `settings.json` | Dashboard-editable behaviour settings |
| `rules.json` | Reply rules (including hit counters) |
| `activity.json` | Last 1,000 processed events (capped) |
| `processed-events.json` | IDs of handled events for de-duplication |
| `bot.pid` | PID of the running process (used by the Windows scripts) |
| `legacy/` | v1 files after automatic migration |

## Scaling notes

The app is designed for one instance per business. To run several instances behind a load balancer, you would replace:

- `JsonFileStore`-based repositories with a database adapter,
- the in-memory rate limiter and per-user reply history with Redis,
- the in-process `EventBus` with Redis pub/sub for the live stream.
