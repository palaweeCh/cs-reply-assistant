# CS Reply Assistant (portfolio demo)

Reply assistant for the customer-service staff of a fictional online shop ("ใบเตยช็อป", about 100 products):
the agent picks the shopper's order (or none), pastes the shopper's message and gets a customer-ready Thai
reply grounded in the shop's policies, products, FAQ, approved past chats and that order's data.
Read `docs/ARCHITECTURE.md` first, then `docs/API.md` and `docs/DATA_FORMAT.md`.
The API contract is `shared/src/index.ts`; do not change a type there without updating `docs/API.md`
and both server and web.

`server/` and `web/` are independent npm projects (own `package.json` and lockfile; no workspaces).
Both import the shared types through the path alias `@cs/shared` → `../shared/src/index.ts`
(tsconfig `paths` + the bundler/vitest alias).

## Rules

- All data is fictional. Never add a real company, person, phone number or id.
- User-facing text (answers, error messages, UI) is Thai. Code, comments and docs are English.
- Order scoping: shared knowledge + the chosen order only; another order's data must never reach a reply.
  See ARCHITECTURE.md › Order scoping.
- Personal data is redacted before it is stored, logged, or sent to an LLM.
- Every question in data/ (FAQ, suggested, eval, chats) is a shopper's message to the shop's chat. No
  shop-internal questions ("ต้องส่งต่อเรื่องให้ใคร"); knowledge is written as customer-facing facts, never as CS
  instructions (docs/DESIGN.md › 2.1). Internal routing lives only in company.json escalation.
- The reply is customer-ready (ARCHITECTURE.md › Reply style); CS-only text goes in `cs_note`. Bump
  `ANSWER_FORMAT_VERSION` whenever reply text changes shape or the rules that choose it change.
- Backend rulebook: `~/.claude/skills/backend-dev/RULES.md` (universal). No project additions yet.
- `data/pii-holdout/cases-v5.json` is the final blind set (measured 2026-10-28): do not tune rules on it;
  v1–v4 are dev sets. Any further redactor change must be measured on a new blind set v6, written by an
  agent that never reads server/src/pii (see docs/PII_RESULTS.md).
- `data/eval/questions.json` is the answer DEV set. `data/eval/holdout-v1.json` is a blind answer set written by
  an agent that never reads server/src: whoever changes answer, search or retrieval rules never opens it; it is
  measured only with `npm --prefix server run eval -- --file holdout-v1.json`.
- A local tooling hook blocks creating files whose name contains "report".

## Local setup

Postgres 17 + pgvector runs from this repo's own data dir on port 54329 (trust auth, user `postgres`):

```bash
PGBIN=/Applications/ServBay/package/postgresql/17/17.10/bin
$PGBIN/pg_ctl -D .local/pgdata -l .local/pg.log -o "-p 54329 -k /tmp -c listen_addresses=127.0.0.1" start
# databases: cs_dev (app), cs_test (tests)
```

Embedding models are cached in `.model-cache/` (`Xenova/multilingual-e5-small`, `Xenova/bge-m3`).

## Commands

```bash
npm run install:all              # installs server/ and web/
npm --prefix server run db:migrate   # apply migrations to DATABASE_URL
npm --prefix server run seed         # load data/ → redact → summarize chats → index
npm --prefix server run eval         # run the eval set, store a run
npm --prefix server run eval:compare # retrieval-only runs for every mode × embedder → docs/EVAL_RESULTS.md
npm --prefix server run warm-cache   # pre-answer suggested questions (needs ANTHROPIC_API_KEY)
npm --prefix server run dev          # API on :4000
npm --prefix web run dev             # web on :5173, proxies /api to :4000
npm --prefix server test             # vitest, uses TEST_DATABASE_URL
npm --prefix web test
npm --prefix web run test:e2e        # Playwright vs the mock build; E2E_BASE_URL=<url> for a real server
npm run typecheck                    # server + web (both include shared/)
npx --prefix server tsx data/scripts/measure-pii-holdout.ts --file cases-v5.json   # PII blind set
npx --prefix server tsx web/scripts/mirror-shop-data.ts   # regenerate the web mock from data/ (after any data change)
docker compose up -d --build         # full stack; see docs/DEPLOY.md
```
