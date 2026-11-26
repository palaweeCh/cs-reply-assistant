import { PRIORITY, toCandidate, type Candidate } from "./candidates.js";

/*
 * Street addresses are judged by structure, not by one pattern per format. The text is first cut
 * into address parts (a house number, หมู่, ซอย, ถนน, แขวง/ตำบล, เขต/อำเภอ, จังหวัด, a postal code, a
 * building or room, and their English forms). Parts that follow each other with only a short gap
 * form one cluster, and the cluster decides: one keyword on its own ("ถนนคนเดิน", "ชั้น 3") is
 * ordinary text, while a house number, หมู่, ซอย, ถนน or subdistrict together with any other part is
 * an address (a building or room needs another street part or a postal code). The whole cluster
 * becomes one span, so unlabelled words between the parts ("99/12 ลาดพร้าว 101 จตุจักร กทม 10900")
 * are covered too. Leading labels (ที่อยู่, ส่งที่, บ้านเลขที่) stay outside the span.
 */

type PartKind =
  | "house" // บ้านเลขที่ 12, เลขที่ 12/3, 99/12
  | "dateLikeHouse" // 12/3: also reads as a date, so it never counts as a street on its own
  | "houseBeforeStreet" // the bare 45 in "45 ถนนพหลโยธิน"
  | "moo"
  | "village"
  | "building"
  | "unit" // ห้อง / ชั้น, Room / Floor
  | "soi"
  | "road"
  | "subdistrict"
  | "district"
  | "province"
  | "postcode";

interface Part {
  /** More than one when two patterns overlap ("Lumpini Place" and "Place 88 Rama 9 Road"). */
  kinds: PartKind[];
  start: number;
  end: number;
  /** "บ้านเลขที่ 45": a part that is an address by itself. */
  selfSufficient: boolean;
  /** A number after เลขที่: a house number even when it also reads as a date. */
  labelled: boolean;
}

/** Street-level parts that make an address with any other part ("45 ถนนพหลโยธิน", "ซ.อารีย์ กทม"). */
const STRONG_STREET_KINDS = new Set<PartKind>(["house", "moo", "soi", "road"]);
/**
 * Street-level parts that also occur outside addresses ("Hatari Tower" is a fan): they make an
 * address only with another street-level part or a postal code. A date-like house number ("12/3")
 * needs a postal code or a strong part.
 */
const WEAK_STREET_KINDS = new Set<PartKind>(["village", "building", "unit", "houseBeforeStreet"]);
/**
 * Bare numbers: a cluster of only these is a list ("S 36/27, M 38/28" is a size chart), unless it is
 * one house number and a postal code ("99/12 10240").
 */
const NUMBER_KINDS = new Set<PartKind>(["house", "dateLikeHouse", "houseBeforeStreet", "postcode"]);
/** What a delivery cue needs to make one part an address ("ส่งที่ ซ.อารีย์ 2", "ส่งที่ หมู่บ้านพฤกษา"). */
const DELIVERY_KINDS = new Set<PartKind>(["house", "moo", "soi", "road", "subdistrict", "village", "building"]);

// ---------- building blocks ----------

// Thai letters, vowels and tone marks; excludes ฯ, ๆ and Thai digits.
const THAI_LETTER = "[\\u0E01-\\u0E2E\\u0E30-\\u0E3A\\u0E40-\\u0E45\\u0E47-\\u0E4E]";
const THAI_CONSONANT = "[\\u0E01-\\u0E2E]";
// A place name stops where the next part's keyword, a closing particle or a common verb begins, since
// Thai writes "ตำบลบางพูดอำเภอปากเกร็ด" and "เขตจตุจักรส่งกี่วัน" without spaces.
const NEXT_KEYWORD = "แขวง|ตำบล|เขต|อำเภอ|จังหวัด|ถนน|ซอย|หมู่|รหัสไปรษณีย์|ไปรษณีย์|[ตอจมซถ]\\.";
const PARTICLE = `(?:นะ)?(?:คะ|ค่ะ|ครับ|ค่า|จ้า|จ้ะ|ฮะ|นะ)(?!${THAI_LETTER})`;
const COMMON_VERB = "ส่ง|ได้|ไหม|มั้ย|กี่|ให้|หน่อย|ด้วย|แล้ว|คุณ";
const PLACE_WORD = `(?:(?!${NEXT_KEYWORD}|${PARTICLE}|${COMMON_VERB})${THAI_LETTER}){2,24}ฯ?`;
// Capitalised Latin words, as in condo and village names: "The Base", "Lumpini Place".
const LATIN_WORDS = "[A-Z][A-Za-z'-]*(?: [A-Z][A-Za-z'-]*){0,3}";
// Words that make a keyword generic: ซอยไหน, ถนนใหญ่, ทุกตำบล, หมู่บ้านจัดสรร, อาคารพาณิชย์.
const GENERIC_START = "ไหน|นี้|นั้น|ทุก|ใด|เดียว|ต่าง|อื่น|ใกล้|ของ|ที่|เรา|คุณ|ไม่|ให้|ได้|ด้วย|เป็น|การ";
const GENERIC_SOI_ROAD = `${GENERIC_START}|แถว|ข้าง|หน้า|หลัง|เดิม|เก่า|คนเดิน|จุ๊|ใหญ่|เล็ก|เส้น|หลัก|ตัน|ลึก|แคบ|ย่อย|ลูกรัง|ลาดยาง|ดำ|ผัก|เท้า|ปิด|เปิด|ลื่น|ติด|สาย`;
const GENERIC_BUILDING = `${GENERIC_START}|แถว|ย่าน|พาณิชย์|สูง|จอด|ชุด|ส่ง|เรียน|ใหม่`;
const GENERIC_VILLAGE = `${GENERIC_START}|แถว|ย่าน|จัดสรร|ห้าม|ปิด|เปิด|รปภ|ยาม|ผม|หนู|ฉัน|ใหม่`;
const GENERIC_DISTRICT = `${GENERIC_START}|กรุงเทพ|กทม|ปริมณฑล|พื้นที่|บริการ|จัดส่ง|ห้าม|ทหาร|อุตสาหกรรม|ปลอด|ร้อน|หนาว|เมือง|เศรษฐกิจ`;
// Words before แขวง/ตำบล/เขต/อำเภอ/จังหวัด that make them generic: ทุกตำบล, นายอำเภอ, ในเขต, ต่างจังหวัด.
const NOT_BEFORE_AREA = "(?<!ทุก|ทั้ง|แต่ละ|บาง|นาย|ราย|หลาย|ข้าม|ต่าง|กำนัน)";
const NUMBER_WITH_BRANCH = "\\d{1,4}(?:\\s?/\\s?\\d{1,4})?";
// What a number before a measure word or a classifier is: a size, a count or a price ("ซอย 8 นิ้ว",
// "ห้อง 3 ห้อง", "120/60 ซม."), never a room, a soi or a house number.
const NOT_A_MEASURE =
  "(?![\\d/]|[.,]\\d|\\s?(?:x|X|×|\\*|ซม|ซ\\.ม|cm|มม|mm|นิ้ว|ฟุต|เมตร|ชิ้น|อัน|ด้าม|ใบ|คน|บาท|ขั้น|ช่อง|ลิตร|ห้อง|ชั้น|หลัง|บาน|ผืน|ชุด))";

/** The 77 provinces (and common short forms). ตาก, เลย and แพร่ are also everyday words, so they count only after จ./จังหวัด. */
const PROVINCES_TH = [
  "กรุงเทพมหานคร", "กรุงเทพฯ", "กรุงเทพ", "กทม.", "กทม", "กระบี่", "กาญจนบุรี", "กาฬสินธุ์", "กำแพงเพชร",
  "ขอนแก่น", "จันทบุรี", "ฉะเชิงเทรา", "ชลบุรี", "ชัยนาท", "ชัยภูมิ", "ชุมพร", "เชียงราย", "เชียงใหม่", "ตรัง",
  "ตราด", "นครนายก", "นครปฐม", "นครพนม", "นครราชสีมา", "โคราช", "นครศรีธรรมราช", "นครสวรรค์", "นนทบุรี",
  "นราธิวาส", "น่าน", "บึงกาฬ", "บุรีรัมย์", "ปทุมธานี", "ประจวบคีรีขันธ์", "ปราจีนบุรี", "ปัตตานี",
  "พระนครศรีอยุธยา", "อยุธยา", "พะเยา", "พังงา", "พัทลุง", "พิจิตร", "พิษณุโลก", "เพชรบุรี", "เพชรบูรณ์",
  "ภูเก็ต", "มหาสารคาม", "มุกดาหาร", "แม่ฮ่องสอน", "ยโสธร", "ยะลา", "ร้อยเอ็ด", "ระนอง", "ระยอง", "ราชบุรี",
  "ลพบุรี", "ลำปาง", "ลำพูน", "ศรีสะเกษ", "สกลนคร", "สงขลา", "สตูล", "สมุทรปราการ", "สมุทรสงคราม",
  "สมุทรสาคร", "สระแก้ว", "สระบุรี", "สิงห์บุรี", "สุโขทัย", "สุพรรณบุรี", "สุราษฎร์ธานี", "สุรินทร์", "หนองคาย",
  "หนองบัวลำภู", "อ่างทอง", "อำนาจเจริญ", "อุดรธานี", "อุตรดิตถ์", "อุทัยธานี", "อุบลราชธานี",
];
const PROVINCES_AFTER_KEYWORD_ONLY = ["ตาก", "เลย", "แพร่"];
const PROVINCES_EN = [
  "Bangkok", "BKK", "Krabi", "Kanchanaburi", "Kalasin", "Kamphaeng Phet", "Khon Kaen", "Chanthaburi",
  "Chachoengsao", "Chon Buri", "Chonburi", "Chai Nat", "Chaiyaphum", "Chumphon", "Chiang Rai", "Chiang Mai",
  "Trang", "Trat", "Tak", "Nakhon Nayok", "Nakhon Pathom", "Nakhon Phanom", "Nakhon Ratchasima", "Korat",
  "Nakhon Si Thammarat", "Nakhon Sawan", "Nonthaburi", "Narathiwat", "Nan", "Bueng Kan", "Buri Ram", "Buriram",
  "Pathum Thani", "Prachuap Khiri Khan", "Prachin Buri", "Pattani", "Phra Nakhon Si Ayutthaya", "Ayutthaya",
  "Phayao", "Phang Nga", "Phatthalung", "Phichit", "Phitsanulok", "Phetchaburi", "Phetchabun", "Phrae", "Phuket",
  "Maha Sarakham", "Mukdahan", "Mae Hong Son", "Yasothon", "Yala", "Roi Et", "Ranong", "Rayong", "Ratchaburi",
  "Lop Buri", "Lopburi", "Lampang", "Lamphun", "Loei", "Si Sa Ket", "Sisaket", "Sakon Nakhon", "Songkhla", "Satun",
  "Samut Prakan", "Samut Songkhram", "Samut Sakhon", "Sa Kaeo", "Saraburi", "Sing Buri", "Sukhothai",
  "Suphan Buri", "Surat Thani", "Surin", "Nong Khai", "Nong Bua Lam Phu", "Ang Thong", "Amnat Charoen",
  "Udon Thani", "Uttaradit", "Uthai Thani", "Ubon Ratchathani",
];

function alternation(words: string[]): string {
  return [...words]
    .sort((left, right) => right.length - left.length)
    .map((word) => word.replace(/\./g, "\\."))
    .join("|");
}

// ---------- parts ----------

/**
 * A pattern with a `value` group (needs the d flag) has a leading label that is not part of the
 * address: "บ้านเลขที่ [ที่อยู่]".
 */
const PART_PATTERNS: { kind: PartKind; pattern: RegExp; selfSufficient?: (match: RegExpExecArray) => boolean }[] = [
  // บ้านเลขที่ 45, เลขที่ 12/3 (but not บัญชีเลขที่ / ใบเสร็จเลขที่: เลขที่ must stand alone or follow อยู่/บ้าน).
  {
    kind: "house",
    pattern:
      /(?:บ้านเลขที่|(?<=^|[\s,:;(]|อยู่|บ้าน)เลขที่)\s?:?\s?(?<value>\d{1,5}(?:\s?\/\s?\d{1,5})?(?:\s?-\s?\d{1,4})?)(?![\d/])/dg,
    selfSufficient: (match) => match[0].startsWith("บ้านเลขที่"),
  },
  // 99/12 or 88/123-4: a house number with a branch number. Not after a date, lot, size or score word,
  // not a d/m/y date, not a size.
  {
    kind: "house",
    pattern: new RegExp(
      "(?<![\\w/.\\-:])(?<!(?:วันที่|วัน|เมื่อ|ถึง|ตั้งแต่|ภายใน|ก่อน|หลัง|รอบ|งวด|ล็อต|[Ll]ot|รุ่น|ปี|เดือน|ผ่อน|ข้อ|หน้า|ขนาด|ไซซ์|[Ss]ize|ดาว|คะแนน|ลด)\\s?)" +
        `\\d{1,4}\\s?/\\s?\\d{1,4}(?:-\\d{1,4})?(?!\\s?/)${NOT_A_MEASURE}`,
      "g",
    ),
  },
  // 45 or 123-125 directly before หมู่ / ซอย / ถนน / หมู่บ้าน.
  {
    kind: "houseBeforeStreet",
    pattern: /(?<![\w/.,\-:])\d{1,4}(?:-\d{1,4})?(?=\s?(?:หมู่|ม\.\s?\d|ซอย|ซ\.|ถนน|ถ\.|[Mm]oo\b|[Ss]oi\b))/g,
  },
  { kind: "moo", pattern: new RegExp(`(?:หมู่ที่|หมู่|(?<!${THAI_CONSONANT})ม\\.)\\s?\\d{1,2}(?![\\d/.]\\d)|\\b[Mm]oo\\.?\\s?\\d{1,2}\\b`, "g") },
  {
    kind: "village",
    pattern: new RegExp(
      `(?:หมู่บ้าน|ม\\.บ้าน|มบ\\.)\\s?(?!${GENERIC_VILLAGE})(?:${PLACE_WORD}|${LATIN_WORDS})(?:\\s?\\d{1,3})?|(?:${LATIN_WORDS}) Village\\b`,
      "g",
    ),
  },
  {
    kind: "building",
    pattern: new RegExp(
      `(?:คอนโด(?:มิเนียม)?|อาคาร|ตึก|หอพัก|อพาร์[ทต]เม้?น[ทต]์|แมนชั่น)\\s?(?!${GENERIC_BUILDING})(?:${PLACE_WORD}|${LATIN_WORDS}|[A-Z]\\b|\\d{1,2}(?=\\s|$))` +
        `|(?:${LATIN_WORDS}) (?:Condo(?:minium)?|Tower|Building|Bldg\\.?|Residence|Mansion|Apartment|Place)\\b`,
      "g",
    ),
  },
  // ห้อง 1203, ชั้น 12, ห้อง 1203 ชั้น 12; never the "4 ชั้น" of a shelf or the "ห้อง 2 คน" of a count.
  {
    kind: "unit",
    pattern: new RegExp(
      `(?<!\\d\\s?)(?:ห้อง(?:เลขที่)?\\s?[A-Z]?\\d{1,4}[A-Z]?(?:\\s?ชั้น(?:ที่)?\\s?\\d{1,3})?|ชั้น(?:ที่)?\\s?\\d{1,3}(?:\\s?ห้อง(?:เลขที่)?\\s?[A-Z]?\\d{1,4}[A-Z]?)?)${NOT_A_MEASURE}` +
        `|\\b(?:Room|Rm\\.?|Unit|Apt\\.?|Flat|Floor|Fl\\.)\\s?#?[A-Z]?\\d{1,4}[A-Z]?\\b|\\b\\d{1,2}(?:st|nd|rd|th) [Ff]loor\\b`,
      "g",
    ),
  },
  {
    kind: "soi",
    pattern: new RegExp(
      `(?:ซอย|ซ\\.)\\s?(?:(?!${GENERIC_SOI_ROAD})(?:${PLACE_WORD}|${LATIN_WORDS})(?:\\s?${NUMBER_WITH_BRANCH})?|(?:ที่\\s?)?${NUMBER_WITH_BRANCH})(?:\\s?แยก\\s?\\d{1,3})?${NOT_A_MEASURE}` +
        `|\\bSoi\\.?\\s?(?:[A-Z][a-z]+(?: [A-Z][a-z]+)?(?: \\d{1,3}(?:/\\d{1,3})?)?|\\d{1,3}(?:/\\d{1,3})?)`,
      "g",
    ),
  },
  {
    kind: "road",
    pattern: new RegExp(
      `(?:ถนน|ถ\\.)\\s?(?!${GENERIC_SOI_ROAD})(?:${PLACE_WORD}(?:\\s?-\\s?${PLACE_WORD})?|${LATIN_WORDS})(?:\\s?\\d{1,3}(?!\\d))?` +
        `|(?:(?:\\d{1,4}(?:/\\d{1,4})?|[A-Z][A-Za-z-]*) ){1,4}(?:Road|Rd\\.?|Street|St\\.)(?![A-Za-z])`,
      "g",
    ),
  },
  {
    kind: "subdistrict",
    pattern: new RegExp(
      `${NOT_BEFORE_AREA}(?:แขวง|ตำบล|ต\\.)\\s?(?!${GENERIC_START})${PLACE_WORD}` +
        `|\\b(?:Khwaeng|Tambon|Tambol|Sub-?district) [A-Z][a-z]+(?: [A-Z][a-z]+)?|\\b[A-Z][a-z]+(?: [A-Z][a-z]+)? Sub-?district\\b`,
      "g",
    ),
  },
  {
    kind: "district",
    pattern: new RegExp(
      `(?<!ทุก|ทั้ง|แต่ละ|บาง|นาย|ราย|หลาย|ข้าม|ใน|นอก)เขต\\s?(?!${GENERIC_DISTRICT})${PLACE_WORD}` +
        `|${NOT_BEFORE_AREA}(?:อำเภอ|อ\\.)\\s?(?!${GENERIC_START})${PLACE_WORD}` +
        `|\\b(?:Khet|Amphoe|Amphur|Mueang) [A-Z][a-z]+(?: [A-Z][a-z]+)?|\\b[A-Z][a-z]+(?: [A-Z][a-z]+)? District\\b`,
      "g",
    ),
  },
  {
    kind: "province",
    pattern: new RegExp(
      `${NOT_BEFORE_AREA}(?:จังหวัด|จ\\.)\\s?(?:${alternation([...PROVINCES_TH, ...PROVINCES_AFTER_KEYWORD_ONLY])}|(?!${GENERIC_START})${PLACE_WORD})` +
        `|(?<!${THAI_LETTER})(?:${alternation(PROVINCES_TH)})|\\b(?:${alternation(PROVINCES_EN)})\\b(?: Province\\b)?`,
      "g",
    ),
  },
  // Thai postal codes run 10000–96999. Not part of a longer number, a code, a price or a quantity.
  {
    kind: "postcode",
    pattern:
      /(?<![\w\-/,฿#:])(?<!\d\.|\d[ .-]\d{1,4}[ .-])(?:1\d|[2-8]\d|9[0-6])\d{3}(?![\w\-/]|[.,]\d)(?!\s?(?:บาท|฿|THB|[Bb]aht|\.-|,-|ชิ้น|ตัว|อัน|กล่อง|แพ็ค|คะแนน|แต้ม|mAh|ml|มล|กรัม|กก|kg|วัตต์|รอบ|ครั้ง|คน|วัน|ปี|เดือน|นาที|ชม|km|กม|เมตร))/g,
  },
];

function findParts(text: string): Part[] {
  const found = PART_PATTERNS.flatMap(({ kind, pattern, selfSufficient }) =>
    [...text.matchAll(pattern)].map((match): Part => {
      const value = match.indices?.groups?.value;
      return {
        kinds: [kind],
        start: value ? value[0] : match.index,
        end: value ? value[1] : match.index + match[0].trimEnd().length,
        selfSufficient: selfSufficient?.(match) ?? false,
        labelled: value !== undefined,
      };
    }),
  );
  // Overlapping parts belong to the same address: they are merged (เชียงใหม่ inside อ.เมืองเชียงใหม่).
  const ordered = found.sort((left, right) => left.start - right.start || right.end - left.end);
  const parts: Part[] = [];
  for (const part of ordered) {
    const previous = parts.at(-1);
    if (!previous || part.start >= previous.end) {
      parts.push(part);
      continue;
    }
    previous.end = Math.max(previous.end, part.end);
    previous.kinds.push(...part.kinds);
    previous.selfSufficient ||= part.selfSufficient;
    previous.labelled ||= part.labelled;
  }
  return parts;
}

// ---------- clusters ----------

/** Unlabelled words that may sit between two parts ("ลาดพร้าว 101 ลาดยาว จตุจักร "). */
const MAX_GAP_LENGTH = 32;
const MAX_GAP_WORDS = 5;
// A gap holding a sentence end, a question, contact details, a person, a new address label or a new
// clause ("… แล้ว ของใหม่ส่งมาที่ …") is not inside one address.
const GAP_BREAK = new RegExp(
  `[?!]|\\n\\s*\\n|${PARTICLE}|ไหม|มั้ย|โทร|เบอร์|[Tt]el|[Pp]hone|ชื่อ|ผู้รับ|คุณ|อีเมล|[Ee]-?mail|@|https?:|ที่อยู่|[Aa]ddress` +
    "|ส่ง|ย้าย|เปลี่ยน|แล้ว|และ|หรือ|แทน|ไม่ใช่",
);

function isGapInsideAddress(gap: string): boolean {
  if (gap.length > MAX_GAP_LENGTH || GAP_BREAK.test(gap)) return false;
  return gap.split(/[\s,|/\-–]+/).filter(Boolean).length <= MAX_GAP_WORDS;
}

function clusters(text: string, parts: Part[]): Part[][] {
  const groups: Part[][] = [];
  for (const part of parts) {
    const current = groups.at(-1);
    const last = current?.at(-1);
    if (current && last && isGapInsideAddress(text.slice(last.end, part.start))) current.push(part);
    else groups.push([part]);
  }
  return groups;
}

// "ที่อยู่: …", "ที่อยู่จัดส่งใหม่ …", "Address: …" right before the parts (not ที่อยู่อีเมล, an email
// address, and not the relative clause "สินค้าที่อยู่ในตะกร้า").
const ADDRESS_LABEL =
  /(?:ที่อยู่(?!ใน|บน|ตรง|ข้าง|ใต้|อีเมล|เมล)|[Aa]ddress(?! ?(?:[Ee]-?mail|[Mm]ail))|[Aa]ddr\.?)[^\n]{0,16}$/;
// "ส่งที่ …", "จัดส่งไปที่ …", "บ้านอยู่ …", "ย้ายไปอยู่ …", "Ship to …".
const DELIVERY_CUE =
  /(?:ส่ง(?:ของ|พัสดุ|สินค้า|มา|ไป)*(?:ที่|ให้ที่)|จัดส่ง(?:ไป)?ที่|ปลายทาง|บ้านอยู่|ย้ายไป(?:อยู่)?(?:ที่)?|[Ss]hip to|[Dd]eliver to)[^\n]{0,8}$/;
// The shop's or a company's own address (a return address, a branch, a warehouse): not a person's.
const ORGANISATION_ADDRESS =
  /(?:ที่อยู่(?:ของ)?(?:ทาง)?(?:สาขา|ร้าน|บริษัท|สำนักงาน|ออฟฟิศ|คลังสินค้า|โกดัง|โรงงาน|สำหรับ(?:ส่ง)?คืน|ส่งคืน|คืนสินค้า)|(?:สาขา|คลังสินค้า|โกดัง|สำนักงานใหญ่|ศูนย์คืนสินค้า)\s?(?:ตั้ง)?(?:อยู่)?(?:ที่)?|[Rr]eturn address|[Ww]arehouse)[^\n]{0,20}$/;
/** How far back, on the same line, a label still describes the parts. */
const LABEL_WINDOW = 30;

function isAddress(text: string, cluster: Part[]): boolean {
  const first = cluster[0];
  if (!first) return false;
  const lineStart = text.lastIndexOf("\n", first.start - 1) + 1;
  const before = text.slice(Math.max(lineStart, first.start - LABEL_WINDOW), first.start);
  if (ORGANISATION_ADDRESS.test(before)) return false;
  if (cluster.some((part) => part.selfSufficient)) return true;

  const kinds = cluster.flatMap((part) => part.kinds);
  if (cluster.every((part) => !part.labelled && part.kinds.every((kind) => NUMBER_KINDS.has(kind)))) {
    return cluster.length === 2 && kinds.includes("postcode") && !kinds.every((kind) => kind === "postcode");
  }
  const hasStrongStreet = kinds.some((kind) => STRONG_STREET_KINDS.has(kind));
  const hasSubdistrict = kinds.includes("subdistrict");
  const weakStreetParts = cluster.filter((part) => part.kinds.some((kind) => WEAK_STREET_KINDS.has(kind))).length;
  const hasDateLikeHouse = kinds.includes("dateLikeHouse");
  const hasPostcode = kinds.includes("postcode");
  const weakStreetIsEnough = weakStreetParts >= 2 || ((weakStreetParts >= 1 || hasDateLikeHouse) && hasPostcode);
  if (cluster.length >= 2 && (hasStrongStreet || hasSubdistrict || weakStreetIsEnough)) return true;
  if (ADDRESS_LABEL.test(before)) {
    return hasStrongStreet || hasSubdistrict || weakStreetParts >= 1 || hasDateLikeHouse || cluster.length >= 2;
  }
  if (DELIVERY_CUE.test(before)) return kinds.some((kind) => DELIVERY_KINDS.has(kind));
  return false;
}

// A day/month pair (12/3, 25/12) or a month/year (10/2026, 10/2569) also reads as a date: as a house
// number it needs a street or a postal code beside it.
const SLASH_PAIR = /^(\d{1,4})\s?\/\s?(\d{1,4})$/;
const YEAR = /^(?:19|20|25)\d{2}$/;

function isDateLike(first: string, second: string): boolean {
  const day = Number(first);
  const month = Number(second);
  const isDayMonth = first.length <= 2 && day >= 1 && day <= 31 && second.length <= 2 && month >= 1 && month <= 12;
  return isDayMonth || (day >= 1 && day <= 12 && YEAR.test(second));
}

function withDateLikeHouses(text: string, parts: Part[]): Part[] {
  return parts.map((part) => {
    const match = part.labelled ? null : SLASH_PAIR.exec(text.slice(part.start, part.end));
    if (!match?.[1] || !match[2] || !isDateLike(match[1], match[2])) return part;
    return { ...part, kinds: part.kinds.map((kind): PartKind => (kind === "house" ? "dateLikeHouse" : kind)) };
  });
}

function addressClusters(text: string): Part[][] {
  return clusters(text, withDateLikeHouses(text, findParts(text)));
}

/**
 * Street addresses, Thai or English, whole or partial: clusters of address parts with at least a
 * house number, a street-level part or a subdistrict and one more part; one street-level part after
 * an address label or a delivery cue ("ที่อยู่:", "ส่งที่"); or a labelled บ้านเลขที่. District,
 * province and postal code alone ("อ.หาดใหญ่ จ.สงขลา 90110") are an area, not an address, unless
 * labelled as the address. A cluster introduced as a shop's, branch's or warehouse's address is kept.
 */
export function findAddresses(text: string): Candidate[] {
  return addressClusters(text)
    .filter((cluster) => isAddress(text, cluster))
    .map((cluster) => {
      const start = cluster[0]?.start ?? 0;
      const end = cluster.at(-1)?.end ?? start;
      return { ...toCandidate("address", PRIORITY.address, start, text.slice(start, end)), splittable: true };
    });
}

const AREA_KINDS = new Set<PartKind>(["subdistrict", "district", "province"]);

/**
 * Subdistricts, districts and provinces that another address part confirms ("อ.ปาย จ.แม่ฮ่องสอน",
 * "ต.สุเทพ อ.เมือง"): place names, so a name rule must not read "อ.ปาย" as a teacher called ปาย.
 */
export function findPlaceNames(text: string): { start: number; end: number }[] {
  return addressClusters(text)
    .filter((cluster) => cluster.length >= 2)
    .flatMap((cluster) => cluster.filter((part) => part.kinds.some((kind) => AREA_KINDS.has(kind))))
    .map(({ start, end }) => ({ start, end }));
}
