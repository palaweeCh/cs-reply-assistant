import { ORDER_NUMBER, TRACKING_OR_MARKETPLACE_NUMBER } from "../orders/order.types.js";

/**
 * Details that belong to one past case, not to the shop's general knowledge. A chat summary that
 * keeps them would hand one shopper's order number, dates or amounts to another shopper's reply.
 */
export type CaseDetail = "order_number" | "tracking_number" | "date" | "amount" | "side_remark";

const THAI_MONTHS =
  "ม\\.ค\\.|ก\\.พ\\.|มี\\.ค\\.|เม\\.ย\\.|พ\\.ค\\.|มิ\\.ย\\.|ก\\.ค\\.|ส\\.ค\\.|ก\\.ย\\.|ต\\.ค\\.|พ\\.ย\\.|ธ\\.ค\\.|" +
  "มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม";
const MONEY = "[\\d,]+(?:\\.\\d{1,2})?\\s*บาท";

const PATTERNS: [CaseDetail, RegExp][] = [
  ["order_number", ORDER_NUMBER],
  ["tracking_number", TRACKING_OR_MARKETPLACE_NUMBER],
  // "20/10", "20/10/2569", "2026-10-20", "20 ต.ค.", "วันที่ 23" (but not a rule such as "ทุกวันที่ 25").
  [
    "date",
    new RegExp(
      `(?<!\\d)\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?(?!\\d)|\\d{4}-\\d{2}-\\d{2}|(?<!\\d)\\d{1,2}\\s*(?:${THAI_MONTHS})|(?<!ทุก)วันที่\\s*\\d{1,2}(?!\\d)`,
    ),
  ],
  // What this shopper paid, transferred, overpaid or got back ("ยอดโอน 1,290 บาท", "คืนเงิน 350 บาท",
  // "ส่วนต่าง 11 บาท"), or an amount to the satang. A price or fee stated as a rule ("ค่าส่ง 40 บาท") is
  // general knowledge.
  [
    "amount",
    new RegExp(
      `(?:ยอด(?:ชำระ|โอน|คืน|รวม|เงิน)?|โอน(?:เงิน)?(?:เกิน)?(?:มา|เข้า|แล้ว|ไป)?|คืน(?:เงิน)?(?:ให้)?(?:แล้ว)?|ส่วนต่าง)\\s*(?:จำนวน\\s*)?${MONEY}|\\d+\\.\\d{2}\\s*บาท`,
    ),
  ],
  // A remark about another matter: "อีกเรื่อง ไม่ต้องส่งเลขบัตรนะครับ", "ป.ล. …".
  ["side_remark", /(?:^|\s)(?:อีกเรื่อง|อีกอย่าง|นอกเรื่อง|เรื่องอื่น|ป\.ล\.)/],
];

/**
 * Whether `text` contains `value` (a case detail written as in the chat), ignoring whitespace. A value
 * starting or ending with a digit must not run into more digits: "1 บาท" is not in "11 บาท".
 */
export function containsCaseValue(text: string, value: string): boolean {
  const haystack = text.replace(/\s+/g, "");
  const needle = value.replace(/\s+/g, "");
  if (needle === "") return false;
  for (let index = haystack.indexOf(needle); index !== -1; index = haystack.indexOf(needle, index + 1)) {
    const before = haystack[index - 1] ?? "";
    const after = haystack[index + needle.length] ?? "";
    const runsIntoNumber = (/^\d/.test(needle) && /[\d,.]/.test(before)) || (/\d$/.test(needle) && /\d/.test(after));
    if (!runsIntoNumber) return true;
  }
  return false;
}

/** The kinds of case detail in `text`, in a fixed order; empty when it reads as general knowledge. */
export function caseDetailsIn(text: string): CaseDetail[] {
  return PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([kind]) => kind);
}

export const CASE_DETAIL_LABELS: Record<CaseDetail, string> = {
  order_number: "เลขคำสั่งซื้อ",
  tracking_number: "เลขพัสดุหรือเลขคำสั่งซื้อของมาร์เก็ตเพลส",
  date: "วันที่ของเคส",
  amount: "ยอดเงินของเคส",
  side_remark: "เรื่องอื่นที่พูดแทรก",
};
