import { matchAll, occurrencesOf, PRIORITY, propagating, toCandidate, type Candidate } from "./candidates.js";

const MIN_NAME_LENGTH = 2;
/** Shorter names are not searched for elsewhere in the text: too many ordinary words contain them. */
const MIN_PROPAGATED_NAME_LENGTH = 3;
/** Longer letter runs are phrases or organisation names, not a given name or surname. */
const MAX_NAME_LENGTH = 14;
const MAX_SURNAME_LENGTH = 16;
/** Nicknames are one or two syllables; a longer run after พี่/น้อง has run into the next word. */
const MAX_NICKNAME_LENGTH = 7;
/** Shorter words (นะ, ดู, หา) also occur inside nicknames, so they never cut one. */
const MIN_FOLLOWER_LENGTH = 3;
/** Stop words this long also match as a prefix, since segmentation of loanwords varies. */
const MIN_PREFIX_STOP_WORD_LENGTH = 4;
// Thai letters, vowels and tone marks; excludes ฯ, ฿, ๆ and Thai digits.
const THAI_LETTERS = "[\\u0E01-\\u0E2E\\u0E30-\\u0E3A\\u0E40-\\u0E45\\u0E47-\\u0E4E]+";

/** Military and police ranks, which work as titles (often after ว่าที่, "acting"). */
const RANK_TITLES = [
  "ร.ต.", "ร.ท.", "ร.อ.", "พ.ต.", "พ.ท.", "พ.อ.", "ส.ต.", "ส.ท.", "ส.อ.", "จ.ส.ต.", "จ.ส.ท.", "จ.ส.อ.", "ด.ต.",
  "ร.ต.ต.", "ร.ต.ท.", "ร.ต.อ.", "พ.ต.ต.", "พ.ต.ท.", "พ.ต.อ.",
];
/** Titles followed by a given name and, after one space, maybe a surname. */
const FORMAL_TITLES = [
  "นางสาว", "นาง", "นาย", "น.ส.", "ด.ช.", "ด.ญ.", "คุณ",
  "ทพญ.", "ทพ.", "นพ.", "พญ.", "ภก.", "ภญ.", "ดร.", "ผศ.", "รศ.", "ศ.", "อ.", "อาจารย์", "ผจก.", "หัวหน้า",
  "ว่าที่", ...RANK_TITLES,
];
/** People in a shop order: "ผู้รับชื่อ…", "ชื่อผู้สั่ง …", "ลูกค้าชื่อ…". */
const SHOP_PERSON_ROLES = [
  "ผู้รับ", "ผู้สั่ง", "ผู้สั่งซื้อ", "ผู้ส่ง", "ผู้ซื้อ", "ผู้ติดต่อ", "ลูกค้า", "คนรับ", "คนสั่ง", "คนส่ง",
];
/** Kin and colloquial words used before a nickname, which never has a surname. */
const NICKNAME_TITLES = ["ชื่อเล่น", "พี่", "น้อง", "ป้า", "ลุง", "น้า", "เจ๊", "เฮีย", "ซ้อ", "เถ้าแก่"];

function alternation(words: string[]): string {
  return [...words]
    .sort((left, right) => right.length - left.length)
    .map((word) => word.replace(/\./g, "\\."))
    .join("|");
}

const TITLE = `(?:${alternation([...FORMAL_TITLES, ...NICKNAME_TITLES])})`;
// Up to two chained titles ("ผศ.ดร."). The look-behind skips words that merely end in a title:
// ขอบคุณ (thank you), พระคุณ, บุญคุณ, ลูกน้อง (subordinate), the ศ. of พ.ศ./ค.ศ. (years), and a
// product model or pattern named like a person (หมอนข้างรุ่นคุณนาย, ลายน้องหมี).
const TITLED_NAME = new RegExp(
  `(?<!ขอบ|พระ|บุญ|ลูก|รุ่น|ลาย|แบบ|[\\u0E01-\\u0E2E]\\.)(?<title>${TITLE}(?: ?${TITLE})?) ?(?<name>${THAI_LETTERS})(?: (?<surname>${THAI_LETTERS}))?`,
  "dg",
);
// A name in quotes after ชื่อ/ชื่อเล่น/น้อง/พี่ or a word that addresses someone:
// ชื่อ"เฟิร์น", ชื่อเล่น "ฝ้าย", ฝากบอก 'ไอซ์'. Not after a thing that is being named: ร้านชื่อ
// "ใบเตยช็อป", รุ่นชื่อ "โคซี่", สีชื่อ "ครีม" (บัญชีชื่อ stays: an account name is a person's name).
const NAMED_THING = "ร้านค้า|ร้าน|ห้าง|สาขา|บริษัท|แบรนด์|เพจ|เว็บไซต์|เว็บ|แอป|สินค้า|รุ่น|สี|ลาย|ไฟล์|เมนู|ปุ่ม|หมวด|โปรโมชั่น|โปร|คูปอง|โค้ด";
const QUOTED_NAME = new RegExp(
  `(?:ชื่อเล่น|(?<!${NAMED_THING})ชื่อ|น้อง|พี่|คุณ|บอก|ถึง|เรียน) ?["“'‘](?<name>${THAI_LETTERS})["”'’]`,
  "dg",
);
// A first-person word + name, accepted only when a role, department or particle follows
// (see SELF_INTRO_FOLLOWER): ดิฉันพัชรินทร์ ฝ่ายบุคคล, กระผมวุฒิชัย ประทุมทอง ขอ…, เราวิมลรัตน์เองค่ะ.
const SELF_INTRODUCTION = new RegExp(
  `(?<title>กระผม|ดิฉัน|ผม|หนู|ฉัน|เรา) ?(?<name>${THAI_LETTERS})(?: (?<surname>${THAI_LETTERS}))?`,
  "dg",
);
const SELF_INTRO_FOLLOWER =
  /^\s*(?:ฝ่าย|แผนก|จาก|ตำแหน่ง|ทีม|เป็น|ผู้จัดการ|หัวหน้า|เจ้าหน้าที่|เจ้าของ|เอง|ขอ|ค่ะ|ครับ|คะ|นะคะ|นะครับ|จ้า|,|\(|[A-Za-z]|$)/;
// เรา/ฉัน are also everyday pronouns ("ทางเรายืนยัน…"), so only "<name>เอง" counts after them.
const PRONOUN_ONLY_TRIGGERS = new Set(["เรา", "ฉัน"]);
const PRONOUN_SELF_INTRO_FOLLOWER = /^\s*เอง/;

// Answering the phone: "สุจิตราพูดค่ะ" (… speaking).
const SPEAKING_NAME = new RegExp(`(?<![\u0E01-\u0E4E])(?<name>${THAI_LETTERS})พูด(?:ค่ะ|ครับ|คะ|จ้า|นะ)`, "dg");
// A form field: "ผู้ติดต่อ: อำนาจ เหลืองอ่อน", "ชื่อ-สกุล: …", "ชื่อ: …", "ลงชื่อ: …", "ผู้สั่ง: …".
// Not "ลูกค้า:", which is a speaker prefix in a transcript ("ลูกค้า: พัสดุยังไม่มา").
const LABELED_NAME = new RegExp(
  `(?<title>(?:ชื่อ-?(?:นาม)?สกุล|ชื่อผู้ติดต่อ|ผู้ติดต่อ|ผู้ขอ|ผู้อนุมัติ|ผู้แจ้ง|ผู้ส่ง|ผู้รับ|ผู้สั่ง|ผู้ซื้อ|ชื่อพนักงาน|ผู้ยื่น|ลงชื่อ|ชื่อ) ?: ?)(?<name>${THAI_LETTERS})(?:[ /](?<surname>${THAI_LETTERS}))?`,
  "dg",
);
// A signature without a colon: "ลงชื่อ เกรียงไกร (ผู้จัดการสาขา)". The name must be a whole run of
// letters, so "ลงชื่อออกงานไม่ได้" (sign out) is not read as a signature.
const SIGNATURE_NAME = new RegExp(`ลงชื่อ (?<name>${THAI_LETTERS})(?![\u0E01-\u0E4E])`, "dg");
// "พนักงานชื่อสมศักดิ์ …", "หนูชื่อลัดดาวัลย์ค่ะ": a person word or a first-person word, then ชื่อ
// ("named"). After other words ชื่อ is ordinary vocabulary (เปลี่ยนชื่อเอกสาร, ลงชื่อออกงาน).
const PERSON_WORDS_BEFORE_NAMED = [
  "พนักงาน", "ลูกจ้าง", "ลูกน้อง", "คนที่", "เพื่อน", "ผู้สมัคร", "แคชเชียร์", "แม่บ้าน", "คนขับ", "ช่าง",
  "ผู้จัดการ", "ภรรยา", "สามี", "ลูกชาย", "ลูกสาว", "กระผม", "ดิฉัน", "ผม", "หนู", "ฉัน",
  ...SHOP_PERSON_ROLES, "เจ้าของบัญชี", "แฟน", "แม่", "พ่อ", "พี่สาว", "น้องสาว", "พี่ชาย", "น้องชาย",
];
// "ผู้รับชื่อชาญวิทย์ ทองประเสริฐ", "ลูกค้าชื่อ ปิยะนุช/สมบูรณ์ทรัพย์", "ชื่อผู้รับ สุดารัตน์ ดวงดี": a person
// word, then ชื่อ ("named"), or ชื่อ then a shop role and a space or colon (without one, the letters may
// still be the role: ชื่อผู้สั่งซื้อ); a form may put a slash between the name and the surname.
const PERSON_NAMED = new RegExp(
  `(?:(?:${alternation(PERSON_WORDS_BEFORE_NAMED)})ชื่อ ?:? ?|ชื่อ(?:${alternation(SHOP_PERSON_ROLES)})(?: ?: ?| ))(?<name>${THAI_LETTERS})(?:[ /](?<surname>${THAI_LETTERS}))?`,
  "dg",
);
// "ชื่อ ศิรินทร์ เบอร์ 062…", "… 5873304192 ชื่อณิชาภัทร ค่ะ": ชื่อ standing alone (not inside
// เปลี่ยนชื่อ, รายชื่อ, ลงชื่อ), a whole name, then contact details or a closing particle.
const NAMED_BEFORE_CONTACT = new RegExp(
  `(?<![\u0E01-\u0E4E])ชื่อ ?(?<name>${THAI_LETTERS}(?: ${THAI_LETTERS})??)(?![\u0E01-\u0E4E])(?=\\s*(?:ค่ะ|ครับ|คะ|นะ|เบอร์|โทร|อีเมล|บัญชี|เลข|[,(]|$))`,
  "dg",
);
// A name right before an email in parentheses: "สมคิด (somkid.p@mail.example)".
const NAME_BEFORE_EMAIL = new RegExp(
  `(?<![\u0E01-\u0E4E])(?<name>${THAI_LETTERS}) ?\\((?=[A-Za-z0-9._%+-]+@)`,
  "dg",
);

// A capitalised Latin name with an optional leading or trailing initial and second name:
// "Napat Wongsa", "Pimlada S.", "T. Siriwat".
const LATIN_NAME = "(?:[A-Z]\\. ?)?[A-Z][a-z]+(?:[- ][A-Z][a-z]+)?(?: [A-Z]\\.)?";
const LATIN_TITLED_NAME = new RegExp(
  `(?<![A-Za-z])(?:Mr|Mrs|Ms|Miss|Dr|MR|MRS|MS|DR|Khun|K)\\.? ?(?<name>${LATIN_NAME})`,
  "dg",
);
// "Arthit K.": a capitalised word and an initial is a name even without a title.
const LATIN_NAME_WITH_INITIAL = /(?<![A-Za-z.])(?<name>[A-Z][a-z]{2,} [A-Z]\.)(?![A-Za-z])/dg;
// An English form field: "Recipient: Siriporn Chaiwong", "Customer: Kanokwan Jaidee", "Name: …".
const LATIN_LABELED_NAME = new RegExp(
  `(?<![A-Za-z][ -]?)(?:[Ff]ull [Nn]ame|[Nn]ame|[Rr]ecipient|[Rr]eceiver|[Cc]ustomer|[Bb]uyer|[Ss]ender|[Aa]ttn\\.?) ?: ?(?<name>${LATIN_NAME})`,
  "dg",
);
const SIGN_OFF_NAME = new RegExp(
  `(?<![A-Za-z])(?:(?:[Bb]est|[Kk]ind|[Ww]arm) [Rr]egards|[Rr]egards|[Tt]hanks|[Tt]hank you|[Ss]incerely|[Cc]heers),?\\s*(?<name>${LATIN_NAME})`,
  "dg",
);
/** Capitalised words that follow a sign-off or title but are not names. */
const LATIN_NOT_A_NAME = new Set([
  "Team", "Support", "Admin", "Mali", "Customer", "Service", "Sales", "Billing", "All", "Everyone", "Sir",
  "Madam", "For", "Again", "In", "The", "You", "So", "And", "Best", "Regards", "Plan", "Room", "Building",
  "Floor", "Zone", "Section", "Grade", "Type", "Option", "Step", "Version", "Level", "Shift", "Branch",
]);

/**
 * Words that make a compound with a title (คุณภาพ, คุณวุฒิ, นายจ้าง, นางฟ้า, นายอำเภอ …). Checked
 * only after a title: elsewhere they may well start a name (วุฒิชัย).
 */
const TITLE_COMPOUND_WORDS = new Set([
  "ภาพ", "สมบัติ", "ค่า", "ประโยชน์", "ลักษณะ", "ธรรม", "วุฒิ", "จ้าง", "ทะเบียน", "หน้า", "ประกัน", "แบบ",
  "พยาบาล", "ความ", "ฟ้า", "เอก", "ทุน", "พราน", "อำเภอ", "สงกรานต์", "เมือง",
]);

/** Ordinary words that never start a name (roles, places, things: ป้าแม่บ้าน, หัวหน้าทีม …). */
const NOT_A_NAME_START = new Set([
  "ลูกค้า", "แม่", "พ่อ", "ครู", "หมอ", "ใหม่", "เลี้ยง", "สาว", "ชาย", "แอดมิน",
  "ผู้ส่ง", "ผู้ใช้", "ผู้รับ", "ไฟล์", "เมนู", "จุด", "รายงาน", "ออฟฟิศ", "ประเภท", "รูปแบบ", "ธนาคาร",
  "ภาษา", "เล่น", "เรียก", "สินค้า", "งาน", "กะ", "ทีม", "ลุง", "ป้า", "น้า",
  "ยาย", "ตา", "แม่บ้าน", "ยาม", "รปภ", "ห้อง", "ช่าง", "แม่ครัว", "พ่อครัว", "หน่วย", "โครงการ", "ใหญ่",
  "เจ้าของ", "สตูดิโอ", "ศูนย์", "คลินิก", "ร้าน", "คลัง", "โรงงาน", "ส่วน", "เขต", "เจ้าหน้าที่",
  "ทหาร", "ตำรวจ", "ระบบ", "อัตโนมัติ", "กลุ่ม", "รายการ", "เอกสาร", "นโยบาย", "วันหยุด", "โบนัส",
  "สวัสดิการ", "บทบาท", "หัวคอลัมน์", "คอลัมน์", "นิติบุคคล", "สมมติ", "ซ้ำ",
  // what follows "ผู้รับชื่อ…" when it is about the name, not the name itself
  "อะไร", "ผิด", "ถูก", "ตรง", "เดียว", "เดียวกัน", "เดิม", "อื่น", "บน", "ย่อ", "เต็ม",
]);

/**
 * Words that end a given name but may also begin one (ลา: leave, as in "ทิพวรรณลาพักร้อน";
 * role and shift words, as in "สำเนียงแม่ครัวกะเช้า", "สมพงษ์ยามกะดึก").
 */
const NAME_CUT_WORDS = new Set(["ลา", "ลง", "แม่", "พ่อ", "กะ", "ยาม", "ช่าง", "รปภ"]);

/**
 * Words that cannot start a surname: the word after "คุณสมชาย " usually starts the next clause
 * ("คุณสมชาย สาเหตุคือ…", "นางรัตนา ลาป่วย 3 วัน"), so these are rejected as surnames only.
 */
const NOT_A_SURNAME_START = new Set([
  "ลา", "ลง", "ค้าง", "ขาด", "กรณี", "เดือน", "วัน", "วันเกิด", "รอบ", "อาการ", "สาเหตุ", "แพ็กเกจ",
  "รหัส", "แอป", "เรื่อง", "ทำงาน", "ออก", "ป่วย", "ตาม", "น่า", "ผ่าน", "เลือก", "เริ่ม", "จ่าย", "รับ",
  "เจ้า", "ทำได้", "ลิงก์",
]);
/**
 * Words that follow a nickname: where the segmenter runs "พี่แนนข้างบ้านรับพัสดุ" together, the
 * nickname ends where one of these (or a name terminator) begins.
 */
const NICKNAME_FOLLOWERS = [
  "ข้างบ้าน", "บ้าน", "ข้าง", "ที่ทำงาน", "แม่บ้าน", "ห้อง", "ร้าน", "ออฟฟิศ", "ตึก", "คอนโด", "ป้อม", "นิติ",
  "รปภ", "เพื่อน", "แฟน", "สามี", "ภรรยา", "รับ",
];
/** Polite particles that may directly follow a surname without a space ("…ศรีวงศ์ค่ะ"). */
const PARTICLES = new Set(["ครับ", "ค่ะ", "คะ", "คับ", "นะ", "จ้า", "จ้ะ"]);

/** Words that end a name: particles, verbs, pronouns and function words that often follow a name. */
const NAME_TERMINATORS = new Set([
  "ครับ", "ค่ะ", "คะ", "คับ", "นะ", "จ้า", "จ้ะ", "แจ้ง", "ขอ", "โทร", "ส่ง", "ติดต่อ", "สอบถาม", "ถาม",
  "บอก", "ได้", "จะ", "ไม่", "ว่า", "ที่", "และ", "กับ", "ของ", "ใน", "เป็น", "คือ", "มี", "ให้", "ฝ่าย",
  "จาก", "ทำ", "เข้า", "ยัง", "ก็", "เคย", "ช่วย", "ลอง", "กด", "ต้อง", "ควร", "อยาก", "รบกวน", "สามารถ",
  "ตอนนี้", "วันนี้", "เมื่อวาน", "พรุ่งนี้", "ล่าสุด", "เพิ่ง", "อีก", "ด้วย", "เลย", "แล้ว", "เอง", "ใช้",
  "ตั้ง", "รอ", "เปลี่ยน", "ลืม", "เพิ่ม", "ลบ", "ดู", "เห็น", "พบ", "หา", "สวัสดี", "ขอบคุณ",
  "เบอร์", "อีเมล", "เลข", "บัญชี", "ตำแหน่ง", "แผนก", "บริษัท", "สาขา", "พนักงาน", "ลูกค้า",
  "ผู้", "ผู้ดูแล", "ผู้จัดการ", "หัวหน้า", "ดูแล", "เขา", "เธอ", "ท่าน", "คน", "ทาง", "อยู่", "มาก",
  "นี้", "นั้น", "ๆ", "เค้า", "ทุกคน", "ทุก", "ชื่อ", "ชื่อเล่น", "ผม", "ดิฉัน", "ฉัน", "หนู", "เรา",
  "น้อง", "พี่", "เจ้าของ", "แม่ครัว", "ฝาก", "ยื่น", "เบิก", "โอน", "อนุมัติ", "ตรวจ", "เซ็น",
  "สั่ง", "ใคร", "ยืนยัน", "หรือ", "นะคะ", "นะครับ", "ฮะ",
]);

// A greeting right before the title ("สวัสดีค่ะคุณลักขณา พอร์ต USB-C …"): the word after the first name
// often starts the message. It is read as a surname only when it closes the clause: the text ends, or a
// line break, punctuation, a particle or contact details follow ("สวัสดีค่ะคุณลักขณา ใจดี", "… ใจดี ค่ะ").
const GREETING_BEFORE_TITLE = /(?:สวัสดี|หวัดดี|ขอบคุณ|ขอบใจ|ขอโทษ)(?:นะ)?(?:ค่ะ|ครับ|คะ|คับ|จ้า|จ้ะ)?\s?$/;
const CLAUSE_END = /^[ \t]*(?:$|[\n,.;:!?)\]]|(?:นะ)?(?:ค่ะ|คะ|ครับ|คับ|จ้า|จ้ะ|ฮะ)|เบอร์|โทร|อีเมล)/;
/** Characters before a title checked for a greeting. */
const GREETING_WINDOW = 16;

const wordSegmenter = new Intl.Segmenter("th", { granularity: "word" });
/** Characters of context around a match used to check word boundaries. */
const WORD_BOUNDARY_WINDOW = 20;

/** Every name the rules can see without outside hints: titles, nicknames, quotes, self-introductions, Latin. */
export function findNames(text: string): Candidate[] {
  return [
    ...findTitledThaiNames(text),
    ...findQuotedNames(text),
    ...findSelfIntroductions(text),
    ...findLabeledNames(text),
    ...findWholeRunNames(text, SIGNATURE_NAME),
    ...findWholeRunNames(text, NAMED_BEFORE_CONTACT),
    ...findWholeRunNames(text, SPEAKING_NAME),
    ...findWholeRunNames(text, NAME_BEFORE_EMAIL),
    ...findLatinNames(text),
  ];
}

function findLabeledNames(text: string): Candidate[] {
  return [LABELED_NAME, PERSON_NAMED].flatMap((pattern) =>
    matchAll(text, pattern).flatMap((match) => nameCandidate(text, match, true)),
  );
}

/**
 * A pattern whose `name` group must be whole names (a given name, maybe a surname): rejected when
 * any part reads as ordinary words.
 */
function findWholeRunNames(text: string, pattern: RegExp): Candidate[] {
  return matchAll(text, pattern).flatMap((match) => {
    const range = match.indices?.groups?.name;
    const run = match.groups?.name;
    const isWholeName = run?.split(" ").every((part) => leadingNameOf(part) === part) ?? false;
    return range && run && isWholeName ? [toCandidate("name", PRIORITY.titledName, range[0], run)] : [];
  });
}

/**
 * Scans title by title. After each match the scan resumes right after the name found, so a second
 * title inside the same letter run is seen too ("พี่โอ๋กับน้องมิ้นท์").
 */
function findTitledThaiNames(text: string): Candidate[] {
  const pattern = new RegExp(TITLED_NAME.source, TITLED_NAME.flags);
  const candidates: Candidate[] = [];
  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    const title = match.groups?.title ?? "";
    const isNickname = NICKNAME_TITLES.some((nickname) => title.endsWith(nickname));
    // A kin word must be a word of its own: ซ้อ inside ซ้อน, ป้า inside ป้าย are not titles.
    // Formal titles are often segmented together with the name, so they are not checked this way.
    const titleEnd = match.index + title.length;
    const isWholeTitle = startsAWord(text, match.index) && (!isNickname || startsAWord(text, titleEnd));
    const isGreeted = GREETING_BEFORE_TITLE.test(text.slice(Math.max(0, match.index - GREETING_WINDOW), match.index));
    const named = isNickname ? nicknameCandidate(text, match) : greetedOrTitledCandidate(text, match, isGreeted);
    // "อ. พฤ. ส.": a dotted title before a dotted abbreviation is a list of weekdays, not a person.
    const isAbbreviation = title.endsWith(".") && text[named[0]?.end ?? -1] === ".";
    const found = isWholeTitle && !isAbbreviation ? named.map(propagating) : [];
    candidates.push(...found);
    pattern.lastIndex = Math.max(found[0]?.end ?? match.index + title.length, match.index + 1);
  }
  return candidates;
}

function findQuotedNames(text: string): Candidate[] {
  return matchAll(text, QUOTED_NAME).flatMap((match) => {
    const range = match.indices?.groups?.name;
    const name = match.groups?.name ? leadingNameOf(match.groups.name) : null;
    return range && name ? [propagating(toCandidate("name", PRIORITY.titledName, range[0], name))] : [];
  });
}

function findSelfIntroductions(text: string): Candidate[] {
  return matchAll(text, SELF_INTRODUCTION).flatMap((match) => {
    if (!startsAWord(text, match.index)) return [];
    const follower = PRONOUN_ONLY_TRIGGERS.has(match.groups?.title ?? "")
      ? PRONOUN_SELF_INTRO_FOLLOWER
      : SELF_INTRO_FOLLOWER;
    return nameCandidate(text, match, true).filter((candidate) => follower.test(text.slice(candidate.end)));
  });
}

function findLatinNames(text: string): Candidate[] {
  return [LATIN_TITLED_NAME, LATIN_LABELED_NAME, SIGN_OFF_NAME, LATIN_NAME_WITH_INITIAL].flatMap((pattern) =>
    matchAll(text, pattern).flatMap((match) => {
      const range = match.indices?.groups?.name;
      const name = match.groups?.name;
      const firstWord = name?.replace(/^[A-Z]\. ?/, "").split(/[ -]/)[0] ?? "";
      if (!range || !name || LATIN_NOT_A_NAME.has(firstWord)) return [];
      const candidate = toCandidate("name", PRIORITY.titledName, range[0], name);
      return [pattern === LATIN_TITLED_NAME ? propagating(candidate) : candidate];
    }),
  );
}

/**
 * The name (and surname, when allowed) of a title-like match. A surname counts only when it
 * directly follows the whole given name after one space.
 */
function nameCandidate(
  text: string,
  match: RegExpExecArray,
  allowsSurname: boolean,
  afterTitle = false,
): Candidate[] {
  const nameRange = match.indices?.groups?.name;
  const rawName = match.groups?.name;
  if (!nameRange || !rawName) return [];
  const name = leadingNameOf(rawName, MAX_NAME_LENGTH, afterTitle);
  if (name === null) return [];
  let end = nameRange[0] + name.length;
  const surnameRange = match.indices?.groups?.surname;
  const rawSurname = match.groups?.surname;
  if (allowsSurname && name === rawName && surnameRange && rawSurname) {
    const surname = surnameOf(rawSurname);
    if (surname !== null) end = surnameRange[0] + surname.length;
  }
  return [toCandidate("name", PRIORITY.titledName, nameRange[0], text.slice(nameRange[0], end))];
}

/** A titled name; after a greeting, its surname only when the surname closes the clause. */
function greetedOrTitledCandidate(text: string, match: RegExpExecArray, isGreeted: boolean): Candidate[] {
  const withSurname = nameCandidate(text, match, true, true);
  const closesClause = withSurname.every((candidate) => CLAUSE_END.test(text.slice(candidate.end)));
  return !isGreeted || closesClause ? withSurname : nameCandidate(text, match, false, true);
}

/**
 * The nickname after a kin title. Compounds of formal titles (นางฟ้า, นายเอก) do not apply: น้องฟ้า and
 * พี่เอก are nicknames. A run longer than a nickname is cut where a following word begins.
 */
function nicknameCandidate(text: string, match: RegExpExecArray): Candidate[] {
  const found = nameCandidate(text, match, false);
  if (found[0] && [...found[0].value].length <= MAX_NICKNAME_LENGTH) return found;
  const range = match.indices?.groups?.name;
  const nickname = match.groups?.name ? nicknameBeforeFollower(match.groups.name) : null;
  return range && nickname ? [toCandidate("name", PRIORITY.titledName, range[0], nickname)] : found;
}

// Thai vowel signs and tone marks written above or below a consonant, and the vowels written before it.
const COMBINING_MARK = /[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/;
const LEADING_VOWEL = /[\u0E40-\u0E44]/;
const FOLLOWER_WORDS = [...NAME_TERMINATORS, ...NAME_CUT_WORDS, ...NICKNAME_FOLLOWERS].filter(
  (word) => [...word].length >= MIN_FOLLOWER_LENGTH,
);

/** The leading nickname of a run, cut at the first follower word that starts a new syllable. */
function nicknameBeforeFollower(run: string): string | null {
  for (let cut = MIN_NAME_LENGTH; cut <= Math.min(MAX_NICKNAME_LENGTH, run.length - 1); cut += 1) {
    const startsSyllable = !COMBINING_MARK.test(run[cut] ?? "") && !LEADING_VOWEL.test(run[cut - 1] ?? "");
    const follower = startsSyllable
      ? FOLLOWER_WORDS.find((word) => run.startsWith(word, cut) && !COMBINING_MARK.test(run[cut + word.length] ?? ""))
      : undefined;
    if (follower === undefined) continue;
    const nickname = run.slice(0, cut);
    return leadingNameOf(nickname) === nickname ? nickname : null;
  }
  return null;
}

/** False when the match sits inside a longer word, e.g. นาย in มิถุนายน (June) or ทนายความ. */
function startsAWord(text: string, index: number): boolean {
  const windowStart = Math.max(0, index - WORD_BOUNDARY_WINDOW);
  const window = text.slice(windowStart, index + WORD_BOUNDARY_WINDOW);
  return [...wordSegmenter.segment(window)].some((segment) => windowStart + segment.index === index);
}

/**
 * The part of a Thai letter run that is a name: cut at the first terminator word (particle, verb)
 * so "สมชายแจ้งว่า" yields "สมชาย". Null when the run starts with ordinary vocabulary.
 */
function leadingNameOf(run: string, maxLength = MAX_NAME_LENGTH, afterTitle = false): string | null {
  const words = [...wordSegmenter.segment(run)].map((segment) => segment.segment);
  const firstWord = words[0];
  if (firstWord === undefined || startsWithAny(run, firstWord, NOT_A_NAME_START, NAME_TERMINATORS)) return null;
  if (afterTitle && startsWithAny(run, firstWord, TITLE_COMPOUND_WORDS)) return null;
  let name = "";
  for (const word of words) {
    if (name !== "" && (NAME_TERMINATORS.has(word) || NAME_CUT_WORDS.has(word))) break;
    name += word;
  }
  const length = [...name].length;
  return length >= MIN_NAME_LENGTH && length <= maxLength ? name : null;
}

/** True when the run's first word, or for long stop words its prefix, is in one of the sets. */
function startsWithAny(run: string, firstWord: string, ...stopWordSets: Set<string>[]): boolean {
  return stopWordSets.some(
    (stopWords) =>
      stopWords.has(firstWord) ||
      [...stopWords].some((word) => [...word].length >= MIN_PREFIX_STOP_WORD_LENGTH && run.startsWith(word)),
  );
}

/**
 * A surname is a whole run of letters (or one cut only by a polite particle) that does not start
 * like the next clause. A run cut by a verb or function word is a sentence, not a surname.
 */
function surnameOf(run: string): string | null {
  const surname = leadingNameOf(run, MAX_SURNAME_LENGTH);
  if (surname === null) return null;
  const firstWord = [...wordSegmenter.segment(surname)][0]?.segment ?? "";
  if (startsWithAny(surname, firstWord, NOT_A_SURNAME_START)) return null;
  const rest = run.slice(surname.length);
  const nextWord = [...wordSegmenter.segment(rest)][0]?.segment;
  return rest === "" || (nextWord !== undefined && PARTICLES.has(nextWord)) ? surname : null;
}

/**
 * The individual names inside accepted name candidates found by strong triggers ("ธนา มั่นคง" →
 * ธนา, มั่นคง); initials are dropped. These are the names redacted at their other mentions.
 */
export function propagatingNameParts(candidates: Candidate[]): string[] {
  const parts = candidates
    .filter((candidate) => candidate.type === "name" && candidate.propagates === true)
    .flatMap((span) => span.value.split(/[\s-]+/))
    .map((part) => part.replace(/\.$/, ""))
    .filter((part) => [...part].length >= MIN_NAME_LENGTH);
  return [...new Set(parts)];
}

/** Exact known names (e.g. the chat customer's name parts), wherever they appear. */
export function findKnownNames(text: string, knownNames: string[]): Candidate[] {
  return knownNames
    .filter((name) => [...name].length >= MIN_NAME_LENGTH)
    .flatMap((name) => occurrencesOf(text, name).map((start) => toCandidate("name", PRIORITY.knownName, start, name)));
}

/**
 * Other occurrences of names the rules already found in the same text or transcript, even
 * untitled ("คุณยุทธนา … คนที่ลาคือยุทธนา"). Only whole words count, so a short nickname is
 * not found inside a longer word.
 */
export function findRelatedNames(text: string, names: string[]): Candidate[] {
  return names
    .filter((name) => [...name].length >= MIN_PROPAGATED_NAME_LENGTH)
    .flatMap((name) =>
      occurrencesOf(text, name)
        .filter((start) => isWholeWord(text, start, name))
        .map((start) => toCandidate("name", PRIORITY.knownName, start, name)),
    );
}

function isWholeWord(text: string, start: number, name: string): boolean {
  if (/^[A-Za-z]/.test(name)) {
    return !/[A-Za-z]/.test(text[start - 1] ?? "") && !/[a-z]/.test(text[start + name.length] ?? "");
  }
  return startsAWord(text, start);
}
