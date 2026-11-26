# CS Reply Assistant

> ผู้ช่วยตอบลูกค้าสำหรับทีม Customer Service — วางข้อความที่ลูกค้าแจ้งปัญหาเข้ามา ได้ข้อความตอบกลับที่ส่งให้ลูกค้าได้ทันที
> พร้อมหลักฐานที่ตรวจแล้ว และถ้าไม่มีข้อมูล ระบบจะไม่เดา · เอกสารออกแบบภาษาไทย: [docs/DESIGN.md](docs/DESIGN.md)

A retrieval-augmented reply assistant for the customer-service team of a (fictional) Thai HR & payroll
SaaS. A customer office reports a problem ("แอปขึ้น E-701 เข้าไม่ได้ค่ะ", "ธนาคารไม่รับไฟล์โอนเงินเดือน",
"ใบกำกับภาษีชื่อบริษัทผิด"). The CS agent picks that office, pastes the message, and gets a polite Thai reply
they can send as is — built only from that office's settings and the shared knowledge base, with every
cited quote checked against its source on the server. A ค่ะ/ครับ switch and a copy button make it ready to
send. When the knowledge base has no answer, the agent gets a holding reply for the customer and a
CS-only note naming the team to ask.

**All data is fictional** — the company "มะลิซอฟต์", its product "มะลิ HR", four customer offices, a
63-section manual, 126 customer FAQs written in the customer's own voice, and 150 past support chats with
planted personal data.

![Reply page: a customer-ready reply in the office's own settings, with a ค่ะ/ครับ switch, a copy button and a verified quote](docs/images/ask-answer.png)

| Holding reply + CS-only note instead of a guess | Chat → Q&A review queue | Eval dashboard |
|---|---|---|
| ![not found](docs/images/ask-not-found.png) | ![review](docs/images/review-detail.png) | ![eval](docs/images/eval-dark.png) |

## What is interesting here

| | |
|---|---|
| **Per-office isolation** | Every search goes through one scope condition (shared + chosen office only). Integration tests plant a fact in office B and prove office A can never retrieve it, in every search mode. Each office's settings are structured data rendered to text and always injected, never searched. |
| **Replies a CS agent can send as is** | Claude Sonnet 5.5 writes the reply to the customer: polite spoken Thai, no greeting, numbered steps with exact menu paths, no mention of sources or internal channels, CS-only rules rephrased as customer-facing policy. The eval checks every reply with deterministic rules (polite particle in the canonical ค่ะ/คะ form, no source ids, no internal markers, at most 700 characters). |
| **Replies that cannot invent sources** | The model returns structured output with an exact quote per citation. The server checks every quote is really in the cited source; an "answered" result with no verified quote is downgraded to "not found", which sends a fixed holding reply plus a CS-only escalation note. |
| **Thai hybrid retrieval, chosen by measurement** | Thai has no spaces, so keyword search segments with `Intl.Segmenter('th')` into a Postgres `tsvector`; vector search uses local ONNX embeddings in pgvector; both are fused with Reciprocal Rank Fusion. An eval set compared keyword / vector / hybrid × two embedders before picking the default. |
| **Personal data, measured honestly** | A rule-based redactor runs before anything is stored, logged, searched or sent to an LLM. It is measured against planted ground truth **and** blind holdout sets written by a separate agent — including the numbers that are not flattering ([docs/PII_RESULTS.md](docs/PII_RESULTS.md)). |
| **Human in the loop** | Old chats are redacted, summarized into Q&A candidates (Claude Haiku 5.5), and only become knowledge after a reviewer approves them — scoped to the chat's own office. |
| **Safe to put on the public internet** | Per-visitor and site daily limits, a monthly LLM budget split into daily slices with concurrent-safe budget holds, burst limits, IPv6 /64 visitor identity, input normalization against invisible-character tricks, CSP, and a read-only admin area. |

## Results

Evaluation set: 73 questions, every one written as a message a customer sends, in 8 categories (usage
how-to, problems that depend on the office's own settings, FAQ, billing & service, chat-only knowledge,
not-found, cross-office traps, messages containing personal data). Full tables:
[docs/EVAL_RESULTS.md](docs/EVAL_RESULTS.md).

**Retrieval** (63 scored items; office sections excluded because they are always injected):

| mode | embedder | recall@5 | recall@10 | MRR |
|---|---|---|---|---|
| keyword | — | 0.750 | 0.872 | 0.709 |
| vector | multilingual-e5-small | 0.794 | 0.900 | 0.819 |
| vector | bge-m3 | 0.850 | 0.922 | 0.841 |
| hybrid | multilingual-e5-small | 0.856 | 0.903 | 0.833 |
| **hybrid (default)** | **bge-m3** | **0.862** | **0.923** | **0.879** |

Hybrid · bge-m3 has the best recall@5 (what the answer model sees) and the best MRR.

**Replies** with the offline `extractive` baseline (no API key; it copies the best-matching sentences
into a fixed polite template, so it is a floor, not the product): 56/73 items pass — answer accuracy 0.77,
correct "not found" 0.78, **leakage across offices 0%, citations verified 100%, replies passing the
customer-ready checks 100%**. By category: FAQ 8/8, office settings 15/16, chat-only knowledge 7/8,
billing & service 6/8, personal data in the message 5/6, not-found 7/9, manual 6/12, cross-office traps 2/6
(never leaking, but the baseline cannot phrase "your office does not use that feature"). The same eval on
the Docker build scored 57/73 (ONNX float differences between macOS and Linux move one ranking). Claude
Sonnet 5.5 results are recorded by `npm --prefix server run eval` once a key is set, and appear on the eval
page next to the baseline.

**Personal-data redaction** (rule-based, measured on blind holdout sets written by a separate agent):

| final blind set (v3) | recall | false positives |
|---|---|---|
| standard forms | 87/88 (98.9%) | |
| hard forms (bare names, unusual separators, obfuscated emails) | 68/97 (70.1%) | |
| **overall** | **155/185 (83.8%)** | 2 in 40 decoy sentences |

Precision guard: the redactor must make **zero** redactions across every text known to hold no personal
data (the whole manual, all FAQs, office sections, suggested and eval questions — 310 texts after the
customer-voice rewrite). A final review found 22 false redactions there; the shipped version has 0, at the
cost of 2 hard names on v3 (82.7% overall). On the regenerated seeded chats it removes 531/531 planted
values with 2 false positives (ordinary words after a title, listed in
[docs/PII_RESULTS.md](docs/PII_RESULTS.md)).

Numbers (ids, phones, accounts) are nearly solved; Thai names with no title or cue stay at about 50%,
which is the case for adding an NER or LLM layer. The full history, including the earlier blind sets
at 74% and 76%, is in [docs/PII_RESULTS.md](docs/PII_RESULTS.md).

## Architecture

```mermaid
flowchart LR
  W[React web] -->|/api| A[Express API]
  A --> R[clean + redact PII]
  R --> C{answer cache}
  C -->|miss| L[limits + budget hold]
  L --> S[scoped hybrid search<br/>Thai tsvector + pgvector, RRF]
  S --> M[Claude Sonnet 5.5<br/>customer reply + quotes]
  M --> V[verify quotes<br/>not found → holding reply + CS note]
  V --> Q[(query log, redacted)]
  S --- P[(PostgreSQL + pgvector)]
  I[ingest: manual, FAQ, offices,<br/>chats → redact → Haiku summary → review] --> P
```

Details: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · API: [docs/API.md](docs/API.md) ·
data format: [docs/DATA_FORMAT.md](docs/DATA_FORMAT.md) · deploy: [docs/DEPLOY.md](docs/DEPLOY.md)

## Stack

TypeScript everywhere. **API:** Node 22, Express 5, zod, pino, `pg` with hand-written SQL.
**Data:** PostgreSQL 17 + pgvector (HNSW partial index per embedder). **Embeddings:** `bge-m3` and
`multilingual-e5-small` via `@huggingface/transformers` (local ONNX, no per-call cost). **LLM:**
`@anthropic-ai/sdk` — Claude Sonnet 5.5 for answers, Claude Haiku 5.5 for chat summaries, server-side
refusal fallback. **Web:** React 19, Vite, TanStack Query, React Router, Tailwind CSS v4.
**Tests:** vitest + supertest against a real Postgres, Testing Library, Playwright.
**Deploy:** Docker Compose (Postgres, API, Caddy with automatic HTTPS).

## Run locally

Requirements: Node 22, PostgreSQL 17 with pgvector (or Docker).

```bash
# Option A: everything in Docker (HTTP on :8080)
cp deploy/.env.example .env      # set POSTGRES_PASSWORD, ADMIN_TOKEN, IP_HASH_SALT; SITE_ADDRESS=:80; HTTP_PORT=8080
docker compose up -d --build
docker compose exec server node dist/seed.js
open http://localhost:8080

# Option B: dev servers
npm run install:all
cp server/.env.example server/.env       # point DATABASE_URL at your Postgres
npm --prefix server run seed             # migrate + load data/ + redact + summarize + index (~45 s)
npm --prefix server run dev              # API on :4000
npm --prefix web run dev                 # web on :5173
```

Without `ANTHROPIC_API_KEY` everything runs offline with the `extractive` answer mode.

## Tests

```bash
npm --prefix server test        # unit + integration against a real Postgres
npm --prefix web test           # components and pages
npm --prefix web run test:e2e   # Playwright against the mock build; E2E_BASE_URL=… for a real server
npm --prefix server run eval    # the 64-question eval, stored and shown on the eval page
```

## Project layout

```
shared/   API types used by both sides (the contract)
server/   API, ingest, search, redaction, LLM, limits, eval
web/      React app (reply page, read-only admin, eval dashboard, about page)
data/     fictional knowledge base, chats, eval set, PII holdout sets, generators and validators
deploy/   Dockerfiles and Caddyfile
docs/     design (Thai), architecture, API, data format, deploy, results
```

## Limitations and next steps

- Claude has not been called live in this repository's test runs (no API key on the build machine);
  the Claude path is covered by tests with an injected fake client. Run `npm run eval` with a key to
  record real answer metrics.
- Bare Thai names without any title or cue are the redactor's weak spot; the proposed next layer is a
  Thai NER model or a Haiku span-marking pass ([docs/PII_RESULTS.md](docs/PII_RESULTS.md)).
- Next phase (proposal): a LINE Official Account where customers ask directly, bound to their own
  office, with low-confidence answers handed to a CS agent.
