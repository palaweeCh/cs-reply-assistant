# HTTP API

Base path: `/api`. All bodies are JSON. Every type named here lives in `shared/src/index.ts`.
Thai is the language of every user-facing `message` and `answer`. `AskResponse.answer` is a reply the
shop's CS agent sends to the shopper as is (see `POST /api/ask` › The reply and the CS note). The agent may
pick the shopper's order first; answers then use that order's data and the shop's shared knowledge only.

## Errors

Every error response has the shape `ApiError`:

```json
{ "error": { "code": "RATE_LIMITED", "message": "วันนี้คุณถามครบ 20 คำถามแล้ว ...", "retryable": true } }
```

| code | status | meaning | retry can succeed? |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | body, query or path failed validation, or has unknown fields | no |
| `UNAUTHORIZED` | 401 | write endpoint called without an admin token | no |
| `FORBIDDEN` | 403 | admin token present but wrong | no |
| `NOT_FOUND` | 404 | the resource id does not exist | no |
| `ORDER_NOT_FOUND` | 404 | `order_id` does not exist | no |
| `RATE_LIMITED` | 429 | this visitor used up today's questions, today's cached answers, or the per-minute burst limit | yes, after `Retry-After` |
| `DAILY_CAP_REACHED` | 429 | the whole site used up today's questions or today's slice of the monthly budget | yes, after `Retry-After` |
| `BUDGET_EXCEEDED` | 429 | this month's LLM budget is spent; only cached answers are served | yes, next month |
| `LLM_UNAVAILABLE` | 503 | the answer model failed or timed out | yes |
| `INVALID_STATE` | 409 | e.g. approving a candidate that is not pending | no |
| `INTERNAL_ERROR` | 500 | unexpected failure; no stack or SQL is ever returned | maybe |

`429` responses also carry a `Retry-After` header in seconds (for `BUDGET_EXCEEDED`: until the next
Bangkok month). When `CORS_ORIGIN` is set, the server exposes it with
`Access-Control-Expose-Headers: Retry-After`.

Validation details, all → 400 `VALIDATION_ERROR`:
- a path id that is not a valid uuid (documents, candidates, queries, eval runs);
- an unknown query parameter or body field on any route;
- `page_size` above 100;
- a JSON body larger than 16 KB.

An empty query value (`?order_id=`) means the parameter is absent.

LLM failures: a retryable model failure (rate limit, 5xx, connection, timeout, unparseable output) →
503 `LLM_UNAVAILABLE`. If the model was reached and billed, the cost is logged and the question stays
counted against the visitor's quota; the quota is returned only when the model was never reached. A
timeout counts as possibly billed: the question stays counted and the budget-hold estimate is logged as
its cost. A non-retryable API error (bad request, auth) → 500 `INTERNAL_ERROR` without
details. When the model declines (refusal, after the server-side fallback), the response is the
`not_found` pair (holding reply + `cs_note`) with status 200; its cost is logged and it is not cached.

## Auth

- Every `GET` is public. Visitors can read the admin pages (read-only demo).
- Every write under `/api/admin` needs `Authorization: Bearer <ADMIN_TOKEN>`.
  Missing header → 401 `UNAUTHORIZED`. Wrong token → 403 `FORBIDDEN`.
- `POST /api/ask` and its feedback are public but rate limited per visitor.
  A visitor is `sha256(IP_HASH_SALT + client IP)`, with IPv6 reduced to its /64 prefix. The raw IP is
  never stored. Every `/api` route also has a per-visitor burst limit (see ARCHITECTURE.md › Limits).
- The admin scheme name is case-insensitive (`Bearer`, `bearer`).

## Endpoints

### `GET /api/health` → `HealthResponse`

### `GET /api/orders` → `OrderSummary[]`
Every sample order (data/orders.json), newest first (`ordered_at` descending, then `id`). No query
parameters. `status_label` is the Thai status; `item_count` (sum of quantities) and `total_thb` (items −
discounts + shipping fee + remote-area surcharge + payment fee) are computed by the server. Orders hold no
personal data: no name, phone, email or street address, only the destination province.

### `GET /api/orders/:orderId` → `OrderDetail`
`sections` are rendered from the order (the same text the answer model sees), in this order, each with
`source_ref` `order:<id>#<section_id>` and title `คำสั่งซื้อ <id> › <ชื่อหัวข้อ>`:
`summary` สรุปคำสั่งซื้อ, `items` รายการสินค้าและยอดเงิน, `payment` การชำระเงิน, `shipping` การจัดส่ง,
`timeline` ความเคลื่อนไหว, `notes` หมายเหตุ. Dates are in the Thai calendar, Asia/Bangkok time.
Unknown id → 404 `ORDER_NOT_FOUND`; an id that is not `[A-Za-z0-9-]{1,40}` → 400.

### `GET /api/suggested-questions?order_id=<id>` → `SuggestedQuestionsResponse`
Omit `order_id` for the general questions. With an order: that order's own list (`questions: []` when it
has none). Unknown order → 404 `ORDER_NOT_FOUND`.

### `GET /api/quota` → `Quota`
Remaining questions for the calling visitor today.

### `POST /api/ask` (body `AskRequest`) → `AskResponse`

Validation: `order_id` is `string | null` (required key; null = a general question, shared knowledge
only), `question` is a string of 2–500 characters after
trim. Unknown fields → 400. The 2-character minimum is checked again after input cleaning and
redaction, so a question made only of invisible characters → 400 `VALIDATION_ERROR`.

Flow:
1. Validate. Unknown order → 404 `ORDER_NOT_FOUND`.
2. Remove personal data from the question (`redactions` lists what was removed, by type and count).
3. Look up the answer cache by (answer format version, order, normalized redacted question, index
   version, answer model, retrieval settings). The format version changes whenever the answer text
   changes shape, so an answer cached in an older format is never served. A cache hit does not use the question quota (it has its own daily cap) and
   returns `cached: true`. A repeat hit by the same visitor on the same day returns the same `id`.
4. Check limits atomically: visitor daily limit → `RATE_LIMITED`, site daily cap → `DAILY_CAP_REACHED`,
   monthly LLM budget → `BUDGET_EXCEEDED`. Days are counted in Asia/Bangkok.
5. Retrieve from the shared knowledge (policies, FAQ, products, approved chats). The chosen order's
   sections are added to the context in full; another order's data never reaches the model.
6. Generate the reply. If the context does not contain the answer, `status` is `not_found` and the model
   is not allowed to guess.
7. Verify every cited quote against its source text (`verified`). An `answered` result whose citations
   all fail verification is downgraded to `not_found`.
8. Log the query (redacted question only) and cache the result.

#### The reply and the CS note

The CS agent pastes in the shopper's message; `question` is that message after redaction.

| `status` | `answer` (sent to the customer) | `cs_note` (CS agent only) |
|---|---|---|
| `answered` | the reply, built only from the cited sources | `null` |
| `not_found` (also refusals) | a fixed holding reply: the team will check and get back to the shopper | why there is no answer and which team to ask (company.json `escalation`) |

The reply is polite spoken Thai addressed to the shopper ("คุณ" / "ลูกค้า", never a name): no greeting,
sign-off or first-person pronoun ("ทางร้าน" means the shop), 1–5 short sentences, numbered steps with exact
menu or button names, no mention of sources, internal channels, other shoppers or other orders. Polite particles are always in the canonical ค่ะ / คะ
form; the web may switch them to ครับ for the agent. `cs_note` is computed when responding, so fresh and
cached responses carry the same pair. The checks the eval applies to replies are in
ARCHITECTURE.md › Reply style.

`question` in the response is the redacted question (what was searched and sent to the model).
`sources` lists only the sources the answer cites, in citation order. Order sections are always in the
model's context when an order is chosen, but appear in `sources` only when cited (`order_id` is set only
for them).

### `POST /api/ask/:queryId/feedback` (body `FeedbackRequest`) → 204
Only the visitor who asked may rate it; anyone else gets 404 `NOT_FOUND`. Rating again overwrites.

### `GET /api/admin/whoami` → `WhoAmIResponse`
Returns `admin` only when a valid admin token is sent; never errors.

### `GET /api/admin/stats` → `AdminStats`

### `GET /api/admin/documents?source_type=&order_id=&q=&page=1&page_size=20` → `Paginated<DocumentSummary>`
`source_type` is `manual` (shop policies), `faq`, `product`, `order` or `chat`. `page_size` max 100.
`order_id=<id>` lists that order's sections; `order_id=shared` lists shared documents (order_id null);
an unknown order id lists nothing. `q` searches titles.

### `GET /api/admin/documents/:documentId` → `DocumentDetail`

### `GET /api/admin/candidates?status=pending&channel=&page=1&page_size=20` → `Paginated<QaCandidate>`
`status` and `channel` (`website`, `line`, `marketplace`: where the past chat happened) are optional
(omitted = all). Candidates are shared knowledge, never tied to an order.

### `GET /api/admin/candidates/:candidateId` → `QaCandidateDetail`

### `POST /api/admin/candidates/:candidateId/approve` (body `ReviewRequest`) → `QaCandidate` (admin)
Pending only, else 409 `INVALID_STATE`. Approving indexes the Q&A as a shared `chat` document in one
transaction.

### `POST /api/admin/candidates/:candidateId/reject` (body `ReviewRequest`) → `QaCandidate` (admin)
Pending only, else 409 `INVALID_STATE`.

### `GET /api/admin/queries?page=1&page_size=20` → `Paginated<QueryLogView>`
Newest first. `question` is returned only to a caller with a valid admin token; visitors get `null`.
Visitors type free text, and rule-based redaction cannot catch every name, so other visitors' questions
are never shown publicly (data minimization). A wrong token is treated as a visitor here, not a 403.

### `GET /api/admin/eval/runs` → `EvalRunSummary[]`
Newest first, max 50. `answer.reply_style_rate` is `null` for runs recorded before the reply-style check
existed. An item fails with `reply_style: <check>` when its reply fails a check of ARCHITECTURE.md ›
Reply style, even if its facts are right. Any order number (`BT` + 4 digits + `-` + 4 digits) in a reply
other than the item's own `order_id` fails it with `leaked_value: <number>`.

### `GET /api/admin/eval/runs/:runId` → `EvalRunDetail`

### `GET /api/admin/pii-report` → `PiiReport`
Measured on the seeded chat history against the planted ground truth. Before the first seed → 404
`NOT_FOUND`.
