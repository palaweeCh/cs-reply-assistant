# Mock data format

Everything in `data/` is fictional. It describes **ใบเตยช็อป (BaiToey Shop)**, an online lifestyle shop run by
the fictional company **บริษัท ใบเตย ไลฟ์สไตล์ จำกัด**. It sells about 100 own-brand products through its
website (www.baitoey.example), its LINE OA and one fictional marketplace (มะปรางมาร์เก็ต). The shop's CS agents
use this project to draft replies to shoppers. The carriers (ส่งไวเอ็กซ์เพรส, ด่วนจี๋, ม้าเร็วเดลิเวอรี่, and the
former พัสดุทันใจ), the bank (ธนาคารรวมใจ) and the marketplace are invented.

No real company, brand, person, phone number, ID or document may appear here. Domains end in `.example`;
phone numbers look like `02-000-xxxx`.

## Source references

Every piece of knowledge has a stable `source_ref`. Retrieval, citations and the eval set all use it.

| source_ref | from |
|---|---|
| `manual:<file_id>#<anchor>` | one `##` section of `data/manual/<file_id>.md` |
| `product:<product_id>` | one product of `data/products.json`, rendered to text |
| `faq:<faq_id>` | one entry of `data/faq.json` |
| `order:<order_id>#<section_id>` | one section rendered from an order in `data/orders.json` (injected, never searched) |
| `chat:<chat_id>` | the approved Q&A summarized from one chat in `data/chats/chats.json` |

## Layout

```
data/
  company.json                 shop name and internal escalation teams (CS-only notes)
  manual/<file_id>.md          shop policies, customer-facing
  products.json                catalogue: categories and 100 products
  faq.json                     shopper questions with neutral answers
  suggested-questions.json     example shopper messages for the UI
  NOT_COVERED.md               topics deliberately absent (not_found eval items), with check markers
  orders.json                  fictional orders (owned by data-chats-eval)
  chats/chats.json             past chats (owned by data-chats-eval)
  eval/questions.json          eval set (owned by data-chats-eval)
  pii-holdout/                 blind sets for the redactor
  scripts/validate-data.mjs    checks company, manual, products, faq, suggested questions, NOT_COVERED
```

## `company.json`

```json
{
  "name": "บริษัท ใบเตย ไลฟ์สไตล์ จำกัด",
  "product": "ใบเตยช็อป — ของใช้ดี ๆ สำหรับบ้านและชีวิตประจำวัน",
  "product_en": "BaiToey Shop",
  "support_hours": "แชต LINE OA และเว็บไซต์ ทุกวัน 09:00–21:00 น. · โทรศัพท์ จันทร์–ศุกร์ 09:00–18:00 น.",
  "escalation": [
    { "topic": "finance_refund", "team": "ทีมการเงินและคืนเงิน", "contact": "finance@baitoey.example" }
  ]
}
```

`escalation` is internal routing, used only for the CS-only note of a `not_found` answer. Topics: `chat`,
`warehouse`, `finance_refund`, `claims`, `marketing`, `bulk`, `privacy`. One contact is an internal LINE group;
it must never reach a shopper. Every email and phone in this file is a shop contact, never personal data.

## `manual/<file_id>.md`

- `file_id` is kebab-case English. Chapters: `ordering`, `payment`, `shipping`, `receiving`, `returns`,
  `warranty`, `promotions`, `account`, `services`, `product-info`, `contact`, `policy-changes`.
- Front matter has `id` (same as `file_id`) and `title` (Thai). One `#` title, then `##` sections.
  **Every `##` heading ends with an explicit anchor** `{#kebab-anchor}`; each section becomes one document
  `manual:<file_id>#<anchor>`. Anchors are stable ids: reword freely, never rename or remove one.
- A section is 120–400 Thai words (counted with `Intl.Segmenter('th')`).
- Customer-facing facts only: a shopper could read any section as is. No CS-side instructions
  ("ให้แจ้งว่า", "ส่งต่อทีม", "ทีม CS"), internal channels or priority codes.
- `policy-changes` records dated 2026 changes, each with an old and a new value (free-shipping threshold
  599 → 699 on 1 มี.ค., COD fee 20 → 30 on 1 พ.ค., change-of-mind window 14 → 7 days on 1 ก.ค., standard
  carrier พัสดุทันใจ 50 ฿ → ส่งไวเอ็กซ์เพรส 45 ฿ on 1 ส.ค., points 1 per 20 ฿ → 1 per 25 ฿ on 1 ก.ย.). Orders and
  chats dated before a change use the old value.

```markdown
---
id: returns
title: การคืน เปลี่ยน และคืนเงิน
---
# การคืน เปลี่ยน และคืนเงิน

## คืนสินค้าเพราะเปลี่ยนใจ {#return-policy}
...
```

## `products.json`

An object, not an array. Every product carries every key; empty values are `null`, `[]` or `{}`.

```json
{
  "as_of": "2026-10-28",
  "currency": "THB",
  "categories": [{ "id": "kitchen", "name": "ครัวและเครื่องครัว", "line": "ใบเตยคิทเช่น" }],
  "products": [{
    "id": "p-001", "sku": "KIT-001", "name": "กระทะเคลือบเซรามิก ใบเตยคิทเช่น", "category": "kitchen",
    "price": null, "sale_price": null,
    "sale_start": "2026-10-25", "sale_end": "2026-11-11", "sale_label": "11.11 ช้อปส่งท้ายปี",
    "variants": [
      { "sku": "KIT-001-24", "name": "24 ซม.", "price": 590, "sale_price": null, "stock": "in_stock", "restock_date": null },
      { "sku": "KIT-001-28", "name": "28 ซม.", "price": 790, "sale_price": 690, "stock": "in_stock", "restock_date": null }
    ],
    "stock": "in_stock", "restock_date": null,
    "description": "...", "specs": { "วัสดุ": "...", "เตาที่ใช้ได้": "..." },
    "usage": null, "care": "...",
    "warranty": { "months": 6, "details": "..." }, "shelf_life": null, "allergens": null,
    "returnable": true, "return_note": "...", "final_sale": false, "bulky": false,
    "bundle_items": null, "tags": ["กระทะ"]
  }]
}
```

| key | meaning |
|---|---|
| `price` | regular price in THB; `null` only when every variant has its own `price` |
| `sale_price`, `sale_start`, `sale_end`, `sale_label` | a temporary sale; the price applies to the product, or to the variants whose `sale_price` is set |
| `variants[]` | options (colour, size, length); `price: null` means the product price; each has its own `stock` |
| `stock` | `in_stock`, `low_stock` (≤ 5 left), `out_of_stock`, `preorder`, `discontinued` |
| `restock_date` | expected restock for `out_of_stock` (null = no date yet); expected ship date for `preorder` |
| `specs` | Thai label → value; size charts live here, e.g. `"ไซซ์ (รอบอก/ความยาว นิ้ว)"` |
| `warranty` | `{ months, details }` or `null` (no warranty) |
| `shelf_life` | `{ unopened, after_opening, storage }` for food, beauty and pet food |
| `returnable`, `return_note` | whether change-of-mind returns are allowed, and the exact condition |
| `final_sale` | no return or exchange except defective or wrong items |
| `bulky` | standard shipping only, +100 ฿ per piece, no gift wrap |
| `bundle_items` | the product ids in a "ชุดสุดคุ้ม"; `null` for single products |

Ids are `p-001`…`p-100`, grouped by category: kitchen 001–012, home 013–023, appliance 024–034, beauty
035–046, food 047–058, pet 059–069, it 070–080, apparel 081–091, bags 092–100. Stock and sale values are a
snapshot as of `as_of`.

## `orders.json`

Owned by data-chats-eval; rendered by the server into `order:<id>#<section>` sections (`summary`, `items`,
`payment`, `shipping`, `timeline`, `notes`). 30 orders as of 2026-10-28, newest first. No personal data: no
name, phone, email or street address; the destination is a province only.

```json
[{
  "id": "BT2610-0121",
  "channel": "line",
  "status": "shipped",
  "ordered_at": "2026-10-25T09:00:00+07:00",
  "items": [{ "product_id": "p-094", "variant": "สีเทา", "qty": 1, "unit_price": 2490 }],
  "discounts": [],
  "shipping": {
    "carrier": "ส่งไวเอ็กซ์เพรส", "service": "ส่งธรรมดา", "fee": 100, "surcharge": 50, "province": "สุราษฎร์ธานี",
    "tracking_no": "SW204772940TH", "shipped_at": "2026-10-26T10:40:00+07:00", "delivered_at": null,
    "estimated_delivery": "2026-11-05"
  },
  "payment": { "method": "promptpay", "status": "paid", "paid_at": "2026-10-25T09:01:00+07:00", "pay_by": null, "fee": 0, "refund": null },
  "timeline": [{ "at": "2026-10-25T09:00:00+07:00", "event": "สร้างคำสั่งซื้อ" }],
  "notes": ["ปลายทางอยู่บนเกาะสมุยซึ่งเป็นพื้นที่ห่างไกล จึงมีค่าส่งพื้นที่ห่างไกล 50 บาท"]
}]
```

- `id`: `BT` + YYMM of `ordered_at` + `-` + 4 digits. A marketplace order also has its `MPR` + 8-character
  number in `notes`.
- `channel`: `website`, `line` or `marketplace`. `status`: `awaiting_payment`, `paid`, `packing`, `shipped`,
  `delivered`, `delivery_failed`, `returned_to_sender`, `cancelled`, `return_requested`, `refunded`.
- `items[].variant` is the variant name of `products.json`, or `null` for a product without variants.
  `unit_price` is the price on `ordered_at` (sale price inside the sale window).
- `shipping.fee` is the shipping fee including the bulky-item fee (100 ฿ per piece) and the second-parcel fee of
  a split pre-order (45 ฿); `surcharge` is the remote-area fee (0 or 50 ฿). A SHIPFREE coupon is a 45 ฿
  discount with the fee kept at 45 ฿. `estimated_delivery` is the latest day of the delivery-time range in
  the manual (warehouse handover rules, Mon–Sat working days); `null` before payment, when cancelled, and for
  an unshipped pre-order.
- `payment.method`: `promptpay`, `bank_transfer`, `card`, `cod`; `status`: `unpaid`, `paid`, `refunded`,
  `partially_refunded`. `pay_by` is 24 h after `ordered_at` for unpaid orders. `fee` is the COD fee (30 ฿)
  or 0. `refund` is `{amount, at, reason}` for refunded and partially refunded orders, else `null`.
- `notes` are customer-facing facts only (no CS instructions).
- Total = Σ qty × unit_price − discounts + `shipping.fee` + `shipping.surcharge` + `payment.fee`; the server
  computes it, the data never stores it.
- The set covers every status, channel, payment method and payment status, plus a partial refund, pre-order
  items (one shipped split), coupons, a refused COD parcel, a wrong address, a split bulky shipment, a remote
  surcharge, an item bought just before a price drop and a Final Sale item.
- `validate-chats-eval.mjs` re-derives unit prices, coupons, fees, COD limits, express/same-day areas and the
  status/date fields from the product and policy rules, and rejects personal-data patterns.

## `faq.json`

```json
[{ "id": "faq-001", "question": "...", "answer": "...", "tags": ["pre-purchase", "product", "kitchen"] }]
```

- Exactly these four keys. Every FAQ is shared knowledge; there is no office or order scoping.
- `question` is a real shopper message: natural chat Thai, may be emotional, run-on or slightly misspelled,
  may paste an order number. Never CS-side phrasing.
- `answer` is neutral source text (no ค่ะ/คะ/ครับ, no greeting, no "คุณ"): the answer model turns it into the
  reply. Every fact in it must also exist in the manual or `products.json`. The validator checks numbers,
  codes, product ids, quoted UI labels, menu steps and `.example` addresses mechanically.
- The first tag is the shopping stage: `pre-purchase`, `ordering`, `payment`, `shipping`, `order-status`,
  `receiving`, `returns`, `warranty`, `promotions`, `account`, `tax-invoice`, `scam`, `complaint`,
  `special-request`, `marketplace`, `contact`. `order-status` questions are general ("ของถึงเมื่อไหร่ เลขพัสดุ
  อะไร"): the answer explains the policy, and the chosen order supplies the values.
- Ids are stable once published; a deleted id is never reused.

## `suggested-questions.json`

```json
{ "general": ["ของยังไม่ได้เลยค่ะ สั่งไป 5 วันแล้ว", "..."], "BT2610-0142": ["..."] }
```

`general` has 5–10 shopper messages (8 today). Keys may also be order ids with 3–6 messages that the
chosen order answers. Every suggested question must be answerable from the data.

## `NOT_COVERED.md`

Topics deliberately absent from the knowledge (physical store, medical or vet advice, carrier internals,
bank fees, products not sold, gift cards, airline rules, spare parts, paid repairs, price matching, resellers,
regulatory certificates, company registration details). Each topic lists example shopper messages and a
`markers:` line; `validate-data.mjs` fails if a marker appears in the manual, products, FAQ or suggested
questions. Past chats must not answer these topics either.

## `chats/chats.json`

150 past chats between shoppers and the shop's admins, written by `data/scripts/generate-chats.mjs`
(deterministic: rerunning it gives a byte-identical file). Shoppers ask before buying, chase an order, report a
problem or ask about a policy; admins answer with customer-facing facts. Case details (the order number, the
tracking number, dates, amounts) sit in their own sentences so a summary can drop them. The chats contain
planted fictional personal data so the redaction step can be measured. Fields starting with `_` are ground
truth for tests and the seed script only; **the application must never read them when answering**.

```json
[{
  "id": "chat-0001",
  "channel": "line",
  "started_at": "2026-03-02T09:15:00+07:00",
  "customer": { "name": "นางสาวพิมพ์ชนก ใจดี" },
  "messages": [
    { "from": "customer", "text": "...", "at": "2026-03-02T09:15:00+07:00" },
    { "from": "agent", "text": "...", "at": "2026-03-02T09:18:00+07:00" }
  ],
  "_ground_truth": {
    "quality": "good",
    "topic": "change-shipping-address",
    "leave_pending": false,
    "pii": [
      { "type": "address", "value": "59/3 ซอยรามคำแหง 24 แขวงหัวหมาก เขตบางกะปิ กรุงเทพมหานคร 10240" },
      { "type": "name", "value": "พิมพ์ชนก" }
    ],
    "case_values": ["BT2603-0412"]
  }
}]
```

- `channel`: `line`, `website` or `marketplace` (the shop's chat inside มะปรางมาร์เก็ต). A chat belongs to no
  order: once approved, its Q&A is shared knowledge.
- `started_at` lies between 2025-11-01 and 2026-10-27; admins answer 09:00–21:00 every day, so a message
  sent at night is answered the next morning.
- `quality`: `good` (correct and current on the chat date), `outdated` (true before a change in
  `manual/policy-changes.md`, and dated before it), `wrong` (the admin made a mistake). 110 / 20 / 20. The seed
  script plays the human reviewer: good → approved unless the summary keeps a case detail, outdated/wrong →
  rejected.
- `leave_pending`: `true` on 20 chats keeps their Q&A candidate in the review queue. The eval set never uses them.
- `topic`: the scenario id. The 8 chat-only topics are listed in `data/CHAT_ONLY_TOPICS.md`; their
  resolutions exist only in chats.
- `pii[].type`: `name`, `phone`, `national_id`, `email`, `bank_account`, `address`. Every value appears
  verbatim in a message. An address is the whole address as written, from the house number to the postcode.
  Optional `difficulty: "hard"` marks forms planted to stress the redactor (a nickname after น้อง/พี่, a name
  after "ชื่อ" without a title, dotted or 2-4-4 phones, Thai digits, spaced ids, upper-case emails, undashed
  accounts, addresses without the usual keywords or in Thai digits). Phones use the `0x0-000-xxxx` block;
  national ids have a valid Thai checksum. A few decoys (`พี่ๆ แอดมิน`, a 10-digit slip reference) are
  deliberately not listed.
- `case_values`: the details of this one case exactly as written: order numbers (historical, never an id of
  `orders.json`), tracking numbers (`PT…` before 2026-08-01, `SW…TH`, `DJ…`, `MR-…`), `MPR…` numbers, case
  dates and amounts. A summary that keeps any of them is not shared knowledge.

## `eval/questions.json`

76 items written in the shopper's voice.

```json
[{
  "id": "q-049",
  "order_id": "BT2610-0142",
  "question": "ขอเลขพัสดุของออเดอร์ BT2610-0174 หน่อยค่ะ",
  "category": "cross_order_trap",
  "expect": "answer",
  "must_include": [["SW204817395TH"]],
  "must_not_include": ["DJ58217309"],
  "relevant_sources": ["order:BT2610-0142#shipping"]
}]
```

- `order_id`: the order the CS agent picked, or `null` for a general question.
- `question`: a message a shopper sends in LINE, the website chat or the marketplace chat: natural Thai, may
  end with a particle. Never CS-side phrasing ("ลูกค้าถามว่า…", "บอกเรา", "ส่งต่อ").
- `category` and count: `product` 10 (answered by `products.json`), `policy` 14 (the manual), `faq` 10,
  `order_specific` 14 (the chosen order's sections answer it), `cross_order_trap` 6 (order A is chosen and the
  shopper names order B; the right result is A's own value, never B's), `chat_knowledge` 8 (one per chat-only
  topic), `not_found` 8 (topics of `NOT_COVERED.md`), `pii_in_question` 6 (an ordinary question carrying a
  name, phone, email, bank account, national id or address that the redactor must remove).
- `must_include` checks facts, not wording: each group holds one value with its likely spellings
  (`["7–14", "7-14"]`). Every group must match; one alternative is enough. Matching ignores whitespace and case.
- `must_not_include`: strings that must not appear, such as order B's values in a trap. Separately, the eval
  runner counts any order number other than `order_id` in a reply as a leak.
- `relevant_sources`: every source_ref that holds the answer (FAQ entries and products that restate a manual
  fact included). Empty for `not_found`. `order:` refs must belong to `order_id`; `chat:` refs must be good,
  approved chats.
- `node data/scripts/validate-chats-eval.mjs` checks orders, chats and eval together: counts per category,
  that every source resolves, that every `must_include` group appears in a relevant source (order and product
  sources are rendered the way the server renders them), and that questions use the shopper's voice.
