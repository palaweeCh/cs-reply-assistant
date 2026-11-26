const wordSegmenter = new Intl.Segmenter("th", { granularity: "word" });

const MIN_TOKEN_LENGTH = 2;
// Anything but letters, combining marks (Thai vowels and tone marks) and digits is stripped,
// so a token can never carry tsquery syntax such as & | ! ( ) : *.
const NON_WORD_CHARS = /[^\p{L}\p{M}\p{N}]/gu;

/** Thai function words and polite/question particles that carry no topic. */
const THAI_STOP_WORDS = new Set([
  "ที่", "และ", "หรือ", "ของ", "ใน", "การ", "ความ", "เป็น", "ได้", "ให้", "มี", "จะ", "ก็", "ว่า",
  "กับ", "แล้ว", "คือ", "นี้", "นั้น", "อยู่", "ไป", "มา", "ด้วย", "โดย", "จาก", "ถึง", "เมื่อ", "ถ้า",
  "แต่", "เพื่อ", "ซึ่ง", "อัน", "ทั้ง", "ยัง", "ไว้", "ต่อ", "เขา", "เรา", "ผม", "ฉัน", "ดิฉัน", "หนู",
  "ครับ", "ค่ะ", "คะ", "นะ", "จ้ะ", "จ้า", "ไหม", "มั้ย", "บ้าง", "อะไร", "อย่างไร", "ยังไง", "เท่าไร",
  "เท่าไหร่", "หรือเปล่า", "รึเปล่า", "กี่", "ต้อง", "ควร", "สามารถ", "ขอ", "สอบถาม", "หน่อย",
  // Chat filler around a customer's message ("สวัสดีค่ะ รบกวนสอบถามหน่อยค่ะ…", "ทำยังไงดีคะ"), which
  // would otherwise dilute how much of the question a source sentence covers.
  "สวัสดี", "รบกวน", "ขอบคุณ", "อยาก", "ทราบ", "ช่วย", "ตอน", "ไง", "ดี", "พอดี", "เลย", "บอก",
  "เรื่อง", "ไหน", "ทำ", "คุณ",
  // The segmenter sometimes splits เท่าไหร่ into เท่า|ไหร่; ไหร่ alone never names a topic.
  "ไหร่",
]);

/** Normalizes free text the same way for indexing and querying: NFC, lower case, single spaces. */
export function normalizeText(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Segments Thai/English text into search tokens, dropping stop words and 1-character tokens. */
export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const segment of wordSegmenter.segment(normalizeText(text))) {
    if (!segment.isWordLike) continue;
    const token = segment.segment.replace(NON_WORD_CHARS, "");
    if ([...token].length < MIN_TOKEN_LENGTH) continue;
    if (THAI_STOP_WORDS.has(token)) continue;
    tokens.push(token);
  }
  return tokens;
}

/** The space-joined token string stored in chunks.search_tokens (indexed with to_tsvector('simple')). */
export function toSearchTokens(text: string): string {
  return tokenize(text).join(" ");
}

/** An OR tsquery over the distinct tokens, or null when the text has no searchable token. */
export function toOrTsQuery(tokens: string[]): string | null {
  const distinct = [...new Set(tokens)];
  return distinct.length === 0 ? null : distinct.join(" | ");
}
