# Contributing

Thanks for your interest in improving Meta Business Bot!

## Development setup

```bash
npm install
cp .env.example .env
npm run dev          # restarts on file changes (node --watch)
```

Without Meta credentials the bot runs in dry-run mode. Use the dashboard's **Playground** or `npm run webhook:test` to exercise the full pipeline locally.

## Before opening a pull request

```bash
npm run check
npm test
```

- Keep runtime dependencies minimal. The project intentionally relies on the Node.js standard library (`fetch`, `crypto`, `node:test`).
- Add or update tests for any behaviour change. Webhook payload samples live in `tests/fixtures/`.
- Update `.env.example`, the docs and `CHANGELOG.md` when you change configuration or behaviour.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).

## Code style

- ES modules, 2-space indentation (see `.editorconfig`).
- Dependencies are injected through `src/container.js`, so avoid importing singletons with side effects.
- The dashboard never uses `innerHTML` with dynamic data. Use the `h()` helper in `public/assets/js/ui.js`.
