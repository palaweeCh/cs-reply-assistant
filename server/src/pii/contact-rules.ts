import { matchAll, PRIORITY, toCandidate, type Candidate } from "./candidates.js";
import { isValidThaiNationalId } from "./thai-national-id.js";

// ---------- email ----------

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// "name [at] mail.example", "name(at)mail(dot)example": the obfuscated forms people type.
const OBFUSCATED_EMAIL =
  /[A-Za-z0-9._%+-]+ ?[[(][Aa][Tt][\])] ?[A-Za-z0-9-]+(?:(?:\.| ?[[(][Dd][Oo][Tt][\])] ?)[A-Za-z0-9-]+)+/g;
/** Role mailboxes (system senders, team inboxes) belong to no person and are kept. */
const NON_PERSONAL_MAILBOXES = new Set([
  "no-reply", "noreply", "do-not-reply", "donotreply", "support", "help", "info", "contact", "billing",
  "sales", "admin", "hr",
]);
// Spelled out without brackets: "busaba at inbox dot example" (needs at least one "dot").
const SPELLED_EMAIL = /(?<![A-Za-z0-9])[A-Za-z0-9._%+-]+ (?:at|AT) [A-Za-z0-9-]+(?: (?:dot|DOT) [A-Za-z0-9-]+)+/g;
const MAILBOX_END = /@| ?[[(][Aa][Tt][\])]| (?:at|AT) /;

export function findEmails(text: string): Candidate[] {
  return [EMAIL, OBFUSCATED_EMAIL, SPELLED_EMAIL].flatMap((pattern) =>
    matchAll(text, pattern)
      .filter((match) => !isRoleMailbox(match[0]))
      .map((match) => toCandidate("email", PRIORITY.email, match.index, match[0])),
  );
}

function isRoleMailbox(email: string): boolean {
  const localPart = email.slice(0, email.search(MAILBOX_END)).toLowerCase();
  return NON_PERSONAL_MAILBOXES.has(localPart);
}

// ---------- national id ----------

// 13 digits run together; the printed 1-4-5-2-1 grouping; or 4-4-5; each with one consistent
// separator (dash, space or dot).
const NATIONAL_ID =
  /(?<![\d-])(?:\d{13}|\d([-. ])\d{4}\1\d{5}\1\d{2}\1\d|\d{4}([-. ])\d{4}\2\d{5})(?![-.]?\d)/g;

export function findNationalIds(text: string): Candidate[] {
  return matchAll(text, NATIONAL_ID)
    .filter((match) => isValidThaiNationalId(match[0]))
    .map((match) => toCandidate("national_id", PRIORITY.nationalId, match.index, match[0]));
}

// ---------- bank account ----------

const BANK_ACCOUNT_MIN_DIGITS = 10;
const BANK_ACCOUNT_MAX_DIGITS = 12;
// Thai bank account printed as xxx-x-xxxxx-x.
const BANK_ACCOUNT_GROUPED = /(?<![\d-])\d{3}-\d-\d{5}-\d(?!-?\d)/g;
// 10–12 digits shortly after an account word: บัญชี / เลขบัญชี / บช. / A/C / ธนาคาร<name>. The
// look-behind skips accounting words: ระบบบัญชี (accounting system), ฝ่ายบัญชี, ทีมบัญชี, นักบัญชี.
const BANK_ACCOUNT_AFTER_KEYWORD =
  /(?:(?<!ระบบ|ฝ่าย|ทีม|งาน|นัก)บัญชี|บช\.|[Aa]\/[Cc]\.?|ธนาคาร)([^\d\n]{0,25}?)(\d(?:[- ]?\d){9,11})(?![-.]?\d)/dg;
// Document numbers that can sit between the account word and digits: invoice, receipt, reference.
const DOCUMENT_NUMBER_WORDS = /ใบแจ้งหนี้|ใบกำกับ|ใบเสร็จ|อ้างอิง/;
// Any dash-separated digit groups; kept only when they total 10–12 digits.
const DASHED_DIGITS = /(?<![\w-])\d+(?:-\d+)+(?![\w-])/g;

export function findBankAccounts(text: string): Candidate[] {
  const grouped = matchAll(text, BANK_ACCOUNT_GROUPED).map((match) =>
    toCandidate("bank_account", PRIORITY.bankAccountStrict, match.index, match[0]),
  );
  const afterKeyword = matchAll(text, BANK_ACCOUNT_AFTER_KEYWORD).flatMap((match) => {
    const between = match[1] ?? "";
    const range = match.indices?.[2];
    const value = match[2];
    if (DOCUMENT_NUMBER_WORDS.test(between) || !range || !value) return [];
    return [toCandidate("bank_account", PRIORITY.bankAccountStrict, range[0], value)];
  });
  const dashed = matchAll(text, DASHED_DIGITS)
    .filter((match) => hasBankAccountLength(match[0]))
    .map((match) => toCandidate("bank_account", PRIORITY.bankAccountDashed, match.index, match[0]));
  return [...grouped, ...afterKeyword, ...dashed];
}

function hasBankAccountLength(value: string): boolean {
  const digitCount = value.replace(/\D/g, "").length;
  return digitCount >= BANK_ACCOUNT_MIN_DIGITS && digitCount <= BANK_ACCOUNT_MAX_DIGITS;
}

// ---------- phone ----------

// Digits may be grouped with one dash, dot or space at a time, also right after the leading 0
// ("0-2733-6158"); an area code may be in parentheses ("(02) 591-3368", "(053) 123 456").
const MOBILE_PHONE = /(?<![\d+.])0[-. ]?[689](?:[-. ]?\d){8}(?![-.]?\d)/g;
const BANGKOK_LANDLINE = /(?<![\d+.])(?:\(02\)|0[-. ]?2)(?:[-. ]?\d){7}(?![-.]?\d)/g;
const PROVINCIAL_LANDLINE_IN_PARENTHESES = /\(0[3-7]\d\)(?:[-. ]?\d){6}(?![-.]?\d)/g;
const INTERNATIONAL_PHONE = /\+66[-. ]?(?:\(0\)[-. ]?)?(?:[689](?:[-. ]?\d){8}|2(?:[-. ]?\d){7})(?![-.]?\d)/g;
// "66" without the plus counts only right after a phone word (Tel, โทร, WhatsApp, LINE, เบอร์).
const COUNTRY_CODE_AFTER_PHONE_WORD =
  /(?:[Tt]el\.?|TEL|โทร(?:ศัพท์)?|เบอร์|มือถือ|[Ww]hats[Aa]pp|LINE|[Ll]ine)[^\d\n]{0,12}?(66[-. ]?(?:[689](?:[-. ]?\d){8}|2(?:[-. ]?\d){7}))(?![-.]?\d)/dg;

export function findPhones(text: string): Candidate[] {
  const plain = [MOBILE_PHONE, BANGKOK_LANDLINE, PROVINCIAL_LANDLINE_IN_PARENTHESES, INTERNATIONAL_PHONE].flatMap(
    (pattern) => matchAll(text, pattern).map((match) => toCandidate("phone", PRIORITY.phone, match.index, match[0])),
  );
  const afterPhoneWord = matchAll(text, COUNTRY_CODE_AFTER_PHONE_WORD).flatMap((match) => {
    const range = match.indices?.[1];
    const value = match[1];
    return range && value ? [toCandidate("phone", PRIORITY.phone, range[0], value)] : [];
  });
  return [...plain, ...afterPhoneWord];
}

// ---------- keyword-anchored digit runs ----------

// A run of digits joined by any separators (spaces, - – —, /, ., parentheses, +), whatever the grouping.
const DIGIT_RUN = /(?:\(\+?|\+)?\d(?:[ \-–—/.()+]{1,3}\d|\d)*/g;
const UNMATCHED_OPEN_PARENTHESIS = /^\((?![^)]*\))/;
const ID_KEYWORDS = /เลขบัตร|บัตรประชาชน|บัตรประจำตัว|เลขประจำตัว|[Cc]itizen ?ID|ID ?[Cc]ard/g;
const PHONE_KEYWORDS = /โทร|มือถือ|เบอร์|ติดต่อ|[Tt]el|[Pp]hone|[Mm]obile|[Ww]hats[Aa]pp|LINE|[Ll]ine|[Cc]all/g;
const ACCOUNT_KEYWORDS = /(?<!ระบบ|ฝ่าย|ทีม|งาน|นัก)บัญชี|บ\/ช|บช\.|[Aa]\/[Cc]|[Aa]cct|[Aa]ccount|ธนาคาร|ธ\.(?!ค\.)/g;
/** How far back, on the same line, a keyword still describes a number. */
const KEYWORD_WINDOW = 60;
// A date (25/10/2024, 25-10-2567: a Gregorian or Buddhist-era year) or a clock time (12.30) inside a
// run: a payroll period or a timestamp, never part of an account number.
const DATE_OR_TIME_GROUPS = /(?<!\d)(?:\d{1,2}([/.\-])\d{1,2}\1(?:19|20|25)\d{2}|(?:[01]?\d|2[0-3])[.:][0-5]\d)(?!\d)/;
const NATIONAL_ID_LENGTH = 13;
const THAI_MOBILE = /^0[689]\d{8}$/;
const THAI_LANDLINE = /^0[2-7]\d{7}$/;

type DigitClass = "national_id" | "phone" | "bank_account";

/**
 * Classifies separator-joined digit runs by their stripped digits: 13 digits with a valid personal
 * id checksum are a national id anywhere; after a phone word, a Thai phone shape (with +66, 0066,
 * (66) normalized to 0) is a phone; after an account word, 10–12 digits are an account. When
 * several keywords precede a run, the nearest one decides.
 */
export function findKeywordAnchoredNumbers(text: string): Candidate[] {
  return matchAll(text, DIGIT_RUN).flatMap((match) => {
    const raw = match[0].replace(/[ \-–—/.(+]+$/, "");
    const value = raw.replace(UNMATCHED_OPEN_PARENTHESIS, "");
    const start = match.index + (raw.length - value.length);
    const kind = classifyDigits(value, keywordsBefore(text, match.index));
    if (kind === null) return [];
    const priority = kind === "national_id" ? PRIORITY.nationalId : kind === "phone" ? PRIORITY.phone : PRIORITY.bankAccountStrict;
    return [toCandidate(kind, priority, start, value)];
  });
}

function classifyDigits(run: string, keywords: DigitClass[]): DigitClass | null {
  const digits = run.replace(/\D/g, "");
  if (digits.length === NATIONAL_ID_LENGTH && isValidThaiNationalId(digits)) return "national_id";
  for (const keyword of keywords) {
    if (keyword === "phone" && isThaiPhone(nationalPhoneDigits(digits))) return "phone";
    if (keyword === "bank_account" && hasBankAccountLength(digits) && !DATE_OR_TIME_GROUPS.test(run)) return "bank_account";
  }
  return null;
}

/** Keyword classes found before `index` on the same line, nearest first. */
function keywordsBefore(text: string, index: number): DigitClass[] {
  const lineStart = text.lastIndexOf("\n", index - 1) + 1;
  const context = text.slice(Math.max(lineStart, index - KEYWORD_WINDOW), index);
  const found: { kind: DigitClass; at: number }[] = [];
  for (const [kind, pattern] of [
    ["national_id", ID_KEYWORDS],
    ["phone", PHONE_KEYWORDS],
    ["bank_account", ACCOUNT_KEYWORDS],
  ] as const) {
    const last = matchAll(context, pattern).at(-1);
    if (!last) continue;
    // An invoice or reference word after the account word means the number is a document number.
    if (kind === "bank_account" && DOCUMENT_NUMBER_WORDS.test(context.slice(last.index))) continue;
    found.push({ kind, at: last.index });
  }
  return found.sort((left, right) => right.at - left.at).map((entry) => entry.kind);
}

/** +66 / 0066 / (66) country prefixes replaced by the domestic 0. */
function nationalPhoneDigits(digits: string): string {
  if (digits.startsWith("0066")) return `0${digits.slice(4)}`;
  if (digits.startsWith("66")) return `0${digits.slice(2)}`;
  return digits;
}

function isThaiPhone(digits: string): boolean {
  return THAI_MOBILE.test(digits) || THAI_LANDLINE.test(digits);
}

// ---------- context guards ----------

/** Characters before a number that are checked for what the number is. */
const CONTEXT_WINDOW = 25;
// Numbers introduced as product or device codes are not personal data, whatever they look like.
const PRODUCT_CODE_CONTEXT =
  /รหัสสินค้า|บาร์โค้ด|บาร์โค๊ด|SKU|[Bb]arcode|[Pp]roduct code|[Ii]tem code|หมายเลขเครื่อง|เลขเครื่อง|รหัสเครื่อง|[Ss]erial|S\/N|IMEI/;
// Phone numbers introduced as an organisation's support line belong to no person.
const SUPPORT_LINE_CONTEXT = /ซัพพอร์ต|คอลเซ็นเตอร์|[Cc]all ?[Cc]enter|[Hh]otline|สายด่วน|[Ss]upport/;
const DIGIT_TYPES = new Set(["phone", "national_id", "bank_account"]);

/** False for a number that its own context marks as a product code or a support line. */
export function isPersonalInContext(text: string, candidate: Candidate): boolean {
  if (!DIGIT_TYPES.has(candidate.type)) return true;
  const before = text.slice(Math.max(0, candidate.start - CONTEXT_WINDOW), candidate.start);
  if (PRODUCT_CODE_CONTEXT.test(before)) return false;
  return !(candidate.type === "phone" && SUPPORT_LINE_CONTEXT.test(before));
}

/** A phone number reduced to its national digits, so "+66 2 000 0100" equals "02-000-0100". */
export function phoneDigits(value: string): string {
  const digits = value.replace(/\D/g, "");
  const national = digits.startsWith("66") ? digits.slice(2) : digits;
  return national.startsWith("0") ? national : `0${national}`;
}
