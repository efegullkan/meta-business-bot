<div align="center">

<img src="public/assets/img/favicon.svg" width="72" alt="Meta Business Bot logo">

# Meta Business Bot

**Self-hosted auto-reply bot for Instagram & Facebook: comments and DMs, a rule engine, optional LLM replies and a secure admin dashboard.**

[![CI](https://github.com/efegullkan/meta-business-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/efegullkan/meta-business-bot/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)
![Dependencies](https://img.shields.io/badge/runtime%20deps-2-blue)
![License](https://img.shields.io/badge/license-MIT-green)

<img src="docs/images/dashboard.png" alt="Dashboard" width="900">

</div>

---

Small businesses get the same questions every day: *"How much is it?"*, *"Do you ship to…?"*, *"Are you open today?"*.
Meta Business Bot answers them **instantly and around the clock** on all four Meta surfaces. It uses rules you control, plus an optional AI fallback that only uses facts you give it, and it is careful never to spam your customers or get your account rate-limited.

## ✨ Features

| | |
|---|---|
| **4 channels** | Instagram comments, Instagram DMs, Facebook Page comments, Messenger |
| **Rule engine** | `any` / `all` / `exact` / `regex` matching, priorities, per-channel rules, multiple reply variants, `{name}` personalisation. Turkish- and accent-aware with suffix tolerance (`kargo` matches `kargom`) |
| **AI replies (optional)** | Any OpenAI-compatible API (OpenAI, Groq, OpenRouter, Hugging Face, Ollama…) or Anthropic Claude. Grounded in your business info, prompt-injection hardened, separate rules for public vs. private replies |
| **Business hours** | Time-zone aware schedule (incl. overnight shifts) with an away message for DMs |
| **Anti-spam** | Per-user cooldown, hourly cap, human-like delay, ignores its own messages/echoes, optional thread-reply suppression |
| **Reliability** | Webhook de-duplication persisted across restarts, Graph API retries with backoff, atomic file writes, graceful shutdown |
| **Security** | HMAC-SHA256 webhook signature verification, password-protected dashboard (HttpOnly signed session cookie), login rate limiting, strict CSP, no secrets in the UI |
| **Dashboard** | Live stats, reply-rule editor, **playground** to test replies safely, filterable activity feed, **live log stream** (SSE), settings, backup/restore |
| **Dry-run mode** | Run against a live account and see exactly what *would* be sent before going live |
| **Ops** | Docker + Compose, health check, JSON logs, GitHub Actions CI, optional ngrok tunnel for local development |

## 📸 Screenshots

| Reply rules | Playground |
|---|---|
| <img src="docs/images/rules.png" alt="Reply rules"> | <img src="docs/images/playground.png" alt="Playground"> |
| **Activity** | **Settings** |
| <img src="docs/images/activity.png" alt="Activity feed"> | <img src="docs/images/settings.png" alt="Settings"> |

## 🏗 How it works

```mermaid
flowchart LR
    Meta[Meta Webhooks] -->|signed POST /webhook| V{Signature<br/>valid?}
    V -- no --> R401[401]
    V -- yes --> P[Webhook parser<br/>normalise · drop echoes/own posts]
    P --> Q[Event processor]
    Q --> D{Duplicate? Disabled?<br/>Cooldown? Thread reply?}
    D -- skip --> A[(Activity log)]
    D -- ok --> E[Reply engine]
    E --> R1[1 · Matching rule]
    E --> R2[2 · Away message<br/>outside hours, DMs]
    E --> R3[3 · AI provider]
    E --> R4[4 · Fallback]
    E --> S[Meta Graph API<br/>or dry-run]
    S --> A
    A --> UI[Dashboard<br/>stats · live stream]
```

The webhook is acknowledged immediately and processed in the background, so Meta never times out and retries. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design decisions.

## 🚀 Quick start

**Requirements:** Node.js 22+ (or Docker).

```bash
git clone https://github.com/efegullkan/meta-business-bot.git
cd meta-business-bot
npm install
cp .env.example .env        # then edit the values
npm start
```

Open **http://localhost:3000** and sign in with `ADMIN_PASSWORD`.
Without Meta credentials the bot runs in **dry-run mode**, so you can try everything in the Playground right away.

Simulate a real, signed webhook from another terminal:

```bash
npm run webhook:test                                   # Instagram comment
npm run webhook:test -- messenger-message
npm run webhook:test -- instagram-dm --text "Do you ship to Berlin?"
```

### Docker

```bash
cp .env.example .env   # set NODE_ENV=production values (see below)
docker compose up -d --build
```

Data (rules, settings, activity) is stored in the `bot-data` volume. The container runs as a non-root user and has a health check.

### Windows

Double-click `scripts\windows\start.bat` to run the bot in the background (logs in `data\logs\bot.log`), and `scripts\windows\stop.bat` to stop it. The stop script only kills the bot's own process.

## 🔧 Configuration

All configuration comes from environment variables (`.env`). The app validates them at startup and refuses to start in production if anything important is missing.

| Variable | Required | Description |
|---|---|---|
| `ADMIN_PASSWORD` | prod | Dashboard password (≥ 10 chars in production). A temporary one is generated in development |
| `SESSION_SECRET` | prod | Secret used to sign session cookies |
| `META_PAGE_ACCESS_TOKEN` | for live replies | Page access token (preferably a non-expiring System User token) |
| `META_PAGE_ID` | for live replies | Facebook Page ID |
| `META_IG_ACCOUNT_ID` | for Instagram | Instagram professional account ID linked to the Page |
| `META_APP_SECRET` | prod | App secret, used to verify webhook signatures and add `appsecret_proof` |
| `META_VERIFY_TOKEN` | prod | Any random string; must match the value entered in the Meta webhook settings |
| `META_GRAPH_VERSION` | – | Graph API version, default `v24.0` |
| `AI_PROVIDER` | – | `none` (default), `openai` (any OpenAI-compatible API) or `anthropic` |
| `AI_MODEL` / `AI_API_KEY` / `AI_BASE_URL` | with AI | Model name, key, and base URL for non-OpenAI compatible endpoints |
| `TUNNEL` / `NGROK_AUTHTOKEN` | – | `TUNNEL=ngrok` exposes your local bot to Meta during development |
| `PUBLIC_URL` | – | Public base URL when deployed (shown in the dashboard) |
| `PORT`, `HOST`, `LOG_LEVEL`, `LOG_FORMAT`, `DATA_DIR`, `TRUST_PROXY`, `COOKIE_SECURE` | – | See [.env.example](.env.example) |

Behaviour (channels, delays, cooldowns, fallbacks, business hours, AI persona) is configured **in the dashboard**, not in `.env`.

👉 **Connecting a real Page/Instagram account:** step-by-step guide in [docs/META_SETUP.md](docs/META_SETUP.md).

## 🧪 Testing

```bash
npm test              # 57 unit + integration tests (node:test, no extra deps)
npm run check         # syntax check of every source file
npm run test:coverage # with coverage report
```

Integration tests boot the real Express app on a random port with isolated storage and a fake Graph API client. They cover signature verification, Meta retries/de-duplication, echo loops, auth, validation and the full reply pipeline.

## 📁 Project structure

```
├── src/
│   ├── index.js              # entry point: config → container → HTTP server, graceful shutdown
│   ├── app.js                # Express app factory (pure, used by tests)
│   ├── container.js          # composition root / dependency injection
│   ├── config/env.js         # env parsing & validation (fail fast)
│   ├── core/                 # logger, errors, event bus, schema validation
│   ├── domain/               # channels, settings/rule schemas, default rules
│   ├── services/
│   │   ├── meta/             # Graph API client, Send API, webhook parser
│   │   ├── ai/               # OpenAI-compatible & Anthropic providers, prompt builder
│   │   ├── rules/            # text normaliser & rule matcher
│   │   ├── schedule/         # business hours
│   │   ├── replyEngine.js    # decides WHAT to reply
│   │   ├── eventProcessor.js # decides WHETHER/WHEN to reply, sends, logs
│   │   └── authService.js    # signed session tokens
│   ├── storage/              # atomic JSON stores, repositories, v1 → v2 migration
│   ├── http/                 # middleware (auth, signature, rate limit, CSP) & routes
│   └── integrations/tunnel.js
├── public/                   # dashboard (vanilla JS ES modules, no build step)
├── tests/                    # unit + integration tests and Meta webhook fixtures
├── scripts/                  # test-webhook sender, syntax check, Windows start/stop
├── docs/                     # architecture, Meta setup, API reference
├── Dockerfile · docker-compose.yml
└── .github/                  # CI, Dependabot, issue/PR templates
```

## 📚 Documentation

- [Architecture & design decisions](docs/ARCHITECTURE.md)
- [Meta / Instagram setup guide](docs/META_SETUP.md)
- [REST API reference](docs/API.md)
- [Türkçe kurulum rehberi](docs/README.tr.md)

## 🗺 Roadmap

- [ ] SQLite/PostgreSQL storage adapter for multi-instance deployments
- [ ] Private replies to comments (DM the commenter)
- [ ] Human hand-over: pause the bot per conversation when an agent replies
- [ ] WhatsApp Business Cloud API channel
- [ ] Multi-user dashboard with roles

## 🤝 Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: see [SECURITY.md](SECURITY.md).

## 📄 License

[MIT](LICENSE) © Efe Gülkan
