# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [2.0.0] — 2026-12-09

Complete rewrite with a layered architecture.

### Added
- Facebook Page comment support (`feed` webhook), alongside Instagram comments, Instagram DMs and Messenger.
- Rule engine with `any` / `all` / `exact` / `regex` matching, priorities, per-channel rules, reply variants and `{name}` placeholders. Matching ignores accents and Turkish characters and tolerates word suffixes.
- Optional AI replies through any OpenAI-compatible API or Anthropic, grounded in business information, with prompt-injection hardening.
- Business hours with time zones, overnight shifts and an away message.
- Anti-spam controls: per-user cooldown, hourly cap, reply delay, and suppression of replies inside comment threads.
- Webhook signature verification (`X-Hub-Signature-256`) and `appsecret_proof` on Graph API calls.
- Password-protected dashboard with signed HttpOnly session cookies, login rate limiting and a strict Content Security Policy.
- New dashboard pages: statistics, rules editor, playground, activity feed, live logs (SSE), settings, backup/restore.
- Dry-run mode.
- Persistent webhook de-duplication, Graph API retries, atomic JSON storage and graceful shutdown.
- Automatic migration of v1 data (`data/settings.txt`, `data/responses.txt`).
- 57 unit and integration tests, GitHub Actions CI, Dockerfile, docker-compose and a signed test-webhook script.

### Fixed
- `.env` was never loaded in v1.
- v1 polling replied to the same comments and messages every 30 seconds.
- v1 replied to its own echoed messages, which could cause reply loops.
- v1 had no authentication on the dashboard API and an XSS vulnerability in the panel.
- Keyword matching produced false positives (for example, "ne zaman açıksınız" matched a shipping rule).

### Removed
- The polling loop. The bot now relies on webhooks only.
- The deprecated Hugging Face Inference API and the Instagram Basic Display API.
- The `axios`, `cors`, `body-parser`, `fs-extra` and `nodemon` dependencies.

## [1.0.0] — 2026-01-26

- Initial prototype.
