/**
 * Deterministic checks a customer-ready reply must pass (docs/ARCHITECTURE.md › Reply style). They
 * catch text a CS agent could not send to a customer as is; they do not judge tone or correctness.
 */
export type ReplyStyleCheck = "no_polite_particle" | "wrong_particle" | "source_marker" | "internal_marker" | "too_long";

export const MAX_REPLY_CHARS = 700;

const POLITE_PARTICLE = /ค่ะ|คะ|ครับ/;
// Replies use the canonical ค่ะ / คะ form; the web converts it to ครับ, never the other way round.
const MALE_PARTICLE = /ครับ/;
// The context ids the model sees ("S1", "[S2]", "[1]") and words about where an answer came from.
const SOURCE_MARKER = /(?<![A-Za-z0-9])\[?S\d+\]?(?![A-Za-z0-9])|\[\d+\]|ฐานความรู้|แหล่งข้อมูล/;
// The CS team's own tools: its Slack, the #cs- channels, and priority codes P1–P3 as a token of
// their own. Naming a team the shop publishes is fine.
const INTERNAL_MARKER = /slack|#cs-|(?<![A-Za-z0-9])P[1-3](?![A-Za-z0-9])/i;

export function hasSourceMarker(text: string): boolean {
  return SOURCE_MARKER.test(text);
}

export function hasInternalMarker(text: string): boolean {
  return INTERNAL_MARKER.test(text);
}

/** The checks `reply` fails, in a fixed order; empty when it can be sent as is. */
export function failedReplyChecks(reply: string): ReplyStyleCheck[] {
  const failed: ReplyStyleCheck[] = [];
  if (!POLITE_PARTICLE.test(reply)) failed.push("no_polite_particle");
  if (MALE_PARTICLE.test(reply)) failed.push("wrong_particle");
  if (hasSourceMarker(reply)) failed.push("source_marker");
  if (hasInternalMarker(reply)) failed.push("internal_marker");
  if (reply.length > MAX_REPLY_CHARS) failed.push("too_long");
  return failed;
}

// ครับ, or the extra-polite ครับผม, ends a question after one of these words or before "?".
const QUESTION_WORDS = ["ไหม", "มั้ย", "หรือเปล่า", "อะไร", "ยังไง", "อย่างไร", "เท่าไร", "เท่าไหร่", "ไหน"];
const MALE_PARTICLE_FORM = "ครับ(?:ผม)?";
const PARTICLE_AFTER_NA = new RegExp(`นะ\\s*${MALE_PARTICLE_FORM}`, "g");
const PARTICLE_AFTER_QUESTION_WORD = new RegExp(`(${QUESTION_WORDS.join("|")})(\\s*)${MALE_PARTICLE_FORM}`, "g");
const PARTICLE_BEFORE_QUESTION_MARK = new RegExp(`${MALE_PARTICLE_FORM}(?=\\s*\\?)`, "g");
const ANY_MALE_PARTICLE = new RegExp(MALE_PARTICLE_FORM, "g");
const OUR_SIDE = "ทางร้าน";
const wordSegmenter = new Intl.Segmenter("th", { granularity: "word" });

/**
 * One quoted sentence in the reply's canonical voice: ครับ becomes คะ in a question (after a
 * question word or before "?") and ค่ะ elsewhere, นะครับ becomes นะคะ, and a first-person ดิฉัน or
 * ผม becomes ทางร้าน. ผม also means "hair", so it is replaced only in a sentence that a male speaker
 * marked with ครับ.
 */
export function inReplyVoice(sentence: string): string {
  const firstPerson = MALE_PARTICLE.test(sentence) ? ["ดิฉัน", "ผม"] : ["ดิฉัน"];
  const canonical = sentence
    .replace(PARTICLE_AFTER_NA, "นะคะ")
    .replace(PARTICLE_AFTER_QUESTION_WORD, "$1$2คะ")
    .replace(PARTICLE_BEFORE_QUESTION_MARK, "คะ")
    .replace(ANY_MALE_PARTICLE, "ค่ะ");
  return [...wordSegmenter.segment(canonical)]
    .map((segment) => (segment.isWordLike && firstPerson.includes(segment.segment) ? OUR_SIDE : segment.segment))
    .join("");
}
