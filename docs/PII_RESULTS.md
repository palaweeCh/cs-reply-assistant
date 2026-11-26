# Personal-data redaction results

The redactor (`server/src/pii/`) is rule-based: no model, deterministic, unit-testable. It runs before
anything is stored, logged, cached, searched or sent to Claude. This page records how well it works and
how that was measured, including the numbers that do not look good.

## Method

Three kinds of test data, all fictional:

| set | what | how it was used |
|---|---|---|
| Seeded chats | 150 past support chats; 531 planted values (470 standard, 61 "hard") since the 2026-10-28 regeneration, 491 before | Rules were written while looking at the first generation's misses, so its score is a **training** score |
| Holdout v1 (`data/pii-holdout/cases.json`) | 161 sentences, 176 values, 40 decoys | Measured **blind** once, then handed to the developer as a dev set |
| Holdout v2 (`cases-v2.json`) | 168 sentences, 187 values, 40 decoys, new surface forms | Measured **blind** once after round 5, then used as a second dev set |
| Holdout v3 (`cases-v3.json`) | same size and mix, new surface forms again | **Blind** measurement for the HR version; dev-only since |
| Holdout v4 (`cases-v4.json`) | 176 online-shop sentences, 192 values incl. 53 street addresses, 40 decoys (order and tracking numbers, sizes, ซอยจุ๊, ถนนคนเดิน) | **Blind** measurement of the address rules (online-shop version), then a dev set |
| Holdout v5 (`cases-v5.json`) | 177 online-shop sentences, 193 values incl. 50 addresses and many role-named people (recipient, buyer, neighbour, refund account holder), 40 decoys | **Blind** measurement after the shop-name rules; the current final blind set |

"Hard" means forms meant to stress the rules: nicknames without a title, Thai digits, unusual
separators and groupings, Latin-script names, obfuscated emails. Decoys are sentences with no personal
data but look-alike text (money, dates, invoice numbers, product codes, words such as คุณภาพ, นายจ้าง,
น้องใหม่). A value counts as removed only when every occurrence is fully covered by a redaction span. A
false positive is a redaction span that covers no planted value.

The holdout sets were written by a separate agent that never saw the redactor's rules, and the developer
was told not to open a set until it had been measured.

## Results

| measurement | recall overall | standard | hard | false positives |
|---|---|---|---|---|
| Seeded chats (training, first generation) | 491/491 (100%) | 430/430 | 61/61 | 0 |
| Seeded chats, regenerated in customer voice (redactor unchanged) | 531/531 (100%) | 470/470 | 61/61 | 2 |
| Holdout v1, blind (before round 5) | 131/176 (74.4%) | 85/85 | 46/91 | 6 |
| Holdout v1 after round 5 (now dev) | 163/176 (92.6%) | 85/85 | 78/91 | 0 |
| **Holdout v2, blind (after round 5)** | **142/187 (75.9%)** | **87/87** | **55/100** | **3** |
| Holdout v2 after round 7 (now dev) | 181/187 (96.8%) | 87/87 | 94/100 | 0 |
| **Holdout v3, blind (after round 7, final)** | **155/185 (83.8%)** | **87/88** | **68/97** | **2** |
| Holdout v3 after the round 9 precision fix | 153/185 (82.7%) | 87/88 | 66/97 | 1 |
| **Holdout v4, blind (address rules added, shop version)** | **165/192 (85.9%)** | **88/88** | **77/104** | **3** |
| Holdout v4 after the shop-name rules (now dev) | 174/192 (90.6%) | 88/88 | 86/104 | 0 |
| **Holdout v5, blind (after the shop-name rules, shipped)** | **154/193 (79.8%)** | **89/93** | **65/100** | **3** |

Holdout v2 by type (standard | hard): names 47/47 | 22/49, phones 14/14 | 13/19, national ids
10/10 | 1/9, emails 9/9 | 11/12, bank accounts 7/7 | 8/11.

Holdout v3 by type (standard | hard): names 47/48 | 22/45, phones 14/14 | 15/16, national ids
9/9 | 10/10, emails 10/10 | 10/13, bank accounts 7/7 | 11/13. The one standard miss is a surname that
begins with a common word (`นางสาววิไลรัตน์ มีชัย`: the first name was removed, the surname มีชัย was
not, because a guard added against false positives stops a surname that starts with มี "has"). The two
false positives are นายห้าง (a colloquial word for the boss) and ชื่อเรื่อง ("subject line").

Labelling note: v1 case pii-081 (`ผู้ส่ง: Phatcharin J. <…>`) lists only the email, but "Phatcharin" is
also a name. After round 7 the redactor removes it, which the measure script counts as one false
positive on v1 (163/176, 1 FP). The answer key is wrong there, not the redactor; the file is kept as
recorded.

Between v2 and v3 the number rules were rewritten from "known separators" to "any separator-joined
digit run, judged by digit count, checksum and the nearest keyword". That change generalized: hard
national ids went from 1/9 (v2 blind) to 10/10 (v3 blind), hard phones from 13/19 to 15/16.

### Precision on text with no personal data

Recall alone hides the other failure: removing ordinary words. A final review found that name rules
added in round 7 turned normal questions such as "ลงชื่อออกงานไม่ได้" and "ลงชื่อพักเที่ยงไม่ได้" into the
same redacted text ("ลงชื่อ[ชื่อ]ไม่ได้"), which also made two different questions share one cached answer.
Round 9 added a corpus test that runs the redactor over every text known to hold no personal data — all
44 manual sections, all 50 FAQs, the suggested questions, the rendered office sections and the eval
questions outside the PII category — and requires zero redactions.

| | false redactions in 211 personal-data-free texts |
|---|---|
| before round 9 | 22 (21 words taken as names, e.g. "บทบาท" ×9, "หรือ" ×3, "สมมติ" ×3; 1 company phone) |
| after round 9 | **0** |

The fix (no free-standing "ชื่อ" trigger, word-boundary checks on kin titles, and only strong cues
propagate a name to its other mentions) cost two hard names on v3 (68 → 66) and removed one of its two
false positives. The v3 row for round 9 is measured after the fact: the fix came from the review and the
corpus, not from v3.

### Street addresses (online-shop version, 2026-10-28)

The demo became a reply assistant for an online shop, where shoppers paste delivery addresses. A new
`address` type ([ที่อยู่]) cuts text into address parts (house number, หมู่, village, building, room or
floor, ซอย, road, sub-district, district, province, postal code), joins parts that sit close together with
no sentence break, and calls a cluster an address only when it has enough structure (a strong part such as
a house number, ซอย or ถนน plus another part, or a single part after a label like ที่อยู่ / Address). A lone
keyword (ถนนคนเดิน, ซอยจุ๊), a size chart, a date, an area alone (district + province + postal code, needed
for shipping questions) and an organisation's address are never redacted. Phone, email, id and bank
account keep priority; the address keeps the pieces they leave.

Measured blind on v4, written by an agent that never saw the rules, with a span definition agreed before
the rules were written (house number or first locating element through the postal code):

| v4, blind | standard | hard | overall | character coverage |
|---|---|---|---|---|
| address | 25/25 | 24/28 | 49/53 (92.5%) | 96.2% |
| all types | 88/88 | 77/104 | 165/192 (85.9%) | 93.0% |

Address misses: an all-English abbreviated address (`34/5 m.2 t.nong khwai a.hang dong cm 50230`), a
village name with the house number after it, area keywords written with a space before the dot
(`ต .บางพลีใหญ่`, only the first 10 of 55 characters removed), and a house number glued to a phone by "/".
The other hard misses are the familiar ones: bare names, English names after a label (`Name:`,
`Customer:`, `Recipient:`), emails with spaces around @, and dotted bank account numbers. False positives:
`นะคะ` after a name, `พฤ` (Thursday) after อ., and `ไซซ์` after คุณนาย (a product name).
On the earlier sets nothing regressed (v1 163/176, v2 181/187, v3 153/185); v3 shows one more false
positive, an address its key calls a decoy (`ที่อยู่เลขที่ 45/12 หมู่ 3`) because v3 predates the type.
v4 is now a dev set; the next redactor change needs a v5.

After the blind run, the shop FAQ exposed one name-rule false positive: `ร้านชื่อ "ใบเตยช็อป"` (a shop
named in quotes) was taken as a person, and the name then spread to other mentions. The quoted-name rule
now skips ชื่อ when it follows a word for a thing being named (ร้าน, แบรนด์, เพจ, สินค้า, รุ่น, คูปอง, …);
บัญชีชื่อ "…" (an account holder) still counts as a person. This came from the knowledge-base corpus, not
from v4, and v1–v4 are unchanged by it (v4 still 165/192, 3 FP).

### Shop chats and the shop-name rules (blind v5)

The regenerated shop chats (training data) left 19 shopper names: 14 introduced by a role without a
colon ("ผู้รับชื่อชาญวิทย์ ทองประเสริฐ") and 5 nicknames glued to the next word ("พี่แนนข้างบ้าน", which the
Thai segmenter splits as พี่|แน|นข้า|งบ้า|น). One reached an approved Q&A. The rules now take shop roles
before ชื่อ (ผู้รับ, ผู้สั่ง, ผู้ส่ง, ลูกค้า, เจ้าของบัญชี…, colon optional), English form labels (Name:,
Recipient:, Customer:), and cut an over-long nickname run at a following relation or place word; three
v4 false positives got guards. The seed's simulated reviewer also rejects any Q&A that still holds a
planted value (defense in depth). Seeded chats went from 271/290 to 290/290 with 0 false positives.

Blind v5, measured once after those changes:

| v5, blind | standard | hard | overall |
|---|---|---|---|
| name | 22/25 | 14/33 | 36/58 |
| phone | 13/13 | 11/15 | 24/28 |
| national_id | 8/8 | 9/9 | 17/17 |
| email | 12/12 | 5/8 | 17/20 |
| bank_account | 10/10 | 8/10 | 18/20 |
| address | 24/25 | 18/25 | 42/50 (84.0%, 93.3% of characters) |
| all | 89/93 (95.7%) | 65/100 | 154/193 (79.8%) |

The same lesson as v1→v2: rules tuned on one set's surface forms generalize only partly. v5's misses:
- Standard names whose first name or surname is an ordinary word: `นายสมบัติ เพชรรัตน์` (สมบัติ "property")
  and `น.ส.ดาริน มีสุข` (the มี guard). Both were missed before these changes too; the guard that keeps
  ordinary words is what drops them.
- Hard names: kin words before a name (`ยายบัวผัน`), all-caps or lower-case English names, nicknames.
- New number forms: phone digits written as letters (`o9o-ooo-2257`) or spelled out in Thai
  (`ศูนย์แปดศูนย์-…`), underscores as separators, Thai `แอท`/`ดอท` emails, `mail . example`.
- Addresses: all-English or all-caps abbreviated addresses (`88/8 MOO 2 T.NONG PHUENG …`), a house number
  glued to `moo`, semicolon-separated parts, a community name (`ชุมชน…`) between parts.
- False positives come from the new nickname cut: `ป้าข้างบ้าน` → `ข้าง`, `พี่สาวนะคะ` → `สาวนะ`,
  `พี่ไปรษณีย์มารับ` → `ไปรษณีย์มารับ`.

v5 is the current final blind set. The next step is not more rules but a second detector for names
(see "Next step" below), measured on a new set v6.

### Seeded chats after the customer-voice regeneration

On 2026-10-28 the chat generator was rewritten so every chat is a customer reporting a problem (no HR
policy lookups), and all 150 chats were regenerated with new planted values. The redactor was not changed.
Recall stayed at 100%, but the new wording exposed two false positives, both ordinary words read as a name
after a cue:

- chat-0126 `หัวหน้าลาพักร้อนอยู่` ("the supervisor is on vacation"): `หัวหน้า` is a title cue, so
  `ลาพักร้อน` is removed as a name.
- chat-0082 `คุณนพดล เงินเดือน 18,000 บาท`: `เงินเดือน` ("salary") is taken as the surname after a titled
  first name, and propagation then also removes it from the agent's formula `เงินเดือน ÷ 30 ÷ 8`.

They are recorded, not fixed: any redactor change must be measured on a new blind set (v4), and these two
were found on training data, so fixing them would be tuning on what was seen.

## What this says

- **Standard forms are essentially solved**: 85/85, 87/87 and 87/88 on the three blind sets.
- **Tuning on surface forms does not generalize; structural rules do.** Round 5 raised v1 from 74% to
  93%, yet the next blind set scored 76%, because the misses were new separators and groupings
  (`7/9420/08790/33/8`, `098 – 662 – 1735`, `0066 81 …`). Round 7 replaced pattern-per-format rules
  with one structural rule for digit runs, and the next blind set rose to 84% with numbers nearly solved.
- **Bare names are the hard limit of rules.** Hard names stayed at about half (22/49 → 22/45) across
  blind sets. A Thai name with no title, quote, introduction or earlier mention looks like any other
  word. Catching it needs a named-entity model or an LLM pass, not more regular expressions.

## Mitigations in the product

Because redaction cannot be perfect on free text:

- Other visitors' questions are never shown publicly. The query log returns question text only to the
  admin token, even though it is already redacted.
- Invisible and full-width characters are normalized before redaction, so they cannot be used to hide
  numbers from the rules.
- Seeded chats (the knowledge base) are redacted at import and verified against the planted ground
  truth on every seed.

## Next step (proposal, not built)

Add a second detector for names: a Thai NER model (for example a WangchanBERTa NER fine-tune exported
to ONNX) or a Claude Haiku pass that only marks spans. Keep the rules as the first, deterministic layer
and measure the combination on a fresh blind set.
