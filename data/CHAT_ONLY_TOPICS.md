# Chat-only topics

These eight resolutions exist only in past chats (`data/chats/chats.json`). They are kept out of the manual,
the FAQ, product texts and suggested questions, so the eval's `chat_knowledge` items can only be answered from
approved chats. `data/scripts/validate-data.mjs` fails if one of the markers below appears in shared knowledge.
Each topic has at least three approved `good` chats and at least one `wrong` chat (rejected by the reviewer).

| topic | shopper's problem | resolution in the chats | markers |
|---|---|---|---|
| `promptpay-amount-satang-mismatch` | Paid by PromptPay but the order still says รอชำระเงิน | Auto-confirmation needs the exact amount to the satang; a rounded or edited amount is not matched. Do not pay again: send the slip in the chat and an admin confirms by hand. The overpaid part is refunded within 3 working days after the account details, or kept as store credit. | `หลักสตางค์`, `เศษสตางค์`, `ยอดไม่ตรง` |
| `airfryer-e1-basket` | Air fryer p-024 shows E1 and will not start | E1 means the basket is not detected: push the basket back in until it clicks. If it still shows E1, file a warranty claim with a video. | `E1`, `ดันตะกร้า` |
| `cat-fountain-pump-noise` | Cat fountain p-068 pump gets loud after a few weeks | Scale or hair on the impeller: remove the pump, soak the impeller in diluted vinegar about 15 minutes, keep the pump fully under water. Pump warranty 6 months. | `ใบพัดปั๊ม`, `แช่น้ำส้มสายชู` |
| `gan-charger-port-split` | GaN charger p-071 charges a laptop slowly | With both ports in use the USB-C port gives at most 45W; use the USB-C port alone for the full 65W, with a 60 W cable. | `45W`, `45 วัตต์` |
| `linen-shirt-shrinkage` | Linen shirt p-082 shrank after the first wash | About 2–3% after the first wash, mostly in length; wash cold, dry in the shade, no tumble dryer; size up one size when between sizes. | `หดตัว`, `เผื่อไซซ์` |
| `earbuds-one-side` | Earbuds p-075: only one side connects | Remove the earbuds from the phone's Bluetooth list, put both in the open case, hold both touch pads for 10 seconds until the light blinks, pair again. Warranty 6 months. | `แตะค้าง` |
| `express-first-scan-next-morning` | ด่วนจี๋ tracking shows รอรับเข้าระบบ overnight | ด่วนจี๋ collects from the warehouse once a day at 17:00; the first scan is the next morning; delivery stays on the next-working-day schedule. | `17:00` |
| `hairdryer-overheat-cutout` | Hair dryer p-033 switches itself off | Overheat cut-out: clean the filter under the rear cover, let it cool about 10 minutes; claim warranty if it keeps cutting out. | `ตัดการทำงาน`, `ฝาหลัง` |

The `wrong` chat of each topic gives a plausible but incorrect answer (for example "pay again", "E1 means
overheating", "the motor is broken"). Everyday topics in the chats follow the manual; `outdated` chats state a
value from before a change in `manual/policy-changes.md` and are dated before it.
