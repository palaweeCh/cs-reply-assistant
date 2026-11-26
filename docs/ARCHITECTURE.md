# Architecture

A reply assistant for the customer-service (CS) staff of a fictional Thai online shop. A CS agent may
pick the shopper's order, pastes in the shopper's message, and gets a reply to send as is, with the exact
sources it came from: the shop's policies, FAQ, product catalog, approved past chats and the chosen order.
If none of them answers, the agent gets a holding reply for the shopper and a CS-only note on whom to ask,
instead of a guess.

```
            ┌──────────── web (React + Vite) ────────────┐
            │ Ask page · Admin (read-only for visitors)   │
            └───────────────┬─────────────────────────────┘
                            │ /api (JSON)
┌───────────────────────────▼──────────────────────────────────────────┐
│ server (Express 5 + TypeScript)                                       │
│                                                                       │
│  http ─► usage (rate limit, budget) ─► answer service                 │
│                                         │                             │
│        pii.redact(question) ◄───────────┤                             │
│        answer cache ◄───────────────────┤                             │
│        search.hybrid(order scope) ◄─────┤  keyword (Thai segmented    │
│                                         │  tsvector) + vector (pgvector)│
│        orders.renderOrderSections ◄─────┤  fused with RRF              │
│        llm.answer (Claude Sonnet 5.5 │ extractive fallback)           │
│        citations.verify ◄───────────────┘                             │
│                                                                       │
│  ingest: policies/faq/products/orders/chats ─► chunk ─► embed ─► PG   │
│  chats: redact ─► summarize to Q&A (Claude Haiku 5.5 │ heuristic)     │
│         ─► candidate ─► human approve ─► indexed as `chat` document   │
│  eval: questions.json ─► retrieval + answer metrics ─► eval_runs      │
└───────────────────────────┬──────────────────────────────────────────┘
                            │
                 PostgreSQL 17 + pgvector 0.8
```

## Stack

| Part | Choice |
|---|---|
| Runtime | Node.js 22, TypeScript (ESM, strict) |
| HTTP | Express 5, zod for validation, pino for logs |
| DB | PostgreSQL 17 + pgvector, `pg` with hand-written SQL, numbered `.sql` migrations |
| Embeddings | Local ONNX models through `@huggingface/transformers` (no API key, no per-call cost): `Xenova/multilingual-e5-small` (384 dims) and `Xenova/bge-m3` (1024 dims). The eval picks the default. |
| Thai keyword search | `Intl.Segmenter('th')` word segmentation, stored as space-joined tokens, indexed with `to_tsvector('simple', …)` + GIN |
| Answer model | Claude Sonnet 5.5 (`claude-sonnet-5-5`) via `@anthropic-ai/sdk`, structured output (zod) |
| Light model | Claude Haiku 5.5 (`claude-haiku-5-5`): summarize old chats into Q&A |
| Offline fallback | `extractive` provider: picks sentences from the top sources. Used when `ANTHROPIC_API_KEY` is unset, and in tests |
| Web | React 19 + Vite + TypeScript, TanStack Query, React Router, Tailwind CSS v4 |
| Tests | vitest + supertest against a real Postgres (`cs_test`); Playwright smoke test for the web |

## Repository layout

```
shared/src/index.ts        API types used by server and web (the contract), imported as `@cs/shared`
server/src/
  config/env.ts            zod-validated environment
  db/                      pool, transaction helper, migrate runner, migrations/*.sql
  orders/                  order schema, repository, renderOrderSections (order → Thai text sections), Thai dates
  products/                catalog schema and product → Thai text document
  documents/               documents + chunks repository
  ingest/                  loaders for policies (manual/), FAQ, products, orders; chunker, indexer (embed + upsert)
  embeddings/              Embedder interface, local transformers.js implementations, registry
  search/                  thai tokenizer, keyword search, vector search, hybrid (RRF), scope filter
  pii/                     rule-based redactor (Thai names with titles, phones, national id w/ checksum,
                           email, bank account, street address) + measured report
  llm/                     AnswerModel + ChatSummarizer interfaces; anthropic + extractive implementations
  answer/                  answer service: cache, prompt, structured output, citation verification
  chats/                   chat import, summarization to candidates, review (approve/reject), case details
  usage/                   per-visitor and site daily limits, monthly budget, cost from token usage
  eval/                    eval runner + metrics, persisted runs
  http/                    app factory, routes per subject, error handler, auth middleware
  scripts/                 migrate.ts, seed.ts, eval.ts (CLI entry points)
server/test/               unit + integration tests
web/src/                   pages, components, api client
data/                      fictional knowledge base (see docs/DATA_FORMAT.md)
```

## Database

All ids are `uuid` (`gen_random_uuid()`), except orders, which use their order number from the data.
Timestamps are `timestamptz`.

| table | purpose |
|---|---|
| `orders` | id (order number), channel, status, ordered_at, details `jsonb` (items with product names, discounts, shipping, payment, timeline, notes) — no personal data |
| `documents` | id, source_ref (unique), source_type (`manual`/`faq`/`product`/`order`/`chat`), order_id (set only for order sections), title, content, content_hash, updated_at |
| `chunks` | id, document_id, order_id (copied from document for filtering), chunk_index, content, search_tokens (segmented text), search_tsv `tsvector` generated, GIN index |
| `chunk_embeddings` | chunk_id, embedder (e.g. `e5-small`), embedding `vector` — HNSW partial index per embedder with a dimension cast |
| `chats` | id (chat_id from data), channel (`website`/`line`/`marketplace`), started_at, transcript `jsonb` (**redacted**), redactions `jsonb` |
| `qa_candidates` | id, chat_id, channel, question, answer, status, review_note, reviewed_at |
| `query_logs` | id, visitor_hash, order_id, question (**redacted**), status, answer, sources `jsonb`, cached, model, input_tokens, output_tokens, cost_usd, latency_ms, created_at |
| `feedback` | query_log_id (pk), rating, comment, updated_at |
| `usage_daily` | day (Bangkok date), visitor_hash, count — atomic upsert with a limit check |
| `answer_cache` | cache_key (pk), response `jsonb`, index_version, created_at |
| `app_state` | key/value, holds `index_version` |
| `eval_runs` | id, label, embedder, search_mode, answer_model, question_count, metrics `jsonb`, items `jsonb` (questions and answers stored redacted), duration_ms |
| `pii_report` | single row `jsonb` written by the seed |

Raw chat text with personal data is never written to the database: chats are redacted in memory first.

Migration `004_shop_orders.sql` moved the schema from HR offices to the shop. It works on a fresh
database and on an existing one: it empties every table derived from `data/` (documents, chunks, chats,
candidates, answer cache, eval runs, PII report; the seed reloads them) and keeps query logs, feedback,
usage counters and budget holds, which carry spend history.

## Order scoping (the rule that must never break)

Another shopper's order must never reach a reply. Knowledge is shared (policies, FAQ, products, approved
chats) plus the chosen order only.

- Order sections are never searched: when an order is chosen, its six rendered sections (`summary`,
  `items`, `payment`, `shipping`, `timeline`, `notes`) are always added to the answer context in full, as
  a live read of the shop's order system would be. The scope condition excludes `source_type = 'order'`
  from every search mode, and the seed gives order sections no vectors. They stay indexed so the admin
  pages can list them.
- Every retrieval query still filters `chunks.order_id IS NULL OR chunks.order_id = $order` (one place:
  `search/scope.ts`), so even a searchable document tied to order B is never returned for order A or for a
  general question. Integration tests plant such a fact for order B and prove it in every search mode.
- The answer prompt forbids anything about another order, and the eval fails a reply that contains any
  order number other than the chosen order's (`leaked_value: <number>`).
- Past chats are shared knowledge, so their summaries must be general: see Chats.

Order totals are computed by the server, never read from the data: items − discounts (capped at the
items' price) + shipping fee + remote-area surcharge + payment fee (e.g. COD).

## Chats

Past shopper chats (website, LINE, marketplace) are redacted in memory, summarized into one Q&A
candidate (Claude Haiku 5.5, or the offline extractive summarizer) and become shared `chat` knowledge only
after review. A summary must not carry one case's details into another shopper's reply:

- The Haiku prompt asks for a general question and answer without this case's order number, tracking
  number, dates, amounts paid or refunded, or side remarks.
- The extractive summarizer drops every sentence that held redacted personal data (a placeholder such
  as [ชื่อ] or [เลขบัตรประชาชน]: stripping it would leave a broken sentence about one shopper), and every
  sentence with a case detail (`chats/case-details.ts`: the shop's
  order-number pattern, the carriers' tracking formats, case dates such as "20 ต.ค." or "วันที่ 23", case
  amounts such as "ยอดโอน 1,290 บาท", side remarks such as "อีกเรื่อง …"). Policy facts ("ค่าส่ง 40 บาท",
  "คืนได้ภายใน 7 วัน") are kept.
- The seed's simulated reviewer stands in for the human reviewer, who reads every candidate before it
  becomes knowledge. It approves a good chat's candidate only when it is clean, and rejects with a Thai
  review note:
  - "มีข้อมูลส่วนตัวหลงเหลือ" when the question or answer still holds any personal data planted in that
    chat (`_ground_truth.pii`: a name by any of its parts, an address by its text or any of its numbers).
    This is defense in depth for what the redactor misses; the redactor alone owns how names are found.
  - "ยังมีรายละเอียดเฉพาะของเคสนั้น …" when it still has a case detail above, or any value the ground
    truth lists for that case (`case_values`, `order_refs`).

## Retrieval

1. Normalize the redacted question (NFC, collapse spaces).
2. Keyword: segment with `Intl.Segmenter('th', {granularity:'word'})`, drop Thai stop words (question
   words, particles, and chat filler such as สวัสดี / รบกวน / ขอบคุณ around a shopper's message) and 1-char
   tokens, query `search_tsv @@ to_tsquery('simple', t1 | t2 | …)` ranked by `ts_rank_cd`, top 20.
3. Vector: embed the question with the active embedder (`query: ` prefix for e5), cosine distance via
   pgvector, top 20.
4. Fuse with Reciprocal Rank Fusion (k = 60), dedupe by chunk, keep top `RETRIEVAL_TOP_K` (8).
5. Group to documents for citations (`source_ref`), keep the chunk text as `snippet`.

`SEARCH_MODE` (`hybrid` | `vector` | `keyword`) and `EMBEDDER` switch the strategy; the eval compares them.

## Answering

- Context = the chosen order's sections (if any) + top chunks, each with an id like `[S3]` and its
  source_ref.
- The system prompt is built once per deploy from the shop's name (`company.json` → `name`), so it is the
  same text for every request and is cached.
- The model returns `{ status, answer, citations: [{ source_id, quote }] }` through structured output;
  `answer` is the reply to the shopper (see Reply style). The system prompt says: answer only from the
  sources; if the sources do not answer the question, return `not_found`; never use outside knowledge;
  an order fact overrides a general policy; never state anything about another order.
- The server verifies each quote is a substring of the cited source (whitespace-insensitive). Unverified
  citations are kept but flagged; an `answered` result with no verified citation becomes `not_found`.
- `not_found` (and refusals) return a pair: `answer` is a fixed holding reply for the shopper, and
  `cs_note` names who to ask (`company.json` → `escalation`). `cs_note` is computed from the status when
  responding, so cached answers carry the current note; it is `null` when answered.
- The offline `extractive` provider quotes the 1–3 best-matching source sentences, with no opening (the
  agent is mid-conversation) and a fixed closing ("… หากยังติดปัญหาตรงไหน แจ้งกลับมาได้เลยนะคะ"), drops trailing sentences to stay
  within 700 characters, and never quotes a sentence with an internal or source marker. Quoted sentences
  are put in the canonical voice (chat answers by male agents say ครับ): ครับ becomes คะ after a question
  word or before "?", ค่ะ elsewhere, นะครับ becomes นะคะ, ดิฉัน becomes ทางร้าน, and ผม becomes ทางร้าน only in
  a sentence marked with ครับ (ผม also means "hair"). Citations keep the exact source text.
  The lines of an order section or a product are short facts about what the title names, so the title's
  words count toward each line: "ค่าจัดส่งของคำสั่งซื้อนี้" matches the order's "ค่าจัดส่ง: 40 บาท", and an
  order line ranks above a shared sentence covering up to `ORDER_FACT_BOOST` (0.2) more of the question.
  A sentence must also share at least one topic word with the question, not only value words such as
  ค่า, บาท, วัน, เดือน, ชั่วโมง, นาที, เท่า (`NON_TOPIC_TOKENS`): "ค่าส่งต่างประเทศกี่บาท" is not answered with
  another fee that happens to contain ค่า and บาท.
  A size or code the shopper names (L, 2XL, A4) counts as a question word even when it is one letter long,
  which the tokenizer would drop, and when a qualifying sentence names it, only such sentences are quoted:
  "มีเสื้อขนาด L มั้ย" is answered with a size line that has L, never a sentence about sizes M and S.
  A one-letter code weighs like a word in every document (`ONE_LETTER_CODE_WEIGHT`), never more than the
  topic words, so "มีเสื้อสูทไซซ์ L ไหม" (a product the shop does not sell) stays `not_found`.
- The answer cache key starts with `ANSWER_FORMAT_VERSION` (answer-service.ts). It is bumped whenever the
  answer text changes shape or the rules that choose it change, so an answer cached under older rules is
  never served.
- Sonnet requests send `fallbacks: "default"` (beta `server-side-fallback-2026-07-01`) and handle
  `stop_reason: "refusal"`. Effort `low` keeps latency and cost down.
- Cost per call is computed from `usage` and the model's price, stored in `query_logs.cost_usd`.

## Reply style

`AskResponse.answer` is what the CS agent sends to the shopper, so the prompt asks for: polite spoken
Thai addressed to the shopper ("คุณ" or "ลูกค้า", never a name); polite particles only in the ค่ะ / คะ form
(the web switches them to ครับ for agents who need it); no greeting, sign-off or first-person pronoun
("ทางร้าน" for the shop); 1–5 short sentences, steps as a numbered list with exact menu or button names; no
mention of sources, internal channels, other shoppers or other orders; a rule that limits the shop's staff
phrased as shop policy ("เพื่อความปลอดภัย ทางร้านไม่ขอรหัส OTP ของลูกค้าทุกกรณีค่ะ"); no promised action or
timeline the sources do not state.

The eval checks every answered item's reply with deterministic rules (`server/src/llm/reply-style.ts`):

| check | fails when the reply |
|---|---|
| `no_polite_particle` | contains none of ค่ะ / คะ / ครับ |
| `wrong_particle` | contains ครับ: replies use the canonical ค่ะ / คะ form, which only the web converts to ครับ |
| `source_marker` | contains a source id (`S1`, `[S2]`, `[1]`) or the words "ฐานความรู้" / "แหล่งข้อมูล" |
| `internal_marker` | contains "Slack", "#cs-", or a priority code P1 / P2 / P3 as a token of its own (naming a team the shop publishes is fine) |
| `too_long` | is over 700 characters |

A failed check adds the failure code `reply_style: <check>`, and the item fails even when its facts are
right. `reply_style_rate` is the share of answered items whose reply passed every check; it is `null` for
runs stored before the check existed. The fixed not_found holding reply is not checked. The checks catch
text that cannot be sent as is; they do not judge tone or correctness.

## Limits and cost

| env | default | meaning |
|---|---|---|
| `ASK_LIMIT_PER_VISITOR_PER_DAY` | 20 | new (uncached) questions per visitor per Bangkok day |
| `ASK_CACHED_LIMIT_PER_VISITOR_PER_DAY` | 100 | cached answers per visitor per Bangkok day |
| `ASK_LIMIT_SITE_PER_DAY` | 100 | new questions for the whole site per day |
| `MONTHLY_BUDGET_USD` | 10 | LLM spend per Bangkok month; above it only cached answers are served |
| `BURST_LIMIT_PER_MINUTE` | 60 | requests per visitor per minute on all `/api` routes (in memory, single instance) |
| `ASK_BURST_LIMIT_PER_MINUTE` | 10 | `POST /api/ask` per visitor per minute |

How the limits fit together:

- **Visitor identity** = `sha256(IP_HASH_SALT + ip)`, where an IPv6 address is reduced to its /64 prefix
  (one home connection owns a whole /64) and an IPv4-mapped address counts as IPv4.
- **Budget holds.** Every accepted uncached question inserts a `budget_holds` row with its worst-case
  cost (8,000 input + 2,000 output tokens, about $0.036 on Sonnet 5.5) under an advisory lock. The monthly check and the **daily slice**
  (monthly budget ÷ days in the month) both count logged spend plus active holds, so concurrent requests
  cannot overshoot. The hold ends when the real cost is logged, or after 10 minutes. A free answer model
  (the offline `extractive` provider) skips the budget checks and takes no hold.
- **Billed failures.** If the model was reached and billed but its output cannot be used, the cost is
  logged and the question stays counted; quota is returned only when the model was never reached. A
  timeout counts as possibly billed and is logged at the hold estimate. Failed rows count toward cost but
  not toward question counts or the not-found rate in admin stats.
- **Pricing.** Cost comes from one price table per model. An answer served by a model missing from the
  table (for example a refusal fallback) is priced at the table's highest rates, never at zero.
- **Cache hits** use their own cap. A repeat hit by the same visitor on the same day reuses the earlier
  query log row (a unique index per visitor, cache key and Bangkok day enforces it), so stats cannot be
  inflated by replaying a cached question.
- `npm run warm-cache` answers every suggested question once (real spend, logged) so demo clicks on
  suggested questions are free cache hits afterwards. Its spend counts against the month but not
  against the day's slice, so warming the cache on deploy day does not lock visitors out.

## Input cleaning

Every text that enters the system (questions, feedback comments, review notes, chat import) goes through
`cleanInput` before redaction: strip invisible format characters (`\p{Cf}`: zero-width space, soft
hyphen, BOM…), map full-width ASCII and every Unicode digit (Thai, full-width…) to ASCII, then NFC.
NFKC is deliberately not used: it decomposes the Thai vowel ำ and would break search and quote checks.

Redaction precision is guarded by a corpus test: the redactor must make zero redactions across every
text known to hold no personal data (policies, products, FAQ, suggested questions, rendered order
sections, and eval questions outside `pii_in_question`). The shop's own phone numbers, emails and bank
accounts printed in its policies and FAQ are allowlisted, like the contacts in `company.json`.
Measured recall is in `docs/PII_RESULTS.md`.

## Environment

| env | example |
|---|---|
| `DATABASE_URL` | `postgres://postgres@127.0.0.1:54329/cs_dev` |
| `TEST_DATABASE_URL` | `postgres://postgres@127.0.0.1:54329/cs_test` |
| `PORT` | `4000` |
| `ANTHROPIC_API_KEY` | unset → `extractive` provider |
| `LLM_PROVIDER` | `anthropic` or `extractive` (default: anthropic when a key exists) |
| `EMBEDDER` | `bge-m3` or `e5-small` (embedder used to answer) |
| `EMBEDDERS_TO_INDEX` | `e5-small,bge-m3` (vectors stored at index time, for the eval comparison) |
| `RETRIEVAL_TOP_K` | `8` (chunks given to the model; the chosen order's sections are added on top) |
| `SEARCH_MODE` | `hybrid` |
| `MODEL_CACHE_DIR` | `../.model-cache` (relative to `server/`) |
| `DATA_DIR` | `../data` (relative to `server/`) |
| `LOG_LEVEL` | `info` |
| `ADMIN_TOKEN` | long random string |
| `IP_HASH_SALT` | long random string |
| `TRUST_PROXY` | `1` behind Caddy |
| `CORS_ORIGIN` | only when the web is served from another origin |
